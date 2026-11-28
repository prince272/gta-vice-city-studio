"""Stopped journeys and their partial original requirement witnesses."""

HEADING_TYPOGRAPHY_FIELDS = (
    "field/text.align", "field/text.wrapRule", "field/text.wrapLeftPath", "field/text.wrapCenter", "field/text.wrapRightPath",
    "field/text.charSpace", "field/text.proportional", "field/text.lineHeight", "field/text.lineSpace", "field/text.slant", "field/text.slantRefX", "field/text.slantRefY",
    "field/text.style", "field/text.weight", "field/text.background", "field/text.backgroundOnly", "field/text.backgroundColor",
    "field/text.shadowOffset", "field/text.shadowColor", "field/text.outlineWidth", "field/text.outlineColor",
)

MAIN_MENU_IDENTITY_FIELDS = ("field/core.id", "field/core.type", "field/core.source", "field/core.descriptor",
                             "field/core.role", "field/core.screen", "field/core.parent")

EDITOR_AREAS = {
    "document-insertion": ("tests/e2e/document-insertion.mjs", ("case/THMB-10", "case/ELTREE-04", "case/ELTREE-06",
        "field/core.id", "field/core.parent", "field/core.screen", "family/container-group-presets")),
    "game-map": ("tests/e2e/game-map.mjs", ("section/map", "family/game-map-and-map-legend", "section/map-legend-and-pointer",
        "field/sp.map.halfExtent", "field/sp.map.markers", "field/sp.legend.items", "field/sp.legend.headingX")),
    "legacy-menu-design": ("tests/e2e/legacy-menu-design.mjs", ("section/debug-menu", "section/controller-pc-old1",
        "section/controller-pc-old2", "section/controller-pc-old3", "section/controller-pc-old4", "section/controller-debug",
        "section/legacy-and-diagnostic-entries", "field/setting.scriptDebug", "field/setting.bigDebugLight",
        "field/setting.collisionPolys", "field/setting.headBob")),
    "ordinary-menu-focus": ("tests/e2e/ordinary-menu-focus.mjs", ("family/highlight-selection-highlight-preset",
        "field/sp.highlight.binding", "field/sp.highlight.phase", "section/options", "section/controller-pc", "field/behavior.action", "field/behavior.target")),
    "graphics-settings": ("tests/e2e/graphics-settings.mjs", ("section/graphics-settings", "section/graphics-setup-or-the-combined-display-screen",
        "family/choice-selector", "field/setting.resolution", "field/setting.aspectRatio", "field/setting.screenFormat",
        "field/setting.frameSync", "field/setting.frameLimiter", "field/setting.msaa", "field/setting.islandMemory",
        "field/setting.ps2Alpha", "field/setting.colourFilter", "field/setting.motionBlur", "field/behavior.setting")),
    "radio-selector": ("tests/e2e/radio-selector.mjs", ("family/radio-selector",
        "field/sp.radio.startX", "field/setting.radioStation", "field/layout.width",
        "field/sp.radio.wildstyle.texture","field/sp.radio.flash.texture","field/editor.visible","field/editor.lock")),
    "keyboard-controls": ("tests/e2e/keyboard-controls.mjs", ("section/keyboard-controls", "family/key-binding-table-key-capture-field",
        "field/setting.keyBinding", "field/sp.bindings.capture", "field/sp.bindings.cellDevice", "field/sp.bindings.columnWidth")),
    "controller-setup": ("tests/e2e/controller-setup.mjs", ("section/controller-pc", "field/setting.controlMethod",
        "field/setting.mouseSteering", "field/behavior.setting", "family/choice-selector")),
    "mouse-settings": ("tests/e2e/mouse-settings.mjs", ("section/mouse-controls",
        "field/setting.mouseSensitivity", "field/setting.invertMouseY", "field/setting.mouseSteering",
        "field/setting.invertPadLook", "field/sp.bars.count", "field/sp.bars.barWidth", "field/sp.bars.progress",
        "field/meter.orientation", "field/meter.direction", "field/meter.gap", "field/meter.presentation",
        "field/meter.trackImage", "field/meter.fillImage", "field/meter.thumbImage", "field/behavior.setting")),
    "persistence-recovery": ("tests/e2e/persistence-recovery.mjs", ("case/THMB-05",
        "section/automatic-persistence-no-save-commands", "section/phase-9-implement-history-automatic-persistence-and-recovery")),
    "inspector-appearance-measures": ("tests/e2e/inspector-appearance-measures.mjs", (
        "case/PROP-UX-02", "case/PROP-UX-04", "case/PROP-UX-05", "field/surface.corner", "field/surface.radius",
        "field/surface.opacity", "section/authoritative-properties-inspector-visual-blueprint-all-24-families",
        "case/PROP-UX-03", "case/PROP-UX-09", "case/SHARED-02")),
    "main-menu-owned-parts": ("tests/e2e/main-menu-owned-parts.mjs", (
        "family/backdrop-menu-backdrop-preset", "family/cursor-game-cursor-preset", "family/highlight-selection-highlight-preset",
        "family/container-group-presets", "field/core.id", "field/core.parent", "field/core.name", "field/polygon.topLeftX", "case/ELTREE-03",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-08")),
    "inspector-selection-colours": ("tests/e2e/inspector-selection-colours.mjs", (
        "family/polygon-framing-polygon-preset", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/APPEAR-01",
        "field/surface.color", "field/surface.borderColor", *(f"field/color.{corner}" for corner in
        ("topLeft","topRight","bottomLeft","bottomRight")))),
    "inspector-stroke": ("tests/e2e/inspector-stroke.mjs", (
        "family/button-source-menu-text-preset-through-its-stable-adapter", "case/PROP-UX-04", "case/PROP-UX-05", "field/surface.border", "field/surface.borderColor",
        "field/surface.borderWidth", "field/surface.borderStyle")),
    "inspector-visual-pickers": ("tests/e2e/shared-caption-typography.mjs", (
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/ASSET-UX-01", "case/FONT-03",
        "field/text.face", "field/text.weight", "field/text.style", "field/text.size", "field/text.font", "field/text.scaleX",
        "case/PROP-UX-09", "field/image.source", "field/image.mask", "field/sp.menu.logo.texture")),
    "shared-definition-names": ("tests/e2e/shared-definition-names.mjs", ("case/SHARED-01", "case/SHARED-03", "case/ASSET-UX-01")),
    "shared-caption-typography": ("tests/e2e/shared-caption-typography.mjs",
                                  ("case/SHARED-01", "case/SHARED-02", "case/SHARED-03", "case/ASSET-UX-01",
                                   "case/FONT-05", "field/core.shared", "field/text.face", "field/text.size",
                                   "field/surface.opacity", *(f"field/text.{key}" for key in ("color","scaleX","scaleY","charSpace","lineHeight","lineSpace","slant")))),
    "shared-caption-metrics": ("tests/e2e/shared-caption-typography.mjs",
                               ("case/SHARED-02", "field/core.shared", "field/text.scaleY", "field/text.charSpace",
                                "field/text.lineHeight", "field/text.lineSpace", "field/text.slant",
                                "field/text.slantRefX", "field/text.slantRefY", "case/PROP-UX-03", "case/PROP-UX-04")),
    "shared-caption-layout": ("tests/e2e/shared-caption-typography.mjs",
                              ("case/SHARED-02", "field/core.shared", "field/text.align", "field/text.wrapRule",
                               "field/text.wrapLeftPath", "field/text.wrapCenter", "field/text.wrapRightPath",
                               "field/text.proportional")),
    "shared-caption-font-hit": ("tests/e2e/shared-caption-typography.mjs",
                                ("case/SHARED-02", "field/core.shared", "field/text.size", "field/text.face", "field/input.hitBounds",
                                 *(f"field/input.inset{edge}" for edge in ("Left","Right","Top","Bottom")))),
    "shared-caption-font-variants": ("tests/e2e/shared-caption-typography.mjs", (
        "case/SHARED-02", "field/core.shared", "field/text.face", "field/text.weight", "field/text.style", "field/input.hitBounds",
        *(f"field/input.inset{edge}" for edge in ("Left","Right","Top","Bottom")))),
    "shared-caption-effects": ("tests/e2e/shared-caption-typography.mjs",
                               ("case/SHARED-02", "case/PROP-UX-03", "case/PROP-UX-04", "field/core.shared",
                                *(f"field/text.{effect}" for effect in ("background","backgroundOnly","backgroundColor",
                                    "shadowOffset","shadowColor","outlineWidth","outlineColor")))),
    "shared-heading-passes": ("tests/e2e/shared-caption-typography.mjs",
                              ("case/SHARED-02", "field/core.shared", "field/header.passX", "field/header.passY", "field/header.passColor",
                               "case/PROP-UX-03", "case/PROP-UX-04")),
    "shared-image-cursor-parts": ("tests/e2e/shared-image-design.mjs", (
        "case/SHARED-01", "case/SHARED-02", "field/core.shared", "field/image.source", "field/image.mask",
        "field/image.filter", "field/surface.opacity",
        "field/sp.cursor.image.texture", "field/sp.cursor.tint", "field/sp.cursor.shadow")),
    "shared-cursor-shadow-offsets": ("tests/e2e/shared-image-design.mjs", (
        "case/SHARED-02", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "field/core.shared",
        *(f"field/sp.cursor.{field}" for field in ("width", "height", "hotX", "hotY", "shadowX", "shadowY")))),
    "shared-image-design": ("tests/e2e/shared-image-design.mjs",
                            ("case/SHARED-01", "case/SHARED-02", "case/SHARED-03", "case/ASSET-UX-01",
                             *(f"field/layout.{field}" for field in ("constraintX","constraintY","minWidth","minHeight","maxWidth","maxHeight")),
                             *(f"field/surface.{field}" for field in ("fill","color","backImage","border","borderColor",
                                 "borderWidth","borderStyle","corner","radius")),
                             "field/core.shared", "field/image.source", "field/image.fit", "field/image.alignX",
                             "field/image.alignY", "field/image.filter", "field/image.address",
                             "field/image.cropX", "field/image.cropY", "field/image.cropWidth", "field/image.cropHeight",
                             *(f"field/uv.{corner}{axis}" for corner in ("topLeft","topRight","bottomLeft","bottomRight") for axis in "UV"),
                             "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "caption-translations": ("tests/e2e/caption-translations.mjs",
                             ("case/GXT-03", "field/text.mode", "field/game.language", "case/ELTREE-03",
                              "field/behavior.action", "field/behavior.trigger", "field/behavior.target")),
    "caption-upgrade": ("tests/e2e/caption-upgrade.mjs", ("case/GXT-03",)),
    "game-language": ("tests/e2e/game-language.mjs", ("case/GXT-01", "case/GXT-02", "case/GXT-03", "field/game.language", "field/text.mode", "case/ELTREE-07", "field/core.name")),
    "studio-feedback": ("tests/e2e/studio-feedback.mjs", ("case/CONN-02", "case/CONN-09", "case/CAPTION-05")),
    "studio-tabs": ("tests/e2e/studio-tabs.mjs", ("case/TAB-01", "case/TAB-04", "case/TAB-06", "case/ELTREE-01")),
    "main-menu-padding": ("tests/e2e/main-menu-padding.mjs",
                          ("field/layout.paddingLeft", "field/layout.paddingTop", "field/layout.paddingRight",
                           "field/layout.paddingBottom", "field/layout.sizing", "field/input.hitBounds",
                           "case/PROP-UX-03", "case/PROP-UX-04",
                           "case/PROP-UX-05", "case/PROP-UX-08")),
    "number-format": ("tests/e2e/number-format.mjs",
                      ("case/KBD-08", "case/KBD-09", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-10")),
    "canvas-wheel-controls": ("tests/e2e/canvas-wheel-verify.mjs", (
        "case/KBD-10", "case/KBD-11", "section/smart-guides-and-snapping",
        "case/ICONLIB-03", "case/MENU-UX-05", "case/MENU-UX-06", "case/MENU-UX-09")),
    "menu-item-typography": ("tests/e2e/menu-item-typography.mjs", (
        "case/ICONLIB-03", "case/MENU-UX-05", "case/MENU-UX-06", "case/MENU-UX-09")),
    "standard-menu-typography": ("tests/e2e/standard-menu-typography.mjs", ("field/text.face", "field/text.size", "case/PROP-UX-06")),
    "source-names": ("tests/e2e/source-names.mjs", ("field/core.name", "field/core.screen", "case/ELTREE-03", "case/ELTREE-07", "case/NAV-12")),
    "caption-ink": ("tests/e2e/caption-ink.mjs", ("case/MENU-07", "case/THMB-10", "case/ELTREE-06")),
    "confirmation-design": ("tests/e2e/confirmation-design.mjs", ("case/THMB-02", "case/THMB-03", "case/NAV-07")),
    "design-navigation-targets": ("tests/e2e/design-navigation-targets.mjs", ("case/NAV-07", "case/NAV-14", "case/THMB-10")),
    "navigation-map": ("tests/e2e/navigation-map.mjs", (
        "case/NAV-01", "case/NAV-02", "case/NAV-03", "case/NAV-04", "case/NAV-05",
        "case/NAV-06", "case/NAV-07", "case/NAV-08", "case/NAV-09")),
    "assets-search": ("tests/e2e/assets-search.mjs", (
        "case/ELTREE-01", "case/ASSET-UX-01", "case/ASSET-01", "case/ASSET-02", "case/ASSET-04")),
    "main-menu-screen-journey": ("tests/e2e/main-menu-screen-journey.mjs", ("section/start-menu", "field/layout.y", "field/text.size", "field/surface.opacity", "case/THMB-03", "case/PROP-UX-06", *MAIN_MENU_IDENTITY_FIELDS)),
    "main-menu-editor-names": ("tests/e2e/main-menu-editor-metadata.mjs", ("field/core.name", "case/ELTREE-03", "case/ELTREE-07")),
    "main-menu-editor-locks": ("tests/e2e/main-menu-editor-metadata.mjs", ("field/editor.lock", "case/THMB-10", "case/ELTREE-03")),
    "main-menu-editor-visibility": ("tests/e2e/main-menu-editor-visibility.mjs", ("field/editor.visible", "case/ELTREE-03", "case/PROP-UX-06")),
    "main-menu-inherited-locks": ("tests/e2e/main-menu-editor-visibility.mjs", ("field/editor.lock", "field/editor.visible", "case/ELTREE-03", "case/THMB-10")),
    "shared-definition-uses": ("tests/e2e/shared-definition-uses.mjs", ("case/SHARED-01", "case/SHARED-03", "case/ASSET-UX-01", "field/core.shared")),
    "main-menu-source": ("tests/e2e/main-menu-source.mjs", ("case/PROP-UX-01", "case/PROP-UX-06", *MAIN_MENU_IDENTITY_FIELDS)),
    "main-menu-heading": ("tests/e2e/main-menu-heading.mjs", (
        "case/KBD-05", "case/THMB-03", "field/text.key",
        "field/header.passX", "field/header.passY", "field/header.passColor", "field/text.size",
        "field/text.scaleX", "field/text.scaleY", "field/text.color", "field/text.face",
        "field/layout.placement", "field/layout.x", "field/layout.y", "field/layout.sizing", "field/layout.width", "field/layout.height",
        *(f"field/layout.padding{edge}" for edge in ("Left", "Top", "Right", "Bottom")),
        "case/RENDER-03", "case/FONT-03", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-heading-typography": ("tests/e2e/main-menu-heading-typography.mjs", HEADING_TYPOGRAPHY_FIELDS),
    "main-menu-heading-resource-typography": ("tests/e2e/main-menu-heading-typography.mjs", (
        *HEADING_TYPOGRAPHY_FIELDS, "field/text.key", "field/text.size", "field/text.scaleX", "field/text.scaleY")),
    "authored-caption-typography": ("tests/e2e/authored-caption-typography.mjs", (
        *HEADING_TYPOGRAPHY_FIELDS, "field/text.scaleY", "field/input.hitBounds")),
    "main-menu-resource-typography": ("tests/e2e/authored-caption-typography.mjs", (
        *HEADING_TYPOGRAPHY_FIELDS, "field/text.mode", "field/text.key", "field/text.scaleY", "field/input.hitBounds")),
    "main-menu-stock-font-scale": ("tests/e2e/authored-caption-typography.mjs", ("field/text.scaleX", "field/text.scaleY")),
    "authored-row-typography": ("tests/e2e/authored-caption-typography.mjs", (
        "field/text.mode", "field/text.align", "field/text.wrapRule", "field/text.wrapLeftPath", "field/text.wrapCenter",
        "field/text.wrapRightPath", "field/text.slant", "field/text.slantRefY", "field/text.background", "field/text.outlineWidth",
        "field/input.hitBounds")),
    "main-menu-selection-caption-content": ("tests/e2e/main-menu-selection-caption-content.mjs", (
        "field/text.mode", "field/text.literal", "field/text.key", "field/text.formatted", "field/text.fallback", "field/game.language",
        "family/text-screen-title-prompt-helper-text", "family/button-source-menu-text-preset-through-its-stable-adapter",
        "case/GXT-02", "case/GXT-03", "case/SHARED-02", "case/PROP-UX-04", "case/PROP-UX-06", "case/PROP-UX-08")),
    "main-menu-text": ("tests/e2e/main-menu-text.mjs",
                       ("field/text.mode", "field/text.literal", "field/text.key", "field/text.formatted",
                        "field/text.fallback", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-font-size": ("tests/e2e/main-menu-font-size.mjs",
                            ("field/text.size", "case/FONT-03", "case/FONT-05", "case/PROP-UX-03",
                             "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-font-family": ("tests/e2e/main-menu-font-family.mjs",
                              ("field/text.font", "field/text.face", "case/FONT-01", "case/FONT-03", "case/FONT-05", "case/FONT-06", "case/PROP-UX-04",
                               "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-state-typography": ("tests/e2e/main-menu-state-typography.mjs",
                                   ("field/text.face", "field/text.size", "case/FONT-03", "case/FONT-05", "case/FONT-06",
                                    "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "design-text-density": ("tests/e2e/design-text-density.mjs", ("case/FONT-06",)),
    "studio-font-recovery": ("tests/e2e/studio-font-recovery.mjs", ("case/FONT-01", "case/FONT-02", "case/FONT-03",
                             "case/FONT-05", "case/FONT-06", "field/text.face")),
    "hud-bank-font": ("tests/e2e/hud-bank-font.mjs", ("case/GXT-02", "field/game.language", "case/FONT-01", "case/FONT-03",
                      "case/FONT-05", "case/FONT-06", "case/RENDER-03", "field/text.font", "field/text.face", "field/text.size")),
    "standard-menu-preview": ("tests/e2e/standard-menu-preview.mjs", ("case/HOST-05", "case/RENDER-03",
        "section/briefs", "section/stats", "field/sp.briefs.entries", "field/sp.stats.content",
        "section/choose-load-slot","section/choose-delete-slot","section/choose-save-slot","field/sp.slot.name","field/sp.slot.date")),
    "main-menu-appearance": ("tests/e2e/main-menu-appearance.mjs",
                             ("field/text.color", "case/APPEAR-01", "case/PROP-UX-04", "case/PROP-UX-05",
                              "case/PROP-UX-08", "case/PROP-UX-10")),
    "main-menu-preview-state": ("tests/e2e/main-menu-preview-state.mjs", ("case/MENU-UX-07", "case/MENU-UX-10")),
    "element-accessibility": ("tests/e2e/element-accessibility.mjs", ("case/ELTREE-03", "case/ELTREE-05", "case/THMB-12")),
    "screen-discovery": ("tests/e2e/screen-discovery.mjs", ("case/THMB-01", "case/THMB-02", "case/ELTREE-07", "field/core.name")),
    "stock-control-inventory": ("tests/e2e/screen-discovery.mjs", ("case/PROP-UX-04", "field/core.id")),
    "main-menu-stock-controls": ("tests/e2e/screen-discovery.mjs", ("case/PROP-UX-04", "field/core.id")),
    "tree-selection": ("tests/e2e/tree-selection.mjs", ("case/THMB-03", "case/THMB-12", "case/ELTREE-06", "field/core.name")),
    "element-tree-insertion": ("tests/e2e/element-tree-insertion.mjs", ("case/ELTREE-03", "case/ELTREE-04", "case/ELTREE-05", "case/ELTREE-06", "case/THMB-01", "case/THMB-11", "case/THMB-12")),
    "element-search": ("tests/e2e/element-search.mjs", (
        "case/ELTREE-01", "case/ELTREE-02", "case/ELTREE-03", "case/ELTREE-05", "case/ELTREE-06", "case/ELTREE-07", "case/THMB-01", "case/THMB-03", "case/THMB-11", "case/THMB-12")),
    "main-menu-selection-transforms": ("tests/e2e/selection-transforms.mjs", (
        "section/alignment-and-distribution-one-multi-selection-command-system",
        "field/core.parent", "field/layout.x", "field/layout.y", "field/layout.width", "field/layout.height",
        "case/MENU-07", "case/THMB-10", "case/ELTREE-06", "case/KBD-07")),
    "main-menu-gesture-settlement": ("tests/e2e/gesture-settlement.mjs", (
        "section/continuous-canvas-dragging-one-gesture-owner", "case/MENU-07", "case/THMB-10", "case/KBD-07", "case/KBD-09", "case/SHARED-02")),
    "main-menu-containers": ("tests/e2e/main-menu-containers.mjs", (
        "field/layout.paddingLeft", "field/layout.paddingTop", "field/input.hitBounds", "field/input.insetLeft",
        "field/layout.minWidth", "field/layout.aspectLock",
        "field/runtime.visible", "field/runtime.enabled", "field/focus.eligible",
        "field/behavior.action", "field/behavior.trigger", "field/behavior.target",
        "field/core.parent", "field/core.order", "field/layout.x", "field/layout.y", "field/layout.placement",
        "field/layout.sizing", "field/layout.width", "field/layout.height", "field/editor.visible", "field/editor.lock",
        "case/PROP-UX-03", "case/PROP-UX-07",
        "case/MENU-07", "case/THMB-03", "case/THMB-10", "case/THMB-12", "case/ELTREE-04", "case/ELTREE-06",
        "case/KBD-01", "case/KBD-02", "case/KBD-07", "case/KBD-09", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-container-surface": ("tests/e2e/main-menu-container-surface.mjs", (
        "family/panel", "family/container-group-presets", "field/core.parent", "field/layout.x", "field/layout.y", "field/layout.width", "field/layout.height",
        "field/layout.overflow", "field/image.fit",
        "field/surface.fill", "field/surface.color", "field/surface.backImage", "field/surface.border",
        "field/surface.opacity", "field/surface.borderColor", "field/surface.borderWidth", "field/surface.borderStyle",
        "field/surface.corner", "field/surface.radius",
        "case/ELTREE-04", "case/ELTREE-06", "case/THMB-03", "case/THMB-10",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "shared-container-design": ("tests/e2e/shared-container-design.mjs", (
        "family/panel", "field/core.shared", "field/surface.backImage", "field/surface.fill", "field/image.fit",
        "field/surface.opacity", "field/surface.corner", "field/surface.radius",
        "field/surface.color", "field/surface.border", "field/surface.borderColor", "field/surface.borderWidth", "field/surface.borderStyle",
        "case/SHARED-01", "case/SHARED-02", "case/SHARED-03")),
    "container-size-limits": ("tests/e2e/container-size-limits.mjs", (
        "family/panel", "field/core.shared", "field/layout.aspectLock", "field/layout.width", "field/layout.height",
        "field/layout.minWidth", "field/layout.minHeight", "field/layout.maxWidth", "field/layout.maxHeight",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08", "case/SHARED-02")),
    "button-artwork-composition": ("tests/e2e/button-artwork-composition.mjs", (
        "field/button.arrange", "field/button.gap", "field/image.tint", "field/button.art", "field/core.shared",
        "case/SHARED-02", "case/PROP-UX-03", "case/PROP-UX-04")),
    "button-artwork-mask": ("tests/e2e/button-artwork-mask.mjs", (
        "field/image.mask", "field/button.art", "field/core.shared", "case/PROP-UX-03", "case/PROP-UX-04", "case/SHARED-02")),
    "button-artwork-layout": ("tests/e2e/button-artwork-layout.mjs", (
        *(f"field/image.{field}" for field in ("fit", "alignX", "alignY", "cropX", "cropY", "cropWidth", "cropHeight")),
        "field/button.art", "field/core.shared", "case/PROP-UX-03", "case/PROP-UX-04", "case/SHARED-02")),
    "button-artwork-uv": ("tests/e2e/button-artwork-uv.mjs", (
        *(f"field/uv.{corner}{axis}" for corner in ("topLeft","topRight","bottomLeft","bottomRight") for axis in "UV"),
        "field/button.art", "field/image.address", "field/core.shared",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/SHARED-02")),
    "button-artwork-sampling": ("tests/e2e/button-artwork-sampling.mjs", (
        "field/image.filter", "field/image.address", "field/button.art", "field/core.shared",
        "family/button-source-menu-text-preset-through-its-stable-adapter",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/SHARED-02")),
    "button-artwork-size": ("tests/e2e/button-artwork-size.mjs", (
        "field/button.art", "family/button-source-menu-text-preset-through-its-stable-adapter",
        "section/authoritative-properties-inspector-visual-blueprint-all-24-families",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/SHARED-02")),
    "caption-overflow": ("tests/e2e/caption-overflow.mjs", (
        "field/layout.overflow", "field/layout.sizing", "field/core.shared", "field/input.hitBounds",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/SHARED-02")),
    "shared-caption-padding": ("tests/e2e/shared-caption-padding.mjs", (
        *(f"field/layout.padding{edge}" for edge in ("Left","Top","Right","Bottom")),
        "field/core.shared", "case/PROP-UX-03", "case/PROP-UX-04", "case/SHARED-02")),
    "shared-caption-position": ("tests/e2e/shared-caption-position.mjs", (
        "field/layout.x", "field/layout.y", "field/layout.placement", "field/core.shared",
        "case/PROP-UX-04", "case/PROP-UX-05", "case/SHARED-02")),
    "linked-image-precision": ("tests/e2e/background-position.mjs", (
        "section/compound-properties-in-the-properties-inspector", "field/layout.x", "field/layout.y",
        "field/layout.width", "field/layout.height", "field/core.shared", "case/PROP-UX-04", "case/SHARED-02", "case/KBD-07")),
    "background-position": ("tests/e2e/background-position.mjs", (
        "field/layout.x", "field/layout.y", "field/layout.placement", "field/core.shared",
        "case/PROP-UX-04", "case/PROP-UX-05", "case/SHARED-02", "case/KBD-07")),
    "backdrop-overflow": ("tests/e2e/backdrop-overflow.mjs", (
        "field/layout.overflow", "case/PROP-UX-04", "case/PROP-UX-05", "case/THMB-10")),
    "backdrop-padding": ("tests/e2e/backdrop-padding.mjs", (
        "field/layout.paddingLeft", "field/layout.paddingTop", "field/layout.paddingRight", "field/layout.paddingBottom",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "reusable-insertion": ("tests/e2e/reusable-insertion.mjs", ("field/core.shared", "case/SHARED-02", "case/ELTREE-01",
        "case/THMB-10", "case/ELCLASS-02", "field/layout.x", "field/layout.y", "field/core.type",
        "field/button.art", "field/button.arrange", "field/button.gap")),
    "document-transition": ("tests/e2e/document-transition.mjs", (
        "case/KBD-12", "case/KBD-13", "case/KBD-14", "case/THMB-03", "case/ELTREE-06", "case/TAB-03", "field/layout.y")),
    "tree-commands": ("tests/e2e/tree-commands.mjs", (
        "case/ELTREE-03", "case/ELTREE-04", "case/THMB-12", "field/editor.visible", "field/editor.lock")),
    "clipped-visual-focus": ("tests/e2e/clipped-visual-focus.mjs", (
        "field/layout.overflow", "field/focus.eligible", "field/focus.order", "field/behavior.target")),
    "canvas-selection": ("tests/e2e/canvas-selection.mjs", (
        "case/ELTREE-03", "case/KBD-07", "field/core.order")),
    "source-asset-uses": ("tests/e2e/source-asset-uses.mjs", (
        "case/ASSET-01", "case/ASSET-04", "case/GXT-01")),
    "file-status-paint": ("tests/e2e/file-status-paint.mjs", (
        "field/surface.color", "field/text.color", "section/saving-in-progress", "case/PROP-UX-06")),
    "file-progress": ("tests/e2e/file-progress.mjs", (
        "section/loading-in-progress", "section/deleting-in-progress", "section/saving-in-progress", "case/ELTREE-03")),
    "stage-asset-use": ("tests/e2e/stage-asset-use.mjs", (
        "field/sp.loading.outroImage", "case/ASSET-01", "case/ASSET-04")),
    "outro-image": ("tests/e2e/outro-image.mjs", (
        "field/sp.loading.outroImage", "case/ASSET-01", "case/ASSET-04")),
    "outro-paint": ("tests/e2e/outro-paint.mjs", (
        "field/sp.loading.imageTint", "field/sp.outro.sides", "case/PROP-UX-06")),
    "outro-stage": ("tests/e2e/outro-stage.mjs", (
        "field/sp.outro.alpha", "field/sp.outro.sides", "field/sp.outro.timer", "case/ELTREE-03")),
    "splash-assets": ("tests/e2e/splash-assets.mjs", (
        "case/ASSET-01", "case/ASSET-02", "case/ASSET-04")),
    "dictionary-assets": ("tests/e2e/dictionary-assets.mjs", (
        "case/ASSET-01", "case/ASSET-02", "case/ASSET-04", "case/GXT-01")),
    "font-uses": ("tests/e2e/font-uses.mjs", (
        "case/ASSET-02", "case/ASSET-04", "field/text.face")),
    "previous-screen-language": ("tests/e2e/previous-screen-language.mjs", (
        "case/GXT-02", "field/game.language", "field/sp.message.binding", "section/exit", "section/start-menu")),
    "previous-screen-typography": ("tests/e2e/previous-screen-typography.mjs", (
        "field/text.size", "case/PROP-UX-06", "field/sp.message.binding", "field/sp.helper.key",
        "field/sp.backdrop.phase", "section/exit", "section/options", "section/start-menu",
        "field/text.mode", "field/text.literal", "field/text.key", "case/GXT-03", "case/SHARED-02")),
    "visual-command": ("tests/e2e/visual-command.mjs", (
        "field/behavior.action", "field/behavior.trigger", "field/focus.eligible")),
    "visual-actions": ("tests/e2e/visual-actions.mjs", (
        "field/behavior.action", "field/behavior.target", "field/behavior.trigger", "field/focus.order",
        "field/image.tint", "field/text.color", "field/surface.opacity", "case/SHARED-02",
        "field/input.hitBounds", "field/input.insetLeft",
        "field/focus.eligible", "field/runtime.enabled", "family/text-screen-title-prompt-helper-text",
        "case/KBD-07", "case/PROP-UX-04", "case/PROP-UX-07")),
    "selection-duplicate": ("tests/e2e/selection-duplicate.mjs", (
        "case/KBD-01","case/KBD-02","case/KBD-05","case/ELTREE-03",
        "field/core.parent","field/core.order","family/container-group-presets")),
    "main-menu-delete": ("tests/e2e/main-menu-delete.mjs", (
        "case/KBD-01","case/KBD-02","case/KBD-06","case/ELTREE-03","case/ELTREE-06",
        "field/core.parent","field/core.order","field/focus.initial","field/focus.down")),
    "main-menu-clipboard": ("tests/e2e/main-menu-clipboard.mjs", (
        "case/KBD-01","case/KBD-02","case/KBD-03","case/KBD-04","case/ELTREE-03",
        "field/core.parent","field/core.order","family/container-group-presets")),
    "shared-highlight-paint": ("tests/e2e/shared-highlight-paint.mjs", (
        "family/highlight-selection-highlight-preset","field/core.shared","field/sp.highlight.geometry","field/sp.highlight.binding",
        *(f"field/sp.highlight.{corner}.delta{axis}" for corner in ("topLeft","topRight","bottomLeft","bottomRight") for axis in "XY"),
        *(f"field/uv.{corner}{axis}" for corner in ("topLeft","topRight","bottomLeft","bottomRight") for axis in "UV"),
        "field/image.address","field/image.filter","field/surface.backImage","field/surface.fill","field/surface.border",
        "field/surface.borderColor","field/surface.borderWidth","field/surface.borderStyle","case/PROP-UX-04","case/SHARED-02")),
    "shared-backdrop-layout": ("tests/e2e/shared-backdrop-layout.mjs", (
        "family/backdrop-menu-backdrop-preset","field/core.shared","field/layout.sizing","field/layout.width","field/layout.height",
        "field/layout.minWidth","field/layout.maxWidth","field/layout.minHeight","field/layout.maxHeight",
        "field/layout.x","field/layout.y","field/layout.constraintX","field/layout.constraintY","case/PROP-UX-06",
        "case/THMB-10","case/KBD-07","field/layout.overflow","field/layout.paddingLeft",
        "field/layout.paddingRight","field/layout.paddingTop","field/layout.paddingBottom","case/SHARED-02","case/PROP-UX-04")),
    "source-part-styles": ("tests/e2e/source-part-styles.mjs", (
        "family/backdrop-menu-backdrop-preset", "family/highlight-selection-highlight-preset", "family/cursor-game-cursor-preset",
        "field/core.shared", "field/motion.style", "field/sp.backdrop.fadeStep",
        "field/sp.backdrop.fadeInterval", "field/sp.backdrop.jitter", "field/sp.backdrop.frameTint",
        "field/sp.backdrop.textureTint", "field/surface.opacity", "field/sp.highlight.jitterX",
        "field/sp.highlight.jitterY", "field/sp.highlight.interval", "field/sp.highlight.step",
        "field/sp.highlight.fill", "field/sp.cursor.width", "field/sp.cursor.height",
        "field/sp.cursor.hotX", "field/sp.cursor.hotY", "field/layout.minWidth",
        "field/layout.minHeight", "field/layout.maxWidth", "field/layout.maxHeight",
        "case/PROP-UX-04", "case/SHARED-02")),
    "shared-caption-content": ("tests/e2e/shared-caption-content.mjs", (
        "field/text.mode", "field/text.key", "field/text.literal", "field/text.formatted", "field/text.fallback",
        "field/core.shared", "case/GXT-03", "case/PROP-UX-04", "case/SHARED-02")),
    "linked-caption-modes": ("tests/e2e/shared-caption-content.mjs", (
        "field/text.mode", "field/text.literal", "field/text.formatted", "field/game.language", "field/text.face",
        "field/text.color", "field/core.shared", "case/GXT-03", "case/PROP-UX-04", "case/SHARED-02")),
    "shared-caption-size": ("tests/e2e/shared-caption-size.mjs", (
        "field/layout.sizing", "field/layout.width", "field/layout.height", "field/input.hitBounds",
        "field/core.shared", "case/PROP-UX-04", "case/PROP-UX-05", "case/SHARED-02")),
    "image-size": ("tests/e2e/image-size.mjs", (
        "field/layout.sizing", "field/layout.width", "field/layout.height", "field/layout.minWidth", "field/layout.minHeight",
        "field/layout.maxWidth", "field/layout.maxHeight", "field/layout.aspectLock", "field/core.shared", "case/PROP-UX-04",
        "case/PROP-UX-05", "case/SHARED-02")),
    "backdrop-size": ("tests/e2e/backdrop-size.mjs", (
        "field/layout.sizing", "field/layout.width", "field/layout.height", "field/layout.aspectLock",
        "field/layout.minWidth", "field/layout.minHeight", "field/layout.maxWidth", "field/layout.maxHeight",
        "case/PROP-UX-04", "case/PROP-UX-05", "case/THMB-10")),
    "backdrop-anchors": ("tests/e2e/backdrop-constraints.mjs", (
        "field/layout.constraintX", "field/layout.constraintY", "field/core.shared", "case/PROP-UX-04", "case/PROP-UX-05", "case/SHARED-02")),
    "backdrop-transforms": ("tests/e2e/backdrop-transforms.mjs", (
        "field/layout.x", "field/layout.y", "field/layout.placement", "case/PROP-UX-06", "case/THMB-10", "case/KBD-07")),
    "caption-transforms": ("tests/e2e/caption-transforms.mjs", (
        "field/layout.placement", "field/input.hitBounds", "field/core.shared",
        "case/THMB-10", "case/PROP-UX-03", "case/PROP-UX-04", "case/SHARED-02")),
    "caption-anchors": ("tests/e2e/caption-constraints.mjs", (
        "field/layout.constraintX", "field/layout.constraintY", "field/layout.placement",
        "case/PROP-UX-04", "case/PROP-UX-05", "case/SHARED-02")),
    "caption-size-limits": ("tests/e2e/caption-size-limits.mjs", (
        "family/text-screen-title-prompt-helper-text", "family/button-source-menu-text-preset-through-its-stable-adapter",
        "field/core.shared", "field/layout.sizing", "field/layout.width", "field/layout.height", "field/layout.aspectLock",
        "field/layout.minWidth", "field/layout.maxWidth", "field/layout.minHeight", "field/layout.maxHeight",
        "field/behavior.action", "field/behavior.target", "field/behavior.trigger",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08", "case/SHARED-02")),
    "container-flow": ("tests/e2e/container-flow.mjs", (
        "section/authoritative-properties-inspector-visual-blueprint-all-24-families",
        "section/compound-rows-across-the-24-element-families", "family/container-group-presets", "family/panel",
        "field/core.parent", "field/core.order", "field/layout.x", "field/layout.y", "field/layout.sizing",
        "field/layout.width", "field/layout.height", "field/surface.color",
        *(f"field/layout.padding{side}" for side in ("Left", "Top", "Right", "Bottom")),
        "case/MENU-07", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08", "case/PROP-UX-10")),
    "main-menu-hierarchy": ("tests/e2e/main-menu-hierarchy.mjs", (
        "field/core.parent", "field/core.order", "case/THMB-10", "case/KBD-01", "case/KBD-07",
        "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-parent-options": ("tests/e2e/main-menu-hierarchy-options.mjs", (
        "field/core.parent", "case/ELTREE-04", "case/THMB-10", "case/PROP-UX-06")),
    "main-menu-visual-order-options": ("tests/e2e/main-menu-hierarchy-options.mjs", (
        "field/core.order", "case/ELTREE-04", "case/THMB-10", "case/PROP-UX-06")),
    "main-menu-selection-parent": ("tests/e2e/main-menu-hierarchy-options.mjs", (
        "field/core.parent", "case/ELTREE-04", "case/THMB-10", "case/PROP-UX-06")),
    "main-menu-selection-order": ("tests/e2e/main-menu-hierarchy-options.mjs", (
        "field/core.order", "case/ELTREE-04", "case/THMB-10", "case/PROP-UX-06")),
    "main-menu-visual-conditions": ("tests/e2e/main-menu-visual-conditions.mjs", (
        "field/runtime.condition", "case/ELTREE-03", "case/PROP-UX-04", "case/PROP-UX-08")),
    "authored-visual-conditions": ("tests/e2e/main-menu-visual-conditions.mjs", (
        "field/runtime.condition", "case/ELTREE-03", "case/PROP-UX-04", "case/PROP-UX-08")),
    "main-menu-interaction": ("tests/e2e/main-menu-interaction.mjs", (
        "section/start-menu",
        "field/editor.visible", "field/runtime.visible", "field/runtime.enabled", "field/runtime.condition",
        "field/focus.eligible", "field/focus.order", "field/focus.initial", "field/focus.up", "field/focus.down",
        "field/focus.left", "field/focus.right", "field/behavior.action", "field/behavior.trigger", "field/behavior.target",
        "case/ELTREE-03", "case/ELTREE-06", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05",
        "case/PROP-UX-07", "case/PROP-UX-08","case/NAV-12")),
    "main-menu-selection-navigation": ("tests/e2e/main-menu-interaction.mjs", (
        "field/editor.visible", "field/runtime.visible", "field/focus.initial", "case/ELTREE-03", "field/focus.order", "field/focus.up", "field/focus.down", "field/focus.left", "field/focus.right",
        "case/PROP-UX-04", "case/PROP-UX-06", "case/PROP-UX-08")),
    "main-menu-selection-button-style": ("tests/e2e/main-menu-button.mjs", (
        "family/button-source-menu-text-preset-through-its-stable-adapter", "field/button.treatment",
        "field/state.transition", "field/state.time", "field/state.easing", "field/state.pressScale",
        "field/surface.fill", "field/surface.color", "field/surface.backImage",
        "case/APPEAR-01", "case/SHARED-02", "case/PROP-UX-04", "case/PROP-UX-06", "case/PROP-UX-08")),
    "main-menu-button": ("tests/e2e/main-menu-button.mjs", (
        "family/button-source-menu-text-preset-through-its-stable-adapter", "field/button.treatment", "field/button.art", "field/button.arrange", "field/button.gap",
        "field/state.transition", "field/state.time", "field/state.easing", "field/state.pressScale",
        "field/surface.fill", "field/surface.opacity", "field/surface.color", "field/surface.backImage",
        "field/surface.border", "field/surface.borderColor", "field/surface.borderWidth", "field/surface.borderStyle",
        "field/surface.corner", "field/surface.radius", "field/image.tint",
        "case/APPEAR-01", "case/SHARED-02", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08", "case/PROP-UX-10")),
    "main-menu-logo-appearance": ("tests/e2e/main-menu-logo-appearance.mjs", ("section/start-menu", "field/surface.opacity", "field/image.filter",
                                 "case/APPEAR-01", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-backdrop-opacity": ("tests/e2e/main-menu-backdrop-opacity.mjs", ("field/surface.opacity",
                                    "case/APPEAR-01", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-backdrop-tints": ("tests/e2e/main-menu-backdrop-tints.mjs",
                                ("field/sp.backdrop.frameTint", "field/sp.backdrop.textureTint",
                                 "case/APPEAR-01", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-backdrop-motion": ("tests/e2e/main-menu-backdrop-motion.mjs",
                                  ("section/start-menu", "section/new-game", "field/text.mode", "field/text.literal", "field/motion.style", "field/sp.backdrop.fadeStep", "field/sp.backdrop.fadeInterval",
                                   "field/sp.backdrop.jitter", "field/sp.backdrop.phase", "case/APPEAR-01", "case/THMB-07",
                                   "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-highlight": ("tests/e2e/main-menu-highlight.mjs", (
        "field/sp.highlight.binding", "field/sp.highlight.fill", "field/sp.highlight.geometry",
        "field/sp.highlight.jitterX", "field/sp.highlight.jitterY", "field/sp.highlight.interval",
        "field/sp.highlight.step", "field/sp.highlight.phase", "field/motion.style",
        *(f"field/sp.highlight.{corner}.delta{axis}"
          for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "XY"),
        "field/surface.fill", "field/surface.backImage", "field/surface.opacity", "field/surface.border",
        "field/surface.borderStyle", "field/surface.borderColor", "field/surface.borderWidth",
        "field/image.address", "field/image.filter",
        *(f"field/uv.{corner}{axis}"
          for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "UV"),
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-cursor": ("tests/e2e/main-menu-cursor.mjs", (
        "section/start-menu",
        *(f"field/sp.cursor.{field}" for field in ("width", "height", "hotX", "hotY", "shadowX", "shadowY",
                                                   "tint", "shadow", "visible", "image.texture")),
        "field/image.mask", "field/image.filter", "field/surface.opacity", "field/runtime.visible", "field/runtime.condition",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "shared-frame-design": ("tests/e2e/shared-frame-design.mjs", (
        "family/polygon-framing-polygon-preset", "field/core.shared", "case/SHARED-02",
        "field/polygon.topLeftX", "field/color.topLeft", "field/uv.topLeftU", "field/surface.backImage", "field/surface.fill",
        "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05")),
    "main-menu-frames": ("tests/e2e/main-menu-frames.mjs", (
        "family/polygon-framing-polygon-preset", "field/polygon.order", "field/surface.fill", "field/surface.color", "field/surface.opacity",
        "field/surface.border", "field/surface.borderColor", "field/surface.borderWidth",
        "field/surface.borderStyle", "field/surface.backImage", "field/image.address", "field/image.filter",
        *(f"field/polygon.{corner}{axis}" for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "XY"),
        *(f"field/uv.{corner}{axis}" for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "UV"),
        *(f"field/color.{corner}" for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight")),
        "case/APPEAR-01", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-image-layout": ("tests/e2e/main-menu-image-layout.mjs", ("field/image.fit", "field/image.address", "field/image.alignX",
                                "field/image.alignY", "field/image.filter", "field/image.cropX", "field/image.cropY",
                                "field/image.cropWidth", "field/image.cropHeight", "case/APPEAR-01",
                                "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05")),
    "image-visibility-recovery": ("tests/e2e/main-menu-image-geometry.mjs", ("field/editor.visible", "field/runtime.visible", "case/PROP-UX-06")),
    "cursor-flip-recovery": ("tests/e2e/main-menu-image-geometry.mjs", ("case/PROP-UX-03", "case/PROP-UX-06")),
    "main-menu-image-geometry": ("tests/e2e/main-menu-image-geometry.mjs", (
        "field/layout.aspectLock", "field/layout.overflow", "field/layout.constraintX", "field/layout.constraintY",
        "field/layout.minWidth", "field/layout.maxWidth", "field/layout.minHeight", "field/layout.maxHeight",
        "field/runtime.visible", "field/editor.visible",
        *(f"field/uv.{corner}{axis}" for corner in ("topLeft", "topRight", "bottomLeft", "bottomRight") for axis in "UV"),
        "field/image.fit", "field/image.alignX", "field/image.alignY", "field/image.address",
        "field/image.cropX", "field/image.cropY", "field/image.cropWidth", "field/image.cropHeight",
        "field/surface.fill", "field/surface.color",
        "field/surface.backImage", "field/surface.border", "field/surface.borderColor", "field/surface.borderWidth",
        "field/surface.borderStyle", "field/surface.corner", "field/surface.radius", "case/PROP-UX-03", "case/PROP-UX-04",
        "case/PROP-UX-05", "case/PROP-UX-08", "case/APPEAR-01")),
    "main-menu-imported-images": ("tests/e2e/main-menu-imported-images.mjs",
        ("field/sp.menu.logo.texture", "field/sp.backdrop.image.texture", "field/image.source", "field/image.mask",
         "field/button.art", "field/core.shared", "field/image.cropWidth", "case/ASSET-01", "case/ASSET-02", "case/ASSET-03", "case/ASSET-04", "case/ASSET-UX-01",
         "case/SHARED-01", "case/SHARED-02", "case/SHARED-03")),
    "main-menu-image-resources": ("tests/e2e/main-menu-image-resources.mjs",
                                  ("field/sp.backdrop.image.texture", "field/sp.menu.logo.texture", "field/image.mask",
                                   "case/PROP-UX-04", "case/PROP-UX-05")),
    "main-menu-image-tint": ("tests/e2e/main-menu-image-tint.mjs",
                             ("field/image.tint", "case/APPEAR-01", "case/PROP-UX-04",
                              "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-placement": ("tests/e2e/main-menu-placement.mjs",
                            ("section/start-menu", "field/layout.placement", "field/layout.x", "field/layout.y",
                             "case/PROP-UX-02", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-layout": ("tests/e2e/main-menu-layout.mjs", (
        "field/menu.startX", "field/menu.startY", "field/menu.lineHeight", "field/menu.xMargin", "field/menu.borderPolicy",
        "section/screen-menu-layout-and-native-text-bindings",
        "field/layout.placement", "field/input.hitBounds", "case/PROP-UX-02", "case/PROP-UX-03",
        "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-sizing": ("tests/e2e/main-menu-sizing.mjs",
                         ("field/layout.sizing", "field/layout.width", "field/layout.height",
                          "case/PROP-UX-02", "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
    "main-menu-hit-area": ("tests/e2e/main-menu-hit-area.mjs",
                           ("field/input.hitBounds", "field/input.insetLeft", "field/input.insetTop",
                            "field/input.insetRight", "field/input.insetBottom",
                            "case/PROP-UX-03", "case/PROP-UX-04", "case/PROP-UX-05", "case/PROP-UX-08")),
}


# Additional screens observed by a journey, including screens built from
# provider IDs inside the test. A navigation destination alone is insufficient.
SCREEN_AREA_GROUPS = {
    "MENUPAGE_START_MENU": (
        "persistence-recovery", "inspector-appearance-measures", "inspector-selection-colours",
        "inspector-stroke", "inspector-visual-pickers", "shared-definition-names",
        "shared-caption-typography", "shared-caption-metrics", "shared-caption-layout",
        "shared-caption-font-hit", "shared-caption-font-variants", "shared-caption-effects",
        "shared-heading-passes", "shared-image-cursor-parts", "shared-cursor-shadow-offsets",
        "shared-image-design", "caption-translations", "caption-upgrade", "game-language", "studio-feedback",
        "number-format", "canvas-wheel-controls", "menu-item-typography", "source-names", "caption-ink", "design-navigation-targets",
        "navigation-map", "assets-search", "shared-definition-uses", "authored-caption-typography",
        "authored-row-typography", "design-text-density", "studio-font-recovery", "element-accessibility",
        "tree-selection", "element-tree-insertion", "element-search", "shared-container-design",
        "container-size-limits", "button-artwork-composition", "button-artwork-mask", "button-artwork-layout",
        "button-artwork-uv", "button-artwork-sampling", "button-artwork-size", "caption-overflow",
        "shared-caption-padding", "shared-caption-position", "linked-image-precision", "background-position",
        "backdrop-overflow", "backdrop-padding", "reusable-insertion", "document-transition", "tree-commands",
        "clipped-visual-focus", "canvas-selection", "source-asset-uses", "font-uses", "previous-screen-language",
        "previous-screen-typography", "visual-command", "visual-actions", "selection-duplicate",
        "shared-highlight-paint", "shared-backdrop-layout", "source-part-styles", "shared-caption-content",
        "linked-caption-modes", "shared-caption-size", "image-size", "backdrop-size", "backdrop-anchors",
        "backdrop-transforms", "caption-transforms", "caption-anchors", "caption-size-limits", "container-flow",
        "authored-visual-conditions", "shared-frame-design", "image-visibility-recovery", "cursor-flip-recovery",
    ),
    "MENUPAGE_NEW_GAME": ("standard-menu-preview", "previous-screen-typography", "caption-size-limits"),
    "MENUPAGE_OPTIONS": (
        "document-insertion", "ordinary-menu-focus", "caption-translations", "game-language", "studio-tabs",
        "standard-menu-typography", "source-names", "design-navigation-targets", "design-text-density",
        "studio-font-recovery", "standard-menu-preview", "tree-selection", "document-transition",
        "clipped-visual-focus", "previous-screen-typography", "visual-actions", "caption-size-limits",
    ),
    "MENUPAGE_SOUND_SETTINGS": ("radio-selector", "ordinary-menu-focus", "caption-translations", "studio-tabs"),
    "MENUPAGE_DISPLAY_SETTINGS": ("standard-menu-preview", "studio-feedback"),
    "MENUPAGE_GRAPHICS_SETTINGS": ("graphics-settings",),
    "MENUPAGE_CONTROLLER_PC": ("controller-setup", "ordinary-menu-focus"),
    "MENUPAGE_MOUSE_CONTROLS": ("mouse-settings",),
    "MENUPAGE_KEYBOARD_CONTROLS": ("keyboard-controls",),
    "MENUPAGE_SKIN_SELECT": ("source-names",),
    "MENUPAGE_PAUSE_MENU": ("standard-menu-preview", "source-names", "shared-definition-uses"),
    "MENUPAGE_CHOOSE_LOAD_SLOT": ("standard-menu-preview", "source-names"),
    "MENUPAGE_LOAD_SLOT_CONFIRM": ("confirmation-design",),
    "MENUPAGE_LOADING_IN_PROGRESS": ("file-progress", "file-status-paint", "element-search"),
    "MENUPAGE_LOAD_FAILED": ("element-search",),
    "MENUPAGE_CHOOSE_SAVE_SLOT": ("standard-menu-preview", "confirmation-design", "element-search"),
    "MENUPAGE_SAVE_OVERWRITE_CONFIRM": ("confirmation-design", "element-search"),
    "MENUPAGE_SAVING_IN_PROGRESS": ("file-progress", "file-status-paint"),
    "MENUPAGE_SAVE_CUSTOM_WARNING": ("confirmation-design",),
    "MENUPAGE_SAVE_UNUSED": ("source-names",),
    "MENUPAGE_SAVE_FAILED_2": ("confirmation-design", "element-search"),
    "MENUPAGE_CHOOSE_DELETE_SLOT": ("standard-menu-preview",),
    "MENUPAGE_DELETING_IN_PROGRESS": ("file-progress", "file-status-paint"),
    "MENUPAGE_DELETE_SUCCESSFUL": ("element-search",),
    "MENUPAGE_STATS": ("studio-tabs", "standard-menu-preview", "element-search"),
    "MENUPAGE_BRIEFS": ("standard-menu-preview",),
    "MENUPAGE_MAP": ("game-map",),
    "HUD": ("hud-bank-font",),
    "MENUPAGE_MISSION_RETRY": ("confirmation-design",),
    "MENUPAGE_EXIT": (
        "caption-translations", "standard-menu-typography", "source-names", "confirmation-design",
        "element-search", "previous-screen-language", "previous-screen-typography", "visual-actions", "caption-size-limits",
    ),
    "MENUPAGE_OUTRO": ("source-asset-uses", "stage-asset-use", "outro-image", "outro-paint", "outro-stage"),
    "MENUPAGE_DEBUG_MENU": ("legacy-menu-design",),
    "MENUPAGE_CONTROLLER_PC_OLD1": ("legacy-menu-design", "caption-translations"),
    "MENUPAGE_CONTROLLER_PC_OLD2": ("legacy-menu-design", "element-search"),
    "MENUPAGE_CONTROLLER_PC_OLD3": ("legacy-menu-design", "source-names"),
    "MENUPAGE_CONTROLLER_PC_OLD4": ("legacy-menu-design",),
    "MENUPAGE_CONTROLLER_DEBUG": ("legacy-menu-design",),
}

CATALOGUE_REGRESSIONS = ("screen-discovery", "stock-control-inventory")

# Requirements with a screen component covered by more than a single owner
# or whose original source names the screen before a journey exists.
SCREEN_EDITOR_REQUIREMENTS = {
    "MENUPAGE_START_MENU": (
        "A/case/MENU-01", "A/case/MENU-03", "A/case/MENU-05", "A/case/MENU-06",
        "A/case/MENU-07", "A/case/MENU-08", "A/case/MENU-11", "A/case/SHARED-02",
    ),
}

# These cover shared capabilities consumed when opening and editing a connected
# document. Application-wide lifecycle and cross-screen assertions retain their
# original product-wide obligations.
SHARED_SCREEN_EDITOR_REQUIREMENTS = ("A/case/CONN-06", "A/case/CONN-10", "A/case/HOST-05", "A/case/GXT-01")
SCREEN_AUTHORED_AREAS = {"MENUPAGE_START_MENU": "main-menu-screen-journey"}


def screen_editor_areas(screen, areas=None, coverage=None):
    """Use stable receipt keys and registry order for focused screen checks."""
    registry = EDITOR_AREAS if areas is None else areas
    associated = set(SCREEN_AREA_GROUPS.get(screen, ()))
    if coverage:
        for row in coverage["requirements"].values():
            mapping = row.get("editorAcceptance", {}).get("screens", {}).get(screen, {})
            required = mapping.get("requiredAreas", ())
            if isinstance(required, (list, tuple)):
                associated.update(area for area in required if isinstance(area, str))
    return tuple(area for area in registry if area in associated or
                 screen == "MENUPAGE_START_MENU" and area.startswith("main-menu-"))


def resolve_editor_area(name, areas=None):
    """Resolve an unambiguous screen-neutral alias to its stable receipt key."""
    registry = EDITOR_AREAS if areas is None else areas
    if name in registry:
        return name
    matches = [key for key in registry if key.startswith("main-menu-") and key.removeprefix("main-menu-") == name]
    return matches[0] if len(matches) == 1 else name
