import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

export function createAcousticVision(scene, camera, renderer, container, world) {
  const sources = new Map();
  const ringGeometry = new THREE.TorusGeometry(0.34, 0.035, 6, 28);
  const coreGeometry = new THREE.SphereGeometry(0.12, 10, 8);
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xb9d9ff, transparent: true, opacity: 0, depthWrite: false, depthTest: false });
  const coreMaterial = new THREE.MeshBasicMaterial({ color: 0xd8eaff, transparent: true, opacity: 0, depthWrite: false, depthTest: false });
  const localRing = new THREE.Mesh(ringGeometry, ringMaterial.clone());
  localRing.rotation.x = -Math.PI / 2;
  localRing.renderOrder = 20;
  scene.add(localRing);
  const footLight = new THREE.PointLight(0xa9d2ff, 0, 8, 2);
  camera.add(footLight);
  const hud = document.createElement("div");
  hud.className = "creature-acoustic-hud";
  hud.hidden = true;
  hud.innerHTML = '<span class="acoustic-hud-label">ÉCOUTE ACTIVE</span><strong class="acoustic-hud-direction">SILENCE</strong><span class="acoustic-hud-detail">Attendez un bruit…</span>';
  container.appendChild(hud);
  const hudDirection = hud.querySelector(".acoustic-hud-direction");
  const hudDetail = hud.querySelector(".acoustic-hud-detail");
  let enabled = false, echoUntil = 0, localPulseKind = "step", footLightUntil = 0;
  const forward = new THREE.Vector3(), toSource = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();

  function makeSource(uid) {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(ringGeometry, ringMaterial.clone());
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 20;
    const core = new THREE.Mesh(coreGeometry, coreMaterial.clone());
    core.renderOrder = 21;
    core.position.y = 0.22;
    group.add(ring, core);
    scene.add(group);
    return { uid, group, ring, core, pulseAt: 0, lastStepAt: 0 };
  }
  function updateSources(players) {
    if (!Array.isArray(players)) return;
    const active = new Set(), now = performance.now();
    for (const player of players) {
      if (!player?.uid || player.uid === "local" || player.hidden === true) continue;
      const x = Number(player.x), z = Number(player.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      active.add(player.uid);
      let source = sources.get(player.uid);
      if (!source) { source = makeSource(player.uid); sources.set(player.uid, source); }
      source.group.position.set(x, 0.08, z);
      if (player.moving === true && now - source.lastStepAt > (player.sprinting ? 310 : 485)) {
        source.pulseAt = now;
        source.lastStepAt = now;
      }
    }
    for (const [uid, source] of sources) {
      if (!active.has(uid)) {
        scene.remove(source.group);
        source.ring.material.dispose();
        source.core.material.dispose();
        sources.delete(uid);
      }
    }
  }
  function setEnabled(value) {
    enabled = Boolean(value);
    renderer.domElement.classList.toggle("creature-vision", enabled);
    container.classList.toggle("creature-vision-active", enabled);
    hud.hidden = !enabled;
    if (!enabled) {
      footLight.intensity = 0;
      for (const source of sources.values()) source.group.visible = false;
    }
  }
  function emitFootstep() {
    if (!enabled) return;
    footLightUntil = performance.now() + 190;
    footLight.intensity = 1.65;
  }
  function emitEcho() {
    if (!enabled) return false;
    echoUntil = performance.now() + 3200;
    localPulseKind = "echo";
    localRing.visible = true;
    localRing.position.set(camera.position.x, 0.09, camera.position.z);
    localRing.material.opacity = 0.9;
    return true;
  }
  function update(now) {
    if (!enabled) return;
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const echoActive = now < echoUntil;
    let nearest = null, nearestScore = 0;
    for (const source of sources.values()) {
      toSource.set(source.group.position.x - camera.position.x, 0, source.group.position.z - camera.position.z);
      const distance = toSource.length();
      if (distance < 0.01) continue;
      toSource.normalize();
      const facing = THREE.MathUtils.clamp((forward.dot(toSource) + 1) * 0.5, 0, 1);
      const orientationGain = 0.2 + facing * 0.8;
      const distanceGain = Math.pow(Math.max(0, 1 - distance / 38), 1.55);
      raycaster.set(camera.position, toSource);
      raycaster.far = Math.max(0, distance - 0.35);
      const occluded = world.wallMeshes?.length && raycaster.intersectObjects(world.wallMeshes, false).length > 0;
      const wallGain = occluded ? 0.48 : 1;
      const age = now - source.pulseAt;
      const stepGain = age >= 0 && age < 720 ? (1 - age / 720) * 0.62 : 0;
      const echoGain = echoActive ? distanceGain * orientationGain * 0.95 : 0;
      const strength = Math.max(stepGain * Math.max(0.12, 1 - distance / 17), echoGain) * wallGain;
      source.group.visible = strength > 0.025;
      if (!source.group.visible) continue;
      const pulseScale = stepGain > echoGain ? 0.7 + (age / 720) * 2.8 : 1.15 + (1 - distanceGain) * 1.4;
      source.ring.scale.setScalar(pulseScale);
      source.ring.material.opacity = Math.min(0.92, strength * 1.12);
      source.core.material.opacity = Math.min(0.95, strength * 1.3);
      source.core.scale.setScalar(0.55 + strength * 1.6);
      if (strength > nearestScore) {
        nearestScore = strength;
        const right = new THREE.Vector3().crossVectors(forward, toSource).y;
        nearest = { distance, relative: Math.atan2(right, forward.dot(toSource)), strength };
      }
    }
    if (localPulseKind === "echo" && echoActive) {
      const progress = 1 - Math.max(0, echoUntil - now) / 3200;
      localRing.visible = true;
      localRing.position.set(camera.position.x, 0.09, camera.position.z);
      localRing.scale.setScalar(0.7 + progress * 18);
      localRing.material.opacity = Math.max(0, (1 - progress) * 0.72);
    } else localRing.visible = false;
    if (now > footLightUntil) footLight.intensity = Math.max(0, footLight.intensity - 0.18);
    if (nearest && nearestScore > 0.06) {
      const arrows = ["↑","↗","→","↘","↓","↙","←","↖"];
      const index = (Math.round(nearest.relative / (Math.PI / 4)) + 8) % 8;
      hudDirection.textContent = "ÉCHO " + arrows[index];
      hudDetail.textContent = Math.round(nearest.distance) + " m · intensité " + Math.round(nearest.strength * 100) + "%";
      hud.style.opacity = String(Math.min(1, 0.35 + nearest.strength));
    } else if (echoActive) {
      hudDirection.textContent = "ÉCHO EN COURS";
      hudDetail.textContent = "Aucun bruit détecté à proximité";
      hud.style.opacity = "0.72";
    } else {
      hudDirection.textContent = "SILENCE";
      hudDetail.textContent = "Vos pas révèlent seulement les environs proches";
      hud.style.opacity = "0.58";
    }
  }
  function dispose() {
    for (const source of sources.values()) {
      scene.remove(source.group);
      source.ring.material.dispose();
      source.core.material.dispose();
    }
    sources.clear();
    scene.remove(localRing);
    camera.remove(footLight);
    footLight.dispose();
    localRing.material.dispose();
    ringMaterial.dispose();
    coreMaterial.dispose();
    ringGeometry.dispose();
    coreGeometry.dispose();
    hud.remove();
  }
  return { setEnabled, updateSources, emitFootstep, emitEcho, update, dispose };
}
