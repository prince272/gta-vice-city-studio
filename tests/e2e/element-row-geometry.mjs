import assert from "node:assert/strict"

export async function measureElementRow(row, descriptor, glyph) {
  const geometry = await row.evaluate(node => {
    const content = node.querySelector(".element-row")
    const [disclosure, icon, name] = content.children
    const bounds = element => {
      const {left, right, width, height, top, bottom} = element.getBoundingClientRect()
      return {left, right, width, height, top, bottom}
    }
    const accessories = node.parentElement.querySelectorAll(":scope > button")
    return {
      owner:node.dataset.instanceId, label:node.getAttribute("aria-label"),
      description:node.getAttribute("aria-description"), visibleText:content.innerText.trim(), slots:content.childElementCount,
      glyph:icon.querySelector("svg")?.getAttribute("class"), icon:bounds(icon), disclosure:bounds(disclosure),
      name:bounds(name), row:bounds(node), content:bounds(content),
      accessories:Array.from(accessories, bounds), previews:node.querySelectorAll("img,canvas,[data-slot=skeleton]").length,
      nameStyle:getComputedStyle(name).textOverflow, nameMin:getComputedStyle(name).minWidth,
    }
  })
  const {icon, disclosure, name, row:surface, content, accessories} = geometry
  assert.equal(geometry.visibleText, geometry.label)
  assert.equal(geometry.slots, 3)
  assert.ok(geometry.description.split(" · ").includes(descriptor), geometry.description)
  assert.ok(geometry.glyph?.split(" ").includes("lucide-"+glyph), JSON.stringify(geometry))
  assert.equal(geometry.previews, 0)
  assert.equal(icon.width, 20)
  assert.equal(disclosure.width, icon.width)
  assert.ok(disclosure.right <= icon.left && icon.right <= name.left && name.width > 0)
  assert.equal(geometry.nameStyle, "ellipsis")
  assert.equal(geometry.nameMin, "0px")
  assert.equal(content.height, 28)
  const slots = [disclosure, icon, name]
  assert.ok(Math.abs(content.right-name.right) <= 8)
  const centers = slots.map(rect => (rect.top+rect.bottom)/2)
  assert.ok(Math.max(...centers)-Math.min(...centers) <= 1)
  if (accessories.length) {
    assert.equal(accessories.length, 2)
    assert.ok(accessories[0].left >= surface.right-1 && accessories[1].left >= accessories[0].right-1)
    for (const control of accessories) assert.ok(control.top >= surface.top-1 && control.bottom <= surface.bottom+1)
  }
  return geometry
}

