"""Placement of source rows drawn by CMenuManager::DrawStandardMenus."""

from dataclasses import dataclass


@dataclass(frozen=True)
class StandardRow:
    previous: str | None
    previous_point: tuple[float, float] | None
    placement: int
    x: float
    y: float
    origin: tuple[float, float]
    spacing: float


def catalogue_rows(screens, roles, default_origin, default_spacing, custom_layouts):
    rows = {}
    for screen in screens:
        layout = custom_layouts.get(screen["id"])
        origin = (layout["x"], layout["y"]) if layout else default_origin
        spacing = layout["spacing"] if layout else default_spacing
        previous, point = None, None
        for entry in screen["entries"]:
            if entry["slot"] == 0 and entry["action"] == "MENUACTION_LABEL":
                continue
            x, y = entry["x"], entry["y"]
            mode = 1 if y else 2 if x else 0
            if mode == 0:
                x = point[0] if point else origin[0]
            if mode != 1:
                y = point[1] + spacing if point else origin[1]
            if roles.get(entry["id"]) in ("row", "slot"):
                rows[entry["id"]] = StandardRow(previous, point, mode, x, y, origin, spacing)
            previous, point = entry["id"], (x, y)
    return rows
