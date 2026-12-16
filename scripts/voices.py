"""Enregistre les voix du jeu : un comédien et une émotion par phrase (studio/jeu.json), texte dans src/content/narration.json.
    python3 -m venv .venv && .venv/bin/pip install edge-tts && .venv/bin/python scripts/voices.py [video ...]
Utilise les voix neuronales de Microsoft Edge : le texte des répliques est envoyé à ce service. Les fichiers produits sont conservés
dans studio/voices : le rendu des vidéos et le jeu n'ont ensuite plus besoin de ce service."""
import asyncio, json, pathlib, sys
import edge_tts
R = pathlib.Path(__file__).resolve().parent.parent
CAST = {  # comédien : (voix, hauteur de base en Hz)
    'narrateur': ('fr-FR-YvesNeural', 0), 'conteuse': ('fr-CH-ArianeNeural', 8), 'pipo': ('fr-CA-ThierryNeural', 55),
    'zoe': ('fr-CH-ArianeNeural', 34), 'mere': ('fr-FR-YvetteNeural', -8), 'santa': ('fr-CA-ThierryNeural', -38),
    'speedy': ('fr-CA-ThierryNeural', 55), 'loup': ('fr-FR-YvesNeural', -45)}
MOOD = {  # émotion : (débit %, hauteur Hz, volume %)
    'mystere': (-14, -14, -15), 'panique': (15, 32, 10), 'epuise': (-22, -20, -15), 'fier': (-3, 8, 5), 'surpris': (0, 34, 10), 'sournois': (-12, -8, -20),
    'joie': (10, 30, 8), 'epique': (-5, -12, 15), 'blase': (-13, -22, -5), 'colere': (14, 14, 15), 'triste': (-18, -10, -12)}
async def one(vid, i, text, who, mood, out=None):
    voice, base = CAST[who]; r, p, v = MOOD[mood]; out = out or R / 'studio/voices' / f'{vid}-{i}'; say = text.replace('Speedy', 'Spidi')
    for attempt in range(5):
        try:
            words, audio = [], b''
            async for c in edge_tts.Communicate(say, voice, rate=f'{r:+d}%', pitch=f'{p + base:+d}Hz', volume=f'{v:+d}%', boundary='WordBoundary').stream():
                if c['type'] == 'audio': audio += c['data']
                elif c['type'] == 'WordBoundary': words.append([c['text'], c['offset'] / 1e7, (c['offset'] + c['duration']) / 1e7])
            assert audio; out.with_suffix('.mp3').write_bytes(audio); out.with_suffix('.json').write_text(json.dumps({'words': words, 'soft': v < -10}, ensure_ascii=False)); return
        except Exception as e:
            if attempt == 4: raise
            await asyncio.sleep(2 * attempt + 1)
async def main():
    texts, play = json.loads((R / 'src/content/narration.json').read_text()), json.loads((R / 'studio/jeu.json').read_text())
    clips = json.loads((R / 'studio/clips.json').read_text())
    if not sys.argv[1:] or 'clips' in sys.argv:  # annonces courtes du Père Noël, jouées par l'écran animateur
        (R / 'studio/voices/clips').mkdir(parents=True, exist_ok=True)
        for k, c in clips.items(): await one(k, 0, c['text'], 'santa', c['mood'], R / 'studio/voices/clips' / k)
        print('clips', len(clips))
    for vid in [a for a in sys.argv[1:] if a != 'clips'] or ([] if sys.argv[1:] else texts):
        L = texts[vid]['lines']; assert len(L) == len(play[vid]), vid
        for i, (t, d) in enumerate(zip(L, play[vid])): await one(vid, i, t, *d.split(':'))
        print(vid, len(L), 'répliques')
asyncio.run(main())
