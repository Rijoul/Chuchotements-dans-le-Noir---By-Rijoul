import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

export function createAcousticVision(scene, camera, renderer, container, world) {
  const sources = new Map();
  const hud = document.createElement("div");
  hud.className = "creature-acoustic-hud";
  hud.hidden = true;
  hud.innerHTML = '<span class="acoustic-hud-label">VISION ACOUSTIQUE</span><strong class="acoustic-hud-direction">SILENCE</strong><span class="acoustic-hud-detail">Le monde est invisible…</span>';
  container.appendChild(hud);
  const targetOverlay = document.createElement("div");
  targetOverlay.className = "creature-sonar-targets";
  targetOverlay.setAttribute("aria-hidden", "true");
  container.appendChild(targetOverlay);
  const targetFrames = new Map();
  const hudDirection = hud.querySelector(".acoustic-hud-direction");
  const hudDetail = hud.querySelector(".acoustic-hud-detail");

  // Un nuage de points est recalculé sur les surfaces réellement visibles.
  // Les points épousent ainsi les murs, le sol, le plafond et les objets au lieu
  // d'afficher des icônes flottantes à la position des joueurs.
  const mobile = window.matchMedia("(pointer: coarse)").matches;
  const columns = mobile ? 48 : 76;
  const rows = mobile ? 32 : 48;
  const count = columns * rows;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setDrawRange(0, 0);
  const material = new THREE.PointsMaterial({
    size: mobile ? 0.13 : 0.105,
    vertexColors: true,
    transparent: true,
    opacity: 1,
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
  const colorBlue = new THREE.Color(0x77dfff);
  const colorRed = new THREE.Color(0xff2638);
  const colorDark = new THREE.Color(0x173b4c);
  let enabled = false;
  let echoAt = -Infinity;
  let localStepAt = -Infinity;
  let lastHudAt = 0;
  let lastSurfaceUpdate = 0;
  let cachedMeshes = [];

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
        source = { uid: player.uid, position: new THREE.Vector3(), pulseAt: -Infinity, lastStepAt: 0, loudness: 1 };
        sources.set(player.uid, source);
      }
      source.position.set(x, Number.isFinite(Number(player.y)) ? Number(player.y) : 1.65, z);
      source.hidden = player.hidden === true;
      source.echoAt = Number(player.echoAt) || 0;
      if (player.moving === true && now - source.lastStepAt > (player.sprinting ? 300 : 470)) {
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
    if (!enabled) { geometry.setDrawRange(0, 0); cachedMeshes = []; }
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
    // Recherche récursive : le décor peut être rangé dans des groupes Three.js.
    // Les personnages distants sont masqués en mode créature par le moteur.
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
    const width = container.clientWidth || 1, height = container.clientHeight || 1;
    const visible = new Set();
    const origin = camera.getWorldPosition(new THREE.Vector3());
    for (const source of sources.values()) {
      if (source.hidden) continue;
      const delta = now - echoAt;
      if (delta < 0 || delta > 2850) continue;
      const target = source.position.clone().add(new THREE.Vector3(0, 0.85, 0));
      const distance = origin.distanceTo(target);
      if (distance > 42) continue;
      const direction = target.clone().sub(origin).normalize();
      if (camera.getWorldDirection(new THREE.Vector3()).dot(direction) < 0.70) continue;
      raycaster.set(origin, direction);
      raycaster.far = Math.max(0, distance - 0.35);
      if (raycaster.intersectObjects(meshes, false).length) continue;
      target.project(camera);
      if (target.z < -1 || target.z > 1 || Math.abs(target.x) > 1 || Math.abs(target.y) > 1) continue;
      let frame = targetFrames.get(source.uid);
      if (!frame) {
        frame = document.createElement("div");
        frame.className = "creature-sonar-frame";
        frame.innerHTML = '<span>JOUEUR DÉTECTÉ</span>';
        targetOverlay.appendChild(frame);
        targetFrames.set(source.uid, frame);
      }
      const strength = Math.max(0.35, 1 - distance / 54);
      frame.style.left = ((target.x * 0.5 + 0.5) * width) + "px";
      frame.style.top = ((-target.y * 0.5 + 0.5) * height) + "px";
      frame.style.opacity = String(strength);
      frame.style.transform = "translate(-50%,-50%) scale(" + (0.82 + strength * 0.18) + ")";
      visible.add(source.uid);
    }
    for (const [uid, frame] of targetFrames) {
      if (!visible.has(uid)) { frame.remove(); targetFrames.delete(uid); }
    }
  }

  function update(now) {
    if (!enabled) return;
    camera.updateMatrixWorld(true);
    camera.getWorldDirection(forward);
    forward.normalize();
    camera.getWorldPosition(cameraOrigin);

    const echoAge = now - echoAt;
    const echoActive = echoAge >= 0 && echoAge < 2850;
    const echoProgress = echoActive ? echoAge / 2850 : 0;
    const echoRadius = echoProgress * 42;
    const stepAge = now - localStepAt;
    const localStepActive = stepAge >= 0 && stepAge < 760;
    const stepRadius = stepAge * 0.021;

    if (!cachedMeshes.length || Math.floor(now / 1500) !== Math.floor((now - 70) / 1500)) cachedMeshes = getSurfaceMeshes();
    const meshes = cachedMeshes;
    let used = 0;
    updateTargetFrames(now, meshes);
    let best = null;
    let bestStrength = 0;
    let minDistance = Infinity;

    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const index = row * columns + column;
        ndc.set(
          (column / Math.max(1, columns - 1)) * 1.92 - 0.96,
          0.94 - (row / Math.max(1, rows - 1)) * 1.88
        );
        raycaster.setFromCamera(ndc, camera);
        raycaster.far = 48;
        const hits = raycaster.intersectObjects(meshes, false);
        if (!hits.length) continue;
        const hit = hits[0];
        const point = hit.point;
        const surfaceDistance = cameraOrigin.distanceTo(point);
        // Visibilité de secours : même sans impulsion, la créature distingue
        // faiblement les reliefs proches au lieu d'avoir un écran noir.
        let strength = Math.max(0, 0.34 * (1 - surfaceDistance / 52));
        let revealColor = colorBlue;
        let sourceForPoint = null;

        // Les pas de la créature font apparaître une couronne sonore locale.
        if (localStepActive) {
          const waveGap = Math.abs(surfaceDistance - stepRadius);
          const localStrength = Math.max(0, 1 - waveGap / 2.4) * (1 - stepAge / 760) * 0.7;
          if (localStrength > strength) { strength = localStrength; revealColor = colorBlue; }
        }

        // L'écho révèle uniquement les surfaces qui sont dans le champ de vision.
        // La couronne se propage sur les reliefs réellement intersectés par les rayons.
        if (echoActive) {
          const waveGap = Math.abs(surfaceDistance - echoRadius);
          const echoStrength = Math.max(0, 1 - waveGap / 5.8) * (1 - echoProgress * 0.62);
          if (echoStrength > strength) { strength = echoStrength; revealColor = colorBlue; }
        }

        // Les bruits des humains apparaissent en rouge, seulement s'ils sont
        // devant la créature et si leur onde sonore a atteint la surface observée.
        for (const source of sources.values()) {
          const age = now - source.pulseAt;
          if (age < 0 || age > 1050) continue;
          toSource.subVectors(source.position, cameraOrigin);
          const distance = toSource.length();
          if (distance > 32 || distance < 0.01) continue;
          const facing = forward.dot(toSource.normalize());
          if (facing < 0.18) continue;
          const pointDistance = point.distanceTo(source.position);
          const waveRadius = age * (source.loudness > 0.9 ? 0.026 : 0.021);
          const waveGap = Math.abs(pointDistance - waveRadius);
          const waveStrength = Math.max(0, 1 - waveGap / 2.8);
          const distanceGain = Math.max(0, 1 - distance / 36);
          const orientationGain = THREE.MathUtils.clamp((facing - 0.18) / 0.82, 0, 1);
          const redStrength = waveStrength * distanceGain * orientationGain *
            (1 - age / 1250) * source.loudness;
          if (redStrength > strength) {
            strength = redStrength;
            revealColor = colorRed;
            sourceForPoint = { source, distance, strength: redStrength };
          }
        }

        if (strength < 0.035) continue;
        const p = used * 3;
        positions[p] = point.x;
        positions[p + 1] = point.y;
        positions[p + 2] = point.z;
        const glow = revealColor === colorRed ? revealColor : colorBlue;
        const finalColor = glow.clone().lerp(colorDark, 1 - Math.min(1, strength * 1.35));
        colors[p] = finalColor.r;
        colors[p + 1] = finalColor.g;
        colors[p + 2] = finalColor.b;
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

    if (now - lastHudAt > 100) {
      lastHudAt = now;
      if (best) {
        const direction = new THREE.Vector3().subVectors(best.source.position, cameraOrigin).normalize();
        const right = new THREE.Vector3().crossVectors(forward, direction).y;
        const angle = Math.atan2(right, forward.dot(direction));
        const arrows = ["↑","↗","→","↘","↓","↙","←","↖"];
        const arrow = arrows[(Math.round(angle / (Math.PI / 4)) + 8) % 8];
        hudDirection.textContent = "BRUIT " + arrow;
        hudDetail.textContent = Math.round(best.distance) + " m · signal rouge";
        hud.style.borderColor = "#ff344c99";
        hud.style.textShadow = "0 0 12px #ff263888";
      } else if (echoActive) {
        hudDirection.textContent = "ÉCHO EN PROPAGATION";
        hudDetail.textContent = "Les surfaces visibles se révèlent en bleu";
        hud.style.borderColor = "#77dfff88";
        hud.style.textShadow = "0 0 12px #77dfff88";
      } else if (localStepActive) {
        hudDirection.textContent = "VOS PAS";
        hudDetail.textContent = "Onde sonore locale";
      } else {
        hudDirection.textContent = "SILENCE";
        hudDetail.textContent = "Décor invisible · utilisez l'écho";
        hud.style.borderColor = "#9fc5e966";
        hud.style.textShadow = "0 0 12px #8fcaff88";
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
  }

  return { setEnabled, updateSources, emitFootstep, emitEcho, update, dispose };
}
