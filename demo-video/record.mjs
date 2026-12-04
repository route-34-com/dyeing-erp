// Records the Dye House demo with CDP screencast frames (sharp, variable rate) plus a drawn cursor.
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

const OUT = process.argv[2]
const FR = path.join(OUT, 'frames')
fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true })
const URL = 'http://localhost:4700'

const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3 })
await ctx.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div')
    c.id = '__cursor'
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2.5 L4 19.5 L8.6 15.3 L11.6 22 L14.6 20.7 L11.7 14.2 L18 14.2 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none', transform: 'translate(-9999px,-9999px)', filter: 'drop-shadow(0 1px 2px rgb(0 0 0/.35))' })
    document.body.appendChild(c)
    const pos = JSON.parse(sessionStorage.getItem('__pos') || 'null')
    if (pos) c.style.transform = `translate(${pos[0] - 4}px,${pos[1] - 2}px)`
    addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`; sessionStorage.setItem('__pos', JSON.stringify([e.clientX, e.clientY])) }, true)
    addEventListener('mousedown', (e) => {
      const r = document.createElement('div')
      Object.assign(r.style, { position: 'fixed', left: e.clientX - 18 + 'px', top: e.clientY - 18 + 'px', width: '36px', height: '36px', borderRadius: '50%', border: '3px solid rgb(99 102 241 / .9)', zIndex: 2147483646, pointerEvents: 'none', transition: 'transform .45s ease-out, opacity .45s ease-out', transform: 'scale(.4)', opacity: '1' })
      document.body.appendChild(r)
      requestAnimationFrame(() => { r.style.transform = 'scale(1.5)'; r.style.opacity = '0' })
      setTimeout(() => r.remove(), 500)
    }, true)
  })
})
const page = await ctx.newPage()

// ---- screencast
const cdp = await ctx.newCDPSession(page)
const frames = []
let recording = false
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
  if (!recording) return
  const f = path.join(FR, `${String(frames.length).padStart(6, '0')}.jpg`)
  frames.push({ f, t: metadata.timestamp })
  fs.writeFileSync(f, Buffer.from(data, 'base64'))
})
const startRec = async () => { recording = true; await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 }) }

// ---- helpers
let mx = 720, my = 405
const wait = (ms) => page.waitForTimeout(ms)
async function moveTo(x, y, ms = 650) {
  const steps = Math.max(12, Math.round(ms / 16))
  const sx = mx, sy = my
  for (let i = 1; i <= steps; i++) {
    const t = i / steps, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
    await page.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e)
    await wait(16)
  }
  mx = x; my = y
}
async function point(loc, ms) {
  await loc.scrollIntoViewIfNeeded()
  const b = await loc.boundingBox()
  await moveTo(b.x + b.width / 2, b.y + b.height / 2, ms)
  return b
}
async function click(loc, { ms, after = 500 } = {}) {
  await point(loc, ms); await wait(150)
  await page.mouse.down(); await wait(70); await page.mouse.up()
  await wait(after)
}
async function type(loc, text) { await click(loc, { after: 150 }); await loc.pressSequentially(text, { delay: 55 }); await wait(250) }
async function drag(from, to) {
  const a = await point(from, 600)
  await page.mouse.down(); await wait(120)
  const b = await to.boundingBox()
  await moveTo(b.x + b.width / 2, Math.min(b.y + 140, b.y + b.height / 2), 1100)
  await wait(350); await page.mouse.up(); await wait(600)
  return a
}
async function scrollBy(dy, ms = 900) {
  const steps = Math.round(ms / 16)
  for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, dy / steps); await wait(16) }
}
async function signIn(role) {
  await page.goto(URL + '/'); await page.evaluate(() => scrollTo(0, 0)); await wait(500)
  await click(page.getByRole('button', { name: new RegExp('^' + role) }), { after: 300 })
  await click(page.getByRole('button', { name: 'Sign in' }), { after: 1300 })
}
async function signOut() {
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })); await wait(500)
  await click(page.getByRole('button', { name: 'Account menu' }), { after: 450 })
  await click(page.getByRole('menuitem', { name: 'Sign out' }), { after: 800 })
}

// ---- the story
try {
await page.goto(URL + '/'); await page.evaluate(() => localStorage.clear()); await page.reload(); await wait(800)
await page.mouse.move(mx, my)
await startRec(); await wait(1500)

// 1. Stores: new lot
await signIn('Stores')
await wait(900)
await click(page.getByRole('button', { name: 'New lot' }), { after: 600 })
await type(page.locator('#f-party'), 'Velan Textiles')
await type(page.locator('#f-fabric'), 'Cotton terry 500 GSM')
await type(page.locator('#f-colour'), 'Teal')
await type(page.locator('#f-grey_kg'), '420')
await type(page.locator('#f-rolls'), '14')
await click(page.getByRole('button', { name: 'Register lot' }), { after: 1400 })
const newCard = page.locator('.lg\\:grid a', { hasText: 'L-1013' }).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]')
await point(newCard, 700); await wait(900)
await click(newCard.getByRole('button', { name: 'Start', exact: true }), { after: 1200 })
await click(page.locator('.lg\\:grid').getByRole('button', { name: 'Done · send on', exact: true }).first(), { after: 700 })
await wait(600)
await click(page.getByRole('dialog').getByRole('button', { name: /Done · send on/ }), { after: 1500 })
await signOut()

// 2. Lab: highlight waiting, fill the recipe
await signIn('Lab')
await wait(700)
await click(page.getByRole('button', { name: /Waiting/ }).first(), { after: 1300 })
await click(page.getByRole('button', { name: /Waiting/ }).first(), { after: 600 })
const labCard = page.locator('.lg\\:grid a', { hasText: 'L-1013' }).locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]')
await click(labCard.getByRole('button', { name: 'Done', exact: true }), { after: 700 })
await type(page.locator('#f-recipe_no'), 'RC-318')
await click(page.locator('#f-shade'), { after: 400 })
await click(page.getByRole('option', { name: 'Matched first time' }), { after: 300 })
await type(page.locator('#f-dyes'), 'Reactive turquoise 2.8%, salt 60 g/l')
await click(page.getByRole('dialog').getByRole('button', { name: /Done · send on/ }), { after: 1500 })
await signOut()

// 3. Dyeing: drag waiting -> in progress
await signIn('Dyeing')
await wait(900)
const dyeCard = page.locator('.lg\\:grid a', { hasText: 'L-1013' }).locator('xpath=ancestor::div[contains(@class,"cursor-grab")][1]')
await drag(dyeCard, page.locator('.lg\\:grid section', { hasText: 'In progress' }))
await wait(1500)
await signOut()

// 4. Manager: board, highlight late, filter, drag to move
await signIn('Manager')
await wait(1500)
await click(page.getByRole('button', { name: /Past target time/ }), { after: 2000 })
await click(page.getByRole('button', { name: /Lots on the floor/ }), { after: 800 })
await click(page.getByRole('combobox').filter({ hasText: 'All parties' }), { after: 500 })
await click(page.getByRole('option', { name: 'Velan Textiles' }), { after: 2000 })
await click(page.getByRole('button', { name: 'Clear' }), { after: 900 })
const boardCard = page.locator('a', { hasText: 'L-1010' }).locator('xpath=ancestor::div[contains(@class,"cursor-grab")][1]')
await drag(boardCard, page.locator('section', { hasText: '3. Dyeing' }).first())
await wait(500)
await type(page.getByLabel('Reason (optional)'), 'Urgent order')
await click(page.getByRole('button', { name: 'Move lot' }), { after: 1800 })

// 5. Lot timeline
await click(page.locator('a', { hasText: 'L-1003' }).first(), { after: 1500 })
await scrollBy(420, 1400); await wait(1800)
await scrollBy(-420, 900)

// 6. Late report
await click(page.getByRole('link', { name: 'Late report' }), { after: 1800 })
await moveTo(700, 560, 800); await wait(1500)
await scrollBy(450, 1400); await wait(1600)
await scrollBy(-450, 900); await wait(400)
await click(page.getByRole('tab', { name: '30 days' }), { after: 1500 })
await click(page.getByRole('link', { name: 'Floor board' }), { after: 2200 })

} catch (e) { await page.screenshot({ path: path.join(OUT, 'fail.png') }); console.log('FAILED', e.message.split('\n')[0]); await browser.close(); process.exit(1) }
await cdp.send('Page.stopScreencast'); recording = false
await wait(300)
const end = Date.now() / 1000
const list = frames.map((fr, i) => {
  const next = i + 1 < frames.length ? frames[i + 1].t : fr.t + 1.2
  return `file '${fr.f}'\nduration ${Math.max(0.001, next - fr.t).toFixed(4)}`
}).join('\n') + `\nfile '${frames.at(-1).f}'\n`
fs.writeFileSync(path.join(OUT, 'frames.txt'), list)
console.log('frames', frames.length, 'seconds', (frames.at(-1).t - frames[0].t).toFixed(1), end > 0 ? '' : '')
await browser.close()
