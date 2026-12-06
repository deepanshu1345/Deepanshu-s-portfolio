// Visual building blocks: particle tunnel, nebula sky, post stack, text textures, name morph.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const DEPTH = 420; // tunnel length that wraps around the camera

// Shared tunnel vertex logic; LINES variant stretches each particle into a speed streak.
const tunnelVert = /* glsl */ `
  attribute vec4 aSeed; // angle, depth, radius jitter, color mix
  #ifdef LINES
  attribute float aEnd;
  #endif
  uniform float uTime, uCamZ, uPixel, uStreak;
  varying float vMix, vFade;
  void main() {
    float local = mod(uCamZ + 20.0 + aSeed.y * ${DEPTH.toFixed(1)}, ${DEPTH.toFixed(1)});
    float z = uCamZ + 20.0 - local;
    float a = aSeed.x + uTime * 0.05 * (aSeed.z - 0.5) + sin(z * 0.02) * 0.4;
    float r = 7.5 + aSeed.z * 7.0 + sin(z * 0.045 + aSeed.x * 3.0) * 1.6;
    vec3 p = vec3(cos(a) * r, sin(a) * r * 0.75, z);
    #ifdef LINES
    p.z += aEnd * uStreak;
    #endif
    vMix = aSeed.w;
    vFade = smoothstep(${DEPTH.toFixed(1)}, ${(DEPTH * 0.55).toFixed(1)}, local) * smoothstep(0.0, 18.0, local);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (0.6 + step(0.985, aSeed.w) * 2.2) * uPixel * 55.0 / -mv.z;
  }
`;

const tunnelFrag = /* glsl */ `
  uniform vec3 uColA, uColB;
  varying float vMix, vFade;
  void main() {
    #ifndef LINES
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float s = smoothstep(0.5, 0.0, d);
    #else
    float s = 0.55;
    #endif
    vec3 c = mix(uColA, uColB, vMix) * (1.0 + step(0.985, vMix) * 3.0);
    gl_FragColor = vec4(c * s * vFade, s * vFade);
  }
`;

export function createTunnel(count: number, streaks: number) {
  const uniforms = {
    uTime: { value: 0 }, uCamZ: { value: 0 }, uPixel: { value: 1 }, uStreak: { value: 2 },
    uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() },
  };
  const seed = (n: number, per: number) => {
    const a = new Float32Array(n * per * 4);
    for (let i = 0; i < n; i++) {
      const s = [Math.random() * Math.PI * 2, Math.random(), Math.random(), Math.random()];
      for (let k = 0; k < per; k++) a.set(s, (i * per + k) * 4);
    }
    return new THREE.BufferAttribute(a, 4);
  };
  const mat = (lines: boolean) =>
    new THREE.ShaderMaterial({
      uniforms, vertexShader: tunnelVert, fragmentShader: tunnelFrag, defines: lines ? { LINES: "" } : {},
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });

  const pg = new THREE.BufferGeometry();
  pg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  pg.setAttribute("aSeed", seed(count, 1));
  const points = new THREE.Points(pg, mat(false));

  const lg = new THREE.BufferGeometry();
  lg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(streaks * 6), 3));
  lg.setAttribute("aSeed", seed(streaks, 2));
  lg.setAttribute("aEnd", new THREE.BufferAttribute(new Float32Array(streaks * 2).map((_, i) => i % 2), 1));
  const lines = new THREE.LineSegments(lg, mat(true));

  for (const o of [points, lines]) o.frustumCulled = false;
  const group = new THREE.Group().add(points, lines);
  return { group, uniforms };
}

// Procedural nebula + stars on a camera-following sphere.
export function createSky() {
  const uniforms = { uTime: { value: 0 }, uColA: { value: new THREE.Color() }, uColB: { value: new THREE.Color() } };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(800, 48, 32),
    new THREE.ShaderMaterial({
      uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uColA, uColB; varying vec3 vDir;
        float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
        float n(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float fbm(vec3 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*n(p); p*=2.03; a*=0.5; } return v; }
        void main(){
          vec3 d = vDir; float t = uTime * 0.01;
          float f = fbm(d * 3.0 + vec3(t, 0.0, -t));
          float g = fbm(d * 6.0 + f * 2.0);
          vec3 c = mix(uColA, uColB, g) * pow(f, 3.2) * 0.35;
          float s = step(0.9975, h(floor(d * 400.0))) * (0.5 + 0.5 * sin(uTime * 2.0 + h(d) * 40.0));
          gl_FragColor = vec4(c + s * 1.5, 1.0);
        }`,
    }),
  );
  return { mesh, uniforms };
}

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.95, 0.55, 0.5);
  composer.addPass(bloom);
  const lens = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAberr: { value: 0.004 }, uFlash: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float uTime, uAberr, uFlash; varying vec2 vUv;
      void main(){
        vec2 d = vUv - 0.5; float r = dot(d, d);
        vec2 o = d * uAberr * (1.0 + r * 6.0);
        vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
        c *= smoothstep(0.85, 0.15, r * 1.6);                                   // vignette
        c += (fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.035; // grain
        c = mix(c, vec3(1.0, 0.25, 0.35), uFlash * 0.35);                       // damage flash
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  composer.addPass(lens);
  composer.addPass(new OutputPass());
  return { composer, bloom, lens: lens.uniforms };
}

// Canvas text → texture. Lines: [text, px size, color].
export function textTexture(lines: [string, number, string][], w = 1024, h = 512) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const total = lines.reduce((s, l) => s + l[1] * 1.25, 0);
  let y = h / 2 - total / 2;
  for (const [t, size, color] of lines) {
    g.font = `600 ${size}px Geist, "Geist Mono", system-ui, sans-serif`;
    g.fillStyle = color;
    g.shadowColor = color;
    g.shadowBlur = size * 0.4;
    y += size * 0.625;
    g.fillText(t, w / 2, y, w * 0.94);
    y += size * 0.625;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Particles that fly in from a cloud and assemble into text.
export function createNameMorph(text: string, sub: string) {
  const W = 1400, H = 360;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.textAlign = "center";
  g.font = "700 150px Geist, system-ui, sans-serif";
  g.fillText(text, W / 2, 170, W * 0.96);
  g.font = "500 54px 'Geist Mono', monospace";
  g.fillText(sub, W / 2, 290);
  const data = g.getImageData(0, 0, W, H).data;

  const target: number[] = [];
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) if (data[(y * W + x) * 4 + 3] > 128) target.push((x / W - 0.5) * 30, (0.5 - y / H) * 7.7, 0);
  const n = target.length / 3;
  const start = new Float32Array(n * 3);
  const delay = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(20 + Math.random() * 40);
    start.set([v.x, v.y, v.z - 30], i * 3);
    delay[i] = Math.random() * 0.35;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(target), 3));
  geo.setAttribute("aStart", new THREE.BufferAttribute(start, 3));
  geo.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
  const uniforms = { uT: { value: 0 }, uTime: { value: 0 }, uPixel: { value: 1 } };
  const points = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aStart; attribute float aDelay; uniform float uT, uTime, uPixel; varying vec3 vC;
        void main(){
          float k = clamp((uT - aDelay) / 0.65, 0.0, 1.0); k = 1.0 - pow(1.0 - k, 4.0);
          vec3 p = mix(aStart, position, k);
          p += vec3(sin(uTime * 2.0 + position.y * 3.0), cos(uTime * 1.7 + position.x), 0.0) * 0.04;
          vC = mix(vec3(0.49, 0.53, 1.0), vec3(0.83, 1.0, 0.23), clamp(position.x / 30.0 + 0.5, 0.0, 1.0)) * (1.0 + (1.0 - k) * 3.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uPixel * 7.0 / -mv.z * 10.0;
        }`,
      fragmentShader: /* glsl */ `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vC * smoothstep(0.5, 0.0, d), 1.0); }`,
    }),
  );
  points.frustumCulled = false;
  return { points, uniforms };
}
