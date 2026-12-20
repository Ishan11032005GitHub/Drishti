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
    var chart = chartNow(), utc = chart && chart.utc && new Date(chart.utc);
    if (utc && Number.isFinite(utc.getTime())) return utc;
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

  // Use only the active consultation. Do not search other charts, other sessions,
  // visitor contact data, or assistant-generated messages for a native's birth details.
  function activeId() { try { return session.id; } catch (e) { return null; } }
  // Spoken details are staged per active consultation. Only the confirmed,
  // validated chart is persisted; raw call audio/transcripts are not saved.
  var spokenDrafts = new Map(), spokenRevision = 0;
  function profileIdentity() {
    return JSON.stringify(["name","dob","time","place","latitude","longitude","timeZone","utcOffset"].map(function(k){return state[k];}));
  }
  function spokenDraft() {
    var id=activeId(), d=spokenDrafts.get(id);
    if(d && (d.baseIdentity!==profileIdentity() || Date.now()-d.updatedAt>30*60*1000)){
      spokenDrafts.delete(id);return null;
    }
    return d || null;
  }
  function validSpokenDate(value) {
    if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
    var d=new Date(value+"T00:00:00Z");
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===value && d.getTime()<=Date.now()+86400000 && +value.slice(0,4)>0;
  }
  function validSpokenTime(value) {return typeof value==="string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);}
  function cleanSpokenText(value,limit) {
    if(typeof value!=="string")return "";
    value=value.trim().replace(/\s+/g," ");
    return value.length<=limit && !/[<>\u0000-\u001f]/.test(value)?value:"";
  }
  function spokenResult(d,status,note,extra) {
    var p=d&&d.profile||{},missing=[];
    if(!p.dob)missing.push("date of birth");
    if(!p.time)missing.push("exact birth time");
    if(!p.place)missing.push("birthplace");
    return Object.assign({astrologyMode:"vedic",status:status,profile:{name:p.name||null,dateOfBirth:p.dob||null,birthTime:p.time||null,birthplace:p.place||null},missingRequired:missing,confirmationId:d&&d.confirmationId||null,note:note},extra||{});
  }
  function sameWord(a,b) {return String(a||"").trim().toLocaleLowerCase()===String(b||"").trim().toLocaleLowerCase();}
  function spokenMissing(p) {return !p.dob||!p.time||!p.place;}
  function matchesCity(label,place) {
    var parts=String(label||"").toLocaleLowerCase().split(",").map(function(v){return v.trim();}).filter(Boolean);
    var words=String(place||"").toLocaleLowerCase().split(",").map(function(v){return v.trim();}).filter(Boolean);
    return words.length>0 && parts[0]===words[0] && words.every(function(w){return parts.includes(w);});
  }
  async function resolveSpokenLocation(p) {
    if(sameWord(p.place,state.place)&&Number.isFinite(state.latitude)&&Number.isFinite(state.longitude)&&state.timeZone){
      return {label:state.place,latitude:state.latitude,longitude:state.longitude,timeZone:state.timeZone};
    }
    var query=p.place.split(",")[0].trim();
    var response=await fetch("/api/locations?q="+encodeURIComponent(query),{signal:AbortSignal.timeout(12000)});
    var result=await response.json();
    if(!response.ok||!result.ok)throw Error("Birthplace lookup temporarily unavailable. Retain the details and ask to retry verbally.");
    var candidates=(result.locations||[]).filter(function(x){return !x.approximate && x.latitude!==null && x.longitude!==null && Number.isFinite(Number(x.latitude)) && Number.isFinite(Number(x.longitude)) && Math.abs(Number(x.latitude))<=90 && Math.abs(Number(x.longitude))<=180 && x.timeZone;});
    var seen=new Set(), matches=candidates.filter(function(x){
      if(!matchesCity(x.label,p.place))return false;
      var key=JSON.stringify([x.label,Number(x.latitude),Number(x.longitude),x.timeZone]);
      if(seen.has(key))return false;seen.add(key);return true;
    });
    if(matches.length!==1)return {choices:(matches.length?matches:candidates).slice(0,6).map(function(x){return x.label;})};
    return matches[0];
  }
  // Resolve the local birth moment using the verified IANA zone; reject
  // DST gaps/overlaps instead of guessing a default offset.
  function verifiedSpokenOffset(dob,time,zone) {
    var local=Date.parse(dob+"T"+time+":00Z");
    if(!zone||!Number.isFinite(local))throw Error("Birth timezone or local time is invalid.");
    var fmt=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
    function shown(ms){
      var p=Object.fromEntries(fmt.formatToParts(new Date(ms)).map(function(x){return [x.type,x.value];}));
      return Date.parse(p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute+":"+p.second+"Z");
    }
    var offsets=new Set();
    [-36,-12,0,12,36].forEach(function(hours){var instant=local+hours*3600000;offsets.add((shown(instant)-instant)/3600000);});
    var valid=Array.from(offsets).filter(function(offset){return Number.isFinite(offset)&&shown(local-offset*3600000)===local;});
    if(valid.length!==1)throw Error(valid.length?"That birth time occurred twice due to a clock change. Ask the caller for the unambiguous local birth time or exact UTC offset; do not calculate.":"That local birth time did not occur due to a clock change. Ask the caller to verify the birth time.");
    return valid[0];
  }
  async function saveSpokenBirth(a,call) {
    a=a||{};var id=activeId(), d=spokenDraft();
    if(!id||!call||!call.isCurrent())return {error:"No active voice consultation."};
    if(a.action==="cancel"){spokenDrafts.delete(id);return spokenResult(null,"cancelled","Spoken draft discarded; existing saved birth profile is unchanged.");}
    if(a.subject==="other")return spokenResult(d,"different_native","To keep profiles separate, end this call and start a new consultation for that person. Do not combine their details with the current native.");
    if(a.action==="stage"){
      if(d&&d.saving)return spokenResult(d,"calculating","The confirmed chart is being calculated. Wait for its actual result.");
      var next={}, invalid=[];
      if(a.name!==undefined){next.name=cleanSpokenText(a.name,120);if(!next.name)invalid.push("name");}
      if(a.dateOfBirth!==undefined){if(validSpokenDate(a.dateOfBirth))next.dob=a.dateOfBirth;else invalid.push("date of birth");}
      if(a.birthTime!==undefined){if(validSpokenTime(a.birthTime))next.time=a.birthTime;else invalid.push("exact birth time");}
      if(a.birthplace!==undefined){next.place=cleanSpokenText(a.birthplace,180);if(!next.place)invalid.push("birthplace");}
      if(invalid.length)return spokenResult(d,"invalid_details","Ask the caller to clarify only: "+invalid.join(", ")+". Do not guess.",{invalidFields:invalid});
      var base=d?d.profile:birthProfile().profile;
      if(!a.correction && (d?["name","dob"]:["name","dob","time","place"]).some(function(k){return next[k]&&base[k]&&!sameWord(next[k],base[k]);}))
        return spokenResult(null,"clarify_identity","These details differ from the saved native. Ask whether this is a correction to the same person or another person's chart. Stage with correction=true only if the caller confirms the former.");
      if(!Object.keys(next).length && !Object.keys(base).some(function(k){return ["name","dob","time","place"].includes(k)&&base[k];}))
        return spokenResult(null,"missing_details","Ask the caller for their date of birth, exact local time and birthplace.");
      var p={};["name","dob","time","place"].forEach(function(k){if(next[k]||base[k])p[k]=next[k]||base[k];});
      // A fresh draft is never mixed with a different consultation; a correction
      // of a pending spoken field is allowed after the caller readback.
      d={profile:p,baseIdentity:profileIdentity(),confirmationId:"spoken-"+(++spokenRevision),turn:call.turn,callId:call.callId,updatedAt:Date.now()};
      spokenDrafts.set(id,d);
      return spokenResult(d,spokenMissing(p)?"missing_details":"confirmation_required",spokenMissing(p)?"Ask only the missing required fields aloud; retain the rest.":"Read back the exact date, time including AM/PM and birthplace aloud. Ask the caller for verbal confirmation before calculating.");
    }
    if(a.action!=="confirm")return {error:"Use stage, confirm or cancel."};
    if(!d||spokenMissing(d.profile)||a.confirmationId!==d.confirmationId)return spokenResult(d,"confirmation_required","Stage complete details and read them back before asking for a new verbal confirmation.");
    if(d.callId!==call.callId||call.turn<=d.turn)return spokenResult(d,"confirmation_required","Wait for the caller's explicit spoken confirmation in a later turn. If this is a resumed call, stage and read back the details again.");
    if(d.saving)return spokenResult(d,"calculating","The confirmed chart is being calculated. Wait for the result.");
    d.saving=true;
    try {
      var p=d.profile,loc=await resolveSpokenLocation(p);
      if(!call.isCurrent()||activeId()!==id||spokenDraft()!==d)throw Error("Active consultation or spoken details changed. Do not save this result.");
      if(loc.choices)return spokenResult(d,"clarify_birthplace","Ask the caller to specify the correct city, state or country aloud; then stage the refined birthplace and confirm it.",{choices:loc.choices});
      var offset=verifiedSpokenOffset(p.dob,p.time,loc.timeZone);
      var payload={name:p.name||"",dob:p.dob,time:p.time,place:loc.label,latitude:Number(loc.latitude),longitude:Number(loc.longitude),timeZone:loc.timeZone,utcOffset:offset};
      var j=await post("/api/chart",payload,25000);
      if(!j.chart||!j.chart.ascendant||!j.chart.placements||!j.chart.placements.Sun)throw Error("The calculation did not return a valid chart.");
      if(!call.isCurrent()||activeId()!==id||spokenDraft()!==d)throw Error("Active consultation or spoken details changed during calculation.");
      Object.assign(state,payload,{chart:j.chart,lagna:j.chart.ascendant.sign,sunSign:j.chart.placements.Sun.sign,sign:j.chart.moonSign});
      delete state.lastTransit;session.transitQuery=null;
      spokenDrafts.delete(id);
      if(typeof clearActiveBirthDraft==="function")clearActiveBirthDraft();
      if(typeof persist==="function"){if(typeof nativeSessionTitle==="function")session.title=nativeSessionTitle(state);persist();}
      if(typeof populateProfileForm==="function")populateProfileForm();
      if(typeof renderChartSummary==="function")renderChartSummary();
      if(typeof updateProfileSummary==="function")updateProfileSummary();
      return {astrologyMode:"vedic",status:"saved",birth:birthContext(),calculatedChartContext:context(),note:"Birth details confirmed verbally and chart calculated. Now answer the pending question using this chart and relevant tools, or ask what the caller wants to know."};
    }catch(e){return spokenResult(d,"calculation_unavailable",e.message||"Could not verify the birth chart. Retain the spoken details and offer a verbal retry.");}
    finally{d.saving=false;}
  }

  function birthProfile() {
    var spoken=spokenDraft();
    if(spoken)return {profile:spoken.profile,source:"unconfirmed spoken birth details"};
    var s = state || {}, p = {}, source = "active profile";
    ["name","dob","time","place","timeZone","gender"].forEach(function(k) {
      if (typeof s[k] === "string" && s[k].trim()) p[k] = s[k].trim();
    });
    ["latitude","longitude","utcOffset"].forEach(function(k) {
      if (s[k] !== null && s[k] !== undefined && s[k] !== "" && Number.isFinite(Number(s[k]))) p[k] = Number(s[k]);
    });
    if (!chartNow() && !(p.dob && p.time && p.place)) {
      var draft = typeof getActiveBirthDraft === "function" ? getActiveBirthDraft() : null;
      // A draft may be for a different person. Never combine conflicting identity fields.
      if (draft) {
        var conflict = ["dob","time","place","name"].some(function(k) {
          return p[k] && draft[k] && String(p[k]).toLowerCase() !== String(draft[k]).toLowerCase();
        });
        if (conflict) p = {};
        if (draft.place && draft.place !== p.place) { delete p.latitude; delete p.longitude; delete p.timeZone; delete p.utcOffset; }
        ["name","dob","time","place","latitude","longitude"].forEach(function(k) {
          if (draft[k] !== undefined && draft[k] !== "") p[k] = draft[k];
        });
        source = "active chat birth-detail draft";
      } else if (window.DrishtiBirth && !p.dob && !p.time && !p.place) {
        // Legacy chats may predate structured drafts. Only recover an explicit, complete
        // birth-data statement from the native's own messages; don't parse forecast dates.
        var turns = (session && session.turns || []).slice(-30).reverse();
        for (var i = 0; i < turns.length; i++) {
          if (turns[i].role !== "user") continue;
          var message = String(turns[i].text || "");
          if (!/\b(?:my birth|my dob|i was born|birth details|date of birth|dob|kundli)\b/i.test(message) && (message.match(/,/g)||[]).length < 2) continue;
          var parsed = window.DrishtiBirth.parse(message);
          if (parsed.dob && parsed.time && parsed.place) {
            p = {name:parsed.name||"",dob:parsed.dob,time:parsed.time,place:parsed.place};
            if (parsed.latitude !== undefined && parsed.longitude !== undefined) { p.latitude=parsed.latitude; p.longitude=parsed.longitude; }
            source = "earlier user message (confirm before calculating)";
            break;
          }
        }
      }
    }
    return {profile:p,source:source};
  }
  function birthContext() {
    var data = birthProfile(), p = data.profile, pending=spokenDraft(), c = pending?null:chartNow();
    var missing = [];
    if (!p.dob) missing.push("date of birth");
    if (!p.time) missing.push("exact birth time");
    if (!p.place) missing.push("birthplace");
    return {
      astrologyMode:"vedic", source:data.source, profile:{name:p.name||null,dateOfBirth:p.dob||null,birthTime:p.time||null,birthplace:p.place||null,timeZone:p.timeZone||null,utcOffset:p.place&&p.utcOffset!==undefined?p.utcOffset:null},
      missingRequired:missing, chartAvailable:!!c, completeBirthDetails:missing.length===0,
      ...(pending?{confirmationRequired:true,confirmationId:pending.confirmationId}:{}),
      note:pending?"Spoken birth details are pending. Ask only missing fields, or read back and confirm aloud via save_spoken_birth_details before using a chart.":c?"Use this active profile and its calculated chart; do not ask for known fields.":data.source.indexOf("confirm before")>=0?"Read back these earlier user-supplied values and confirm/save them before calculating.":missing.length?"Read back known values when asked; request only missing fields.":"All required birth fields are already available. Calculate from the active details if a chart is needed; don't ask the caller to repeat them."
    };
  }
  function context() {
    var data = birthContext(), c = data.chartAvailable?chartNow():null, p = data.profile, lines = [], s = state;
    lines.push("ACTIVE BIRTH PROFILE (" + data.source + "):");
    lines.push("Name: " + (p.name || "not supplied") + "; Date of birth: " + (p.dateOfBirth || "not supplied") + "; Exact local birth time: " + (p.birthTime || "not supplied") + "; Birthplace: " + (p.birthplace || "not supplied") + (p.timeZone ? "; Birth timezone: " + p.timeZone : "") + ".");
    lines.push("Required birth fields missing: " + (data.missingRequired.join(", ") || "none") + ". Calculated natal chart: " + (data.chartAvailable ? "available" : "not yet available") + ".");
    if (!c) return lines.join("\n");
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
      if (s.lastTransit && String(s.lastTransit.targetUtc || "").slice(0, 10) === isoDay(new Date())) lines.push("Saved transit snapshot for " + s.lastTransit.targetUtc + " UTC: " + transitLines(s.lastTransit).join("; "));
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

  /* Today's sky from the ephemeris, ready before every call (with or without a birth chart). */
  var sky = { text: "", at: 0 };
  function localNow() { var o = Number(state && state.utcOffset != null ? state.utcOffset : 5.5), l = new Date(Date.now() + o * 3600000).toISOString(); return { date: l.slice(0, 10), time: l.slice(11, 16) }; }
  function skyBody(date, time) {
    var b = transitRequestBody(date, time);
    if (!Number.isFinite(Number(b.latitude)) || !Number.isFinite(Number(b.longitude)) || b.latitude == null || b.longitude == null) { b.place = "New Delhi, India"; b.latitude = 28.6139; b.longitude = 77.209; b.utcOffset = 5.5; }
    if (!chartNow()) b.natalReferenceSigns = undefined;
    return b;
  }
  function skyPositions(t) { return Object.entries(t.placements || {}).map(function (e) { var p = e[1]; return e[0] + " in " + p.sign + " " + Number(p.degree || 0).toFixed(1) + "°" + (p.longitudeSpeed < 0 ? " (retrograde)" : ""); }); }
  async function refreshSky() {
    if (sky.text && Date.now() - sky.at < 20 * 60000) return sky.text;
    var now = localNow(), j = await post("/api/transits", skyBody(now.date, now.time), 15000);
    sky = { text: "Calculated " + now.date + " " + now.time + " (Swiss Ephemeris, sidereal Lahiri): " + skyPositions(j.transit).join("; ") + ".", at: Date.now() };
    return sky.text;
  }
  function getSky() { return sky.text; }
  // refreshed lazily: live-voice awaits refreshSky() before each call (cached for 20 minutes)
  async function generalSky(date, time, error) { // no chart yet: real positions, but no houses and nothing personal
    var j = await post("/api/transits", skyBody(date, time), 18000), t = j.transit;
    return { calculated: true, personal: false, astrologyMode: "vedic", zodiac: "sidereal", source: t.engine, date: date, time: time,
      positions: Object.fromEntries(Object.entries(t.placements || {}).map(function (e) { return [e[0], { sign: e[1].sign, degree: e[1].degree, retrograde: e[1].longitudeSpeed < 0 }]; })),
      note: "General sky only: no birth chart yet (" + String(error && error.message || "").slice(0, 200) + "). State these signs exactly; make no personal prediction until the chart is calculated." };
  }

  var chartRequests = new Map();
  async function needChart() {
    if (spokenDraft()) throw new Error("Spoken birth details are pending. Use save_spoken_birth_details to collect missing fields or confirm verbally before calculating.");
    if (chartNow()) return chartNow();
    var data = birthProfile(), p = data.profile, details = birthContext(), id = activeId();
    if (details.missingRequired.length) throw new Error("Birth details already in context: " + JSON.stringify(details.profile) + ". Ask only for: " + details.missingRequired.join(", ") + ".");
    if (data.source.indexOf("confirm before") >= 0) throw new Error("Birth details found in earlier chat; read them back and ask the caller to confirm/save them verbally using save_spoken_birth_details before calculating. Do not ask them to repeat the information.");
    if (!id) throw new Error("No active consultation.");
    var identity = JSON.stringify(p), key = id + ":" + identity;
    if (chartRequests.has(key)) return chartRequests.get(key);
    var request = (async function() {
      var location = p.place, lat = p.latitude, lon = p.longitude, zone = p.timeZone, offset = p.utcOffset;
      // Profiles selected in the birth form already contain coordinates and timezone.
      // If only an exact city label is saved, resolve it without guessing between cities.
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || (!zone && !Number.isFinite(offset))) {
        var query = p.place.split(",")[0].trim();
        var response = await fetch("/api/locations?q=" + encodeURIComponent(query), {signal:AbortSignal.timeout(12000)});
        var result = await response.json();
        if (!response.ok || !result.ok) throw new Error("I have the birth details, but could not verify the birthplace location. Ask the caller to retry or clarify the location aloud.");
        var words = p.place.toLowerCase().split(",").map(function(x){return x.trim();}).filter(Boolean);
        var matches = (result.locations||[]).filter(function(x){
          var label = String(x.label||"").toLowerCase().split(",").map(function(y){return y.trim();});
          return !x.approximate && label[0]===words[0] && words.every(function(w){return label.indexOf(w)>=0;});
        });
        if (matches.length!==1) throw new Error("Birth details are known, but the birthplace is ambiguous. Ask the caller to specify the correct city, state or country aloud and stage it with save_spoken_birth_details.");
        var found=matches[0]; location=found.label;lat=Number(found.latitude);lon=Number(found.longitude);zone=found.timeZone;
        if (!Number.isFinite(lat)||!Number.isFinite(lon)||!zone) throw new Error("Birth details are known, but location/timezone could not be verified. Ask for the exact birthplace aloud.");
      }
      if (zone && typeof offsetForTimeZone==="function") offset=offsetForTimeZone(p.dob,p.time,zone);
      if (!Number.isFinite(offset)) throw new Error("Birth details are known, but the birth timezone needs verbal clarification before calculating.");
      var payload = {name:p.name||"",dob:p.dob,time:p.time,place:location,latitude:lat,longitude:lon,timeZone:zone||"",utcOffset:offset};
      var j=await post("/api/chart",payload,25000);
      if (!j.chart || !j.chart.ascendant || !j.chart.placements || !j.chart.placements.Sun) throw new Error("Birth details are known, but the chart calculation did not return a valid chart.");
      // A delayed calculation must never overwrite or reveal a different native's chart.
      if (activeId()!==id || JSON.stringify(birthProfile().profile)!==identity) throw new Error("Active birth profile changed during calculation. Start the reading with the new profile.");
      Object.assign(state,payload,{chart:j.chart,lagna:j.chart.ascendant.sign,sunSign:j.chart.placements.Sun.sign,sign:j.chart.moonSign});
      delete state.lastTransit;
      if (typeof clearActiveBirthDraft==="function") clearActiveBirthDraft();
      if (typeof persist==="function") { if (typeof nativeSessionTitle==="function") session.title=nativeSessionTitle(state); persist(); }
      if (typeof populateProfileForm==="function") populateProfileForm();
      if (typeof renderChartSummary==="function") renderChartSummary();
      if (typeof updateProfileSummary==="function") updateProfileSummary();
      return j.chart;
    })();
    chartRequests.set(key,request);
    try { return await request; } finally { chartRequests.delete(key); }
  }
  async function post(url, body, timeout) {
    var r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...(timeout?{signal:AbortSignal.timeout(timeout)}:{}) });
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
    get_birth_context: async function() { return birthContext(); },
    save_spoken_birth_details: saveSpokenBirth,
    get_natal_chart: async function() {
      await needChart();
      return {astrologyMode:"vedic",birth:birthContext(),calculatedChartContext:context()};
    },
    analyze_event: async function (a) {
      await needChart();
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
      await needChart();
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
      if (!validDate(a.date)) throw new Error("Date must be YYYY-MM-DD.");
      var time = /^\d{2}:\d{2}$/.test(a.time || "") ? a.time : "12:00";
      try { await needChart(); } catch (err) { return generalSky(a.date, time, err); }
      var j = await post("/api/transits", transitRequestBody(a.date, time), 18000);
      var t = j.transit;
      return { calculated: true, astrologyMode: "vedic", zodiac: "sidereal", source: t.engine, conventions: t.conventions, date: a.date, time: time, targetUtc: t.targetUtc, calculatedAtUtc: j.calculatedAtUtc, sidereal: true,
        positions: Object.fromEntries(Object.entries(t.placements || {}).map(function (entry) { var n = entry[0], p = entry[1]; return [n, { sign: p.sign, degree: p.degree, retrograde: p.longitudeSpeed < 0, houseFromNatalLagna: p.natalLagnaHouse, houseFromNatalMoon: p.natalMoonHouse, houseFromNatalSun: p.natalSunHouse, aspectedHousesFromNatalLagna: impactedHouses(n, p.natalLagnaHouse), aspectedHousesFromNatalMoon: impactedHouses(n, p.natalMoonHouse) }]; })),
        transitMoonNakshatra: t.nakshatra ? t.nakshatra.name : undefined, natalChart: { lagna: chartNow().ascendant.sign, moon: chartNow().moonSign },
        dashaOnThatDate: (function () { var d = dashaAt(new Date(a.date + "T12:00:00Z")); return d ? { mahadasha: d.mahadasha, antardasha: d.antardasha, pratyantardasha: d.pratyantardasha } : undefined; })() };
    },
    get_transit_timeline: async function (a) {
      await needChart();
      if (!validDate(a.startDate) || !validDate(a.endDate)) throw new Error("Dates must be YYYY-MM-DD.");
      var planets = (Array.isArray(a.planets) ? a.planets : []).map(function (p) { p = String(p); return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase(); }).filter(function (p) { return ALL.indexOf(p) >= 0; });
      var body = transitRequestBody("", ""); body.time = state.time; body.startDate = a.startDate; body.endDate = a.endDate; body.focusPlanets = planets.length ? planets : SLOW;
      var j = await post("/api/transit-timeline", body, 30000);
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
      getSky: getSky, refreshSky: refreshSky,
      getContext: context, getBirthContext: birthContext, getConversationId: activeId, getChatHistory: history, tools: tools,
      getUserName: function () { try { return String(birthContext().profile.name || "").trim(); } catch (e) { return ""; } },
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

