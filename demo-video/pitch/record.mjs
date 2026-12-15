// Records every scene of the Emsworth pitch: desktop (manager), phone (teams in a phone frame) and slides.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(path.resolve('package.json'))
const { chromium, request } = require('@playwright/test')

const OUT = path.resolve(process.argv[2])
const SCENES = process.env.SCENES_DIR ? path.resolve(process.env.SCENES_DIR) : path.join(OUT, 'scenes')
const ONLY = process.argv[3] ? new Set(process.argv[3].split(',')) : null
const APP = 'http://127.0.0.1:4700'
const STAGE = 'http://127.0.0.1:4800/demo-video/pitch'
const DUR = JSON.parse(fs.readFileSync(path.join(OUT, 'audio', 'durations.json'), 'utf8'))
const GREEN = 'rgb(12 60 58 / .9)'
const SHORT = !!process.env.SHORT   // short cut: team montage on desktop, quicker phones
const TYPE_MS = SHORT ? 18 : 45

const cursorScript = ({ green }) => {
  addEventListener('DOMContentLoaded', () => {
    const inFrame = window.top !== window
    const ripple = (x, y, size, colour) => {
      const r = document.createElement('div')
      Object.assign(r.style, { position: 'fixed', left: x - size / 2 + 'px', top: y - size / 2 + 'px', width: size + 'px', height: size + 'px', borderRadius: '50%', background: inFrame ? 'rgb(12 60 58 / .28)' : 'transparent', border: inFrame ? 'none' : `3px solid ${colour}`, zIndex: 2147483646, pointerEvents: 'none', transition: 'transform .5s ease-out, opacity .5s ease-out', transform: 'scale(.35)', opacity: '1' })
      document.body.appendChild(r)
      requestAnimationFrame(() => { r.style.transform = 'scale(1.5)'; r.style.opacity = '0' })
      setTimeout(() => r.remove(), 560)
    }
    if (inFrame) { addEventListener('mousedown', (e) => ripple(e.clientX, e.clientY, 54, green), true); return }
    if (location.port === '4800') return
    const c = document.createElement('div')
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2.5 L4 19.5 L8.6 15.3 L11.6 22 L14.6 20.7 L11.7 14.2 L18 14.2 Z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none', transform: 'translate(-9999px,-9999px)', filter: 'drop-shadow(0 1px 2px rgb(0 0 0/.35))' })
    document.body.appendChild(c)
    const pos = JSON.parse(sessionStorage.getItem('__pos') || 'null')
    if (pos) c.style.transform = `translate(${pos[0] - 4}px,${pos[1] - 2}px)`
    addEventListener('mousemove', (e) => { c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 2}px)`; sessionStorage.setItem('__pos', JSON.stringify([e.clientX, e.clientY])) }, true)
    addEventListener('mousedown', (e) => ripple(e.clientX, e.clientY, 38, green), true)
  })
}

const browser = await chromium.launch({ channel: 'chrome' })

/** One page with a drawn cursor; returns helpers bound to it. */
async function rig(viewport, scale) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale })
  await ctx.addInitScript(cursorScript, { green: GREEN })
  const page = await ctx.newPage()
  let mx = viewport.width / 2, my = viewport.height / 2
  const wait = (ms) => page.waitForTimeout(ms)
  async function moveTo(x, y, ms = 650) {
    const steps = Math.max(10, Math.round(ms / 16)), sx = mx, sy = my
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      await page.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e); await wait(16)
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
    await point(loc, ms); await wait(140)
    await page.mouse.down(); await wait(70); await page.mouse.up(); await wait(after)
  }
  async function tap(loc, after = 600) {
    await loc.scrollIntoViewIfNeeded()
    const b = await loc.boundingBox()
    mx = b.x + b.width / 2; my = b.y + b.height / 2
    await page.mouse.move(mx, my); await wait(120)
    await page.mouse.down(); await wait(80); await page.mouse.up(); await wait(after)
  }
  async function type(loc, text, { touch = false } = {}) {
    if (touch) await tap(loc, 150); else await click(loc, { after: 150 })
    await loc.pressSequentially(text, { delay: TYPE_MS }); await wait(SHORT ? 120 : 220)
  }
  async function scrollBy(dy, ms = 900) {
    const steps = Math.round(ms / 16)
    for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, dy / steps); await wait(16) }
  }
  return { ctx, page, wait, moveTo, point, click, tap, type, scrollBy }
}

/** Turn a scene's frames and narration into an MP4, then delete the frames. */
function encode(id, dir, total) {
  const mp4 = path.join(SCENES, `${id}.mp4`)
  const audio = path.join(OUT, 'audio', `${id}.mp3`)
  const v = `[0:v]fps=30,scale=1920:1080:flags=lanczos,format=yuv420p,fade=t=in:st=0:d=0.35,fade=t=out:st=${(total - 0.4).toFixed(2)}:d=0.4[v]`
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'frames.txt'), '-i', audio,
    '-filter_complex', `${v};[1:a]adelay=350|350,apad,aresample=48000[a]`, '-map', '[v]', '-map', '[a]', '-t', total.toFixed(3),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-ac', '2', mp4], { stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`ffmpeg failed for ${id}`)
  fs.rmSync(dir, { recursive: true, force: true })
}

/** Screencast one scene into frames, held until its narration has finished. */
async function scene(id, page, fn) {
  if (ONLY && !ONLY.has(id)) return
  const dir = path.join(SCENES, id)
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
  const cdp = await page.context().newCDPSession(page)
  const frames = []
  let on = true
  cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {})
    if (!on) return
    const f = path.join(dir, `${String(frames.length).padStart(6, '0')}.jpg`)
    frames.push({ f, t: Date.now() / 1000 })
    fs.writeFileSync(f, Buffer.from(data, 'base64'))
  })
  const t0 = Date.now() / 1000
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 })
  await fn()
  const hold = (DUR[id] + 0.9) - (Date.now() / 1000 - t0)
  if (hold > 0) await page.waitForTimeout(hold * 1000)
  const end = Date.now() / 1000
  on = false
  await cdp.send('Page.stopScreencast'); await cdp.detach()
  if (!frames.length) throw new Error(`no frames for ${id}`)
  const lines = frames.map((fr, i) => {
    const start = i === 0 ? t0 : fr.t
    const next = i + 1 < frames.length ? frames[i + 1].t : end
    return `file '${fr.f.replace(/\\/g, '/')}'\nduration ${Math.max(0.001, next - start).toFixed(4)}`
  })
  fs.writeFileSync(path.join(dir, 'frames.txt'), lines.join('\n') + `\nfile '${frames.at(-1).f.replace(/\\/g, '/')}'\n`)
  const total = end - t0
  encode(id, dir, total)
  console.log(id, 'frames', frames.length, 'seconds', total.toFixed(1), 'audio', DUR[id])
}

/** A signed-in API client for doing a team's step off camera. */
async function as(username) {
  const api = await request.newContext({ baseURL: APP })
  const r = await api.post('/api/login', { data: { username, password: 'demo1234' } })
  if (!r.ok()) throw new Error(`login ${username} ${r.status()}`)
  return {
    get: async (u) => (await api.get(u)).json(),
    post: async (u, data) => { const res = await api.post(u, { data }); if (!res.ok()) throw new Error(`${u} ${res.status()} ${await res.text()}`); return res.json() },
  }
}

/** Slides are rendered frame by frame (animations stepped by hand), then held for the narration. */
const slide = async (id, name) => {
  if (ONLY && !ONLY.has(id)) return
  const s = await rig({ width: 1920, height: 1080 }, 1)
  await s.page.goto(`${STAGE}/slides.html?s=${name}`)
  await s.page.evaluate(() => document.fonts.ready)
  await s.wait(300)
  const dir = path.join(SCENES, id)
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
  const anim = 3300, step = 1000 / 30, n = Math.ceil(anim / step)
  const files = []
  for (let k = 0; k <= n; k++) {
    await s.page.evaluate((t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t }), k * step)
    const f = path.join(dir, `${String(k).padStart(6, '0')}.jpg`).split(path.sep).join('/')
    await s.page.screenshot({ path: f, type: 'jpeg', quality: 92 })
    files.push(f)
  }
  const total = Math.max(DUR[id] + 0.9, anim / 1000 + 1)
  const NL = String.fromCharCode(10)
  const lines = files.map((f, k) => `file '${f}'${NL}duration ${(k === n ? total - n * step / 1000 : step / 1000).toFixed(4)}`)
  fs.writeFileSync(path.join(dir, 'frames.txt'), lines.join(NL) + `${NL}file '${files.at(-1)}'${NL}`)
  encode(id, dir, total)
  console.log(id, 'slide frames', n + 1, 'seconds', total.toFixed(1), 'audio', DUR[id])
  await s.ctx.close()
}

/** A phone stage for a team, signed in inside the phone. */
async function phone(role) {
  const s = await rig({ width: 1920, height: 1080 }, 1)
  await s.page.goto(`${STAGE}/phone.html?role=${role}&app=${encodeURIComponent(APP + '/')}`)
  const f = s.page.frameLocator('#app')
  await f.locator('#username').fill(role); await f.locator('#password').fill('demo1234')
  await f.getByRole('button', { name: /^Sign in/ }).click()
  await f.getByRole('tab', { name: /Waiting/ }).waitFor()
  return { ...s, f, open: async () => { await s.page.goto(`${STAGE}/phone.html?role=${role}&app=${encodeURIComponent(APP + '/my')}`); await s.page.frameLocator('#app').getByRole('tab', { name: /Waiting/ }).waitFor(); await s.wait(500) } }
}
const card = (f, lotNo) => f.locator('div.overflow-hidden.rounded-lg.border').filter({ has: f.getByRole('link', { name: lotNo, exact: true }) }).filter({ visible: true }).first()
const pick = async (s, f, id, option) => { await s.tap(f.locator(`#${id}`), 400); await s.tap(f.getByRole('option', { name: option, exact: true }), 400) }

try {
  fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'blank.html'), '<body style="margin:0;background:#072826"></body>')
  await slide('01-title', 'title')
  await slide('02-flow', 'flow')

  // ---- manager on desktop
  const m = await rig({ width: 1440, height: 810 }, 4 / 3)
  const P = m.page
  await P.goto(APP + '/'); await P.waitForTimeout(800)
  if (SHORT) {
    const SEG = JSON.parse(process.env.TEAM_SEG)   // start second of each team's sentence in the narration
    const ROLES = ['stores', 'lab', 'dyeing', 'finishing', 'qc', 'dispatch']
    const signIn = async (u) => { await P.request.post(APP + '/api/login', { data: { username: u, password: 'demo1234' } }) }
    await signIn('stores'); await P.goto(APP + '/my'); await P.waitForTimeout(900)
    await scene('00-teams', P, async () => {
      const t0 = Date.now()
      for (const [i, role] of ROLES.entries()) {
        if (i > 0) {
          const at = SEG[i] * 1000 + 350 - (Date.now() - t0)
          if (at > 0) await m.wait(at)
          await signIn(role); await P.goto(APP + '/my'); await P.waitForLoadState('networkidle')
        }
        const c = P.locator('main a[href^="/lots/"]').first()
        const b = await c.boundingBox({ timeout: 2000 }).catch(() => null)
        if (b) await m.moveTo(b.x + b.width / 2, b.y + b.height / 2, 700)
      }
    })
    await signIn('manager'); await P.goto(APP + '/dashboard'); await P.waitForTimeout(1200)
  } else
  if (!SHORT && ONLY && !ONLY.has('03-dashboard')) {   // signed in off camera when the dashboard scene is skipped
    await P.locator('#username').fill('manager'); await P.locator('#password').fill('demo1234')
    await P.getByRole('button', { name: /^Sign in/ }).click(); await P.waitForURL(/dashboard/)
  }
  await scene('03-dashboard', P, async () => {
    if (!SHORT) {
      const t0 = Date.now()
      await m.type(P.locator('#username'), 'manager')
      await m.type(P.locator('#password'), 'demo1234')
      await m.click(P.getByRole('button', { name: /^Sign in/ }), { after: 1800 })
      console.log('sign-in took', Date.now() - t0)
    }
    for (const label of ['On the floor', 'Past target', 'Being re-dyed', 'Steps done today', 'Dispatched · 7 days', 'Lead time · 30 days', 'QC first pass']) {
      const t = Date.now()
      await m.point(P.locator('main').getByText(label, { exact: true }).first(), 420); await m.wait(600)
      if (Date.now() - t > 3000) console.log('slow label', label, Date.now() - t)
    }
  })
  await scene('04-pipeline', P, async () => {
    await m.point(P.getByText(/bottleneck/).first(), 700); await m.wait(1500)
    await m.scrollBy(480, 1100); await m.wait(500)
    await m.point(P.getByText('Most late').first(), 600); await m.wait(900)
    await m.point(P.locator('main ul li a').first(), 600); await m.wait(900)
    await m.scrollBy(520, 1100); await m.wait(1700)
    await m.scrollBy(-1200, 1000)
  })
  await scene('05-board', P, async () => {
    await m.click(P.getByRole('link', { name: /^Floor board/ }), { after: 1800 })
    await m.point(P.locator('main').getByText('Late', { exact: true }).first(), 900); await m.wait(1800)
    await m.click(P.getByRole('button', { name: /Past target time/ }), { after: 3200 })
    await m.click(P.getByRole('button', { name: /Lots on the floor/ }), { after: 1200 })
  })
  await scene('06-list', P, async () => {
    await m.click(P.getByRole('tab', { name: 'List' }), { after: 1600 })
    await m.type(P.getByPlaceholder(/Lot no/), 'Navy'); await m.wait(1800)
    await P.getByPlaceholder(/Lot no/).fill(''); await m.wait(700)
    await m.click(P.getByRole('combobox').filter({ hasText: 'All parties' }), { after: 500 })
    await m.click(P.getByRole('option').nth(2), { after: 1800 })
    await m.point(P.getByRole('button', { name: /Export CSV/ }), 700); await m.wait(1300)
    await m.click(P.getByRole('button', { name: 'Clear' }), { after: 700 })
    await m.click(P.getByRole('tab', { name: 'Board' }), { after: 900 })
  })
  await scene('07-move', P, async () => {
    const from = P.locator('main section').filter({ hasText: 'Finishing' }).first().locator('div.cursor-grab').first()
    const to = P.locator('main section').filter({ hasText: 'Quality check' }).first()
    await m.point(from, 800); await P.mouse.down(); await m.wait(150)
    const b = await to.boundingBox()
    await m.moveTo(b.x + b.width / 2, b.y + 160, 1300); await m.wait(400); await P.mouse.up(); await m.wait(900)
    await m.type(P.getByLabel('Reason (optional)'), 'Urgent shipment for buyer')
    await m.click(P.getByRole('button', { name: 'Move lot' }), { after: 1600 })
  })
  const mgr = await as('manager')
  const redye = (await mgr.get('/api/board')).lots.find((l) => l.redyes > 0)
  await scene('08-history', P, async () => {
    await m.click(P.getByRole('link', { name: redye.lot_no, exact: true }).first(), { after: 1800 })
    await m.scrollBy(380, 1500); await m.wait(1800)
    await m.scrollBy(420, 1500); await m.wait(2400)
    await m.scrollBy(-900, 1000)
  })

  const PHONES = ['09-floor', '10-stores', '11-lab', '12-dyeing', '13-qc-fail', '14-dispatch']
  let lotNo = null
  if (!ONLY || PHONES.some((id) => ONLY.has(id))) {
  // ---- teams on phones: one new lot, start to finish
  await slide('09-floor', 'floor')
  const stores = await phone('stores')
  let lotId
  await scene('10-stores', stores.page, async () => {
    await stores.open()
    const { f } = stores
    await stores.tap(f.getByRole('button', { name: /New lot/ }), 700)
    await stores.type(f.locator('#f-party'), 'Velan Textiles', { touch: true })
    await stores.type(f.locator('#f-fabric'), 'Single jersey 180 GSM', { touch: true })
    await stores.type(f.locator('#f-colour'), 'Navy', { touch: true })
    await stores.type(f.locator('#f-grey_kg'), '450', { touch: true })
    await stores.type(f.locator('#f-rolls'), '20', { touch: true })
    await stores.tap(f.getByRole('button', { name: 'Register lot' }), 1500)
    const mine = await (await as('stores')).get('/api/todo/stores')
    const lot = mine.waiting.filter((l) => l.party === 'Velan Textiles').sort((a, b) => b.id - a.id)[0]
    lotNo = lot.lot_no; lotId = lot.id
    await stores.tap(card(f, lotNo).getByRole('button', { name: 'Start', exact: true }), 1100)
    await stores.tap(f.getByRole('tab', { name: /In progress/ }), 900)
    await stores.tap(card(f, lotNo).getByRole('button', { name: /Done · send on/ }), 800)
    await stores.type(f.locator('#f-rack'), 'R-7', { touch: true })
    await stores.tap(f.getByRole('dialog').getByRole('button', { name: /Done · send on/ }), 1500)
  })
  if (!lotNo) {
    const made = await (await as('stores')).post('/api/lots', { party: 'Velan Textiles', fabric: 'Single jersey 180 GSM', colour: 'Navy', grey_kg: 450, rolls: 20 })
    lotId = made.id; lotNo = (await mgr.get(`/api/lots/${lotId}`)).lot_no
    const s = await as('stores'); await s.post(`/api/lots/${lotId}/start`); await s.post(`/api/lots/${lotId}/done`, { data: { weighed_kg: '448', rolls: '20', rack: 'R-7' } })
  }
  console.log('lot', lotNo, lotId)

  const lab = await phone('lab')
  await scene('11-lab', lab.page, async () => {
    await lab.open()
    const { f } = lab
    await lab.tap(card(f, lotNo).getByRole('button', { name: 'Done', exact: true }), 800)
    await lab.type(f.locator('#f-recipe_no'), 'RC-342', { touch: true })
    await pick(lab, f, 'f-shade', 'Matched first time')
    await lab.tap(f.getByRole('dialog').getByRole('button', { name: /Done · send on/ }), 1400)
  })
  if (ONLY && !ONLY.has('11-lab')) await (await as('lab')).post(`/api/lots/${lotId}/done`, { data: { recipe_no: 'RC-342', shade: 'Matched first time' } })
  const dye = await phone('dyeing')
  await scene('12-dyeing', dye.page, async () => {
    await dye.open()
    const { f } = dye
    await dye.tap(card(f, lotNo).getByRole('button', { name: 'Start', exact: true }), 1100)
    await dye.tap(f.getByRole('tab', { name: /In progress/ }), 900)
    await dye.tap(card(f, lotNo).getByRole('button', { name: /Done · send on/ }), 800)
    await pick(dye, f, 'f-machine', 'Soft-flow 2')
    await dye.type(f.locator('#f-program'), '60°C reactive', { touch: true })
    await dye.tap(f.getByRole('dialog').getByRole('button', { name: /Done · send on/ }), 1400)
  })
  if (ONLY && !ONLY.has('12-dyeing')) { const d = await as('dyeing'); await d.post(`/api/lots/${lotId}/start`); await d.post(`/api/lots/${lotId}/done`, { data: { machine: 'Soft-flow 2', program: '60°C reactive' } }) }
  await (await as('finishing')).post(`/api/lots/${lotId}/done`, { data: { process: 'Stenter + Compactor', finished_m: '1840' } })
  const qc = await phone('qc')
  await scene('13-qc-fail', qc.page, async () => {
    await qc.open()
    const { f } = qc
    await qc.tap(card(f, lotNo).getByRole('button', { name: 'Done', exact: true }), 800)
    await pick(qc, f, 'f-result', 'Fail')
    await qc.type(f.locator('#f-reason'), 'Shade lighter than approved lab dip', { touch: true })
    await qc.tap(f.getByRole('dialog').getByRole('button', { name: /Fail/ }), 1800)
  })
  const d2 = await as('dyeing'); await d2.post(`/api/lots/${lotId}/start`); await d2.post(`/api/lots/${lotId}/done`, { data: { machine: 'Soft-flow 1', program: '80°C reactive' } })
  await (await as('finishing')).post(`/api/lots/${lotId}/done`, { data: { process: 'Stenter', finished_m: '1835' } })
  await (await as('qc')).post(`/api/lots/${lotId}/done`, { data: { result: 'Pass' } })
  const disp = await phone('dispatch')
  await scene('14-dispatch', disp.page, async () => {
    await disp.open()
    const { f } = disp
    await disp.tap(card(f, lotNo).getByRole('button', { name: 'Done', exact: true }), 800)
    await disp.type(f.locator('#f-dc_no'), 'DC-1904', { touch: true })
    await disp.type(f.locator('#f-packed_kg'), '436', { touch: true })
    await disp.type(f.locator('#f-vehicle'), 'TN 39 BK 4521', { touch: true })
    await disp.tap(f.getByRole('dialog').getByRole('button', { name: /Done · send on/ }), 1800)
  })

  }

  // ---- manager control
  await P.goto(APP + '/dashboard'); await P.waitForTimeout(1200)
  await scene('15-users', P, async () => {
    await m.click(P.getByRole('link', { name: 'Users & Access' }), { after: 1600 })
    await m.point(P.locator('main tbody tr').nth(2), 700); await m.wait(900)
    await m.click(P.getByRole('button', { name: /Invite person/ }), { after: 700 })
    await m.type(P.getByRole('dialog').getByLabel('Email'), 'ravi.kumar@emsworth.demo')
    await m.type(P.getByRole('dialog').getByLabel('Name'), 'Ravi Kumar')
    await m.click(P.getByRole('dialog').getByRole('combobox'), { after: 500 })
    await m.click(P.getByRole('option', { name: 'Dyeing', exact: true }), { after: 2600 })
    await m.point(P.getByRole('button', { name: /Send invitation/ }), 700); await m.wait(1200)
    await P.keyboard.press('Escape'); await m.wait(700)
    await m.click(P.getByRole('button', { name: /^Actions for / }).nth(1), { after: 2600 })
    await P.keyboard.press('Escape'); await m.wait(500)
  })
  await slide('16-email', 'email')
  await scene('17-audit', P, async () => {
    await m.click(P.getByRole('link', { name: 'Audit Trail' }), { after: 1800 })
    if (lotNo) await m.type(P.getByPlaceholder(/Lot no/), lotNo)
    await m.wait(1800)
    await m.scrollBy(380, 1500); await m.wait(2200)
    await m.scrollBy(-600, 900)
    await m.point(P.locator('main').getByText('Export CSV').first(), 700); await m.wait(1000)
  })
  await scene('18-report', P, async () => {
    await m.click(P.getByRole('link', { name: /^Late report/ }).first(), { after: 1800 })
    await m.click(P.getByRole('tab', { name: '30 days' }), { after: 1600 })
    await m.scrollBy(360, 1300); await m.wait(1800); await m.scrollBy(-400, 800)
    await m.click(P.getByRole('link', { name: 'Settings' }), { after: 1500 })
    await m.point(P.locator('main input').nth(2), 700); await m.wait(800)
  })
  await slide('19-recap', 'recap')
  await slide('20-close', 'close')
} catch (e) {
  console.log('FAILED', e.message.split('\n').slice(0, 4).join(' | '))
  for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: path.join(OUT, `fail-${i}.png`) }).catch(() => {})
  await browser.close(); process.exit(1)
}
await browser.close()
