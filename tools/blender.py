"""Blender for 3D assets, when it is installed: run a scene script in the background, check it first, and get back a
glTF for the films' 3D pieces (model-spin, stage3d), the .blend, a sheet of the model from several angles to look at,
and a one-line-an-object summary of the scene.

    python tools/blender.py where                        # is Blender here, and which
    python tools/blender.py check job.py                 # would this script be allowed to run (and why not)
    python tools/blender.py run job.py --out DIR         # build: DIR/model.glb, DIR/scene.blend, DIR/look.png, DIR/scene.txt
    python tools/blender.py run job.py --in chair.glb --out DIR      # start from models (glb, gltf, obj, fbx, stl)
    python tools/blender.py look model.glb --out DIR     # just the sheet and the summary of a model

The script is plain bpy (the worker writes it: modelling, materials, modifiers, a turntable's keyframes). It runs in
a fresh Blender (--factory-startup, the default cube, camera and light removed) with bpy, bmesh, mathutils, math,
random, colorsys and json; this tool does all the reading and writing of files. Before it runs, check() reads it
and refuses what a scene script doesn't need: other modules (os, subprocess, socket, ...), open/exec/eval,
Blender's own file, add-on, preference and network operators, and handlers that outlive the script; the reason goes
back to the worker so it can fix the script.

The idea (an agent writes Blender Python; the tool adds looking at the result, a compact scene summary and a safety
check) comes from Blender MCP (ahujasid/mcp-for-blender, GPL-3.0). None of its code is used: this runs Blender in the
background on one script instead of driving a live Blender over a socket. Renders use Cycles on the GPU named by
JEVD_BLENDER_GPU (default "4080", the card films render on), else the CPU; JEVD_BLENDER points at blender.exe.
"""
from __future__ import annotations

import argparse
import ast
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ALLOWED_IMPORTS = {"bpy", "bmesh", "mathutils", "math", "random", "colorsys", "json", "itertools", "functools"}
BLOCKED_CALLS = {"open", "exec", "eval", "compile", "__import__", "input", "breakpoint", "globals", "vars", "setattr",
                 "delattr", "getattr"}
# bpy.ops groups and bpy paths a scene script has no business with: files, add-ons, preferences, the network, scripts
BLOCKED_PATHS = ("bpy.ops.wm.", "bpy.ops.preferences.", "bpy.ops.script.", "bpy.ops.import_", "bpy.ops.export_",
                 "bpy.ops.file.", "bpy.ops.image.save", "bpy.ops.image.open", "bpy.ops.render.render",
                 "bpy.ops.sound.", "bpy.ops.text.", "bpy.ops.extensions.", "bpy.app.handlers", "bpy.app.timers",
                 "bpy.utils.register", "bpy.utils.unregister", "bpy.data.libraries", "bpy.context.preferences",
                 "bpy.ops.object.modifier_apply_as_shapekey")
BLOCKED_ATTRS = {"filepath", "filepath_raw", "save", "save_render", "pack", "unpack", "reload", "__class__",
                 "__subclasses__", "__globals__", "__builtins__", "__dict__", "__code__", "load"}
MODEL_EXT = {".glb": "gltf", ".gltf": "gltf", ".obj": "obj", ".fbx": "fbx", ".stl": "stl"}
TIMEOUT = 600


def find() -> Path | None:
    """blender(.exe): JEVD_BLENDER, then PATH, then the usual install places (the newest version)."""
    env = os.environ.get("JEVD_BLENDER")
    if env and Path(env).exists():
        return Path(env)
    on_path = shutil.which("blender")
    if on_path:
        return Path(on_path)
    pats = [r"C:\Program Files\Blender Foundation\Blender *\blender.exe", "/Applications/Blender.app/Contents/MacOS/Blender",
            "/usr/bin/blender", "/snap/bin/blender", str(Path.home() / "blender*" / "blender")]
    found = [Path(p) for pat in pats for p in glob.glob(pat)]

    def ver(p):
        import re
        m = re.search(r"(\d+)\.(\d+)", str(p))
        return (int(m[1]), int(m[2])) if m else (0, 0)
    return max(found, key=ver) if found else None


def _dotted(node) -> str:
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
        return ".".join(reversed(parts))
    if isinstance(node, ast.Call):
        return _dotted(node.func) + "()." + ".".join(reversed(parts))
    return ".".join(reversed(parts))


def check(source: str) -> list[str]:
    """What in a scene script isn't allowed, one line each with its line number; [] when it may run."""
    try:
        tree = ast.parse(source)
    except SyntaxError as e:
        return [f"line {e.lineno}: syntax error: {e.msg}"]
    bad = []
    alias = {}
    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            names = [a.name for a in node.names] if isinstance(node, ast.Import) else [node.module or ""]
            for n in names:
                if n.split(".")[0] not in ALLOWED_IMPORTS:
                    bad.append(f"line {node.lineno}: import {n}: only {', '.join(sorted(ALLOWED_IMPORTS))} (this tool reads "
                               f"and writes the files)")
            if isinstance(node, ast.ImportFrom) and node.module:
                for a in node.names:
                    alias[a.asname or a.name] = f"{node.module}.{a.name}"
            elif isinstance(node, ast.Import):
                for a in node.names:
                    if a.asname:
                        alias[a.asname] = a.name
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in BLOCKED_CALLS:
            bad.append(f"line {node.lineno}: {node.func.id}() isn't allowed in a scene script")
        elif isinstance(node, ast.Attribute):
            path = _dotted(node)
            head = path.split(".")[0]
            if head in alias:
                path = alias[head] + path[len(head):]
            if any(path.startswith(b) for b in BLOCKED_PATHS):
                bad.append(f"line {node.lineno}: {path}: files, add-ons, preferences, rendering and handlers are this tool's job")
            elif node.attr in BLOCKED_ATTRS - {"load"} or (node.attr == "load" and path.endswith(("images.load", "libraries.load"))):
                bad.append(f"line {node.lineno}: .{node.attr}: no file paths or internals in a scene script")
        elif isinstance(node, ast.Name) and node.id in ("__builtins__", "__loader__", "__spec__"):
            bad.append(f"line {node.lineno}: {node.id} isn't allowed")
    return sorted(set(bad), key=lambda s: int(s.split(":")[0].split()[1]))


# The driver Blender runs: everything that touches files is here, not in the worker's script.
DRIVER = r'''
import bpy, bmesh, mathutils, math, random, colorsys, json, sys, os, time
from mathutils import Vector
job = json.loads(open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8").read())
out = job["out"]
t0 = time.time()
# a clean scene: the factory cube, camera and light go
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for path in job["inputs"]:
    ext = os.path.splitext(path)[1].lower()
    if ext in (".glb", ".gltf"): bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".obj": bpy.ops.wm.obj_import(filepath=path)
    elif ext == ".fbx": bpy.ops.import_scene.fbx(filepath=path)
    elif ext == ".stl": bpy.ops.wm.stl_import(filepath=path)
if job.get("script"):
    random.seed(job.get("seed", 1))
    ns = {"bpy": bpy, "bmesh": bmesh, "mathutils": mathutils, "math": math, "random": random, "colorsys": colorsys,
          "json": json, "Vector": Vector, "__name__": "__scene__"}
    exec(compile(open(job["script"], encoding="utf-8").read(), "job.py", "exec"), ns)
scene = bpy.context.scene
meshes = [o for o in scene.objects if o.type == "MESH"]
# the summary: one line an object
lines = []
for o in scene.objects:
    d = o.dimensions
    extra = ""
    if o.type == "MESH":
        extra = f" {len(o.data.vertices)} verts, {len(o.data.polygons)} faces, materials: " + (", ".join(m.name for m in o.data.materials if m) or "none")
        if o.modifiers: extra += ", modifiers: " + ", ".join(m.type.lower() for m in o.modifiers)
    lines.append(f"{o.name} ({o.type.lower()}) at {tuple(round(v, 2) for v in o.location)}, size {tuple(round(v, 2) for v in d)}{extra}")
# the keyframes' own range (the scene's end frame is 250 whatever was animated)
keys = [kp.co[0] for o in scene.objects if o.animation_data and o.animation_data.action
        for fc in o.animation_data.action.fcurves for kp in fc.keyframe_points]
anim = (int(min(keys)), int(max(keys))) if keys else None
if anim and anim[1] > anim[0]:
    scene.frame_start, scene.frame_end = anim         # the exported animation is that long, too
open(os.path.join(out, "scene.txt"), "w", encoding="utf-8").write(
    f"{len(meshes)} meshes, {sum(len(o.data.polygons) for o in meshes)} faces"
    + (f", animated from frame {anim[0]} to {anim[1]} ({(anim[1] - anim[0]) / scene.render.fps:.1f} s at {scene.render.fps} fps)" if anim else "")
    + "\n" + "\n".join(lines) + "\n")
if job.get("export") and meshes:
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, "model.glb"), export_format="GLB", export_apply=True,
                              export_animations=bool(anim), use_selection=False)
if job.get("save"):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "scene.blend"), compress=True)
# the look: the model from several angles, framed to its bounds, three lights if it has none, on a grey world
if job.get("look") and meshes:
    lo = Vector((1e9, 1e9, 1e9)); hi = Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    mid, rad = (lo + hi) / 2, max((hi - lo).length / 2, 1e-3)
    if not any(o.type == "LIGHT" for o in scene.objects):
        for name, at, energy in (("key", (1, -1, 1.2), 260), ("fill", (-1.2, -0.6, 0.6), 80), ("rim", (0, 1.3, 1), 180)):
            L = bpy.data.lights.new(name, "AREA"); L.energy = energy * rad * rad; L.size = rad * 2
            ob = bpy.data.objects.new(name, L); scene.collection.objects.link(ob)
            ob.location = mid + Vector(at).normalized() * rad * 4
            ob.rotation_euler = (mid - ob.location).to_track_quat("-Z", "Y").to_euler()
    scene.world = scene.world or bpy.data.worlds.new("look")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg: bg.inputs[0].default_value = (0.18, 0.18, 0.2, 1); bg.inputs[1].default_value = 0.35
    cam = bpy.data.objects.new("look-cam", bpy.data.cameras.new("look-cam")); scene.collection.objects.link(cam)
    cam.data.lens = 50
    scene.camera = cam
    scene.render.engine = "CYCLES"
    scene.cycles.samples = job.get("samples", 48)
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = job.get("size", 512)
    scene.render.film_transparent = False
    # the GPU named in the job (the films' card), else the CPU
    dev = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for kind in ("OPTIX", "CUDA"):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                ok = [d for d in prefs.devices if d.type == kind and job["gpu"].lower() in d.name.lower()]
                if ok:
                    for d in prefs.devices: d.use = d in ok
                    dev = f"{kind} {ok[0].name}"
                    break
            except Exception:
                pass
    except Exception:
        pass
    scene.cycles.device = "GPU" if dev != "CPU" else "CPU"
    fov = 2 * math.atan(18 / cam.data.lens)
    dist = rad / math.sin(fov / 2) * 1.08
    views = [(30, 20), (120, 20), (210, 20), (300, 20), (30, 70), (30, -10)]
    for i, (az, el) in enumerate(views[:job.get("angles", 6)]):
        a, e = math.radians(az), math.radians(el)
        cam.location = mid + Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) * dist
        cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(out, f"look-{i}.png")
        bpy.ops.render.render(write_still=True)
    json.dump({"device": dev, "seconds": round(time.time() - t0, 1)}, open(os.path.join(out, "look.json"), "w"))
'''


def _sheet(out: Path, n: int) -> Path | None:
    shots = [out / f"look-{i}.png" for i in range(n) if (out / f"look-{i}.png").exists()]
    if not shots:
        return None
    cols = 3 if len(shots) > 4 else len(shots)
    rows = -(-len(shots) // cols)
    ins = sum((["-i", str(s)] for s in shots), [])
    layout = "|".join(f"{'+'.join(['w0'] * (i % cols)) or '0'}_{'+'.join(['h0'] * (i // cols)) or '0'}" for i in range(len(shots)))
    sheet = out / "look.png"
    if len(shots) == 1:
        shutil.copy(shots[0], sheet)
    else:
        subprocess.run(["ffmpeg", "-y", "-v", "error", *ins, "-filter_complex",
                        f"xstack=inputs={len(shots)}:layout={layout}:fill=black", str(sheet)], check=True)
    for s in shots:
        s.unlink()
    return sheet


def run(script: Path | None, out: Path, inputs=(), look=True, export=True, save=True, angles=6, size=512, seed=1,
        log=print) -> dict:
    """Run a scene script (checked first) in a background Blender: out/model.glb, scene.blend, look.png, scene.txt."""
    exe = find()
    if not exe:
        raise SystemExit("Blender isn't installed here (or set JEVD_BLENDER to blender.exe); the 3D pieces load any .glb instead")
    if script:
        bad = check(Path(script).read_text(encoding="utf-8"))
        if bad:
            raise SystemExit("the script wasn't run:\n  " + "\n  ".join(bad))
    for i in inputs:
        if Path(i).suffix.lower() not in MODEL_EXT:
            raise SystemExit(f"{i}: Blender here reads {', '.join(MODEL_EXT)}")
    out = Path(out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        drv, jf = Path(td) / "driver.py", Path(td) / "job.json"
        drv.write_text(DRIVER, encoding="utf-8")
        jf.write_text(json.dumps({"out": str(out), "script": str(Path(script).resolve()) if script else None,
                                  "inputs": [str(Path(i).resolve()) for i in inputs], "look": look, "export": export,
                                  "save": save, "angles": angles, "size": size, "seed": seed,
                                  "gpu": os.environ.get("JEVD_BLENDER_GPU", "4080")}), encoding="utf-8")
        t0 = time.time()
        try:
            r = subprocess.run([str(exe), "-b", "--factory-startup", "-noaudio", "--python-exit-code", "1",
                                "--python", str(drv), "--", str(jf)], capture_output=True, text=True, encoding="utf-8",
                               errors="replace", timeout=TIMEOUT)
        except subprocess.TimeoutExpired:
            raise SystemExit(f"Blender didn't finish in {TIMEOUT} s")
    if r.returncode:
        err = [ln for ln in (r.stdout + r.stderr).splitlines() if "Error" in ln or "Traceback" in ln or "line " in ln]
        raise SystemExit("Blender failed:\n  " + "\n  ".join(err[-12:] or (r.stdout + r.stderr).splitlines()[-12:]))
    sheet = _sheet(out, angles) if look else None
    info = json.loads((out / "look.json").read_text()) if (out / "look.json").exists() else {}
    res = {"blender": str(exe), "seconds": round(time.time() - t0, 1), "device": info.get("device"),
           "model": str(out / "model.glb") if (out / "model.glb").exists() else None,
           "blend": str(out / "scene.blend") if (out / "scene.blend").exists() else None,
           "look": str(sheet) if sheet else None, "summary": (out / "scene.txt").read_text(encoding="utf-8")}
    log(res["summary"].rstrip())
    log(f"made in {res['seconds']} s" + (f", looked at on {res['device']}" if res["device"] else ""))
    for k in ("model", "blend", "look"):
        if res[k]:
            log(f"  {k}: {res[k]}")
    return res


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("where")
    p = sub.add_parser("check"); p.add_argument("script")
    p = sub.add_parser("run"); p.add_argument("script"); p.add_argument("--out", required=True)
    p.add_argument("--in", dest="inputs", action="append", default=[]); p.add_argument("--no-look", action="store_true")
    p.add_argument("--angles", type=int, default=6); p.add_argument("--size", type=int, default=512)
    p = sub.add_parser("look"); p.add_argument("model"); p.add_argument("--out", required=True)
    p.add_argument("--angles", type=int, default=6)
    a = ap.parse_args(argv)
    if a.cmd == "where":
        exe = find()
        print(exe or "Blender isn't installed here (set JEVD_BLENDER to blender.exe)")
        return
    if a.cmd == "check":
        bad = check(Path(a.script).read_text(encoding="utf-8"))
        print("\n".join(bad) if bad else "ok: it may run")
        sys.exit(1 if bad else 0)
    if a.cmd == "run":
        run(Path(a.script), Path(a.out), a.inputs, look=not a.no_look, angles=a.angles, size=a.size)
    else:
        run(None, Path(a.out), [a.model], export=False, save=False, angles=a.angles)


if __name__ == "__main__":
    main()
