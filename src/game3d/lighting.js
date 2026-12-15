import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";
import { GAME3D_CONFIG } from "./config.js";

export function createFlashlight(camera) {
  const settings = GAME3D_CONFIG.flashlight;
  const beam = new THREE.SpotLight(
    0xffe6bd,
    settings.intensity,
    settings.distance,
    settings.angle,
    0.52,
    1.25
  );
  beam.position.set(0, 0, 0);
  beam.target.position.set(0, 0, -1);
  camera.add(beam);
  camera.add(beam.target);

  const ambient = new THREE.HemisphereLight(0x536052, 0x11110f, 0.13);
  return {
    ambient,
    beam,
    setEnabled(enabled) {
      beam.visible = Boolean(enabled);
    },
    dispose() {
      camera.remove(beam);
      camera.remove(beam.target);
    }
  };
}
