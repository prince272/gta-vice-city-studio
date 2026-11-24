"""Create a sibling worktree at the actual tracked and nonignored working state."""
import argparse
import os
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def snapshot(destination):
    destination = destination.resolve()
    if destination.exists() or destination.is_relative_to(ROOT) or ROOT.is_relative_to(destination):
        raise SystemExit("Choose a new directory outside the candidate checkout.")
    def git(*args, env=None):
        return subprocess.check_output(["git", *args], cwd=ROOT, env=env, text=True).strip()

    # The temporary index includes local edits, additions and deletions without
    # touching HEAD or the integration owner's staging area.
    with tempfile.TemporaryDirectory() as folder:
        env = {**os.environ, "GIT_INDEX_FILE": str(Path(folder) / "index")}
        head = git("rev-parse", "HEAD")
        git("read-tree", head, env=env)
        git("add", "-A", "--", ".", env=env)
        tree = git("write-tree", env=env)
        base = git("commit-tree", tree, "-p", head, "-m", "Isolated Vice City Studio batch baseline", env=env)
    git("worktree", "add", "--detach", str(destination), base)
    print(f"Worktree {destination}\nIntegration baseline {base}\nReview git diff {base} before integration.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    snapshot(parser.parse_args().directory)
