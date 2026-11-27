"""Contracts for a registered independent browser runner and its actual Web ZIP."""
import hashlib
import json
from pathlib import PurePosixPath
import stat
from urllib.parse import urlparse
import zipfile

from delivery_receipts import fingerprint, retained
from installation import digest
from storage import linked


# Register the actual independent browser runner here once export is implemented.
# The runner provides registrations(screen), run(screen, attempt, product_a,
# package), and validate(screen, result, product_a). None is an open obligation.
BROWSER_RUNNER = None


def artifact_identity(root, package, release):
    """Verify the actual ZIP, its extracted bytes, and release provenance."""
    artifact = package["zip"]
    if not retained(root, [artifact]):
        return None
    archive_path = root / artifact["path"]
    if archive_path.suffix.lower() != ".zip":
        return None
    extraction = root / package["extraction"]
    if extraction != extraction.resolve() or not extraction.is_relative_to(root / "out") or not extraction.is_dir():
        return None
    actual = {}
    for path in extraction.rglob("*"):
        if linked(path.lstat()):
            return None
        if path.is_file():
            actual[path.relative_to(extraction).as_posix()] = digest(path)
    seen = set()
    packaged = set()
    with zipfile.ZipFile(archive_path) as archive:
        for member in archive.infolist():
            name = member.filename.rstrip("/")
            normalized = PurePosixPath(name)
            if (not name or normalized.is_absolute() or normalized.as_posix() != name
                    or ".." in normalized.parts or "\\" in name or ":" in name or name.casefold() in seen
                    or stat.S_ISLNK(member.external_attr >> 16)):
                return None
            seen.add(name.casefold())
            if member.is_dir():
                continue
            if name not in actual:
                return None
            packaged.add(name)
            with archive.open(member) as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != actual[name]:
                    return None
    if not actual or set(actual) != packaged:
        return None
    manifest = package["manifest"]
    if (manifest["path"] not in actual or actual[manifest["path"]] != manifest["sha256"]
            or fingerprint(actual) != package["extractedSha256"]):
        return None
    content = json.loads((extraction / manifest["path"]).read_bytes())
    expected = {name: release[name] for name in ("authored", "runtime")}
    if type(content["schema"]) is not int or content["schema"] < 1 or content["release"] != expected:
        return None
    return package


def package_for_attempt(root, product_a):
    path = root / "docs/local-state/screen-development/web-zip-package.json"
    try:
        package = json.loads(path.read_bytes())
        return artifact_identity(root, package, product_a["release"])
    except (OSError, KeyError, TypeError, ValueError, zipfile.BadZipFile):
        return None


def validate_browser(root, screen, result, product_a, runner):
    try:
        parsed = urlparse(result["url"])
        return (parsed.scheme in {"http", "https"} and bool(parsed.hostname)
                and parsed.username is None and result["scope"] == screen
                and result["host"] == "Independent HTTP browser"
                and result["productA"] == product_a["identity"]
                and artifact_identity(root, result["package"], product_a["release"]) is not None
                and runner.validate(screen, result, product_a))
    except (OSError, KeyError, TypeError, ValueError, zipfile.BadZipFile):
        return False
