# Les Loups de Noël : sauvez l'entrepôt du Père Noël

Jeu multijoueur de rôles secrets pour apprendre le Lean en 10 minutes. Quatre nuits, quatre sabotages, des énigmes Lean, des votes et un traître.

- **Animateur** : `…/#/animateur`, sur l'ordinateur relié au vidéoprojecteur.
- **Participants** (6 à 120) : ils scannent le QR Code. Rien à installer.

## Mise en ligne (environ 15 minutes, gratuit)

### 1. Créer la base de données
1. Créer un compte et un projet sur [supabase.com](https://supabase.com) (offre gratuite, région Europe). Un projet déjà utilisé pour LogiStock convient : les deux jeux ont des tables séparées.
2. **SQL Editor** : coller tout [`supabase/setup.sql`](supabase/setup.sql), puis **Run**.

### 2. Choisir le code animateur
Dans le même éditeur, avec votre propre code (4 caractères minimum) :
```sql
select public.lw_set_host_pin('VOTRE-CODE');
```
Seule une empreinte est enregistrée. N'écrivez jamais ce code dans le dépôt.

### 3. Relier GitHub à Supabase
1. Créer un dépôt **public** vide, puis envoyer le projet :
   ```bash
   git remote add origin https://github.com/VOTRE-PSEUDO/loups-de-noel.git
   git push -u origin main
   ```
2. **Settings > Secrets and variables > Actions > Variables > New repository variable**

   | Nom | Où la trouver dans Supabase |
   |---|---|
   | `VITE_SUPABASE_URL` | Project Settings > Data API > Project URL |
   | `VITE_SUPABASE_ANON_KEY` | Project Settings > API Keys > clé **publishable** (ou `anon`) |

   Cette clé est publique par conception : elle n'ouvre que les fonctions du jeu. **N'utilisez jamais** la clé `secret` ou `service_role`.

### 4. Publier
1. **Settings > Pages > Source : GitHub Actions**.
2. **Actions > Publier le jeu > Run workflow**.
3. Le jeu est sur `https://VOTRE-PSEUDO.github.io/loups-de-noel/`. Le QR Code s'adapte seul.

Supabase met en pause un projet gratuit resté inactif : ouvrez le jeu la veille et le matin même.

## Plan B sans Supabase

```bash
npm install
npm run local
```
L'ordinateur sert le jeu et la base. Les téléphones doivent être sur le **même Wi-Fi**. Adresse : http://localhost:4181/#/animateur, code animateur `lutin` (modifiable : `HOST_PIN=xxxx npm run local`). Beaucoup de Wi-Fi d'école isolent les appareils : essayez sur place, ou utilisez un partage de connexion. macOS peut demander d'autoriser les connexions entrantes : acceptez.

## Répéter

1. Créer une partie, la rejoindre avec deux vrais téléphones, dont un en 4G.
2. Ajouter des habitants simulés : `npm run bots -- CODE 12`. Sans fichier `.env`, la commande vise le serveur local ; avec un `.env` rempli, Supabase.
3. Attendre « Vidéos prêtes », lancer en pilote automatique, vérifier le son.

Contrôles : `npm test` (règles, fuite de rôles, votes, jauge, durée) ; `npx playwright install webkit` puis `npm run e2e` (parcours avec captures) ou `npm run e2e -- --auto` (vraie partie de 10 minutes).

## Pendant la partie

| Touche | Action |
|---|---|
| Espace ou flèche droite | Étape suivante (pendant un second tour : clore le vote) |
| Flèche gauche | Étape précédente (rien n'est rejoué ni recompté) |
| P | Pause du pilote automatique |
| M / F | Son / plein écran |

| Début | Étape |
|---|---|
| 0:00 | Introduction, rôles, règles |
| 1:00 | Entrepôt et jauge |
| 1:30 | Nuit 1 : le lutin aux jambes épuisées |
| 3:15 | Nuit 2 : le cimetière des palettes, puis le traître |
| 5:15 | Nuit 3 : les camions fantômes |
| 7:15 | Nuit 4 : Noël est en danger |
| 9:15 | Final |

Si un second tour de vote fait perdre du temps, les explications et débats suivants se raccourcissent seuls. Si toute la meute tombe avant la nuit 4, les énigmes continuent sans nuit ni vote : la partie finit plus tôt.

## Règles

- **Rôles** : 6 à 8 joueurs, 2 loups ; 9 à 13, 3 loups ; 14 et plus, 4 loups. Toujours 1 voyante. Un lutin est le futur traître : il ne l'apprend qu'à la nuit 2. S'il est éliminé avant, un autre le remplace.
- **Nuit** : les loups votent un sabotage (2 suspects de plus, débat écourté ou jauge à −15). La voyante sonde un joueur. **Tous les autres font un choix factice au même moment**, sur le même écran : personne ne se trahit en touchant son téléphone.
- **Indice** : le Père Noël nomme 3 suspects dont un seul loup si le village répond bien, 5 ou 7 sinon.
- **Vote** : anonyme. Égalité : second tour de 8 secondes entre ex æquo ; nouvelle égalité : personne ne part.
- **Éliminés** : ils ne votent plus, mais répondent aux énigmes pour leur propre score, sans effet sur la jauge.
- **Victoire du village** : tous les loups éliminés, ou au moins la moitié des loups **et** une jauge à 50 % ou plus. L'option « Difficile » exige tous les loups : en simulation, c'est presque impossible en quatre votes dès 9 joueurs.

| Jauge | Effet | Points individuels | |
|---|---|---|---|
| Gaspillage identifié | +5 | Gaspillage | 500 |
| Bon outil Lean | +10 | Outil | 700 |
| Mauvaise réponse | −5 | Vitesse | jusqu'à 250 |
| Sabotage | −10 | Voter contre un loup | 300 |
| Loup éliminé | +10 | Loup : survivre / village dans l'erreur | 200 / 400 |
| Innocent éliminé | −10 | Traître : innocent éliminé | 400 |

Les réponses comptent à la majorité des vivants. Les primes de vote, de loup et de traître n'apparaissent qu'à la fin : affichées plus tôt, elles révéleraient les rôles.

## Modifier

| Quoi | Où |
|---|---|
| Énigmes, réponses, explications | `src/content/questions.ts` |
| Durées, KPI, sabotages, messages du traître | `src/content/scenario.ts` |
| Valeurs de la jauge et des primes | `supabase/setup.sql`, fonctions `lw_solve`, `lw_count`, `lw_host_step` (réexécuter le fichier), et l'affichage dans `src/host/Screens.tsx` |
| Répliques et émotions | `src/content/narration.json`, `studio/jeu.json`, `studio/clips.json` |

**Remplacer une vidéo** : déposer un MP4 H.264 16:9 du même nom dans `public/media`, avec son image `.jpg`. Prompts prêts à l'emploi : [`docs/PROMPTS_VIDEO.md`](docs/PROMPTS_VIDEO.md). **Refaire les vidéos actuelles** : `npm run videos`.

## Sécurité

- Les tables sont fermées. Le navigateur n'a accès qu'à 10 fonctions, qui vérifient un jeton secret par joueur.
- Un rôle n'est envoyé qu'à son propriétaire et, pour un loup, aux autres loups. L'écran animateur ne reçoit pas les rôles des vivants : le projeter ou l'inspecter ne révèle rien.
- Votes, visions et sabotages sont validés côté serveur, une seule fois par joueur et par nuit.
- Limite connue : les énigmes et leurs réponses figurent dans le code public du site. Un joueur qui lit le code source pendant la partie peut les trouver, mais pas les rôles.
- Seuls les prénoms ou pseudos sont enregistrés ; les parties de plus de 2 jours sont supprimées à la création suivante.

Le lien avec le cours est détaillé dans [`docs/PEDAGOGIE.md`](docs/PEDAGOGIE.md).
