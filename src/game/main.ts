// Deepanshu's Valley: third-person walk through a randomly generated landscape.
import "./game.css";
import * as THREE from "three";
import { Sky } from "three/addons/objects/Sky.js";
import { profile, skillGroups } from "../data/resume.ts";
import { Sfx } from "./audio.ts";
import { createCharacter } from "./character.ts";
import { createPost } from "./fx.ts";
import { loadGround } from "./nature.ts";
import { createStory } from "./story.ts";
import { buildWorld, GROUP_COLORS, SIZE, type Spot } from "./world.ts";

const $ = (id: string) => document.getElementById(id)!;
const mobile = matchMedia("(pointer: coarse)").matches;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const K = 2; // unlit materials are scaled to match the 0.5 exposure the sky needs
($("skipPdf") as HTMLAnchorElement).href = profile.resumePdf;

// A new world per visit; ?seed=123 reproduces one.
const seed = Number(new URLSearchParams(location.search).get("seed")) || 1 + Math.floor(Math.random() * 99999);
$("reroll").addEventListener("click", () => (location.search = `?seed=${1 + Math.floor(Math.random() * 99999)}`));

// ---------- renderer / scene ----------
const canvas = $("gl") as HTMLCanvasElement;
const lock = () => (canvas.requestPointerLock?.() as Promise<void> | undefined)?.catch(() => {}); // may be refused
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance" });
const maxDpr = Math.min(devicePixelRatio, mobile ? 1.5 : 1.75);
let dpr = maxDpr;
renderer.setPixelRatio(dpr);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.5;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 5000);
const post = createPost(renderer, scene, camera);

const [ground] = await Promise.all([loadGround(), document.fonts.ready]); // canvas text needs the web fonts
const world = buildWorld(scene, seed, mobile, ground);
const { land, time, season } = world;
const info = `World #${seed} · ${season.name} · ${time.name}`;
$("worldInfo").textContent = info;
$("worldTag").textContent = info;

// ---------- sky, sun, fog ----------
const sky = new Sky();
sky.scale.setScalar(4000);
const su = sky.material.uniforms;
su.turbidity.value = time.elev < 8 ? 8 : 4;
su.rayleigh.value = time.elev < 8 ? 2.6 : 1.4;
su.mieCoefficient.value = 0.005;
su.mieDirectionalG.value = 0.8;
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - time.elev), THREE.MathUtils.degToRad(time.az));
su.sunPosition.value.copy(sunDir);
const envScene = new THREE.Scene();
envScene.add(sky);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(envScene, 0, 0.1, 5000).texture;
scene.environmentIntensity = 0.6;
scene.add(sky);
scene.fog = new THREE.Fog(time.fog, 140, 560);

const sun = new THREE.DirectionalLight(time.sun, time.sunI);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 260 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target, new THREE.HemisphereLight(time.sky, time.ground, time.hemi));

world.grassUniforms.uLight.value.set(time.sun).multiplyScalar(K * 0.9);
world.sea.uSunDir.value.copy(sunDir);
world.sea.uSunCol.value.set(time.sun).multiplyScalar(K);
world.sea.uSky.value.set(time.fog).multiplyScalar(K * 0.9);
world.sea.uZenith.value.set(time.sky).multiplyScalar(K * 0.6);
post.shafts.uTint.value.set(time.sun);
world.sea.uDeep.value.multiplyScalar(K);
world.sea.uShallow.value.multiplyScalar(K);

const hero = createCharacter();
scene.add(hero.root);

// ---------- HUD ----------
const totalSkills = world.skills.length, totalSpots = world.spots.length;
$("skills").innerHTML = skillGroups
  .map((g, i) => `<div class="grp" style="--c:${GROUP_COLORS[i]}"><b><span><i style="background:${GROUP_COLORS[i]}"></i>${g.name}</span><span id="gc${i}">0/${g.items.length}</span></b>
    <div class="chips">${g.items.map((s) => `<span data-skill="${s}">${s}</span>`).join("")}</div></div>`)
  .join("");
let got = 0, visited = 0;
const drawObjective = () => {
  $("skillCount").textContent = `${got}/${totalSkills}`;
  $("placeCount").textContent = `${visited}/${totalSpots}`;
};
drawObjective();
function toast(msg: string, color = "#2f6b3a") {
  const box = $("toasts");
  const el = Object.assign(document.createElement("div"), { className: "toast", textContent: msg });
  el.style.setProperty("--c", color);
  box.append(el);
  while (box.children.length > 3) box.firstElementChild!.remove();
  setTimeout(() => el.remove(), 2400);
}

// ---------- state ----------
const sfx = new Sfx();
let playing = false, panelOpen: Spot | null = null, done = false, nearSpot: Spot | null = null;
const pos = new THREE.Vector3(0, land.heightAt(0, 5), 5), vel = new THREE.Vector3();
let lastLook = 0, vy = 0, yaw = 0, pitch = 0.28, dist = 6.5, heading = Math.PI, t = 0, jumpQueued = false;
const keys = new Set<string>();
const stick = { id: -1, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: -1, x: 0, y: 0 };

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
  story.panelClosed();
}
function checkDone() {
  if (done || got < totalSkills || visited < totalSpots) return;
  done = true;
  toast("You explored the whole valley. Thanks for visiting!");
}
$("panelClose").addEventListener("click", closePanel);

const story = createStory({
  scene, camera, spots: world.spots, colliders: world.colliders, heightAt: land.heightAt,
  player: () => ({ pos, heading }),
  openPanel,
  onLine: () => sfx.note(392, 0.6, 0.04, "sine"),
  onChapter: () => sfx.chord(),
});

// ---------- input ----------
$("enter").addEventListener("click", () => {
  $("intro").hidden = true;
  $("hud").hidden = false;
  $("mute").hidden = false;
  playing = true;
  sfx.start();
  story.start();
});
($("enter") as HTMLButtonElement).disabled = false;
$("mute").addEventListener("click", () => ($("mute").textContent = sfx.toggle() ? "♪ OFF" : "♪ ON"));

const interact = () => (story.cinematic ? story.next() : panelOpen ? closePanel() : nearSpot && openPanel(nearSpot));
addEventListener("keydown", (e) => {
  if (!playing) return;
  keys.add(e.code);
  if (e.code === "KeyE" && !e.repeat) interact();
  if (e.code === "Escape") story.cinematic ? story.skip() : panelOpen && closePanel();
  if (e.code === "Space") (jumpQueued = true), e.preventDefault();
  if (e.code === "KeyM") $("mute").click();
});
addEventListener("keyup", (e) => keys.delete(e.code));
$("btnE").addEventListener("pointerdown", interact);
$("btnJump").addEventListener("pointerdown", () => (jumpQueued = true));
addEventListener("wheel", (e) => (dist = clamp(dist + e.deltaY * 0.005, 3.5, 14)), { passive: true });
canvas.addEventListener("click", () => {
  if (story.cinematic) return story.next();
  if (playing && !mobile && !panelOpen) lock();
});
const rotate = (dx: number, dy: number) => {
  lastLook = t;
  yaw -= dx * 0.0035;
  pitch = clamp(pitch + dy * 0.0025, -0.2, 1.2);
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

// ---------- minimap (north-up, terrain image) ----------
const map = ($("map") as HTMLCanvasElement).getContext("2d")!;
function drawMap() {
  const S = 200, k = S / SIZE;
  map.drawImage(world.map, 0, 0, S, S);
  map.save();
  map.translate(S / 2, S / 2);
  for (const s of world.skills) if (!s.got) {
    map.fillStyle = GROUP_COLORS[s.group];
    map.beginPath();
    map.arc(s.x * k, s.z * k, 2.2, 0, Math.PI * 2);
    map.fill();
  }
  map.lineWidth = 2;
  for (const s of world.spots) {
    map.fillStyle = s.visited ? "#fffbef" : "#3a2a1a";
    map.strokeStyle = "#fffbef";
    map.beginPath();
    map.rect(s.x * k - 3.5, s.z * k - 3.5, 7, 7);
    map.fill();
    map.stroke();
  }
  map.translate(pos.x * k, pos.z * k);
  map.rotate(-heading);
  map.fillStyle = "#e0402a";
  map.strokeStyle = "#fff";
  map.beginPath();
  map.moveTo(0, 7);
  map.lineTo(5, -5);
  map.lineTo(-5, -5);
  map.closePath();
  map.fill();
  map.stroke();
  map.restore();
}

// ---------- loop ----------
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3(), camPos = new THREE.Vector3(), want = new THREE.Vector3();
const center = new THREE.Vector3(0, land.heightAt(0, 0) + 2, 0);
const sunScreen = new THREE.Vector3(), camDir = new THREE.Vector3(), camLook = center.clone();
const smoothstep = THREE.MathUtils.smoothstep, perf = { n: 0, time: 0 };
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  t += dt;
  const pixel = (renderer.getPixelRatio() * innerHeight) / 900;

  // Movement relative to camera yaw.
  let ix = +(keys.has("KeyD") || keys.has("ArrowRight")) - +(keys.has("KeyA") || keys.has("ArrowLeft"));
  let iz = +(keys.has("KeyW") || keys.has("ArrowUp")) - +(keys.has("KeyS") || keys.has("ArrowDown"));
  if (stick.id >= 0) (ix = stick.x), (iz = -stick.y);
  if (!playing || panelOpen || story.cinematic) ix = iz = 0;
  const mag = Math.min(1, Math.hypot(ix, iz));
  const run = keys.has("ShiftLeft") || keys.has("ShiftRight") || (stick.id >= 0 && mag > 0.9);
  const wet = land.heightAt(pos.x, pos.z) < -0.1;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  want.set(fx * iz - fz * ix, 0, fz * iz + fx * ix);
  if (want.lengthSq() > 0) want.normalize().multiplyScalar(mag * (run ? 9 : 4.5) * (wet ? 0.5 : 1));
  vel.lerp(want, 1 - Math.exp(-dt * 10));
  const px = pos.x, pz = pos.z;
  pos.x += vel.x * dt;
  pos.z += vel.z * dt;

  // Collisions: trees, rocks, buildings, deep water, island edge.
  for (const c of world.colliders) {
    const dx = pos.x - c.x, dz = pos.z - c.z;
    if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
    if (!c.r) continue; // camera-only obstacle
    const d = Math.hypot(dx, dz), r = c.r + 0.35;
    if (d < r && d > 0) (pos.x = c.x + (dx / d) * r), (pos.z = c.z + (dz / d) * r);
  }
  if (land.heightAt(pos.x, pos.z) < -1.1 || Math.hypot(pos.x, pos.z) > SIZE / 2 - 6) (pos.x = px), (pos.z = pz);

  // Ground follow, jump, gravity.
  const ground = land.heightAt(pos.x, pos.z);
  const onGround = pos.y <= ground + 0.05;
  if (jumpQueued && onGround && !panelOpen) vy = 7;
  jumpQueued = false;
  vy -= 20 * dt;
  pos.y += vy * dt;
  if (pos.y <= ground || (onGround && vy <= 0 && pos.y - ground < 0.6)) (pos.y = ground), (vy = 0);

  // Character facing + animation + footsteps.
  const hs = Math.hypot(vel.x, vel.z);
  if (hs > 0.3) {
    const target = Math.atan2(vel.x, vel.z);
    heading += Math.atan2(Math.sin(target - heading), Math.cos(target - heading)) * (1 - Math.exp(-dt * 12));
  }
  // Keyboard-only players: camera drifts behind the character.
  if (hs > 1 && iz >= 0 && t - lastLook > 1.5) yaw += Math.atan2(Math.sin(heading + Math.PI - yaw), Math.cos(heading + Math.PI - yaw)) * dt * 1.5;
  hero.root.position.copy(pos);
  hero.root.rotation.y = heading;
  if (hero.update(dt, clamp(hs / 9, 0, 1), pos.y > ground + 0.1, t)) sfx.step(wet);

  // Camera: third person while playing, slow aerial orbit on the title screen.
  camTarget.set(pos.x, pos.y + 1.5, pos.z);
  if (playing) {
    camPos.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(camTarget);
    // Pull the camera in front of tree crowns and buildings between it and the hiker.
    const ex = camPos.x - camTarget.x, ez = camPos.z - camTarget.z, L = Math.hypot(ex, ez) || 1;
    let f = 1;
    for (const c of world.colliders) {
      if (!c.r) continue; // bushes sit below the camera
      const cx = c.x - camTarget.x, cz = c.z - camTarget.z, r = (c.crown ?? c.r) + 0.3;
      const along = (cx * ex + cz * ez) / L;
      if (along <= 0 || along > L + r) continue;
      const off2 = cx * cx + cz * cz - along * along;
      if (off2 < r * r) f = Math.min(f, (along - Math.sqrt(r * r - off2)) / L);
    }
    camPos.lerpVectors(camTarget, camPos, Math.max(f, 0.22));
    camPos.y = Math.max(camPos.y, land.heightAt(camPos.x, camPos.z) + 0.7, 0.5);
    if (!story.cinematic) {
      camera.position.lerp(camPos, 1 - Math.exp(-dt * 10));
      camLook.lerp(camTarget, 1 - Math.exp(-dt * 12));
      camera.lookAt(camLook);
    }
  } else {
    const a = t * 0.04;
    camera.position.set(Math.sin(a) * 75, center.y + 28, Math.cos(a) * 75);
    camera.lookAt(camLook.copy(center));
  }
  story.update(dt, t, camLook);
  post.dof.enabled = story.cinematic && !mobile;
  post.dof.uniforms.focus.value = camera.position.distanceTo(camLook);

  // Sun shadow box follows the player.
  sun.position.copy(pos).addScaledVector(sunDir, 120);
  sun.target.position.copy(pos);

  // Skill flowers: walk into them.
  for (const s of world.skills) {
    if (s.got) {
      if (s.obj.visible) {
        s.obj.scale.multiplyScalar(1 - dt * 5);
        s.obj.visible = s.obj.scale.x > 0.05;
      }
      continue;
    }
    if (!playing || Math.hypot(pos.x - s.x, pos.z - s.z) > 1.8) continue;
    s.got = true;
    got++;
    drawObjective();
    const color = GROUP_COLORS[s.group], grp = skillGroups[s.group];
    document.querySelector(`[data-skill="${CSS.escape(s.name)}"]`)?.classList.add("on");
    const n = world.skills.filter((x) => x.group === s.group && x.got).length;
    $(`gc${s.group}`).textContent = `${n}/${grp.items.length}`;
    world.spawnButterfly(s.x, s.z, color);
    toast(`Picked ${s.name} · ${grp.name}`, color);
    sfx.note(784 + s.group * 98, 0.5, 0.12);
    if (n === grp.items.length) setTimeout(() => (toast(`All ${grp.name} skills collected!`, color), sfx.chord()), 500);
    checkDone();
  }

  // Nearest landmark.
  nearSpot = null;
  if (playing && !panelOpen && !story.cinematic)
    for (const s of world.spots) {
      if (Math.hypot(pos.x - s.x, pos.z - s.z) > s.r) continue;
      if (!story.wants(s)) nearSpot = s;
      else {
        document.exitPointerLock?.();
        story.arrive(s);
        break;
      }
    }
  const promptEl = $("prompt");
  if (nearSpot) {
    const html = `<kbd>E</kbd>${nearSpot.label}${nearSpot.visited ? " · visited" : ""}`;
    if (promptEl.innerHTML !== html) promptEl.innerHTML = html;
    promptEl.hidden = false;
  } else promptEl.hidden = true;

  // Sun shafts: strongest when looking toward a low sun.
  sunScreen.copy(camera.position).addScaledVector(sunDir, 1000).project(camera);
  post.shafts.uSun.value.set(sunScreen.x * 0.5 + 0.5, sunScreen.y * 0.5 + 0.5);
  post.shafts.uAspect.value = innerWidth / innerHeight;
  camera.getWorldDirection(camDir);
  post.shafts.uOn.value = smoothstep(camDir.dot(sunDir), 0.3, 0.9) * (time.elev < 30 ? 1 : 0.5);

  // Dynamic resolution: trade sharpness for a steady frame rate.
  perf.n++;
  perf.time += dt;
  if (perf.n === 60) {
    const fps = 60 / perf.time, next = fps < 48 ? Math.max(Math.min(1, maxDpr), dpr - 0.25) : fps > 58 ? Math.min(maxDpr, dpr + 0.125) : dpr;
    if (next !== dpr) (dpr = next), renderer.setPixelRatio(dpr), post.composer.setPixelRatio(dpr);
    perf.n = perf.time = 0;
  }

  world.update(dt, t, pos, pixel);
  post.lens.uTime.value = t;
  if (playing) drawMap();
  post.composer.render();
});
