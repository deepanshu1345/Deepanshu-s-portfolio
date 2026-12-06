// Post-processing: vignette and film grain (no bloom: the daylight sky would haze everything).
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const lens = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAberr: { value: 0.004 }, uFlash: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float uTime, uAberr, uFlash; varying vec2 vUv;
      void main(){
        vec2 d = vUv - 0.5; float r = dot(d, d);
        vec2 o = d * uAberr * (1.0 + r * 6.0);
        vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
        c *= mix(1.0, smoothstep(0.85, 0.15, r * 1.6), 0.55);                  // vignette
        c += (fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012; // grain
        c = mix(c, vec3(1.0, 0.25, 0.35), uFlash * 0.35);                       // damage flash
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  composer.addPass(lens);
  composer.addPass(new OutputPass());
  return { composer, lens: lens.uniforms };
}
