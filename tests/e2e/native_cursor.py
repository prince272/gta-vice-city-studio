"""Sample the actual Windows cursor on an unobscured Studio test window."""
import ctypes as c
from ctypes import wintypes as w
import hashlib
import json
from pathlib import Path
import struct
import sys
import time
import zlib


class CursorInfo(c.Structure):
    _fields_ = [("size", w.DWORD), ("flags", w.DWORD), ("handle", w.HCURSOR), ("point", w.POINT)]


class IconInfo(c.Structure):
    _fields_ = [("icon", w.BOOL), ("hotspot_x", w.DWORD), ("hotspot_y", w.DWORD),
                ("mask", w.HBITMAP), ("color", w.HBITMAP)]


class Bitmap(c.Structure):
    _fields_ = [("type", w.LONG), ("width", w.LONG), ("height", w.LONG), ("stride", w.LONG),
                ("planes", w.WORD), ("bits_per_pixel", w.WORD), ("bits", c.c_void_p)]


class Unavailable(RuntimeError):
    pass


def api(library, name, result, *arguments):
    function = getattr(library, name)
    function.restype, function.argtypes = result, arguments
    return function


def checked(value):
    if not value:
        raise c.WinError(c.get_last_error())
    return value


def write_png(path, width, height, pixels):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    rows = bytearray()
    for y in range(height):
        stripe = pixels[y * width * 4:(y + 1) * width * 4]
        rgb = bytearray(width * 3)
        rgb[0::3], rgb[1::3], rgb[2::3] = stripe[2::4], stripe[1::4], stripe[0::4]
        rows.extend(b"\0" + rgb)
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) +
                     chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b""))


def capture_cursor(handle, output):
    user = c.WinDLL("user32", use_last_error=True)
    gdi = c.WinDLL("gdi32", use_last_error=True)
    icon_info = api(user, "GetIconInfo", w.BOOL, w.HICON, c.POINTER(IconInfo))
    draw_icon = api(user, "DrawIconEx", w.BOOL, w.HDC, c.c_int, c.c_int, w.HICON,
                    c.c_int, c.c_int, w.UINT, w.HBRUSH, w.UINT)
    get_object = api(gdi, "GetObjectW", c.c_int, w.HANDLE, c.c_int, c.c_void_p)
    create_dc = api(gdi, "CreateCompatibleDC", w.HDC, w.HDC)
    create_dib = api(gdi, "CreateDIBSection", w.HBITMAP, w.HDC, c.c_void_p, w.UINT,
                     c.POINTER(c.c_void_p), w.HANDLE, w.DWORD)
    select_object = api(gdi, "SelectObject", w.HGDIOBJ, w.HDC, w.HGDIOBJ)
    delete_object = api(gdi, "DeleteObject", w.BOOL, w.HGDIOBJ)
    delete_dc = api(gdi, "DeleteDC", w.BOOL, w.HDC)
    flush = api(gdi, "GdiFlush", w.BOOL)

    icon = IconInfo()
    checked(icon_info(handle, c.byref(icon)))
    memory = image = previous = None
    try:
        dimensions = Bitmap()
        checked(get_object(icon.color or icon.mask, c.sizeof(dimensions), c.byref(dimensions)))
        width = dimensions.width
        height = dimensions.height if icon.color else dimensions.height // 2
        if not 0 < width <= 256 or not 0 < height <= 256:
            raise ValueError(f"Unexpected native cursor bitmap size {width} by {height}")
        # Composite the same HCURSOR against dark and light backgrounds.
        # DrawIconEx also handles legacy monochrome mask and invert cursors.
        row_width = width * 2
        header = c.create_string_buffer(struct.pack(
            "<IiiHHIIiiII", 40, row_width, -height, 1, 32, 0, 0, 0, 0, 0, 0))
        memory = checked(create_dc(None))
        address = c.c_void_p()
        image = checked(create_dib(memory, header, 0, c.byref(address), None, 0))
        previous = checked(select_object(memory, image))
        background = (b"\x28\x28\x28\0" * width + b"\xe8\xe8\xe8\0" * width) * height
        c.memmove(address, background, len(background))
        checked(draw_icon(memory, 0, 0, handle, width, height, 0, None, 3))
        checked(draw_icon(memory, width, 0, handle, width, height, 0, None, 3))
        checked(flush())
        pixels = c.string_at(address, len(background))
        painted = sum(pixels[i:i+3] != background[i:i+3] for i in range(0, len(pixels), 4))
        if not painted:
            raise RuntimeError("Windows returned an empty cursor image")
        write_png(output, row_width, height, pixels)
        return dict(width=width, height=height, hotspot=[icon.hotspot_x, icon.hotspot_y],
                    paintedPixels=painted, png=output.name,
                    sha256=hashlib.sha256(output.read_bytes()).hexdigest())
    finally:
        if previous:
            select_object(memory, previous)
        if image:
            delete_object(image)
        if memory:
            delete_dc(memory)
        for bitmap in (icon.mask, icon.color):
            if bitmap:
                delete_object(bitmap)


def sample(pid, browser_width, output, points):
    user = c.WinDLL("user32", use_last_error=True)
    dwm = c.WinDLL("dwmapi", use_last_error=True)
    user.SetProcessDpiAwarenessContext(c.c_void_p(-4))  # physical pixels
    window_pid = api(user, "GetWindowThreadProcessId", w.DWORD, w.HWND, c.POINTER(w.DWORD))
    window_visible = api(user, "IsWindowVisible", w.BOOL, w.HWND)
    client_rect = api(user, "GetClientRect", w.BOOL, w.HWND, c.POINTER(w.RECT))
    client_to_screen = api(user, "ClientToScreen", w.BOOL, w.HWND, c.POINTER(w.POINT))
    window_at = api(user, "WindowFromPoint", w.HWND, w.POINT)
    ancestor = api(user, "GetAncestor", w.HWND, w.HWND, w.UINT)
    cursor_info = api(user, "GetCursorInfo", w.BOOL, c.POINTER(CursorInfo))
    move_cursor = api(user, "SetCursorPos", w.BOOL, c.c_int, c.c_int)
    window_dpi = api(user, "GetDpiForWindow", w.UINT, w.HWND)
    window_attribute = api(dwm, "DwmGetWindowAttribute", w.LONG, w.HWND, w.DWORD, c.c_void_p, w.DWORD)

    def cursor():
        info = CursorInfo()
        info.size = c.sizeof(info)
        if not cursor_info(c.byref(info)):
            raise Unavailable("Windows did not expose the interactive desktop cursor")
        return info

    enumerate_callback = c.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
    enumerate_windows = api(user, "EnumWindows", w.BOOL, enumerate_callback, w.LPARAM)
    windows = []

    @enumerate_callback
    def collect(window, _parameter):
        owner = w.DWORD()
        window_pid(window, c.byref(owner))
        if owner.value == pid and window_visible(window):
            windows.append(window)
        return True

    checked(enumerate_windows(collect, 0))
    if len(windows) != 1:
        raise Unavailable("Windows did not expose one visible window for the isolated Studio test")
    hwnd = windows[0]
    cloaked = w.DWORD()
    if window_attribute(hwnd, 14, c.byref(cloaked), c.sizeof(cloaked)) == 0 and cloaked.value:
        raise Unavailable("Windows has cloaked Studio, which is on the Vice City Studio virtual desktop")
    origin, rect = w.POINT(), w.RECT()
    checked(client_rect(hwnd, c.byref(rect)))
    checked(client_to_screen(hwnd, c.byref(origin)))
    if browser_width <= 0 or rect.right <= 0:
        raise ValueError("Invalid Studio client bounds")
    scale = rect.right / browser_width
    initial = cursor().point
    last = None
    captured = {}
    try:
        for name, x, y in points:
            if not name.replace("-", "").isalnum():
                raise ValueError("Invalid cursor sample name")
            screen = w.POINT(origin.x + round(x * scale), origin.y + round(y * scale))
            if ancestor(window_at(screen), 2) != hwnd:  # GA_ROOT
                raise Unavailable("Studio is covered or its virtual desktop is not the active desktop")
            if not move_cursor(screen.x, screen.y):
                raise Unavailable("The test process cannot move the visible Windows cursor")
            last = (screen.x, screen.y)
            time.sleep(.20)  # Allow the real pointer move and Chromium's cursor update to reach Windows.
            info = cursor()
            if (info.point.x, info.point.y) != last or ancestor(window_at(screen), 2) != hwnd:
                raise Unavailable("The visible pointer or foreground window changed while sampling")
            if not info.flags & 1 or not info.handle:
                raise Unavailable("Windows is suppressing the visible cursor")
            captured[name] = dict(position=list(last), **capture_cursor(
                info.handle, output / f"native-cursor-{name}.png"))
    finally:
        # Avoid changing the user's pointer if it has moved since the sample.
        if last:
            try:
                current = cursor().point
                if (current.x, current.y) == last:
                    move_cursor(initial.x, initial.y)
            except Unavailable:
                pass
    return dict(status="PASS", method="GetCursorInfo, GetIconInfo, DrawIconEx",
                scale=scale, dpi=window_dpi(hwnd), samples=captured)


if __name__ == "__main__":
    pid, width = map(int, sys.argv[1:3])
    try:
        result = sample(pid, width, Path(sys.argv[3]), json.loads(sys.argv[4]))
    except Unavailable as error:
        result = dict(status="BLOCKED", reason=str(error))
    print(json.dumps(result))
