"""Placement of source rows drawn by CMenuManager::DrawStandardMenus."""

from dataclasses import dataclass


AUTOMATIC, EXPLICIT = 0, 1


@dataclass(frozen=True)
class StandardRow:
    previous: str | None
    previous_point: tuple[float, float] | None
    placement: int
    x: float
    y: float
    origin: tuple[float, float]
    spacing: float


def source_row_position(x, y, previous, origin, spacing):
    placement = AUTOMATIC if (x, y) == (0, 0) else EXPLICIT
    if placement == AUTOMATIC:
        x = previous[0] if previous else origin[0]
    if y == 0:
        y = previous[1] + spacing if previous else origin[1]
    return placement, x, y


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
            placement, x, y = source_row_position(entry["x"], entry["y"], point, origin, spacing)
            if roles.get(entry["id"]) in ("row", "slot"):
                rows[entry["id"]] = StandardRow(previous, point, placement, x, y, origin, spacing)
            previous, point = entry["id"], (x, y)
    return rows
