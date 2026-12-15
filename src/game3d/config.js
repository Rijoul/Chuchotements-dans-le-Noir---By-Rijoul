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
    fogFar: 42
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
// Les bordures sont fermées et le point de départ est dégagé.
export const LABYRINTH_LAYOUT = Object.freeze([
  "111111111111111",
  "100000100000001",
  "101110101111101",
  "101000100000101",
  "101011111010101",
  "100010000010001",
  "111010111011101",
  "100010100010001",
  "101110101110101",
  "100000100000001",
  "101111101011101",
  "100000001000001",
  "111011111110101",
  "100000000000001",
  "111111111111111"
]);
