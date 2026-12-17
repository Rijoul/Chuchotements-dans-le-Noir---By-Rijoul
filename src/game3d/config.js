// Configuration de la première version 3D.
// Cette configuration est isolée : elle ne modifie pas encore le jeu actuel.
export const GAME3D_CONFIG = Object.freeze({
  mapType: "labyrinth",
  lighting: "flashlight",
  creatureMode: "player",
  world: {
    cellSize: 5.2,
    wallHeight: 4.2,
    wallThickness: 0.35,
    fogNear: 2,
    fogFar: 58
  },
  player: {
    height: 1.7,
    eyeHeight: 1.62,
    radius: 0.32,
    moveSpeed: 3.2,
    sprintMultiplier: 1.55,
    mouseSensitivity: 0.0018
  },
  flashlight: {
    distance: 25,
    angle: Math.PI / 7,
    intensity: 95
  }
});

// Labyrinthe déterministe : 1 = mur, 0 = passage.
// Carte 21 × 21 : dimensions réduites d'environ 25 % par rapport à la carte 29 × 29.
// Plusieurs ouvertures transversales créent des boucles et des intersections plus fréquentes.
// Les bordures sont fermées ; le départ (1,1) et la sortie (19,19) restent accessibles.
export const LABYRINTH_LAYOUT = Object.freeze([
  "111111111111111111111",
  "100000000010000000001",
  "101010011110011110101",
  "100010001000001000101",
  "101010100011111011101",
  "101000000010000000001",
  "101110101010101110111",
  "101000100000100010001",
  "101000111010101010101",
  "100010000010100010001",
  "110011101010101010111",
  "100000100010000010101",
  "100010101110100010101",
  "101010100000001010001",
  "100011101010111011101",
  "100000100010000010001",
  "101110001010101110101",
  "100010001010101000101",
  "111011111110000011101",
  "100000000000000000001",
  "111111111111111111111"
]);
