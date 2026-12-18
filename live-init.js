/* Wires the Drishti live voice (VOX engine, Gacrux female voice) into the Vedic chat.
   Supplies the caller's own data (profile, natal chart, dasha, yogas, saved transit reports, memory, chat)
   and live transit tools backed by /api/transits and /api/transit-timeline. Also adds touch-keyboard Enter handling. */
(function () {
  "use strict";
  var SLOW = ["Saturn", "Jupiter", "Rahu", "Ketu", "Mars"];
  var ALL = ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Rahu", "Ketu"];

  /* Vimshottari dasha, computed fresh for any date from the natal Moon and the birth moment.
     Same maths as src/astrology/vimshottari.js. The chart's saved dasha is only correct for the day the chart
     was calculated, which is why calls used to quote stale or wrong periods. */
  var D_ORDER = ["Ketu", "Venus", "Sun", "Moon", "Mars", "Rahu", "Jupiter", "Saturn", "Mercury"];
  var D_YEARS = { Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7, Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17 };
  var YEAR_MS = 365.2425 * 86400000;
  function isoDay(d) { return d.toISOString().slice(0, 10); }
  function birthMoment() {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(state.dob || ""), t = /^(\d{1,2}):(\d{2})/.exec(state.time || "");
    if (!m || !t) return null;
    var local = Date.UTC(+m[1], +m[2] - 1, +m[3], +t[1], +t[2]);
    return new Date(local - Number(state.utcOffset || 0) * 3600000);
  }
  function subperiods(lord, start, end) {
    var dur = end - start, idx = D_ORDER.indexOf(lord), elapsed = 0, out = [];
    for (var i = 0; i < 9; i++) {
      var l = D_ORDER[(idx + i) % 9], s = new Date(start.getTime() + dur * elapsed);
      elapsed += D_YEARS[l] / 120;
      out.push({ lord: l, start: s, end: new Date(start.getTime() + dur * elapsed) });
    }
    return out;
  }
  function mahadashas() {
    var c = chartNow(), birth = birthMoment();
    if (!c || !c.placements || !c.placements.Moon || !birth) return null;
    var moon = c.placements.Moon.longitude, seg = 360 / 27, lord0 = D_ORDER[Math.floor(moon / seg) % 9], progress = (moon % seg) / seg;
    var cursor = new Date(birth.getTime() - progress * D_YEARS[lord0] * YEAR_MS), start = D_ORDER.indexOf(lord0), list = [];
    for (var i = 0; i < 18; i++) {
      var l = D_ORDER[(start + i) % 9], end = new Date(cursor.getTime() + D_YEARS[l] * YEAR_MS);
      list.push({ lord: l, start: cursor, end: end }); cursor = end;
    }
    return list;
  }
  function find(periods, at) { for (var i = 0; i < periods.length; i++) if (at >= periods[i].start && at < periods[i].end) return periods[i]; return null; }
  function serial(p) { return p ? { lord: p.lord, start: isoDay(p.start), end: isoDay(p.end) } : null; }
  function dashaAt(at) {
    var md = find(mahadashas() || [], at); if (!md) return null;
    var ad = find(subperiods(md.lord, md.start, md.end), at), pd = ad && find(subperiods(ad.lord, ad.start, ad.end), at);
    return { mahadasha: serial(md), antardasha: serial(ad), pratyantardasha: serial(pd) };
  }
  function dashaSummary() {
    var list = mahadashas(); if (!list) return "";
    var now = new Date(), cur = dashaAt(now), birth = birthMoment();
    var md = find(list, now);
    var lines = ["VIMSHOTTARI DASHA (calculated for today, " + isoDay(now) + "; this is the ONLY dasha source):",
      "  Running now: Mahadasha " + cur.mahadasha.lord + " (" + cur.mahadasha.start + " to " + cur.mahadasha.end + "), Antardasha " + cur.antardasha.lord + " (" + cur.antardasha.start + " to " + cur.antardasha.end + "), Pratyantardasha " + cur.pratyantardasha.lord + " (" + cur.pratyantardasha.start + " to " + cur.pratyantardasha.end + ").",
      "  All Mahadashas: " + list.filter(function (p) { return p.end > birth && p.start.getFullYear() < birth.getFullYear() + 110; }).map(function (p) { return p.lord + " " + isoDay(p.start < birth ? birth : p.start).slice(0, 7) + " to " + isoDay(p.end).slice(0, 7); }).join("; "),
      "  Antardashas in the current " + md.lord + " Mahadasha: " + subperiods(md.lord, md.start, md.end).map(function (p) { return md.lord + "-" + p.lord + " " + isoDay(p.start) + " to " + isoDay(p.end); }).join("; ")];
    return lines.join("\n");
  }

  function chartNow() { try { return state && state.chart; } catch (e) { return null; } }
  function deg(p) { return typeof p.degree === "number" ? p.degree.toFixed(1) + "°" : ""; }
  function period(d) { return d && d.lord ? d.lord + " (" + [d.start, d.end].filter(Boolean).join(" to ") + ")" : ""; }

  function transitLines(t) {
    return Object.keys(t.placements || {}).map(function (name) {
      var p = t.placements[name];
      return name + " " + p.sign + " " + deg(p) + (p.longitudeSpeed < 0 ? " retrograde" : "") +
        (Number.isInteger(p.natalLagnaHouse) ? ", house " + p.natalLagnaHouse + " from natal Lagna, " + p.natalMoonHouse + " from Moon" : "");
    });
  }
  function eventLine(e) {
    var when = String(e.atLocal || e.atUtc || "").slice(0, 10);
    var what = e.type === "sign-ingress" ? e.planet + " enters " + e.toSign + (e.direction === "retrograde" ? " (retrograde)" : "")
      : e.type === "station" ? e.planet + " stations " + e.state + " in " + e.sign
      : e.type === "natal-conjunction" ? e.planet + " conjoins natal " + e.natalPlanet + " in " + e.sign
      : e.type === "dasha-transition" ? e.level + " of " + e.lord + " begins"
      : e.type === "nakshatra-ingress" ? e.planet + " enters nakshatra " + (e.toNakshatra || e.nakshatra || "")
      : (e.planet || "") + " " + String(e.type || "event").replace(/-/g, " ");
    var houses = e.houses && e.houses.fromNatalLagna ? " (house " + e.houses.fromNatalLagna + " from Lagna)" : "";
    var dasha = e.dasha && e.dasha.mahadasha ? "; dasha " + e.dasha.mahadasha.lord + "/" + (e.dasha.antardasha ? e.dasha.antardasha.lord : "") : "";
    return when + ": " + what + houses + dasha;
  }

  function context() {
    var c = chartNow(); if (!c) return "";
    var lines = [], s = state;
    lines.push("Native: " + [s.name, s.gender, "born " + s.dob + " " + s.time, s.place].filter(Boolean).join(", "));
    lines.push("Lagna " + c.ascendant.sign + " " + deg(c.ascendant) + "; Moon sign " + c.moonSign + "; Nakshatra " + (c.nakshatra ? c.nakshatra.name + " pada " + c.nakshatra.pada : "?"));
    lines.push("Natal planets: " + Object.keys(c.placements || {}).map(function (n) { var p = c.placements[n]; return n + " " + p.sign + " " + deg(p) + " H" + p.house + (p.longitudeSpeed < 0 && n !== "Rahu" && n !== "Ketu" ? " R" : ""); }).join("; "));
    var dash = "";
    try { dash = dashaSummary(); } catch (e) { dash = ""; }
    if (dash) lines.push(dash);
    else { var d = c.dasha || {}; lines.push("Vimshottari dasha as of " + (d.at || "chart date") + ": Mahadasha " + period(d.mahadasha || c.mahadasha) + (d.antardasha ? "; Antardasha " + period(d.antardasha) : "") + ". Use get_dasha for today or any other date."); }
    var lord = c.derived && c.derived.lordships;
    if (lord) lines.push("House lords: " + Object.keys(lord).map(function (p) { return p + " rules " + lord[p].join(","); }).join("; "));
    var yogas = (c.derived && c.derived.yogas) || [];
    if (yogas.length) lines.push("Yogas: " + yogas.slice(0, 8).map(function (y) { return y.name; }).join(", "));
    var d9 = c.divisionalCharts && c.divisionalCharts.D9;
    if (d9 && d9.placements) lines.push("Navamsa (D9): " + Object.keys(d9.placements).map(function (n) { return n + " " + d9.placements[n].sign; }).join("; "));
    try {
      if (s.lastTransit) lines.push("Saved transit snapshot for " + s.lastTransit.targetUtc + " UTC: " + transitLines(s.lastTransit).join("; "));
      var q = session && session.transitQuery;
      if (q && q.timeline) {
        var ev = (q.events || q.timeline.events || []).slice(0, 18).map(eventLine);
        lines.push("Saved transit report" + (q.label ? " \"" + q.label + "\"" : "") + " (" + (q.timeline.startDate || "") + " to " + (q.timeline.endDate || "") + "):" + (ev.length ? "\n  " + ev.join("\n  ") : " no major events"));
      }
      var mem = session && session.memory && session.memory.statements;
      if (mem && mem.length) lines.push("What the native has told us before: " + mem.slice(-10).map(function (m) { return typeof m === "string" ? m : m.text; }).join(" | "));
    } catch (e) {}
    return lines.join("\n").slice(0, 12000);
  }

  function history() {
    try {
      var all = (session.turns || []).concat(session.voiceTurns || []).sort(function (a, b) { return String(a.at || "").localeCompare(String(b.at || "")); });
      return all.slice(-12).map(function (m) { return (m.role === "user" ? "Caller: " : "Drishti: ") + String(m.text || "").split("\n").filter(function(line){return !line.trim().startsWith("**Fine Vimshottari periods (text only):**");}).join(" ").replace(/\s+/g, " ").slice(0, 400); }).join("\n");
    } catch (e) { return ""; }
  }

  function needChart() { if (!chartNow() || !state.dob || !state.time) throw new Error("No birth chart yet. Ask for date, time and place of birth."); }
  async function post(url, body) {
    var r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok || !j.ok) throw new Error(j.error || "Calculation failed (" + r.status + ")");
    return j;
  }
  function validDate(v) { return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v); }

  // Whole-sign Parashari aspects; nodal aspects intentionally unspecified.
  function impactedHouses(planet, house) {
    if (!Number.isInteger(house) || house < 1 || house > 12) return [];
    var offsets = { Sun: [7], Moon: [7], Mercury: [7], Venus: [7], Mars: [4,7,8], Jupiter: [5,7,9], Saturn: [3,7,10] };
    return (offsets[planet] || []).map(function (n) { return (house + n - 2) % 12 + 1; });
  }
  // Vimshottari subdivisions of sidereal longitude; not a full KP cusp engine.
  function stellarLords(longitude) {
    if (!Number.isFinite(longitude)) return null;
    var x = ((longitude % 360) + 360) % 360, width = 360 / 27, index = Math.floor(x / width), fraction = (x - index * width) / width;
    var star = D_ORDER[index % 9], cursor = 0;
    for (var i = 0; i < 9; i++) {
      var sub = D_ORDER[(index + i) % 9]; cursor += D_YEARS[sub] / 120;
      if (fraction < cursor || i === 8) return { nakshatraIndex: index, starLord: star, subLord: sub };
    }
  }
  function planetaryLinks(lord) {
    var c = chartNow(), p = c && c.placements && c.placements[lord];
    if (!p || !Number.isInteger(p.signIndex)) return [];
    return Object.entries(c.placements).filter(function (e) { return e[0] !== lord && Number.isInteger(e[1].signIndex); }).map(function (e) {
      var distance = (e[1].signIndex - p.signIndex + 12) % 12;
      return { planet:e[0], sign:e[1].sign, house:e[1].house, relation:distance === 0 ? "same sign" : [4,8].includes(distance) ? "trinal sign" : distance === 6 ? "opposite sign" : null };
    }).filter(function (e) { return e.relation; });
  }
  function activation(lord) {
    var c = chartNow(), p = c && c.placements && c.placements[lord];
    var owned = c && c.derived && c.derived.lordships && c.derived.lordships[lord];
    if (!p) return null;
    return { planet: lord, occupiedHouse: p.house, ownedHouses: Array.isArray(owned) ? owned : [], aspectedHouses: impactedHouses(lord, p.house), stellarLords: stellarLords(p.longitude), planetaryLinks: planetaryLinks(lord), sign: p.sign };
  }

  function fourLevelEvidence(lord, rule) {
    var p = activation(lord), star = p && p.stellarLords && activation(p.stellarLords.starLord), sub = p && p.stellarLords && activation(p.stellarLords.subLord), subStar = sub && sub.stellarLords && activation(sub.stellarLords.starLord);
    return [p, star, sub, subStar].map(function (a, i) {
      return { step:i+1, role:["planet","star lord","sub lord","sub lord's star lord"][i], planet:a ? a.planet : null, evidence:a ? eventEvidence(rule,[a.occupiedHouse].concat(a.ownedHouses)) : null };
    });
  }
  // User-supplied traditional event catalogue; not a validated predictive model.
  var EVENT_RULES = Object.fromEntries(Object.entries(window.DrishtiPrediction.EVENTS).map(function(e){return [e[0],[e[1][0],e[1][1]]];}));
  function eventEvidence(rule, houses) {
    var unique = Array.from(new Set(houses.filter(function (h) { return Number.isInteger(h) && h >= 1 && h <= 12; })));
    return { activated: unique, supporting: rule[0].filter(function (h) { return unique.includes(h); }), opposing: rule[1].filter(function (h) { return unique.includes(h); }), missingSupporting: rule[0].filter(function (h) { return !unique.includes(h); }) };
  }
  var tools = {
    analyze_event: async function (a) {
      needChart();
      if (!Object.prototype.hasOwnProperty.call(EVENT_RULES, a.event)) throw new Error("Choose a supported event: " + Object.keys(EVENT_RULES).join(", "));
      if (!validDate(a.date)) throw new Error("Date must be YYYY-MM-DD.");
      var rule = EVENT_RULES[a.event], results = await Promise.allSettled([tools.get_dasha({date:a.date}), tools.get_transits({date:a.date})]);
      if(results[0].status!=="fulfilled")throw results[0].reason;
      var d=results[0].value, t=results[1].status==="fulfilled"?results[1].value:{positions:{},date:a.date,unavailable:true};
      var levels = Object.entries(d.houseActivation).map(function (entry) {
        var p = entry[1]; return { level: entry[0], activation: p, evidence: p ? eventEvidence(rule, [p.occupiedHouse].concat(p.ownedHouses, p.aspectedHouses)) : null };
      });
      var stellarEvidence = levels.map(function (l) {
        var p = l.activation, stars = p && p.stellarLords;
        return { level:l.level, planet:p, starLord:stars ? activation(stars.starLord) : null, subLord:stars ? activation(stars.subLord) : null };
      });
      var combined = eventEvidence(rule, levels.flatMap(function (l) { return l.evidence ? l.evidence.activated : []; }));
      var transits = Object.entries(t.positions).map(function (entry) {
        var p = entry[1]; return { planet: entry[0], sign: p.sign, occupiedHouse: p.houseFromNatalLagna, aspectedHouses: p.aspectedHousesFromNatalLagna, evidence: eventEvidence(rule, [p.houseFromNatalLagna].concat(p.aspectedHousesFromNatalLagna)) };
      }).filter(function (p) { return p.evidence.supporting.length || p.evidence.opposing.length; });
      var predictionEvidence = window.DrishtiPrediction.build({chart:chartNow(),event:a.event,dasha:{at:a.date,mahadasha:d.mahadasha,antardasha:d.antardasha,pratyantardasha:d.pratyantardasha},transit:t,unavailable:t.unavailable});
      return { predictionEvidence:predictionEvidence, event:a.event, date:a.date, rules:{supporting:rule[0], opposing:rule[1]}, dasha:d, levels:levels, stellarEvidence:stellarEvidence, fourLevelEvidence:levels.map(function(l){return {level:l.level,steps:l.activation ? fourLevelEvidence(l.activation.planet,rule) : []};}), combined:combined, relevantTransits:transits, limitation:"Whole-sign Parashari activation compared with user-supplied Nadi event rules; four-level evidence uses whole-sign houses and is not a complete KP/Four-Step calculation, not a probability or guaranteed outcome. Empty opposing group means unspecified." };
    },
    get_jyotish_sources: async function(a) {
      return {sources:window.DrishtiPrediction.referenceSources(a.topic),note:"Curated summaries and linked source sections, not full-text retrieval or verified quotations."};
    },
    get_dasha: async function (a) {
      needChart();
      var date = validDate(a.date) ? a.date : isoDay(new Date());
      var at = new Date(date + "T12:00:00Z"), birth = birthMoment();
      if (!birth || at < birth) throw new Error("Date precedes birth.");
      var d = dashaAt(at);
      if (!d) throw new Error("No dasha for that date (before birth or too far ahead).");
      var md = find(mahadashas(), at);
      return { date: date, mahadasha: d.mahadasha, antardasha: d.antardasha, pratyantardasha: d.pratyantardasha,
        houseActivation: { mahadasha: activation(d.mahadasha.lord), antardasha: d.antardasha ? activation(d.antardasha.lord) : null, pratyantardasha: d.pratyantardasha ? activation(d.pratyantardasha.lord) : null },
        antardashasInThisMahadasha: subperiods(md.lord, md.start, md.end).map(function (p) { return md.lord + "-" + p.lord + " " + isoDay(p.start) + " to " + isoDay(p.end); }) };
    },
    get_transits: async function (a) {
      needChart();
      if (!validDate(a.date)) throw new Error("Date must be YYYY-MM-DD.");
      var time = /^\d{2}:\d{2}$/.test(a.time || "") ? a.time : "12:00";
      var j = await post("/api/transits", transitRequestBody(a.date, time));
      var t = j.transit;
      return { calculated: true, astrologyMode: "vedic", zodiac: "sidereal", source: t.engine, conventions: t.conventions, date: a.date, time: time, targetUtc: t.targetUtc, calculatedAtUtc: j.calculatedAtUtc, sidereal: true,
        positions: Object.fromEntries(Object.entries(t.placements || {}).map(function (entry) { var n = entry[0], p = entry[1]; return [n, { sign: p.sign, degree: p.degree, retrograde: p.longitudeSpeed < 0, houseFromNatalLagna: p.natalLagnaHouse, houseFromNatalMoon: p.natalMoonHouse, houseFromNatalSun: p.natalSunHouse, aspectedHousesFromNatalLagna: impactedHouses(n, p.natalLagnaHouse), aspectedHousesFromNatalMoon: impactedHouses(n, p.natalMoonHouse) }]; })),
        transitMoonNakshatra: t.nakshatra ? t.nakshatra.name : undefined, natalChart: { lagna: chartNow().ascendant.sign, moon: chartNow().moonSign },
        dashaOnThatDate: (function () { var d = dashaAt(new Date(a.date + "T12:00:00Z")); return d ? { mahadasha: d.mahadasha, antardasha: d.antardasha, pratyantardasha: d.pratyantardasha } : undefined; })() };
    },
    get_transit_timeline: async function (a) {
      needChart();
      if (!validDate(a.startDate) || !validDate(a.endDate)) throw new Error("Dates must be YYYY-MM-DD.");
      var planets = (Array.isArray(a.planets) ? a.planets : []).map(function (p) { p = String(p); return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); }).filter(function (p) { return ALL.indexOf(p) >= 0; });
      var body = transitRequestBody("", ""); body.time = state.time; body.startDate = a.startDate; body.endDate = a.endDate; body.focusPlanets = planets.length ? planets : SLOW;
      var j = await post("/api/transit-timeline", body);
      var t = j.timeline, events = (t.events || []);
      var predictionEvidence=a.event?window.DrishtiPrediction.build({chart:chartNow(),event:a.event,timeline:t}):null;
      return {
        predictionEvidence:predictionEvidence, calculated: true, astrologyMode: "vedic", zodiac: "sidereal", source: t.engine, conventions: t.conventions, range: t.startDate + " to " + t.endDate, planets: t.focusPlanets,
        natalChart: { lagna: chartNow().ascendant.sign, moon: chartNow().moonSign }, dashaAtStart: t.activeDashaAtStart,
        startPositions: t.startPositions, endPositions: t.endPositions, eventCount: events.length,
        events: events.slice(0, 60).map(function (e) { return { type: e.type, planet: e.planet, atLocal: e.atLocal, fromSign: e.fromSign, toSign: e.toSign, sign: e.sign, direction: e.direction, state: e.state, natalPlanet: e.natalPlanet, houses: e.houses, dasha: e.dasha, summary: eventLine(e) }; }),
        note: events.length > 60 ? "Only the first 60 events are listed; narrow the range for more." : undefined
      };
    }
  };

  if (window.DrishtiLive) {
    window.DrishtiLive.init({ _dashaAt: dashaAt,
      mode: "vedic", apiBase: "", button: "#voiceAgentToggle",
      getContext: context, getChatHistory: history, tools: tools,
      getUserName: function () { try { return String(state.name || "").trim(); } catch (e) { return ""; } },
      getLanguage: function () { try { var el = document.querySelector("#languageMode"); return el ? el.value : (state.language || ""); } catch (e) { return ""; } },
      onTurn: function () { /* call transcripts are not written into the chat */ }
    });
  }

  var box = document.querySelector("#messageInput");
  if (box) {
    var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    box.setAttribute("enterkeyhint", touch ? "enter" : "send");
    box.addEventListener("keydown", function (e) {
      if (e.isComposing || e.keyCode === 229) { if (e.key === "Enter") e.stopImmediatePropagation(); return; }
      if (e.key !== "Enter") { if (/^Arrow/.test(e.key)) e.stopImmediatePropagation(); return; }
      if (touch || e.shiftKey) e.stopImmediatePropagation();
    }, true);
  }
})();
