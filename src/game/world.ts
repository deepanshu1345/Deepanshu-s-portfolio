// Generates a random valley from a seed and places the resume in it.
import * as THREE from "three";
import { education, experience, profile, projects, skillGroups, stats } from "../data/resume.ts";
import { birds, butterflies, clouds, pollen, puff, smoke } from "./life.ts";
import { fbm, rng, simplex, smooth } from "./noise.ts";
import { grass, scatter, SEASONS, SEG, SIZE, terrainMesh, trees, water, windTime, type Collider, type Land } from "./nature.ts";
import { bigTree, cabin, campfire, noticeBoard, placeLabel, sign, signpost, stone, windmill } from "./props.ts";

export { SIZE };
export const GROUP_COLORS = ["#ff5fa8", "#ffc83d", "#8f9bff", "#ff8a3d"];
export const TIMES = [
  { name: "morning", elev: 13, az: 115, fog: "#c9d8e2", sun: "#fff0d8", sunI: 3.2, sky: "#bcd4ff", ground: "#5d6b3a", hemi: 1.3, cloud: "#ffffff", pollen: "#fff3c0" },
  { name: "golden hour", elev: 5, az: 250, fog: "#e8c6a6", sun: "#ffbf80", sunI: 4, sky: "#ffd6b8", ground: "#6d653a", hemi: 1.6, cloud: "#ffe0c8", pollen: "#ffd27a" },
  { name: "midday", elev: 55, az: 170, fog: "#cfe1ee", sun: "#fffaf0", sunI: 2.4, sky: "#cfe3ff", ground: "#6b7a45", hemi: 0.8, cloud: "#ffffff", pollen: "#ffffff" },
];

// x,z: where the player stands; cx,cz: landmark centre; fy: height to frame in cutscenes.
export type Spot = { id: string; label: string; x: number; z: number; cx: number; cz: number; fy: number; r: number; color: string; html: string; visited?: boolean };
export type Skill = { name: string; group: number; obj: THREE.Group; label: THREE.Sprite; x: number; z: number; got?: boolean };

const chips = (items: string[]) => `<div class="chips">${items.map((s) => `<span>${s}</span>`).join("")}</div>`;
const list = (items: string[]) => `<ul>${items.map((s) => `<li>${s}</li>`).join("")}</ul>`;

export function buildWorld(scene: THREE.Scene, seed: number, mobile: boolean, ground: THREE.Texture[]) {
  const rand = rng(seed), n1 = simplex(rand), n2 = simplex(rand), n3 = simplex(rand);
  const season = SEASONS[Math.floor(rand() * SEASONS.length)];
  const time = TIMES[Math.floor(rand() * TIMES.length)];

  // ---------- height field ----------
  const raw = (x: number, z: number) => {
    const coast = (Math.hypot(x, z) / 150) * (1 + 0.22 * n1(x * 0.008 + 3, z * 0.008));
    const island = 1 - smooth(0.55, 1, coast);
    const hills = (fbm(n1, x * 0.009, z * 0.009) * 0.5 + 0.5) * 13;
    const mount = Math.max(0, fbm(n2, x * 0.005, z * 0.005, 4)) ** 1.6 * 55;
    const lake = smooth(0.45, 0.7, n3(x * 0.011, z * 0.011)) * 7;
    return (hills + mount - lake) * island + 1.2 - (1 - island) * 14;
  };

  // Landmark sites: flat, dry, spread out.
  const KINDS = ["exp-0", "exp-1", "proj-0", "proj-1", "proj-2", "impact", "edu"];
  const sites = [{ id: "about", x: 0, z: 0 }];
  for (const id of KINDS) {
    let best = { id, x: 0, z: 60 };
    for (let t = 0; t < 800; t++) {
      const a = rand() * Math.PI * 2, r = 38 + rand() * 72, x = Math.cos(a) * r, z = Math.sin(a) * r, h = raw(x, z);
      const steep = Math.abs(raw(x + 3, z) - raw(x - 3, z)) + Math.abs(raw(x, z + 3) - raw(x, z - 3));
      if (h < 2.5 || h > 16 || steep > 3 + t / 100 || sites.some((s) => Math.hypot(s.x - x, s.z - z) < 32)) continue;
      best = { id, x, z };
      break;
    }
    sites.push(best);
  }
  const pads = sites.map((s) => ({ ...s, r: s.id === "about" ? 12 : 9, h: Math.max(2.5, raw(s.x, s.z)) }));
  const H = (x: number, z: number) => {
    let h = raw(x, z);
    for (const p of pads) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.r + 12) h = THREE.MathUtils.lerp(p.h, h, smooth(p.r, p.r + 12, d));
    }
    return h;
  };

  // ---------- trails from the start hill to every site ----------
  const M = 680, cell = SIZE / M, mask = new Uint8Array(M * M);
  const stamp = (x: number, z: number) => {
    const cx = Math.floor((x / SIZE + 0.5) * M), cz = Math.floor((z / SIZE + 0.5) * M);
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const u = cx + i, v = cz + j;
      if (u < 0 || v < 0 || u >= M || v >= M) continue;
      const k = Math.round(255 * Math.max(0, 1 - (Math.hypot(i, j) * cell) / 1.7));
      mask[v * M + u] = Math.max(mask[v * M + u], k);
    }
  };
  sites.slice(1).forEach((s, idx) => {
    const L = Math.hypot(s.x, s.z), nx = -s.z / L, nz = s.x / L;
    for (let k = 0; k <= L * 2; k++) {
      const t = k / (L * 2), off = n2(t * 2.5 + idx * 13, 5) * 9 * Math.sin(Math.PI * t);
      stamp(s.x * t + nx * off, s.z * t + nz * off);
    }
  });

  // ---------- land sampling ----------
  const N = SEG + 1, step = SIZE / SEG, grid = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) grid[j * N + i] = H(-SIZE / 2 + i * step, -SIZE / 2 + j * step);
  const heightAt = (x: number, z: number) => {
    const fx = (x / SIZE + 0.5) * SEG, fz = (z / SIZE + 0.5) * SEG;
    if (fx < 0 || fz < 0 || fx >= SEG || fz >= SEG) return -14;
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, k = iz * N + ix;
    return (grid[k] * (1 - tx) + grid[k + 1] * tx) * (1 - tz) + (grid[k + N] * (1 - tx) + grid[k + N + 1] * tx) * tz;
  };
  const reserved = pads.map((p) => ({ x: p.x, z: p.z, r: p.id === "about" ? 7 : 8 }));
  const land: Land = {
    heightAt,
    slopeAt: (x, z) => Math.hypot(heightAt(x + 1, z) - heightAt(x - 1, z), heightAt(x, z + 1) - heightAt(x, z - 1)) / 2,
    pathAt: (x, z) => {
      const u = Math.floor((x / SIZE + 0.5) * M), v = Math.floor((z / SIZE + 0.5) * M);
      return u < 0 || v < 0 || u >= M || v >= M ? 0 : mask[v * M + u] / 255;
    },
    freeAt: (x, z) => reserved.every((r) => Math.hypot(r.x - x, r.z - z) > r.r),
    grid, noise: n1, rand,
  };

  // ---------- landscape ----------
  const colliders: Collider[] = [];
  const updaters: ((dt: number, t: number, player: THREE.Vector3) => void)[] = [];
  scene.add(terrainMesh(land, season, ground));
  const sea = water(land);
  scene.add(sea.mesh);
  const g = grass(land, season, mobile ? 70000 : 220000);
  scene.add(g.mesh);
  scene.add(...trees(land, season, mobile ? 220 : 340, colliders), ...scatter(land, season, colliders));
  const sky = clouds(rand, new THREE.Color(time.cloud).multiplyScalar(2));
  const flock = birds(rand), flies = butterflies(land), motes = pollen(land, mobile ? 700 : 1600, new THREE.Color(time.pollen));
  scene.add(sky.group, flock.group, flies.group, motes.points);
  updaters.push((dt, t, p) => (sky.update(dt), flock.update(dt, t), flies.update(dt, t, p)));

  // ---------- landmarks ----------
  const spots: Spot[] = [];
  const labels: THREE.Sprite[] = [];
  const put = (o: THREE.Object3D, s: { x: number; z: number }) => {
    o.position.set(s.x, H(s.x, s.z), s.z);
    o.rotation.y = Math.atan2(-s.x, -s.z); // face the start hill
    scene.add(o);
    o.updateMatrixWorld(true);
    return o;
  };
  const local = (o: THREE.Object3D, x: number, z: number) => o.localToWorld(new THREE.Vector3(x, 0, z));
  const label = (s: { x: number; z: number }, title: string, sub: string, y: number) => {
    const l = placeLabel(title, sub);
    l.position.set(s.x, H(s.x, s.z) + y, s.z);
    scene.add(l);
    labels.push(l);
  };
  const site = (id: string) => sites.find((s) => s.id === id)!;

  // Start hill: notice board + signpost.
  const board = noticeBoard();
  board.position.set(0, H(0, -3), -3);
  scene.add(board);
  colliders.push({ x: -1.5, z: -3, r: 0.3 }, { x: 1.5, z: -3, r: 0.3 });
  const named: Record<string, string> = {
    "exp-0": experience[0].company, "exp-1": experience[1].company.split(" ")[0], impact: "Campfire · Impact", edu: "Old Tree · Education",
    ...Object.fromEntries(projects.map((p, i) => [`proj-${i}`, p.name.split(" ").slice(0, 2).join(" ")])),
  };
  const post = signpost(sites.slice(1).map((s) => ({ name: named[s.id], x: s.x, z: s.z })), new THREE.Vector3(4, 0, 1));
  post.position.set(4, H(4, 1), 1);
  scene.add(post);
  colliders.push({ x: 4, z: 1, r: 0.3 });
  spots.push({
    id: "about", label: "Notice board · About me", x: 0, z: -1.2, cx: 0, cz: -3, fy: 2, r: 3, color: "#2f6b3a",
    html: `<p class="kicker">ABOUT · ${profile.location}</p><h2>${profile.name}</h2><h3>${profile.role}</h3><p>${profile.bio}</p>
      <div class="links"><a href="${profile.resumePdf}" download>Download resume</a><a href="${profile.github}" target="_blank" rel="noopener">GitHub</a><a href="${profile.linkedin}" target="_blank" rel="noopener">LinkedIn</a><a href="mailto:${profile.email}">Email</a><a href="./">Portfolio</a></div>`,
  });

  // Cabins: experience.
  experience.forEach((e, i) => {
    const s = site(`exp-${i}`), c = cabin(["#4f6475", "#8e3b2f"][i]);
    put(c.group, s);
    const sg = sign([[e.company, 110], [e.role, 64], [e.period, 54]], 3.2, 1.6);
    sg.position.set(4.3, 0, 4.6);
    c.group.add(sg);
    const sm = smoke(c.group.localToWorld(c.chimney.clone()));
    scene.add(sm.group);
    updaters.push((_, t) => sm.update(t));
    colliders.push({ x: s.x, z: s.z, r: 3.7 });
    const p = local(c.group, 0, 6.5);
    label(s, e.company, "experience", 9);
    spots.push({
      id: `exp-${i}`, label: `${e.company} cabin`, x: p.x, z: p.z, cx: s.x, cz: s.z, fy: 3, r: 3, color: "#8b5e3c",
      html: `<p class="kicker">EXPERIENCE · ${e.period} · ${e.location}</p><h2>${e.role}</h2><h3>${e.company}</h3><p>${e.summary}</p>${list(e.highlights)}${chips(e.stack)}`,
    });
  });

  // Windmills: projects.
  projects.forEach((pr, i) => {
    const s = site(`proj-${i}`), w = windmill(["#8e3b2f", "#3f5f7a", "#5f7a3f"][i]);
    put(w.group, s);
    const sg = sign([[pr.name, 84], [pr.metric ?? "", 96]], 3.6, 1.5);
    sg.position.set(4, 0, 3.6);
    w.group.add(sg);
    updaters.push((dt) => (w.blades.rotation.z += dt * (0.6 + i * 0.15)));
    colliders.push({ x: s.x, z: s.z, r: 2.6 });
    const p = local(w.group, 0, 5);
    label(s, pr.name, `project · ${pr.metric ?? ""}`, 14);
    spots.push({
      id: `proj-${i}`, label: pr.name, x: p.x, z: p.z, cx: s.x, cz: s.z, fy: 6, r: 3, color: "#3f5f7a",
      html: `<p class="kicker">PROJECT · ${pr.metric ?? ""}</p><h2>${pr.name}</h2><h3>${pr.tagline}</h3><p>${pr.description}</p>
        <div class="flow">${pr.flow.map((f) => `<span>${f}</span>`).join("<i>→</i>")}</div>${list(pr.highlights)}${chips(pr.stack)}`,
    });
  });

  // Campfire + standing stones: impact.
  {
    const s = site("impact"), fire = campfire();
    put(fire.group, s);
    stats.forEach((st, i) => {
      const a = -0.75 + i * 0.5, rock = stone([[st.value, 200], [st.label, 62]]);
      rock.position.set(Math.sin(a) * 5, 0, -Math.cos(a) * 5);
      rock.rotation.y = -a;
      fire.group.add(rock);
      fire.group.updateMatrixWorld(true);
      const wp = rock.getWorldPosition(new THREE.Vector3());
      colliders.push({ x: wp.x, z: wp.z, r: 1.1 });
    });
    colliders.push({ x: s.x, z: s.z, r: 1.2 });
    updaters.push((_, t) => {
      fire.flames.forEach((f, k) => f.scale.set(1, 0.85 + Math.sin(t * (9 + k * 3)) * 0.15 + Math.random() * 0.1, 1));
      fire.light.intensity = 22 + Math.sin(t * 13) * 4 + Math.random() * 4;
    });
    const p = local(fire.group, 0, 3);
    label(s, "Campfire", "impact", 6);
    spots.push({
      id: "impact", label: "Campfire · Impact", x: p.x, z: p.z, cx: s.x, cz: s.z, fy: 1.5, r: 3.2, color: "#ff8a3d",
      html: `<p class="kicker">IMPACT</p><h2>Numbers that shipped</h2><div class="stats">${stats.map((x) => `<div><b>${x.value}</b>${x.label}<small>${x.note}</small></div>`).join("")}</div>`,
    });
  }

  // Old tree: education.
  {
    const s = site("edu"), tree = bigTree(season.leaves[0]);
    put(tree, s);
    const sg = sign([["EDUCATION", 120], ["press E", 60]], 3, 1.3);
    sg.position.set(0, 0, 3.6);
    tree.add(sg);
    colliders.push({ x: s.x, z: s.z, r: 2 });
    const p = local(tree, 0, 5);
    label(s, "Old Tree", "education", 20);
    spots.push({
      id: "edu", label: "Old Tree · Education", x: p.x, z: p.z, cx: s.x, cz: s.z, fy: 6, r: 3, color: "#2f6b3a",
      html: `<p class="kicker">EDUCATION</p><h2>Computer applications</h2>${education.map((e) => `<div class="edu"><b>${e.degree}</b><span>${e.institution} · ${e.location} · ${e.period}</span></div>`).join("")}`,
    });
  }

  // ---------- skill wildflowers ----------
  const skills: Skill[] = [];
  const stemMat = new THREE.MeshStandardMaterial({ color: "#3f7a2f" });
  const heart = new THREE.MeshStandardMaterial({ color: "#ffe066", emissive: "#ffcc33", emissiveIntensity: 1 });
  const petalGeo = new THREE.SphereGeometry(0.17, 10, 8).scale(1, 0.28, 0.55);
  skillGroups.forEach((grp, gi) => {
    const color = GROUP_COLORS[gi];
    const petal = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.5 });
    for (const name of grp.items) {
      let x = 0, z = 0;
      for (let t = 0; t < 600; t++) {
        const a = rand() * Math.PI * 2, r = 14 + Math.sqrt(rand()) * 115;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
        const h = heightAt(x, z);
        if (h > 1 && h < 24 && land.slopeAt(x, z) < 0.6 && land.freeAt(x, z) && sites.every((s) => Math.hypot(s.x - x, s.z - z) > 10) &&
          skills.every((s) => Math.hypot(s.x - x, s.z - z) > 8) && colliders.every((c) => Math.hypot(c.x - x, c.z - z) > c.r + 1.5)) break;
      }
      const obj = new THREE.Group();
      obj.add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.75, 5).translate(0, 0.37, 0), stemMat));
      const head = new THREE.Group();
      head.position.y = 0.78;
      for (let k = 0; k < 6; k++) {
        const p = new THREE.Mesh(petalGeo, petal);
        p.position.set(Math.cos((k / 6) * Math.PI * 2) * 0.17, 0, Math.sin((k / 6) * Math.PI * 2) * 0.17);
        p.rotation.y = -(k / 6) * Math.PI * 2;
        head.add(p);
      }
      head.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), heart));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.scale.setScalar(1.8);
      glow.position.y = 0.8;
      const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: placeLabel(name, grp.name).material.map, transparent: true, depthWrite: false, color: new THREE.Color(2, 2, 2) }));
      tag.scale.set(2.8, 0.6, 1);
      tag.position.y = 1.7;
      obj.add(head, glow, tag);
      obj.position.set(x, heightAt(x, z), z);
      obj.scale.setScalar(1.4);
      scene.add(obj);
      skills.push({ name, group: gi, obj, label: tag, x, z });
    }
  });

  // ---------- minimap image ----------
  const map = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
  {
    const mg = map.getContext("2d")!, img = mg.createImageData(256, 256), c = new THREE.Color();
    const deep = new THREE.Color("#1f5f7a"), sand = new THREE.Color("#d9c799"), rock = new THREE.Color("#8a857b"), dirt = new THREE.Color("#9a7a50");
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
      const x = (i / 256 - 0.5) * SIZE, z = (j / 256 - 0.5) * SIZE, h = heightAt(x, z);
      if (h < 0) c.set("#4a9bb5").lerp(deep, Math.min(1, -h / 6));
      else c.set(season.ground[0]).lerp(sand, smooth(1.4, 0.6, h)).lerp(rock, smooth(14, 30, h)).lerp(dirt, land.pathAt(x, z));
      const k = (j * 256 + i) * 4;
      img.data.set([c.r * 255, c.g * 255, c.b * 255, 255], k);
    }
    mg.putImageData(img, 0, 0);
  }

  function update(dt: number, t: number, player: THREE.Vector3, pixel: number) {
    windTime.value = t;
    g.uniforms.uTime.value = t;
    sea.uniforms.uTime.value = t;
    motes.uniforms.uTime.value = t;
    motes.uniforms.uPixel.value = pixel;
    for (const u of updaters) u(dt, t, player);
    for (const s of skills) {
      if (s.got) continue;
      s.obj.children[1].rotation.y += dt * 0.6;
      s.label.material.opacity = smooth(28, 10, Math.hypot(player.x - s.x, player.z - s.z));
      (s.obj.children[2] as THREE.Sprite).material.opacity = 0.4 + Math.sin(t * 2.5 + s.x) * 0.2;
    }
  }

  return { spots, skills, colliders, land, season, time, labels, map, grassUniforms: g.uniforms, sea: sea.uniforms, spawnButterfly: flies.spawn, update };
}
