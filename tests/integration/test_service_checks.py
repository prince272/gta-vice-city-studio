"""Drive actual Python and Node children in disposable verifier fault fixtures."""
from contextlib import redirect_stdout
import io
import json
from pathlib import Path
from types import SimpleNamespace
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
import service_checks as checks
import product_gate


class ServiceChecks(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()

    def fixture(self, name, source):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(source, encoding="utf-8")
        return checks.Suite("fixture", "Isolated fixture", name, ())

    def test_unittest_summary_verdicts_and_private_output(self):
        prefix = "import unittest\nclass Case(unittest.TestCase):\n"
        for body, expected in (
            (" def test_ok(self): pass", ("PASS", "CHECK_PASSED", 1)),
            (" def test_bad(self): self.fail('sensitive-fixture-marker')", ("FAIL", "CHECK_PROCESS_FAILED", 1)),
            (" @unittest.skip('fixture')\n def test_skipped(self): pass", ("BLOCKED", "CHECK_INCOMPLETE", 1)),
            (" pass", ("BLOCKED", "CHECK_NO_TESTS", 0)),
        ):
            with self.subTest(body=body):
                suite = self.fixture("sample.py", prefix + body + "\nunittest.main()")
                result = checks.run_suite(suite, self.root)
                self.assertEqual((result["status"], result["id"], result["tests"]), expected)
                if result["status"] == "FAIL":
                    self.assertEqual(result["location"], {"file": "sample.py", "line": 3})
                self.assertNotIn("sensitive-fixture-marker", json.dumps(result))
                self.assertNotIn(str(self.root), str(result))

    def test_missing_summary_or_executable_and_timeout(self):
        suite = self.fixture("sample.py", "print('output only')")
        self.assertEqual(checks.run_suite(suite, self.root)["id"], "CHECK_SUMMARY_MISSING")
        with patch.object(checks.Suite, "command", return_value=[str(self.root / "no-executable")]):
            self.assertEqual(checks.run_suite(suite, self.root)["id"], "CHECK_LAUNCH_FAILED")
        self.fixture("sample.py", "import time\ntime.sleep(30)")
        self.assertEqual(checks.run_suite(suite, self.root, timeout=0.15)["id"], "CHECK_TIMEOUT")
        (self.root / suite.script).unlink()
        self.assertEqual(checks.run_suite(suite, self.root)["id"], "CHECK_SCRIPT_MISSING")

    def test_node_empty_file_is_not_a_test_and_skips_do_not_pass(self):
        for body, expected in (
                ("", "CHECK_NO_TESTS"), ("test.skip('unfinished', () => {})", "CHECK_INCOMPLETE"),
                ("test.todo('later')", "CHECK_INCOMPLETE"), ("test('runnable', () => {})", "CHECK_PASSED"),
                ("test('runnable', () => {throw Error('fixture')})", "CHECK_PROCESS_FAILED")):
            with self.subTest(expected=expected):
                suite = self.fixture("nested/sample.test.mjs", "import test from 'node:test'\n" + body)
                result = checks.run_suite(suite, self.root)
                self.assertEqual(result["id"], expected)
                if result["status"] == "FAIL":
                    self.assertEqual(result["location"], {"file": suite.script, "line": 2})

    def test_product_witness_requires_all_registered_input_hashes(self):
        suite = checks.Suite("target", "fixture", "sample.py", ("source.py",))
        with patch.object(product_gate, "ROOT", self.root):
            self.fixture(suite.script, "print('fixture')")
            record = product_gate.service_witness(suite, {"status": "PASS", "exitCode": 0})
            self.assertEqual((record["status"], record["inputs"]["source.py"]), ("BLOCKED", None))
            self.fixture("source.py", "# present")
            self.assertEqual(product_gate.service_witness(suite, {"status": "PASS"})["status"], "PASS")
            self.assertEqual(product_gate.service_witness(suite, {"status": "BLOCKED"})["status"], "BLOCKED")

    def test_product_gate_rejects_unregistered_suite_before_launch(self):
        self.fixture("tests/integration/test_new.py", "raise AssertionError('must never be launched')")
        with (patch.object(product_gate, "ROOT", self.root),
              patch.object(product_gate, "inventory") as inventory,
              self.assertRaisesRegex(ValueError, "prerequisites are incomplete")):
            delivery = SimpleNamespace(execution_blockers=lambda gate, screen: checks.unregistered_tests(self.root))
            product_gate.verify_ready("attempt", delivery, None)
        inventory.assert_not_called()

    def test_report_keeps_independent_results_and_fails_on_unregistered_tests(self):
        passed = self.fixture("tests/integration/test_ok.py",
                              "import unittest\nclass C(unittest.TestCase):\n def test_ok(self): pass\nunittest.main()")
        self.fixture("scripts/test_new.py", "raise SystemExit('must never be executed')")
        missing = checks.Suite("missing", "", "tests/integration/test_missing.py", ())
        run = checks.run_suite
        with (patch.object(checks, "ROOT", self.root), patch.object(checks, "SUITES", (passed, missing)),
              patch.object(checks, "run_suite", side_effect=lambda s: run(s, self.root))):
            output = io.StringIO()
            with redirect_stdout(output):
                self.assertEqual(checks.check([], json_output=True), 1)
            report = json.loads(output.getvalue())
            self.assertEqual(report["unregisteredTests"], ["scripts/test_new.py"])
            self.assertEqual([r["status"] for r in report["suites"]], ["PASS", "BLOCKED"])

    def test_repository_registration(self):
        self.assertEqual(checks.unregistered_tests(checks.ROOT), [])
        self.assertEqual(len({s.name for s in checks.SUITES}), len(checks.SUITES))
        self.assertEqual(len({s.script for s in checks.SUITES}), len(checks.SUITES))


if __name__ == "__main__":
    unittest.main()
