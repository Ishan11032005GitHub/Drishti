/* Face brain: turns the raw per-frame speech signal and the call mood into the controls of the mesh face.
 *
 * Input (all optional, all in the existing DrishtiFace API):
 *   viseme(open, width, fricative)  the mouth shape that is audible right now (open 0..1, width -1 round .. +1 wide)
 *   visemeAhead(frames)             the same shape for the next few hundred ms: [{d: ms from now, o, w, f}, ...]
 *   level(x), mood(m), emotion(m)
 *
 * Speech articulation is not copied frame by frame. Every articulator (jaw, lip raise, lip lowering, spread,
 * rounding, closure, chin) is a rate- and acceleration-limited follower with its own look-ahead lead:
 *   - rounding leads by ~110 ms and spreading by ~90 ms, so the lips start to purse for an upcoming "oo" while the
 *     previous consonant is still being said (anticipatory coarticulation);
 *   - the jaw leads by ~55 ms, closure by ~25 ms (lips must already touch when the burst of "p"/"b" is heard);
 *   - lip posture is held across the short dips between vowels instead of relaxing to neutral;
 *   - velocity and acceleration are bounded, so shapes can never snap, however noisy the input.
 * Blinks, gaze, head motion and expressions run independently of speech on their own timers. */
(function (root) {
  "use strict";
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : 0));
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* w: approach rate (1/s), vmax: units/s, amax: units/s^2, lead: ms of look-ahead used for this articulator */
  const CHANNELS = {
    jaw:     { w: 40, vmax: 7.0, amax: 320, lead: 55 },
    upRaise: { w: 38, vmax: 7.5, amax: 340, lead: 60 },
    lowDown: { w: 36, vmax: 7.0, amax: 320, lead: 55 },
    spread:  { w: 30, vmax: 6.0, amax: 230, lead: 90 },
    round:   { w: 26, vmax: 5.2, amax: 190, lead: 110 },
    press:   { w: 64, vmax: 14.0, amax: 900, lead: 12 },
    tuck:    { w: 40, vmax: 8.0, amax: 340, lead: 40 },
    chin:    { w: 22, vmax: 4.5, amax: 140, lead: 40 }
  };
  const LIMITS = { jaw: 1, upRaise: 1, lowDown: 1, spread: 0.95, round: 0.95, press: 1, tuck: 1, chin: 1 };

  class Follower {
    constructor(p) { this.p = p; this.pos = 0; this.vel = 0; }
    step(target, dt) {
      const p = this.p, n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n;
      for (let i = 0; i < n; i++) {
        const err = target - this.pos;
        const brake = Math.sqrt(2 * p.amax * 0.85 * Math.abs(err));
        const cap = Math.min(p.vmax, brake);
        const vdes = clamp(p.w * err, -cap, cap);
        const acc = clamp((vdes - this.vel) * (2 * p.w), -p.amax, p.amax);
        this.vel += acc * h; this.pos += this.vel * h;
      }
      return this.pos;
    }
    reset() { this.pos = 0; this.vel = 0; }
  }

  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function createFaceBrain(opts) {
    opts = opts || {};
    let rand = opts.random || Math.random;
    const brain = { clock: opts.now || (() => (typeof performance !== "undefined" ? performance.now() : Date.now())) };

    // ------------------------------------------------------------ speech state
    const ch = {}; for (const k in CHANNELS) ch[k] = new Follower(CHANNELS[k]);
    let raw = { o: 0, w: 0, f: 0 }, ahead = null, aheadAt = 0, lastSpeechAt = -1e9, speaking = false;
    let wHeld = 0, fHeld = 0, wHeldAt = 0, speechEnergy = 0, lastStepT = 0;
    const trace = { jaw: 0, press: 0 };

    brain.viseme = function (o, w, f) { raw = { o: clamp(o), w: clamp(w, -1, 1), f: clamp(f) }; if (raw.o > 0.03) lastSpeechAt = brain.clock(); };
    brain.level = function (x) { brain.viseme(clamp((x - 0.04) * 1.7), 0, 0); };
    brain.lips = function (w, f) { raw.w = clamp(w, -1, 1); raw.f = clamp(f); };
    let textEv = [];                                   // transcript hints: {at (clock ms), kind 'B'|'F'|'N'}
    brain.visemeAhead = function (frames, events) {
      if (!frames || !frames.length) { ahead = null; }
      else { ahead = frames.slice().sort((a, b) => a.d - b.d); aheadAt = brain.clock(); }
      if (events && events.length) {
        const now = brain.clock(), fresh = events.map((e) => ({ at: now + e.d, kind: e.kind, edge: e.edge, nasal: e.nasal }));
        textEv = textEv.filter((e) => now - e.at < 120 && !fresh.some((f) => f.kind === e.kind && Math.abs(f.at - e.at) < 40)).concat(fresh);
      } else if (!frames) textEv = [];
    };

    /* Sample the speech signal `lead` ms in the future (look-ahead when we have it, otherwise the current frame). */
    function sample(t, leadMs) {
      if (ahead && t - aheadAt < 90) {
        const x = (t - aheadAt) + leadMs;
        const fr = ahead;
        if (x <= fr[0].d) return fr[0];
        for (let i = 1; i < fr.length; i++) {
          if (x <= fr[i].d) {
            const a = fr[i - 1], b = fr[i], k = (x - a.d) / Math.max(1e-6, b.d - a.d);
            return { o: a.o + (b.o - a.o) * k, w: a.w + (b.w - a.w) * k, f: a.f + (b.f - a.f) * k };
          }
        }
        return fr[fr.length - 1];
      }
      return raw;
    }
    /* Context around a dip: what was said in the last 220 ms (own history) and what is coming in the next 220 ms
     * (look-ahead). Null when no look-ahead is available. */
    const hist = [];
    function dipInfo(t, leadMs) {
      if (!ahead || t - aheadAt >= 90) return null;
      const x0 = (t - aheadAt) + leadMs;
      let after = 0, before = 0;
      for (const fr of ahead) { const rel = fr.d - x0; if (rel >= 0 && rel < 220) after = Math.max(after, fr.o); }
      for (const h of hist) if (t - h.t <= 220) before = Math.max(before, h.o);
      return { before, after };
    }

    // ------------------------------------------------------------ behaviour state (expressions, blink, gaze, head)
    const E = { smile: 0.12, brow: 0, tilt: 0, sway: 0, nod: 0, innerBrow: 0, cheek: 0, squint: 0, nl: 0 };
    const T = { smile: 0.35, brow: 0, tilt: 0 };
    let mood = "listening", emotion = "neutral", since = 0, spoke = false, greetUntil = 0;
    let avg = 0, browKick = 0, browCool = 0, nods = [], nextNod = 2500, nextSmile = 5000, smileUntil = 0, nextLook = 4000;
    let phase = rand() * 6.28;
    let blinkStart = 0, nextBlink = 1500 + rand() * 2500, doubleBlink = false, blinkDur = 190, blink = 0;
    let gx = 0, gy = 0, tgx = 0, tgy = 0, nextGaze = 1800;
    let started = false;
    let still = 0;                                      // 0 idle .. 1 speaking: a real speaker moves head, brows and eyes MORE while talking
    const STILL = { head: -0.9, brow: -0.8, gaze: -0.2, squint: -0.3, smile: 0.1 };
    let gazeAwayUntil = 0, phraseSmileUntil = 0, wasSilentAt = 0, prosody = 0;

    brain.mood = function (m) {
      const t = brain.clock();
      if (m === mood) return;
      mood = m; since = t; browKick = 0; smileUntil = 0;
      if (m === "speaking" && !spoke) { spoke = true; greetUntil = t + 2400; }
      if (m === "listening") nextNod = t + 1200 + rand() * 1800;
    };
    brain.emotion = function (m) { emotion = m || "neutral"; };
    brain.configure = function () {};
    brain.seed = function (n) { rand = makeRng(n); phase = rand() * 6.28; nextBlink = 1500 + rand() * 2500; };
    brain.reset = function () {
      for (const k in ch) ch[k].reset();
      raw = { o: 0, w: 0, f: 0 }; ahead = null; wHeld = fHeld = 0; speaking = false; lastSpeechAt = -1e9;
      mood = "listening"; emotion = "neutral"; spoke = false; started = false; blinkStart = 0; blink = 0; browKick = 0; nods = [];
      E.smile = 0.12; E.brow = 0; E.tilt = 0; E.sway = 0; E.nod = 0; E.innerBrow = 0; E.cheek = 0; E.squint = 0; E.nl = 0;
    };

    function kickNod(t, a) { nods.push({ t, a }); if (nods.length > 4) nods.shift(); }

    function behaviour(t, dtMs, openNow) {
      const dt = Math.min(0.1, dtMs / 1000);
      if (mood === "thinking") { T.smile = 0.06; T.brow = -0.12; T.tilt = 0.035; }
      else if (mood === "speaking") { T.smile = t < greetUntil ? 0.45 : 0.16 + 0.1 * Math.sin(t / 3700 + phase); T.brow = 0.12 * Math.sin(t / 2300 + 2 * phase); T.tilt = 0.012 * Math.sin(t / 1900 + phase); }
      else { T.smile = t < smileUntil ? 0.30 : 0.12; T.brow = 0.12; T.tilt = -0.02 + 0.012 * Math.sin(t / 2600 + phase); }
      if (mood === "speaking") {
        if (emotion === "concerned") { T.smile = 0.04; T.brow = -0.38; T.tilt = 0.025; }
        else if (emotion === "bright") { T.smile = 0.48; T.brow = 0.18; T.tilt = -0.008; }
        else if (emotion === "serious") { T.smile = 0.07; T.brow = -0.22; T.tilt = 0.012; }
        else if (emotion === "curious") { T.smile = 0.24; T.brow = 0.36; T.tilt = -0.028; }
        else if (emotion === "warm") { T.smile = 0.36; T.brow = 0.09; }
      }
      let inner = 0, cheek = T.smile * 0.65, squint = T.smile * 0.4;
      if (mood === "speaking" && emotion === "concerned") { inner = 0.65; cheek = 0; squint = 0.12; }
      else if (mood === "speaking" && emotion === "serious") { inner = -0.25; cheek = 0; squint = 0.18; }
      else if (mood === "speaking" && emotion === "curious") { inner = 0.35; squint = 0; }
      else if (mood === "thinking") { inner = -0.12; squint = 0.12; }
      E.innerBrow += (inner + (mood === "speaking" ? 0.35 * Math.max(0, -prosody) + 0.25 * Math.sin(t / 1300 + phase) : 0) - E.innerBrow) * (1 - Math.exp(-dt * 5));
      E.cheek += (cheek - E.cheek) * (1 - Math.exp(-dt * 4));
      E.squint += (squint + (mood === "speaking" ? 0.25 * Math.max(0, prosody) : 0) - E.squint) * (1 - Math.exp(-dt * 5));
      if (mood === "listening" && emotion !== "concerned" && emotion !== "serious" && t > nextSmile) { smileUntil = t + 1400 + rand() * 1200; nextSmile = t + 6000 + rand() * 7000; }
      // emphasis: a jump in voice raises the brows and nods slightly
      avg += (openNow - avg) * Math.min(1, dt * 2.5);
      if (mood === "speaking" && emotion !== "concerned" && emotion !== "serious" && openNow > 0.35 && openNow > avg * 1.7 && t > browCool) {
        browKick = 0.8; browCool = t + 520 + rand() * 520; if (rand() < 0.85) kickNod(t, 0.008 + rand() * 0.005);
      }
      if (mood === "speaking") {
        // prosody: brows ride the stress of the voice, the way people lift them on important words
        prosody += (clamp((openNow - avg) / 0.35, -0.6, 1) - prosody) * Math.min(1, dt * 8);
        // a new phrase after a pause: glance away to think, then come back; small smile as a phrase settles
        if (openNow < 0.05) { if (!wasSilentAt) wasSilentAt = t; }
        else { if (wasSilentAt && t - wasSilentAt > 380) { gazeAwayUntil = t + 450 + rand() * 450; tgx = (rand() < 0.5 ? -1 : 1) * (0.45 + rand() * 0.35); tgy = -0.15 - rand() * 0.25; nextGaze = gazeAwayUntil; kickNod(t, 0.008); } wasSilentAt = 0; }
        if (wasSilentAt && t - wasSilentAt > 250 && t > phraseSmileUntil + 2500 && emotion !== "concerned" && emotion !== "serious") phraseSmileUntil = t + 700 + rand() * 500;
      } else prosody *= Math.exp(-dt * 4);
      browKick = Math.max(0, browKick - dt * 2.4);
      if (mood === "listening" && t > nextNod) { kickNod(t, 0.003); nextNod = t + 4200 + rand() * 4200; }
      if (mood === "listening" && t > nextLook) { browKick = 0.45; nextLook = t + 5000 + rand() * 6000; }
      E.smile += ((t < phraseSmileUntil ? Math.max(T.smile, 0.42) : T.smile) - E.smile) * (1 - Math.exp(-dt * (mood === "speaking" ? 7 : 3)));
      E.brow += (clamp(T.brow + browKick * 0.85 + 0.6 * prosody, -1, 1) - E.brow) * Math.min(1, dt * 10);
      E.tilt += (T.tilt - E.tilt) * Math.min(1, dt * 1.6);
      const talk = mood === "speaking" ? 1 : 0.45;
      E.sway = talk * (0.009 * Math.sin(t / 2300 + phase) + 0.004 * Math.sin(t / 1100));
      E.tilt += talk * 0.02 * Math.sin(t / 3100 + phase) * Math.min(1, dt * 1.6);
      let n = 0;
      nods = nods.filter(o => { const s = (t - o.t) / 1000; if (s > 1.4) return false; n -= o.a * Math.sin(s * 6.28 / 0.6) * Math.exp(-s / 0.35); return true; });
      E.nod = clamp(n, -0.024, 0.024) + talk * 0.004 * Math.sin(t / 1700 + phase);

      // ---- blinking: independent of speech; fast close, slower open, occasional double blink
      if (!blinkStart && t >= nextBlink) { blinkStart = t; blinkDur = 150 + rand() * 70; }
      if (blinkStart) {
        const p = (t - blinkStart) / blinkDur;
        if (p >= 1) {
          blinkStart = 0; blink = 0;
          if (!doubleBlink && rand() < 0.12) { doubleBlink = true; nextBlink = t + 130 + rand() * 60; }
          else { doubleBlink = false; nextBlink = t + (mood === "speaking" ? 1400 + rand() * 2600 : 2300 + rand() * 4400); }
        } else blink = p < 0.36 ? Math.sin((p / 0.36) * Math.PI / 2) : Math.pow(Math.cos(((p - 0.36) / 0.64) * Math.PI / 2), 1.4);
      }
      // ---- gaze: small saccades, smoothly followed
      if (t >= nextGaze) { const k = mood === "speaking" ? 2.2 : 1; tgx = (rand() - 0.5) * 0.5 * k; tgy = (rand() - 0.5) * 0.36 * k; nextGaze = t + (mood === "speaking" ? 450 + rand() * 1000 : 900 + rand() * 2400); }
      gx += (tgx - gx) * (1 - Math.exp(-dtMs / 70)); gy += (tgy - gy) * (1 - Math.exp(-dtMs / 70));
    }

    // ------------------------------------------------------------ per-frame update
    const controls = {};
    brain.controls = controls;
    brain.step = function (t, dtMs) {
      if (!started) { started = true; since = t; nextBlink = t + 1200 + rand() * 2200; nextGaze = t + 1500; nextNod = t + 2500; nextSmile = t + 5000; nextLook = t + 4000; }
      lastStepT = t;
      const dt = Math.max(0.001, Math.min(0.1, dtMs / 1000));
      hist.push({ t, o: raw.o }); while (hist.length && hist[0].t < t - 400) hist.shift();
      if (brain.freeze) { // visual checks only: render exactly these controls
        const f = brain.freeze; for (const k of ["jaw", "upRaise", "lowDown", "spread", "round", "press", "tuck", "chin", "smile", "asym", "cheek", "nasolabial", "blink", "squint", "brow", "browInner", "gazeX", "gazeY", "headRot", "headX", "headY", "headScale"]) controls[k] = f[k] || 0;
        return controls;
      }

      // speech targets, each sampled at its own look-ahead lead
      const sJ = sample(t, CHANNELS.jaw.lead), sR = sample(t, CHANNELS.round.lead), sS = sample(t, CHANNELS.spread.lead);
      const sP = sample(t, CHANNELS.press.lead), sU = sample(t, CHANNELS.upRaise.lead);
      const o = sJ.o, jawT = LIMITS.jaw * Math.pow(clamp(o * 1.22), 0.95);
      // lip posture is held through short dips between vowels (coarticulation) and relaxes only in real silence
      const wNow = sR.o > 0.06 ? sR.w : null, wNowS = sS.o > 0.06 ? sS.w : null;
      if (wNow !== null) { wHeld += (wNow - wHeld) * (1 - Math.exp(-dtMs / 28)); wHeldAt = t; }
      else if (t - wHeldAt > 160) wHeld += (0 - wHeld) * (1 - Math.exp(-dtMs / 120));
      const wPos = wNowS !== null && wNow === null ? wNowS : wHeld;
      const posture = sstep(0.0, 0.18, Math.max(sR.o, sS.o, 0.18 * Math.min(1, (t - lastSpeechAt) < 220 ? 1 : 0)));
      let roundT = clamp(-wPos) * LIMITS.round * posture, spreadT = clamp(wPos) * LIMITS.spread * posture;
      // fricatives (s, sh, f): teeth nearly together, lips slightly parted and drawn back
      const fric = clamp(sU.f);
      const upT = Math.max(LIMITS.upRaise * (0.46 * Math.pow(clamp(sU.o), 1.0)), 0.62 * fric);
      const lowT = LIMITS.lowDown * 0.40 * Math.pow(clamp(sJ.o), 1.1);
      spreadT = Math.max(spreadT, 0.34 * fric);

      // closure: lips close for a dip to silence between two sounds (p, b), for a voiced nasal murmur (m) and for the
      // silence before a plosive. A 75 ms closure is shorter than the time the lips need to shut, so closing starts
      // while the previous vowel is still sounding (scan 12..80 ms ahead) and releases just before the burst.
      let pressT = 0, chinT = 0, jawFloor = 0, tuckT = 0, upFloor = 0;
      // transcript hints (when the app has aligned the text to the audio): B = lips must close, F = lower lip under the
      // upper teeth, N = a boundary where the lips stay open (an /n/ or /t/ that the audio alone would mistake for /m/)
      const B_LO = brain.hintB_LO !== undefined ? brain.hintB_LO : -20, B_HI = brain.hintB_HI !== undefined ? brain.hintB_HI : 55;
      let hintB = false, hintN = false, hintF = false;
      if (textEv.length) {
        textEv = textEv.filter((e) => t - e.at < 160);
        for (const e of textEv) {
          const dd = e.at - t;
          if (e.kind === "B") {
            // the closure for the first sound of a phrase happens before the audio starts, the last one after it ends
            // (a stop's closure precedes the audio and a nasal's closure sits inside its murmur)
            let lo = B_LO, hi = B_HI;
            if (e.edge === "start") { lo = e.nasal ? -85 : 12; hi = e.nasal ? 10 : 90; }
            else if (e.edge === "end") { lo = e.nasal ? 0 : -75; hi = e.nasal ? 95 : 10; }
            if (dd > lo && dd < hi) hintB = true;
          }
          else if (e.kind === "N" && dd > -70 && dd < 90) hintN = true;
          else if (e.kind === "F" && dd > -30 && dd < 90) hintF = true;
        }
        if (hintB) hintN = false;
      }
      const onset = t - lastSpeechAt > 200;
      let beforeMax = 0; for (const h of hist) if (t - h.t <= 220) beforeMax = Math.max(beforeMax, h.o);
      const lookahead = ahead && t - aheadAt < 90;
      // with a transcript event close by, the text decides; the audio heuristics only act where the text says nothing
      const nearEv = textEv.some((e) => e.at - t > -60 && e.at - t < 200);
      if (hintB) { pressT = 1; chinT = 0.7; }
      if (hintF && !hintB) { tuckT = 1; jawFloor = 0.2; upFloor = 0.38; }
      if (lookahead) {
        const xNow = t - aheadAt;
        for (let i = 0; i < ahead.length && !hintB && !hintN && !nearEv; i++) {
          const fr = ahead[i]; if (fr.d < xNow + 12) continue; if (fr.d > xNow + 80) break;
          let aft = 0, burstF = 0, burstSeen = false;
          for (let j = i + 1; j < ahead.length; j++) {
            const g = ahead[j]; if (g.d > fr.d + 220) break;
            if (g.d > fr.d + 30) aft = Math.max(aft, g.o);
            if (!burstSeen && g.o > 0.05) { burstSeen = true; burstF = g.f; }       // first sound after the quiet frame
          }
          const silent = fr.o < 0.02;
          const murmur = !silent && fr.o > 0.05 && fr.w < -0.45 && fr.f < 0.2 && aft > 0.22 && fr.o < 0.62 * aft &&
            ((fr.o < 0.62 * beforeMax && beforeMax > 0.22) || onset);
          if (murmur) { pressT = 1; chinT = 0.7; break; }
          if (silent && (beforeMax > 0.1 || onset) && aft > 0.1) {
            // low-frequency, hiss-free burst or voicing: bilabial (full closure); bright burst: tongue stop (partial)
            const bright = burstF > 0.55;
            pressT = bright ? 0.5 : 1; chinT = bright ? 0.3 : 0.7; break;
          }
        }
        if (!pressT) {                                                  // phrase end: lips come together
          const sNow = sample(t, 12);
          if (sNow.o < 0.02 && beforeMax > 0.1) pressT = 0.25;
          else if (sNow.o < 0.02 && !onset) jawFloor = 0.09;
        }
      } else if (sP.o < 0.015 && t - lastSpeechAt < 220 && t - lastSpeechAt > 0) { pressT = 0.6; chinT = 0.4; }
      if (!lookahead) { const pre = sample(t, 150); if (pre.o > 0.06 && raw.o < 0.02) jawFloor = Math.max(jawFloor, 0.09); }
      const jawEff = Math.max(jawT * (1 - 0.92 * pressT), jawFloor);
      chinT = Math.max(chinT, 0.28 * roundT);

      const jaw = ch.jaw.step(jawEff, dt);
      const upRaise = ch.upRaise.step(Math.max(upT, upFloor) * (1 - 0.9 * pressT), dt);
      const lowDown = ch.lowDown.step(lowT * (1 - 0.9 * pressT), dt);
      const spread = ch.spread.step(spreadT * (1 - 0.6 * pressT), dt);
      const round = ch.round.step(roundT, dt);
      const press = ch.press.step(pressT, dt);
      const chin = ch.chin.step(chinT, dt);
      const tuck = ch.tuck.step(tuckT, dt);

      still += ((mood === "speaking" ? 1 : 0) - still) * (1 - Math.exp(-dtMs / 260));
      behaviour(t, dtMs, Math.max(raw.o, jaw));

      const c = controls;
      c.jaw = clamp(jaw); c.upRaise = clamp(upRaise); c.lowDown = clamp(lowDown); c.spread = clamp(spread); c.round = clamp(round);
      c.press = clamp(press); c.tuck = clamp(tuck); c.chin = clamp(chin);
      // expression layer (slow), kept out of the way of speech: smile is reduced while the lips are rounded or pressed
      const calm = 1 - 0.7 * clamp(c.round + 0.6 * c.press);
      c.smile = clamp(E.smile * (1 - STILL.smile * still) * calm * (1 - 0.5 * c.jaw)); c.cheek = clamp(E.cheek * calm + 0.4 * c.spread + 0.45 * c.jaw + 0.25 * c.round + 0.35 * c.smile);
      // lopsidedness: a slow drift plus a push while speaking, so the two corners never move in perfect mirror
      c.asym = clamp((0.35 * Math.sin(t / 3100 + phase) + 0.25 * Math.sin(t / 970 + 2 * phase)) * (0.5 + 0.5 * still) + 0.35 * c.round * Math.sin(t / 2100 + phase), -1, 1);
      c.nasolabial = clamp(0.5 * c.spread + 0.45 * E.smile * calm + 0.4 * c.jaw + 0.15 * c.round);
      const blinkV = Math.max(blink, 0);
      c.blink = blinkV; c.squint = clamp(E.squint * (1 - STILL.squint * still) + 0.1 * c.jaw);
      c.brow = clamp(E.brow * (1 - STILL.brow * still), -1, 1); c.browInner = clamp(E.innerBrow * (1 - STILL.brow * still), -1, 1);
      c.gazeX = gx * (1 - STILL.gaze * still); c.gazeY = gy * (1 - STILL.gaze * still);
      const hm = 1 - STILL.head * still;
      c.headRot = E.tilt * hm; c.headX = E.sway * hm; c.headY = E.nod * hm; c.headScale = 0;
      trace.jaw = c.jaw; trace.press = c.press;
      return c;
    };
    brain.trace = trace;
    brain.channels = ch;
    return brain;
  }

  const api = { createFaceBrain, CHANNELS, Follower, makeRng };
  if (typeof module === "object" && module.exports) module.exports = api; else root.DrishtiArticulator = api;
})(typeof window === "undefined" ? globalThis : window);
