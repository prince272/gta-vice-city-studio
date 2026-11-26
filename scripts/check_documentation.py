"""Check repository-local destinations and Markdown anchors without opening a network connection."""
from argparse import ArgumentParser
from collections import Counter
from pathlib import Path, PurePosixPath
import json
import posixpath
import re
import subprocess
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
# This archive is a byte-preserved historical handoff. Its Display Settings link
# identified a separate worktree belonging to the author of that observation.
ARCHIVED_WORKTREE = (
    "docs/continuation-through-2026-11-24.md",
    "../gta-vice-city-studio-editor-worktrees/design-previews/docs/continuation.md",
)
LINK = re.compile(r"""\]\(\s*(?:<([^>]+)>|((?:[^\s()]|\([^()]*\))+))(?:\s+["'][^"']*["'])?\s*\)""")
DEFINITION = re.compile(r"^ {0,3}\[[^\]]+\]:\s*(?:<([^>]+)>|(\S+))")
ANCHOR = re.compile(r"""<a\s+(?:id|name)=["']([^"']+)["']""", re.I)
HEADING = re.compile(r"^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$")
FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")
CODE_SPAN = re.compile(r"(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)")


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
        elif (source, target) == ARCHIVED_WORKTREE:
            counts["historicalWorktree"] += 1
            continue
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


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--tracked", action="store_true", help="exclude untracked, nonignored working-tree additions")
    args = parser.parse_args()
    extra = [] if args.tracked else ["--others", "--exclude-standard"]
    inventory = subprocess.check_output(["git", "ls-files", "-z", "--cached", *extra], cwd=ROOT)
    files = {file.decode("utf-8") for file in inventory.split(b"\0") if file}
    report = audit(ROOT, files)
    print(json.dumps(report, indent=2))
    return int(bool(report["problems"]))


if __name__ == "__main__":
    raise SystemExit(main())
