// THE PROMPT: the player's question flies through the resume as a pipeline.
import "./game.css";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { experience, profile, projects, stats } from "../data/resume.ts";
import { Sfx } from "./audio.ts";
import { createNameMorph, createPost, createSky, createTunnel, textTexture } from "./fx.ts";

const $ = (id: string) => document.getElementById(id)!;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mobile = matchMedia("(pointer: coarse)").matches;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ canvas: $("gl") as HTMLCanvasElement, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x05050f, 0.011);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 2000);
scene.add(new THREE.AmbientLight(0x6070ff, 0.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(3, 5, 4);
scene.add(sun);

const tunnel = createTunnel(mobile ? 22000 : 60000, mobile ? 600 : 1600);
const sky = createSky();
scene.add(tunnel.group, sky.mesh);
const post = createPost(renderer, scene, camera);

// ---------- player: a glowing prompt orb with a trail ----------
const player = new THREE.Group();
const shell = new THREE.Mesh(
  new THREE.IcosahedronGeometry(0.62, 1),
  new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 1.8, 0.3), wireframe: true, transparent: true, opacity: 0.55 }),
);
const glow = new THREE.PointLight(0xd4ff3a, 30, 18, 1.6);
player.add(new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 2.4) })), shell, glow);
scene.add(player);

const dot = () => {
  const c = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
  const g2 = c.getContext("2d")!, grad = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "#fff");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g2.fillStyle = grad;
  g2.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};
const TRAIL = 56;
const trailPos = new Float32Array(TRAIL * 3);
const trailGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
const trail = new THREE.Points(
  trailGeo,
  new THREE.PointsMaterial({ map: dot(), color: new THREE.Color(1.4, 2.2, 0.5), size: 0.3, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }),
);
trail.frustumCulled = false;
scene.add(trail);

// ---------- game state ----------
const g = { tokens: 100, records: 0, latency: 1100, coverage: 0, saved: 0 };
let state: "intro" | "run" | "end" = "intro";
let z = 0, speed = 12, boost = false, shake = 0, flash = 0, stageI = -1, startT = 0, endT = 0, time = 0;
const target = new THREE.Vector2(), pos = new THREE.Vector2(), keys = new Set<string>();
const sfx = new Sfx();

// ---------- HUD ----------
function toast(msg: string, bad = false) {
  const box = $("toasts");
  const el = Object.assign(document.createElement("div"), { className: `toast${bad ? " bad" : ""}`, textContent: msg });
  box.append(el);
  while (box.children.length > 3) box.firstElementChild!.remove();
  setTimeout(() => el.remove(), 1600);
}
function hurt(n: number, msg: string) {
  g.tokens = Math.max(0, g.tokens - n);
  flash = 1;
  shake = reduced ? 0 : 0.6;
  sfx.hit();
  toast(msg, true);
}
let hudKey = "";
function drawHud() {
  const key = `${g.tokens}|${Math.round(g.records)}|${Math.round(g.latency)}|${Math.round(g.coverage)}`;
  if (key === hudKey) return;
  hudKey = key;
  ($("tokenBar") as HTMLElement).style.width = `${g.tokens}%`;
  $("records").textContent = Math.round(g.records).toLocaleString();
  $("latency").textContent = `${Math.round(g.latency)}ms`;
  $("coverage").textContent = `${Math.round(g.coverage)}%`;
}

// ---------- stages, driven by resume data ----------
const STAGES = [
  { idx: "01 / INGEST", name: experience[0].company, sub: `${experience[0].role} · ${experience[0].summary}`, a: "#18d8ff", b: "#3b4bff", len: 720 },
  { idx: "02 / ROUTE", name: "LangGraph multi-model routing", sub: "Claude · OpenAI · Gemini: dodge the outage, take the cheapest healthy route", a: "#8b5cff", b: "#d4ff3a", len: 720 },
  { idx: "03 / OPTIMIZE", name: experience[1].company, sub: `${experience[1].role} · ${experience[1].summary}`, a: "#ff7a2f", b: "#ff2d95", len: 760 },
  { idx: "04 / SHIP", name: "Projects in production", sub: projects.map((p) => p.name).join(" · "), a: "#d4ff3a", b: "#19e6b0", len: 900 },
  { idx: "05 / RESPONSE", name: "Generating answer…", sub: "", a: "#7d86ff", b: "#d4ff3a", len: 0 },
];
const colA = new THREE.Color("#2a3cff"), colB = new THREE.Color("#18d8ff");
function setStage(i: number) {
  stageI = i;
  const s = STAGES[i];
  colA.set(s.a);
  colB.set(s.b);
  $("stageIdx").textContent = s.idx;
  $("stageName").textContent = s.name;
  $("stageSub").textContent = s.sub;
  const el = $("stageName").parentElement!;
  el.classList.remove("flash");
  void el.offsetWidth; // restart animation
  el.classList.add("flash");
  sfx.blip(220, 0.6, "triangle", 0.2);
  if (i === 4) beginFinale();
}

// Items fire `cross` once when the player passes their z.
type Item = { obj: THREE.Object3D; z: number; cross: (x: number, y: number) => void; spin: number; done?: boolean };
const items: Item[] = [];
const pops: { obj: THREE.Object3D; t: number }[] = [];
function place(obj: THREE.Object3D, x: number, y: number, zz: number, cross: Item["cross"], spin = 0) {
  obj.position.set(x, y, zz);
  scene.add(obj);
  items.push({ obj, z: zz, cross, spin });
}
const trigger = (zz: number, fn: () => void) => place(new THREE.Object3D(), 0, 0, zz, fn);
const near = (o: THREE.Object3D, x: number, y: number, r: number) => Math.hypot(o.position.x - x, o.position.y - y) < r;

const glowMat = (hex: string, k = 1.6) =>
  new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: k, metalness: 0.7, roughness: 0.2 });
const shardGeo = new THREE.OctahedronGeometry(0.42);
const covGeo = new THREE.TetrahedronGeometry(0.48);
const ringGeo = new THREE.TorusGeometry(1.7, 0.09, 16, 80);
const blockGeo = new THREE.BoxGeometry(1.8, 1.8, 1.8);
const MAT = { shard: glowMat("#18d8ff"), redis: glowMat("#ff4d4d", 1.4), ring: glowMat("#ff8a3d", 2.2), cov: glowMat("#d4ff3a", 1.5) };
const blockMats = new Map<string, THREE.Material>();
const blockMat = (label: string) => {
  if (!blockMats.has(label)) {
    const map = textTexture([[label, label.length > 4 ? 110 : 200, "#ffffff"]], 512, 512);
    blockMats.set(label, new THREE.MeshStandardMaterial({ color: "#1a0006", emissive: "#ff2244", emissiveMap: map, emissiveIntensity: 1.6, metalness: 0.85, roughness: 0.25 }));
  }
  return blockMats.get(label)!;
};
const ERRORS = ["500", "TIMEOUT", "429", "NULL", "DEADLOCK", "OOM"];

function collect(obj: THREE.Object3D, gain: () => void, pitch: number) {
  gain();
  pops.push({ obj, t: 0 });
  glow.intensity = 90;
  sfx.blip(pitch, 0.12);
}
function shard(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, zz: number, gain: () => void, pitch: number) {
  const m = new THREE.Mesh(geo, mat);
  place(m, x, y, zz, (px, py) => near(m, px, py, 1.6) && collect(m, gain, pitch), 2);
}
function block(x: number, y: number, zz: number) {
  const label = ERRORS[(Math.random() * ERRORS.length) | 0];
  const m = new THREE.Mesh(blockGeo, blockMat(label));
  m.rotation.set(Math.random(), Math.random(), 0);
  place(m, x, y, zz, (px, py) => near(m, px, py, 1.4) && hurt(10, `${label} · −10 tokens`), 0.6);
}

function gateRow(zz: number) {
  const names = ["CLAUDE", "OPENAI", "GEMINI"].sort(() => Math.random() - 0.5);
  const down = (Math.random() * 3) | 0;
  const best = (down + 1 + ((Math.random() * 2) | 0)) % 3;
  const xs = [-4.4, 0, 4.4];
  const row = new THREE.Group();
  names.forEach((n, k) => {
    const kind = k === down ? ["#ff3b5c", "503 UNAVAILABLE"] : k === best ? ["#d4ff3a", "HEALTHY · LOWEST COST"] : ["#8f9bff", "HEALTHY · $$$"];
    const mat = glowMat(kind[0], 1.8);
    const frame = new THREE.Group();
    for (const [w, h, x, y] of [[3.6, 0.12, 0, 2.3], [3.6, 0.12, 0, -2.3], [0.12, 4.6, -1.8, 0], [0.12, 4.6, 1.8, 0]])
      frame.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), mat).translateX(x).translateY(y));
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.9),
      new THREE.MeshBasicMaterial({ map: textTexture([[n, 120, kind[0]], [kind[1], 52, "#ffffff"]], 768, 384), transparent: true, depthWrite: false }),
    );
    label.position.y = 3.6;
    frame.add(label);
    frame.position.x = xs[k];
    row.add(frame);
  });
  place(row, 0, 0, zz, (px, py) => {
    const k = [0, 1, 2].reduce((b, i) => (Math.abs(px - xs[i]) < Math.abs(px - xs[b]) ? i : b), 0);
    if (Math.abs(py) > 2.4 || Math.abs(px - xs[k]) > 1.8) return hurt(5, "No route matched · retry cost");
    if (k === down) return hurt(14, `${names[k]} 503 · fallback missed`);
    if (k === best) {
      g.tokens = Math.min(100, g.tokens + 4);
      g.saved++;
      sfx.blip(660, 0.25, "triangle");
      return toast(`Routed → ${names[k]} · tokens saved`);
    }
    g.tokens -= 2;
    toast(`${names[k]} · healthy but pricier`);
  });
}

function monolith(p: (typeof projects)[number], zz: number) {
  const group = new THREE.Group();
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 13.5),
    new THREE.MeshBasicMaterial({
      map: textTexture([[p.name, 66, "#ffffff"], [p.tagline, 34, "#b9c0e0"], [p.metric ?? "", 110, "#d4ff3a"], [p.stack.join(" · "), 30, "#8a90a8"]], 1600, 900),
      transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false, color: new THREE.Color(0.6, 0.6, 0.6), // under bloom threshold
    }),
  );
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(24.4, 13.9, 0.4)), new THREE.LineBasicMaterial({ color: new THREE.Color(1.2, 2, 0.4), fog: false }));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(24, 13.5), new THREE.MeshBasicMaterial({ color: 0x020208, transparent: true, opacity: 0.85, fog: false }));
  glass.position.z = -0.1; // dark backing for legibility
  glass.renderOrder = 1;
  panel.renderOrder = 2;
  group.add(glass, panel, edges);
  place(group, 0, 11.5, zz, () => toast(`${p.name} · ${p.metric}`));
}

function buildWorld(z0: number) {
  let s = z0;
  const bounds = STAGES.map((st) => ((s -= st.len), s + st.len));
  bounds.forEach((zz, i) => trigger(zz, () => setStage(i)));
  const [s0, s1, s2, s3] = bounds;

  // INGEST: record shards along a weaving path.
  const n0 = Math.floor((STAGES[0].len - 60) / 9);
  for (let i = 0; i < n0; i++) {
    const zz = s0 - 30 - i * 9;
    shard(shardGeo, MAT.shard, Math.sin(zz * 0.035) * 4.2, Math.cos(zz * 0.052) * 2.4, zz, () => (g.records = Math.min(50000, g.records + 50000 / n0)), 700 + (i % 8) * 60);
    if (i % 14 === 7) block(-Math.sin(zz * 0.035) * 4.2, -Math.cos(zz * 0.052) * 2.4, zz - 4);
  }
  trigger(s0 - STAGES[0].len * 0.5, () => toast(experience[0].highlights[2].split(" for ")[0]));
  trigger(s1 + 5, () => toast(`${stats[0].value} ${stats[0].label.toLowerCase()}`));

  // ROUTE: provider gates + Redis state shards.
  for (let zz = s1 - 60; zz > s1 - STAGES[1].len + 40; zz -= 115) {
    gateRow(zz);
    for (let k = 1; k <= 3; k++) shard(shardGeo, MAT.redis, Math.sin(zz + k) * 4, Math.cos(zz * 2 + k) * 2.2, zz - 30 * k, () => (g.tokens = Math.min(100, g.tokens + 2)), 520);
  }
  trigger(s2 + 5, () => toast(`${stats[1].value} ${stats[1].label} · ${stats[1].note}`));

  // OPTIMIZE: index rings cut latency, error blocks hurt.
  const n2 = Math.floor((STAGES[2].len - 60) / 38);
  for (let i = 0; i < n2; i++) {
    const zz = s2 - 30 - i * 38;
    const ring = new THREE.Mesh(ringGeo, MAT.ring);
    place(ring, Math.sin(zz * 0.028) * 4, Math.sin(zz * 0.041) * 2.2, zz, (px, py) =>
      near(ring, px, py, 1.55) ? collect(ring, () => (g.latency = Math.max(820, g.latency - 280 / n2)), 900) : (g.latency += 4), 0.3);
    block((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6, zz - 19);
  }
  trigger(s2 - STAGES[2].len * 0.5, () => toast("10,000+ concurrent requests · 0 integrity incidents"));
  trigger(s3 + 5, () => toast("Core API latency 1100ms → 820ms"));

  // SHIP: project monoliths + coverage shards.
  projects.forEach((p, i) => monolith(p, s3 - 140 - i * 260));
  const n3 = Math.floor((STAGES[3].len - 60) / 10);
  for (let i = 0; i < n3; i++) {
    const zz = s3 - 30 - i * 10;
    shard(covGeo, MAT.cov, Math.sin(zz * 0.03) * 4.5, Math.cos(zz * 0.04) * 2, zz, () => (g.coverage = Math.min(85, g.coverage + 85 / n3)), 800 + (i % 5) * 90);
    if (i % 9 === 4) block(-Math.sin(zz * 0.03) * 4.5, (Math.random() - 0.5) * 5, zz - 5);
  }
  trigger(s3 - STAGES[3].len + 5, () => toast(`${stats[3].value} test coverage · Pytest + Jenkins CI`));
}

// ---------- finale ----------
let morph: ReturnType<typeof createNameMorph> | null = null;
let morphT = 0;
function beginFinale() {
  state = "end";
  endT = time;
  sfx.chord();
}
function showAnswer() {
  const recPct = g.records / 50000, latPct = (1100 - g.latency) / 280, covPct = g.coverage / 85;
  const score = Math.round(100 * (0.35 * (g.tokens / 100) + 0.65 * ((recPct + latPct + covPct) / 3)));
  const grade = score >= 90 ? "S" : score >= 75 ? "A" : score >= 60 ? "B" : "C";
  $("took").textContent = `${(endT - startT).toFixed(1)}s · ${g.tokens} tokens left`;
  $("answerQ").textContent = `> ${question}`;
  $("answerName").textContent = `${profile.name} — ${profile.role}`;
  $("answerBio").textContent = profile.bio;
  $("answerStats").innerHTML = stats.map((s) => `<li><b>${s.value}</b>${s.label}</li>`).join("");
  $("grade").textContent = `${grade} · ${score}/100`;
  const links: [string, string, boolean?][] = [
    ["Download resume", profile.resumePdf, true], ["GitHub", profile.github], ["LinkedIn", profile.linkedin],
    ["Email", `mailto:${profile.email}`], ["Portfolio", "./"],
  ];
  $("answerLinks").innerHTML = links.map(([t, h, dl]) => `<a href="${h}"${dl ? " download" : h.startsWith("http") ? ' target="_blank" rel="noopener"' : ""}>${t}</a>`).join("");
  $("hud").hidden = true;
  $("answer").hidden = false;
}

// ---------- input ----------
let question = "";
$("ask").addEventListener("submit", (e) => {
  e.preventDefault();
  question = ($("q") as HTMLInputElement).value.trim() || "Why should we hire Deepanshu?";
  ($("q") as HTMLInputElement).blur();
  $("intro").hidden = true;
  $("hud").hidden = false;
  $("mute").hidden = false;
  $("prompt").textContent = `> ${question}`;
  sfx.start();
  buildWorld(z - 60);
  state = "run";
  startT = time;
});
$("again").addEventListener("click", () => location.reload());
$("mute").addEventListener("click", () => ($("mute").textContent = sfx.toggle() ? "SOUND OFF" : "SOUND ON"));

addEventListener("keydown", (e) => {
  if (state === "intro") return;
  keys.add(e.code);
  if (e.code === "Space") (boost = true), e.preventDefault();
  if (e.code === "KeyM") $("mute").click();
});
addEventListener("keyup", (e) => {
  keys.delete(e.code);
  if (e.code === "Space") boost = false;
});
const canvas = $("gl");
canvas.addEventListener("pointermove", (e) => {
  target.set(clamp((e.clientX / innerWidth) * 2 - 1, -1, 1) * 6.2, -clamp((e.clientY / innerHeight) * 2 - 1, -1, 1) * 3.8);
});
canvas.addEventListener("pointerdown", (e) => {
  canvas.dispatchEvent(new PointerEvent("pointermove", e));
  boost = state === "run";
});
addEventListener("pointerup", () => (boost = false));

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  post.composer.setSize(innerWidth, innerHeight);
});

// ---------- loop ----------
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  time += dt;

  const want = state === "intro" ? 12 : state === "run" ? (boost ? 74 : 46) : 0;
  speed = lerp(speed, want, 1 - Math.exp(-dt * (state === "end" ? 1.4 : 3)));
  const prevZ = z;
  z -= speed * dt;

  // Steering (keys nudge the pointer target).
  const kx = +(keys.has("KeyD") || keys.has("ArrowRight")) - +(keys.has("KeyA") || keys.has("ArrowLeft"));
  const ky = +(keys.has("KeyW") || keys.has("ArrowUp")) - +(keys.has("KeyS") || keys.has("ArrowDown"));
  if (kx || ky) target.set(clamp(target.x + kx * dt * 10, -6.2, 6.2), clamp(target.y + ky * dt * 8, -3.8, 3.8));
  if (state === "end") target.lerp(new THREE.Vector2(0, -0.5), dt * 2);
  if (state === "intro") target.set(Math.sin(time * 0.6) * 1.5, Math.cos(time * 0.8) * 0.8);
  const vx = target.x - pos.x;
  pos.lerp(target, 1 - Math.exp(-dt * 6));
  player.position.set(pos.x, pos.y, z);
  shell.rotation.x += dt * 1.3;
  shell.rotation.y += dt * (1 + speed * 0.04);
  glow.intensity = lerp(glow.intensity, 30, dt * 4);

  // Trail: shift history.
  trailPos.copyWithin(3, 0, (TRAIL - 1) * 3);
  trailPos.set([pos.x, pos.y, z + 0.4], 0);
  trailGeo.attributes.position.needsUpdate = true;

  // Camera with bank, FOV kick and damage shake.
  shake = Math.max(0, shake - dt * 1.8);
  const sx = (Math.random() - 0.5) * shake, sy = (Math.random() - 0.5) * shake;
  camera.position.set(pos.x * 0.55 + sx, pos.y * 0.55 + 1.3 + sy, z + 7.5);
  camera.lookAt(pos.x * 0.3, pos.y * 0.3 + (state === "end" ? 3 : 0), z - 25);
  camera.rotateZ(reduced ? 0 : -vx * 0.035);
  camera.fov = lerp(camera.fov, 62 + speed * 0.28, dt * 3);
  camera.updateProjectionMatrix();

  // Items.
  if (state !== "intro")
    for (const it of items) {
      if (!it.done && it.z <= prevZ && it.z > z) (it.done = true), it.cross(pos.x, pos.y);
      it.obj.visible = it.z > z - 460 && it.z < z + 12 && !(it.done && it.obj.scale.x === 0);
      if (it.spin && it.obj.visible) (it.obj.rotation.y += dt * it.spin), (it.obj.rotation.x += dt * it.spin * 0.5);
    }
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i];
    p.t += dt * 4;
    p.obj.scale.setScalar(p.t < 1 ? 1 + p.t * 1.8 : 0);
    if (p.t >= 1) pops.splice(i, 1);
  }

  // Finale: assemble the name once the orb has stopped.
  if (state === "end") {
    if (!morph && speed < 4) {
      morph = createNameMorph(profile.name.toUpperCase(), profile.role.toUpperCase());
      morph.points.position.set(0, 8.6, z - 34);
      scene.add(morph.points);
      sfx.chord();
      setTimeout(showAnswer, 2200);
    }
    if (morph) {
      morphT = Math.min(1, morphT + dt / 3);
      morph.uniforms.uT.value = morphT;
      morph.uniforms.uTime.value = time;
      morph.uniforms.uPixel.value = renderer.getPixelRatio() * innerHeight / 900;
    }
  }

  // World uniforms.
  const tu = tunnel.uniforms;
  tu.uTime.value = time;
  tu.uCamZ.value = camera.position.z;
  tu.uPixel.value = renderer.getPixelRatio() * innerHeight / 900;
  tu.uStreak.value = 1 + speed * 0.12;
  tu.uColA.value.lerp(colA, dt * 1.5);
  tu.uColB.value.lerp(colB, dt * 1.5);
  sky.uniforms.uTime.value = time;
  sky.uniforms.uColA.value.copy(tu.uColA.value);
  sky.uniforms.uColB.value.copy(tu.uColB.value);
  sky.mesh.position.copy(camera.position);
  flash = Math.max(0, flash - dt * 3);
  post.lens.uTime.value = time;
  post.lens.uFlash.value = flash;
  post.lens.uAberr.value = reduced ? 0.002 : 0.003 + speed * 0.00012 + shake * 0.02;
  sfx.setIntensity(speed / 74);

  if (state === "run") drawHud();
  post.composer.render();
});
