// Hand-built landmarks: cabins, windmills, campfire, old tree, notice board, signposts.
import * as THREE from "three";

const std = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const WOOD = std("#8b5e3c"), DARK = std("#4a3020"), STONE = std("#8f8a80", { flatShading: true });
const shade = <T extends THREE.Object3D>(o: T) => (o.traverse((c) => (c.castShadow = c.receiveShadow = true)), o);
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => (o.position.set(x, y, z), o);

// Wooden board texture with carved text.
export function woodTexture(lines: [string, number][], w = 1024, h = 512, bg = "#7a5230") {
  const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const g = c.getContext("2d")!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += h / 4) (g.fillStyle = "rgba(0,0,0,.25)"), g.fillRect(0, y, w, 3);
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = `rgba(40,20,5,${0.05 + Math.random() * 0.1})`;
    g.beginPath();
    const y = Math.random() * h;
    g.moveTo(0, y);
    g.bezierCurveTo(w / 3, y + 8, (2 * w) / 3, y - 8, w, y + 4);
    g.stroke();
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  const total = lines.reduce((s, l) => s + l[1] * 1.3, 0);
  let y = h / 2 - total / 2;
  for (const [t, size] of lines) {
    g.font = `700 ${size}px Geist, system-ui, sans-serif`;
    y += size * 0.65;
    g.fillStyle = "rgba(0,0,0,.45)";
    g.fillText(t, w / 2 + 3, y + 3, w * 0.92);
    g.fillStyle = "#f6ead0";
    g.fillText(t, w / 2, y, w * 0.92);
    y += size * 0.65;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Board on two posts; reads from +z.
export function sign(lines: [string, number][], w = 2.4, h = 1.2, postH = 1.1) {
  const g = new THREE.Group();
  const board = at(new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), WOOD), 0, postH + h / 2, 0);
  const face = at(new THREE.Mesh(new THREE.PlaneGeometry(w * 0.96, h * 0.92), new THREE.MeshStandardMaterial({ map: woodTexture(lines, 1024, Math.round((1024 * h) / w)), roughness: 0.9 })), 0, postH + h / 2, 0.055);
  g.add(board, face);
  for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, postH + h, 6), DARK), x, (postH + h) / 2, -0.08));
  return shade(g);
}

// Floating place name that stays readable from far away.
export function placeLabel(text: string, sub: string) {
  const c = Object.assign(document.createElement("canvas"), { width: 1024, height: 220 });
  const g = c.getContext("2d")!;
  g.textAlign = "center";
  g.shadowColor = "rgba(0,0,0,.6)";
  g.shadowBlur = 14;
  g.fillStyle = "#fff";
  g.font = "700 88px Geist, system-ui, sans-serif";
  g.fillText(text, 512, 100, 1000);
  g.font = "500 48px 'Geist Mono', monospace";
  g.fillStyle = "#ffe9b0";
  g.fillText(sub, 512, 175, 1000);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, sizeAttenuation: false, depthTest: false, transparent: true, color: new THREE.Color(2, 2, 2) }));
  s.scale.set(0.3, 0.064, 1);
  s.renderOrder = 10;
  return s;
}

export function cabin(roof: string) {
  const g = new THREE.Group();
  const logs = (() => {
    const c = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
    const x = c.getContext("2d")!;
    for (let y = 0; y < 256; y += 32) {
      const grd = x.createLinearGradient(0, y, 0, y + 32);
      grd.addColorStop(0, "#a0714a");
      grd.addColorStop(0.5, "#8b5e3c");
      grd.addColorStop(1, "#5e3d24");
      x.fillStyle = grd;
      x.fillRect(0, y, 256, 32);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 3);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(5, 3.2, 6), std("#ffffff", { map: logs })), 0, 1.6, 0));
  const tri = new THREE.Shape([new THREE.Vector2(-3.1, 0), new THREE.Vector2(3.1, 0), new THREE.Vector2(0, 2.3)]);
  const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: 6.8, bevelEnabled: false });
  roofGeo.translate(0, 0, -3.4);
  g.add(at(new THREE.Mesh(roofGeo, std(roof, { flatShading: true })), 0, 3.2, 0));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.1, 2, 0.12), DARK), 0, 1, 3.02));
  const lit = new THREE.MeshStandardMaterial({ color: "#ffd38a", emissive: "#ffb347", emissiveIntensity: 1.4 });
  for (const x of [-1.6, 1.6]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.1), lit), x, 1.9, 3.02));
  for (const z of [-1.5, 1.5]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, 0.9), lit), 2.52, 1.9, z));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.8, 0.6), STONE), 1.3, 4.6, -1.5));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.25, 2), WOOD), 0, 0.12, 4));
  return { group: shade(g), chimney: new THREE.Vector3(1.3, 5.6, -1.5) };
}

export function windmill(roof: string) {
  const g = new THREE.Group();
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.4, 9, 10), std("#d8cfbd")), 0, 4.5, 0));
  g.add(at(new THREE.Mesh(new THREE.ConeGeometry(1.9, 2.4, 10), std(roof, { flatShading: true })), 0, 10.2, 0));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1, 1.9, 0.2), DARK), 0, 0.95, 2.3));
  const blades = new THREE.Group();
  blades.position.set(0, 8.4, 1.75);
  blades.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.6, 10).rotateX(Math.PI / 2), DARK));
  const sail = std("#f3ead8", { side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    arm.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.14, 5, 0.14), WOOD), 0, 2.6, 0.2));
    arm.add(at(new THREE.Mesh(new THREE.PlaneGeometry(1.1, 3.8), sail), 0.62, 3, 0.25));
    blades.add(arm);
  }
  g.add(blades);
  return { group: shade(g), blades };
}

export function campfire() {
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), STONE);
    g.add(at(r, Math.cos(a) * 0.9, 0.12, Math.sin(a) * 0.9));
  }
  for (const a of [0.4, 2.0, 3.6]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.3, 6), DARK);
    log.rotation.set(Math.PI / 2 - 0.3, a, 0);
    g.add(at(log, 0, 0.25, 0));
  }
  const flames: THREE.Mesh[] = [];
  [["#ff7a1a", 0.45, 1.1], ["#ffb02e", 0.32, 0.85], ["#fff1a8", 0.18, 0.55]].forEach(([c, r, h]) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(r as number, h as number, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(c as string).multiplyScalar(4), transparent: true, opacity: 0.9 }));
    f.position.y = 0.3 + (h as number) / 2;
    flames.push(f);
    g.add(f);
  });
  const light = at(new THREE.PointLight("#ff8a3a", 25, 14, 1.6), 0, 1.2, 0);
  g.add(light);
  shade(g);
  flames.forEach((f) => (f.castShadow = false));
  return { group: g, flames, light };
}

// Standing stone with carved text, faces +z.
export function stone(lines: [string, number][]) {
  const g = new THREE.Group();
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.6, 0.6), STONE), 0, 1.3, 0));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.3), new THREE.MeshStandardMaterial({ map: woodTexture(lines, 768, 640, "#7f7a70"), roughness: 1 }));
  g.add(at(face, 0, 1.65, 0.31));
  return shade(g);
}

export function bigTree(leaves: string) {
  const g = new THREE.Group();
  const bark = std("#5b3d26", { flatShading: true });
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(1, 1.8, 9, 9), bark), 0, 4.5, 0));
  for (const [a, tilt] of [[0.3, 0.9], [2.4, 0.8], [4.2, 1]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.55, 5, 6), bark);
    b.position.set(Math.cos(a) * 1.6, 8, Math.sin(a) * 1.6);
    b.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
    g.add(b);
  }
  const leaf = std(leaves, { flatShading: true });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const r = i === 0 ? 0 : 3.4;
    g.add(at(new THREE.Mesh(new THREE.IcosahedronGeometry(i === 0 ? 4.6 : 3.4, 1), leaf), Math.cos(a) * r, 12 + (i % 2) * 1.2, Math.sin(a) * r));
  }
  return shade(g);
}

export function noticeBoard() {
  const g = sign([["ABOUT ME", 120], ["press E · contact", 56]], 3.2, 1.8, 1.2);
  const roof = at(new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.12, 0.9), DARK), 0, 3.15, 0.1);
  roof.rotation.x = 0.25;
  g.add(shade(roof));
  return g;
}

// Post with arrows pointing at each place.
export function signpost(targets: { name: string; x: number; z: number }[], from: THREE.Vector3) {
  const g = new THREE.Group();
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.6, 6), DARK), 0, 1.8, 0));
  targets.forEach((t, i) => {
    const arm = new THREE.Group();
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.34, 0.06), WOOD);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.3), new THREE.MeshStandardMaterial({ map: woodTexture([[t.name, 150]], 1024, 170), roughness: 0.9 }));
    face.position.z = 0.035;
    const back = face.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.035;
    board.position.x = face.position.x = back.position.x = 1;
    arm.add(board, face, back);
    arm.position.y = 3.3 - i * 0.4;
    arm.rotation.y = Math.atan2(-(t.z - from.z), t.x - from.x);
    g.add(arm);
  });
  return shade(g);
}
