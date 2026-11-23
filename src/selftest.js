// Patch's test of a release opens the page with ?patch-test=1, in a window nobody is at, and cannot take the mouse.
// So that its footage shows the game and not only the title, the page then plays a little of itself: it lets the
// title stand five seconds, begins a run, turns to whichever of them it can see, fires, reloads when empty, and says
// on the console what it saw happen (`pass <name>` or `fail <name>: why`, which the release's recipe lists as its
// checks: tools/patch-test-link.mjs). It cannot be hurt while it does. None of this runs for a player.
// Everything is timed by the clock: the test's window draws about fifteen frames a second.
export function selfTest({ menu, game, vm, rig, camera, world, THREE }) {
  const said = new Set();
  const pass = (name) => { if (!said.has(name)) { said.add(name); console.log(`pass ${name}`); } };
  const fail = (name, why) => { if (!said.has(name)) { said.add(name); console.log(`fail ${name}: ${why}`); } };
  const t0 = performance.now(), ray = new THREE.Raycaster(), from = new THREE.Vector3(), to = new THREE.Vector3();
  const zs = vm.zombies;
  let began = 0, seen = 0, rounds = null, lastShot = 0, title = 0;
  const timer = setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    if (!began) {
      if (menu.state === 'title') {
        title ||= t;
        if (t - title > 5) menu.begin();
      }
      if (menu.state === 'play') {
        began = t;
        rounds = vm.ammo + vm.reserve;
        pass('run-begins');
      } else if (t > 90) {
        fail('run-begins', `still at '${menu.state}' after ninety seconds`);
        clearInterval(timer);
      }
      return;
    }
    const since = t - began;
    game.safe = 1e9;
    // whichever of them is nearest and in plain sight
    camera.getWorldPosition(from);
    let best = null;
    for (const z of zs.all) {
      if (z.state === 'gone' || z.state === 'dead') continue;
      seen ||= since;
      pass('creature-comes');
      z.hips.getWorldPosition(to);
      const off = to.distanceTo(from);
      if (off > 12) continue;
      ray.set(from, to.clone().sub(from).normalize());
      ray.far = off;
      if (ray.intersectObjects(world.solid, false).length) continue;
      if (!best || off < best.off) best = { at: to.clone(), off };
    }
    if (best) {
      const d = best.at.sub(from);
      rig.yaw = Math.atan2(-d.x, -d.z);
      rig.pitch = Math.atan2(d.y + 0.15, Math.hypot(d.x, d.z));
      if (vm.ammo === 0) vm.reload();
      else if (t - lastShot > 0.3) {
        lastShot = t;
        vm.fire();
        // (the hands follow the look on a spring, so a round can go wide. Twenty seconds of that with none of them
        // down, and rounds are put straight along the line to it, as the page's own long-run check does.)
        if (seen && since - seen > 20 && game.kills === 0) {
          const dir = d.clone().normalize();
          vm.shots.fire(from.clone().addScaledVector(dir, 0.4), dir, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3());
          game.scored(vm.shots.lastBody);
        }
      }
    }
    if (rounds !== null && vm.ammo + vm.reserve < rounds) pass('shot-fired');
    if (game.kills > 0) pass('creature-down');
    if (!said.has('creature-comes') && since > 60) fail('creature-comes', 'none of them came in the first minute of a run');
    if (!said.has('shot-fired') && since > 90) fail('shot-fired', 'no round left the pistol in ninety seconds');
    if (!said.has('creature-down') && since > 120) fail('creature-down', 'none of them was put down in two minutes');
    if (said.size >= 4) clearInterval(timer);
  }, 100);
}
