/* Drishti video call: 8 AI astrologer personalities, each with a face and its own Gemini Live voice.
   Faces are photorealistic AI-generated portraits (people who don't exist) from faces/<id>.webp; see faces/README.md.
   Until a portrait is uploaded, that astrologer falls back to the animated SVG face. Audio comes from live-voice.js. */
(function () {
  "use strict";

  // Same 8 Gemini Live voices and personalities as VOX, as Jeevan Niti astrologers.
  var PERSONAS = [
    { id: "dev", name: "Acharya Dev", voice: "Charon", gender: "male", tag: "Calm & wise", persona: "calm, composed senior Acharya: precise, unhurried, a gentle dry wit and quiet steadiness",
      face: { skin: "#c68b5e", shade: "#a8714a", hair: "#d9d4cc", style: "bald", cloth: "#f3e6c8", cloth2: "#c9822b", iris: "#3b2414", extras: ["tilak", "beard-grey", "rudraksha"] } },
    { id: "arjun", name: "Arjun", voice: "Algieba", gender: "male", tag: "Thoughtful analyst", persona: "smooth and thoughtful: weighs both sides of the chart and explains clearly",
      face: { skin: "#b97a50", shade: "#9a6140", hair: "#1d1410", style: "side", cloth: "#2f4a6b", cloth2: "#e9dcc4", iris: "#2a1a10", extras: ["glasses", "stubble"] } },
    { id: "kabir", name: "Kabir", voice: "Puck", gender: "male", tag: "Upbeat & friendly", persona: "upbeat and playful: light humour, big encouragement, keeps the mood bright",
      face: { skin: "#d4a074", shade: "#b98558", hair: "#2a1c14", style: "curly", cloth: "#d9692a", cloth2: "#f6e3c8", iris: "#3a2516", extras: [] } },
    { id: "vikram", name: "Vikram", voice: "Fenrir", gender: "male", tag: "Bold motivator", persona: "energetic and bold: direct, motivating, loves turning a challenge into a plan",
      face: { skin: "#a86c45", shade: "#8b5636", hair: "#120c09", style: "short", cloth: "#4a235f", cloth2: "#e8b84a", iris: "#22150d", extras: ["beard"] } },
    { id: "sanskriti", name: "Sanskriti", voice: "Sulafat", gender: "female", tag: "Warm & caring", persona: "warm and caring: empathetic, encouraging, notices how the person feels",
      face: { skin: "#c98f63", shade: "#ad754d", hair: "#1a110c", style: "long", cloth: "#8a2f4c", cloth2: "#e8b84a", iris: "#2b190f", extras: ["bindi", "earrings"] } },
    { id: "meera", name: "Meera", voice: "Aoede", gender: "female", tag: "Creative & gentle", persona: "breezy and creative: imaginative, gentle, a little dreamy, uses lovely images",
      face: { skin: "#dcae84", shade: "#c39268", hair: "#3a2418", style: "braid", cloth: "#2f7a6b", cloth2: "#f4dfa6", iris: "#4a2f1c", extras: ["bindi-small", "flower"] } },
    { id: "gauri", name: "Gauri", voice: "Kore", gender: "female", tag: "Clear & decisive", persona: "confident and decisive: the strategist who cuts straight to what to do next",
      face: { skin: "#b5784d", shade: "#97603b", hair: "#140d0a", style: "bun", cloth: "#c0392b", cloth2: "#f0d28c", iris: "#24160e", extras: ["bindi", "studs"] } },
    { id: "tara", name: "Tara", voice: "Leda", gender: "female", tag: "Young & curious", persona: "youthful and curious: friendly, asks good questions, explains things in a fresh modern way",
      face: { skin: "#d9a57a", shade: "#bd8a60", hair: "#2b1a12", style: "bob", cloth: "#e8b84a", cloth2: "#4a235f", iris: "#3a2416", extras: ["studs"] } }
  ];

  function hairBack(f) {
    switch (f.style) {
      case "long": return '<path d="M48 96 C40 40 160 40 152 96 L160 200 C130 214 70 214 40 200 Z" fill="' + f.hair + '"/>';
      case "braid": return '<path d="M52 96 C46 44 154 44 148 96 L150 132 C120 120 80 120 50 132 Z" fill="' + f.hair + '"/>';
      case "bob": return '<path d="M46 100 C40 38 160 38 154 100 L156 142 C136 150 64 150 44 142 Z" fill="' + f.hair + '"/>';
      case "bun": return '<ellipse cx="100" cy="52" rx="22" ry="18" fill="' + f.hair + '"/>';
      default: return "";
    }
  }
  function hairFront(f) {
    switch (f.style) {
      case "bald": return '<path d="M56 92 C54 76 58 66 64 62 L62 96 Z M144 92 C146 76 142 66 136 62 L138 96 Z" fill="' + f.hair + '"/>';
      case "short": return '<path d="M56 84 C54 46 146 42 144 84 C138 66 120 58 100 58 C80 58 62 66 56 84 Z" fill="' + f.hair + '"/>';
      case "side": return '<path d="M55 90 C50 44 150 40 146 88 C140 70 128 60 112 58 C104 66 84 70 62 70 C58 76 56 82 55 90 Z" fill="' + f.hair + '"/>';
      case "curly": return '<g fill="' + f.hair + '"><path d="M54 88 C48 44 152 42 146 88 C140 70 120 62 100 62 C80 62 60 70 54 88 Z"/>' +
        [[62, 62], [76, 50], [92, 44], [108, 44], [124, 50], [138, 62], [56, 76], [144, 76]].map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="11"/>'; }).join("") + "</g>";
      case "long": case "bob": return '<path d="M54 100 C50 44 150 44 146 100 C140 74 124 62 100 60 C78 62 60 74 54 100 Z" fill="' + f.hair + '"/>';
      case "braid": return '<path d="M54 98 C50 46 150 46 146 98 C140 74 124 62 100 61 C78 62 60 74 54 98 Z" fill="' + f.hair + '"/>' +
        '<g fill="' + f.hair + '">' + [0, 1, 2, 3, 4].map(function (i) { return '<ellipse cx="' + (146 - i * 2) + '" cy="' + (118 + i * 16) + '" rx="9" ry="10"/>'; }).join("") + "</g>";
      case "bun": return '<path d="M55 92 C50 44 150 44 145 92 C140 70 124 60 100 59 C76 60 60 70 55 92 Z" fill="' + f.hair + '"/>';
      default: return "";
    }
  }
  function extras(f) {
    var out = { back: "", face: "", top: "" };
    f.extras.forEach(function (x) {
      if (x === "beard") out.face += '<path d="M62 112 C64 150 84 164 100 164 C116 164 136 150 138 112 C132 128 118 138 100 138 C82 138 68 128 62 112 Z" fill="' + f.hair + '"/>';
      if (x === "beard-grey") out.face += '<path d="M62 112 C64 156 84 172 100 172 C116 172 136 156 138 112 C132 130 118 140 100 140 C82 140 68 130 62 112 Z" fill="' + f.hair + '"/><path d="M84 132 C92 128 108 128 116 132" stroke="' + f.hair + '" stroke-width="5" fill="none" stroke-linecap="round"/>';
      if (x === "stubble") out.face += '<path d="M64 112 C66 146 86 156 100 156 C114 156 134 146 136 112 C130 130 116 140 100 140 C84 140 70 130 64 112 Z" fill="' + f.hair + '" opacity=".22"/>';
      if (x === "tilak") out.top += '<path d="M96 62 L96 78 M104 62 L104 78" stroke="#f5efe2" stroke-width="2.4" stroke-linecap="round"/><path d="M100 64 L100 80" stroke="#d1362a" stroke-width="2.6" stroke-linecap="round"/>';
      if (x === "bindi") out.top += '<circle cx="100" cy="76" r="3.4" fill="#b3222f"/>';
      if (x === "bindi-small") out.top += '<circle cx="100" cy="77" r="2.4" fill="#7a1d4e"/>';
      if (x === "glasses") out.top += '<g fill="rgba(255,255,255,.12)" stroke="#2a1f1a" stroke-width="2.6"><rect x="66" y="86" width="28" height="20" rx="7"/><rect x="106" y="86" width="28" height="20" rx="7"/><path d="M94 95 Q100 91 106 95" fill="none"/></g>';
      if (x === "earrings") out.face += '<g fill="#e8b84a"><circle cx="56" cy="122" r="4"/><path d="M52 126 L56 140 L60 126 Z"/><circle cx="144" cy="122" r="4"/><path d="M140 126 L144 140 L148 126 Z"/></g>';
      if (x === "studs") out.face += '<g fill="#f3d27a"><circle cx="56" cy="120" r="3"/><circle cx="144" cy="120" r="3"/></g>';
      if (x === "flower") out.top += '<g transform="translate(140 64)"><circle r="6" fill="#fff6e8"/><circle cx="8" cy="5" r="5" fill="#fff6e8"/><circle cx="-6" cy="7" r="5" fill="#fff6e8"/><circle cx="2" cy="3" r="2.5" fill="#e8b84a"/></g>';
      if (x === "rudraksha") out.back += '<path d="M70 196 Q100 226 130 196" fill="none" stroke="#6b3a22" stroke-width="6" stroke-dasharray="1 7" stroke-linecap="round"/>';
    });
    return out;
  }

  // Animated face. Parts with classes are moved by CSS (blink, sway) and by --talk (mouth).
  function faceSvg(p, small) {
    var f = p.face, ex = extras(f), uid = p.id + (small ? "s" : "");
    return '<svg class="av" viewBox="0 0 200 220" role="img" aria-label="' + p.name + ', AI astrologer" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><radialGradient id="sk' + uid + '" cx="45%" cy="38%" r="70%"><stop offset="0" stop-color="' + f.skin + '"/><stop offset="1" stop-color="' + f.shade + '"/></radialGradient></defs>' +
      '<g class="av-body"><path d="M24 220 C26 178 60 166 100 166 C140 166 174 178 176 220 Z" fill="' + f.cloth + '"/>' +
      '<path d="M84 168 L100 190 L116 168" fill="none" stroke="' + f.cloth2 + '" stroke-width="5" stroke-linejoin="round"/>' + ex.back + "</g>" +
      '<g class="av-head">' + hairBack(f) +
      '<rect x="86" y="140" width="28" height="30" rx="10" fill="' + f.shade + '"/>' +
      '<ellipse cx="57" cy="108" rx="8" ry="12" fill="' + f.shade + '"/><ellipse cx="143" cy="108" rx="8" ry="12" fill="' + f.shade + '"/>' +
      '<path d="M58 96 C58 52 142 52 142 96 L140 118 C136 146 118 160 100 160 C82 160 64 146 60 118 Z" fill="url(#sk' + uid + ')"/>' +
      ex.face +
      '<g class="av-brows" fill="none" stroke="' + (f.style === "bald" ? "#9d958b" : f.hair) + '" stroke-width="3.6" stroke-linecap="round"><path d="M70 84 Q80 78 92 83"/><path d="M108 83 Q120 78 130 84"/></g>' +
      '<g class="av-eyes"><g><ellipse cx="81" cy="96" rx="9" ry="6.2" fill="#fbf6ee"/><circle cx="81" cy="96" r="4.6" fill="' + f.iris + '"/><circle cx="81" cy="96" r="2.2" fill="#0c0705"/><circle cx="82.6" cy="94.4" r="1.2" fill="#fff"/></g>' +
      '<g><ellipse cx="119" cy="96" rx="9" ry="6.2" fill="#fbf6ee"/><circle cx="119" cy="96" r="4.6" fill="' + f.iris + '"/><circle cx="119" cy="96" r="2.2" fill="#0c0705"/><circle cx="120.6" cy="94.4" r="1.2" fill="#fff"/></g></g>' +
      '<path d="M98 100 Q95 116 92 120 Q100 125 108 120" fill="none" stroke="' + f.shade + '" stroke-width="2.6" stroke-linecap="round"/>' +
      (/beard/.test(f.extras.join()) ? '<path d="M82 128 Q100 120 118 128" fill="none" stroke="' + f.hair + '" stroke-width="6" stroke-linecap="round"/>' : "") +
      '<g class="av-mouth"><path class="av-lips" d="M86 134 Q100 130 114 134 Q100 140 86 134 Z" fill="#a4473f"/>' +
      '<g class="av-open"><ellipse cx="100" cy="135" rx="11" ry="7" fill="#3a1414"/><path d="M90 131 Q100 129 110 131 L110 133 Q100 131.5 90 133 Z" fill="#f6efe6"/><ellipse cx="100" cy="139.5" rx="6" ry="2.6" fill="#b4545c"/></g></g>' +
      hairFront(f) + ex.top + "</g></svg>";
  }

  // Photo portraits: preload each one; if it exists, use it instead of the SVG face.
  var photoOk = {}, PHOTO_EXT = [".webp", ".jpg", ".png"];
  function photoUrl(p) { return "faces/" + p.id + (photoOk[p.id] || ".webp") + "?v=2"; }
  function photoHtml(p) {
    return '<div class="avp" role="img" aria-label="' + p.name + ', AI astrologer"><img src="' + photoUrl(p) + '" alt="" decoding="async" draggable="false"></div>';
  }
  function face(p, small) { return photoOk[p.id] ? photoHtml(p) : faceSvg(p, small); }
  function preloadPhotos(onLoad) {
    PERSONAS.forEach(function (p) {
      if (photoOk[p.id]) { onLoad && onLoad(p); return; }
      (function tryExt(i) { // webp first, then jpg, then png
        if (i >= PHOTO_EXT.length) return;
        var img = new Image();
        img.onload = function () { photoOk[p.id] = PHOTO_EXT[i]; onLoad && onLoad(p); };
        img.onerror = function () { tryExt(i + 1); };
        img.src = "faces/" + p.id + PHOTO_EXT[i] + "?v=2";
      })(0);
    });
  }

  var KEY = "drishti.videoPersona";
  function chosen() { try { return localStorage.getItem(KEY) || "sanskriti"; } catch (e) { return "sanskriti"; } }

  function buildPicker() {
    var d = document.createElement("dialog");
    d.id = "vcPicker"; d.className = "vc-picker";
    d.setAttribute("aria-label", "Choose your AI astrologer for a video call");
    d.innerHTML = '<div class="vc-head"><div><h2>Video call with an AI astrologer</h2><p>Choose who you would like to talk to. Every astrologer is an AI with its own voice and style.</p></div>' +
      '<button type="button" class="vc-x" aria-label="Close">✕</button></div>' +
      '<div class="vc-grid">' + PERSONAS.map(function (p) {
        return '<button type="button" class="vc-card" data-id="' + p.id + '" aria-pressed="' + (p.id === chosen()) + '">' +
          '<span class="vc-face">' + face(p, true) + '<span class="vc-ai">AI</span></span>' +
          '<strong>' + p.name + '</strong><small>' + p.tag + '</small></button>';
      }).join("") + "</div>" +
      '<button type="button" class="vc-start"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm13 3 5-3v10l-5-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><span></span></button>' +
      '<p class="vc-note">You talk by voice; the astrologer answers on screen. AI guidance only, not a guaranteed prediction.</p>';
    document.body.appendChild(d);
    var label = d.querySelector(".vc-start span");
    function refresh() {
      var id = chosen(), p = PERSONAS.filter(function (x) { return x.id === id; })[0] || PERSONAS[0];
      d.querySelectorAll(".vc-card").forEach(function (c) { c.setAttribute("aria-pressed", String(c.dataset.id === p.id)); });
      label.textContent = "Start video call with " + p.name;
    }
    d.addEventListener("click", function (e) {
      var card = e.target.closest(".vc-card");
      if (card) { try { localStorage.setItem(KEY, card.dataset.id); } catch (er) {} refresh(); }
      if (e.target.closest(".vc-x") || e.target === d) d.close();
      if (e.target.closest(".vc-start")) {
        var p = PERSONAS.filter(function (x) { return x.id === chosen(); })[0] || PERSONAS[0];
        d.close();
        window.DrishtiLive && window.DrishtiLive.start({ video: true, persona: p, faceHtml: face(p, false) });
        // Bring the photo to life: mouth, jaw and blinks driven by the voice (any browser with WebGL; else still photo).
        if (photoOk[p.id] && window.DrishtiFace) window.DrishtiFace.mount(document.querySelector("#lvFace .avp"), p.id);
      }
    });
    refresh();
    preloadPhotos(function (p) { // swap a card to its photo as soon as it loads
      var card = d.querySelector('.vc-card[data-id="' + p.id + '"] .vc-face');
      if (card) card.innerHTML = photoHtml(p) + '<span class="vc-ai">AI</span>';
    });
    return d;
  }

  function open() { (document.getElementById("vcPicker") || buildPicker()).showModal(); }

  function addButton() {
    var voice = document.getElementById("voiceAgentToggle");
    if (!voice || document.getElementById("videoCallToggle")) return;
    var b = document.createElement("button");
    b.type = "button"; b.id = "videoCallToggle"; b.className = "voice-button video-button";
    b.setAttribute("aria-label", "Start a video call with an AI astrologer"); b.title = "Video call";
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm13 3 5-3v10l-5-3"/></svg>';
    b.addEventListener("click", open);
    voice.parentNode.insertBefore(b, voice);
  }

  window.DrishtiVideo = { personas: PERSONAS, faceSvg: faceSvg, face: face, open: open };
  preloadPhotos();
  if (window.DrishtiFace) window.DrishtiFace.preload();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addButton); else addButton();
})();
