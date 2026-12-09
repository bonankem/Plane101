import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

export async function loadCustomGlbModel(objectUrl: string, targetSpan = 12.2): Promise<THREE.Group> {
  const gltf = await loader.loadAsync(objectUrl);
  const loadedRoot = gltf.scene || gltf.scenes[0];
  if (!loadedRoot) {
    throw new Error('The uploaded GLB/GLTF file does not contain a valid 3D scene.');
  }

  // Compute bounding box to normalize scale and center at aircraft origin
  loadedRoot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(loadedRoot);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxSpan = Math.max(size.x, size.y, size.z, 0.001);
  const scaleFactor = targetSpan / maxSpan;

  loadedRoot.position.sub(center);

  const normalizedWrapper = new THREE.Group();
  normalizedWrapper.add(loadedRoot);
  normalizedWrapper.scale.setScalar(scaleFactor);

  // Re-evaluate vertical offset so belly rests properly on gear height
  normalizedWrapper.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(normalizedWrapper);
  const bottomOffset = scaledBox.min.y;
  normalizedWrapper.position.y -= bottomOffset + 0.9;

  normalizedWrapper.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Tame mirror-like PBR values so imported planes don't glare under the bright environment map
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std.isMeshStandardMaterial) continue;
        std.roughness = Math.max(std.roughness, 0.5);
        std.metalness = Math.min(std.metalness, 0.55);
        std.envMapIntensity = 0.5;
        const phys = m as THREE.MeshPhysicalMaterial;
        if (phys.isMeshPhysicalMaterial) phys.clearcoat = Math.min(phys.clearcoat, 0.2);
      }
    }
  });

  const orientationPivot = new THREE.Group();
  orientationPivot.add(normalizedWrapper);
  return orientationPivot;
}

export function disposeObject3D(group: THREE.Object3D): void {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else if (mesh.material) {
        mesh.material.dispose();
      }
    }
  });
}
