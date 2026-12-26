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
 * REALISM PIPELINE (added): the mouth + mesh are rendered into an offscreen framebuffer, then a post chain gives the
 * face cinematic dimension and atmosphere:
 *   - PBR-principle relighting: a normal is derived in screen space from the portrait's own luminance gradient, and a
 *     key/fill + specular + cool rim term shapes the flat photo so it responds to light like a surface.
 *   - Procedural instancing: GPU-instanced drifting motes add depth/atmosphere (ANGLE_instanced_arrays).
 *   - Emissive bloom: half-res bright-pass + separable Gaussian blur, so highlights (eyes, skin, teeth) glow.
 *   - Volumetric light: a radial march over the bloom buffer casts soft god-rays from an overhead source.
 *   - Planar reflection: a mirrored, blurred sample adds an implied reflective glow at the base.
 *   - Color grading: ACES filmic tonemap + teal/orange grade + saturation, temperature and vignette.
 * The whole chain is wrapped: if framebuffers or instancing are unavailable, or any setup throws, the renderer falls
 * back to the ORIGINAL direct-to-screen two-pass draw, so the default face can never break from these effects.
 * Append ?fx=off to disable the post chain (direct draw); the talking logic is byte-for-byte identical either way.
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
  // Mesh fragment: the ORIGINAL textured sample, plus a tunable PBR-principle relight (uRelit=0 reproduces the original
  // exactly). A normal is estimated from the portrait's own luminance gradient (a slightly wide epsilon suppresses photo
  // noise), then shaped by a fixed key/fill light with a soft specular on brighter skin and a cool rim on silhouettes.
  const FS_MESH = PREC + CAM_GLSL + [
    "uniform sampler2D T;uniform float uRelit;uniform vec3 uLightDir;varying vec2 vt;",
    "float lum(vec2 u){vec3 c=texture2D(T,u).rgb;return dot(c,vec3(.299,.587,.114));}",
    "void main(){",
    "  vec3 base=texture2D(T,vt).rgb;",
    "  if(uRelit<=0.001){gl_FragColor=vec4(cam(base,gl_FragCoord.xy),1.);return;}",
    "  float e=.0042;",
    "  float lx=lum(vt+vec2(e,0.))-lum(vt-vec2(e,0.));",
    "  float ly=lum(vt+vec2(0.,e))-lum(vt-vec2(0.,e));",
    "  vec3 n=normalize(vec3(-lx*4.5,-ly*4.5,1.));",
    "  vec3 ld=normalize(uLightDir);",
    "  float dif=max(dot(n,ld),0.);",
    "  vec3 hv=normalize(ld+vec3(0.,0.,1.));",
    "  float sp=pow(max(dot(n,hv),0.),16.)*smoothstep(.28,.72,dot(base,vec3(.3333)));",
    "  float rim=pow(1.-max(n.z,0.),2.6);",
    "  vec3 col=base*(1.+uRelit*(.30*dif-.14*(1.-dif)));",      // key brightens, fill gently darkens the turned-away side
    "  col+=uRelit*sp*vec3(.11,.10,.09);",                      // soft skin/teeth specular
    "  col+=uRelit*rim*vec3(.09,.11,.17)*.55;",                 // cool rim light on edges
    "  gl_FragColor=vec4(cam(col,gl_FragCoord.xy),1.);}"
  ].join("\n");
  const VS_RIB = "attribute vec2 p;attribute vec3 a;varying vec3 va;void main(){va=a;gl_Position=vec4(p.x*2.-1.,1.-p.y*2.,0.,1.);}";
  // Mouth interior. va = (t: 0 at the upper lip edge .. 1 at the lower lip edge, gap in image units, |x|/halfWidth)
  const FS_RIB = PREC + CAM_GLSL + [
    "uniform float uLight;uniform float uLipH;uniform float uTuck;uniform vec3 uTeeth;varying vec3 va;",
    "void main(){",
    "  float t=va.x,gap=max(va.y,1e-5),un=clamp(abs(va.z),0.,1.);",
    "  float d=t*gap,dl=(1.-t)*gap,px=.0046;",
    // mouth cavity: deep and dark, a little warmer toward the lower lip, with soft occlusion at the corners
    "  vec3 col=mix(vec3(.17,.065,.06),vec3(.36,.14,.13),smoothstep(.2,1.,t));",
    "  col*=1.-.4*smoothstep(.5,1.,un);",
    "  col*=1.-.3*(1.-smoothstep(0.,.9*uLipH,d));",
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
    "  float tooth=mix(uLipH*.5,gap*.985,uTuck)*arch*lenK*(1.-.16*pow(cm,3.));",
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
    "  vec3 mucosa=vec3(.42,.19,.18);",
    "  col=mix(col,mucosa,rU*rim*.35*(1.-up2*.8));",
    "  col=mix(col,mucosa*1.1,rL*rim*.45);",
    "  float hl=exp(-pow((dl-.11*uLipH)/(.045*uLipH),2.))*rim*(1.-un*un);",
    "  col+=vec3(.07,.05,.045)*hl;",
    // tongue: low and soft, only for a wide open mouth
    "  float tg=smoothstep(.4,.9,t)*smoothstep(.7*uLipH,1.6*uLipH,gap)*(1.-smoothstep(.15,.7,un))*(1.-up2)*(1.-lo2);",
    "  col=mix(col,vec3(.58,.25,.27)*(.85+.15*t),tg*.85);",
    "  gl_FragColor=vec4(cam(col*uLight,gl_FragCoord.xy),1.);}"
  ].join("\n");

  /* ---- post-process shaders ---- */
  const VS_QUAD = "attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
  // instanced atmosphere motes: one base quad, many procedurally-seeded instances drifting slowly upward
  const VS_PART = [
    "attribute vec2 q;attribute vec2 seed;attribute vec3 data;",   // data = (size, speed, depth 0..1)
    "uniform float uT;varying vec2 vq;varying float vd;",
    "void main(){vq=q;vd=data.z;",
    "  float y=fract(seed.y+uT*data.y*.018);",
    "  float x=fract(seed.x+sin((seed.y*6.283)+uT*.00006)*.035);",
    "  vec2 c=vec2(x,y)*2.-1.;",
    "  gl_Position=vec4(c+q*data.x*(.4+.9*data.z),0.,1.);}"
  ].join("\n");
  const FS_PART = PREC + [
    "varying vec2 vq;varying float vd;",
    "void main(){float r=length(vq);float a=1.-smoothstep(0.,1.,r);a*=a;",
    "  vec3 col=mix(vec3(.95,.72,.42),vec3(.6,.8,1.),vd);",       // warm near, cool far
    "  gl_FragColor=vec4(col*a*(.12+.22*vd),a);}"
  ].join("\n");
  const FS_BRIGHT = PREC + [
    "uniform sampler2D S;uniform float uThresh;varying vec2 uv;",
    "void main(){vec3 c=texture2D(S,uv).rgb;float l=dot(c,vec3(.2126,.7152,.0722));",
    "  float k=max(l-uThresh,0.)/max(l,1e-4);gl_FragColor=vec4(c*k,1.);}"
  ].join("\n");
  const FS_BLUR = PREC + [
    "uniform sampler2D S;uniform vec2 uDir;varying vec2 uv;",
    "void main(){vec3 s=texture2D(S,uv).rgb*.227027;",
    "  s+=texture2D(S,uv+uDir*1.3846).rgb*.316216;",
    "  s+=texture2D(S,uv-uDir*1.3846).rgb*.316216;",
    "  s+=texture2D(S,uv+uDir*3.2308).rgb*.070270;",
    "  s+=texture2D(S,uv-uDir*3.2308).rgb*.070270;",
    "  gl_FragColor=vec4(s,1.);}"
  ].join("\n");
  const FS_COMP = PREC + [
    "uniform sampler2D S;uniform sampler2D B;uniform vec2 uLightP;uniform float uBloom,uVol,uRefl,uSat,uVig,uExpo;",
    "varying vec2 uv;",
    "vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}",
    "void main(){",
    "  vec3 base=texture2D(S,uv).rgb;",
    "  vec3 bloom=texture2D(B,uv).rgb;",
    // volumetric god-rays: march the blurred bright buffer toward an overhead source
    "  vec3 vol=vec3(0.);vec2 dlt=(uLightP-uv)/14.;vec2 c=uv;float w=1.;",
    "  for(int i=0;i<14;i++){c+=dlt;vol+=texture2D(B,c).rgb*w;w*=.86;}",
    "  vol/=14.;",
    // implied planar reflection: a soft mirrored glow rising from the base
    "  vec3 mir=texture2D(B,vec2(uv.x,1.-uv.y)).rgb;",
    "  float m=smoothstep(.72,1.,uv.y)*uRefl;",
    "  vec3 col=base+bloom*uBloom+vol*uVol*vec3(1.,.86,.6)+mir*m;",
    "  col=aces(col*uExpo);",
    "  float l=dot(col,vec3(.2126,.7152,.0722));",
    "  col=mix(vec3(l),col,uSat);",                               // saturation
    "  col*=vec3(1.05,1.0,.95);",                                 // warm temperature
    "  col=mix(col,col*vec3(.93,.99,1.06),(1.-smoothstep(0.,.5,l))*.6);", // teal in the shadows
    "  col=pow(max(col,0.),vec3(.96));",
    "  float vg=1.-smoothstep(.35,1.15,length(uv-.5));",
    "  col*=mix(1.,vg,uVig);",
    "  gl_FragColor=vec4(col,1.);}"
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

  /* Read the post-chain config from the URL. ?fx=off => direct draw (original path). */
  function readFx(win) {
    let q; try { q = new URLSearchParams(win.location.search); } catch (e) { q = null; }
    const off = q && (q.get("fx") === "off" || q.get("fx") === "0");
    const num = (k, d) => { const v = q && parseFloat(q.get(k)); return Number.isFinite(v) ? v : d; };
    return {
      enabled: !off,
      relit: num("fxRelit", 1.0),
      bloom: num("fxBloom", 0.85),
      vol: num("fxVol", 0.5),
      refl: num("fxRefl", 0.22),
      sat: num("fxSat", 1.12),
      vig: num("fxVig", 0.55),
      expo: num("fxExpo", 1.06),
      parts: Math.round(num("fxParts", 44))
    };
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
    const fx = readFx(win);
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
      mesh: { cam: gl.getUniformLocation(progMesh, "uCam"), p: gl.getAttribLocation(progMesh, "p"), t: gl.getAttribLocation(progMesh, "t"), T: gl.getUniformLocation(progMesh, "T"),
        relit: gl.getUniformLocation(progMesh, "uRelit"), ldir: gl.getUniformLocation(progMesh, "uLightDir") },
      rib: { cam: gl.getUniformLocation(progRib, "uCam"), p: gl.getAttribLocation(progRib, "p"), a: gl.getAttribLocation(progRib, "a"),
        light: gl.getUniformLocation(progRib, "uLight"), lipH: gl.getUniformLocation(progRib, "uLipH"),
        tuck: gl.getUniformLocation(progRib, "uTuck"), teeth: gl.getUniformLocation(progRib, "uTeeth") }
    };
    const teeth = [0.80, 0.73, 0.62]; // ivory in the room's light, never bright white (that reads as a cartoon)
    const relit = fx.enabled ? clamp(fx.relit, 0, 3) : 0;

    /* ---- post-process resources (guarded: any failure disables the chain and reverts to direct draw) ---- */
    let post = null;
    if (fx.enabled) {
      try { post = buildPost(gl, size, fx); } catch (e) { post = null; }
    }

    let lost = false, repaired = 0, lastGap = 0;
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); lost = true; });

    /* Draw the portrait + mouth. target === null draws to the given framebuffer-less screen; otherwise to post.scene. */
    function drawScene(controls, now, seed, expo, target) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, size, size);
      gl.disable(gl.BLEND);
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
        gl.uniform1f(L.rib.light, light); gl.uniform1f(L.rib.lipH, mesh.a.lipH); gl.uniform1f(L.rib.tuck, controls.tuck);
        gl.uniform3f(L.rib.teeth, teeth[0], teeth[1], teeth[2]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, n);
      }
      gl.useProgram(progMesh); gl.uniform2f(L.mesh.cam, seed, expo);
      gl.uniform1f(L.mesh.relit, relit); gl.uniform3f(L.mesh.ldir, -0.35, -0.5, 0.82);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
      gl.enableVertexAttribArray(L.mesh.p); gl.vertexAttribPointer(L.mesh.p, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufTex);
      gl.enableVertexAttribArray(L.mesh.t); gl.vertexAttribPointer(L.mesh.t, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(L.mesh.T, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufIdx);
      gl.drawElements(gl.TRIANGLES, index.length, useU32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0);
      // instanced atmosphere motes, additive, into the same target
      if (post && post.particles) post.drawParticles(now);
    }

    function draw(controls) {
      if (lost || gl.isContextLost()) throw new Error("WebGL context lost");
      const c = MeshFace.sanitize(controls, mesh.a);
      repaired = MeshFace.deform(mesh, c, pos);
      const now = win.performance.now(), seed = Math.floor(now / 80) % 997 * 1.37, expo = 1 + 0.008 * Math.sin(now / 4100) + 0.005 * Math.sin(now / 1700 + 1);
      if (!post) { drawScene(c, now, seed, expo, null); return; }     // direct path (fx off or unsupported)
      try {
        drawScene(c, now, seed, expo, post.scene.f);
        post.run(tex, now);
      } catch (e) {
        // never let a post-chain error take down the face: drop the chain and draw directly from here on
        try { post.destroy(); } catch (er) { /* ignore */ }
        post = null;
        drawScene(c, now, seed, expo, null);
      }
    }
    return {
      canvas, mesh, draw, size, get repaired() { return repaired; }, get gap() { return lastGap; }, get fx() { return !!post; },
      destroy() {
        try { post && post.destroy(); } catch (er) { /* ignore */ }
        try { const e = gl.getExtension("WEBGL_lose_context"); e && e.loseContext(); } catch (er) { /* ignore */ }
        canvas.remove();
      }
    };
  }

  /* Build the offscreen framebuffers, post programs and the instanced particle system. Throws if unsupported. */
  function buildPost(gl, size, fx) {
    const hw = Math.max(2, size >> 1);
    function makeFBO(w, h) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("FBO incomplete");
      return { f, t, w, h };
    }
    const scene = makeFBO(size, size), ha = makeFBO(hw, hw), hb = makeFBO(hw, hw);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const pBright = program(gl, VS_QUAD, FS_BRIGHT), pBlur = program(gl, VS_QUAD, FS_BLUR), pComp = program(gl, VS_QUAD, FS_COMP);
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    function fsquad(prog) { const p = gl.getAttribLocation(prog, "p"); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0); }

    const uB = {
      bright: { S: gl.getUniformLocation(pBright, "S"), th: gl.getUniformLocation(pBright, "uThresh") },
      blur: { S: gl.getUniformLocation(pBlur, "S"), dir: gl.getUniformLocation(pBlur, "uDir") },
      comp: {
        S: gl.getUniformLocation(pComp, "S"), B: gl.getUniformLocation(pComp, "B"), lp: gl.getUniformLocation(pComp, "uLightP"),
        bloom: gl.getUniformLocation(pComp, "uBloom"), vol: gl.getUniformLocation(pComp, "uVol"), refl: gl.getUniformLocation(pComp, "uRefl"),
        sat: gl.getUniformLocation(pComp, "uSat"), vig: gl.getUniformLocation(pComp, "uVig"), expo: gl.getUniformLocation(pComp, "uExpo")
      }
    };

    // procedural instancing: one base quad + N seeded instances
    const inst = gl.getExtension("ANGLE_instanced_arrays");
    let particles = null;
    const N = Math.max(0, Math.min(200, fx.parts | 0));
    if (inst && N > 0) {
      try {
        const pPart = program(gl, VS_PART, FS_PART);
        const base = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, base);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        // deterministic seeds: size, speed, depth per mote
        let s = 1234567; const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
        const idata = new Float32Array(N * 5);
        for (let i = 0; i < N; i++) {
          const dp = rnd();
          idata[i * 5] = rnd(); idata[i * 5 + 1] = rnd();                     // seed.xy
          idata[i * 5 + 2] = 0.006 + 0.016 * dp;                              // size (bigger when nearer)
          idata[i * 5 + 3] = 0.4 + 0.9 * rnd();                               // speed
          idata[i * 5 + 4] = dp;                                              // depth
        }
        const ibuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ibuf); gl.bufferData(gl.ARRAY_BUFFER, idata, gl.STATIC_DRAW);
        const lp = { q: gl.getAttribLocation(pPart, "q"), seed: gl.getAttribLocation(pPart, "seed"), data: gl.getAttribLocation(pPart, "data"), uT: gl.getUniformLocation(pPart, "uT") };
        particles = { pPart, base, ibuf, lp };
        particles.draw = function (now) {
          gl.useProgram(pPart);
          gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
          gl.bindBuffer(gl.ARRAY_BUFFER, base); gl.enableVertexAttribArray(lp.q); gl.vertexAttribPointer(lp.q, 2, gl.FLOAT, false, 0, 0); inst.vertexAttribDivisorANGLE(lp.q, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, ibuf);
          gl.enableVertexAttribArray(lp.seed); gl.vertexAttribPointer(lp.seed, 2, gl.FLOAT, false, 20, 0); inst.vertexAttribDivisorANGLE(lp.seed, 1);
          gl.enableVertexAttribArray(lp.data); gl.vertexAttribPointer(lp.data, 3, gl.FLOAT, false, 20, 8); inst.vertexAttribDivisorANGLE(lp.data, 1);
          gl.uniform1f(lp.uT, now);
          inst.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, N);
          inst.vertexAttribDivisorANGLE(lp.seed, 0); inst.vertexAttribDivisorANGLE(lp.data, 0);
          gl.disable(gl.BLEND);
        };
      } catch (e) { particles = null; }
    }

    function run(sceneTex, now) {
      // bright-pass: scene -> ha (half res)
      gl.bindFramebuffer(gl.FRAMEBUFFER, ha.f); gl.viewport(0, 0, hw, hw); gl.disable(gl.BLEND);
      gl.useProgram(pBright); fsquad(pBright);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.t); gl.uniform1i(uB.bright.S, 0); gl.uniform1f(uB.bright.th, 0.62);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // separable blur: ha -> hb (H), hb -> ha (V)
      const texel = 1 / hw, spread = 1.5;
      gl.useProgram(pBlur); fsquad(pBlur);
      gl.bindFramebuffer(gl.FRAMEBUFFER, hb.f);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ha.t); gl.uniform1i(uB.blur.S, 0); gl.uniform2f(uB.blur.dir, texel * spread, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, ha.f);
      gl.bindTexture(gl.TEXTURE_2D, hb.t); gl.uniform2f(uB.blur.dir, 0, texel * spread);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // composite to screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, size, size);
      gl.useProgram(pComp); fsquad(pComp);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.t); gl.uniform1i(uB.comp.S, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ha.t); gl.uniform1i(uB.comp.B, 1);
      gl.uniform2f(uB.comp.lp, 0.5, 0.16);
      gl.uniform1f(uB.comp.bloom, fx.bloom); gl.uniform1f(uB.comp.vol, fx.vol); gl.uniform1f(uB.comp.refl, fx.refl);
      gl.uniform1f(uB.comp.sat, fx.sat); gl.uniform1f(uB.comp.vig, fx.vig); gl.uniform1f(uB.comp.expo, fx.expo);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.activeTexture(gl.TEXTURE0);
    }

    return {
      scene, particles,
      drawParticles(now) { if (particles) particles.draw(now); },
      run,
      destroy() {
        [scene, ha, hb].forEach(o => { try { gl.deleteFramebuffer(o.f); gl.deleteTexture(o.t); } catch (e) {} });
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
