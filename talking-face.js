/* Talking photo faces for the video call. Runs in any modern browser (laptop, tablet, iPad, phone) with WebGL1.
   No AI model runs on the device: mouth, jaw and eye positions were measured once per portrait (faces/landmarks.json).
   A fragment shader opens the mouth, drops the jaw and lifts the upper lip in time with the voice level, draws the
   inside of the mouth (with teeth on wider openings), and blinks the eyes every few seconds. Falls back to the still photo. */
(function () {
  "use strict";
  var VERT = "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
  var FRAG = [
    "precision mediump float;",
    "uniform sampler2D T;uniform vec4 M;uniform vec4 J;uniform float O;uniform vec4 E0;uniform vec4 E1;uniform float B;varying vec2 v;",
    "vec3 tx(vec2 p){return texture2D(T,clamp(p,0.,1.)).rgb;}",
    "vec3 eye(vec3 c,vec2 u,vec4 e){", // e = cx, top, hw, bottom
    "  float hh=max((e.w-e.y)*.5,.002),cy=(e.y+e.w)*.5;vec2 q=(u-vec2(e.x,cy))/vec2(e.z*1.3,hh*2.6);float r=dot(q,q);",
    "  if(B<=0.||r>=1.)return c;float m=1.-smoothstep(.55,1.,r);float lid=e.y-hh*.4+B*(e.w-e.y+hh*.8);",
    "  if(u.y<lid&&u.y>e.y-hh*1.6){vec3 skin=tx(vec2(u.x,e.y-hh*1.9));c=mix(c,skin*.97,m*smoothstep(0.,hh*.35,lid-u.y));}",
    "  float lash=m*B*(1.-smoothstep(0.,hh*.3,abs(u.y-lid)));return mix(c,vec3(.07,.05,.05),lash*.75);}",
    "void main(){vec2 u=v;float cx=M.x,ly=M.y,hw=M.z,mh=M.w,cy=J.x,jw=J.y;",
    "  float o=O*mh*.62;vec2 s=u;bool inM=false;",
    "  if(u.y>=ly){float dep=clamp((u.y-ly)/max(cy-ly,.001),0.,1.);float w=mix(hw*1.05,jw,smoothstep(0.,1.,dep));",
    "    float dx=(u.x-cx)/w;float fx=smoothstep(0.,1.,max(0.,1.-dx*dx));float gy=1.-smoothstep(cy,cy+(cy-ly)*.9,u.y);",
    "    s.y=u.y-o*fx*gy;if(s.y<ly)inM=true;",
    "  }else{float dx=(u.x-cx)/hw;float fu=smoothstep(0.,1.,max(0.,1.-dx*dx));float up=.2*o*fu*(1.-smoothstep(0.,mh*1.1,ly-u.y));",
    "    s.y=u.y+up;if(s.y>ly)inM=true;}",
    "  vec3 c;",
    "  if(inM){float dx=(u.x-cx)/hw;float fm=max(0.,1.-dx*dx);float top=ly-.2*o*fm,bot=ly+o*fm;float t=clamp((u.y-top)/max(bot-top,1e-4),0.,1.);",
    "    c=mix(vec3(.11,.035,.04),vec3(.38,.12,.13),smoothstep(.5,1.,t));",
    "    float teeth=(1.-smoothstep(.16,.3,t))*smoothstep(.3,.6,O)*(1.-smoothstep(.5,.78,abs(dx)));",
    "    c=mix(c,vec3(.84,.8,.74)*(.8+.2*(1.-t)),teeth);c*=.7+.3*fm;",
    "    vec3 lip=tx(vec2(u.x,ly));c=mix(c,lip*.55,smoothstep(.0,.08,.08-min(t,1.-t))*.6);", // soft lip edges
    "  }else c=tx(s);",
    "  c=eye(c,u,E0);c=eye(c,u,E1);gl_FragColor=vec4(c,1.);}"
  ].join("\n");

  var landmarks = null, landmarksReq = null, active = null;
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
    var img = host.querySelector("img");
    loadLandmarks().then(function (all) {
      var lm = all && all[id];
      if (!lm || !img) return;
      var ready = img.complete && img.naturalWidth ? Promise.resolve() : new Promise(function (res, rej) { img.onload = res; img.onerror = rej; });
      return ready.then(function () { start(host, img, lm); });
    }).catch(function (e) { console.warn("[talking-face] using still photo:", e && e.message); });
  }

  function start(host, img, lm) {
    var canvas = document.createElement("canvas");
    var size = Math.min(1024, img.naturalWidth || 768);
    canvas.width = size; canvas.height = size; canvas.className = "avp-canvas"; canvas.setAttribute("aria-hidden", "true");
    var gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: false }) || canvas.getContext("experimental-webgl");
    if (!gl) return; // no WebGL: keep the still photo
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
    var U = {}; ["T", "M", "J", "O", "E0", "E1", "B"].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    var m = lm.mouth, e = lm.eyes;
    gl.uniform1i(U.T, 0);
    gl.uniform4f(U.M, m.cx, m.lipY, m.halfW, Math.max(0.02, m.lower - m.upper));
    gl.uniform4f(U.J, m.chin, m.jawHalfW, m.innerGap, 0);
    gl.uniform4f(U.E0, e[0].cx, e[0].top, e[0].hw, e[0].bottom);
    gl.uniform4f(U.E1, e[1].cx, e[1].top, e[1].hw, e[1].bottom);
    gl.viewport(0, 0, size, size);

    var state = { target: 0, open: 0, blink: 0, nextBlink: performance.now() + 1500 + Math.random() * 2500, blinkStart: 0, raf: 0, dead: false };
    function frame(now) {
      if (state.dead) return;
      state.open += (state.target - state.open) * (state.target > state.open ? 0.5 : 0.28);
      if (state.open < 0.004) state.open = 0;
      if (!state.blinkStart && now >= state.nextBlink) state.blinkStart = now;
      else if (!state.blinkStart && state.nextBlink === Infinity) { state.open = state.target; }
      if (state.blinkStart) {
        var t = (now - state.blinkStart) / 170; // ~170 ms blink
        state.blink = t < 0.5 ? t * 2 : Math.max(0, 2 - t * 2);
        if (t >= 1) { state.blinkStart = 0; state.blink = 0; state.nextBlink = now + 2200 + Math.random() * 4300; }
      }
      gl.uniform1f(U.O, state.open); gl.uniform1f(U.B, state.blink);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      state.raf = requestAnimationFrame(frame);
    }
    host.insertBefore(canvas, img); img.style.visibility = "hidden";
    state.raf = requestAnimationFrame(frame);
    active = {
      level: function (x) { state.target = Math.max(0, Math.min(1, (x - 0.04) * 1.7)); },
      pose: function (open, blink) { state.target = state.open = open; state.blink = blink; state.blinkStart = 0; state.nextBlink = Infinity; }, // for visual checks
      destroy: function () {
        state.dead = true; cancelAnimationFrame(state.raf);
        try { gl.getExtension("WEBGL_lose_context") && gl.getExtension("WEBGL_lose_context").loseContext(); } catch (er) {}
        canvas.remove(); img.style.visibility = "";
      }
    };
  }

  function stop() { if (active) { active.destroy(); active = null; } }

  window.DrishtiFace = {
    mount: mount,
    level: function (x) { if (active) active.level(x); },
    stop: stop,
    _pose: function (open, blink) { if (active) active.pose(open, blink); },
    preload: loadLandmarks
  };
})();
