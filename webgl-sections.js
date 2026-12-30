/* ============================================================
   DHAKSHAN A — GLOBAL WEBGL SECTIONS ENGINE
   Single high-performance WebGL canvas behind all non-hero
   sections (#about -> #contact). Morphs lighting position,
   3D Fresnel glass geometry scale/tilt, caustic ribbons, and
   bokeh particle flow smoothly as you scroll between sections.
   ============================================================ */

(function () {
  'use strict';

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function initWebGLSections() {
    const canvas = document.getElementById('webgl-ambient-canvas');
    if (!canvas) return;

    const gl =
      canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'high-performance' }) ||
      canvas.getContext('experimental-webgl', { alpha: true, antialias: true });

    if (!gl) return;

    function createShader(type, source) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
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
      uniform float uFade;
      uniform vec2 uOrbPos;
      uniform vec2 uMouse;
      uniform vec2 uRes;

      void main() {
        vec2 uv = vUv;
        float aspect = uRes.x / max(uRes.y, 1.0);
        vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
        vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0) * 0.35;

        vec2 o1 = uOrbPos * vec2(aspect * 0.5, 0.5) + m * 0.35;
        float d1 = length(p - o1);
        float glow1 = exp(-d1 * 2.0) * 0.24;

        vec2 o2 = -o1 * 0.85;
        float d2 = length(p - o2);
        float glow2 = exp(-d2 * 2.3) * 0.11;

        float w1 = sin(p.x * 3.4 + uTime * 0.36 + sin(p.y * 2.6 - uTime * 0.25)) * 0.5 + 0.5;
        float w2 = cos(p.y * 4.0 - uTime * 0.28 + sin(p.x * 2.2 + uTime * 0.18)) * 0.5 + 0.5;
        float ribbon = smoothstep(0.60, 0.98, w1 * w2) * exp(-d1 * 1.4) * 0.12;

        float ring = exp(-abs(d1 - (0.36 + sin(uTime * 0.42) * 0.015)) * 68.0) * 0.13;

        vec3 sky = vec3(0.22, 0.74, 0.97);
        vec3 ice = vec3(0.68, 0.90, 1.00);
        vec3 col = sky * (glow1 + glow2 + ring) + ice * (ribbon + ring * 0.35);

        float alpha = clamp((glow1 + glow2 + ribbon + ring) * 1.45, 0.0, 0.72) * uFade;
        gl_FragColor = vec4(col, alpha);
      }
    `;

    // ---- 2. Fresnel Glass Facets ----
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
      uniform float uFade;
      void main() {
        vec3 N = normalize(vNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vec3(0.0, 0.0, 6.5) - vWorldPos);
        vec3 L = normalize(uLightDir);
        vec3 H = normalize(L + V);

        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float spec = pow(max(dot(N, H), 0.0), 38.0);
        vec3 sky = vec3(0.22, 0.74, 0.97);
        vec3 col = mix(sky * 0.22, vec3(0.86, 0.95, 1.0), fresnel * 0.68 + spec * 0.8);
        float alpha = clamp(0.025 + fresnel * 0.16 + spec * 0.26, 0.0, 0.34) * uFade;
        gl_FragColor = vec4(col, alpha);
      }
    `;

    // ---- 3. Wireframe Rings & Bokeh Field ----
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
        gl_PointSize = uPointSize * (1.6 / max(clip.w, 0.5));
      }
    `;

    const geoFS = `
      precision mediump float;
      varying float vAlpha;
      varying float vDepth;
      uniform vec3 uColor;
      uniform float uIsPoint;
      uniform float uFade;
      void main() {
        float a = vAlpha * (1.1 - vDepth * 0.55) * uFade;
        if (uIsPoint > 0.5) {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          a *= smoothstep(0.24, 0.0, d) + smoothstep(0.5, 0.08, d) * 0.5;
        }
        gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0));
      }
    `;

    const bgProg = createProgram(bgVS, bgFS);
    const facetProg = createProgram(facetVS, facetFS);
    const geoProg = createProgram(geoVS, geoFS);
    if (!bgProg || !facetProg || !geoProg) return;

    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    // ---- Build 3D Octahedral Crystal + Icosahedron hybrid ----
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

    const scale = 1.65;
    const facetData = [];
    const edgeSet = new Set();
    const lineData = [];

    faces.forEach(([a, b, c]) => {
      const v1 = rawVerts[a], v2 = rawVerts[b], v3 = rawVerts[c];
      const ux = v2[0] - v1[0], uy = v2[1] - v1[1], uz = v2[2] - v1[2];
      const vx = v3[0] - v1[0], vy = v3[1] - v1[1], vz = v3[2] - v1[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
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
            p1[0] * scale, p1[1] * scale, p1[2] * scale, 0.28,
            p2[0] * scale, p2[1] * scale, p2[2] * scale, 0.28
          );
        }
      });
    });

    const facetBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, facetBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(facetData), gl.STATIC_DRAW);
    const facetCount = facetData.length / 6;

    function rotatePt(p, rx, rz) {
      let [x, y, z] = p;
      const cy = Math.cos(rx), sy = Math.sin(rx);
      const y1 = y * cy - z * sy, z1 = y * sy + z * cy;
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

    addRing(2.35, 96, 0.65, 0.18, 0.2);
    addRing(2.95, 112, -0.42, 0.55, 0.12);

    const lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineData), gl.STATIC_DRAW);
    const lineCount = lineData.length / 4;

    const pointData = [];
    rawVerts.forEach(v => pointData.push(v[0] * scale, v[1] * scale, v[2] * scale, 0.72));
    for (let i = 0; i < 110; i++) {
      const theta = (i * 2.399963) % (Math.PI * 2);
      const phi = Math.acos(1 - 2 * ((i + 0.5) / 110));
      const r = 2.0 + ((i * 61) % 100) / 30;
      pointData.push(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.9,
        r * Math.sin(phi) * Math.sin(theta),
        0.14 + ((i * 17) % 10) * 0.045
      );
    }
    const pointBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pointData), gl.STATIC_DRAW);
    const pointCount = pointData.length / 4;

    // Matrix helpers
    function perspective(fov, aspect, near, far) {
      const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
      return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
    }
    function mul(a, b) {
      const out = new Float32Array(16);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          out[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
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
      fade: gl.getUniformLocation(bgProg, 'uFade'),
      orbPos: gl.getUniformLocation(bgProg, 'uOrbPos'),
      mouse: gl.getUniformLocation(bgProg, 'uMouse'),
      res: gl.getUniformLocation(bgProg, 'uRes')
    };
    const facetLoc = {
      pos: gl.getAttribLocation(facetProg, 'aPos'),
      normal: gl.getAttribLocation(facetProg, 'aNormal'),
      mvp: gl.getUniformLocation(facetProg, 'uMVP'),
      model: gl.getUniformLocation(facetProg, 'uModel'),
      lightDir: gl.getUniformLocation(facetProg, 'uLightDir'),
      fade: gl.getUniformLocation(facetProg, 'uFade')
    };
    const geoLoc = {
      pos: gl.getAttribLocation(geoProg, 'aPos'),
      alpha: gl.getAttribLocation(geoProg, 'aAlpha'),
      mvp: gl.getUniformLocation(geoProg, 'uMVP'),
      color: gl.getUniformLocation(geoProg, 'uColor'),
      pointSize: gl.getUniformLocation(geoProg, 'uPointSize'),
      isPoint: gl.getUniformLocation(geoProg, 'uIsPoint'),
      fade: gl.getUniformLocation(geoProg, 'uFade')
    };

    // Section-specific choreography (orb X, Y, 3D offsetX, offsetY)
    const sectionPoses = {
      about:      { ox: -0.45, oy: 0.12, tx: -1.65, ty: 0.15 },
      experience: { ox:  0.48, oy: -0.06, tx:  1.75, ty: -0.05 },
      projects:   { ox: -0.32, oy: -0.18, tx: -1.2, ty: -0.25 },
      writeups:   { ox:  0.42, oy: 0.15, tx:  1.5, ty: 0.25 },
      contact:    { ox:  0.0,  oy: 0.05, tx:  0.0, ty: 0.0 }
    };

    let targetPose = { ox: -0.45, oy: 0.12, tx: -1.65, ty: 0.15 };
    let pose = { ...targetPose };

    const secList = Object.keys(sectionPoses)
      .map(id => document.getElementById(id))
      .filter(Boolean);

    if (secList.length) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting && sectionPoses[entry.target.id]) {
            targetPose = sectionPoses[entry.target.id];
          }
        });
      }, { rootMargin: '-35% 0px -45% 0px' });
      secList.forEach(s => io.observe(s));
    }

    let w = 1, h = 1;
    let mouseX = 0.5, mouseY = 0.5, tMX = 0.5, tMY = 0.5;
    let scrollProgress = 0, fade = 0;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = Math.max(1, Math.floor(window.innerWidth * dpr));
      h = Math.max(1, Math.floor(window.innerHeight * dpr));
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('mousemove', (e) => {
      tMX = e.clientX / Math.max(window.innerWidth, 1);
      tMY = 1 - e.clientY / Math.max(window.innerHeight, 1);
    }, { passive: true });

    window.addEventListener('scroll', () => {
      const hero = document.getElementById('home');
      const heroH = hero ? hero.offsetHeight : window.innerHeight;
      const y = window.scrollY || 0;
      const maxS = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
      scrollProgress = y / maxS;
      // Smoothly cross-fade in once user scrolls past 35% of the hero
      const rawFade = (y - heroH * 0.35) / (heroH * 0.55);
      fade = Math.min(Math.max(rawFade, 0), 1);
    }, { passive: true });

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    resize();

    const start = performance.now();
    function render(now) {
      const elapsed = prefersReduced ? 0 : (now - start) * 0.001;
      mouseX += (tMX - mouseX) * 0.045;
      mouseY += (tMY - mouseY) * 0.045;

      // Smoothly morph pose across sections
      pose.ox += (targetPose.ox - pose.ox) * 0.035;
      pose.oy += (targetPose.oy - pose.oy) * 0.035;
      pose.tx += (targetPose.tx - pose.tx) * 0.035;
      pose.ty += (targetPose.ty - pose.ty) * 0.035;

      gl.clear(gl.COLOR_BUFFER_BIT);

      if (fade > 0.01) {
        // 1. Background caustic glow
        gl.useProgram(bgProg);
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.enableVertexAttribArray(bgLoc.pos);
        gl.vertexAttribPointer(bgLoc.pos, 2, gl.FLOAT, false, 0, 0);
        gl.uniform1f(bgLoc.time, elapsed);
        gl.uniform1f(bgLoc.fade, fade);
        gl.uniform2f(bgLoc.orbPos, pose.ox, pose.oy);
        gl.uniform2f(bgLoc.mouse, mouseX, mouseY);
        gl.uniform2f(bgLoc.res, w, h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        const aspect = w / Math.max(h, 1);
        const isNarrow = window.innerWidth <= 960;
        const proj = perspective(0.75, aspect, 0.1, 50);
        const view = translate(isNarrow ? 0 : pose.tx, pose.ty, isNarrow ? -7.6 : -6.4);
        const model = mul(
          rotY(elapsed * 0.12 + scrollProgress * 4.2 + (mouseX - 0.5) * 0.65),
          rotX(elapsed * 0.08 + scrollProgress * 1.6 + (mouseY - 0.5) * 0.4)
        );
        const mvp = mul(proj, mul(view, model));

        // 2. Translucent Fresnel glass crystal
        gl.useProgram(facetProg);
        gl.bindBuffer(gl.ARRAY_BUFFER, facetBuf);
        gl.enableVertexAttribArray(facetLoc.pos);
        gl.enableVertexAttribArray(facetLoc.normal);
        gl.vertexAttribPointer(facetLoc.pos, 3, gl.FLOAT, false, 24, 0);
        gl.vertexAttribPointer(facetLoc.normal, 3, gl.FLOAT, false, 24, 12);
        gl.uniformMatrix4fv(facetLoc.mvp, false, mvp);
        gl.uniformMatrix4fv(facetLoc.model, false, model);
        gl.uniform3f(facetLoc.lightDir, (mouseX - 0.5) * 2.0 + 0.5, (mouseY - 0.5) * 1.8 + 0.7, 1.3);
        gl.uniform1f(facetLoc.fade, fade);
        gl.drawArrays(gl.TRIANGLES, 0, facetCount);

        // 3. Wireframe & orbital rings
        gl.useProgram(geoProg);
        gl.uniformMatrix4fv(geoLoc.mvp, false, mvp);
        gl.uniform3f(geoLoc.color, 0.42, 0.84, 1.0);
        gl.uniform1f(geoLoc.fade, fade);
        gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
        gl.enableVertexAttribArray(geoLoc.pos);
        gl.enableVertexAttribArray(geoLoc.alpha);
        gl.vertexAttribPointer(geoLoc.pos, 3, gl.FLOAT, false, 16, 0);
        gl.vertexAttribPointer(geoLoc.alpha, 1, gl.FLOAT, false, 16, 12);
        gl.uniform1f(geoLoc.isPoint, 0.0);
        gl.uniform1f(geoLoc.pointSize, 1.0);
        gl.drawArrays(gl.LINES, 0, lineCount);

        // 4. Bokeh vertices
        gl.bindBuffer(gl.ARRAY_BUFFER, pointBuf);
        gl.vertexAttribPointer(geoLoc.pos, 3, gl.FLOAT, false, 16, 0);
        gl.vertexAttribPointer(geoLoc.alpha, 1, gl.FLOAT, false, 16, 12);
        gl.uniform1f(geoLoc.isPoint, 1.0);
        gl.uniform1f(geoLoc.pointSize, Math.min(w, h) * 0.015);
        gl.drawArrays(gl.POINTS, 0, pointCount);
      }

      requestAnimationFrame(render);
    }

    requestAnimationFrame(render);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWebGLSections);
  } else {
    initWebGLSections();
  }
})();
