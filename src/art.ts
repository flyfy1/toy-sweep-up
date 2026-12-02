// Sweep Up: the baked sprites (spec section 4). Everything is matt: straw, seed shells, waxed paper, peanut pods, peel,
// chipped green enamel. Each bake takes S, device px per design unit, and returns a canvas drawn centred on the piece.
// Light comes from a window off the top left.
import { rng } from './model'

export interface Spr {
  c: HTMLCanvasElement
  /** the sprite's size in design units (the canvas is this times S) */
  w: number
  h: number
}

const mk = (w: number, h: number, S: number) => {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.ceil(w * S))
  c.height = Math.max(1, Math.ceil(h * S))
  const g = c.getContext('2d')!
  g.scale(S, S)
  return { c, g }
}

const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h},${s}%,${l}%,${a})`

// ---------------------------------------------------------------- seed shells

/** the outline of a half sunflower-seed shell, 11 x 5, pointed at +x, broad and rounded at -x */
function shellPath(g: CanvasRenderingContext2D, L: number, W: number, bend: number) {
  const hl = L / 2
  const hw = W / 2
  g.beginPath()
  g.moveTo(hl, bend * 0.6)
  g.bezierCurveTo(hl * 0.35, -hw * 1.05 + bend, -hl * 0.75, -hw * 1.1 + bend * 0.3, -hl, -hw * 0.15)
  g.quadraticCurveTo(-hl * 1.07, hw * 0.25, -hl * 0.85, hw * 0.75)
  g.bezierCurveTo(-hl * 0.5, hw * 1.12 + bend * 0.3, hl * 0.35, hw * 0.95 + bend, hl, bend * 0.6)
  g.closePath()
}

/** eight shell sprites: 0-3 show the outside (black, cream stripes), 4-7 the inside (cream, a hollow) */
export function bakeShells(S: number): Spr[] {
  const out: Spr[] = []
  const R = rng(41)
  for (let i = 0; i < 8; i++) {
    const L = 10.5 + R() * 1.6
    const W = 4.6 + R() * 0.9
    const bend = (R() - 0.5) * 1.2
    const pad = 2
    const { c, g } = mk(L + pad * 2, W + pad * 2, S)
    g.translate((L + pad * 2) / 2, (W + pad * 2) / 2)
    const inside = i >= 4
    shellPath(g, L, W, bend)
    if (!inside) {
      g.fillStyle = '#2B2A28'
      g.fill()
      g.save()
      g.clip()
      // a little round to it: lighter on the top-left flank
      const lg = g.createLinearGradient(0, -W / 2, 0, W / 2)
      lg.addColorStop(0, 'rgba(255,250,235,0.16)')
      lg.addColorStop(0.5, 'rgba(255,250,235,0)')
      lg.addColorStop(1, 'rgba(0,0,0,0.25)')
      g.fillStyle = lg
      g.fillRect(-L, -W, 2 * L, 2 * W)
      // two or three cream stripes along the length, following the shape
      const n = i % 2 ? 3 : 2
      for (let k = 0; k < n; k++) {
        const off = n === 3 ? (k - 1) * W * 0.3 : (k - 0.5) * W * 0.42
        g.beginPath()
        g.moveTo(-L * 0.46, off * 0.75 + bend * 0.15)
        g.quadraticCurveTo(0, off * 1.05 + bend * 0.6, L * 0.44, off * 0.25 + bend * 0.6)
        g.strokeStyle = 'rgba(233,226,208,0.78)'
        g.lineWidth = 0.32 + R() * 0.16
        g.stroke()
      }
      // a fine grey wash between the stripes (the husk's real stripes are blurred)
      g.beginPath()
      g.moveTo(-L * 0.4, bend * 0.2)
      g.quadraticCurveTo(0, bend * 0.6, L * 0.4, bend * 0.6)
      g.strokeStyle = 'rgba(150,146,138,0.35)'
      g.lineWidth = 0.4
      g.stroke()
      g.restore()
      // a cream sliver of the split edge on one side (only some: a husk split lengthways)
      if (i % 2 === 0) {
        g.beginPath()
        g.moveTo(-L * 0.42, W * 0.36)
        g.quadraticCurveTo(0, W * 0.6 + bend * 0.5, L * 0.42, bend * 0.6 + W * 0.08)
        g.strokeStyle = 'rgba(214,204,182,0.6)'
        g.lineWidth = 0.4
        g.stroke()
      }
    } else {
      // the inside: cream, a hollow down the middle, the shell's wall as a darker rim
      g.fillStyle = '#EDE4CC'
      g.fill()
      g.save()
      g.clip()
      const lg = g.createLinearGradient(0, -W / 2, 0, W / 2)
      lg.addColorStop(0, 'rgba(120,105,80,0.28)')
      lg.addColorStop(0.45, 'rgba(255,255,255,0.1)')
      lg.addColorStop(1, 'rgba(120,105,80,0.1)')
      g.fillStyle = lg
      g.fillRect(-L, -W, 2 * L, 2 * W)
      // the hollow
      g.beginPath()
      g.moveTo(-L * 0.4, bend * 0.15 + 0.2)
      g.quadraticCurveTo(0, bend * 0.55 + 0.2, L * 0.42, bend * 0.6)
      g.strokeStyle = 'rgba(150,132,100,0.75)'
      g.lineWidth = 0.6
      g.stroke()
      g.restore()
      // the black outside showing along the rim
      shellPath(g, L, W, bend)
      g.strokeStyle = i % 2 ? 'rgba(43,42,40,0.95)' : 'rgba(70,64,56,0.85)'
      g.lineWidth = 0.7
      g.stroke()
    }
    out.push({ c, w: L + pad * 2, h: W + pad * 2 })
  }
  return out
}

/** whole seeds (room 4): plump, striped, with a soft sheen of the shell */
export function bakeSeeds(S: number): Spr[] {
  const out: Spr[] = []
  const R = rng(77)
  for (let i = 0; i < 4; i++) {
    const L = 12 + R() * 1.5
    const W = 6.2 + R() * 0.6
    const pad = 2
    const { c, g } = mk(L + pad * 2, W + pad * 2, S)
    g.translate((L + pad * 2) / 2, (W + pad * 2) / 2)
    shellPath(g, L, W, 0)
    g.fillStyle = '#262523'
    g.fill()
    g.save()
    g.clip()
    const rg = g.createRadialGradient(-L * 0.15, -W * 0.3, 0.5, 0, 0, L * 0.6)
    rg.addColorStop(0, 'rgba(255,255,255,0.22)')
    rg.addColorStop(1, 'rgba(0,0,0,0.25)')
    g.fillStyle = rg
    g.fillRect(-L, -W, 2 * L, 2 * W)
    for (const off of [-0.3, 0, 0.3]) {
      g.beginPath()
      g.moveTo(-L * 0.47, off * W * 0.8)
      g.quadraticCurveTo(0, off * W * 1.15, L * 0.45, off * W * 0.2)
      g.strokeStyle = 'rgba(233,226,208,0.9)'
      g.lineWidth = off === 0 ? 0.5 : 0.75
      g.stroke()
    }
    g.restore()
    out.push({ c, w: L + pad * 2, h: W + pad * 2 })
  }
  return out
}

// ---------------------------------------------------------------- wrappers, peanut shells, peel

/** waxed-paper sweet wrappers, flattened, twisted at both ends: white with a red or a blue band. No writing. */
export function bakeWrappers(S: number): Spr[] {
  const out: Spr[] = []
  const R = rng(5)
  for (let i = 0; i < 4; i++) {
    const w = 22
    const hh = 12
    const pad = 2
    const { c, g } = mk(w + pad * 2, hh + pad * 2, S)
    g.translate((w + pad * 2) / 2, (hh + pad * 2) / 2)
    const band = i % 2 ? '#C23A2E' : '#2F5E9E'
    // the body: a soft pillow, flattened
    const bw = 6 + R() * 1.5
    const bh = 4.2 + R() * 0.6
    // the twisted ends: crumpled fans
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(s * bw * 0.9, -1)
      const tip = s * (10.5 - R() * 1.5)
      g.lineTo(tip, -5 - R() * 1)
      g.lineTo(tip + s * 0.6, -1.5)
      g.lineTo(tip - s * 0.2, 1.2)
      g.lineTo(tip + s * 0.3, 4.5 + R())
      g.lineTo(s * bw * 0.9, 1)
      g.closePath()
      g.fillStyle = '#F2EFE8'
      g.fill()
      // crinkles
      g.strokeStyle = 'rgba(120,115,105,0.35)'
      g.lineWidth = 0.35
      for (let k = 0; k < 4; k++) {
        g.beginPath()
        g.moveTo(s * bw * 0.95, (k - 1.5) * 0.6)
        g.lineTo(tip * (0.8 + R() * 0.2), (k - 1.5) * 2.4 + (R() - 0.5))
        g.stroke()
      }
      // the twist itself
      g.fillStyle = 'rgba(140,132,120,0.6)'
      g.fillRect(s > 0 ? bw * 0.8 : -bw * 0.8 - 1.4, -1.3, 1.4, 2.6)
    }
    g.beginPath()
    g.ellipse(0, 0, bw, bh, 0, 0, Math.PI * 2)
    g.fillStyle = '#F6F4EF'
    g.fill()
    g.save()
    g.clip()
    g.fillStyle = band
    g.fillRect(-bw, -1.6, 2 * bw, 3.2)
    g.fillStyle = 'rgba(255,255,255,0.75)'
    g.fillRect(-bw, -2.3, 2 * bw, 0.45)
    g.fillRect(-bw, 1.85, 2 * bw, 0.45)
    // creases where it was flattened
    g.strokeStyle = 'rgba(90,85,75,0.28)'
    g.lineWidth = 0.4
    for (let k = 0; k < 3; k++) {
      g.beginPath()
      g.moveTo(-bw + R() * 3, -bh)
      g.lineTo(-bw + 3 + R() * 8, bh)
      g.stroke()
    }
    const sh = g.createLinearGradient(0, -bh, 0, bh)
    sh.addColorStop(0, 'rgba(255,255,255,0.12)')
    sh.addColorStop(1, 'rgba(60,50,40,0.18)')
    g.fillStyle = sh
    g.fillRect(-bw, -bh, 2 * bw, 2 * bh)
    g.restore()
    out.push({ c, w: w + pad * 2, h: hh + pad * 2 })
  }
  return out
}

/** half peanut pods, 16 x 9: tan with a net of dimples outside; inside paler and smooth */
export function bakeNuts(S: number): Spr[] {
  const out: Spr[] = []
  const R = rng(9)
  for (let i = 0; i < 4; i++) {
    const L = 15 + R() * 2
    const W = 8.5 + R()
    const pad = 2
    const { c, g } = mk(L + pad * 2, W + pad * 2, S)
    g.translate((L + pad * 2) / 2, (W + pad * 2) / 2)
    // two lobes and a waist
    const lobe = (cx: number, r: number) => g.ellipse(cx, 0, r * 1.05, r, 0, 0, Math.PI * 2)
    g.beginPath()
    lobe(-L * 0.24, W * 0.5)
    g.moveTo(L * 0.5, 0)
    lobe(L * 0.24, W * 0.46)
    const inside = i >= 2
    g.fillStyle = inside ? '#DDBF8E' : '#C8A26B'
    g.fill()
    g.save()
    g.clip()
    if (!inside) {
      // the net: dimples and ridges
      for (let k = 0; k < 26; k++) {
        const x = (R() - 0.5) * L
        const y = (R() - 0.5) * W
        g.fillStyle = 'rgba(120,85,45,0.45)'
        g.beginPath()
        g.ellipse(x, y, 0.9 + R() * 0.5, 0.6 + R() * 0.3, R() * 3, 0, Math.PI * 2)
        g.fill()
      }
      g.strokeStyle = 'rgba(235,205,150,0.5)'
      g.lineWidth = 0.35
      for (let k = 0; k < 6; k++) {
        g.beginPath()
        g.moveTo(-L / 2, (k - 2.5) * 1.6)
        g.quadraticCurveTo(0, (k - 2.5) * 1.6 + (R() - 0.5) * 2, L / 2, (k - 2.5) * 1.6)
        g.stroke()
      }
    } else {
      // smooth, paler, a hollow where the nut lay and the thin wall
      g.fillStyle = 'rgba(245,225,190,0.7)'
      g.beginPath()
      g.ellipse(-L * 0.24, 0, W * 0.33, W * 0.3, 0, 0, Math.PI * 2)
      g.ellipse(L * 0.24, 0, W * 0.3, W * 0.28, 0, 0, Math.PI * 2)
      g.fill()
    }
    const sh = g.createLinearGradient(0, -W / 2, 0, W / 2)
    sh.addColorStop(0, 'rgba(255,240,210,0.2)')
    sh.addColorStop(1, 'rgba(80,50,20,0.3)')
    g.fillStyle = sh
    g.fillRect(-L, -W, 2 * L, 2 * W)
    g.restore()
    if (inside) {
      g.beginPath()
      lobe(-L * 0.24, W * 0.5)
      g.moveTo(L * 0.5, 0)
      lobe(L * 0.24, W * 0.46)
      g.strokeStyle = 'rgba(160,120,70,0.9)'
      g.lineWidth = 0.7
      g.stroke()
    }
    out.push({ c, w: L + pad * 2, h: W + pad * 2 })
  }
  return out
}

/** pieces of mandarin peel, 14 to 20 px, curled: orange outside, white pith showing on the curl */
export function bakePeel(S: number): Spr[] {
  const out: Spr[] = []
  const R = rng(13)
  for (let i = 0; i < 4; i++) {
    const L = 14 + R() * 6
    const W = L * (0.55 + R() * 0.2)
    const pad = 2
    const { c, g } = mk(L + pad * 2, W + pad * 2, S)
    g.translate((L + pad * 2) / 2, (W + pad * 2) / 2)
    const pts: [number, number][] = []
    const n = 9
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2
      const r = 0.75 + R() * 0.3
      pts.push([(Math.cos(a) * L * r) / 2, (Math.sin(a) * W * r) / 2])
    }
    const path = () => {
      g.beginPath()
      for (let k = 0; k <= n; k++) {
        const [x, y] = pts[k % n]
        const [x2, y2] = pts[(k + 1) % n]
        if (k === 0) g.moveTo((x + x2) / 2, (y + y2) / 2)
        else g.quadraticCurveTo(x, y, (x + x2) / 2, (y + y2) / 2)
      }
      g.closePath()
    }
    path()
    const showPith = i % 2 === 1
    g.fillStyle = showPith ? '#F4EBD8' : '#F28C1B'
    g.fill()
    g.save()
    g.clip()
    if (showPith) {
      // pith up: white with the fibres, the orange rind as a thin edge on the curl
      g.strokeStyle = 'rgba(215,200,170,0.7)'
      g.lineWidth = 0.4
      for (let k = 0; k < 5; k++) {
        g.beginPath()
        g.moveTo(-L / 2, (R() - 0.5) * W)
        g.quadraticCurveTo(0, (R() - 0.5) * W, L / 2, (R() - 0.5) * W)
        g.stroke()
      }
      g.fillStyle = '#F28C1B'
      g.beginPath()
      g.ellipse(L * 0.05, -W * 0.48, L * 0.5, W * 0.16, 0.05, 0, Math.PI * 2)
      g.fill()
    } else {
      // rind up: pores, and the pith showing where it curls over
      for (let k = 0; k < 30; k++) {
        g.fillStyle = 'rgba(190,90,10,0.5)'
        g.fillRect((R() - 0.5) * L, (R() - 0.5) * W, 0.5, 0.5)
      }
      g.fillStyle = '#F4EBD8'
      g.beginPath()
      g.ellipse(-L * 0.1, W * 0.45, L * 0.42, W * 0.2, -0.1, 0, Math.PI * 2)
      g.fill()
    }
    const sh = g.createLinearGradient(-L / 2, -W / 2, L / 2, W / 2)
    sh.addColorStop(0, 'rgba(255,255,255,0.12)')
    sh.addColorStop(1, 'rgba(90,40,0,0.25)')
    g.fillStyle = sh
    g.fillRect(-L, -W, 2 * L, 2 * W)
    g.restore()
    out.push({ c, w: L + pad * 2, h: W + pad * 2 })
  }
  return out
}

/** a grey sock with a ribbed cuff and a ball of dust on it (spec section 5); void keeps the other one */
export function bakeSock(S: number): Spr {
  const w = 58
  const hh = 44
  const { c, g } = mk(w, hh, S)
  g.translate(w / 2, hh / 2 - 6)
  // a sock lying flat: the leg along the top, the heel's bend, the foot down and to the right, a round toe
  const outline = () => {
    g.beginPath()
    g.moveTo(-26, -9)
    g.lineTo(6, -9)
    g.quadraticCurveTo(16, -9, 20, 0)
    g.lineTo(26, 13)
    g.quadraticCurveTo(29, 21, 22, 23)
    g.quadraticCurveTo(15, 25, 12, 18)
    g.lineTo(6, 7)
    g.quadraticCurveTo(3, 4, -2, 4)
    g.lineTo(-26, 4)
    g.closePath()
  }
  outline()
  g.fillStyle = '#A9AAA6'
  g.fill()
  g.save()
  g.clip()
  // knit: fine rows across the leg, along the foot
  g.strokeStyle = 'rgba(70,72,70,0.22)'
  g.lineWidth = 0.5
  for (let x = -26; x < 10; x += 1.5) {
    g.beginPath()
    g.moveTo(x, -10)
    g.lineTo(x, 5)
    g.stroke()
  }
  for (let t = 0; t < 1; t += 0.07) {
    g.beginPath()
    g.moveTo(8 + t * 14, 2 + t * 18 - 6)
    g.lineTo(18 + t * 14, -4 + t * 18)
    g.stroke()
  }
  // the cuff: ribbed, with two navy stripes
  g.fillStyle = '#B9BAB6'
  g.fillRect(-27, -10, 10, 16)
  g.strokeStyle = 'rgba(80,80,78,0.45)'
  for (let x = -26; x < -17; x += 1.3) {
    g.beginPath()
    g.moveTo(x, -10)
    g.lineTo(x, 5)
    g.stroke()
  }
  g.fillStyle = '#2F3F63'
  g.fillRect(-15, -10, 2.2, 16)
  g.fillRect(-11, -10, 2.2, 16)
  // heel and toe, darker, worn
  g.fillStyle = '#6F706C'
  g.beginPath()
  g.ellipse(16, -2, 6, 5, 0.9, 0, Math.PI * 2)
  g.fill()
  g.beginPath()
  g.ellipse(21, 20, 7, 5, 0.5, 0, Math.PI * 2)
  g.fill()
  const sh = g.createLinearGradient(0, -10, 10, 25)
  sh.addColorStop(0, 'rgba(255,255,255,0.15)')
  sh.addColorStop(1, 'rgba(0,0,0,0.25)')
  g.fillStyle = sh
  g.fillRect(-28, -12, 60, 40)
  g.restore()
  outline()
  g.strokeStyle = 'rgba(60,60,58,0.55)'
  g.lineWidth = 0.6
  g.stroke()
  // the dust ball
  const R = rng(3)
  g.strokeStyle = 'rgba(150,145,135,0.8)'
  g.lineWidth = 0.4
  for (let k = 0; k < 60; k++) {
    const a = R() * 6.28
    const r = R() * 5
    g.beginPath()
    g.moveTo(-6 + Math.cos(a) * r, 8 + Math.sin(a) * r)
    g.lineTo(-6 + Math.cos(a) * r + (R() - 0.5) * 5, 8 + Math.sin(a) * r + (R() - 0.5) * 5)
    g.stroke()
  }
  return { c, w, h: hh }
}

/** an arcade token: plain brass with a star, no value, no writing */
export function bakeCoin(S: number, back = false): Spr {
  const d = 22
  const { c, g } = mk(d + 4, d + 4, S)
  g.translate((d + 4) / 2, (d + 4) / 2)
  const r = d / 2
  const rg = g.createRadialGradient(-3, -4, 1, 0, 0, r)
  rg.addColorStop(0, '#E3C77E')
  rg.addColorStop(0.7, '#B8934A')
  rg.addColorStop(1, '#8A6A30')
  g.fillStyle = rg
  g.beginPath()
  g.arc(0, 0, r, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = 'rgba(90,65,25,0.7)'
  g.lineWidth = 0.8
  g.beginPath()
  g.arc(0, 0, r - 2, 0, Math.PI * 2)
  g.stroke()
  if (back) {
    // the reverse: plain, two rings and a milled dot
    for (const rr of [5.5, 2.5]) {
      g.beginPath()
      g.arc(0, 0, rr, 0, Math.PI * 2)
      g.stroke()
    }
    return { c, w: d + 4, h: d + 4 }
  }
  g.beginPath()
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5
    const rr = k % 2 ? 2.6 : 6
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  g.closePath()
  g.fillStyle = 'rgba(120,90,35,0.8)'
  g.fill()
  return { c, w: d + 4, h: d + 4 }
}

/** a dark silhouette of a sprite, for its 1 px shadow */
export function silhouette(s: Spr, alpha: number): Spr {
  const c = document.createElement('canvas')
  c.width = s.c.width
  c.height = s.c.height
  const g = c.getContext('2d')!
  g.drawImage(s.c, 0, 0)
  g.globalCompositeOperation = 'source-in'
  g.fillStyle = `rgba(30,28,22,${alpha})`
  g.fillRect(0, 0, c.width, c.height)
  return { c, w: s.w, h: s.h }
}

// ---------------------------------------------------------------- the broom

/** The broom's length from its tips back to the end of the handle stub, and where the tips are (design units). The
 *  sprite points at +x; the tips are at x = BROOM.tips from the canvas's left edge. */
export const BROOM = { len: 150, stub: 30, neck: 30, tipW: 90, pad: 8 }

/** A sorghum hand broom (高粱笤帚) seen from above: about 70 separate stalks fanning from a bound neck, four rows of
 *  red and black stitches where it is sewn flat, splayed uneven tips grey from use, three or four broken short. */
export function bakeBroom(S: number): { spr: Spr; shadow: Spr; lifted: Spr; tipX: number } {
  const { len, stub, neck, tipW, pad } = BROOM
  const W = stub + len + pad * 2
  const H = tipW + 16 + pad * 2
  const x0 = pad + stub // the neck
  const cy = H / 2
  const R = rng(2027)
  const { c, g } = mk(W, H, S)
  // half-width of the fan at distance t (0 neck .. 1 tips)
  const half = (t: number) => neck / 2 + (tipW / 2 - neck / 2) * Math.pow(t, 0.85)

  // the body underneath: darker straw so the gaps between the stalks have depth
  g.beginPath()
  g.moveTo(x0, cy - half(0))
  for (let t = 0; t <= 1.0001; t += 0.05) g.lineTo(x0 + t * (len - 6), cy - half(t) * 0.94)
  for (let t = 1; t >= -0.0001; t -= 0.05) g.lineTo(x0 + t * (len - 6), cy + half(t) * 0.94)
  g.closePath()
  g.fillStyle = '#7E6534'
  g.fill()

  // the stalks
  const N = 72
  type Stalk = { a: number; b: number; end: number; l: number; w: number; bent: number; cross: number }
  const stalks: Stalk[] = []
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) / N - 0.5 // -0.5..0.5 across
    const cross = R() < 0.1 ? (R() - 0.5) * 0.22 : 0
    stalks.push({
      a: s * 0.92 + (R() - 0.5) * 0.02,
      b: s + (R() - 0.5) * 0.03 + cross,
      end: 1 - R() * (8 / len) - (R() < 0.12 ? R() * 0.04 : 0),
      l: (R() - 0.5) * 20, // +-10% lightness
      w: 0.9 + R() * 0.7,
      bent: 0,
      cross,
    })
  }
  // three or four broken short or bent
  for (const k of [9, 30, 47, 63]) {
    stalks[k].end = 0.8 + R() * 0.08
    stalks[k].bent = (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.5)
  }
  // draw from back to front: a shuffled order so neighbours overlap unevenly
  const order = stalks.map((_, i) => i).sort(() => R() - 0.5)
  for (const i of order) {
    const st = stalks[i]
    const pts: [number, number][] = []
    const steps = 14
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * st.end
      const s = st.a + (st.b - st.a) * t
      let y = cy + s * 2 * half(t)
      let x = x0 + t * len
      // a slight bow, and a kink in the bent ones
      y += Math.sin(t * Math.PI) * st.l * 0.05
      if (st.bent && t > st.end - 0.12) {
        const kt = (t - (st.end - 0.12)) / 0.12
        y += st.bent * kt * 7
        x -= kt * 2
      }
      pts.push([x, y])
    }
    // a tapering line: drawn as segments with falling width; the tip end greyer from use
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const [ax, ay] = pts[k]
      const [bx, by] = pts[k + 1]
      const w = st.w * (1.25 - 0.85 * t)
      const tipT = Math.max(0, (t * st.end - 0.8) / 0.2)
      const L = 58 + st.l * 0.5
      // #C9A45C straw -> #8A7448 worn tips
      const h = 39 + (43 - 39) * tipT
      const sat = 50 - 18 * tipT
      const li = L - (L - 41) * tipT
      g.strokeStyle = hsl(h, sat, li)
      g.lineWidth = w
      g.lineCap = 'round'
      g.beginPath()
      g.moveTo(ax, ay)
      g.lineTo(bx, by)
      g.stroke()
    }
    // the stalk's own lit edge (top-left light)
    g.strokeStyle = 'rgba(255,240,200,0.22)'
    g.lineWidth = 0.35
    g.beginPath()
    for (let k = 0; k <= Math.floor(steps * 0.8); k++) {
      const [x, y] = pts[k]
      if (k === 0) g.moveTo(x, y - st.w * 0.35)
      else g.lineTo(x, y - st.w * 0.35)
    }
    g.stroke()
    // the very tips: fine split ends (sorghum panicle branches)
    const [tx, ty] = pts[steps]
    const [px, py] = pts[steps - 1]
    const ang = Math.atan2(ty - py, tx - px)
    if (!st.bent || R() < 0.5) {
      g.strokeStyle = 'rgba(120,100,62,0.75)'
      g.lineWidth = 0.35
      for (let f = 0; f < 2; f++) {
        const a = ang + (f ? 0.35 : -0.3) * (0.6 + R())
        const l = 2 + R() * 3
        g.beginPath()
        g.moveTo(tx - Math.cos(ang) * 2, ty - Math.sin(ang) * 2)
        g.lineTo(tx + Math.cos(a) * l, ty + Math.sin(a) * l)
        g.stroke()
      }
    } else {
      // broken: a blunt, pale end
      g.fillStyle = '#D8BD82'
      g.beginPath()
      g.arc(tx, ty, 0.6, 0, Math.PI * 2)
      g.fill()
    }
  }

  // shading across the fan: lit on the top-left, the far side a little darker
  g.save()
  g.globalCompositeOperation = 'source-atop'
  const sh = g.createLinearGradient(0, cy - tipW / 2, 0, cy + tipW / 2)
  sh.addColorStop(0, 'rgba(255,245,210,0.10)')
  sh.addColorStop(0.5, 'rgba(0,0,0,0)')
  sh.addColorStop(1, 'rgba(40,25,5,0.18)')
  g.fillStyle = sh
  g.fillRect(0, 0, W, H)
  g.restore()

  // the bindings: four rows where it is sewn flat, red and black thread, short slanted stitches
  const rows = [0.06, 0.2, 0.35, 0.5]
  rows.forEach((t, ri) => {
    const x = x0 + t * len
    const hw = half(t) * 0.97
    const red = ri % 2 === 0
    // the running thread across
    g.strokeStyle = red ? 'rgba(179,38,30,0.9)' : 'rgba(31,27,24,0.9)'
    g.lineWidth = 0.7
    g.beginPath()
    g.moveTo(x, cy - hw)
    g.lineTo(x + (R() - 0.5) * 1.2, cy + hw)
    g.stroke()
    // the stitches over it
    const n = Math.round((2 * hw) / 3.6)
    for (let k = 0; k <= n; k++) {
      const y = cy - hw + (k / n) * 2 * hw
      g.strokeStyle = red ? '#B3261E' : '#1F1B18'
      g.lineWidth = 1.05
      g.beginPath()
      g.moveTo(x - 1.8, y - 1.2)
      g.lineTo(x + 1.8, y + 1.2)
      g.stroke()
      g.strokeStyle = red ? 'rgba(255,170,150,0.35)' : 'rgba(255,255,255,0.12)'
      g.lineWidth = 0.35
      g.beginPath()
      g.moveTo(x - 1.6, y - 1.35)
      g.lineTo(x + 1.4, y + 0.6)
      g.stroke()
    }
  })

  // the handle stub: the stalks bound into a round grip, wrapped in thread, toward the player
  const hx0 = pad + 2
  const hr = neck / 2 - 2
  const grip = g.createLinearGradient(0, cy - hr, 0, cy + hr)
  grip.addColorStop(0, '#D9B871')
  grip.addColorStop(0.35, '#C9A45C')
  grip.addColorStop(1, '#7A6030')
  g.fillStyle = grip
  g.beginPath()
  g.moveTo(x0 + 2, cy - neck / 2)
  g.lineTo(hx0 + 4, cy - hr)
  g.quadraticCurveTo(hx0 - 2, cy, hx0 + 4, cy + hr)
  g.lineTo(x0 + 2, cy + neck / 2)
  g.closePath()
  g.fill()
  // the cut ends of the stalks at the butt
  g.fillStyle = 'rgba(110,85,40,0.8)'
  for (let k = 0; k < 18; k++) {
    g.beginPath()
    g.arc(hx0 + 1 + R() * 2.5, cy + (R() - 0.5) * 2 * hr * 0.85, 0.7, 0, Math.PI * 2)
    g.fill()
  }
  // wrapped thread, red, in close turns
  for (let x = hx0 + 6; x < x0 - 2; x += 1.25) {
    const tt = (x - hx0) / (x0 - hx0)
    const r = hr + (neck / 2 - hr) * tt
    g.strokeStyle = (Math.round(x * 4) % 9 === 0) ? '#7A1712' : '#B3261E'
    g.lineWidth = 0.95
    g.beginPath()
    g.moveTo(x - 0.6, cy - r)
    g.lineTo(x + 0.6, cy + r)
    g.stroke()
  }
  const roll = g.createLinearGradient(0, cy - neck / 2, 0, cy + neck / 2)
  roll.addColorStop(0, 'rgba(255,240,210,0.28)')
  roll.addColorStop(0.3, 'rgba(255,255,255,0)')
  roll.addColorStop(1, 'rgba(30,15,0,0.35)')
  g.fillStyle = roll
  g.fillRect(hx0 + 5, cy - neck / 2, x0 - hx0 - 6, neck)

  const spr: Spr = { c, w: W, h: H }
  // shadows: the silhouette blurred, at rest and lifted
  const shadow = (blur: number, a: number): Spr => {
    const p = blur * 2
    const o = mk(W + p * 2, H + p * 2, S)
    o.g.filter = `blur(${blur * S}px)`
    o.g.drawImage(c, p, p, W, H)
    o.g.filter = 'none'
    o.g.globalCompositeOperation = 'source-in'
    o.g.fillStyle = `rgba(35,30,20,${a})`
    o.g.fillRect(0, 0, W + p * 2, H + p * 2)
    return { c: o.c, w: W + p * 2, h: H + p * 2 }
  }
  return { spr, shadow: shadow(2.5, 0.42), lifted: shadow(6, 0.3), tipX: x0 + len }
}

// ---------------------------------------------------------------- the dustpan

export const PAN = { lip: 110, depth: 84, back: 96 }

/** A tin dustpan painted green, seen from above. Local frame: the lip along x at y = 0, the pan behind it (+y), the
 *  short upright wooden handle at the back as a circle. Returns the pan and the point (local) of its inside centre. */
export function bakePan(S: number): { spr: Spr; ox: number; oy: number } {
  const { lip, depth, back } = PAN
  const pad = 10
  const W = lip + pad * 2
  const H = depth + 22 + pad * 2
  const { c, g } = mk(W, H, S)
  const ox = W / 2
  const oy = pad
  g.translate(ox, oy)
  const R = rng(61)
  // the outline: lip at y 0, sides angled up to the back wall
  const outline = () => {
    g.beginPath()
    g.moveTo(-lip / 2, 0)
    g.lineTo(lip / 2, 0)
    g.lineTo(back / 2 + 2, depth)
    g.quadraticCurveTo(0, depth + 6, -back / 2 - 2, depth)
    g.closePath()
  }
  // its shadow on the floor, down and right
  g.save()
  g.translate(4, 5)
  outline()
  g.fillStyle = 'rgba(30,35,28,0.35)'
  g.filter = `blur(${3 * S}px)`
  g.fill()
  g.filter = 'none'
  g.restore()
  outline()
  g.fillStyle = '#2F6B4F'
  g.fill()
  g.save()
  g.clip()
  // the floor of the pan: rises from the lip to the back (lighter near the lip where it is flat and low)
  const fl = g.createLinearGradient(0, 0, 0, depth)
  fl.addColorStop(0, 'rgba(255,255,255,0.06)')
  fl.addColorStop(0.75, 'rgba(0,0,0,0.04)')
  fl.addColorStop(1, 'rgba(0,0,0,0.2)')
  g.fillStyle = fl
  g.fillRect(-W, -5, 2 * W, H)
  // matt paint: mottled
  for (let k = 0; k < 220; k++) {
    g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,20,10,0.05)'
    g.beginPath()
    g.arc((R() - 0.5) * lip, R() * depth, 1 + R() * 3, 0, Math.PI * 2)
    g.fill()
  }
  // the side walls: thin bands along each side, the left one lit
  for (const s of [-1, 1]) {
    g.beginPath()
    g.moveTo((s * lip) / 2, 0)
    g.lineTo(s * (back / 2 + 2), depth)
    g.lineTo(s * (back / 2 - 6), depth - 2)
    g.lineTo(s * (lip / 2 - 7), 2)
    g.closePath()
    g.fillStyle = s < 0 ? 'rgba(170,210,180,0.22)' : 'rgba(0,15,8,0.28)'
    g.fill()
  }
  // the dent in the right side: a dark crescent with a lit rim
  g.beginPath()
  g.ellipse(lip / 2 - 9, depth * 0.52, 4.5, 9, -0.12, 0, Math.PI * 2)
  g.fillStyle = 'rgba(0,15,8,0.32)'
  g.fill()
  g.beginPath()
  g.ellipse(lip / 2 - 10.5, depth * 0.52, 4, 8.5, -0.12, Math.PI * 0.6, Math.PI * 1.45)
  g.strokeStyle = 'rgba(180,220,190,0.3)'
  g.lineWidth = 0.8
  g.stroke()
  // the back wall, standing up: seen from above as a band, lit top
  g.beginPath()
  g.moveTo(-back / 2 - 2, depth)
  g.quadraticCurveTo(0, depth + 6, back / 2 + 2, depth)
  g.lineTo(back / 2 - 4, depth - 9)
  g.quadraticCurveTo(0, depth - 4, -back / 2 + 4, depth - 9)
  g.closePath()
  g.fillStyle = 'rgba(0,18,10,0.3)'
  g.fill()
  g.restore()
  // the rolled rim of the walls
  g.beginPath()
  g.moveTo(-lip / 2, 0)
  g.lineTo(-back / 2 - 2, depth)
  g.quadraticCurveTo(0, depth + 6, back / 2 + 2, depth)
  g.lineTo(lip / 2, 0)
  g.strokeStyle = '#2A5E46'
  g.lineWidth = 2.2
  g.stroke()
  g.strokeStyle = 'rgba(190,225,200,0.35)'
  g.lineWidth = 0.7
  g.stroke()
  // the lip: a thin flat edge, chipped to grey metal along it and at the corners
  g.fillStyle = '#9A9C98'
  g.fillRect(-lip / 2, -0.6, lip, 1.4)
  const chip = (x: number, y: number, r: number) => {
    g.beginPath()
    const n = 7
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2
      const rr = r * (0.6 + R() * 0.6)
      const px = x + Math.cos(a) * rr * 1.4
      const py = y + Math.sin(a) * rr
      if (k === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.closePath()
    g.fillStyle = '#9A9C98'
    g.fill()
    g.strokeStyle = 'rgba(25,45,35,0.6)'
    g.lineWidth = 0.4
    g.stroke()
    // rust-dark freckles in the bare metal
    g.fillStyle = 'rgba(110,90,70,0.45)'
    g.fillRect(x + (R() - 0.5) * r, y + (R() - 0.5) * r * 0.6, 0.7, 0.7)
  }
  for (let k = 0; k < 9; k++) chip(-lip / 2 + 6 + R() * (lip - 12), 1.5 + R() * 2.5, 1.2 + R() * 2.2)
  chip(-lip / 2 + 2, 2, 3.2)
  chip(lip / 2 - 2.5, 2.5, 3.6)
  chip(back / 2, depth - 1, 2.8)
  chip(-back / 2 + 3, depth - 3, 2.2)
  // the handle: a short upright wooden handle seen from above, a circle of end grain
  const hx = 0
  const hy = depth - 2
  g.fillStyle = 'rgba(20,25,18,0.4)'
  g.beginPath()
  g.arc(hx + 3, hy + 4, 9.5, 0, Math.PI * 2)
  g.fill()
  const wood = g.createRadialGradient(hx - 3, hy - 3, 1, hx, hy, 9)
  wood.addColorStop(0, '#C79A62')
  wood.addColorStop(1, '#8C6236')
  g.fillStyle = wood
  g.beginPath()
  g.arc(hx, hy, 8.5, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = 'rgba(90,55,25,0.5)'
  g.lineWidth = 0.4
  for (let r = 2; r < 8; r += 1.6) {
    g.beginPath()
    g.ellipse(hx + 0.5, hy + 0.3, r, r * 0.92, 0, 0, Math.PI * 2)
    g.stroke()
  }
  g.strokeStyle = 'rgba(70,40,15,0.8)'
  g.lineWidth = 0.8
  g.beginPath()
  g.arc(hx, hy, 8.5, 0, Math.PI * 2)
  g.stroke()
  // a crack in the end grain
  g.beginPath()
  g.moveTo(hx, hy)
  g.lineTo(hx + 6, hy - 4)
  g.strokeStyle = 'rgba(60,35,15,0.6)'
  g.lineWidth = 0.5
  g.stroke()
  return { spr: { c, w: W, h: H }, ox, oy }
}
