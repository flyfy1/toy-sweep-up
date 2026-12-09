// Sweep Up / 扫一扫 (sweep.integ.life): Grandma's floor after the relatives have left. Sweep the seed shells into piles
// with a sorghum broom, push the piles into the dustpan, and meet the thin line of dust in front of its lip that never
// goes in. Tap the dustpan and it steps back, as everyone does. The way out is under the sofa.
import { useEffect, useRef, useState } from 'react'
import { MoreMenu } from './components/MoreMenu'
import { Hint } from './components/Hint'
import { applyMeta, t, tx, type Key } from './i18n'
import { type GameApi, startGame } from './game'
import { arrive, landing, live, offer, peakEvery, sharePeak, trackLanding } from './share'
import { act, startAnalytics, track } from './analytics'
import { sound } from './sound'

const Q = new URLSearchParams(location.search)
const SHOT = Q.get('shot')
const OG = SHOT === 'og'
/** shots that show the interface */
const UI = !SHOT || ['room', 'line', 'line4', 'day', 'sofa', 'mid', 'pile', 'clean'].includes(SHOT)
/** the first day of the lunar year (checked against a calendar before launch); ?date= overrides the device's date */
const NEW_YEAR = ['2027-02-06', '2028-01-26', '2029-02-13']
const today = () => {
  const q = Q.get('date')
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const FIRST_DAY = NEW_YEAR.includes(today())
const ROOM = Math.max(1, Math.min(4, Number(Q.get('room')) || 1))
/** the sender's pieces under the sofa (?u=), for a recipient only: cards.ts sweepRival, copied so the main bundle does
 *  not pull in cards.ts. Anything not ^\d{1,3}$ is ignored; the room takes at most 200. */
const RIVAL: number | null = (() => {
  if (!landing.recipient) return null
  const m = /^\d{1,3}$/.exec(Q.get('u') || '')
  return m ? Number(m[0]) : null
})()

const num = (k: string) => {
  try {
    return Number(localStorage.getItem(k)) || 0
  } catch {
    return 0
  }
}

type Line = { text: string; id: number; ms: number }
let booted = false

/** the light pill (sweep joins LIGHT_TOYS in the shared MoreMenu at launch; until then the counter is styled here) */
const LIGHT_PILL =
  'inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#4A3A2C]/12 bg-[#FFF9F0]/82 px-[14px] text-sm font-medium leading-none text-[#4A3A2C]/90 shadow-[inset_0_1px_0_rgba(255,255,255,.7),0_4px_14px_rgba(74,58,44,.16)] backdrop-blur-md'

/** CSS px from the top for the hint. On a phone its default place (80 px from the bottom) is across the broom and
 *  the dustpan, the two things it is about; it goes on the open floor above them. A wide screen keeps the default. */
const hintTopFor = (): number | undefined => (window.innerWidth < 600 ? Math.round(window.innerHeight * 0.66) : undefined)

export default function App() {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<GameApi | null>(null)
  const [touched, setTouched] = useState(false)
  const [hintTop, setHintTop] = useState(hintTopFor)
  useEffect(() => {
    const on = () => setHintTop(hintTopFor())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  const [card, setCard] = useState('')
  const [line, setLine] = useState<Line | null>(null)
  const [granny, setGranny] = useState<Line | null>(null)
  const st = useRef({ n: SHOT ? 0 : num('sweep.n'), u: SHOT ? 0 : num('sweep.under') })
  const [counts, setCounts] = useState({ n: st.current.n, u: st.current.u })

  useEffect(() => {
    applyMeta('sweep')
    const s = st.current
    const queue: Line[] = []
    let busyUntil = 0
    let timer = 0
    const show = (text: string, ms = 3200) => {
      // a still shows the last line set
      if (SHOT) return setLine({ text, id: performance.now() + Math.random(), ms: 60000 })
      queue.push({ text, id: performance.now() + Math.random(), ms })
      pump()
    }
    const pump = () => {
      const now = performance.now()
      if (now < busyUntil || !queue.length) return
      const l = queue.shift()!
      busyUntil = now + l.ms
      setLine(l)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        setLine(null)
        busyUntil = 0
        pump()
      }, l.ms)
    }
    let gTimer = 0
    const grandma = (text: string, ms = 4200) => {
      setGranny({ text, id: performance.now(), ms })
      window.clearTimeout(gTimer)
      if (!SHOT) gTimer = window.setTimeout(() => setGranny(null), ms)
    }
    const once = new Set<string>()
    const oneLine = (key: Key, vars: Record<string, string> = {}) => {
      if (once.has(key)) return
      once.add(key)
      const text = t(key, vars)
      if (key === 'sweep_g5' || key === 'sweep_g10' || key === 'sweep_g11') grandma(text)
      else show(text)
    }
    let linePushes = 0
    let rooms = SHOT ? 0 : num('sweep.rooms')
    let pans = 0
    let strokes = 0
    let outs = 0
    let coinTaps = 0
    const save = (k: string, v: number) => {
      if (SHOT) return
      try {
        localStorage.setItem(k, String(v))
      } catch {
        /* private mode */
      }
    }
    function refresh() {
      const c = api.current?.counts()
      if (!c) return
      setCounts({ n: s.n + c.pan, u: s.u + c.under })
      save('sweep.n', s.n + c.pan)
      save('sweep.under', s.u + c.under)
    }
    /** the card's numbers: everything in the pan and under the sofa so far, rooms done, pushes at the line */
    const data = () => {
      const c = api.current?.counts()
      return { p: s.n + (c?.pan ?? 0), u: s.u + (c?.under ?? 0), r: rooms, l: linePushes }
    }
    const peak = (focus: 'line' | 'room', every = 0, quiet = false) => {
      if (SHOT || !api.current) return
      const p = { snap: api.current.snapshot(focus), data: data() }
      if (every) peakEvery('sweep', every, p)
      else sharePeak('sweep', p, quiet)
    }
    // once per page (StrictMode runs this effect twice in development)
    if (!SHOT && !booted) {
      booted = true
      startAnalytics('sweep')
      trackLanding(RIVAL !== null ? { u: RIVAL } : {})
      // a portal visit (fan's shells, fanned off the desk): a tag below Grandma's tags (top-[64px]) and the line toasts
      // (top-[132px]), on the floor's paper
      arrive('sweep', ['top-[176px]', 'bg-[#F1EEE4] text-[#2E2E2C] font-medium'])
    }
    // a recipient: the last person's pieces are under the sofa
    if (RIVAL && !SHOT) window.setTimeout(() => show(t('sweep_rival', { u: String(RIVAL) }), 4800), 700)

    const g = startGame(
      host.current!,
      {
        onReady: () => {
          if (SHOT === 'line') oneLine('sweep_g1')
          if (SHOT === 'line4') show(t('sweep_g3'), 60000)
          if (SHOT === 'sofa') show(t('sweep_g9'), 60000)
          if (SHOT === 'clean') show(t('sweep_g6', { x: tx('sweep_done').split('|')[0] }), 60000)
          if (SHOT === 'card') {
            void import('./card').then(async (m) => {
              const cd = await m.makeCard('sweep', { snap: g.snapshot('line'), data: { p: 312, u: 9, r: 1, l: 4 } })
              setCard(cd.url)
              document.body.dataset.ready = '1'
            })
            return
          }
          document.body.dataset.ready = '1'
        },
        onFirst() {
          setTouched(true)
        },
        onPanIn(n) {
          refresh()
          oneLine('sweep_g1')
          pans++
          if (!SHOT) track('pan_in', { count: n })
          peak('line', pans)
        },
        onLinePush(w, tries) {
          linePushes = tries
          if (tries === 2) oneLine('sweep_g2')
          // the line at its faintest (0.12), pushed again: physics, and the peak
          if (w <= 0.12 && tries > 4 && !once.has('sweep_g3')) {
            oneLine('sweep_g3')
            if (!SHOT) track('line', { tries: Math.min(9, tries), end: 'pushed' })
            peak('line')
          }
        },
        onLineUnder(tries) {
          if (!SHOT && tries) track('line', { tries: Math.min(9, tries), end: 'under' })
          linePushes = 0
        },
        onLineLeft(tries) {
          if (!SHOT && tries) track('line', { tries: Math.min(9, tries), end: 'left' })
          linePushes = 0
        },
        onUnder(_n, total) {
          refresh()
          oneLine('sweep_g4')
          if (!SHOT) {
            act('under')
            track('under_sofa', { count: total })
          }
        },
        onStroke(r) {
          if (r.lost >= 20) oneLine('sweep_g7')
          if (r.out) {
            outs++
            if (once.has('sweep_g5')) oneLine('sweep_g5b')
            oneLine('sweep_g5')
            if (!SHOT) track('out_door', { n: outs })
          }
          if (r.len < 20 && !r.kept && !r.pan && !r.under) return
          strokes++
          if (SHOT) return
          if (r.kept + r.pan + r.under >= 5) act('sweep')
          if (strokes % 5 === 1) track('stroke', { len: r.len < 150 ? 0 : r.len < 400 ? 1 : 2, kept: r.kept, n: strokes })
        },
        onStool(n) {
          if (n === 3) oneLine('sweep_g8')
        },
        onDump() {
          if (!SHOT) act('dump')
          refresh()
        },
        onDumpBlocked() {
          oneLine('sweep_g11')
        },
        onSofaReturn(item) {
          if (!SHOT) track('sofa_return', { item: item === 'sock' ? 'sock' : 'token' })
          if (item === 'sock') {
            oneLine('sweep_g9')
            // a quiet peak (no slip), so the slip does not keep void's bubble from showing beside the sock
            peak('line', 0, true)
            // an event link to void, beside the sock, 2.6 s after the line
            if (!SHOT) offer('sweep', 'sock', () => api.current?.sockAt() ?? null, 2600)
          }
        },
        onTapCoin() {
          coinTaps++
          if (!SHOT) offer('sweep', 'coin', () => api.current?.coinAt() ?? null, 400)
          void coinTaps
        },
        onRoomDone(room, secs, n) {
          rooms++
          save('sweep.rooms', rooms)
          const x = tx('sweep_done').split('|')[(room - 1) % 3]
          if (FIRST_DAY) oneLine('sweep_g11')
          else show(t('sweep_g6', { x }), 3000)
          if (!SHOT) track('room_done', { room, secs: Math.round(secs), strokes: n })
          peak('room')
        },
        onRoom(room) {
          if (room === 4) oneLine('sweep_g12')
        },
      },
      true,
      ROOM,
      { firstDay: FIRST_DAY, gift: RIVAL ?? 0 },
    )
    api.current = g
    refresh()
    if (ROOM === 4) oneLine('sweep_g12')
    if (FIRST_DAY) window.setTimeout(() => oneLine('sweep_g10'), SHOT ? 0 : 600)
    if (!SHOT) {
      live.data = data
      live.snap = () => api.current?.snapshot('line') ?? null
    }
    // the audio context costs ~100 ms to create: do it while idle, not on the first touch
    if (!SHOT) {
      const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: object) => number }).requestIdleCallback
      if (ric) ric(() => sound.prewarm(), { timeout: 1500 })
      else window.setTimeout(() => sound.prewarm(), 600)
    }
    // the session, on leaving: once per new count
    let sent = ''
    const onVis = () => {
      if (SHOT || document.visibilityState !== 'hidden') return
      const d = data()
      const key = `${d.p}|${d.u}|${rooms}`
      if (key === sent || !strokes) return
      sent = key
      const c = g.counts()
      track('session_sweep', { pieces: c.pan, under: c.under, rooms: c.rooms ?? 0 })
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(gTimer)
      document.removeEventListener('visibilitychange', onVis)
      g.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <div ref={host} />
      {UI && (
        <div className="pointer-events-none fixed left-3 top-3 z-10 flex select-none">
          {/* two short lines, so the door's 「出入平安」 stays in view in every language */}
          <span className={`${LIGHT_PILL} flex-col !items-start !gap-0.5 !rounded-2xl py-1.5 !text-[13px] tabular-nums`}>
            {t('sweep_count', counts)
              .split(' · ')
              .map((s, i) => (
                <span key={i}>{s}</span>
              ))}
          </span>
        </div>
      )}
      {line && !OG && (
        <div key={line.id} style={SHOT ? { animation: 'none' } : { animationDuration: `${line.ms}ms` }} className="sweep-line pointer-events-none fixed inset-x-0 top-[132px] z-10 flex justify-center px-6 select-none">
          <span className="max-w-[340px] text-balance rounded-2xl bg-[#2B2A28]/80 px-3.5 py-1.5 text-center text-[15px] font-medium leading-snug tracking-wide text-[#FBF6EA] shadow-[0_4px_14px_rgba(0,0,0,.25)] backdrop-blur-sm">
            {line.text}
          </span>
        </div>
      )}
      {granny && (
        <div key={granny.id} style={SHOT ? { animation: 'none' } : undefined} className="sweep-granny pointer-events-none fixed left-3 top-[64px] z-10 max-w-[78vw] select-none">
          <div className="relative rounded-2xl rounded-tl-sm bg-[#FBF6EA] px-3.5 py-2 text-[15px] font-medium leading-snug text-[#2B2A28] shadow-[0_6px_18px_rgba(40,30,20,.3)]">
            <span aria-hidden className="absolute -top-2 left-2 h-3 w-3 rotate-45 bg-[#FBF6EA]" />
            {granny.text}
          </div>
        </div>
      )}
      {(!SHOT || Q.has('hint')) && <Hint text={t('hint_sweep')} hidden={touched} toy="sweep" top={hintTop} />}
      {OG && (
        <div className="pointer-events-none fixed left-[7%] top-1/2 flex w-[36%] -translate-y-1/2 flex-col justify-center gap-3 rounded-3xl bg-[#FBF6EA]/92 px-[3%] py-9 text-[#2B2A28] shadow-[0_10px_30px_rgba(40,30,20,.28)]">
          <div className="text-[68px] font-extrabold leading-none tracking-tight">{t('name_sweep')}</div>
          <div className="max-w-[17ch] text-[26px] leading-snug text-[#2B2A28]/80">{t('sweep_g1')}</div>
          <div className="mt-2 font-mono text-[18px] text-[#B3261E]">sweep.integ.life</div>
        </div>
      )}
      {card && <img src={card} alt="" className="fixed inset-0 z-30 m-auto max-h-full max-w-full bg-[#6F7A6E] object-contain" />}
      {UI && <MoreMenu current="sweep" />}
    </>
  )
}
