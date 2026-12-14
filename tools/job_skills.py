"""The skill for each kind of job, put straight into the worker's prompt.

A worker sees the harness's learned skills only as a list it may open, and a small model often doesn't (2026-12-07:
SenseNova Loop 9B skipped the grading skill on one of five grade jobs and timed out deriving the grade itself). So a
job from this app carries its skill in the prompt: `skills/<kind>.md`, with `{root}` filled in.

  kinds_for(text)            -> the kinds a job's text is about (auto-detect, for ad-hoc jobs)
  block(kinds, **fill)       -> the text to add to the job ("" for none)
  python tools/job_skills.py detect jobs/x.md     # what a job would get
"""
import re
import sys
from pathlib import Path

import local

ROOT = Path(__file__).resolve().parent.parent
SKILLS = ROOT / "skills"
KINDS = ("website", "film", "video-edit", "grade", "sound", "adjust", "print")

# Detection for jobs that don't say their kind. Each pattern is a thing only that kind of job talks about; a job can
# be several kinds (a film with sound design). Explicit kinds (--skill, the app's turns) never go through this.
_PATTERNS = {
    "grade": r"colou?r[- ]?grad|\bgrad(e|ed|ing)\b.{0,40}\b(look|clip|video|footage|photo|still)|\bLUT\b|\.cube\b|colou?rist"
             r"|before\S*\.jpg.{0,80}after\S*\.jpg",
    "sound": r"sound effect|\bsfx\b|sound design|\bwhoosh|\bswoosh|\b(add|give it|with) (some )?sounds?\b|\bsound for\b"
             r"|\.wav\b",
    "film": r"film\.html|motion[- ]graphic|render_motion|explainer|logo sting|brand film|\bmake a film\b"
            r"|\b\d+[- ]second (film|video|clip|explainer|sting)",
    "video-edit": r"video_edit\.py|edit\.json.{0,80}clips|\b(edit|cut|trim)\w*\b[^.\n]{0,40}\b(my|their|the) (footage|clip|video|recording|podcast|interview)\b"
                  r"|\b(jump ?cuts?|filler words|b-?roll|burn(ed)?[- ]in captions|subtitles? (on|for) (my|the|their) video)\b",
    # "a film for their website's hero" is not a website job: the site has to be the thing made or changed.
    "adjust": r"grade\.py adjust|skills/adjust\.md",   # (the Grade tab names it explicitly)
    "print": r"render_print|business ?cards?|\bflyers?\b|roll-?up banner|\bbleed\b.{0,40}\btrim\b|print[- ]ready",
    "website": r"\b(build|make|create|design|redesign|change|update|edit|fix)\w*\b[^.\n]{0,40}\b(website|web ?page|landing page|site)\b"
               r"|check_project",
}
# Things that look like a kind but aren't: "shot on an old film camera" is a grade, not a film.
_NOT = {"film": r"film (camera|stock|look)|filmic"}


def kinds_for(text: str) -> list[str]:
    out = []
    for k in KINDS:
        if re.search(_PATTERNS[k], text, re.I | re.S):
            out.append(k)
    if "film" in out and re.search(_NOT["film"], text, re.I) and not re.search(
            r"film\.html|motion[- ]graphic|render_motion|explainer", text, re.I):
        out.remove("film")
    return out


def text(kind: str, **fill) -> str:
    raw = (SKILLS / f"{kind}.md").read_text(encoding="utf-8")
    body = raw.split("---", 2)[2].strip() if raw.startswith("---") else raw
    fill = {"root": ROOT.as_posix(), "python": local.python(), "check": "the job's check command", **fill}
    for k, v in fill.items():
        body = body.replace("{" + k + "}", str(v))
    return body


def block(kinds, **fill) -> str:
    kinds = [k for k in kinds if k in KINDS]
    if not kinds:
        return ""
    head = ("\n\n---\nYOUR SKILL FOR THIS JOB. It was written for exactly this kind of job: follow it, step by step. It wins "
            "over the harness's \"Skills you can use\" list (those were learned on other jobs: don't open them).\n\n")
    return head + "\n\n".join(text(k, **fill) for k in kinds)


def main(argv=None):
    a = argv if argv is not None else sys.argv[1:]
    if len(a) == 2 and a[0] == "detect":
        print(", ".join(kinds_for(Path(a[1]).read_text(encoding="utf-8"))) or "(none)")
    elif len(a) == 2 and a[0] == "show":
        print(block(a[1].split(",")))
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
