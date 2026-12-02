// Sweep Up / 扫一扫 (sweep.integ.life): Grandma's floor after the relatives have left. Sweep the seed shells into piles
// with a sorghum broom, push the piles into the dustpan, and meet the thin line of dust in front of its lip that never
// goes in. Tap the dustpan and it steps back, as everyone does. The way out is under the sofa.
import { useEffect, useRef, useState } from 'react'
import { MoreMenu } from './components/MoreMenu'
import { Hint } from './components/Hint'
import { applyMeta, t, tx, type Key } from './i18n'
import { type GameApi, startGame } from './game'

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

const num = (k: string) => {
  try {
    return Number(localStorage.getItem(k)) || 0
  } catch {
    return 0
  }
}

type Line = { text: string; id: number; ms: number }

/** the light pill (sweep joins LIGHT_TOYS in the shared MoreMenu at launch; until then the counter is styled here) */
const LIGHT_PILL =
  'inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#4A3A2C]/12 bg-[#FFF9F0]/82 px-[14px] text-sm font-medium leading-none text-[#4A3A2C]/90 shadow-[inset_0_1px_0_rgba(255,255,255,.7),0_4px_14px_rgba(74,58,44,.16)] backdrop-blur-md'

export default function App() {
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<GameApi | null>(null)
  const [touched, setTouched] = useState(false)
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
      gTimer = window.setTimeout(() => setGranny(null), ms)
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
    function refresh() {
      const c = api.current?.counts()
      if (c) setCounts({ n: s.n + c.pan, u: s.u + c.under })
    }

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
        onPanIn() {
          refresh()
          oneLine('sweep_g1')
        },
        onLinePush(w, tries) {
          linePushes = tries
          if (tries === 2) oneLine('sweep_g2')
          if (w <= 0.12 && tries > 4) oneLine('sweep_g3')
        },
        onUnder() {
          refresh()
          oneLine('sweep_g4')
        },
        onStroke(r) {
          if (r.lost >= 20) oneLine('sweep_g7')
          if (r.out) {
            oneLine('sweep_g5')
          }
        },
        onStool(n) {
          if (n === 3) oneLine('sweep_g8')
        },
        onSofaReturn(item) {
          if (item === 'sock') oneLine('sweep_g9')
        },
        onRoomDone(room) {
          const x = tx('sweep_done').split('|')[(room - 1) % 3]
          if (FIRST_DAY) oneLine('sweep_g11')
          else show(t('sweep_g6', { x }), 3000)
        },
      },
      true,
      ROOM,
    )
    api.current = g
    refresh()
    if (FIRST_DAY) window.setTimeout(() => oneLine('sweep_g10'), SHOT ? 0 : 600)
    void linePushes
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(gTimer)
      g.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <div ref={host} />
      {UI && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-10 flex justify-center select-none">
          <span className={`${LIGHT_PILL} tabular-nums`}>{t('sweep_count', counts)}</span>
        </div>
      )}
      {line && (
        <div key={line.id} style={SHOT ? { animation: 'none' } : { animationDuration: `${line.ms}ms` }} className="sweep-line pointer-events-none fixed inset-x-0 top-[60px] z-10 flex justify-center px-6 select-none">
          <span className="max-w-[340px] text-balance rounded-2xl bg-[#2B2A28]/80 px-3.5 py-1.5 text-center text-[15px] font-medium leading-snug tracking-wide text-[#FBF6EA] shadow-[0_4px_14px_rgba(0,0,0,.25)] backdrop-blur-sm">
            {line.text}
          </span>
        </div>
      )}
      {granny && (
        <div key={granny.id} className="sweep-granny pointer-events-none fixed left-3 top-[108px] z-10 max-w-[78vw] select-none">
          <div className="relative rounded-2xl rounded-tl-sm bg-[#FBF6EA] px-3.5 py-2 text-[15px] font-medium leading-snug text-[#2B2A28] shadow-[0_6px_18px_rgba(40,30,20,.3)]">
            <span aria-hidden className="absolute -top-2 left-2 h-3 w-3 rotate-45 bg-[#FBF6EA]" />
            {granny.text}
          </div>
        </div>
      )}
      {(!SHOT || Q.has('hint')) && <Hint text={t('hint_sweep')} hidden={touched} toy="sweep" />}
      {OG && (
        <div className="pointer-events-none fixed inset-y-0 left-0 flex w-[40%] flex-col justify-center gap-3 pl-[5%] text-[#2B2A28]">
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
