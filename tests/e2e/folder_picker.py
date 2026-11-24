"""Drive only a native picker whose root owner belongs to the tested Studio."""
import ctypes
from ctypes import wintypes
import sys
import time

user32 = ctypes.WinDLL("user32", use_last_error=True)
user32.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT]
user32.GetAncestor.restype = wintypes.HWND
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
callback = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.SendMessageTimeoutW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM,
                                      wintypes.UINT, wintypes.UINT, ctypes.POINTER(ctypes.c_size_t)]


def find(pid, title_text, seen=None):
    matches = []

    @callback
    def visit(hwnd, _):
        root = user32.GetAncestor(hwnd, 3)  # GA_ROOTOWNER, including cross-process modal owners
        owner_pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(root, ctypes.byref(owner_pid))
        if root != hwnd and owner_pid.value == pid and user32.IsWindowVisible(hwnd):
            title, cls = ctypes.create_unicode_buffer(256), ctypes.create_unicode_buffer(64)
            user32.GetWindowTextW(hwnd, title, len(title))
            user32.GetClassNameW(hwnd, cls, len(cls))
            if seen is not None:
                seen.add((title.value,cls.value))
            if title.value == title_text and cls.value == "#32770":
                matches.append(hwnd)
        return True

    user32.EnumWindows(visit, 0)
    if len(matches) > 1:
        raise RuntimeError("Ambiguous native Studio folder picker")
    return next(iter(matches), None)


def drive(pid, operation, path, title="Installation Folder"):
    deadline = time.monotonic() + 15
    seen = set()
    while not (hwnd := find(pid, title, seen)):
        if time.monotonic() > deadline:
            raise RuntimeError(f"Native dialog {title!r} did not open in process {pid}: {seen}")
        time.sleep(0.1)
    controls = {}

    @callback
    def child(handle, _):
        cls = ctypes.create_unicode_buffer(64)
        user32.GetClassNameW(handle, cls, len(cls))
        if user32.IsWindowVisible(handle):
            controls[(user32.GetDlgCtrlID(handle), cls.value)] = handle
        return True

    # The shell populates the edit control shortly after creating its top-level dialog.
    filename = (1152 if title == "Installation Folder" else 1148, "Edit")
    while (2, "Button") not in controls or filename not in controls:
        if time.monotonic() > deadline:
            raise RuntimeError(f"Native dialog controls did not initialize: {list(controls)}")
        user32.EnumChildWindows(hwnd, child, 0)
        time.sleep(0.05)
    def cloaked(window):
        flags = wintypes.DWORD()
        ctypes.oledll.dwmapi.DwmGetWindowAttribute(wintypes.HWND(window), 14, ctypes.byref(flags), 4)
        return bool(flags.value)

    root = user32.GetAncestor(hwnd, 3)
    while cloaked(hwnd) != cloaked(root):
        if time.monotonic() > deadline:
            raise RuntimeError("The native picker and its Studio owner are visible on different desktops.")
        time.sleep(0.05)
    if operation == "select":
        text = ctypes.create_unicode_buffer(path)
        result = ctypes.c_size_t()
        if not user32.SendMessageTimeoutW(controls[filename], 0x000C, 0,
                ctypes.addressof(text), 2, 3000, ctypes.byref(result)):
            raise ctypes.WinError(ctypes.get_last_error())
    elif operation != "cancel":
        raise ValueError("Unknown folder-picker action")
    button = controls[(1 if operation == "select" else 2, "Button")]
    if not user32.PostMessageW(button, 0x00F5, 0, 0):  # BM_CLICK on the actual dialog button
        raise ctypes.WinError(ctypes.get_last_error())
    while find(pid, title) == hwnd:
        if time.monotonic() > deadline:
            raise RuntimeError("Native folder dialog did not acknowledge the button")
        time.sleep(0.1)


if __name__ == "__main__":
    drive(int(sys.argv[1]), sys.argv[2], sys.argv[3], *sys.argv[4:])
