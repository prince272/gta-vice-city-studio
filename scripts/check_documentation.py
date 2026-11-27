"""Check local Markdown links and the specification's requirement index."""
from argparse import ArgumentParser
from collections import Counter
from pathlib import Path, PurePosixPath
import json
import posixpath
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
LINK = re.compile(r"""\]\(\s*(?:<([^>]+)>|((?:[^\s()]|\([^()]*\))+))(?:\s+["'][^"']*["'])?\s*\)""")
DEFINITION = re.compile(r"^ {0,3}\[[^\]]+\]:\s*(?:<([^>]+)>|(\S+))")
ANCHOR = re.compile(r"""<a\s+(?:id|name)=["']([^"']+)["']""", re.I)
HEADING = re.compile(r"^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$")
FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")
CODE_SPAN = re.compile(r"(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)")
SCREEN_GATE_A = re.compile(r"\bscreen gates? a\b|--gate(?:\s+|=)A\s+--screen\b", re.I)


def document_lines(text):
    fence = ""
    for number, line in enumerate(text.splitlines(), 1):
        mark = FENCE.match(line)
        if fence:
            if mark and mark[1].startswith(fence) and not mark[2].strip():
                fence = ""
        elif mark:
            fence = mark[1]
        else:
            yield number, line


def audit(root, files):
    paths = set(files)
    for file in files:
        paths.update(parent.as_posix() for parent in PurePosixPath(file).parents)
    anchors = {}
    references = []
    problems = []
    counts = Counter()
    for file in sorted(f for f in files if f.lower().endswith(".md")):
        anchors[file] = set()
        if not (root / file).is_file():
            problems.append(f"{file} is missing from the working tree")
            continue
        headings = Counter()
        for number, line in document_lines((root / file).read_text(encoding="utf-8-sig")):
            heading = HEADING.match(line)
            if heading:
                title = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading[1])
                slug = re.sub(r"[^\w -]", "", title.lower()).replace(" ", "-")
                suffix = headings[slug]
                anchors[file].add(f"{slug}-{suffix}" if suffix else slug)
                headings[slug] += 1
            line = CODE_SPAN.sub("", line)
            anchors[file].update(ANCHOR.findall(line))
            definition = DEFINITION.match(line)
            for link in ([definition] if definition else LINK.finditer(line)):
                references.append((file, number, link[1] or link[2]))

    for source, number, dest in references:
        url = urlsplit(dest)
        if url.scheme in {"https", "http", "mailto"} or dest.startswith("//"):
            counts["external"] += 1
            continue
        path = unquote(url.path)
        target = posixpath.normpath(posixpath.join(posixpath.dirname(source), path)) if path else source
        if url.scheme or path.startswith(("/", "\\")):
            error = "absolute or unsupported link"
        elif target.startswith("out/"):
            counts["localOutput"] += 1
            continue
        elif target.startswith("docs/local-state/"):
            counts["localState"] += 1
            continue
        elif target not in paths or not (root / target).exists():
            error = "missing repository target"
        elif target in anchors and url.fragment and unquote(url.fragment) not in anchors[target]:
            error = "missing Markdown anchor"
        else:
            counts["repository"] += 1
            continue
        problems.append(f"{source}:{number}: {error}: {dest}")

    return {"markdownFiles": len(anchors), "links": dict(sorted(counts.items())), "problems": problems}


def audit_delivery_mapping(root):
    sys.path.insert(0, str(root / "tools"))
    from installation import digest
    from requirement_stages import source_digest
    from studio import discover

    spec = root / "Prompt.md"
    lines = spec.read_text(encoding="utf-8-sig").splitlines()
    rows = discover(lines)
    coverage = json.loads((root / "docs/coverage.json").read_bytes())
    mapped = coverage["requirements"]
    problems = []
    for name in ("Prompt.md", "AGENTS.md", "Goal.txt", "README.md", "docs/development.md",
                 "docs/input-validation.md", "docs/continuation.md"):
        for number, line in enumerate((root / name).read_text(encoding="utf-8-sig").splitlines(), 1):
            if SCREEN_GATE_A.search(line):
                problems.append(f"{name}:{number}: use embedded Play verification for a screen checkpoint")
    if any(line.startswith("| Delivery phase |") for line in lines):
        problems.append("Prompt.md still includes the former delivery schedule")
    phase_keys = {f"A/phase/{number}" for number in range(1, 12)} | {"B/phase/12"}
    if phase_keys != {key for key in rows if "/phase/" in key}:
        problems.append("Prompt.md must preserve all twelve original delivery requirement IDs in the crosswalk")
    if coverage["specification"] != digest(spec):
        problems.append("docs/coverage.json refers to a different Prompt.md")
    if rows.keys() != {key for key in mapped if "/increment/" not in key}:
        problems.append("Prompt.md and docs/coverage.json requirement IDs differ")
    for key in rows.keys() & mapped.keys():
        row = rows[key]
        entry = mapped[key]
        if any(row.get(field) != entry.get(field) for field in ("gate", "source", "sameObligationAs")):
            problems.append(f"docs/coverage.json has a stale source mapping for {key}")
        for host, declaration in entry.get("delivery", {}).items():
            if (host not in row["targets"] or row.get("stageReviewRequired")
                    or declaration.get("assertions") != source_digest(row, lines)):
                problems.append(f"docs/coverage.json has an unreviewed delivery scope for {key} ({host})")
    return {"discovered": len(rows), "mapped": len(mapped), "problems": sorted(problems)}


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--tracked", action="store_true",
                        help="require the tracked file list to match the documentation under review")
    args = parser.parse_args()
    extra = [] if args.tracked else ["--others", "--exclude-standard"]
    inventory = subprocess.check_output(["git", "ls-files", "-z", "--cached", *extra], cwd=ROOT)
    files = {file.decode("utf-8") for file in inventory.split(b"\0") if file}
    if not args.tracked:
        # A working-tree deletion removes the source document from review. Any
        # remaining link to it is still checked and reported as a missing target.
        deleted = subprocess.check_output(["git", "ls-files", "-z", "--deleted"], cwd=ROOT)
        files.difference_update(file.decode("utf-8") for file in deleted.split(b"\0") if file)
    report = audit(ROOT, files)
    mapping = audit_delivery_mapping(ROOT)
    report["requirementMappings"] = {key: value for key, value in mapping.items() if key != "problems"}
    report["problems"].extend(mapping["problems"])
    print(json.dumps(report, indent=2))
    return int(bool(report["problems"]))


if __name__ == "__main__":
    raise SystemExit(main())
