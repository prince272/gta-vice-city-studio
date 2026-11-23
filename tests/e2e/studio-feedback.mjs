import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import { button, connect, designRaster, journal, stoppedEditor } from "./stopped-editor.mjs"

const output = process.argv[2]
const directory = path.dirname(output)
const evidence = { outcome:"Failed", gameplaySessionsStarted:null, checks:[] }
const { launch, close } = stoppedEditor(evidence)
const capture = (page, name) => page.screenshot({path:path.join(directory,name+".png"), animations:"disabled"})

function designColors(page) {
  return page.evaluate(()=>{
    const background = selector => {
      const element = document.querySelector(selector)
      return element ? getComputedStyle(element).backgroundColor : null
    }
    const styles = getComputedStyle(document.querySelector('.caption button[aria-label="Theme"]'))
    return {selected:background(".documents .document-tab[data-active=true]"),strip:background(".documents"),
      toolbar:background(".design-toolbar"),surround:background(".viewport"),
      border:[styles.borderTopWidth,styles.borderRightWidth,styles.borderBottomWidth,styles.borderLeftWidth]}
  })
}

async function checkAlert(alert, icon) {
  assert.equal(await alert.locator(`svg.lucide-${icon}`).getAttribute("aria-hidden"),"true")
  assert.equal(await alert.locator('[data-slot="alert-description"]').evaluate(el=>getComputedStyle(el).fontSize),"12px")
}

try {
  const before = await journal()
  const profile = path.join(directory,"profile")
  await fs.mkdir(profile)
  await fs.writeFile(path.join(profile,"studio-preferences.json"), JSON.stringify({width:780,height:580,theme:"dark"}))
  const page = await launch(profile)
  const dialog = page.getByRole("dialog", {name:"Connect Game",exact:true})
  const folder = dialog.getByLabel("Installation Folder")
  const feedback = dialog.locator(".connection-feedback")
  const status = feedback.locator("#connection-status")
  const progressBars = dialog.getByRole("progressbar")
  const error = status.getByRole("alert")
  assert.equal(await status.textContent(),"")
  assert.equal(await progressBars.count(),0)
  assert.equal(await error.count(),0)
  await capture(page,"connect-initial")
  const referenceLayout = await dialog.evaluate(el=>{
    const height = selector => el.querySelector(selector).offsetHeight
    const footer = el.querySelector('[data-slot="dialog-footer"]')
    const group = el.querySelector('[data-slot="input-group"]')
    const title = el.querySelector('[data-slot="dialog-title"]')
    const label = el.querySelector('label[for="installation"]')
    return {
      width:el.offsetWidth,height:el.offsetHeight,field:group.offsetHeight,
      titleSize:getComputedStyle(title).fontSize,
      folderGap:Math.round(label.getBoundingClientRect().top-title.getBoundingClientRect().bottom),
      browse:height(".connection-folder > button"),cancel:footer.querySelector('button[type="button"]').offsetHeight,
      connect:height('button[type="submit"]'),footerSeparated:parseFloat(getComputedStyle(footer).borderTopWidth)>0,
      folderIcon:group.querySelector('svg.lucide-folder-open')!==null,
      divided:getComputedStyle(group.querySelector('[data-slot="input-group-addon"]'),"::after").borderInlineEndStyle==="solid",
    }
  })
  assert.deepEqual(referenceLayout,{width:448,height:264,field:32,titleSize:"16px",folderGap:24,browse:32,cancel:32,connect:32,footerSeparated:true,folderIcon:true,divided:true})
  await folder.focus()
  await page.keyboard.press("Tab")
  await button(dialog,"Browse").and(dialog.locator(":focus")).waitFor()
  await page.keyboard.press("Tab")
  await button(dialog,"Cancel").and(dialog.locator(":focus")).waitFor()
  evidence.checks.push({referenceLayout,keyboardFocusOrder:true})
  await dialog.evaluate(el=>{
    const status = el.querySelector("#connection-status")
    const feedback = status.parentElement
    const rows = []
    const record = ()=>{
      if (!el.isConnected || el.hasAttribute("data-closed")) return
      const message = status.textContent.trim()
      if (message === rows.at(-1)?.message) return
      const footer = el.querySelector('[data-slot="dialog-footer"]')
      const folderIcon = el.querySelector('[data-slot="input-group-addon"] svg')
      const announcement = status.querySelector('[role="status"]')
      const announcementStyle = getComputedStyle(announcement)
      const position = node => Math.round(node.getBoundingClientRect().top * 10) / 10
      rows.push({message,height:el.offsetHeight,field:position(el.querySelector("input")),
        footer:position(footer),cancelEnabled:!footer.querySelector('button[type="button"]').disabled,
        checkingIcon:folderIcon.classList.contains("lucide-loader-circle"),
        checkingAnimation:getComputedStyle(folderIcon).animationName,
        reducedMotion:matchMedia("(prefers-reduced-motion: reduce)").matches,
        announcementClipped:announcementStyle.position==="absolute" && announcementStyle.clipPath==="inset(50%)",
        found:folderIcon.classList.contains("lucide-circle-check") && !!feedback.querySelector(".connection-found"),
        error:folderIcon.classList.contains("lucide-circle-alert") && !!feedback.querySelector(".connection-error"),
        progressBars:el.querySelectorAll('[role="progressbar"]').length,
      })
    }
    const observer = new MutationObserver(record)
    observer.observe(feedback,{subtree:true,childList:true,characterData:true})
    record()
    globalThis.connectStatusLayouts = rows
  })
  const incompatible = path.join(directory,"incompatible")
  await fs.mkdir(incompatible)
  await folder.fill(incompatible)
  assert.equal(await progressBars.count(),0)
  await page.emulateMedia({reducedMotion:"reduce"})
  await button(dialog,"Connect").click()
  await error.getByText(/containing TEXT\/AMERICAN\.GXT/).waitFor()
  await checkAlert(error,"circle-alert")
  assert.equal(await progressBars.count(),0)
  assert.equal(await folder.getAttribute("aria-invalid"),"true")
  assert.equal(await folder.getAttribute("aria-describedby"),"connection-status")
  await capture(page,"connect-rejected")
  await page.emulateMedia({reducedMotion:"no-preference"})

  const missing = path.resolve(directory,"水".repeat(150),"é".repeat(120))
  await folder.fill(missing)
  await error.waitFor({state:"detached"})
  await button(dialog,"Connect").click()
  await error.waitFor()
  assert.ok(await feedback.evaluate(el=>{
    el.scrollTop = el.scrollHeight
    const scrolls = el.scrollTop > 0 && el.scrollWidth === el.clientWidth
    el.scrollTop = 0
    return scrolls
  }), "Long validation text should scroll inside the reserved area")

  await Promise.all([
    connect(page,true),
    (async ()=>{
      await status.getByRole("status").filter({hasText:"Checking installation…"}).waitFor({state:"attached"})
      assert.equal(await progressBars.count(),0)
      assert.equal(await button(dialog,"Connect").locator('[data-slot="spinner"]').count(),0)
      await capture(page,"connect-checking")
    })(),
  ])
  const layouts = await page.evaluate(()=>globalThis.connectStatusLayouts)
  const messages = layouts.map(layout=>layout.message)
  for (const message of ["","Checking installation…","Opening Studio data…"]) assert.ok(messages.includes(message),message)
  assert.ok(layouts.some(row=>row.error))
  assert.ok(layouts.some(state=>state.checkingIcon && state.reducedMotion))
  assert.ok(layouts.some(state=>state.checkingIcon && !state.reducedMotion))
  for (const {message,progressBars,cancelEnabled,checkingIcon,checkingAnimation,reducedMotion,announcementClipped,found} of layouts) {
    assert.equal(progressBars,0,message)
    assert.equal(cancelEnabled,message!=="Opening Studio data…",message)
    assert.equal(checkingIcon,message==="Checking installation…",message)
    assert.equal(checkingAnimation,checkingIcon && !reducedMotion ? "spin" : "none",message)
    assert.equal(found,message==="Opening Studio data…",message)
    if (checkingIcon || found) assert.equal(announcementClipped,checkingIcon,message)
  }
  assert.ok(layouts.length >= 8)
  for (const {height,field,footer} of layouts) {
    assert.deepEqual({height,field,footer}, {height:layouts[0].height,field:layouts[0].field,footer:layouts[0].footer})
  }
  evidence.checks.push({dialogLayouts:layouts,longErrorScrolls:true})

  const theme = button(page,"Theme")
  const original = await designRaster(page)
  for (const name of ["Light","Dark","System"]) {
    await theme.press("Enter")
    await page.getByRole("menuitemradio",{name,exact:true}).click()
    await page.waitForFunction(value=>document.querySelector('.caption button[aria-label="Theme"] svg')
      ?.classList.contains("lucide-"+value),{Light:"sun",Dark:"moon",System:"monitor"}[name])
    const colors = await designColors(page)
    assert.equal(colors.surround,colors.selected)
    assert.equal(colors.toolbar,colors.selected)
    assert.notEqual(colors.selected,colors.strip)
    assert.deepEqual(colors.border,["0px","0px","0px","0px"])
    assert.equal(await designRaster(page),original)
    evidence.checks.push({theme:name,...colors,designRasterUnchanged:true})
    if (name!=="System") {
      await page.getByRole("menu").waitFor({state:"hidden"})
      const toolbar = page.locator(".design-toolbar")
      const bounds = await toolbar.boundingBox()
      await toolbar.click({position:{x:bounds.width-10,y:10}})
      assert.equal(await theme.evaluate(el=>getComputedStyle(el).outlineStyle),"none")
      await capture(page,"design-"+name.toLowerCase())
      if (name==="Light") {
        await button(page,"File").click()
        await page.getByRole("menuitem",{name:"Change Game",exact:true}).click()
        await dialog.waitFor()
        assert.deepEqual(await dialog.evaluate(el=>[el.offsetWidth,el.offsetHeight]),[448,264])
        await capture(page,"connect-light")
        await button(dialog,"Cancel").click()
        await dialog.waitFor({state:"hidden"})
      }
      if (name==="Dark") {
        await page.locator('[data-instance-id="MENUPAGE_NEW_GAME"]').press("Enter")
        await page.getByText(/^Design preview is unavailable for Start Game\./).waitFor()
        const unavailable = await designColors(page)
        assert.equal(unavailable.surround,unavailable.selected)
        assert.notEqual(unavailable.selected,unavailable.strip)
        assert.equal(unavailable.toolbar,null)
        await capture(page,"design-start-game-dark")
        evidence.checks.push({screen:"Start Game",...unavailable})
        await button(page,"Close Start Game").click()
        await page.locator('canvas.design-surface[data-drawn="true"]').waitFor()
      }
    }
  }
  await theme.press("Enter")
  await page.keyboard.press("Escape")
  await theme.and(page.locator(":focus-visible")).waitFor()
  assert.equal(await theme.evaluate(el=>getComputedStyle(el).outlineStyle),"solid")

  await button(page,"Help").click()
  await page.getByRole("menuitem",{name:"About",exact:true}).click()
  const notice = page.locator('[data-slot="alert"][role="status"]').filter({hasText:"Vice City Studio 0.1.0"})
  await notice.waitFor()
  await checkAlert(notice,"info")
  await button(notice,"Dismiss").click()
  await notice.waitFor({state:"detached"})
  await close()
  assert.deepEqual(await journal(),before)
  evidence.checks.push({themeKeyboardFocus:true,smallAlertTextAndIcons:true,aboutAlertDismissed:true,journalUnchanged:true})
  evidence.outcome = "Passed"
} catch (error) {
  evidence.failure = String(error)
  process.exitCode = 1
  console.error(error)
} finally {
  try { await close() }
  finally { await fs.writeFile(output,JSON.stringify(evidence,null,2)) }
}
