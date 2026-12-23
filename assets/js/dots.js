/* The dot field, in raw WebGL (no library): one fixed canvas behind the page.
   Three shapes, morphed by the scroll position that site.js writes to window.__scrollState:
     1. the portrait (assets/portrait.bin, made by src/portrait.py), with depth from brightness
     2. a slowly turning constellation: a sphere, an orbit ring and stars across the screen
     3. an @, beside the email address at the end of the page
   Each dot waits a little before it moves (its own delay), so shapes dissolve instead of sliding. */
(() => {
  const canvas = document.getElementById('dots')
  const root = document.documentElement
  const gl = canvas && (canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' }))
  if (!gl) { root.classList.add('no-webgl'); return }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const phone = Math.min(screen.width, screen.height) < 700
  const FOV_F = 1 / Math.tan((40 * Math.PI) / 360) // 40° vertical field of view
  const D = 4.2 // camera distance
  const HALF_H = D / FOV_F // half the visible height at depth 0

  const VS = `
attribute vec3 aP; attribute vec4 aS; attribute vec3 aA; attribute vec4 aR;
uniform float uT, uM1, uM2, uAspect, uPix, uSc0, uSc2, uAlpha, uStarDim;
uniform vec2 uOff0, uOff2, uMouse, uRot;
varying float vL, vA, vE, vK;
vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z); }
vec3 rotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c*p.y - s*p.z, s*p.y + c*p.z); }
void main() {
  float star = aS.w;
  float k1 = smoothstep(0.0, 1.0, clamp(uM1 * 1.4 - aR.x * 0.4, 0.0, 1.0));
  float k2 = smoothstep(0.0, 1.0, clamp(uM2 * 1.4 - aR.y * 0.4, 0.0, 1.0));
  float halfW = ${HALF_H.toFixed(5)} * uAspect;

  vec3 p0 = rotX(rotY(aP, uRot.x * 0.55), uRot.y * 0.25) * uSc0 + vec3(uOff0, 0.0);
  vec3 p1 = star > 0.5
    ? aS.xyz * vec3(halfW * 1.08, ${HALF_H.toFixed(5)} * 1.08, 1.4)
    : rotX(rotY(aS.xyz, uT * 0.07 + uRot.x * 0.7), 0.38 + uRot.y * 0.35);
  vec3 p2 = star > 0.5 ? p1 : rotY(aA, sin(uT * 0.45) * 0.28 + uRot.x * 0.5) * uSc2 + vec3(uOff2, 0.0);
  vec3 p = mix(mix(p0, p1, k1), p2, k2);

  float ph = aR.z * 6.2831;
  float drift = 0.010 + 0.03 * k1 * (1.0 - k2);
  p += drift * vec3(sin(uT * 1.3 + ph), cos(uT * 1.1 + ph * 1.7), sin(uT * 0.9 + ph * 2.3));
  vec2 d = p.xy - uMouse;
  p.xy += normalize(d + 1e-4) * exp(-dot(d, d) * 9.0) * 0.18 * (1.0 - k1 * (1.0 - k2));

  float w = ${D.toFixed(2)} - p.z;
  gl_Position = vec4(p.x * ${FOV_F.toFixed(5)} / uAspect, p.y * ${FOV_F.toFixed(5)}, 0.0, w);
  float lum = aR.w;
  float size = mix(0.55 + lum * 1.55, star > 0.5 ? 0.75 + aR.z * 0.8 : 1.15, k1);
  size = mix(size, star > 0.5 ? size : 1.35, k2);
  gl_PointSize = max(1.0, uPix * size * ${D.toFixed(2)} / w);
  vL = mix(mix(lum, 0.35 + 0.5 * aR.z, k1), 0.55 + 0.4 * aR.z, k2);
  // The photo is cropped at the chest: fade the bottom edge out instead of cutting it.
  float edge = smoothstep(-1.0, -0.45, aP.y);
  vA = uAlpha * mix((0.3 + 0.7 * lum) * edge, star > 0.5 ? 0.55 - uStarDim : 0.9, k1);
  vE = step(0.955, aR.z) * max(k1, 0.35);
  vK = k1 * (1.0 - k2) + k2; // 0 portrait, 1 elsewhere: light mode darkens dots off the portrait orb
}`
  const FS = `
precision mediump float;
varying float vL, vA, vE, vK;
uniform vec3 uC1, uC2, uC3, uD1, uD2;
uniform float uLight;
void main() {
  vec2 c = gl_PointCoord - 0.5; float r = dot(c, c);
  if (r > 0.25) discard;
  float a = smoothstep(0.25, 0.04, r) * vA;
  vec3 bright = mix(uC1, uC2, vL);
  vec3 dark = mix(uD1, uD2, vL);
  vec3 col = mix(bright, dark, uLight * vK);
  col = mix(col, uC3, vE);
  gl_FragColor = vec4(col * a, a);
}`

  const compile = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    return s
  }
  let prog
  try {
    prog = gl.createProgram()
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog))
  } catch (e) { console.warn('dots: WebGL unavailable', e); root.classList.add('no-webgl'); return }
  gl.useProgram(prog)
  const U = {}
  ;['uT', 'uM1', 'uM2', 'uAspect', 'uPix', 'uSc0', 'uSc2', 'uAlpha', 'uLight', 'uStarDim', 'uOff0', 'uOff2', 'uMouse', 'uRot', 'uC1', 'uC2', 'uC3', 'uD1', 'uD2']
    .forEach((n) => { U[n] = gl.getUniformLocation(prog, n) })

  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  const setColors = () => {
    const light = !root.classList.contains('dark')
    gl.uniform3fv(U.uC1, hex('#3D55E8')); gl.uniform3fv(U.uC2, hex('#E4E8FF')); gl.uniform3fv(U.uC3, hex(light ? '#E0581E' : '#FF7A45'))
    gl.uniform3fv(U.uD1, hex('#2F4BD8')); gl.uniform3fv(U.uD2, hex('#1A1740'))
    gl.uniform1f(U.uLight, light ? 1 : 0); gl.uniform1f(U.uStarDim, light ? 0.25 : 0)
    // Dark: dots add light. Light: dots are paint on paper.
    gl.enable(gl.BLEND)
    if (light) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); else gl.blendFunc(gl.ONE, gl.ONE)
  }
  window.addEventListener('themechange', setColors)

  // The @, drawn on a small canvas and sampled into points (after the display font loads).
  const sampleAt = (count) => {
    const S = 220, c = document.createElement('canvas'); c.width = c.height = S
    const x = c.getContext('2d')
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'
    x.font = `800 ${S * 0.92}px Unbounded, "Arial Black", sans-serif`
    x.fillText('@', S / 2, S / 2 + S * 0.04)
    const px = x.getImageData(0, 0, S, S).data, pts = []
    for (let y = 0; y < S; y += 1) for (let i = 0; i < S; i += 1) if (px[(y * S + i) * 4 + 3] > 128) pts.push(i, y)
    const out = new Float32Array(count * 3)
    for (let k = 0; k < count; k++) {
      const j = (Math.random() * (pts.length / 2)) | 0
      out[k * 3] = (pts[j * 2] / S - 0.5) * 2 + (Math.random() - 0.5) * 0.012
      out[k * 3 + 1] = -(pts[j * 2 + 1] / S - 0.5) * 2 + (Math.random() - 0.5) * 0.012
      out[k * 3 + 2] = (Math.random() - 0.5) * 0.16
    }
    return out
  }

  const buf = (data, loc, size) => {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    const l = gl.getAttribLocation(prog, loc); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0)
    return b
  }

  let N = 0, atBuf = null
  const build = (bytes) => {
    const all = bytes.length / 3, stride = phone ? 2 : 1
    N = Math.floor(all / stride)
    const P = new Float32Array(N * 3), S = new Float32Array(N * 4), A = new Float32Array(N * 3), R = new Float32Array(N * 4)
    const golden = Math.PI * (3 - Math.sqrt(5))
    let sphereI = 0
    const sphereN = Math.round(N * 0.75)
    for (let k = 0; k < N; k++) {
      const o = k * stride * 3
      const x = (bytes[o] / 255 - 0.5) * 2, y = -(bytes[o + 1] / 255 - 0.5) * 2, lum = bytes[o + 2] / 255
      const bulge = Math.sqrt(Math.max(0, 1 - x * x * 1.6 - (y - 0.2) * (y - 0.2) * 0.9))
      P.set([x, y, (lum - 0.5) * 0.28 + bulge * 0.32], k * 3)
      const isStar = k % 4 === 3
      if (isStar) {
        S.set([Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1, 1], k * 4)
      } else if (sphereI < sphereN * 0.8) {
        // Fibonacci sphere, slightly rough.
        const i = sphereI++, t = 1 - (i / (sphereN * 0.8 - 1)) * 2, rad = Math.sqrt(1 - t * t), th = golden * i
        const r = 1.18 + (Math.random() - 0.5) * 0.07
        S.set([Math.cos(th) * rad * r, t * r, Math.sin(th) * rad * r, 0], k * 4)
      } else {
        // An orbit ring around it.
        sphereI++
        const a = Math.random() * Math.PI * 2, r = 1.75 + (Math.random() - 0.5) * 0.12
        S.set([Math.cos(a) * r, (Math.random() - 0.5) * 0.05, Math.sin(a) * r * 0.42, 0], k * 4)
      }
      R.set([Math.random(), Math.random(), Math.random(), lum], k * 4)
    }
    A.set(sampleAt(N))
    buf(P, 'aP', 3); buf(S, 'aS', 4); atBuf = buf(A, 'aA', 3); buf(R, 'aR', 4)
    if (document.fonts?.load) document.fonts.load('800 100px Unbounded').then(() => {
      gl.bindBuffer(gl.ARRAY_BUFFER, atBuf); gl.bufferData(gl.ARRAY_BUFFER, sampleAt(N), gl.STATIC_DRAW)
    }).catch(() => {})
  }

  // Layout: where each shape sits, in world units, for this screen.
  const L = { aspect: 1, off0: [0, 0], sc0: 1, off2: [0, 0], sc2: 1 }
  const stage = document.querySelector('.hero__stage')
  const atBox = document.querySelector('.contact__at')
  const size = () => {
    const dpr = Math.min(phone ? 1.6 : 1.75, window.devicePixelRatio || 1)
    const w = window.innerWidth, h = window.innerHeight
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
    gl.viewport(0, 0, canvas.width, canvas.height)
    L.aspect = w / h
    const halfW = HALF_H * L.aspect, wide = L.aspect > 1.05
    if (wide) {
      L.off0 = [halfW * 0.5, HALF_H * 0.02]; L.sc0 = Math.min(1.1, HALF_H * 0.74, halfW * 0.4)
      L.off2 = [halfW * 0.45, 0]; L.sc2 = Math.min(HALF_H * 0.55, halfW * 0.4)
    } else {
      L.off0 = [0, HALF_H * 0.24]; L.sc0 = Math.min(halfW * 0.74, HALF_H * 0.36)
      L.off2 = [0, HALF_H * 0.56]; L.sc2 = Math.min(halfW * 0.62, HALF_H * 0.3)
    }
    gl.uniform1f(U.uAspect, L.aspect)
    gl.uniform1f(U.uPix, dpr * (phone ? 1.9 : 2.1) * Math.min(1.25, Math.max(0.8, h / 900)))
    gl.uniform2fv(U.uOff0, L.off0); gl.uniform1f(U.uSc0, L.sc0)
    gl.uniform2fv(U.uOff2, L.off2); gl.uniform1f(U.uSc2, L.sc2)
    // The dark orb behind the portrait (shown in light mode so the photo reads the right way round).
    if (stage) {
      const cx = w / 2 + (L.off0[0] / halfW) * (w / 2), cy = h / 2 - (L.off0[1] / HALF_H) * (h / 2)
      stage.style.setProperty('--ox', `${cx.toFixed(0)}px`); stage.style.setProperty('--oy', `${cy.toFixed(0)}px`)
      stage.style.setProperty('--or', `${((L.sc0 / HALF_H) * (h / 2) * 1.08).toFixed(0)}px`)
    }
  }

  // Pointer, eased.
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 }
  window.addEventListener('pointermove', (e) => {
    mouse.tx = (e.clientX / window.innerWidth) * 2 - 1
    mouse.ty = -((e.clientY / window.innerHeight) * 2 - 1)
  }, { passive: true })

  let m1 = 0, m2 = 0, alpha = 1, raf = 0, running = true, t0 = performance.now()
  const frame = (now) => {
    raf = running ? requestAnimationFrame(frame) : 0
    if (!N) return
    const st = window.__scrollState || { hero: 0, contact: 0 }
    const e = reduced ? 1 : 0.08
    const tm1 = Math.min(1, Math.max(0, (st.hero - 0.12) / 0.55))
    const tm2 = Math.min(1, Math.max(0, st.contact))
    m1 += (tm1 - m1) * e; m2 += (tm2 - m2) * e
    mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06
    const dim = 1 - 0.6 * Math.min(1, Math.max(0, (st.hero - 0.6) / 0.35))
    alpha = dim + (1 - dim) * m2
    gl.uniform1f(U.uT, reduced ? 0 : (now - t0) / 1000)
    gl.uniform1f(U.uM1, m1); gl.uniform1f(U.uM2, m2); gl.uniform1f(U.uAlpha, alpha)
    gl.uniform2f(U.uMouse, mouse.x * HALF_H * L.aspect, mouse.y * HALF_H)
    gl.uniform2f(U.uRot, mouse.x, mouse.y)
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.POINTS, 0, N)
    if (stage) stage.style.setProperty('--m1', m1.toFixed(3))
    // The @ sits in its placeholder box, so it scrolls with the contact section.
    if (atBox && st.contact > 0) {
      const r = atBox.getBoundingClientRect(), w = window.innerWidth, h = window.innerHeight
      if (r.width > 0) {
        const halfW = HALF_H * L.aspect
        gl.uniform2f(U.uOff2, ((r.left + r.width / 2) / w * 2 - 1) * halfW, -((r.top + r.height / 2) / h * 2 - 1) * HALF_H)
        gl.uniform1f(U.uSc2, (Math.min(r.width, r.height) / h) * HALF_H * 0.92)
      }
    }
  }

  document.addEventListener('visibilitychange', () => {
    running = !document.hidden
    if (running && !raf) raf = requestAnimationFrame(frame)
  })
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; root.classList.add('no-webgl') })

  setColors(); size()
  window.addEventListener('resize', size)
  fetch('/assets/portrait.bin').then((r) => r.arrayBuffer()).then((b) => {
    build(new Uint8Array(b)); raf = requestAnimationFrame(frame)
  }).catch(() => root.classList.add('no-webgl'))
})()
