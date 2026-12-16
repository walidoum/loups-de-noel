// Habitants simulés, pour répéter avant la présentation. Chaque robot joue son vrai rôle, reçu du serveur comme un téléphone.
//   npm run bots -- ABCD 20                              serveur local (npm run local)
//   VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... npm run bots -- ABCD 20      vraie base Supabase
import { existsSync, readFileSync } from 'node:fs'
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split('\n')) { const m = /^(VITE_\w+)=(.*)$/.exec(l.trim()); if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, '') }
const [code, count = '12'] = process.argv.slice(2); if (!code) { console.error('Usage : npm run bots -- CODE [nombre]'); process.exit(1) }
const U = process.env.LOCAL ? null : process.env.VITE_SUPABASE_URL, K = process.env.VITE_SUPABASE_ANON_KEY, local = process.env.LOCAL || 'http://localhost:4181'
const lat = []; let errors = 0, acts = 0, finals = 0
const rpc = async (fn, a) => { const t = performance.now(), r = await fetch(U ? `${U.replace(/\/$/, '')}/rest/v1/rpc/${fn}` : `${local}/local/rpc/${fn}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(U ? { apikey: K, ...(K.startsWith('eyJ') ? { authorization: `Bearer ${K}` } : {}) } : {}) }, body: JSON.stringify(a) }); lat.push(performance.now() - t); const j = await r.json(); if (!r.ok) throw new Error(j.message); return j }
const wait = ms => new Promise(r => setTimeout(r, ms)), pick = a => a[Math.floor(Math.random() * a.length)], NAMES = 'Léa Tom Inès Adam Sarah Yanis Chloé Hugo Lina Noah Emma Rayan Jade Louis Nora Paul Maya Élias Zoé Sacha Alice Karim Manon Théo Aya Jules Rose Omar Anna Lucas Mila Enzo Iris Samy Lou Victor Nina Malik Clara Axel'.split(' ')
const GOOD = { n1a: 2, n1b: 1, n2a: 0, n2b: 3, n3a: 1, n3b: 2, n4aA: 3, n4bA: 1, n4aB: 0, n4bB: 2 }
async function bot(i) {
  const name = (NAMES[i % NAMES.length] + (i >= NAMES.length ? i : '')).slice(0, 16), p = await rpc('lw_join', { p_code: code, p_name: name }), A = { p_code: code, p_token: p.token }, done = new Set(), skill = 0.45 + Math.random() * 0.45
  const act = async (kind, target, choice = null) => { try { await rpc('lw_act', { ...A, p_kind: kind, p_target: target, p_choice: choice }); acts++ } catch (e) { if (!/TOO_LATE|ALREADY|BAD_TARGET|ELIMINATED/.test(e.message)) { errors++; console.error(kind, e.message) } } }
  for (;;) {
    await wait(1200 + Math.random() * 900); let s; try { s = await rpc('lw_state', A) } catch (e) { if (/PLAYER_UNKNOWN/.test(e.message)) return; errors++; continue }
    if (s.phase === 'lobby') done.clear(); if (s.outcome) { if (!done.has('fin')) { done.add('fin'); finals++ } if (process.env.ONCE) return; continue }
    const key = `${s.night}${s.phase}${s.round}${s.question?.id ?? ''}`, others = s.people.filter(x => x.alive && x.id !== s.id); if (done.has(key)) continue
    if (['loups', 'voyante', 'question', 'vote'].includes(s.phase)) { if (s.remaining < 700) continue; done.add(key); await wait(Math.random() * Math.min(4500, s.remaining - 600)) } else continue
    if (s.phase === 'question') { try { await rpc('lw_answer', { ...A, p_qid: s.question.id, p_choice: [Math.random() < skill ? GOOD[s.question.id] : Math.floor(Math.random() * 4)] }); acts++ } catch (e) { if (!/TOO_LATE/.test(e.message)) errors++ } continue }
    if (!s.alive || !others.length) continue
    if (s.phase === 'loups') { if (s.role === 'loup' && Math.random() < 0.4) await rpc('lw_say', { ...A, p_msg: pick(['On accuse qui ?', 'Faites semblant de douter']) }).catch(() => {}); await act('loups', null, Math.floor(Math.random() * 3)) }
    if (s.phase === 'voyante') await act('voyante', pick(others).id)
    if (s.phase === 'vote') { const seen = s.visions?.find(v => v.wolf && others.some(o => o.name === v.name)), pool = others.filter(o => (s.round === 2 ? s.candidates : s.clue)?.includes(o.id)), fair = s.role === 'loup' ? pool.filter(o => !s.pack.includes(o.name)) : pool; const t = seen && s.round === 1 ? others.find(o => o.name === seen.name) : pick(fair.length ? fair : pool.length ? pool : others); await act('vote', t.id) }
  }
}
const all = []; for (let i = 0; i < Number(count); i++) { all.push(bot(i).catch(e => { errors++; console.error(e.message) })); await wait(120) }
console.log(`${count} habitants simulés dans la partie ${code}. Ctrl+C pour arrêter.`)
const report = () => { const s = [...lat].sort((a, b) => a - b); console.log(`actions : ${acts}, erreurs : ${errors}, arrivés à la fin : ${finals}, réponse médiane ${s[s.length >> 1]?.toFixed(0)} ms, 95e centile ${s[Math.floor(s.length * 0.95)]?.toFixed(0)} ms`) }
const iv = setInterval(report, 60000); await Promise.all(all); clearInterval(iv); report()
