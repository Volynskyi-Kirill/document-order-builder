import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import scan


class ArchiveYears(unittest.TestCase):
    def test_skip_before_traversal(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for archive in scan.ROOTS:
                directory = root / archive
                if archive == "tov":
                    directory = directory / "nested"
                for year in ("2011", "2023", "2024", "2025"):
                    obj = directory / year / "3 Sample"
                    obj.mkdir(parents=True)
                    (obj / ("1.doc" if archive == "protocol" else "1.xls")).touch()
            iterdir = Path.iterdir

            def checked(folder):
                self.assertNotIn(folder.name, {"2011", "2023"})
                return iterdir(folder)

            with patch.object(Path, "iterdir", checked):
                for archive in scan.ROOTS:
                    found = [
                        (y, len(list(files)))
                        for _, y, files in scan.packages(root / archive, archive, 2024)
                    ]
                    self.assertEqual(sorted(found), [("2024", 1), ("2025", 1)])
            with patch.dict(os.environ, MIN_ARCHIVE_YEAR="2025"):
                self.assertEqual(scan.minimum_year(), 2025)
            with patch.dict(os.environ, MIN_ARCHIVE_YEAR="bad"):
                with self.assertRaises(ValueError):
                    scan.minimum_year()
