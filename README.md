# GOTHAM VJ

Petit logiciel de VJ pour les soirées GOTHAM : visuels 2D générés en code,
audio-réactifs, pilotés depuis une fenêtre « contrôleur » et affichés en plein
écran sur une seconde fenêtre « live » (écran ou projecteur).

Tout est **local et statique** : aucun serveur, aucune installation, aucune
connexion Internet. On double-clique `index.html`.

---

## 1. Démarrage rapide

1. Double-cliquer `index.html`.
2. Cliquer **Ouvrir le contrôleur**, puis **Ouvrir la sortie live**.
3. Glisser la fenêtre live sur l'écran 2 : **Windows + Maj + flèche droite**.
4. Passer la live en plein écran : **F11**.
5. Dans le contrôleur, **Charger MP3**, choisir un fichier, la musique démarre.

La live reprend l'état du contrôleur en moins de 200 ms. Si le contrôleur est
fermé, la live continue toute seule en mouvement lent.

> Le premier chargement audio demande un geste de l'utilisateur (politique
> d'autoplay des navigateurs) : c'est le clic sur « Charger MP3 ».

---

## 2. Récupérer les assets (une fois par machine)

Les visuels GOTHAM (logos, symboles, textures, police) ne sont pas dans le
dépôt : ils se téléchargent depuis le Drive.

1. Dans l'explorateur Windows, dossier `tools/`.
2. **Clic droit sur `fetch-assets.ps1` → « Exécuter avec PowerShell »**.
3. Attendre le bilan : chaque fichier est listé `OK` ou `ECHEC`.
4. Relancer `index.html`.

Prérequis : le dossier Drive **IDENTITÉ VISUELLE** doit être partagé
« lien : toute personne disposant du lien ». Sans ce partage, Google renvoie
une page HTML et le script signale chaque fichier en échec (il continue, code
de sortie 1).

Le script :
- ignore un fichier déjà présent et non vide (relançable sans risque) ;
- écrit `assets/logos/`, `assets/symboles/`, `assets/textures/`, `assets/polices/` ;
- génère `assets/manifest.json` (référence) et `assets/manifest.js` (le même
  contenu, chargé par balise `<script>` — en `file://`, `fetch()` est bloqué) ;
- génère `assets/masks.js` : un masque de luminance 64×64 par logo, utilisé par
  la scène ASCII (en `file://`, le canvas ne peut pas relire les pixels d'une
  image : il est « tainté »).

Sans assets, l'application démarre quand même : fonds dessinés en code, aucun
logo, bandeau d'avertissement dans le contrôleur.

---

## 3. Le contrôleur

Deux colonnes : les onglets et la pile de couches à gauche, l'audio et les
maîtres à droite. Tout en français, tout au clavier ou à la souris.

**Quatre onglets**

| Onglet | Contenu |
| --- | --- |
| **Fonds** | les six fonds en vignettes (particules, ASCII, rose, noir, grunge, caméra), la scène active cerclée de rose, les sets, le choix de caméra, l'autopilote. |
| **Assets** | 6 logos, 17 symboles, 5 titres PNG ; sous la grille, la **disposition** et l'**animation** de la couche d'asset sélectionnée. |
| **Texte** | champ libre, 4 presets, 4 styles (plein, contour, inversé, mixte). |
| **Filtres** | presets, pile de trois filtres, et la liste complète des filtres disponibles. |

**Dispositions.** Un asset choisi peut être répété : une fois au centre, quatre
dans les coins, six (3 × 2), huit (4 × 2) ou neuf (3 × 3). Chaque exemplaire
garde les proportions de l'image.

**Animations.** Une disposition peut être fixe, en pulsation sur le beat, en
flash rapide, en dérive lente, en glitch, en défilé (les exemplaires s'allument
tour à tour) ou en rotation lente.

**Autopilote.** Présent dans les trois onglets : un interrupteur par catégorie
(fonds, assets, filtres) et un intervalle commun en beats — 1, 2, 4, 8, 16, 32
ou 64. Il ne revient jamais sur le fond précédent.

**Caméra.** Choisir le fond Caméra, puis Autoriser : le navigateur demande
l'accès une fois, la liste des caméras se remplit ensuite. Le flux ne s'allume
que lorsque ce fond est actif et s'éteint dès qu'on en change.

**Pile de couches.** Six couches au maximum, chacune avec son mode de fusion
(16 modes, du produit à la luminosité), son opacité, sa position, son échelle,
sa rotation, son décalage X/Y, sa disposition et son animation.

**Sets.** Un set est un instantané de la pile, des filtres, de la disposition et
du fond. Trois sets de démonstration sont fournis (OPEN MIC, DJ SET, CLOSING) ;
on peut sauver, charger, supprimer, exporter et importer en JSON.

En bas, un bandeau discret signale les assets manquants et l'état de la
synchronisation (canal direct ou repli `localStorage`, live connectée ou non).

L'état complet est persisté à chaque changement : réouvrir le contrôleur
restaure tout, y compris le dernier MP3 chargé (le fichier, lui, est à
recharger).

---

## 4. La live

Ordre des couches, du bas vers le haut :

1. fond actif (voir ci-dessous) ;
2. pile de couches de l'opérateur, dans l'ordre affiché par le contrôleur :
   logos, symboles, titres PNG, textes, filtres, textures ;
3. grain 12 fps + vignette ;
4. blackout (rectangle noir prioritaire).

**Les six fonds**

| Fond | Ce qu'il fait |
| --- | --- |
| **Particules** | 300 particules roses en fusion additive, dérive en boucle, crâne sur le beat. |
| **ASCII** | grille de caractères 160 × 90, crâne ou texte en source, plancher de caractères pour ne jamais être noir. |
| **Rose** | aplat rose officiel, halo lent. |
| **Noir** | aplat `#141414`, souffle rose très bas. |
| **Grunge** | la dernière page du Gotham Book passée en négatif (noir, encre claire, accents roses), zoom lent et dispersion sur le beat. |
| **Caméra** | caméra ou webcam en direct, cadrage plein cadre, correction rose légère. |

**Filtres.** Scanlines, halation, bloom, VHS, encloué, grain fort, lignes
verticales, bandes qui défilent, aberration, noir et blanc, et trois aplats
unis (rose, noir, blanc) qui prennent le mode de fusion réglé sur la couche :
le rendu est celui des modes Photoshop, transposé au canvas.

**Textes.** Gotham Medium étirée verticalement (1,15), letterSpacing élargi,
ombre rose floue, révélation « encre » à l'apparition. Les titres PNG gardent
leurs proportions et se posent sur 80 % du cadre au plus.

Freeze fige l'image : la boucle tourne, `update` n'est plus appelé, le grain
est figé aussi.

---

## 5. Raccourcis clavier (contrôleur)

| Touche | Action |
| --- | --- |
| `1` … `6` | fond 1 à 6 |
| `Espace` | lecture / pause |
| `B` | blackout |
| `F` | freeze |
| `P` | punch |
| `T` | champ texte |
| `Q` `W` `E` `R` | mode de fusion de la couche sélectionnée |
| `G` | ouvre l'onglet Filtres |
| `0` | masque toutes les couches |
| `Entrée` | appliquer le texte en cours de frappe |
| `Suppr` | supprime la couche sélectionnée |
| `Échap` | quitter le champ texte |

Portail (`index.html`) : `C` ouvre le contrôleur, `L` ouvre la live.

---

## 6. Structure du code

```
gotham-vj/
  index.html              portail : deux boutons (window.open nommées)
  controller.html         page contrôleur (styles inclus)
  live.html               page live (styles inclus)
  js/core/state.js        schéma AppState, applyPatch, persistance localStorage
  js/core/sync.js         SyncBus : BroadcastChannel + repli storage, versionnage
  js/core/assets.js       manifeste, chargement, repli si asset manquant
  js/core/scenes.js       registre, cycle de vie, transition, garde anti-flash
  js/core/loop.js         RAF, FPS moyen glissant, paliers de qualité
  js/core/grain.js        grain 4 tuiles + vignette
  js/core/audio/audio-module.js  interface AudioModule (V1/V2)
  js/core/audio/bands.js         bandes, lissage 50/400 ms, détection de beat
  js/core/audio/file-module.js   V1 : fichier local (MP3/WAV/M4A/OGG)
  js/scenes/particles.js  fond 1 : particules roses + crâne sur beat
  js/scenes/ascii.js      fond 2 : grille de caractères
  js/scenes/rose.js       fond 3 : aplat rose
  js/scenes/noir.js       fond 4 : aplat noir
  js/scenes/grunge-fond.js fond 5 : page du book en négatif
  js/scenes/camera.js     fond 6 : caméra ou webcam en direct
  js/ui/controller.js     interface du contrôleur, raccourcis
  js/ui/live.js           rendu plein écran (couches, audio, freeze)
  assets/                 manifeste généré + fichiers téléchargés
  assets/fonds/           images fournies (page du book en négatif)
  tools/fetch-assets.ps1  récupération Drive + manifeste + masques
```

Notes d'implémentation qui expliquent deux choix :

- **Scripts classiques, pas de modules ES.** Chrome et Edge refusent les
  modules ES en `file://` (origine opaque) : la page reste blanche. Chaque
  fichier est donc un script classique rangé dans un espace de noms global
  `GVJ`, chargé par des balises `<script>` ordonnées. Zéro build, zéro serveur,
  double-clic préservé.
- **`manifest.js` en plus de `manifest.json`.** `fetch()` est interdit en
  `file://` ; le manifeste est donc aussi publié sous forme de script.

---

## 7. Ajouter une scène

1. Créer `js/scenes/ma-scene.js` sur le modèle de `strobe.js` :

```js
(function (GVJ) {
  'use strict';
  GVJ.Scenes.define('ma-scene', 'MA SCÈNE', function () {
    return {
      id: 'ma-scene',
      name: 'MA SCÈNE',
      init(ctx, canvas, assets, quality) {},
      resize(w, h) {},
      update(dt, audio, state, t) {},   // audio peut être null (mode autonome)
      draw(ctx, state) {},
      destroy() {},
    };
  });
})(window.GVJ = window.GVJ || {});
```

2. Ajouter `'ma-scene'` à `ORDER` dans `js/core/scenes.js`.
3. Ajouter la balise `<script src="js/scenes/ma-scene.js">` dans `live.html`
   **et** `controller.html` (la vignette du contrôleur utilise la scène).

C'est tout : le raccourci, la vignette et la transition sont automatiques.

---

## 8. Dépannage

**Rien ne se synchronise.**
Utiliser le même navigateur pour les deux fenêtres (Chrome avec Chrome) et
sortir du mode incognito. Vérifier le statut en haut du contrôleur : « repli
localStorage » fonctionne aussi, mais si les deux fenêtres sont dans des
navigateurs différents, il n'y a aucun échange.

**« 3 assets manquants — lancer tools/fetch-assets.ps1 ».**
Relancer le script, puis recharger le contrôleur (F5). Un fichier déjà présent
mais vide est re-téléchargé.

**Pas de son, jauges à zéro.**
Cliquer une fois dans le contrôleur (geste utilisateur), puis sur PLAY. Vérifier
que le fichier est bien un MP3/WAV/M4A/OGG lisible par Chrome.

**La live est noire.**
Vérifier BLACKOUT (bouton rouge = actif), puis FREEZE. Si la live a été
minimisée ou masquée, le navigateur suspend son rendu : la remettre au premier
plan.

**Le son et l'image ne sont pas synchro sur un autre écran.**
La latence vient du pilote audio. Utiliser la sortie casque de la machine qui
affiche la live.

**Performance.**
La live dégrade d'elle-même ses paliers (sous 45 fps) et les remonte après
10 s au-dessus de 57 fps. Fermer les onglets inutiles. Le grain et les scènes
sont dimensionnés pour un portable Windows moyen sans GPU dédié.

---

## 9. Tests d'acceptation

| # | Test | Résultat attendu |
| --- | --- | --- |
| 1 | Deux écrans, changement de scène | visible en live en < 200 ms |
| 2 | MP3 chargé | jauges qui bougent, particules et flashes synchro |
| 3 | BLACKOUT pendant une scène | noir en < 100 ms |
| 4 | Rechargement de la live seule | état rattrapé en < 1 s |
| 5 | Boucle 1 h | RAM stable (croissance < 100 Mo) |
| 6 | `file://` dans Chrome **et** Edge | aucune erreur console |
| 7 | Intensité à 0 puis 100 | à 0 : lent mais vivant ; à 100 : réactif, plafond strobe respecté |
| 8 | Pile de 6 couches + 3 filtres | rendu sans erreur, fps conservé grâce aux paliers |
| 9 | Migration depuis la V1 | la V1 s'ouvre telle quelle : 3 couches, assets et texte repris |
| 10 | Set sauvegardé puis F5 | pile, filtres et scène restaurés à l'identique |
| 11 | Disposition neuf + 3 filtres | rendu fluide, aucun carré d'asset visible |
| 12 | Fond Caméra | autorisation demandée une fois, flux coupé en changeant de fond |
| 13 | Autopilote à 1 beat puis 64 | le fond tourne sans jamais se répéter |

Le plafond strobe est **matériel** : 4 flashs par seconde maximum et au moins
120 ms de noir entre deux flashs, quelle que soit la réactivité. Le curseur ne
module que la probabilité de flash.

---

## 10. Hors périmètre V1

Non implémenté volontairement, mais l'architecture le permet :

- micro / entrée ligne (`js/core/audio/mic-module.js` à écrire, même interface) ;
- contrôleur sur téléphone ;
- 3D / WebGL, DMX, enregistrement vidéo, playlists.

---

## 11. Historique

**v0.1.0** — première version : portail, contrôleur trois colonnes, live,
cinq scènes, audio fichier, sync `BroadcastChannel` + repli, grain, blackout,
freeze.

**v0.3.0** — les scènes deviennent des fonds : particules, ASCII réparé, rose,
noir, grunge (page du book en négatif) et caméra. Dispositions (1, 4, 6, 8, 9
exemplaires) et animations par couche, autopilote par catégorie de 1 à 64
beats, 13 filtres dont trois aplats unis à mode de fusion, symboles dessinés en
silhouette depuis les masques.

**v0.2.0** — jeu de couches générique (6 couches, 8 modes de fusion, réactions
au beat), titres PNG, filtres empilables, sets (sauvegarde, export / import,
3 démos), autopilot, punch. La V1 reste lisible : un état v1 est migré
automatiquement à l'ouverture.

Revenir à la V1 le temps d'une soirée, si besoin :

```bash
git stash            # si des fichiers ont été modifiés à la main
git checkout v0.1.0
git checkout main    # pour revenir à la V2
```

---

## 12. Livraison

Le dépôt distant `gothamsoundsystem/gotham-vj` n'a pas pu être créé depuis
cette machine : l'application GitHub installée n'a pas le droit de créer un
dépôt dans l'organisation, et le compte personnel n'a pas la permission
correspondante (`403` sur `create_repository`). Le projet vit donc en local,
versionné en Git, prêt à être poussé dès qu'un dépôt vide existe :

```bash
git remote add origin git@github.com:gothamsoundsystem/gotham-vj.git
git push -u origin main v2
```
