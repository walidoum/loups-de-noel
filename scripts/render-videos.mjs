// Fabrique les MP4 du jeu : voix (studio/voices, voir scripts/voices.py), musique et bruitages synthétisés, images 3D (studio/), assemblage ffmpeg.
//   npm run videos                 toutes les vidéos
//   npm run videos -- n1-pipo      une seule
//   npm run videos -- --sheet      planche de contrôle (une image par plan) sans rendre les vidéos
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { once } from 'node:events'
import ffmpeg from 'ffmpeg-static'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const FPS = 24, SR = 44100
const DUR = { intro: 20, nuit: 8, cristal: 7, n1: 14, n2: 14, traitre: 12, n3: 14, n4a: 16, n4b: 16, 'fin-village': 11, 'fin-loups': 11 }
// Voix de secours de macOS, utilisées seulement si studio/voices est absent : [voix, hauteur]
const VOICE = Object.fromEntries(Object.keys(DUR).map(id => [id, [id === 'cristal' ? 'Amélie' : 'Thomas', 0.9]]))
const HOT = /^(loups?|bonnets|sourient|sabotent|gaspillages|démasquez|Noël|réveillent|briller|secrets|jambes|fond|bout|renne|Trois|étagères|cimetière|mille|yoyos|Personne|qui|idée|allumée|année|terrible|Quelqu'un|manipule|confiance|fantômes|heures|seul|pôle|zéro|planning|merveille|parfait|tampons?|rebrosse|sept|rubans|vide|héros|cents|Record|recolle|cassés|gloire|bruit|temps|sauvé|catastrophe|nuit|gagné|compromis)[.,!?…\s]*$/i

const root = path.resolve(import.meta.dirname, '..'), tmp = path.join(tmpdir(), 'loups-render'), outDir = path.join(root, 'public/media'); mkdirSync(tmp, { recursive: true }); mkdirSync(outDir, { recursive: true })
const narration = JSON.parse(readFileSync(path.join(root, 'src/content/narration.json'), 'utf8'))
const ff = (...a) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...a])
const pcm = f => { const b = ff('-i', f, '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'); return Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~1))), x => x / 32768) }
const cut = a => { let i = 0, j = a.length - 1; while (i < j && Math.abs(a[i]) < 0.012) i++; while (j > i && Math.abs(a[j]) < 0.012) j--; const s = Math.max(0, i - 400); return { a: a.slice(s, j + 900), off: s / SR } }

const N = { G3: 196, C4: 261.6, D4: 293.7, E4: 329.6, F4: 349.2, G4: 392, A4: 440, Eb4: 311.1, Ab4: 415.3 }
// Refrain de « Jingle Bells » (1857, domaine public), en majeur ou en mineur
const tune = minor => { const E = minor ? 'Eb4' : 'E4'; return [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], ['G4', 1], ['C4', 1.5], ['D4', .5], [E, 4], ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', .5], ['F4', 1], [E, 1], [E, 1], [E, .5], [E, .5], [E, 1], ['D4', 1], ['D4', 1], [E, 1], ['D4', 2], ['G4', 2]] }
function music(dur, minor, beat) {
  const a = new Float32Array(Math.ceil(dur * SR)), mel = tune(minor)
  const note = (t, f, g, d) => { const s = Math.floor(t * SR); for (let i = 0; i < d * SR && s + i < a.length; i++) { const x = i / SR; a[s + i] += g * Math.exp(-x * 4.5) * (Math.sin(6.2832 * f * x) + 0.35 * Math.sin(6.2832 * 2 * f * x) * Math.exp(-x * 5) + 0.2 * Math.sin(6.2832 * 4.02 * f * x) * Math.exp(-x * 12)) * Math.min(1, i / 60) } }
  let t = 0.05, k = 0; while (t < dur) { const [n, b] = mel[k++ % mel.length]; note(t, N[n] * 2, 0.09, 1.4); t += b * beat }
  const bass = minor ? [130.8, 98, 103.8, 98] : [130.8, 98, 174.6, 98]; for (let i = 0; i * beat < dur; i++) { note(i * beat, bass[Math.floor(i / 4) % 4] * (i % 2 ? 1.5 : 1), 0.09, 0.5); const s = Math.floor(i * beat * SR); for (let j = 0; j < 1600 && s + j < a.length; j++) a[s + j] += (Math.random() - 0.5) * 0.035 * Math.exp(-j / 350) }
  return a
}
/** Cale les sous-titres sur l'instant réel de chaque mot, fourni par la voix. Sans correspondance exacte, garde l'estimation. */
function sync(line, p, t) {
  if (!p.words) return; const norm = x => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').replace('speedy', 'spidi'); let j = 0; const hit = []
  for (const w of line.words) { let acc = '', a = null; const goal = norm(w.w); while (j < p.words.length && acc.length < goal.length) { acc += norm(p.words[j][0]); a ??= p.words[j][1]; j++ } if (acc !== goal) return; hit.push(a - p.off) }
  line.words.forEach((w, i) => { w.a = t + Math.max(0, hit[i]); w.b = t + (hit[i + 1] ?? line.b - t) }); line.synced = true
}
function buildAudio(id) {
  const [voice, pitch] = VOICE[id], dur = DUR[id]
  let parts = narration[id].lines.map((txt, i) => {
    const v = path.join(root, 'studio/voices', `${id}-${i}`), g = path.join(tmp, `${id}-${i}.wav`)
    if (existsSync(v + '.mp3')) { const { words, soft } = JSON.parse(readFileSync(v + '.json', 'utf8')); ff('-i', v + '.mp3', g); return { txt, g, words, soft, ...cut(pcm(g)) } }
    const f = g.replace('.wav', '.aiff'); execFileSync('say', ['-v', voice, '-r', '185', '-o', f, txt]); ff('-i', f, '-af', `aresample=${SR},asetrate=${SR * pitch},aresample=${SR}`, g); return { txt, g, ...cut(pcm(g)) }
  })
  const gapMin = 0.16, room = dur - (id === 'intro' ? 1.4 : 0.9), total = () => parts.reduce((s, p) => s + p.a.length / SR, 0) + gapMin * (parts.length - 1)
  const tempo = total() / room
  if (tempo > 1) { parts = parts.map(p => { const h = p.g.replace('.wav', '-t.wav'); ff('-i', p.g, '-af', `atempo=${(tempo * 1.01).toFixed(3)}`, h); const k = tempo * 1.01; return { ...p, ...cut(pcm(h)), words: p.words?.map(([w, a, b]) => [w, a / k, b / k]) } }) }
  const gap = Math.min(id === 'intro' ? 1.1 : 0.85, gapMin + Math.max(0, room - total()) / parts.length), mix = new Float32Array(dur * SR), lines = []; let t = id === 'intro' ? 0.6 : 0.25
  for (const p of parts) {
    const d = p.a.length / SR, s = Math.floor(t * SR); let pk = 0.01; for (const x of p.a) pk = Math.max(pk, Math.abs(x)); for (let i = 0; i < p.a.length && s + i < mix.length; i++) mix[s + i] += (p.a[i] / pk) * (p.soft ? 0.62 : 0.84)
    const raw = p.txt.replace(/ ([!?:])/g, ' $1').split(' '), w = raw.map(x => x.length + 1.6 + (/[.,!?:]$/.test(x) ? 3 : 0)), W = w.reduce((a, b) => a + b, 0); let k = t
    lines.push({ a: t, b: t + d, words: raw.map((x, i) => { const a = k; k += (w[i] / W) * d; return { w: x, a, b: k, hot: HOT.test(x) } }) }); sync(lines.at(-1), p, t); t += d + gap
  }
  const env = Array.from({ length: Math.ceil(dur * FPS) }, (_, f) => { let s = 0; const o = Math.floor((f / FPS) * SR), n = SR / FPS; for (let i = 0; i < n; i++) s += (mix[o + i] || 0) ** 2; return Math.min(1, Math.sqrt(s / n) * 5) })
  const dark = ['nuit', 'cristal', 'traitre', 'n2', 'n3', 'fin-loups'].includes(id), m = music(dur, dark || id === 'intro', id === 'intro' ? 0.36 : dark ? 0.38 : 0.26), g = id === 'fin-village' ? 0.9 : 0.5
  for (let i = 0; i < mix.length; i++) mix[i] = Math.max(-1, Math.min(1, mix[i] + m[i] * g * Math.min(1, (mix.length - i) / (SR * 0.6))))
  return { mix, data: { id, duration: dur, lines, env, envFps: FPS }, tempo }
}
function whoosh(mix, cuts) { for (const c of cuts.slice(1)) { let lp = 0; const s = Math.floor((c - 0.1) * SR); for (let i = 0; i < 0.28 * SR && s + i < mix.length; i++) { const u = i / (0.28 * SR); lp += (Math.random() * 2 - 1 - lp) * (0.05 + 0.3 * Math.sin(u * 3.14)); if (s + i >= 0) mix[s + i] = Math.max(-1, Math.min(1, mix[s + i] + lp * 0.3 * Math.sin(u * 3.14))) } } }
const wav = (f, a) => { const b = Buffer.alloc(44 + a.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + a.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(a.length * 2, 40); a.forEach((x, i) => b.writeInt16LE(Math.round(x * 32000), 44 + i * 2)); writeFileSync(f, b) }

const args = process.argv.slice(2), sheet = args.includes('--sheet'), wanted = args.filter(a => !a.startsWith('--')), ids = wanted.length ? wanted : Object.keys(DUR)
const vite = await createServer({ root, server: { port: 5299, hmr: false }, logLevel: 'error' }); await vite.listen()
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl'] }), page = await browser.newPage(); page.on('pageerror', e => console.error('PAGE', e.message)); page.on('console', m => m.type() === 'error' && console.error(m.text()))
await page.goto('http://localhost:5299/studio.html'); await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
console.log(await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL) }))
const jpg = u => Buffer.from(u.slice(23), 'base64')
const STILLS = ['role-loup', 'role-voyante', 'role-villageois', 'role-traitre', 'etat-100', 'etat-70', 'etat-40', 'etat-20', 'etat-0']
if (args.includes('--stills') || !wanted.length && !sheet) for (const id of STILLS) { await page.evaluate(i => window.setup({ id: i, duration: 4, lines: [{ a: 0, b: 0, words: [] }], env: [0], envFps: 24 }), id); writeFileSync(path.join(outDir, id + '.jpg'), jpg(await page.evaluate(() => window.frame(0.9, true)))) }
if (!args.includes('--stills')) for (const id of ids) {
  const t0 = Date.now(), { mix, data, tempo } = buildAudio(id); await page.evaluate(d => window.setup(d), data); const cuts = await page.evaluate(() => window.shotCuts())
  if (sheet) { const ends = [...cuts.slice(1), data.duration]; for (let i = 0; i < cuts.length; i++) writeFileSync(path.join(tmp, `sheet-${id}-${i}.jpg`), jpg(await page.evaluate(t => window.frame(t), cuts[i] + (ends[i] - cuts[i]) * 0.62))); console.log(id, cuts.length, 'plans, tempo', tempo.toFixed(2), 'sous-titres calés', data.lines.filter(l => l.synced).length + '/' + data.lines.length, 'fin voix', data.lines.at(-1).b.toFixed(1), '/', data.duration, ((Date.now() - t0) / 1000).toFixed(1) + 's'); continue }
  whoosh(mix, cuts); const w = path.join(tmp, id + '.wav'); wav(w, mix)
  const out = path.join(outDir, id + '.mp4'), p = spawn(ffmpeg, ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-i', w, '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '128k', '-af', 'loudnorm=I=-16:TP=-1.5', '-ar', '44100', '-movflags', '+faststart', '-t', String(data.duration), out], { stdio: ['pipe', 'inherit', 'inherit'] })
  for (let f = 0; f < data.duration * FPS; f++) { const b = jpg(await page.evaluate(t => window.frame(t), f / FPS)); if (!p.stdin.write(b)) await once(p.stdin, 'drain') }
  p.stdin.end(); await once(p, 'close'); writeFileSync(path.join(outDir, id + '.jpg'), jpg(await page.evaluate(t => window.frame(t, true), Math.min(1.6, data.duration / 4))))
  console.log(id, 'ok', ((Date.now() - t0) / 1000).toFixed(0) + 's', existsSync(out))
}
await browser.close(); await vite.close(); process.exit(0)
