"""Read-only change selection and stopped-area cache regression fixtures."""
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "tools")]
import candidate
import editor_evidence as evidence
import verify_editor_batch as workflow


class EditorChangeImpact(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        for module in (candidate, evidence, workflow.studio):
            self.enterContext(patch.object(module, "ROOT", self.root))
        self.areas = {n: (f"tests/e2e/{n}.mjs", ()) for n in ("first", "second", "third")}
        self.enterContext(patch.object(workflow.studio, "EDITOR_AREAS", self.areas))
        for script, _ in self.areas.values():
            self.write(script, "// private fixture")

    def write(self, name, content):
        target = self.root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")

    def identity(self):
        return evidence.area_identities(self.areas, {"full": "host", "lease": "lease"})

    def select(self, *args):
        with patch.object(sys, "argv", ["verify_editor_batch.py", "--changed", *args]), \
                patch.object(workflow.studio, "desktop_owner", side_effect=AssertionError("desktop started")), \
                patch.object(workflow.studio, "verify_editor", side_effect=AssertionError("receipt evaluated")), \
                redirect_stdout(StringIO()) as output:
            self.assertEqual(workflow.main(), 0)
        report = json.loads(output.getvalue())
        self.assertEqual(report["verification"], "NOT RUN")
        return report

    def test_computed_import_with_a_literal_prefix_invalidates_the_caller(self):
        self.write("tests/e2e/first.mjs", "const load = scenario => import('./' + scenario + '.mjs')")
        before = self.identity()
        self.write("tests/e2e/second.mjs", "export default false")
        after = self.identity()
        self.assertEqual(sorted(n for n in self.areas if before[n] != after[n]), ["first", "second"])
        self.assertEqual(self.select("--paths", "tests/e2e/second.mjs")["areas"], ["first", "second"])

    def test_shared_private_indirect_and_product_inputs_match_the_fingerprints(self):
        self.write("tests/e2e/first.mjs", "import './second.mjs'")
        self.write("tests/e2e/second.mjs", "export * from './geometry-field-journeys.mjs'")
        self.write("tests/e2e/geometry-field-journeys.mjs", "// registered helper")
        for path, expected in (
                ("tests/e2e/geometry-field-journeys.mjs", ["first", "second"]),
                ("tests/e2e/third.mjs", ["third"]),
                ("tests/e2e/new-fixture.py", list(self.areas)),
                ("src/studio/renderer/element-properties.tsx", list(self.areas)),
                ("tools/editor_imports.cjs", list(self.areas)),
                ("src/studio/runtime-host/guest/boot.ts", []),
                ("tools/product_gate.py", []),
                ("tools/browser_evidence.py", []),
                ("tools/web_zip/extract.py", []),
                ("tests/web_zip/independent-host.mjs", []),
                ("tools/control_inventory.py", []),
                ("tools/control_sites.cjs", []),
                ("tools/control_indirect.py", [])):
            with self.subTest(path=path):
                before = self.identity()
                self.write(path, "// changed")
                after = self.identity()
                self.assertEqual(sorted(n for n in self.areas if before[n] != after[n]), expected)
                self.assertEqual(self.select("--paths", path)["areas"], expected)

    def test_guest_only_rebuild_preserves_the_formal_stopped_editor_candidate(self):
        state = self.root / "docs/local-state"
        self.write("docs/coverage.json", '{"requirements":{}}')
        self.write("src/studio/runtime-host/server.cjs", "// shared host")
        self.write("src/studio/runtime-host/guest/boot.ts", "// initial guest")
        self.write("vite.guest.config.ts", "// initial guest build")
        self.write("out/studio-build/renderer/index.html", "unchanged renderer")
        self.write("out/studio-build/guest/index.html", "initial guest")

        def record_build():
            self.write("docs/local-state/studio-build.json", json.dumps(dict(
                inputs=candidate.inputs(), compiled=candidate.compiled(),
                renderer=dict(inputs=candidate.inputs(True), compiled=candidate.compiled(True)))))

        with patch.object(candidate, "STATE", state):
            record_build()
            stopped = candidate.verification_identity("editor")
            play = candidate.verification_identity("A")
            self.write("src/studio/runtime-host/guest/boot.ts", "// edited guest")
            self.write("vite.guest.config.ts", "// edited guest build")
            self.write("out/studio-build/guest/index.html", "rebuilt guest")
            record_build()

            self.assertTrue(candidate.current(True))
            self.assertTrue(candidate.current())
            self.assertEqual(candidate.verification_identity("editor"), stopped)
            self.assertNotEqual(candidate.verification_identity("A"), play)

            self.write("src/studio/runtime-host/server.cjs", "// edited shared host")
            self.assertNotEqual(candidate.verification_identity("editor"), stopped)
            self.write("src/studio/runtime-host/server.cjs", "// shared host")
            self.write("out/studio-build/renderer/index.html", "rebuilt renderer")
            record_build()
            self.assertNotEqual(candidate.verification_identity("editor"), stopped)

    def test_unknown_and_deleted_inputs_conservatively_select_inventory(self):
        self.assertEqual(self.select("--paths", "new-runtime.conf")["areas"], list(self.areas))
        (self.root / self.areas["first"][0]).unlink()
        report = self.select("--paths", "tests/e2e/first.mjs")
        self.assertEqual(report["areas"], list(self.areas))
        self.assertIn("missing", report["changes"][0]["reason"].lower())

    def test_shared_commonjs_helper_tracks_the_private_script_it_calls(self):
        self.write("tests/e2e/helper.cjs", "module.exports = () => import('./second.mjs')")
        before = self.identity()
        self.write("tests/e2e/second.mjs", "export const changed = true")
        after = self.identity()
        self.assertEqual(sorted(n for n in self.areas if before[n] != after[n]), list(self.areas))
        self.assertEqual(self.select("--paths", "tests/e2e/second.mjs")["areas"], list(self.areas))

    def installed_fixture(self):
        for name in ("electron", "playwright", "playwright-core", "pino", "@babel/parser"):
            self.write(f"node_modules/{name}/package.json", "{}")
        package = "node_modules/optional-plugin/index.js"
        self.write(package, "// installed dependency")
        return "src/studio/main/extension.mjs", package

    def test_new_host_package_or_computed_import_protects_installed_bytes(self):
        source, package = self.installed_fixture()
        self.write(source, '''
          const action = key === "asset:import" ? "open" : "close"
          assert.ok(next && next!==start,"Tab advances from "+start+" to a graph item")
          const example = "require('optional-plugin')"
          const another = 'export { action } from "optional-plugin"'
          /* import 'optional-plugin' */
          // import("optional-plugin")
        ''')
        scoped = set(evidence.runtime_packages())
        self.assertNotIn(self.root / package, scoped)
        self.assertIn(self.root / "node_modules/@babel/parser/package.json", scoped)
        for expression in ("import 'optional-plugin'", 'import thing from "optional-plugin/subpath"',
                           "export { thing } from 'optional-plugin'", "await import(plugin)",
                           "await import('optional-plugin')",
                           "const example = `value ${await import('optional-plugin')}`",
                           "await import('./' + suffix)", "require('optional-plugin')",
                           'const load = require; load("optional-plugin")', 'module["require"](plugin)',
                           'eval("require(plugin)")', "module.constructor._load('optional-plugin')",
                           "process.getBuiltinModule('module').register('optional-plugin')", "import { broken"):
            with self.subTest(expression=expression):
                self.write(source, expression)
                self.assertIn(self.root / package, set(evidence.runtime_packages()))
        self.write(source, "import 'node:fs'")
        with patch.object(evidence.subprocess, "run", side_effect=OSError("Node unavailable")):
            self.assertIn(self.root / package, set(evidence.runtime_packages()))
        (self.root / "node_modules/@babel/parser/package.json").unlink()
        self.assertIn(self.root / package, set(evidence.runtime_packages()))

    def test_followed_relative_source_and_tsx_invalidate_dependency_bytes(self):
        source, package = self.installed_fixture()
        self.write("src/core/shared.cjs", 'export { widget } from "optional-plugin"')
        self.write(source, 'require("../../core/shared.cjs")')
        self.assertIn(self.root / package, set(evidence.runtime_packages()))
        self.write("src/core/shared.cjs", 'import "../../node_modules/optional-plugin/index.js"')
        self.assertIn(self.root / package, set(evidence.runtime_packages()))
        self.write("src/core/shared.cjs", 'export const label = "require(plugin)"')
        self.assertNotIn(self.root / package, set(evidence.runtime_packages()))
        self.write("src/core/shared.cjs", 'require("./shared.cjs")')
        self.assertNotIn(self.root / package, set(evidence.runtime_packages()))
        self.write(source, 'import * as bridge from "node:module"; bridge.register("optional-plugin")')
        self.assertIn(self.root / package, set(evidence.runtime_packages()))
        self.write(source, 'import "node:fs"')
        self.write("src/studio/main/view.tsx", 'import "optional-plugin"; export default <div />')
        self.assertIn(self.root / package, set(evidence.runtime_packages()))
        (self.root / "src/studio/main/view.tsx").unlink()

    def test_runtime_package_closure_fingerprints_installed_dependencies_and_peers(self):
        source, package = self.installed_fixture()
        self.write(source, "import 'electron'")
        self.write("node_modules/electron/package.json", '{"dependencies":{"installed-helper":"1"}}')
        helper = "node_modules/installed-helper/index.js"
        self.write("node_modules/installed-helper/package.json", '{"peerDependencies":{"peer-plugin":"1"}}')
        self.write(helper, "export const version = 1")
        peer = "node_modules/peer-plugin/index.js"
        self.write("node_modules/peer-plugin/package.json", "{}")
        self.write(peer, "export const version = 1")
        installed = set(evidence.runtime_packages())
        self.assertIn(self.root / helper, installed)
        self.assertIn(self.root / peer, installed)
        self.assertNotIn(self.root / package, installed)
        original = candidate.tree(installed)
        before = evidence.area_identities(self.areas, {"full": original, "lease": original})
        self.write(helper, "export const version = 2")
        changed = candidate.tree(evidence.runtime_packages())
        after = evidence.area_identities(self.areas, {"full": changed, "lease": changed})
        self.assertTrue(all(before[name] != after[name] for name in self.areas))

    def test_git_selection_includes_both_rename_paths_staged_unstaged_and_untracked(self):
        def git(*args):
            subprocess.run(["git", *args], cwd=self.root, check=True, capture_output=True)
        git("init", "--quiet")
        self.write("README.md", "text")
        self.write(".gitignore", "out/\n")
        git("add", ".")
        git("-c", "user.name=Fixture", "-c", "user.email=qa@example.invalid", "commit", "-qm", "baseline")
        self.assertEqual(self.select()["areas"], [])
        git("mv", "README.md", "renamed document.md")
        self.write("tests/e2e/third.mjs", "// unstaged")
        self.write("tests/e2e/new fixture.py", "# untracked")
        self.write("out/ignored.txt", "ignored")
        paths = [item["path"] for item in self.select()["changes"]]
        self.assertCountEqual(paths, ["README.md", "renamed document.md", "tests/e2e/third.mjs",
                                      "tests/e2e/new fixture.py"])

    def test_invalid_paths_and_execution_modes_are_rejected(self):
        for args in (("--paths", "../outside"), ("--acceptance",), ("--paths", str(self.root))):
            with self.subTest(args=args), redirect_stderr(StringIO()), self.assertRaises(SystemExit) as error:
                self.select(*args)
            self.assertEqual(error.exception.code, 2)


if __name__ == "__main__":
    unittest.main()
