/* ============================================================
   DHAKSHAN A — ULTRA-PREMIUM WEBGL HERO ENGINE
   Zero-dependency real-time WebGL:
   - Custom GLSL ray-caustic atmospheric lighting
   - Translucent faceted 3D glass icosahedron (Fresnel shading)
   - Precision wireframe edges & 3 concentric orbital rings
   - Depth-layered bokeh particle field
   - Coupled with real CSS 3D glass cards (tilt, specular glare,
     and optical border-proximity light tracking)
   ============================================================ */

(function () {
  'use strict';

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function initWebGLHero() {
    const canvas = document.getElementById('webgl-hero-canvas');
    const hero = document.getElementById('home');
    if (!canvas || !hero) return;

    const gl =
      canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'high-performance' }) ||
      canvas.getContext('experimental-webgl', { alpha: true, antialias: true });

    if (!gl) {
      hero.classList.add('no-webgl');
      initGlassCardsParallax(hero);
      return;
    }

    function createShader(type, source) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('WebGL shader compile error:', gl.getShaderInfoLog(s));
        gl.deleteShader(s);
        return null;
      }
      return s;
    }

    function createProgram(vsSource, fsSource) {
      const vs = createShader(gl.VERTEX_SHADER, vsSource);
      const fs = createShader(gl.FRAGMENT_SHADER, fsSource);
      if (!vs || !fs) return null;
      const p = gl.createProgram();
      gl.attachShader(p, vs);
      gl.attachShader(p, fs);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        console.warn('WebGL link error:', gl.getProgramInfoLog(p));
        gl.deleteProgram(p);
        return null;
      }
      return p;
    }

    // ---- 1. Atmospheric Caustic Shader ----
    const bgVS = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;

    const bgFS = `
      precision highp float;
      varying vec2 vUv;
      uniform float uTime;
      uniform vec2 uMouse;
      uniform vec2 uRes;

      void main() {
        vec2 uv = vUv;
        float aspect = uRes.x / max(uRes.y, 1.0);
        vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
        vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0) * 0.48;

        // Primary optical studio key light behind right-side 3D glass stack
        vec2 orb1 = vec2(0.30 * aspect * 0.56, 0.05) + m * 0.34;
        float d1 = length(p - orb1);
        float glow1 = exp(-d1 * 1.95) * 0.34;

        // Subtle rim fill light bottom-left
        vec2 orb2 = vec2(-0.38 * aspect * 0.5, -0.34) - m * 0.18;
        float d2 = length(p - orb2);
        float glow2 = exp(-d2 * 2.4) * 0.12;

        // Flowing caustic silk ribbon
        float w1 = sin(p.x * 3.8 + uTime * 0.4 + sin(p.y * 2.9 - uTime * 0.28)) * 0.5 + 0.5;
        float w2 = cos(p.y * 4.5 - uTime * 0.32 + sin(p.x * 2.6 + uTime * 0.2)) * 0.5 + 0.5;
        float ribbon = smoothstep(0.58, 0.98, w1 * w2) * exp(-d1 * 1.35) * 0.16;

        // Razor-thin breathing optical halo rings
        float r1 = exp(-abs(d1 - (0.31 + sin(uTime * 0.45) * 0.012)) * 68.0) * 0.18;
        float r2 = exp(-abs(d1 - (0.44 + cos(uTime * 0.32) * 0.016)) * 90.0) * 0.08;

        vec3 sky = vec3(0.22, 0.74, 0.97);     // #38bdf8
        vec3 ice = vec3(0.68, 0.90, 1.00);     // specular highlight
        vec3 base = vec3(0.02, 0.024, 0.04);

        vec3 col = base
          + sky * (glow1 + glow2 + r1 + r2)
          + ice * (ribbon + r1 * 0.45);

        float vig = smoothstep(1.22, 0.22, length((uv - 0.5) * vec2(1.12, 1.08)));
        float alpha = clamp((glow1 + glow2 + ribbon + r1 + r2) * 1.7 + 0.16 * (1.0 - vig), 0.0, 0.88);
        gl_FragColor = vec4(col, alpha);
      }
    `;

    // ---- 2. Translucent Fresnel Glass Facets Shader ----
    const facetVS = `
      attribute vec3 aPos;
      attribute vec3 aNormal;
      uniform mat4 uMVP;
      uniform mat4 uModel;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 world = uModel * vec4(aPos, 1.0);
        vWorldPos = world.xyz;
        vNormal = normalize(mat3(uModel) * aNormal);
        gl_Position = uMVP * vec4(aPos, 1.0);
      }
    `;

    const facetFS = `
      precision highp float;
      varying vec3 vNormal;
      varying vec3 vWorldPos;
      uniform vec3 uLightDir;
      uniform vec3 uAccent;
      void main() {
        vec3 N = normalize(vNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vec3(0.0, 0.0, 6.2) - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
        float spec = pow(max(dot(N, H), 0.0), 42.0);
        float diff = max(dot(N, L), 0.0) * 0.35;

        vec3 glass = mix(uAccent * 0.25, vec3(0.88, 0.96, 1.0), fresnel * 0.72 + spec * 0.85);
        vec3 col = glass + uAccent * diff * 0.45;
        float alpha = clamp(0.035 + fresnel * 0.24 + spec * 0.38, 0.02, 0.46);
        gl_FragColor = vec4(col, alpha);
      }
    `;

    // ---- 3. Wireframe & Bokeh Particle Shader ----
    const geoVS = `
      attribute vec3 aPos;
      attribute float aAlpha;
      uniform mat4 uMVP;
      uniform float uPointSize;
      varying float vAlpha;
      varying float vDepth;
      void main() {
        vec4 clip = uMVP * vec4(aPos, 1.0);
        gl_Position = clip;
        vDepth = clamp((clip.z / max(clip.w, 0.001)) * 0.5 + 0.5, 0.0, 1.0);
        vAlpha = aAlpha;
        gl_PointSize = uPointSize * (1.7 / max(clip.w, 0.5));
      }
    `;

    const geoFS = `
      precision mediump float;
      varying float vAlpha;
      varying float vDepth;
      uniform vec3 uColor;
      uniform float uIsPoint;
      void main() {
        float a = vAlpha * (1.12 - vDepth * 0.55);
        if (uIsPoint > 0.5) {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          // Soft bokeh core + crisp luminous center
          float core = smoothstep(0.22, 0.0, d);
          float halo = smoothstep(0.5, 0.08, d) * 0.55;
          a *= (core + halo);
        }
        gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0));
      }
    `;

    const bgProg = createProgram(bgVS, bgFS);
    const facetProg = createProgram(facetVS, facetFS);
    const geoProg = createProgram(geoVS, geoFS);
    if (!bgProg || !facetProg || !geoProg) return;

    // Fullscreen quad
    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    // ---- Build 3D Icosahedron (Glass Facets + Wireframe Edges) ----
    const t = (1 + Math.sqrt(5)) / 2;
    const rawVerts = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]
    ].map(v => {
      const len = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / len, v[1] / len, v[2] / len];
    });

    const faces = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]
    ];

    const scale = 1.56;
    const facetData = [];
    const edgeSet = new Set();
    const lineData = [];

    faces.forEach(([a, b, c]) => {
      const v1 = rawVerts[a], v2 = rawVerts[b], v3 = rawVerts[c];
      // Flat face normal for crisp faceted glass look
      const ux = v2[0] - v1[0], uy = v2[1] - v1[1], uz = v2[2] - v1[2];
      const vx = v3[0] - v1[0], vy = v3[1] - v1[1], vz = v3[2] - v1[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;

      [v1, v2, v3].forEach(v => {
        facetData.push(v[0] * scale, v[1] * scale, v[2] * scale, nx, ny, nz);
      });

      [[a, b], [b, c], [c, a]].forEach(([i, j]) => {
        const key = i < j ? `${i}_${j}` : `${j}_${i}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          const p1 = rawVerts[i], p2 = rawVerts[j];
          lineData.push(
            p1[0] * scale, p1[1] * scale, p1[2] * scale, 0.36,
            p2[0] * scale, p2[1] * scale, p2[2] * scale, 0.36
          );
        }
      });
    });

    const facetBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, facetBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(facetData), gl.STATIC_DRAW);
    const facetVertexCount = facetData.length / 6;

    function rotatePt(p, rx, rz) {
      let [x, y, z] = p;
      const cy = Math.cos(rx), sy = Math.sin(rx);
      const y1 = y * cy - z * sy;
      const z1 = y * sy + z * cy;
      y = y1; z = z1;
      const cz = Math.cos(rz), sz = Math.sin(rz);
      return [x * cz - y * sz, x * sz + y * cz, z];
    }

    function addRing(radius, segments, tiltX, tiltZ, alpha) {
      for (let i = 0; i < segments; i++) {
        const a1 = (i / segments) * Math.PI * 2;
        const a2 = ((i + 1) / segments) * Math.PI * 2;
        const p1 = rotatePt([Math.cos(a1) * radius, 0, Math.sin(a1) * radius], tiltX, tiltZ);
        const p2 = rotatePt([Math.cos(a2) * radius, 0, Math.sin(a2) * radius], tiltX, tiltZ);
        lineData.push(p1[0], p1[1], p1[2], alpha, p2[0], p2[1], p2[2], alpha);
      }
    }

    addRing(2.18, 108, 0.52, 0.24, 0.26);
    addRing(2.62, 128, -0.44, 0.62, 0.16);
    addRing(1.90, 84, 1.08, -0.34, 0.18);

    const lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineData), gl.STATIC_DRAW);
    const lineVertexCount = lineData.length / 4;

    // ---- Vertices + Depth Particle Bokeh Field ----
    const pointData = [];
    rawVerts.forEach(v => {
      pointData.push(v[0] * scale, v[1] * scale, v[2] * scale, 0.95);
    });
    for (let i = 0; i < 160; i++) {
      const theta = (i * 2.399963) % (Math.PI * 2);
      const phi = Math.acos(1 - 2 * ((i + 0.5) / 160));
      const r = 1.9 + ((i * 73) % 100) / 34;
      pointData.push(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.88,
        r * Math.sin(phi) * Math.sin(theta),
        0.16 + ((i * 19) % 10) * 0.06
      );
    }

    const pointBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pointData), gl.STATIC_DRAW);
    const pointVertexCount = pointData.length / 4;

    // ---- Minimal 4x4 Matrix Math ----
    function perspective(fov, aspect, near, far) {
      const f = 1 / Math.tan(fov / 2);
      const nf = 1 / (near - far);
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0
      ]);
    }
    function mul(a, b) {
      const out = new Float32Array(16);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          out[j * 4 + i] =
            a[i] * b[j * 4] +
            a[4 + i] * b[j * 4 + 1] +
            a[8 + i] * b[j * 4 + 2] +
            a[12 + i] * b[j * 4 + 3];
        }
      }
      return out;
    }
    function translate(x, y, z) {
      return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
    }
    function rotX(a) {
      const c = Math.cos(a), s = Math.sin(a);
      return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
    }
    function rotY(a) {
      const c = Math.cos(a), s = Math.sin(a);
      return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
    }

    const bgLoc = {
      pos: gl.getAttribLocation(bgProg, 'aPos'),
      time: gl.getUniformLocation(bgProg, 'uTime'),
      mouse: gl.getUniformLocation(bgProg, 'uMouse'),
      res: gl.getUniformLocation(bgProg, 'uRes')
    };

    const facetLoc = {
      pos: gl.getAttribLocation(facetProg, 'aPos'),
      normal: gl.getAttribLocation(facetProg, 'aNormal'),
      mvp: gl.getUniformLocation(facetProg, 'uMVP'),
      model: gl.getUniformLocation(facetProg, 'uModel'),
      lightDir: gl.getUniformLocation(facetProg, 'uLightDir'),
      accent: gl.getUniformLocation(facetProg, 'uAccent')
    };

    const geoLoc = {
      pos: gl.getAttribLocation(geoProg, 'aPos'),
      alpha: gl.getAttribLocation(geoProg, 'aAlpha'),
      mvp: gl.getUniformLocation(geoProg, 'uMVP'),
      color: gl.getUniformLocation(geoProg, 'uColor'),
      pointSize: gl.getUniformLocation(geoProg, 'uPointSize'),
      isPoint: gl.getUniformLocation(geoProg, 'uIsPoint')
    };

    let w = 1, h = 1;
    let mouseX = 0.65, mouseY = 0.5;
    let targetMX = 0.65, targetMY = 0.5;
    let scrollFactor = 0;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = hero.getBoundingClientRect();
      w = Math.max(1, Math.floor(rect.width * dpr));
      h = Math.max(1, Math.floor(rect.height * dpr));
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('mousemove', (e) => {
      targetMX = e.clientX / Math.max(window.innerWidth, 1);
      targetMY = 1 - e.clientY / Math.max(window.innerHeight, 1);
    }, { passive: true });

    window.addEventListener('scroll', () => {
      scrollFactor = Math.min(Math.max(window.scrollY / Math.max(hero.offsetHeight, 1), 0), 1.5);
    }, { passive: true });

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    resize();
    initGlassCardsParallax(hero);

    let rafId = null;
    const start = performance.now();

    function render(now) {
      const elapsed = prefersReduced ? 0 : (now - start) * 0.001;
      mouseX += (targetMX - mouseX) * 0.055;
      mouseY += (targetMY - mouseY) * 0.055;

      gl.clear(gl.COLOR_BUFFER_BIT);

      // 1. Atmospheric caustics
      gl.useProgram(bgProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.enableVertexAttribArray(bgLoc.pos);
      gl.vertexAttribPointer(bgLoc.pos, 2, gl.FLOAT, false, 0, 0);
      gl.uniform1f(bgLoc.time, elapsed);
      gl.uniform2f(bgLoc.mouse, mouseX, mouseY);
      gl.uniform2f(bgLoc.res, w, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      const aspect = w / Math.max(h, 1);
      const isNarrow = window.innerWidth <= 960;
      const offsetX = isNarrow ? 0 : 1.55;
      const offsetY = isNarrow ? -0.35 : 0.04 - scrollFactor * 0.72;
      const camZ = isNarrow ? -7.2 : -5.85 - scrollFactor * 1.6;

      const proj = perspective(0.76, aspect, 0.1, 50);
      const view = translate(offsetX, offsetY, camZ);
      const model = mul(
        rotY(elapsed * 0.16 + (mouseX - 0.5) * 0.95 + scrollFactor * 0.65),
        rotX(elapsed * 0.10 + (mouseY - 0.5) * 0.58 + scrollFactor * 0.28)
      );
      const mvp = mul(proj, mul(view, model));

      // 2. Translucent faceted glass icosahedron (Fresnel)
      gl.useProgram(facetProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, facetBuf);
      gl.enableVertexAttribArray(facetLoc.pos);
      gl.enableVertexAttribArray(facetLoc.normal);
      gl.vertexAttribPointer(facetLoc.pos, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(facetLoc.normal, 3, gl.FLOAT, false, 24, 12);
      gl.uniformMatrix4fv(facetLoc.mvp, false, mvp);
      gl.uniformMatrix4fv(facetLoc.model, false, model);
      gl.uniform3f(facetLoc.lightDir, (mouseX - 0.5) * 2.2 + 0.6, (mouseY - 0.5) * 2.0 + 0.7, 1.4);
      gl.uniform3f(facetLoc.accent, 0.22, 0.74, 0.97);
      gl.drawArrays(gl.TRIANGLES, 0, facetVertexCount);

      // 3. Precision wireframe edges & concentric rings
      gl.useProgram(geoProg);
      gl.uniformMatrix4fv(geoLoc.mvp, false, mvp);
      gl.uniform3f(geoLoc.color, 0.42, 0.84, 1.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
      gl.enableVertexAttribArray(geoLoc.pos);
      gl.enableVertexAttribArray(geoLoc.alpha);
      gl.vertexAttribPointer(geoLoc.pos, 3, gl.FLOAT, false, 16, 0);
      gl.vertexAttribPointer(geoLoc.alpha, 1, gl.FLOAT, false, 16, 12);
      gl.uniform1f(geoLoc.isPoint, 0.0);
      gl.uniform1f(geoLoc.pointSize, 1.0);
      gl.drawArrays(gl.LINES, 0, lineVertexCount);

      // 4. Bokeh vertices & starfield
      gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
      gl.vertexAttribPointer(geoLoc.pos, 3, gl.FLOAT, false, 16, 0);
      gl.vertexAttribPointer(geoLoc.alpha, 1, gl.FLOAT, false, 16, 12);
      gl.uniform1f(geoLoc.isPoint, 1.0);
      gl.uniform1f(geoLoc.pointSize, Math.min(w, h) * 0.017);
      gl.drawArrays(gl.POINTS, 0, pointVertexCount);

      if (scrollFactor < 1.35) {
        rafId = requestAnimationFrame(render);
      } else {
        rafId = null;
      }
    }

    window.addEventListener('scroll', () => {
      if (!rafId && scrollFactor < 1.35) rafId = requestAnimationFrame(render);
    }, { passive: true });

    rafId = requestAnimationFrame(render);
  }

  // ---- Real CSS 3D Glass Card Tilt + Specular Glare + Border Spotlight ----
  function initGlassCardsParallax(hero) {
    const stage = hero.querySelector('.hero-glass-stage');
    if (!stage || prefersReduced) return;

    const cards = stage.querySelectorAll('.glass-card-3d');
    let rx = 0, ry = 0, trx = 0, try_ = 0;

    hero.addEventListener('mousemove', (e) => {
      const rect = hero.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
      const ny = (e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
      try_ = nx * 18;
      trx = -ny * 13;

      cards.forEach((card) => {
        const cRect = card.getBoundingClientRect();
        const px = e.clientX - cRect.left;
        const py = e.clientY - cRect.top;
        card.style.setProperty('--glare-x', `${(px / Math.max(cRect.width, 1)) * 100}%`);
        card.style.setProperty('--glare-y', `${(py / Math.max(cRect.height, 1)) * 100}%`);
        card.style.setProperty('--spot-x', `${px}px`);
        card.style.setProperty('--spot-y', `${py}px`);
      });
    }, { passive: true });

    hero.addEventListener('mouseleave', () => {
      trx = 0;
      try_ = 0;
    }, { passive: true });

    function tick() {
      rx += (trx - rx) * 0.08;
      ry += (try_ - ry) * 0.08;
      stage.style.transform = `perspective(1200px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWebGLHero);
  } else {
    initWebGLHero();
  }
})();
