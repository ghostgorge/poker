// 音效全部现场合成，不带任何音频文件
import { set } from './store.js'
let ctx, noise
function ac() {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)()
  if (ctx.state === 'suspended') ctx.resume()
  if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 }
  return ctx
}
function hiss(at, dur, freq, vol, q = 1) {
  const a = ctx, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain()
  s.buffer = noise
  f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q
  g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  s.connect(f).connect(g).connect(a.destination)
  s.start(at, Math.random() * 0.2, dur)
}
function tone(at, dur, f0, vol, type = 'sine', f1) {
  const o = ctx.createOscillator(), g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, at)
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, at + dur)
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  o.connect(g).connect(ctx.destination)
  o.start(at); o.stop(at + dur + 0.02)
}
const S = {
  tick: (t) => hiss(t, 0.03, 3200, 0.12, 2),
  play: (t) => { hiss(t, 0.07, 1500, 0.35, 0.8); tone(t, 0.06, 190, 0.12, 'triangle', 90) },
  flip: (t) => { hiss(t, 0.05, 2600, 0.25); hiss(t + 0.05, 0.05, 1700, 0.25) },
  deal: (t) => { for (let i = 0; i < 9; i++) hiss(t + i * 0.055, 0.045, 2100 + (i % 3) * 240, 0.2) },
  pass: (t) => tone(t, 0.12, 260, 0.07, 'sine', 180),
  sweep: (t) => hiss(t, 0.28, 900, 0.28, 0.6),
  chip: (t) => { for (const [k, f] of [[0, 3400], [0.05, 4100], [0.09, 3700]]) tone(t + k, 0.06, f, 0.05, 'triangle') },
  bomb: (t) => { tone(t, 0.5, 130, 0.5, 'sine', 34); hiss(t, 0.45, 420, 0.7, 0.4) },
  win: (t) => [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.1, 0.32, f, 0.12, 'triangle')),
  lose: (t) => [392, 330, 262].forEach((f, i) => tone(t + i * 0.15, 0.34, f, 0.09, 'triangle')),
}
let prev = 0
export function sfx(n) {
  if (!set.sound || !S[n] || document.hidden) return
  try {
    const a = ac()
    if (n === 'tick' && a.currentTime - prev < 0.035) return
    prev = a.currentTime
    S[n](a.currentTime + 0.005)
  } catch { /* 没有音频设备 */ }
}
