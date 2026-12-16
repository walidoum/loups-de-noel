import { useEffect, useMemo, useRef, useState } from 'react'
import confetti from 'canvas-confetti'
import type { HostState, Player, Role } from '../lib/api'
import type { Step } from '../content/types'
import { questions } from '../content/questions'
import { KPIS, SABOTAGES } from '../content/scenario'
import { posterUrl } from '../content/media'
import { fmt } from '../lib/store'
import { sfx } from '../lib/sound'
import { Count, LETTERS, LEVELS, ROLE, Snow, roleArt, stateArt, useCountdown } from '../ui/kit'

interface P { step: Step; s: HostState; el: number; src: (id: string) => string; mute: boolean; paused: boolean; onEnded: () => void; onReplay: () => void }
export function Screen(p: P) {
  const { step, s, el } = p
  switch (step.kind) {
    case 'video': case 'twist': return <Film {...p} id={step.media} />
    case 'sabotage': return <Film {...p} id={step.media} top={`Nuit ${step.n}`} tag={s.wolves_out < s.wolves ? sabotageText(s) : 'Un ancien sabotage fait encore des dégâts'} />
    case 'loups': return <Film {...p} id="nuit" top={`Nuit ${step.n}`} wait={s.acted} tag="Tout le village agit en secret sur son téléphone" />
    case 'voyante': return <Film {...p} id="cristal" top={`Nuit ${step.n}`} wait={s.acted} tag="Choisissez un habitant dans votre boule de cristal" />
    case 'ending': return <Film {...p} id={s.outcome === 'village' ? 'fin-village' : 'fin-loups'} />
    case 'roles': return <Roles s={s} el={el} />
    case 'rules': return <Rules el={el} />
    case 'gauge': return <Gauge el={el} />
    case 'question': return <Question id={step.q} s={s} media={`n${step.n}`} />
    case 'reveal': return <Reveal ids={step.qs} s={s} el={el} />
    case 'debat': return <Debate s={s} n={step.n} />
    case 'vote': return <Vote s={s} />
    case 'verdict': return s.phase === 'vote' ? <Vote s={s} runoff /> : <Verdict s={s} el={el} />
    case 'board': return <Board s={s} />
    case 'unveil': return <Unveil s={s} el={el} />
    case 'bilan': return <Bilan s={s} el={el} />
    case 'podium': return <Podium s={s} onReplay={p.onReplay} el={el} />
  }
}
const sabotageText = (s: HostState) => (s.sabotage === null ? 'Sabotage des loups : jauge −10' : `${SABOTAGES[s.sabotage].name} : jauge −${s.sabotage === 2 ? 15 : 10}`)

function Film({ id, src, mute, paused, onEnded, top, tag, wait }: P & { id: string; top?: string; tag?: string; wait?: number }) {
  const v = useRef<HTMLVideoElement>(null), [blocked, setBlocked] = useState(false), [bad, setBad] = useState(false)
  useEffect(() => { const x = v.current; if (!x) return; if (paused) x.pause(); else if (!x.ended) x.play().then(() => setBlocked(false)).catch(e => { if ((e as Error).name === 'NotAllowedError') setBlocked(true) }) }, [paused, id])
  const url = useMemo(() => src(id), [id]) // eslint-disable-line react-hooks/exhaustive-deps -- figé au montage
  return <div className="film">{bad ? <div className="center"><h1>Vidéo indisponible</h1><p>La partie continue dans un instant.</p></div> : <video ref={v} src={url} poster={posterUrl(id)} muted={mute} playsInline onEnded={onEnded} onError={() => setBad(true)} />}
    {top && <p className="top">{top}</p>}{tag && <p className="tag">{tag}{wait !== undefined && <b>{wait} prêt{wait > 1 ? 's' : ''}</b>}</p>}
    {blocked && <button className="cta over" onClick={() => void v.current?.play().then(() => setBlocked(false))}>Lancer la vidéo avec le son</button>}</div>
}

function Roles({ s, el }: { s: HostState; el: number }) {
  const n = s.players.length, R: [Role, number][] = [['loup', s.wolves], ['voyante', 1], ['villageois', n - s.wolves - 1]]
  return <div className="rolesS"><h1>Votre rôle est sur votre téléphone</h1><div>{R.map(([r, k], i) => <figure key={r} className={el > 1.5 + i * 3 ? 'in' : ''}><img src={roleArt(r)} alt="" /><figcaption><b>{k}</b><span>{r === 'villageois' ? 'lutins du village' : r === 'loup' ? 'loups de Noël' : 'voyante du pôle'}</span></figcaption><p>{ROLE[r].goal}</p></figure>)}</div><p className="say">Maintenez la carte appuyée pour la lire. Ne la montrez à personne.</p></div>
}
function Rules({ el }: { el: number }) {
  const R = [['La nuit', 'Tout le monde agit sur son téléphone. Les loups sabotent, la voyante enquête.'], ["L'énigme", "Trouvez le gaspillage, puis l'outil Lean. Plus le village répond juste, plus l'indice est précis."], ['Le vote', 'Débattez, puis éliminez un suspect. Son rôle est révélé.'], ['La victoire', 'Démasquez au moins la moitié des loups et gardez la jauge à 50 % ou plus.']]
  return <div className="rules"><h1>Quatre nuits pour sauver Noël</h1><ol>{R.map(([a, b], i) => <li key={a} className={el > 0.5 + i * 3.6 ? 'in' : ''}><b>{a}</b><span>{b}</span></li>)}</ol></div>
}
function Gauge({ el }: { el: number }) {
  const k = el < 9 ? 0 : el < 13 ? 1 : el < 16 ? 2 : el < 19 ? 3 : el < 21.5 ? 4 : 0, v = [100, 70, 40, 20, 0][k]
  return <div className="gaugeS"><section><img key={k} src={stateArt(k)} alt="" /><h2>{LEVELS[k].text}</h2></section><section><h1>Le compte à rebours de Noël</h1><div className={`big l${k}`}><i style={{ transform: `scaleX(${v / 100})` }} /><b><Count to={v} /> %</b></div>
    <ul>{[['Gaspillage trouvé', '+5'], ['Bon outil Lean', '+10'], ['Loup éliminé', '+10'], ['Mauvaise réponse', '−5'], ['Sabotage', '−10'], ['Innocent éliminé', '−10']].map(([a, b], i) => <li key={a} className={(el > 2.5 + i * 0.8 ? 'in ' : '') + (b[0] === '+' ? 'up' : 'down')}><span>{a}</span><b>{b}</b></li>)}</ul></section>
    <div className={'kp ' + (el > 22 ? 'in' : '')}>{KPIS.map(x => <div key={x.label}><b>{x.before}</b><span>{x.unit}</span><small>{x.label}</small></div>)}</div></div>
}
const Dial = ({ left, total }: { left: number; total: number }) => { const sec = Math.ceil(left / 1000); useEffect(() => { if (sec <= 5 && sec > 0) sfx.tick() }, [sec]); return <div className={'dial' + (sec <= 5 ? ' hot' : '')} style={{ '--p': Math.min(1, left / (total * 1000)) } as React.CSSProperties}><b>{sec}</b></div> }

function Question({ id, s, media }: { id: string; s: HostState; media: string }) {
  const q = questions[id], left = useCountdown(s.remaining, id), alive = s.players.filter(p => p.alive).length, art = media === 'n4' ? (id.endsWith('A') ? 'n4a' : 'n4b') : media, tool = id[2] === 'b'
  useEffect(() => { sfx.start() }, [])
  return <div className="question"><header><Dial left={left} total={q.seconds} /><h1><small>{tool ? "L'outil Lean" : 'Le gaspillage'}</small>{q.prompt}</h1><div className="count"><b>{s.acted}</b><span>réponse{s.acted > 1 ? 's' : ''} sur {alive}</span></div></header>
    <div className="body with"><img src={posterUrl(art)} alt="" /><div className="opts">{q.options.map((o, i) => <div key={o} className={`opt o${i}`}><b>{LETTERS[i]}</b><span>{o}</span></div>)}</div></div></div>
}
function Reveal({ ids, s, el }: { ids: [string, string]; s: HostState; el: number }) {
  return <div className="reveal">{ids.map((id, k) => { const q = questions[id], st = s.stats[id], c = st?.choices ?? [], n = c.length, on = el > 0.9 + k * 2.6, m = s.log.filter(x => x.n === s.night && x.k === (k ? 'outil' : 'muda')).at(-1)
    return <section key={id} className={on ? 'on' : ''}><ul className="bars">{q.options.map((o, i) => { const v = c.filter(x => x[0] === i).length, ok = q.correct[0] === i; return <li key={o} className={ok ? 'ok' : 'no'}><i style={{ transform: `scaleX(${n && el > 0.1 ? v / n : 0})` }} /><b>{LETTERS[i]}</b><span>{o}</span><em>{v}</em></li> })}</ul>
      <div className="lesson"><h1>{q.reveal.answer}</h1><p>{q.reveal.why}</p><p className="fix">{q.reveal.fix}</p><footer><small>{q.reveal.source}</small>{m && <b className={m.d > 0 ? 'up' : 'down'}>{m.d > 0 ? '+' : '−'}{Math.abs(m.d)} %</b>}</footer></div></section> })}</div>
}
const who = (s: HostState, ids: string[] | null) => (ids ?? []).map(id => s.players.find(p => p.id === id)).filter((p): p is Player => Boolean(p))

function Debate({ s, n }: { s: HostState; n: number }) {
  const left = useCountdown(s.remaining, 'd' + n), total = useRef(Math.max(1, (s.remaining ?? 1000) / 1000)), c = who(s, s.clue)
  return <div className="debate"><header><Dial left={left} total={total.current} /><h1>Un loup se cache parmi eux</h1></header>
    <ul className={c.length > 5 ? 'many' : ''}>{c.map((p, i) => <li key={p.id} style={{ animationDelay: `${i * 0.18}s` }} className={p.alive ? '' : 'out'}>{p.name}</li>)}</ul>
    {s.rumor ? <p className="letter">Lettre anonyme reçue ce soir : « J'ai vu <b>{s.rumor}</b> rôder près des machines. »</p> : <p className="say">{s.sabotage === 0 ? 'Les loups ont brouillé les traces : deux suspects de trop.' : s.sabotage === 1 ? 'Les loups ont coupé les micros : débat écourté.' : 'Qui se défend ? Qui se tait ? Parlez !'}</p>}</div>
}
function Vote({ s, runoff }: { s: HostState; runoff?: boolean }) {
  const left = useCountdown(s.remaining, 'v' + s.round + s.night), alive = s.players.filter(p => p.alive).length, c = who(s, runoff ? s.candidates : s.clue), total = useRef(Math.max(1, (s.remaining ?? 1000) / 1000))
  return <div className="voteS"><Dial left={left} total={total.current} /><h1>{runoff ? 'Égalité ! Départagez-les' : 'Qui quitte le village ?'}</h1><ul>{c.map(p => <li key={p.id}>{p.name}</li>)}</ul><p className="urn"><b>{s.acted}</b> vote{s.acted > 1 ? 's' : ''} sur {alive}<i><u style={{ transform: `scaleX(${alive ? s.acted / alive : 0})` }} /></i></p><p className="say">{runoff ? 'Dernière chance : choisissez un de ces noms.' : "Le vote est anonyme. Vous pouvez choisir n'importe quel habitant."}</p></div>
}
function Verdict({ s, el }: { s: HostState; el: number }) {
  const v = s.verdict, on = el > 3.2, r = v?.role, wolf = r === 'loup'
  useEffect(() => { if (on && wolf) burst() }, [on, wolf])
  if (!v?.out || !r) return <div className="verdictS none"><h1>Personne ne quitte le village</h1><p>{v ? 'Les votes sont trop partagés.' : 'Le vote est clos.'} Les loups respirent.</p></div>
  const left = s.wolves - s.wolves_out, n = v.tally.find(t => t.id === v.out)?.n ?? 0
  return <div className={'verdictS ' + (on ? (wolf ? 'win' : 'loss') : '')}><p>Le village a décidé, par {n} voix</p><h1>{v.name}</h1><div className={'flip' + (on ? ' on' : '')}><span className="back">?</span><img src={roleArt(r)} alt="" /></div><h2 className={on ? 'in' : ''}>{wolf ? 'était un loup !' : r === 'voyante' ? 'était notre voyante…' : r === 'traitre' ? 'était le traître du Conseil !' : 'était innocent…'}</h2><p className={on ? 'in' : ''}>{wolf ? (left ? `Jauge +10. Il reste ${left} loup${left > 1 ? 's' : ''}.` : 'Jauge +10. Toute la meute est tombée !') : 'Jauge −10. Les loups courent toujours.'}</p></div>
}

const KEY = 'loups.board'
function Board({ s }: { s: HostState }) {
  const prev = useMemo<string[]>(() => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? '[]') } catch { return [] } }, []), [now, setNow] = useState(false), top = s.players.slice(0, 8), H = 3.5
  useEffect(() => { const t = setTimeout(() => setNow(true), 400); try { sessionStorage.setItem(KEY, JSON.stringify(s.players.map(p => p.id))) } catch { /* rien */ } return () => clearTimeout(t) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const max = Math.max(1, top[0]?.score ?? 1), pos = (p: Player) => { const k = prev.indexOf(p.id); return k < 0 ? 9 : Math.min(k, 9) }
  return <div className="board"><h1>Meilleurs enquêteurs Lean</h1><ol style={{ height: `${top.length * H}rem` }}>{top.map((p, i) => { const up = prev.indexOf(p.id) - i; return <li key={p.id} className={(i === 0 && now ? 'first' : '') + (p.alive ? '' : ' ghostly')} style={{ transform: `translateY(${(now ? i : pos(p)) * H}rem)`, opacity: now || prev.includes(p.id) ? 1 : 0 }}><b>{p.rank}</b><span>{p.name}</span><i><u style={{ transform: `scaleX(${now ? p.score / max : 0})` }} /></i><em><Count to={now ? p.score : 0} /></em><small>{now && prev.includes(p.id) && up > 0 ? `+${up}` : ''}</small></li> })}</ol><p className="say">Les primes secrètes des loups et des votes seront dévoilées à la fin.</p></div>
}
function Unveil({ s, el }: { s: HostState; el: number }) {
  const R: [Role, string][] = [['loup', 'Les loups'], ['voyante', 'La voyante'], ['traitre', 'Le traître']]
  return <div className="rolesS unveil"><h1>Bas les masques !</h1><div>{R.map(([r, t], i) => <figure key={r} className={el > 0.6 + i * 1.6 ? 'in' : ''}><img src={roleArt(r)} alt="" /><h2>{t}</h2><ul>{s.players.filter(p => p.role === r).map(p => <li key={p.id} className={p.alive ? '' : 'out'}>{p.name}{!p.alive && <small> {r === 'voyante' ? 'éliminée' : 'démasqué'}</small>}</li>)}</ul></figure>)}</div></div>
}
function Bilan({ s, el }: { s: HostState; el: number }) {
  const won = new Set(s.log.filter(m => m.k === 'outil' && m.d > 0).map(m => m.n)), pts = [100, ...s.log.map(m => m.v)], W = 560, H = 190, X = (i: number) => 34 + (i / Math.max(1, pts.length - 1)) * (W - 50), Y = (v: number) => 12 + (1 - v / 100) * (H - 40)
  const nights = [1, 2, 3, 4].map(n => ({ n, i: s.log.findIndex(m => m.n === n) + 1 })).filter(x => x.i > 0)
  return <div className="bilan"><header><h1>{s.outcome === 'village' ? 'Noël est sauvé' : 'Noël est compromis'}</h1><p><b>{s.wolves_out} loup{s.wolves_out > 1 ? 's' : ''} sur {s.wolves}</b> démasqué{s.wolves_out > 1 ? 's' : ''}</p><p><b>{won.size} outil{won.size > 1 ? 's' : ''} Lean sur 4</b> trouvé{won.size > 1 ? 's' : ''}</p></header>
    <div className="kpiL">{KPIS.map((k, i) => { const ok = won.has(k.n), on = el > 0.4 + i * 0.9; return <div key={k.label} className={(on ? 'in ' : '') + (ok ? 'better' : 'same')}><span>{k.label}</span><del>{k.before}</del><b><Count to={on && ok ? k.after : k.before} /></b><small>{k.unit}</small><em>{ok ? k.tool : `Il fallait : ${k.tool}`}</em></div> })}</div>
    <figure><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Évolution de la jauge, de 100 à ${s.gauge} %`}>{[0, 50, 100].map(v => <g key={v}><line x1="34" x2={W - 16} y1={Y(v)} y2={Y(v)} className={v === 50 ? 'mid' : ''} /><text x="28" y={Y(v) + 4} textAnchor="end">{v}</text></g>)}{nights.map(({ n, i }) => <text key={n} x={X(i)} y={H - 4}>Nuit {n}</text>)}<polyline points={pts.map((v, i) => `${X(i)},${Y(v)}`).join(' ')} pathLength={1} /><circle cx={X(pts.length - 1)} cy={Y(s.gauge)} r="6" /></svg><figcaption>Jauge finale : <b>{s.gauge} %</b></figcaption></figure>
    <small className="note">Indicateurs fictifs, créés pour le jeu. * Complément logistique, hors support de cours.</small></div>
}
const COLORS = ['#d42a3a', '#ffffff', '#f4bd3a', '#2f9e5b']
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const burst = () => { if (!calm()) void confetti({ particleCount: 120, spread: 100, origin: { y: 0.5 }, colors: COLORS }) }
function Podium({ s, onReplay, el }: { s: HostState; onReplay: () => void; el: number }) {
  useEffect(() => { sfx.lead(); if (calm()) return; const t = setInterval(() => { void confetti({ particleCount: 35, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors: COLORS }); void confetti({ particleCount: 35, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors: COLORS }) }, 700), e = setTimeout(() => clearInterval(t), 7000); return () => { clearInterval(t); clearTimeout(e) } }, [])
  const t = s.players
  return <div className="podium"><Snow /><h1>{s.outcome === 'village' ? 'Les héros de Noël' : 'Les loups fêtent ça, mais voici les meilleurs'}</h1><div className="steps">{[1, 0, 2].map(i => t[i] && <div key={t[i].id} className={'p' + i}><b>{t[i].name}</b><small>{t[i].role && ROLE[t[i].role!].name}</small><em>{fmt(t[i].score)}</em><i>{t[i].rank}</i></div>)}</div><ol>{t.slice(3, 8).map(p => <li key={p.id}>{p.rank}. {p.name} <span>{fmt(p.score)}</span></li>)}</ol>{el > 10 && <button className="cta" onClick={onReplay}>Rejouer avec le même village</button>}</div>
}
