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

  const mobile = window.matchMedia("(pointer: coarse)").matches;
  const raycaster = new THREE.Raycaster();
  const cameraOrigin = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const targetPoint = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const blue = new THREE.Color(0x72d9ff);
  const red = new THREE.Color(0xff3048);
  const dark = new THREE.Color(0x07121b);
  const signalPositions = Array.from({length:8},()=>new THREE.Vector4());
  const signalMeta = Array.from({length:8},()=>new THREE.Vector4());
  const overlayMeshes = [];
  let sourceMeshes = [];
  let enabled = false;
  let echoAt = -Infinity;
  let stepAt = -Infinity;
  let lastRefreshAt = 0;
  let lastHudAt = 0;
  let lastTargetAt = 0;
  let lastHudTextAt = 0;
  let echoUniform = new THREE.Vector2(0,0);
  let stepUniform = new THREE.Vector2(0,0);
  let bestSignal = null;

  const vertexShader = `
    varying vec3 vWorld;
    varying vec3 vNormal;
    void main() {
      vec4 worldPosition = modelMatrix * vec4(position, 1.0);
      vWorld = worldPosition.xyz;
      vNormal = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `;

  const fragmentShader = `
    uniform vec3 uCamera;
    uniform vec3 uBlue;
    uniform vec3 uRed;
    uniform vec3 uDark;
    uniform vec2 uEcho;
    uniform vec2 uStep;
    uniform vec4 uSignals[8];
    uniform vec4 uSignalMeta[8];
    varying vec3 vWorld;
    varying vec3 vNormal;
    void main() {
      float cameraDistance = distance(vWorld, uCamera);
      float nearGlow = (1.0 - smoothstep(2.0, 17.0, cameraDistance)) * 0.075;
      float echoGap = abs(cameraDistance - uEcho.x);
      float echoGlow = (1.0 - smoothstep(0.65, 5.2, echoGap)) * uEcho.y;
      float stepGap = abs(cameraDistance - uStep.x);
      float stepGlow = (1.0 - smoothstep(0.45, 2.5, stepGap)) * uStep.y;
      float blueGlow = max(nearGlow, max(echoGlow, stepGlow));
      float redGlow = 0.0;

      for (int i = 0; i < 8; i++) {
        float signalAge = uSignalMeta[i].y;
        float signalStrength = uSignalMeta[i].x;
        if (signalStrength > 0.001) {
          float sourceDistance = distance(vWorld, uSignals[i].xyz);
          float waveGap = abs(sourceDistance - uSignals[i].w);
          float ring = 1.0 - smoothstep(0.35, 3.1, waveGap);
          redGlow = max(redGlow, ring * signalStrength * (1.0 - signalAge));
        }
      }

      float glow = max(blueGlow, redGlow);
      if (glow < 0.025) discard;

      vec3 viewDirection = normalize(uCamera - vWorld);
      float rim = pow(1.0 - abs(dot(normalize(vNormal), viewDirection)), 2.0);
      vec3 baseColor = mix(uDark, uBlue, clamp(blueGlow * 1.35 + rim * 0.22, 0.0, 1.0));
      vec3 finalColor = mix(baseColor, uRed, clamp(redGlow * 1.4, 0.0, 1.0));

      // Trame technique très fine : les lignes suivent les coordonnées du décor.
      vec3 grid = abs(fract(vWorld * 1.7) - 0.5);
      float line = 1.0 - smoothstep(0.465, 0.495, min(grid.x, min(grid.y, grid.z)));
      finalColor += uBlue * line * glow * 0.13;
      float alpha = clamp(glow * 0.82 + rim * 0.08, 0.0, 0.78);
      gl_FragColor = vec4(finalColor, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  function makeOverlayMaterial() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uCamera:{value:new THREE.Vector3()},
        uBlue:{value:blue},
        uRed:{value:red},
        uDark:{value:dark},
        uEcho:{value:echoUniform},
        uStep:{value:stepUniform},
        uSignals:{value:signalPositions},
        uSignalMeta:{value:signalMeta}
      },
      vertexShader,
      fragmentShader,
      transparent:true,
      depthTest:true,
      depthWrite:false,
      side:THREE.DoubleSide,
      blending:THREE.AdditiveBlending,
      toneMapped:false
    });
  }

  function isEffectivelyVisible(object) {
    for(let node=object;node&&node!==scene;node=node.parent) {
      if(node.visible===false) return false;
    }
    return true;
  }

  function rebuildSurfaceOverlay() {
    for(const entry of overlayMeshes) {
      scene.remove(entry.overlay);
      entry.material.dispose();
    }
    overlayMeshes.length=0;
    sourceMeshes=[];
    scene.traverse(object=>{
      if(!object.isMesh || object.userData.acousticEffect===true || !isEffectivelyVisible(object)) return;
      let parent=object.parent;
      while(parent && parent!==scene) {
        if(parent.userData?.acousticCharacter===true) return;
        parent=parent.parent;
      }
      if(!object.geometry?.attributes?.normal) return;
      if(!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
      const minimumRadius=mobile?0.72:0.42;
      if((object.geometry.boundingSphere?.radius||0)<minimumRadius) return;
      const material=makeOverlayMaterial();
      const overlay=new THREE.Mesh(object.geometry,material);
      overlay.name="acoustic-shader-surface";
      overlay.userData.acousticEffect=true;
      overlay.matrixAutoUpdate=false;
      overlay.frustumCulled=false;
      overlay.renderOrder=31;
      scene.add(overlay);
      const entry={source:object,overlay,material};
      overlayMeshes.push(entry);
      sourceMeshes.push(object);
    });
  }

  function updateSources(players) {
    if(!Array.isArray(players)) return;
    const active=new Set();
    const now=performance.now();
    for(const player of players) {
      if(!player?.uid || player.uid==="local" || player.hidden===true) continue;
      const x=Number(player.x),z=Number(player.z);
      if(!Number.isFinite(x)||!Number.isFinite(z)) continue;
      active.add(player.uid);
      let source=sources.get(player.uid);
      if(!source) {
        source={uid:player.uid,position:new THREE.Vector3(),pulseAt:-Infinity,lastStepAt:0,loudness:.72};
        sources.set(player.uid,source);
      }
      source.position.set(x,Number.isFinite(Number(player.y))?Number(player.y):1.65,z);
      source.moving=player.moving===true;
      if(source.moving && now-source.lastStepAt>(player.sprinting?300:470)) {
        source.pulseAt=now;
        source.lastStepAt=now;
        source.loudness=player.sprinting?1:.72;
      }
    }
    for(const uid of sources.keys()) if(!active.has(uid)) sources.delete(uid);
  }

  function setEnabled(value) {
    enabled=Boolean(value);
    renderer.domElement.classList.toggle("creature-vision",enabled);
    container.classList.toggle("creature-vision-active",enabled);
    hud.hidden=!enabled;
    for(const entry of overlayMeshes) entry.overlay.visible=enabled;
    if(enabled && !overlayMeshes.length) rebuildSurfaceOverlay();
    if(!enabled) {
      for(const frame of targetFrames.values()) frame.remove();
      targetFrames.clear();
    }
  }

  function emitFootstep() {
    if(enabled) stepAt=performance.now();
  }

  function emitEcho() {
    if(!enabled) return false;
    echoAt=performance.now();
    return true;
  }

  function updateTargetFrames(now) {
    const width=container.clientWidth||1,height=container.clientHeight||1;
    const visible=new Set();
    camera.getWorldPosition(cameraOrigin);
    camera.getWorldDirection(forward);
    for(const source of sources.values()) {
      const age=now-echoAt;
      if(age<0||age>2500) continue;
      targetPoint.copy(source.position).add(new THREE.Vector3(0,.85,0));
      const distance=cameraOrigin.distanceTo(targetPoint);
      if(distance>38) continue;
      direction.subVectors(targetPoint,cameraOrigin).normalize();
      if(forward.dot(direction)<.58) continue;
      raycaster.set(cameraOrigin,direction);
      raycaster.far=Math.max(0,distance-.4);
      const blockers=raycaster.intersectObjects(sourceMeshes,false);
      if(blockers.length) continue;
      projected.copy(targetPoint).project(camera);
      if(projected.z< -1||projected.z>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1) continue;
      let frame=targetFrames.get(source.uid);
      if(!frame) {
        frame=document.createElement("div");
        frame.className="creature-sonar-frame";
        frame.innerHTML="<span>ÉCHO HUMAIN</span>";
        targetOverlay.appendChild(frame);
        targetFrames.set(source.uid,frame);
      }
      const strength=THREE.MathUtils.clamp(1-distance/46,.28,1);
      frame.style.left=((projected.x*.5+.5)*width)+"px";
      frame.style.top=((-projected.y*.5+.5)*height)+"px";
      frame.style.opacity=String(strength);
      visible.add(source.uid);
    }
    for(const [uid,frame] of targetFrames) if(!visible.has(uid)){frame.remove();targetFrames.delete(uid);}
  }

  function update(now) {
    if(!enabled) return;
    if(now-lastRefreshAt<(mobile?90:55)) return;
    lastRefreshAt=now;
    camera.updateMatrixWorld(true);
    camera.getWorldPosition(cameraOrigin);
    camera.getWorldDirection(forward);

    for(const entry of overlayMeshes) {
      entry.source.updateWorldMatrix(true,false);
      entry.overlay.matrix.copy(entry.source.matrixWorld);
      entry.overlay.matrixWorld.copy(entry.source.matrixWorld);
      entry.overlay.visible=enabled && isEffectivelyVisible(entry.source);
    }

    const echoAge=now-echoAt;
    const echoActive=echoAge>=0&&echoAge<2650;
    echoUniform.set(echoActive?echoAge/2650*42:0,echoActive?1-echoAge/2650*.52:0);
    const stepAge=now-stepAt;
    const stepActive=stepAge>=0&&stepAge<720;
    stepUniform.set(stepActive?stepAge*.021:0,stepActive?(1-stepAge/720)*.66:0);

    signalPositions.forEach(v=>v.set(0,0,0,0));
    signalMeta.forEach(v=>v.set(0,0,0,0));
    let index=0;
    bestSignal=null;
    for(const source of sources.values()) {
      if(index>=8) break;
      const age=now-source.pulseAt;
      if(age<0||age>1100) continue;
      direction.subVectors(source.position,cameraOrigin);
      const distance=direction.length();
      if(distance>34||distance<.01) continue;
      const facing=forward.dot(direction.normalize());
      if(facing<.12) continue;
      raycaster.set(cameraOrigin,direction);
      raycaster.far=Math.max(0,distance-.35);
      const blocked=raycaster.intersectObjects(sourceMeshes,false).length>0;
      const attenuation=blocked ? 0.28 : 1;
      const strength=(1-age/1250)*source.loudness*Math.max(0,1-distance/38)*
        THREE.MathUtils.clamp((facing-.12)/.88,0,1)*attenuation;
      if(strength<=.015) continue;
      signalPositions[index].set(source.position.x,source.position.y,source.position.z,age*(source.loudness > 0.9 ? 0.026 : 0.021));
      signalMeta[index].set(strength,age/1250,0,0);
      if(!bestSignal||strength>bestSignal.strength) bestSignal={source,distance,strength,facing};
      index++;
    }

    for(const entry of overlayMeshes) {
      const u=entry.material.uniforms;
      u.uCamera.value.copy(cameraOrigin);
      u.uEcho.value.copy(echoUniform);
      u.uStep.value.copy(stepUniform);
    }

    if(now-lastTargetAt>(mobile?140:90)) {
      updateTargetFrames(now);
      lastTargetAt=now;
    }

    if(now-lastHudAt>90) {
      lastHudAt=now;
      if(bestSignal) {
        const right=new THREE.Vector3().crossVectors(forward,direction.set(bestSignal.source.position.x-cameraOrigin.x,bestSignal.source.position.y-cameraOrigin.y,bestSignal.source.position.z-cameraOrigin.z).normalize()).y;
        const angle=Math.atan2(right,bestSignal.facing);
        const arrows=["↑","↗","→","↘","↓","↙","←","↖"];
        hudDirection.textContent="SIGNAL "+arrows[(Math.round(angle/(Math.PI/4))+8)%8];
        hudDetail.textContent=Math.round(bestSignal.distance)+" m · bruit détecté";
        hud.dataset.signal="danger";
      } else if(echoActive) {
        hudDirection.textContent="ÉCHO EN COURS";
        hudDetail.textContent="Impulsion bleue · reliefs révélés";
        hud.dataset.signal="echo";
      } else if(stepActive) {
        hudDirection.textContent="VOS PAS";
        hudDetail.textContent="Résonance locale autour de vous";
        hud.dataset.signal="echo";
      } else {
        hudDirection.textContent="SILENCE";
        hudDetail.textContent="Vision limitée · utilisez l'écho";
        hud.dataset.signal="idle";
      }
    }
  }

  function dispose() {
    for(const entry of overlayMeshes) {
      scene.remove(entry.overlay);
      entry.material.dispose();
    }
    overlayMeshes.length=0;
    hud.remove();
    targetOverlay.remove();
    targetFrames.clear();
    sources.clear();
    sourceMeshes=[];
  }

  return {setEnabled,updateSources,emitFootstep,emitEcho,update,dispose};
}
