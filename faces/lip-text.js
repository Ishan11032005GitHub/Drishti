/* lip-text.js - turns Gemini's output transcript into lip-contact hints.
 *
 * Audio alone cannot tell /m/ from /n/ or hear a weak /f/. The transcript can. For every syllable boundary the text says
 * whether the lips must close (B: p b m), the lower lip must meet the upper teeth (F: f v) or the lips stay open (N).
 * The aligner matches text clauses to audio phrases by counting syllables, and only emits hints when the counts agree;
 * otherwise the audio-only heuristics in face-articulator.js stay in charge. Pure functions, no DOM.
 */
(function (root) {
  "use strict";

  const DEV = /[\u0900-\u097F]/;
  // ---------------------------------------------------------------- phonemization (lip classes only)
  const EN_V = "aeiouy";
  function enSyllables(word) {
    const w = word.toLowerCase().replace(/[^a-z]/g, "");
    if (!w) return null;
    // letters -> units: V (vowel), or consonant classes B / F / N / W(no contact)
    const units = []; let i = 0;
    while (i < w.length) {
      const c = w[i], n = w[i + 1];
      if (c === "p" && n === "h") { units.push("F"); i += 2; continue; }
      if (c === "g" && n === "h") { i += 2; continue; }
      if ((c === "k" || c === "g" || c === "w") && i === 0 && n === "n") { i += 1; continue; } // knee, gnat
      if (c === "w" && i === 0 && n === "r") { i += 1; continue; }
      if (c === "m" && n === "b" && i + 2 === w.length) { units.push("M"); i += 2; continue; }   // "bomb", "comb"
      if ("sctw".includes(c) && n === "h") { units.push("N"); i += 2; continue; }
      if (c === "c" && n === "k") { units.push("N"); i += 2; continue; }
      if (EN_V.includes(c)) {
        if (c === "y" && (i === 0 || EN_V.includes(w[i - 1]) === false) && i === 0) { units.push("N"); i++; continue; }
        let j = i; while (j < w.length && EN_V.includes(w[j])) j++;
        units.push({ v: w.slice(i, j) }); i = j; continue;
      }
      units.push(c === "m" ? "M" : "pb".includes(c) ? "B" : "fv".includes(c) ? "F" : c === "w" ? "W" : "N"); i++;
    }
    // silent final e ("make", "bake"), but not "the", "be", "table", "bee"
    const last = units[units.length - 1];
    if (last && last.v === "e" && units.length > 2 && typeof units[units.length - 2] === "string") {
      const prev = units[units.length - 2], prev2 = units[units.length - 3];
      const isLe = w.endsWith("le") && prev2 !== undefined && typeof prev2 === "string" && w.length > 2;
      if (!isLe && units.some((u) => typeof u === "object" && u !== last)) units.pop();
    }
    const first = w;
    if (/(?:ed|es)$/.test(first) && units.length > 2) {
      const L = units[units.length - 1], pre = units[units.length - 2];
      if (L && L.v && (L.v === "ed" || L.v === "es" || L.v === "e") && typeof pre === "string") {
        const stem = w.slice(0, -2);
        if (!/[tdsxz]$|ch$|sh$/.test(stem) && units.some((u) => typeof u === "object" && u !== L)) {
          if (L.v.length === 1) units.pop();
        }
      }
    }
    return unitsToSyllables(units);
  }

  // split units into syllables: [{on: [...cons], co: [...cons]}]. Consonants in a cluster go to the next onset, except
  // the first of a cluster of two or more, unless stop+liquid.
  function unitsToSyllables(units) {
    const nuclei = []; units.forEach((u, i) => { if (typeof u === "object") nuclei.push(i); });
    if (!nuclei.length) return [{ on: units.filter((u) => typeof u === "string"), co: [] }];
    const syl = nuclei.map(() => ({ on: [], co: [] }));
    syl[0].on = units.slice(0, nuclei[0]);
    for (let k = 0; k < nuclei.length; k++) {
      const a = nuclei[k], b = k + 1 < nuclei.length ? nuclei[k + 1] : units.length;
      const cl = units.slice(a + 1, b);
      if (k + 1 === nuclei.length) { syl[k].co = cl; continue; }
      if (cl.length <= 1) syl[k + 1].on = cl;
      else { syl[k].co = [cl[0]]; syl[k + 1].on = cl.slice(1); }
    }
    return syl;
  }

  // Devanagari: consonant letters -> lip class; matras and independent vowels make nuclei.
  const DV_CONS = {};
  "कखगघङचछजझञटठडढणतथदधनयरलवशषसह".split("").forEach((c) => (DV_CONS[c] = c === "व" ? "W" : "N"));
  "पबभ".split("").forEach((c) => (DV_CONS[c] = "B")); DV_CONS["म"] = "M";
  DV_CONS["फ"] = "B";
  const DV_IND = "अआइईउऊऋएऐओऔ", DV_MATRA = "ािीुूृेैोौॉ", VIRAMA = "\u094D", NUKTA = "\u093C", ANUS = "\u0902", CHAND = "\u0901";
  function devSyllables(word) {
    const units = []; const ch = Array.from(word.normalize("NFC"));
    for (let i = 0; i < ch.length; i++) {
      const c = ch[i];
      if (DV_CONS[c]) {
        let cls = DV_CONS[c]; if (ch[i + 1] === NUKTA) { if (c === "फ") cls = "F"; i++; }
        units.push(cls);
        const n = ch[i + 1];
        if (n === VIRAMA) { i++; continue; }                         // conjunct: no vowel
        if (n && DV_MATRA.includes(n)) { units.push({ v: n }); i++; continue; }
        units.push({ v: "a", inherent: true });
      } else if (DV_IND.includes(c)) units.push({ v: c });
      else if (c === ANUS || c === CHAND) units.push("NASAL");
    }
    // inherent schwa is dropped at the end of a word, and in the VC_aCV middle slot
    for (let k = units.length - 1; k >= 0; k--) { const u = units[k]; if (typeof u === "object") { if (u.inherent && units.some((x, j) => j !== k && typeof x === "object")) units.splice(k, 1); break; } }
    for (let k = 2; k < units.length - 2; k++) {
      const u = units[k];
      if (u && u.inherent && typeof units[k - 1] === "string" && typeof units[k - 2] === "object" && typeof units[k + 1] === "string" && typeof units[k + 2] === "object") units.splice(k, 1);
    }
    // anusvara takes the place of the next consonant: lips if followed by p/b/m
    for (let k = 0; k < units.length; k++) if (units[k] === "NASAL") units[k] = units[k + 1] === "B" || units[k + 1] === "M" ? "M" : "N";
    return unitsToSyllables(units);
  }

  const kindOf = (cons) => (cons.includes("B") || cons.includes("M") ? "B" : cons.includes("F") ? "F" : "N");

  /* text -> clauses [{n, bounds:[kind...n-1], start, end}] */
  function phonemize(text) {
    const parts = String(text || "").split(/([.,;:!?\u0964\u2026\n]+)/);
    const clauses = [];
    for (let p = 0; p < parts.length; p += 2) {
      const body = parts[p]; if (!body || !body.trim()) continue;
      const words = body.split(/[\s\-\u2014\u2013"“”()]+/).filter(Boolean);
      const syl = [];
      for (const w of words) {
        const s = DEV.test(w) ? devSyllables(w) : enSyllables(w); if (!s) continue;
        s.forEach((x, i) => syl.push({ on: x.on, co: x.co, wordStart: i === 0 }));
      }
      if (!syl.length) continue;
      const bounds = [];
      for (let i = 0; i + 1 < syl.length; i++) bounds.push(kindOf(syl[i].co.concat(syl[i + 1].on)));
      clauses.push({ n: syl.length, bounds, start: kindOf(syl[0].on), end: kindOf(syl[syl.length - 1].co), startM: syl[0].on.length > 0 && syl[0].on[0] === "M", endM: syl[syl.length - 1].co.length > 0 && syl[syl.length - 1].co.slice(-1)[0] === "M", punct: (parts[p + 1] || "") });
    }
    return clauses;
  }

  // ---------------------------------------------------------------- audio segmentation
  /* frames: [{t,end,o,...}] (10 ms). Returns phrases split at >= gapMs of silence, each with syllable nuclei times. */
  function segment(frames, opt) {
    opt = opt || {};
    const gap = (opt.gapMs || 150) / 1000, n = frames.length, phrases = [];
    let s = -1, lastVoiced = -1;
    const flush = (a, b) => { if (a >= 0 && b >= a) phrases.push(analyse(frames, a, b, opt)); };
    for (let i = 0; i < n; i++) {
      const voiced = frames[i].o >= 0.045;
      if (voiced) { if (s < 0) s = i; else if (frames[i].t - frames[lastVoiced].end > gap) { flush(s, lastVoiced); s = i; } lastVoiced = i; }
    }
    if (s >= 0) flush(s, lastVoiced);
    return phrases;
  }
  function analyse(fr, a, b, opt) {
    const m = [], W = 3; // smooth 30 ms
    for (let i = a; i <= b; i++) { let s = 0, c = 0; for (let k = Math.max(a, i - W); k <= Math.min(b, i + W); k++) { s += fr[k].o; c++; } m.push(s / c); }
    const peaks = [];
    for (let i = 1; i < m.length - 1; i++) if (m[i] >= m[i - 1] && m[i] > m[i + 1] && m[i] > 0.2) peaks.push(i);
    if (m.length > 1 && m[0] > m[1] && m[0] > 0.2) peaks.unshift(0);
    if (m.length > 1 && m[m.length - 1] > m[m.length - 2] && m[m.length - 1] > 0.2) peaks.push(m.length - 1);
    // keep a nucleus only when separated from the previous one by a real dip and >= 90 ms
    const keep = [];
    for (const p of peaks) {
      const prev = keep[keep.length - 1];
      if (prev === undefined) { keep.push(p); continue; }
      let mn = 1, mi = prev; for (let k = prev; k <= p; k++) if (m[k] < mn) { mn = m[k]; mi = k; }
      const dip = Math.min(m[prev], m[p]) - mn;
      if ((p - prev) * 0.01 >= 0.09 && dip > (opt.minDip || 0.1)) keep.push(p);
      else if (m[p] > m[prev]) keep[keep.length - 1] = p;
    }
    const bounds = [];
    for (let k = 1; k < keep.length; k++) { let mn = 9, mi = keep[k - 1]; for (let j = keep[k - 1]; j <= keep[k]; j++) if (m[j] < mn) { mn = m[j]; mi = j; } bounds.push(fr[a + mi].t + 0.005); }
    return { t0: fr[a].t, t1: fr[b].end, n: keep.length, bounds };
  }

  // ---------------------------------------------------------------- alignment
  function createAligner() {
    let clauses = [], ci = 0, lastT = -1, miss = 0;
    const events = [];                     // {t, kind:'B'|'F'|'N', src:'text'}
    const al = { events, clauses: () => clauses };
    al.reset = function () { buf = ""; clauses = []; ci = 0; lastT = -1; miss = 0; events.length = 0; };
    let buf = "";
    /* Streaming fragments: only whole clauses (up to the last punctuation) are phonemized; the tail waits for more text. */
    al.pushFragment = function (joined) {
      buf = joined;
      const m = buf.match(/^[\s\S]*[.,;:!?\u0964\u2026\n]/);
      if (m) { al.pushText(m[0]); buf = buf.slice(m[0].length); }
      else if (buf.length > 110) { const k = buf.lastIndexOf(" "); if (k > 0) { al.pushText(buf.slice(0, k)); buf = buf.slice(k); } }
      return buf;
    };
    /* A new response starts: whatever text the previous one left unmatched is stale and must not shift the next one. */
    al.newTurn = function () { buf = ""; clauses = []; ci = 0; miss = 0; };
    al.flush = function () { if (buf.trim()) al.pushText(buf); buf = ""; };
    al.pushText = function (text) { const c = phonemize(text); if (c.length) { clauses = clauses.concat(c); if (clauses.length > 400) { const d = clauses.length - 400; clauses.splice(0, d); ci = Math.max(0, ci - d); } } };

    /* frames: the whole pending queue. Labels each complete phrase (one followed by a gap) newer than lastT. */
    al.update = function (frames, nowT) {
      if (!frames.length || ci >= clauses.length) return;
      const ph = segment(frames);
      for (let pi = 0; pi < ph.length; pi++) {
        const p = ph[pi];
        if (p.t0 <= lastT) continue;
        const complete = pi < ph.length - 1 || (nowT !== undefined && frames[frames.length - 1].end - p.t1 > 0.16);
        if (!complete) break;
        // match 1..3 clauses against this audio phrase by syllable count (exact), tolerating a skipped clause
        let found = -1, skip = 0, near = -1;
        for (let sk = 0; sk < 3 && found < 0 && ci + sk < clauses.length; sk++) {
          let sum = 0;
          for (let k = 0; k < 3 && ci + sk + k < clauses.length; k++) {
            sum += clauses[ci + sk + k].n;
            if (sum === p.n) { found = k; skip = sk; break; }
            if (sk === 0 && Math.abs(sum - p.n) <= 1 && near < 0) near = k;
            if (sum > p.n + 1) break;
          }
        }
        if (found < 0) {
          lastT = p.t1;
          if (near >= 0) { ci += near + 1; miss = 0; }                      // same words, one syllable miscounted: stay in sync, no hints
          else if (++miss >= 3) { ci++; miss = 0; }
          continue;
        }
        ci += skip;
        miss = 0;
        const grp = clauses.slice(ci, ci + found + 1); ci += found + 1; lastT = p.t1;
        const kinds = []; grp.forEach((c, g) => { if (g) kinds.push(kindOf2(grp[g - 1].end, c.start)); c.bounds.forEach((b) => kinds.push(b)); });
        events.push({ t: p.t0, kind: grp[0].start, edge: "start", nasal: grp[0].startM });
        for (let i = 0; i < p.bounds.length && i < kinds.length; i++) events.push({ t: p.bounds[i], kind: kinds[i] });
        events.push({ t: p.t1, kind: grp[grp.length - 1].end, edge: "end", nasal: grp[grp.length - 1].endM });
        if (events.length > 600) events.splice(0, events.length - 600);
      }
    };
    function kindOf2(a, b) { return a === "B" || b === "B" ? "B" : a === "F" || b === "F" ? "F" : "N"; }
    /* events in the window [t - back, t + fwd] seconds (absolute playback time) */
    al.window = function (t, back, fwd) { return events.filter((e) => e.t >= t - back && e.t <= t + fwd); };
    return al;
  }

  const api = { phonemize, segment, createAligner, enSyllables, devSyllables };
  if (typeof module === "object" && module.exports) module.exports = api; else root.DrishtiLipText = api;
})(typeof window === "undefined" ? globalThis : window);
