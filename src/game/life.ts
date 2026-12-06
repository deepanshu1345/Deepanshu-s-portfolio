// Ambient life: clouds, birds, butterflies, pollen, chimney smoke.
import * as THREE from "three";
import { SIZE, type Land } from "./nature.ts";

export const puff = (() => {
  let tex: THREE.Texture | null = null;
  return () => {
    if (tex) return tex;
    const c = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.5, "rgba(255,255,255,.6)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return (tex = new THREE.CanvasTexture(c));
  };
})();

export function clouds(rand: () => number, tint: THREE.Color) {
  const group = new THREE.Group();
  const mat = new THREE.SpriteMaterial({ map: puff(), color: tint, transparent: true, depthWrite: false, fog: false, opacity: 0.85 });
  for (let i = 0; i < 26; i++) {
    const cloud = new THREE.Group();
    for (let k = 0; k < 7; k++) {
      const s = new THREE.Sprite(mat);
      const w = 18 + rand() * 26;
      s.scale.set(w, w * 0.55, 1);
      s.position.set((rand() - 0.5) * 40, rand() * 6, (rand() - 0.5) * 14);
      cloud.add(s);
    }
    cloud.position.set((rand() - 0.5) * 900, 85 + rand() * 50, (rand() - 0.5) * 900);
    group.add(cloud);
  }
  return {
    group,
    update(dt: number) {
      for (const c of group.children) {
        c.position.x += dt * 2.5;
        if (c.position.x > 450) c.position.x = -450;
      }
    },
  };
}

export function birds(rand: () => number) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: "#2a2a30", side: THREE.DoubleSide, fog: false });
  const wing = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0.25), new THREE.Vector3(0, 0, -0.2), new THREE.Vector3(1.1, 0, -0.05)]);
  const flock = Array.from({ length: 9 }, () => {
    const b = new THREE.Group();
    const l = new THREE.Mesh(wing, mat), r = new THREE.Mesh(wing, mat);
    r.scale.x = -1;
    b.add(l, r);
    group.add(b);
    return { b, l, r, cx: (rand() - 0.5) * 160, cz: (rand() - 0.5) * 160, rad: 30 + rand() * 60, y: 38 + rand() * 25, sp: 0.12 + rand() * 0.1, a: rand() * 6, ph: rand() * 6 };
  });
  return {
    group,
    update(dt: number, t: number) {
      for (const f of flock) {
        f.a += dt * f.sp;
        f.b.position.set(f.cx + Math.cos(f.a) * f.rad, f.y + Math.sin(t * 0.5 + f.ph) * 2, f.cz + Math.sin(f.a) * f.rad);
        f.b.rotation.y = -f.a;
        const flap = Math.sin(t * 7 + f.ph) * 0.6;
        f.l.rotation.z = flap;
        f.r.rotation.z = -flap;
      }
    },
  };
}

type Fly = { g: THREE.Group; l: THREE.Mesh; r: THREE.Mesh; pos: THREE.Vector3; target: THREE.Vector3; home: THREE.Vector3; ph: number; free: number };
export function butterflies(land: Land) {
  const group = new THREE.Group();
  const wing = new THREE.PlaneGeometry(0.2, 0.15).rotateX(-Math.PI / 2).translate(0.1, 0, 0);
  const all: Fly[] = [];
  function spawn(x: number, z: number, color: string, free = 0) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2), side: THREE.DoubleSide });
    const g = new THREE.Group(), l = new THREE.Mesh(wing, mat), r = new THREE.Mesh(wing, mat);
    r.scale.x = -1;
    g.add(l, r);
    group.add(g);
    const y = land.heightAt(x, z) + 1;
    const f: Fly = { g, l, r, pos: new THREE.Vector3(x, y, z), target: new THREE.Vector3(x, y, z), home: new THREE.Vector3(x, y, z), ph: land.rand() * 6, free };
    all.push(f);
    return f;
  }
  const colors = ["#ffffff", "#ffd84a", "#ff9e3d", "#8fd3ff", "#ff8fc0"];
  for (let i = 0; i < 60; i++) {
    const x = (land.rand() - 0.5) * SIZE * 0.8, z = (land.rand() - 0.5) * SIZE * 0.8;
    if (land.heightAt(x, z) > 1.2) spawn(x, z, colors[i % colors.length]);
  }
  const tmp = new THREE.Vector3();
  return {
    group,
    spawn: (x: number, z: number, color: string) => spawn(x, z, color, 10),
    update(dt: number, t: number, player: THREE.Vector3) {
      for (let i = all.length - 1; i >= 0; i--) {
        const f = all[i];
        if (f.free) {
          f.free -= dt;
          f.target.set(f.pos.x + Math.sin(t + f.ph) * 3, f.pos.y + 2, f.pos.z + Math.cos(t + f.ph) * 3);
          if (f.free <= 0) {
            group.remove(f.g);
            all.splice(i, 1);
            continue;
          }
        } else if (f.pos.distanceTo(player) < 3.5) {
          tmp.subVectors(f.pos, player).setY(0).normalize().multiplyScalar(6);
          f.target.copy(f.pos).add(tmp).setY(player.y + 3);
        } else if (f.pos.distanceTo(f.target) < 0.5 || Math.random() < dt * 0.3) {
          const x = f.home.x + (land.rand() - 0.5) * 12, z = f.home.z + (land.rand() - 0.5) * 12;
          f.target.set(x, Math.max(0.3, land.heightAt(x, z)) + 0.5 + land.rand() * 1.5, z);
        }
        tmp.subVectors(f.target, f.pos);
        const d = tmp.length();
        f.pos.addScaledVector(tmp.normalize(), Math.min(d, dt * (f.free ? 3 : 2.2)));
        f.g.position.set(f.pos.x, f.pos.y + Math.sin(t * 3 + f.ph) * 0.15, f.pos.z);
        f.g.rotation.y = Math.atan2(tmp.x, tmp.z);
        const flap = Math.sin(t * 22 + f.ph) * 1.1;
        f.l.rotation.z = flap;
        f.r.rotation.z = -flap;
      }
    },
  };
}

export function pollen(land: Land, count: number, color: THREE.Color) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = (land.rand() - 0.5) * SIZE * 0.85, z = (land.rand() - 0.5) * SIZE * 0.85;
    pos.set([x, Math.max(0, land.heightAt(x, z)) + 0.4 + land.rand() * 4, z], i * 3);
  }
  const uniforms = { uTime: { value: 0 }, uPixel: { value: 1 }, uColor: { value: color } };
  const points = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3)),
    new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `uniform float uTime, uPixel; varying float vA;
        void main(){ vec3 p = position + vec3(sin(uTime * 0.3 + position.z), sin(uTime * 0.5 + position.x) * 0.4, cos(uTime * 0.25 + position.x)) * 0.8;
          vA = 0.5 + 0.5 * sin(uTime * 1.5 + position.x * 3.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uPixel * 14.0 / -mv.z; }`,
      fragmentShader: /* glsl */ `uniform vec3 uColor; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(uColor * smoothstep(0.5, 0.0, d) * vA, 1.0); }`,
    }),
  );
  points.frustumCulled = false;
  return { points, uniforms };
}

export function smoke(at: THREE.Vector3) {
  const group = new THREE.Group();
  const puffs = Array.from({ length: 10 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: new THREE.Color("#d8d4cc").multiplyScalar(2), transparent: true, depthWrite: false }));
    group.add(s);
    return s;
  });
  return {
    group,
    update(t: number) {
      puffs.forEach((s, i) => {
        const k = (t * 0.18 + i / puffs.length) % 1;
        s.position.set(at.x + k * 2.5, at.y + k * 7, at.z + Math.sin(k * 6 + i) * 0.4);
        s.scale.setScalar(0.6 + k * 3);
        s.material.opacity = (1 - k) * 0.45;
      });
    },
  };
}
