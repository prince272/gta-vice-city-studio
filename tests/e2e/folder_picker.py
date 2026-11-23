"""Drive only the native folder dialog owned by this test's Electron process."""
import ctypes
from ctypes import wintypes
import sys
import time

user32 = ctypes.WinDLL("user32", use_last_error=True)
callback = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.SendMessageTimeoutW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM,
                                      wintypes.UINT, wintypes.UINT, ctypes.POINTER(ctypes.c_size_t)]


def find(pid):
    matches = []

    @callback
    def visit(hwnd, _):
        owner = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner))
        if owner.value == pid and user32.IsWindowVisible(hwnd):
            title, cls = ctypes.create_unicode_buffer(256), ctypes.create_unicode_buffer(64)
            user32.GetWindowTextW(hwnd, title, len(title))
            user32.GetClassNameW(hwnd, cls, len(cls))
            if title.value == "Installation Folder" and cls.value == "#32770":
                matches.append(hwnd)
        return True

    user32.EnumWindows(visit, 0)
    if len(matches) > 1:
        raise RuntimeError("Ambiguous native Studio folder picker")
    return next(iter(matches), None)


def drive(pid, operation, path):
    deadline = time.monotonic() + 15
    while not (hwnd := find(pid)):
        if time.monotonic() > deadline:
            raise RuntimeError("Native dialog did not open")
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
    while (2, "Button") not in controls or (1152, "Edit") not in controls:
        if time.monotonic() > deadline:
            raise RuntimeError("Native folder controls did not initialize")
        user32.EnumChildWindows(hwnd, child, 0)
        time.sleep(0.05)
    if operation == "select":
        text = ctypes.create_unicode_buffer(path)
        result = ctypes.c_size_t()
        if not user32.SendMessageTimeoutW(controls[(1152, "Edit")], 0x000C, 0,
                ctypes.addressof(text), 2, 3000, ctypes.byref(result)):
            raise ctypes.WinError(ctypes.get_last_error())
    elif operation != "cancel":
        raise ValueError("Unknown folder-picker action")
    button = controls[(1 if operation == "select" else 2, "Button")]
    if not user32.PostMessageW(button, 0x00F5, 0, 0):  # BM_CLICK on the actual dialog button
        raise ctypes.WinError(ctypes.get_last_error())
    while find(pid) == hwnd:
        if time.monotonic() > deadline:
            raise RuntimeError("Native folder dialog did not acknowledge the button")
        time.sleep(0.1)


if __name__ == "__main__":
    drive(int(sys.argv[1]), sys.argv[2], sys.argv[3])
