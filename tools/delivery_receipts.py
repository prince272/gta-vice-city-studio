"""Keep scoped decisions and their immutable acceptance attempts."""
import hashlib
import json
import re
import uuid

from development_evidence import BASELINE
from installation import digest
from storage import save


SCHEMA = "screen-delivery-v1"
ATTEMPT = re.compile(r"[0-9a-f]{32}")


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def file_proof(root, path):
    return {"path": path.relative_to(root).as_posix(), "sha256": digest(path)}


def retained(root, entries):
    if not isinstance(entries, list) or not entries:
        return False
    seen = set()
    try:
        for entry in entries:
            path = root / entry["path"]
            resolved = path.resolve()
            if not resolved.is_relative_to(root) or path != resolved or resolved in seen or digest(path) != entry["sha256"]:
                return False
            seen.add(resolved)
    except (KeyError, OSError, TypeError, ValueError):
        return False
    return True


class Decisions:
    def __init__(self, root, state):
        self.root = root
        self.index = state / "screen-development" / SCHEMA
        self.archive = root / "out/test-runs/product-gates" / SCHEMA

    def path(self, gate, screen):
        name = screen or "product"
        if (gate not in {"editor", "play", "A", "B", "sharedA", "sharedB", "final"} or screen == "product"
                or not re.fullmatch(r"[A-Za-z0-9_-]+", name)):
            raise ValueError("Invalid delivery receipt scope")
        return self.index / gate / (name + ".json")

    def attempt_path(self, attempt):
        if not isinstance(attempt, str) or not ATTEMPT.fullmatch(attempt):
            raise ValueError("Invalid delivery attempt")
        return self.archive / (attempt + ".json")

    def read(self, gate, screen=None):
        try:
            index = json.loads(self.path(gate, screen).read_bytes())
            attempt = index["attempt"]
            path = self.attempt_path(attempt)
            if path.resolve() != path:
                raise ValueError("Acceptance attempt is linked")
            raw = path.read_bytes()
            if hashlib.sha256(raw).hexdigest() != index["sha256"]:
                raise ValueError("Acceptance attempt hash differs")
            receipt = json.loads(raw)
            if (receipt["schema"], receipt["baseline"], receipt["verificationMode"], receipt["gate"],
                    receipt["screen"], receipt["attempt"]) != (SCHEMA, BASELINE, "acceptance", gate, screen, attempt):
                raise ValueError("Acceptance attempt scope differs")
            if receipt["status"] not in {"In Progress", "Verified", "Incomplete", "Blocked", "Failed", "Stale"}:
                raise ValueError("Invalid acceptance state")
            return dict(receipt, identity=index["sha256"])
        except FileNotFoundError:
            return {"status": "Stale"} if self.path(gate, screen).exists() else {}
        except (KeyError, TypeError, OSError, ValueError):
            return {"status": "Stale"}

    def begin(self, gate, screen=None):
        record = dict(schema=SCHEMA, baseline=BASELINE, verificationMode="acceptance", gate=gate,
                      screen=screen, attempt=uuid.uuid4().hex, status="In Progress")
        self.write(record)
        return record

    def write(self, record):
        path = self.attempt_path(record["attempt"])
        save(path, record)
        save(self.path(record["gate"], record["screen"]), dict(attempt=record["attempt"], sha256=digest(path)))
