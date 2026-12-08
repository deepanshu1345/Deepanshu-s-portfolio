// Procedural hiker (no external model) with walk/run/jump/idle animation. Faces +z.
import * as THREE from "three";

export function createCharacter() {
  const mat = (color: string, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
  const skin = mat("#b07a52", 0.6), hair = mat("#1d1712", 0.9), shirt = mat("#d6cfc0"), jeans = mat("#34476b"), shoe = mat("#3a2a20"), pack = mat("#7a5a2e"), strap = mat("#4a3420");

  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = true;
    return o;
  };
  const cap = (r: number, len: number, m: THREE.Material) => mesh(new THREE.CapsuleGeometry(r, len, 6, 14), m);

  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.95;
  root.add(hips);

  const torso = cap(0.2, 0.38, shirt);
  torso.position.y = 0.36;
  torso.scale.set(1.15, 1, 0.75);
  const bag = mesh(new THREE.BoxGeometry(0.32, 0.42, 0.18), pack);
  bag.position.set(0, 0.42, -0.21);
  const roll = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.36, 10).rotateZ(Math.PI / 2), mat("#4f6b3a"));
  roll.position.set(0, 0.68, -0.22);
  hips.add(torso, bag, roll);
  for (const x of [-0.1, 0.1]) {
    const s = mesh(new THREE.BoxGeometry(0.04, 0.42, 0.02), strap);
    s.position.set(x, 0.44, 0.15);
    hips.add(s);
  }

  const head = new THREE.Group();
  head.position.y = 0.9;
  const skull = mesh(new THREE.SphereGeometry(0.16, 28, 18), skin);
  skull.scale.set(0.95, 1.05, 1);
  const hairTop = mesh(new THREE.SphereGeometry(0.168, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
  hairTop.rotation.x = -0.25;
  hairTop.position.y = 0.02;
  const nose = mesh(new THREE.SphereGeometry(0.025, 8, 6), skin);
  nose.position.set(0, -0.01, 0.16);
  head.add(skull, hairTop, nose);
  // Face: eyes (white + pupil), brows, mouth, ears.
  const white = mat("#f4efe6", 0.3), dark = mat("#5a3424", 0.7), eyes: THREE.Group[] = [];
  for (const x of [-0.055, 0.055]) {
    const eye = new THREE.Group();
    eye.position.set(x, 0.015, 0.138);
    const ball = mesh(new THREE.SphereGeometry(0.026, 12, 10), white);
    ball.scale.set(1, 0.85, 0.5);
    const pupil = mesh(new THREE.SphereGeometry(0.014, 10, 8), hair);
    pupil.position.z = 0.012;
    eye.add(ball, pupil);
    const brow = mesh(new THREE.BoxGeometry(0.055, 0.012, 0.014), hair);
    brow.position.set(x, 0.058, 0.148);
    brow.rotation.z = -Math.sign(x) * 0.12;
    const ear = mesh(new THREE.SphereGeometry(0.035, 10, 8), skin);
    ear.position.set(Math.sign(x) * 0.152, 0, 0);
    ear.scale.set(0.45, 1, 0.75);
    head.add(eye, brow, ear);
    eyes.push(eye);
  }
  const mouth = mesh(new THREE.BoxGeometry(0.055, 0.01, 0.01), dark);
  mouth.position.set(0, -0.07, 0.148);
  head.add(mouth);
  const neck = cap(0.06, 0.06, skin);
  neck.position.y = 0.76;
  hips.add(head, neck);

  // Two-joint limb: returns [upper pivot, lower pivot].
  const limb = (x: number, y: number, l1: number, l2: number, r: number, upper: THREE.Material, lower: THREE.Material) => {
    const j1 = new THREE.Group();
    j1.position.set(x, y, 0);
    const a = cap(r, l1 - r, upper);
    a.position.y = -l1 / 2;
    const j2 = new THREE.Group();
    j2.position.y = -l1;
    const b = cap(r * 0.88, l2 - r, lower);
    b.position.y = -l2 / 2;
    j2.add(b);
    j1.add(a, j2);
    hips.add(j1);
    return [j1, j2] as const;
  };
  const legL = limb(0.11, 0, 0.46, 0.46, 0.085, jeans, jeans);
  const legR = limb(-0.11, 0, 0.46, 0.46, 0.085, jeans, jeans);
  for (const [, knee] of [legL, legR]) {
    const foot = mesh(new THREE.BoxGeometry(0.13, 0.09, 0.27), shoe);
    foot.position.set(0, -0.48, 0.05);
    knee.add(foot);
  }
  const armL = limb(0.29, 0.6, 0.3, 0.3, 0.06, shirt, skin);
  const armR = limb(-0.29, 0.6, 0.3, 0.3, 0.06, shirt, skin);
  for (const [, elbow] of [armL, armR]) {
    const hand = mesh(new THREE.SphereGeometry(0.055, 12, 10), skin);
    hand.position.y = -0.31;
    hand.scale.set(0.85, 1.1, 0.7);
    elbow.add(hand);
  }

  let phase = 0;
  const ease = (o: THREE.Object3D, axis: "x" | "z", v: number, k: number) => (o.rotation[axis] += (v - o.rotation[axis]) * k);

  // move: 0 idle … 1 full run. Returns true on each footstep.
  function update(dt: number, move: number, air: boolean, time: number) {
    const prev = Math.sin(phase);
    phase += dt * (5 + move * 6) * (move > 0.05 ? 1 : 0);
    const s = Math.sin(phase), amp = 0.2 + move * 0.6, k = 1 - Math.exp(-dt * 14);
    if (air) {
      ease(legL[0], "x", -0.7, k); ease(legL[1], "x", 1.1, k);
      ease(legR[0], "x", 0.1, k); ease(legR[1], "x", 0.5, k);
      ease(armL[0], "z", 1.1, k); ease(armR[0], "z", -1.1, k);
      ease(armL[0], "x", -0.3, k); ease(armR[0], "x", -0.3, k);
    } else if (move > 0.05) {
      ease(legL[0], "x", -s * amp, k); ease(legR[0], "x", s * amp, k);
      ease(legL[1], "x", Math.max(0, Math.sin(phase - 1.2)) * amp * 1.6, k);
      ease(legR[1], "x", Math.max(0, -Math.sin(phase - 1.2)) * amp * 1.6, k);
      ease(armL[0], "x", s * amp * 0.9, k); ease(armR[0], "x", -s * amp * 0.9, k);
      ease(armL[0], "z", 0.1, k); ease(armR[0], "z", -0.1, k);
    } else {
      for (const j of [legL[0], legL[1], legR[0], legR[1], armL[0], armR[0]]) ease(j, "x", 0, k);
      ease(armL[0], "z", 0.08 + Math.sin(time * 1.6) * 0.02, k);
      ease(armR[0], "z", -0.08 - Math.sin(time * 1.6) * 0.02, k);
    }
    ease(armL[1], "x", -0.25 - move * 0.9, k);
    ease(armR[1], "x", -0.25 - move * 0.9, k);
    hips.position.y = 0.95 + (air ? 0 : Math.abs(Math.cos(phase)) * 0.06 * amp * (move > 0.05 ? 1 : 0)) + Math.sin(time * 1.6) * 0.008;
    hips.rotation.x += (move * 0.15 - hips.rotation.x) * k;
    head.rotation.x = -hips.rotation.x * 0.6;
    const blink = time % 3.7 < 0.12 ? 0.1 : 1; // blink every few seconds
    for (const e of eyes) e.scale.y = blink;
    return !air && move > 0.05 && Math.sign(prev) !== Math.sign(s);
  }

  return { root, update };
}
