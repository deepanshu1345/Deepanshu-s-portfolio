// The explorable world, generated from src/data/resume.ts.
import * as THREE from "three";
import { education, experience, profile, projects, skillGroups, stats } from "../data/resume.ts";
import { textTexture } from "./fx.ts";

export const RADIUS = 95;
export const GROUP_COLORS = ["#d4ff3a", "#3fd8ff", "#ff5fd2", "#ff9a3d"];

export type Spot = { id: string; label: string; x: number; z: number; r: number; color: string; html: string; visited?: boolean };
export type Skill = { name: string; group: number; obj: THREE.Group; beam: THREE.Mesh; x: number; z: number; got?: boolean };
export type Collider = { x: number; z: number; r: number };

// Deterministic layout.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const glow = (hex: string, k = 1.6) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: k, metalness: 0.6, roughness: 0.25 });
const shiny = new THREE.MeshStandardMaterial({ color: "#0c0e1a", roughness: 0.25, metalness: 0.9 });
const chips = (items: string[]) => `<div class="chips">${items.map((s) => `<span>${s}</span>`).join("")}</div>`;
const list = (items: string[]) => `<ul>${items.map((s) => `<li>${s}</li>`).join("")}</ul>`;

// Flat text sign; brightness under ~0.6 keeps it out of the bloom halo.
function sign(lines: [string, number, string][], w: number, h: number, k = 0.9) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: textTexture(lines, 1024, Math.round((1024 * h) / w)), transparent: true, depthWrite: false, side: THREE.DoubleSide, color: new THREE.Color(k, k, k) }),
  );
  return m;
}
function label(text: string, color: string, h = 0.55) {
  const tex = textTexture([[text, 96, color]], 768, 160);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, color: new THREE.Color(0.85, 0.85, 0.85) }));
  s.scale.set(h * 4.8, h, 1);
  return s;
}
function windows(color: string) {
  const c = Object.assign(document.createElement("canvas"), { width: 128, height: 256 });
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 128, 256);
  for (let y = 4; y < 256; y += 12) for (let x = 4; x < 128; x += 10) {
    const r = rand();
    if (r < 0.45) continue;
    g.fillStyle = r > 0.93 ? color : `rgba(150,170,255,${0.15 + r * 0.35})`;
    g.fillRect(x, y, 6, 7);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Rotate a group (front = +z) to face the world center.
const faceCenter = (o: THREE.Object3D) => (o.rotation.y = Math.atan2(-o.position.x, -o.position.z));

export function buildWorld(scene: THREE.Scene) {
  const spots: Spot[] = [];
  const skills: Skill[] = [];
  const colliders: Collider[] = [];
  const spinners: THREE.Object3D[] = [];
  const spot = (s: Spot) => spots.push(s);

  // ---------- ground, grid, boundary, paths ----------
  const ground = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 128), new THREE.MeshStandardMaterial({ color: "#070810", roughness: 0.22, metalness: 0.85 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  const grid = new THREE.Mesh(
    new THREE.CircleGeometry(RADIUS, 128),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW;
        void main(){
          vec2 p = vW.xz / 4.0;
          vec2 gr = abs(fract(p - 0.5) - 0.5) / fwidth(p);
          float l = 1.0 - min(min(gr.x, gr.y), 1.0);
          float d = length(vW.xz);
          vec3 c = mix(vec3(0.25, 0.85, 1.0), vec3(0.83, 1.0, 0.23), smoothstep(10.0, 90.0, d));
          gl_FragColor = vec4(c * l * 0.22 * smoothstep(${RADIUS.toFixed(1)}, 30.0, d), 1.0);
        }`,
    }),
  );
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = 0.01;
  const edge = new THREE.Mesh(new THREE.TorusGeometry(RADIUS, 0.1, 8, 200), glow("#d4ff3a", 0.7));
  edge.rotation.x = Math.PI / 2;
  scene.add(ground, grid, edge);
  for (let i = 0; i < 4; i++) {
    const path = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 30), glow(i % 2 ? "#3fd8ff" : "#d4ff3a", 0.12));
    const a = (i * Math.PI) / 2;
    path.rotation.set(-Math.PI / 2, 0, a);
    path.position.set(Math.sin(a) * 25, 0.02, Math.cos(a) * 25);
    scene.add(path);
  }

  // ---------- center: About / Hire terminal ----------
  const kiosk = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3, 0.5, 48), shiny);
  base.receiveShadow = true;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.06, 8, 96), glow("#d4ff3a", 2.5));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.3;
  const screen = sign([["ABOUT ME", 120, "#d4ff3a"], [profile.role.toUpperCase(), 64, "#ffffff"], ["press E to connect", 46, "#9aa1c4"]], 3.4, 1.9);
  screen.position.set(0, 2.2, 1.1);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.6, 0.3), shiny);
  post.position.set(0, 1, 0.9);
  post.castShadow = true;
  kiosk.add(base, ring, screen, post);
  kiosk.position.set(0, 0, -2);
  scene.add(kiosk);
  colliders.push({ x: 0, z: -2, r: 2.9 });
  spot({
    id: "about", label: "About & contact", x: 0, z: 1.5, r: 3.5, color: "#d4ff3a",
    html: `<p class="kicker">ABOUT · ${profile.location}</p><h2>${profile.name}</h2><h3>${profile.role}</h3><p>${profile.bio}</p>
      <div class="links"><a href="${profile.resumePdf}" download>Download resume</a><a href="${profile.github}" target="_blank" rel="noopener">GitHub</a><a href="${profile.linkedin}" target="_blank" rel="noopener">LinkedIn</a><a href="mailto:${profile.email}">Email</a><a href="./">Portfolio</a></div>`,
  });

  // ---------- north: experience towers ----------
  experience.forEach((e, i) => {
    const x = i ? 15 : -15, z = -60, h = i ? 26 : 36, color = i ? "#ff9a3d" : "#3fd8ff";
    const tower = new THREE.Group();
    const tex = windows(color);
    tex.repeat.set(1.5, h / 14);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(11, h, 11),
      new THREE.MeshStandardMaterial({ color: "#0a0c16", roughness: 0.3, metalness: 0.85, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 1.3 }),
    );
    body.position.y = h / 2;
    body.castShadow = body.receiveShadow = true;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry), new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2) }));
    edges.position.y = h / 2;
    const top = sign([[e.company, 110, "#ffffff"]], 10, 2.2, 1.2);
    top.position.set(0, h - 2.5, 5.6);
    const door = sign([[e.role, 72, color], [e.period, 56, "#ffffff"], ["press E", 44, "#9aa1c4"]], 7, 2.6);
    door.position.set(0, 4.2, 5.6);
    const pad = new THREE.Mesh(new THREE.RingGeometry(2, 2.3, 64), glow(color, 2.5));
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, 0.03, 8);
    tower.add(body, edges, top, door, pad);
    tower.position.set(x, 0, z);
    faceCenter(tower);
    scene.add(tower);
    const lamp = new THREE.PointLight(color, 60, 30, 1.8);
    lamp.position.set(x, 4, z + 10);
    scene.add(lamp);
    colliders.push({ x, z, r: 7.6 });
    const p = new THREE.Vector3(0, 0, 8).applyEuler(tower.rotation).add(tower.position);
    spot({
      id: `exp-${i}`, label: `${e.company}`, x: p.x, z: p.z, r: 3.2, color,
      html: `<p class="kicker">EXPERIENCE · ${e.period} · ${e.location}</p><h2>${e.role}</h2><h3>${e.company}</h3><p>${e.summary}</p>${list(e.highlights)}${chips(e.stack)}`,
    });
  });

  // ---------- east: project pedestals with holographic architecture ----------
  projects.forEach((p, i) => {
    const color = ["#d4ff3a", "#3fd8ff", "#ff5fd2"][i];
    const g = new THREE.Group();
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 0.7, 48), shiny);
    ped.position.y = 0.35;
    ped.castShadow = ped.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.05, 8, 96), glow(color, 2.5));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.72;
    const holo = new THREE.Group();
    const pts: THREE.Vector3[] = [];
    p.flow.forEach((step, k) => {
      const a = (k / p.flow.length) * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * 1.7, 1.6 + k * 0.55, Math.sin(a) * 1.7);
      pts.push(v);
      const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), glow(color, 2));
      node.position.copy(v);
      const l = label(step, "#ffffff", 0.32);
      l.position.copy(v).add(new THREE.Vector3(0, 0.35, 0));
      holo.add(node, l);
    });
    holo.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5) })));
    spinners.push(holo);
    const title = sign([[p.name, 80, "#ffffff"], [p.metric ?? "", 96, color], ["press E", 44, "#9aa1c4"]], 8, 3.2);
    title.position.set(0, 6.2, 0);
    g.add(ped, rim, holo, title);
    const a = -0.45 + i * 0.45;
    g.position.set(Math.cos(a) * 52, 0, Math.sin(a) * 52);
    faceCenter(g);
    holo.rotation.y = 0;
    scene.add(g);
    colliders.push({ x: g.position.x, z: g.position.z, r: 2.6 });
    const front = new THREE.Vector3(0, 0, 3.6).applyEuler(g.rotation).add(g.position);
    spot({
      id: `proj-${i}`, label: p.name, x: front.x, z: front.z, r: 3.2, color,
      html: `<p class="kicker">PROJECT · ${p.metric ?? ""}</p><h2>${p.name}</h2><h3>${p.tagline}</h3><p>${p.description}</p>
        <div class="flow">${p.flow.map((f) => `<span>${f}</span>`).join("<i>→</i>")}</div>${list(p.highlights)}${chips(p.stack)}`,
    });
  });

  // ---------- west: impact pillars ----------
  const impact = new THREE.Group();
  stats.forEach((s, i) => {
    const h = 7 + i * 1.5, color = GROUP_COLORS[i];
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.4, h, 2.4), new THREE.MeshStandardMaterial({ color: "#0a0c16", roughness: 0.3, metalness: 0.9 }));
    pillar.position.set((i - 1.5) * 5, h / 2, 0);
    pillar.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.25, 2.5), glow(color, 2.5));
    cap.position.set(pillar.position.x, h, 0);
    const txt = sign([[s.value, 150, color], [s.label, 54, "#ffffff"]], 4.6, 2.4);
    txt.position.set(pillar.position.x, h + 2, 0);
    impact.add(pillar, cap, txt);
  });
  impact.position.set(-58, 0, 0);
  faceCenter(impact);
  scene.add(impact);
  for (let i = 0; i < 4; i++) colliders.push({ x: -58, z: (i - 1.5) * -5, r: 1.8 });
  spot({
    id: "impact", label: "Impact", x: -50, z: 0, r: 4, color: "#ff5fd2",
    html: `<p class="kicker">IMPACT</p><h2>Numbers that shipped</h2><div class="stats">${stats.map((s) => `<div><b>${s.value}</b>${s.label}<small>${s.note}</small></div>`).join("")}</div>`,
  });

  // ---------- south: education arch ----------
  const arch = new THREE.Group();
  for (const x of [-4, 4]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1, 7, 1), shiny);
    pil.position.set(x, 3.5, 0);
    pil.castShadow = true;
    arch.add(pil);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.5, 1.2), glow("#3fd8ff", 1.8));
  beam.position.y = 7.2;
  const eduSign = sign([["EDUCATION", 110, "#3fd8ff"], ["press E", 44, "#9aa1c4"]], 7, 1.8);
  eduSign.position.set(0, 9, 0);
  arch.add(beam, eduSign);
  arch.position.set(0, 0, 56);
  faceCenter(arch);
  scene.add(arch);
  colliders.push({ x: -4, z: 56, r: 0.9 }, { x: 4, z: 56, r: 0.9 });
  spot({
    id: "edu", label: "Education", x: 0, z: 56, r: 3.5, color: "#3fd8ff",
    html: `<p class="kicker">EDUCATION</p><h2>Computer applications</h2>${education.map((e) => `<div class="edu"><b>${e.degree}</b><span>${e.institution} · ${e.location} · ${e.period}</span></div>`).join("")}`,
  });

  // ---------- skill orbs, one zone per group (diagonals) ----------
  skillGroups.forEach((grp, gi) => {
    const color = GROUP_COLORS[gi];
    const base = -Math.PI * 0.75 + gi * (Math.PI / 2); // NW, NE, SE, SW
    const zoneSign = sign([[grp.name, 120, color], ["skill zone", 48, "#9aa1c4"]], 9, 2.4, 1);
    zoneSign.position.set(Math.cos(base) * 40, 9, Math.sin(base) * 40);
    faceCenter(zoneSign);
    scene.add(zoneSign);
    const core = glow(color, 2.2);
    for (const name of grp.items) {
      let x = 0, z = 0;
      for (let t = 0; t < 200; t++) {
        const a = base + (rand() - 0.5) * 1.1, r = 22 + rand() * 62;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
        if (skills.every((s) => Math.hypot(s.x - x, s.z - z) > 6) && colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 3)) break;
      }
      const obj = new THREE.Group();
      const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), core);
      gem.castShadow = true;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.03, 8, 48), core);
      const tag = label(name, color);
      tag.position.y = 1.2;
      obj.add(gem, halo, tag);
      obj.position.set(x, 1.3, z);
      const beamMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 30, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.5), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      beamMesh.position.set(x, 15, z);
      scene.add(obj, beamMesh);
      skills.push({ name, group: gi, obj, beam: beamMesh, x, z });
    }
  });

  // ---------- background skyline beyond the platform ----------
  const sky = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: "#05060c", roughness: 0.5, metalness: 0.8, emissive: "#ffffff", emissiveMap: (() => { const t = windows("#d4ff3a"); t.repeat.set(2, 4); return t; })(), emissiveIntensity: 0.9 }),
    160,
  );
  const m = new THREE.Matrix4();
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2, r = 125 + rand() * 110, h = 20 + rand() * 90, w = 6 + rand() * 12;
    m.compose(new THREE.Vector3(Math.cos(a) * r, h / 2 - 25, Math.sin(a) * r), new THREE.Quaternion(), new THREE.Vector3(w, h, w));
    sky.setMatrixAt(i, m);
  }
  scene.add(sky);

  // ---------- drifting motes ----------
  const N = 2500, mp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) mp.set([(rand() - 0.5) * 190, rand() * 22, (rand() - 0.5) * 190], i * 3);
  const motesU = { uTime: { value: 0 }, uPixel: { value: 1 } };
  const motes = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(mp, 3)),
    new THREE.ShaderMaterial({
      uniforms: motesU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `uniform float uTime, uPixel; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y + uTime * 0.4, 22.0); p.x += sin(uTime * 0.3 + position.z) * 0.8;
          vA = 0.4 + 0.6 * sin(uTime * 2.0 + position.x);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uPixel * 60.0 / -mv.z; }`,
      fragmentShader: /* glsl */ `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(0.6, 0.9, 1.0) * smoothstep(0.5, 0.0, d) * vA, 1.0); }`,
    }),
  );
  motes.frustumCulled = false;
  scene.add(motes);

  function update(dt: number, time: number, pixel: number) {
    motesU.uTime.value = time;
    motesU.uPixel.value = pixel;
    for (const s of spinners) s.rotation.y += dt * 0.4;
    for (const s of skills) {
      if (s.got) continue;
      s.obj.position.y = 1.3 + Math.sin(time * 2 + s.x) * 0.15;
      s.obj.children[0].rotation.y += dt * 1.5;
      s.obj.children[1].rotation.x = time * 1.2 + s.z;
    }
  }

  return { spots, skills, colliders, update };
}
