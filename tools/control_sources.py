"""Read the static HTML entries and Python product/maintenance input boundaries."""
import ast
from html.parser import HTMLParser
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SERVICE_ENTRIES = {
    "authoring": {"apply", "open_record", "verify_record", "read_authoring_json", "caption_publication", "validate_element_clipboard"},
    "caption_mode_migration": {"local_caption_modes"},
    "connect": {"directory_identity", "validate", "initialize", "refresh_dictionaries"},
    "gxt": {"discover", "main_strings", "authored_main"},
    "image_resources": {"verify_dictionary", "validate_dictionary", "validate_reference"},
    "imported_images": {"stage", "decode", "publish_image", "validate_asset"},
    "installation": {"inventory", "archive", "textures", "verified_english"},
    "storage": {"save"},
    "upgrade_saved_project": {"upgrade_records"},
    "visual_hierarchy": {"validate_record"},
    "windows-picker": {"pick"},
}
FILE_METHODS = {"open", "read", "write", "read_bytes", "read_text", "write_bytes", "write_text",
                "iterdir", "glob", "rglob", "stat", "lstat", "unlink", "mkdir", "rename"}
DECODERS = {"json.load", "json.loads", "base64.b64decode", "zlib.decompressobj", "struct.unpack",
            "struct.unpack_from", "struct.iter_unpack"}


class HtmlInputs(HTMLParser):
    def __init__(self, file, sites):
        super().__init__()
        self.file = file
        self.sites = sites

    def handle_starttag(self, tag, pairs):
        attrs = dict(pairs)
        if (tag not in ("a", "button", "canvas", "dialog", "form", "input", "option", "select", "textarea")
                and not {"tabindex", "contenteditable", "draggable"} & attrs.keys()
                and not any(key.startswith("on") for key in attrs)):
            return
        line, column = self.getpos()
        self.sites.append(dict(path=self.file, line=line, column=column + 1, owner="(document)", kind="html-control",
                               name=tag, attributes=list(attrs), bindings=attrs))


class PythonInputs(ast.NodeVisitor):
    def __init__(self, file, source, sites):
        self.file = file
        self.lines = source.splitlines()
        self.sites = sites
        self.owner = "(module)"

    def record(self, node, kind, name, **props):
        # CPython AST columns count UTF-8 bytes. Publish a human-readable source column.
        column = len(self.lines[node.lineno - 1].encode("utf-8")[:node.col_offset].decode("utf-8")) + 1
        self.sites.append(dict(path=self.file, line=node.lineno, column=column, owner=self.owner, kind=kind, name=name, **props))

    def visit_FunctionDef(self, node):
        outer, self.owner = self.owner, node.name
        if node.name in SERVICE_ENTRIES.get(Path(self.file).stem, ()):
            self.record(node, "python-service", node.name, attributes=[arg.arg for arg in node.args.args + node.args.kwonlyargs])
        self.generic_visit(node)
        self.owner = outer

    def visit_Subscript(self, node):
        if ast.unparse(node.value) == "sys.argv":
            self.record(node, "python-cli", "sys.argv", event=ast.unparse(node.slice))
        self.generic_visit(node)

    def visit_Call(self, node):
        callee = ast.unparse(node.func)
        method = node.func.attr if isinstance(node.func, ast.Attribute) else callee
        if method in ("add_argument", "add_parser") or callee == "sys.stdin.read":
            kind = "python-cli"
        elif callee in DECODERS or method == "decode" or callee in ("read_authoring_json", "main_strings", "textures"):
            kind = "python-decode"
        elif (method in FILE_METHODS or method == "replace" and len(node.args) == 1
              or callee in {"shutil.copyfile", "tempfile.mkstemp", "tempfile.NamedTemporaryFile", "os.fdopen", "os.replace",
                            "hashlib.file_digest", "os.walk", "Path"}):
            kind = "python-file"
        else:
            self.generic_visit(node)
            return
        self.record(node, kind, callee[:200], event=", ".join(ast.unparse(arg) for arg in node.args)[:200])
        self.generic_visit(node)


def discover():
    # Studio service code, its supported installation/upgrade inputs and the public
    # developer CLI. Generated engine sources, QA scripts and test fixtures are separate.
    base = ROOT / "src"
    paths = [*base.rglob("*.html"), *base.rglob("*.py"),
             *(ROOT / "tools" / name for name in ("gxt.py", "installation.py", "storage.py", "studio.py", "upgrade_saved_project.py"))]
    files = []
    sites = []
    for path in sorted(paths):
        file = path.relative_to(ROOT).as_posix()
        files.append(file)
        source = path.read_text(encoding="utf-8")
        if path.suffix == ".html":
            parser = HtmlInputs(file, sites)
            parser.feed(source)
            parser.close()
        else:
            PythonInputs(file, source, sites).visit(ast.parse(source, filename=file))
    return dict(files=files, sites=sites)


if __name__ == "__main__":
    print(json.dumps(discover(), separators=(",", ":")))
