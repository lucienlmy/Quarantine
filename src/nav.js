// Where a creature can put its feet, and how it gets from one place to another without ever leaving that.
//
// The map is made at load from the place itself, not drawn by hand: every triangle of the building, of its fittings
// and of the scanned things standing in it (chair, mattress, piles, radiators, pallets on end, the stairs) that has
// any part between shin height and head height marks the floor under it as taken. What is left, shrunk by the width
// of a body and reached from where you start, is where a creature may be. Anything put in the place later is in the
// map the next time the page loads, with nothing to remember to do.
//
// Three things come of it:
//   route(a, b)   the way from a to b over open floor: a few corners, each as far along as can be gone to in a straight line
//   step(pos, dx, dz)  moves pos by (dx, dz) only as far as open floor allows, sliding along what it meets
//   room(x, z)    how far (m) the nearest thing is from that spot
// It is the ground floor only: stairs and what is up them are not floor to a creature yet.
//
// The same thing made without the building itself (`leave`: its walls and stairs) is a map of only what stands in
// it, and that is what holds you off the furniture: main.js makes one and rig.js keeps your feet to it.
import * as THREE from 'three';

export function createNav({ roots, solid = [], bounds = solid, leave = [], floor = [], start, cell = 0.1, low = 0.3, high = 1.85, body = 0.3, least = 0.18 }) {
  // ---- how big the map is: the building's own extent ----
  const box = new THREE.Box3();
  for (const o of bounds) box.expandByObject(o);
  const x0 = box.min.x - 0.5, z0 = box.min.z - 0.5;
  const W = Math.ceil((box.max.x + 0.5 - x0) / cell), H = Math.ceil((box.max.z + 0.5 - z0) / cell);
  const hit = new Uint8Array(W * H);
  const ix = (x) => Math.floor((x - x0) / cell), iz = (z) => Math.floor((z - z0) / cell);
  const inside = (i, j) => i >= 0 && j >= 0 && i < W && j < H;
  const mark = (x, z) => { const i = ix(x), j = iz(z); if (inside(i, j)) hit[j * W + i] = 1; };

  // ---- what stands on it ----
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Matrix4(), bb = new THREE.Box3();
  const fine = cell * 0.6;
  let meshes = 0, triangles = 0;
  /** Every triangle of a mesh, in the world, with points over the whole of it close enough that no square under it is missed. */
  const over = (geometry, matrix, wanted, point) => {
    const pos = geometry.attributes.position, index = geometry.index;
    const n = index ? index.count : pos.count;
    for (let t = 0; t < n; t += 3) {
      a.fromBufferAttribute(pos, index ? index.getX(t) : t).applyMatrix4(matrix);
      b.fromBufferAttribute(pos, index ? index.getX(t + 1) : t + 1).applyMatrix4(matrix);
      c.fromBufferAttribute(pos, index ? index.getX(t + 2) : t + 2).applyMatrix4(matrix);
      if (!wanted(Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y))) continue;
      const steps = Math.min(600, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / fine)));
      for (let i = 0; i <= steps; i++) {
        for (let j = 0; j <= steps - i; j++) {
          const u = i / steps, v = j / steps;
          point(a.x + (b.x - a.x) * u + (c.x - a.x) * v, a.y + (b.y - a.y) * u + (c.y - a.y) * v, a.z + (b.z - a.z) * u + (c.z - a.z) * v);
        }
      }
    }
  };
  // How high the floor is under each square: the ground, the treads of the stairs, the half landing. A thing is
  // measured from the floor it rests on, or the rubble lying on a stair would count as something standing waist high.
  const ground = new Float32Array(W * H);
  const isFloor = new Set(floor);
  const side1 = new THREE.Vector3(), side2 = new THREE.Vector3();
  for (const o of floor) {
    o.updateMatrixWorld(true);
    over(o.geometry, o.matrixWorld, (lo) => {
      if (lo > high) return false;
      side1.subVectors(b, a); side2.subVectors(c, a); side1.cross(side2);
      return Math.abs(side1.y) > 0.7 * side1.length(); // (what can be stood on: near enough level)
    }, (x, y, z) => {
      const i = ix(x), j = iz(z);
      if (y <= high && inside(i, j) && y > ground[j * W + i]) ground[j * W + i] = y;
    });
  }
  const floorAt = (x, z) => {
    // (the highest floor of that square and the ones round it: a thing at the lip of a step belongs to the step)
    const ci = ix(x), cj = iz(z);
    let g = 0;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) if (inside(i, j) && ground[j * W + i] > g) g = ground[j * W + i];
    return g;
  };
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      if (leave.includes(o)) return;
      if (!o.visible && !solid.includes(o)) return; // (unseen things count only if they are there to be walked into: the fences)
      if (o.layers.mask === 2) return; // (paint, stains and dust on a surface are not things)
      if (/facade|^out_/.test(o.name)) return;
      if (/^(door_|bar_|guides_)/.test(o.name)) return;
      if (/^(cables|lamp_)/.test(o.name)) return; // (a cable hanging from the ceiling stops nobody) // (doors: shut, each is a gate below; open, it is out of the way)
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      // (the building itself is taken as it stands, from the ground: its stairs are not floor to a creature. Everything
      // else is measured from the floor under it.)
      const own = isFloor.has(o);
      const each = (matrix) => {
        bb.copy(o.geometry.boundingBox).applyMatrix4(matrix);
        if (bb.max.y < low || bb.min.y > high * (own ? 1 : 2)) return;
        meshes++;
        over(o.geometry, matrix, (lo, hi) => { if (hi < low || lo > high * (own ? 1 : 2)) return false; triangles++; return true; }, (x, y, z) => {
          const h = own ? y : y - floorAt(x, z);
          if (h >= low && h <= high) mark(x, z);
        });
      };
      if (o.isInstancedMesh) for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m); each(m.premultiply(o.matrixWorld)); }
      else each(o.matrixWorld);
    });
  }

  // ---- doors: a doorway that is shut is a thing standing in it, until it is opened ----
  // (shut(name, [x from, x to, z from, z to]) shuts one, shut(name, null) opens it; the map is worked out again.)
  const gates = new Map();
  const far = new Float32Array(W * H);
  const open = new Uint8Array(W * H);
  const D1 = cell, D2 = cell * Math.SQRT2;
  const relax = (k, i, j, di, dj, d) => { if (inside(i + di, j + dj)) { const v = far[(j + dj) * W + i + di] + d; if (v < far[k]) far[k] = v; } };
  let openCount = 0;
  const settle = () => {
  // ---- how far each square of floor is from the nearest thing (two sweeps, straight and diagonal steps) ----
  far.fill(1e9);
  open.fill(0);
  for (let k = 0; k < W * H; k++) if (hit[k]) far[k] = 0;
  for (const g of gates.values()) for (let j = iz(g[2]); j <= iz(g[3]); j++) for (let i = ix(g[0]); i <= ix(g[1]); i++) if (inside(i, j)) far[j * W + i] = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; relax(k, i, j, -1, 0, D1); relax(k, i, j, 0, -1, D1); relax(k, i, j, -1, -1, D2); relax(k, i, j, 1, -1, D2); }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const k = j * W + i; relax(k, i, j, 1, 0, D1); relax(k, i, j, 0, 1, D1); relax(k, i, j, 1, 1, D2); relax(k, i, j, -1, 1, D2); }

  // ---- the floor a body can stand on, that can be reached from where you start ----
  const flood = (i, j) => {
    const todo = [j * W + i];
    open[j * W + i] = 1;
    while (todo.length) {
      const k = todo.pop(), ki = k % W, kj = (k - ki) / W;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = ki + di, nj = kj + dj, nk = nj * W + ni;
        if (inside(ni, nj) && !open[nk] && far[nk] >= body) { open[nk] = 1; todo.push(nk); }
      }
    }
  };
  {
    // (from the square nearest the start that has room for a body)
    let best = -1, bestD = 1e9;
    const si = ix(start[0]), sj = iz(start[1]);
    for (let j = Math.max(0, sj - 15); j < Math.min(H, sj + 15); j++) for (let i = Math.max(0, si - 15); i < Math.min(W, si + 15); i++) {
      const d = Math.hypot(i - si, j - sj);
      if (far[j * W + i] >= body && d < bestD) { bestD = d; best = j * W + i; }
    }
    if (best >= 0) flood(best % W, Math.floor(best / W));
  }
  openCount = 0;
  for (let k = 0; k < W * H; k++) openCount += open[k];
  };
  settle();
  const shut = (name, rect) => {
    // (one by name, or many at once as { name: rect or null }: the map is worked out again once)
    for (const [n, r] of typeof name === 'string' ? [[name, rect]] : Object.entries(name)) {
      if (r) gates.set(n, r);
      else gates.delete(n);
    }
    settle();
  };
  const isOpen = (x, z) => { const i = ix(x), j = iz(z); return inside(i, j) && open[j * W + i] === 1; };
  /** How far the nearest thing is from a spot (m): read between the squares, so that it changes smoothly as the spot moves. */
  const room = (x, z) => {
    const fx = (x - x0) / cell - 0.5, fz = (z - z0) / cell - 0.5;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return 0;
    const k = j * W + i;
    return (far[k] * (1 - u) + far[k + 1] * u) * (1 - v) + (far[k + W] * (1 - u) + far[k + W + 1] * u) * v;
  };
  /** The open floor nearest a spot (the spot itself if it is open floor), or null if there is none within 3 m. */
  const nearest = (x, z) => {
    if (isOpen(x, z)) return [x, z];
    const ci = ix(x), cj = iz(z);
    let best = null, bestD = 1e9;
    for (let r = 1; r <= 30 && !best; r++) {
      for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !inside(i, j) || !open[j * W + i]) continue;
        const d = Math.hypot(i - ci, j - cj);
        if (d < bestD) { bestD = d; best = [x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell]; }
      }
    }
    return best;
  };
  /** Can a body go straight from one spot to the other over open floor? */
  const straight = (ax, az, bx, bz) => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * 0.5)));
    for (let k = 0; k <= n; k++) if (!isOpen(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    return true;
  };

  // ---- the way from one place to another ----
  // (the cost of the way to each square is kept exactly: kept roughly, as it was at first, a way that cost the same as
  // one already found looked a hair cheaper than what had been written down, so squares already settled were opened
  // again and again. Over open floor, where there are thousands of equal ways, a search for one way took seconds: 25
  // of them into the first side room, with a wave after you.)
  const cost = new Float64Array(W * H), came = new Int32Array(W * H), seen = new Uint32Array(W * H);
  let stamp = 0;
  const NEAR = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  /**
   * From (ax, az) to (bx, bz): a list of [x, z] to go to in turn, the last of them the open floor nearest b. It keeps
   * a little off walls and furniture where it has the choice. Empty if it is already there, or cannot be got to.
   * `margin`: how much further off things than a body's width it would rather be (m). `pull`: false gives the whole
   * way a quarter of a metre at a time, down the middle of each passage, in place of only its corners: for something
   * long, which cannot cut a corner as closely as a body on its feet can.
   */
  const route = (ax, az, bx, bz, { margin = 0.35, pull = true } = {}) => {
    const from = nearest(ax, az), to = nearest(bx, bz);
    if (!from || !to) return [];
    const si = ix(from[0]), sj = iz(from[1]), gi = ix(to[0]), gj = iz(to[1]);
    const goal = gj * W + gi, first = sj * W + si;
    if (goal === first) return [];
    stamp++;
    const heap = [[0, first, 0]];
    cost[first] = 0; came[first] = -1; seen[first] = stamp;
    const push = (f, k, g) => { heap.push([f, k, g]); let n = heap.length - 1; while (n > 0) { const p = (n - 1) >> 1; if (heap[p][0] <= heap[n][0]) break; [heap[p], heap[n]] = [heap[n], heap[p]]; n = p; } };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let n = 0; ;) {
          const l = n * 2 + 1, r = l + 1; let s = n;
          if (l < heap.length && heap[l][0] < heap[s][0]) s = l;
          if (r < heap.length && heap[r][0] < heap[s][0]) s = r;
          if (s === n) break;
          [heap[s], heap[n]] = [heap[n], heap[s]]; n = s;
        }
      }
      return top;
    };
    let found = false;
    while (heap.length) {
      const [, k, reached] = pop();
      if (k === goal) { found = true; break; }
      if (reached > cost[k] + 1e-9) continue; // (a cheaper way to this square was found after this one was put by: it is stale)
      const ki = k % W, kj = (k - ki) / W;
      for (const [di, dj, len] of NEAR) {
        const ni = ki + di, nj = kj + dj, nk = nj * W + ni;
        if (!inside(ni, nj) || !open[nk]) continue;
        if (di && dj && (!open[kj * W + ni] || !open[nj * W + ki])) continue; // (no squeezing past a corner)
        // (floor close to something costs more: it goes down the middle of a passage, not along its wall)
        const g = cost[k] + len * (1 + Math.max(0, (body + margin - far[nk]) / margin) * 1.5);
        if (seen[nk] === stamp && g >= cost[nk] - 1e-9) continue;
        cost[nk] = g; came[nk] = k; seen[nk] = stamp;
        const hx = Math.abs(ni - gi), hz = Math.abs(nj - gj);
        push(g + Math.max(hx, hz) + (Math.SQRT2 - 1) * Math.min(hx, hz), nk, g);
      }
    }
    if (!found) return [];
    const cells = [];
    for (let k = goal; k !== -1; k = came[k]) cells.push([x0 + ((k % W) + 0.5) * cell, z0 + (Math.floor(k / W) + 0.5) * cell]);
    cells.reverse();
    cells[0] = from;
    if (!pull) return cells.filter((c, i) => i > 0 && (i % 2 === 0 || i === cells.length - 1));
    // only the corners are kept: from each, the furthest place that can be gone to in a straight line
    const out = [];
    for (let at = 0; at < cells.length - 1;) {
      let next = at + 1;
      for (let k = cells.length - 1; k > at + 1; k--) if (straight(cells[at][0], cells[at][1], cells[k][0], cells[k][1])) { next = k; break; }
      out.push(cells[next]);
      at = next;
    }
    return out;
  };

  /**
   * Moves `pos` (x and z) by (dx, dz), as far as there is floor for it: all of it if the way is clear, else along
   * whichever of the two directions is. `least` is the nearest it may ever come to a thing. Returns false if it could
   * not move at all. (A figure that is somehow where it should not be is always let move toward more room.)
   */
  const step = (pos, dx, dz, keep = least) => {
    const [mx, mz] = hold(pos.x, pos.z, dx, dz, keep);
    pos.x += mx; pos.z += mz;
    return mx !== 0 || mz !== 0;
  };
  /**
   * How much of a step (dx, dz) from (x, z) can be taken by something that keeps `keep` metres from every thing: all
   * of it; or, where it runs into something, the part of it that goes along that thing's edge; or nothing.
   */
  const hold = (x, z, dx, dz, keep = least) => {
    const was = room(x, z);
    const ok = (ax, az) => { const r = room(ax, az); return r >= keep || r > was; };
    if (ok(x + dx, z + dz)) return [dx, dz];
    // (which way the thing lies is the way the room falls off fastest: that part of the step is taken out)
    const gx = room(x + cell, z) - room(x - cell, z), gz = room(x, z + cell) - room(x, z - cell);
    const g = Math.hypot(gx, gz);
    if (g > 1e-6) {
      const into = (dx * gx + dz * gz) / g;
      if (into < 0) {
        const sx = dx - (gx / g) * into, sz = dz - (gz / g) * into;
        if (ok(x + sx, z + sz)) return [sx, sz];
      }
    }
    if (Math.abs(dx) > 1e-6 && ok(x + dx, z)) return [dx, 0];
    if (Math.abs(dz) > 1e-6 && ok(x, z + dz)) return [0, dz];
    return [0, 0];
  };

  /** A picture of the map (for checking it): black is taken, grey too close for a body, white open floor. */
  const picture = (marks = [], scale = 4) => {
    const cv = document.createElement('canvas');
    cv.width = W * scale; cv.height = H * scale;
    const g = cv.getContext('2d');
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i;
      g.fillStyle = hit[k] ? '#000' : open[k] ? '#f2f2f2' : far[k] >= body ? '#b9c7d9' : '#777';
      g.fillRect(i * scale, j * scale, scale, scale);
    }
    for (const { points, colour = '#e02020', width = 2 } of marks) {
      g.strokeStyle = colour; g.fillStyle = colour; g.lineWidth = width;
      g.beginPath();
      points.forEach(([x, z], n) => { const px = ((x - x0) / cell) * scale, pz = ((z - z0) / cell) * scale; if (n) g.lineTo(px, pz); else g.moveTo(px, pz); });
      g.stroke();
    }
    return cv.toDataURL('image/png');
  };
  return { route, step, hold, room, nearest, straight, isOpen, picture, shut, cell, body, least, info: { W, H, x0, z0, meshes, triangles, get open() { return +(openCount * cell * cell).toFixed(1); } } };
}
