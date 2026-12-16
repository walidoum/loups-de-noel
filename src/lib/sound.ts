import { voiceUrl } from '../content/media'
let ctx: AudioContext | null = null, muted = false
export const unlock = () => { try { ctx ??= new AudioContext(); void ctx.resume() } catch { /* pas de son */ } }
export const setMuted = (m: boolean) => { muted = m; if (voice) voice.muted = m }
// Annonces du Père Noël : jouées l'une après l'autre, coupées au changement d'étape.
let voice: HTMLAudioElement | null = null, queue: string[] = [], run = 0
const next = (id: number) => { const u = queue.shift(); if (!u || id !== run) return; voice ??= new Audio(); voice.src = voiceUrl(u); voice.muted = muted; voice.onended = voice.onerror = () => next(id); voice.play().catch(() => {}) }
export function hush() { run++; queue = []; voice?.pause() }
export function say(...ids: string[]) { const idle = !queue.length && (!voice || voice.paused || voice.ended); queue.push(...ids); if (idle) next(run) }
function tone(f: number, at: number, d: number, g = 0.12, type: OscillatorType = 'triangle') {
  if (!ctx || muted) return; const o = ctx.createOscillator(), v = ctx.createGain(), t = ctx.currentTime + at
  o.type = type; o.frequency.value = f; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + 0.01); v.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(v).connect(ctx.destination); o.start(t); o.stop(t + d + 0.05)
}
export const sfx = {
  tick: () => tone(1000, 0, 0.06, 0.07, 'square'),
  start: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.3)),
  good: () => [659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.07, 0.4)),
  bad: () => { tone(220, 0, 0.3, 0.12, 'sawtooth'); tone(165, 0.14, 0.4, 0.12, 'sawtooth') },
  reveal: () => [392, 523, 659, 1047].forEach((f, i) => tone(f, i * 0.06, 0.7, 0.1)),
  howl: () => { tone(220, 0, 0.5, 0.1, 'sine'); tone(440, 0.25, 1.1, 0.12, 'sine'); tone(392, 0.9, 0.9, 0.1, 'sine') },
  drop: () => { tone(196, 0, 0.5, 0.14, 'sawtooth'); tone(98, 0.2, 0.9, 0.16, 'sawtooth') },
  drum: () => Array.from({ length: 14 }, (_, i) => tone(90, i * 0.13, 0.12, 0.06 + i * 0.008, 'square')),
  lead: () => [784, 988, 1175, 1568, 1175, 1568].forEach((f, i) => tone(f, i * 0.08, 0.3)),
}
