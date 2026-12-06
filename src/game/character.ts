// Procedural humanoid (no external model) with walk/run/jump/idle animation. Faces +z.
import * as THREE from "three";

export function createCharacter() {
  const suit = new THREE.MeshStandardMaterial({ color: "#1c2030", roughness: 0.35, metalness: 0.65 });
  const cloth = new THREE.MeshStandardMaterial({ color: "#2b3150", roughness: 0.8, metalness: 0.1 });
  const trim = new THREE.MeshStandardMaterial({ color: "#d4ff3a", emissive: "#d4ff3a", emissiveIntensity: 1.6 });
  const visorMat = new THREE.MeshStandardMaterial({ color: "#05080f", emissive: "#3fd8ff", emissiveIntensity: 1.1, roughness: 0.05, metalness: 1 });

  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  };
  const cap = (r: number, len: number, mat: THREE.Material = suit) => mesh(new THREE.CapsuleGeometry(r, len, 6, 14), mat);

  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.95;
  root.add(hips);

  const torso = cap(0.21, 0.4, cloth);
  torso.position.y = 0.36;
  torso.scale.set(1.15, 1, 0.8);
  const chest = mesh(new THREE.BoxGeometry(0.34, 0.045, 0.02), trim);
  chest.position.set(0, 0.5, 0.17);
  const pack = mesh(new THREE.BoxGeometry(0.32, 0.4, 0.14), suit);
  pack.position.set(0, 0.42, -0.2);
  const packGlow = mesh(new THREE.BoxGeometry(0.04, 0.3, 0.02), trim);
  packGlow.position.set(0, 0.42, -0.28);
  hips.add(torso, chest, pack, packGlow);

  const head = new THREE.Group();
  head.position.y = 0.92;
  const skull = mesh(new THREE.SphereGeometry(0.17, 28, 18), suit);
  const visor = mesh(new THREE.SphereGeometry(0.15, 28, 18), visorMat);
  visor.scale.set(1.02, 0.55, 0.85);
  visor.position.set(0, 0.01, 0.07);
  const ear = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.36, 16), trim);
  ear.rotation.z = Math.PI / 2;
  head.add(skull, visor, ear);
  hips.add(head);

  // Two-joint limb: returns [upper pivot, lower pivot].
  const limb = (parent: THREE.Object3D, x: number, y: number, l1: number, l2: number, r: number, mat: THREE.Material) => {
    const j1 = new THREE.Group();
    j1.position.set(x, y, 0);
    const a = cap(r, l1 - r, mat);
    a.position.y = -l1 / 2;
    const j2 = new THREE.Group();
    j2.position.y = -l1;
    const b = cap(r * 0.88, l2 - r, mat);
    b.position.y = -l2 / 2;
    j2.add(b);
    j1.add(a, j2);
    parent.add(j1);
    return [j1, j2] as const;
  };
  const legL = limb(hips, 0.11, 0, 0.46, 0.46, 0.085, cloth);
  const legR = limb(hips, -0.11, 0, 0.46, 0.46, 0.085, cloth);
  for (const [, knee] of [legL, legR]) {
    const foot = mesh(new THREE.BoxGeometry(0.13, 0.08, 0.26), suit);
    foot.position.set(0, -0.48, 0.05);
    const glow = mesh(new THREE.BoxGeometry(0.135, 0.02, 0.2), trim);
    glow.position.set(0, -0.515, 0.05);
    knee.add(foot, glow);
  }
  const armL = limb(hips, 0.3, 0.62, 0.3, 0.3, 0.06, suit);
  const armR = limb(hips, -0.3, 0.62, 0.3, 0.3, 0.06, suit);
  for (const [, elbow] of [armL, armR]) {
    const cuff = mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.05, 12), trim);
    cuff.position.y = -0.22;
    elbow.add(cuff);
  }

  let phase = 0;
  const ease = (o: THREE.Object3D, axis: "x" | "z", v: number, k: number) => (o.rotation[axis] += (v - o.rotation[axis]) * k);

  // move: 0 idle … 1 full run.
  function update(dt: number, move: number, air: boolean, time: number) {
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
    hips.rotation.x += (move * 0.18 - hips.rotation.x) * k;
    head.rotation.x = -hips.rotation.x * 0.6;
  }

  return { root, update };
}
