"""Impact boundaries use repository files and the actual fingerprint functions."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import verify_editor_batch as workflow
import candidate
import editor_evidence


class DependencyTests(unittest.TestCase):
    def test_stopped_area_inputs_and_unknown_helpers(self):
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            def write(name, value):
                path = root / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(value, encoding="utf8")

            first = "tests/e2e/first.mjs"
            second = "tests/e2e/second.mjs"
            areas = {"first": (first, ("field/a",)), "second": (second, ("field/b",))}
            write(first, "import './shared.mjs'")
            write(second, "import './shared.mjs'")
            with patch.object(editor_evidence, "ROOT", root), patch.object(candidate, "ROOT", root):
                def keys(environment="host"):
                    return editor_evidence.area_identities(areas, environment)
                before = keys()
                write("src/studio/runtime-host/guest/boot.ts", "// gameplay feature")
                self.assertEqual(before, keys())
                write("tests/e2e/embedded-engine.mjs", "// product-only test")
                self.assertEqual(before, keys())
                write(first, "import './shared.mjs'\n// changed assertion")
                changed = keys()
                self.assertNotEqual(before["first"], changed["first"])
                self.assertEqual(before["second"], changed["second"])
                write("tests/e2e/shared.mjs", "// changed fixture")
                shared = keys()
                for name in areas:
                    self.assertNotEqual(shared[name], changed[name])
                    self.assertNotEqual(shared[name], keys("different host")[name])
                write(second, "import './first.mjs'")
                linked = keys()
                write(first, "// changed imported check")
                self.assertNotEqual(linked["second"], keys()["second"])
                write("src/studio/renderer/design-canvas.tsx", "// shared renderer")
                self.assertTrue(all(keys()[name] != shared[name] for name in areas))


if __name__ == "__main__":
    unittest.main()
