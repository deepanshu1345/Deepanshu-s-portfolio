// Story mode: my career as chapters, with cutscenes, subtitles, a guiding wisp, beacons, a waypoint and a compass.
import * as THREE from "three";
import { education, experience, projects } from "../data/resume.ts";
import { puff } from "./life.ts";
import type { Collider } from "./nature.ts";
import type { Spot } from "./world.ts";

const $ = (id: string) => document.getElementById(id)!;
const [now, first] = experience; // current job, internship
const [mca, bca] = education;
const start = (period: string) => period.split(" – ")[0];
const firstCo = first.company.replace(" Pvt. Ltd.", "");

// Narration in my own voice, keyed by spot id.
const LINES: Record<string, string[]> = {
  prologue: [
    "Hi, I'm Deepanshu. Welcome to my valley.",
    "I'm an AI engineer. I care about what happens after the demo: cost, fallbacks and reliability.",
    "Every landmark here is a chapter of my story. Follow the wisp, it knows the way.",
  ],
  edu: [
    `${bca.location.split(",")[0]}, ${bca.period.slice(0, 4)}. It started with a Bachelor's in Computer Applications.`,
    `Then a Master's, ${mca.period.replace(" – ", " to ")}. Fundamentals first: everything else grows from them.`,
  ],
  "exp-1": [
    `${start(first.period)}: my first real codebase, the Horilla HRMS at ${firstCo}.`,
    "I tuned PostgreSQL until core API latency fell from 1100 ms to 820 ms.",
    "And shipped FastAPI services that handled 10,000+ concurrent requests without a data-integrity incident.",
  ],
  "exp-0": [
    `${start(now.period)}: ${now.company}, where language models meet clinical data.`,
    "My async pipeline ingests 50,000+ records a day with zero downtime.",
    "LangGraph routing across Claude, OpenAI and Gemini cut our token spend by 30%.",
  ],
  "proj-0": [`${projects[0].name}: plain English in, safe SQL out.`, "Multi-agent routing and schema retrieval mean 35% fewer failed queries."],
  "proj-1": [`${projects[1].name}: semantic matching inside the HR tools recruiters already use.`, "Shortlisting now takes 75% less time."],
  "proj-2": [`${projects[2].name}: scraping plus structured LLM extraction.`, "40% lower extraction latency, and sub-50 ms lookups across 15 million records."],
  impact: ["Some numbers I'm proud of, carved in stone.", "Shipping is half the job. Keeping it running is the other half."],
  about: [
    "That's the valley so far, but the story isn't finished.",
    "I'm looking for the next team to build with. The notice board has my resume and contacts.",
    "Thanks for walking with me. The skill flowers are still out there if you want to keep exploring.",
  ],
};

const CHAPTERS = [
  { kicker: "Chapter I", title: "Roots", goal: "Find the Old Tree", targets: ["edu"] },
  { kicker: "Chapter II", title: "The First Forge", goal: `Visit the ${firstCo.split(" ")[0]} cabin`, targets: ["exp-1"] },
  { kicker: "Chapter III", title: "The Workshop", goal: `Visit the ${now.company} cabin`, targets: ["exp-0"] },
  { kicker: "Chapter IV", title: "Three Windmills", goal: "Visit the project windmills", targets: ["proj-0", "proj-1", "proj-2"] },
  { kicker: "Chapter V", title: "The Campfire", goal: "Rest by the campfire", targets: ["impact"] },
  { kicker: "Epilogue", title: "Home", goal: "Return to the notice board", targets: ["about"] },
];

type Shot = (t: number, pos: THREE.Vector3, look: THREE.Vector3) => void;
type Opts = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  spots: Spot[];
  colliders: Collider[];
  heightAt: (x: number, z: number) => number;
  player: () => { pos: THREE.Vector3; heading: number };
  openPanel: (s: Spot) => void;
  onLine: () => void;
  onChapter: () => void;
};

const glow = (color: THREE.Color, size: number, opacity: number) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size);
  return s;
};

export function createStory(o: Opts) {
  const { scene, camera, spots } = o;
  const spot = (id: string) => spots.find((s) => s.id === id)!;
  let ch = -1, afterPanel: (() => void) | null = null;
  const left = new Set<string>();
  let cut: { lines: string[]; i: number; chars: number; hold: number; t: number; shot: Shot; end: () => void } | null = null;

  // ---------- quest card + chapter title ----------
  function quest() {
    const c = CHAPTERS[ch];
    if (!c) return (($("qKicker").textContent = "Free roam"), ($("qGoal").textContent = "Pick the remaining skill flowers"));
    $("qKicker").textContent = `${c.kicker} · ${c.title}`;
    const n = c.targets.length;
    $("qGoal").textContent = n > 1 ? `${c.goal} (${n - left.size}/${n})` : c.goal;
  }
  function chapter(i: number) {
    ch = i;
    left.clear();
    CHAPTERS[i]?.targets.forEach((t) => left.add(t));
    quest();
    if (!CHAPTERS[i]) return;
    const card = $("chapter");
    $("chKicker").textContent = CHAPTERS[i].kicker;
    $("chTitle").textContent = CHAPTERS[i].title;
    card.hidden = false;
    card.style.animation = "none";
    void card.offsetWidth; // restart the CSS animation
    card.style.animation = "";
    setTimeout(() => (card.hidden = true), 4300);
    o.onChapter();
  }

  // ---------- cutscenes ----------
  function say(lines: string[], shot: Shot, end: () => void) {
    cut = { lines, i: 0, chars: 0, hold: 0, t: 0, shot, end };
    $("chapter").hidden = true;
    document.body.classList.add("cine");
    $("subtitle").hidden = false;
    o.onLine();
  }
  function finish() {
    if (!cut) return;
    const end = cut.end;
    cut = null;
    document.body.classList.remove("cine");
    $("subtitle").hidden = true;
    end();
  }
  function next() {
    if (!cut) return;
    const line = cut.lines[cut.i];
    if (cut.chars < line.length) return void (cut.chars = line.length);
    if (++cut.i >= cut.lines.length) return finish();
    cut.chars = cut.hold = 0;
    o.onLine();
  }

  // Frame a landmark from the side with the clearest view (fewest trees, no hill in the way).
  function shotOf(s: Spot): Shot {
    const gy = o.heightAt(s.cx, s.cz), front = Math.atan2(s.x - s.cx, s.z - s.cz), d = s.id === "about" ? 10 : 9 + s.fy * 1.8;
    const at = (a: number, k = 1) => new THREE.Vector3(s.cx + Math.sin(a) * d * k, gy + s.fy * 0.8 + 3, s.cz + Math.cos(a) * d * k);
    let base = front, near = 1, best = Infinity;
    for (const k of [1, 0.65])
      for (let i = 0; i < 12; i++) {
        const off = ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI) / 6 + 0.25, p = at(front + off, k);
        let cost = Math.abs(off) * 0.8 + (k < 1 ? 1.5 : 0);
        for (let j = 0; j < 16; j++) {
          const q = p.clone().lerp(new THREE.Vector3(s.cx, gy + s.fy * 0.8, s.cz), j / 20);
          if (o.heightAt(q.x, q.z) > q.y - 0.5) cost += 3;
          for (const c of o.colliders) if (c.crown && Math.hypot(c.x - q.x, c.z - q.z) < c.crown + 0.5) cost += j === 0 ? 12 : 1; // never start inside foliage
        }
        if (cost < best) (best = cost), (base = front + off), (near = k);
      }
    return (t, pos, look) => {
      pos.copy(at(base + t * 0.02 * Math.sign(base - front || 1), near));
      pos.y = Math.max(pos.y, o.heightAt(pos.x, pos.z) + 1.5);
      look.set(s.cx, gy + s.fy * 0.8 + (s.id === "about" ? 2 + t * 0.35 : 0), s.cz);
    };
  }
  // Prologue: start facing the hiker, then drift around to the side.
  const intro: Shot = (t, pos, look) => {
    const p = o.player(), a = p.heading + 0.5 + t * 0.07, d = 3 + t * 0.2;
    pos.set(p.pos.x + Math.sin(a) * d, p.pos.y + 1.6 + t * 0.05, p.pos.z + Math.cos(a) * d);
    look.set(p.pos.x, p.pos.y + 1.35, p.pos.z);
  };

  // ---------- wisp guide ----------
  const wispCol = new THREE.Color("#ffe6a6").multiplyScalar(2.2);
  const wisp = new THREE.Group();
  wisp.add(glow(wispCol, 0.3, 1), glow(wispCol, 1, 0.3));
  const trail = Array.from({ length: 14 }, (_, i) => glow(wispCol, 0.28 * (1 - i / 14), 0.55 * (1 - i / 14)));
  const hist = trail.map(() => new THREE.Vector3());
  scene.add(wisp, ...trail);
  let trailT = 0;
  const want = new THREE.Vector3();

  // ---------- beacons ----------
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uCol: { value: new THREE.Color("#ffcf73").multiplyScalar(2) } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying float vF;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform float uTime; uniform vec3 uCol; varying vec2 vUv; varying float vF;
      void main(){ float a = pow(1.0 - vUv.y, 2.0) * vF * vF * (0.5 + 0.2 * sin(uTime * 3.0 - vUv.y * 40.0)); gl_FragColor = vec4(uCol * a, a); }`,
  });
  const beamGeo = new THREE.CylinderGeometry(0.7, 0.7, 70, 16, 1, true).translate(0, 35, 0);
  const beams = new Map(spots.map((s) => {
    const m = new THREE.Mesh(beamGeo, beamMat);
    m.position.set(s.cx, o.heightAt(s.cx, s.cz), s.cz);
    m.visible = false;
    scene.add(m);
    return [s.id, m] as const;
  }));

  // ---------- sky lanterns (epilogue) ----------
  const lanterns: { o: THREE.Group; v: number; ph: number }[] = [];
  function release() {
    const s = spot("about"), body = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb45a").multiplyScalar(2) });
    const geo = new THREE.CylinderGeometry(0.16, 0.12, 0.34, 8);
    for (let i = 0; i < 40; i++) {
      const g = new THREE.Group(), a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 14;
      g.add(new THREE.Mesh(geo, body), glow(new THREE.Color("#ffb45a").multiplyScalar(1.6), 1, 0.45));
      const x = s.cx + Math.cos(a) * r, z = s.cz + Math.sin(a) * r;
      g.position.set(x, o.heightAt(x, z) + 0.5 - Math.random() * 6, z);
      scene.add(g);
      lanterns.push({ o: g, v: 0.7 + Math.random() * 0.7, ph: Math.random() * 6 });
    }
  }

  // ---------- compass ----------
  const compass = $("compassInner");
  const marks = Array.from({ length: 24 }, (_, i) => {
    const el = document.createElement("span");
    el.className = i % 3 ? "tick" : "dir";
    el.textContent = i % 3 ? "" : ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][i / 3];
    compass.append(el);
    return { el, b: (i / 24) * Math.PI * 2 };
  });
  const pins = Array.from({ length: 3 }, () => compass.appendChild(Object.assign(document.createElement("i"), { className: "pin" })));
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const fwd = new THREE.Vector3(), v = new THREE.Vector3();

  function update(dt: number, t: number, look: THREE.Vector3) {
    const p = o.player();
    beamMat.uniforms.uTime.value = t;
    const targets = [...left].map(spot);

    // Cutscene: camera, typewriter, auto-advance.
    if (cut) {
      cut.t += dt;
      cut.shot(cut.t, v, want);
      camera.position.lerp(v, 1 - Math.exp(-dt * (cut.t < 0.1 ? 60 : 2.5)));
      look.lerp(want, 1 - Math.exp(-dt * 3));
      camera.lookAt(look);
      const line = cut.lines[cut.i];
      if (cut.chars < line.length) cut.chars = Math.min(line.length, cut.chars + dt * 42);
      else if ((cut.hold += dt) > 1.6 + line.length * 0.03) next();
      if (cut) {
        const shown = line.slice(0, Math.floor(cut.chars));
        if ($("subText").textContent !== shown) $("subText").textContent = shown;
      }
    }

    // Wisp: a few metres ahead toward the nearest objective, circling it when close.
    const goal = targets.sort((a, b) => Math.hypot(a.cx - p.pos.x, a.cz - p.pos.z) - Math.hypot(b.cx - p.pos.x, b.cz - p.pos.z))[0];
    if (goal && Math.hypot(goal.cx - p.pos.x, goal.cz - p.pos.z) < 12)
      want.set(goal.cx + Math.sin(t) * 2, o.heightAt(goal.cx, goal.cz) + goal.fy + 2.5, goal.cz + Math.cos(t) * 2);
    else {
      const a = goal ? Math.atan2(goal.cx - p.pos.x, goal.cz - p.pos.z) : p.heading + Math.sin(t * 0.5);
      want.set(p.pos.x + Math.sin(a) * 3 + Math.cos(a) * 0.8, p.pos.y + 1.9 + Math.sin(t * 2.2) * 0.2, p.pos.z + Math.cos(a) * 3 - Math.sin(a) * 0.8);
    }
    wisp.position.lerp(want, 1 - Math.exp(-dt * 2.2));
    wisp.children[1].scale.setScalar(0.9 + Math.sin(t * 5) * 0.12);
    if ((trailT += dt) > 0.035) {
      trailT = 0;
      hist.unshift(hist.pop()!.copy(wisp.position));
    }
    trail.forEach((s, i) => s.position.copy(hist[i]));

    // Beacons over pending objectives (hidden up close).
    for (const [id, m] of beams) m.visible = left.has(id) && !cut && Math.hypot(m.position.x - p.pos.x, m.position.z - p.pos.z) > 14;

    // Lanterns drift up and sway.
    for (const l of lanterns) {
      l.o.position.y += l.v * dt;
      l.o.position.x += Math.sin(t * 0.4 + l.ph) * dt * 0.4;
      l.o.visible = l.o.position.y < 160;
    }

    // Compass (north = -z) and waypoint marker.
    camera.getWorldDirection(fwd);
    const half = compass.parentElement!.clientWidth / 2, cb = Math.atan2(fwd.x, -fwd.z), place = (el: HTMLElement, b: number) => {
      const r = wrap(b - cb);
      el.style.left = `${half + (r / (Math.PI / 2)) * half}px`;
      el.style.opacity = Math.abs(r) < Math.PI / 2 ? "1" : "0";
    };
    for (const m of marks) place(m.el, m.b);
    pins.forEach((el, i) => {
      const s = targets[i];
      el.hidden = !s;
      if (s) place(el, Math.atan2(s.cx - p.pos.x, -(s.cz - p.pos.z)));
    });
    const wp = $("waypoint"), dist = goal ? Math.hypot(goal.cx - p.pos.x, goal.cz - p.pos.z) : 0;
    wp.hidden = !goal || !!cut || dist < 10 || !$("panel").hidden;
    if (!wp.hidden) {
      v.set(goal.cx, o.heightAt(goal.cx, goal.cz) + goal.fy + 4, goal.cz).project(camera);
      let x = v.x, y = v.y;
      if (v.z > 1) (x = -x), (y = -y);
      // Off-screen: pin to the left/right edge, in a band clear of the minimap.
      if (v.z > 1 || Math.abs(x) > 0.9 || Math.abs(y) > 0.5) {
        const k = 1 / Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.5);
        (x *= k), (y *= k);
      }
      wp.style.transform = `translate(${(x * 0.5 + 0.5) * innerWidth}px, ${(0.5 - y * 0.5) * innerHeight}px)`;
      $("wpDist").textContent = `${Math.round(dist)} m`;
    }
  }

  return {
    get cinematic() { return !!cut; },
    start() {
      wisp.position.copy(o.player().pos).y += 2;
      hist.forEach((h) => h.copy(wisp.position));
      say(LINES.prologue, intro, () => chapter(0));
    },
    next,
    skip: finish,
    wants: (s: Spot) => !cut && left.has(s.id),
    arrive(s: Spot) {
      left.delete(s.id);
      quest();
      if (s.id === "about") release();
      say(LINES[s.id], shotOf(s), () => {
        o.openPanel(s);
        if (!left.size) afterPanel = () => chapter(ch + 1);
      });
    },
    panelClosed() {
      const f = afterPanel;
      afterPanel = null;
      f?.();
    },
    update,
  };
}
