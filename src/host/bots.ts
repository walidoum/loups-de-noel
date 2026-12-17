import { PlayerAuth, PlayerState, api } from '../lib/api'
import { questions } from '../content/questions'
// Habitants simulés, lancés depuis l'écran animateur pour essayer le jeu sans groupe. Ils passent par les mêmes fonctions qu'un téléphone
// et ne connaissent que ce que le serveur leur envoie.
const NAMES = 'Léa Tom Inès Adam Sarah Yanis Chloé Hugo Lina Noah Emma Rayan Jade Louis Nora Paul Maya Élias Zoé Sacha'.split(' ')
const wait = (ms: number) => new Promise(r => setTimeout(r, ms)), pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
let alive = true, count = 0
export const stopBots = () => { alive = false }
export async function addBots(code: string, n: number, taken: string[]) {
  alive = true; const free = NAMES.filter(x => !taken.some(t => t.toLowerCase() === x.toLowerCase())); let made = 0
  for (const name of free.slice(0, n)) { try { const a = await api.join(code, name); made++; void run({ ...a, name }) } catch { /* nom pris : on passe */ } }
  return made
}
async function run(a: PlayerAuth) {
  count++; const done = new Set<string>(), skill = 0.45 + Math.random() * 0.45
  while (alive) {
    await wait(1300 + Math.random() * 900); let s: PlayerState
    try { s = await api.player(a) } catch (e) { if ((e as Error).message === 'PLAYER_UNKNOWN') break; continue }
    if (s.phase === 'lobby') done.clear()
    const key = `${s.night}${s.phase}${s.round}${s.question?.id ?? ''}`; if (done.has(key) || !['loups', 'voyante', 'question', 'vote'].includes(s.phase) || (s.remaining ?? 0) < 900) continue
    done.add(key); await wait(Math.random() * Math.min(4000, (s.remaining ?? 0) - 700))
    const others = s.people.filter(x => x.alive && x.id !== s.id)
    try {
      if (s.phase === 'question' && s.question) await api.answer(a, s.question.id, Math.random() < skill ? questions[s.question.id].correct[0] : Math.floor(Math.random() * 4))
      if (!s.alive || !others.length) continue
      if (s.phase === 'loups') { if (s.role === 'loup' && Math.random() < 0.3) await api.say(a, pick(['On accuse qui ?', 'Faites semblant de douter'])).catch(() => {}); await api.act(a, 'loups', null, Math.floor(Math.random() * 3)) }
      if (s.phase === 'voyante') await api.act(a, 'voyante', pick(others).id)
      if (s.phase === 'vote') {
        const seen = s.visions?.find(v => v.wolf && others.some(o => o.name === v.name)), pool = others.filter(o => (s.round === 2 ? s.candidates : s.clue)?.includes(o.id)), fair = s.role === 'loup' ? pool.filter(o => !s.pack?.includes(o.name)) : pool
        const t = seen && s.round === 1 ? others.find(o => o.name === seen.name)! : pick(fair.length ? fair : pool.length ? pool : others); await api.act(a, 'vote', t.id)
      }
    } catch { /* trop tard ou déjà fait : rien de grave */ }
  }
  count--
}
