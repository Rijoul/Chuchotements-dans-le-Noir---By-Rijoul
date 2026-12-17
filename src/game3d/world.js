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
  const pipeMeshes = [];
  for (let row = 1; row < rows - 1; row += 4) {
    const pipe = new THREE.Mesh(pipeGeometry, pipeMaterial);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, wallHeight - 0.22, row * cellSize - offsetZ);
    scene.add(pipe);
  }


  // Plafond sombre : ferme visuellement les couloirs du complexe souterrain.
  const ceilingMaterial = new THREE.MeshStandardMaterial({
    color: 0x242b26,
    map: wallTexture,
    roughness: 1,
    side: THREE.DoubleSide
  });
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(columns * cellSize, rows * cellSize),
    ceilingMaterial
  );
  ceiling.rotation.x = -Math.PI / 2;
  ceiling.position.y = wallHeight;
  scene.add(ceiling);

  // Réseau de câbles au plafond, instancié pour limiter les draw calls.
  const cableMaterial = new THREE.MeshStandardMaterial({
    color: 0x171d19,
    metalness: 0.62,
    roughness: 0.58
  });
  const cableGeometry = new THREE.CylinderGeometry(0.045, 0.045, cellSize * 0.92, 7);
  const horizontalCells = [];
  const verticalCells = [];
  for (let row = 1; row < rows - 1; row++) {
    for (let column = 1; column < columns - 1; column++) {
      if (LABYRINTH_LAYOUT[row][column] !== "0") continue;
      if (LABYRINTH_LAYOUT[row][column + 1] === "0") horizontalCells.push([row,column]);
      if (LABYRINTH_LAYOUT[row + 1][column] === "0") verticalCells.push([row,column]);
    }
  }
  const dummy = new THREE.Object3D();
  function makeCableRun(cells, axis) {
    if (!cells.length) return null;
    const mesh = new THREE.InstancedMesh(cableGeometry, cableMaterial, cells.length);
    cells.forEach(([row,column], index) => {
      dummy.position.set(
        column * cellSize + cellSize / 2 - offsetX,
        wallHeight - 0.18,
        row * cellSize + cellSize / 2 - offsetZ
      );
      dummy.rotation.set(axis === "z" ? Math.PI / 2 : 0, 0, axis === "x" ? Math.PI / 2 : 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
    return mesh;
  }
  const horizontalCables = makeCableRun(horizontalCells, "x");
  const verticalCables = makeCableRun(verticalCells, "z");

  // Éclats de verre cassé dispersés au sol (décor non interactif).
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x9bc7c4, metalness: 0.18, roughness: 0.12,
    transparent: true, opacity: 0.72, transmission: 0.22,
    thickness: 0.08, side: THREE.DoubleSide
  });
  const glassGeometry = new THREE.BufferGeometry();
  const glassVertices = [];
  let detailSeed = 9341;
  const detailRandom = () => {
    detailSeed = (detailSeed * 1664525 + 1013904223) >>> 0;
    return detailSeed / 4294967296;
  };
  for (let row = 1; row < rows - 1; row++) {
    for (let column = 1; column < columns - 1; column++) {
      if (LABYRINTH_LAYOUT[row][column] !== "0" || detailRandom() < 0.91) continue;
      const cx = column * cellSize + cellSize * (0.2 + detailRandom() * 0.6) - offsetX;
      const cz = row * cellSize + cellSize * (0.2 + detailRandom() * 0.6) - offsetZ;
      const radius = 0.12 + detailRandom() * 0.22;
      const angle = detailRandom() * Math.PI * 2;
      const width = radius * (0.35 + detailRandom() * 0.5);
      const tipX = cx + Math.cos(angle) * radius;
      const tipZ = cz + Math.sin(angle) * radius;
      const sideX = cx + Math.cos(angle + 1.8) * width;
      const sideZ = cz + Math.sin(angle + 1.8) * width;
      const backX = cx + Math.cos(angle - 1.8) * width;
      const backZ = cz + Math.sin(angle - 1.8) * width;
      glassVertices.push(tipX,0.025,tipZ, sideX,0.012,sideZ, backX,0.012,backZ);
    }
  }
  glassGeometry.setAttribute("position", new THREE.Float32BufferAttribute(glassVertices, 3));
  glassGeometry.computeVertexNormals();
  const glassShards = new THREE.Mesh(glassGeometry, glassMaterial);
  glassShards.castShadow = false;
  glassShards.receiveShadow = true;
  scene.add(glassShards);

  // Les objets interactifs ont été retirés : le décor est purement visuel.
  const interactables = [];

  function getSpawnAssignments(playerUids, creatureUid) {
    const cells=[];for(let row=1;row<rows-1;row++)for(let column=1;column<columns-1;column++){if(LABYRINTH_LAYOUT[row][column]!=="0")continue;const p=cellPosition(row,column);cells.push({x:p.x,y:GAME3D_CONFIG.player.eyeHeight,z:p.z,row,column});}
    const ids=[...new Set((playerUids||[]).filter(id=>typeof id==="string"))].sort(),humans=ids.filter(id=>id!==creatureUid),chosen=[],out={};
    for(const uid of humans){let best=null,scoreBest=-Infinity;for(const cell of cells){if(chosen.some(p=>Math.hypot(p.x-cell.x,p.z-cell.z)<cellSize*1.25))continue;const score=chosen.length?Math.min(...chosen.map(p=>Math.hypot(p.x-cell.x,p.z-cell.z))):((cell.row*17+cell.column*31+uid.length*13)%97);if(score>scoreBest){scoreBest=score;best=cell;}}if(!best)best=cells[(ids.indexOf(uid)*7)%cells.length];chosen.push(best);out[uid]={x:best.x,y:GAME3D_CONFIG.player.eyeHeight,z:best.z,yaw:Math.PI};}
    if(creatureUid&&ids.includes(creatureUid)){let best=null,scoreBest=-Infinity;for(const cell of cells){const score=chosen.length?Math.min(...chosen.map(p=>Math.hypot(p.x-cell.x,p.z-cell.z))):0;if(score>scoreBest){scoreBest=score;best=cell;}}if(best)out[creatureUid]={x:best.x,y:1.92,z:best.z,yaw:Math.PI};}return out;
  }
  function getInteractablesState(){ return []; }
  function applyInteractablesState(){ }
  function interact(){ return { ok:false, message:"Aucun objet interactif dans cette version." }; }

  return {
    wallMeshes,
    getInteractablesState,
    applyInteractablesState,
    interact,
    getSpawnAssignments,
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
      scene.remove(ceiling);
      ceiling.geometry.dispose();
      ceilingMaterial.dispose();
      if (horizontalCables) scene.remove(horizontalCables);
      if (verticalCables) scene.remove(verticalCables);
      scene.remove(glassShards); glassGeometry.dispose(); glassMaterial.dispose();
      cableGeometry.dispose();
      cableMaterial.dispose();
      for (const mesh of wallMeshes) {
        scene.remove(mesh);
      }
      for (const pipe of pipeMeshes) scene.remove(pipe);
      wallGeometry.dispose();
      wallMaterial.dispose();
      wallTexture.dispose();
      floorTexture.dispose();
      pipeGeometry.dispose();
      pipeMaterial.dispose();
    }
  };
}
