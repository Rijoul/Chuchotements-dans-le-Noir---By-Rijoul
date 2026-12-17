import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";
import { GAME3D_CONFIG, LABYRINTH_LAYOUT } from "./config.js";

export function createLabyrinthWorld(scene, { code = "0000", seed = code } = {}) {
  const { cellSize, wallHeight, wallThickness } = GAME3D_CONFIG.world;
  const rows = LABYRINTH_LAYOUT.length;
  const columns = LABYRINTH_LAYOUT[0].length;
  const offsetX = (columns * cellSize) / 2;
  const offsetZ = (rows * cellSize) / 2;
  const wallMeshes = [];
  const obstacleBoxes = [];
  const propMeshes = [];
  const propGroups = [];
  const propMaterials = [];
  const propTextures = [];
  function cellPosition(row, column) {
    return { x: column * cellSize + cellSize / 2 - offsetX, z: row * cellSize + cellSize / 2 - offsetZ };
  }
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


  // Mobilier d'un ancien complexe de maintenance : textures bois, métal peint et rouille.
  function makePropTexture(kind, base) {
    const canvas=document.createElement("canvas");canvas.width=512;canvas.height=512;
    const ctx=canvas.getContext("2d");ctx.fillStyle=base;ctx.fillRect(0,0,512,512);
    let seed=kind==="wood"?481:927;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    if(kind==="wood"){
      for(let i=0;i<180;i++){ctx.strokeStyle="rgba(20,12,7,"+(.08+rnd()*.22)+")";ctx.lineWidth=1+rnd()*3;const y=rnd()*512;ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(150,y-12,330,y+14,512,y+(rnd()-.5)*18);ctx.stroke();}
      for(let i=0;i<90;i++){ctx.fillStyle="rgba(8,7,5,.18)";ctx.fillRect(rnd()*512,rnd()*512,2+rnd()*14,1+rnd()*3);}
    }else{
      for(let i=0;i<9000;i++){const a=.025+rnd()*.16;ctx.fillStyle=rnd()>.5?"rgba(210,220,205,"+a+")":"rgba(0,0,0,"+a+")";ctx.fillRect(rnd()*512,rnd()*512,1+rnd()*4,1+rnd()*3);}
      for(let i=0;i<24;i++){const x=rnd()*512,y=rnd()*512;ctx.fillStyle="rgba(117,54,30,.28)";ctx.beginPath();ctx.ellipse(x,y,3+rnd()*15,2+rnd()*8,rnd()*3,0,Math.PI*2);ctx.fill();}
    }
    const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;propTextures.push(t);return t;
  }
  const woodMaterial=new THREE.MeshStandardMaterial({map:makePropTexture("wood","#514032"),color:0xb8a18a,roughness:.94});
  const metalMaterial=new THREE.MeshStandardMaterial({map:makePropTexture("metal","#38423d"),color:0xc2c9c0,metalness:.68,roughness:.72});
  const rustMaterial=new THREE.MeshStandardMaterial({map:makePropTexture("metal","#493b31"),color:0x9b765b,metalness:.42,roughness:.9});
  propMaterials.push(woodMaterial,metalMaterial,rustMaterial);
  function addPropBox(parent,geometry,material,x,y,z,cast=true){
    const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.castShadow=cast;mesh.receiveShadow=true;parent.add(mesh);propMeshes.push(mesh);return mesh;
  }
  function addFurniture(row,column,type,side=1){
    if(LABYRINTH_LAYOUT[row]?.[column]!=="0")return;
    const p=cellPosition(row,column),g=new THREE.Group();g.position.set(p.x+side*1.35,0,p.z);scene.add(g);
    if(type==="cabinet"){
      addPropBox(g,new THREE.BoxGeometry(.92,1.9,.62),metalMaterial,0,.95,0);
      for(let y=.62;y<1.65;y+=.48){addPropBox(g,new THREE.BoxGeometry(.72,.025,.025),rustMaterial,0,y,.322,false);addPropBox(g,new THREE.SphereGeometry(.035,8,6),rustMaterial,.28,y,.35,false);}
      addPropBox(g,new THREE.BoxGeometry(.94,.07,.65),rustMaterial,0,1.91,0);
    }else if(type==="shelf"){
      for(const x of [-.62,.62])addPropBox(g,new THREE.BoxGeometry(.07,1.65,.55),rustMaterial,x,.84,0);
      for(const y of [.18,.72,1.28,1.62])addPropBox(g,new THREE.BoxGeometry(1.34,.07,.62),metalMaterial,0,y,0);
      addPropBox(g,new THREE.BoxGeometry(.38,.32,.38),woodMaterial,-.28,.94,-.04);
      addPropBox(g,new THREE.BoxGeometry(.28,.22,.3),rustMaterial,.38,1.42,.02);
    }else if(type==="desk"){
      addPropBox(g,new THREE.BoxGeometry(1.35,.12,.72),woodMaterial,0,.82,0);
      for(const x of [-.55,.55])for(const z of [-.25,.25])addPropBox(g,new THREE.BoxGeometry(.09,.8,.09),metalMaterial,x,.4,z);
      addPropBox(g,new THREE.BoxGeometry(.48,.12,.42),rustMaterial,.28,.67,-.02);
      const chair=new THREE.Group();chair.position.set(-.05,0,.78);g.add(chair);
      addPropBox(chair,new THREE.BoxGeometry(.52,.12,.5),woodMaterial,0,.48,0);
      addPropBox(chair,new THREE.BoxGeometry(.52,.62,.1),woodMaterial,0,.82,.22);
      for(const x of [-.2,.2])for(const z of [-.18,.18])addPropBox(chair,new THREE.BoxGeometry(.06,.48,.06),metalMaterial,x,.24,z);
    }else{
      addPropBox(g,new THREE.BoxGeometry(.9,.78,.82),woodMaterial,0,.39,0);
      for(const x of [-.3,0,.3])addPropBox(g,new THREE.BoxGeometry(.035,.72,.84),rustMaterial,x,.39,0,false);
      addPropBox(g,new THREE.BoxGeometry(.94,.07,.86),woodMaterial,0,.8,0);
    }
    obstacleBoxes.push({x:p.x+side*1.35,z:p.z,halfX:type==="desk"?.78:.58,halfZ:type==="desk"?.55:.52});
  }
  [
    [3,3,"cabinet",1],[3,10,"shelf",-1],[5,4,"crate",1],[7,10,"desk",-1],
    [9,3,"shelf",1],[11,8,"cabinet",-1],[13,5,"crate",1],[5,12,"desk",-1]
  ].forEach(args=>addFurniture(...args));

  // Décor supplémentaire réparti dans les couloirs, avec une sélection
  // déterministe pour que tous les joueurs voient les mêmes objets.
  const furnitureSeedText=String(seed)+"-furniture";
  let furnitureSeed=2166136261;
  for(const char of furnitureSeedText){furnitureSeed^=char.charCodeAt(0);furnitureSeed=Math.imul(furnitureSeed,16777619);}
  const furnitureRandom=()=>{furnitureSeed=(furnitureSeed+0x6D2B79F5)|0;let t=furnitureSeed;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  const furnitureCandidates=[];
  for(let row=2;row<rows-2;row++){
    for(let column=2;column<columns-2;column++){
      if(LABYRINTH_LAYOUT[row][column]!=="0")continue;
      if(Math.abs(row-1)+Math.abs(column-1)<4)continue;
      if(Math.abs(row-(rows-2))+Math.abs(column-(columns-2))<4)continue;
      // Évite les carrefours étroits : les meubles restent sur les côtés.
      const openNeighbours=[
        LABYRINTH_LAYOUT[row-1]?.[column]==="0",
        LABYRINTH_LAYOUT[row+1]?.[column]==="0",
        LABYRINTH_LAYOUT[row]?.[column-1]==="0",
        LABYRINTH_LAYOUT[row]?.[column+1]==="0"
      ].filter(Boolean).length;
      if(openNeighbours<2)continue;
      furnitureCandidates.push({row,column});
    }
  }
  for(let i=furnitureCandidates.length-1;i>0;i--){
    const j=Math.floor(furnitureRandom()*(i+1));
    [furnitureCandidates[i],furnitureCandidates[j]]=[furnitureCandidates[j],furnitureCandidates[i]];
  }
  const extraFurnitureTypes=["cabinet","shelf","crate","desk","cabinet","crate"];
  const placedFurniture=[];
  let extraFurnitureCount=0;
  for(const cell of furnitureCandidates){
    if(extraFurnitureCount>=18)break;
    const p=cellPosition(cell.row,cell.column);
    if(placedFurniture.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<cellSize*1.55))continue;
    const side=furnitureRandom()>.5?1:-1;
    const type=extraFurnitureTypes[Math.floor(furnitureRandom()*extraFurnitureTypes.length)];
    addFurniture(cell.row,cell.column,type,side);
    placedFurniture.push(p);
    extraFurnitureCount++;
  }

  // Panneau d'indice : le code change à chaque démarrage de partie.
  const boardCanvas=document.createElement("canvas");boardCanvas.width=512;boardCanvas.height=256;
  const boardCtx=boardCanvas.getContext("2d");
  boardCtx.fillStyle="#242923";boardCtx.fillRect(0,0,512,256);
  boardCtx.strokeStyle="#8b9b8b";boardCtx.lineWidth=10;boardCtx.strokeRect(8,8,496,240);
  boardCtx.fillStyle="#c5cabb";boardCtx.font="bold 34px monospace";boardCtx.textAlign="center";boardCtx.fillText("CODE DE SORTIE",256,72);
  boardCtx.fillStyle="#e4d7a8";boardCtx.font="bold 82px monospace";boardCtx.fillText(String(code),256,174);
  boardCtx.fillStyle="#9aa69a";boardCtx.font="20px monospace";boardCtx.fillText("MÉMORISEZ CE CODE",256,222);
  const boardTexture=new THREE.CanvasTexture(boardCanvas);boardTexture.colorSpace=THREE.SRGBColorSpace;propTextures.push(boardTexture);
  const boardMaterial=new THREE.MeshStandardMaterial({map:boardTexture,roughness:.82,metalness:.12});
  propMaterials.push(boardMaterial);
  // Choix pseudo-aléatoire déterministe à partir du code de la manche :
  // chaque joueur voit ainsi exactement le même panneau, fixé sur un vrai mur.
  let boardSeed=2166136261;
  for(const char of String(seed)){boardSeed^=char.charCodeAt(0);boardSeed=Math.imul(boardSeed,16777619);}
  const boardRandom=()=>{boardSeed=(boardSeed+0x6D2B79F5)|0;let t=boardSeed;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  const exitRow=rows-2,exitColumn=columns-2;
  const mountDirections=[
    {dr:0,dc:1,nx:1,nz:0,yaw:Math.PI/2},
    {dr:0,dc:-1,nx:-1,nz:0,yaw:-Math.PI/2},
    {dr:1,dc:0,nx:0,nz:1,yaw:0},
    {dr:-1,dc:0,nx:0,nz:-1,yaw:Math.PI}
  ];
  // Calcul des distances réelles dans les couloirs depuis la sortie.
  const distanceFromExit=Array.from({length:rows},()=>Array(columns).fill(-1));
  const distanceQueue=[[exitRow,exitColumn]];
  distanceFromExit[exitRow][exitColumn]=0;
  for(let qi=0;qi<distanceQueue.length;qi++){
    const [qr,qc]=distanceQueue[qi];
    for(const direction of mountDirections){
      const nr=qr+direction.dr,nc=qc+direction.dc;
      if(LABYRINTH_LAYOUT[nr]?.[nc]!=="0"||distanceFromExit[nr][nc]!==-1)continue;
      distanceFromExit[nr][nc]=distanceFromExit[qr][qc]+1;
      distanceQueue.push([nr,nc]);
    }
  }
  const boardMounts=[];
  const minimumBoardPath=18;
  for(let row=1;row<rows-1;row++){
    for(let column=1;column<columns-1;column++){
      if(LABYRINTH_LAYOUT[row][column]!=="1")continue;
      for(const direction of mountDirections){
        const approachRow=row+direction.dr,approachColumn=column+direction.dc;
        if(LABYRINTH_LAYOUT[approachRow]?.[approachColumn]!=="0")continue;
        const pathDistance=distanceFromExit[approachRow][approachColumn];
        if(pathDistance<minimumBoardPath)continue;
        boardMounts.push({row,column,approachRow,approachColumn,pathDistance,...direction});
      }
    }
  }
  if(!boardMounts.length)throw new Error("Aucun mur assez éloigné de la sortie pour placer le panneau du code.");
  const selectedMount=boardMounts[Math.floor(boardRandom()*boardMounts.length)];
  const wallCenter=cellPosition(selectedMount.row,selectedMount.column);
  const boardPos={
    x:wallCenter.x+selectedMount.nx*(cellSize/2+.065),
    z:wallCenter.z+selectedMount.nz*(cellSize/2+.065)
  };
  const boardGroup=new THREE.Group();
  boardGroup.position.set(boardPos.x,0,boardPos.z);
  boardGroup.rotation.y=selectedMount.yaw;
  scene.add(boardGroup);
  propGroups.push(boardGroup);
  const board=new THREE.Mesh(new THREE.BoxGeometry(1.75,1.02,.12),woodMaterial);
  board.position.set(0,1.62,0);board.castShadow=true;boardGroup.add(board);propMeshes.push(board);
  const boardFace=new THREE.Mesh(new THREE.PlaneGeometry(1.58,.82),boardMaterial);
  boardFace.position.set(0,1.63,.061);boardGroup.add(boardFace);propMeshes.push(boardFace);

  // Porte de sortie verrouillée par un clavier à quatre chiffres, au fond du labyrinthe.
  const exitCell=cellPosition(exitRow,exitColumn),doorX=exitCell.x+cellSize/2-.16;
  const exitGroup=new THREE.Group();exitGroup.position.set(doorX,0,exitCell.z);scene.add(exitGroup);
  const frameMaterial=new THREE.MeshStandardMaterial({color:0x303a33,metalness:.72,roughness:.55});propMaterials.push(frameMaterial);
  addPropBox(exitGroup,new THREE.BoxGeometry(.28,3.55,.18),frameMaterial,0,1.77,-1.25);
  addPropBox(exitGroup,new THREE.BoxGeometry(.28,3.55,.18),frameMaterial,0,1.77,1.25);
  addPropBox(exitGroup,new THREE.BoxGeometry(.28,.2,2.68),frameMaterial,0,3.48,0);
  const doorPivot=new THREE.Group();doorPivot.position.set(0,0,-1.16);exitGroup.add(doorPivot);
  const exitDoor=addPropBox(doorPivot,new THREE.BoxGeometry(.16,3.22,2.28),metalMaterial,0,1.61,1.16);
  addPropBox(doorPivot,new THREE.BoxGeometry(.2,.2,.2),rustMaterial,-.02,1.55,2.12);
  const keypadMaterial=new THREE.MeshStandardMaterial({color:0x111915,metalness:.7,roughness:.35,emissive:0x10251c,emissiveIntensity:.3});propMaterials.push(keypadMaterial);
  const keypad=new THREE.Mesh(new THREE.BoxGeometry(.12,.56,.42),keypadMaterial);keypad.position.set(-.22,1.42,1.25);exitGroup.add(keypad);propMeshes.push(keypad);
  const keypadFaceCanvas=document.createElement("canvas");keypadFaceCanvas.width=256;keypadFaceCanvas.height=384;
  const keypadFaceCtx=keypadFaceCanvas.getContext("2d");keypadFaceCtx.fillStyle="#101713";keypadFaceCtx.fillRect(0,0,256,384);
  keypadFaceCtx.strokeStyle="#728579";keypadFaceCtx.lineWidth=8;keypadFaceCtx.strokeRect(8,8,240,368);
  keypadFaceCtx.fillStyle="#a9d8b7";keypadFaceCtx.font="bold 28px monospace";keypadFaceCtx.textAlign="center";keypadFaceCtx.fillText("CODE",128,58);
  keypadFaceCtx.fillStyle="#dce8df";keypadFaceCtx.font="bold 34px monospace";keypadFaceCtx.fillText("1  2  3",128,137);keypadFaceCtx.fillText("4  5  6",128,204);keypadFaceCtx.fillText("7  8  9",128,271);
  keypadFaceCtx.fillStyle="#9fbea8";keypadFaceCtx.font="bold 28px monospace";keypadFaceCtx.fillText("0   ↵",128,333);
  const keypadFaceTexture=new THREE.CanvasTexture(keypadFaceCanvas);keypadFaceTexture.colorSpace=THREE.SRGBColorSpace;propTextures.push(keypadFaceTexture);
  const keypadFaceMaterial=new THREE.MeshStandardMaterial({map:keypadFaceTexture,emissive:0x18251d,emissiveIntensity:.35,side:THREE.DoubleSide});propMaterials.push(keypadFaceMaterial);
  const keypadFace=new THREE.Mesh(new THREE.PlaneGeometry(.34,.48),keypadFaceMaterial);keypadFace.position.set(-.286,1.42,1.25);keypadFace.rotation.y=-Math.PI/2;exitGroup.add(keypadFace);propMeshes.push(keypadFace);
  const exitSignCanvas=document.createElement("canvas");exitSignCanvas.width=256;exitSignCanvas.height=96;
  const signCtx=exitSignCanvas.getContext("2d");signCtx.fillStyle="#14231b";signCtx.fillRect(0,0,256,96);signCtx.fillStyle="#b6d2b7";signCtx.font="bold 38px monospace";signCtx.textAlign="center";signCtx.fillText("SORTIE",128,62);
  const signTexture=new THREE.CanvasTexture(exitSignCanvas);signTexture.colorSpace=THREE.SRGBColorSpace;propTextures.push(signTexture);
  const signMaterial=new THREE.MeshStandardMaterial({map:signTexture,emissive:0x263e2b,emissiveIntensity:.4});propMaterials.push(signMaterial);
  const exitSign=new THREE.Mesh(new THREE.PlaneGeometry(1.1,.42),signMaterial);exitSign.position.set(doorX,3.85,exitCell.z);exitSign.rotation.y=Math.PI/2;scene.add(exitSign);propMeshes.push(exitSign);
  let exitUnlocked=false;
  function setExitUnlocked(value){exitUnlocked=Boolean(value);doorPivot.rotation.y=exitUnlocked?-1.35:0;keypadMaterial.emissive.setHex(exitUnlocked?0x1b8c43:0x10251c);}
  function isExitBlocked(x,z){return !exitUnlocked&&Math.abs(x-doorX)<.82&&Math.abs(z-exitCell.z)<1.22;}
  function getExitPosition(){return {x:doorX,z:exitCell.z};}
  function getCodeBoardPosition(){return {x:boardPos.x,z:boardPos.z};}

  function getSpawnAssignments(playerUids, creatureUid) {
    const cells=[];for(let row=1;row<rows-1;row++)for(let column=1;column<columns-1;column++){if(LABYRINTH_LAYOUT[row][column]!=="0")continue;if(Math.abs(row-exitRow)+Math.abs(column-exitColumn)<=2)continue;if(Math.abs(row-selectedMount.approachRow)+Math.abs(column-selectedMount.approachColumn)<=2)continue;const p=cellPosition(row,column);cells.push({x:p.x,y:GAME3D_CONFIG.player.eyeHeight,z:p.z,row,column});}
    const ids=[...new Set((playerUids||[]).filter(id=>typeof id==="string"))].sort(),humans=ids.filter(id=>id!==creatureUid),chosen=[],out={};
    for(const uid of humans){let best=null,scoreBest=-Infinity;for(const cell of cells){if(chosen.some(p=>Math.hypot(p.x-cell.x,p.z-cell.z)<cellSize*1.25))continue;const score=chosen.length?Math.min(...chosen.map(p=>Math.hypot(p.x-cell.x,p.z-cell.z))):((cell.row*17+cell.column*31+uid.length*13)%97);if(score>scoreBest){scoreBest=score;best=cell;}}if(!best)best=cells[(ids.indexOf(uid)*7)%cells.length];chosen.push(best);out[uid]={x:best.x,y:GAME3D_CONFIG.player.eyeHeight,z:best.z,yaw:Math.PI};}
    if(creatureUid&&ids.includes(creatureUid)){let best=null,scoreBest=-Infinity;for(const cell of cells){const score=chosen.length?Math.min(...chosen.map(p=>Math.hypot(p.x-cell.x,p.z-cell.z))):0;if(score>scoreBest){scoreBest=score;best=cell;}}if(best)out[creatureUid]={x:best.x,y:1.92,z:best.z,yaw:Math.PI};}return out;
  }
  return {
    wallMeshes,
    obstacleBoxes,
    isExitBlocked,
    setExitUnlocked,
    getExitPosition,
    getCodeBoardPosition,
    getKeypadPosition(){const p=new THREE.Vector3();keypad.getWorldPosition(p);return {x:p.x,y:p.y,z:p.z};},
    keypad,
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
      scene.remove(glassShards); glassGeometry.dispose(); glassMaterial.dispose();
      for(const mesh of propMeshes){scene.remove(mesh);mesh.geometry.dispose();}
      for(const material of propMaterials)material.dispose();
      for(const texture of propTextures)texture.dispose();
      scene.remove(exitGroup);
      for(const group of propGroups)scene.remove(group);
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
