"""tools/blender.py: the safety check refuses what a scene script doesn't need, and lets modelling through.
A real Blender run happens only where Blender is installed (JEVD_BLENDER_RUN=1 to include it). python -m pytest tools/tests"""
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import blender  # noqa: E402

GOOD = '''
import bpy, bmesh, math, random
from mathutils import Vector
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.4, depth=0.9, location=(0, 0, 0.45))
cup = bpy.context.active_object
cup.name = "cup"
m = cup.modifiers.new("bevel", "BEVEL"); m.width = 0.02; m.segments = 3
mat = bpy.data.materials.new("glaze"); mat.use_nodes = True
mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.8, 0.3, 0.2, 1)
cup.data.materials.append(mat)
bpy.ops.object.shade_smooth()
for i in range(3):
    cup.rotation_euler.z = i * math.pi / 2
    cup.keyframe_insert("rotation_euler", frame=1 + i * 24)
'''

BAD = {
    "import os": "import os",
    "import subprocess as sp": "import subprocess",
    "from socket import socket": "import socket",
    "open('x.txt', 'w')": "open()",
    "exec('print(1)')": "exec()",
    "__import__('os')": "__import__()",
    "bpy.ops.wm.save_as_mainfile(filepath='x.blend')": "bpy.ops.wm.save_as_mainfile",
    "bpy.ops.preferences.addon_enable(module='x')": "bpy.ops.preferences",
    "bpy.ops.export_scene.gltf(filepath='x')": "bpy.ops.export_scene",
    "bpy.ops.render.render(write_still=True)": "bpy.ops.render.render",
    "bpy.app.handlers.frame_change_pre.append(print)": "bpy.app.handlers",
    "bpy.context.scene.render.filepath = 'C:/x'": ".filepath",
    "bpy.data.images.load('C:/x.png')": ".load",
    "img = bpy.data.images['a']; img.save()": ".save",
    "().__class__.__subclasses__()": "__class__",
    "from bpy import ops; ops.wm.quit_blender()": "bpy.ops.wm.quit_blender",
    "getattr(bpy.ops.wm, 'save_mainfile')()": "getattr()",
    "import bpy\nx = (": "syntax error",
}


class Check(unittest.TestCase):
    def test_a_modelling_script_passes(self):
        self.assertEqual(blender.check(GOOD), [])

    def test_refuses_what_a_scene_doesnt_need(self):
        for src, why in BAD.items():
            with self.subTest(src=src):
                bad = blender.check("import bpy\n" + src)
                self.assertTrue(bad, f"let through: {src}")
                self.assertIn(why, " ".join(bad))

    def test_reasons_carry_the_line(self):
        bad = blender.check("import bpy\n\nimport os\n")
        self.assertTrue(bad[0].startswith("line 3:"), bad)


@unittest.skipUnless(os.environ.get("JEVD_BLENDER_RUN") and blender.find(), "a real Blender run: JEVD_BLENDER_RUN=1")
class Run(unittest.TestCase):
    def test_build_a_model(self):
        with tempfile.TemporaryDirectory() as td:
            job = Path(td) / "job.py"
            job.write_text(GOOD, encoding="utf-8")
            r = blender.run(job, Path(td) / "out", angles=2, size=128, log=lambda *_: None)
            self.assertTrue(Path(r["model"]).stat().st_size > 1000)
            self.assertTrue(Path(r["look"]).exists() and Path(r["blend"]).exists())
            self.assertIn("cup (mesh)", r["summary"])
            self.assertIn("bevel", r["summary"])
            self.assertIn("animated from frame 1 to 49", r["summary"])      # its keyframes, not the scene's 250


if __name__ == "__main__":
    unittest.main()
