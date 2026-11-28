# Responsive layout constraints

The screen is a design frame. Freely positioned layers start at Left and Top and can choose an independent mode on each axis. A layer nested inside a container uses its immediate parent. At the screen root, newly authored layers use a 640 × 448 reference and the selected preview dimensions become the current frame. Stock layers derive a fixed starting box from the 800 × 600 source presentation. Their default margins and dimensions stay fixed when the preview changes. Zoom, panning and Windows display scale affect the view. [Figma Constraints](https://help.figma.com/hc/en-us/articles/360039957734) · [Figma mode types](https://developers.figma.com/docs/plugins/api/Constraints/) · [Resolver](../src/core/layout-constraints.ts)

| Horizontal | Vertical | Geometry on parent resize |
| --- | --- | --- |
| Left | Top | Keep the leading margin and the original extent. |
| Right | Bottom | Keep the trailing margin and the original extent. |
| Left and right | Top and bottom | Keep both margins and resize the layer. Keep the leading margin if a size limit prevents meeting both. |
| Center | Center | Keep the layer center offset from the parent center. |
| Scale | Scale | Multiply the start and extent by the ratio between the current and reference parent extents. A zero reference keeps the original scale. |

## Geometry and editor

Constraints displays a square diagram beside two stacked dropdowns, each with five modes. An edge or center guide sets its own axis. Shift adds the opposite edge or removes one edge from a combined selection. Scale uses dashed guides, and a selection with different values shows Mixed. The header collapses the section and resets both axes to Left and Top in a single undoable operation. On the canvas the reset captures the current box before changing its resizing rules. [Properties](../src/studio/renderer/element-properties.tsx) · [Journal](../src/services/authoring.py)

A direct instance or selection edit can save the current reference extent and offsets in the same operation, including when the displayed frame is larger than the 640 × 448 basis. Caption geometry uses reference-raster measurements, and the displayed box uses the resolved extent. Ordinary moves and resizes update the authored geometry. A Shared Design edit or reset changes the definition and saves each visible, editable use's current reference for its affected inherited axes. Undo and Redo restore the definition and those references together. Local overrides and pinned modes keep their own geometry. Uses outside the current canvas retain their saved reference or the canonical starting box. When displayed, they follow the revised mode from that reference. [Design projection](../src/studio/renderer/design-canvas.tsx)

Row and Column Auto Layout arrange their participating children using each axis's Fixed, Hug Contents or Fill Container policy. Padding, spacing, alignment and wrapping affect allocations. Ignore Auto Layout children are excluded from the allocating flow and can select Constraints. A frame can follow its own parent's Constraints while arranging its children. Fill allocated by the parent governs that axis. Flow reserves child minimums for line fitting and redistributes space within their limits. The resolver applies responsive sizing and then minimum and maximum values on independent axes. Direct aspect-locked resize gestures preserve proportions. Responsive axis modes are evaluated independently, so a parent resize can change a layer's aspect ratio. [Figma Auto Layout](https://help.figma.com/hc/en-us/articles/360040451373) · [Scene](../src/designer/container-scene.ts)

Preview Size includes 640 × 448, 800 × 600, 1280 × 720, 1920 × 1080, 2560 × 1440, 3440 × 1440 and 3840 × 2160, with a Custom Size dialog for bounded integer dimensions. The preview frame is saved as a workspace preference. The native stock menu still has its own text scaling and artwork sampling. [Preview dimensions](../src/core/preview-frame.ts) · [Native source geometry](../tools/patches/studio-diagnostics.patch)

## Saved projects

Opening an earlier journal upgrades it to schema 4. The migration maps legacy edge and center choices to their counterparts and resolves former source or missing values to Left and Top. It preserves valid modes, captured geometry, linked definitions, checkpoints, and Undo and Redo history. The service validates the migrated record before publication. If publication is interrupted, journal recovery resolves the pending operation against the original bytes. [Migration](../src/services/layout_constraints_migration.py) · [Upgrade command](../tools/upgrade_saved_project.py)

The old screen projection uniformly fitted a 640 × 448 plan to the viewport and then applied alignment offsets. The new edge and center modes use fixed parent-local distances. Migration carries the authored coordinates and sizes forward. Former native placement is represented by the calibrated box and the leading-edge modes. Wider and taller frames can therefore render legacy stock layers differently after upgrade. The service retains SHA-256-named archives of the previous installation and journal JSON. Use copies of those archives in an isolated installation with the previous Studio build to inspect the pre-upgrade rendering. [Journal validation and recovery](../src/services/authoring.py)

## Release notes

The Constraints panel defaults to Left and Top and offers five choices per axis. A single reset sets both axes while preserving the displayed layer. Existing journals remain readable and older schemas upgrade to schema 4 with a recovery archive. Opening a journal that contains the new linked-use references requires a Studio build that supports them.

## Verification

Run `python tools/studio.py check --suite layout-constraints --suite container-presentation --suite authoring-journal --suite host-resources`. The resolver suite covers all 25 combinations, expansion and shrink, the required dimensions and a custom frame, limits, nested parents, flow and repeated resizes. The embedded host resolves the root Main Menu logo's responsive axes and initializes the engine with the saved raster dimensions. Other authored layers still require native render consumers. The stopped-editor reports and remaining game obligations are in the current handoff. Embedded Play requires formal stopped Main Menu acceptance. Web ZIP requires verified whole-product Gate A. [Resolver tests](../tests/integration/layout-constraints.test.mjs) · [Handoff](continuation.md)
