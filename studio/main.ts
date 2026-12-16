import * as THREE from 'three'
import { SCENES } from './scenes'
import '@fontsource-variable/archivo/wght.css'

/** Page pilotée par scripts/render-videos.mjs : window.setup(données) puis window.frame(t) → image JPEG. */
interface Word { w: string; a: number; b: number; hot: boolean }
interface Data { id: string; duration: number; lines: { a: number; b: number; words: Word[] }[]; env: number[]; envFps: number }
const W = 1280, H = 720
const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); gl.setSize(W, H); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap
const out = document.createElement('canvas'); out.width = W; out.height = H; document.body.append(out); const c = out.getContext('2d')!
let D: Data, cur = -1, live: ReturnType<(typeof SCENES)[string][number]['make']>, cuts: number[] = []

async function setup(d: Data) { await Promise.all(['800', '900', '700'].map(w => document.fonts.load(`${w} 40px 'Archivo Variable'`, 'AÉ'))); D = d; cur = -1; cuts = SCENES[d.id].map((s, i) => (i === 0 ? 0 : Math.max(0, d.lines[s.line].a - 0.08))) }
function dispose(s: THREE.Scene) { s.traverse(o => { const m = o as THREE.Mesh; const t = m.material as THREE.MeshBasicMaterial | undefined; if (t?.map) { t.map.dispose(); t.dispose() } const l = o as THREE.DirectionalLight; if (l.isDirectionalLight) l.shadow.map?.dispose() }) }
function caption(t: number) {
  const ln = D.lines.find((l, i) => t >= l.a - 0.05 && t < (D.lines[i + 1]?.a ?? l.b + 1.6) - 0.05 && t < l.b + 1.6); if (!ln) return
  c.textBaseline = 'alphabetic'; c.lineJoin = 'round'; const size = 58, rows: Word[][] = [[]]; c.font = `900 ${size}px 'Archivo Variable'`; const sp = 20; let x = 0
  for (const w of ln.words) { const k = c.measureText(w.w).width; if (x + k > 1020 && rows[rows.length - 1].length) { rows.push([]); x = 0 } rows[rows.length - 1].push(w); x += k + sp }
  rows.forEach((r, ri) => {
    let px = (W - r.reduce((a, w) => a + c.measureText(w.w).width + sp, -sp)) / 2; const y = 642 - (rows.length - 1 - ri) * 66
    for (const w of r) { const k = c.measureText(w.w).width, on = t >= w.a && t < w.b, said = t >= w.a; c.save(); c.translate(px + k / 2, y); if (on) { const z = 1 + 0.14 * Math.max(0, 1 - (t - w.a) / 0.16) + 0.02; c.scale(z, z) } c.globalAlpha = said ? 1 : 0.45; c.textAlign = 'center'; c.strokeStyle = '#0a0d18'; c.lineWidth = 15; c.strokeText(w.w, 0, 0); c.fillStyle = on || (w.hot && said) ? '#ffc93c' : '#fff'; c.fillText(w.w, 0, 0); c.restore(); px += k + sp }
  })
}
function frame(t: number, bare = false) {
  const S = SCENES[D.id]; let i = cuts.length - 1; while (i > 0 && t < cuts[i]) i--
  if (i !== cur) { if (live) dispose(live.s.scene); live = S[i].make(); cur = i }
  const lt = t - cuts[i], end = cuts[i + 1] ?? D.duration, v = D.env[Math.min(D.env.length - 1, Math.round(t * D.envFps))] ?? 0
  live.f(lt, lt / Math.max(0.1, end - cuts[i]), v); live.s.snow?.(t); gl.render(live.s.scene, live.s.cam); c.drawImage(gl.domElement, 0, 0)
  const g = c.createRadialGradient(W / 2, H / 2, H * 0.5, W / 2, H / 2, W * 0.66); g.addColorStop(0, 'rgba(8,12,30,0)'); g.addColorStop(1, 'rgba(8,12,30,.5)'); c.fillStyle = g; c.fillRect(0, 0, W, H)
  if (i > 0 && lt < 0.09) { c.fillStyle = `rgba(255,240,214,${0.55 * (1 - lt / 0.09)})`; c.fillRect(0, 0, W, H) }
  if (!bare) caption(t); return out.toDataURL('image/jpeg', 0.92)
}
Object.assign(window, { setup, frame, ready: true, shotCuts: () => cuts })
