// Sweep Up's sound (spec section 6), synthesised with the shared AudioEngine. Stiff straw on a hard floor: band-passed
// noise whose gain follows the broom's speed, with a slow flutter; sparse ticks for the shells it carries. It stops the
// instant the finger lifts or the broom goes backwards. A clean room is quiet.
import { audio } from './engine/AudioEngine'
import { haptic } from './engine/juice'

/** silent while hidden, and in the scripted stills */
const STILL = new URLSearchParams(location.search).has('shot')
const quiet = () => STILL || document.hidden

/** the continuous sweeping voice: built on first use, gain driven per move */
let voice: { g: GainNode; f: BiquadFilterNode } | null = null
let ticksAt = 0
function sweepVoice() {
  const ctx = audio.ctx
  if (!ctx) return null
  if (voice) return voice
  const len = ctx.sampleRate * 2
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.loop = true
  const f = ctx.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = 2200
  f.Q.value = 0.8
  const g = ctx.createGain()
  g.gain.value = 0
  // the slow flutter of the straw: 30 Hz on the gain
  const flutter = ctx.createGain()
  flutter.gain.value = 1
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 30
  const depth = ctx.createGain()
  depth.gain.value = 0.35
  lfo.connect(depth).connect(flutter.gain)
  src.connect(f).connect(flutter).connect(g).connect(ctx.destination)
  src.start()
  lfo.start()
  voice = { g, f }
  return voice
}

export const sound = {
  unlock() {
    audio.unlock()
  },
  /** create the audio context and the sweeping voice while idle, so the first touch does not pay for them */
  prewarm() {
    if (STILL) return
    audio.prewarm()
    sweepVoice()
  },
  /** the broom moving at `speed` px/s, carrying `carried` pieces */
  sweep(speed: number, carried: number) {
    if (quiet()) return sound.stop()
    const v = sweepVoice()
    if (!v || !audio.ctx) return
    const t = audio.ctx.currentTime
    v.g.gain.setTargetAtTime(Math.min(0.08, speed / 9000), t, 0.02)
    // the shells it carries: sparse 2 ms clicks at 3 to 5 kHz, at most 40 a second
    const rate = Math.min(40, carried * 0.6) * Math.min(1, speed / 300)
    const now = performance.now()
    if (rate > 0.5 && now - ticksAt > 1000 / rate) {
      ticksAt = now
      audio.noise({ dur: 0.002, gain: 0.05, filter: 'bandpass', freq: 3000 + Math.random() * 2000, q: 4, attack: 0.0003 })
    }
  },
  /** the broom stopped, went backwards or lifted: silence at once */
  stop() {
    if (!voice || !audio.ctx) return
    const t = audio.ctx.currentTime
    voice.g.gain.cancelScheduledValues(t)
    voice.g.gain.setTargetAtTime(0, t, 0.008)
  },
  /** a pile across the lip and into the tin pan */
  pan() {
    if (quiet()) return
    audio.noise({ dur: 0.09, gain: 0.12, filter: 'bandpass', freq: 1500, q: 1.2, attack: 0.003 })
    audio.tone({ freq: 300, type: 'sine', dur: 0.06, gain: 0.05, attack: 0.002 })
    haptic(4)
  },
  /** the pan stepped back: a scrape and one ring */
  scrape() {
    if (quiet()) return
    audio.noise({ dur: 0.07, gain: 0.1, filter: 'bandpass', freq: 900, q: 1.5, attack: 0.004 })
    audio.tone({ freq: 250, type: 'sine', dur: 0.08, gain: 0.04, attack: 0.002, delay: 0.03 })
  },
  /** emptying the pan: a rush of ticks, then two knocks on the bin */
  dump() {
    if (quiet()) return
    for (let i = 0; i < 18; i++) audio.noise({ dur: 0.003, gain: 0.05, filter: 'bandpass', freq: 3000 + Math.random() * 2000, q: 3, attack: 0.0003, delay: Math.random() * 0.3 })
    audio.tone({ freq: 300, type: 'sine', dur: 0.04, gain: 0.12, attack: 0.002, delay: 0.34 })
    audio.tone({ freq: 300, type: 'sine', dur: 0.04, gain: 0.1, attack: 0.002, delay: 0.5 })
  },
  /** the broom meets the stool: a wooden knock */
  stool() {
    if (quiet()) return
    audio.tone({ freq: 180, type: 'sine', dur: 0.05, gain: 0.16, attack: 0.002 })
    haptic(10)
  },
  /** a token flipped over on the terrazzo */
  coin() {
    if (quiet()) return
    audio.tone({ freq: 2600, type: 'sine', dur: 0.08, gain: 0.04, attack: 0.001 })
    audio.tone({ freq: 3900, type: 'sine', dur: 0.05, gain: 0.02, attack: 0.001, delay: 0.05 })
  },
}
