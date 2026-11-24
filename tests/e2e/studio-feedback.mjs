import assert from "node:assert/strict"
import {execFile} from "node:child_process"
import fs from "node:fs/promises"
import path from "node:path"
import {promisify} from "node:util"
import { button, connect, designRaster, journal, qa, stoppedEditor, until } from "./stopped-editor.mjs"

const output = process.argv[2]
const directory = path.dirname(output)
const evidence = { outcome:"Failed", gameplaySessionsStarted:null, checks:[] }
const { launch, close, processId } = stoppedEditor(evidence)
const capture = (page, name) => page.screenshot({path:path.join(directory,name+".png"), animations:"disabled"})

function designColors(page) {
  return page.evaluate(()=>{
    const background = selector => {
      const element = document.querySelector(selector)
      return element ? getComputedStyle(element).backgroundColor : null
    }
    const strip = document.querySelector(".work-area > .studio-tab-strip")
    const sideStrips = [...document.querySelectorAll('.pane-tab-strip[role="tablist"]')]
    const stripBounds = strip?.getBoundingClientRect()
    const styles = getComputedStyle(document.querySelector('.caption button[aria-label="Theme"]'))
    return {selected:background(".documents .document-tab[data-active=true]"),strip:strip && getComputedStyle(strip).backgroundColor,
      stripHeight:stripBounds?.height ?? 0,
      stripAligned:!!stripBounds && sideStrips.length===2 && sideStrips.every(pane=>{
        const bounds = pane.getBoundingClientRect()
        return bounds.top===stripBounds.top && bounds.bottom===stripBounds.bottom
      }),
      paneStrip:background('.pane-tab-strip[role="tablist"]'),
      selectedPaneTab:background('.pane-tab-strip .studio-tab[aria-selected="true"]'),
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
  const feedbackViewport = feedback.locator('[data-slot="scroll-area-viewport"]')
  const status = feedback.locator("#connection-status")
  const progressBars = dialog.getByRole("progressbar")
  const checklist = dialog.getByRole("list",{name:"Installation checks"})
  const steps = checklist.getByRole("listitem")
  const error = checklist.locator('li[data-state="error"]')
  const stepStates = () => steps.evaluateAll(rows=>rows.map(row=>row.dataset.state))
  assert.equal(await status.textContent(),"")
  assert.deepEqual(await steps.allTextContents(),["Check installation folder","Verify game files","Open Studio data"])
  assert.deepEqual(await stepStates(),["pending","pending","pending"])
  assert.equal(await progressBars.count(),0)
  assert.equal(await error.count(),0)
  const startup = await designColors(page)
  assert.equal(startup.selected,null)
  assert.ok(startup.selectedPaneTab)
  assert.equal(startup.surround,startup.selectedPaneTab)
  assert.equal(startup.strip,startup.paneStrip)
  assert.notEqual(startup.strip,startup.surround)
  assert.equal(startup.stripHeight,40)
  assert.equal(startup.stripAligned,true)
  evidence.checks.push({disconnectedStartup:startup})
  await capture(page,"connect-initial")
  const referenceLayout = await dialog.evaluate(el=>{
    const height = selector => el.querySelector(selector).offsetHeight
    const footer = el.querySelector('[data-slot="dialog-footer"]')
    const group = el.querySelector('[data-slot="input-group"]')
    const title = el.querySelector('[data-slot="dialog-title"]')
    const description = el.querySelector('[data-slot="dialog-description"]')
    const describedBy = el.getAttribute("aria-describedby")?.split(/\s+/)
    const label = el.querySelector('label[for="installation"]')
    const folderBounds = el.querySelector(".connection-folder").getBoundingClientRect()
    const checklistBounds = el.querySelector(".connection-checks").getBoundingClientRect()
    return {
      width:el.offsetWidth,height:el.offsetHeight,field:group.offsetHeight,
      titleSize:getComputedStyle(title).fontSize,
      description:description.textContent.trim(),
      descriptionLinked:!!description.id && describedBy?.includes(description.id),
      descriptionGap:Math.round(description.getBoundingClientRect().top-title.getBoundingClientRect().bottom),
      folderGap:Math.round(label.getBoundingClientRect().top-description.getBoundingClientRect().bottom),
      gapAboveChecklist:Math.round(checklistBounds.top-folderBounds.bottom),
      gapBelowChecklist:Math.round(footer.getBoundingClientRect().top-checklistBounds.bottom),
      browse:height(".connection-folder > button"),cancel:footer.querySelector('button[type="button"]').offsetHeight,
      connect:height('button[type="submit"]'),footerSeparated:parseFloat(getComputedStyle(footer).borderTopWidth)>0,
      folderIcon:group.querySelector('svg.lucide-folder-open')!==null,
      divided:getComputedStyle(group.querySelector('[data-slot="input-group-addon"]'),"::after").borderInlineEndStyle==="solid",
    }
  })
  assert.deepEqual(referenceLayout,{
    width:448,height:324,field:32,titleSize:"16px",
    description:"Choose your Vice City folder. Studio will check it before connecting.",
    descriptionLinked:true,descriptionGap:8,folderGap:24,gapAboveChecklist:16,gapBelowChecklist:16,
    browse:32,cancel:32,connect:32,footerSeparated:true,folderIcon:true,divided:true,
  })
  await folder.focus()
  await page.keyboard.press("Tab")
  await button(dialog,"Browse").and(dialog.locator(":focus")).waitFor()
  await page.keyboard.press("Tab")
  await button(dialog,"Cancel").and(dialog.locator(":focus")).waitFor()
  evidence.checks.push({referenceLayout,keyboardFocusOrder:true})

  for (const mode of ["select","cancel"]) {
    const drive = promisify(execFile)("python", ["tests/e2e/folder_picker.py", String(await processId()), mode, qa],
      {windowsHide:true, timeout:20000})
    await Promise.all([drive, button(dialog,"Browse").click()])
    await until(async () => await button(dialog,"Browse").isEnabled() && await folder.inputValue() === qa,
      "selected installation path survives native picker " + mode)
  }
  evidence.checks.push({nativeFolderSelection:true,cancelPreservedPath:true})

  const scrollbar = feedback.locator('[data-slot="scroll-area-scrollbar"]')
  const scrollbarOpacity = ()=>scrollbar.evaluate(el=>getComputedStyle(el).opacity)
  await feedback.evaluate(el=>{el.style.blockSize="40px"})
  try {
    const width = await feedbackViewport.evaluate(el=>el.clientWidth)
    assert.ok(await feedbackViewport.evaluate(el=>el.scrollHeight>el.clientHeight))
    await dialog.getByRole("heading",{name:"Connect Game"}).hover()
    await until(async ()=>(await scrollbarOpacity())==="0","idle checklist scrollbar hidden")
    await feedbackViewport.hover()
    await until(async ()=>(await scrollbarOpacity())==="1","hovered checklist scrollbar visible")
    await page.mouse.wheel(0,30)
    await until(()=>feedbackViewport.evaluate(el=>el.scrollTop>0),"checklist wheel scroll")
    await dialog.getByRole("heading",{name:"Connect Game"}).hover()
    await until(async ()=>(await scrollbarOpacity())==="0","checklist scrollbar hidden after scroll")
    assert.equal(await feedbackViewport.evaluate(el=>el.clientWidth),width)
    await page.emulateMedia({forcedColors:"active"})
    assert.equal(await scrollbarOpacity(),"1")
    await page.emulateMedia({forcedColors:"none"})
    evidence.checks.push({checklistScrollbar:{shadcn:true,hover:true,wheel:true,idleHidden:true,forcedColors:true,widthStable:true}})
  } finally {
    await feedback.evaluate(el=>{el.style.removeProperty("block-size")})
    await feedbackViewport.evaluate(el=>{el.scrollTop=0})
  }

  await dialog.evaluate(el=>{
    const status = el.querySelector("#connection-status")
    const feedback = status.closest('[data-slot="scroll-area-viewport"]')
    const rows = []
    const record = ()=>{
      if (!el.isConnected || el.hasAttribute("data-closed")) return
      const message = status.textContent.trim()
      const list = feedback.querySelector(".connection-checks")
      const checks = list ? Array.from(list.children, row=>({
        state:row.dataset.state, text:row.textContent.trim(), current:row.getAttribute("aria-current"),
      })) : []
      if (message === rows.at(-1)?.message && JSON.stringify(checks)===JSON.stringify(rows.at(-1)?.checks)) return
      const footer = el.querySelector('[data-slot="dialog-footer"]')
      const pathInput = el.querySelector("#installation")
      const folderIcon = el.querySelector('[data-slot="input-group-addon"] svg')
      const activeIcon = list.querySelector('li[aria-current="step"] svg')
      const announcementStyle = getComputedStyle(status)
      const position = node => Math.round(node.getBoundingClientRect().top * 10) / 10
      rows.push({message,height:el.offsetHeight,field:position(el.querySelector("input")),
        footer:position(footer),cancelEnabled:!footer.querySelector('button[type="button"]').disabled,
        pathValue:pathInput.value,pathTitle:pathInput.title,pathReadOnly:pathInput.readOnly,
        pathMuted:getComputedStyle(pathInput).color===getComputedStyle(el.querySelector('label[for="installation"]')).color,
        pathOpacity:getComputedStyle(pathInput).opacity,groupOpacity:getComputedStyle(pathInput.parentElement).opacity,
        checking:el.querySelector(".connection-folder").dataset.state==="validating",
        inputFolderIcon:folderIcon.classList.contains("lucide-folder-open"),
        inputAnimation:getComputedStyle(folderIcon).animationName,
        activeSpinner:!!activeIcon?.classList.contains("lucide-loader-circle"),
        checkingAnimation:activeIcon ? getComputedStyle(activeIcon).animationName : "none",
        checklistGap:getComputedStyle(list).rowGap,
        checks, checklistFits:feedback.scrollHeight===feedback.clientHeight,
        reducedMotion:matchMedia("(prefers-reduced-motion: reduce)").matches,
        announcementClipped:announcementStyle.position==="absolute" && announcementStyle.clipPath==="inset(50%)",
        opening:folderIcon.classList.contains("lucide-circle-check") && checks[2]?.text==="Opening Studio data…",
        error:folderIcon.classList.contains("lucide-circle-alert") && !!list.querySelector('li[data-state="error"] svg.lucide-circle-alert'),
        statusAlerts:el.querySelectorAll('[role="alert"],[data-slot="alert"]').length,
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
  await error.getByText(/containing gta-vc\.exe/).waitFor()
  assert.deepEqual(await stepStates(),["complete","error","pending"])
  assert.equal(await error.locator("svg.lucide-circle-alert").getAttribute("aria-hidden"),"true")
  assert.equal(await progressBars.count(),0)
  assert.equal(await folder.getAttribute("aria-invalid"),"true")
  assert.equal(await folder.getAttribute("aria-describedby"),"connection-status")
  await capture(page,"connect-rejected")
  await page.emulateMedia({reducedMotion:"no-preference"})

  const missingFiles = path.join(directory,"missing-game-files")
  await fs.mkdir(missingFiles)
  await fs.copyFile(path.join(qa,"gta-vc.exe"),path.join(missingFiles,"gta-vc.exe"))
  await folder.fill(missingFiles)
  await button(dialog,"Connect").click()
  await error.getByText(/containing TEXT\/AMERICAN\.GXT/).waitFor()
  assert.deepEqual(await stepStates(),["complete","error","pending"])

  const missing = path.resolve(directory,"水".repeat(150),"é".repeat(120))
  await folder.fill(missing)
  await error.waitFor({state:"detached"})
  await button(dialog,"Connect").click()
  const missingFolderMessage = "Folder not found. Check the path or use Browse."
  await error.getByText(missingFolderMessage,{exact:true}).waitFor()
  assert.deepEqual(await stepStates(),["error","pending","pending"])
  assert.deepEqual(await steps.allTextContents(),[missingFolderMessage,"Verify game files","Open Studio data"])
  assert.equal(await status.textContent(),missingFolderMessage)
  assert.equal(await folder.inputValue(),missing)
  assert.equal(await folder.getAttribute("readonly"),null)
  assert.equal(await folder.getAttribute("title"),missing)
  await capture(page,"connect-missing-folder")

  await Promise.all([
    connect(page,true),
    (async ()=>{
      await checklist.getByText("Verifying game files…",{exact:true}).waitFor()
      assert.deepEqual(await checklist.getByRole("listitem").allTextContents(),
        ["Installation folder found","Verifying game files…","Open Studio data"])
      assert.equal(await progressBars.count(),0)
      assert.equal(await button(dialog,"Connect").locator('[data-slot="spinner"]').count(),0)
      await capture(page,"connect-checking")
    })(),
  ])
  const layouts = await page.evaluate(()=>globalThis.connectStatusLayouts)
  const messages = layouts.map(layout=>layout.message)
  const validationMessages = ["Checking installation folder…","Looking for gta-vc.exe…","Verifying game files…"]
  for (const message of ["",...validationMessages,"Opening Studio data…"]) assert.ok(messages.includes(message),message)
  assert.ok(layouts.some(row=>row.error))
  assert.ok(layouts.some(state=>state.checking && state.reducedMotion))
  assert.ok(layouts.some(state=>state.checking && !state.reducedMotion))
  const attempts = layouts.slice(0,layouts.findIndex(state=>state.error && state.message.includes("gta-vc.exe")))
  assert.ok(attempts.some(({checks})=>checks[0]?.text==="Installation folder found" && checks[1]?.text==="Looking for gta-vc.exe…" && checks[2]?.state==="pending"))
  const opening = layouts.find(state=>state.opening)
  assert.deepEqual(opening?.checks.map(({state,text})=>({state,text})),[
    {state:"complete",text:"Installation folder found"},
    {state:"complete",text:"Game files verified"},
    {state:"active",text:"Opening Studio data…"},
  ])
  for (const layout of layouts) {
    const {message,progressBars,statusAlerts,cancelEnabled,checking,inputFolderIcon,inputAnimation,activeSpinner,checkingAnimation,
      reducedMotion,announcementClipped,opening,error:failed,checks,checklistFits,checklistGap} = layout
    assert.equal(progressBars,0,message)
    assert.equal(statusAlerts,0,message)
    assert.equal(cancelEnabled,message!=="Opening Studio data…",message)
    assert.equal(checking,validationMessages.includes(message),message)
    assert.equal(inputAnimation,"none",message)
    assert.equal(activeSpinner,checking || opening,message)
    assert.equal(checkingAnimation,(checking || opening) && !reducedMotion ? "spin" : "none",message)
    assert.equal(opening,message==="Opening Studio data…",message)
    assert.ok(announcementClipped,message)
    assert.equal(checks.length,3,message)
    assert.equal(checklistGap,"8px",message)
    assert.ok(checklistFits,message)
    if (checking) assert.ok(inputFolderIcon,message)
    if (checking || opening) {
      assert.ok(layout.pathValue.length>0,message)
      assert.equal(layout.pathTitle,layout.pathValue,message)
      assert.equal(layout.pathReadOnly,true,message)
      assert.equal(layout.pathOpacity,"1",message)
      assert.equal(layout.groupOpacity,"1",message)
      if(opening){
        assert.equal(layout.pathValue,qa)
        assert.equal(layout.pathMuted,true,message)
      }
      const active = checks.findIndex(step=>step.current==="step")
      assert.ok(active>=0)
      assert.deepEqual(checks.map(step=>step.state),checks.map((_,index)=>index<active ? "complete" : index===active ? "active" : "pending"))
    }
  }
  assert.ok(layouts.length >= 8)
  for (const {height,field,footer} of layouts) {
    assert.deepEqual({height,field,footer}, {height:layouts[0].height,field:layouts[0].field,footer:layouts[0].footer})
  }
  evidence.checks.push({dialogLayouts:layouts,missingFolderMessage,missingPathPreserved:true})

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
      const toolbar = page.locator(".global-toolbar")
      const bounds = await toolbar.boundingBox()
      await toolbar.click({position:{x:bounds.width/2,y:bounds.height/2}})
      assert.equal(await theme.evaluate(el=>getComputedStyle(el).outlineStyle),"none")
      await capture(page,"design-"+name.toLowerCase())
      if (name==="Light") {
        await button(page,"File").click()
        await page.getByRole("menuitem",{name:"Change Game",exact:true}).click()
        await dialog.waitFor()
        assert.deepEqual(await dialog.evaluate(el=>[el.offsetWidth,el.offsetHeight]),[448,324])
        assert.deepEqual(await stepStates(),["pending","pending","pending"])
        await capture(page,"connect-light")
        await button(dialog,"Cancel").click()
        await dialog.waitFor({state:"hidden"})
      }
      if (name==="Dark") {
        await page.locator('[data-instance-id="MENUPAGE_DISPLAY_SETTINGS"]').press("Enter")
        await page.getByText(/^Design preview is unavailable for Display\./).waitFor()
        const unavailable = await designColors(page)
        assert.equal(unavailable.surround,unavailable.selected)
        assert.notEqual(unavailable.selected,unavailable.strip)
        assert.equal(unavailable.toolbar,null)
        await capture(page,"design-display-dark")
        evidence.checks.push({screen:"Display",...unavailable})
        await button(page,"Close Display").click()
        await page.locator('canvas.design-surface[data-drawn="true"]').waitFor()
        await button(page,"Close Main Menu").click()
        await page.locator(".documents .document-tab").waitFor({state:"detached"})
        const empty = await designColors(page)
        assert.equal(empty.surround,colors.selected)
        assert.equal(empty.strip,colors.strip)
        assert.equal(empty.toolbar,null)
        await capture(page,"design-no-tabs-dark")
        evidence.checks.push({openScreens:0,...empty})
        await page.locator('[data-instance-id="MENUPAGE_START_MENU"]').press("Enter")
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

  const activeSurface = (await designColors(page)).selectedPaneTab
  assert.ok(activeSurface)
  await button(page,"Map Tool").click()
  await page.getByRole("heading",{name:"Map Tool",exact:true}).waitFor()
  const mapSurface = await page.locator('#root > main').evaluate(el=>getComputedStyle(el).backgroundColor)
  assert.equal(mapSurface,activeSurface)
  await button(page,"Interface Tool").click()
  await button(page,"File").click()
  await page.getByRole("menuitem",{name:"Disconnect Game",exact:true}).click()
  await page.getByText("No Game Connected",{exact:true}).waitFor()
  await page.getByRole("menu",{name:"File",exact:true}).waitFor({state:"hidden"})
  await button(page,"Not Connected").waitFor()
  const disconnected = await designColors(page)
  assert.equal(disconnected.selected,null)
  assert.ok(disconnected.selectedPaneTab)
  assert.equal(disconnected.surround,disconnected.selectedPaneTab)
  assert.equal(disconnected.strip,disconnected.paneStrip)
  assert.notEqual(disconnected.strip,disconnected.surround)
  assert.equal(disconnected.stripHeight,40)
  assert.equal(disconnected.stripAligned,true)
  assert.equal(await page.getByRole("tablist",{name:"Open documents",exact:true}).count(),0)
  await capture(page,"design-disconnected")
  evidence.checks.push({mapSurface,disconnected})

  await close()
  assert.ok((await journal()).equals(before), "The isolated QA journal changed during the Studio feedback check")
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
