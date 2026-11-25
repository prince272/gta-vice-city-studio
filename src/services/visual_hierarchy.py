"""Parent-local affine frames and ordered children of a visual Screen."""
import math

IDENTITY = (1, 0, 0, 1, 0, 0)


def multiply(left, right):
    a, b, c, d, x, y = left
    e, f, g, h, u, v = right
    return (a*e+c*f, b*e+d*f, a*g+c*h, b*g+d*h, a*u+c*v+x, b*u+d*v+y)


def inverse(matrix):
    a, b, c, d, x, y = matrix
    determinant = a*d-b*c
    if not math.isfinite(determinant) or abs(determinant) < 1e-12:
        raise ValueError("The destination transform cannot be inverted.")
    return (d/determinant, -b/determinant, -c/determinant, a/determinant,
            (c*y-d*x)/determinant, (b*x-a*y)/determinant)


def transform_point(matrix, x, y):
    if not matrix:
        return x, y
    a, b, c, d, tx, ty = matrix
    return a*x+c*y+tx, b*x+d*y+ty


def container_pose(values):
    angle = math.radians(values.get("transform.rotation", 0))
    sine, cosine = math.sin(angle), math.cos(angle)
    scale_x = -1 if values.get("transform.flipX", 0) else 1
    scale_y = -1 if values.get("transform.flipY", 0) else 1
    return (cosine*scale_x, sine*scale_x, -sine*scale_y, cosine*scale_y,
            values["layout.x"], values["layout.y"])


def validate_record(saved, root, source_roots, is_authored, removable=()):
    if not isinstance(saved, dict) or saved.keys() - {"core.order", "children", "frames", "removed"}:
        raise ValueError("Invalid saved visual hierarchy.")
    removed = saved.get("removed", [])
    if (not isinstance(removed, list) or any(not isinstance(key, str) or key not in removable for key in removed)
            or len(removed) != len(set(removed))):
        raise ValueError("Invalid removed source elements.")
    contained, frames = saved.get("children", {}), saved.get("frames", {})
    if not isinstance(contained, dict) or not isinstance(frames, dict) or any(not is_authored(key) for key in contained):
        raise ValueError("Invalid saved Container containment.")
    seen = set()
    for parent, order in {root: saved.get("core.order", []), **contained}.items():
        if not isinstance(order, list):
            raise ValueError("Invalid saved sibling order.")
        for key in order:
            if (not isinstance(key, str) or key not in source_roots and not is_authored(key)
                    or key == parent or key in seen or key in removed):
                raise ValueError("Invalid or duplicated hierarchy child.")
            seen.add(key)
    for key, matrix in frames.items():
        if (key not in seen or not isinstance(matrix, list) or len(matrix) != 6 or
                any(type(value) not in (float, int) or not math.isfinite(value) for value in matrix)):
            raise ValueError("Invalid saved parent-local transform.")
        inverse(matrix)


def resolve_children(root, defaults, saved, insertion_anchors, fixed):
    """A saved sibling list assigns a child to one parent. Later creations keep their captured parent."""
    saved_orders = {**saved.get("children", {})}
    if "core.order" in saved:
        saved_orders[root] = saved["core.order"]
    children = {key: list(saved_orders.get(key, [])) for key in defaults}
    by_default = {child: parent for parent, order in defaults.items() for child in order}
    assigned = {child: parent for parent, order in saved_orders.items() for child in order}
    if assigned.keys() - by_default.keys() or saved_orders.keys() - defaults.keys():
        raise ValueError("The hierarchy references a missing Container or element.")
    for parent, order in defaults.items():
        if parent not in saved_orders:
            children[parent] = [key for key in order if assigned.get(key, parent) == parent]
            continue
        for key in order:
            if key in assigned:
                continue
            anchor = insertion_anchors.get(key)
            index = children[parent].index(anchor) if anchor in children[parent] else len(children[parent])
            children[parent].insert(index, key)
    parents = {child: parent for parent, order in children.items() for child in order}
    if any(parents.get(key) != root for key in fixed):
        raise ValueError("This source owner must stay on its Screen.")
    preorder = []
    to_visit = list(reversed(children[root]))
    while to_visit:
        key = to_visit.pop()
        preorder.append(key)
        to_visit.extend(reversed(children.get(key, [])))
    # Each element has one incoming edge. A cycle is necessarily disconnected from the Screen.
    if len(preorder) != len(parents):
        raise ValueError("A Container cannot contain itself or one of its ancestors.")
    return children, parents, preorder


def parent_frames(root, preorder, parents, frames, container_values):
    world = {root: IDENTITY}
    for key in preorder:
        if key in container_values:
            frame = frames.get(key, IDENTITY)
            # XY is stored in the effective parent's local coordinates. Carry
            # only the inherited linear basis into the Container's orientation.
            a, b, c, d, x, y = container_pose(container_values[key])
            local = multiply((1, 0, 0, 1, x, y), (*frame[:4], 0, 0))
            # A Container rotates about its declared layout extent, even when
            # its optional surface is transparent.
            values = container_values[key]
            width = values.get("layout.width", 0)
            height = values.get("layout.height", 0)
            cx = width / 2 if width > 0 else 0
            cy = height / 2 if height > 0 else 0
            pose = (a, b, c, d, cx - a*cx - c*cy, cy - b*cx - d*cy)
            world[key] = multiply(world[parents[key]], multiply(local, pose))
    return world
