# GOTHAM VJ — V2.0 (100 % AUTOPILOT)

LOGICIEL DE VJ **100 % AUTOPILOT** POUR LES SOIRÉES GOTHAM : ARCHITECTURE 3 COLONNES FIXES (`100VH`), ZÉRO GLOW, 100 % MAJUSCULES, CAPTURE AUDIO CARTE SON USB / TABLE DE MIXAGE **PCM STÉRÉO 48 KHZ · FFT 1024**, ET SORTIE LIVE PLEIN ÉCRAN 60 FPS DANS `live.html`.

**100 % LOCAL, STATIQUE, HORS-LIGNE ET GRATUIT (0 €)** : ZÉRO BUILD, ZÉRO SERVEUR, ZÉRO MODULE ES, ZÉRO `fetch()` LOCAL, ZÉRO DÉPENDANCE EXTERNE. FONCTIONNE EN DOUBLE-CLIQUANT **`index.html`** DANS CHROME OU EDGE SOUS WINDOWS (`file://`).

*(La V1.0.0 est archivée intacte sur la branche Git `archive/v1.0.0`. `controller.html` redirige automatiquement vers `index.html`.)*

---

## 1. DÉMARRAGE RAPIDE

1. DOUBLE-CLIQUER **`index.html`**.
2. CLIQUER LE BOUTON POP-OUT **`LIVE OFF`** SUR LE COIN SUPÉRIEUR DROIT DE LA PRÉVISUALISATION (OU TOUCHE **`L`**) POUR OUVRIR `live.html`, PUIS **WINDOWS + MAJ + →** ET **F11** SUR L'ÉCRAN 2.
3. DANS LA COLONNE DROITE (BLOC **AUDIO & BPM**) :
   - CHOISIR VOTRE **CARTE SON USB / TABLE** (PCM 48 KHZ STÉRÉO, ZÉRO LARSEN) ET CLIQUER **ACTIVER**, OU PASSER EN MODE **FICHIER** (MP3 / WAV) POUR TESTER.
4. PILOTER LA SOIRÉE AVEC :
   - LE **SLIDER MAÎTRE ÉNERGIE** (`0 % CALME ↔ 100 % ÉNERGIQUE`) + **`AUTO ÉNERGIE : ON / OFF`** (`CHILL / GROOVE / KICKS`) ;
   - LES **PRESETS D'AUTOPILOTAGE** (`WARM UP`, `CLUB`, `PEAK TIME` + VOS PRESETS COMPLETS) DANS LA VUE GÉNÉRALE ;
   - LES **6 CALQUES FIXES** À GAUCHE (CLIC = OUVRIR LES OPTIONS + POOL COCHABLE, `×` = REVENIR AUX PRESETS, DRAG & DROP = RÉORDONNER).

---

## 2. ARCHITECTURE 3 COLONNES (`100VH`, ZÉRO SCROLL GLOBAL)

- **COLONNE GAUCHE (`230 PX`) — 6 CALQUES FIXES DU HAUT VERS LE BAS** :
  1. **`FILTRES`** (`A`) : Rack 9 FX Pads (Numpad `1–9`, flashs en `overlay` Photoshop) + Pool filtres cochables incluant **`MOSAÏQUE 1 / 2 / 3`** (pixelisation carrée 100 % brute sans anticrénelage, `imageSmoothingEnabled = false`).
  2. **`TEXTURES`** (`Z`) : 8 textures grunge `assets/overlay/` optimisées 2K max (`cover × 1.18`, défaut `20 %` `SUPERPOS.`, `FIXE / PULSE / FLIP BEAT / DÉRIVE / GLITCH`).
  3. **`TEXTE`** (`E`) : style `PLEIN`, étirement `1.8×` fixe, centré en vue `1`, grilles **`1 / 4 / 6 / 9`**, liste sauvegardée de DJs/Textes (`Entrée` ajoute & affiche, poubelle supprime), zéro rotation, zéro opacité.
  4. **`SYMBOLES`** (`R`) : pool cochable, grilles **`1 / 4 / 6 / 9`** (centré en vue `1`), échelle `0.70 → 1.30`, rotation animable, fusion `NORMAL / INVERT / SUPERPOS. / PRODUIT`.
  5. **`CYBER`** (`T`) : Cyber + Graff réunis, toujours seul et débordant (`1.15 → 2.60`), fusion `NORMAL / INVERT / SUPERPOS.`.
  6. **`FOND`** *(verrouillé tout en bas, toujours `CUT 0 MS`)* : grille unifiée des **8 couleurs GRUNGE** (base noire + `overlay`), **`CAMÉRA`** (anti-conflit Windows, label matching, zéro cadre rose) et **2 VIDÉOS PRÉCHARGÉES** (`SUBWAY` = `assets/videos/subway_surfers.mp4`, `SLIME` = `assets/videos/slime.mp4`, figées en fin de vidéo + switch immédiat au prochain beat).
- **COLONNE DU MILIEU (`1FR`)** :
  - **VUE GÉNÉRALE AUTOPILOT & PRESETS** (par défaut ou clic `×`) : enregistrement/chargement/`MÀJ`/suppression de presets complets (incluant slider Énergie & `AUTO ÉNERGIE`), `SKIP MAINTENANT`, `AMPLITUDE ANIMATIONS`, `SENSIBILITÉ AUX DROPS`, `HORLOGE AUTONOME SI SILENCE`, `APERÇU CAM DOUBLE FLUX`.
  - **VUE CALQUE** : encadré dédié `AUTOPILOT DU CALQUE` en haut + options strictes et pool cochable en dessous.
- **COLONNE DROITE (`340 PX`)** :
  1. **APERÇU LIVE 16:9** + bouton pop-out **`LIVE ON / OFF [L]`** + `APERÇU ON / OFF`.
  2. **SLIDER MAÎTRE ÉNERGIE (`0 % CALME ↔ 100 % ÉNERGIQUE`)** + **`AUTO ÉNERGIE`** + `CHILL / GROOVE / KICKS` + barre `DRUMS`.
  3. **AUDIO & BPM** : `CARTE SON / TABLE` (PCM stéréo 48 kHz · FFT 1024 · `< 250 HZ` / `250–4 KHZ` / `> 4 KHZ` + RMS global) / `FICHIER`, `GAIN AUTO (AGC)`, BPM (`÷2`, `×2`, `TAP [M]`, `AUTO`).

---

## 3. RACCOURCIS CLAVIER (AZERTY + PAVÉ NUMÉRIQUE)

| TOUCHE | ACTION |
| --- | --- |
| `L` | OUVRIR / RAMENER LA FENÊTRE **LIVE** (`live.html`) |
| `NUM 1` … `NUM 9` (MAINTENIR) | 9 FX PADS EN DIRECT (FLASHS ROSE / BLANC / NOIR EN `OVERLAY`) |
| `A Z E R T` | ACTIVER / COUPER LES 5 CALQUES MOBILES (DE HAUT EN BAS) |
| `ESPACE` | PLAY / PAUSE (MODE FICHIER) |
| `M` | TAP TEMPO |
| `ÉCHAP` | QUITTER UN CHAMP OU FERMER L'ONGLET CENTRAL (`×`) |

---

## 4. INDEXER & OPTIMISER LES ASSETS (`tools/fetch-assets.ps1`)

1. DÉPOSER VOS FICHIERS DANS `assets/symboles/`, `assets/cyber/`, `assets/graff/`, `assets/overlay/`, `assets/textures/`, `assets/videos/` (`subway_surfers.mp4`, `slime.mp4`) ET `assets/polices/`.
2. CLIC DROIT SUR **`tools/fetch-assets.ps1` → « EXÉCUTER AVEC POWERSHELL »** :
   - REDIMENSIONNE AUTOMATIQUEMENT LES OVERLAYS `assets/overlay/` EN **2K MAX (`2048 PX`)** ;
   - CHERCHE `ffmpeg` (PATH, `tools/bin/ffmpeg`, SCOOP / CHOCOLATEY / WINGET) ET TÉLÉCHARGE UN BUILD PORTABLE DANS `tools/bin/ffmpeg` S'IL EST ABSENT, SANS DROIT ADMIN ;
   - COMPRESSE `assets/videos/` EN **1080P H.264** (`CRF 30`, SANS PISTE AUDIO, `+FASTSTART`), LES FICHIERS DÉJÀ TRAITÉS SONT RECONNUS ET IGNORÉS ;
   - RÉGÉNÈRE `assets/manifest.json`, `assets/manifest.js` ET `assets/masks.js`.

   OPTION **`-MaxSeconds 120`** : COUPE LES FONDS À 2 MINUTES (ORIGINAUX ARCHIVÉS DANS `assets/videos/_originaux/`). OPTION **`-Offline`** : AUCUN TÉLÉCHARGEMENT.
