"""Hold a complete new GXT file exclusively until the stopped editor inspects it."""
import ctypes
from ctypes import wintypes
import msvcrt
import os
from pathlib import Path
import sys


def hold_copy(directory):
    data = (directory / "french.gxt").read_bytes()
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateFileW.argtypes = (wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID,
                                   wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE)
    kernel.CreateFileW.restype = wintypes.HANDLE
    # GENERIC_WRITE, no sharing, CREATE_NEW. Existing dictionaries are protected.
    handle = kernel.CreateFileW(str(directory / "StudioFrench.GxT"), 0x40000000, 0, None, 1, 0x80, None)
    if handle == wintypes.HANDLE(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        fd = msvcrt.open_osfhandle(handle, os.O_BINARY | os.O_WRONLY)
    except OSError:
        kernel.CloseHandle(wintypes.HANDLE(handle))
        raise
    with os.fdopen(fd, "wb") as writer:
        writer.write(data)
        writer.flush()
        os.fsync(writer.fileno())
        print(writer.tell(), flush=True)
        sys.stdin.buffer.read(1)


if __name__ == "__main__":
    hold_copy(Path(sys.argv[1]))
