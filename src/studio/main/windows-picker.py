"""Show the native Windows picker without activating an off-desktop Studio."""
import ctypes
from contextlib import contextmanager
from ctypes import wintypes
import json
import os
import sys
from uuid import UUID


ole = ctypes.OleDLL("ole32")
user = ctypes.WinDLL("user32", use_last_error=True)
pointer = ctypes.c_void_p
HRESULT = ctypes.c_long
LRESULT = ctypes.c_ssize_t
HookProc = ctypes.WINFUNCTYPE(LRESULT, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM)
user.SetWindowsHookExW.argtypes = [ctypes.c_int, HookProc, wintypes.HINSTANCE, wintypes.DWORD]
user.SetWindowsHookExW.restype = wintypes.HANDLE
user.CallNextHookEx.argtypes = [wintypes.HANDLE, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM]
user.CallNextHookEx.restype = LRESULT
user.UnhookWindowsHookEx.argtypes = [wintypes.HANDLE]
user.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
ole.CoTaskMemFree.argtypes = [pointer]
ole.CoTaskMemFree.restype = None
ole.CoUninitialize.restype = None


class FileType(ctypes.Structure):
    _fields_ = [("name", wintypes.LPCWSTR), ("pattern", wintypes.LPCWSTR)]


def guid(text):
    return (ctypes.c_byte * 16).from_buffer_copy(UUID(text).bytes_le)


def method(interface, slot, *arguments):
    """Bind a method in the published COM interface's vtable (including IUnknown)."""
    table = ctypes.cast(interface, ctypes.POINTER(ctypes.POINTER(pointer))).contents
    return ctypes.WINFUNCTYPE(HRESULT, pointer, *arguments)(table[slot])


def check(result):
    if result < 0:
        raise OSError(f"Windows picker failed with HRESULT 0x{result & 0xffffffff:08x}")


@contextmanager
def com_object(class_id, interface_id):
    instance = pointer()
    ole.CoCreateInstance(guid(class_id), None, 1, guid(interface_id), ctypes.byref(instance))
    try:
        yield instance
    finally:
        method(instance, 2)(instance)  # IUnknown::Release


@contextmanager
def guard_activation(owner):
    # IVirtualDesktopManager::IsWindowOnCurrentVirtualDesktop. Recheck on
    # each activation so the user can visit or leave Studio with a dialog open.
    with com_object("aa509086-5ca9-4c25-8f95-589d3c07b48a", "a5cd92ff-29be-454c-8d04-d82879fb3f1b") as desktops:
        is_current = method(desktops, 3, wintypes.HWND, ctypes.POINTER(wintypes.BOOL))

        @HookProc
        def allow_activation(code, window, details):
            if code == 5:  # HCBT_ACTIVATE
                visible = wintypes.BOOL()
                if is_current(desktops, owner, ctypes.byref(visible)) < 0 or not visible.value:
                    return 1
            return user.CallNextHookEx(None, code, window, details)

        # WH_CBT is local to the thread running IFileDialog::Show.
        hook = user.SetWindowsHookExW(5, allow_activation, None, ctypes.windll.kernel32.GetCurrentThreadId())
        if not hook:
            raise ctypes.WinError(ctypes.get_last_error())
        try:
            yield
        finally:
            user.UnhookWindowsHookEx(hook)


def pick(owner, options):
    process_id = wintypes.DWORD()
    user.GetWindowThreadProcessId(owner, ctypes.byref(process_id))
    if process_id.value != os.getppid():
        raise ValueError("The native picker needs its Studio parent window.")
    with com_object("dc1c5a9c-e88a-4dde-a5a1-60f82a20aef7", "d57c7288-d4ad-4768-be02-9d969532d960") as dialog:
        flags = wintypes.DWORD()
        check(method(dialog, 10, ctypes.POINTER(wintypes.DWORD))(dialog, ctypes.byref(flags)))  # GetOptions
        # FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_NOCHANGEDIR
        flags.value |= 0x40 | 0x800 | 0x8
        if options["properties"] == ["openDirectory"]:
            flags.value |= 0x20  # FOS_PICKFOLDERS
        else:
            flags.value |= 0x1000  # FOS_FILEMUSTEXIST
            types = [FileType(f["name"], ";".join("*." + ext for ext in f["extensions"])) for f in options["filters"]]
            specs = (FileType * len(types))(*types)
            check(method(dialog, 4, wintypes.UINT, ctypes.POINTER(FileType))(dialog, len(types), specs))  # SetFileTypes
        check(method(dialog, 9, wintypes.DWORD)(dialog, flags.value))  # SetOptions
        check(method(dialog, 17, wintypes.LPCWSTR)(dialog, options["title"]))  # SetTitle
        with guard_activation(owner):
            status = method(dialog, 3, wintypes.HWND)(dialog, owner)  # Show
        if status & 0xffffffff == 0x800704c7:  # HRESULT_FROM_WIN32(ERROR_CANCELLED)
            return None
        check(status)
        item = pointer()
        check(method(dialog, 20, ctypes.POINTER(pointer))(dialog, ctypes.byref(item)))  # GetResult
        try:
            name = ctypes.c_wchar_p()
            # IShellItem::GetDisplayName(SIGDN_FILESYSPATH)
            check(method(item, 5, wintypes.DWORD, ctypes.POINTER(ctypes.c_wchar_p))(item, 0x80058000, ctypes.byref(name)))
            try:
                return name.value
            finally:
                ole.CoTaskMemFree(name)
        finally:
            method(item, 2)(item)


if __name__ == "__main__":
    ole.CoInitializeEx(None, 2)  # COINIT_APARTMENTTHREADED
    try:
        print(json.dumps(pick(int(sys.argv[1]), json.load(sys.stdin))))
    finally:
        ole.CoUninitialize()
