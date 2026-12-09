import * as THREE from 'three';
import { AircraftId } from '../types/flight';
import { BuiltAircraftRig } from './aircraftModels';
import { loadCustomGlbModel } from './customGlbLoader';

interface ModelEntry {
  url: string;
  yawDeg?: number;
  span?: number;
  credit?: string;
  /** Z position of the afterburner glow, for jets (default keeps the procedural one) */
  afterburnerZ?: number;
}

/**
 * Reads /models/manifest.json and swaps in any listed GLB for the matching
 * aircraft's exterior. Missing manifest, missing file or parse errors silently
 * keep the procedural model. Returns the credit lines of models that loaded.
 */
export async function applyModelRegistry(
  rigs: Partial<Record<AircraftId, BuiltAircraftRig>>,
  isDisposed: () => boolean,
): Promise<string[]> {
  const credits: string[] = [];
  let models: Record<string, ModelEntry> = {};
  try {
    const res = await fetch('/models/manifest.json', { cache: 'no-cache' });
    if (!res.ok) return credits;
    const json = await res.json();
    models = json?.models ?? {};
  } catch {
    return credits;
  }

  for (const [id, entry] of Object.entries(models)) {
    const rig = rigs[id as AircraftId];
    if (!rig || id === 'custom' || !entry?.url) continue;
    try {
      const group = await loadCustomGlbModel(entry.url, entry.span ?? 12.2);
      if (isDisposed()) return credits;
      group.rotation.y = THREE.MathUtils.degToRad(entry.yawDeg ?? 0);
      // Detach (not just hide): the viewport re-toggles visibility of tracked meshes every frame.
      for (const child of [...rig.exteriorGroup.children]) {
        if (child !== rig.afterburnerCone) rig.exteriorGroup.remove(child);
      }
      if (rig.afterburnerCone && entry.afterburnerZ !== undefined) rig.afterburnerCone.position.z = entry.afterburnerZ;
      rig.exteriorGroup.add(group);
      rig.cockpitHiddenMeshes.push(group);
      rig.glbOverride = true;
      if (entry.credit) credits.push(entry.credit);
    } catch (err) {
      console.warn(`[models] Could not load ${entry.url} for ${id}; keeping procedural model.`, err);
    }
  }
  return credits;
}
