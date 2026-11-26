"""Check documented IPC and authoring command IDs without installing Studio dependencies."""
import ast
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def documented_commands(text, header):
    lines = iter(text.splitlines())
    if not any(line.startswith("| " + header + " |") for line in lines):
        raise ValueError(f"Missing {header} table")
    next(lines)
    rows = {}
    for line in lines:
        if not line.startswith("|"):
            break
        names, rule = line.strip("|").split("|", 1)
        for name in re.findall(r"`([\w-]+)`", names):
            if name in rows or not rule.strip():
                raise ValueError(f"Duplicate or undefined {header} behavior for {name}")
            rows[name] = rule.strip()
    return rows


def command_contracts():
    reference = (ROOT / "docs/input-validation.md").read_text(encoding="utf-8")
    host = (ROOT / "src/studio/main/index.cjs").read_text(encoding="utf-8")
    native = set(re.findall(r'^expose\("([\w-]+)"', host, re.MULTILINE))
    module = ast.parse((ROOT / "src/services/authoring.py").read_text(encoding="utf-8"))
    shared = next(node for node in module.body if isinstance(node, ast.Assign)
                  and any(isinstance(target, ast.Name) and target.id == "SHARED_COMMANDS" for target in node.targets))
    edits = set(ast.literal_eval(shared.value))
    apply = next(node for node in module.body if isinstance(node, ast.FunctionDef) and node.name == "apply")
    for node in ast.walk(apply):
        if isinstance(node, ast.Compare) and isinstance(node.left, ast.Name) and node.left.id == "command":
            for item in ast.walk(node.comparators[0]):
                if isinstance(item, ast.Constant) and isinstance(item.value, str):
                    edits.add(item.value)
    result = {}
    for title, actual in (("Native commands", native), ("Journal commands", edits)):
        documented = documented_commands(reference, title)
        if set(documented) != actual:
            raise ValueError(f"{title} require review: missing {sorted(actual - documented.keys())}, "
                             f"obsolete {sorted(documented.keys() - actual)}")
        result[title] = documented
    return result


if __name__ == "__main__":
    for title, entries in command_contracts().items():
        print(f"{title}: {len(entries)} documented IDs")
