// Post-processing: sun shafts, filmic grade, vignette, grain, FXAA (MSAA and SSAO cost too much over dense grass).
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FXAAPass } from "three/addons/postprocessing/FXAAPass.js";

const quad = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  // Light shafts: radial blur of bright sky pixels toward the sun (linear HDR).
  const shafts = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uOn: { value: 0 }, uTint: { value: new THREE.Color(1, 0.9, 0.75) } },
    vertexShader: quad,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uOn; uniform vec3 uTint; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        if (uOn > 0.001) {
          vec2 d = (vUv - uSun) / 48.0;
          vec2 p = vUv - d * fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453);
          float w = 1.0, acc = 0.0;
          for (int i = 0; i < 48; i++) {
            p -= d;
            vec3 s = texture2D(tDiffuse, clamp(p, 0.001, 0.999)).rgb;
            acc += smoothstep(2.2, 5.0, dot(s, vec3(0.3, 0.5, 0.2))) * w;
            w *= 0.965;
          }
          c += uTint * acc / 48.0 * uOn * 1.6;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  composer.addPass(shafts);
  composer.addPass(new OutputPass());
  // Grade in display space: S-curve, saturation, warm highlights / cool shadows, vignette, grain.
  const lens = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
    vertexShader: quad,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
      void main(){
        vec2 d = vUv - 0.5; float r = dot(d, d);
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 1.06);                                                    // saturation
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);                                    // contrast
        c *= mix(vec3(0.97, 0.99, 1.04), vec3(1.03, 1.0, 0.95), smoothstep(0.2, 0.8, l)); // split tone
        c *= mix(1.0, smoothstep(0.85, 0.15, r * 1.6), 0.45);                        // vignette
        c += (fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.01; // grain
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }`,
  });
  composer.addPass(lens);
  composer.addPass(new FXAAPass());
  return { composer, lens: lens.uniforms, shafts: shafts.uniforms };
}
