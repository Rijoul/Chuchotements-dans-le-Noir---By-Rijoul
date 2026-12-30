import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

// Avatar humain procédural provisoire : silhouette complète en attendant les modèles GLB.
export function createRemoteHuman(scene, uid) {
  const group = new THREE.Group();
  const seed = [...String(uid)].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const shirtColors = [0x48564d, 0x55504a, 0x3e4b54, 0x62584b];
  const shirt = new THREE.MeshStandardMaterial({ color: shirtColors[seed % shirtColors.length], roughness: 0.88 });
  const trousers = new THREE.MeshStandardMaterial({ color: 0x202522, roughness: 0.95 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x8c7665, roughness: 0.9 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x111311, roughness: 0.95 });
  const parts = [];
  const animation = { lastX: null, lastZ: null, phase: 0, moving: false };
  let leftLeg, rightLeg, leftArm, rightArm;
  function add(geometry, material, position) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    parts.push(mesh);
    return mesh;
  }
  add(new THREE.BoxGeometry(0.48, 0.66, 0.27), shirt, [0, 1.12, 0]);
  add(new THREE.SphereGeometry(0.17, 12, 10), skin, [0, 1.58, 0]);
  leftLeg = add(new THREE.CylinderGeometry(0.085, 0.095, 0.48, 8), trousers, [-0.13, 0.55, 0]);
  rightLeg = add(new THREE.CylinderGeometry(0.085, 0.095, 0.48, 8), trousers, [0.13, 0.55, 0]);
  add(new THREE.BoxGeometry(0.16, 0.13, 0.3), boots, [-0.13, 0.27, -0.045]);
  add(new THREE.BoxGeometry(0.16, 0.13, 0.3), boots, [0.13, 0.27, -0.045]);
  leftArm = add(new THREE.CylinderGeometry(0.065, 0.075, 0.58, 8), shirt, [-0.32, 1.12, 0]);
  rightArm = add(new THREE.CylinderGeometry(0.065, 0.075, 0.58, 8), shirt, [0.32, 1.12, 0]);
  leftArm.rotation.z = -0.12;
  rightArm.rotation.z = 0.12;

  const nameCanvas = document.createElement("canvas");
  nameCanvas.width = 512;
  nameCanvas.height = 96;
  const context = nameCanvas.getContext("2d");
  const texture = new THREE.CanvasTexture(nameCanvas);
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  label.scale.set(1.8, 0.34, 1);
  label.position.y = 1.98;
  group.add(label);
  let displayedName = "";
  function updateName(name) {
    const clean = String(name || "Joueur").trim().slice(0, 20) || "Joueur";
    if (clean === displayedName) return;
    displayedName = clean;
    context.clearRect(0, 0, 512, 96);
    context.fillStyle = "rgba(5,8,6,0.82)";
    context.beginPath();
    context.roundRect(4, 8, 504, 80, 18);
    context.fill();
    context.font = "bold 42px Arial";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#dce8dd";
    context.fillText(clean, 256, 49, 480);
    texture.needsUpdate = true;
  }

  scene.add(group);
  return {
    group,
    update(state) {
      updateName(state.name);
      group.position.set(Number(state.x) || 0, 0, Number(state.z) || 0);
      const x = Number(state.x) || 0, z = Number(state.z) || 0;
      const distance = animation.lastX === null ? 0 : Math.hypot(x - animation.lastX, z - animation.lastZ);
      animation.moving = distance > 0.001;
      animation.phase += animation.moving ? Math.min(distance * 13, 0.65) : 0.08;
      animation.lastX = x; animation.lastZ = z;
      const swing = animation.moving ? Math.sin(animation.phase) * 0.48 : 0;
      leftLeg.rotation.x = swing; rightLeg.rotation.x = -swing;
      leftArm.rotation.x = -swing * 0.7; rightArm.rotation.x = swing * 0.7;
      group.position.set(x, animation.moving ? Math.abs(Math.sin(animation.phase * 2)) * 0.025 : 0, z);
      group.rotation.y = Number(state.yaw) || 0;
      group.rotation.x=state.sleeping===true?-1.35:0;
      group.position.y=state.sleeping===true?0.12:(animation.moving?Math.abs(Math.sin(animation.phase*2))*0.025:0);
      group.visible = state.hidden !== true && state.eliminated !== true;
    },
    dispose() {
      scene.remove(group);
      for (const part of parts) part.geometry.dispose();
      for (const material of [shirt, trousers, skin, boots]) material.dispose();
      texture.dispose();
      label.material.dispose();
    }
  };
}


// Créature contrôlée par un joueur : silhouette massive, membres longs et yeux rouges.
export function createRemoteCreature(scene, uid) {
  const group = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x111512, roughness: 0.98 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x343b35, roughness: 1 });
  const eyes = new THREE.MeshStandardMaterial({ color: 0xc13b2c, emissive: 0x85190d, emissiveIntensity: 2.2 });
  const parts = [];
  const animation = { lastX: null, lastZ: null, phase: 0 };
  let nameCanvas = document.createElement("canvas");
  nameCanvas.width = 512; nameCanvas.height = 96;
  let nameContext = nameCanvas.getContext("2d");
  const nameTexture = new THREE.CanvasTexture(nameCanvas);
  const nameLabel = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTexture, transparent: true, depthWrite: false }));
  nameLabel.scale.set(1.8, 0.34, 1); nameLabel.position.y = 2.25; group.add(nameLabel);
  let displayedName = "";
  function updateName(name) {
    const clean = String(name || "Joueur").trim().slice(0, 20) || "Joueur";
    if (clean === displayedName) return;
    displayedName = clean;
    nameContext.clearRect(0, 0, 512, 96);
    nameContext.fillStyle = "rgba(5,8,6,0.82)";
    nameContext.beginPath(); nameContext.roundRect(4, 8, 504, 80, 18); nameContext.fill();
    nameContext.font = "bold 42px Arial"; nameContext.textAlign = "center";
    nameContext.textBaseline = "middle"; nameContext.fillStyle = "#f0d7d0";
    nameContext.fillText(clean, 256, 49, 480); nameTexture.needsUpdate = true;
  }
  let armL, armR, legL, legR;
  function add(geometry, material, x, y, z) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    parts.push(mesh);
    return mesh;
  }
  add(new THREE.CapsuleGeometry(0.34, 0.78, 5, 9), dark, 0, 1.05, 0);
  add(new THREE.SphereGeometry(0.27, 14, 12), skin, 0, 1.72, -0.035);
  const hornL=add(new THREE.ConeGeometry(0.085,0.38,8),dark,-0.17,2.02,-0.02);hornL.rotation.z=0.22;
  const hornR=add(new THREE.ConeGeometry(0.085,0.38,8),dark,0.17,2.02,-0.02);hornR.rotation.z=-0.22;
  add(new THREE.SphereGeometry(0.047,10,8),eyes,-0.105,1.74,-0.275);
  add(new THREE.SphereGeometry(0.047,10,8),eyes,0.105,1.74,-0.275);
  armL=add(new THREE.CapsuleGeometry(0.09,0.72,4,7),dark,-0.42,1.08,0);armL.rotation.z=-0.2;
  armR=add(new THREE.CapsuleGeometry(0.09,0.72,4,7),dark,0.42,1.08,0);armR.rotation.z=0.2;
  legL=add(new THREE.CapsuleGeometry(0.12,0.62,4,7),skin,-0.16,0.42,0);
  legR=add(new THREE.CapsuleGeometry(0.12,0.62,4,7),skin,0.16,0.42,0);
  scene.add(group);
  return {
    role: "creature",
    group,
    update(state) {
      updateName(state.name);
      const x=Number(state.x)||0,z=Number(state.z)||0;
      const distance=animation.lastX===null?0:Math.hypot(x-animation.lastX,z-animation.lastZ);
      const moving=distance>0.001;
      animation.phase+=moving?Math.min(distance*16,0.8):0.06;
      animation.lastX=x;animation.lastZ=z;
      const swing=moving?Math.sin(animation.phase)*0.62:0;
      armL.rotation.x=swing*0.8;armR.rotation.x=-swing*0.8;
      legL.rotation.x=-swing;legR.rotation.x=swing;
      group.position.set(x,moving?Math.abs(Math.sin(animation.phase*2))*0.035:0,z);
      group.rotation.y=Number(state.yaw)||0;
      group.rotation.x=state.sleeping===true?-1.35:0;
      group.position.y=state.sleeping===true?0.12:(moving?Math.abs(Math.sin(animation.phase*2))*0.035:0);
      group.visible=state.hidden!==true&&state.eliminated!==true;
    },
    dispose() {
      scene.remove(group);
      for (const part of parts) part.geometry.dispose();
      dark.dispose(); skin.dispose(); eyes.dispose(); nameTexture.dispose(); nameLabel.material.dispose();
    }
  };
}
