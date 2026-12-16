export interface Reveal { answer: string; concept: string; why: string; fix: string; source: string }
/** Envoyé au serveur à la création. `correct` et `reveal` ne partent vers les téléphones qu'à la révélation. */
export interface Question { id: string; prompt: string; options: string[]; seconds: number; points: number; correct: [number]; reveal: Reveal }
export type Night = 1 | 2 | 3 | 4
export type Variant = 'A' | 'B'
/** `flex` : durée minimale de l'étape quand la partie a pris du retard. */
export type Step = { seconds: number; act: string; n: 0 | Night; flex?: number } & (
  | { kind: 'video' | 'sabotage' | 'twist'; media: string }
  | { kind: 'roles' | 'rules' | 'gauge' | 'loups' | 'voyante' | 'debat' | 'vote' | 'verdict' | 'board' | 'ending' | 'unveil' | 'bilan' | 'podium' }
  | { kind: 'question'; q: string }
  | { kind: 'reveal'; qs: [string, string] })
