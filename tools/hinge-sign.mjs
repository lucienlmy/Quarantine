// Which way the physics library counts a hinge's angle: a weight hinged to a fixed one about +x, limited to between 0
// and half a radian, is spun each way in turn. The way it is let turn is the way the library counts as positive.
//   node tools/hinge-sign.mjs
import RAPIER from '@dimforge/rapier3d-compat';

await RAPIER.init();
for (const spin of [4, -4]) {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const a = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setAngvel({ x: spin, y: 0, z: 0 }));
  world.createCollider(RAPIER.ColliderDesc.ball(0.1).setMass(1), b);
  const j = world.createImpulseJoint(RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), a, b, true);
  j.setLimits(0, 0.5);
  for (let i = 0; i < 120; i++) { b.setAngvel({ x: spin, y: 0, z: 0 }, true); world.step(); }
  const r = b.rotation();
  console.log(`spun ${spin > 0 ? 'the right-hand way about +x' : 'the other way'}: it ends turned ${(2 * Math.atan2(r.x, r.w)).toFixed(2)} rad about +x`);
}
