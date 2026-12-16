import { useEffect, useRef, useState } from 'react'
import type { Role } from '../lib/api'
export const LETTERS = ['A', 'B', 'C', 'D']
export const Logo = ({ small }: { small?: boolean }) => <div className={'logo' + (small ? ' small' : '')}><span>Les</span><b>Loups de Noël</b><em>Sauvez l'entrepôt du Père Noël</em></div>
export const ROLE: Record<Role, { name: string; goal: string; art: string }> = {
  loup: { name: 'Loup de Noël', goal: 'Sabotez sans vous faire démasquer.', art: 'loup' }, voyante: { name: 'Voyante du pôle', goal: 'Chaque nuit, découvrez un secret.', art: 'voyante' },
  villageois: { name: 'Lutin du village', goal: 'Trouvez les gaspillages et les loups.', art: 'villageois' }, traitre: { name: 'Traître du Conseil', goal: 'Aidez les loups sans vous trahir.', art: 'traitre' } }
export const roleArt = (r: Role) => `${import.meta.env.BASE_URL}media/role-${ROLE[r].art}.jpg`
export const LEVELS = [{ min: 71, id: '100', text: 'Les lutins sont heureux' }, { min: 41, id: '70', text: 'Les retards commencent' }, { min: 21, id: '40', text: "L'entrepôt panique" }, { min: 1, id: '20', text: 'Le Père Noël perd espoir' }, { min: 0, id: '0', text: "Tout s'écroule" }]
export const levelOf = (g: number) => LEVELS.findIndex(l => g >= l.min)
export const stateArt = (k: number) => `${import.meta.env.BASE_URL}media/etat-${LEVELS[k].id}.jpg`
export const Snow = ({ n = 36 }: { n?: number }) => <div className="snow" aria-hidden>{Array.from({ length: n }, (_, i) => <i key={i} style={{ left: `${(i * 37.7) % 100}%`, animationDelay: `${-(i * 1.73) % 14}s`, animationDuration: `${9 + (i % 6) * 1.6}s`, opacity: 0.25 + (i % 4) * 0.15, transform: `scale(${0.6 + (i % 3) * 0.4})` }} />)}</div>
/** Compteur qui défile jusqu'à la valeur. */
export function Count({ to, ms = 900, dec = 0 }: { to: number; ms?: number; dec?: number }) {
  const [v, set] = useState(to), from = useRef(to)
  useEffect(() => { const a = from.current, t0 = performance.now(); if (a === to) return; let r = 0; const f = (t: number) => { const u = Math.min(1, (t - t0) / ms), e = 1 - (1 - u) ** 3; from.current = a + (to - a) * e; set(from.current); if (u < 1) r = requestAnimationFrame(f) }; r = requestAnimationFrame(f); return () => cancelAnimationFrame(r) }, [to, ms])
  return <>{v.toLocaleString('fr-FR', { maximumFractionDigits: dec, minimumFractionDigits: dec })}</>
}
/** Temps restant, calculé depuis la durée donnée par le serveur : insensible aux horloges des téléphones. */
export function useCountdown(remaining: number | null | undefined, key: string | null | undefined) {
  const end = useRef(0), [left, set] = useState(remaining ?? 0)
  useEffect(() => { if (remaining == null) return; end.current = performance.now() + remaining; set(remaining); const t = setInterval(() => set(Math.max(0, end.current - performance.now())), 100); return () => clearInterval(t) }, [remaining, key])
  return left
}
