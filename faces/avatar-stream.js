/* Real-time neural face for the video call (Simli, audio passthrough).
   Gemini stays the voice and brain. live-voice.js forwards each Gemini audio chunk here; Simli returns the
   face video with that same audio in sync over WebRTC. While the avatar is on, live-voice.js mutes its own
   playback so the caller hears one voice. Anything fails -> the mesh face carries on (live-voice.js decides).
   Only astrologer audio is sent to Simli: never caller audio, names, birth details or chat. */
(function (win) {
  "use strict";
  var doc = win.document;
  var SIMLI_WS = "wss://api.simli.ai/compose/webrtc/p2p";
  var A = { active: false, speaking: false, session: null };
  var st = null;

  function api(path, body) {
    var base = (win.DrishtiLiveConfig && win.DrishtiLiveConfig.apiBase) || "";
    return fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}), keepalive: path === "/api/avatar/end" })
      .then(function (r) { return r.json(); });
  }

  // Gemini sends 24 kHz float samples; Simli wants PCM16 at 16 kHz.
  function toPcm16k(samples, rate) {
    var ratio = rate / 16000, n = Math.floor(samples.length / ratio), out = new Int16Array(n);
    for (var i = 0; i < n; i++) {
      var x = i * ratio, j = Math.floor(x), f = x - j;
      var a = samples[j] || 0, b = samples[Math.min(samples.length - 1, j + 1)] || 0;
      var v = a + (b - a) * f; v = v < -1 ? -1 : v > 1 ? 1 : v;
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return out;
  }

  function teardown(reason) {
    var s = st; st = null; A.active = false; A.speaking = false;
    if (!s) return;
    s.closed = true;
    clearTimeout(s.readyTimer);
    try { if (s.ws && s.ws.readyState === 1) s.ws.send("DONE"); } catch (e) {}
    try { if (s.ws && s.ws.readyState < 2) s.ws.close(); } catch (e) {}
    try { if (s.pc) s.pc.close(); } catch (e) {}
    if (s.video) { try { s.video.srcObject = null; } catch (e) {} s.video.remove(); }
    if (s.audio) { try { s.audio.pause(); s.audio.srcObject = null; } catch (e) {} s.audio.remove(); }
    if (s.host) s.host.classList.remove("avs-on");
    if (s.sessionId) {
      var secs = s.startedAt ? Math.round((Date.now() - s.startedAt) / 1000) : 0;
      api("/api/avatar/end", { session: s.sessionId, seconds: secs }).catch(function () {});
    }
    if (reason && s.onFail && !s.failNotified) { s.failNotified = true; try { s.onFail(reason); } catch (e) {} }
  }

  /* Starts a session for persona ("dev" | "gauri") inside host. Resolves true once the face is streaming,
     false when the avatar is off, unavailable or slower than timeoutMs. Never rejects. */
  A.start = function (persona, host, opts) {
    opts = opts || {};
    teardown();
    if (!win.RTCPeerConnection || !win.WebSocket || !host) return Promise.resolve(false);
    var s = st = { host: host, onFail: opts.onFail, closed: false };
    return new Promise(function (resolve) {
      var done = false;
      function finish(ok, why) { if (done) return; done = true; if (!ok) { s.onFail = null; teardown(); } resolve(ok); if (!ok && why) console.info("[Drishti avatar] using built-in face:", why); }
      s.readyTimer = setTimeout(function () { finish(false, "timeout"); }, opts.timeoutMs || 6000);
      api("/api/avatar/token", { persona: persona }).then(function (t) {
        if (s.closed) return finish(false);
        if (!t || !t.ok || !t.token) return finish(false, t && (t.reason || t.error) || "off");
        s.sessionId = t.session;
        var pc = s.pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
        pc.addTransceiver("audio", { direction: "recvonly" });
        pc.addTransceiver("video", { direction: "recvonly" });
        var video = s.video = doc.createElement("video");
        video.className = "avs"; video.autoplay = true; video.muted = true; video.playsInline = true; video.setAttribute("playsinline", "");
        video.setAttribute("aria-hidden", "true");
        var audio = s.audio = doc.createElement("audio"); audio.autoplay = true; audio.hidden = true;
        host.appendChild(video); host.appendChild(audio);
        pc.ontrack = function (e) {
          var stream = e.streams && e.streams[0] ? e.streams[0] : new MediaStream([e.track]);
          if (e.track.kind === "video") video.srcObject = stream; else audio.srcObject = stream;
        };
        pc.onconnectionstatechange = function () { if (/failed|closed/.test(pc.connectionState) && !s.closed) { if (!done) finish(false, "webrtc " + pc.connectionState); else teardown("webrtc " + pc.connectionState); } };
        pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).then(function () {
          return new Promise(function (r) { if (pc.iceGatheringState === "complete") return r(); var t = setTimeout(r, 1500); pc.addEventListener("icegatheringstatechange", function () { if (pc.iceGatheringState === "complete") { clearTimeout(t); r(); } }); });
        }).then(function () {
          if (s.closed) return;
          var ws = s.ws = new WebSocket(SIMLI_WS + "?session_token=" + encodeURIComponent(t.token));
          ws.binaryType = "arraybuffer";
          ws.onopen = function () { ws.send(JSON.stringify({ type: "offer", sdp: pc.localDescription.sdp })); };
          ws.onmessage = function (ev) {
            if (typeof ev.data !== "string") return;
            var m = ev.data;
            if (m.charAt(0) === "{") {
              var j; try { j = JSON.parse(m); } catch (e) { return; }
              if (j.type === "answer" && j.sdp) pc.setRemoteDescription({ type: "answer", sdp: j.sdp }).catch(function () { finish(false, "bad answer"); });
              return;
            }
            if (m === "START") {
              s.startedAt = Date.now();
              var go = function () { if (s.closed) return; host.classList.add("avs-on"); A.active = true; clearTimeout(s.readyTimer); finish(true); };
              Promise.resolve(audio.play()).catch(function () {}).then(function () { return video.play(); }).then(go, go);
            } else if (m === "SPEAK") A.speaking = true;
            else if (m === "SILENT") A.speaking = false;
            else if (/^(ERROR|RATE|CLOSING|STOP)/i.test(m)) { if (!done) finish(false, m.slice(0, 80)); else teardown(m.slice(0, 80)); }
          };
          ws.onclose = function () { if (!s.closed) { if (!done) finish(false, "socket closed"); else teardown("socket closed"); } };
          ws.onerror = function () {};
        }).catch(function (e) { finish(false, "offer " + (e && e.message)); });
      }).catch(function () { finish(false, "token request failed"); });
    });
  };

  // One Gemini audio chunk, as decoded float samples, sent the moment it arrives.
  A.send = function (samples, rate) {
    var s = st; if (!s || !A.active || !s.ws || s.ws.readyState !== 1 || !samples || !samples.length) return;
    try { s.ws.send(toPcm16k(samples, rate || 24000).buffer); } catch (e) {}
  };
  // Caller interrupted: stop the face at once and drop anything queued.
  A.skip = function () { var s = st; A.speaking = false; if (s && s.ws && s.ws.readyState === 1) try { s.ws.send("SKIP"); } catch (e) {} };
  A.close = function () { teardown(); };
  A._toPcm16k = toPcm16k;

  win.DrishtiAvatar = A;
  win.addEventListener("pagehide", function () { teardown(); });
})(window);
