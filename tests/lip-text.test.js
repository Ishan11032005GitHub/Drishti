"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../faces/lip-text.js");
const A = require("../faces/face-articulator.js");

test("phonemize: syllable counts and lip classes for English", () => {
  const c = L.phonemize("Mama, bebi.");
  assert.deepEqual(c.map((x) => x.n), [2, 2]);
  assert.equal(c[0].bounds[0], "B");          // ma|ma: lips close
  assert.equal(c[0].start, "B"); assert.ok(c[0].startM);
  const f = L.phonemize("a favour");
  assert.ok(f[0].bounds.includes("F"));      // lower lip to upper teeth
  assert.equal(L.phonemize("moon")[0].n, 1);
  assert.equal(L.phonemize("table")[0].n, 2);
});

test("phonemize: Devanagari (schwa deletion, nasal before p/b)", () => {
  assert.equal(L.phonemize("नमस्ते")[0].n, 3);
  assert.equal(L.phonemize("आपका बुध और शुक्र मजबूत है")[0].n, 8);
  assert.equal(L.phonemize("संपर्क")[0].bounds[0], "B");
});

function frames(spec) { // spec: [[dur, o], ...] at 10 ms
  const out = []; let t = 1;
  for (const [d, o] of spec) for (let i = 0; i < Math.round(d / 0.01); i++, t += 0.01) out.push({ t, end: t + 0.01, o, w: 0, f: 0 });
  return out;
}
const syl = [[0.12, 0.7], [0.08, 0.06], [0.12, 0.7]];       // two syllables with a shallow dip between them

test("aligner: matching syllable counts produce hints, mismatches produce none but stay in sync", () => {
  const f = frames([[0.3, 0], ...syl, [0.3, 0], ...syl, [0.3, 0]]);
  const al = L.createAligner(); al.pushText("mama. nana."); al.update(f, 1e9);
  const kinds = al.events.filter((e) => !e.edge).map((e) => e.kind);
  assert.deepEqual(kinds, ["B", "N"]);
  const al2 = L.createAligner(); al2.pushText("ma ma ma. nana."); al2.update(f, 1e9);   // 3 syllables vs 2: no trusted hints
  assert.deepEqual(al2.events.filter((e) => !e.edge).map((e) => e.kind), ["N"]);   // phrase 1 untrusted (no hint), phrase 2 still in sync
});

test("aligner: streaming fragments only phonemize completed clauses", () => {
  const al = L.createAligner(); let buf = "";
  buf = al.pushFragment("Hello th"); assert.equal(al.clauses().length, 0);
  buf = al.pushFragment("Hello there, my fri"); assert.equal(al.clauses().length, 1);
  al.flush(); assert.equal(al.clauses().length, 2);
});

function runBrain(events, speech) {
  let vt = 0; const brain = A.createFaceBrain({ now: () => vt, random: A.makeRng(2) });
  brain.mood("speaking"); let peak = 0;
  for (let i = 0; i < 90; i++) {
    vt += 1000 / 60;
    brain.viseme(speech ? 0.6 : 0, 0, 0);
    brain.visemeAhead(speech ? [{ d: 0, o: 0.6, w: 0, f: 0 }, { d: 200, o: 0.6, w: 0, f: 0 }] : null, i % 4 === 0 ? events(vt) : null);
    const c = brain.step(vt, 1000 / 60); if (i > 30) peak = Math.max(peak, c.press * 10 + c.tuck);
    brain.last = c;
  }
  return brain;
}
test("articulator: a B hint closes the lips, an F hint tucks the lip, no hint leaves a vowel open", () => {
  const press = []; const b1 = A.createFaceBrain({ now: () => 0 }); void b1;
  let vt = 0, br = A.createFaceBrain({ now: () => vt, random: A.makeRng(2) }); br.mood("speaking");
  let maxPress = 0, maxTuck = 0, openJaw = 0;
  for (let i = 0; i < 120; i++) {
    vt += 1000 / 60; br.viseme(0.6, 0, 0);
    const ev = i >= 50 && i < 54 ? [{ d: 20, kind: "B" }] : i >= 80 && i < 84 ? [{ d: 20, kind: "F" }] : null;
    br.visemeAhead([{ d: 0, o: 0.6, w: 0, f: 0 }, { d: 200, o: 0.6, w: 0, f: 0 }], ev);
    const c = br.step(vt, 1000 / 60);
    if (i < 45) openJaw = Math.max(openJaw, c.jaw);
    if (i >= 50 && i < 75) maxPress = Math.max(maxPress, c.press);
    if (i >= 80) maxTuck = Math.max(maxTuck, c.tuck);
  }
  assert.ok(openJaw > 0.2, "vowel without hints keeps the jaw open");
  assert.ok(maxPress > 0.8, `B hint press ${maxPress}`);
  assert.ok(maxTuck > 0.5, `F hint tuck ${maxTuck}`);
  press.length = 0; void runBrain;
});

test("aligner: a leftover clause from one response does not shift the next response; reset clears hints", () => {
  const f1 = frames([[0.3, 0], ...syl, [0.3, 0]]);
  const al = L.createAligner();
  al.pushText("mama. nana. extra words here.");   // the transcript runs ahead of what was actually spoken
  al.update(f1, 1e9);
  assert.ok(al.events.length > 0);
  al.newTurn();                                     // next response begins
  al.pushText("nana.");
  const f2 = frames([[0.3, 0], ...syl, [0.3, 0]]).map((x) => ({ ...x, t: x.t + 10, end: x.end + 10 }));
  al.update(f1.concat(f2), 1e9);
  assert.deepEqual(al.events.filter((e) => !e.edge && e.t > 10).map((e) => e.kind), ["N"]);
  al.reset(); assert.equal(al.events.length, 0); assert.equal(al.window(11, 1, 1).length, 0);
});
