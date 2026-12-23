import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * Combined lightweight cinematic post-processing shader:
 * vignette, subtle film grain, boost chromatic aberration, and speed-based radial blur.
 */
const CombinedFinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uSpeedBlur: { value: 0 },
    uChromatic: { value: 0 },
    uVignette: { value: 0.28 },
    uGrain: { value: 0.022 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uSpeedBlur;
    uniform float uChromatic;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 center = vec2(0.5, 0.5);
      vec2 dir = vUv - center;
      float dist = length(dir);

      // Subtle 3-tap radial speed blur concentrated near screen edges
      vec3 col = vec3(0.0);
      float blurAmt = uSpeedBlur * dist * 0.012;
      if (blurAmt > 0.0002) {
        vec2 stepUv = dir * blurAmt;
        col += texture2D(tDiffuse, vUv).rgb * 0.5;
        col += texture2D(tDiffuse, clamp(vUv - stepUv, 0.0, 1.0)).rgb * 0.25;
        col += texture2D(tDiffuse, clamp(vUv - stepUv * 2.0, 0.0, 1.0)).rgb * 0.25;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Slight chromatic aberration on boost/high speed
      if (uChromatic > 0.0001) {
        float ca = uChromatic * dist * 0.006;
        col.r = texture2D(tDiffuse, clamp(vUv + dir * ca, 0.0, 1.0)).r;
        col.b = texture2D(tDiffuse, clamp(vUv - dir * ca, 0.0, 1.0)).b;
      }

      // Mild vignette
      float vig = 1.0 - smoothstep(0.42, 1.05, dist) * uVignette;
      col *= vig;

      // Subtle film grain
      float n = (rand(vUv * 420.0 + fract(uTime)) - 0.5) * uGrain;
      col += n;

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export class PostProcessor {
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly finishPass: ShaderPass;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(2, Math.floor(width / 4)), Math.max(2, Math.floor(height / 4))),
      0.18,
      0.42,
      0.9
    );
    this.composer.addPass(this.bloomPass);

    this.finishPass = new ShaderPass(CombinedFinishShader);
    this.composer.addPass(this.finishPass);
  }

  setBloom(strength: number, threshold: number): void {
    this.bloomPass.strength = strength;
    this.bloomPass.threshold = threshold;
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(Math.max(2, Math.floor(width / 4)), Math.max(2, Math.floor(height / 4)));
  }

  render(time: number, speedNorm: number, isBoosting: boolean): void {
    const u = this.finishPass.uniforms;
    u.uTime.value = time;
    u.uSpeedBlur.value = Math.max(0, (speedNorm - 0.55) / 0.45) * (isBoosting ? 1.0 : 0.65);
    u.uChromatic.value = isBoosting ? 0.9 : Math.max(0, (speedNorm - 0.85) * 1.4);
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
