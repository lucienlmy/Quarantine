// What the place is like round a spot, as a sound made there would find it: felt for with rays, at the moment it is
// asked. A gunshot is shaped by it (audio.js): how shut in it is, how much room there is for a tail, which walls
// answer first and from which side, and how far off the far end is.
//
// Twelve rays go out level, every thirty degrees; four go up at a slant; one straight up. From them:
//   near   the six nearest things a level ray met: how far (m) and on which side of the camera (-1 left, 1 right)
//   far    the furthest a level ray went, and on which side: the end of the corridor, when you stand in it
//   mean   how far the level rays went on average (none counted further than 14 m)
//   up     how high the ceiling is over the spot
//   open   the share of all the rays that met nothing in 25 m: a window, the sky
import * as THREE from 'three';

export function createSpace(solid) {
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const LEVEL = Array.from({ length: 12 }, (_, i) => new THREE.Vector3(Math.sin((i * Math.PI) / 6), 0, Math.cos((i * Math.PI) / 6)));
  const SLANT = Array.from({ length: 4 }, (_, i) => new THREE.Vector3(Math.sin((i + 0.5) * (Math.PI / 2)) * 0.82, 0.57, Math.cos((i + 0.5) * (Math.PI / 2)) * 0.82));
  const UP = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3();
  const reach = (origin, dir) => {
    ray.set(origin, dir);
    ray.far = 25;
    const h = ray.intersectObjects(solid, false)[0];
    return h ? h.distance : Infinity;
  };
  /** The place round the camera. */
  const measure = (camera) => {
    const origin = camera.position;
    right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
    const level = LEVEL.map((dir) => ({ d: reach(origin, dir), side: dir.dot(right) }));
    const slant = SLANT.map((dir) => reach(origin, dir));
    const up = reach(origin, UP);
    const met = level.filter((r) => r.d < Infinity);
    const near = [...met].sort((a, b) => a.d - b.d).slice(0, 6);
    const far = met.reduce((best, r) => (r.d > best.d ? r : best), { d: 0, side: 0 });
    const all = [...level.map((r) => r.d), ...slant, up];
    return {
      near,
      far,
      mean: level.reduce((sum, r) => sum + Math.min(r.d, 14), 0) / level.length,
      up: Math.min(up, 12),
      open: all.filter((d) => d === Infinity).length / all.length,
    };
  };
  return { measure };
}
