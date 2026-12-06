// Landscape: terrain, water, wind-blown grass, trees, rocks, flowers.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { smooth } from "./noise.ts";

export const SIZE = 340, SEG = 256;

export type Season = { name: string; grass: [string, string]; ground: [string, string]; leaves: string[]; flowers: string[] };
export const SEASONS: Season[] = [
  { name: "spring", grass: ["#2f5f1f", "#9fd45a"], ground: ["#5c8f35", "#7fb04a"], leaves: ["#5f9e45", "#79b852", "#f2b6cf", "#f7c9da"], flowers: ["#ffffff", "#ffd84a", "#ff8fc0", "#b48cff"] },
  { name: "summer", grass: ["#26501a", "#7fb043"], ground: ["#4d7f2d", "#6c9a3c"], leaves: ["#3f7a35", "#4f8a3c", "#5f9a45", "#356b30"], flowers: ["#ffffff", "#ffd84a", "#ff5a5a", "#8a7dff"] },
  { name: "autumn", grass: ["#4d4f1e", "#c2a948"], ground: ["#6d7a35", "#8f8a40"], leaves: ["#d9822b", "#e0a63a", "#c4562a", "#9a8f35", "#5f8a3c"], flowers: ["#ffffff", "#ffb347", "#e0553a", "#d9c34a"] },
];

export interface Land {
  heightAt(x: number, z: number): number;
  slopeAt(x: number, z: number): number;
  pathAt(x: number, z: number): number; // 0..1
  freeAt(x: number, z: number): boolean; // not reserved by landmarks
  grid: Float32Array; // (SEG+1)^2 heights
  noise: (x: number, y: number) => number;
  rand: () => number;
}

// 3D value noise for shaders.
const VN = /* glsl */ `
  float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

export function terrainMesh(land: Land, season: Season) {
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG).rotateX(-Math.PI / 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, land.grid[i]);
  geo.computeVertexNormals();
  const n = geo.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color(), g1 = new THREE.Color(season.ground[0]), g2 = new THREE.Color(season.ground[1]);
  const sand = new THREE.Color("#d9c799"), wet = new THREE.Color("#a3916a"), rock = new THREE.Color("#7c766c"), dirt = new THREE.Color("#9a7a50");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    c.copy(g1).lerp(g2, 0.5 + 0.5 * land.noise(x * 0.05, z * 0.05));
    c.lerp(rock, smooth(0.82, 0.68, n.getY(i)));
    c.lerp(sand, smooth(1.4, 0.6, y));
    c.lerp(wet, smooth(0, -1.5, y));
    c.lerp(dirt, land.pathAt(x, z) * 0.85);
    c.multiplyScalar(0.92 + 0.08 * land.noise(x * 0.4, z * 0.4));
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  // Close-up detail: multi-scale colour breakup and a derivative bump, faded with distance.
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = "varying vec3 vTW;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvTW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "varying vec3 vTW;\n" + VN + sh.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        diffuseColor.rgb *= 0.88 + 0.24 * (vn(vTW * 0.12) * 0.65 + vn(vTW * 0.7) * 0.35);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          float fade = 1.0 - smoothstep(10.0, 45.0, length(vViewPosition));
          float bh = (vn(vTW * 3.0) * 0.5 + vn(vTW * 9.0) * 0.5) * 0.05 * fade;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(bh) * r1 + dFdy(bh) * r2));
        }`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

export function water(land: Land) {
  const N = SEG + 1, data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) data[i * 4] = Math.min(255, Math.max(0, (-land.grid[i] / 6) * 255));
  // Grid rows run -z → +z, matching uv.y = z / SIZE + 0.5 in the shader.
  const depth = new THREE.DataTexture(data, N, N);
  depth.flipY = false;
  depth.magFilter = depth.minFilter = THREE.LinearFilter;
  depth.needsUpdate = true;
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uSize: { value: SIZE }, uDepth: { value: null },
    uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uZenith: { value: new THREE.Color() },
    uDeep: { value: new THREE.Color("#0f4a63") }, uShallow: { value: new THREE.Color("#3fa7a8") },
  }]);
  uniforms.uDepth.value = depth;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600, 1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms, transparent: true, fog: true, depthWrite: false,
      vertexShader: /* glsl */ `
        #include <fog_pars_vertex>
        varying vec3 vW;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <fog_pars_fragment>
        uniform float uTime, uSize; uniform sampler2D uDepth; uniform vec3 uSunDir, uSunCol, uSky, uZenith, uDeep, uShallow; varying vec3 vW;
        vec2 wave(vec2 p, vec2 d, float f, float s){ return d * cos(dot(p, d) * f + uTime * s) * f; }
        void main(){
          vec2 p = vW.xz;
          vec2 g = wave(p, normalize(vec2(1.0, 0.3)), 0.35, 1.1) * 0.07 + wave(p, normalize(vec2(-0.4, 1.0)), 0.7, 1.6) * 0.04
                 + wave(p, normalize(vec2(0.7, -0.8)), 1.5, 2.3) * 0.02 + wave(p, normalize(vec2(-0.9, -0.2)), 3.1, 3.2) * 0.01;
          vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 v = normalize(cameraPosition - vW);
          float fres = 0.08 + 0.92 * pow(1.0 - max(dot(v, n), 0.0), 5.0);
          vec2 uv = p / uSize + 0.5;
          float d = (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) ? 1.0 : texture2D(uDepth, uv).r;
          vec3 r = reflect(-v, n);
          vec3 c = mix(mix(uShallow, uDeep, smoothstep(0.0, 0.5, d)), mix(uSky, uZenith, smoothstep(0.0, 0.45, r.y)), fres);
          float sd = max(dot(r, uSunDir), 0.0);
          c += uSunCol * (pow(sd, 220.0) * 4.0 + pow(sd, 24.0) * 0.25);
          float foam = smoothstep(0.05, 0.0, d) * (0.55 + 0.45 * sin(uTime * 1.8 + p.x * 0.7 + p.y * 0.5));
          c = mix(c, vec3(1.0), foam * 0.75);
          gl_FragColor = vec4(c, max(mix(0.4, 0.95, smoothstep(0.0, 0.2, d)), foam));
          #include <fog_fragment>
        }`,
    }),
  );
  return { mesh, uniforms };
}

// Instanced grass blades, swaying in the vertex shader.
export function grass(land: Land, season: Season, count: number) {
  const blade = new THREE.PlaneGeometry(0.08, 1, 1, 4);
  blade.translate(0, 0.5, 0);
  const bp = blade.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) bp.setX(i, bp.getX(i) * (1 - bp.getY(i) * 0.9));
  const tint = new Float32Array(count);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uBase: { value: new THREE.Color(season.grass[0]) }, uTip: { value: new THREE.Color(season.grass[1]) }, uLight: { value: new THREE.Color(1, 1, 1) },
  }]);
  const mesh = new THREE.InstancedMesh(blade, new THREE.ShaderMaterial({
    uniforms, fog: true, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute float aTint; uniform float uTime; varying float vY, vT;
      void main(){
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        float h = position.y;
        float wind = sin(uTime * 1.6 + w.x * 0.13 + w.z * 0.09) * 0.6 + sin(uTime * 3.3 + w.x * 0.7) * 0.15;
        w.x += wind * h * h * 0.35; w.z += wind * h * h * 0.18;
        vY = h; vT = aTint;
        vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uBase, uTip, uLight; varying float vY, vT;
      void main(){ gl_FragColor = vec4(mix(uBase * 0.6, uTip, vY) * (0.75 + vT * 0.5) * uLight, 1.0);
        #include <fog_fragment>
      }`,
  }), count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let n = 0;
  for (let t = 0; t < count * 4 && n < count; t++) {
    const x = (land.rand() - 0.5) * SIZE, z = (land.rand() - 0.5) * SIZE;
    const h = land.heightAt(x, z);
    if (h < 0.9 || land.slopeAt(x, z) > 0.7 || land.pathAt(x, z) > 0.15 || !land.freeAt(x, z)) continue;
    if (land.noise(x * 0.03 + 9, z * 0.03) < -0.35) continue; // bare patches
    q.setFromAxisAngle(up, land.rand() * Math.PI);
    s.set(1, 0.3 + land.rand() * 0.45, 1);
    m.compose(v.set(x, h - 0.05, z), q, s);
    mesh.setMatrixAt(n, m);
    tint[n++] = land.rand();
  }
  mesh.count = n;
  blade.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 1));
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

// Shared wind uniform for tree crowns.
export const windTime = { value: 0 };
function swaying(mat: THREE.MeshStandardMaterial) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windTime;
    sh.vertexShader = "uniform float uTime;\nvarying vec3 vLeaf;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vLeaf = position + instanceMatrix[3].xyz;
      float sw = sin(uTime * 1.3 + instanceMatrix[3].x * 0.2 + instanceMatrix[3].z * 0.17);
      transformed.x += sw * 0.05 * max(position.y, 0.0); transformed.z += sw * 0.03 * max(position.y, 0.0);`);
    // Leaf-clump breakup: cheap 3D value noise on the crown surface.
    sh.fragmentShader = "varying vec3 vLeaf;\n" + VN + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      diffuseColor.rgb *= 0.7 + 0.45 * vn(vLeaf * 2.6) + 0.15 * vn(vLeaf * 7.0);`);
  };
  return mat;
}
// Bake height-based ambient occlusion into vertex colours (dark underside, bright top).
const ao = (g: THREE.BufferGeometry, y0: number, y1: number) => {
  const p = g.attributes.position as THREE.BufferAttribute, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) col.fill(0.4 + 0.55 * smooth(y0, y1, p.getY(i)), i * 3, i * 3 + 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
};
const jitter = (g: THREE.BufferGeometry, rand: () => number, k: number) => {
  const p = g.attributes.position as THREE.BufferAttribute;
  const seen = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(key)) seen.set(key, [(rand() - 0.5) * k, (rand() - 0.5) * k, (rand() - 0.5) * k]);
    const d = seen.get(key)!;
    p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
  }
  g.computeVertexNormals();
  return g;
};

export type Collider = { x: number; z: number; r: number };

export function trees(land: Land, season: Season, count: number, colliders: Collider[]) {
  const rand = land.rand;
  const pineCrown = mergeGeometries([
    new THREE.ConeGeometry(1.7, 2.8, 7).translate(0, 2.4, 0),
    new THREE.ConeGeometry(1.3, 2.4, 7).translate(0, 3.9, 0),
    new THREE.ConeGeometry(0.85, 2, 7).translate(0, 5.2, 0),
  ]);
  ao(pineCrown, 1, 6);
  const roundCrown = ao(mergeGeometries([[0, 4, 0, 1.7], [0.9, 3.6, 0.4, 1.2], [-0.8, 3.7, -0.5, 1.25], [0.2, 3.5, -1, 1.1], [-0.3, 5, 0.3, 1.1]]
    .map(([x, y, z, r]) => jitter(new THREE.IcosahedronGeometry(r, 1), rand, 0.25).translate(x, y, z))), 2.4, 5.6);
  const trunk = new THREE.CylinderGeometry(0.17, 0.28, 3, 6).translate(0, 1.5, 0);
  const leafMat = () => swaying(new THREE.MeshStandardMaterial({ flatShading: true, vertexColors: true, roughness: 0.9 }));
  const make = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.castShadow = m.receiveShadow = true;
    m.count = 0;
    return m;
  };
  const pines = make(pineCrown, leafMat()), rounds = make(roundCrown, leafMat()), trunks = make(trunk, new THREE.MeshStandardMaterial({ color: "#5b3d26", roughness: 1 }));
  const pineCols = ["#2c5532", "#335f38", "#28492d"].map((c) => new THREE.Color(c));
  const leafCols = season.leaves.map((c) => new THREE.Color(c));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let t = 0; t < count * 20 && trunks.count < count; t++) {
    const x = (rand() - 0.5) * SIZE, z = (rand() - 0.5) * SIZE;
    const h = land.heightAt(x, z);
    if (h < 1.3 || land.slopeAt(x, z) > 0.6 || land.pathAt(x, z) > 0 || !land.freeAt(x, z) || Math.hypot(x, z) < 16) continue;
    const forest = smooth(-0.15, 0.45, land.noise(x * 0.018 + 40, z * 0.018));
    if (rand() > forest * 0.9 + 0.03) continue;
    if (colliders.some((c) => Math.abs(c.x - x) < 2.5 && Math.abs(c.z - z) < 2.5)) continue;
    const sc = 0.8 + rand() * 0.8, pine = land.noise(x * 0.01, z * 0.01 + 7) > 0.05 || h > 14;
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    m.compose(v.set(x, h - 0.2, z), q, s.set(sc, sc * (0.9 + rand() * 0.3), sc));
    const crown = pine ? pines : rounds;
    crown.setMatrixAt(crown.count, m);
    crown.setColorAt(crown.count++, (pine ? pineCols : leafCols)[Math.floor(rand() * (pine ? 3 : leafCols.length))]);
    trunks.setMatrixAt(trunks.count++, m);
    colliders.push({ x, z, r: 0.45 * sc });
  }
  return [pines, rounds, trunks];
}

export function scatter(land: Land, season: Season, colliders: Collider[]) {
  const rand = land.rand, out: THREE.InstancedMesh[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), e = new THREE.Euler();
  const place = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, ok: (x: number, z: number, h: number) => boolean, size: () => number, colors: THREE.Color[], sink: number, collide = false) => {
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.count = 0;
    for (let t = 0; t < n * 30 && mesh.count < n; t++) {
      const x = (rand() - 0.5) * SIZE, z = (rand() - 0.5) * SIZE, h = land.heightAt(x, z);
      if (!ok(x, z, h) || !land.freeAt(x, z) || Math.hypot(x, z) < 12) continue;
      const sc = size();
      m.compose(v.set(x, h - sink * sc, z), q.setFromEuler(e.set(rand(), rand() * 6, rand())), s.set(sc, sc * (0.6 + rand() * 0.5), sc));
      mesh.setMatrixAt(mesh.count, m);
      mesh.setColorAt(mesh.count++, colors[Math.floor(rand() * colors.length)]);
      if (collide && sc > 0.7) colliders.push({ x, z, r: sc * 0.85 });
    }
    out.push(mesh);
    return mesh;
  };
  const rocks = place(jitter(new THREE.DodecahedronGeometry(1, 1), rand, 0.35), new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.95 }), 110,
    (x, z, h) => h > -0.5 && land.pathAt(x, z) === 0, () => 0.35 + rand() ** 2 * 2.2, ["#8a857b", "#7a756c", "#9b958a"].map((c) => new THREE.Color(c)), 0.3, true);
  rocks.castShadow = rocks.receiveShadow = true;
  const bushes = place(ao(jitter(new THREE.IcosahedronGeometry(0.9, 1), rand, 0.3), -0.6, 0.8), swaying(new THREE.MeshStandardMaterial({ flatShading: true, vertexColors: true, roughness: 0.9 })), 180,
    (x, z, h) => h > 1.2 && land.pathAt(x, z) === 0 && land.noise(x * 0.018 + 40, z * 0.018) > -0.2, () => 0.6 + rand() * 0.8, season.leaves.slice(0, 3).map((c) => new THREE.Color(c).multiplyScalar(0.8)), 0.25);
  bushes.castShadow = true;
  // Wildflower meadows.
  place(new THREE.IcosahedronGeometry(0.09, 0).translate(0, 4, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), 5000,
    (x, z, h) => h > 1 && land.pathAt(x, z) < 0.1 && land.noise(x * 0.025 - 20, z * 0.025) > 0.15, () => 0.08 + rand() * 0.05, season.flowers.map((c) => new THREE.Color(c)), 0).frustumCulled = false;
  return out;
}
