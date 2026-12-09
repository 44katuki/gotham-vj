# GOTHAM VJ — v0.4.0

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
   - activer **AUTOPILOTE** pour laisser la soirée tourner en autonomie ;
   - saisir le nom du DJ dans la barre haute **`DJ EN COURS`** et cliquer **AFFICHER / MASQUER** en un clic.

---

## 2. Récupérer et indexer les assets (`CYBER` et `GRAFF` inclus)

Les visuels GOTHAM se téléchargent depuis le Drive ou se déposent directement en local dans `assets/` :

1. Ouvrir le dossier `tools/` dans l'explorateur Windows.
2. **Clic droit sur `fetch-assets.ps1` → « Exécuter avec PowerShell »**.
3. Dans le contrôleur, cliquer **Recharger les assets** (onglet **ASSETS**) — ou recharger la page.

Le script PowerShell natif :
- ignore les fichiers déjà présents et non vides ;
- crée et gère les dossiers `assets/logos/`, `assets/symboles/`, `assets/cyber/` (Drive `CYBER`), `assets/graff/` (Drive `GRAFF`), `assets/titres/`, `assets/textures/`, `assets/polices/` ;
- **scanne automatiquement en local** toute image (`.png`, `.jpg`, `.jpeg`, `.webp`) déposée dans ces dossiers, même sans téléchargement Drive ;
- détecte `alpha` / `dark`, génère `assets/manifest.json` + `assets/manifest.js`, et calcule les masques 64×64 (`assets/masks.js`) pour logos, symboles, cyber et graff.

---

## 3. Autopilote avancé (soirée complète en autonomie)

Un bouton maître **AUTOPILOTE ON/OFF** et **3 piliers indépendants** :

- **Fonds** : alterne les fonds tous les `4, 8, 16, 32 ou 64 beats` sans jamais répéter le précédent. La `Caméra` est exclue par défaut (case **Inclure Caméra**). Option **Réagir aux drops (Cut)** : passe en cut sec sur les grosses montées d'énergie.
- **Assets (Auto-switch)** : pour chaque couche d'asset (`logo`, `symbole`, `cyber`, `graff`), change automatiquement d'asset tous les `2, 4, 8, 16 ou 32 beats` dans la **même catégorie** ou le **pool mixte (Logos + Symboles + Cyber + Graff)**, sans jamais répéter les 2 derniers. Peut varier la disposition et l'animation.
  - **Protection absolue du nom du DJ** : l'autopilote ne modifie, n'efface et ne masque jamais les couches `texte` ou `titre` du DJ.
- **Filtres** : fait tourner 1 à 2 filtres cohérents tous les `4, 8, 16, 32 ou 64 beats`, en respectant **BYPASS FX**.

---

## 4. Audio pro, Gain Auto (AGC) & BPM

- **Entrées** : bascule propre **FICHIER ↔ MICRO** avec choix du périphérique audio et libération systématique des pistes (`track.stop()`). En pause fichier, les niveaux décroissent doucement vers 0.
- **Gain Auto (AGC) à dynamique préservée** : normalise le niveau moyen sur une fenêtre lente (~5 s, gain borné 0,4× à 6×) sans compresser ni écraser les pics ni les drops. Le ratio `energy` (énergie instantanée / moyenne longue) fait réagir les visuels sur les grosses basses.
- **Détection BPM & Tap Tempo** :
  - détection d'onsets multi-bandes (kick 30–140 Hz, caisse claire 140–600 Hz, attaque/hi-hats 2–10 kHz) indépendante du framerate (60 / 120 / 144 Hz) ;
  - estimation BPM robuste dans la plage **85–175 BPM** avec repliement d'octave automatique et score de confiance ;
  - horloge de phase verrouillée (**PLL**) pour maintenir la cadence même pendant les breaks courts ;
  - **Tap Tempo** (`TAP` ou touche `M`) sur 4 à 8 appuis (reset après 3 s), recalage immédiat de la phase, retour en mode **AUTO** en un clic.

---

## 5. Interface & Direction Artistique (aplat strict)

Interface 100 % aplats francs (zéro glow, zéro dégradé, zéro `border-radius`), palette GOTHAM officielle (`#141414`, `#1B1B1B`, `#242424`, `#2E2E2E`, `#FFFFFF`, `#9A9A9A`, actif `#FF1AAC` + texte `#141414`, blackout `#D92626`).

- **Barre haute fixe** : `GOTHAM VJ`, **Ouvrir Live**, voyants de synchro/live, **`DJ EN COURS`** + **AFFICHER/MASQUER**, **BYPASS FX [X]**, **BLACKOUT [B]**.
- **5 onglets** :
  1. **FONDS** : 6 fonds (`Particules`, `ASCII`, `Rose`, `Noir`, `Grunge`, `Caméra`), vitesse de transition (`CUT 0 ms`, `RAPIDE 250 ms`, `DOUX 600 ms`), taille ASCII (`GROS`, `MOYEN`, `FIN`), choix caméra + **Autoriser / Réessayer**, Autopilote Fonds.
  2. **ASSETS** : Logos, Symboles, Cyber, Graff, Titres PNG, Recharger les assets, Disposition, Animation, Auto-switch d'assets.
  3. **TEXTE** : champ libre, 4 presets (`GOTHAM`, `GOTHAM SOUND SYSTEM`, `FREE`, `RESIDENCY`), 4 styles (`Plein`, `Contour`, `Inversé`, `Mixte`).
  4. **FILTRES** : presets, pile active, tous les filtres, Autopilote Filtres.
  5. **SETS** : sauvegarde, rappel (`Maj+1..9`), suppression, export/import JSON (3 sets démo inclus : `OPEN MIC`, `DJ SET`, `CLOSING`).
- **Couches côte à côte** : pile des 6 couches de **haut en bas** (touches `A Z E R T Y`, `↑` monte visuellement et en z-index) + inspecteur compact avec sélecteur de **Couleur** (`Auto`, `Blanc`, `Rose`, `Noir`) et réglages Auto-switch par couche.
- **Colonne droite** : mini-aperçu live léger (~15 fps, bouton **APERÇU ON / OFF** persisté), Audio & BPM, Autopilote global, Maîtres (`BLACKOUT`, `FREEZE`, `PUNCH`, `BYPASS FX`), boutons momentanés **Hold** (`FLASH ROSE`, `INVERT`, `STROBE` bridé à 4 flashs/s max et 120 ms de noir), et raccourcis repliables.

---

## 6. Raccourcis clavier (100 % AZERTY)

Tous les raccourcis sont désactivés lorsque le curseur est dans un champ texte ou une liste déroulante (sauf `Échap` qui quitte le champ).

| Touche | Action |
| --- | --- |
| `1` … `6` (`& é " ' ( -` ou pavé num.) | Fonds 1 à 6 |
| `Maj + 1` … `9` | Charger les Sets 1 à 9 |
| `A` `Z` `E` `R` `T` `Y` | Afficher / masquer les couches 1 à 6 (haut → bas) |
| `0` | Masquer / réafficher toutes les couches |
| `Espace` | Lecture / pause (mode fichier) |
| `M` | Tap Tempo |
| `G` | Mode de fusion suivant sur la couche sélectionnée |
| `B` | Blackout |
| `F` | Freeze |
| `P` | Punch |
| `X` | Bypass FX (ignore les filtres sans les supprimer) |
| `Suppr` | Supprimer la couche sélectionnée |
| `Entrée` | Appliquer le texte (uniquement dans un champ texte ou DJ) |
| `Échap` | Quitter le champ en cours |

Portail (`index.html`) : `C` ouvre le contrôleur, `L` ouvre la live.

---

## 7. Structure du code

```
gotham-vj/
  index.html                      portail plat (C / L)
  controller.html                 contrôleur 5 onglets, 100 % aplats
  live.html                       sortie live plein écran
  js/core/state.js                schéma v4, sanitize (compat v1/v2/v3), persistance
  js/core/sync.js                 SyncBus (BroadcastChannel + repli localStorage + instanceId)
  js/core/assets.js               manifeste, cache masques 64×64, reload dynamique
  js/core/scenes.js               registre des 6 fonds, transitions, StrobeBudget global
  js/core/loop.js                 RAF, FPS glissant, paliers qualité
  js/core/grain.js                grain 12 fps + vignette
  js/core/audio/audio-module.js   interface commune AudioModule
  js/core/audio/bands.js          bandes spectrales, lissage, DynamicAGC
  js/core/audio/bpm.js            flux spectral multi-bandes, BPM 85–175, PLL, Tap Tempo
  js/core/audio/file-module.js    entrée fichier (MP3/WAV/M4A/OGG) + décroissance pause
  js/core/audio/mic-module.js     entrée micro / ligne (anti-larsen)
  js/scenes/particles.js          fond 1 : particules roses + crâne (`logo-no-text`, figé en FREEZE)
  js/scenes/ascii.js              fond 2 : ASCII ratio 1:1, tailles gros/moyen/fin, offscreen 30 Hz
  js/scenes/rose.js               fond 3 : aplat rose uni `#FF1AAC`
  js/scenes/noir.js               fond 4 : aplat noir uni `#141414`
  js/scenes/grunge-fond.js        fond 5 : page du book en négatif
  js/scenes/camera.js             fond 6 : caméra en direct (garde anti-boucle getUserMedia)
  js/ui/controller-state.js       état, DJ rapide, sets, autopilote 3 piliers
  js/ui/controller-layers.js      pile de couches haut→bas (AZERTY) + inspecteur
  js/ui/controller-panels.js      5 onglets + mini-aperçu live (~15 fps)
  js/ui/controller.js             point d'entrée, audio, BPM, raccourcis AZERTY, boucle pump
  js/ui/live.js                   rendu live aplats secs, couleurs, Hold, Wake Lock, heartbeat
  assets/                         manifeste généré, masques, dossiers assets (dont cyber/ et graff/)
  tools/fetch-assets.ps1          téléchargement Drive + scan local automatique + masques
```

---

## 8. Historique

- **v0.4.0** — refonte Autopilote-First : micro/ligne + AGC dynamique + détection BPM multi-bandes / PLL / Tap Tempo, auto-switch d'assets par couche (avec protection DJ et dossiers `CYBER` & `GRAFF`), UI 100 % aplats stricts sans glow, 5 onglets, barre rapide `DJ EN COURS`, raccourcis 100 % AZERTY, mini-aperçu live, modes Hold (`FLASH ROSE`, `INVERT`, `STROBE` bridé), `BYPASS FX`, sélecteur de couleur par couche, et correction de tous les bugs audités.
- **v0.3.0** — 6 fonds, dispositions, animations, 13 filtres, caméra, autopilote de base.
- **v0.2.0** — pile de 6 couches, modes de fusion, sets JSON, titres PNG.
- **v0.1.0** — première version minimale.
