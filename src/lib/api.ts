import type { SupabaseClient } from '@supabase/supabase-js'
import type { Question, Reveal } from '../content/types'

export type Phase = 'lobby' | 'roles' | 'watch' | 'loups' | 'voyante' | 'sabotage' | 'question' | 'reveal' | 'twist' | 'debat' | 'vote' | 'verdict' | 'board' | 'fin'
export type Role = 'loup' | 'voyante' | 'villageois' | 'traitre'
export interface Verdict { tie: boolean; tally: { id: string; n: number }[]; out?: string | null; name?: string | null; role?: Role | null }
/** `role` n'est rempli que pour un joueur éliminé, ou une fois la partie finie : le serveur ne l'envoie jamais avant. */
export interface Player { id: string; name: string; alive: boolean; score: number; good: number; rank: number; role: Role | null }
export interface Move { n: number; k: 'sabotage' | 'muda' | 'outil' | 'loup' | 'innocent'; d: number; v: number }
export interface HostState {
  phase: Phase; step: number; night: number; qid: string | null; gauge: number; log: Move[]; clue: string[] | null; candidates: string[] | null; round: number; verdict: Verdict | null; outcome: 'village' | 'loups' | null; strict: boolean
  remaining: number | null; wolves: number; wolves_out: number; sabotage: number | null; rumor: string | null; players: Player[]; acted: number; stats: Record<string, { n: number; good: number; choices: number[][] }>
}
export interface PublicQuestion { id: string; prompt: string; options: string[]; seconds: number }
export interface PlayerState {
  phase: Phase; step: number; night: number; label: string; gauge: number; outcome: 'village' | 'loups' | null; round: number; remaining: number | null; id: string; name: string; alive: boolean; score: number; rank: number; good: number
  role: Role | null; done: boolean; people: { id: string; name: string; alive: boolean; role: Role | null }[]; question: PublicQuestion | null; choice: number[] | null
  results: { reveal: Reveal; answered: boolean; correct: boolean; points: number }[] | null; clue: string[] | null; candidates: string[] | null; verdict: Verdict | null; votes: { night: number; name: string; wolf: boolean | null }[]; bonus: number | null
  pack: string[] | null; chat: { id: number; who: string; msg: string }[] | null; visions: { night: number; name: string; wolf: boolean }[] | null; omen: boolean; rumor_used: boolean | null
}
export interface HostAuth { code: string; token: string }
export interface PlayerAuth { id: string; code: string; token: string; name: string }

export class ApiError extends Error { constructor(public code: string) { super(code) } }
const MESSAGES: Record<string, string> = {
  GAME_NOT_FOUND: "Aucune partie avec ce code. Vérifiez les 4 lettres à l'écran.", NAME_TAKEN: 'Ce pseudo est déjà pris dans la partie. Essayez-en un autre.',
  NAME_INVALID: 'Le pseudo doit avoir entre 2 et 16 caractères.', GAME_FULL: 'La partie est complète (120 joueurs).', PIN_WRONG: 'Code animateur incorrect.',
  PIN_UNSET: "Le code animateur n'a pas encore été défini dans Supabase (voir README, étape 2).", TOO_LATE: 'Temps écoulé.', ALREADY_ANSWERED: 'Choix déjà enregistré.', NOT_ENOUGH_PLAYERS: 'Il faut au moins 6 joueurs.', ELIMINATED: 'Vous avez été éliminé.', BAD_TARGET: 'Choix impossible.', FORBIDDEN: 'Action impossible.', TOO_FAST: 'Doucement ! Un message à la fois.', BAD_MESSAGE: '80 caractères maximum.', GAME_STARTED: 'La partie est déjà terminée ou commencée.',
  PLAYER_UNKNOWN: "Cette partie n'existe plus, ou vous en avez été retiré.", HOST_DENIED: "Cette partie n'existe plus.", NETWORK: 'Connexion perdue. Nouvel essai en cours…',
  NOT_CONFIGURED: "Le jeu n'est pas encore relié à sa base de données.", TIMEOUT: 'Le serveur met trop de temps à répondre.',
}
export const explain = (e: unknown) => MESSAGES[e instanceof ApiError ? e.code : ''] ?? 'Une erreur est survenue. Réessayez.'

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined, KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const remote = Boolean(URL_ && KEY)
let client: Promise<SupabaseClient> | null = null
const supabase = () => (client ??= import('@supabase/supabase-js').then(m => m.createClient(URL_!, KEY!, { auth: { persistSession: false, autoRefreshToken: false } })))

let local: Promise<{ lanUrl: string | null } | null> | null = null
const localInfo = () => (local ??= fetch('/local/info').then(r => r.json()).then(j => (j.local ? j : null)).catch(() => null))

/** Adresse que les téléphones doivent ouvrir. En local, « localhost » est remplacé par l'adresse Wi-Fi de l'ordinateur. */
export async function publicUrl() {
  const here = location.origin + location.pathname
  if (remote || !/^(localhost|127\.)/.test(location.hostname)) return here
  return (await localInfo())?.lanUrl ?? here
}
export async function backendReady() { return remote || Boolean(await localInfo()) }

async function rpc<T>(fn: string, args: object): Promise<T> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000)
  try {
    const r = await fetch(remote ? `${URL_!.replace(/\/$/, '')}/rest/v1/rpc/${fn}` : `/local/rpc/${fn}`, {
      method: 'POST', signal: ctl.signal, body: JSON.stringify(args),
      headers: { 'content-type': 'application/json', ...(remote ? { apikey: KEY!, ...(KEY!.startsWith('eyJ') ? { authorization: `Bearer ${KEY}` } : {}) } : {}) },
    })
    if (r.ok) return (await r.json()) as T
    const body = await r.json().catch(() => ({}))
    throw new ApiError(body.message in MESSAGES ? body.message : !remote && r.status === 404 ? 'NOT_CONFIGURED' : 'SERVER')
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError((e as Error).name === 'AbortError' ? 'TIMEOUT' : 'NETWORK')
  } finally { clearTimeout(timer) }
}
/** Réessaie après une micro-coupure. Réservé aux appels sans risque s'ils arrivent deux fois. */
async function sure<T>(fn: string, args: object): Promise<T> {
  for (let i = 0; ; i++) try { return await rpc<T>(fn, args) } catch (e) {
    if (i >= 3 || !(e instanceof ApiError) || !['NETWORK', 'TIMEOUT', 'SERVER'].includes(e.code)) throw e
    await new Promise(r => setTimeout(r, 300 * (i + 1)))
  }
}
/** Choix d'un joueur : réessayé après une coupure. Le serveur n'en garde qu'un, un doublon vaut donc confirmation. */
const once = (fn: string, args: object) => sure(fn, args).catch(e => { if (!(e instanceof ApiError && e.code === 'ALREADY_ANSWERED')) throw e })
const H = (a: HostAuth) => ({ p_code: a.code, p_token: a.token })
export const api = {
  create: (pin: string, q: Question[], strict: boolean) => rpc<HostAuth>('lw_create', { p_pin: pin, p_questions: q, p_strict: strict }),
  host: (a: HostAuth) => rpc<HostState>('lw_host_state', H(a)),
  step: (a: HostAuth, step: number, phase: Phase, night: number, label: string, seconds: number) => sure<HostState>('lw_host_step', { ...H(a), p_step: step, p_phase: phase, p_night: night, p_label: label, p_seconds: seconds }),
  reset: (a: HostAuth, q: Question[], strict: boolean) => rpc<HostState>('lw_reset', { ...H(a), p_questions: q, p_strict: strict }),
  kick: (a: HostAuth, id: string) => rpc<HostState>('lw_kick', { ...H(a), p_player: id }),
  join: (code: string, name: string) => rpc<PlayerAuth>('lw_join', { p_code: code, p_name: name }),
  player: (a: PlayerAuth) => rpc<PlayerState>('lw_state', H(a)),
  answer: (a: PlayerAuth, qid: string, choice: number) => once('lw_answer', { ...H(a), p_qid: qid, p_choice: [choice] }),
  act: (a: PlayerAuth, kind: 'loups' | 'voyante' | 'vote' | 'rumeur', target: string | null, choice: number | null = null) => once('lw_act', { ...H(a), p_kind: kind, p_target: target, p_choice: choice }),
  say: (a: PlayerAuth, msg: string) => rpc('lw_say', { ...H(a), p_msg: msg }),
}

/**
 * Signal « la partie a avancé ». Il ne transporte aucune donnée : chaque écran relit ensuite l'état officiel en base.
 * Si le temps réel tombe, la relecture périodique prend le relais.
 */
export function live(code: string, onSync: () => void) {
  let stop = () => {}, closed = false, send = () => {}
  if (remote) supabase().then(sb => {
    if (closed) return
    const ch = sb.channel(`loups:${code}`, { config: { broadcast: { self: false } } }).on('broadcast', { event: 'sync' }, onSync)
    let up = false; ch.subscribe(s => { up = s === 'SUBSCRIBED' })
    send = () => { if (up) void ch.send({ type: 'broadcast', event: 'sync', payload: {} }) }
    stop = () => { void sb.removeChannel(ch) }
  }).catch(() => {})
  else if (typeof EventSource !== 'undefined') { const es = new EventSource(`/local/events?code=${code}`); es.onmessage = onSync; stop = () => es.close() }
  return { notify: () => send(), close: () => { closed = true; stop() } }
}
