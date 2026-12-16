import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
// @ts-expect-error module JS sans types
import { openDb } from '../server/db.mjs'
import { ACTS, TOTAL, scenario } from '../src/content/scenario'
import { questionsFor } from '../src/content/questions'
import narration from '../src/content/narration.json'

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any
const db = await openDb('test-pin'), qs = questionsFor('A')
async function game(n: number, strict = false) {
  const g = await db.rpc('lw_create', { p_pin: 'test-pin', p_questions: qs, p_strict: strict }), H = { p_code: g.code, p_token: g.token }; let k = 0
  const P: Any[] = []; for (let i = 0; i < n; i++) { const p = await db.rpc('lw_join', { p_code: g.code, p_name: 'Joueur ' + i }); P.push({ ...p, A: { p_code: g.code, p_token: p.token } }) }
  const step = (phase: string, night: number, label = '', seconds = 30, at = k++) => db.rpc('lw_host_step', { ...H, p_step: at, p_phase: phase, p_night: night, p_label: label, p_seconds: seconds })
  const me = (p: Any) => db.rpc('lw_state', p.A), act = (p: Any, kind: string, target: string | null, choice: number | null = null) => db.rpc('lw_act', { ...p.A, p_kind: kind, p_target: target, p_choice: choice })
  const roles = async () => { for (const p of P) { const s = await me(p); p.role = s.role } return { W: P.filter(p => p.role === 'loup'), S: P.find(p => p.role === 'voyante'), V: P.filter(p => p.role === 'villageois') } }
  const secret = async () => { await db.raw.exec('reset role'); const r = (await db.raw.query('select id, role, traitor, alive from public.lw_players where code = $1', [g.code])).rows; await db.raw.exec('set role anon'); return r as Any[] }
  const expire = async () => { await db.raw.exec('reset role'); await db.raw.query("update public.lw_games set ends_at = now() - interval '5 seconds' where code = $1", [g.code]); await db.raw.exec('set role anon') }
  return { H, P, step, me, act, roles, secret, expire, host: () => db.rpc('lw_host_state', H) }
}

for (const v of ['A', 'B'] as const) test(`scénario ${v} : 600 secondes, actes calés, contenu cohérent`, () => {
  let t = 0; const starts: Record<string, number> = {}; const ids = questionsFor(v).map(q => q.id)
  for (const s of scenario(v)) { starts[s.act] ??= t; t += s.seconds; if ('media' in s) assert.ok(s.media in narration, s.media); if (s.kind === 'question') assert.ok(ids.includes(s.q)) }
  assert.equal(t, TOTAL); for (const a of ACTS) assert.equal(starts[a.id], a.start, a.id)
  assert.equal(new Set(questionsFor(v).map(q => q.correct[0])).size, 4, 'bonnes réponses réparties')
})

test('nombre de loups selon la taille du groupe', async () => {
  for (const [n, w] of [[6, 2], [8, 2], [9, 3], [13, 3], [14, 4], [30, 4]]) { const g = await game(n); await g.step('roles', 0); const r = await g.roles(); assert.equal(r.W.length, w, `${n} joueurs`); assert.ok(r.S); assert.equal(r.V.length, n - w - 1); const s = await g.secret(); assert.equal(s.filter(x => x.traitor).length, 1); assert.ok(s.find(x => x.traitor).role === 'villageois') }
  const g = await game(5); await assert.rejects(g.step('roles', 0), /NOT_ENOUGH/)
})

test('aucun rôle ne fuit vers les autres joueurs ni vers l\'écran animateur', async () => {
  const g = await game(14); await g.step('roles', 0); const r = await g.roles(), sec = await g.secret(), traitor = g.P.find(p => p.id === sec.find(x => x.traitor).id)
  await g.step('loups', 1); for (const w of r.W) await g.act(w, 'loups', null, 0); await g.act(r.V[0], 'loups', null, 1); await db.rpc('lw_say', { ...r.W[0].A, p_msg: 'SECRET-MEUTE' })
  await g.step('voyante', 1); await g.act(r.S, 'voyante', r.W[0].id); await g.act(r.V[0], 'voyante', r.W[0].id)
  for (const phase of ['voyante', 'sabotage', 'debat', 'vote']) {
    if (phase !== 'voyante') await g.step(phase, 1)
    const h = JSON.stringify(await g.host()); assert.ok(!/"role":"|SECRET|vision|traitor|traitre/.test(h), 'animateur : ' + phase)
    for (const p of [...r.V, r.S]) {
      const s = await g.me(p), j = JSON.stringify(s); assert.ok(!j.includes('SECRET-MEUTE')); assert.equal(s.pack, null); assert.equal(s.chat, null); assert.ok(s.people.every((x: Any) => x.role === null))
      if (p !== r.S) { assert.equal(s.visions, null); assert.equal(s.role, 'villageois'); assert.equal(s.omen, false) } // le traître lui-même ne sait rien avant la nuit 2
    }
    for (const w of r.W) { const s = await g.me(w); assert.equal(s.pack.length, 3); assert.equal(s.visions, null) }
  }
  const S = await g.me(r.S); assert.deepEqual(S.visions, [{ night: 1, name: r.W[0].name, wolf: true }])
  assert.ok(!('visions' in (await g.host()))); assert.equal((await g.me(traitor)).rumor_used, null)
  await assert.rejects(db.rpc('lw_say', { ...r.V[0].A, p_msg: 'coucou' }), /FORBIDDEN/)
  // accès direct aux tables et fonctions internes refusé au navigateur
  for (const sql of ['select * from public.lw_players', 'select * from public.lw_actions', 'select * from public.lw_chat', "select public.lw_deal('AAAA')", "select public.lw_ranking('AAAA', true)", "select public.lw_set_host_pin('pirate')"]) await assert.rejects(db.raw.query(sql), /permission denied/, sql)
  await assert.rejects(db.rpc('lw_host_state', { p_code: g.H.p_code, p_token: r.V[0].token }), /HOST_DENIED/)
})

test('énigme, jauge, indice, idempotence', async () => {
  const g = await game(10); await g.step('roles', 0); const r = await g.roles(); await g.step('loups', 1); for (const w of r.W) await g.act(w, 'loups', null, 2); await assert.rejects(g.act(r.W[0], 'loups', null, 1), /ALREADY/)
  await g.step('voyante', 1); await g.act(r.S, 'voyante', r.V[0].id); await assert.rejects(g.act(r.S, 'voyante', r.V[1].id), /ALREADY/)
  let h = await g.step('sabotage', 1, '', 13, 50); assert.equal(h.gauge, 85); h = await g.step('sabotage', 1, '', 13, 50); assert.equal(h.gauge, 85)
  await g.step('question', 1, 'n1a'); const q = (await g.me(r.V[0])).question; assert.ok(q.prompt && !('correct' in q) && !('reveal' in q))
  for (const p of g.P) await db.rpc('lw_answer', { ...p.A, p_qid: 'n1a', p_choice: [2] }); await assert.rejects(db.rpc('lw_answer', { ...g.P[0].A, p_qid: 'n1a', p_choice: [1] }), /ALREADY/); await assert.rejects(db.rpc('lw_answer', { ...g.P[0].A, p_qid: 'n1b', p_choice: [1] }), /TOO_LATE/)
  assert.equal((await g.me(g.P[0])).score, 0, 'score caché avant la révélation')
  await g.step('question', 1, 'n1b'); for (const [i, p] of g.P.entries()) await db.rpc('lw_answer', { ...p.A, p_qid: 'n1b', p_choice: [i < 5 ? 1 : 0] })
  h = await g.step('reveal', 1, 'n1a,n1b'); assert.equal(h.gauge, 100); assert.equal(h.clue.length, 3); assert.equal(h.clue.filter((id: string) => r.W.some(w => w.id === id)).length, 1)
  const s = await g.me(g.P[0]); assert.equal(s.results.length, 2); assert.ok(s.results[0].correct && s.score >= 1200)
})

test('votes : égalité, second tour, élimination, éliminé spectateur', async () => {
  const g = await game(8); await g.step('roles', 0); const r = await g.roles(), [a, b] = [r.W[0], r.V[0]], vote = async (f: (i: number, p: Any) => string) => { for (const [i, p] of g.P.entries()) await g.act(p, 'vote', f(i, p)).catch((e: Any) => { if (!/BAD_TARGET/.test(e.message)) throw e }) }
  await g.step('vote', 1); await assert.rejects(g.act(a, 'vote', a.id), /BAD_TARGET/)
  const O = g.P.filter(p => p !== a && p !== b); await g.act(a, 'vote', b.id); await g.act(b, 'vote', a.id); for (const [i, p] of O.entries()) await g.act(p, 'vote', i % 2 ? a.id : b.id); await assert.rejects(g.act(b, 'vote', O[0].id), /ALREADY/)
  let h = await g.step('verdict', 1, '', 10, 40); assert.equal(h.phase, 'vote'); assert.equal(h.round, 2); assert.equal(h.candidates.length, 2)
  h = await g.step('verdict', 1, '', 10, 40); assert.equal(h.phase, 'vote', 'appel répété : le second tour reste ouvert')
  await assert.rejects(g.act(O[0], 'vote', O[1].id), /BAD_TARGET/); await vote((_, p) => (p === a ? b.id : a.id))
  h = await g.step('verdict', 1, '', 10, 40); assert.equal(h.phase, 'verdict'); assert.equal(h.verdict.role, 'loup'); assert.equal(h.gauge, 100); assert.equal(h.wolves_out, 1)
  h = await g.step('verdict', 1, '', 10, 40); assert.equal(h.wolves_out, 1)
  await g.step('vote', 2); await assert.rejects(g.act(a, 'vote', b.id), /ELIMINATED/); await assert.rejects(g.act(b, 'vote', a.id), /BAD_TARGET/)
  await g.act(b, 'vote', O[0].id); await g.act(O[0], 'vote', b.id); await g.step('verdict', 2, '', 10, 41); await g.expire(); h = await g.step('verdict', 2, '', 10, 41); assert.equal(h.phase, 'verdict'); assert.equal(h.verdict.out, null, 'égalité confirmée : personne')
})

test('traître : révélé à la nuit 2, rumeur unique, remplacé s\'il part avant', async () => {
  const g = await game(9); await g.step('roles', 0); const r = await g.roles(), t1 = g.P.find(p => p.id === null) ?? g.P.find(p => p.id === undefined); assert.ok(!t1)
  const first = g.P.find(async () => true) && (await g.secret()).find(x => x.traitor).id, T = g.P.find(p => p.id === first)
  await g.step('debat', 1); await assert.rejects(g.act(T, 'rumeur', r.V.find(v => v !== T).id), /FORBIDDEN/)
  await g.step('vote', 1); for (const p of g.P) if (p !== T) await g.act(p, 'vote', T.id); let h = await g.step('verdict', 1); assert.equal(h.verdict.role, 'villageois'); assert.equal(h.players.find((p: Any) => p.id === T.id).role, 'villageois'); assert.equal(h.gauge, 90)
  const T2 = g.P.find(async () => true) && (await g.secret()).find(x => x.traitor); assert.ok(T2 && T2.id !== first && T2.alive); const t = g.P.find(p => p.id === T2.id)
  await g.step('twist', 2); const s = await g.me(t); assert.equal(s.role, 'traitre'); assert.equal(s.rumor_used, false); assert.equal(s.pack, null); assert.equal((await g.me(r.S)).omen, true); assert.equal((await g.me(r.W[0])).omen, false)
  for (const p of g.P) if (p !== t) assert.ok(!JSON.stringify(await g.me(p)).includes('traitre'), p.role)
  await g.act(t, 'rumeur', r.S.id); await assert.rejects(g.act(t, 'rumeur', r.W[0].id), /ALREADY/); h = await g.step('debat', 2); assert.equal(h.rumor, r.S.name); assert.ok(!JSON.stringify(h.players).includes('traitre'))
})

test('fin de partie, primes et nouvelle partie', async () => {
  const run = async (strict: boolean, out: number) => { const g = await game(8, strict); await g.step('roles', 0); const r = await g.roles(); for (let n = 1; n <= out; n++) { await g.step('vote', n); const w = r.W[n - 1]; for (const p of g.P) if (p !== w) await g.act(p, 'vote', w.id).catch(() => {}); await g.step('verdict', n) } return { g, r, h: await g.step('fin', 4) } }
  assert.equal((await run(false, 0)).h.outcome, 'loups'); assert.equal((await run(false, 1)).h.outcome, 'village'); assert.equal((await run(true, 1)).h.outcome, 'loups')
  const { g, r, h } = await run(true, 2); assert.equal(h.outcome, 'village'); assert.ok(h.players.every((p: Any) => p.role)); assert.equal((await g.me(r.V[0])).bonus, 600)
  const n = await db.rpc('lw_reset', { ...g.H, p_questions: questionsFor('B'), p_strict: false }); assert.equal(n.phase, 'lobby'); assert.equal(n.gauge, 100); assert.ok(n.players.every((p: Any) => p.alive && p.role === null && p.score === 0)); assert.equal((await g.me(r.V[0])).role, null)
})

test('médias présents', { skip: !existsSync('public/media/intro.mp4') }, () => { for (const id of Object.keys(narration)) for (const e of ['mp4', 'jpg']) assert.ok(existsSync(`public/media/${id}.${e}`), `${id}.${e}`) })
