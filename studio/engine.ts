import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export const C = {
  night: 0x0d1838, navy: 0x1b2d5c, blue: 0x3563b8, ice: 0xbfdcff, snow: 0xf2f7ff, orange: 0xff7a1a, amber: 0xffc145,
  red: 0xd7263d, green: 0x2f9e5b, pine: 0x1f6b48, wood: 0xa8683a, darkwood: 0x6b4026, cream: 0xfff0d6, black: 0x0a0d18,
  pink: 0xff9db5, purple: 0x7b4bd6, grey: 0x8a94ad, teal: 0x2bb3a8, skin: 0xf0b98d, brown: 0x8a5a3c, tan: 0xc98d5f,
}
const ramp = new THREE.DataTexture(new Uint8Array([95, 170, 255, 255]), 4, 1, THREE.RedFormat)
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true

const mats = new Map<string, THREE.Material>()
export function mat(color: number, glow = 0) {
  const k = color + '/' + glow
  if (!mats.has(k)) mats.set(k, new THREE.MeshToonMaterial({ color, gradientMap: ramp, emissive: glow ? color : 0, emissiveIntensity: glow }))
  return mats.get(k)!
}
const inks = new Map<number, THREE.ShaderMaterial>()
function ink(w: number) {
  if (!inks.has(w)) inks.set(w, new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { w: { value: w } },
    vertexShader: `attribute vec3 smoothN; uniform float w; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); vec3 n = normalize(normalMatrix * smoothN); p.xyz += n * w * clamp(-p.z * .11, .6, 2.6); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `void main(){ gl_FragColor = vec4(.025,.03,.07,1.); }`,
  }))
  return inks.get(w)!
}
/** Normales lissées : le contour reste fermé sur les arêtes vives. */
function smooth(g: THREE.BufferGeometry) {
  if (g.getAttribute('smoothN')) return g
  const bare = new THREE.BufferGeometry(); bare.setAttribute('position', g.getAttribute('position').clone()); if (g.index) bare.setIndex(g.index.clone())
  const m = mergeVertices(bare, 1e-3); m.computeVertexNormals()
  const P = m.getAttribute('position'), N = m.getAttribute('normal'), map = new Map<string, number[]>()
  const key = (x: number, y: number, z: number) => [x, y, z].map(v => Math.round(v * 500)).join()
  for (let i = 0; i < P.count; i++) map.set(key(P.getX(i), P.getY(i), P.getZ(i)), [N.getX(i), N.getY(i), N.getZ(i)])
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), out = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) out.set(map.get(key(p.getX(i), p.getY(i), p.getZ(i))) ?? [n.getX(i), n.getY(i), n.getZ(i)], i * 3)
  g.setAttribute('smoothN', new THREE.BufferAttribute(out, 3)); return g
}
const geos = new Map<string, THREE.BufferGeometry>()
const geo = (k: string, f: () => THREE.BufferGeometry) => { if (!geos.has(k)) geos.set(k, smooth(f())); return geos.get(k)! }

type V = [number, number, number]
export interface Opt { p?: V; r?: V; glow?: number; line?: number; parent?: THREE.Object3D; flat?: boolean }
function make(g: THREE.BufferGeometry, color: number, o: Opt = {}) {
  const m = new THREE.Mesh(g, mat(color, o.glow)); m.castShadow = !o.glow; m.receiveShadow = true
  if (o.line !== 0) m.add(new THREE.Mesh(g, ink(o.line ?? 0.028)))
  if (o.p) m.position.set(...o.p); if (o.r) m.rotation.set(...o.r); o.parent?.add(m); return m
}
export const box = (w: number, h: number, d: number, c: number, o: Opt = {}) =>
  make(geo(`b${w},${h},${d},${o.flat}`, () => o.flat ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.14)), c, o)
export const cyl = (a: number, b: number, h: number, c: number, o: Opt = {}, n = 16) => make(geo(`c${a},${b},${h},${n}`, () => new THREE.CylinderGeometry(a, b, h, n)), c, o)
export const ball = (r: number, c: number, o: Opt = {}) => make(geo(`s${r}`, () => new THREE.SphereGeometry(r, 16, 12)), c, o)
const starGeo = (r: number) => { const h = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, q = i % 2 ? r * 0.45 : r; h[i ? 'lineTo' : 'moveTo'](Math.sin(a) * q, Math.cos(a) * q) } return new THREE.ExtrudeGeometry(h, { depth: r * 0.3, bevelEnabled: false }) }
export const star = (r: number, c: number, o: Opt = {}) => make(geo('star' + r, () => starGeo(r)), c, o)
export const ring = (r: number, t: number, c: number, o: Opt = {}, arc = Math.PI * 2) => make(geo(`t${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 8, 24, arc)), c, o)
export const group = (parent?: THREE.Object3D, p: V = [0, 0, 0], ry = 0) => { const g = new THREE.Group(); g.position.set(...p); g.rotation.y = ry; parent?.add(g); return g }

export function canvasPlane(w: number, h: number, px: number, draw: (c: CanvasRenderingContext2D, W: number, H: number) => void) {
  const cv = document.createElement('canvas'); cv.width = Math.round(w * px); cv.height = Math.round(h * px)
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4
  const re = (d = draw) => { const x = cv.getContext('2d')!; x.clearRect(0, 0, cv.width, cv.height); d(x, cv.width, cv.height); tx.needsUpdate = true }
  re()
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, transparent: true, side: THREE.DoubleSide }))
  return Object.assign(m, { redraw: re })
}
export function sign(text: string, w: number, h: number, o: { bg?: string; fg?: string; p?: V; r?: V; parent?: THREE.Object3D } = {}) {
  const g = new THREE.Group(); box(w + 0.12, h + 0.12, 0.08, C.black, { parent: g })
  const pl = canvasPlane(w, h, 160, (c, W, H) => {
    c.fillStyle = o.bg ?? '#ff7a1a'; c.fillRect(0, 0, W, H); c.fillStyle = o.fg ?? '#0d1838'; c.textAlign = 'center'; c.textBaseline = 'middle'
    const lines = text.split('\n'); let s = (H / lines.length) * 0.78
    do { c.font = `800 ${s}px 'Archivo Variable'`; s *= 0.95 } while (Math.max(...lines.map(l => c.measureText(l).width)) > W * 0.9)
    lines.forEach((l, i) => c.fillText(l, W / 2, (H * (i + 0.5)) / lines.length + s * 0.05))
  })
  pl.position.z = 0.05; g.add(pl); if (o.p) g.position.set(...o.p); if (o.r) g.rotation.set(...o.r); o.parent?.add(g); return g
}

// ───────── Visages ─────────
export type Mood = 'wide' | 'calm' | 'angry' | 'sleepy' | 'happy' | 'shock' | 'dead' | 'side'
function drawFace(c: CanvasRenderingContext2D, W: number, mood: Mood, talk: number, o: { iris: string; lash?: boolean; freckles?: boolean; glasses?: boolean }) {
  const s = W / 200; c.save(); c.scale(s, s); c.lineCap = 'round'; c.lineJoin = 'round'
  const eye = (x: number, side: number) => {
    const y = 82
    if (mood === 'happy' || mood === 'sleepy') {
      c.strokeStyle = '#0a0d18'; c.lineWidth = 9; c.beginPath()
      if (mood === 'happy') c.arc(x, y + 12, 22, Math.PI * 1.12, Math.PI * 1.88); else c.arc(x, y - 8, 22, Math.PI * 0.15, Math.PI * 0.85)
      c.stroke(); return
    }
    if (mood === 'dead') { c.strokeStyle = '#0a0d18'; c.lineWidth = 9; c.beginPath(); c.moveTo(x - 17, y - 17); c.lineTo(x + 17, y + 17); c.moveTo(x + 17, y - 17); c.lineTo(x - 17, y + 17); c.stroke(); return }
    const R = mood === 'shock' ? 33 : 28
    c.save(); c.beginPath(); c.ellipse(x, y, R * 0.92, R, 0, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 7; c.strokeStyle = '#0a0d18'; c.stroke(); c.clip()
    const dx = mood === 'side' ? 11 : -side * 3, r = mood === 'shock' ? 8 : 15
    c.fillStyle = o.iris; c.beginPath(); c.arc(x + dx, y + 2, r + 3, 0, 7); c.fill(); c.fillStyle = '#0a0d18'; c.beginPath(); c.arc(x + dx, y + 2, r * 0.66, 0, 7); c.fill()
    c.fillStyle = '#fff'; c.beginPath(); c.arc(x + dx + 5, y - 5, r * 0.3, 0, 7); c.fill()
    if (mood === 'calm' || mood === 'side') { c.fillStyle = 'rgba(10,13,24,.92)'; c.fillRect(x - 40, y - 42, 80, 25) }
    c.restore()
    if (o.lash) { c.strokeStyle = '#0a0d18'; c.lineWidth = 6; c.beginPath(); c.moveTo(x + side * 24, y - 16); c.lineTo(x + side * 38, y - 27); c.stroke() }
  }
  eye(62, -1); eye(138, 1)
  c.strokeStyle = '#0a0d18'; c.lineWidth = 10
  const b = mood === 'angry' ? [34, 52] : mood === 'shock' || mood === 'wide' ? [36, 34] : [44, 42]
  if (mood !== 'dead') { c.beginPath(); c.moveTo(38, b[0]); c.lineTo(84, b[1]); c.moveTo(162, b[0]); c.lineTo(116, b[1]); c.stroke() }
  if (o.freckles) { c.fillStyle = 'rgba(215,38,61,.35)'; for (const x of [34, 166]) { c.beginPath(); c.arc(x, 122, 14, 0, 7); c.fill() } }
  if (o.glasses) { c.strokeStyle = '#ffc145'; c.lineWidth = 6; for (const x of [62, 138]) { c.beginPath(); c.arc(x, 84, 37, 0, 7); c.stroke() } c.beginPath(); c.moveTo(97, 82); c.lineTo(103, 82); c.stroke() }
  const open = talk * 17
  if (open > 3 || mood === 'shock') {
    c.fillStyle = '#5b1226'; c.lineWidth = 6; c.strokeStyle = '#0a0d18'; c.beginPath(); c.ellipse(100, 148, mood === 'shock' ? 15 : 21, Math.max(open, mood === 'shock' ? 17 : 4), 0, 0, 7); c.fill(); c.stroke()
  } else {
    c.lineWidth = 8; c.beginPath()
    if (mood === 'happy' || mood === 'calm') c.arc(100, 130, 22, 0.35, Math.PI - 0.35); else if (mood === 'dead' || mood === 'angry') c.arc(100, 166, 20, Math.PI * 1.2, Math.PI * 1.8); else { c.moveTo(84, 148); c.lineTo(116, 148) }
    c.stroke()
  }
  c.restore()
}

// ───────── Personnages ─────────
export interface Look {
  suit: number; trim?: number; legs?: number; skin?: number; hair?: number; hat?: 'elf' | 'santa' | 'none' | 'headset'; hatColor?: number; iris?: string
  ears?: boolean; beard?: boolean; bun?: boolean; pigtails?: boolean; wide?: number; tall?: number; lash?: boolean; freckles?: boolean; glasses?: boolean; vest?: boolean; cape?: number; logo?: string
}
export class Person extends THREE.Group {
  body = new THREE.Group(); head = new THREE.Group(); armL = new THREE.Group(); armR = new THREE.Group(); legL = new THREE.Group(); legR = new THREE.Group(); handR = new THREE.Group(); handL = new THREE.Group()
  capeMesh?: THREE.Object3D; mood: Mood = 'wide'; private last = ''; private face; bob?: THREE.Object3D
  constructor(public look: Look) {
    super(); const l = { trim: C.cream, legs: C.pine, skin: C.skin, hair: C.darkwood, hat: 'elf' as const, hatColor: look.suit, iris: '#3563b8', wide: 1, tall: 1, ...look }
    this.add(this.body); const w = l.wide
    for (const [g, x] of [[this.legL, -0.24], [this.legR, 0.24]] as const) {
      g.position.set(x * w, 0.78 * l.tall, 0); this.body.add(g)
      box(0.4 * w, 0.7 * l.tall, 0.42, l.legs, { p: [0, -0.33 * l.tall, 0], parent: g }); box(0.42 * w, 0.22, 0.62, C.darkwood, { p: [0, -0.67 * l.tall, 0.1], parent: g })
      if (l.ears !== false && l.hat === 'elf') { cyl(0.02, 0.1, 0.24, C.darkwood, { p: [0, -0.6 * l.tall, 0.45], r: [0.6, 0, 0], parent: g }, 8); ball(0.07, C.amber, { p: [0, -0.5 * l.tall, 0.54], parent: g }) }
    }
    const ty = 0.78 * l.tall, th = 0.95
    box(1.0 * w, th, 0.56 * (w > 1.15 ? 1.5 : 1), l.suit, { p: [0, ty + th / 2, 0], parent: this.body })
    const dz = 0.28 * (w > 1.15 ? 1.5 : 1)
    box(1.04 * w, 0.14, 0.02 + dz * 2 + 0.04, l.vest ? C.orange : C.black, { p: [0, ty + 0.2, 0], parent: this.body, line: 0.015 }); box(0.24, 0.2, 0.06, C.amber, { p: [0, ty + 0.2, dz + 0.04], parent: this.body, line: 0.015 })
    if (l.beard === undefined && l.trim) box(0.16, th * 0.66, 0.04, l.trim, { p: [0, ty + 0.62, dz + 0.01], parent: this.body, line: 0 })
    if (l.vest) for (const x of [-0.3, 0.3]) box(0.16, th * 0.98, 0.04, C.orange, { p: [x, ty + th / 2, dz + 0.01], parent: this.body, line: 0.01 })
    for (const [g, h, x] of [[this.armL, this.handL, -1], [this.armR, this.handR, 1]] as const) {
      g.position.set(x * (0.5 * w + 0.19), ty + th - 0.12, 0); this.body.add(g)
      box(0.34, 0.66, 0.38, l.suit, { p: [0, -0.26, 0], parent: g }); box(0.38, 0.12, 0.42, l.trim, { p: [0, -0.58, 0], parent: g, line: 0.015 }); box(0.3, 0.24, 0.34, l.hat === 'santa' ? C.black : l.skin, { p: [0, -0.74, 0], parent: g })
      h.position.set(0, -0.85, 0.1); g.add(h)
    }
    this.head.position.set(0, ty + th + 0.02, 0); this.body.add(this.head)
    box(0.98, 0.9, 0.86, l.skin, { p: [0, 0.47, 0], parent: this.head })
    this.face = canvasPlane(0.94, 0.94, 270, () => {}); this.face.position.set(0, 0.47, 0.437); this.head.add(this.face)
    if (l.hair !== undefined) {
      box(1.06, 0.3, 0.94, l.hair, { p: [0, 0.9, -0.02], parent: this.head }); box(1.06, 0.8, 0.26, l.hair, { p: [0, 0.6, -0.36], parent: this.head })
      if (l.bun) ball(0.3, l.hair, { p: [0, 1.2, -0.25], parent: this.head })
      if (l.pigtails) for (const x of [-1, 1]) { ball(0.2, l.hair, { p: [x * 0.64, 0.5, -0.15], parent: this.head }); cyl(0.17, 0.06, 0.5, l.hair, { p: [x * 0.7, 0.18, -0.15], parent: this.head }) ; ring(0.12, 0.05, C.red, { p: [x * 0.62, 0.5, -0.05], parent: this.head, line: 0.012 }) }
    }
    if (l.hat === 'elf' && l.ears !== false) for (const x of [-1, 1]) cyl(0.01, 0.13, 0.4, l.skin, { p: [x * 0.64, 0.5, 0], r: [0, 0, -x * 1.2], parent: this.head }, 6)
    if (l.hat === 'elf' || l.hat === 'santa') {
      box(1.14, 0.24, 1.02, l.hat === 'santa' ? C.snow : l.trim, { p: [0, 0.96, 0], parent: this.head })
      const h = new THREE.Group(); h.position.set(0, 1.05, 0); h.rotation.z = -0.2; this.head.add(h); cyl(0.3, 0.5, 0.42, l.hatColor, { p: [0, 0.2, 0], parent: h }, 12)
      const tip = group(h, [0, 0.4, 0]); tip.rotation.z = -0.65; cyl(0.05, 0.3, 0.62, l.hatColor, { p: [0, 0.26, 0], parent: tip }, 12); ball(0.14, l.hat === 'santa' ? C.snow : C.amber, { p: [0, 0.6, 0], parent: tip }); this.bob = tip
    }
    if (l.beard) { box(0.94, 0.5, 0.26, C.snow, { p: [0, 0.06, 0.42], parent: this.head }); box(0.66, 0.34, 0.24, C.snow, { p: [0, -0.28, 0.44], parent: this.head }); box(0.5, 0.13, 0.12, C.snow, { p: [0, 0.31, 0.5], parent: this.head, line: 0.018 }); ball(0.1, 0xef8f7a, { p: [0, 0.43, 0.48], parent: this.head, line: 0.018 }) }
    if (l.cape !== undefined) { const g = group(this.body, [0, ty + th - 0.05, -dz - 0.05]); box(1.15 * w, 1.35, 0.07, l.cape, { p: [0, -0.66, 0], parent: g }); this.capeMesh = g }
    if (l.logo) { const s = canvasPlane(0.5, 0.5, 200, (c, W, H) => { c.font = `900 ${H * 0.8}px 'Archivo Variable'`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffc145'; c.strokeStyle = '#0a0d18'; c.lineWidth = 12; c.strokeText(l.logo!, W / 2, H / 2); c.fillText(l.logo!, W / 2, H / 2) }); s.position.set(0, ty + 0.6, dz + 0.05); this.body.add(s) }
    this.setFace('wide')
  }
  setFace(m: Mood, talk = 0) {
    const q = Math.round(talk * 4) / 4, k = m + q; if (k === this.last) return; this.last = k; this.mood = m
    const l = this.look; this.face.redraw((c, W) => drawFace(c, W, m, q, { iris: l.iris ?? '#3563b8', lash: l.lash, freckles: l.freckles ?? true, glasses: l.glasses }))
  }
  at(x: number, y: number, z: number, ry = 0) { this.position.set(x, y, z); this.rotation.y = ry; return this }
  rest() { for (const g of [this.armL, this.armR, this.legL, this.legR, this.head, this.body]) g.rotation.set(0, 0, 0); this.body.position.set(0, 0, 0); return this }
  walk(t: number, speed = 9, amp = 0.8) {
    this.rest(); const s = Math.sin(t * speed); this.legL.rotation.x = s * amp; this.legR.rotation.x = -s * amp; this.armL.rotation.x = -s * amp; this.armR.rotation.x = s * amp
    this.body.position.y = Math.abs(Math.cos(t * speed)) * 0.13 * amp; this.body.rotation.z = s * 0.05; if (this.bob) this.bob.rotation.z = -0.65 + Math.sin(t * speed * 2) * 0.25; if (this.capeMesh) this.capeMesh.rotation.x = 0.55 + s * 0.15; return this
  }
  idle(t: number) { this.rest(); this.body.position.y = Math.sin(t * 3) * 0.025; this.armL.rotation.z = -0.1; this.armR.rotation.z = 0.1; this.head.rotation.z = Math.sin(t * 1.7) * 0.05; if (this.capeMesh) this.capeMesh.rotation.x = 0.12 + Math.sin(t * 4) * 0.06; return this }
  carry(t: number, speed = 9) { this.walk(t, speed); this.armL.rotation.x = this.armR.rotation.x = -1.35; return this }
  cheer(t: number) { this.rest(); this.body.position.y = Math.abs(Math.sin(t * 7)) * 0.35; this.armL.rotation.set(0, 0, -2.7 + Math.sin(t * 14) * 0.2); this.armR.rotation.set(0, 0, 2.7 - Math.sin(t * 14) * 0.2); this.setFace('happy', 0.8); return this }
  clap(t: number) { this.rest(); const k = Math.abs(Math.sin(t * 11)) * 0.35; this.armL.rotation.set(-1.4, 0, 0.15 + k * 0.6); this.armR.rotation.set(-1.4, 0, -0.15 - k * 0.6); this.body.position.y = k * 0.1; return this }
}
export const pipo = () => new Person({ suit: C.green, hatColor: C.green, trim: C.cream, legs: C.red, skin: C.brown, hair: 0x1a1216, iris: '#2bb3a8', vest: true })
export const zoe = () => new Person({ suit: C.teal, hatColor: C.orange, legs: C.navy, skin: C.skin, hair: 0xd9622b, pigtails: true, lash: true, iris: '#2f9e5b' })
export const ficelle = () => new Person({ suit: C.purple, hatColor: C.purple, legs: C.black, skin: C.tan, hair: 0x2a1a2e, pigtails: true, lash: true, iris: '#7b4bd6' })
export const grelot = () => new Person({ suit: C.blue, hatColor: C.blue, legs: C.red, skin: C.skin, hair: C.amber, cape: C.red, logo: 'G', iris: '#3563b8' })
export const santa = () => new Person({ suit: C.red, hat: 'santa', hatColor: C.red, trim: C.snow, legs: C.red, hair: undefined, skin: 0xf3c19c, beard: true, wide: 1.4, iris: '#3563b8' })
export const mere = () => new Person({ suit: C.red, hat: 'none', ears: false, trim: C.snow, legs: C.red, skin: C.brown, hair: 0xdfe6f5, bun: true, lash: true, glasses: true, wide: 1.08, iris: '#8a5a3c' })
export const kid = (a = true) => new Person({ suit: a ? C.pink : C.amber, hat: 'none', ears: false, legs: C.blue, skin: a ? C.tan : C.brown, hair: a ? 0x3a2320 : 0x15101a, pigtails: a, lash: a, tall: 0.75, iris: '#8a5a3c' })
export const crew = (i: number) => new Person({ suit: [C.green, C.orange, C.blue, C.red, C.teal, C.purple][i % 6], hatColor: [C.red, C.green, C.amber, C.green, C.orange, C.teal][i % 6], legs: [C.red, C.navy, C.black][i % 3], skin: [C.skin, C.brown, C.tan][i % 3], hair: [0xd9622b, 0x1a1216, C.amber, C.darkwood][i % 4], lash: i % 2 === 0, pigtails: i % 4 === 2 })

/** La créature qui symbolise le gaspillage : une ombre aux yeux orange. */
export function shadowBeast() {
  const g = new THREE.Group(); ball(0.9, 0x1a0f33, { p: [0, 0.9, 0], parent: g, line: 0.05 }); for (const x of [-0.5, 0, 0.5]) ball(0.36, 0x1a0f33, { p: [x, 0.2, 0.1], parent: g })
  for (const x of [-1, 1]) { cyl(0.02, 0.18, 0.6, 0x1a0f33, { p: [x * 0.5, 1.7, 0], r: [0, 0, -x * 0.35], parent: g }, 8); const e = cyl(0.2, 0.2, 0.06, C.orange, { p: [x * 0.33, 1.05, 0.78], r: [Math.PI / 2, 0, 0], parent: g, glow: 1, line: 0.02 }); e.scale.z = 0.55; e.rotation.y = x * 0.35 }
  return g
}

// ───────── Objets ─────────
const PAP = [C.red, C.green, C.blue, C.orange, C.purple, C.teal, C.amber], RIB = [C.amber, C.snow, C.amber, C.snow, C.pink, C.red, C.red]
export function gift(i: number, s = 0.6, p?: V, parent?: THREE.Object3D, bow = true) {
  const g = new THREE.Group(), k = ((i % 7) + 7) % 7; box(s, s * 0.8, s, PAP[k], { p: [0, s * 0.4, 0], parent: g }); box(s * 0.18, s * 0.82, s * 1.02, RIB[k], { p: [0, s * 0.4, 0], parent: g, line: 0 }); box(s * 1.02, s * 0.82, s * 0.18, RIB[k], { p: [0, s * 0.4, 0], parent: g, line: 0 })
  if (bow) for (const x of [-1, 1]) ball(s * 0.15, RIB[k], { p: [x * s * 0.14, s * 0.9, 0], parent: g, line: 0.016 })
  if (p) g.position.set(...p); parent?.add(g); return g
}
export function top(i = 0, p?: V, parent?: THREE.Object3D, s = 1) { const g = new THREE.Group(), c = PAP[(i * 3) % 7]; cyl(0.34, 0.05, 0.34, c, { p: [0, 0.24, 0], parent: g }, 14); cyl(0.2, 0.34, 0.14, C.amber, { p: [0, 0.48, 0], parent: g }, 14); cyl(0.04, 0.04, 0.24, C.snow, { p: [0, 0.64, 0], parent: g, line: 0.014 }, 8); g.scale.setScalar(s); if (p) g.position.set(...p); parent?.add(g); return g }
export function teddy(p?: V, parent?: THREE.Object3D, s = 1) { const g = new THREE.Group(), c = 0xb9773f; ball(0.34, c, { p: [0, 0.34, 0], parent: g }); ball(0.27, c, { p: [0, 0.82, 0], parent: g }); for (const x of [-1, 1]) { ball(0.1, c, { p: [x * 0.2, 1.05, 0], parent: g }); ball(0.13, c, { p: [x * 0.34, 0.45, 0.1], parent: g }); ball(0.14, c, { p: [x * 0.2, 0.08, 0.2], parent: g }); ball(0.035, C.black, { p: [x * 0.1, 0.87, 0.25], parent: g, line: 0 }) } ball(0.1, C.cream, { p: [0, 0.77, 0.22], parent: g, line: 0.012 }); ball(0.04, C.black, { p: [0, 0.8, 0.31], parent: g, line: 0 }); g.scale.setScalar(s); if (p) g.position.set(...p); parent?.add(g); return g }
export function robot(p?: V, parent?: THREE.Object3D, s = 1) { const g = new THREE.Group(); box(0.6, 0.6, 0.4, C.grey, { p: [0, 0.55, 0], parent: g }); box(0.5, 0.4, 0.38, C.ice, { p: [0, 1.08, 0], parent: g }); for (const x of [-1, 1]) { ball(0.07, C.orange, { p: [x * 0.12, 1.1, 0.19], parent: g, glow: 0.9, line: 0.012 }); box(0.16, 0.28, 0.2, C.navy, { p: [x * 0.16, 0.14, 0], parent: g }); box(0.14, 0.42, 0.18, C.navy, { p: [x * 0.4, 0.56, 0], parent: g }) } cyl(0.02, 0.02, 0.2, C.black, { p: [0, 1.38, 0], parent: g, line: 0 }); ball(0.06, C.red, { p: [0, 1.5, 0], parent: g, glow: 0.6 }); box(0.3, 0.2, 0.04, C.amber, { p: [0, 0.58, 0.21], parent: g, line: 0.012 }); g.scale.setScalar(s); if (p) g.position.set(...p); parent?.add(g); return g }
export function train(p?: V, parent?: THREE.Object3D, s = 1) { const g = new THREE.Group(); box(1, 0.3, 0.46, C.red, { p: [0, 0.35, 0], parent: g }); box(0.4, 0.5, 0.46, C.blue, { p: [-0.3, 0.7, 0], parent: g }); cyl(0.2, 0.2, 0.56, C.green, { p: [0.22, 0.64, 0], r: [0, 0, Math.PI / 2], parent: g }); cyl(0.11, 0.07, 0.26, C.black, { p: [0.36, 0.92, 0], parent: g }); for (const x of [-0.32, 0.02, 0.34]) for (const z of [-0.24, 0.24]) cyl(0.14, 0.14, 0.08, C.amber, { p: [x, 0.15, z], r: [Math.PI / 2, 0, 0], parent: g }); g.scale.setScalar(s); if (p) g.position.set(...p); parent?.add(g); return g }
export function doll(p?: V, parent?: THREE.Object3D) { const d = kid(true); d.scale.setScalar(0.45); if (p) d.position.set(...p); parent?.add(d); return d }
export function parasol(i: number, open = 1, p?: V, parent?: THREE.Object3D) { const g = new THREE.Group(); cyl(0.05, 0.05, 2.4, C.snow, { p: [0, 1.2, 0], parent: g, line: 0.02 }, 8); const top = group(g, [0, 2.4, 0]); for (let k = 0; k < 8; k++) { const m = make(geo('pw' + k, () => new THREE.ConeGeometry(1.25, 0.6, 3, 1, true, (k * Math.PI) / 4, Math.PI / 4)), k % 2 ? C.snow : PAP[i % 4], { parent: top, line: 0.02 }); (m.material as THREE.Material).side = THREE.DoubleSide } top.scale.set(open, 1 + (1 - open) * 1.6, open); ball(0.1, C.amber, { p: [0, 0.34, 0], parent: top }); if (p) g.position.set(...p); parent?.add(g); return g }
export const pallet = (p: V, parent: THREE.Object3D) => { const g = group(parent, p); box(1.5, 0.1, 1.2, C.wood, { p: [0, 0.2, 0], parent: g }); for (const x of [-0.6, 0, 0.6]) box(0.16, 0.16, 1.2, C.darkwood, { p: [x, 0.08, 0], parent: g, line: 0.015 }); return g }
export function rack(x: number, z: number, w: number, levels: number, o: { fill?: number; ry?: number; parent: THREE.Object3D; kind?: 'gift' | 'top'; seed?: number }) {
  const g = group(o.parent, [x, 0, z], o.ry ?? 0), h = levels * 1.25 + 0.2
  for (const sx of [-w / 2, w / 2]) for (const sz of [-0.45, 0.45]) box(0.12, h, 0.12, C.blue, { p: [sx, h / 2, sz], parent: g, line: 0.02, flat: true })
  for (let l = 0; l < levels; l++) {
    box(w + 0.1, 0.12, 1.05, C.orange, { p: [0, 0.25 + l * 1.25, 0], parent: g, line: 0.02, flat: true })
    const n = Math.floor(w / 0.85)
    for (let i = 0; i < n; i++) { const k = Math.abs(Math.sin((i + 1) * 12.9 + (l + 1) * 78.2 + (o.seed ?? 0) * 3.7)); if (k > (o.fill ?? 0.85)) continue; const px = -w / 2 + 0.5 + i * ((w - 1) / Math.max(1, n - 1)); if (o.kind === 'top') top(i + l, [px, 0.31 + l * 1.25, 0], g, 1.1); else gift(Math.floor(k * 70), 0.55 + (k * 10 % 1) * 0.22, [px, 0.31 + l * 1.25, 0], g, false) }
  }
  return g
}
export function lights(x1: number, x2: number, y: number, z: number, parent: THREE.Object3D, n = 14) { const cols = [C.red, C.amber, C.green, C.orange, C.ice]; for (let i = 0; i <= n; i++) { const u = i / n, sag = Math.abs(Math.sin(u * Math.PI * 3)) * 0.45; ball(0.1, cols[i % 5], { p: [x1 + (x2 - x1) * u, y - sag, z], parent, glow: 0.95, line: 0.015 }); if (i < n) { const v = (i + 1) / n, s2 = Math.abs(Math.sin(v * Math.PI * 3)) * 0.45, dx = (x2 - x1) / n, dy = sag - s2; box(Math.hypot(dx, dy), 0.025, 0.025, C.black, { p: [x1 + (x2 - x1) * (u + v) / 2, y - (sag + s2) / 2 + 0.05, z], r: [0, 0, Math.atan2(dy, dx)], parent, line: 0, flat: true }) } } }
export function pine(x: number, z: number, s: number, parent: THREE.Object3D, deco = false) { const g = group(parent, [x, 0, z]); cyl(0.2, 0.25, 0.6, C.darkwood, { p: [0, 0.3, 0], parent: g }, 8); for (let i = 0; i < 3; i++) { cyl(0.02, 1.15 - i * 0.28, 1.1, C.pine, { p: [0, 1.05 + i * 0.7, 0], parent: g }, 9); if (!deco) cyl(0.01, 0.5 - i * 0.12, 0.45, C.snow, { p: [0, 1.4 + i * 0.7, 0], parent: g, line: 0 }, 9) } if (deco) { for (let i = 0; i < 16; i++) { const a = i * 2.4, y = 0.75 + i * 0.125, r = 1.08 - i * 0.055; ball(0.1, PAP[i % 7], { p: [Math.cos(a) * r, y, Math.sin(a) * r], parent: g, glow: 0.5, line: 0.015 }) } star(0.42, C.amber, { p: [0, 3.3, -0.05], parent: g, glow: 0.9 }) } g.scale.setScalar(s); return g }
export function house(x: number, z: number, c: number, parent: THREE.Object3D, lit = true, s = 1) { const g = group(parent, [x, 0, z]); box(2, 1.7, 1.8, c, { p: [0, 0.85, 0], parent: g, flat: true }); const roof = cyl(0.02, 1.75, 1.2, C.snow, { p: [0, 2.3, 0], r: [0, Math.PI / 4, 0], parent: g }, 4); roof.scale.set(1.05, 1, 0.95); box(0.3, 0.7, 0.3, C.darkwood, { p: [0.6, 2.5, 0.2], parent: g }); box(0.5, 0.9, 0.08, C.darkwood, { p: [-0.4, 0.45, 0.92], parent: g }); box(0.5, 0.5, 0.08, lit ? C.amber : C.navy, { p: [0.45, 0.9, 0.92], parent: g, glow: lit ? 0.9 : 0 }); g.scale.setScalar(s); return g }
export function reindeer(p: V, parent: THREE.Object3D, red = false, ry = 0) {
  const g = group(parent, p, ry), c = 0x96633c; box(0.6, 0.62, 1.25, c, { p: [0, 1.05, 0], parent: g }); const legs = [[-0.2, 0.42], [0.2, 0.42], [-0.2, -0.42], [0.2, -0.42]].map(([x, z]) => { const l = group(g, [x, 0.78, z]); box(0.17, 0.78, 0.17, C.darkwood, { p: [0, -0.39, 0], parent: l }); return l })
  const h = group(g, [0, 1.45, 0.62]); box(0.3, 0.6, 0.3, c, { p: [0, 0, 0], r: [0.4, 0, 0], parent: h }); box(0.5, 0.46, 0.66, c, { p: [0, 0.42, 0.28], parent: h }); ball(0.13, red ? C.red : C.black, { p: [0, 0.42, 0.66], parent: h, glow: red ? 0.9 : 0 })
  for (const x of [-1, 1]) { const e = cyl(0.11, 0.11, 0.03, 0xffffff, { p: [x * 0.255, 0.52, 0.36], r: [0, 0, Math.PI / 2], parent: h, line: 0.015 }); ball(0.045, C.black, { p: [x * 0.275, 0.52, 0.38], parent: h, line: 0 }); e.receiveShadow = false; cyl(0.035, 0.05, 0.62, C.cream, { p: [x * 0.26, 0.92, 0.1], r: [0, 0, -x * 0.45], parent: h, line: 0.018 }, 7); cyl(0.03, 0.04, 0.32, C.cream, { p: [x * 0.46, 1.0, 0.1], r: [0, 0, -x * 1.2], parent: h, line: 0.018 }, 7) }
  ring(0.26, 0.06, C.red, { p: [0, -0.08, 0.05], r: [1.2, 0, 0], parent: h, line: 0.018 }); return Object.assign(g, { headG: h, legs })
}
export function sleigh(p: V, parent: THREE.Object3D, ry = 0, load = 0) { const g = group(parent, p, ry); box(1.5, 0.7, 2.4, C.red, { p: [0, 0.8, 0], parent: g }); box(1.5, 0.9, 0.25, C.red, { p: [0, 1.45, -1.15], r: [-0.2, 0, 0], parent: g }); box(1.6, 0.14, 2.5, C.amber, { p: [0, 1.15, 0], parent: g, line: 0.02 }); for (const x of [-0.6, 0.6]) { box(0.1, 0.1, 2.9, C.amber, { p: [x, 0.2, 0.1], parent: g }); ring(0.35, 0.05, C.amber, { p: [x, 0.55, 1.5], r: [0, Math.PI / 2, 0], parent: g, line: 0.02 }, Math.PI); for (const z of [-0.7, 0.7]) box(0.08, 0.3, 0.08, C.amber, { p: [x, 0.35, z], parent: g, line: 0.015 }) } for (let i = 0; i < load; i++) gift(i * 3 + 1, 0.55, [((i % 3) - 1) * 0.5, 1.15 + Math.floor(i / 6) * 0.45, (Math.floor(i / 3) % 2) * 0.6 - 0.5], g); return g }
export function truck(p: V, parent: THREE.Object3D, ry = 0, load = 2) {
  const g = group(parent, p, ry); box(2.2, 0.2, 5, C.black, { p: [0, 0.7, 0], parent: g }); box(0.1, 2.2, 3.5, C.snow, { p: [-1.05, 1.9, -0.75], parent: g, flat: true }); box(2.2, 0.1, 3.5, C.snow, { p: [0, 3.0, -0.75], parent: g, flat: true }); box(2.2, 2.2, 0.1, C.navy, { p: [0, 1.9, 1.0], parent: g, flat: true })
  const side = box(0.1, 2.2, 3.5, C.snow, { p: [1.05, 1.9, -0.75], parent: g, flat: true }); box(2.1, 1.7, 1.2, C.orange, { p: [0, 1.55, 1.75], parent: g }); box(1.8, 0.7, 0.06, C.ice, { p: [0, 1.95, 2.37], parent: g }); for (const x of [-0.7, 0.7]) ball(0.15, C.amber, { p: [x, 1.1, 2.36], parent: g, glow: 0.9 }); ball(0.2, C.red, { p: [0, 1.3, 2.45], parent: g, glow: 0.7 })
  const wheels = [-1.0, 1.0].flatMap(x => [-1.8, 1.6].map(z => { const w = group(g, [x, 0.45, z]); cyl(0.45, 0.45, 0.3, C.black, { r: [0, 0, Math.PI / 2], parent: w }); box(0.34, 0.5, 0.1, C.grey, { parent: w, line: 0 }); return w })); for (let i = 0; i < load; i++) gift(i * 2, 0.7, [(i % 2) * 0.9 - 0.45, 0.8, 0.5 - i * 0.2], g); return Object.assign(g, { side, wheels })
}
export function desk(p: V, parent: THREE.Object3D, w = 3) { const g = group(parent, p); box(w, 0.16, 1.2, C.wood, { p: [0, 1.15, 0], parent: g }); for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) box(0.16, 1.1, 1, C.darkwood, { p: [x, 0.55, 0], parent: g }); return g }

// ───────── Décors et lumière ─────────
export interface Stage { scene: THREE.Scene; cam: THREE.PerspectiveCamera; snow?: (t: number) => void }
export function stage(bg: number, o: { sun?: V; power?: number; amb?: number; tint?: number; fog?: [number, number] } = {}): Stage {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(bg); if (o.fog) scene.fog = new THREE.Fog(bg, ...o.fog)
  scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x4a3c66, o.amb ?? 1.5)); const d = new THREE.DirectionalLight(o.tint ?? 0xffe9c8, o.power ?? 2.6); d.position.set(...(o.sun ?? [6, 12, 9])); d.castShadow = true; d.shadow.mapSize.set(2048, 2048); d.shadow.bias = -0.0006; d.shadow.normalBias = 0.03
  Object.assign(d.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 50 }); scene.add(d); return { scene, cam: new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 120) }
}
function snowfall(s: Stage, area: number, n: number) { const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), new THREE.MeshBasicMaterial({ color: 0xffffff }), n), m = new THREE.Matrix4(); im.frustumCulled = false; s.scene.add(im); s.snow = t => { for (let i = 0; i < n; i++) { const a = Math.sin(i * 91.7) * 43758.5, f = a - Math.floor(a), b = Math.sin(i * 17.3) * 9631.1, h = b - Math.floor(b); m.setPosition((f - 0.5) * area + Math.sin(t + i) * 0.4, 11 - ((t * (1.2 + h) + h * 60 + f * 11) % 11), (h - 0.5) * area); im.setMatrixAt(i, m) } im.instanceMatrix.needsUpdate = true }; s.snow(0) }
export function inside(o: { racks?: boolean; open?: boolean; warm?: boolean; seed?: number } = {}) {
  const s = stage(0x14234d, { amb: 1.7, fog: [16, 46] }), sc = s.scene
  box(44, 0.2, o.open ? 140 : 40, 0x7d5a4a, { p: [0, -0.1, o.open ? -54 : -4], parent: sc, line: 0, flat: true }); for (let x = -20; x <= 20; x += 2) box(0.05, 0.02, 40, 0x5e4136, { p: [x, 0.005, -4], parent: sc, line: 0, flat: true })
  if (o.open) return s
  box(44, 11, 0.3, 0x24407f, { p: [0, 5.5, -9], parent: sc, line: 0, flat: true }); for (const x of [-9, 0, 9]) { box(3.2, 2.4, 0.2, 0x0b1430, { p: [x, 7, -8.8], parent: sc, flat: true }); cyl(0.5, 0.5, 0.1, C.snow, { p: [x + 0.7, 7.4, -8.68], r: [Math.PI / 2, 0, 0], parent: sc, glow: 0.8, line: 0 }); box(0.12, 2.4, 0.12, C.wood, { p: [x, 7, -8.65], parent: sc, line: 0.015, flat: true }); box(3.4, 0.3, 0.4, C.snow, { p: [x, 5.8, -8.6], parent: sc }) }
  lights(-14, 14, 5.4, -8.4, sc, 24); if (o.racks !== false) for (const x of [-8.5, -3, 3, 8.5]) rack(x, -7.2, 4.6, 3, { parent: sc, seed: (o.seed ?? 0) + x }); return s
}
export function outside(o: { dawn?: boolean } = {}) {
  const s = stage(o.dawn ? 0xf2a268 : C.night, { tint: o.dawn ? 0xffd9a0 : 0xbcd0ff, power: o.dawn ? 2.8 : 1.9, amb: o.dawn ? 1.7 : 1.35, fog: [26, 70] }), sc = s.scene
  box(140, 0.2, 140, o.dawn ? 0xffe6d6 : 0xcfdcf7, { p: [0, -0.1, -20], parent: sc, line: 0, flat: true }); for (const [x, z, r] of [[-22, -34, 12], [-4, -40, 16], [18, -36, 13], [34, -38, 15]]) cyl(0.1, r, r * 0.9, o.dawn ? 0xd98f86 : 0x3a5293, { p: [x, r * 0.45, z], parent: sc }, 5)
  cyl(2.6, 2.6, 0.1, o.dawn ? 0xfff0b8 : C.snow, { p: [11, o.dawn ? 8 : 14, -30], r: [Math.PI / 2, 0, 0], parent: sc, glow: 1, line: 0 }, 32).material = new THREE.MeshBasicMaterial({ color: o.dawn ? 0xfff0b8 : 0xf6f9ff, fog: false }); snowfall(s, 34, 260); return s
}
export function depot(p: V, parent: THREE.Object3D, name = 'ENTREPÔT', s = 1) { const g = group(parent, p); box(9, 4.2, 4, 0x2b4a94, { p: [0, 2.1, 0], parent: g, flat: true }); box(9.6, 0.5, 4.6, C.snow, { p: [0, 4.4, 0], parent: g }); sign(name, 4.6, 0.95, { p: [0, 3.45, 2.1], parent: g }); for (const x of [-2.7, 0, 2.7]) { box(1.9, 2.3, 0.1, C.orange, { p: [x, 1.15, 2.02], parent: g, flat: true }); for (const y of [0.5, 1, 1.5, 2]) box(1.8, 0.05, 0.04, 0xb9520a, { p: [x, y, 2.09], parent: g, line: 0, flat: true }) } lights(-4.6, 4.6, 4.3, 2.4, g, 12); g.scale.setScalar(s); return g }

export const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))
export const pop = (u: number) => (u <= 0 ? 0.001 : u >= 1 ? 1 : 1 + 2.7 * Math.pow(u - 1, 3) + 1.7 * Math.pow(u - 1, 2))
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u

// ───────── Les Loups de Noël ─────────
export const speedy = () => new Person({ suit: C.red, hatColor: C.red, trim: C.amber, legs: C.green, skin: C.skin, hair: C.amber, iris: '#2bb3a8' })
/** Loup déguisé en lutin : museau articulé, oreilles sous le bonnet, queue qui dépasse. */
export class Wolf extends Person {
  jaw = new THREE.Group(); tail = new THREE.Group()
  constructor(i = 0) {
    const fur = [0x59637a, 0x6d5a52, 0x4a4f66, 0x7a7f90][i % 4]
    super({ suit: [C.green, C.red, C.blue, C.purple][i % 4], hatColor: [C.green, C.red, C.blue, C.purple][i % 4], legs: C.black, skin: fur, hair: undefined, ears: false, freckles: false, iris: '#ffc145' })
    const h = this.head; box(0.5, 0.26, 0.5, fur, { p: [0, 0.3, 0.62], parent: h }); ball(0.1, C.black, { p: [0, 0.42, 0.88], parent: h, line: 0.012 }); this.jaw.position.set(0, 0.17, 0.45); h.add(this.jaw); box(0.42, 0.12, 0.42, 0x2b2230, { p: [0, -0.03, 0.18], parent: this.jaw, line: 0.018 })
    for (const x of [-0.16, 0.16]) cyl(0.05, 0.005, 0.16, C.snow, { p: [x, 0.14, 0.84], parent: h, line: 0.01 }, 6)
    for (const x of [-1, 1]) { cyl(0.01, 0.2, 0.5, fur, { p: [x * 0.46, 1.16, 0], r: [0, 0, -x * 0.32], parent: h }, 5); cyl(0.01, 0.1, 0.3, C.pink, { p: [x * 0.46, 1.12, 0.12], r: [0, 0, -x * 0.32], parent: h, line: 0 }, 5); box(0.2, 0.3, 0.2, fur, { p: [x * 0.56, 0.2, 0.2], r: [0, 0, x * 0.4], parent: h }) }
    this.tail.position.set(0, 0.95, -0.3); this.body.add(this.tail); box(0.22, 0.22, 0.9, fur, { p: [0, -0.1, -0.42], r: [0.5, 0, 0], parent: this.tail }); box(0.16, 0.16, 0.24, C.snow, { p: [0, -0.36, -0.86], r: [0.5, 0, 0], parent: this.tail })
  }
  snarl(t: number, v = 0) { this.setFace('angry'); this.jaw.rotation.x = 0.05 + v * 0.55; this.tail.rotation.y = Math.sin(t * 5) * 0.4; return this }
}
export const wolf = (i = 0) => new Wolf(i)
export const seer = () => { const p = new Person({ suit: C.purple, hat: 'none', ears: false, trim: C.amber, legs: C.purple, skin: C.tan, hair: 0x2a1a2e, lash: true, freckles: false, iris: '#7b4bd6', cape: 0x3c2a8a }); box(1.16, 0.2, 1.02, C.amber, { p: [0, 0.94, 0], parent: p.head }); ball(0.13, C.ice, { p: [0, 0.96, 0.54], parent: p.head, glow: 0.9, line: 0.015 }); box(1.16, 0.34, 0.98, 0x3c2a8a, { p: [0, 1.16, -0.04], parent: p.head }); for (const x of [-1, 1]) ring(0.13, 0.04, C.amber, { p: [x * 0.56, 0.2, 0], r: [0, 1.57, 0], parent: p.head, line: 0.012 }); return p }
export function crystal(p: V, parent: THREE.Object3D, r = 0.7) {
  const g = group(parent, p); cyl(r * 0.6, r * 0.85, r * 0.4, C.amber, { p: [0, r * 0.2, 0], parent: g }); const orb = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), new THREE.MeshBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.42, depthWrite: false })); orb.position.y = r * 1.25; g.add(orb)
  const rim = new THREE.Mesh(new THREE.SphereGeometry(r * 1.05, 32, 24), new THREE.MeshBasicMaterial({ color: 0x2745a8, side: THREE.BackSide })); rim.position.y = r * 1.25; g.add(rim); const motes = Array.from({ length: 14 }, (_, i) => star(r * 0.09, i % 2 ? C.amber : C.snow, { parent: g, glow: 1, line: 0 })), L = new THREE.PointLight(0x9fc4ff, 12, 12); L.position.y = r * 1.4; g.add(L)
  return Object.assign(g, { spin(t: number, k = 1) { motes.forEach((m, i) => { const a = t * (0.8 + (i % 3) * 0.4) + i, q = r * (0.25 + (i % 4) * 0.17); m.position.set(Math.cos(a) * q, r * 1.25 + Math.sin(a * 1.3 + i) * q * 0.8, Math.sin(a) * q); m.rotation.y = t * 3 + i }); (orb.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.25 * k + Math.sin(t * 4) * 0.08; L.intensity = 8 + 22 * k + Math.sin(t * 4) * 4 } })
}
export function tomb(text: string, p: V, parent: THREE.Object3D, ry = 0) { const g = group(parent, p, ry); box(1.5, 1.5, 0.35, C.grey, { p: [0, 0.75, 0], parent: g }); cyl(0.75, 0.75, 0.35, C.grey, { p: [0, 1.5, 0], r: [1.5708, 0, 0], parent: g }, 24); const t = canvasPlane(1.3, 1.1, 180, (c, W, H) => { c.fillStyle = '#0d1838'; c.textAlign = 'center'; c.textBaseline = 'middle'; const L = text.split('\n'); let s = H * 0.3; do { c.font = `800 ${s}px 'Archivo Variable'`; s *= 0.95 } while (Math.max(...L.map(l => c.measureText(l).width)) > W * 0.94); L.forEach((l, i) => c.fillText(l, W / 2, (H * (i + 0.6)) / L.length)) }); t.position.set(0, 1.15, 0.19); g.add(t); box(1.8, 0.2, 0.7, C.snow, { p: [0, 0.08, 0], parent: g, line: 0.02 }); return g }
/** Assombrit un décor : k = 1 normal, 0 noir. */
export function dimmer(s: Stage) { const Ls: [THREE.Light, number][] = []; s.scene.traverse(o => { const l = o as THREE.Light; if (l.isLight) Ls.push([l, l.intensity]) }); const bg = (s.scene.background as THREE.Color).clone(), fog = s.scene.fog as THREE.Fog | null; return (k: number) => { Ls.forEach(([l, i]) => { l.intensity = i * k }); (s.scene.background as THREE.Color).copy(bg).multiplyScalar(k); fog?.color.copy(bg).multiplyScalar(k) } }
