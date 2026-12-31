import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";
import { GAME3D_CONFIG } from "./config.js";

const KEY_MAP = new Set([
  "KeyW", "KeyZ", "KeyA", "KeyQ", "KeyS", "KeyD",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "ShiftLeft", "ShiftRight"
]);

export function createFirstPersonControls(camera, domElement, world) {
  const keys = new Set();
  const direction = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  let yaw = Math.PI;
  let pitch = 0;
  let locked = false;
  let disposed = false;
  let creatureMode = false;
  let hidden = false;
  let disabled = false;
  let movingNow = false;
  let touchSprintEnabled = false;
  const touchState={forward:false,backward:false};
  let lookPointer=null,lastTouchX=0,lastTouchY=0;

  camera.position.copy(world.spawn);
  camera.rotation.order = "YXZ";

  const onClick = () => {
    if (!disposed && !locked) domElement.requestPointerLock?.();
  };
  const onLockChange = () => {
    locked = document.pointerLockElement === domElement;
  };
  const onMouseMove = (event) => {
    if (!locked) return;
    yaw -= event.movementX * GAME3D_CONFIG.player.mouseSensitivity;
    pitch -= event.movementY * GAME3D_CONFIG.player.mouseSensitivity;
    pitch = THREE.MathUtils.clamp(pitch, -1.35, 1.35);
  };
  const lookArea=document.querySelector("#touch-look-area");
  const onLookStart=(event)=>{if(event.pointerType==="mouse")return;lookPointer=event.pointerId;lastTouchX=event.clientX;lastTouchY=event.clientY;lookArea?.setPointerCapture?.(event.pointerId);event.preventDefault();};
  const onLookMove=(event)=>{if(lookPointer!==event.pointerId)return;const dx=event.clientX-lastTouchX,dy=event.clientY-lastTouchY;lastTouchX=event.clientX;lastTouchY=event.clientY;yaw-=dx*0.006;pitch=THREE.MathUtils.clamp(pitch-dy*0.005,-1.3,1.3);event.preventDefault();};
  const onLookEnd=(event)=>{if(lookPointer===event.pointerId)lookPointer=null;};
  lookArea?.addEventListener("pointerdown",onLookStart);
  lookArea?.addEventListener("pointermove",onLookMove);
  lookArea?.addEventListener("pointerup",onLookEnd);
  lookArea?.addEventListener("pointercancel",onLookEnd);
  const touchButtons=[...document.querySelectorAll(".touch-controls [data-dir]")];
  const touchHandlers=[];
  for(const button of touchButtons){
    const dir=button.dataset.dir;
    const set=(pressed,event)=>{event?.preventDefault();if(dir==="up")touchState.forward=pressed;if(dir==="down")touchState.backward=pressed;};
    const down=e=>set(true,e),up=e=>set(false,e);
    button.addEventListener("pointerdown",down);button.addEventListener("pointerup",up);button.addEventListener("pointercancel",up);button.addEventListener("lostpointercapture",up);
    button.addEventListener("contextmenu",e=>e.preventDefault());
    touchHandlers.push({button,down,up});
  }
  const onKeyDown = (event) => {
    if (creatureMode && event.code === "KeyA") return;
    if (KEY_MAP.has(event.code)) {
      keys.add(event.code);
      event.preventDefault();
    }
  };
  const onKeyUp = (event) => keys.delete(event.code);
  const onBlur = () => keys.clear();

  domElement.addEventListener("click", onClick);
  document.addEventListener("pointerlockchange", onLockChange);
  document.addEventListener("mousemove", onMouseMove);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  function isBlocked(x, z) {
    const radius = GAME3D_CONFIG.player.radius;
    const half = GAME3D_CONFIG.world.cellSize / 2;
    const wallBlocked=world.wallMeshes.some((wall) => Math.abs(x-wall.position.x)<half+radius && Math.abs(z-wall.position.z)<half+radius);
    const propBlocked=(world.obstacleBoxes||[]).some(box=>Math.abs(x-box.x)<box.halfX+radius&&Math.abs(z-box.z)<box.halfZ+radius);
    return wallBlocked||propBlocked||world.isExitBlocked?.(x,z)===true;
  }

  function update(delta) {
    camera.rotation.set(pitch, yaw, 0, "YXZ");
    if (hidden || disabled) { movingNow = false; return false; }
    const forwardInput = Number(keys.has("KeyW") || keys.has("KeyZ") || keys.has("ArrowUp") || touchState.forward) -
      Number(keys.has("KeyS") || keys.has("ArrowDown") || touchState.backward);
    const sideInput = Number(keys.has("KeyD")) - Number(keys.has("KeyA") || keys.has("KeyQ"));
    const turnRight = keys.has("ArrowRight");
    const turnLeft = keys.has("ArrowLeft");
    if (turnRight || turnLeft) yaw += (Number(turnRight) - Number(turnLeft)) * delta * 1.8;
    if (!forwardInput && !sideInput) { movingNow = false; return false; }

    const speed = GAME3D_CONFIG.player.moveSpeed * (creatureMode ? 1.7 : 1) *
      (keys.has("ShiftLeft") || keys.has("ShiftRight") || touchSprintEnabled ? GAME3D_CONFIG.player.sprintMultiplier : 1);
    forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    direction.copy(forward).multiplyScalar(forwardInput)
      .addScaledVector(right, sideInput).normalize().multiplyScalar(speed * delta);

    const nextX = camera.position.x + direction.x;
    const nextZ = camera.position.z + direction.z;
    if (!isBlocked(nextX, camera.position.z)) camera.position.x = nextX;
    if (!isBlocked(camera.position.x, nextZ)) camera.position.z = nextZ;
    movingNow = true;
    return true;
  }

  function getPlayerState() { return { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw, pitch, hidden, disabled, moving: movingNow, sprinting: keys.has("ShiftLeft") || keys.has("ShiftRight") || touchSprintEnabled }; }
  function setPosition(p){camera.position.set(p.x,p.y,p.z);yaw=Number.isFinite(p.yaw)?p.yaw:Math.PI;pitch=0;}
  function setDisabled(enabled){disabled=Boolean(enabled);if(disabled){keys.clear();touchSprintEnabled=false;for(const key of Object.keys(touchState))touchState[key]=false;movingNow=false;}}
  function setSprintEnabled(enabled){touchSprintEnabled=Boolean(enabled);}

  function setHidden(enabled) {
    hidden=Boolean(enabled);
    camera.position.y=hidden?0.72:(creatureMode?1.92:GAME3D_CONFIG.player.eyeHeight);
  }
  function setCreatureMode(enabled) {
    creatureMode=Boolean(enabled);
    camera.position.y=creatureMode?1.92:GAME3D_CONFIG.player.eyeHeight;
    camera.fov=creatureMode?88:76;
    camera.updateProjectionMatrix();
  }

  function dispose() {
    disposed = true;
    document.exitPointerLock?.();
    domElement.removeEventListener("click", onClick);
    document.removeEventListener("pointerlockchange", onLockChange);
    document.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    lookArea?.removeEventListener("pointerdown",onLookStart);
    lookArea?.removeEventListener("pointermove",onLookMove);
    lookArea?.removeEventListener("pointerup",onLookEnd);
    lookArea?.removeEventListener("pointercancel",onLookEnd);
    for(const h of touchHandlers){h.button.removeEventListener("pointerdown",h.down);h.button.removeEventListener("pointerup",h.up);h.button.removeEventListener("pointercancel",h.up);h.button.removeEventListener("lostpointercapture",h.up);}
  }

  return { update, dispose, getPlayerState, setPosition, setCreatureMode, setHidden, setDisabled, setSprintEnabled, get locked() { return locked; } };
}
