import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";
import { GAME3D_CONFIG, LABYRINTH_LAYOUT } from "./config.js";

export function createLabyrinthWorld(scene) {
  const { cellSize, wallHeight, wallThickness } = GAME3D_CONFIG.world;
  const rows = LABYRINTH_LAYOUT.length;
  const columns = LABYRINTH_LAYOUT[0].length;
  const offsetX = (columns * cellSize) / 2;
  const offsetZ = (rows * cellSize) / 2;
  const wallMeshes = [];
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x59645b,
    roughness: 0.94,
    metalness: 0.08
  });
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: 0x343b35,
    roughness: 1,
    metalness: 0
  });
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(columns * cellSize, rows * cellSize),
    floorMaterial
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.04;
  floor.receiveShadow = true;
  scene.add(floor);

  const wallGeometry = new THREE.BoxGeometry(cellSize, wallHeight, cellSize);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (LABYRINTH_LAYOUT[row][column] !== "1") continue;
      const wall = new THREE.Mesh(wallGeometry, wallMaterial);
      wall.position.set(
        column * cellSize + cellSize / 2 - offsetX,
        wallHeight / 2,
        row * cellSize + cellSize / 2 - offsetZ
      );
      wall.castShadow = true;
      wall.receiveShadow = true;
      wall.userData.isWorldWall = true;
      scene.add(wall);
      wallMeshes.push(wall);
    }
  }

  // Quelques conduites métalliques au plafond renforcent l'ambiance souterraine.
  const pipeMaterial = new THREE.MeshStandardMaterial({
    color: 0x626e64,
    metalness: 0.72,
    roughness: 0.48
  });
  const pipeGeometry = new THREE.CylinderGeometry(0.09, 0.09, cellSize * 2.8, 10);
  for (let row = 1; row < rows - 1; row += 4) {
    const pipe = new THREE.Mesh(pipeGeometry, pipeMaterial);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, wallHeight - 0.22, row * cellSize - offsetZ);
    scene.add(pipe);
  }

  return {
    wallMeshes,
    bounds: {
      minX: -offsetX,
      maxX: offsetX,
      minZ: -offsetZ,
      maxZ: offsetZ
    },
    spawn: new THREE.Vector3(-offsetX + cellSize * 1.5, 1.7, -offsetZ + cellSize * 1.5),
    dispose() {
      scene.remove(floor);
      floor.geometry.dispose();
      floor.material.dispose();
      for (const mesh of wallMeshes) {
        scene.remove(mesh);
      }
      wallGeometry.dispose();
      wallMaterial.dispose();
      pipeGeometry.dispose();
      pipeMaterial.dispose();
    }
  };
}
