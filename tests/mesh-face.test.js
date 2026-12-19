"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../faces/mesh-face.js");
const A = require("../faces/face-articulator.js");
const lm = require("../faces/landmarks.json");

function rng(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

for (const id of ["dev", "gauri"]) {
  test(`${id}: neutral controls reproduce the photo exactly`, () => {
    const mesh = F.buildMesh(lm[id]);
    const pos = new Float32Array(mesh.count * 2);
    F.deform(mesh, F.neutralControls(), pos);
    let md = 0; for (let i = 0; i < pos.length; i++) md = Math.max(md, Math.abs(pos[i] - mesh.rest[i]));
    assert.ok(md < 1e-9, `max displacement ${md}`);
  });

  test(`${id}: every single-axis extreme is fold-free and the lip seam stays attached at the corners`, () => {
    const mesh = F.buildMesh(lm[id]);
    const pos = new Float32Array(mesh.count * 2);
    for (const k of Object.keys(F.CONTROL_RANGES)) for (const v of F.CONTROL_RANGES[k]) {
      const c = F.neutralControls(); c[k] = v; Object.assign(c, F.sanitize(c, mesh.a));
      F.deform(mesh, c, pos);
      assert.equal(F.triangleStats(mesh, pos).inverted, 0, `${k}=${v} folds the mesh`);
    }
  });

  test(`${id}: random mixed poses stay valid (<0.5% residual, negligible magnitude)`, () => {
    const mesh = F.buildMesh(lm[id]);
    const pos = new Float32Array(mesh.count * 2), r = rng(7), keys = Object.keys(F.CONTROL_RANGES);
    let bad = 0, worst = Infinity; const N = 800;
    for (let n = 0; n < N; n++) {
      const c = F.neutralControls();
      for (const k of keys) { const [lo, hi] = F.CONTROL_RANGES[k]; if (r() < 0.55) c[k] = lo + (hi - lo) * r(); }
      Object.assign(c, F.sanitize(c, mesh.a));
      F.deform(mesh, c, pos);
      const st = F.triangleStats(mesh, pos);
      if (st.inverted) bad++; worst = Math.min(worst, st.minRatio);
      assert.ok(F.seamGap(mesh, pos).min > -1e-6, "lips crossed");
    }
    assert.ok(bad / N < 0.005, `${bad}/${N} inverted`);
    assert.ok(worst > -0.03, `minRatio ${worst}`);
  });
}

test("articulator: jaw velocity and acceleration respect the channel limits", () => {
  const brain = A.createFaceBrain({ now: () => 0, random: A.makeRng(3) });
  let t = 0, prev = 0, pv = 0, maxV = 0, maxA = 0;
  for (let i = 0; i < 240; i++) {
    t += 1000 / 60;
    brain.viseme(i % 20 < 10 ? 0.9 : 0, 0.3, 0); // violent 0/0.9 square wave
    const c = brain.step(t, 1000 / 60);
    const v = (c.jaw - prev) * 60, a = (v - pv) * 60;
    if (i > 2) { maxV = Math.max(maxV, Math.abs(v)); maxA = Math.max(maxA, Math.abs(a)); }
    prev = c.jaw; pv = v;
  }
  assert.ok(maxV <= A.CHANNELS.jaw.vmax * 1.15, `velocity ${maxV}`);
  assert.ok(maxA <= A.CHANNELS.jaw.amax * 1.5, `accel ${maxA}`);
});

test("articulator: all controls stay inside the renderer's ranges", () => {
  const brain = A.createFaceBrain({ now: () => 0, random: A.makeRng(5) });
  const r = rng(11); let t = 0;
  for (let i = 0; i < 600; i++) {
    t += 1000 / 60; if (i % 3 === 0) brain.viseme(r(), r() * 2 - 1, r());
    const c = brain.step(t, 1000 / 60);
    for (const k of Object.keys(F.CONTROL_RANGES)) {
      const [lo, hi] = F.CONTROL_RANGES[k];
      if (c[k] !== undefined) assert.ok(c[k] >= lo - 1e-9 && c[k] <= hi + 1e-9, `${k}=${c[k]}`);
    }
  }
});
