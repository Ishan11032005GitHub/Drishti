/* Anatomical face mesh for the talking portraits.
 *
 * The original photograph is the only texture. A triangle mesh covers the whole image; every vertex keeps its
 * original texture coordinate and only its POSITION is displaced by a smooth, compactly supported field built from
 * a few facial "muscle" components (jaw rotation, upper/lower lip, lip corners, cheeks, nasolabial skin, chin,
 * eyelids, brows, head pose). Because the field is zero outside the face region and C1-continuous inside it,
 * there is no seam between animated and static skin, no regenerated pixels, and lighting/texture stay intact.
 *
 * The lips are the only place the surface is cut: a duplicate row of vertices along the closed lip line lets the
 * upper and lower lip separate. The cut tapers to zero width at the mouth corners, so the corners stay attached
 * to the surrounding cheek tissue. The gap between the two lip copies is filled by a "ribbon" (mouth interior).
 *
 * Pure functions only, so tests can verify mesh validity (no inverted triangles, no negative lip gap) in Node. */
(function (root) {
  "use strict";
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : 0));
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const bump = r2 => (r2 >= 1 ? 0 : (1 - r2) * (1 - r2)); // C1, compact support

  /* Every control is dimensionless; the controller (face-articulator.js) keeps them inside these ranges. */
  const CONTROL_RANGES = {
    jaw: [0, 1], upRaise: [0, 1], lowDown: [0, 1], spread: [0, 1], round: [0, 1], press: [0, 1], tuck: [0, 1],
    smile: [0, 1], asym: [-1, 1], cheek: [0, 1], nasolabial: [0, 1], chin: [0, 1],
    blink: [0, 1], squint: [0, 1], brow: [-1, 1], browInner: [-1, 1], gazeX: [-1, 1], gazeY: [-1, 1],
    headRot: [-0.08, 0.08], headX: [-0.026, 0.026], headY: [-0.026, 0.026], headScale: [-0.02, 0.02]
  };
  function neutralControls() { const c = {}; for (const k in CONTROL_RANGES) c[k] = 0; return c; }

  /* Landmark-derived anatomy, all in normalized image coordinates (y grows downward). */
  function anatomy(lm) {
    const m = lm.mouth, e = lm.eyes;
    const a = {
      cx: m.cx, ly: m.lipY, W: m.halfW, up: m.upper, lo: m.lower, chin: m.chin, jw: m.jawHalfW,
      eyes: e.map(x => ({ cx: x.cx, cy: x.cy, hw: x.hw, top: x.top, bottom: x.bottom }))
    };
    a.lipH = Math.max(0.02, a.lo - a.up);
    a.eyeY = (e[0].cy + e[1].cy) / 2;
    a.noseY = a.ly - 0.34 * (a.ly - a.eyeY);              // base of the nose
    a.Jmax = 1.75 * a.lipH;                                  // chin travel at full jaw opening
    // the jaw's pull fades out over the neck slowly enough that skin never compresses more than ~60%
    a.chinEnd = a.chin + Math.max(0.55 * (a.chin - a.ly), 2.4 * a.Jmax);
    a.Umax = 0.62 * a.lipH; a.Lmax = 0.6 * a.lipH; a.Tmax = 0.55 * a.lipH;
    // the cheek-raise blob sits between the lower eyelid (plus its blink influence) and the mouth corner
    const eyeLow = Math.max(a.eyes[0].bottom, a.eyes[1].bottom) + 1.3 * Math.max(0.012, a.eyes[0].bottom - a.eyes[0].top);
    const cheekLow = a.ly - 0.5 * a.lipH;
    a.cheekY = (eyeLow + cheekLow) / 2; a.cheekR = Math.max(0.03, (cheekLow - eyeLow) / 2);
    a.headCy = a.eyeY + 0.04; a.headRx = Math.max(0.3, a.jw * 2.3); a.headRy = (a.chin - a.eyeY) * 1.35;
    a.pivotY = a.chin + 0.45 * (a.chin - a.ly);
    return a;
  }

  /* span profile: 1 at the centre of the mouth, 0 at the corners (elliptical lens when the mouth opens) */
  const SPAN_POW = 0.7;
  function spanProfile(r) { return r >= 1 ? 0 : Math.pow(1 - r * r, SPAN_POW); }

  /* Displacement of one rest position. side: 0 = ordinary vertex, 1 = upper-lip copy of a seam vertex,
   * 2 = lower-lip copy. Writes (dx, dy) into out. */
  function displace(a, c, x, y, side, out) {
    const cx = a.cx, ly = a.ly, W = a.W, lipH = a.lipH;
    const u = x - cx, v = y - ly, au = Math.abs(u), r = au / W, sg = u < 0 ? -1 : 1;
    const upper = side === 1 || (side === 0 && v < 0);
    let dx = 0, dy = 0;
    const mS = spanProfile(r);

    // ---- jaw: the lower face rotates down; the cheeks beside the corners are dragged about half as far ----
    if (c.jaw > 0 || c.press > 0) {
      const hs = bump((u / (0.92 * a.jw)) * (u / (0.92 * a.jw)));   // support ends before the ear
      if (hs > 0) {
        let vs;
        const a0 = 0.5 + 0.45 * mS;
        if (!upper) {
          if (y <= a.chin) vs = a0 + (1 - a0) * sstep(0, 0.85 * (a.chin - ly), v);
          else vs = 1 - sstep(a.chin, a.chinEnd, y);
          if (y > a.chin) { /* beyond the chin the weight is continuous with 1 at y=chin */ }
        } else {
          const decay = 1 - sstep(0, 1.25 * (ly - a.noseY), -v);
          vs = 0.5 * decay * (1 - mS);
        }
        dy += c.jaw * a.Jmax * hs * vs;
      }
    }

    // ---- lips: all vertical lip terms live inside the mouth span, so nothing tears at the corners ----
    if (r < 1) {
      if (upper) {
        if (v < 0) {
          const vr = 1 - sstep(0, ly - a.noseY, -v);
          dy -= (c.upRaise * a.Umax) * mS * vr;
        } else dy -= (c.upRaise * a.Umax) * mS;                  // upper copy of the seam row itself
      } else {
        const vd = 1 - sstep(0, 0.9 * (a.chin - ly), v);
        dy += (c.lowDown * a.Lmax) * mS * vd;
        const vt = 1 - sstep(0, 1.9 * lipH, v);
        dy -= (c.tuck * a.Tmax) * mS * vt;                         // lower lip tucks up under the teeth (F, V)
      }
    }

    // ---- horizontal mouth width: lips stretch for "ee", purse for "oo"; cheeks take up the slack ----
    {
      const gv = v < 0 ? v / (0.9 * (ly - a.noseY)) : v / (0.085 + 0.4 * lipH);
      const g = bump((u / (2.15 * W)) * (u / (2.15 * W)) + gv * gv);
      if (g > 0) {
        dx += u * (0.27 * c.spread - 0.38 * c.round) * g;
        // lips thin when stretched or pressed and thicken when pursed (zero on the lip line, so the seam stays flat)
        const gl = bump((u / (1.25 * W)) * (u / (1.25 * W)) + (v / (1.7 * lipH)) * (v / (1.7 * lipH)));
        dy += v * (0.24 * c.round - 0.12 * c.spread - 0.10 * c.press) * gl;
      }
    }

    // ---- smile: corners lift, cheeks raise, nasolabial skin pulls toward the corner ----
    if (c.smile > 0 || c.cheek > 0 || c.nasolabial > 0 || c.spread > 0 || c.asym !== 0) {
      const boneFade = sstep(a.noseY - 0.5 * (ly - a.noseY), a.noseY + 0.25 * (ly - a.noseY), y);   // cheekbones and temples stay put
      const kc = (u - sg * W) / (1.05 * W), kv = (v + 0.3 * lipH) / (3.0 * lipH);
      const corner = bump(kc * kc + kv * kv);
      dy -= (c.smile * 0.62 * lipH + c.spread * 0.12 * lipH) * corner;
      dx += sg * c.smile * 0.10 * W * corner;
      dy -= c.asym * sg * 0.16 * lipH * corner;                  // natural left/right difference in the corners
      const chx = (u - sg * 2.0 * W) / (2.1 * W), chy = (y - a.cheekY) / a.cheekR;
      const cheek = bump(chx * chx + chy * chy);
      dy -= (c.cheek * 1.1 * lipH) * cheek * boneFade;
      dx -= sg * (c.cheek * 0.17 * W) * cheek * boneFade;
      const ny = (ly - a.noseY);
      const nlx = (u - sg * 1.05 * W) / (0.95 * W), nly = (v + 0.55 * ny) / (0.62 * ny);
      const nl = bump(nlx * nlx + nly * nly);
      const nlAmt = c.nasolabial;
      dx += sg * nlAmt * 0.11 * W * nl * boneFade; dy += nlAmt * 0.20 * lipH * nl * boneFade;
    }

    // ---- chin: boss rises when the lower lip presses or purses; follows the jaw otherwise ----
    if (c.chin > 0) {
      const ccy = a.lo + 0.55 * (a.chin - a.lo);
      const cxn = u / (0.62 * a.jw), cyn = (y - ccy) / (0.75 * (a.chin - a.lo) + 0.02);
      dy -= c.chin * 0.34 * lipH * bump(cxn * cxn + cyn * cyn);
    }

    // ---- eyes: blink, squint, gaze ----
    for (let i = 0; i < 2; i++) {
      const E = a.eyes[i];
      const ex = (x - E.cx) / (1.4 * E.hw);
      const wx = bump(ex * ex);
      if (wx <= 0) continue;
      const h = Math.max(0.012, E.bottom - E.top);
      if (y > E.top - 2.0 * h && y < E.bottom + 1.0 * h) {
        const close = Math.max(c.blink, c.squint * 0.28);
        if (close > 0) {
          const yc = E.top + 0.86 * h;
          if (y < E.top) dy += wx * close * (yc - E.top) * sstep(E.top - 1.9 * h, E.top, y);
          else if (y <= E.bottom) dy += wx * close * (yc - y);
          else dy += wx * close * (yc - E.bottom) * (1 - sstep(E.bottom, E.bottom + 0.9 * h, y));
        }
      }
      const open = 1 - clamp(Math.max(c.blink, c.squint * 0.28) * 1.4);
      if (open > 0 && (c.gazeX !== 0 || c.gazeY !== 0)) {
        const gy = (y - (E.top + E.bottom) / 2) / (1.15 * h + 0.004), gx = (x - E.cx) / (1.0 * E.hw);
        const gw = bump(gx * gx + gy * gy);
        dx += open * c.gazeX * 0.42 * E.hw * gw; dy += open * c.gazeY * 0.45 * h * gw;
      }
    }

    // ---- brows ----
    if (c.brow !== 0 || c.browInner !== 0) {
      for (let i = 0; i < 2; i++) {
        const E = a.eyes[i];
        const bx = (x - E.cx) / (2.1 * E.hw), by = (y - (E.top - 1.5 * E.hw)) / (1.5 * E.hw);
        const bw = bump(bx * bx + by * by);
        if (bw <= 0) continue;
        const inner = (E.cx < cx ? 1 : -1) * ((x - E.cx) / E.hw);        // +1 toward the nose
        const innerW = 0.5 + 0.5 * clamp(inner, -1, 1);
        dy -= bw * E.hw * (0.6 * c.brow + 0.34 * c.browInner * innerW);
      }
    }

    // ---- head pose: small rigid motion of the head and neck, fading out into the background ----
    if (c.headRot !== 0 || c.headX !== 0 || c.headY !== 0 || c.headScale !== 0) {
      const hx = (x - cx) / a.headRx, hy = (y - a.headCy) / a.headRy;
      const rho = Math.sqrt(hx * hx + hy * hy);
      const mask = 1 - sstep(0.95, 1.55, rho);
      if (mask > 0) {
        const px = x - cx, py = y - a.pivotY, ca = Math.cos(c.headRot), sa = Math.sin(c.headRot), sc = 1 + c.headScale;
        dx += mask * ((ca * px - sa * py) * sc - px + c.headX);
        dy += mask * ((sa * px + ca * py) * sc - py + c.headY);
      }
    }

    out[0] = dx; out[1] = dy;
  }

  /* Non-uniform tensor-product grid: uniform background plus refinement around the eyes, mouth and jaw. */
  function axisValues(base, anchors) {
    const set = new Set();
    const add = v => { if (v >= 0 && v <= 1) set.add(Math.round(v * 1e6) / 1e6); };
    for (let i = 0; i <= base; i++) add(i / base);
    for (const [lo, hi, step] of anchors) for (let v = lo; v <= hi + 1e-9; v += step) add(v);
    return Array.from(set).sort((p, q) => p - q);
  }
  function buildGrid(a) {
    const W = a.W, lipH = a.lipH;
    const xa = [[a.cx - 2.5 * W, a.cx + 2.5 * W, W / 3.4], [a.cx - W, a.cx + W, W / 8], [a.cx - W, a.cx - W, 1], [a.cx + W, a.cx + W, 1]];
    for (const E of a.eyes) xa.push([E.cx - 1.5 * E.hw, E.cx + 1.5 * E.hw, E.hw / 2.4], [E.cx, E.cx, 1]);
    const ya = [[a.noseY, a.chinEnd, lipH / 2.2], [a.ly - lipH * 1.2, a.ly + lipH * 2.2, lipH / 4.5], [a.ly, a.ly, 1]];
    for (const E of a.eyes) {
      const h = Math.max(0.012, E.bottom - E.top);
      ya.push([E.top - 1.9 * h, E.bottom + 1.0 * h, h / 2.2], [E.top, E.top, 1], [E.bottom, E.bottom, 1], [E.top + 0.86 * h, E.top + 0.86 * h, 1]);
      ya.push([E.top - 2.4 * E.hw, E.top - 0.5 * E.hw, E.hw / 1.6]);
    }
    return { xs: axisValues(34, xa), ys: axisValues(34, ya) };
  }

  /* Build the mesh: rest positions + texture coordinates, triangle indices, seam bookkeeping.
   * Vertex arrays are Float32Array (x,y pairs). side[] marks seam copies. */
  function buildMesh(lm) {
    const a = anatomy(lm), { xs, ys } = buildGrid(a);
    const nx = xs.length, ny = ys.length;
    const seamRow = nearest(ys, a.ly);
    const seamCols = [];
    for (let i = 0; i < nx; i++) if (Math.abs(xs[i] - a.cx) <= a.W + 1e-7) seamCols.push(i);
    const base = nx * ny, lowerId = new Int32Array(nx).fill(-1);
    seamCols.forEach((i, k) => { lowerId[i] = base + k; });
    const count = base + seamCols.length;
    const rest = new Float32Array(count * 2), side = new Uint8Array(count);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const id = j * nx + i; rest[id * 2] = xs[i]; rest[id * 2 + 1] = ys[j]; }
    seamCols.forEach((i, k) => { const id = base + k; rest[id * 2] = xs[i]; rest[id * 2 + 1] = ys[seamRow]; side[id] = 2; side[seamRow * nx + i] = 1; });
    const tri = [];
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const id = (jj, ii) => {
        const vid = jj * nx + ii;
        if (jj === seamRow && lowerId[ii] >= 0 && j === seamRow) return lowerId[ii];   // cells below the seam use the lower copy
        return vid;
      };
      const a0 = id(j, i), b0 = id(j, i + 1), c0 = id(j + 1, i), d0 = id(j + 1, i + 1);
      // alternate the diagonal so shear does not favour one direction
      if ((i + j) % 2) tri.push(a0, c0, b0, b0, c0, d0); else tri.push(a0, c0, d0, a0, d0, b0);
    }
    return { a, nx, ny, xs, ys, seamRow, seamCols, lowerId, count, rest, side, tri: new Uint32Array(tri) };
  }
  function nearest(arr, v) { let bi = 0, bd = Infinity; arr.forEach((x, i) => { const d = Math.abs(x - v); if (d < bd) { bd = d; bi = i; } }); return bi; }

  /* Apply controls to the whole mesh. pos receives displaced positions (x,y pairs). */
  function deform(mesh, c, pos, opts) {
    const out = [0, 0], rest = mesh.rest, side = mesh.side, a = mesh.a;
    for (let i = 0, n = mesh.count; i < n; i++) {
      const x = rest[i * 2], y = rest[i * 2 + 1];
      displace(a, c, x, y, side[i], out);
      pos[i * 2] = x + out[0]; pos[i * 2 + 1] = y + out[1];
    }
    return opts && opts.repair === false ? 0 : repair(mesh, pos);
  }

  /* Safety net: even for absurd control combinations the mesh may never fold. Along every grid column y must
   * not decrease and along every grid row x must not decrease (the lower lip copy continues the column below the
   * upper copy). Realistic poses never trigger this; the stress test counts how often it does. */
  function repair(mesh, pos) {
    const { nx, ny, seamRow, lowerId } = mesh;
    let fixed = 0;
    for (let i = 0; i < nx; i++) {
      let prev = -Infinity;
      for (let j = 0; j < ny; j++) {
        let id = j * nx + i;
        const y = pos[id * 2 + 1];
        if (y < prev) { pos[id * 2 + 1] = prev; fixed++; } else prev = y;
        if (j === seamRow && lowerId[i] >= 0) {
          const lo = lowerId[i], yl = pos[lo * 2 + 1];
          if (yl < prev) { pos[lo * 2 + 1] = prev; fixed++; } else prev = yl;
        }
      }
    }
    for (let j = 0; j < ny; j++) {
      let prev = -Infinity;
      for (let i = 0; i < nx; i++) {
        const id = j * nx + i, x = pos[id * 2];
        if (x < prev) { pos[id * 2] = prev; fixed++; } else prev = x;
      }
      if (j === seamRow) {
        prev = -Infinity;
        for (let i = 0; i < nx; i++) {
          const lo = lowerId[i]; if (lo < 0) { const id = j * nx + i, x = pos[id * 2]; if (x < prev) { pos[id * 2] = prev; fixed++; } else prev = x; continue; }
          const x = pos[lo * 2]; if (x < prev) { pos[lo * 2] = prev; fixed++; } else prev = x;
        }
      }
    }
    return fixed;
  }

  /* Lip ribbon: for every seam column, the upper and lower lip copies (mouth interior between them). */
  function ribbon(mesh, pos, outPos, outAttr) {
    const { seamRow, seamCols, nx, lowerId, a } = mesh;
    let n = 0;
    for (const i of seamCols) {
      const up = seamRow * nx + i, lo = lowerId[i];
      const ux = pos[up * 2], uy = pos[up * 2 + 1], lx = pos[lo * 2], ly = pos[lo * 2 + 1];
      const gap = Math.max(0, ly - uy), un = (mesh.xs[i] - a.cx) / a.W;
      outPos[n * 2] = ux; outPos[n * 2 + 1] = uy; outAttr[n * 3] = 0; outAttr[n * 3 + 1] = gap; outAttr[n * 3 + 2] = un; n++;
      outPos[n * 2] = lx; outPos[n * 2 + 1] = Math.max(ly, uy); outAttr[n * 3] = 1; outAttr[n * 3 + 1] = gap; outAttr[n * 3 + 2] = un; n++;
    }
    return n;
  }

  /* ---- validation helpers used by the tests and the lab ---- */
  function triangleStats(mesh, pos) {
    const { tri, rest } = mesh;
    let minRatio = Infinity, inverted = 0, worst = -1;
    for (let t = 0; t < tri.length; t += 3) {
      const i = tri[t], j = tri[t + 1], k = tri[t + 2];
      const ar = area(rest, i, j, k), ad = area(pos, i, j, k);
      if (Math.abs(ar) < 1e-12) continue;
      const ratio = ad / ar;
      if (ratio < -1e-9) { inverted++; }
      if (ratio < minRatio) { minRatio = ratio; worst = t / 3; }
    }
    return { minRatio, inverted, worst };
  }
  function area(p, i, j, k) {
    return 0.5 * ((p[j * 2] - p[i * 2]) * (p[k * 2 + 1] - p[i * 2 + 1]) - (p[k * 2] - p[i * 2]) * (p[j * 2 + 1] - p[i * 2 + 1]));
  }
  function seamGap(mesh, pos) {
    let min = Infinity, max = 0;
    for (const i of mesh.seamCols) {
      const up = mesh.seamRow * mesh.nx + i, lo = mesh.lowerId[i];
      const g = pos[lo * 2 + 1] - pos[up * 2 + 1];
      if (g < min) min = g; if (g > max) max = g;
    }
    return { min, max };
  }
  function clampControls(c) {
    const o = {};
    for (const k in CONTROL_RANGES) { const [lo, hi] = CONTROL_RANGES[k]; o[k] = clamp(c[k] === undefined ? 0 : c[k], lo, hi); }
    return o;
  }

  /* Make any control vector safe: contradictory shapes are blended, and the lips can never cross.
   * gapBudget (normalized units) is the mouth opening that the vertical lip terms add up to at the centre. */
  function sanitize(c, a) {
    const o = clampControls(c);
    const rs = o.round + o.spread;
    if (rs > 1) { o.round /= rs; o.spread /= rs; }
    const open = 0.95 * o.jaw * a.Jmax + o.upRaise * a.Umax + o.lowDown * a.Lmax;
    const minGap = 0.015 * a.lipH + 0.12 * o.press * 0;     // closed lips still touch, never cross
    const maxTuck = Math.max(0, (open - minGap - 0.3 * a.lipH) / a.Tmax);   // leaves the upper teeth showing above the tucked lip
    if (o.tuck > maxTuck) o.tuck = maxTuck;
    return o;
  }

  const api = { sanitize, repair, CONTROL_RANGES, neutralControls, anatomy, buildMesh, deform, ribbon, displace, triangleStats, seamGap, clampControls, clamp, sstep };
  if (typeof module === "object" && module.exports) module.exports = api; else root.DrishtiMeshFace = api;
})(typeof window === "undefined" ? globalThis : window);
