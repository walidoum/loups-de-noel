import { nightQuestions } from './questions'
import type { Night, Step, Variant } from './types'
export const TOTAL = 600
export const ACTS = [{ id: 'intro', label: 'Rôles', start: 0 }, { id: 'depot', label: 'Jauge', start: 60 }, { id: 'n1', label: 'Nuit 1', start: 90 }, { id: 'n2', label: 'Nuit 2', start: 195 }, { id: 'n3', label: 'Nuit 3', start: 315 }, { id: 'n4', label: 'Nuit 4', start: 435 }, { id: 'fin', label: 'Final', start: 555 }]
export const NIGHTS: Record<Night, { title: string; titleB?: string }> = { 1: { title: 'Le lutin aux jambes épuisées' }, 2: { title: 'Le cimetière des palettes' }, 3: { title: 'Les camions fantômes' }, 4: { title: 'Noël est en danger' } }
/** Durées en secondes. Total : 600. Les étapes `flex` se raccourcissent seules si un second tour a pris du retard. */
export function scenario(v: Variant): Step[] {
  const Q = nightQuestions(v)
  const night = (n: Night, d: { l: number; s: number; v: number; qa: number; qb: number; r: number; tw?: number; deb: number; vote: number; ver: number; board?: number }): Step[] => {
    const a = { act: 'n' + n, n }
    return [{ ...a, kind: 'loups', seconds: d.l }, { ...a, kind: 'voyante', seconds: d.s }, { ...a, kind: 'sabotage', media: n === 4 ? 'n4' + v.toLowerCase() : 'n' + n, seconds: d.v },
      { ...a, kind: 'question', q: Q[n][0], seconds: d.qa }, { ...a, kind: 'question', q: Q[n][1], seconds: d.qb }, { ...a, kind: 'reveal', qs: Q[n], seconds: d.r, flex: 8 },
      ...(d.tw ? [{ ...a, kind: 'twist', media: 'traitre', seconds: d.tw } as Step] : []), { ...a, kind: 'debat', seconds: d.deb, flex: 9 }, { ...a, kind: 'vote', seconds: d.vote }, { ...a, kind: 'verdict', seconds: d.ver, flex: 7 },
      ...(d.board ? [{ ...a, kind: 'board', seconds: d.board, flex: 3 } as Step] : [])]
  }
  return [
    { kind: 'video', media: 'intro', act: 'intro', n: 0, seconds: 20 }, { kind: 'roles', act: 'intro', n: 0, seconds: 22 }, { kind: 'rules', act: 'intro', n: 0, seconds: 18 }, { kind: 'gauge', act: 'depot', n: 0, seconds: 30, flex: 15 },
    ...night(1, { l: 10, s: 8, v: 14, qa: 11, qb: 11, r: 12, deb: 13, vote: 11, ver: 10, board: 5 }),
    ...night(2, { l: 10, s: 8, v: 14, qa: 11, qb: 11, r: 12, tw: 12, deb: 14, vote: 11, ver: 11, board: 6 }),
    ...night(3, { l: 10, s: 8, v: 14, qa: 13, qb: 13, r: 13, deb: 19, vote: 12, ver: 11, board: 7 }),
    ...night(4, { l: 10, s: 8, v: 16, qa: 13, qb: 13, r: 13, deb: 22, vote: 13, ver: 12 }),
    { kind: 'ending', act: 'fin', n: 4, seconds: 11 }, { kind: 'unveil', act: 'fin', n: 4, seconds: 9 }, { kind: 'bilan', act: 'fin', n: 4, seconds: 14 }, { kind: 'podium', act: 'fin', n: 4, seconds: 11 },
  ]
}
/** Indicateurs fictifs. La valeur « après » n'est atteinte que si le village a trouvé l'outil Lean de la nuit correspondante. */
export const KPIS = [
  { n: 1 as Night, label: 'Distance de Speedy', unit: 'km par nuit', before: 14, after: 4, tool: '5S et slotting ABC*' },
  { n: 2 as Night, label: 'Palettes endormies', unit: 'palettes', before: 480, after: 60, tool: 'Flux tiré, Kanban' },
  { n: 3 as Night, label: "Attente d'un camion", unit: 'minutes', before: 180, after: 20, tool: 'Heijunka, milk run*, cross-docking*' },
  { n: 4 as Night, label: 'Cadeaux prêts à temps', unit: '%', before: 58, after: 97, tool: 'Valeur client ou Jidoka' },
]
export const SABOTAGES = [{ name: "Brouiller les traces", hint: "L'indice du Père Noël visera deux suspects de plus" }, { name: 'Couper les micros', hint: 'Le débat durera cinq secondes de moins' }, { name: "Geler l'entrepôt", hint: 'La jauge perd 15 % au lieu de 10 %' }]
export const DREAMS = [{ name: 'Faire une ronde', hint: 'Vérifier les quais' }, { name: 'Boire un chocolat', hint: 'Garder des forces' }, { name: 'Compter les rennes', hint: 'Neuf, normalement' }]
export const QUICK = ['On accuse qui ?', 'Votez comme moi', 'Faites semblant de douter', 'On se sépare']
/** Messages secrets du traître, nuit après nuit. */
export const TRAITOR: Record<number, string> = { 2: "Vous travaillez pour les loups, mais vous ne savez pas qui ils sont. Semez le doute dès maintenant.", 3: "Le village est fragile. Faites éliminer un innocent : 400 points pour vous.", 4: 'Dernière nuit. Si les loups gagnent, vous gagnez avec eux.' }
