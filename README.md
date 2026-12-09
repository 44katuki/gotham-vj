# GOTHAM VJ — v0.5.0

Logiciel de VJ **Autopilote-First** pour les soirées GOTHAM : visuels 2D générés en code, audio-réactifs (fichier local ou entrée micro/ligne), pilotés depuis une fenêtre « contrôleur » et affichés en plein écran sur une seconde fenêtre « live » (écran ou projecteur).

**100 % local, statique, hors-ligne et gratuit** : zéro build, zéro serveur, zéro module ES, zéro `fetch()` local, zéro dépendance externe. Fonctionne directement en double-cliquant `index.html` dans Chrome ou Edge sous Windows (`file://`).

---

## 1. Démarrage rapide

1. Double-cliquer `index.html`.
2. Cliquer **Ouvrir le contrôleur** (`C`), puis **Ouvrir la sortie live** (`L`).
3. Déplacer la fenêtre live sur l'écran 2 : **Windows + Maj + flèche droite**.
4. Passer la live en plein écran : **F11** (l'écran reste allumé via Wake Lock).
5. Dans le contrôleur :
   - choisir **FICHIER** (MP3/WAV/M4A/OGG) ou **MICRO** (micro / entrée ligne, AGC activé par défaut, jamais relié aux haut-parleurs : zéro larsen) ;
   - activer **AUTOPILOTE** (`Num 0`) et choisir un profil (**CALME**, **CLUB**, **ÉNERGIE**) ;
   - jouer les **9 FX Pads** au clavier avec **Numpad 1–9** ;
   - saisir le nom du DJ dans la barre haute **`DJ EN COURS`** et cliquer **AFFICHER / MASQUER** en un clic.

---

## 2. Récupérer et indexer les assets (`CYBER`, `GRAFF`, `SYMBOLES` PNG transparents)

1. Déposer vos fichiers PNG dans :
   - `assets/logos/`
   - `assets/symboles/NOIR/` *(prioritaire pour les nouveaux symboles PNG transparents)* ou `assets/symboles/`
   - `assets/cyber/` *(14 PNG `CYBER_1`..`CYBER_12`, `CYBER_1_ROSE`, `CYBER_2_ROSE`)*
   - `assets/graff/` *(`MERCH.png`, `PLAYSTRIES.png`, `STRASS DIAMOLLY.png`, etc.)*
   - `assets/textures/` et `assets/polices/`
2. Dans `tools/`, **clic droit sur `fetch-assets.ps1` → « Exécuter avec PowerShell »**.
3. Dans le contrôleur (onglet **ASSETS**), cliquer **Recharger les assets**.

Le script PowerShell natif :
- ne télécharge plus `Titres PNG` (supprimés de l'interface en v0.5.0 ; les anciens états/sets restent rétrocompatibles) ;
- supporte à la fois le téléchargement Drive (table d'IDs + dossiers partagés `$DriveFolders`) et le **scan local récursif automatique** (`.png`, `.jpg`, `.jpeg`, `.webp`) ;
- détecte avec précision `alpha` (transparence réelle) et `dark` (calculé uniquement sur les pixels non transparents) afin d'appliquer les couleurs **Rose / Blanc / Noir** en pleine résolution nette sur tous les PNG transparents.

---

## 3. Interface 100 % aplats & Panneau Calques permanent

Interface 100 % aplats francs (zéro glow, zéro dégradé, zéro `border-radius`), palette GOTHAM officielle (`#141414`, `#1B1B1B`, `#242424`, `#2E2E2E`, `#FFFFFF`, `#9A9A9A`, actif `#FF1AAC` + `#141414`, danger `#D92626`).

- **Colonne gauche en 2 panneaux indépendants** :
  - **Haut (onglets fixes + contenu scrollable)** : `FONDS` · `ASSETS` · `TEXTE` · `FILTRES` · `SETS`. Changer d'onglet ou scroller ne déplace jamais les calques.
  - **Bas (CALQUES permanent)** : pile de 6 calques de haut en bas (`A Z E R T Y`) à gauche + inspecteur détaillé à droite, chacun avec son propre scroll.
- **Onglet ASSETS** : Logos, Symboles, Cyber, Graff + indicateur **`Cible : ...`** + boutons directs **Couleur** (`Auto / Rose / Blanc / Noir`), **Disposition** (`Un / Quatre / Six / Huit / Neuf`), **Animation** (`Fixe / Pulse / Flash / Dérive / Glitch / Défilé / Rotation`) + Auto-switch d'assets.
- **Onglet TEXTE & Inspecteur Texte** : 4 presets (`GOTHAM`, `GOTHAM SOUND SYSTEM`, `FREE`, `RESIDENCY`), 4 styles (`Plein`, `Contour`, `Inversé`, `Mixte`) et slider **`ÉTIREMENT VERTICAL`** (`0.50` → `3.00`, défaut `1.15` + bouton reset `1.15`).
- **Colonne droite** :
  1. **Mini-aperçu live fidèle** (dispositions, animations, couleurs, `scaleY`, bandeau DJ et 9 FX Pads en temps réel + bouton `APERÇU ON / OFF` persisté).
  2. **AUTOPILOTE** : bouton maître `[Num0]`, 3 profils (**CALME** / **CLUB** / **ÉNERGIE**), 4 piliers (`FONDS`, `ASSETS`, `FILTRES`, `FX`) et barre de cadence en direct.
  3. **RACK FX · NUMPAD 1–9** : 9 pads en mode Hold + coin `[A]` par pad pour l'inclure dans l'Autopilote FX (`Beats` / `Drops` / `Hybride`).
  4. **Audio, AGC & BPM** : `FICHIER / MICRO`, VU-mètres plats, `GAIN AUTO (AGC)`, `INTENSITÉ`, détecteur BPM 12 s avec 3 carrés de confiance, `÷2`, `×2`, `TAP [M]`, `AUTO`.
  5. **Maîtres** (`BLACKOUT [B]`, `FREEZE [F]`, `PUNCH [P]`, `BYPASS FX [X]`) + aide raccourcis repliable.

---

## 4. Rack 9 FX Pads (Pavé Numérique + Autopilote FX)

| Touche | Effet | Comportement |
| --- | --- | --- |
| `Num 1` | **FLASH ROSE** | Aplat `#FF1AAC` (burst auto 110 ms sous `StrobeBudget`) |
| `Num 2` | **INVERT** | Négatif instantané plein cadre (`difference` `#FFFFFF`) |
| `Num 3` | **STROBE** | Stroboscope blanc/rose strictement bridé (4 flashs/s max, 120 ms noir) |
| `Num 4` | **FLASH BLANC** | Impact `#FFFFFF` (burst auto 90 ms sous `StrobeBudget`) |
| `Num 5` | **GLITCH CUT** | Cisaillement horizontal 8 tranches + aberration rose/blanc |
| `Num 6` | **ZOOM SLAM** | Coup de zoom brutal (`1.0 → 1.18`) + bascule `±2.5°` |
| `Num 7` | **MIROIR** | Symétrie gauche/droite (4 quadrants sur gros kick) |
| `Num 8` | **DUOTONE** | Bichromie extrême GOTHAM `#141414` + `#FF1AAC` (60 FPS) |
| `Num 9` | **BLACK CUT** | Coupure noire sèche instantanée tant que maintenu |

---

## 5. Raccourcis clavier (AZERTY + Numpad)

Désactivés automatiquement dans un champ texte ou une liste déroulante (sauf `Échap`).

| Touche | Action |
| --- | --- |
| `& é " ' ( -` (`Digit1`–`Digit6`) | Fonds 1 à 6 (`Particules`, `ASCII`, `Rose`, `Noir`, `Grunge`, `Caméra`) |
| `Maj + 1` … `9` | Charger les Sets 1 à 9 |
| `Num 1` … `Num 9` (maintenir) | 9 FX Pads en direct |
| `Num 0` | Basculer **AUTOPILOTE ON / OFF** |
| `Num .` | Basculer **BLACKOUT** |
| `Num +` | Envoyer un **FLASH ROSE** court |
| `A Z E R T Y` | Afficher / masquer les calques 1 à 6 (haut → bas) |
| `0` | Masquer / réafficher tous les calques |
| `Espace` | Lecture / pause (mode fichier) |
| `M` | Tap Tempo |
| `G` | Mode de fusion suivant sur le calque sélectionné |
| `B` / `F` / `P` / `X` | Blackout / Freeze / Punch / Bypass FX |
| `Suppr` | Supprimer le calque sélectionné |
| `Entrée` | Appliquer le texte (uniquement dans un champ texte ou DJ) |
| `Échap` | Quitter le champ en cours |

---

## 6. Structure du code

```
gotham-vj/
  index.html                      portail plat (C / L)
  controller.html                 contrôleur 2 panneaux indépendants + Rack 9 FX Pads
  live.html                       sortie live plein écran
  js/core/state.js                schéma v5, sanitize (compat v1–v4), FX Pads, profils autopilote
  js/core/render-utils.js         moteur de rendu partagé (dispositions, couleurs, scaleY, 9 FX Pads)
  js/core/sync.js                 SyncBus (BroadcastChannel + repli localStorage + instanceId)
  js/core/assets.js               manifeste, cache masques 64×64, reload dynamique
  js/core/scenes.js               registre des 6 fonds, transitions, StrobeBudget global
  js/core/loop.js                 RAF, FPS glissant, paliers qualité
  js/core/grain.js                grain 12 fps + vignette
  js/core/audio/audio-module.js   interface commune AudioModule
  js/core/audio/bands.js          bandes spectrales, lissage, DynamicAGC
  js/core/audio/bpm.js            détection BPM 12 s multi-bandes, PLL, Tap Tempo, ÷2 / ×2
  js/core/audio/file-module.js    entrée fichier (MP3/WAV/M4A/OGG) + décroissance pause
  js/core/audio/mic-module.js     entrée micro / ligne (anti-larsen)
  js/scenes/                      6 fonds : particles, ascii, rose, noir, grunge-fond, camera
  js/ui/controller-state.js       état, ciblage asset, DJ rapide, sets, autopilote 4 piliers
  js/ui/controller-layers.js      panneau calques permanent + inspecteur (scaleY, couleur, auto-switch)
  js/ui/controller-panels.js      5 onglets, Rack 9 FX Pads, mini-aperçu fidèle via GVJ.Render
  js/ui/controller.js             point d'entrée, audio, BPM, raccourcis AZERTY + Numpad
  js/ui/live.js                   rendu live plein écran via GVJ.Render, Wake Lock, heartbeat
  tools/fetch-assets.ps1          téléchargement Drive + scan local récursif + alpha/dark précis
```

---

## 7. Historique

- **v0.5.0** — layout 2 panneaux indépendants (onglets / calques permanent), moteur de rendu partagé `render-utils.js` (mini-aperçu 100 % fidèle à la live, dispositions 1/4/6/8/9 et animations calibrées vivantes même sans audio), Rack 9 FX Pads sur Numpad 1–9 + 4e pilier Autopilote FX + 3 profils (`Calme / Club / Énergie`), slider d'étirement vertical texte (`scaleY`), BPM 12 s + confiance + `÷2 / ×2`, suppression Titres PNG, support complet `CYBER`, `GRAFF` et `SYMBOLES` PNG transparents.
- **v0.4.0** — entrée micro/ligne + AGC dynamique + détection BPM multi-bandes / PLL / Tap Tempo, auto-switch d'assets par couche, UI aplats stricts, barre `DJ EN COURS`, raccourcis AZERTY.
- **v0.3.0** — 6 fonds, dispositions, animations, 13 filtres, caméra, autopilote de base.
- **v0.2.0** — pile de 6 couches, modes de fusion, sets JSON.
- **v0.1.0** — première version minimale.
