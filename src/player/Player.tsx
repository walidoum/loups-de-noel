import { useCallback, useEffect, useRef, useState } from 'react'
import confetti from 'canvas-confetti'
import { ApiError, PlayerAuth, PlayerState, api, backendReady, explain, live } from '../lib/api'
import { fmt, load, save } from '../lib/store'
import { sfx, unlock } from '../lib/sound'
import { DREAMS, QUICK, SABOTAGES, TRAITOR } from '../content/scenario'
import { Count, LETTERS, Logo, ROLE, Snow, roleArt, useCountdown } from '../ui/kit'

type G = { s: PlayerState; auth: PlayerAuth; pull: () => void }
export function Player({ code }: { code: string }) {
  const [auth, setAuth] = useState<PlayerAuth | null>(() => { const a = load<PlayerAuth>('player'); return a && (!code || a.code === code) ? a : null }), [gone, setGone] = useState('')
  if (!auth) return <Join code={code} notice={gone} onJoin={a => { save('player', a); setGone(''); setAuth(a) }} />
  return <Game auth={auth} onLost={m => { save('player', null); setGone(m); setAuth(null) }} />
}

function Join({ code, notice, onJoin }: { code: string; notice: string; onJoin: (a: PlayerAuth) => void }) {
  const [c, setC] = useState(code), [name, setName] = useState(''), [err, setErr] = useState(notice), [busy, setBusy] = useState(false), [ready, setReady] = useState(true)
  useEffect(() => { void backendReady().then(setReady) }, [])
  const go = async (e: React.FormEvent) => { e.preventDefault(); if (busy) return; unlock(); setBusy(true); setErr(''); try { onJoin(await api.join(c, name)) } catch (x) { setErr(explain(x)) } finally { setBusy(false) } }
  return <main className="phone join"><Snow n={22} /><Logo />
    <form onSubmit={go}>
      <label>Code de la partie<input className="code" value={c} onChange={e => setC(e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="ABCD" required minLength={4} /></label>
      <label>Votre prénom ou pseudo<input value={name} onChange={e => setName(e.target.value)} maxLength={16} minLength={2} required autoComplete="off" enterKeyHint="go" placeholder="16 caractères maximum" /></label>
      {(err || !ready) && <p className="error" role="alert">{err || explain(new ApiError('NOT_CONFIGURED'))}</p>}
      <button className="cta" disabled={busy || c.length < 4 || name.trim().length < 2}>{busy ? 'Connexion…' : 'Entrer dans le village'}</button>
    </form>
    <a className="quiet" href="#/animateur">Je suis l'animateur</a></main>
}

function Game({ auth, onLost }: { auth: PlayerAuth; onLost: (m: string) => void }) {
  const [s, setS] = useState<PlayerState | null>(null), [off, setOff] = useState(false), [book, setBook] = useState(false), lost = useRef(onLost); lost.current = onLost
  const seq = useRef(0), shown = useRef(0)
  const pull = useCallback(async () => {
    const n = ++seq.current
    try { const r = await api.player(auth); if (n > shown.current) { shown.current = n; setS(r); setOff(false) } } // une réponse lente n'écrase pas une plus récente
    catch (e) { if (e instanceof ApiError && e.code === 'PLAYER_UNKNOWN') lost.current(explain(e)); else setOff(true) }
  }, [auth])
  useEffect(() => {
    void pull(); const l = live(auth.code, pull); let t = 0
    const loop = () => { t = window.setTimeout(() => { if (!document.hidden) void pull(); loop() }, 1500 + Math.random() * 700) }; loop()
    const back = () => { if (!document.hidden) void pull() }; document.addEventListener('visibilitychange', back); addEventListener('online', back)
    let lock: { release(): Promise<void> } | undefined
    const wake = () => (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').then(w => { lock = w }).catch(() => {}); void wake(); document.addEventListener('visibilitychange', wake)
    return () => { clearTimeout(t); l.close(); document.removeEventListener('visibilitychange', back); document.removeEventListener('visibilitychange', wake); removeEventListener('online', back); void lock?.release() }
  }, [auth, pull])
  // Le carnet se referme quand une action chronométrée commence
  const phase = s?.phase; useEffect(() => { if (phase && ['question', 'vote', 'voyante', 'verdict'].includes(phase)) setBook(false) }, [phase])
  if (!s) return <main className="phone center"><i className="spin" /><p>{off ? explain(new ApiError('NETWORK')) : 'Connexion au village…'}</p></main>
  const g = { s, auth, pull }, open = s.phase !== 'lobby' && s.phase !== 'roles' && !s.outcome
  return <main className="phone game">
    <header><div><b>{s.name}</b><small>{s.phase === 'lobby' ? 'Au village' : s.alive ? 'Vivant' : 'Éliminé, spectateur'}</small></div><div className="noel"><b>{s.gauge} %</b><small>Noël</small></div><div className="pts"><b><Count to={s.score} /></b><small>{s.score > 0 ? `${s.rank}${s.rank === 1 ? 'er' : 'e'} sur ${s.people.length}` : 'points'}</small></div></header>
    {off && <div className="offline" role="status">Connexion perdue. Nouvel essai en cours…</div>}
    <Body {...g} />
    {open && !['vote', 'voyante', 'question'].includes(s.phase) && <button className="bookbtn" onClick={() => setBook(true)}>Mon carnet secret</button>}
    {open && book && <Book {...g} close={() => setBook(false)} />}
  </main>
}

/** Contenu lisible seulement pendant l'appui : le voisin ne voit rien par accident. */
function Hold({ children, label = 'Maintenir pour lire' }: { children: React.ReactNode; label?: string }) {
  const [on, set] = useState(false), off = () => set(false)
  return <div className={'hold' + (on ? ' on' : '')} role="button" tabIndex={0} aria-label={label} onPointerDown={e => { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ancien navigateur */ } set(true) }} onPointerUp={off} onPointerCancel={off} onLostPointerCapture={off} onContextMenu={e => e.preventDefault()} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); set(true) } }} onKeyUp={off} onBlur={off}>{on ? <div className="in2">{children}</div> : <div className="cover"><i aria-hidden /><b>{label}</b><small>Cachez votre écran</small></div>}</div>
}
const RoleCard = ({ s }: { s: PlayerState }) => { const r = s.role!; return <><img src={roleArt(r)} alt="" draggable={false} /><h2>{ROLE[r].name}</h2><p>{ROLE[r].goal}</p>{s.pack && <p className="gold">{s.pack.length ? `Avec vous : ${s.pack.join(', ')}` : 'Vous êtes seul.'}</p>}</> }

function Body(g: G) {
  const { s } = g
  switch (s.phase) {
    case 'lobby': return <section className="pane wait"><Snow n={16} /><h1>Bienvenue au village, {s.name}.</h1><p>Votre rôle secret arrive au lancement. Regardez le grand écran.</p><p className="dim">{s.people.length} habitant{s.people.length > 1 ? 's' : ''} pour l'instant</p></section>
    case 'roles': return <section className="pane role"><h1>Votre rôle secret</h1><Hold><RoleCard s={s} /></Hold><p className="dim">Vous pourrez le relire dans votre carnet.</p></section>
    case 'loups': return s.alive ? <Night key={s.night} {...g} /> : <Ghost />
    case 'voyante': return s.alive ? <Crystal key={s.night} {...g} /> : <Ghost />
    case 'question': return s.question ? <Ask key={s.question.id} {...g} /> : null
    case 'reveal': return s.results ? <Results key={s.step} s={s} /> : null
    case 'twist': return <section className="pane wait dark"><h1>Le Conseil est compromis.</h1><p>Quelqu'un ment depuis le début. Ouvrez votre carnet secret : un message vous y attend peut-être.</p></section>
    case 'debat': return <section className="pane"><h1>Un loup se cache parmi eux</h1><ul className="names">{(s.clue ?? []).map(id => { const p = s.people.find(x => x.id === id); return p && <li key={id} className={id === s.id ? 'me' : ''}>{p.name}{id === s.id && <small>C'est vous !</small>}</li> })}</ul><p>{s.alive ? 'Accusez, défendez-vous, posez des questions.' : 'Vous êtes spectateur : gardez le silence.'}</p></section>
    case 'vote': return s.alive ? <Vote key={`${s.night}-${s.round}`} {...g} /> : <Ghost />
    case 'verdict': return <Verdict key={s.night} s={s} />
    case 'board': return <section className="pane wait"><p className="dim">Votre position</p><p className="huge">{s.rank}<sup>{s.rank === 1 ? 'er' : 'e'}</sup></p><p>{fmt(s.score)} points, {s.good} bonne{s.good > 1 ? 's' : ''} réponse{s.good > 1 ? 's' : ''}</p></section>
    case 'fin': return s.label === 'video' ? <section className="pane wait"><h1>L'aube se lève…</h1><p>Regardez le grand écran.</p></section> : <Final s={s} />
    default: return <section className="pane wait"><div className="moon" aria-hidden /><h1>{s.label || 'Regardez le grand écran'}</h1><p>Observez bien la scène : une énigme suit.</p></section>
  }
}
const Ghost = () => <section className="pane wait"><div className="moon" aria-hidden /><h1>Vous dormez pour de bon.</h1><p>Vous ne votez plus, mais vous pouvez encore répondre aux énigmes pour le classement.</p></section>
const Bar = ({ left, total }: { left: number; total: number }) => <div className="bar" role="timer" aria-label={`${Math.ceil(left / 1000)} secondes`}><i style={{ transform: `scaleX(${Math.min(1, left / total)})` }} className={left < 4000 ? 'hot' : ''} /></div>
/** Envoi d'un choix unique, avec retour à l'écran si le serveur le refuse. */
function useSend(pull: () => void) {
  const [sent, setSent] = useState<string | number | null>(null), [err, setErr] = useState(''), busy = useRef(false)
  const send = async (v: string | number, f: () => Promise<unknown>) => { if (busy.current) return; busy.current = true; setSent(v); setErr(''); navigator.vibrate?.(25); try { await f() } catch (e) { setSent(null); setErr(explain(e)) } busy.current = false; pull() }
  return { sent, err, send }
}

/** Même écran pour tous la nuit : seul le texte des trois cartes change, et le serveur décide du sens du choix. */
function Night({ s, auth, pull }: G) {
  const left = useCountdown(s.remaining, 'l' + s.night), { sent, err, send } = useSend(pull), done = s.done || sent !== null, C = s.role === 'loup' ? SABOTAGES : DREAMS
  return <section className="pane night"><Bar left={left} total={10000} /><h1>La nuit tombe. Que faites-vous ?</h1>
    <div className="cards">{C.map((c, i) => <button key={c.name} disabled={done || left <= 0} className={sent === i ? 'on' : ''} onClick={() => void send(i, () => api.act(auth, 'loups', null, i))}><b>{c.name}</b><span>{c.hint}</span></button>)}</div>
    {err && <p className="error" role="alert">{err}</p>}<p className="sent" role="status">{done ? "C'est noté. Chut…" : left <= 0 ? 'La nuit avance…' : 'Choisissez en silence.'}</p></section>
}
function Crystal({ s, auth, pull }: G) {
  const left = useCountdown(s.remaining, 'c' + s.night), { sent, err, send } = useSend(pull), done = s.done || sent !== null, [ready, setReady] = useState(s.done), v = s.visions?.find(x => x.night === s.night)
  useEffect(() => { if (!done || ready) return; const t = setTimeout(() => setReady(true), 1900); return () => clearTimeout(t) }, [done, ready])
  return <section className="pane night"><Bar left={left} total={8000} /><div className={'ball' + (done ? ' on' : '')} aria-hidden>{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--i': i } as React.CSSProperties} />)}</div>
    {!done ? <><h1>Qui voulez-vous sonder ?</h1><div className="pickers">{s.people.filter(p => p.alive && p.id !== s.id).map(p => <button key={p.id} disabled={left <= 0} onClick={() => void send(p.id, () => api.act(auth, 'voyante', p.id))}>{p.name}</button>)}</div></>
      : !ready ? <p className="say">La boule de cristal commence à briller… Les secrets de cet habitant vont bientôt être révélés.</p>
        : <Hold label="Maintenir pour voir">{s.role === 'voyante' ? (v ? <><h2>{v.name}</h2><p className={'sight ' + (v.wolf ? 'bad' : 'ok')}>{v.wolf ? 'est un loup !' : "n'est pas un loup."}</p></> : <p>Le cristal se trouble. Attendez un instant.</p>) : <><h2>Le cristal reste muet.</h2><p>Seule la voyante peut le lire.</p></>}</Hold>}
    {err && <p className="error" role="alert">{err}</p>}</section>
}

function Ask({ s, auth, pull }: G) {
  const q = s.question!, left = useCountdown(s.remaining, q.id), { sent, err, send } = useSend(pull), pick = s.choice ? s.choice[0] : sent, over = left <= 0
  return <section className="pane ask"><Bar left={left} total={q.seconds * 1000} /><h1>{q.prompt}</h1>
    <div className="opts">{q.options.map((o, i) => <button key={i} className={`opt o${i}${pick === i ? ' on' : ''}${pick !== null && pick !== i ? ' faded' : ''}`} disabled={pick !== null || over} onClick={() => void send(i, () => api.answer(auth, q.id, i))}><b>{LETTERS[i]}</b><span>{o}</span></button>)}</div>
    {err && <p className="error" role="alert">{err}</p>}<p className="sent" role="status">{pick !== null ? 'Réponse enregistrée.' : over ? 'Temps écoulé.' : s.alive ? '' : 'Spectateur : votre réponse compte pour votre score.'}</p></section>
}
function Results({ s }: { s: PlayerState }) {
  const R = s.results!, gain = R.reduce((a, r) => a + r.points, 0), good = R.filter(r => r.correct).length
  useEffect(() => { if (good) { sfx.good(); if (good === 2 && !matchMedia('(prefers-reduced-motion: reduce)').matches) void confetti({ particleCount: 70, spread: 75, origin: { y: 0.35 }, colors: ['#d42a3a', '#fff', '#f4bd3a'] }) } else sfx.bad() }, [good])
  return <section className="pane"><div className={'verdict ' + (good ? 'ok' : 'ko')}><h1>{good === 2 ? 'Sans faute !' : good ? 'Une sur deux' : 'Raté, cette fois'}</h1><p className="gain">+{fmt(gain)} points</p></div>
    {R.map(r => <article key={r.reveal.answer} className={'res ' + (r.correct ? 'ok' : 'ko')}><small>{r.correct ? 'Trouvé' : r.answered ? 'Manqué' : 'Pas de réponse'}</small><h2>{r.reveal.answer}</h2><p>{r.reveal.why}</p></article>)}</section>
}
function Vote({ s, auth, pull }: G) {
  const left = useCountdown(s.remaining, `v${s.night}${s.round}`), { sent, err, send } = useSend(pull), [pick, setPick] = useState<string | null>(null), done = s.done || sent !== null, total = useRef(Math.max(1, s.remaining ?? 1)), auto = useRef(false)
  const run = s.round === 2 ? s.candidates : null, L = s.people.filter(p => p.alive && p.id !== s.id && (!run || run.includes(p.id))).sort((a, b) => Number(s.clue?.includes(b.id) ?? false) - Number(s.clue?.includes(a.id) ?? false))
  const go = (id: string) => void send(id, () => api.act(auth, 'vote', id))
  useEffect(() => { if (pick && !done && !auto.current && left > 0 && left < 900) { auto.current = true; go(pick) } }) // choix non validé : envoyé à la dernière seconde
  return <section className="pane vote"><Bar left={left} total={total.current} /><h1>{run ? 'Égalité : second tour !' : 'Qui quitte le village ?'}</h1>
    {L.length ? <div className="pickers">{L.map(p => <button key={p.id} aria-pressed={(sent ?? pick) === p.id} className={(s.clue?.includes(p.id) && !run ? 'hint ' : '') + ((sent ?? pick) === p.id ? 'on' : '')} disabled={done || left <= 0} onClick={() => setPick(p.id)}>{p.name}</button>)}</div> : <p>Votre sort est entre leurs mains.</p>}
    {err && <p className="error" role="alert">{err}</p>}
    {done ? <p className="sent" role="status">A voté.</p> : left <= 0 ? <p className="sent">Le vote est clos.</p> : <div className="dock"><button className="cta" disabled={!pick} onClick={() => pick && go(pick)}>{pick ? `Voter contre ${s.people.find(p => p.id === pick)?.name}` : 'Choisissez un nom'}</button></div>}</section>
}
function Verdict({ s }: { s: PlayerState }) {
  const [on, set] = useState(false), v = s.verdict, me = v?.out === s.id; useEffect(() => { const t = setTimeout(() => set(true), 4200); return () => clearTimeout(t) }, []) // ne gâche pas le suspense du grand écran
  if (!on) return <section className="pane wait"><div className="moon" aria-hidden /><h1>Le village a décidé…</h1></section>
  if (!v?.out || !v.role) return <section className="pane wait"><h1>Personne ne quitte le village.</h1></section>
  return <section className="pane wait"><img className="face" src={roleArt(v.role)} alt="" /><h1>{me ? 'Vous quittez le village.' : `${v.name} quitte le village.`}</h1><p className={v.role === 'loup' ? 'gold' : ''}>{ROLE[v.role].name}</p>{me && <p>Restez avec nous : vos réponses aux énigmes comptent encore pour votre score.</p>}</section>
}

/** Même bouton et même présentation pour tous ; seul le contenu, gardé sous l'appui, dépend du rôle. */
function Book({ s, auth, pull, close }: G & { close: () => void }) {
  const [msg, setMsg] = useState(''), [err, setErr] = useState(''), r = s.role!, chat = s.chat, box = useRef<HTMLUListElement>(null), early = !['vote', 'verdict', 'board', 'fin'].includes(s.phase)
  const say = async (m: string) => { if (!m.trim()) return; setErr(''); try { await api.say(auth, m); setMsg(''); pull() } catch (e) { setErr(explain(e)) } }
  useEffect(() => { box.current?.scrollTo(0, 9999) }, [chat?.length])
  return <div className="book" role="dialog" aria-label="Carnet secret"><header><h1>Carnet secret</h1><button onClick={close}>Fermer</button></header>
    <Hold label="Maintenir : mon rôle"><RoleCard s={s} />{s.visions?.map(v => <p key={v.night} className="line">Nuit {v.night} : <b>{v.name}</b> {v.wolf ? 'est un loup' : "n'est pas un loup"}</p>)}{s.omen && <p className="line gold">Les étoiles révèlent une anomalie… Un habitant du village ne joue pas tout à fait dans votre camp.</p>}{r === 'traitre' && <p className="line gold">{TRAITOR[s.night] ?? TRAITOR[4]}</p>}</Hold>
    {chat && s.alive && <details><summary>Notes du village</summary><ul className="chat" ref={box}>{chat.length ? chat.map(c => <li key={c.id}><b>{c.who}</b> {c.msg}</li>) : <li className="dim">Seuls les loups lisent cette page.</li>}</ul><div className="quick">{QUICK.map(q => <button key={q} onClick={() => void say(q)}>{q}</button>)}</div><form onSubmit={e => { e.preventDefault(); void say(msg) }}><input value={msg} maxLength={80} onChange={e => setMsg(e.target.value)} placeholder="Message aux loups" aria-label="Message aux loups" /><button className="cta" disabled={!msg.trim()}>Envoyer</button></form></details>}
    {r === 'traitre' && s.alive && <details><summary>Notes du village</summary>{s.rumor_used ? <p>Votre lettre anonyme est partie. Niez tout.</p> : <><p>Envoyez une seule lettre anonyme, affichée au prochain débat : « J'ai vu … rôder près des machines. »</p><div className="pickers">{s.people.filter(p => p.alive && p.id !== s.id).map(p => <button key={p.id} disabled={!early} onClick={() => void api.act(auth, 'rumeur', p.id).then(pull).catch(e => setErr(explain(e)))}>{p.name}</button>)}</div></>}</details>}
    {!chat && r !== 'traitre' && <details><summary>Notes du village</summary><ul>{(s.votes.length ? s.votes : []).map((v, i) => <li key={i}>Nuit {v.night} : vous avez voté contre {v.name}</li>)}{!s.votes.length && <li>Aucun vote pour l'instant.</li>}<li>Observez qui vote contre les innocents.</li></ul></details>}
    {err && <p className="error" role="alert">{err}</p>}</div>
}

function Final({ s }: { s: PlayerState }) {
  const wolf = s.role === 'loup' || s.role === 'traitre', won = (s.outcome === 'loups') === wolf
  useEffect(() => { if (won && !matchMedia('(prefers-reduced-motion: reduce)').matches) void confetti({ particleCount: 140, spread: 100, origin: { y: 0.4 }, colors: ['#d42a3a', '#fff', '#f4bd3a'] }) }, [won])
  return <section className="pane final"><img className="face" src={roleArt(s.role!)} alt="" /><h1>{won ? 'Votre camp a gagné !' : 'Votre camp a perdu.'}</h1><p className="dim">{ROLE[s.role!].name}</p>
    <p className="huge">{s.rank}<sup>{s.rank === 1 ? 'er' : 'e'}</sup></p><p>{fmt(s.score)} points, {s.good} bonne{s.good > 1 ? 's' : ''} réponse{s.good > 1 ? 's' : ''}{s.bonus ? `, dont ${fmt(s.bonus)} de primes secrètes` : ''}</p>
    {s.votes.length > 0 && <ul className="hist">{s.votes.map((v, i) => <li key={i} className={v.wolf ? 'ok' : ''}>Nuit {v.night} : {v.name}<b>{v.wolf ? 'loup' : 'innocent'}</b></li>)}</ul>}</section>
}
