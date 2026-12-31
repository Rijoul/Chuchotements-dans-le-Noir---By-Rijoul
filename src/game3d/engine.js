import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";
import { GAME3D_CONFIG } from "./config.js";
import { createLabyrinthWorld } from "./world.js";
import { createFirstPersonControls } from "./controls.js";
import { createFlashlight } from "./lighting.js";
import { createRemoteHuman, createRemoteCreature } from "./characters.js";
import { createAcousticVision } from "./acoustics.js";

export function createLabyrinthGame3D(container, options = {}) {
  if (!(container instanceof HTMLElement)) {
    throw new TypeError("Le moteur 3D nécessite un élément HTML valide.");
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050706);
  scene.fog = new THREE.Fog(
    0x050706,
    GAME3D_CONFIG.world.fogNear,
    GAME3D_CONFIG.world.fogFar * 1.5
  );

  const camera = new THREE.PerspectiveCamera(76, 1, 0.08, 180);
  const mobileDevice = window.matchMedia("(pointer: coarse)").matches;
  const renderer = new THREE.WebGLRenderer({
    antialias: !mobileDevice,
    powerPreference: "high-performance",
    alpha: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileDevice ? 1.2 : 1.7));
  renderer.shadowMap.enabled = !mobileDevice;
  renderer.shadowMap.type = mobileDevice ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.domElement.className = "game3d-canvas";
  renderer.domElement.setAttribute("aria-label", "Exploration 3D à la première personne");
  container.appendChild(renderer.domElement);

  const world = createLabyrinthWorld(scene, options);
  const flashlight = createFlashlight(camera);
  scene.add(flashlight.ambient);
  scene.add(camera);
  const controls = createFirstPersonControls(camera, renderer.domElement, world);
  const acousticVision = createAcousticVision(scene, camera, renderer, container, world);
  const soundRaycaster = new THREE.Raycaster();
  const soundDirection = new THREE.Vector3();
  const interactRaycaster=new THREE.Raycaster();
  const interactPointer=new THREE.Vector2();
  let interactListener=()=>{};
  const onWorldPointerDown=(event)=>{
    if(event.button!==undefined&&event.button!==0)return;
    const rect=renderer.domElement.getBoundingClientRect();
    interactPointer.set(((event.clientX-rect.left)/rect.width)*2-1,-((event.clientY-rect.top)/rect.height)*2+1);
    interactRaycaster.setFromCamera(interactPointer,camera);
    const hits=interactRaycaster.intersectObject(world.keypad,false);
    if(hits.length&&hits[0].distance<=2.8)interactListener();
  };
  renderer.domElement.addEventListener("pointerdown",onWorldPointerDown);
  function getSoundOcclusion(from, to) {
    soundDirection.set(to.x-from.x, (to.y??1.5)-(from.y??1.5), to.z-from.z);
    const distance=soundDirection.length(); if(distance<0.01)return 1;
    soundDirection.normalize(); soundRaycaster.set(new THREE.Vector3(from.x,from.y??1.5,from.z),soundDirection); soundRaycaster.far=distance;
    const blockers=[]; scene.traverse(o=>{if(o.isMesh && !o.userData.acousticEffect && ![...remoteCharacters.values()].some(c=>c.group===o || c.group?.getObjectById(o.id))) blockers.push(o);});
    const hits=soundRaycaster.intersectObjects(blockers,false);
    return hits.length ? Math.pow(0.48,Math.min(3,hits.length)) : 1;
  }

  const remoteCharacters = new Map();
  const echoWave = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.MeshBasicMaterial({ color: 0x8bdcff, wireframe: true, transparent: true, opacity: 0.96, depthWrite: false, depthTest: false, toneMapped: false })
  );
  echoWave.visible = false;
  echoWave.userData.acousticEffect = true;
  echoWave.renderOrder = 100;
  scene.add(echoWave);
  let remoteEchoAt = 0;
  function updateEchoWave(now) {
    const age = now - remoteEchoAt;
    if (age < 0 || age > 1650) { echoWave.visible = false; return; }
    echoWave.visible = true;
    const progress = age / 1650;
    const radius = 0.25 + progress * 32;
    echoWave.scale.set(radius, radius, radius);
    echoWave.material.opacity = 0.96 * (1 - progress);
  }
  function updateRemotePlayers(players) {
    const active = new Set();
    for (const player of players) {
      if (!player?.uid || player.uid === "local") continue;
      active.add(player.uid);
      const role=player.role==="creature"?"creature":"human";
      let character = remoteCharacters.get(player.uid);
      if (!character || character.role!==role) {
        character?.dispose();
        character=role==="creature"?createRemoteCreature(scene,player.uid):createRemoteHuman(scene,player.uid);
        remoteCharacters.set(player.uid,character);
      }
      character.update(player);
      if (role === "creature" && Number(player.echoAt) > remoteEchoAt) {
        remoteEchoAt = Number(player.echoAt);
        echoWave.position.set(player.x, (Number(player.y) || 1.5), player.z);
      }
      const revealed=Number(player.revealedUntil)>Date.now();
      character.group.visible = player.hidden !== true && player.eliminated !== true &&
        (!creatureMode ? true : role !== "creature" && revealed);
      if(creatureMode && role==="human" && revealed && character.group.visible){
        let outline=character.group.userData.echoRevealOutline;
        if(!outline){
          outline=new THREE.BoxHelper(character.group,0xff3048);
          outline.material.transparent=true;
          outline.material.opacity=.95;
          outline.material.depthTest=false;
          outline.renderOrder=120;
          outline.userData.acousticEffect=true;
          character.group.userData.echoRevealOutline=outline;
          scene.add(outline);
        }
        outline.visible=true;
        outline.update();
      }else if(character.group.userData.echoRevealOutline){
        character.group.userData.echoRevealOutline.visible=false;
      }
    }
    for (const [uid, character] of remoteCharacters) {
      if (!active.has(uid)) { if(character.group.userData.echoRevealOutline){scene.remove(character.group.userData.echoRevealOutline);character.group.userData.echoRevealOutline.geometry.dispose();character.group.userData.echoRevealOutline.material.dispose();} character.dispose(); remoteCharacters.delete(uid); }
    }
    acousticVision.updateSources(players);
  }

  let creatureMode=false;
  let flashlightUserEnabled=true;
  let lastEchoAt=0;
  function getPlayerState(){return {...controls.getPlayerState(),echoAt:lastEchoAt};}
  function emitEcho(){if(!creatureMode)return false;lastEchoAt=Date.now();return acousticVision.emitEcho();}
  function emitFootstep(){acousticVision.emitFootstep();}
  function setPlayerSpawn(p){if(p&&[p.x,p.y,p.z].every(Number.isFinite))controls.setPosition(p);}
  function setHidden(v){controls.setHidden(Boolean(v));}
  function getSpawnAssignments(ids,creature){return world.getSpawnAssignments(ids,creature);}
  function setCreatureMode(enabled){
    creatureMode=Boolean(enabled);
    controls.setCreatureMode(creatureMode);
    acousticVision.setEnabled(creatureMode);
    for (const character of remoteCharacters.values()) character.group.visible = !creatureMode;
    flashlight.setEnabled(flashlightUserEnabled && !creatureMode);
  }
  function setFlashlightEnabled(enabled){
    flashlightUserEnabled=Boolean(enabled);
    flashlight.setEnabled(flashlightUserEnabled && !creatureMode);
  }

  let frameId = 0;
  let previousTime = 0;
  let running = true;
  let movementListener=()=>{};

  function resize() {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  window.addEventListener("orientationchange", resize);
  resize();

  function frame(time) {
    if (!running) return;
    const delta = previousTime ? Math.min((time - previousTime) / 1000, 0.05) : 0;
    previousTime = time;
    const moving=controls.update(delta);
    movementListener(moving,time);
    updateEchoWave(performance.timeOrigin + time);
    acousticVision.update(time);
    renderer.render(scene, camera);
    frameId = requestAnimationFrame(frame);
  }
  frameId = requestAnimationFrame(frame);

  return {
    scene,
    camera,
    renderer,
    world,
    controls,
    getPlayerState,
    updateRemotePlayers,
    setPlayerSpawn,
    setHidden,
    setPlayerDisabled(enabled){controls.setDisabled(enabled);},
    setSprintEnabled(enabled){controls.setSprintEnabled(enabled);},
    getExitPosition(){return world.getExitPosition();},
    getCodeBoardPosition(){return world.getCodeBoardPosition();},
    getKeypadPosition(){return world.getKeypadPosition();},
    getSoundOcclusion,
    setInteractListener(callback){interactListener=typeof callback==="function"?callback:()=>{};},
    setExitUnlocked(value){world.setExitUnlocked(value);},
    getSpawnAssignments,
    setCreatureMode,
    emitEcho,
    emitFootstep,
    setFlashlightEnabled,
    setMovementListener(callback){movementListener=typeof callback==="function"?callback:()=>{};},
    destroy() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      window.removeEventListener("orientationchange", resize);
      renderer.domElement.removeEventListener("pointerdown",onWorldPointerDown);
      controls.dispose();
      for (const character of remoteCharacters.values()) character.dispose();
      remoteCharacters.clear();
      flashlight.dispose();
      acousticVision.dispose();
      scene.remove(echoWave);
      echoWave.geometry.dispose();
      echoWave.material.dispose();
      world.dispose();
      scene.remove(flashlight.ambient);
      scene.remove(camera);
      renderer.dispose();
      renderer.domElement.remove();
    }
  };
}
