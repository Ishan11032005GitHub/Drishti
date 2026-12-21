/* Mesh portrait renderer: the default talking face.
 *
 * Draws the ORIGINAL portrait photo through a triangle mesh whose vertices are displaced by the anatomical field in
 * mesh-face.js (jaw, lips, corners, cheeks, chin, eyelids, brows, head pose). The only synthesized pixels are the
 * mouth interior between the two lips (a procedural ribbon that follows both lip edges exactly), so skin texture,
 * lighting and identity are untouched and there is no boundary between animated and static skin.
 *
 * Speech arrives through the existing DrishtiFace.viseme(open, width, fricative) calls, optionally with look-ahead
 * frames from live-voice.js (DrishtiFace.visemeAhead). face-articulator.js turns those into physically limited,
 * coarticulated lip/jaw motion; the same module drives blinking, gaze, head movement and mood.
 *
 * Failure policy: retry the mesh renderer with back-off first. Only after repeated failures is the previously
 * installed renderer (atlas / legacy shader / still photo) used, so the fallback stays the very last resort. */
(function (root) {
  "use strict";
  const MeshFace = root.DrishtiMeshFace || (typeof require === "function" ? require("./mesh-face.js") : null);
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : 0));

  const PREC = "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n";
  // webcam feel: faint sensor grain (refreshed ~12x/s) and a slow exposure drift, applied identically to skin and mouth interior
  const CAM_GLSL = "uniform vec2 uCam;vec3 cam(vec3 c,vec2 fc){float g=fract(sin(dot(fc+uCam.x,vec2(12.9898,78.233)))*43758.5453);return c*uCam.y*(1.+.02*(g-.5));}";
  const VS_MESH = "attribute vec2 p;attribute vec2 t;varying vec2 vt;void main(){vt=t;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);}";
  const FS_MESH = PREC + CAM_GLSL + "uniform sampler2D T;varying vec2 vt;void main(){gl_FragColor=vec4(cam(texture2D(T,vt).rgb,gl_FragCoord.xy),1.);}";
  const VS_RIB = "attribute vec2 p;attribute vec3 a;varying vec3 va;void main(){va=a;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);}";
  // Mouth interior. va = (t: 0 at the upper lip edge .. 1 at the lower lip edge, gap in image units, |x|/halfWidth)
  const FS_RIB = PREC + CAM_GLSL + [
    "uniform float uLight;uniform float uLipH;uniform float uTuck;uniform vec3 uTeeth;varying vec3 va;",
    "void main(){",
    "  float t=va.x,gap=max(va.y,1e-5),un=clamp(abs(va.z),0.,1.);",
    "  float d=t*gap,dl=(1.-t)*gap,px=.0046;",
    // mouth cavity: deep and dark, a little warmer toward the lower lip, with soft occlusion at the corners
    "  vec3 col=mix(vec3(.07,.03,.028),vec3(.20,.085,.075),smoothstep(.25,1.,t));",
    "  col*=1.-.62*smoothstep(.45,1.,un);",
    "  col*=1.-.55*(1.-smoothstep(0.,.9*uLipH,d));",
    // upper teeth: two large central incisors, smaller laterals, pointed canines and premolars, each a rounded tooth
    // with its own seam, highlight and biting edge; shadowed by the upper lip and hidden at small openings
    "  float vis=smoothstep(.14*uLipH,.5*uLipH,gap);",
    "  float ax=abs(va.z);",
    "  float lo=ax<.25?0.:ax<.44?.25:ax<.62?.44:.62;",
    "  float hi=ax<.25?.25:ax<.44?.44:ax<.62?.62:.76;",
    "  float ti=ax<.25?0.:ax<.44?1.:ax<.62?2.:3.;",
    "  float cu=clamp((ax-lo)/(hi-lo),0.,1.),cm=abs(cu*2.-1.);",
    "  float lenK=ti<.5?1.:ti<1.5?.84:ti<2.5?.95:.78;",
    "  float arch=1.-.35*ax*ax;",
    "  float tooth=mix(min(gap*.42,uLipH*.8),gap*.985,uTuck)*arch*lenK*(1.-.16*pow(cm,3.));",
    "  float hz=1.-smoothstep(.50,.72,ax);",
    "  float up2=(1.-smoothstep(tooth-px*.8,tooth+px*1.1,d))*hz*vis;",
    "  float k=clamp(d/max(tooth,1e-4),0.,1.);",
    "  float seam=1.-.28*(1.-smoothstep(0.,.05,min(cu,1.-cu)));",
    "  float tshade=.48+.52*smoothstep(0.,.6,k);",                                  // upper-lip shadow on the root
    "  float thl=1.+.06*(1.-cm)*(1.-k)+.03*(1.-cm);",                                 // soft highlight down the middle of each tooth
    "  vec3 teeth=uTeeth*tshade*thl*seam*(1.-.18*smoothstep(.7,1.,k))*(1.-.55*smoothstep(.28,.8,ax));",
    "  float big=smoothstep(.45*uLipH,1.3*uLipH,gap);",
    "  teeth=mix(teeth,vec3(.66,.34,.34),(1.-smoothstep(0.,.14,k))*.30*big);",       // gum line
    "  col=mix(col,teeth,up2*(1.-.2*smoothstep(0.,.1*uLipH,d)));",
    // lower teeth: a smaller row rising from the lower lip once the mouth is open wide
    "  float lowT=min(gap*.2,uLipH*.55),wide=smoothstep(1.0*uLipH,1.7*uLipH,gap);",
    "  float lenL=ti<.5?.9:ti<1.5?.86:ti<2.5?.94:.8;",
    "  float lo2=(1.-smoothstep(lowT*lenL-px,lowT*lenL+px*1.6,dl))*(1.-smoothstep(.45,.66,ax))*wide*(1.-uTuck);",
    "  float kl=clamp(dl/max(lowT,1e-4),0.,1.);",
    "  vec3 lteeth=uTeeth*(.38+.26*smoothstep(0.,.7,kl))*seam*(1.-.4*smoothstep(.3,.7,ax));",
    "  col=mix(col,lteeth,lo2);",
    // wet inner lip: a reddish mucosal rim where the lips meet the cavity, with a faint highlight on the lower lip
    "  float rim=smoothstep(.22*uLipH,1.1*uLipH,gap)*(1.-smoothstep(.55,.98,un));",
    "  float rU=(1.-smoothstep(0.,.13*uLipH,d)),rL=(1.-smoothstep(0.,.2*uLipH,dl));",
    "  vec3 mucosa=vec3(.22,.10,.09);",
    "  col=mix(col,mucosa,rU*rim*.2*(1.-up2*.8));",
    "  col=mix(col,mucosa*1.15,rL*rim*.16);",
    "  float hl=exp(-pow((dl-.11*uLipH)/(.045*uLipH),2.))*rim*(1.-un*un);",
    "  col+=vec3(.07,.05,.045)*hl;",
    // tongue: low and soft, only for a wide open mouth
    "  float tg=smoothstep(.55,.95,t)*smoothstep(1.1*uLipH,2.2*uLipH,gap)*(1.-smoothstep(.1,.65,un))*(1.-up2)*(1.-lo2);",
    "  col=mix(col,vec3(.46,.17,.20)*(.8+.2*t),tg*.8);",
    "  gl_FragColor=vec4(cam(col*uLight,gl_FragCoord.xy),1.);}"
  ].join("\n");

  function compile(gl, type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error("shader: " + gl.getShaderInfoLog(s));
    return s;
  }
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("link: " + gl.getProgramInfoLog(p));
    return p;
  }

  /* Estimate how bright the portrait is around the mouth so the synthesized interior and teeth match its lighting. */
  function sampleLight(win, img, lm) {
    try {
      const c = win.document.createElement("canvas"); c.width = c.height = 64;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0, 64, 64);
      const m = lm.mouth, px = Math.round(m.cx * 64), py = Math.round(m.lipY * 64);
      const d = x.getImageData(Math.max(0, px - 12), Math.max(0, py - 14), 24, 10).data;
      let l = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { l += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; }
      return clamp((l / n / 255) / 0.52, 0.68, 1.12);
    } catch (e) { return 0.9; }
  }

  /* One mounted face. Returns an object with draw(controls) and destroy(). */
  function createView(win, host, img, lm) {
    const doc = win.document;
    const mesh = MeshFace.buildMesh(lm);
    const canvas = doc.createElement("canvas");
    const dpr = Math.min(2, win.devicePixelRatio || 1);
    const size = Math.round(clamp(Math.max(host.clientWidth || 384, host.clientHeight || 384) * dpr, 384, 1024));
    canvas.width = canvas.height = size; canvas.className = "avp-canvas"; canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl", { alpha: false, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: false }) ||
      canvas.getContext("experimental-webgl");
    if (!gl) throw new Error("WebGL unavailable");
    const progMesh = program(gl, VS_MESH, FS_MESH), progRib = program(gl, VS_RIB, FS_RIB);
    const pos = new Float32Array(mesh.count * 2);
    const ribPos = new Float32Array(mesh.seamCols.length * 4), ribAttr = new Float32Array(mesh.seamCols.length * 6);
    const useU32 = mesh.count > 65535;
    if (useU32 && !gl.getExtension("OES_element_index_uint")) throw new Error("32-bit indices unavailable");
    const index = useU32 ? mesh.tri : new Uint16Array(mesh.tri);

    const bufPos = gl.createBuffer(), bufTex = gl.createBuffer(), bufIdx = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bufPos); gl.bufferData(gl.ARRAY_BUFFER, pos.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufTex); gl.bufferData(gl.ARRAY_BUFFER, mesh.rest, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    const bufRibPos = gl.createBuffer(), bufRibAttr = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, bufRibPos); gl.bufferData(gl.ARRAY_BUFFER, ribPos.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, bufRibAttr); gl.bufferData(gl.ARRAY_BUFFER, ribAttr.byteLength, gl.DYNAMIC_DRAW);

    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);

    const light = sampleLight(win, img, lm);
    const L = {
      mesh: { cam: gl.getUniformLocation(progMesh, "uCam"), p: gl.getAttribLocation(progMesh, "p"), t: gl.getAttribLocation(progMesh, "t"), T: gl.getUniformLocation(progMesh, "T") },
      rib: { cam: gl.getUniformLocation(progRib, "uCam"), p: gl.getAttribLocation(progRib, "p"), a: gl.getAttribLocation(progRib, "a"),
        light: gl.getUniformLocation(progRib, "uLight"), lipH: gl.getUniformLocation(progRib, "uLipH"),
        tuck: gl.getUniformLocation(progRib, "uTuck"), teeth: gl.getUniformLocation(progRib, "uTeeth") }
    };
    const teeth = [0.80, 0.73, 0.62]; // ivory in the room's light, never bright white (that reads as a cartoon)
    let lost = false, repaired = 0, lastGap = 0;
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); lost = true; });

    function draw(controls) {
      if (lost || gl.isContextLost()) throw new Error("WebGL context lost");
      const c = MeshFace.sanitize(controls, mesh.a);
      repaired = MeshFace.deform(mesh, c, pos);
      gl.viewport(0, 0, size, size);
      const now = win.performance.now(), seed = Math.floor(now / 80) % 997 * 1.37, expo = 1 + 0.008 * Math.sin(now / 4100) + 0.005 * Math.sin(now / 1700 + 1);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      // mouth interior first; the lips are drawn over its edges
      const n = MeshFace.ribbon(mesh, pos, ribPos, ribAttr);
      let maxGap = 0; for (let i = 0; i < n; i += 2) if (ribAttr[i * 3 + 1] > maxGap) maxGap = ribAttr[i * 3 + 1];
      lastGap = maxGap;
      if (maxGap > 0.0006) {
        gl.useProgram(progRib);
        gl.bindBuffer(gl.ARRAY_BUFFER, bufRibPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ribPos);
        gl.enableVertexAttribArray(L.rib.p); gl.vertexAttribPointer(L.rib.p, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, bufRibAttr); gl.bufferSubData(gl.ARRAY_BUFFER, 0, ribAttr);
        gl.enableVertexAttribArray(L.rib.a); gl.vertexAttribPointer(L.rib.a, 3, gl.FLOAT, false, 0, 0);
        gl.uniform2f(L.rib.cam, seed, expo);
        gl.uniform1f(L.rib.light, light); gl.uniform1f(L.rib.lipH, mesh.a.lipH); gl.uniform1f(L.rib.tuck, c.tuck);
        gl.uniform3f(L.rib.teeth, teeth[0], teeth[1], teeth[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, n);
      }
      gl.useProgram(progMesh); gl.uniform2f(L.mesh.cam, seed, expo);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
      gl.enableVertexAttribArray(L.mesh.p); gl.vertexAttribPointer(L.mesh.p, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufTex);
      gl.enableVertexAttribArray(L.mesh.t); gl.vertexAttribPointer(L.mesh.t, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1i(L.mesh.T, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufIdx);
      gl.drawElements(gl.TRIANGLES, index.length, useU32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
    }
    return {
      canvas, mesh, draw, size, get repaired() { return repaired; }, get gap() { return lastGap; },
      destroy() {
        try { const e = gl.getExtension("WEBGL_lose_context"); e && e.loseContext(); } catch (er) { /* ignore */ }
        canvas.remove();
      }
    };
  }

  /* ---------------------------------------------------------------- installer ---------------------------------------------------------------- */
  function install(win) {
    const search = new URLSearchParams(win.location.search).get("portrait");
    if (["legacy", "neural", "atlas"].includes(search)) return;
    const previous = win.DrishtiFace || { stop() {}, preload() {} };
    const Art = root.DrishtiArticulator || (typeof require === "function" ? require("./face-articulator.js") : null);
    let landmarksReq = null, landmarks = null;
    function loadLandmarks() {
      if (!landmarksReq) landmarksReq = win.fetch("faces/landmarks.json?v=1").then(r => (r.ok ? r.json() : {})).then(j => (landmarks = j)).catch(() => (landmarks = {}));
      return landmarksReq;
    }
    const brain = Art.createFaceBrain({ now: () => win.performance.now() });
    let serial = 0, current = null, delegate = null, labClock = null;

    function stop() {
      serial++;
      if (current) { current(); current = null; }
      if (delegate) { delegate.stop(); delegate = null; }
      brain.reset();
      previous.stop();
    }

    async function mount(host, id) {
      stop();
      if (!host) return;
      const img = host.querySelector("img"); if (!img) return;
      const token = serial, savedVisibility = img.style.visibility;
      const alive = () => serial === token && host.isConnected;
      let failures = 0, retry = null, view = null, raf = 0, watchdog = null, heartbeat = 0, presented = false;
      current = () => {
        if (retry != null) win.clearTimeout(retry);
        win.cancelAnimationFrame(raf); if (watchdog != null) win.clearInterval(watchdog);
        view && view.destroy(); view = null;
        img.style.visibility = savedVisibility;
        delete host.dataset.portraitRenderer; delete host.dataset.portraitError; delete host.dataset.portraitFrameMs;
      };
      function teardownView() {
        win.cancelAnimationFrame(raf); if (watchdog != null) { win.clearInterval(watchdog); watchdog = null; }
        view && view.destroy(); view = null; presented = false;
        img.style.visibility = savedVisibility;
      }
      function fail(error) {
        if (!alive()) return;
        teardownView();
        host.dataset.portraitError = String(error && error.message || error).slice(0, 200);
        failures++;
        // Retry the mesh renderer several times with back-off. Only after that does the previous renderer take over.
        if (failures >= 4) {
          host.dataset.portraitRenderer = "fallback";
          delegate = previous; Promise.resolve(previous.mount && previous.mount(host, id));
          return;
        }
        host.dataset.portraitRenderer = "mesh-retrying";
        retry = win.setTimeout(attempt, [150, 600, 2500][failures - 1] || 5000);
      }
      async function attempt() {
        retry = null;
        if (!alive()) return;
        try {
          host.dataset.portraitRenderer = failures ? "mesh-retrying" : "mesh-loading";
          await Promise.all([loadLandmarks(), img.decode ? img.decode().catch(() => {}) : Promise.resolve()]);
          if (!alive()) return;
          const lm = landmarks && landmarks[id]; if (!lm) throw new Error("No landmarks for " + id);
          if (!(img.complete && img.naturalWidth)) throw new Error("Portrait not loaded");
          view = createView(win, host, img, lm);
          brain.configure(view.mesh.a);
          heartbeat = win.performance.now();
          const first = () => {
            host.insertBefore(view.canvas, img); img.style.visibility = "hidden"; presented = true;
            delete host.dataset.portraitError;
          };
          let last = 0, frames = 0;
          const frame = now => {
            if (!alive() || !view) return;
            try {
              const started = win.performance.now(); heartbeat = started;
              const t = labClock !== null ? labClock : now;
              const dt = last ? Math.min(100, t - last) : 16; last = t;
              view.draw(brain.step(t, dt));
              if (!presented) first();
              if (++frames >= 30) failures = 0;
              host.dataset.portraitRenderer = "mesh-active";
              host.dataset.portraitFrameMs = String(Math.round(win.performance.now() - started));
              raf = win.requestAnimationFrame(frame);
            } catch (e) { fail(e); }
          };
          watchdog = win.setInterval(() => {
            if (!alive()) return;
            if (win.document.hidden) { heartbeat = win.performance.now(); return; }
            if (win.performance.now() - heartbeat > (presented ? 3000 : 5000)) fail(new Error("Portrait renderer heartbeat timed out"));
          }, 500);
          raf = win.requestAnimationFrame(frame);
        } catch (e) { fail(e); }
      }
      return attempt();
    }

    const route = name => (...args) => { if (delegate && delegate[name]) return delegate[name](...args); };
    win.DrishtiFace = Object.assign({}, previous, {
      mount, stop,
      preload() { loadLandmarks(); return previous.preload && previous.preload(); },
      mood(m) { brain.mood(m); route("mood")(m); },
      emotion(m) { brain.emotion(m); route("emotion")(m); },
      level(x) { brain.level(x); route("level")(x); },
      viseme(o, w, f) { brain.viseme(o, w, f); route("viseme")(o, w, f); },
      visemeAhead(frames, events) { brain.visemeAhead(frames, events); },
      _lips(w, f) { brain.lips(w, f); route("_lips")(w, f); },
      _pose(o) { brain.viseme(o, 0, 0); route("_pose")(o); },
      _expr() { /* retained for compatibility with visual checks */ },
      // laboratory hooks: drive the renderer with a virtual clock and explicit controls (never used by the app)
      _lab: {
        setClock(ms) { labClock = ms; },
        brain,
        get info() { return current ? { mode: "mesh" } : null; }
      }
    });
  }

  const api = { install, createView };
  if (typeof module === "object" && module.exports) module.exports = api; else install(root);
})(typeof window === "undefined" ? globalThis : window);
