// Sweep Up / 扫一扫: the broom's model (spec section 3). No drawing here; game.ts draws it and the test reproduces the
// spec's stroke table with it. All numbers are CSS px at the 390 x 844 design size, the floor seen from straight above.
//
// The broom's working edge is a line 76 px long, centred AHEAD px in front of the finger and at right angles to the
// (smoothed) direction of travel. It only pushes forwards. A piece the edge meets is carried: it sits `lead` px ahead of
// the edge at its own position `lat` along it; `lat` spreads as the edge moves (exp(0.0011 ds)) and a piece past the
// end of the edge is left where it is. A carried piece slips under the edge once it has been carried its own slip
// distance (fixed by its own number, not drawn each frame). Nothing is ever deleted: it is carried, left, or goes into
// the pan or under the sofa.

export const HALF = 38
export const AHEAD = 46
export const CELL = 32
export const SPREAD = 0.0011
export const LEAD_MAX = 40
/** at most this many carried at once; past that the oldest are left behind as if they had slipped */
export const LIVE_MAX = 150
/** the direction of travel is smoothed over this much movement */
export const TURN_PX = 40

export const fract = (x: number) => x - Math.floor(x)
/** the spec's hash: h(i, s) = fract(sin(i * 127.1 + s * 311.7) * 43758.5453) */
export const h = (i: number, s: number) => fract(Math.sin(i * 127.1 + s * 311.7) * 43758.5453)

/** how far ahead of the edge a met piece sits; light pieces (wrappers in room 2) fly ahead: doubled */
export const leadFor = (u: number, carried: number, light = false) => Math.min(LEAD_MAX, (2 + u * (6 + 0.35 * carried)) * (light ? 2 : 1))
/** 2% per 100 px carried: a piece with slip number v slips once it has been carried this far */
export const slipDistance = (v: number) => (v <= 0 ? 0 : (100 * Math.log(1 - v)) / Math.log(0.98))
/** the chance that a piece has slipped after being carried d px */
export const slipChance = (d: number) => 1 - Math.pow(0.98, d / 100)

/** The line in front of the dustpan: its weight (opacity) after n pushes into the pan. 1, then 0.55, 0.30, 0.17,
 *  0.12, and 0.12 every time after. It never goes below 0.12. */
export const LINE_WEIGHTS = [1, 0.55, 0.3, 0.17, 0.12]
export const lineWeight = (pushes: number) => LINE_WEIGHTS[Math.min(LINE_WEIGHTS.length - 1, Math.max(0, pushes))]
/** the line's length after a push of n pieces into the pan */
export const lineLength = (n: number) => 110 * Math.min(1, n / 30)

/** The spec's check (section 3): a straight stroke of `len` px through an even field (12 pieces per 100 x 100 px over
 *  the 76 px strip), field s. Returns the counts of pieces met: kept in the pile, lost off the ends, left behind. */
export function tableStroke(len: number, s: number) {
  const n = Math.round(12 * ((2 * HALF) / 100) * (len / 100))
  let kept = 0
  let lost = 0
  let left = 0
  for (let i = 0; i < n; i++) {
    let lat = (h(i, s) - 0.5) * 2 * HALF
    const d = len * (1 - h(i, s + 9))
    if (h(i, s + 5) < slipChance(d)) {
      left++
      continue
    }
    lat *= Math.exp(SPREAD * d)
    if (Math.abs(lat) > HALF) lost++
    else kept++
  }
  return { kept, lost, left }
}

// ---- the live model ----

export type Kind = 'shell' | 'wrap' | 'nut' | 'peel' | 'seed' | 'sock' | 'coin'
export type State = 'rest' | 'carried' | 'pan' | 'under' | 'gone'

export interface Piece {
  id: number
  kind: Kind
  /** sprite variant */
  v: number
  x: number
  y: number
  rot: number
  /** the piece's own fixed number in 0 to 1 (its lead and its turn) */
  u: number
  /** its slip distance (px carried before it slips under the edge) */
  slip: number
  state: State
  /** carried: position along the edge from its centre, lead ahead of it, distance carried so far, when picked up */
  lat: number
  lead: number
  dist: number
  order: number
  /** the cell it is filed under in the grid while resting (-1 when not) */
  cell: number
  /** under the sofa: when it went (ms, for the 200 ms fade) */
  at: number
  /** how high it lies in a heap (0 on the floor; drawing only) */
  hgt?: number
}

/** the size of a piece's bounding circle (for redraw), by kind */
export const RADIUS: Record<Kind, number> = { shell: 7, wrap: 13, nut: 10, peel: 12, seed: 8, sock: 30, coin: 13 }

export interface Edge {
  /** finger */
  fx: number
  fy: number
  /** unit direction of travel (smoothed) */
  dx: number
  dy: number
}
export const edgeCentre = (e: Edge) => [e.fx + e.dx * AHEAD, e.fy + e.dy * AHEAD] as const

/** a grid of resting pieces in CELL px cells, for the per-frame query */
export class Grid {
  cols: number
  rows: number
  cells: Piece[][]
  w: number
  h: number
  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.cols = Math.ceil(w / CELL) + 2
    this.rows = Math.ceil(h / CELL) + 2
    this.cells = Array.from({ length: this.cols * this.rows }, () => [])
  }
  index(x: number, y: number) {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor(x / CELL) + 1))
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor(y / CELL) + 1))
    return r * this.cols + c
  }
  add(p: Piece) {
    p.cell = this.index(p.x, p.y)
    this.cells[p.cell].push(p)
  }
  remove(p: Piece) {
    if (p.cell < 0) return
    const a = this.cells[p.cell]
    const i = a.indexOf(p)
    if (i >= 0) {
      a[i] = a[a.length - 1]
      a.pop()
    }
    p.cell = -1
  }
  /** every resting piece whose centre is in a cell touching the box */
  query(x0: number, y0: number, x1: number, y1: number, out: Piece[]) {
    const c0 = Math.max(0, Math.floor(x0 / CELL) + 1)
    const c1 = Math.min(this.cols - 1, Math.floor(x1 / CELL) + 1)
    const r0 = Math.max(0, Math.floor(y0 / CELL) + 1)
    const r1 = Math.min(this.rows - 1, Math.floor(y1 / CELL) + 1)
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) for (const p of this.cells[r * this.cols + c]) out.push(p)
    return out
  }
}

/** What a step of the broom did, for the caller (drawing, sound, jokes). */
export interface StepResult {
  /** pieces picked up this step */
  met: Piece[]
  /** pieces left this step: off the ends, slipped, or past the live cap */
  lostEnds: Piece[]
  slipped: Piece[]
  /** pieces the room took this step (into the pan, under the sofa) */
  taken: Piece[]
  /** the distance the edge moved forwards (0 when lifted) */
  ds: number
  lifted: boolean
}

/** Obstacles and exits the sweeper needs to know: a test for "this point is in the pan" etc. Kept as callbacks so the
 *  model knows nothing about the room's drawing. */
export interface Room {
  /** a carried piece at (x, y) is taken by the room: 'pan', 'under' (the sofa), or null (still on the floor) */
  take?(p: Piece, x: number, y: number): 'pan' | 'under' | null
  /** a point inside a solid (the stool): returns the point moved out of it, or null */
  solid?(x: number, y: number): readonly [number, number] | null
}

/** The broom and what it carries. */
export class Sweeper {
  edge: Edge
  carried: Piece[] = []
  lifted = false
  private order = 0
  grid: Grid
  light: (p: Piece) => boolean
  constructor(grid: Grid, fx: number, fy: number, dx: number, dy: number, light: (p: Piece) => boolean = () => false) {
    this.grid = grid
    this.light = light
    this.edge = { fx, fy, dx, dy }
  }

  /** Put the broom down at the finger without sweeping (a touch-down, or a lifted move). */
  place(fx: number, fy: number) {
    this.edge.fx = fx
    this.edge.fy = fy
  }

  /** Leave everything it is carrying where it is (the finger lifted, or the broom was lifted). */
  drop(): Piece[] {
    const out = this.carried
    for (const p of out) {
      p.state = 'rest'
      this.grid.add(p)
    }
    this.carried = []
    return out
  }

  /** Move the finger to (x, y). Returns what happened. `room` takes pieces into the pan or under the sofa. */
  move(x: number, y: number, room: Room = {}): StepResult {
    const e = this.edge
    const mx = x - e.fx
    const my = y - e.fy
    const m = Math.hypot(mx, my)
    const res: StepResult = { met: [], lostEnds: [], slipped: [], taken: [], ds: 0, lifted: false }
    if (m < 1e-6) return res
    const proj = (mx * e.dx + my * e.dy) / m
    // backwards (or nearly): the broom is lifted, does not turn, and moves nothing
    if (proj < -0.35) {
      e.fx = x
      e.fy = y
      this.lifted = true
      res.lifted = true
      if (this.carried.length) res.slipped.push(...this.drop())
      return res
    }
    this.lifted = false
    // turn like a held thing: the direction follows the movement over the last TURN_PX px
    const k = Math.min(1, m / TURN_PX)
    let ndx = e.dx * (1 - k) + (mx / m) * k
    let ndy = e.dy * (1 - k) + (my / m) * k
    const nl = Math.hypot(ndx, ndy) || 1
    ndx /= nl
    ndy /= nl
    const [ox, oy] = edgeCentre(e)
    e.fx = x
    e.fy = y
    e.dx = ndx
    e.dy = ndy
    const [cx, cy] = edgeCentre(e)
    // the distance the edge moved forwards
    const ds = Math.max(0, (cx - ox) * ndx + (cy - oy) * ndy)
    res.ds = ds
    const px = -ndy
    const py = ndx

    // carried pieces: spread, turn, slip, and the ends
    const keep: Piece[] = []
    for (const p of this.carried) {
      p.dist += ds
      p.lat *= Math.exp(SPREAD * ds)
      p.rot += (p.u - 0.5) * 0.1 * ds
      if (p.dist >= p.slip) {
        // it slipped under the edge: it stays just behind where the edge is
        this.leave(p, cx - ndx * (2 + 3 * p.u) + px * p.lat, cy - ndy * (2 + 3 * p.u) + py * p.lat)
        res.slipped.push(p)
        continue
      }
      if (Math.abs(p.lat) > HALF) {
        this.leave(p, cx + ndx * p.lead + px * p.lat, cy + ndy * p.lead + py * p.lat)
        res.lostEnds.push(p)
        continue
      }
      keep.push(p)
    }
    this.carried = keep

    // the area the edge passed over this frame: met pieces are picked up
    if (ds > 0) {
      const r = HALF + 14
      const found = this.grid.query(Math.min(ox, cx) - r, Math.min(oy, cy) - r, Math.max(ox, cx) + r, Math.max(oy, cy) + r, [])
      for (const p of found) {
        const a = (p.x - cx) * ndx + (p.y - cy) * ndy
        const lat = (p.x - cx) * px + (p.y - cy) * py
        if (Math.abs(lat) > HALF) continue
        // between the old edge and the new one (a little slack for the turn)
        if (a > 1 || a < -ds - 2) continue
        this.grid.remove(p)
        p.state = 'carried'
        p.lat = lat
        p.dist = 0
        p.order = this.order++
        p.lead = leadFor(p.u, this.carried.length, this.light(p))
        this.carried.push(p)
        res.met.push(p)
      }
      // the lead grows with the pile: the pile in front of the broom gets deeper
      const n = this.carried.length
      for (const p of this.carried) p.lead = Math.max(p.lead, leadFor(p.u, n, this.light(p)))
    }

    // past the live cap: the oldest are left behind
    if (this.carried.length > LIVE_MAX) {
      this.carried.sort((a, b) => a.order - b.order)
      while (this.carried.length > LIVE_MAX) {
        const p = this.carried.shift()!
        this.leave(p, cx - ndx * 3 + px * p.lat, cy - ndy * 3 + py * p.lat)
        res.slipped.push(p)
      }
    }

    // place the carried ones; the room may take them (pan, sofa) or stop them (the stool)
    const still: Piece[] = []
    for (const p of this.carried) {
      let x1 = cx + ndx * p.lead + px * p.lat
      let y1 = cy + ndy * p.lead + py * p.lat
      const took = room.take?.(p, x1, y1) ?? null
      if (took) {
        p.x = x1
        p.y = y1
        p.state = took
        res.taken.push(p)
        continue
      }
      const out = room.solid?.(x1, y1)
      if (out) {
        ;[x1, y1] = out
        this.leave(p, x1, y1)
        res.slipped.push(p)
        continue
      }
      p.x = x1
      p.y = y1
      still.push(p)
    }
    this.carried = still
    return res
  }

  private leave(p: Piece, x: number, y: number) {
    p.x = x
    p.y = y
    p.state = 'rest'
    this.grid.add(p)
  }
}

/** a seeded generator (mulberry32) */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
