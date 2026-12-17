import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { ApiError, HostAuth, HostState, Phase, api, backendReady, explain, live, publicUrl } from '../lib/api'
import { load, save } from '../lib/store'
import { hush, say, setMuted, sfx, unlock } from '../lib/sound'
import { ACTS, NIGHTS, TOTAL, scenario } from '../content/scenario'
import { questionsFor } from '../content/questions'
import { mediaTitle, mediaUrl } from '../content/media'
import type { Step, Variant } from '../content/types'
import { LEVELS, Logo, Snow, levelOf, stateArt } from '../ui/kit'
import { Screen } from './Screens'
import { addBots, stopBots } from './bots'

type Pick = Variant | '?'
interface Saved extends HostAuth { variant: Variant; pick: Pick; strict: boolean; startedAt?: number }
const draw = (p: Pick): Variant => (p === '?' ? (Math.random() < 0.5 ? 'A' : 'B') : p)
const phaseOf = (s: Step): [Phase, string] => {
  switch (s.kind) {
    case 'question': return ['question', s.q]
    case 'reveal': return ['reveal', s.qs.join(',')]
    case 'sabotage': return ['sabotage', NIGHTS[s.n as 1].title]
    case 'video': return ['watch', mediaTitle(s.media)]
    case 'rules': return ['watch', 'Les règles du village']
    case 'gauge': return ['watch', 'Le compte à rebours de Noël']
    case 'ending': return ['fin', 'video']
    case 'unveil': case 'bilan': case 'podium': return ['fin', s.kind]
    default: return [s.kind, '']
  }
}
const FILMS = ['video', 'loups', 'voyante', 'sabotage', 'twist', 'ending'], PACK = ['loups', 'voyante', 'debat', 'vote', 'verdict'], ANSWERS = ['question', 'vote']
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export default function Host() {
  const [auth, setAuth] = useState<Saved | null>(() => load<Saved>('host'))
  useEffect(() => { document.documentElement.classList.add('is-host'); return () => document.documentElement.classList.remove('is-host') }, [])
  const keep = useCallback((a: Saved | null) => { save('host', a); setAuth(a) }, [])
  return auth ? <Party key={auth.code} auth={auth} keep={keep} /> : <Setup onReady={keep} />
}

function Setup({ onReady }: { onReady: (a: Saved) => void }) {
  const [pin, setPin] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { void backendReady().then(ok => { if (!ok) setErr(explain(new ApiError('NOT_CONFIGURED')) + ' Suivez le README, ou lancez « npm run local ».') }) }, [])
  const go = async (e: React.FormEvent) => { e.preventDefault(); unlock(); setBusy(true); setErr(''); const variant = draw('?'); try { onReady({ ...(await api.create(pin, questionsFor(variant), false)), variant, pick: '?', strict: false }) } catch (x) { setErr(explain(x)) } finally { setBusy(false) } }
  return <main className="host setup"><Snow /><Logo />
    <form onSubmit={go}><h1>Espace animateur</h1>
      <label>Code animateur<input type="password" value={pin} onChange={e => setPin(e.target.value)} autoFocus required autoComplete="off" /></label>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="cta" disabled={busy || pin.length < 4}>{busy ? 'Création…' : 'Créer la partie'}</button>
    </form></main>
}

/** Télécharge les vidéos pendant l'attente : une coupure du Wi-Fi ne gêne plus leur lecture. */
function usePreload(ids: string[]) {
  const [urls, setUrls] = useState<Record<string, string>>({}), [done, setDone] = useState(0), key = ids.join()
  useEffect(() => { let dead = false; const made: string[] = []; setDone(0); void (async () => { for (const id of key.split(',')) { try { const r = await fetch(mediaUrl(id)); if (r.ok) { const u = URL.createObjectURL(await r.blob()); made.push(u); if (dead) return made.forEach(x => URL.revokeObjectURL(x)); setUrls(o => ({ ...o, [id]: u })) } } catch { /* lecture directe plus tard */ } if (dead) return; setDone(d => d + 1) } })(); return () => { dead = true; made.forEach(u => URL.revokeObjectURL(u)) } }, [key])
  return { src: (id: string) => urls[id] ?? mediaUrl(id), done, total: ids.length }
}

function Party({ auth, keep }: { auth: Saved; keep: (a: Saved | null) => void }) {
  const [s, setS] = useState<HostState | null>(null), [err, setErr] = useState(''), [auto, setAuto] = useState(true), [paused, setPaused] = useState(false), [mute, setMute] = useState(false), [url, setUrl] = useState(''), [qr, setQr] = useState('')
  const steps = useMemo(() => scenario(auth.variant), [auth.variant]), media = usePreload(useMemo(() => [...new Set(['intro', 'nuit', 'cristal', ...steps.flatMap(x => ('media' in x ? [x.media] : [])), 'fin-village', 'fin-loups'])], [steps]))
  const lv = useRef<ReturnType<typeof live>>(), moving = useRef(false), shown = useRef(0), seq = useRef(0)
  const i = s?.step ?? -1, step = i >= 0 ? steps[i] : null, last = i === steps.length - 1
  const starts = useMemo(() => { let t = 0; return steps.map(x => (t += x.seconds) - x.seconds) }, [steps])
  const [el, setEl] = useState(0), spent = useRef(0), [ended, setEnded] = useState(false), [now, setNow] = useState(Date.now()), [lasts, setLasts] = useState(0), [alarm, setAlarm] = useState<number | null>(null), seen = useRef(0)

  const accept = useCallback((n: number, r: HostState) => { if (n > shown.current) { shown.current = n; setS(r); setErr('') } }, [])
  const pull = useCallback(async () => { if (moving.current) return; const n = ++seq.current; try { const r = await api.host(auth); if (!moving.current) accept(n, r) } catch (e) { setErr(explain(e)) } }, [auth, accept])
  useEffect(() => { void pull(); const l = live(auth.code, () => {}); lv.current = l; return () => { l.close(); hush() } }, [auth.code, pull])
  const runoff = step?.kind === 'verdict' && s?.phase === 'vote', timed = Boolean(step && (['question', 'loups', 'voyante', 'debat', 'vote'].includes(step.kind) || runoff))
  useEffect(() => { const t = setInterval(() => void pull(), !step || timed ? 900 : 3000); return () => clearInterval(t) }, [pull, step, timed])
  useEffect(() => { void publicUrl().then(u => { const j = `${u}#/j/${auth.code}`; setUrl(u); void QRCode.toString(j, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0a1330', light: '#ffffff' } }).then(setQr) }) }, [auth.code])

  const run = auth.startedAt ? (now - auth.startedAt) / 1000 : 0
  const cur = useRef(s); cur.current = s // lu par goTo sans le recréer à chaque relecture : sinon la minuterie du pilote serait sans cesse annulée
  const goTo = useCallback(async (k: number, o: { back?: boolean; force?: boolean } = {}) => {
    if (moving.current) return
    const z = cur.current, done = z && z.wolves > 0 && z.wolves_out >= z.wolves; while (done && steps[k] && PACK.includes(steps[k].kind)) k += o.back ? -1 : 1 // meute éliminée : le Lean continue, sans nuit ni vote
    if (k < 0 || k >= steps.length) return; moving.current = true; hush()
    const x = steps[k], [ph, label] = phaseOf(x), late = auth.startedAt ? (Date.now() - auth.startedAt) / 1000 - starts[k] : 0, sec = x.flex && auto && late > 2 ? Math.max(x.flex, Math.round(x.seconds - late)) : x.seconds
    try { const n = ++seq.current, r = await api.step(auth, k, ph, x.n, o.force ? 'force' : label, sec); spent.current = 0; setEl(0); setEnded(false); setLasts(sec); accept(n, r); lv.current?.notify() } catch (e) { setErr(explain(e)) } finally { moving.current = false }
  }, [auth, steps, starts, accept, auto])
  const forward = () => void (runoff ? goTo(i, { force: true }) : goTo(i + 1))
  const start = () => { unlock(); sfx.start(); seen.current = 0; keep({ ...auth, startedAt: Date.now() }); void goTo(0) }

  useEffect(() => { let t0 = performance.now(); const t = setInterval(() => { const n = performance.now(); if (!paused) { spent.current += (n - t0) / 1000; setEl(spent.current) } t0 = n; setNow(Date.now()) }, 100); return () => clearInterval(t) }, [paused])
  const alive = s?.players.filter(p => p.alive).length ?? 0, secs = lasts || step?.seconds || 0, over = timed && s?.remaining != null && s.remaining <= 0, all = Boolean(s && step && alive && s.acted >= alive && (ANSWERS.includes(step.kind) || runoff))
  const film = Boolean(step && FILMS.includes(step.kind))
  useEffect(() => {
    if (!step || !s || !auto || paused || last) return
    if (timed) { if (el > 1.5 && (all || over || el >= secs + 2)) { const t = setTimeout(() => void (runoff ? goTo(i) : goTo(i + 1)), all ? 900 : 1300); return () => clearTimeout(t) } return }
    if (film ? (ended && el >= secs - 1) || el > secs + 3 : el >= secs) void goTo(i + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, auto, paused, last, i, goTo, all, over, ended, timed, runoff, timed ? `${el > 1.5}${el >= secs + 2}${Math.floor(el / 4)}` : Math.floor(el * 5)])

  // Annonces du Père Noël
  const V = s?.verdict, lastMove = (k: string) => s?.log.filter(m => m.n === s.night && m.k === k).at(-1)
  useEffect(() => {
    if (!step || !s) return; const T: number[] = [], at = (ms: number, f: () => void) => T.push(window.setTimeout(f, ms))
    switch (step.kind) {
      case 'roles': say('role'); break
      case 'rules': say('regles'); break
      case 'gauge': say('jauge'); break
      case 'loups': at(2600, sfx.howl); break
      case 'reveal': at(1200, () => { sfx.reveal(); say((lastMove('outil')?.d ?? 0) > 0 ? 'outil' : 'rate') }); break
      case 'debat': say('debat'); break
      case 'vote': say('vote'); break
      case 'verdict': if (runoff) say('egalite'); else if (s.phase === 'verdict') { if (V?.out) { say('verdict'); sfx.drum(); at(3200, () => { V.role === 'loup' ? sfx.good() : sfx.drop(); say(V.role === 'villageois' ? 'innocent' : V.role!); if (s.wolves_out >= s.wolves) say('meute') }) } else say('personne') } break
      case 'board': sfx.lead(); break
      case 'unveil': say('masques'); break
      case 'podium': say('podium'); break
    }
    return () => T.forEach(clearTimeout)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, s?.phase, s?.round])
  // Palier de la jauge franchi : alerte visuelle et vocale, hors des vidéos
  const level = levelOf(s?.gauge ?? 100)
  useEffect(() => {
    if (!step || film || ['roles', 'rules', 'gauge', 'verdict', 'unveil', 'bilan', 'podium'].includes(step.kind)) return
    if (level < seen.current) seen.current = level; if (level <= seen.current) return; seen.current = level
    const a = setTimeout(() => { setAlarm(level); sfx.drop(); say('j' + LEVELS[level].id) }, step.kind === 'reveal' ? 4500 : 900), b = setTimeout(() => setAlarm(null), step.kind === 'reveal' ? 8000 : 4400); return () => { clearTimeout(a); clearTimeout(b); setAlarm(null) }
  }, [i, level]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleMute = useCallback(() => setMute(m => { setMuted(!m); return !m }), [])
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest('input,button') || !step) return; const k = e.key.toLowerCase(); if (['arrowright', 'pagedown', ' '].includes(k)) { e.preventDefault(); forward() } else if (k === 'arrowleft' || k === 'pageup') { e.preventDefault(); void goTo(i - 1, { back: true }) } else if (k === 'p') setPaused(p => !p); else if (k === 'm') toggleMute(); else if (k === 'f') void full() }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  })
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})
  const config = async (pick: Pick, strict: boolean) => { const variant = draw(pick); try { hush(); const n = ++seq.current, r = await api.reset(auth, questionsFor(variant), strict); keep({ ...auth, variant, pick, strict, startedAt: undefined }); seen.current = 0; accept(n, r); setPaused(false); lv.current?.notify() } catch (e) { setErr(explain(e)) } }
  const [adding, setAdding] = useState(false)
  const simulate = async () => { setAdding(true); try { await addBots(auth.code, Math.max(1, 8 - (s?.players.length ?? 0)), s?.players.map(p => p.name) ?? []); void pull() } finally { setAdding(false) } }
  useEffect(() => () => stopBots(), [])
  const leave = () => { stopBots(); keep(null) }

  if (!s) return <main className="host center">{err ? <><p className="error">{err}</p><button className="ghost" onClick={leave}>Créer une nouvelle partie</button></> : <><i className="spin" /><p>Ouverture du village…</p></>}</main>
  const n = s.players.length
  if (!step) return <main className="host lobby"><Snow />
    <section className="scan"><Logo small /><div className="qr" role="img" aria-label="QR Code pour rejoindre la partie" dangerouslySetInnerHTML={{ __html: qr }} /><p className="url">{url.replace(/^https?:\/\//, '').replace(/\/$/, '')}</p></section>
    <section className="room"><p>Scannez, puis entrez votre prénom. Code de la partie :</p><div className="codebig">{auth.code}</div>
      <div className="people"><h2>{n === 0 ? 'Le village attend ses habitants…' : `${n} habitant${n > 1 ? 's' : ''} au village`}{n > 0 && n < 6 && <small> (il en faut au moins 6)</small>}</h2><ul>{[...s.players].reverse().map(p => <li key={p.id}>{p.name}<button aria-label={`Retirer ${p.name}`} onClick={() => void api.kick(auth, p.id).then(r => accept(++seq.current, r)).catch(e => setErr(explain(e)))}>×</button></li>)}</ul></div>
      <div className="launch"><div className="opts2"><label>Sabotage de la nuit 4<select value={auth.pick} onChange={e => void config(e.target.value as Pick, auth.strict)}><option value="?">Surprise</option><option value="A">A : le Grand Contrôle</option><option value="B">B : l'atelier des miracles</option></select></label>
        <label className="check"><input type="checkbox" checked={auth.strict} onChange={e => void config(auth.pick, e.target.checked)} />Difficile : éliminer tous les loups</label><label className="check"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} />Pilote automatique (10 minutes)</label></div>
        <div><button className="ghost" onClick={() => void simulate()} disabled={adding || n >= 20}>{adding ? 'Arrivée des habitants…' : n < 8 ? `Simuler : compléter à 8 joueurs` : 'Simuler : 1 joueur de plus'}</button><button className="ghost" onClick={() => open(`${url}#/j/${auth.code}`, 'telephone', 'width=400,height=820')}>Ouvrir un téléphone de test</button><button className="cta" onClick={start} disabled={n < 6}>Lancer la partie</button><small>{media.done < media.total ? `Vidéos en mémoire : ${media.done} sur ${media.total}` : 'Vidéos prêtes'}</small></div></div>
      {err && <p className="error">{err}</p>}</section>
    <div className="corner"><button onClick={() => void full()}>Plein écran</button><button onClick={leave}>Quitter cette partie</button></div>
  </main>

  const time = auth.startedAt ? run : starts[i] + el, drift = Math.round(time - starts[i] - Math.min(el, step.seconds))
  return <main className={'host stage k-' + step.kind + (runoff ? ' k-runoff' : '')}>
    <div className="screen" key={`${i}${s.phase}`}><Screen step={step} s={s} el={el} src={media.src} mute={mute} paused={paused} onEnded={() => setEnded(true)} onReplay={() => void config(auth.pick, auth.strict)} /></div>
    {!['video', 'roles', 'rules', 'gauge', 'ending'].includes(step.kind) && <div className={`strip l${level}`} role="meter" aria-valuenow={s.gauge} aria-label="Compte à rebours de Noël"><img src={stateArt(level)} alt="" /><span>Compte à rebours de Noël</span><i><b style={{ transform: `scaleX(${s.gauge / 100})` }} /></i><strong>{s.gauge} %</strong></div>}
    {alarm !== null && <div className="alarm" role="alert"><img src={stateArt(alarm)} alt="" /><h1>{LEVELS[alarm].text}</h1><p>Jauge de Noël : {s.gauge} %</p></div>}
    {err && <div className="offline" role="alert">{err}</div>}
    <footer className="deck">
      <div className="acts">{ACTS.map((a, k) => { const end = ACTS[k + 1]?.start ?? TOTAL, pos = starts[i] + Math.min(el, step.seconds), u = Math.max(0, Math.min(1, (pos - a.start) / (end - a.start))); return <div key={a.id} style={{ flexGrow: end - a.start }} className={u > 0 && u < 1 ? 'now' : ''}><i><b style={{ transform: `scaleX(${u})` }} /></i><span>{a.label}</span></div> })}</div>
      <div className="ctl"><span className="time">{clock(Math.min(time, 5999))} / {clock(TOTAL)}{Math.abs(drift) >= 5 && !last && <small>{drift > 0 ? `${drift} s de retard` : `${-drift} s d'avance`}</small>}</span>
        <button onClick={() => void goTo(i - 1, { back: true })} disabled={i === 0} aria-label="Étape précédente">Précédent</button>
        <button onClick={() => (auto ? setPaused(p => !p) : setAuto(true))}>{!auto ? 'Automatique' : paused ? 'Reprendre' : 'Pause'}</button>
        <button className="next" onClick={forward} disabled={last}>Suivant</button>
        <button onClick={toggleMute} aria-pressed={mute}>{mute ? 'Son coupé' : 'Son'}</button><button onClick={() => void full()}>Plein écran</button></div>
    </footer>
  </main>
}
