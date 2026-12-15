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
  const onKeyDown = (event) => {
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
    return world.wallMeshes.some((wall) =>
      Math.abs(x - wall.position.x) < half + radius &&
      Math.abs(z - wall.position.z) < half + radius
    );
  }

  function update(delta) {
    camera.rotation.set(pitch, yaw, 0, "YXZ");
    const forwardInput = Number(keys.has("KeyW") || keys.has("KeyZ") || keys.has("ArrowUp")) -
      Number(keys.has("KeyS") || keys.has("ArrowDown"));
    const sideInput = Number(keys.has("KeyD")) - Number(keys.has("KeyA") || keys.has("KeyQ"));
    const turnRight = keys.has("ArrowRight");
    const turnLeft = keys.has("ArrowLeft");
    if (turnRight || turnLeft) yaw += (Number(turnRight) - Number(turnLeft)) * delta * 1.8;
    if (!forwardInput && !sideInput) return false;

    const speed = GAME3D_CONFIG.player.moveSpeed * (creatureMode ? 1.7 : 1) *
      (keys.has("ShiftLeft") || keys.has("ShiftRight") ? GAME3D_CONFIG.player.sprintMultiplier : 1);
    forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    direction.copy(forward).multiplyScalar(forwardInput)
      .addScaledVector(right, sideInput).normalize().multiplyScalar(speed * delta);

    const nextX = camera.position.x + direction.x;
    const nextZ = camera.position.z + direction.z;
    if (!isBlocked(nextX, camera.position.z)) camera.position.x = nextX;
    if (!isBlocked(camera.position.x, nextZ)) camera.position.z = nextZ;
    return true;
  }

  function getPlayerState() { return { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw, pitch }; }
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
  }

  return { update, dispose, getPlayerState, setCreatureMode, get locked() { return locked; } };
}
