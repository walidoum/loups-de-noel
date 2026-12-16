/** Permet de reprendre la partie après un rechargement ou un téléphone verrouillé. */
const K = { host: 'loups.host', player: 'loups.player' }
export const load = <T,>(k: keyof typeof K): T | null => { try { return JSON.parse(localStorage.getItem(K[k]) ?? 'null') } catch { return null } }
export const save = (k: keyof typeof K, v: unknown) => { try { v ? localStorage.setItem(K[k], JSON.stringify(v)) : localStorage.removeItem(K[k]) } catch { /* navigation privée */ } }
export const fmt = (n: number) => n.toLocaleString('fr-FR')
