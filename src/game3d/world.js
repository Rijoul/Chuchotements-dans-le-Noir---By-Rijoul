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

  // Flaques et petits débris : peu de géométries, beaucoup d'instances.
  const puddleGeometry = new THREE.CircleGeometry(1, 18);
  const puddleMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x53645d,
    roughness: 0.16,
    metalness: 0.58,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide
  });
  const puddleCells = [];
  let detailSeed = 9341;
  const detailRandom = () => {
    detailSeed = (detailSeed * 1664525 + 1013904223) >>> 0;
    return detailSeed / 4294967296;
  };
  for (let row = 1; row < rows - 1; row++) {
    for (let column = 1; column < columns - 1; column++) {
      if (LABYRINTH_LAYOUT[row][column] === "0" && detailRandom() > 0.76) {
        puddleCells.push([row,column,0.45 + detailRandom() * 1.15,0.22 + detailRandom() * 0.48]);
      }
    }
  }
  const puddles = new THREE.InstancedMesh(puddleGeometry, puddleMaterial, puddleCells.length);
  puddleCells.forEach(([row,column,scaleX,scaleZ], index) => {
    dummy.position.set(
      column * cellSize + cellSize * (0.25 + detailRandom() * 0.5) - offsetX,
      0.006,
      row * cellSize + cellSize * (0.25 + detailRandom() * 0.5) - offsetZ
    );
    dummy.rotation.set(-Math.PI / 2, detailRandom() * Math.PI, 0);
    dummy.scale.set(scaleX, scaleZ, 1);
    dummy.updateMatrix();
    puddles.setMatrixAt(index, dummy.matrix);
  });
  puddles.instanceMatrix.needsUpdate = true;
  scene.add(puddles);

  const debrisGeometry = new THREE.BoxGeometry(0.16, 0.07, 0.24);
  const debrisMaterial = new THREE.MeshStandardMaterial({
    color: 0x343a34,
    roughness: 0.98,
    metalness: 0.12
  });
  const debrisCells = [];
  for (let row = 1; row < rows - 1; row++) {
    for (let column = 1; column < columns - 1; column++) {
      if (LABYRINTH_LAYOUT[row][column] === "0" && detailRandom() > 0.91) {
        debrisCells.push([row,column]);
      }
    }
  }
  const debris = new THREE.InstancedMesh(debrisGeometry, debrisMaterial, debrisCells.length);
  debrisCells.forEach(([row,column], index) => {
    dummy.position.set(
      column * cellSize + (detailRandom() > 0.5 ? 1 : cellSize - 1) - offsetX,
      0.035,
      row * cellSize + (detailRandom() > 0.5 ? 1 : cellSize - 1) - offsetZ
    );
    dummy.rotation.set(0, detailRandom() * Math.PI, detailRandom() * 0.15);
    dummy.scale.set(0.7 + detailRandom(), 0.7 + detailRandom(), 0.7 + detailRandom());
    dummy.updateMatrix();
    debris.setMatrixAt(index, dummy.matrix);
  });
  debris.instanceMatrix.needsUpdate = true;
  scene.add(debris);
  const crateGeometry=new THREE.BoxGeometry(0.52,0.42,0.48),crateMaterial=new THREE.MeshStandardMaterial({color:0x343a32,roughness:0.96}),crateCells=[];
  for(let row=1;row<rows-1;row++)for(let column=1;column<columns-1;column++)if(LABYRINTH_LAYOUT[row][column]==="0"&&detailRandom()>0.91)crateCells.push([row,column]);
  const crates=new THREE.InstancedMesh(crateGeometry,crateMaterial,crateCells.length);
  crateCells.forEach(([row,column],index)=>{dummy.position.set(column*cellSize+cellSize*(detailRandom()>.5?.24:.76)-offsetX,.21,row*cellSize+cellSize*(detailRandom()>.5?.24:.76)-offsetZ);dummy.rotation.set(0,detailRandom()*Math.PI,0);dummy.updateMatrix();crates.setMatrixAt(index,dummy.matrix);});
  crates.instanceMatrix.needsUpdate=true;scene.add(crates);


  // Décor interactif : portes, interrupteurs et armoires de dissimulation.
  const interactables = [];
  const doorMaterial = new THREE.MeshStandardMaterial({ color: 0x343b3a, metalness: 0.78, roughness: 0.42 });
  const frameMaterial = new THREE.MeshStandardMaterial({ color: 0x747c75, metalness: 0.65, roughness: 0.55 });
  const switchMaterial = new THREE.MeshStandardMaterial({ color: 0x252c29, metalness: 0.45, roughness: 0.7 });
  const greenMaterial = new THREE.MeshStandardMaterial({ color: 0x9b3024, emissive: 0x681309, emissiveIntensity: 0.8 });
  const lockerMaterial = new THREE.MeshStandardMaterial({ color: 0x343c3b, metalness: 0.62, roughness: 0.6 });
  const interactiveLights = [];
  const cellPosition = (row, column) => new THREE.Vector3(
    column * cellSize + cellSize / 2 - offsetX, 0,
    row * cellSize + cellSize / 2 - offsetZ
  );
  function addDoor(row, column, rotation = 0) {
    if (LABYRINTH_LAYOUT[row]?.[column] !== "0") return;
    const p = cellPosition(row, column);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.8, 0.16), frameMaterial);
    frame.position.set(p.x, 1.4, p.z);
    frame.rotation.y = rotation;
    scene.add(frame);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.55, 0.09), doorMaterial);
    leaf.position.set(p.x, 1.28, p.z);
    leaf.rotation.y = rotation;
    scene.add(leaf);
    interactables.push({ id: "door-" + row + "-" + column, type: "door", position: p, object: leaf, opened: false, frame, closedRotation: rotation });
  }
  function addSwitch(row, column) {
    if (LABYRINTH_LAYOUT[row]?.[column] !== "0") return;
    const p = cellPosition(row, column);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.09), switchMaterial);
    plate.position.set(p.x + 1.1, 1.35, p.z - 1.4);
    scene.add(plate);
    const button = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.06), greenMaterial);
    button.position.set(p.x + 1.1, 1.35, p.z - 1.33);
    scene.add(button);
    const light = new THREE.PointLight(0xffd6a0, 0, 7, 2);
    light.position.set(p.x, 2.5, p.z);
    scene.add(light);
    interactiveLights.push(light);
    interactables.push({ id: "switch-" + row + "-" + column, type: "switch", position: p, object: button, light, on: false });
  }
  function addHideout(row, column) {
    if (LABYRINTH_LAYOUT[row]?.[column] !== "0") return;
    const p = cellPosition(row, column);
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.1, 0.9), lockerMaterial);
    cabinet.position.set(p.x - 1.25, 1.05, p.z + 1.2);
    scene.add(cabinet);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.8, 0.02), frameMaterial);
    seam.position.set(p.x - 1.25, 1.05, p.z + 0.735);
    scene.add(seam);
    interactables.push({ id: "hideout-" + row + "-" + column, type: "hideout", position: p, object: cabinet, hidden: false });
  }
  addDoor(3, 5, Math.PI / 2);
  addDoor(9, 9, 0);
  addSwitch(5, 3);
  addSwitch(11, 4);
  addHideout(7, 3);
  addHideout(13, 10);

  function getSpawnAssignments(playerUids, creatureUid) {
    const cells=[];for(let row=1;row<rows-1;row++)for(let column=1;column<columns-1;column++){if(LABYRINTH_LAYOUT[row][column]!=="0")continue;const p=cellPosition(row,column);cells.push({x:p.x,y:GAME3D_CONFIG.player.eyeHeight,z:p.z,row,column});}
    const ids=[...new Set((playerUids||[]).filter(id=>typeof id==="string"))].sort(),humans=ids.filter(id=>id!==creatureUid),chosen=[],out={};
    for(const uid of humans){let best=null,scoreBest=-Infinity;for(const cell of cells){if(chosen.some(p=>Math.hypot(p.x-cell.x,p.z-cell.z)<cellSize*1.25))continue;const score=chosen.length?Math.min(...chosen.map(p=>Math.hypot(p.x-cell.x,p.z-cell.z))):((cell.row*17+cell.column*31+uid.length*13)%97);if(score>scoreBest){scoreBest=score;best=cell;}}if(!best)best=cells[(ids.indexOf(uid)*7)%cells.length];chosen.push(best);out[uid]={x:best.x,y:GAME3D_CONFIG.player.eyeHeight,z:best.z,yaw:Math.PI};}
    if(creatureUid&&ids.includes(creatureUid)){let best=null,scoreBest=-Infinity;for(const cell of cells){const score=chosen.length?Math.min(...chosen.map(p=>Math.hypot(p.x-cell.x,p.z-cell.z))):0;if(score>scoreBest){scoreBest=score;best=cell;}}if(best)out[creatureUid]={x:best.x,y:1.92,z:best.z,yaw:Math.PI};}return out;
  }
  function getInteractablesState(){return interactables.filter(item=>item.type==="door"||item.type==="switch").map(item=>({id:item.id,type:item.type,opened:item.opened===true,on:item.on===true}));}
  function applyInteractablesState(states){if(!Array.isArray(states))return;for(const state of states){const item=interactables.find(entry=>entry.id===state?.id);if(!item||item.type!==state.type)continue;if(item.type==="door"&&typeof state.opened==="boolean"){item.opened=state.opened;item.object.rotation.y=item.closedRotation+(item.opened?-Math.PI/2:0);}else if(item.type==="switch"&&typeof state.on==="boolean"){item.on=state.on;item.light.intensity=item.on?3.2:0;item.object.material=item.on?frameMaterial:greenMaterial;}}}

  function interact(position) {
    let nearest = null, nearestDistance = 2.8;
    for (const item of interactables) {
      const distance = Math.hypot(position.x - item.position.x, position.z - item.position.z);
      if (distance < nearestDistance) { nearest = item; nearestDistance = distance; }
    }
    if (!nearest) return { ok: false, message: "Approchez-vous d'un objet interactif." };
    if (nearest.type === "door") {
      nearest.opened = !nearest.opened;
      nearest.object.rotation.y = nearest.closedRotation + (nearest.opened ? -Math.PI / 2 : 0);
      return { ok: true, id: nearest.id, message: nearest.opened ? "Porte ouverte" : "Porte fermée", type: "door", state: { opened: nearest.opened } };
    }
    if (nearest.type === "switch") {
      nearest.on = !nearest.on;
      nearest.light.intensity = nearest.on ? 3.2 : 0;
      nearest.object.material = nearest.on ? frameMaterial : greenMaterial;
      return { ok: true, id: nearest.id, message: nearest.on ? "Éclairage activé" : "Éclairage éteint", type: "switch", state: { on: nearest.on } };
    }
    nearest.hidden = !nearest.hidden;
    return { ok: true, id: nearest.id, message: nearest.hidden ? "Vous vous cachez — E pour ressortir" : "Vous êtes sorti de la cachette", type: "hideout", hidden: nearest.hidden };
  }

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
      for (const item of interactables) { scene.remove(item.object); if (item.frame) scene.remove(item.frame); if (item.light) scene.remove(item.light); }
      for (const light of interactiveLights) scene.remove(light);
      doorMaterial.dispose(); frameMaterial.dispose(); switchMaterial.dispose(); greenMaterial.dispose(); lockerMaterial.dispose();
      scene.remove(floor);
      floor.geometry.dispose();
      floor.material.dispose();
      scene.remove(ceiling);
      ceiling.geometry.dispose();
      ceilingMaterial.dispose();
      if (horizontalCables) scene.remove(horizontalCables);
      if (verticalCables) scene.remove(verticalCables);
      scene.remove(puddles);
      scene.remove(debris);scene.remove(crates);crateGeometry.dispose();crateMaterial.dispose();
      cableGeometry.dispose();
      cableMaterial.dispose();
      puddleGeometry.dispose();
      puddleMaterial.dispose();
      debrisGeometry.dispose();
      debrisMaterial.dispose();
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
