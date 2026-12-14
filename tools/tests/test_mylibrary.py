"""Your library (tools/mylibrary.py): brand kit, media, styles, sharing and what a chat turn is told. Offline: a
temporary workspace, no network (the link-reference jobs run yt-dlp and a browser, so they're tested by hand)."""
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import mylibrary as ml  # noqa: E402
import projects as pj  # noqa: E402

PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00"
       b"\x00\x0cIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82")


class Library(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.saved = (ml.PROFILES, pj.PROJECTS, pj.PROFILES)
        ml.PROFILES = pj.PROFILES = root / "profiles"
        pj.PROJECTS = root / "projects"

    def tearDown(self):
        ml.PROFILES, pj.PROJECTS, pj.PROFILES = self.saved
        self.tmp.cleanup()

    def add(self, owner, name, data=PNG, **kw):
        return ml.add_media(owner, name, io.BytesIO(data), len(data), **kw)

    def test_brand_is_validated(self):
        b = ml.set_brand("Jed", {"name": "Halden Coffee", "colours": {"bg": "#f4f1ea", "ink": "#1a1a1a", "accent": "red",
                                                                      "nonsense": "#000000"},
                                 "fonts": {"display": "Fraunces<script>", "body": "Inter"}, "logos": ["missing.png"]})
        self.assertEqual(b["colours"], {"bg": "#f4f1ea", "ink": "#1a1a1a"})        # bad colour and unknown role dropped
        self.assertEqual(b["fonts"]["display"], "Frauncesscript")
        self.assertEqual(b["logos"], [])                                         # only files in their media
        self.add("Jed", "halden-logo.png")
        self.assertEqual(ml.set_brand("Jed", {"logos": ["halden-logo.png"]})["logos"], ["halden-logo.png"])
        self.assertTrue(ml.has_brand(ml.brand("jed")))                            # names are case-blind

    def test_media_tags_and_names(self):
        m = self.add("jed", "Harbour_Latte-art.png")
        self.assertEqual(m["kind"], "image")
        self.assertIn("harbour", m["tags"])
        self.assertEqual(ml.set_media("jed", "Harbour_Latte-art.png", {"tags": "Latte, Harbour!, latte"})["tags"],
                         ["latte", "harbour"])
        with self.assertRaises(ValueError):
            self.add("jed", "../evil.png")
        with self.assertRaises(ValueError):
            self.add("jed", "run.exe")
        with self.assertRaises(ValueError):                                      # cut short
            ml.add_media("jed", "short.png", io.BytesIO(PNG[:10]), len(PNG))
        self.assertNotIn("short.png", ml.media("jed"))
        self.add("jed", "logo.png")
        ml.set_brand("jed", {"logos": ["logo.png"]})
        ml.drop_media("jed", "logo.png")
        self.assertEqual(ml.brand("jed")["logos"], [])                           # a dropped file leaves the brand kit

    def test_style_from_a_film_project(self):
        p = pj.create("jed", "Halden launch", "A teaser", "film")
        pj.update(p, {"scheme": "midnight-pro", "sound": "medium", "format": "9:16", "length": 15})
        pj.save(p)
        s = ml.style_from_project("jed", p["id"], "Halden teasers")
        self.assertEqual(s["kind"], "film")
        self.assertEqual(s["picks"]["format"], "9:16")
        self.assertIn("film.html", s["files"])                                   # the film kept to start the next from
        self.assertIn("Colour scheme: midnight-pro", s["card"])
        with self.assertRaises(PermissionError):
            ml.style_from_project("sam", p["id"])
        s2 = ml.style_from_project("jed", p["id"], "Halden teasers")             # same name: a new id, not an overwrite
        self.assertNotEqual(s["id"], s2["id"])

    def test_one_default_per_kind(self):
        p = pj.create("jed", "Site", "", "site")
        a = ml.style_from_project("jed", p["id"], "A")
        b = ml.style_from_project("jed", p["id"], "B")
        ml.set_style("jed", a["id"], {"default": True})
        ml.set_style("jed", b["id"], {"default": True})
        self.assertFalse(ml.style("jed", a["id"])["default"])
        self.assertEqual(ml.picker("jed", "site")["default"], f"jed/{b['id']}")
        self.assertEqual(ml.picker("jed", "film")["styles"], [])                 # a site style isn't offered for a film

    def test_sharing(self):
        p = pj.create("jed", "Site", "", "site")
        a = ml.style_from_project("jed", p["id"], "A")
        b = ml.style_from_project("jed", p["id"], "B")
        with self.assertRaises(PermissionError):
            ml.can_use("sam", f"jed/{a['id']}")
        ml.share("jed", "Sam", a["id"])
        self.assertEqual(ml.can_use("sam", f"jed/{a['id']}"), ("jed", a["id"]))
        with self.assertRaises(PermissionError):
            ml.can_use("sam", f"jed/{b['id']}")
        sw = ml.shared_with("sam")
        self.assertEqual([s["id"] for s in sw[0]["styles"]], [a["id"]])
        self.assertIsNone(sw[0]["brand"])                                        # one style shared, not the brand kit
        ml.share("jed", "sam", "*")
        self.assertEqual(len(ml.shared_with("sam")[0]["styles"]), 2)
        self.assertIn(f"jed/{b['id']}", [s["ref"] for s in ml.picker("sam", "site")["styles"]])
        ml.share("jed", "sam", "*", on=False)
        ml.share("jed", "sam", a["id"], on=False)
        self.assertEqual(ml.shared_with("sam"), [])
        with self.assertRaises(ValueError):
            ml.share("jed", "jed", "*")                                          # not with yourself
        ml.drop_style("jed", a["id"])
        self.assertEqual(ml.shares("jed")["to"], {})

    def test_project_pick_and_job(self):
        self.add("jed", "halden-logo.png", tags=["logo"])
        self.add("jed", "harbour.png", tags=["harbour", "boats"], note="the view from the roastery")
        ml.set_brand("jed", {"name": "Halden Coffee", "colours": {"bg": "#f4f1ea", "accent": "#c2410c"},
                             "fonts": {"display": "Fraunces", "body": "Inter"}, "voice": "Warm and plain.",
                             "logos": ["halden-logo.png"]})
        p = pj.create("jed", "Halden site", "", "site")
        s = ml.style_from_project("jed", p["id"], "House style")
        with self.assertRaises(PermissionError):
            pj.update(pj.create("sam", "x", "", "site"), {"mylib": {"style": f"jed/{s['id']}"}})
        pj.update(p, {"mylib": {"style": f"jed/{s['id']}", "brand": True, "media": True}})
        pj.save(p)
        self.assertEqual(pj.load(p["id"])["mylib"]["style"], f"jed/{s['id']}")
        assets = pj.work_dir(p["id"]) / "assets"
        text = ml.job_section(pj.load(p["id"]), assets)
        self.assertIn("Halden Coffee", text)
        self.assertIn("accent #c2410c", text)
        self.assertIn("assets/brand-halden-logo.png", text)
        self.assertIn("not the name typed as text", text)
        self.assertTrue((assets / "brand-halden-logo.png").exists())             # the logo is in the project already
        self.assertIn("House style", text)
        self.assertIn("harbour, boats", text)
        self.assertIn("never over what their new message asks", text)
        ml.drop_style("jed", s["id"])                                            # removed later: the turn still runs
        self.assertIn("removed or unshared", ml.job_section(pj.load(p["id"]), assets))
        self.assertEqual(ml.job_section({"owner": "jed", "mylib": {}}), "")

    def test_job_goes_before_their_message(self):
        # the runner inserts the section before "Their new message:" in every kind of job
        for t in (pj.JOB, pj.FILM_JOB, pj.PRINT_JOB, pj.VIDEO_JOB_TEXT):
            self.assertEqual(t.count("\n\nTheir new message:"), 1)

    def test_cards_from_measures(self):
        a = {"duration": 30.0, "w": 1080, "h": 1920, "pace": {"shots": 12, "average": 2.5, "shortest": 0.8, "longest": 5.0,
             "cuts_per_minute": 22.0, "transitions": {"cut": 10, "dissolve": 1}}, "palette": [["#101010", 0.5], ["#ff5500", 0.2]],
             "music": {"bpm": 120.0, "cuts_on_beat": 8, "cuts": 11, "drops": [{"at": 12.0}]},
             "text": [{"h": 0.08}, {"h": 0.06}], "shots": [{"look": {"key": "dark"}, "camera": {"moves": [{"move": "push_in"}]}}]}
        card = ml.video_card("Night reel", "https://example.com/v", a, "# x\n\nshots\n\n## Rebuilding it\n...")
        for want in ("every 2.5 s", "22 changes a minute", "120 BPM", "8 of 11", "dark-key", "`#ff5500`",
                     "Never copy its footage"):
            self.assertIn(want, card)
        self.assertNotIn("Rebuilding", card)
        site = ml.site_card("Acme", "https://acme.test", {"text": ["#111111"], "backgrounds": ["#ffffff"], "buttons": ["#0055ff"],
                                                         "fonts": ["Söhne"]})
        self.assertIn("`#0055ff`", site)
        self.assertIn("Never copy its words", site)

    def test_logo_shape(self):
        svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 96"><text>Ember</text></svg>'
        self.add("jed", "ember-logo.svg", svg)
        sq = b'<svg xmlns="http://www.w3.org/2000/svg" width="64px" height="64px"></svg>'
        self.add("jed", "mark.svg", sq)
        self.assertIn("wide wordmark, 320x96: 3.3 to 1; at 40 px high it is 133 px wide", ml.logo_shape(ml.media_path("jed", "ember-logo.svg")))
        self.assertIn("square-ish mark, 64x64", ml.logo_shape(ml.media_path("jed", "mark.svg")))
        self.assertIn("1x1", ml.logo_shape(self.png_path()))
        ml.set_brand("jed", {"name": "Ember", "logos": ["ember-logo.svg"]})
        p = pj.create("jed", "S", "", "site")
        pj.update(p, {"mylib": {"brand": True}})
        text = ml.job_section(p, pj.work_dir(p["id"]) / "assets")
        self.assertIn("assets/brand-ember-logo.svg (wide wordmark", text)
        self.assertIn("never a square box", text)

    def png_path(self):
        self.add("jed", "dot.png")
        return ml.media_path("jed", "dot.png")

    def test_style_targets(self):
        s = {"measures": {"pace": {"average": 2.6, "transitions": {"cut": 9, "flash": 3, "fade_in": 0}}, "music": {"bpm": 124.0}}}
        t = ml.style_targets(s)
        self.assertIn("2.6 s (between 2.1 and 3.1 s)", t[0])
        self.assertIn("cut 75%, flash 25%", t[1])
        self.assertNotIn("fade", t[1])
        self.assertIn("124 BPM", t[2])
        self.assertEqual(ml.style_targets({"measures": {}}), [])

    def test_video_or_site_link(self):
        for u in ("https://www.youtube.com/watch?v=x", "https://youtu.be/x", "https://vimeo.com/1", "https://a.test/clip.mp4",
                  "https://commons.wikimedia.org/wiki/File:Talk.webm"):
            self.assertTrue(ml._looks_like_video(u), u)
        for u in ("https://halden.coffee/", "https://stripe.com/pricing"):
            self.assertFalse(ml._looks_like_video(u), u)


if __name__ == "__main__":
    unittest.main()
