import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

export function createAcousticVision(scene, camera, renderer, container, world) {
  const sources = new Map();
  const hud = document.createElement("div");
  hud.className = "creature-acoustic-hud";
  hud.hidden = true;
  hud.innerHTML = '<span class="acoustic-hud-label">PERCEPTION ACOUSTIQUE</span><strong class="acoustic-hud-direction">SILENCE</strong><span class="acoustic-hud-detail">Émettez un son pour percevoir le labyrinthe</span>';
  container.appendChild(hud);

  const targetOverlay = document.createElement("div");
  targetOverlay.className = "creature-sonar-targets";
  targetOverlay.setAttribute("aria-hidden", "true");
  container.appendChild(targetOverlay);
  const targetFrames = new Map();
  const hudDirection = hud.querySelector(".acoustic-hud-direction");
  const hudDetail = hud.querySelector(".acoustic-hud-detail");

  // Échantillonnage écran réduit et actualisé à fréquence limitée :
  // les points restent attachés aux surfaces, sans recalculer tous les rayons à chaque frame.
  const mobile = window.matchMedia("(pointer: coarse)").matches;
  const columns = mobile ? 25 : 42;
  const rows = mobile ? 16 : 27;
  const capacity = columns * rows;
  const positions = new Float32Array(capacity * 3);
  const colors = new Float32Array(capacity * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setDrawRange(0, 0);
  const material = new THREE.PointsMaterial({
    size: mobile ? 0.105 : 0.09,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    sizeAttenuation: true,
    blending: THREE.AdditiveBlending,
    depthTest: true
  });
  const surfaceReveal = new THREE.Points(geometry, material);
  surfaceReveal.frustumCulled = false;
  surfaceReveal.renderOrder = 30;
  surfaceReveal.userData.acousticEffect = true;
  scene.add(surfaceReveal);

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const forward = new THREE.Vector3();
  const toSource = new THREE.Vector3();
  const cameraOrigin = new THREE.Vector3();
  const targetDirection = new THREE.Vector3();
  const targetPoint = new THREE.Vector3();
  const revealColor = new THREE.Color();
  const blue = new THREE.Color(0x91dfff);
  const red = new THREE.Color(0xff3048);
  const deepBlue = new THREE.Color(0x102b3b);
  const scratchColor = new THREE.Color();
  const screenPosition = new THREE.Vector3();

  let enabled = false;
  let echoAt = -Infinity;
  let localStepAt = -Infinity;
  let lastHudAt = 0;
  let lastHudTextAt = 0;
  let lastRenderAt = 0;
  let lastTargetAt = 0;
  let cachedMeshes = [];
  let activePulseSources = [];

  function updateSources(players) {
    if (!Array.isArray(players)) return;
    const active = new Set();
    const now = performance.now();
    for (const player of players) {
      if (!player?.uid || player.uid === "local" || player.hidden === true) continue;
      const x = Number(player.x), z = Number(player.z);
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      active.add(player.uid);
      let source = sources.get(player.uid);
      if (!source) {
        source = {
          uid: player.uid,
          position: new THREE.Vector3(),
          pulseAt: -Infinity,
          lastStepAt: 0,
          loudness: 0.7,
          moving: false
        };
        sources.set(player.uid, source);
      }
      source.position.set(x, Number.isFinite(Number(player.y)) ? Number(player.y) : 1.65, z);
      source.hidden = player.hidden === true;
      source.moving = player.moving === true;
      if (source.moving && now - source.lastStepAt > (player.sprinting ? 300 : 470)) {
        source.pulseAt = now;
        source.lastStepAt = now;
        source.loudness = player.sprinting ? 1 : 0.72;
      }
    }
    for (const [uid] of sources) if (!active.has(uid)) sources.delete(uid);
  }

  function setEnabled(value) {
    enabled = Boolean(value);
    renderer.domElement.classList.toggle("creature-vision", enabled);
    container.classList.toggle("creature-vision-active", enabled);
    hud.hidden = !enabled;
    surfaceReveal.visible = enabled;
    if (!enabled) {
      geometry.setDrawRange(0, 0);
      cachedMeshes = [];
      activePulseSources = [];
      for (const frame of targetFrames.values()) frame.remove();
      targetFrames.clear();
    }
  }

  function emitFootstep() {
    if (enabled) localStepAt = performance.now();
  }

  function emitEcho() {
    if (!enabled) return false;
    echoAt = performance.now();
    return true;
  }

  function getSurfaceMeshes() {
    const meshes = [];
    scene.traverse(object => {
      if (object.isMesh && object !== surfaceReveal &&
          object.userData.acousticEffect !== true && object.visible !== false) {
        meshes.push(object);
      }
    });
    return meshes;
  }

  function updateTargetFrames(now, meshes) {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    const visible = new Set();
    camera.getWorldPosition(cameraOrigin);
    camera.getWorldDirection(forward);

    for (const source of sources.values()) {
      if (source.hidden) continue;
      const age = now - echoAt;
      if (age < 0 || age > 2500) continue;
      targetPoint.copy(source.position).add(new THREE.Vector3(0, 0.85, 0));
      const distance = cameraOrigin.distanceTo(targetPoint);
      if (distance > 38) continue;
      targetDirection.subVectors(targetPoint, cameraOrigin).normalize();
      const facing = forward.dot(targetDirection);
      if (facing < 0.58) continue;

      raycaster.set(cameraOrigin, targetDirection);
      raycaster.far = Math.max(0, distance - 0.4);
      if (raycaster.intersectObjects(meshes, false).length) continue;

      screenPosition.copy(targetPoint).project(camera);
      if (screenPosition.z < -1 || screenPosition.z > 1 ||
          Math.abs(screenPosition.x) > 1 || Math.abs(screenPosition.y) > 1) continue;

      let frame = targetFrames.get(source.uid);
      if (!frame) {
        frame = document.createElement("div");
        frame.className = "creature-sonar-frame";
        frame.innerHTML = '<span>ÉCHO HUMAIN</span>';
        targetOverlay.appendChild(frame);
        targetFrames.set(source.uid, frame);
      }
      const strength = THREE.MathUtils.clamp(1 - distance / 46, 0.28, 1);
      frame.style.left = ((screenPosition.x * 0.5 + 0.5) * width) + "px";
      frame.style.top = ((-screenPosition.y * 0.5 + 0.5) * height) + "px";
      frame.style.opacity = String(strength);
      frame.style.setProperty("--signal-strength", String(strength));
      visible.add(source.uid);
    }

    for (const [uid, frame] of targetFrames) {
      if (!visible.has(uid)) {
        frame.remove();
        targetFrames.delete(uid);
      }
    }
  }

  function update(now) {
    if (!enabled || now - lastRenderAt < (mobile ? 105 : 78)) return;
    lastRenderAt = now;
    camera.updateMatrixWorld(true);
    camera.getWorldDirection(forward).normalize();
    camera.getWorldPosition(cameraOrigin);

    // Les objets du décor sont recensés périodiquement, pas à chaque image.
    if (!cachedMeshes.length || now - lastTargetAt > 1500) {
      cachedMeshes = getSurfaceMeshes();
      lastTargetAt = now;
    }
    const meshes = cachedMeshes;
    const echoAge = now - echoAt;
    const echoActive = echoAge >= 0 && echoAge < 2650;
    const echoProgress = echoActive ? echoAge / 2650 : 0;
    const echoRadius = echoProgress * 42;
    const stepAge = now - localStepAt;
    const localStepActive = stepAge >= 0 && stepAge < 720;
    const stepRadius = stepAge * 0.021;

    activePulseSources.length = 0;
    for (const source of sources.values()) {
      const age = now - source.pulseAt;
      if (!source.hidden && age >= 0 && age < 1100) {
        activePulseSources.push({ source, age, radius: age * (source.loudness > 0.9 ? 0.026 : 0.021) });
      }
    }

    if (now - lastHudAt > 80) {
      updateTargetFrames(now, meshes);
      lastHudAt = now;
    }

    let used = 0;
    let best = null;
    let bestStrength = 0;

    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        ndc.set(
          (column / Math.max(1, columns - 1)) * 1.92 - 0.96,
          0.94 - (row / Math.max(1, rows - 1)) * 1.88
        );
        raycaster.setFromCamera(ndc, camera);
        raycaster.far = 39;
        const hits = raycaster.intersectObjects(meshes, false);
        if (!hits.length) continue;

        const point = hits[0].point;
        const surfaceDistance = cameraOrigin.distanceTo(point);
        // Une faible trace proche évite le noir total, mais le décor lointain
        // ne devient lisible qu'au passage d'une onde sonore.
        let strength = Math.max(0, 0.16 * (1 - surfaceDistance / 19));
        revealColor.copy(blue);
        let sourceForPoint = null;

        if (localStepActive) {
          const gap = Math.abs(surfaceDistance - stepRadius);
          const stepStrength = Math.max(0, 1 - gap / 2.2) *
            (1 - stepAge / 720) * 0.66;
          if (stepStrength > strength) {
            strength = stepStrength;
            revealColor.copy(blue);
          }
        }

        if (echoActive) {
          const gap = Math.abs(surfaceDistance - echoRadius);
          const echoStrength = Math.max(0, 1 - gap / 5.2) *
            (1 - echoProgress * 0.58);
          if (echoStrength > strength) {
            strength = echoStrength;
            revealColor.copy(blue);
          }
        }

        for (const pulse of activePulseSources) {
          const source = pulse.source;
          toSource.subVectors(source.position, cameraOrigin);
          const distance = toSource.length();
          if (distance > 34 || distance < 0.01) continue;
          const facing = forward.dot(toSource.normalize());
          if (facing < 0.12) continue;

          const pointDistance = point.distanceTo(source.position);
          const waveGap = Math.abs(pointDistance - pulse.radius);
          const waveStrength = Math.max(0, 1 - waveGap / 2.6);
          const distanceGain = Math.max(0, 1 - distance / 38);
          const orientationGain = THREE.MathUtils.clamp((facing - 0.12) / 0.88, 0, 1);
          const redStrength = waveStrength * distanceGain * orientationGain *
            (1 - pulse.age / 1250) * source.loudness;

          if (redStrength > strength) {
            strength = redStrength;
            revealColor.copy(red);
            sourceForPoint = { source, distance, strength: redStrength, facing };
          }
        }

        if (strength < 0.045 || used >= capacity) continue;
        const p = used * 3;
        positions[p] = point.x;
        positions[p + 1] = point.y;
        positions[p + 2] = point.z;
        scratchColor.copy(revealColor).lerp(deepBlue, 1 - Math.min(1, strength * 1.25));
        colors[p] = scratchColor.r;
        colors[p + 1] = scratchColor.g;
        colors[p + 2] = scratchColor.b;
        used++;

        if (sourceForPoint && sourceForPoint.strength > bestStrength) {
          bestStrength = sourceForPoint.strength;
          best = sourceForPoint;
        }
      }
    }

    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
    geometry.setDrawRange(0, used);

    if (now - lastHudTextAt > 80) {
      lastHudTextAt = now;
      if (best) {
        const direction = targetDirection.subVectors(best.source.position, cameraOrigin).normalize();
        const right = new THREE.Vector3().crossVectors(forward, direction).y;
        const angle = Math.atan2(right, forward.dot(direction));
        const arrows = ["↑","↗","→","↘","↓","↙","←","↖"];
        const arrow = arrows[(Math.round(angle / (Math.PI / 4)) + 8) % 8];
        hudDirection.textContent = "SIGNAL " + arrow;
        hudDetail.textContent = Math.round(best.distance) + " m · bruit détecté";
        hud.dataset.signal = "danger";
      } else if (echoActive) {
        hudDirection.textContent = "ÉCHO EN COURS";
        hudDetail.textContent = "Onde bleue · propagation dans le labyrinthe";
        hud.dataset.signal = "echo";
      } else if (localStepActive) {
        hudDirection.textContent = "VOS PAS";
        hudDetail.textContent = "Votre déplacement révèle les surfaces proches";
        hud.dataset.signal = "echo";
      } else {
        hudDirection.textContent = "SILENCE";
        hudDetail.textContent = "Vision limitée · utilisez l'écho";
        hud.dataset.signal = "idle";
      }
    }
  }

  function dispose() {
    scene.remove(surfaceReveal);
    geometry.dispose();
    material.dispose();
    hud.remove();
    targetOverlay.remove();
    targetFrames.clear();
    sources.clear();
    cachedMeshes = [];
    activePulseSources = [];
  }

  return { setEnabled, updateSources, emitFootstep, emitEcho, update, dispose };
}
