# Socle 3D — Chuchotements dans le Noir

Cette première étape prépare une scène Three.js indépendante du jeu actuellement publié.

## Choix de conception
- Caméra à la première personne.
- Environnement souterrain organisé en labyrinthe.
- Lampe torche directionnelle.
- Contrôles clavier ZQSD/WASD et souris avec Pointer Lock.
- La créature sera un rôle joueur connecté au multijoueur existant : Ably pour la signalisation et WebRTC pour les états temps réel.

## Modules
- config.js : paramètres et plan du labyrinthe.
- world.js : géométrie du labyrinthe.
- lighting.js : éclairage et lampe torche.
- controls.js : contrôles FPS et collisions de base.
- engine.js : initialisation, rendu, redimensionnement et destruction de la scène.

## État de cette étape
Le moteur est volontairement non branché à src/app.js. L'ancien jeu, les salons, Firebase, Ably, WebRTC, les sons et les paramètres restent donc inchangés. La prochaine étape pourra afficher ce moteur dans l'écran de jeu, puis adapter la synchronisation réseau aux positions 3D sans supprimer le système actuel.
