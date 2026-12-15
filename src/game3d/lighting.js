import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";
import { GAME3D_CONFIG } from "./config.js";

export function createFlashlight(camera) {
  const settings = GAME3D_CONFIG.flashlight;
  const beam = new THREE.SpotLight(
    0xffe6bd,
    settings.intensity * 1.25,
    settings.distance,
    settings.angle,
    0.52,
    1.25
  );
  beam.position.set(0, 0, 0);
  beam.target.position.set(0, 0, -1);
  camera.add(beam);
  camera.add(beam.target);

  const ambient = new THREE.HemisphereLight(0x91a18e, 0x252a25, 0.62);
  const fill = new THREE.PointLight(0xdce8d5, 14, 24, 2);
  fill.position.set(0, -0.08, 0);
  camera.add(fill);
  return {
    ambient,
    beam,
    setEnabled(enabled) {
      beam.visible = Boolean(enabled);
      fill.visible = Boolean(enabled);
    },
    dispose() {
      camera.remove(beam);
      camera.remove(beam.target);
      camera.remove(fill);
      fill.dispose?.();
    }
  };
}
