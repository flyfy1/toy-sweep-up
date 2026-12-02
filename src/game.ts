// Sweep Up / 扫一扫: Grandma's floor after the relatives have left. A sorghum broom pushes seed shells into piles, loses
// some off both ends, and pushes the piles into a tin dustpan, which leaves the thin line of dust in front of its lip
// that never goes in. The model is model.ts; the room is scene.ts; the sprites are art.ts.
//
// Four canvases, bottom to top: the floor (dusty, with the swept streaks painted in from the clean floor), the resting
// litter (a bitmap; a picked-up piece's 32 px cell is redrawn), the top layer (sofa, door, stool), and the live layer,
// cleared each frame: the dustpan, the line, the carried pieces (at most 150), the broom.
// A `?shot=` still is the real model driven by scripted strokes, not hand-placed pieces.
import { AHEAD, CELL, Grid, HALF, type Kind, type Piece, RADIUS, type StepResult, Sweeper, edgeCentre, lineLength, lineWeight, rng, slipDistance } from './model'
import { BROOM, PAN, type Spr, bakeBroom, bakeCoin, bakeNuts, bakePan, bakePeel, bakeSeeds, bakeShells, bakeSock, bakeWrappers, silhouette } from './art'
import { DOOR, SOFA, STOOL_R, type Room, drawClean, drawDusty, drawHighlight, drawTop, roomFor } from './scene'
import { sound } from './sound'

const Q = new URLSearchParams(location.search)
const SHOT = Q.get('shot')
const SEED = Number(Q.get('seed')) || 0
const REDUCED = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const SQ = Math.SQRT1_2
/** the lip faces up and left: its outward normal, and the direction along it */
const NX = -SQ
const NY = -SQ
const TX = SQ
const TY = -SQ
const STEP_BACK = 14
const MAX_BACK = 3
const HOLD_MS = 400
const SHOW_IN_PAN = 80
/** the line lies this far out from the lip */
const LINE_OFF = 6

export interface Counts {
  /** this visit */
  pan: number
  under: number
  rooms: number
}

export interface GameHooks {
  onReady(): void
  onFirst?(): void
  /** a stroke ended: its length (px), pieces still in its pile, lost off the ends in it */
  onStroke?(s: { len: number; kept: number; lost: number; pan: number; under: number; out: number }): void
  /** pieces went into the pan in this push (at the end of the stroke) */
  onPanIn?(n: number): void
  /** the line was pushed into the pan: the new weight and the number of pushes at it */
  onLinePush?(weight: number, tries: number): void
  /** the line went under the sofa */
  onLineUnder?(tries: number): void
  onUnder?(n: number, totalVisit: number): void
  onStepBack?(steps: number): void
  onDump?(n: number): void
  onStool?(hits: number): void
  onSofaReturn?(item: 'sock' | 'coin'): void
  onRoomDone?(room: number, secs: number, strokes: number): void
  /** a hold on the pan on New Year's Day */
  onDumpBlocked?(): void
  /** the token was tapped (it flips) */
  onTapCoin?(): void
  /** the sender's pieces spilled out from under the sofa */
  onGiftSpill?(n: number): void
  /** a new room was laid (after a room done) */
  onRoom?(room: number): void
  /** the line was left behind when the room changed */
  onLineLeft?(tries: number): void
}

export interface GameApi {
  counts(): Counts
  panAt(): readonly [number, number]
  lineAt(): readonly [number, number] | null
  /** the sock and the token on the floor, in CSS px (portal anchors) */
  sockAt(): readonly [number, number] | null
  coinAt(): readonly [number, number] | null
  snapshot(focus?: 'line' | 'room'): HTMLCanvasElement
  dispose(): void
}

interface Line {
  x: number
  y: number
  /** angle of the line (along it) */
  a: number
  len: number
  w: number
  carried: boolean
  lat: number
  /** fixed speck offsets */
  specks: { s: number; o: number; r: number; k: number }[]
  seed: number
  /** the baked lint, its size (design units) and the length it was baked at */
  c?: HTMLCanvasElement
  cw: number
  ch: number
  baked?: number
}

interface Layout {
  W: number
  H: number
  k: number
  dpr: number
  RW: number
  RH: number
}

function layoutFor(W: number, H: number): Layout {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const k = Math.min(W / 390, H / 844)
  return { W, H, k, dpr, RW: W / k, RH: H / k }
}

type Sprites = Record<Kind, Spr[]> & { shadow: Record<Kind, Spr[]> }

export interface GameOpts {
  /** New Year's Day: the pan cannot be emptied */
  firstDay?: boolean
  /** a recipient's first room: this many of the sender's pieces are under the sofa (at most 200) */
  gift?: number
}

export function startGame(host: HTMLElement, hooks: GameHooks, cjk: boolean, roomNo0: number, opts: GameOpts = {}): GameApi {
  const mkCanvas = (alpha = true) => {
    const c = document.createElement('canvas')
    c.style.position = 'fixed'
    c.style.left = '0'
    c.style.top = '0'
    host.appendChild(c)
    return { c, g: c.getContext('2d', { alpha })! }
  }
  const floor = mkCanvas(false)
  const rest = mkCanvas()
  const top = mkCanvas()
  const fx = mkCanvas()
  fx.c.style.touchAction = 'none'
  const clean = document.createElement('canvas')
  const panC = document.createElement('canvas')
  const blob = document.createElement('canvas')

  let L = layoutFor(innerWidth, innerHeight)
  let room: Room = roomFor(L.RW, L.RH)
  let spr: Sprites
  let broom: ReturnType<typeof bakeBroom>
  let pan: ReturnType<typeof bakePan>
  let cleanPat: CanvasPattern | null = null

  let roomNo = roomNo0
  let pieces: Piece[] = []
  let grid = new Grid(L.RW, L.RH)
  let sw: Sweeper
  let z = 0
  const zOf = new Map<Piece, number>()
  /** pieces in the pan (all of this pan's load) and how many are drawn as pieces */
  let inPan: Piece[] = []
  let panLoad = 0
  /** the pan: steps back from home (0..3), and its slide home */
  let back = 0
  let slide: { from: number; at: number } | null = null
  let line: Line | null = null
  let linePushes = 0
  const fading: Piece[] = []
  const visit = { pan: 0, under: 0, rooms: 0, strokes: 0, stool: 0 }
  let roomStart = performance.now()
  let roomStrokes = 0
  let done: { at: number } | null = null
  let sockOut = false
  let coinOut = false
  let dumping: { at: number } | null = null
  /** this visit's pieces under the sofa (for the sock and the token) and the sender's, waiting to spill out */
  let gift = Math.max(0, Math.min(200, opts.gift || 0))
  let lastMove = { t: 0, x: 0, y: 0 }
  const frameMs: number[] = []
  let now = performance.now()

  // ---------------------------------------------------------------- the room's litter
  function light(p: Piece) {
    return roomNo === 2 && p.kind === 'wrap'
  }
  function makePiece(kind: Kind, x: number, y: number, R: () => number): Piece {
    const n = spr ? spr[kind].length : 4
    return { id: pieces.length, kind, v: Math.floor(R() * n), x, y, rot: R() * Math.PI * 2, u: R(), slip: slipDistance(R()), state: 'rest', lat: 0, lead: 0, dist: 0, order: 0, cell: -1, at: 0 }
  }
  const panHome = () => [room.pan.x, room.pan.y] as const
  function panPos(): readonly [number, number] {
    let b = back * STEP_BACK
    if (slide) {
      const t = Math.min(1, (now - slide.at) / 300)
      b = slide.from * STEP_BACK * (1 - t * t * (3 - 2 * t))
    }
    const [hx, hy] = panHome()
    return [hx - NX * b, hy - NY * b]
  }
  /** a point in the pan's local frame: along the lip, and depth behind it (into the pan) */
  function panLocal(x: number, y: number) {
    const [px, py] = panPos()
    const dx = x - px
    const dy = y - py
    return { b: dx * TX + dy * TY, a: -(dx * NX + dy * NY) }
  }
  function inPanArea(x: number, y: number, margin = 0) {
    const { a, b } = panLocal(x, y)
    return a > -margin && a < PAN.depth + margin && Math.abs(b) < PAN.lip / 2 - (7 * Math.max(0, a)) / PAN.depth + margin
  }
  function openFloor(x: number, y: number, R: () => number) {
    if (x < SOFA.x1 + 6 || x > room.RW - 8 || y < DOOR.y1 + 6 || y > room.RH - 8) return false
    if (Math.hypot(x - room.stool.x, y - room.stool.y) < STOOL_R + 5) return false
    if (inPanArea(x, y, 12)) return false
    void R
    return true
  }

  function layRoom(no: number) {
    roomNo = no
    pieces = []
    grid = new Grid(room.RW, room.RH)
    zOf.clear()
    const R = rng((SEED || 1) * 7919 + no * 131 + (SHOT ? 0 : Math.floor(Math.random() * 1e6)))
    const scale = Math.min(800 / 470, (room.RW * room.RH) / (390 * 844))
    const N = (n: number) => Math.round(n * scale)
    const uniform = (kind: Kind, n: number) => {
      for (let i = 0; i < n; i++) {
        for (let t = 0; t < 30; t++) {
          const x = R() * room.RW
          const y = R() * room.RH
          if (openFloor(x, y, R)) {
            pieces.push(makePiece(kind, x, y, R))
            break
          }
        }
      }
    }
    /** a crescent round the stool: dense near it */
    const crescent = (kind: Kind, n: number, a0: number, a1: number, r0: number, r1: number, cx = room.stool.x, cy = room.stool.y) => {
      for (let i = 0; i < n; i++) {
        for (let t = 0; t < 30; t++) {
          const a = a0 + R() * (a1 - a0)
          const r = r0 + Math.pow(R(), 1.6) * (r1 - r0)
          const x = cx + Math.cos(a) * r
          const y = cy + Math.sin(a) * r
          if (openFloor(x, y, R)) {
            pieces.push(makePiece(kind, x, y, R))
            break
          }
        }
      }
    }
    if (no === 1) {
      // seeds round the stool: someone sat here and ate a bowl of them
      crescent('shell', N(250), Math.PI * 0.35, Math.PI * 1.75, STOOL_R + 4, STOOL_R + 85)
      uniform('shell', N(170))
      uniform('wrap', N(30))
      uniform('nut', N(14))
      uniform('peel', N(6))
    } else if (no === 2) {
      // the children were here: wrappers everywhere
      uniform('wrap', N(170))
      uniform('shell', N(110))
      uniform('nut', N(14))
      uniform('peel', N(10))
    } else if (no === 3) {
      // the Gala was on: peanut shells and peel by the sofa, shells in a line along it
      for (let i = 0; i < N(260); i++) {
        const y = SOFA.y0 + 10 + R() * (SOFA.y1 - SOFA.y0 - 20)
        const x = SOFA.x1 + 7 + Math.abs(R() + R() - 1) * 50
        if (openFloor(x, y, R)) pieces.push(makePiece('shell', x, y, R))
      }
      crescent('nut', N(40), -Math.PI / 2, Math.PI / 2, 4, 70, SOFA.x1 + 10, (SOFA.y0 + SOFA.y1) / 2)
      crescent('peel', N(20), -Math.PI / 2, Math.PI / 2, 4, 90, SOFA.x1 + 10, (SOFA.y0 + SOFA.y1) / 2)
      uniform('shell', N(110))
      uniform('wrap', N(20))
    } else {
      // someone knocked the bowl over: a fan of whole seeds from the stool
      crescent('seed', N(200), Math.PI * 0.45, Math.PI * 0.95, STOOL_R + 3, STOOL_R + 120)
      uniform('shell', N(200))
      uniform('wrap', N(30))
      uniform('nut', N(14))
      uniform('peel', N(6))
    }
    pieces = pieces.slice(0, 800)
    pieces.forEach((p, i) => {
      p.id = i
      grid.add(p)
      zOf.set(p, z++)
    })
    const [rx, ry] = broomHome()
    sw = new Sweeper(grid, rx, ry, SQ, -SQ, light)
    inPan = []
    panLoad = 0
    back = 0
    slide = null
    line = null
    linePushes = 0
    sockOut = coinOut = false
    done = null
    roomStart = performance.now()
    roomStrokes = 0
  }
  const broomHome = () => [Math.max(96, room.RW * 0.12 + 50), room.RH - 112] as const

  // ---------------------------------------------------------------- baking and layers
  function bake() {
    const S = L.dpr * L.k
    const shells = bakeShells(S)
    const base = {
      shell: shells,
      seed: bakeSeeds(S),
      wrap: bakeWrappers(S),
      nut: bakeNuts(S),
      peel: bakePeel(S),
      sock: [bakeSock(S)],
      coin: [bakeCoin(S), bakeCoin(S, true)],
    }
    const shadow = {} as Record<Kind, Spr[]>
    for (const k of Object.keys(base) as Kind[]) shadow[k] = base[k].map((s) => silhouette(s, k === 'shell' || k === 'seed' ? 0.55 : 0.35))
    spr = { ...base, shadow }
    blob.width = blob.height = 32
    const bg = blob.getContext('2d')!
    const rg = bg.createRadialGradient(16, 16, 0, 16, 16, 16)
    rg.addColorStop(0, 'rgba(30,32,24,0.16)')
    rg.addColorStop(1, 'rgba(30,32,24,0)')
    bg.fillStyle = rg
    bg.fillRect(0, 0, 32, 32)
    broom = bakeBroom(S)
    pan = bakePan(S)
  }

  const ws = () => L.dpr * L.k
  function setT(g: CanvasRenderingContext2D) {
    g.setTransform(ws(), 0, 0, ws(), 0, 0)
  }

  function drawFloor() {
    clean.width = floor.c.width
    clean.height = floor.c.height
    const cg = clean.getContext('2d')!
    setT(cg)
    drawClean(cg, room, (SEED || 1) + roomNo)
    setT(floor.g)
    drawDusty(floor.g, room, (SEED || 1) + roomNo)
    cleanPat = floor.g.createPattern(clean, 'no-repeat')
    const s = 1 / ws()
    cleanPat?.setTransform(new DOMMatrix([s, 0, 0, s, 0, 0]))
  }

  function drawPiece(g: CanvasRenderingContext2D, p: Piece, alpha = 1) {
    const list = spr[p.kind]
    const s = list[p.v % list.length]
    const sh = spr.shadow[p.kind][p.v % list.length]
    const c = Math.cos(p.rot)
    const si = Math.sin(p.rot)
    const k = ws()
    if (alpha < 1) g.globalAlpha = alpha
    // a soft contact shadow: it adds up under a heap, so a pile reads as having depth
    const br = RADIUS[p.kind] * 0.9
    g.setTransform(k, 0, 0, k, (p.x + 1) * k, (p.y + 1.4) * k)
    g.drawImage(blob, -br, -br * 0.8, br * 2, br * 1.6)
    // the 1 px shadow, down and right, in screen space; longer for a piece lying high in a heap
    const hg = p.hgt || 0
    g.setTransform(k * c, k * si, -k * si, k * c, (p.x + 0.7 + hg * 0.9) * k, (p.y + 0.9 + hg) * k)
    g.drawImage(sh.c, -s.w / 2, -s.h / 2, s.w, s.h)
    g.setTransform(k * c, k * si, -k * si, k * c, p.x * k, p.y * k)
    g.drawImage(s.c, -s.w / 2, -s.h / 2, s.w, s.h)
    if (alpha < 1) g.globalAlpha = 1
  }

  function drawRestAll() {
    const g = rest.g
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, rest.c.width, rest.c.height)
    const list = pieces.filter((p) => p.state === 'rest').sort((a, b) => zOf.get(a)! - zOf.get(b)!)
    for (const p of list) drawPiece(g, p)
  }

  /** redraw the resting layer in these grid cells (a picked-up piece leaves a hole that is filled from the rest) */
  const dirty = new Set<number>()
  function markDirty(x: number, y: number, r: number) {
    const c0 = Math.floor((x - r) / CELL)
    const c1 = Math.floor((x + r) / CELL)
    const r0 = Math.floor((y - r) / CELL)
    const r1 = Math.floor((y + r) / CELL)
    for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) dirty.add(rr * 4096 + cc)
  }
  function flushDirty() {
    if (!dirty.size) return
    const g = rest.g
    const k = ws()
    const found: Piece[] = []
    for (const key of dirty) {
      const rr = Math.floor(key / 4096)
      const cc = key - rr * 4096
      const x0 = cc * CELL
      const y0 = rr * CELL
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.save()
      const px0 = Math.floor(x0 * k)
      const py0 = Math.floor(y0 * k)
      const px1 = Math.ceil((x0 + CELL) * k)
      const py1 = Math.ceil((y0 + CELL) * k)
      g.beginPath()
      g.rect(px0, py0, px1 - px0, py1 - py0)
      g.clip()
      g.clearRect(px0, py0, px1 - px0, py1 - py0)
      found.length = 0
      grid.query(x0 - 32, y0 - 32, x0 + CELL + 32, y0 + CELL + 32, found)
      found.sort((a, b) => zOf.get(a)! - zOf.get(b)!)
      for (const p of found) {
        const r = RADIUS[p.kind]
        if (p.x + r < x0 || p.x - r > x0 + CELL || p.y + r < y0 || p.y - r > y0 + CELL) continue
        drawPiece(g, p)
      }
      g.restore()
    }
    dirty.clear()
  }
  /** a piece put down on the resting layer (on top of what is there) */
  function stamp(p: Piece) {
    zOf.set(p, z++)
    drawPiece(rest.g, p)
  }

  function bakePanContents() {
    panC.width = pan.spr.c.width
    panC.height = pan.spr.c.height
    const g = panC.getContext('2d')!
    g.drawImage(pan.spr.c, 0, 0)
    const k = ws()
    const R = rng(97)
    // the first 80 as pieces lying in the pan, toward the back; after that a heap that grows
    const shown = inPan.slice(0, SHOW_IN_PAN)
    for (const p of shown) {
      const q = { ...p, x: pan.ox + (R() - 0.5) * (PAN.lip - 26), y: pan.oy + 12 + Math.pow(R(), 0.7) * (PAN.depth - 30) }
      g.save()
      drawPieceLocal(g, q, k)
      g.restore()
    }
    const extra = panLoad - SHOW_IN_PAN
    if (extra > 0) {
      const hr = Math.min(PAN.lip / 2 - 6, 9 + Math.sqrt(extra) * 2.4)
      const cx = pan.ox
      const cy = pan.oy + PAN.depth * 0.55
      // the heap: a soft shadowed mound covered with shells, piled higher in the middle
      g.setTransform(k, 0, 0, k, 0, 0)
      g.fillStyle = 'rgba(20,30,20,0.35)'
      g.beginPath()
      g.ellipse(cx + 2, cy + 3, hr * 1.05, hr * 0.75, 0, 0, Math.PI * 2)
      g.fill()
      const n = Math.min(260, 40 + extra * 2)
      for (let i = 0; i < n; i++) {
        const a = R() * Math.PI * 2
        const r = Math.sqrt(R()) * hr
        const q = { ...inPan[i % inPan.length], x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.72, rot: R() * 6.28, v: Math.floor(R() * 8) }
        drawPieceLocal(g, q, k)
      }
    }
  }
  function drawPieceLocal(g: CanvasRenderingContext2D, p: Piece, k: number) {
    const list = spr[p.kind]
    const s = list[p.v % list.length]
    const sh = spr.shadow[p.kind][p.v % list.length]
    const c = Math.cos(p.rot)
    const si = Math.sin(p.rot)
    g.setTransform(k * c, k * si, -k * si, k * c, (p.x + 0.7) * k, (p.y + 0.9) * k)
    g.drawImage(sh.c, -s.w / 2, -s.h / 2, s.w, s.h)
    g.setTransform(k * c, k * si, -k * si, k * c, p.x * k, p.y * k)
    g.drawImage(s.c, -s.w / 2, -s.h / 2, s.w, s.h)
  }

  function resize() {
    L = layoutFor(innerWidth, innerHeight)
    const first = !spr
    const oldRoom = room
    room = roomFor(L.RW, L.RH)
    for (const { c } of [floor, rest, top, fx]) {
      c.width = Math.round(L.W * L.dpr)
      c.height = Math.round(L.H * L.dpr)
      c.style.width = L.W + 'px'
      c.style.height = L.H + 'px'
    }
    bake()
    if (first || oldRoom.RW !== room.RW || oldRoom.RH !== room.RH) layRoom(roomNo)
    drawFloor()
    setT(top.g)
    top.g.clearRect(0, 0, room.RW, room.RH)
    drawTop(top.g, room, cjk)
    drawRestAll()
    bakePanContents()
    if (line) line.baked = undefined
  }

  // ---------------------------------------------------------------- the line
  function newLine(len: number, w: number): Line {
    const [px, py] = panPos()
    const R = rng(linePushes * 17 + 3)
    const specks = Array.from({ length: 40 }, () => ({ s: (R() - 0.5) * 0.95, o: (R() - 0.5) * 2.2 + (R() < 0.15 ? (R() - 0.5) * 4 : 0), r: 0.5 + R() * 0.5, k: R() }))
    return { x: px + NX * LINE_OFF, y: py + NY * LINE_OFF, a: Math.atan2(TY, TX), len, w, carried: false, lat: 0, specks, seed: linePushes * 31 + 7, cw: 0, ch: 0 }
  }
  /** The line as a lint band, baked once per line (and again when its length or the screen changes): a thin shadow,
   *  a fluffy grey band thicker in clumps and thinning at the ends, hairs sticking out, 40 specks and a crumb or two.
   *  Its weight sets its opacity and thickness, with a floor so the faintest (0.12) is still there to see. */
  function bakeLint(l: Line) {
    const S = ws()
    const thick = 0.55 + 0.45 * l.w
    const W = l.len + 24
    const H = 30
    const c = l.c && l.c.width === Math.ceil(W * S) ? l.c : document.createElement('canvas')
    c.width = Math.ceil(W * S)
    c.height = Math.ceil(H * S)
    const g = c.getContext('2d')!
    g.setTransform(S, 0, 0, S, (W / 2) * S, (H / 2) * S)
    const R = rng(l.seed)
    const hl = l.len / 2
    const n = Math.max(14, Math.round(l.len / 1.3))
    const band: { x: number; y: number; w: number }[] = []
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const end = Math.min(1, Math.min(t, 1 - t) * 5)
      const w = ((4.2 + 1.8 * Math.sin(t * 21 + l.seed) + 1.2 * Math.sin(t * 53) + (R() - 0.5) * 1.6) * end + 0.8) * thick
      band.push({ x: -hl + t * l.len, y: 0.6 * Math.sin(t * 11 + l.seed) + 0.8 * (1 - (2 * t - 1) ** 2), w })
    }
    // the thin shadow, down and right
    g.fillStyle = 'rgba(30,32,26,0.16)'
    for (const b of band) {
      g.beginPath()
      g.ellipse(b.x + 0.8, b.y + 1.3, 1.9, b.w / 2 + 0.4, 0, 0, Math.PI * 2)
      g.fill()
    }
    // the fluffy band: overlapping blobs of grey lint, darker where it is thick
    for (const b of band) {
      for (let j = 0; j < 3; j++) {
        const v = 112 + Math.round(R() * 34)
        g.fillStyle = `rgba(${v},${v - 5},${v - 13},${0.42 + R() * 0.2})`
        g.beginPath()
        g.ellipse(b.x + (R() - 0.5) * 2, b.y + (R() - 0.5) * b.w * 0.5, 1 + R() * 1.6, Math.max(0.5, (b.w / 2) * (0.5 + R() * 0.5)), R() * 3, 0, Math.PI * 2)
        g.fill()
      }
    }
    // a paler fuzz on top, so it reads as lint, not as a pencil line
    for (const b of band) {
      g.fillStyle = 'rgba(196,190,178,0.22)'
      g.beginPath()
      g.ellipse(b.x, b.y - b.w * 0.18, 1.6, Math.max(0.4, b.w * 0.25), 0, 0, Math.PI * 2)
      g.fill()
    }
    // hairs: short curly ones all along, two or three long dark ones
    g.lineCap = 'round'
    const hairs = Math.round(l.len / 3)
    for (let i = 0; i < hairs; i++) {
      const b = band[Math.floor(R() * band.length)]
      const a = (R() - 0.5) * Math.PI * 1.6 - Math.PI / 2 + (R() < 0.5 ? Math.PI : 0)
      const len = 2 + R() * 4
      g.strokeStyle = R() < 0.5 ? 'rgba(170,164,152,0.7)' : 'rgba(84,79,70,0.6)'
      g.lineWidth = 0.3 + R() * 0.2
      g.beginPath()
      g.moveTo(b.x, b.y)
      g.quadraticCurveTo(b.x + Math.cos(a + 0.8) * len * 0.6, b.y + Math.sin(a + 0.8) * len * 0.6, b.x + Math.cos(a) * len, b.y + Math.sin(a) * len)
      g.stroke()
    }
    for (let i = 0; i < 3; i++) {
      const b = band[Math.floor((0.2 + 0.3 * i) * band.length)]
      const a = -Math.PI / 2 + (R() - 0.5) * 1.4
      const len = 7 + R() * 6
      g.strokeStyle = 'rgba(52,48,42,0.75)'
      g.lineWidth = 0.35
      g.beginPath()
      g.moveTo(b.x, b.y)
      g.bezierCurveTo(b.x + len * 0.3, b.y + Math.sin(a) * len * 0.4, b.x + Math.cos(a) * len * 0.7 - 2, b.y + Math.sin(a) * len * 0.8, b.x + Math.cos(a) * len, b.y + Math.sin(a) * len)
      g.stroke()
    }
    // the specks of grit
    g.fillStyle = '#6E675C'
    for (const p of l.specks) {
      const x = p.s * l.len
      g.globalAlpha = 0.6 + 0.4 * p.k
      g.fillRect(x - p.r, p.o * 1.2 - p.r, p.r * 2, p.r * 2)
    }
    g.globalAlpha = 1
    // a crumb or two: a sliver of shell, a pale grain
    const crumb = (x: number, y: number, dark: boolean) => {
      g.fillStyle = dark ? '#2B2A28' : '#E3D9C0'
      g.beginPath()
      g.moveTo(x - 1.4, y)
      g.lineTo(x + 1.6, y - 0.8)
      g.lineTo(x + 0.6, y + 0.9)
      g.closePath()
      g.fill()
    }
    crumb(-hl * 0.42, -0.4, true)
    crumb(hl * 0.3, 0.6, false)
    if (l.len > 70) crumb(hl * 0.7, -0.2, true)
    l.c = c
    l.cw = W
    l.ch = H
    l.baked = l.len
  }
  function drawLine(g: CanvasRenderingContext2D, l: Line) {
    if (!l.c || l.baked !== l.len) bakeLint(l)
    const k = ws()
    const c = Math.cos(l.a)
    const s = Math.sin(l.a)
    g.setTransform(k * c, k * s, -k * s, k * c, l.x * k, l.y * k)
    g.globalAlpha = 0.5 + 0.5 * l.w
    g.drawImage(l.c!, -l.cw / 2, -l.ch / 2, l.cw, l.ch)
    g.globalAlpha = 1
  }

  // ---------------------------------------------------------------- the room's rules for the sweeper
  const roomRules = {
    take(p: Piece, x: number, y: number): 'pan' | 'under' | null {
      // the sofa does not take back what it gave back (endStroke puts them out at its edge)
      if (x < SOFA.x1 && y > SOFA.y0 && y < SOFA.y1) return p.kind === 'sock' || p.kind === 'coin' ? null : 'under'
      if (p.kind !== 'sock' && p.kind !== 'coin' && inPanArea(x, y) && panLocal(x, y).a > 3) return 'pan'
      return null
    },
    solid(x: number, y: number): readonly [number, number] | null {
      const dx = x - room.stool.x
      const dy = y - room.stool.y
      const d = Math.hypot(dx, dy)
      if (d < STOOL_R + 2) return [room.stool.x + (dx / (d || 1)) * (STOOL_R + 3), room.stool.y + (dy / (d || 1)) * (STOOL_R + 3)]
      // the walls either side of the door
      if (y < DOOR.y1 + 3 && (x < room.door.x0 || x > room.door.x1)) return [x, DOOR.y1 + 4]
      // the pan's back and sides: things that are not taken stop at the lip (the sock, the token)
      if (inPanArea(x, y, 2)) {
        const [px, py] = panPos()
        const { b } = panLocal(x, y)
        return [px + TX * b + NX * 3, py + TY * b + NY * 3]
      }
      if (x > room.RW - 4) return [room.RW - 5, y]
      if (y > room.RH - 4) return [x, room.RH - 5]
      return null
    },
  }

  // ---------------------------------------------------------------- a stroke
  let stroke: { len: number; lost: number; pan: number; under: number; met: number; lats: number[]; out: number } | null = null
  /** the stool stops the edge: returns the finger moved so the edge does not pass through it */
  function clearStool(x: number, y: number): readonly [number, number] {
    const e = sw.edge
    const cx = x + e.dx * AHEAD
    const cy = y + e.dy * AHEAD
    const px = -e.dy
    const py = e.dx
    const sx = room.stool.x - cx
    const sy = room.stool.y - cy
    const t = Math.max(-HALF, Math.min(HALF, sx * px + sy * py))
    const qx = cx + px * t - room.stool.x
    const qy = cy + py * t - room.stool.y
    const d = Math.hypot(qx, qy)
    const r = STOOL_R + 1
    if (d >= r) return [x, y]
    if (!stroke || !(stroke as { stool?: boolean }).stool) {
      visit.stool++
      if (!SHOT) sound.stool()
      hooks.onStool?.(visit.stool)
      if (stroke) (stroke as { stool?: boolean }).stool = true
    }
    const f = (r - d) / (d || 1)
    return [x + qx * f, y + qy * f]
  }

  function beginStroke() {
    const R = rng(Math.floor(now) + visit.strokes)
    const lats: number[] = []
    for (let l = -HALF; l <= HALF; l += 2.2 + R() * 1.6) lats.push(l)
    stroke = { len: 0, lost: 0, pan: 0, under: 0, met: 0, lats, out: 0 }
  }

  /** move the broom's finger to (x, y), as the finger does: pushing, painting the streaks, taking things in */
  function sweepTo(x0: number, y0: number) {
    if (!stroke) beginStroke()
    const st = stroke!
    // in small steps, so a fast flick still meets everything in between
    const e = sw.edge
    const dist = Math.hypot(x0 - e.fx, y0 - e.fy)
    const n = Math.max(1, Math.ceil(dist / 6))
    const sx = e.fx
    const sy = e.fy
    for (let i = 1; i <= n; i++) {
      let x = sx + ((x0 - sx) * i) / n
      let y = sy + ((y0 - sy) * i) / n
      ;[x, y] = clearStool(x, y)
      const [ox, oy] = edgeCentre(sw.edge)
      const odx = sw.edge.dx
      const ody = sw.edge.dy
      const r = sw.move(x, y, roomRules)
      afterStep(r, ox, oy, odx, ody)
      st.len += r.ds
    }
  }

  function afterStep(r: StepResult, ox: number, oy: number, odx: number, ody: number) {
    const st = stroke!
    for (const p of r.met) markDirty(p.x, p.y, RADIUS[p.kind] + 2)
    // the dropped are put on the resting layer
    for (const p of r.lostEnds) stamp(p)
    for (const p of r.slipped) stamp(p)
    st.lost += r.lostEnds.length
    st.met += r.met.length
    for (const p of r.taken) {
      if (p.state === 'pan') {
        // a pile crossing the lip: the tin, once at the start and every 20 after
        if (st.pan % 20 === 0) sound.pan()
        inPan.push(p)
        panLoad++
        st.pan++
        visit.pan++
      } else {
        p.at = now
        fading.push(p)
        st.under++
        visit.under++
      }
    }
    if (r.ds > 0) {
      paintStreaks(ox, oy, odx, ody, r.ds)
      carryLine(r.ds)
      nearSofa()
    }
  }

  /** the film is cleared in fine parallel streaks where the edge passed */
  function paintStreaks(ox: number, oy: number, odx: number, ody: number, ds: number) {
    if (!cleanPat || !stroke) return
    const g = floor.g
    setT(g)
    const e = sw.edge
    const [cx, cy] = edgeCentre(e)
    const opx = -ody
    const opy = odx
    const px = -e.dy
    const py = e.dx
    g.strokeStyle = cleanPat
    g.lineCap = 'round'
    stroke.lats.forEach((l, i) => {
      const k = (i * 0.618) % 1
      g.globalAlpha = 0.55 + 0.45 * k
      g.lineWidth = 1.2 + 1.6 * ((i * 0.37) % 1)
      g.beginPath()
      g.moveTo(ox + opx * l, oy + opy * l)
      g.lineTo(cx + px * l, cy + py * l)
      g.stroke()
    })
    g.globalAlpha = 1
    void ds
  }

  function carryLine(ds: number) {
    if (!line) return
    const e = sw.edge
    const [cx, cy] = edgeCentre(e)
    const px = -e.dy
    const py = e.dx
    if (!line.carried) {
      const a = (line.x - cx) * e.dx + (line.y - cy) * e.dy
      const lat = (line.x - cx) * px + (line.y - cy) * py
      if (Math.abs(lat) <= HALF && a <= 2 && a >= -ds - 3) {
        line.carried = true
        line.lat = lat
      } else return
    }
    line.lat *= 0.92
    line.x = cx + e.dx * 2 + px * line.lat
    line.y = cy + e.dy * 2 + py * line.lat
    line.a = Math.atan2(py, px)
    line.len = Math.min(line.len, 76)
    if (line.x < SOFA.x1 && line.y > SOFA.y0 && line.y < SOFA.y1) {
      hooks.onLineUnder?.(linePushes)
      line = null
      linePushes = 0
      return
    }
    if (inPanArea(line.x, line.y) && panLocal(line.x, line.y).a > 2) {
      // pushed in: it shrinks, and a fainter one is left at the lip
      linePushes++
      const w = lineWeight(linePushes)
      line = newLine(Math.max(44, line.len * 0.85), w)
      hooks.onLinePush?.(w, linePushes)
    }
  }

  function endStroke() {
    const st = stroke
    stroke = null
    const kept = sw.carried.length
    // a pile is put down as a heap: the more lie round a piece, the higher it sits (and the later it is drawn)
    const near: Piece[] = []
    const dropped = sw.drop()
    for (const p of dropped) {
      near.length = 0
      grid.query(p.x - 9, p.y - 9, p.x + 9, p.y + 9, near)
      let n = 0
      for (const q of near) if (Math.abs(q.x - p.x) < 9 && Math.abs(q.y - p.y) < 9) n++
      p.hgt = Math.min(2.6, Math.max(0, (n - 4) * 0.22))
    }
    dropped.sort((a, b) => (a.hgt || 0) - (b.hgt || 0))
    for (const p of dropped) stamp(p)
    if (line?.carried) line.carried = false
    if (!st) return
    if (st.met || st.len > 20) {
      visit.strokes++
      roomStrokes++
    }
    // pieces pushed out of the door come back in on the wind
    let out = 0
    for (const p of pieces) {
      if (p.state === 'rest' && (p.kind === 'sock' || p.kind === 'coin') && p.x < SOFA.x1 + 12 && p.y > SOFA.y0 - 10 && p.y < SOFA.y1 + 10) {
        grid.remove(p)
        markDirty(p.x, p.y, RADIUS[p.kind] + 2)
        p.x = SOFA.x1 + 16 + Math.random() * 8
        grid.add(p)
        stamp(p)
      }
      if (p.state === 'rest' && p.y < DOOR.y0) {
        grid.remove(p)
        markDirty(p.x, p.y, RADIUS[p.kind] + 2)
        p.y = DOOR.y1 + 6 + Math.random() * 14
        p.state = 'rest'
        grid.add(p)
        stamp(p)
        out++
      }
    }
    st.out = out
    if (st.pan) {
      if (!line) line = newLine(lineLength(st.pan), lineWeight(linePushes))
      else if (!line.carried && Math.hypot(line.x - panPos()[0] - NX * LINE_OFF, line.y - panPos()[1] - NY * LINE_OFF) < 6) line.len = Math.max(line.len, lineLength(st.pan))
      bakePanContents()
      hooks.onPanIn?.(st.pan)
    }
    if (st.under) hooks.onUnder?.(st.under, visit.under)
    hooks.onStroke?.({ len: st.len, kept, lost: st.lost, pan: st.pan, under: st.under, out })
    checkDone()
  }

  function onFloorCount() {
    let n = 0
    for (const p of pieces) if ((p.state === 'rest' || p.state === 'carried') && p.x >= SOFA.x1 && p.kind !== 'sock' && p.kind !== 'coin') n++
    return n
  }
  function checkDone() {
    if (done) return
    if (onFloorCount() <= pieces.length * 0.05) {
      done = { at: now }
      visit.rooms++
      hooks.onRoomDone?.(roomNo, (performance.now() - roomStart) / 1000, roomStrokes)
      if (!SHOT)
        window.setTimeout(() => {
          // the four rooms in order, then shuffled (never the same one twice running)
          let next = roomNo + 1
          if (visit.rooms >= 4 || next > 4) {
            next = 1 + Math.floor(Math.random() * 3)
            if (next >= roomNo) next++
          }
          // the line goes with the room it was in
          if (line) hooks.onLineLeft?.(linePushes)
          layRoom(next)
          hooks.onRoom?.(next)
          drawFloor()
          drawRestAll()
          bakePanContents()
        }, 3000)
    }
  }

  // ---------------------------------------------------------------- the pan's gestures
  /** how many steps back the pan may take and still be wholly on the screen, above the Share and More pills */
  function maxBack() {
    const [hx, hy] = panHome()
    const pts: [number, number][] = [
      [-PAN.lip / 2 - 3, -3],
      [PAN.lip / 2 + 3, -3],
      [PAN.back / 2 + 4, PAN.depth + 6],
      [-PAN.back / 2 - 4, PAN.depth + 6],
      [0, PAN.depth + 9],
    ]
    for (let s = MAX_BACK; s > 0; s--) {
      const ox = hx - NX * s * STEP_BACK
      const oy = hy - NY * s * STEP_BACK
      const ok = pts.every(([b, a]) => {
        const x = ox + TX * b - NX * a
        const y = oy + TY * b - NY * a
        return x > 2 && x < room.RW - 2 && y < room.RH - 60
      })
      if (ok) return s
    }
    return 0
  }
  function stepBack() {
    if (slide) return
    if (back < maxBack()) {
      back++
      sound.scrape()
      hooks.onStepBack?.(back)
    } else if (back > 0) {
      sound.scrape()
      // home again over 300 ms, pushing whatever line there is ahead of its lip
      slide = { from: back, at: now }
      back = 0
      if (line && !line.carried) {
        const [hx, hy] = panHome()
        const { a, b } = panLocal(line.x, line.y)
        if (a < 2 && a > -(MAX_BACK * STEP_BACK + 12) && Math.abs(b) < PAN.lip / 2 + 10) {
          const t0 = now
          const from = { x: line.x, y: line.y }
          const to = { x: hx + NX * LINE_OFF + TX * b, y: hy + NY * LINE_OFF + TY * b }
          const l = line
          const move = () => {
            const t = Math.min(1, (performance.now() - t0) / 300)
            const s = t * t * (3 - 2 * t)
            l.x = from.x + (to.x - from.x) * s
            l.y = from.y + (to.y - from.y) * s
            if (t < 1) requestAnimationFrame(move)
          }
          move()
        }
      }
      window.setTimeout(() => (slide = null), 320)
    }
  }
  function dump() {
    // New Year's Day: the pan is not emptied (it stays in the corner till the fifth)
    if (opts.firstDay) return hooks.onDumpBlocked?.()
    const n = panLoad
    if (!n) return
    // it tips off the screen into the bin and comes back empty
    dumping = { at: now }
    sound.dump()
    window.setTimeout(() => {
      inPan = []
      panLoad = 0
      back = 0
      bakePanContents()
    }, 350)
    window.setTimeout(() => (dumping = null), 800)
    hooks.onDump?.(n)
  }

  // ---------------------------------------------------------------- drawing
  function draw(withBroom = true) {
    const g = fx.g
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, fx.c.width, fx.c.height)
    setT(g)
    if (done) {
      const t = REDUCED ? 0.5 : Math.min(1, (now - done.at) / 2600)
      if (REDUCED) g.globalAlpha = Math.sin(Math.min(1, (now - done.at) / 2600) * Math.PI)
      drawHighlight(g, room, t)
      g.globalAlpha = 1
    }
    // under the sofa: fading out in 200 ms
    for (let i = fading.length - 1; i >= 0; i--) {
      const p = fading[i]
      const t = (now - p.at) / 200
      if (t >= 1) {
        fading.splice(i, 1)
        continue
      }
      drawPiece(g, p, 1 - t)
    }
    setT(g)
    if (line) drawLine(g, line)
    // the pan
    let [px, py] = panPos()
    const k = ws()
    let ang = -Math.PI / 4
    if (dumping) {
      // off the screen into the bin, a tip, and back
      const t = Math.min(1, (now - dumping.at) / 800)
      const out = Math.sin(Math.PI * t)
      px -= NX * out * 260
      py -= NY * out * 260
      ang += out * 0.5
    }
    const c = Math.cos(ang)
    const s = Math.sin(ang)
    g.setTransform(k * c, k * s, -k * s, k * c, px * k, py * k)
    g.drawImage(panC, -pan.ox, -pan.oy, pan.spr.w, pan.spr.h)
    // the carried pieces
    for (const p of sw.carried) drawPiece(g, p)
    if (withBroom) drawBroom(g)
  }

  function drawBroom(g: CanvasRenderingContext2D) {
    const e = sw.edge
    const [cx, cy] = edgeCentre(e)
    const k = ws()
    const a = Math.atan2(e.dy, e.dx)
    const up = sw.lifted || !pressed
    const lifted = sw.lifted
    const sc = lifted ? 1 + 6 / BROOM.len : 1
    const c = Math.cos(a) * sc
    const s = Math.sin(a) * sc
    const b = broom
    const off = lifted ? 9 : 4
    const sh = lifted ? b.lifted : b.shadow
    const pad = (sh.w - b.spr.w) / 2
    g.setTransform(k * c, k * s, -k * s, k * c, (cx + off) * k, (cy + off) * k)
    g.drawImage(sh.c, -b.tipX + 3 - pad, -b.spr.h / 2 - pad, sh.w, sh.h)
    g.setTransform(k * c, k * s, -k * s, k * c, cx * k, cy * k)
    g.drawImage(b.spr.c, -b.tipX + 3, -b.spr.h / 2, b.spr.w, b.spr.h)
    void up
  }

  // ---------------------------------------------------------------- the loop
  let raf = 0
  const tick = (t: number) => {
    now = t
    const t0 = performance.now()
    flushDirty()
    draw()
    frameMs.push(performance.now() - t0)
    if (frameMs.length > 600) frameMs.splice(0, 300)
    raf = requestAnimationFrame(tick)
  }

  // ---------------------------------------------------------------- the finger
  let pressed = false
  let panTouch: { at: number; x: number; y: number; timer: number; moved: boolean } | null = null
  const toRoom = (e: PointerEvent) => [e.clientX / L.k, e.clientY / L.k] as const
  const onDown = (e: PointerEvent) => {
    if (SHOT) return
    const [x, y] = toRoom(e)
    fx.c.setPointerCapture(e.pointerId)
    sound.unlock()
    hooks.onFirst?.()
    const coin = pieces.find((q) => q.kind === 'coin' && q.state === 'rest' && Math.hypot(q.x - x, q.y - y) < 18)
    if (coin) {
      coinTouch = { x, y, p: coin }
      return
    }
    if (inPanArea(x, y, 6) && !sw.carried.length) {
      const timer = window.setTimeout(() => {
        if (panTouch && !panTouch.moved) {
          panTouch = null
          dump()
        }
      }, HOLD_MS)
      panTouch = { at: performance.now(), x, y, timer, moved: false }
      return
    }
    startBroom(x, y)
  }
  let coinTouch: { x: number; y: number; p: Piece } | null = null
  function startBroom(x: number, y: number) {
    pressed = true
    // the broom comes to the finger, lifted, without sweeping
    sw.place(x, y)
    sw.lifted = false
    lastMove = { t: performance.now(), x, y }
    aim = { x, y }
  }
  let aim: { x: number; y: number } | null = null
  const onMove = (e: PointerEvent) => {
    const [x, y] = toRoom(e)
    if (coinTouch) {
      if (Math.hypot(x - coinTouch.x, y - coinTouch.y) <= 10) return
      coinTouch = null
      startBroom(x, y)
      return
    }
    if (panTouch) {
      if (Math.hypot(x - panTouch.x, y - panTouch.y) > 10) {
        window.clearTimeout(panTouch.timer)
        panTouch = null
        startBroom(x, y)
      }
      return
    }
    if (!pressed) return
    if (aim) {
      // a new stroke: the first 6 px set which way the broom faces, so the first move is never "backwards"
      const d = Math.hypot(x - aim.x, y - aim.y)
      if (d < 6) return
      sw.edge.dx = (x - aim.x) / d
      sw.edge.dy = (y - aim.y) / d
      sw.place(aim.x, aim.y)
      aim = null
    }
    sweepTo(x, y)
    // the sound follows the broom's speed; backwards (lifted) it is silent at once
    const t = performance.now()
    const dt = Math.max(8, t - lastMove.t) / 1000
    const speed = Math.hypot(x - lastMove.x, y - lastMove.y) / dt
    lastMove = { t, x, y }
    if (sw.lifted) sound.stop()
    else sound.sweep(speed, sw.carried.length)
    window.clearTimeout(hush)
    hush = window.setTimeout(() => sound.stop(), 70)
  }
  let hush = 0
  const onUp = () => {
    sound.stop()
    if (coinTouch) {
      tapCoin(coinTouch.p)
      coinTouch = null
      return
    }
    if (panTouch) {
      window.clearTimeout(panTouch.timer)
      panTouch = null
      stepBack()
      return
    }
    if (!pressed) return
    pressed = false
    endStroke()
  }
  fx.c.addEventListener('pointerdown', onDown)
  fx.c.addEventListener('pointermove', onMove)
  fx.c.addEventListener('pointerup', onUp)
  fx.c.addEventListener('pointercancel', onUp)
  const onResize = () => resize()
  window.addEventListener('resize', onResize)

  // ---------------------------------------------------------------- the scripted stills (the real model, scripted strokes)
  /** a straight stroke from a to b; the broom is put down at a pointing along it */
  function scripted(ax: number, ay: number, bx: number, by: number, lift = true) {
    const d = Math.hypot(bx - ax, by - ay)
    sw.edge.dx = (bx - ax) / d
    sw.edge.dy = (by - ay) / d
    sw.place(ax, ay)
    pressed = true
    beginStroke()
    for (let s = 4; s <= d; s += 4) sweepTo(ax + ((bx - ax) * s) / d, ay + ((by - ay) * s) / d)
    sweepTo(bx, by)
    if (lift) {
      pressed = false
      endStroke()
    }
  }
  /** strokes that end with the edge at (tx, ty), from all round */
  function gather(tx: number, ty: number, from: [number, number][], short = 0) {
    for (const [ax, ay] of from) {
      const d = Math.hypot(tx - ax, ty - ay)
      const ux = (tx - ax) / d
      const uy = (ty - ay) / d
      // the edge stops `short` px before the point, so the pile it carries lands on it
      scripted(ax - ux * AHEAD, ay - uy * AHEAD, tx - ux * (AHEAD + short), ty - uy * (AHEAD + short))
    }
  }
  /** push whatever is near (x, y) into the pan, in a few strokes toward its lip */
  function intoPan() {
    const [px, py] = panPos()
    const lx = px + NX * 4
    const ly = py + NY * 4
    // one push along the lip's normal, ending just inside the pan
    for (const off of [0]) {
      const ax = lx + NX * 150 + TX * off
      const ay = ly + NY * 150 + TY * off
      const bx = lx - NX * 30 + TX * off * 0.3
      const by = ly - NY * 30 + TY * off * 0.3
      scripted(ax - NX * -AHEAD, ay - NY * -AHEAD, bx + NX * AHEAD, by + NY * AHEAD)
    }
  }
  /** move the broom lifted (backwards), as a player does after a push */
  function liftTo(x: number, y: number) {
    sw.place(x, y)
    sw.lifted = false
    pressed = false
  }
  function runShot() {
    const [px, py] = panHome()
    switch (SHOT) {
      case 'mid': {
        // one 300 px push up through the shells round the stool; the finger is still down
        scripted(168, 600, 168, 300, false)
        break
      }
      case 'pile': {
        // passes from all round the crescent by the stool into one heap, then shorter passes for the trails
        const tx = Number(Q.get('px')) || 170
        const ty = Number(Q.get('py')) || 440
        const short = Q.has('ps') ? Number(Q.get('ps')) : 14
        const from: [number, number][] = []
        for (const r of [180, 120, 80, 55, 40]) for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2 + r * 0.01
          from.push([tx + Math.cos(a) * r, ty + Math.sin(a) * r])
        }
        gather(tx, ty, from.filter(([x, y]) => x > 60 && x < 380 && y > 110 && y < 800 && Math.hypot(x - 255, y - 300) > 50), short)
        liftTo(110, 640)
        sw.edge.dx = SQ
        sw.edge.dy = -SQ
        break
      }
      case 'og':
      case 'card':
      case 'line':
      case 'line4': {
        // gather in front of the pan, then push it in
        const gx = px + NX * 70
        const gy = py + NY * 70
        // the corner in front of the pan swept clean, in passes from up and left
        const from: [number, number][] = []
        for (const r of [190, 130, 85]) for (const a of [-1.75, -1.45, -1.15, -0.85, -0.55, -0.25, 0.05, 0.35, 0.65].map((v) => v - Math.PI / 2 - 0.6)) from.push([gx + Math.cos(a) * r, gy + Math.sin(a) * r])
        gather(gx, gy, from.filter(([x, y]) => x > 60 && y > 110 && x < room.RW - 10 && y < room.RH - 20))
        intoPan()
        if (SHOT === 'line4') {
          for (let i = 0; i < 4; i++) {
            if (i < 3) stepBack()
            pushLineIn()
          }
        }
        // the broom is lifted back, away from the pan
        liftTo(px - 150, py - 10)
        sw.edge.dx = SQ
        sw.edge.dy = -SQ
        break
      }
      case 'sofa': {
        // strokes to the left: things go under the sofa; after 60, the sofa gives a sock back
        for (const y of [250, 330, 410, 490]) scripted(330, y, 60, y)
        // the last push stops with its pile half in the sofa's shadow
        scripted(330, 612, 124, 612, false)
        pressed = false
        endStroke()
        sofaReturn('sock', 120, 470)
        liftTo(230, 560)
        sw.edge.dx = -1
        sw.edge.dy = 0
        break
      }
      case 'clean': {
        // the room done: everything into the pan or under the sofa, the film gone
        for (const p of pieces) {
          if (p.state !== 'rest') continue
          grid.remove(p)
          if (Math.random() < 0.97) {
            p.state = 'pan'
            inPan.push(p)
            panLoad++
            visit.pan++
          } else {
            p.state = 'rest'
            grid.add(p)
          }
        }
        floor.g.setTransform(1, 0, 0, 1, 0, 0)
        floor.g.drawImage(clean, 0, 0)
        line = newLine(110, 1)
        drawRestAll()
        bakePanContents()
        done = { at: now - 1100 }
        break
      }
    }
    flushDirty()
  }
  /** a push that takes the line into the pan (scripted) */
  function pushLineIn() {
    if (!line) return
    // from 70 px out, along the lip's normal, to 15 px inside the lip
    const [px, py] = panPos()
    const { b } = panLocal(line.x, line.y)
    const ex = px + TX * b - NX * 15
    const ey = py + TY * b - NY * 15
    scripted(line.x + NX * (70 + AHEAD), line.y + NY * (70 + AHEAD), ex + NX * AHEAD, ey + NY * AHEAD)
  }
  function sofaReturn(item: 'sock' | 'coin', x: number, y: number) {
    if (item === 'sock' ? sockOut : coinOut) return
    if (item === 'sock') sockOut = true
    else coinOut = true
    const R = rng(item === 'sock' ? 5 : 6)
    const p = makePiece(item, x, y, R)
    p.rot = item === 'sock' ? -0.25 : 0
    p.v = 0
    p.id = pieces.length
    pieces.push(p)
    grid.add(p)
    stamp(p)
    hooks.onSofaReturn?.(item)
  }
  function itemAt(kind: 'sock' | 'coin'): readonly [number, number] | null {
    const p = pieces.find((q) => q.kind === kind && q.state === 'rest')
    return p ? [p.x * L.k, p.y * L.k] : null
  }
  /** the broom's edge has come within 30 px of the sofa: it may give things back */
  function nearSofa() {
    const e = sw.edge
    const [cx, cy] = edgeCentre(e)
    const lx = Math.min(cx - e.dy * HALF, cx + e.dy * HALF)
    if (lx > SOFA.x1 + 30 || cy < SOFA.y0 || cy > SOFA.y1) return
    const y = Math.max(SOFA.y0 + 30, Math.min(SOFA.y1 - 30, cy + (cy > (SOFA.y0 + SOFA.y1) / 2 ? -70 : 70)))
    if (gift) spill(gift)
    else if (!sockOut && visitUnder() > 60) sofaReturn('sock', SOFA.x1 + 32, y)
    else if (sockOut && !coinOut && visitUnder() > 120) sofaReturn('coin', SOFA.x1 + 22, y)
  }
  const visitUnder = () => visit.under
  /** the sender's pieces come out from under the sofa over 0.6 s */
  function spill(n: number) {
    gift = 0
    const R = rng(4242)
    const kinds: Kind[] = ['shell', 'shell', 'shell', 'shell', 'wrap', 'nut']
    const out: Piece[] = []
    for (let i = 0; i < n; i++) {
      const p = makePiece(kinds[i % kinds.length], SOFA.x1 + 4 + Math.pow(R(), 1.5) * 70, SOFA.y0 + 20 + R() * (SOFA.y1 - SOFA.y0 - 40), R)
      p.id = pieces.length
      pieces.push(p)
      out.push(p)
    }
    out.sort((a, b) => a.x - b.x)
    out.forEach((p, i) => {
      window.setTimeout(() => {
        grid.add(p)
        stamp(p)
      }, (i / out.length) * 600)
    })
    hooks.onGiftSpill?.(n)
  }
  /** a tap on the token: it flips */
  function tapCoin(p: Piece) {
    grid.remove(p)
    markDirty(p.x, p.y, RADIUS.coin + 2)
    p.v = p.v ? 0 : 1
    grid.add(p)
    flushDirty()
    stamp(p)
    sound.coin()
    hooks.onTapCoin?.()
  }

  resize()
  if (SHOT) {
    now = performance.now()
    runShot()
  }
  raf = requestAnimationFrame(tick)
  ;(window as unknown as { __sweep: unknown }).__sweep = {
    frameMs,
    coinAt: () => itemAt('coin'),
    sockAt: () => itemAt('sock'),
    /** a scripted stroke through the live model, for the frame-cost check */
    stroke(ax: number, ay: number, bx: number, by: number, lift = true) {
      scripted(ax, ay, bx, by, lift)
    },
    sweepTo,
    endStroke() {
      pressed = false
      endStroke()
    },
    place(x: number, y: number, dx: number, dy: number) {
      sw.edge.dx = dx
      sw.edge.dy = dy
      sw.place(x, y)
      pressed = true
      beginStroke()
    },
    carried: () => sw.carried.length,
    near: (x: number, y: number, r: number) => pieces.filter((p) => p.state === 'rest' && Math.hypot(p.x - x, p.y - y) < r).length,
    counts: () => ({ ...visit, panLoad, onFloor: onFloorCount(), pieces: pieces.length, linePushes, lineW: line?.w, line: line && [line.x, line.y, line.len, line.a], pan: panPos(), back }),
  }
  requestAnimationFrame(() => requestAnimationFrame(() => hooks.onReady()))

  return {
    counts: () => ({ pan: visit.pan, under: visit.under, rooms: visit.rooms }),
    panAt: () => [panPos()[0] * L.k, panPos()[1] * L.k] as const,
    lineAt: () => (line ? [line.x * L.k, line.y * L.k] : null),
    sockAt: () => itemAt('sock'),
    coinAt: () => itemAt('coin'),
    snapshot(focus: 'line' | 'room' = 'line') {
      flushDirty()
      // the picture is of the pan and its line: without the broom on top of them (the next frame puts it back)
      draw(false)
      const c = document.createElement('canvas')
      const [px, py] = panPos()
      const size = focus === 'line' ? 300 : Math.min(room.RW, room.RH)
      const cx = focus === 'line' ? Math.min(room.RW - size / 2, Math.max(size / 2, px - 50)) : room.RW / 2
      const cy = focus === 'line' ? Math.min(room.RH - size / 2, Math.max(size / 2, py - 40)) : room.RH / 2
      const k = ws()
      c.width = c.height = Math.round(size * k)
      const g = c.getContext('2d')!
      for (const l of [floor, rest, top, fx]) g.drawImage(l.c, (cx - size / 2) * k, (cy - size / 2) * k, size * k, size * k, 0, 0, c.width, c.height)
      return c
    },
    dispose() {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      for (const { c } of [floor, rest, top, fx]) c.remove()
    },
  }
}
