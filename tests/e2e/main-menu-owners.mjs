import assert from "node:assert/strict"

export async function inspectMainMenuOwners(page) {
  const screen="MENUPAGE_START_MENU"
  const row=id=>page.locator('[data-instance-id="'+id+'"]')
  const panel=page.getByRole("region",{name:"Selected properties"})
  const expand=async id=>{
    if(await row(id).getAttribute("aria-expanded")==="false") await row(id).locator(".disclosure").click()
  }
  const original=await page.locator('[data-instance-id][aria-selected="true"]').getAttribute("data-instance-id")
  await expand(screen)
  await expand(screen+"/backdrop")
  await expand(screen+"/cursor")
  await expand(screen+"/highlight")
  const expected=[
    ["","Screen","FEM_MM","Screen document"],["backdrop","BackdropElement","menuBg","Menu transition"],
    ["backdrop/image","ImageElement","FRONTEN1/background","Backdrop artwork"],
    ...["left","top","bottom","right"].map((side,i)=>["backdrop/frame/"+side,"PolygonElement","borders["+i+"]","Framing polygon"]),
    ["image/vc_logo","ImageElement","FRONTEN1/vc_logo","Menu artwork"],["heading","TextElement","FEM_MM","Screen heading"],
    ...["FEP_STG","FEP_OPT","FEP_QUI"].map((key,i)=>["entry/"+i,"ButtonElement",key,"MENUACTION_CHANGEMENU"]),
    ["highlight","HighlightElement","menuOptionHighlight","Menu focus indicator"],["highlight/shadow","ShadowElement","Selection Highlight","Authored highlight effect"],
    ["cursor","CursorElement","CMenuManager::DrawFrontEnd","Pointer feedback"],
    ["cursor/sprite","ImageElement","mousea","Pointer artwork"],["cursor/shadow","ImageElement","shad","Pointer shadow"]
  ]
  const owners=[]
  for(const [part,type,source,role] of expected){
    const id=part?screen+"/"+part:screen
    await row(id).click()
    const identity=panel.getByRole("button",{name:"Identity",exact:true})
    if(await identity.getAttribute("aria-expanded")!=="true") await identity.click()
    const read=field=>panel.locator('[data-property-id="'+field+'"] dd').innerText()
    assert.equal(await read("core.id"),id)
    assert.equal(await read("core.type"),type)
    assert.ok((await read("core.source")).includes(source))
    assert.deepEqual((await read("core.screen")).split("\n"),["Main Menu",screen])
    assert.equal(await row(id).getAttribute("data-owner-screen"),screen)
    assert.equal(await read("core.role"),role)
    assert.equal(await read("core.descriptor"),part.startsWith("entry/")?"Text / Menu Text":type.replace(/Element$/,""))
    if(part){
      const composite=["backdrop","cursor","highlight"].find(candidate=>part.startsWith(candidate+"/"))
      const parent=composite?screen+"/"+composite:screen
      const control=panel.locator('[data-property-id="core.parent"]')
      const choice=control.getByRole("combobox",{name:"Parent",exact:true})
      if(await choice.count()){
        assert.equal((await choice.innerText()).trim(),"Main Menu")
        assert.equal(await choice.isDisabled(),true)
        assert.equal(await choice.getAttribute("aria-description"),parent)
      }else assert.equal(await read("core.parent"),parent)
    }
    assert.equal(await row(id).getAttribute("aria-selected"),"true")
    owners.push({id,type,source,role,screen})
  }
  const search=page.getByRole("textbox",{name:"Search Elements"})
  await search.fill("Bottom Frame")
  await row(screen+"/backdrop/frame/bottom").waitFor()
  assert.equal(await row(screen+"/backdrop/frame/left").count(),0)
  await row(screen+"/backdrop/frame/bottom").press("Enter")
  await page.getByRole("button",{name:"Clear element search"}).click()
  assert.equal(await row(screen+"/backdrop/frame/bottom").getAttribute("aria-selected"),"true")
  await row(original).click()
  return owners
}
