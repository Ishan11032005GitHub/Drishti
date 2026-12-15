/* Wires the Drishti live voice (VOX engine, Charon voice) into the Vedic chat.
   Supplies the caller's own data (profile, natal chart, dasha, yogas, saved transit reports, memory, chat)
   and live transit tools backed by /api/transits and /api/transit-timeline. Also adds touch-keyboard Enter handling. */
(function () {
  "use strict";
  var SLOW = ["Saturn", "Jupiter", "Rahu", "Ketu", "Mars"];
  var ALL = ["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Rahu", "Ketu"];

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
    var d = c.dasha || {};
    lines.push("Vimshottari dasha now: Mahadasha " + period(d.mahadasha || c.mahadasha) + (d.antardasha ? "; Antardasha " + period(d.antardasha) : "") + (d.pratyantardasha ? "; Pratyantardasha " + period(d.pratyantardasha) : ""));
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
      return all.slice(-12).map(function (m) { return (m.role === "user" ? "Caller: " : "Drishti: ") + String(m.text || "").replace(/\s+/g, " ").slice(0, 400); }).join("\n");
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

  var tools = {
    get_transits: async function (a) {
      needChart();
      if (!validDate(a.date)) throw new Error("Date must be YYYY-MM-DD.");
      var time = /^\d{2}:\d{2}$/.test(a.time || "") ? a.time : "12:00";
      var j = await post("/api/transits", transitRequestBody(a.date, time));
      var t = j.transit;
      return { date: a.date, time: time, sidereal: true, positions: transitLines(t), transitMoonNakshatra: t.nakshatra ? t.nakshatra.name : undefined, runningDashaNow: (chartNow().dasha || {}).mahadasha ? chartNow().dasha.mahadasha.lord : undefined };
    },
    get_transit_timeline: async function (a) {
      needChart();
      if (!validDate(a.startDate) || !validDate(a.endDate)) throw new Error("Dates must be YYYY-MM-DD.");
      var planets = (Array.isArray(a.planets) ? a.planets : []).map(function (p) { p = String(p); return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); }).filter(function (p) { return ALL.indexOf(p) >= 0; });
      var body = transitRequestBody("", ""); body.time = state.time; body.startDate = a.startDate; body.endDate = a.endDate; body.focusPlanets = planets.length ? planets : SLOW;
      var j = await post("/api/transit-timeline", body);
      var t = j.timeline, events = (t.events || []);
      return {
        range: t.startDate + " to " + t.endDate, planets: t.focusPlanets,
        dashaAtStart: t.activeDashaAtStart && t.activeDashaAtStart.mahadasha ? t.activeDashaAtStart.mahadasha.lord + "/" + (t.activeDashaAtStart.antardasha ? t.activeDashaAtStart.antardasha.lord : "") : undefined,
        eventCount: events.length, events: events.slice(0, 40).map(eventLine),
        note: events.length > 40 ? "Only the first 40 events are listed; narrow the range for more." : undefined
      };
    }
  };

  if (window.DrishtiLive) {
    window.DrishtiLive.init({
      mode: "vedic", apiBase: "", button: "#voiceAgentToggle",
      getContext: context, getChatHistory: history, tools: tools,
      getUserName: function () { try { return String(state.name || "").trim(); } catch (e) { return ""; } },
      getLanguage: function () { try { var el = document.querySelector("#languageMode"); return el ? el.value : (state.language || ""); } catch (e) { return ""; } },
      onTurn: function (role, text) { try { addMessage(text, role === "user" ? "user" : "guide"); } catch (e) {} }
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
