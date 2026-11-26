import { createContext, useContext } from "react"
import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import type { ItemInstance } from "@headless-tree/core"

import { cn } from "@/lib/utils"
import { MinusIcon, PlusIcon, ChevronDownIcon } from "lucide-react"

type ToggleIconType = "chevron" | "plus-minus"

interface TreeContextValue<T = any> {
  indent: number
  currentItem?: ItemInstance<T>
  tree?: any
  toggleIconType?: ToggleIconType
}

const TreeContext = createContext<TreeContextValue>({
  indent: 20,
  currentItem: undefined,
  tree: undefined,
  toggleIconType: "plus-minus",
})

function useTreeContext<T = any>() {
  return useContext(TreeContext) as TreeContextValue<T>
}

interface TreeProps extends React.HTMLAttributes<HTMLDivElement> {
  indent?: number
  tree?: any
  toggleIconType?: ToggleIconType
}

function Tree({
  indent = 20,
  tree,
  className,
  toggleIconType = "chevron",
  ...props
}: TreeProps) {
  const containerProps =
    tree && typeof tree.getContainerProps === "function"
      ? tree.getContainerProps(props["aria-label"])
      : {}
  const mergedProps = { ...props, ...containerProps }

  // Extract style from mergedProps to merge with our custom styles
  const { style: propStyle, ...otherProps } = mergedProps

  // Merge styles
  const mergedStyle = {
    ...props.style,
    ...propStyle,
    "--tree-indent": `${indent}px`,
  } as React.CSSProperties

  return (
    <TreeContext.Provider value={{ indent, tree, toggleIconType }}>
      <div
        data-slot="tree"
        style={mergedStyle}
        className={cn("flex flex-col", className)}
        {...otherProps}
      />
    </TreeContext.Provider>
  )
}

interface TreeItemProps<T = any> extends Omit<
  useRender.ComponentProps<"button">,
  "indent"
> {
  item: ItemInstance<T>
  indent?: number
}

// The visible guides retain their ancestor levels. Beyond the final guide,
// the label represents this row, including any depth hidden by the width cap.
function logicalDragHandler(
  handle: ((event: React.DragEvent<HTMLElement>) => void) | undefined,
  logicalIndent: number,
) {
  if (!handle) return undefined
  return (event: React.DragEvent<HTMLElement>) => {
    const row = event.currentTarget.querySelector<HTMLElement>(".element-row")
    if (row && logicalIndent > 0) {
      const displayedIndent = parseFloat(getComputedStyle(row).paddingInlineStart)
      if (displayedIndent < logicalIndent && event.clientX >= row.getBoundingClientRect().left + displayedIndent) {
        return handle({
          ...event,
          clientX: event.clientX + logicalIndent - displayedIndent,
          preventDefault: () => event.preventDefault(),
          stopPropagation: () => event.stopPropagation(),
        })
      }
    }
    return handle(event)
  }
}

function TreeItem<T = any>({
  item,
  className,
  render,
  children,
  ...props
}: TreeItemProps<T>) {
  const parentContext = useTreeContext<T>()
  const { indent } = parentContext

  const itemProps = typeof item.getProps === "function" ? item.getProps() : {}
  const logicalIndent = item.getItemMeta().level * indent
  const mergedProps = {
    ...itemProps,
    onDragOver: logicalDragHandler(itemProps.onDragOver, logicalIndent),
    onDrop: logicalDragHandler(itemProps.onDrop, logicalIndent),
    ...props,
    children,
  }

  // Extract style from mergedProps to merge with our custom styles
  const { style: propStyle, ...otherProps } = mergedProps

  // Merge styles
  const mergedStyle = {
    ...propStyle,
    "--tree-padding": `${logicalIndent}px`,
  } as React.CSSProperties

  const defaultProps = {
    "data-slot": "tree-item",
    style: mergedStyle,
    className: cn(
      "z-10 ps-(--tree-padding) outline-hidden select-none not-last:pb-0.5 focus:z-20 data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
      className
    ),
    "data-focus":
      typeof item.isFocused === "function"
        ? item.isFocused() || false
        : undefined,
    "data-folder":
      typeof item.isFolder === "function"
        ? item.isFolder() || false
        : undefined,
    "data-selected":
      typeof item.isSelected === "function"
        ? item.isSelected() || false
        : undefined,
    "data-drag-target":
      typeof item.isDragTarget === "function"
        ? item.isDragTarget() || false
        : undefined,
    "data-search-match":
      typeof item.isMatchingSearch === "function"
        ? item.isMatchingSearch() || false
        : undefined,
    "aria-expanded": item.isFolder() ? item.isExpanded() : undefined,
  }

  return (
    <TreeContext.Provider value={{ ...parentContext, currentItem: item }}>
      {useRender({
        defaultTagName: "button",
        render,
        props: mergeProps<"button">(defaultProps, otherProps),
      })}
    </TreeContext.Provider>
  )
}

interface TreeItemLabelProps<
  T = any,
> extends React.HTMLAttributes<HTMLSpanElement> {
  item?: ItemInstance<T>
}

function TreeItemLabel<T = any>({
  item: propItem,
  children,
  className,
  ...props
}: TreeItemLabelProps<T>) {
  const { currentItem, toggleIconType } = useTreeContext<T>()
  const item = propItem || currentItem

  if (!item) {
    console.warn("TreeItemLabel: No item provided via props or context")
    return null
  }

  return (
    <span
      data-slot="tree-item-label"
      className={cn(
        "in-focus-visible:ring-ring/50 bg-background hover:bg-accent in-data-[selected=true]:bg-accent in-data-[selected=true]:text-accent-foreground in-data-[drag-target=true]:bg-accent flex items-center gap-1 transition-colors not-in-data-[folder=true]:ps-7 in-focus-visible:ring-1 in-data-[search-match=true]:bg-blue-50! [&_svg]:pointer-events-none [&_svg]:shrink-0",
        "rounded-md",
        "py-1.5",
        "px-2",
        "text-sm",
        className
      )}
      {...props}
    >
      {item.isFolder() &&
        (toggleIconType === "plus-minus" ? (
          item.isExpanded() ? (
            <MinusIcon className="text-muted-foreground size-3.5" stroke="currentColor" strokeWidth="1" />
          ) : (
            <PlusIcon className="text-muted-foreground size-3.5" stroke="currentColor" strokeWidth="1" />
          )
        ) : (
          <ChevronDownIcon className="text-muted-foreground size-4 in-aria-[expanded=false]:-rotate-90" />
        ))}
      {children ||
        (typeof item.getItemName === "function" ? item.getItemName() : null)}
    </span>
  )
}

function TreeDragLine({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  const { tree, indent } = useTreeContext()
  const target = tree?.getDragTarget()
  const line = tree?.getDragLineData()
  if (!line || !target || !("dragLineLevel" in target)) return null

  // Headless Tree measures the target row in logical coordinates. Match its
  // measured span, then use the same width budget as the visible row guide.
  const logicalIndent = target.dragLineLevel * indent
  return (
    <div aria-hidden="true" className="pointer-events-none absolute z-30"
      style={{top:line.top, left:line.left-logicalIndent, width:line.width+logicalIndent, containerType:"inline-size"}}>
      <div {...props} data-slot="tree-drag-line"
        style={{"--tree-padding":logicalIndent+"px"} as React.CSSProperties}
        className={cn(
          "element-insertion-line bg-primary before:bg-background before:border-primary absolute end-0 -mt-px h-0.5 before:absolute before:-top-[3px] before:left-0 before:size-2 before:border-2 before:rounded-full",
          className
        )}/>
    </div>
  )
}

export { Tree, TreeItem, TreeItemLabel, TreeDragLine }
