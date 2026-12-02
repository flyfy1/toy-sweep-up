// Sweep Up: the room, drawn once per resize (spec section 4). Grandma's living-room floor from straight above: grey-green
// terrazzo with stone chips ground flat and brass divider strips, a window's light lying across it at a slant, the
// front of the sofa along the left with a crocheted cover, the door's threshold along the top with the edge of a red
// doormat beyond it, and a round wooden stool in the way.
//
// Three bitmaps come from here: the clean floor, the dusty floor (the same floor under a film, no window light), and
// the top layer (sofa, its shadow, the door, the stool) that is drawn over the litter.
import { rng } from './model'

export const FLOOR = '#8E9A8C'
export const SOFA = { x1: 46, y0: 190, y1: 660, shadow: 14 }
export const DOOR = { y0: 56, y1: 96 }
export const STOOL_R = 35

export interface Room {
  /** the room's size in design units */
  RW: number
  RH: number
  door: { x0: number; x1: number }
  stool: { x: number; y: number }
  /** the dustpan's home: the lip's centre, and the lip's outward normal (up and left) */
  pan: { x: number; y: number }
}

export function roomFor(RW: number, RH: number): Room {
  // the phone layout is the spec's: stool (255, 300), pan (300, 700) at 390 x 844. Wider rooms keep the sofa at the
  // left and the pan at the lower right.
  const wide = RW > 500
  return {
    RW,
    RH,
    // the door is on the right, and the counter pill on the left, so the whole of 「出入平安」 shows (gate 2026-12-02)
    door: wide ? { x0: RW * 0.5 + 60, x1: RW * 0.5 + 260 } : { x0: 214, x1: 384 },
    stool: wide ? { x: RW * 0.58, y: 330 } : { x: 255, y: 300 },
    // (a little higher than the spec's 700 on a phone, so that stepped back three times it stays clear of the
    // Share and More pills)
    // (moved in and up at the gate so the whole pan shows, stepped back three times, above the Share and More pills)
    pan: wide ? { x: RW - 190, y: RH - 230 } : { x: RW - 140, y: RH - 200 },
  }
}

/** the window's light: a broad soft rectangle at a slant (design units), clean floor only */
function windowLight(g: CanvasRenderingContext2D, room: Room, a: number) {
  g.save()
  g.translate(room.RW * 0.38, room.RH * 0.46)
  g.rotate(-0.42)
  const w = Math.max(260, room.RW * 0.5)
  const hh = 230
  // soft edges: a few nested fills
  for (let k = 0; k < 6; k++) {
    const inset = k * 9
    g.fillStyle = `rgba(255,255,250,${(a / 6) * 1.0})`
    g.beginPath()
    g.roundRect(-w / 2 + inset, -hh / 2 + inset, w - inset * 2, hh - inset * 2, 30)
    g.fill()
  }
  // the window's bars across it
  g.fillStyle = `rgba(60,70,60,${a * 0.5})`
  g.fillRect(-4, -hh / 2 + 20, 8, hh - 40)
  g.fillRect(-w / 2 + 24, -3, w - 48, 6)
  g.restore()
}

/** The terrazzo itself (no light, no film): cement, chips, brass strips. */
export function drawTerrazzo(g: CanvasRenderingContext2D, room: Room, seed = 1) {
  const { RW, RH } = room
  const R = rng(seed * 101 + 7)
  g.fillStyle = FLOOR
  g.fillRect(-2, -2, RW + 4, RH + 4)
  // cement: soft mottling
  for (let k = 0; k < (RW * RH) / 900; k++) {
    g.fillStyle = R() < 0.5 ? 'rgba(255,255,245,0.035)' : 'rgba(40,50,40,0.04)'
    g.beginPath()
    g.arc(R() * RW, R() * RH, 6 + R() * 16, 0, Math.PI * 2)
    g.fill()
  }
  // fine aggregate: sand-sized grains
  for (let k = 0; k < (RW * RH) / 22; k++) {
    const r = R()
    g.fillStyle = r < 0.55 ? 'rgba(232,228,216,0.28)' : r < 0.75 ? 'rgba(46,46,44,0.22)' : 'rgba(181,139,74,0.28)'
    const s = 0.5 + R() * 0.6
    g.fillRect(R() * RW, R() * RH, s, s)
  }
  // the chips: about 2,500 at 390 x 844, irregular polygons, ground flat. Calmed at the gate (2026-12-02) so the
  // litter reads first: smaller, 40% less contrast against the cement, and fewer dark ones.
  const calm = (hex: string) => {
    const n = parseInt(hex.slice(1), 16)
    const c = [n >> 16, (n >> 8) & 255, n & 255]
    const base = [142, 154, 140]
    return `rgb(${c.map((v, i) => Math.round(base[i] + 0.6 * (v - base[i]))).join(',')})`
  }
  const PAL = [['#E8E4D8', '#D9D4C6', '#F1EEE6'], ['#2E2E2C', '#3A3A37', '#23231F'], ['#B58B4A', '#A57B3E', '#C49B5C']].map((l) => l.map(calm))
  const chips = Math.round((2500 * RW * RH) / (390 * 844))
  for (let k = 0; k < chips; k++) {
    const r = R()
    const col = r < 0.66 ? PAL[0] : r < 0.82 ? PAL[1] : PAL[2]
    const x = R() * RW
    const y = R() * RH
    const size = 2.2 + Math.pow(R(), 2) * 4
    const n = 4 + Math.floor(R() * 4)
    const rot = R() * Math.PI * 2
    g.beginPath()
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.7
      const rr = (size / 2) * (0.55 + R() * 0.5)
      const px = x + Math.cos(a) * rr
      const py = y + Math.sin(a) * rr * (0.7 + R() * 0.3)
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.closePath()
    g.fillStyle = col[Math.floor(R() * 3)]
    g.fill()
    // ground flat: a faint lit edge on the top-left, a thin cement seam
    if (size > 4.5) {
      g.strokeStyle = 'rgba(90,100,88,0.25)'
      g.lineWidth = 0.35
      g.stroke()
    }
  }
  // brass divider strips in a 130 px grid, 2 px, dull, darker on one side
  const strip = (x0: number, y0: number, x1: number, y1: number) => {
    const v = x0 === x1
    g.fillStyle = 'rgba(40,35,20,0.35)'
    if (v) g.fillRect(x0 + 1, y0, 0.8, y1 - y0)
    else g.fillRect(x0, y0 + 1, x1 - x0, 0.8)
    g.fillStyle = '#A8894A'
    if (v) g.fillRect(x0 - 1, y0, 2, y1 - y0)
    else g.fillRect(x0, y0 - 1, x1 - x0, 2)
    g.fillStyle = 'rgba(230,210,150,0.25)'
    if (v) g.fillRect(x0 - 1, y0, 0.5, y1 - y0)
    else g.fillRect(x0, y0 - 1, x1 - x0, 0.5)
    // tarnish: darker patches along it
    for (let p = 0; p < (v ? y1 - y0 : x1 - x0) / 40; p++) {
      const t = R()
      g.fillStyle = 'rgba(70,60,30,0.25)'
      if (v) g.fillRect(x0 - 1, y0 + t * (y1 - y0), 2, 6 + R() * 12)
      else g.fillRect(x0 + t * (x1 - x0), y0 - 1, 6 + R() * 12, 2)
    }
  }
  const gx0 = ((RW / 2) % 130) - 130
  for (let x = gx0; x < RW + 130; x += 130) strip(x, -2, x, RH + 2)
  for (let y = 26; y < RH + 130; y += 130) strip(-2, y, RW + 2, y)
  // polished but old: a faint broad sheen from the window side
  const sheen = g.createLinearGradient(0, 0, RW, RH)
  sheen.addColorStop(0, 'rgba(255,255,255,0.05)')
  sheen.addColorStop(1, 'rgba(0,0,0,0.05)')
  g.fillStyle = sheen
  g.fillRect(0, 0, RW, RH)
}

/** the swept floor: cooler, a little more contrast, the window's light on it */
export function drawClean(g: CanvasRenderingContext2D, room: Room, seed: number) {
  drawTerrazzo(g, room, seed)
  g.save()
  g.globalCompositeOperation = 'overlay'
  g.fillStyle = 'rgba(125,145,155,0.24)'
  g.fillRect(0, 0, room.RW, room.RH)
  g.restore()
  windowLight(g, room, 0.1)
}

/** the floor before sweeping: under a film of dust that also hides the window */
export function drawDusty(g: CanvasRenderingContext2D, room: Room, seed: number) {
  drawTerrazzo(g, room, seed)
  const R = rng(seed + 5)
  g.fillStyle = 'rgba(120,110,95,0.10)'
  g.fillRect(0, 0, room.RW, room.RH)
  // and it flattens the stone: a pale veil takes the contrast down
  g.fillStyle = 'rgba(160,152,136,0.12)'
  g.fillRect(0, 0, room.RW, room.RH)
  // the film is uneven: soft grey-brown clouds, and fine dust specks
  for (let k = 0; k < (room.RW * room.RH) / 2500; k++) {
    g.fillStyle = 'rgba(135,125,108,0.05)'
    g.beginPath()
    g.arc(R() * room.RW, R() * room.RH, 10 + R() * 30, 0, Math.PI * 2)
    g.fill()
  }
  for (let k = 0; k < (room.RW * room.RH) / 60; k++) {
    g.fillStyle = 'rgba(110,103,92,0.35)'
    g.fillRect(R() * room.RW, R() * room.RH, 0.7, 0.7)
  }
}

/** the window's highlight crossing a clean room (room done): a soft band at offset t (0..1) */
export function drawHighlight(g: CanvasRenderingContext2D, room: Room, t: number) {
  g.save()
  const x = -200 + t * (room.RW + 400)
  g.translate(x, room.RH * 0.5)
  g.rotate(-0.42)
  const gr = g.createLinearGradient(-120, 0, 120, 0)
  gr.addColorStop(0, 'rgba(255,255,245,0)')
  gr.addColorStop(0.35, 'rgba(255,255,245,0.16)')
  gr.addColorStop(0.5, 'rgba(255,255,245,0.32)')
  gr.addColorStop(0.65, 'rgba(255,255,245,0.16)')
  gr.addColorStop(1, 'rgba(255,255,245,0)')
  g.fillStyle = gr
  g.fillRect(-120, -room.RH, 240, room.RH * 2)
  g.restore()
}

/** The top layer: drawn over the litter. The sofa and its shadow, the door, the stool. */
export function drawTop(g: CanvasRenderingContext2D, room: Room, cjk: boolean) {
  drawDoor(g, room, cjk)
  drawSofa(g)
  drawStool(g, room)
}

function drawSofa(g: CanvasRenderingContext2D) {
  const { x1, y0, y1, shadow } = SOFA
  const R = rng(19)
  // the dark gap under it: a soft shadow on the floor, 14 px
  const sg = g.createLinearGradient(x1 - 4, 0, x1 + shadow, 0)
  sg.addColorStop(0, 'rgba(18,20,16,0.92)')
  sg.addColorStop(0.35, 'rgba(18,20,16,0.6)')
  sg.addColorStop(1, 'rgba(18,20,16,0)')
  g.fillStyle = sg
  g.beginPath()
  g.roundRect(-10, y0 - 10, x1 + shadow + 10, y1 - y0 + 22, 14)
  g.fill()
  const velvet = (x: number, y: number, w: number, h: number, r: number, lit: number) => {
    g.fillStyle = '#5A2E26'
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    g.fill()
    // puffed: lighter in the middle of each cushion, a soft nap
    const pg = g.createRadialGradient(x + w * 0.45, y + h * 0.4, 2, x + w / 2, y + h / 2, Math.max(w, h) * 0.6)
    pg.addColorStop(0, `rgba(255,190,170,${lit})`)
    pg.addColorStop(1, 'rgba(20,5,0,0.25)')
    g.fillStyle = pg
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    g.fill()
    for (let k = 0; k < (w * h) / 30; k++) {
      g.fillStyle = R() < 0.5 ? 'rgba(255,200,180,0.05)' : 'rgba(0,0,0,0.07)'
      g.fillRect(x + R() * w, y + R() * h, 1, 2.5)
    }
  }
  // the seat: two cushions between the arms
  const mid = (y0 + y1) / 2
  velvet(-24, y0 + 8, x1 + 18, mid - y0 - 9, 9, 0.12)
  velvet(-24, mid + 1, x1 + 18, y1 - mid - 9, 9, 0.12)
  // the arms, standing proud of the seat at both ends
  velvet(-24, y0 - 20, x1 + 30, 36, 12, 0.2)
  velvet(-24, y1 - 16, x1 + 30, 36, 12, 0.2)
  for (const y of [y0 - 20, y1 - 16]) {
    g.strokeStyle = 'rgba(255,200,180,0.18)'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(-10, y + 4)
    g.lineTo(x1, y + 4)
    g.stroke()
  }
  // the crocheted cover laid over the cushions and hanging over the front: off-white rosettes, a scalloped border
  const cy0 = y0 + 26
  const cy1 = y1 - 24
  const edge = x1 + 1
  const n = Math.round((cy1 - cy0) / 13)
  const step = (cy1 - cy0) / n
  g.save()
  g.beginPath()
  g.moveTo(-4, cy0)
  g.lineTo(edge - 5, cy0)
  for (let k = 0; k < n; k++) g.arc(edge - 5, cy0 + (k + 0.5) * step, step / 2, -Math.PI / 2, Math.PI / 2)
  g.lineTo(-4, cy1)
  g.closePath()
  // its shadow on the velvet
  g.shadowColor = 'rgba(20,5,0,0.45)'
  g.shadowBlur = 4
  g.shadowOffsetX = 1.5
  g.shadowOffsetY = 1.5
  g.fillStyle = '#ECE5D4'
  g.fill()
  g.shadowColor = 'transparent'
  g.clip()
  // yarn texture
  for (let k = 0; k < 500; k++) {
    g.fillStyle = R() < 0.5 ? 'rgba(255,255,250,0.35)' : 'rgba(150,135,110,0.18)'
    g.fillRect(-4 + R() * (edge + 4), cy0 + R() * (cy1 - cy0), 1.1, 0.8)
  }
  // rosettes: a hole in the middle, six round it; chains between
  const hole = 'rgba(88,44,36,0.82)'
  for (let y = cy0 + 9; y < cy1 - 4; y += 13) {
    for (let x = 6; x < edge - 6; x += 13) {
      g.fillStyle = hole
      g.beginPath()
      g.arc(x, y, 1.7, 0, Math.PI * 2)
      g.fill()
      for (let p = 0; p < 6; p++) {
        const a = (p * Math.PI) / 3 + 0.3
        g.beginPath()
        g.arc(x + Math.cos(a) * 3.9, y + Math.sin(a) * 3.9, 1.05, 0, Math.PI * 2)
        g.fill()
      }
      // the open mesh between rosettes
      g.fillStyle = 'rgba(88,44,36,0.6)'
      g.beginPath()
      g.arc(x + 6.5, y + 6.5, 1.5, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = 'rgba(180,165,140,0.55)'
      g.lineWidth = 0.5
      g.beginPath()
      g.arc(x, y, 5.6, 0, Math.PI * 2)
      g.stroke()
    }
  }
  // the scallops: a row of holes, and the band where it bends down over the front (away from the light)
  for (let k = 0; k < n; k++) {
    const y = cy0 + (k + 0.5) * step
    g.fillStyle = hole
    g.beginPath()
    g.arc(edge - 3, y, 1.4, 0, Math.PI * 2)
    g.fill()
    g.beginPath()
    g.arc(edge - 1, y - step * 0.28, 0.9, 0, Math.PI * 2)
    g.arc(edge - 1, y + step * 0.28, 0.9, 0, Math.PI * 2)
    g.fill()
  }
  const fold = g.createLinearGradient(edge - 14, 0, edge + 2, 0)
  fold.addColorStop(0, 'rgba(0,0,0,0)')
  fold.addColorStop(1, 'rgba(70,55,40,0.3)')
  g.fillStyle = fold
  g.fillRect(edge - 14, cy0, 18, cy1 - cy0)
  g.restore()
}

function drawDoor(g: CanvasRenderingContext2D, room: Room, cjk: boolean) {
  const { y0, y1 } = DOOR
  const { x0, x1 } = room.door
  const R = rng(23)
  // the walls either side of the door: seen from above as a thick band with a skirting line
  g.fillStyle = '#D8D2C2'
  g.fillRect(-2, -2, x0 + 2, y1 + 2)
  g.fillRect(x1, -2, room.RW - x1 + 2, y1 + 2)
  g.fillStyle = 'rgba(0,0,0,0.12)'
  g.fillRect(-2, y1 - 6, x0 + 2, 6)
  g.fillRect(x1, y1 - 6, room.RW - x1 + 2, 6)
  g.fillStyle = '#7B5A3A'
  g.fillRect(-2, y1 - 3, x0 + 2, 3)
  g.fillRect(x1, y1 - 3, room.RW - x1 + 2, 3)
  // the shadow the wall puts on the floor
  const ws = g.createLinearGradient(0, y1, 0, y1 + 12)
  ws.addColorStop(0, 'rgba(20,25,18,0.28)')
  ws.addColorStop(1, 'rgba(20,25,18,0)')
  g.fillStyle = ws
  g.fillRect(-2, y1, x0 + 2, 12)
  g.fillRect(x1, y1, room.RW - x1 + 2, 12)
  // beyond the door: the hallway with the doormat, red, its edge showing 「出入平安」
  g.fillStyle = '#6E655A'
  g.fillRect(x0, -2, x1 - x0, y0 + 2)
  g.fillStyle = '#A3231C'
  g.beginPath()
  g.roundRect(x0 + 14, -30, x1 - x0 - 28, y0 + 22, 5)
  g.fill()
  // the mat's pile
  for (let k = 0; k < 900; k++) {
    g.fillStyle = R() < 0.5 ? 'rgba(255,180,160,0.08)' : 'rgba(60,0,0,0.12)'
    g.fillRect(x0 + 14 + R() * (x1 - x0 - 28), -30 + R() * (y0 + 22), 1, 1.2)
  }
  g.strokeStyle = '#E9C36A'
  g.lineWidth = 1.2
  g.beginPath()
  g.roundRect(x0 + 19, -26, x1 - x0 - 38, y0 + 13, 3)
  g.stroke()
  // the words, their tops cut off by the top of the screen
  g.save()
  g.translate((x0 + x1) / 2, 24)
  g.fillStyle = '#E9C36A'
  g.font = `700 ${Math.min(30, (x1 - x0 - 50) / 4)}px ${cjk ? '"Songti SC","STSong","Noto Serif SC",serif' : '"Songti SC","Noto Serif SC",serif'}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('出入平安', 0, 0)
  g.restore()
  // daylight from the door, across the mat
  const dl = g.createLinearGradient(0, -2, 0, y0)
  dl.addColorStop(0, 'rgba(255,245,220,0.18)')
  dl.addColorStop(1, 'rgba(255,245,220,0)')
  g.fillStyle = dl
  g.fillRect(x0, -2, x1 - x0, y0 + 2)
  // the threshold: a worn wooden strip, y 56 to 96, paler in the middle where feet go
  const th = g.createLinearGradient(0, y0, 0, y1)
  th.addColorStop(0, '#6E4A2C')
  th.addColorStop(0.2, '#9A6E44')
  th.addColorStop(0.8, '#8E643C')
  th.addColorStop(1, '#5E3E22')
  g.fillStyle = th
  g.fillRect(x0, y0, x1 - x0, y1 - y0)
  for (let k = 0; k < 14; k++) {
    g.strokeStyle = `rgba(60,35,15,${0.15 + R() * 0.2})`
    g.lineWidth = 0.5 + R() * 0.6
    g.beginPath()
    const y = y0 + 3 + R() * (y1 - y0 - 6)
    g.moveTo(x0, y)
    g.bezierCurveTo(x0 + (x1 - x0) * 0.3, y + (R() - 0.5) * 4, x0 + (x1 - x0) * 0.7, y + (R() - 0.5) * 4, x1, y + (R() - 0.5) * 2)
    g.stroke()
  }
  const worn = g.createRadialGradient((x0 + x1) / 2, (y0 + y1) / 2, 4, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2)
  worn.addColorStop(0, 'rgba(230,200,160,0.28)')
  worn.addColorStop(1, 'rgba(230,200,160,0)')
  g.fillStyle = worn
  g.fillRect(x0, y0, x1 - x0, y1 - y0)
  // the door's jambs
  g.fillStyle = '#5A3E26'
  g.fillRect(x0 - 3, -2, 5, y1 + 2)
  g.fillRect(x1 - 2, -2, 5, y1 + 2)
}

function drawStool(g: CanvasRenderingContext2D, room: Room) {
  const { x, y } = room.stool
  const r = STOOL_R
  const R = rng(29)
  // its shadow on the floor, down and right, and four splayed legs' shadows
  g.fillStyle = 'rgba(25,30,22,0.28)'
  g.beginPath()
  g.ellipse(x + 7, y + 8, r + 2, r + 1, 0, 0, Math.PI * 2)
  g.fill()
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2
    g.strokeStyle = 'rgba(25,30,22,0.32)'
    g.lineWidth = 6
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(x + Math.cos(a) * r * 0.6 + 6, y + Math.sin(a) * r * 0.6 + 7)
    g.lineTo(x + Math.cos(a) * (r + 12) + 9, y + Math.sin(a) * (r + 12) + 10)
    g.stroke()
  }
  // the legs' feet showing past the seat's edge
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2
    g.fillStyle = '#6A4426'
    g.beginPath()
    g.ellipse(x + Math.cos(a) * (r + 4), y + Math.sin(a) * (r + 4), 4.2, 4.2, 0, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = 'rgba(255,220,170,0.25)'
    g.beginPath()
    g.arc(x + Math.cos(a) * (r + 4) - 1, y + Math.sin(a) * (r + 4) - 1, 1.8, 0, Math.PI * 2)
    g.fill()
  }
  // the seat: round, wooden, two planks, worn lighter in the middle, a bevelled edge
  g.save()
  g.beginPath()
  g.arc(x, y, r, 0, Math.PI * 2)
  g.clip()
  g.fillStyle = '#9C6B3E'
  g.fillRect(x - r, y - r, 2 * r, 2 * r)
  for (let k = 0; k < 26; k++) {
    g.strokeStyle = `rgba(80,45,20,${0.12 + R() * 0.22})`
    g.lineWidth = 0.4 + R() * 0.9
    const yy = y - r + R() * 2 * r
    g.beginPath()
    g.moveTo(x - r, yy)
    g.bezierCurveTo(x - r * 0.3, yy + (R() - 0.5) * 6, x + r * 0.3, yy + (R() - 0.5) * 6, x + r, yy + (R() - 0.5) * 3)
    g.stroke()
  }
  // the plank joint
  g.strokeStyle = 'rgba(50,28,12,0.7)'
  g.lineWidth = 1
  g.beginPath()
  g.moveTo(x - r, y + 3)
  g.lineTo(x + r, y + 1)
  g.stroke()
  const lit = g.createRadialGradient(x - 10, y - 12, 2, x, y, r)
  lit.addColorStop(0, 'rgba(255,230,190,0.28)')
  lit.addColorStop(0.7, 'rgba(255,230,190,0)')
  lit.addColorStop(1, 'rgba(40,20,5,0.35)')
  g.fillStyle = lit
  g.fillRect(x - r, y - r, 2 * r, 2 * r)
  g.restore()
  g.strokeStyle = 'rgba(60,32,14,0.8)'
  g.lineWidth = 1.2
  g.beginPath()
  g.arc(x, y, r - 0.6, 0, Math.PI * 2)
  g.stroke()
  g.strokeStyle = 'rgba(255,220,170,0.3)'
  g.lineWidth = 1
  g.beginPath()
  g.arc(x, y, r - 2.4, Math.PI * 0.95, Math.PI * 1.6)
  g.stroke()
}
