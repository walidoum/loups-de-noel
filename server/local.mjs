// Serveur de secours et de test : sert le jeu sur le réseau local, sans Supabase ni Internet.
//   npm run local            (port 4181, code animateur « lutin »)
//   PORT=8080 HOST_PIN=xxxx npm run local
import http from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { openDb } from './db.mjs'

const PORT = Number(process.env.PORT || 4181)
const PIN = process.env.HOST_PIN || 'lutin'
const DIST = fileURLToPath(new URL('../dist/', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const lan = Object.values(networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal)?.address
const lanUrl = lan ? `http://${lan}:${PORT}/` : null

const db = await openDb(PIN)
const listeners = new Map() // code → connexions SSE

const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  try {
    if (url.pathname === '/local/info') return json(res, 200, { local: true, lanUrl })
    if (url.pathname.startsWith('/local/rpc/') && req.method === 'POST') {
      let body = ''
      for await (const c of req) { body += c; if (body.length > 100_000) return json(res, 413, { message: 'TOO_LARGE' }) }
      const fn = url.pathname.slice(11), args = JSON.parse(body || '{}')
      try {
        const out = await db.rpc(fn, args)
        if (/^lw_(host_step|reset|kick)$/.test(fn)) for (const l of listeners.get(String(args.p_code).toUpperCase()) ?? []) l.write('data: sync\n\n')
        return json(res, 200, out)
      } catch (e) { return json(res, 400, { message: e.message }) }
    }
    if (url.pathname === '/local/events') {
      const code = (url.searchParams.get('code') || '').toUpperCase()
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
      res.write('data: hello\n\n')
      if (!listeners.has(code)) listeners.set(code, new Set())
      listeners.get(code).add(res)
      req.on('close', () => listeners.get(code)?.delete(res))
      return
    }
    let file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)))
    if (!file.startsWith(DIST)) return json(res, 403, {})
    if (file.endsWith(path.sep)) file += 'index.html'
    if (!existsSync(file) || !statSync(file).isFile()) return json(res, 404, { message: 'Introuvable' })
    const size = statSync(file).size, type = TYPES[path.extname(file)] || 'application/octet-stream'
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '') // Safari exige les requêtes partielles pour la vidéo
    if (range) {
      const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : size - 1, size - 1)
      if (start > end) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end() }
      res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 })
      return createReadStream(file, { start, end }).pipe(res)
    }
    res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes' })
    createReadStream(file).pipe(res)
  } catch (e) { if (!res.headersSent) json(res, 500, { message: 'Erreur serveur' }); else res.end() }
})
server.keepAliveTimeout = 75000 // évite de couper une connexion au moment où le navigateur la réutilise
server.listen(PORT, () => {
  console.log(`\n  LES LOUPS DE NOËL, mode local`)
  console.log(`  Animateur : http://localhost:${PORT}/#/animateur   (code : ${PIN})`)
  console.log(`  Téléphones sur le même Wi-Fi : ${lanUrl ?? 'aucun réseau détecté'}\n`)
})
