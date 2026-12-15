import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";
import { GAME3D_CONFIG, LABYRINTH_LAYOUT } from "./config.js";

export function createLabyrinthWorld(scene) {
  const { cellSize, wallHeight, wallThickness } = GAME3D_CONFIG.world;
  const rows = LABYRINTH_LAYOUT.length;
  const columns = LABYRINTH_LAYOUT[0].length;
  const offsetX = (columns * cellSize) / 2;
  const offsetZ = (rows * cellSize) / 2;
  const wallMeshes = [];
  // Textures procédurales de béton : aucun téléchargement d'assets requis.
  function makeConcreteTexture(base, seed, repeatX, repeatY) {
    const canvas=document.createElement("canvas");
    canvas.width=512;canvas.height=512;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle=base;ctx.fillRect(0,0,512,512);
    let value=seed>>>0;
    const random=()=>{value=(value*1664525+1013904223)>>>0;return value/4294967296;};
    for(let i=0;i<12500;i++){
      const alpha=.025+random()*.13;
      ctx.fillStyle=random()>.48?"rgba(205,214,199,"+alpha+")":"rgba(0,0,0,"+alpha+")";
      const x=random()*512,y=random()*512,w=1+random()*7,h=1+random()*5;
      ctx.fillRect(x,y,w,h);
    }
    for(let i=0;i<22;i++){
      const x=random()*512,y=random()*512,r=8+random()*38;
      const gradient=ctx.createRadialGradient(x,y,1,x,y,r);
      gradient.addColorStop(0,"rgba(8,13,10,.20)");
      gradient.addColorStop(1,"rgba(8,13,10,0)");
      ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
    }
    const texture=new THREE.CanvasTexture(canvas);
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.repeat.set(repeatX,repeatY);
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.anisotropy=4;
    return texture;
  }
  const wallTexture=makeConcreteTexture("#59645b",71,1.8,1.2);
  const floorTexture=makeConcreteTexture("#343b35",143,8,8);
  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0xc2c9bd,
    map: wallTexture,
    roughness: 0.96,
    metalness: 0.03
  });
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: 0x9ca497,
    map: floorTexture,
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
      wallTexture.dispose();
      floorTexture.dispose();
      pipeGeometry.dispose();
      pipeMaterial.dispose();
    }
  };
}
