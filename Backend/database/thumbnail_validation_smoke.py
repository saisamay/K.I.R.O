import tempfile
import unittest
from pathlib import Path

from PIL import Image

from plan_thumbnails import plan


class ThumbnailPlanTests(unittest.TestCase):
    def setUp(self):
        self.row = {
            "source": "creator", "status": "approved", "gameId": "mog-" + "a" * 64,
            "activeVersionId": "2", "sourceHash": "b" * 64, "publicationId": "c" * 64,
        }

    def test_backfill_uses_the_active_version_and_checks_the_capture(self):
        job = plan([self.row])["jobs"][0]
        self.assertEqual(job["status"], "capture-needed")
        self.assertTrue(job["objectPath"].endswith("2-" + "b" * 64 + ".webp"))
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            image = root / job["objectPath"]
            image.parent.mkdir(parents=True)
            Image.new("RGB", (480, 270), "blue").save(image)
            validated = plan([self.row], root)["jobs"][0]
            self.assertEqual(validated["status"], "validated-local")
            thumbnail = validated["thumbnail"]
            self.assertEqual(thumbnail["mimeType"], "image/webp")
            self.assertEqual(len(thumbnail["sha256"]), 64)
            self.assertEqual(plan([{**self.row, "thumbnail": thumbnail}])["jobs"], [])
            Image.new("RGB", (480, 270), "blue").save(image, format="PNG")
            self.assertEqual(plan([self.row], root)["jobs"][0]["status"], "invalid-local")

    def test_official_and_archived_games_are_not_scheduled(self):
        self.assertEqual(plan([{**self.row, "status": "archived"}, {"source": "builtin"}])["jobs"], [])
        with self.assertRaises(ValueError):
            plan([{**self.row, "publicationId": "../out"}])


if __name__ == "__main__":
    unittest.main()
