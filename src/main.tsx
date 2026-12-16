import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { Player } from './player/Player'
// L'interface animateur (et les réponses) n'est chargée que sur l'écran de présentation.
const Host = lazy(() => import('./host/Host'))
const read = () => location.hash.replace(/^#\/?/, '')
function App() {
  const [h, setH] = useState(read); useEffect(() => { const f = () => setH(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  if (h.startsWith('animateur')) return <Suspense fallback={<div className="boot"><i className="spin" />Ouverture du village…</div>}><Host /></Suspense>
  return <Player code={/^j\/([a-z]{4})/i.exec(h)?.[1]?.toUpperCase() ?? ''} />
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
