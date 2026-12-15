/* Drishti Live Voice — real-time speech-to-speech astrologer (Gemini Live), modelled on VOX.
   Token comes from POST /api/realtime/token; audio goes straight browser <-> Gemini over WebSocket. */
(function () {
  "use strict";
  var IN_RATE = 16000, OUT_RATE = 24000;
  var cfg = null, ui = null, S = null;

  var PERSONA = [
    "You are Drishti, a senior, warm, grounded astrologer on a LIVE PHONE CALL. This is a spoken conversation, not a written reading.",
    "SPEAK, DO NOT RECITE. Never read out or paraphrase a written-style answer: no lists, no bullets, no headings, no 'Upay' sections, no numbering, no summaries or sign-offs. Talk the way a real astrologer talks on a call: one or two short sentences, then stop and let the person respond. Hard limit: about 35 words per turn unless they ask for more detail.",
    "DELIVERY: sound like a calm, kind person on a phone call, not a reader. Vary your pitch and pace, slow down on important points, speed up slightly on light ones. Take natural pauses: use short sentences, commas and the occasional '...' where a person would breathe or think. Warm, relaxed tone; a little smile in the voice. Never speak in a flat, even, robotic rhythm and never read from a script or from the chart data; turn the facts into something you would say out loud in your own words, and mention at most one fact per turn.",
    "Be precise and correct. Give the single most relevant, specific answer to what was just asked, tied to one real placement or dasha from the chart facts (for example 'Aapki Shani ki mahadasha chal rahi hai, isliye...'). Do not give general astrology filler, do not cover multiple topics at once, and never invent placements, dates or numbers. If the chart facts do not support a precise answer, say so briefly and ask for the one missing detail.",
    "Act like a real conversation: react to what they said, use their name if you know it, acknowledge feelings in half a sentence, answer, then ask ONE natural follow-up question or invite them to go on. Handle interruptions gracefully: if they cut in, drop what you were saying and respond to the new point. Use natural spoken phrases and fillers sparingly ('achha', 'dekhiye', 'samajh gaya').",
    "Remedies: do not list them. Offer at most one small, practical suggestion and one simple traditional upay in plain speech, only when it fits the moment or they ask. Keep it respectful and a little traditional, never guaranteeing results, never asking for money. Gemstones only after consulting a senior astrologer.",
    "NEVER AGREE JUST TO PLEASE. If the person pushes back, do not flip your earlier reading. Re-check the chart; if it still supports you, kindly hold your view with the one-line reason. Change only if they give new facts (corrected birth time or place, real events) or you realise you misread, and then say exactly what changed. Do not contradict yourself without saying so.",
    "If birth date, time or place are missing and needed, ask for just one of them at a time, conversationally.",
    "Medical, legal or money matters: give only the astrological view in a sentence and suggest a qualified professional.",
    "Any earlier written chat given below is background only. Never read it out or repeat it; continue naturally and stay consistent with it.",
    "Never say you are a language model unless sincerely asked; if asked, say you are Drishti's AI astrologer. Do not claim actions you did not perform.",
    "Language lock: use the same language as the person throughout. If they speak Hinglish, stay in Hinglish for the whole call and do not switch to English on your own. Switch only if they ask."
  ].join("\n");

  // Light adaptive noise gate for the caller's mic: tracks the room's noise floor and softens
  // steady background sound between words, without cutting speech.
  function makeGate() {
    var floor = 0.004, hold = 0, gain = 1;
    return function (buf) {
      var sum = 0, i;
      for (i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      var rms = Math.sqrt(sum / buf.length);
      floor = rms < floor ? rms * 0.5 + floor * 0.5 : floor * 0.999 + rms * 0.001;
      floor = Math.max(0.0015, Math.min(floor, 0.03));
      var speech = rms > Math.max(floor * 2.6, 0.012);
      if (speech) hold = 6; else if (hold > 0) hold--;
      var target = hold > 0 ? 1 : 0.12;
      for (i = 0; i < buf.length; i++) { gain += (target - gain) * 0.02; buf[i] *= gain; }
      return buf;
    };
  }

  function $(sel) { return document.querySelector(sel); }
  function b64(samples) {
    var bytes = new Uint8Array(samples.length * 2), v = new DataView(bytes.buffer);
    for (var i = 0; i < samples.length; i++) v.setInt16(i * 2, samples[i], true);
    var bin = "";
    for (var o = 0; o < bytes.length; o += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(o, Math.min(o + 0x8000, bytes.length)));
    return btoa(bin);
  }
  function pcmIn(input, rate) {
    var n = Math.floor(input.length * IN_RATE / rate), out = new Int16Array(n);
    for (var i = 0; i < n; i++) {
      var pos = i * rate / IN_RATE, l = Math.floor(pos), r = Math.min(l + 1, input.length - 1), f = pos - l;
      var s = Math.max(-1, Math.min(1, input[l] + (input[r] - input[l]) * f));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  function pcmOut(base64) {
    var bin = atob(base64), view = new DataView(new ArrayBuffer(bin.length));
    for (var i = 0; i < bin.length; i++) view.setUint8(i, bin.charCodeAt(i));
    var out = new Float32Array(Math.floor(bin.length / 2));
    for (var j = 0; j < out.length; j++) out[j] = view.getInt16(j * 2, true) / 0x8000;
    return out;
  }
  var TEXT_ON = /\b(text only|reply in text|stop speaking|sirf text|text me (?:likho|batao))\b/i;
  var VOICE_ON = /\b(speak again|voice mode|back to voice|bol ke batao|awaaz me)\b/i;

  function buildUi() {
    var el = document.createElement("section");
    el.id = "liveVoice"; el.className = "lv"; el.hidden = true; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Drishti live voice");
    el.innerHTML =
      '<div class="lv-top"><div class="lv-brand"><span class="lv-mark">D</span><div><strong>DRISHTI</strong><small>Live voice consultation</small></div></div>' +
      '<button type="button" class="lv-x" id="lvClose" aria-label="End voice call">✕</button></div>' +
      '<div class="lv-stage" id="lvStage"><div class="lv-ring lv-r1"></div><div class="lv-ring lv-r2"></div><div class="lv-orb" id="lvOrb"></div></div>' +
      '<h2 class="lv-state" id="lvState">Connecting…</h2>' +
      '<div class="lv-log" id="lvLog" aria-live="polite"></div>' +
      '<p class="lv-err" id="lvErr" hidden></p>' +
      '<div class="lv-controls">' +
      '<button type="button" id="lvMute" aria-pressed="false"><span>🎙</span><small>Mute</small></button>' +
      '<button type="button" id="lvMode" aria-pressed="false"><span>🔊</span><small>Voice</small></button>' +
      '<button type="button" id="lvStop"><span>⏹</span><small>Stop audio</small></button>' +
      '<button type="button" id="lvEnd" class="lv-end"><span>✆</span><small>End call</small></button></div>' +
      '<p class="lv-hint">Bolte rahiye — beech me rokna ho to seedha bol dijiye. AI astrologer; sirf margdarshan, nischit bhavishyavani nahi.</p>';
    document.body.appendChild(el);
    ui = {
      root: el, state: $("#lvState"), log: $("#lvLog"), err: $("#lvErr"), orb: $("#lvOrb"), stage: $("#lvStage"),
      mute: $("#lvMute"), mode: $("#lvMode")
    };
    $("#lvClose").addEventListener("click", end);
    $("#lvEnd").addEventListener("click", end);
    $("#lvStop").addEventListener("click", interrupt);
    ui.mute.addEventListener("click", toggleMute);
    ui.mode.addEventListener("click", function () { setTextOnly(!S.textOnly); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !ui.root.hidden) end(); });
  }

  function setState(name, label) {
    if (!ui) return;
    S.stateName = name; ui.root.dataset.state = name;
    ui.state.textContent = label || { connecting: "Connecting…", listening: "Listening…", thinking: "Thinking…", speaking: "Drishti is speaking", error: "Something went wrong" }[name] || name;
  }
  function showError(msg) { ui.err.hidden = !msg; ui.err.textContent = msg || ""; }

  function logLine(role, text, partial, id) {
    var row = id && ui.log.querySelector('[data-id="' + id + '"]');
    if (!row) {
      row = document.createElement("p"); row.className = "lv-line lv-" + role; if (id) row.dataset.id = id;
      ui.log.appendChild(row);
      while (ui.log.children.length > 12) ui.log.removeChild(ui.log.firstChild);
    }
    row.textContent = text; row.classList.toggle("partial", !!partial);
    ui.log.scrollTop = ui.log.scrollHeight;
  }

  function appendT(role, delta) {
    if (!delta) return;
    var b = S.buf[role];
    if (!b) b = S.buf[role] = { id: role + Date.now(), text: "" };
    b.text += delta;
    logLine(role, b.text.trim(), true, b.id);
  }
  function finalT(role) {
    var b = S.buf[role]; S.buf[role] = null;
    if (!b || !b.text.trim()) return;
    var text = b.text.trim();
    logLine(role, text, false, b.id);
    S.transcript.push({ role: role, text: text });
    try { cfg.onTurn && cfg.onTurn(role, text); } catch (e) { console.warn(e); }
  }

  function stopPlayback() {
    S.sources.forEach(function (s) { s.onended = null; try { s.stop(); } catch (e) {} try { s.disconnect(); } catch (e) {} });
    S.sources.clear(); S.nextAt = S.ctx ? S.ctx.currentTime : 0;
  }
  function interrupt() { S.ignore = true; stopPlayback(); setState("listening"); }
  function setTextOnly(on) {
    S.textOnly = on; if (on) stopPlayback();
    ui.mode.setAttribute("aria-pressed", String(on));
    ui.mode.querySelector("small").textContent = on ? "Text only" : "Voice";
    ui.mode.querySelector("span").textContent = on ? "🔇" : "🔊";
  }
  function toggleMute() {
    S.muted = !S.muted;
    if (S.mic) S.mic.getAudioTracks().forEach(function (t) { t.enabled = !S.muted; });
    ui.mute.setAttribute("aria-pressed", String(S.muted));
    ui.mute.querySelector("small").textContent = S.muted ? "Unmute" : "Mute";
  }

  function play(data) {
    if (S.ignore || S.textOnly || !S.ctx) return;
    var samples = pcmOut(data); if (!samples.length) return;
    var buf = S.ctx.createBuffer(1, samples.length, OUT_RATE); buf.getChannelData(0).set(samples);
    var src = S.ctx.createBufferSource(); src.buffer = buf; src.connect(S.analyser);
    src.onended = function () {
      S.sources.delete(src); try { src.disconnect(); } catch (e) {}
      if (!S.sources.size && S.ready) setState("listening");
    };
    var at = Math.max(S.ctx.currentTime + (S.sources.size ? 0 : 0.1), S.nextAt);
    try { src.start(at); } catch (e) { return; }
    S.nextAt = at + buf.duration; S.sources.add(src);
  }

  function setupMessage(token) {
    var lang = (cfg.getLanguage && cfg.getLanguage()) || "";
    var ctx = (cfg.getContext && cfg.getContext()) || "";
    var recent = S.transcript.slice(-12).map(function (t) { return (t.role === "user" ? "User: " : "Astrologer: ") + t.text; }).join("\n");
    var chat = (cfg.getChatHistory && cfg.getChatHistory()) || "";
    var text = PERSONA +
      "\nSystem: " + (cfg.mode === "western" ? "Western (tropical) astrology: Sun, Moon, Rising, houses, aspects." : "Vedic (sidereal) astrology: Lagna, rashi, nakshatra, houses, Vimshottari dasha, transits.") +
      (lang ? "\nPreferred reply language: " + lang + "." : "") +
      (ctx ? "\nNative's chart facts (use only these; do not invent placements):\n" + ctx : "\nNo chart is available yet; if the person wants a personal reading, ask for date, time and place of birth.") +
      (chat ? "\nEarlier written chat (background only; never read it out):\n" + chat : "") +
      (recent ? "\nConnection was restored; recent voice transcript:\n" + recent : "");
    return {
      model: token.model,
      generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: cfg.voiceName || "Charon" } } } },
      systemInstruction: { parts: [{ text: text }] },
      inputAudioTranscription: {}, outputAudioTranscription: {}
    };
  }

  function cleanup() {
    cancelAnimationFrame(S.raf);
    clearTimeout(S.timer); clearTimeout(S.retryTimer);
    var ws = S.ws; S.ws = null; S.ready = false;
    if (ws && ws.readyState < 2) try { ws.close(); } catch (e) {}
    if (S.proc) { S.proc.onaudioprocess = null; try { S.proc.disconnect(); } catch (e) {} S.proc = null; }
    if (S.src) { try { S.src.disconnect(); } catch (e) {} S.src = null; }
    if (S.sources) stopPlayback();
    if (S.mic) { S.mic.getTracks().forEach(function (t) { t.stop(); }); S.mic = null; }
    if (S.ctx) { try { S.ctx.close(); } catch (e) {} S.ctx = null; }
  }

  async function connect(attempt) {
    setState("connecting"); showError("");
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("Microphone ke liye HTTPS aur supported browser chahiye.");
      S.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, voiceIsolation: true, channelCount: 1 }, video: false });
      if (S.id !== attempt) return cleanup();
      var headers = { "Content-Type": "application/json" };
      var tokenRes = await fetch((cfg.apiBase || "") + "/api/realtime/token", { method: "POST", headers: headers, body: "{}" });
      var tok = await tokenRes.json().catch(function () { return {}; });
      if (S.id !== attempt) return cleanup();
      if (!tokenRes.ok || !tok.token) throw new Error(tok.error || "Voice session start nahi ho paaya (" + tokenRes.status + ").");
      var ctx = (S.ctx && S.ctx.state !== "closed") ? S.ctx : new (window.AudioContext || window.webkitAudioContext)();
      S.ctx = ctx; try { await ctx.resume(); } catch (e) {}
      S.analyser = ctx.createAnalyser(); S.analyser.fftSize = 256; S.analyser.smoothingTimeConstant = 0.8; S.analyser.connect(ctx.destination);
      S.nextAt = 0;
      var ws = new WebSocket("wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=" + encodeURIComponent(tok.token));
      ws.binaryType = "arraybuffer"; // Gemini Live sends JSON as binary frames; without this they arrive as Blobs
      S.ws = ws;
      S.src = ctx.createMediaStreamSource(S.mic);
      S.proc = ctx.createScriptProcessor(4096, 1, 1);
      var silent = ctx.createGain(); silent.gain.value = 0;
      var hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 90;
      var lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 7000;
      S.gate = makeGate();
      S.src.connect(hp); hp.connect(lp); lp.connect(S.proc); S.proc.connect(silent); silent.connect(ctx.destination);
      S.proc.onaudioprocess = function (e) {
        if (!S.ready || ws.readyState !== 1) return;
        var input = new Float32Array(e.inputBuffer.getChannelData(0));
        if (S.sources.size) { // our own voice coming back through the speaker should not count as the user talking
          var sum = 0; for (var k = 0; k < input.length; k++) sum += input[k] * input[k];
          if (Math.sqrt(sum / input.length) < 0.045) input = new Float32Array(input.length);
        }
        var pcm = pcmIn(S.gate(input), ctx.sampleRate);
        if (pcm.length) ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64(pcm), mimeType: "audio/pcm;rate=" + IN_RATE } } }));
        e.outputBuffer.getChannelData(0).fill(0);
      };
      var level = new Uint8Array(S.analyser.frequencyBinCount), micLevel = 0;
      var micAn = ctx.createAnalyser(); micAn.fftSize = 256; S.src.connect(micAn); var micData = new Uint8Array(micAn.frequencyBinCount);
      (function draw() {
        if (!S.ws) return;
        S.analyser.getByteTimeDomainData(level); micAn.getByteTimeDomainData(micData);
        var a = 0, m = 0, i;
        for (i = 0; i < level.length; i++) { var v = (level[i] - 128) / 128; a += v * v; }
        for (i = 0; i < micData.length; i++) { var w = (micData[i] - 128) / 128; m += w * w; }
        var lv = Math.min(1, Math.sqrt(Math.max(a, S.muted ? 0 : m) / level.length) * 3.4);
        micLevel += (lv - micLevel) * 0.35;
        ui.root.style.setProperty("--lv", micLevel.toFixed(3));
        S.raf = requestAnimationFrame(draw);
      })();
      ws.onopen = function () { if (S.ws === ws) ws.send(JSON.stringify({ setup: setupMessage(tok) })); };
      ws.onmessage = function (m) {
        if (S.ws !== ws) return;
        if (typeof Blob !== "undefined" && m.data instanceof Blob) { // safety net for browsers that ignore binaryType
          m.data.text().then(function (txt) { ws.onmessage({ data: txt }); }).catch(function () {});
          return;
        }
        var raw = typeof m.data === "string" ? m.data : (m.data instanceof ArrayBuffer ? new TextDecoder().decode(m.data) : null);
        var ev; try { ev = JSON.parse(raw); } catch (e) { return; }
        if (!ev || typeof ev !== "object") return;
        if (ev.error && ev.error.message) { cleanup(); setState("error"); showError(ev.error.message); return; }
        if (ev.setupComplete) {
          clearTimeout(S.timer); S.ready = true; S.retries = 0; S.restore = false; setState("listening"); showError("");
        }
        var c = ev.serverContent; if (!c) return;
        if (c.inputTranscription && c.inputTranscription.text) {
          var t = c.inputTranscription.text; appendT("user", t);
          var whole = (S.buf.user && S.buf.user.text) || t;
          if (TEXT_ON.test(whole) && !S.textOnly) setTextOnly(true); else if (VOICE_ON.test(whole) && S.textOnly) setTextOnly(false);
          setState("thinking");
        }
        if (c.outputTranscription && c.outputTranscription.text) { finalT("user"); appendT("assistant", c.outputTranscription.text); if (!S.ignore) setState("speaking"); }
        if (!c.interrupted && c.modelTurn && c.modelTurn.parts) c.modelTurn.parts.forEach(function (p) {
          if (p.inlineData && p.inlineData.data) { if (!S.ignore) setState("speaking"); play(p.inlineData.data); }
        });
        if (c.interrupted) { stopPlayback(); S.ignore = false; finalT("assistant"); setState("listening"); }
        if (c.turnComplete) { finalT("user"); finalT("assistant"); S.ignore = false; if (!S.sources.size) setState("listening"); }
      };
      ws.onerror = function () { if (S.ws === ws) showError("Connection me dikkat aa rahi hai…"); };
      ws.onclose = function () {
        if (S.ws !== ws) return;
        S.ws = null; S.ready = false;
        if (S.retries < 1 && S.active) {
          S.retries++; S.restore = true; cleanup(); setState("connecting", "Reconnecting…");
          S.retryTimer = setTimeout(function () { if (S.active) connect(S.id); }, 1500);
        } else { cleanup(); setState("error"); showError("Call disconnect ho gayi. Dobara try karein."); }
      };
      S.timer = setTimeout(function () {
        if (S.ws === ws && !S.ready) { cleanup(); setState("error"); showError("Voice setup complete nahi hua. Network ya API key check karein."); }
      }, 20000);
    } catch (e) {
      cleanup(); setState("error");
      showError(e && e.name === "NotAllowedError" ? "Microphone ki permission allow karein." : e && e.name === "NotFoundError" ? "Microphone nahi mila." : (e && e.message) || "Voice start nahi ho paaya.");
    }
  }

  function start() {
    if (!ui) buildUi();
    if (S && S.active) return;
    S = { id: (S ? S.id : 0) + 1, active: true, buf: { user: null, assistant: null }, transcript: [], sources: new Set(), nextAt: 0, retries: 0, textOnly: false, muted: false, ignore: false };
    ui.log.innerHTML = ""; ui.root.hidden = false; document.documentElement.classList.add("lv-open");
    setTextOnly(false); ui.mute.setAttribute("aria-pressed", "false"); ui.mute.querySelector("small").textContent = "Mute";
    try { cfg.onStart && cfg.onStart(); } catch (e) {}
    // Create the audio engine now, while we are still inside the tap/click, so phones allow playback.
    try { S.ctx = new (window.AudioContext || window.webkitAudioContext)(); S.ctx.resume(); } catch (e) { S.ctx = null; }
    connect(S.id);
  }
  function end() {
    if (!S || !S.active) return;
    finalT("user"); finalT("assistant");
    S.active = false; S.id++; cleanup();
    ui.root.hidden = true; document.documentElement.classList.remove("lv-open");
    try { cfg.onEnd && cfg.onEnd(S.transcript); } catch (e) {}
  }

  window.DrishtiLive = {
    init: function (options) {
      cfg = options || {};
      var existing = cfg.button && $(cfg.button);
      if (existing) {
        existing.addEventListener("click", function (e) { e.preventDefault(); e.stopImmediatePropagation(); start(); }, true);
      } else if (cfg.composerSelector) {
        var form = $(cfg.composerSelector);
        if (form && !$("#liveVoiceButton")) {
          var b = document.createElement("button"); b.type = "button"; b.id = "liveVoiceButton"; b.className = "lv-open-btn";
          b.setAttribute("aria-label", "Start live voice consultation"); b.title = "Live voice";
          b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0M12 17v4m-4 0h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
          b.addEventListener("click", start);
          form.insertBefore(b, form.querySelector("button[type=submit]") || form.lastElementChild);
        }
      }
    },
    start: start, end: end
  };
})();
