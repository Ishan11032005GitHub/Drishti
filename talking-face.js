/* Talking photo faces for the video call. Runs in any modern browser (laptop, tablet, iPad, phone) with WebGL1.
   No AI model runs on the device: mouth, jaw and eye positions were measured once per portrait (faces/landmarks.json).
   A fragment shader opens the mouth, drops the jaw and lifts the upper lip in time with the supplied viseme, draws the
   inside of the mouth (with teeth on wider openings), and blinks the eyes every few seconds. Falls back to the still photo.
   Expressions: smiles (mouth corners and cheeks lift, eyes narrow a little), eyebrow raises on emphasis, a slight frown
   while thinking, nods, head tilts and a gentle sway. They follow the call state (listening / thinking / speaking) and the voice. */
(function () {
  "use strict";
  var VERT = "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
  var FRAG = [
    "precision mediump float;",
    "uniform sampler2D T;uniform vec4 M;uniform vec4 J;uniform float O;uniform vec4 E0;uniform vec4 E1;uniform float B;uniform vec4 H;uniform vec2 X;uniform vec2 L;uniform vec2 G;uniform vec3 A;varying vec2 v;",
    // L = lip width (+ wide "ee", - rounded "oo"), teeth for "s"/"sh"
    // H = head angle (rad), dx, dy, zoom.  X = smile (0..1), brow raise (-1 frown .. 1 raise)
    "vec2 brow(vec2 u,vec4 e){float dx=(u.x-e.x)/(e.z*1.9);float fx=max(0.,1.-dx*dx);float top=e.y;",
    "  float a=top-e.z*2.3,pk=top-e.z*1.05,b=top-e.z*.18;float fy=u.y<pk?smoothstep(a,pk,u.y):1.-smoothstep(pk,b,u.y);",
    "  return vec2(0.,(X.y*e.z*.34+A.x*e.z*.19*(1.-smoothstep(0.,.9,abs(dx+(e.x<M.x?.45:-.45)))))*fx*fy);}",
    "vec3 tx(vec2 p){return texture2D(T,clamp(p,0.,1.)).rgb;}",
    "vec2 gaze(vec2 u,vec4 e){float hh=max((e.w-e.y)*.5,.002);vec2 q=(u-vec2(e.x,(e.y+e.w)*.5))/vec2(e.z,hh);float w=1.-smoothstep(.15,.95,dot(q,q));return G*vec2(e.z,hh)*w;}",
    "vec3 eye(vec3 c,vec2 u,vec4 e){", // e = cx, top, hw, bottom
    "  float hh=max((e.w-e.y)*.5,.002),cy=(e.y+e.w)*.5;vec2 q=(u-vec2(e.x,cy))/vec2(e.z*1.3,hh*2.6);float r=dot(q,q);",
    "  if(B<=0.||r>=1.)return c;float m=1.-smoothstep(.55,1.,r);float lid=e.y-hh*.4+B*(e.w-e.y+hh*.8);",
    "  if(u.y<lid&&u.y>e.y-hh*1.6){vec3 skin=tx(vec2(u.x,e.y-hh*1.9));c=mix(c,skin*.97,m*smoothstep(0.,hh*.35,lid-u.y));}",
    "  float lash=m*B*(1.-smoothstep(0.,hh*.3,abs(u.y-lid)));return mix(c,vec3(.07,.05,.05),lash*.75);}",
    "void main(){float cx=M.x,ly=M.y,hw=M.z,mh=M.w,cy=J.x,jw=J.y;",
    "  vec2 pv=vec2(cx,cy+(cy-ly)*1.6);float ca=cos(H.x),sa=sin(H.x);vec2 d=(v-pv)/H.w;",
    "  vec2 u=pv+vec2(ca*d.x-sa*d.y,sa*d.x+ca*d.y)+H.yz;", // head pose (rotate about the neck, nod, sway)
    "  u+=brow(u,E0)+brow(u,E1);", // eyebrows
    "  vec2 ce0=vec2(E0.x,E0.w+E0.z*.55),ce1=vec2(E1.x,E1.w+E1.z*.55);",
    "  u.y+=A.y*(E0.z*.16*exp(-dot(u-ce0,u-ce0)/(E0.z*E0.z*.8))+E1.z*.16*exp(-dot(u-ce1,u-ce1)/(E1.z*E1.z*.8)));",
    "  float sd=u.x-cx,side=sd<0.?-1.:1.;vec2 cr=vec2(cx+side*hw,ly);float w1=exp(-dot(u-cr,u-cr)/(hw*hw*.55));",
    "  float w2=exp(-dot(u-cr-vec2(side*hw*.35,-hw*.5),u-cr-vec2(side*hw*.35,-hw*.5))/(hw*hw*2.2));",
    "  u+=X.x*(w1*vec2(-side*hw*.18,hw*.3)+w2*vec2(0.,hw*.11));", // smile: corners up and out, cheeks lift
    "  {float dm=u.x-cx;float mw=exp(-pow((u.y-ly)/(mh*1.6+hw*.55),2.))*(1.-smoothstep(hw*1.15,hw*2.1,abs(dm)));",
    "   u.x=cx+dm/(1.+(L.x>0.?.16:.34)*L.x*mw);}", // lip width: spread for "ee", rounded and narrower for "oo"/"o"
    "  float o=O*mh*.62;vec2 s=u;bool inM=false;",
    "  if(u.y>=ly){float dep=clamp((u.y-ly)/max(cy-ly,.001),0.,1.);float w=mix(hw*1.05,jw,smoothstep(0.,1.,dep));",
    "    float dx=(u.x-cx)/w;float fx=smoothstep(0.,1.,max(0.,1.-dx*dx));float gy=1.-smoothstep(cy,cy+(cy-ly)*.9,u.y);",
    "    s.y=u.y-o*fx*gy;if(s.y<ly)inM=true;",
    "  }else{float dx=(u.x-cx)/hw;float fu=smoothstep(0.,1.,max(0.,1.-dx*dx));float up=.2*o*fu*(1.-smoothstep(0.,mh*1.1,ly-u.y));",
    "    s.y=u.y+up;if(s.y>ly)inM=true;}",
    "  vec3 c;",
    "  if(inM){float dx=(u.x-cx)/hw;float fm=max(0.,1.-dx*dx);float top=ly-.2*o*fm,bot=ly+o*fm;float t=clamp((u.y-top)/max(bot-top,1e-4),0.,1.);",
    "    c=mix(vec3(.11,.035,.04),vec3(.38,.12,.13),smoothstep(.5,1.,t));",
    "    float teeth=(1.-smoothstep(.16,.3,t))*max(smoothstep(.3,.6,O),L.y*.95)*(1.-smoothstep(.5,.78,abs(dx)));",
    "    teeth=max(teeth,L.y*(1.-smoothstep(.55,.85,t))*(1.-smoothstep(.45,.75,abs(dx)))*.9);", // "s"/"sh": teeth together
    "    c=mix(c,vec3(.84,.8,.74)*(.8+.2*(1.-t)),teeth);c*=.7+.3*fm;",
    "    vec3 lip=tx(vec2(u.x,ly));c=mix(c,lip*.55,smoothstep(.0,.08,.08-min(t,1.-t))*.6);", // soft lip edges
    "  }else c=tx(s+gaze(u,E0)+gaze(u,E1));",
    "  c=eye(c,u,E0);c=eye(c,u,E1);gl_FragColor=vec4(c,1.);}"
  ].join("\n");

  var landmarks = null, landmarksReq = null, active = null, mountGeneration = 0;
  function loadLandmarks() {
    if (!landmarksReq) landmarksReq = fetch("faces/landmarks.json?v=1").then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { landmarks = j; return j; }).catch(function () { landmarks = {}; return {}; });
    return landmarksReq;
  }

  function compile(gl, type, src) {
    var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function mount(host, id) {
    stop();
    if (!host) return;
    var generation = mountGeneration;
    var img = host.querySelector("img");
    loadLandmarks().then(function (all) {
      var lm = all && all[id];
      if (!lm || !img) throw Error("Missing portrait or landmarks");
      var ready = img.complete && img.naturalWidth ? Promise.resolve() : new Promise(function (res, rej) { img.onload = res; img.onerror = rej; });
      return ready.then(function () { if (generation === mountGeneration && host.isConnected) start(host, img, lm); });
    }).catch(function (e) { if (generation === mountGeneration) host.dataset.portraitRenderer = "legacy-failed"; console.warn("[talking-face] using still photo:", e && e.message); });
  }

  function start(host, img, lm) {
    var canvas = document.createElement("canvas");
    var size = Math.min(768, img.naturalWidth || 768, Math.max(384, Math.round((host.clientWidth || 384) * Math.min(2, window.devicePixelRatio || 1))));
    canvas.width = size; canvas.height = size; canvas.className = "avp-canvas"; canvas.setAttribute("aria-hidden", "true");
    var gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: false }) || canvas.getContext("experimental-webgl");
    if (!gl) throw Error("WebGL unavailable");
    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    var U = {}; ["T", "M", "J", "O", "E0", "E1", "B", "H", "X", "L", "G", "A"].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    var m = lm.mouth, e = lm.eyes;
    gl.uniform1i(U.T, 0);
    gl.uniform4f(U.M, m.cx, m.lipY, m.halfW, Math.max(0.02, m.lower - m.upper));
    gl.uniform4f(U.J, m.chin, m.jawHalfW, m.innerGap, 0);
    gl.uniform4f(U.E0, e[0].cx, e[0].top, e[0].hw, e[0].bottom);
    gl.uniform4f(U.E1, e[1].cx, e[1].top, e[1].hw, e[1].bottom);
    gl.viewport(0, 0, size, size);

    var state = { target: 0, open: 0, wide: 0, wideT: 0, teeth: 0, teethT: 0, blink: 0, nextBlink: performance.now() + 1500 + Math.random() * 2500, blinkStart: 0, raf: 0, dead: false };
    var ex = expressions(), lastFrame = performance.now(), gx = 0, gy = 0, targetX = 0, targetY = 0, nextGaze = lastFrame + 1800, doubleBlink = false;
    function frame(now) {
      if (state.dead) return;
      var dt = Math.max(0, Math.min(100, now - lastFrame)); lastFrame = now;
      ex.step(now, state.open);
      if (now >= nextGaze) { targetX = (Math.random() - .5) * .16; targetY = (Math.random() - .5) * .12; nextGaze = now + 900 + Math.random() * 2400; }
      gx += (targetX-gx)*(1-Math.exp(-dt/85)); gy += (targetY-gy)*(1-Math.exp(-dt/85));
      gl.uniform2f(U.G,gx,gy);
      state.open += (state.target - state.open) * (1-Math.exp(-dt/(state.target > state.open ? 12 : 18))); // low-lag attack/release for consonant closures
      state.wide += (state.wideT - state.wide) * (1-Math.exp(-dt/10)); state.teeth += (state.teethT - state.teeth) * (1-Math.exp(-dt/8));
      if (state.open < 0.004) state.open = 0;
      if (!state.blinkStart && now >= state.nextBlink) state.blinkStart = now;
      else if (!state.blinkStart && state.nextBlink === Infinity) { state.open = state.target; }
      if (state.blinkStart) {
        var t = (now - state.blinkStart) / 170; // ~170 ms blink
        state.blink = t < 0.38 ? Math.sin(t / .38 * Math.PI / 2) : Math.max(0, Math.cos((t-.38)/.62*Math.PI/2));
        if (t >= 1) { state.blinkStart = 0; state.blink = 0; if (!doubleBlink && Math.random() < .13) { doubleBlink = true; state.nextBlink = now + 140; } else { doubleBlink = false; state.nextBlink = now + 2200 + Math.random() * 4300; } }
      }
      gl.uniform1f(U.O, state.open); gl.uniform1f(U.B, Math.max(state.blink, ex.smile * 0.16 + ex.squint * 0.12));
      gl.uniform4f(U.H, ex.tilt, ex.sway, ex.nod, 1.035 + .002 * Math.sin(now/950)); gl.uniform2f(U.X, ex.smile, ex.brow); gl.uniform3f(U.A, ex.innerBrow, ex.cheek, ex.squint); gl.uniform2f(U.L, state.wide * Math.min(1, state.open * 3 + 0.3), state.teeth);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      state.raf = requestAnimationFrame(frame);
    }
    host.insertBefore(canvas, img); img.style.visibility = "hidden";
    host.dataset.portraitRenderer = "legacy-active";
    state.raf = requestAnimationFrame(frame);
    active = {
      level: function (x) { state.target = Math.max(0, Math.min(1, (x - 0.04) * 1.7)); state.wideT = 0; state.teethT = 0; },
      viseme: function (o, w, f) { state.target = Math.max(0, Math.min(1, o)); state.wideT = Math.max(-1, Math.min(1, w || 0)); state.teethT = Math.max(0, Math.min(1, f || 0)); },
      mood: function (m) { ex.mood(m); },
      emotion: function (m) { ex.emotion(m); },
      expr: function (o) { ex.freeze = o; },
      lips: function (w, f) { state.wideT = state.wide = w; state.teethT = state.teeth = f; }, // visual checks
      pose: function (open, blink) { state.target = state.open = open; state.blink = blink; state.blinkStart = 0; state.nextBlink = Infinity; }, // for visual checks
      destroy: function () {
        state.dead = true; cancelAnimationFrame(state.raf);
        try { gl.getExtension("WEBGL_lose_context") && gl.getExtension("WEBGL_lose_context").loseContext(); } catch (er) {}
        canvas.remove(); img.style.visibility = "";
      }
    };
  }

  // Expression engine: smooth targets driven by the call state and the voice level.
  function expressions() {
    var E = { smile: 0.12, brow: 0, tilt: 0, sway: 0, nod: 0, innerBrow: 0, cheek: 0, squint: 0 }, T = { smile: 0.35, brow: 0, tilt: 0 };
    var mood = "listening", emotion = "neutral", since = performance.now(), last = since, spoke = false, greetUntil = 0;
    var avg = 0, browKick = 0, browCool = 0, nods = [], nextNod = since + 2500, nextSmile = since + 5000, smileUntil = 0, nextLook = since + 4000;
    var phase = Math.random() * 6.28;
    function kickNod(a) { nods.push({ t: performance.now(), a: a }); if (nods.length > 4) nods.shift(); }
    E.mood = function (m) {
      if (m === mood) return;
      mood = m; since = performance.now(); browKick = 0; smileUntil = 0;
      if (m === "speaking" && !spoke) { spoke = true; greetUntil = since + 2400; } // warm smile while greeting
      if (m === "listening") nextNod = since + 1200 + Math.random() * 1800;
    };
    E.emotion = function (m) { emotion = m || "neutral";  };
    E.step = function (now, open) {
      if (E.freeze) { for (var key in E.freeze) E[key] = E.freeze[key]; return; } // for visual checks only
      var dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now;
      // targets by state
      if (mood === "thinking") { T.smile = 0.06; T.brow = -0.12; T.tilt = 0.035; }
      else if (mood === "speaking") { T.smile = now < greetUntil ? 0.40 : 0.10; T.brow = 0; T.tilt = 0.01 * Math.sin(now / 1900 + phase); }
      else { T.smile = now < smileUntil ? 0.30 : 0.12; T.brow = 0.12; T.tilt = -0.02 + 0.012 * Math.sin(now / 2600 + phase); }
      if (mood === "speaking") {
        if (emotion === "concerned") { T.smile = 0.04; T.brow = -0.38; T.tilt = 0.025; }
        else if (emotion === "bright") { T.smile = 0.48; T.brow = 0.18; T.tilt = -0.008; }
        else if (emotion === "serious") { T.smile = 0.07; T.brow = -0.22; T.tilt = 0.012; }
        else if (emotion === "curious") { T.smile = 0.24; T.brow = 0.36; T.tilt = -0.028; }
        else if (emotion === "warm") { T.smile = 0.36; T.brow = 0.09; }
      }
      // Independent expression channels, inspired by facial action units.
      // These affect only the portrait shader, never speech or visemes.
      var inner = 0, cheek = T.smile * .65, squint = T.smile * .4;
      if (mood === "speaking" && emotion === "concerned") { inner = .65; cheek = 0; squint = .12; }
      else if (mood === "speaking" && emotion === "serious") { inner = -.25; cheek = 0; squint = .18; }
      else if (mood === "speaking" && emotion === "curious") { inner = .35; squint = 0; }
      else if (mood === "thinking") { inner = -.12; squint = .12; }
      E.innerBrow += (inner - E.innerBrow) * (1-Math.exp(-dt*5));
      E.cheek += (cheek - E.cheek) * (1-Math.exp(-dt*4));
      E.squint += (squint - E.squint) * (1-Math.exp(-dt*5));
      // occasional warm smiles
      if (mood === "listening" && emotion !== "concerned" && emotion !== "serious" && now > nextSmile) { smileUntil = now + 1400 + Math.random() * 1200; nextSmile = now + 6000 + Math.random() * 7000; }
      // emphasis: a jump in the voice raises the eyebrows and nods slightly
      avg += (open - avg) * Math.min(1, dt * 2.5);
      if (mood === "speaking" && emotion !== "concerned" && emotion !== "serious" && open > 0.35 && open > avg * 1.7 && now > browCool) { browKick = 0.28; browCool = now + 1400 + Math.random() * 700; if (Math.random() < 0.45) kickNod(0.003); }
      browKick = Math.max(0, browKick - dt * 2.4);
      // attentive nods while listening; a curious brow lift now and then
      if (mood === "listening" && now > nextNod) { kickNod(0.003); nextNod = now + 4200 + Math.random() * 4200; }
      if (mood === "listening" && now > nextLook) { browKick = 0.28; nextLook = now + 5000 + Math.random() * 6000; }
      E.smile += (T.smile - E.smile) * (1-Math.exp(-dt * (mood === "speaking" ? 7 : 3)));
      E.brow += (Math.max(-1, Math.min(1, T.brow + browKick * 0.65)) - E.brow) * Math.min(1, dt * 9);
      E.tilt += (T.tilt - E.tilt) * Math.min(1, dt * 1.6);
      E.sway = 0.004 * Math.sin(now / 2300 + phase) + 0.002 * Math.sin(now / 1100);
      // nods: a small dip of the head that settles back (damped, ~0.6 s)
      var n = 0;
      nods = nods.filter(function (o) { var t = (now - o.t) / 1000; if (t > 1.4) return false; n -= o.a * Math.sin(t * 6.28 / 0.6) * Math.exp(-t / 0.35); return true; });
      E.nod = Math.max(-0.012, Math.min(0.012, n)) + 0.0025 * Math.sin(now / 1700 + phase);
    };
    return E;
  }

  function stop() { mountGeneration++; if (active) { active.destroy(); active = null; } }

  window.DrishtiFace = {
    mount: mount,
    level: function (x) { if (active) active.level(x); },
    mood: function (m) { if (active && active.mood) active.mood(m); },
    emotion: function (m) { if (active && active.emotion) active.emotion(m); },
    viseme: function (o, w, f) { if (active) active.viseme(o, w, f); },
    _lips: function (w, f) { if (active) active.lips(w, f); },
    stop: stop,
    _pose: function (open, blink) { if (active) active.pose(open, blink); },
    _expr: function (o) { if (active && active.expr) active.expr(o); },
    preload: loadLandmarks
  };
})();
