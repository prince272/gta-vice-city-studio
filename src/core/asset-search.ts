import type {AssetUse} from "./menu-document"

export const assetFilters = ["All Assets", "Used on Current Screen", "Imported or Replaced", "Missing or Unsupported"] as const
export type AssetFilter = typeof assetFilters[number]

interface AssetSearchData {
  terms: (string | undefined)[]
  onScreen?: boolean
  imported?: boolean
  issue?: string | boolean
}
export function assetMatcher(query: string, filter: AssetFilter) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  return (item: AssetSearchData) => {
    if (filter === "Used on Current Screen" && !item.onScreen ||
        filter === "Imported or Replaced" && !item.imported ||
        filter === "Missing or Unsupported" && !item.issue) return false
    if (!words.length) return true
    const terms = item.terms.join(" ").toLowerCase()
    return words.every(word => terms.includes(word))
  }
}

export type AssetMatch = ReturnType<typeof assetMatcher>
export type UsageSearch = (uses: readonly AssetUse[]) => Pick<AssetSearchData, "terms" | "onScreen">

export function indexedUsage(uses: readonly AssetUse[], screen: string,
  ownerInfo: (owner: string) => {label?: string; screen?: string; screenName?: string} | undefined) {
  const terms: string[] = []
  let onScreen = false
  for (const use of uses) {
    const owner = ownerInfo(use.owner)
    terms.push(use.owner, use.field, use.scope)
    if (owner?.label) terms.push(owner.label)
    if (owner?.screenName) terms.push(owner.screenName)
    if (screen && owner?.screen === screen && ["Instance", "Inherited", "Baseline"].includes(use.scope)) onScreen = true
  }
  return {terms, onScreen}
}
