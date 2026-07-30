"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

type RibbonSpec = {
  curve: THREE.CatmullRomCurve3;
  color: THREE.Color;
  width: number;
  intensity: number;
  phase: number;
  flow: number;
  flowSpeed: number;
  main: boolean;
};

type LightParticle = {
  pathIndex: number;
  progress: number;
  speed: number;
  offset: number;
  phase: number;
  brightness: number;
  color: THREE.Color;
};

const palette = ["#dff8ff", "#6ddcff", "#6e9dff", "#65f5e6", "#f0d27b", "#ff9e68", "#b9c7ff"];

function mulberry32(seed: number) {
  return () => {
    let value = (seed += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function between(random: () => number, min: number, max: number) {
  return min + random() * (max - min);
}

function makeRibbonSpecs(count: number) {
  const random = mulberry32(0x93ad451);
  const specs: RibbonSpec[] = [];
  const mainStarts = [
    new THREE.Vector3(-18, -6.2, 8.6),
    new THREE.Vector3(-2.4, -11.5, 8.3),
    new THREE.Vector3(-14.5, -7.15, 7.8),
    new THREE.Vector3(-1.25, -10.2, 7.7),
  ];

  for (let index = 0; index < count; index += 1) {
    const main = index < mainStarts.length;
    const near = main
      ? mainStarts[index].clone()
      : new THREE.Vector3(
          between(random, -20, random() > 0.76 ? 7 : 1.5),
          between(random, -10.5, random() > 0.82 ? 4.5 : 1.2),
          between(random, 5.8, 9.2),
        );
    const lane = main ? (index % 2 === 0 ? -0.45 : 0.42) : between(random, -1, 1);
    const farX = 5.6 + lane * (main ? 0.17 : 0.42);
    const farY = 3.05 + lane * (main ? 0.11 : 0.28);
    const end = new THREE.Vector3(farX, farY, between(random, -146, -136));

    const points = [
      near,
      new THREE.Vector3(near.x * 0.68 - 0.7, near.y * 0.72 - 0.1, -19),
      new THREE.Vector3(near.x * 0.27 + lane * 0.6, near.y * 0.3 + lane * 0.25, -57),
      new THREE.Vector3(3.4 + lane * 0.55, 1.7 + lane * 0.3, -101),
      end,
    ];

    specs.push({
      curve: new THREE.CatmullRomCurve3(points, false, "centripetal", 0.5),
      color: new THREE.Color(main ? "#f4fbff" : palette[Math.floor(random() * palette.length)]),
      width: main ? (index < 2 ? between(random, 0.25, 0.34) : between(random, 0.08, 0.13)) : between(random, 0.012, 0.052),
      intensity: main ? (index < 2 ? 1.82 : 1.18) : between(random, 0.34, 0.88),
      phase: random() * Math.PI * 2,
      flow: main ? 0.025 : between(random, 0.035, 0.105),
      flowSpeed: main ? between(random, 0.48, 0.64) : between(random, 0.5, 1.1),
      main,
    });
  }

  return specs;
}

function createRibbonMesh(specs: RibbonSpec[], mobile: boolean) {
  const positions: number[] = [];
  const colors: number[] = [];
  const progresses: number[] = [];
  const acrosses: number[] = [];
  const intensities: number[] = [];
  const phases: number[] = [];
  const flows: number[] = [];
  const flowSpeeds: number[] = [];
  const indices: number[] = [];
  let vertexBase = 0;

  specs.forEach((spec) => {
    const segments = spec.main ? (mobile ? 76 : 124) : mobile ? 44 : 72;

    for (let segment = 0; segment <= segments; segment += 1) {
      const progress = segment / segments;
      const point = spec.curve.getPoint(progress);
      const tangent = spec.curve.getTangent(progress);
      const normal = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
      const width = spec.width * (1 - progress * 0.18);
      const left = point.clone().addScaledVector(normal, width);
      const right = point.clone().addScaledVector(normal, -width);

      positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
      colors.push(spec.color.r, spec.color.g, spec.color.b, spec.color.r, spec.color.g, spec.color.b);
      progresses.push(progress, progress);
      acrosses.push(0, 1);
      intensities.push(spec.intensity, spec.intensity);
      phases.push(spec.phase, spec.phase);
      flows.push(spec.flow, spec.flow);
      flowSpeeds.push(spec.flowSpeed, spec.flowSpeed);

      if (segment < segments) {
        const base = vertexBase + segment * 2;
        indices.push(base, base + 1, base + 3, base, base + 3, base + 2);
      }
    }

    vertexBase += (segments + 1) * 2;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("aProgress", new THREE.Float32BufferAttribute(progresses, 1));
  geometry.setAttribute("aAcross", new THREE.Float32BufferAttribute(acrosses, 1));
  geometry.setAttribute("aIntensity", new THREE.Float32BufferAttribute(intensities, 1));
  geometry.setAttribute("aPhase", new THREE.Float32BufferAttribute(phases, 1));
  geometry.setAttribute("aFlow", new THREE.Float32BufferAttribute(flows, 1));
  geometry.setAttribute("aFlowSpeed", new THREE.Float32BufferAttribute(flowSpeeds, 1));
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexColors: true,
    uniforms: {
      uTravel: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: `
      attribute float aProgress;
      attribute float aAcross;
      attribute float aIntensity;
      attribute float aPhase;
      attribute float aFlow;
      attribute float aFlowSpeed;
      varying float vProgress;
      varying float vAcross;
      varying float vIntensity;
      varying float vPhase;
      varying float vFlow;
      varying float vFlowSpeed;
      varying vec3 vColor;

      void main() {
        vProgress = aProgress;
        vAcross = aAcross;
        vIntensity = aIntensity;
        vPhase = aPhase;
        vFlow = aFlow;
        vFlowSpeed = aFlowSpeed;
        vColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTravel;
      uniform float uOpacity;
      varying float vProgress;
      varying float vAcross;
      varying float vIntensity;
      varying float vPhase;
      varying float vFlow;
      varying float vFlowSpeed;
      varying vec3 vColor;

      void main() {
        float core = pow(max(sin(vAcross * 3.14159265), 0.0), 0.58);
        float startFade = smoothstep(0.0, 0.025, vProgress);
        float endFade = 1.0 - smoothstep(0.965, 1.0, vProgress);
        float wave = 0.5 + 0.5 * sin((vProgress * 7.0 - uTravel * vFlowSpeed) * 6.2831853 + vPhase);
        float stableFlow = 1.0 - vFlow + wave * vFlow;
        float alpha = core * startFade * endFade * min(vIntensity, 1.0) * 0.92 * uOpacity;
        gl_FragColor = vec4(vColor * vIntensity * stableFlow, alpha);
      }
    `,
  });

  return new THREE.Mesh(geometry, material);
}

function makeLightParticles(specs: RibbonSpec[], count: number) {
  const random = mulberry32(0x41f7a12);
  const particles: LightParticle[] = [];

  for (let index = 0; index < count; index += 1) {
    const mainBias = random() < 0.38;
    const pathIndex = mainBias
      ? Math.floor(random() * Math.min(12, specs.length))
      : Math.floor(random() * specs.length);
    const spec = specs[pathIndex];

    particles.push({
      pathIndex,
      progress: random(),
      speed: between(random, 0.018, 0.055),
      offset: between(random, -0.32, 0.32),
      phase: random() * Math.PI * 2,
      brightness: spec.main ? between(random, 0.72, 1) : between(random, 0.38, 0.88),
      color: spec.color.clone(),
    });
  }

  return particles;
}

function createParticleField(particles: LightParticle[], specs: RibbonSpec[]) {
  const positions = new Float32Array(particles.length * 3);
  const colors = new Float32Array(particles.length * 3);
  const progresses = new Float32Array(particles.length);
  const brightness = new Float32Array(particles.length);

  particles.forEach((particle, index) => {
    const point = specs[particle.pathIndex].curve.getPoint(particle.progress);
    positions.set([point.x, point.y, point.z], index * 3);
    colors.set([particle.color.r, particle.color.g, particle.color.b], index * 3);
    progresses[index] = particle.progress;
    brightness[index] = particle.brightness;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aProgress", new THREE.BufferAttribute(progresses, 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("aBrightness", new THREE.BufferAttribute(brightness, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    vertexShader: `
      attribute float aProgress;
      attribute float aBrightness;
      varying float vProgress;
      varying float vBrightness;
      varying vec3 vColor;

      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        float perspectiveSize = 28.0 / max(-viewPosition.z, 2.0);
        gl_PointSize = clamp(1.0 + perspectiveSize * 2.5, 1.2, 6.5) * aBrightness;
        gl_Position = projectionMatrix * viewPosition;
        vProgress = aProgress;
        vBrightness = aBrightness;
        vColor = color;
      }
    `,
    fragmentShader: `
      varying float vProgress;
      varying float vBrightness;
      varying vec3 vColor;

      void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        float radial = 1.0 - smoothstep(0.04, 0.5, length(centered));
        float edgeFade = smoothstep(0.0, 0.055, vProgress) * (1.0 - smoothstep(0.91, 1.0, vProgress));
        gl_FragColor = vec4(vColor * (1.15 + vBrightness * 0.35), radial * edgeFade * vBrightness * 0.78);
      }
    `,
  });

  return new THREE.Points(geometry, material);
}

function createStaticStars(count: number) {
  const random = mulberry32(0x8a551c3);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  for (let index = 0; index < count; index += 1) {
    const z = between(random, -170, -8);
    positions[index * 3] = between(random, -46, 46);
    positions[index * 3 + 1] = between(random, -27, 27);
    positions[index * 3 + 2] = z;
    const value = between(random, 0.18, 0.68);
    colors[index * 3] = value * between(random, 0.74, 0.92);
    colors[index * 3 + 1] = value * between(random, 0.86, 1);
    colors[index * 3 + 2] = value;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.052,
    transparent: true,
    opacity: 0.52,
    vertexColors: true,
    sizeAttenuation: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  return new THREE.Points(geometry, material);
}

function createHaloTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.075, "rgba(210,239,255,.88)");
  gradient.addColorStop(0.3, "rgba(96,161,255,.18)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export default function CosmicScene() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const mobile = window.innerWidth < 700;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#02060b");
    scene.fog = new THREE.FogExp2("#07111b", 0.0068);

    const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 260);
    camera.position.set(0, 0, 12);

    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    mount.appendChild(renderer.domElement);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.08, 0.72, 0.08);
    composer.addPass(bloom);

    const ribbonSpecs = makeRibbonSpecs(mobile ? 48 : 88);
    const ribbonMesh = createRibbonMesh(ribbonSpecs, mobile);
    scene.add(ribbonMesh);

    const particles = makeLightParticles(ribbonSpecs, mobile ? 100 : 260);
    const particleField = createParticleField(particles, ribbonSpecs);
    scene.add(particleField);

    const staticStars = createStaticStars(mobile ? 520 : 1200);
    scene.add(staticStars);

    const haloTexture = createHaloTexture();
    const haloMaterial = new THREE.SpriteMaterial({
      map: haloTexture,
      color: "#e0f5ff",
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMaterial);
    halo.position.set(5.6, 3.05, -138);
    halo.scale.set(6.4, 6.4, 1);
    scene.add(halo);

    const pointer = new THREE.Vector2();
    const pointerTarget = new THREE.Vector2();
    let targetSpeed = reduceMotion ? 0.12 : 1;
    let currentSpeed = targetSpeed;
    let travel = 0;
    let warpTimeout = 0;
    let lastTime = performance.now();
    let animationFrame = 0;
    let disposed = false;

    const speedReadout = document.querySelector<HTMLElement>("[data-speed-readout]");
    const launchButton = document.querySelector<HTMLButtonElement>("[data-warp-trigger]");
    const ribbonMaterial = ribbonMesh.material as THREE.ShaderMaterial;

    const updateParticles = (delta: number, time: number) => {
      const positionAttribute = particleField.geometry.getAttribute("position") as THREE.BufferAttribute;
      const progressAttribute = particleField.geometry.getAttribute("aProgress") as THREE.BufferAttribute;
      const positions = positionAttribute.array as Float32Array;
      const progresses = progressAttribute.array as Float32Array;

      particles.forEach((particle, index) => {
        particle.progress += particle.speed * currentSpeed * delta;
        if (particle.progress >= 1) particle.progress -= 1;

        const spec = ribbonSpecs[particle.pathIndex];
        const point = spec.curve.getPoint(particle.progress);
        const tangent = spec.curve.getTangent(particle.progress);
        const normal = new THREE.Vector3(-tangent.y, tangent.x, 0).normalize();
        const drift = particle.offset * (1 - particle.progress * 0.88);
        const float = Math.sin(time * 0.6 + particle.phase) * 0.025 * (1 - particle.progress);
        point.addScaledVector(normal, drift + float);

        positions.set([point.x, point.y, point.z], index * 3);
        progresses[index] = particle.progress;
      });

      positionAttribute.needsUpdate = true;
      progressAttribute.needsUpdate = true;
    };

    const animate = (now: number) => {
      if (disposed) return;
      const delta = Math.min((now - lastTime) / 1000, 0.04);
      lastTime = now;
      const time = now / 1000;

      currentSpeed = THREE.MathUtils.lerp(currentSpeed, targetSpeed, 0.035);
      travel += delta * currentSpeed;
      pointer.lerp(pointerTarget, 0.03);

      camera.position.x = pointer.x * 0.34 + Math.sin(time * 0.13) * 0.035;
      camera.position.y = pointer.y * 0.22 + Math.cos(time * 0.11) * 0.025;
      camera.rotation.z = pointer.x * -0.005;
      const nextFov = 62 + Math.min(currentSpeed - 1, 5) * 0.42;
      if (Math.abs(camera.fov - nextFov) > 0.01) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, nextFov, 0.035);
        camera.updateProjectionMatrix();
      }

      ribbonMaterial.uniforms.uTravel.value = travel;
      updateParticles(delta, time);

      if (speedReadout) speedReadout.textContent = `${currentSpeed.toFixed(1).padStart(4, "0")} C`;
      composer.render();
      animationFrame = requestAnimationFrame(animate);
    };

    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, width < 700 ? 1.2 : 1.6));
      renderer.setSize(width, height);
      composer.setSize(width, height);
    };

    const onPointerMove = (event: PointerEvent) => {
      pointerTarget.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointerTarget.y = -(event.clientY / window.innerHeight - 0.5) * 2;
    };

    const onWheel = (event: WheelEvent) => {
      if (reduceMotion) return;
      targetSpeed = THREE.MathUtils.clamp(targetSpeed + Math.abs(event.deltaY) * 0.004, 1, 5.2);
      window.clearTimeout(warpTimeout);
      warpTimeout = window.setTimeout(() => {
        targetSpeed = 1;
      }, 720);
    };

    const launchWarp = () => {
      if (reduceMotion) return;
      targetSpeed = 6.2;
      launchButton?.classList.add("is-active");
      window.clearTimeout(warpTimeout);
      warpTimeout = window.setTimeout(() => {
        targetSpeed = 1;
        launchButton?.classList.remove("is-active");
      }, 1850);
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    launchButton?.addEventListener("click", launchWarp);
    resize();
    animationFrame = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(animationFrame);
      window.clearTimeout(warpTimeout);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("wheel", onWheel);
      launchButton?.removeEventListener("click", launchWarp);
      ribbonMesh.geometry.dispose();
      ribbonMaterial.dispose();
      particleField.geometry.dispose();
      (particleField.material as THREE.Material).dispose();
      staticStars.geometry.dispose();
      (staticStars.material as THREE.Material).dispose();
      haloTexture.dispose();
      haloMaterial.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div className="cosmic-canvas" ref={mountRef} aria-hidden="true" />;
}
