// Répétition générale dans de vrais navigateurs (WebKit, le moteur de Safari) : un animateur, deux téléphones, des habitants simulés.
//   npm run e2e               parcours pas à pas avec captures d'écran
//   npm run e2e -- --auto     partie complète de 10 minutes en pilote automatique
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { webkit, devices } from 'playwright'
const auto = process.argv.includes('--auto'), shots = process.env.SHOTS || 'test-results', bots = process.env.BOTS || '12', PORT = process.env.PORT || '4193', base = `http://localhost:${PORT}/`
mkdirSync(shots, { recursive: true }); const wait = ms => new Promise(r => setTimeout(r, ms)), errs = []
const srv = spawn('node', ['server/local.mjs'], { env: { ...process.env, PORT, HOST_PIN: 'lutin' }, stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => srv.stdout.on('data', d => /mode local/.test(d) && r()))
const browser = await webkit.launch(); let bot
try {
  const hc = await browser.newContext({ viewport: { width: 1280, height: 720 } }), host = await hc.newPage(); const watch = (p, n) => { p.on('pageerror', e => errs.push(`${n}: ${e.message}`)); p.on('console', m => m.type() === 'error' && !/host_step|due to access control|Failed to load resource/.test(m.text()) && errs.push(`${n}: ${m.text()}`)) }; watch(host, 'animateur')
  await host.goto(base + '#/animateur'); await host.getByLabel('Code animateur').fill('mauvais'); await host.getByRole('button', { name: 'Créer la partie' }).click(); await host.getByText('Code animateur incorrect').waitFor(); await host.screenshot({ path: `${shots}/00-accueil.png` }); errs.length = 0
  await host.getByLabel('Code animateur').fill('lutin'); await host.getByRole('button', { name: 'Créer la partie' }).click(); const code = (await host.locator('.codebig').innerText()).trim()
  const phones = []; for (const [i, n] of ['Walid', 'Camille'].entries()) { const c = await browser.newContext({ ...devices[i ? 'iPhone SE' : 'iPhone 13'] }), p = await c.newPage(); watch(p, n); await p.goto(`${base}#/j/${code}`); if (!i) await p.screenshot({ path: `${shots}/01-tel-rejoindre.png` }); await p.getByLabel('Votre prénom ou pseudo').fill(n); await p.getByRole('button', { name: 'Entrer dans le village' }).click(); await p.getByText('Bienvenue au village').waitFor(); phones.push(p) }
  bot = spawn('node', ['scripts/bots.mjs', code, bots], { env: { ...process.env, LOCAL: base.slice(0, -1), ONCE: '1' }, stdio: ['ignore', 'inherit', 'inherit'] })
  await host.getByText(`${Number(bots) + 2} habitants`).waitFor({ timeout: 30000 }); if (process.env.VARIANT) await host.locator('select').selectOption(process.env.VARIANT); await host.getByText('Vidéos prêtes').waitFor({ timeout: 60000 }); await host.screenshot({ path: `${shots}/02-salon.png` })
  if (!auto) await host.getByLabel('Pilote automatique').uncheck()
  const t0 = Date.now(); await host.getByRole('button', { name: 'Lancer la partie' }).click()
  const hold = async (p, f) => { const h = p.locator('.hold').first(); await h.waitFor({ timeout: 6000 }); const b = await h.boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + 60); await p.mouse.down(); await wait(250); if (f) await p.screenshot({ path: f }); const t = await h.innerText(); await p.mouse.up(); return t }
  const dead = p => p.getByText('Éliminé, spectateur').count()
  const play = async (p, k, shot) => {
    if (k === 'question') { await p.locator('.opt').first().waitFor({ timeout: 8000 }); if (shot) await p.screenshot({ path: shot }); await p.locator('.opt').nth(Math.floor(Math.random() * 4)).click(); await p.getByText('Réponse enregistrée').waitFor(); return }
    if (await dead(p)) return
    if (k === 'loups') { await p.locator('.cards button').first().waitFor({ timeout: 8000 }); if (shot) await p.screenshot({ path: shot }); await p.locator('.cards button').nth(1).click(); await p.getByText("C'est noté").waitFor() }
    if (k === 'voyante') { await p.locator('.pickers button').first().waitFor({ timeout: 8000 }); await p.locator('.pickers button').first().click(); await wait(2300); await hold(p, shot) }
    if (k === 'vote') { await p.locator('.pickers button').first().waitFor({ timeout: 8000 }); await p.locator('.pickers button').first().click(); if (shot) await p.screenshot({ path: shot }); await p.getByRole('button', { name: /Voter contre/ }).click(); await p.getByText('A voté').waitFor() }
  }
  const kind = async () => /k-(\w+)/.exec(await host.locator('main.stage').getAttribute('class').catch(() => ''))?.[1]
  if (auto) {
    let lastKey = '', fin = false
    while (!fin && Date.now() - t0 < 700000) { const c = await host.locator('main.stage').getAttribute('class').catch(() => ''), k = /k-(\w+)/.exec(c)?.[1], q = k === 'question' ? await host.locator('.question h1').innerText({ timeout: 800 }).catch(() => '') : await host.locator('.ctl .time').innerText().catch(() => ''), key = k === 'question' ? q : k
      if (['question', 'loups', 'voyante', 'vote'].includes(k) && key !== lastKey) { lastKey = key; await wait(700); await Promise.all(phones.map(p => play(p, k).catch(e => errs.push(`${k}: ${e.message.split('\n')[0]}`)))) } else if (k && k !== 'question') lastKey = ['loups', 'voyante', 'vote'].includes(k) ? lastKey : ''
      fin = k === 'podium'; await wait(300) }
    if (!fin) errs.push('la partie ne va pas au bout en pilote automatique'); console.log(fin ? `Podium atteint après ${((Date.now() - t0) / 1000).toFixed(1)} s (durée cible : 589 s, puis 11 s de podium)` : 'NON TERMINÉE'); await wait(3000); await host.screenshot({ path: `${shots}/fin.png` })
  } else {
    const next = host.getByRole('button', { name: 'Suivant' }); let i = 0
    for (;;) {
      const k = await kind(), N = String(++i).padStart(2, '0'); await host.locator('main.stage').waitFor()
      if (k === 'roles') for (const [j, p] of phones.entries()) console.log(`téléphone ${j + 1} :`, (await hold(p, `${shots}/s${N}-tel${j}-role.png`)).split('\n')[0])
      if (['question', 'loups', 'voyante', 'vote'].includes(k)) { await wait(800); await Promise.all(phones.map((p, j) => play(p, k, `${shots}/s${N}-tel${j}-${k}.png`))); await wait(k === 'vote' || k === 'question' ? 3500 : 1200) }
      else await wait({ video: 2600, roles: 10500, rules: 13000, gauge: 25000, sabotage: 2600, reveal: 5200, twist: 8800, debat: 2200, verdict: 5200, board: 2200, ending: 2800, unveil: 5000, bilan: 6000, podium: 3000 }[k] ?? 2000)
      await host.screenshot({ path: `${shots}/s${N}-${k}.png` }); if (['reveal', 'debat', 'verdict', 'board', 'twist', 'podium'].includes(k)) await phones[i % 2].screenshot({ path: `${shots}/s${N}-tel-${k}.png`, fullPage: true })
      if (k === 'debat') { const p = phones[0]; await p.getByRole('button', { name: 'Mon carnet secret' }).click(); await hold(p); await p.getByText('Notes du village').click(); await p.screenshot({ path: `${shots}/s${N}-tel-carnet.png` }); await p.getByRole('button', { name: 'Fermer' }).click() }
      if (['video', 'sabotage', 'twist', 'ending', 'loups', 'voyante'].includes(k)) { const v = await host.locator('video').evaluate(e => ({ t: e.currentTime, w: e.videoWidth })).catch(() => null); if (!v || !v.w || v.t < 0.5) errs.push(`vidéo étape ${N} : ${JSON.stringify(v)}`) }
      if (await host.locator('.k-runoff').count()) { console.log('second tour à la nuit', N); await host.screenshot({ path: `${shots}/s${N}-second-tour.png` }); await next.click(); await wait(5000); await host.screenshot({ path: `${shots}/s${N}-verdict.png` }) }
      if (await next.isDisabled()) break; let cut = k === 'question' ? 2 : 0; await host.route('**/lw_host_step', r => (cut-- > 0 ? r.abort() : r.continue())) // micro-coupure simulée
      const before = await host.locator('.time').innerText(); void before; await next.click(); await wait(cut > 0 ? 1600 : 700); await host.unroute('**/lw_host_step')
    }
    await host.getByRole('button', { name: 'Rejouer' }).waitFor({ timeout: 20000 }); await phones[0].reload(); await phones[0].getByText(/Votre camp a/).waitFor(); await host.reload(); await host.locator('main.stage').waitFor()
    await host.getByRole('button', { name: 'Rejouer' }).waitFor({ timeout: 20000 }); await host.getByRole('button', { name: 'Rejouer' }).click(); await host.locator('.codebig').waitFor(); await phones[0].getByText('Bienvenue au village').waitFor()
  }
} catch (e) { errs.push(e.stack) } finally { bot?.kill(); await browser.close(); srv.kill() }
console.log(errs.length ? 'PROBLÈMES\n' + [...new Set(errs)].join('\n') : 'Aucune erreur'); process.exit(errs.length ? 1 : 0)
