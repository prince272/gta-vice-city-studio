"""Capture the composited caption of the specific HWND supplied by this Studio test."""
import ctypes as c
from ctypes import wintypes as w
import json
from pathlib import Path
import struct
import sys
import time
import zlib


def capture(hwnd, pid, zoom, css_height, output, full=False):
    user = c.WinDLL("user32", use_last_error=True)
    gdi = c.WinDLL("gdi32", use_last_error=True)
    user.SetProcessDpiAwarenessContext(c.c_void_p(-4))
    user.GetForegroundWindow.restype = w.HWND
    user.GetDC.restype = w.HDC
    gdi.CreateCompatibleDC.restype = w.HDC
    gdi.CreateCompatibleBitmap.restype = w.HBITMAP
    gdi.SelectObject.restype = w.HGDIOBJ
    owner = w.DWORD()
    user.GetWindowThreadProcessId(w.HWND(hwnd), c.byref(owner))
    if owner.value != pid or not user.IsWindowVisible(w.HWND(hwnd)):
        raise RuntimeError("Expected a visible Studio test window")
    client, origin = w.RECT(), w.POINT()
    if not user.GetClientRect(w.HWND(hwnd), c.byref(client)) or not user.ClientToScreen(w.HWND(hwnd), c.byref(origin)):
        raise c.WinError(c.get_last_error())
    width, caption = client.right, round(zoom * css_height)
    height = client.bottom if full else caption
    if not 0 < caption < client.bottom or width < 300:
        raise ValueError("Invalid native caption bounds")
    display = w.HDC(user.GetDC(None))
    memory = w.HDC(gdi.CreateCompatibleDC(display))
    bitmap = w.HBITMAP(gdi.CreateCompatibleBitmap(display, width, height))
    previous = w.HGDIOBJ(gdi.SelectObject(memory, bitmap))
    try:
        # PW_CLIENTONLY | PW_RENDERFULLCONTENT. The destination bitmap clips to
        # the real caption and remains independent of foreground-window changes.
        if not user.PrintWindow(w.HWND(hwnd),memory,3):
            raise c.WinError(c.get_last_error())
        gdi.SelectObject(memory, previous)
        info = c.create_string_buffer(struct.pack("<IiiHHIIiiII", 40, width, -height, 1, 32, 0, 0, 0, 0, 0, 0))
        data = c.create_string_buffer(width * height * 4)
        if gdi.GetDIBits(memory, bitmap, 0, height, data, info, 0) != height:
            raise c.WinError(c.get_last_error())
    finally:
        gdi.SelectObject(memory, previous)
        gdi.DeleteObject(bitmap)
        gdi.DeleteDC(memory)
        user.ReleaseDC(None, display)
    pixels = data.raw
    scanlines = bytearray()
    for row in range(height):
        scanlines.append(0)
        stripe = pixels[row * width * 4:(row+1) * width * 4]
        rgb = bytearray(width * 3)
        rgb[0::3], rgb[1::3], rgb[2::3] = stripe[2::4], stripe[1::4], stripe[0::4]
        scanlines.extend(rgb)
    def chunk(tag, payload):
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload))
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    output.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(scanlines)) + chunk(b"IEND", b""))
    # Sample Windows' actual non-client hit test along the caption midpoint.
    ranges = []
    for x in range(max(0,width-round(230*zoom)),width):
        point = ((origin.x+x)&0xffff) | (((origin.y+caption//2)&0xffff)<<16)
        hit = c.c_size_t()
        if not user.SendMessageTimeoutW(w.HWND(hwnd),0x0084,0,w.LPARAM(point),2,1000,c.byref(hit)):
            raise c.WinError(c.get_last_error())
        if not ranges or ranges[-1]["code"]!=hit.value:
            ranges.append(dict(code=hit.value,left=x,right=x+1))
        else:
            ranges[-1]["right"]=x+1
    return dict(width=width,height=height,captionHeight=caption,hits=ranges,origin=[origin.x, origin.y],dpi=user.GetDpiForWindow(w.HWND(hwnd)),
                foreground=user.GetForegroundWindow()==hwnd,method="PrintWindow")


def exercise_window(hwnd, pid):
    user = c.WinDLL("user32", use_last_error=True)
    handle = w.HWND(hwnd)
    owner = w.DWORD()
    user.GetWindowThreadProcessId(handle, c.byref(owner))
    if owner.value != pid:
        raise ValueError("Target window does not belong to this test")
    original = bool(user.IsZoomed(handle))
    for maximized in (not original, original):
        result = c.c_size_t()
        if not user.SendMessageTimeoutW(handle, 0x0112, 0xf030 if maximized else 0xf120, 0,
                                        2, 2500, c.byref(result)):
            raise c.WinError(c.get_last_error())
        end = time.monotonic() + 2
        while bool(user.IsZoomed(handle)) != maximized:
            if time.monotonic() > end:
                raise RuntimeError("Windows did not honor the caption system command")
            time.sleep(.025)
    return dict(maximizeRestore=True, initiallyMaximized=original)


if __name__ == "__main__":
    hwnd, pid = map(int, sys.argv[1:3])
    if sys.argv[3] == "cycle":
        print(json.dumps(exercise_window(hwnd, pid)))
    else:
        print(json.dumps(capture(hwnd, pid, float(sys.argv[3]), float(sys.argv[4]), Path(sys.argv[5]),
                                 full=sys.argv[6:]==["full"])))
