"""Retain the previous Windows clipboard in memory during one native Studio journey."""
import contextlib
import ctypes as ct
from ctypes import wintypes as wt
import json
import sys
import time

user = ct.WinDLL("user32", use_last_error=True)
ole = ct.WinDLL("ole32", use_last_error=True)
kernel = ct.WinDLL("kernel32", use_last_error=True)
gdi = ct.WinDLL("gdi32", use_last_error=True)


def api(dll, name, result, *args):
    fn = getattr(dll, name)
    fn.restype, fn.argtypes = result, args
    return fn


handle = wt.HANDLE
open_clipboard = api(user, "OpenClipboard", wt.BOOL, wt.HWND)
close_clipboard = api(user, "CloseClipboard", wt.BOOL)
empty = api(user, "EmptyClipboard", wt.BOOL)
get_data = api(user, "GetClipboardData", handle, wt.UINT)
set_data = api(user, "SetClipboardData", handle, wt.UINT, handle)
formats = api(user, "EnumClipboardFormats", wt.UINT, wt.UINT)
owner = api(user, "GetClipboardOwner", wt.HWND)
window_pid = api(user, "GetWindowThreadProcessId", wt.DWORD, wt.HWND, ct.POINTER(wt.DWORD))
sequence = api(user, "GetClipboardSequenceNumber", wt.DWORD)
register = api(user, "RegisterClipboardFormatW", wt.UINT, wt.LPCWSTR)
duplicate = api(ole, "OleDuplicateData", handle, handle, wt.UINT, wt.UINT)
size = api(kernel, "GlobalSize", ct.c_size_t, handle)
lock = api(kernel, "GlobalLock", ct.c_void_p, handle)
unlock = api(kernel, "GlobalUnlock", wt.BOOL, handle)
free = api(kernel, "GlobalFree", handle, handle)
delete_object = api(gdi, "DeleteObject", wt.BOOL, handle)
delete_emf = api(gdi, "DeleteEnhMetaFile", wt.BOOL, handle)
create = api(user, "CreateWindowExW", wt.HWND, wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD,
             ct.c_int, ct.c_int, ct.c_int, ct.c_int, wt.HWND, wt.HMENU, wt.HINSTANCE, ct.c_void_p)
destroy = api(user, "DestroyWindow", wt.BOOL, wt.HWND)
element_format = register("application/x-vice-city-studio-elements")


@contextlib.contextmanager
def opened(window):
    for _ in range(80):
        if open_clipboard(window):
            break
        time.sleep(.025)
    else:
        raise RuntimeError("Windows clipboard is busy.")
    try:
        yield
    finally:
        close_clipboard()


def capture():
    retained = {}
    try:
        fmt = 0
        while True:
            ct.set_last_error(0)
            fmt = formats(fmt)
            if not fmt:
                if ct.get_last_error():
                    raise ct.WinError(ct.get_last_error())
                return retained
            if fmt in (3, 0x80, 0x83) or 0x200 <= fmt < 0x400:
                raise ValueError("The current clipboard contains a private-owner format.")
            data = get_data(fmt)
            if not data or (fmt not in (2, 9, 14, 0x82, 0x8e) and not size(data)):
                raise ValueError("The current clipboard cannot be safely retained.")
            held = duplicate(data, fmt, 0)
            if not held:
                raise ValueError("Windows could not retain the current clipboard.")
            retained[fmt] = held
    except BaseException:
        release(retained)
        raise


def release(retained):
    for fmt, value in retained.items():
        if fmt in (2, 9, 0x82):
            delete_object(value)
        elif fmt in (14, 0x8e):
            delete_emf(value)
        else:
            free(value)


def is_ours(pid, sentinel):
    actual = wt.DWORD()
    window_pid(owner(), ct.byref(actual))
    if actual.value == pid and user.IsClipboardFormatAvailable(element_format):
        return True
    if not user.IsClipboardFormatAvailable(13):
        return False
    data = get_data(13)
    needed = (sentinel + chr(0)).encode("utf-16-le")
    if not data or size(data) < len(needed):
        return False
    ptr = lock(data)
    if not ptr:
        return False
    try:
        return ct.string_at(ptr, len(needed)) == needed
    finally:
        unlock(data)


def run(pid, sentinel):
    window = create(0, "STATIC", "", 0, 0, 0, 0, 0, -3, None, None, None)
    if not window:
        raise ct.WinError(ct.get_last_error())
    try:
        with opened(window):
            retained = capture()
            original = sequence()
        try:
            print("ready", flush=True)
            for line in sys.stdin:
                if line.strip() == "close":
                    break
                with opened(window):
                    if sequence() != original and not is_ours(pid, sentinel):
                        raise ValueError("Another application changed the clipboard.")
                print("ready", flush=True)
        finally:
            try:
                with opened(window):
                    if sequence() == original:
                        status = "unchanged"
                    elif not is_ours(pid, sentinel):
                        status = "external change preserved"
                    else:
                        if not empty():
                            raise ct.WinError(ct.get_last_error())
                        for fmt in list(retained):
                            if not set_data(fmt, retained[fmt]):
                                raise ct.WinError(ct.get_last_error())
                            del retained[fmt]
                        status = "restored"
                print(json.dumps({"clipboard": status}), flush=True)
            finally:
                release(retained)
    finally:
        destroy(window)


if __name__ == "__main__":
    run(int(sys.argv[1]), sys.argv[2])
