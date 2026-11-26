"""Index registered stopped journeys and link only matching evidence to each area."""
from collections import Counter

from studio import EDITOR_AREAS


def journey_index(receipts, matches):
    index = {}
    for name, (script, requirements) in EDITOR_AREAS.items():
        row = {
            "script": script,
            "requirements": ["A/" + key for key in requirements],
            "status": "NO MATCHING RUN",
        }
        if name in receipts:
            receipt = receipts[name]
            row["latestAttempt"] = {key: receipt[key] for key in
                                    ("outcome", "attempt", "candidate", "specification", "evidence", "seconds")
                                    if key in receipt}
        if name in matches:
            receipt = matches[name]
            row.update(status="TESTED", evidence=receipt["evidence"], sha256=receipt["sha256"],
                       gameplaySessionsStarted=receipt["gameplaySessionsStarted"])
        index[name] = row
    return index

def stock_counts(screens):
    counts = Counter()
    properties = set()
    for screen in screens:
        for owner in screen["rows"]:
            for panel in owner["inspector"].values():
                counts["panels"] += 1
                controls = list(panel["otherControls"])
                for field in panel["fields"]:
                    properties.add(field["id"])
                    counts["fields"] += 1
                    counts["nonemptyReadouts"] += bool(field.get("readout"))
                    controls.extend(field["controls"])
                counts["accessiblePickerButtonsChecked"] += len(panel.get("searchablePickerToggles", []))
                for control in controls:
                    counts["domControlOccurrences"] += 1
                    counts["disabledOccurrences"] += control["disabled"]
                    counts["nativeFormProxies"] += bool(control.get("nativeFormProxy"))
                    counts["ariaHiddenOccurrences"] += bool(control.get("ariaHidden"))
    return {**counts, "distinctPropertyIds": len(properties)}
