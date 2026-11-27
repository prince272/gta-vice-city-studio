import assert from "node:assert/strict"

export async function inspectPropertyOwner(panel, name, kind) {
  const row=panel.locator(".property-owner")
  await row.getByRole("heading",{name,exact:true}).waitFor()
  const identity=await row.evaluate(node=>{
    const title=node.querySelector("h2"),badge=node.querySelector('[data-slot="badge"]')
    const a=title.getBoundingClientRect(),b=badge.getBoundingClientRect(),bounds=node.getBoundingClientRect()
    const style=getComputedStyle(node),heading=getComputedStyle(title)
    return {name:title.textContent,kind:badge.textContent,fullName:title.title,
      left:a.left-bounds.left-parseFloat(style.paddingLeft),right:bounds.right-b.right-parseFloat(style.paddingRight),
      centerOffset:(a.top+a.height/2)-(b.top+b.height/2),gap:b.left-a.right,
      wrap:heading.whiteSpace,overflow:heading.textOverflow,truncated:title.scrollWidth>title.clientWidth}
  })
  assert.deepEqual([identity.name,identity.kind,identity.fullName],[name,kind,name])
  assert.ok(Math.abs(identity.left)<=1 && Math.abs(identity.right)<=1 &&
    Math.abs(identity.centerOffset)<=1 && identity.gap>=4,JSON.stringify(identity))
  assert.equal(identity.wrap,"nowrap")
  assert.equal(identity.overflow,"ellipsis")
  return identity
}
