"""Pictures of Roblox Studio's 3D view, for agents to check what a change looks like.

Windows: PrintWindow (PW_RENDERFULLCONTENT) asks Studio to draw itself, so the picture is right even when another
window covers it; the 3D view is the deepest child window as large as the camera's ViewportSize. macOS: the window
image from Quartz. Elsewhere: not available (the official Studio MCP's screen_capture still is).
"""

from __future__ import annotations

import ctypes
import sys
import time
from typing import Any

_WIN = sys.platform == "win32"
_MAC = sys.platform == "darwin"
STUDIO_EXE = "RobloxStudioBeta.exe"
PW_RENDERFULLCONTENT = 2


class CaptureError(RuntimeError):
    pass


def _studio_pids() -> list[int]:
    import psutil

    names = {STUDIO_EXE.lower(), "robloxstudio"}
    return [p.pid for p in psutil.process_iter(["name"]) if (p.info["name"] or "").lower() in names]


# ── Windows ─────────────────────────────────────────────────────────────────

def _user32() -> Any:
    return ctypes.WinDLL("user32", use_last_error=True)


class _DpiAware:
    """Per-monitor DPI awareness on this thread only, so rects and pixels are real pixels."""

    def __enter__(self) -> None:
        self.old = None
        fn = getattr(_user32(), "SetThreadDpiAwarenessContext", None)
        if fn is not None:
            fn.restype = ctypes.c_void_p
            fn.argtypes = [ctypes.c_void_p]
            self.old = fn(ctypes.c_void_p(-4))  # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2

    def __exit__(self, *_: Any) -> None:
        if self.old:
            _user32().SetThreadDpiAwarenessContext(ctypes.c_void_p(self.old))


def _rect(hwnd: int) -> tuple[int, int, int, int]:
    from ctypes import wintypes

    r = wintypes.RECT()
    _user32().GetWindowRect(hwnd, ctypes.byref(r))
    return r.left, r.top, r.right, r.bottom


def _title(hwnd: int) -> str:
    u = _user32()
    buf = ctypes.create_unicode_buffer(512)
    u.GetWindowTextW(hwnd, buf, 512)
    return buf.value


def studio_windows() -> list[dict[str, Any]]:
    """Visible top-level Studio windows: hwnd, pid, title."""
    if not _WIN:
        return []
    from ctypes import wintypes

    u = _user32()
    pids = set(_studio_pids())
    found: list[dict[str, Any]] = []
    proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def visit(hwnd: Any, _: Any) -> bool:
        pid = wintypes.DWORD()
        u.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value in pids and u.IsWindowVisible(hwnd) and u.GetWindowTextLengthW(hwnd) > 0:
            left, top, right, bottom = _rect(hwnd)
            if right - left > 400 and bottom - top > 300:
                found.append({"hwnd": int(hwnd), "pid": int(pid.value), "title": _title(hwnd)})
        return True

    u.EnumWindows(proc(visit), 0)
    return found


def _viewport_child(hwnd: int, size: tuple[float, float] | None) -> tuple[int, int, int, int] | None:
    """Rect of the 3D view inside ``hwnd``: the smallest visible child as large as ``size`` (any DPI scale)."""
    if size is None:
        return None
    from ctypes import wintypes

    u = _user32()
    kids: list[tuple[int, int, int, int]] = []
    proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def visit(child: Any, _: Any) -> bool:
        if u.IsWindowVisible(child):
            kids.append(_rect(child))
        return True

    u.EnumChildWindows(hwnd, proc(visit), 0)
    want_w, want_h = size
    best = None
    for left, top, right, bottom in kids:
        w, h = right - left, bottom - top
        if w < 100 or h < 100:
            continue
        for scale in (1.0, 1.25, 1.5, 1.75, 2.0, 2.25, 2.5, 3.0):
            if abs(w - want_w * scale) <= 3 and abs(h - want_h * scale) <= 3:
                if best is None or w * h < (best[2] - best[0]) * (best[3] - best[1]):
                    best = (left, top, right, bottom)
    return best


def _print_window(hwnd: int) -> Any:
    from PIL import Image

    gdi = ctypes.WinDLL("gdi32")
    u = _user32()
    left, top, right, bottom = _rect(hwnd)
    width, height = right - left, bottom - top
    hdc = u.GetWindowDC(hwnd)
    mem = gdi.CreateCompatibleDC(hdc)
    bmp = gdi.CreateCompatibleBitmap(hdc, width, height)
    old = gdi.SelectObject(mem, bmp)
    try:
        if not u.PrintWindow(hwnd, mem, PW_RENDERFULLCONTENT):
            raise CaptureError("Studio did not draw its window (PrintWindow failed)")

        class BITMAPINFOHEADER(ctypes.Structure):
            _fields_ = [("biSize", ctypes.c_uint32), ("biWidth", ctypes.c_int32), ("biHeight", ctypes.c_int32),
                        ("biPlanes", ctypes.c_uint16), ("biBitCount", ctypes.c_uint16),
                        ("biCompression", ctypes.c_uint32), ("biSizeImage", ctypes.c_uint32),
                        ("biXPelsPerMeter", ctypes.c_int32), ("biYPelsPerMeter", ctypes.c_int32),
                        ("biClrUsed", ctypes.c_uint32), ("biClrImportant", ctypes.c_uint32)]

        header = BITMAPINFOHEADER(ctypes.sizeof(BITMAPINFOHEADER), width, -height, 1, 32, 0, 0, 0, 0, 0, 0)
        buf = ctypes.create_string_buffer(width * height * 4)
        gdi.GetDIBits(mem, bmp, 0, height, buf, ctypes.byref(header), 0)
        return Image.frombuffer("RGB", (width, height), buf, "raw", "BGRX", 0, 1), (left, top)
    finally:
        gdi.SelectObject(mem, old)
        gdi.DeleteObject(bmp)
        gdi.DeleteDC(mem)
        u.ReleaseDC(hwnd, hdc)


def candidate_windows(place: str = "", viewport: tuple[float, float] | None = None) -> list[dict[str, Any]]:
    """Studio windows that may show this session: whose 3D view has its size, then with its place in the title."""
    windows = studio_windows()
    if not windows:
        raise CaptureError("No Roblox Studio window is open")
    if len(windows) > 1 and viewport is not None and _WIN:
        with _DpiAware():
            sized = [w for w in windows if _viewport_child(w["hwnd"], viewport) is not None]
        windows = sized or windows
    if len(windows) > 1 and place:
        named = [w for w in windows if place.lower() in w["title"].lower()]
        windows = named or windows
    return windows


def pick_window(place: str = "", viewport: tuple[float, float] | None = None) -> int:
    """The Studio window showing this session, when only one can be."""
    windows = candidate_windows(place, viewport)
    if len(windows) == 1:
        return windows[0]["hwnd"]
    names = ", ".join(w["title"] for w in windows)
    raise CaptureError(f"Several Studio windows could be this place ({names}): resize one, or close the other")


MARKER = (255, 0, 255)


def shows_marker(image: Any, tolerance: int = 24) -> bool:
    """True when the middle of the picture is the marker colour (the session painted its view with it)."""
    pixel = image.convert("RGB").getpixel((image.width // 2, image.height // 2))
    return all(abs(int(c) - m) <= tolerance for c, m in zip(pixel, MARKER))


MARK_WAIT_S = 2.0


def marked_window(windows: list[dict[str, Any]], viewport: tuple[float, float] | None) -> int:
    """Among look-alike windows, the one whose view shows the marker (a window behind others redraws late)."""
    deadline = time.monotonic() + MARK_WAIT_S
    while True:
        marked = [w["hwnd"] for w in windows if shows_marker(grab(w["hwnd"], viewport))]
        if len(marked) == 1:
            return marked[0]
        if time.monotonic() > deadline:
            raise CaptureError("Could not tell which Studio window shows this player: keep its window open and not minimised")
        time.sleep(0.05)


def wait_unmarked(hwnd: int, viewport: tuple[float, float] | None) -> None:
    """Wait until the window has drawn its view again without the marker."""
    deadline = time.monotonic() + MARK_WAIT_S
    while shows_marker(grab(hwnd, viewport)) and time.monotonic() < deadline:
        time.sleep(0.05)


def grab(hwnd: int, viewport: tuple[float, float] | None) -> Any:
    """One picture of the 3D view (the whole window when the view is not found)."""
    if not _WIN:
        raise CaptureError("Capturing Studio is only available on Windows for now; use roblox_call screen_capture")
    with _DpiAware():
        image, (left, top) = _print_window(hwnd)
        view = _viewport_child(hwnd, viewport)
    if view is not None:
        image = image.crop((view[0] - left, view[1] - top, view[2] - left, view[3] - top))
    return image


def sequence(hwnd: int, viewport: tuple[float, float] | None, count: int, seconds: float) -> list[tuple[float, Any]]:
    """``count`` pictures spread over ``seconds``: (time since the first, image)."""
    frames: list[tuple[float, Any]] = []
    start = time.monotonic()
    step = seconds / max(count - 1, 1)
    for i in range(count):
        wait = start + i * step - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        frames.append((time.monotonic() - start, grab(hwnd, viewport)))
    return frames


def contact_sheet(frames: list[tuple[float, Any]], columns: int = 4, width: int = 1600) -> Any:
    """Frames in reading order with their time, as one picture."""
    from PIL import Image, ImageDraw

    columns = max(1, min(columns, len(frames)))
    rows = (len(frames) + columns - 1) // columns
    first = frames[0][1]
    cell_w = width // columns
    cell_h = int(cell_w * first.height / max(first.width, 1))
    sheet = Image.new("RGB", (cell_w * columns, cell_h * rows), (20, 20, 20))
    draw = ImageDraw.Draw(sheet)
    for i, (t, image) in enumerate(frames):
        x, y = (i % columns) * cell_w, (i // columns) * cell_h
        sheet.paste(image.resize((cell_w - 2, cell_h - 2)), (x + 1, y + 1))
        label = f"{t:.2f}s"
        draw.rectangle((x + 4, y + 4, x + 8 + 7 * len(label), y + 20), fill=(0, 0, 0))
        draw.text((x + 6, y + 6), label, fill=(255, 255, 255))
    return sheet
