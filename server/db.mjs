// PostgreSQL embarqué (PGlite) qui exécute exactement le même SQL que Supabase.
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'

const ARGS = {
  lw_create: ['p_pin', 'p_questions', 'p_strict'], lw_join: ['p_code', 'p_name'], lw_answer: ['p_code', 'p_token', 'p_qid', 'p_choice'],
  lw_act: ['p_code', 'p_token', 'p_kind', 'p_target', 'p_choice'], lw_say: ['p_code', 'p_token', 'p_msg'], lw_state: ['p_code', 'p_token'],
  lw_host_step: ['p_code', 'p_token', 'p_step', 'p_phase', 'p_night', 'p_label', 'p_seconds'], lw_host_state: ['p_code', 'p_token'],
  lw_reset: ['p_code', 'p_token', 'p_questions', 'p_strict'], lw_kick: ['p_code', 'p_token', 'p_player'],
}
const JSONB = new Set(['p_questions'])

const json = (fn, n) => JSONB.has(n) || (fn === 'lw_answer' && n === 'p_choice')

export async function openDb(pin) {
  const db = new PGlite()
  await db.exec('create role anon nologin; create role authenticated nologin;')
  await db.exec(await readFile(new URL('../supabase/setup.sql', import.meta.url), 'utf8'))
  await db.query('select public.lw_set_host_pin($1)', [pin])
  await db.exec('set role anon') // mêmes droits qu'un navigateur sur Supabase
  return {
    raw: db,
    async rpc(fn, args = {}) {
      const names = ARGS[fn]
      if (!names) throw new Error('UNKNOWN_FUNCTION')
      const used = names.filter(n => n in args)
      const sql = `select public.${fn}(${used.map((n, i) => `${n} => $${i + 1}${json(fn, n) ? '::jsonb' : ''}`).join(', ')}) as r`
      const { rows } = await db.query(sql, used.map(n => (json(fn, n) ? JSON.stringify(args[n]) : args[n])),
        { serializers: { 3802: v => (typeof v === 'string' ? v : JSON.stringify(v)) } })
      return rows[0].r
    },
  }
}
