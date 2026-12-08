"""Hand a job to Jed's harness (jevh) on one of its two workers, only while that worker is idle.

  python tools/ask_harness.py --job jobs/x.md --log workspace/logs/x.log [--worker strata|sensenova] [--as persona]
                               [--skill auto|none|grade,sound,...]

Runs one turn: `jevh -c <job> --project <jev-design> --tier strong`. The job gets a footer telling the worker
no one is at the terminal and to write its result to the file the job names, and the skill for its kind of job
(skills/<kind>.md: website, film, grade, sound; see tools/job_skills.py) right in the prompt. Exits 2 without sending if
Strata's slot is busy (that is Jed's own task: a side call would drop his cache).
"""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import job_skills
import local

ROOT = Path(__file__).resolve().parent.parent
JEVH = local.jevh_exe() or Path("jevh")   # tools/local.py: JEVH_EXE, the harness's .venv, or jevh on PATH
# The harness's main model (2026-12-04: Qwen4 35B A3B on :8086; was Strata on :8083). The worker key stays "strata".
STRATA = os.environ.get("JEVD_STRATA", "http://127.0.0.1:8086")

# The workers: Strata (the strong model, 3090) and SenseNova Loop 9B (the 4080). Separate GPUs, one slot each, so
# a job only goes to a worker whose slot is free; neither slows the other. `model` None = the harness's main model.
WORKERS = {
    "strata": {"slots": STRATA, "model": None, "tier": "strong"},
    "sensenova": {"slots": os.environ.get("JEVD_SENSENOVA", "http://127.0.0.1:8090"),
                  "model": os.environ.get("JEVD_SENSENOVA_MODEL", "sensenova:sensenova-loop-9b"), "tier": "fast"},
}
DEFAULT_PERSONA = "front_end_designer"   # pinned so no routing call is made (it would queue on a busy model)

FOOTER = """

---
Notes for this job: it was sent by Claude (the coding agent working in this folder) on Jed's behalf, and
no one is at the terminal, so do not ask questions: decide, and say what you assumed. Work in the project
folder; put any scratch files (downloads, notes, test pages) under workspace/scratch/. Only write facts you saw (in the files given, the screenshots, or the live site); mark a guess
as a guess. Write your result to the file named above, in the format asked, and stop."""


# On Linux/macOS a worker gets its own process group, so stopping it stops its REPL and children too (_kill_tree).
NEW_SESSION = {} if os.name == "nt" else {"start_new_session": True}


def _worker_env():
    # Claude Code's own variables (AI_AGENT, CLAUDECODE...) leak into the worker otherwise, and a worker read them
    # as "the model I am" (2026-12-01, found remake recipe said claude-code).
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith(("AI_AGENT", "CLAUDE"))}
    return {**env, "PYTHONIOENCODING": "utf-8", "COLUMNS": "120"}


def _model_name(worker: str) -> str:
    try:
        with urllib.request.urlopen(WORKERS[worker]["slots"] + "/v1/models", timeout=10) as r:
            return json.loads(r.read())["data"][0]["id"]
    except Exception:
        return ""


def _processing(worker: str) -> bool:
    try:
        with urllib.request.urlopen(WORKERS[worker]["slots"] + "/slots", timeout=10) as r:
            return any(s.get("is_processing") for s in json.loads(r.read()))
    except Exception:
        return False


def busy(worker: str = "strata", grace: int = 90) -> bool:
    """True if the worker's slot stays busy for `grace` seconds: a request of our own that is still finishing
    (just after a job) clears in that time; Jed's task doesn't."""
    end = time.time() + grace
    while _processing(worker):
        if time.time() >= end:
            return True
        time.sleep(10)
    return False


def _kill_tree(pid: int):
    # subprocess's own kill stops jevh.exe only; its REPL server and children would keep the model busy
    if os.name == "nt":
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(pid)], capture_output=True)
    else:
        try:                       # the worker runs in its own session (NEW_SESSION): its group is its pid
            os.killpg(pid, 9)
        except OSError:
            pass


def skill_text(job_text: str, skills=None, **fill) -> str:
    """The skill block for a job: `skills` None = detect the kinds from the job's text, a list = those kinds,
    [] = none. JEVD_JOB_SKILLS=0 turns it off everywhere (the before arm of a comparison)."""
    if os.environ.get("JEVD_JOB_SKILLS", "1") == "0":
        return ""
    return job_skills.block(job_skills.kinds_for(job_text) if skills is None else skills, **fill)


def run(job_text: str, log: Path, persona: str | None = DEFAULT_PERSONA, timeout: int = 3600,
        worker: str = "strata", skills=()) -> tuple[int, float]:
    # skills: () = none (the library pipelines: remakes, demos, previews have their own tuned jobs), None = detect
    # from the job's text (the command line's default), or a list of kinds.
    if busy(worker):
        return 2, 0.0
    w = WORKERS[worker]
    name = _model_name(worker)
    me = (f"\nYou are the model `{name}`, served on {w['slots']}: wherever a file asks for `model:`, write that."
          if name else "")
    skill = skill_text(job_text, skills)
    cmd = [str(JEVH), "-c", job_text + skill + FOOTER + me, "--project", str(ROOT), "--tier", w["tier"]]
    if w["model"]:
        cmd += ["--model", w["model"]]
    if persona:
        cmd += ["--as", persona]
    log.parent.mkdir(parents=True, exist_ok=True)
    t = time.time()
    with open(log, "w", encoding="utf-8") as f:
        p = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=f, stderr=subprocess.STDOUT, cwd=ROOT, **NEW_SESSION,
                             # a job that carries its skill has nothing to learn: the harness would only write
                             # a job-specific copy of it (2026-12-07: learned-color-grade-video-from-still)
                             env=_worker_env() | ({"JEVH_NO_LEARN": "1"} if skill else {}),
                             start_new_session=os.name != "nt")
        try:
            code = p.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            _kill_tree(p.pid)
            p.wait(30)
            code = 124
    return code, time.time() - t


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--job", required=True)
    ap.add_argument("--log", required=True)
    ap.add_argument("--as", dest="persona", default=DEFAULT_PERSONA)
    ap.add_argument("--worker", choices=list(WORKERS), default="strata")
    ap.add_argument("--timeout", type=int, default=3600)
    ap.add_argument("--skill", default="auto", help="the skill(s) put in the prompt: auto (from the job's text), none, "
                    "or kinds joined by commas: " + ", ".join(job_skills.KINDS))
    a = ap.parse_args()
    skills = None if a.skill == "auto" else [] if a.skill == "none" else a.skill.split(",")
    bad = [k for k in skills or [] if k not in job_skills.KINDS]
    if bad:
        ap.error(f"no skill {bad}; kinds: {', '.join(job_skills.KINDS)}")
    code, secs = run(Path(a.job).read_text(encoding="utf-8"), Path(a.log), a.persona, a.timeout, a.worker, skills)
    if code == 2 and secs == 0:
        print("harness model is busy (Jed's task); not sending", file=sys.stderr)
    print(f"jevh exit {code}, {secs:.0f}s, log -> {a.log}")
    sys.exit(code)


if __name__ == "__main__":
    main()
