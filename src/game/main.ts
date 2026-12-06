// THE STACK: third-person exploration of the resume world.
import "./game.css";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { profile, skillGroups } from "../data/resume.ts";
import { Sfx } from "./audio.ts";
import { createCharacter } from "./character.ts";
import { createNameMorph, createPost, createSky } from "./fx.ts";
import { buildWorld, GROUP_COLORS, RADIUS, type Spot } from "./world.ts";

const $ = (id: string) => document.getElementById(id)!;
const mobile = matchMedia("(pointer: coarse)").matches;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
($("skipPdf") as HTMLAnchorElement).href = profile.resumePdf;

// ---------- renderer / scene ----------
const canvas = $("gl") as HTMLCanvasElement;
const lock = () => (canvas.requestPointerLock?.() as Promise<void> | undefined)?.catch(() => {}); // may be refused
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x070818, 0.0085);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1200);
scene.add(new THREE.HemisphereLight(0x5060ff, 0x080810, 0.6));
const moon = new THREE.DirectionalLight(0xb8c4ff, 1.6);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
moon.shadow.bias = -0.0005;
scene.add(moon, moon.target);

const sky = createSky();
sky.uniforms.uColA.value.set("#2a2f8f");
sky.uniforms.uColB.value.set("#7a2f9f");
scene.add(sky.mesh);
const post = createPost(renderer, scene, camera);
post.lens.uAberr.value = 0.0025;

await document.fonts.ready; // canvas text textures need the web fonts
const world = buildWorld(scene);
const hero = createCharacter();
scene.add(hero.root);
const name = createNameMorph(profile.name.toUpperCase(), profile.role.toUpperCase());
name.points.position.set(0, 13, -8);
name.points.scale.setScalar(0.8);
scene.add(name.points);

// ---------- HUD: skills panel ----------
const totalSkills = world.skills.length, totalSpots = world.spots.length;
$("skills").innerHTML = skillGroups
  .map((g, i) => `<div class="grp" style="color:${GROUP_COLORS[i]}"><b>${g.name}<span id="gc${i}">0/${g.items.length}</span></b>
    <div class="chips">${g.items.map((s) => `<span data-skill="${s}">${s}</span>`).join("")}</div></div>`)
  .join("");
let got = 0, visited = 0;
function drawObjective() {
  $("skillCount").textContent = `${got}/${totalSkills}`;
  $("placeCount").textContent = `${visited}/${totalSpots}`;
}
drawObjective();
function toast(msg: string, color = "#d4ff3a") {
  const box = $("toasts");
  const el = Object.assign(document.createElement("div"), { className: "toast", textContent: msg });
  el.style.color = color;
  box.append(el);
  while (box.children.length > 3) box.firstElementChild!.remove();
  setTimeout(() => el.remove(), 2200);
}

// ---------- state ----------
const sfx = new Sfx();
let playing = false, panelOpen: Spot | null = null, done = false, nearSpot: Spot | null = null;
const pos = new THREE.Vector3(0, 0, 9), vel = new THREE.Vector3();
let lastLook = 0, vy = 0, yaw = 0, pitch = 0.32, dist = 7, heading = Math.PI, time = 0, nameT = 0, jumpQueued = false;
const keys = new Set<string>();
const stick = { id: -1, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: -1, x: 0, y: 0 };

// ---------- info panel ----------
function openPanel(s: Spot) {
  panelOpen = s;
  $("panelBody").innerHTML = s.html;
  $("panel").hidden = false;
  $("prompt").hidden = true;
  document.exitPointerLock?.();
  if (!s.visited) {
    s.visited = true;
    visited++;
    drawObjective();
    sfx.chord();
    checkDone();
  }
}
function closePanel() {
  panelOpen = null;
  $("panel").hidden = true;
}
function checkDone() {
  if (done || got < totalSkills || visited < totalSpots) return;
  done = true;
  toast("100% explored · thanks for playing!");
  setTimeout(() => openPanel(world.spots.find((s) => s.id === "about")!), 1200);
}
$("panelClose").addEventListener("click", closePanel);

// ---------- input ----------
$("enter").addEventListener("click", () => {
  $("intro").hidden = true;
  $("hud").hidden = false;
  $("mute").hidden = false;
  playing = true;
  sfx.start();
  if (!mobile) lock();
  toast("Find all skills · press E at glowing places");
});
($("enter") as HTMLButtonElement).disabled = false;
$("enter").textContent = "Enter the world";
$("mute").addEventListener("click", () => ($("mute").textContent = sfx.toggle() ? "SOUND OFF" : "SOUND ON"));

const interact = () => (panelOpen ? closePanel() : nearSpot && openPanel(nearSpot));
addEventListener("keydown", (e) => {
  if (!playing) return;
  keys.add(e.code);
  if (e.code === "KeyE" && !e.repeat) interact();
  if (e.code === "Escape" && panelOpen) closePanel();
  if (e.code === "Space") (jumpQueued = true), e.preventDefault();
  if (e.code === "KeyM") $("mute").click();
});
addEventListener("keyup", (e) => keys.delete(e.code));
$("btnE").addEventListener("pointerdown", interact);
$("btnJump").addEventListener("pointerdown", () => (jumpQueued = true));
addEventListener("wheel", (e) => (dist = clamp(dist + e.deltaY * 0.005, 3.5, 12)), { passive: true });

canvas.addEventListener("click", () => playing && !mobile && !panelOpen && lock());
const rotate = (dx: number, dy: number) => {
  lastLook = time;
  yaw -= dx * 0.0035;
  pitch = clamp(pitch + dy * 0.0025, -0.15, 1.1);
};
addEventListener("mousemove", (e) => {
  if (playing && (document.pointerLockElement === canvas || e.buttons & 1)) rotate(e.movementX, e.movementY);
});
// Touch: left side = joystick, right side = look.
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch" || !playing) return;
  if (e.clientX < innerWidth * 0.45 && stick.id < 0) {
    Object.assign(stick, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
    Object.assign($("stick").style, { left: `${e.clientX}px`, top: `${e.clientY}px` });
    $("stick").hidden = false;
  } else Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId === stick.id) {
    const dx = clamp((e.clientX - stick.ox) / 50, -1, 1), dy = clamp((e.clientY - stick.oy) / 50, -1, 1);
    Object.assign(stick, { x: dx, y: dy });
    ($("stick").firstElementChild as HTMLElement).style.transform = `translate(${dx * 33}px, ${dy * 33}px)`;
  } else if (e.pointerId === look.id) {
    rotate((e.clientX - look.x) * 1.6, (e.clientY - look.y) * 1.6);
    Object.assign(look, { x: e.clientX, y: e.clientY });
  }
});
const release = (e: PointerEvent) => {
  if (e.pointerId === stick.id) (stick.id = -1), (stick.x = stick.y = 0), ($("stick").hidden = true);
  if (e.pointerId === look.id) look.id = -1;
};
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", release);

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  post.composer.setSize(innerWidth, innerHeight);
});

// ---------- minimap (north-up) ----------
const map = ($("map") as HTMLCanvasElement).getContext("2d")!;
function drawMap() {
  const S = 180, k = (S / 2 - 8) / RADIUS;
  map.clearRect(0, 0, S, S);
  map.save();
  map.translate(S / 2, S / 2);
  map.strokeStyle = "rgba(212,255,58,.5)";
  map.beginPath();
  map.arc(0, 0, RADIUS * k, 0, Math.PI * 2);
  map.stroke();
  for (const s of world.skills) if (!s.got) {
    map.fillStyle = GROUP_COLORS[s.group];
    map.fillRect(s.x * k - 1.5, s.z * k - 1.5, 3, 3);
  }
  for (const s of world.spots) {
    map.strokeStyle = map.fillStyle = s.color;
    map.beginPath();
    map.arc(s.x * k, s.z * k, 4, 0, Math.PI * 2);
    s.visited ? map.fill() : map.stroke();
  }
  map.translate(pos.x * k, pos.z * k);
  map.rotate(-heading);
  map.fillStyle = "#fff";
  map.beginPath();
  map.moveTo(0, 7);
  map.lineTo(4.5, -4);
  map.lineTo(-4.5, -4);
  map.fill();
  map.restore();
}

// ---------- loop ----------
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3(), camPos = new THREE.Vector3(), want = new THREE.Vector3(), introLook = new THREE.Vector3(0, 6, -4);
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  time += dt;
  const pixel = (renderer.getPixelRatio() * innerHeight) / 900;

  // Movement relative to camera yaw.
  let ix = +(keys.has("KeyD") || keys.has("ArrowRight")) - +(keys.has("KeyA") || keys.has("ArrowLeft"));
  let iz = +(keys.has("KeyW") || keys.has("ArrowUp")) - +(keys.has("KeyS") || keys.has("ArrowDown"));
  if (stick.id >= 0) (ix = stick.x), (iz = -stick.y);
  if (!playing || panelOpen) ix = iz = 0;
  const mag = Math.min(1, Math.hypot(ix, iz));
  const run = keys.has("ShiftLeft") || keys.has("ShiftRight") || (stick.id >= 0 && mag > 0.9);
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  want.set(fx * iz - fz * ix, 0, fz * iz + fx * ix);
  if (want.lengthSq() > 0) want.normalize().multiplyScalar(mag * (run ? 9.5 : 5));
  vel.lerp(want, 1 - Math.exp(-dt * 10));
  pos.addScaledVector(vel, dt);

  // Jump + gravity.
  if (jumpQueued && pos.y === 0 && !panelOpen) (vy = 7), sfx.blip(300, 0.15, "triangle", 0.12);
  jumpQueued = false;
  vy -= 20 * dt;
  pos.y = Math.max(0, pos.y + vy * dt);
  if (pos.y === 0) vy = 0;

  // Collisions: circles + world edge.
  for (const c of world.colliders) {
    const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), r = c.r + 0.4;
    if (d < r && d > 0) (pos.x = c.x + (dx / d) * r), (pos.z = c.z + (dz / d) * r);
  }
  const R = Math.hypot(pos.x, pos.z);
  if (R > RADIUS - 2) (pos.x *= (RADIUS - 2) / R), (pos.z *= (RADIUS - 2) / R);

  // Character facing + animation.
  const hs = Math.hypot(vel.x, vel.z);
  if (hs > 0.3) {
    const target = Math.atan2(vel.x, vel.z);
    heading += Math.atan2(Math.sin(target - heading), Math.cos(target - heading)) * (1 - Math.exp(-dt * 12));
  }
  // Keyboard-only players: camera drifts behind the character.
  if (hs > 1 && iz >= 0 && time - lastLook > 1.5) yaw += Math.atan2(Math.sin(heading + Math.PI - yaw), Math.cos(heading + Math.PI - yaw)) * dt * 1.5;
  hero.root.position.copy(pos);
  hero.root.rotation.y = heading;
  hero.update(dt, clamp(hs / 9.5, 0, 1), pos.y > 0.05, time);

  // Third-person camera (slow orbit on the title screen).
  camTarget.set(pos.x, pos.y + 1.6, pos.z);
  if (playing) {
    camPos.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(camTarget);
    camPos.y = Math.max(0.4, camPos.y);
    camera.position.lerp(camPos, 1 - Math.exp(-dt * 12));
    camera.lookAt(camTarget);
  } else {
    camera.position.set(Math.sin(time * 0.08) * 30, 9, Math.cos(time * 0.08) * 30 + 6);
    camera.lookAt(introLook);
  }

  // Shadow camera follows the player.
  moon.position.set(pos.x + 20, 40, pos.z + 12);
  moon.target.position.copy(pos);

  // Skills: walk into them.
  for (const s of world.skills) {
    if (s.got) {
      if (s.obj.visible) {
        s.obj.scale.multiplyScalar(1 + dt * 6);
        s.obj.position.y += dt * 4;
        s.obj.visible = s.obj.scale.x < 2.2;
      }
      continue;
    }
    if (!playing || pos.y > 2.5 || Math.hypot(pos.x - s.x, pos.z - s.z) > 1.6) continue;
    s.got = true;
    s.beam.visible = false;
    got++;
    drawObjective();
    document.querySelector(`[data-skill="${CSS.escape(s.name)}"]`)?.classList.add("on");
    const grp = skillGroups[s.group];
    const n = world.skills.filter((x) => x.group === s.group && x.got).length;
    $(`gc${s.group}`).textContent = `${n}/${grp.items.length}`;
    toast(`+ ${s.name} · ${grp.name}`, GROUP_COLORS[s.group]);
    sfx.blip(660 + s.group * 120, 0.18);
    if (n === grp.items.length) setTimeout(() => (toast(`${grp.name} complete!`, GROUP_COLORS[s.group]), sfx.chord()), 400);
    checkDone();
  }

  // Nearest interaction spot.
  nearSpot = null;
  if (playing && !panelOpen) for (const s of world.spots) if (Math.hypot(pos.x - s.x, pos.z - s.z) < s.r) nearSpot = s;
  const promptEl = $("prompt");
  if (nearSpot) {
    const html = `<kbd>E</kbd>${nearSpot.label}${nearSpot.visited ? " · visited" : ""}`;
    if (promptEl.innerHTML !== html) promptEl.innerHTML = html;
    promptEl.hidden = false;
  } else promptEl.hidden = true;

  // World animation + post.
  world.update(dt, time, pixel);
  nameT = Math.min(1, nameT + dt / 4);
  name.uniforms.uT.value = nameT;
  name.uniforms.uTime.value = time;
  name.uniforms.uPixel.value = pixel;
  sky.uniforms.uTime.value = time;
  sky.mesh.position.copy(camera.position);
  post.lens.uTime.value = time;
  sfx.setIntensity(hs / 9.5);
  if (playing) drawMap();
  post.composer.render();
});
