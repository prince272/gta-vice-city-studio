"""Active evidence namespace for screen-by-screen development."""
import json


BASELINE = "screen-development-v1"


def evidence_path(state, name):
    return state / "screen-development" / name


def evidence_report(state, name):
    path = evidence_path(state, name)
    if not path.exists():
        return {}
    report = json.loads(path.read_bytes())
    if not isinstance(report, dict) or report.get("baseline") != BASELINE:
        raise ValueError(f"Evidence does not belong to {BASELINE}: {path}")
    return report
