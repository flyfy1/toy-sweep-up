// node --test test/  (Node 23+ strips the types). Reproduces the stroke table in the spec (section 3) and the line's
// weights, first with the spec's own generator, then with the live Sweeper on its own even fields.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Grid, HALF, type Piece, Sweeper, lineLength, lineWeight, rng, slipDistance, tableStroke } from '../src/model.ts'

// [stroke length, kept %, lost off the ends %, left behind %]
const TABLE: [number, number, number, number][] = [
  [80, 95, 4, 1],
  [150, 93, 5, 2],
  [250, 88, 9, 3],
  [400, 79, 17, 4],
  [600, 71, 24, 5],
]

for (const [len, kept, lost, left] of TABLE) {
  test(`spec generator: a ${len} px stroke`, () => {
    let k = 0
    let l = 0
    let b = 0
    for (let s = 1; s <= 20; s++) {
      const r = tableStroke(len, s)
      k += r.kept
      l += r.lost
      b += r.left
    }
    const n = k + l + b
    assert.deepEqual([Math.round((100 * k) / n), Math.round((100 * l) / n), Math.round((100 * b) / n)], [kept, lost, left])
  })
}

/** the live model: a straight stroke up the screen through an even field of the same density */
function liveStroke(len: number, seed: number) {
  const R = rng(seed)
  const W = 400
  const H = len + 400
  const grid = new Grid(W, H)
  const x0 = 200
  const yStart = H - 100
  // the edge starts at yStart - 46 and ends len px further up
  const yEdge0 = yStart - 46
  const field: Piece[] = []
  const n = Math.round(12 * ((2 * HALF) / 100) * (len / 100))
  for (let i = 0; i < n; i++) {
    const p: Piece = {
      id: i,
      kind: 'shell',
      v: 0,
      x: x0 + (R() - 0.5) * 2 * HALF,
      y: yEdge0 - R() * len,
      rot: 0,
      u: R(),
      slip: slipDistance(R()),
      state: 'rest',
      lat: 0,
      lead: 0,
      dist: 0,
      order: 0,
      cell: -1,
      at: 0,
    }
    field.push(p)
    grid.add(p)
  }
  const sw = new Sweeper(grid, x0, yStart, 0, -1)
  const lostSet = new Set<Piece>()
  const leftSet = new Set<Piece>()
  for (let d = 4; d <= len; d += 4) {
    const r = sw.move(x0, yStart - d)
    for (const p of r.lostEnds) lostSet.add(p)
    for (const p of r.slipped) leftSet.add(p)
  }
  return { kept: sw.carried.length, lost: lostSet.size, left: leftSet.size, n }
}

for (const [len, kept, lost, left] of TABLE) {
  test(`live sweeper: a ${len} px stroke on its own fields`, () => {
    let k = 0
    let l = 0
    let b = 0
    for (let s = 1; s <= 20; s++) {
      const r = liveStroke(len, s * 7919)
      k += r.kept
      l += r.lost
      b += r.left
    }
    const n = k + l + b
    const tol = len === 80 ? 5 : 3
    const got = [(100 * k) / n, (100 * l) / n, (100 * b) / n]
    const want = [kept, lost, left]
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(got[i] - want[i]) <= tol, `${len} px: got ${got.map((v) => v.toFixed(1))}, want ${want}`)
  })
}

test('the line: 1, 0.55, 0.30, 0.17, 0.12 and never below', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9, 40].map(lineWeight), [1, 0.55, 0.3, 0.17, 0.12, 0.12, 0.12, 0.12])
  assert.equal(lineLength(15), 55)
  assert.equal(lineLength(30), 110)
  assert.equal(lineLength(300), 110)
})

test('pieces are moved, never deleted', () => {
  const R = rng(3)
  const grid = new Grid(400, 900)
  const all: Piece[] = []
  for (let i = 0; i < 300; i++) {
    const p: Piece = { id: i, kind: 'shell', v: 0, x: 60 + R() * 280, y: 100 + R() * 700, rot: 0, u: R(), slip: slipDistance(R()), state: 'rest', lat: 0, lead: 0, dist: 0, order: 0, cell: -1, at: 0 }
    all.push(p)
    grid.add(p)
  }
  const sw = new Sweeper(grid, 200, 850, 0, -1)
  for (let d = 0; d < 600; d += 5) sw.move(200 + 40 * Math.sin(d / 80), 850 - d)
  sw.drop()
  const rest = grid.cells.reduce((a, c) => a + c.length, 0)
  assert.equal(rest, 300)
})
