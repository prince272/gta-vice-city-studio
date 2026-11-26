// A dictionary filename can contain "@". Stable owner IDs cannot contain a
// quoted JSON array, so the final encoded selection is unambiguous.
export function draftSelection(key:string):{field:string;ids:string[]}|undefined {
  const start=key.lastIndexOf('@["')
  if(start<1 || !key.endsWith("]"))return
  const suffix=key.slice(start+1)
  try {
    const ids:unknown=JSON.parse(suffix)
    if(Array.isArray(ids) && ids.length && ids.every(id=>typeof id==="string") &&
        new Set(ids).size===ids.length && JSON.stringify([...ids].sort())===suffix)
      return {field:key.slice(0,start),ids}
  } catch { /* An incomplete or stale preference has no restorable selection. */ }
}
