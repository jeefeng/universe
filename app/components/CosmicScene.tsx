"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

type Streak = {
  z: number;
  speed: number;
  length: number;
  width: number;
  seedX: number;
  seedY: number;
  phase: number;
  color: THREE.Color;
  intensity: number;
  main: boolean;
};

const FAR = -150;
const NEAR = 9;
const palette = [
  new THREE.Color("#dff8ff"),
  new THREE.Color("#70d9ff"),
  new THREE.Color("#72a6ff"),
  new THREE.Color("#62fff0"),
  new THREE.Color("#f3d37a"),
  new THREE.Color("#ff9b61"),
  new THREE.Color("#b8c8ff"),
];

function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function makeStreak(index: number): Streak {
  const main = index < 5;
  const side = main ? (index % 2 === 0 ? -1 : 1) : 0;

  return {
    z: main ? FAR + index * 21 : randomBetween(FAR, NEAR),
    speed: main ? randomBetween(17, 23) : randomBetween(9, 34),
    length: main ? randomBetween(34, 58) : randomBetween(4, 25),
    width: main ? randomBetween(0.17, 0.27) : randomBetween(0.015, 0.075),
    seedX: main ? -0.7 + side * randomBetween(0.12, 0.5) : randomBetween(-1.35, 1.35),
    seedY: main ? -0.55 + side * randomBetween(-0.15, 0.18) : randomBetween(-1.05, 1.05),
    phase: Math.random() * Math.PI * 2,
    color: main ? new THREE.Color("#f4fbff") : palette[Math.floor(Math.random() * palette.length)].clone(),
    intensity: main ? 1.7 : randomBetween(0.35, 1.05),
    main,
  };
}

function positionAt(streak: Streak, z: number, time: number) {
  const progress = THREE.MathUtils.clamp((z - FAR) / (NEAR - FAR), 0, 1);
  const curve = progress * progress;
  const spread = 0.35 + curve * 8.5;
  const axisX = 5.8 - progress * 9.3 - curve * 3.2;
  const axisY = 3.15 - progress * 4.1 - curve * 2.4;
  const wave = Math.sin(progress * 4.2 + streak.phase + time * 0.08) * curve;

  return new THREE.Vector3(
    axisX + streak.seedX * spread + wave * 0.42,
    axisY + streak.seedY * spread * 0.68 + Math.cos(streak.phase + progress * 3.1) * curve * 0.3,
    z,
  );
}

function createStreakMesh(streaks: Streak[]) {
  const positions = new Float32Array(streaks.length * 4 * 3);
  const colors = new Float32Array(streaks.length * 4 * 3);
  const uvs = new Float32Array(streaks.length * 4 * 2);
  const intensities = new Float32Array(streaks.length * 4);
  const indices: number[] = [];

  streaks.forEach((streak, index) => {
    for (let vertex = 0; vertex < 4; vertex += 1) {
      const colorIndex = (index * 4 + vertex) * 3;
      colors[colorIndex] = streak.color.r;
      colors[colorIndex + 1] = streak.color.g;
      colors[colorIndex + 2] = streak.color.b;
      intensities[index * 4 + vertex] = streak.intensity;
    }

    const uvIndex = index * 8;
    uvs.set([0, 0, 1, 0, 1, 1, 0, 1], uvIndex);
    const base = index * 4;
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute("aIntensity", new THREE.BufferAttribute(intensities, 1));
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    side: THREE.DoubleSide,
    uniforms: { uOpacity: { value: 1 } },
    vertexShader: `
      attribute float aIntensity;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vIntensity;
      void main() {
        vUv = uv;
        vColor = color;
        vIntensity = aIntensity;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vIntensity;
      void main() {
        float crossFade = pow(sin(vUv.x * 3.14159265), 0.55);
        float tail = smoothstep(0.0, 0.82, vUv.y);
        float head = 1.0 - smoothstep(0.83, 1.0, vUv.y);
        float alpha = crossFade * tail * head * uOpacity;
        gl_FragColor = vec4(vColor * vIntensity, alpha * min(vIntensity, 1.0));
      }
    `,
  });

  return new THREE.Mesh(geometry, material);
}

function createStarField(count: number) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  for (let i = 0; i < count; i += 1) {
    const z = randomBetween(FAR, 4);
    const progress = (z - FAR) / (4 - FAR);
    const radius = randomBetween(4, 30) * (0.2 + progress * 0.8);
    const angle = Math.random() * Math.PI * 2;
    positions[i * 3] = 4.8 - progress * 8 + Math.cos(angle) * radius;
    positions[i * 3 + 1] = 2.7 - progress * 4 + Math.sin(angle) * radius * 0.62;
    positions[i * 3 + 2] = z;

    const luminance = randomBetween(0.3, 1);
    colors[i * 3] = luminance * randomBetween(0.72, 0.95);
    colors[i * 3 + 1] = luminance * randomBetween(0.82, 1);
    colors[i * 3 + 2] = luminance;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 0.065,
    transparent: true,
    opacity: 0.72,
    vertexColors: true,
    sizeAttenuation: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  return new THREE.Points(geometry, material);
}

export default function CosmicScene() {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#02060b");
    scene.fog = new THREE.FogExp2("#07111b", 0.0085);

    const camera = new THREE.PerspectiveCamera(63, 1, 0.1, 260);
    camera.position.set(0, 0, 12);

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, window.innerWidth < 700 ? 1.25 : 1.75));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    mount.appendChild(renderer.domElement);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 1.35, 0.62, 0.04);
    composer.addPass(bloom);

    const streakCount = window.innerWidth < 700 ? 92 : 190;
    const streaks = Array.from({ length: streakCount }, (_, index) => makeStreak(index));
    const streakMesh = createStreakMesh(streaks);
    scene.add(streakMesh);

    const starField = createStarField(window.innerWidth < 700 ? 540 : 1250);
    scene.add(starField);

    const haloMaterial = new THREE.SpriteMaterial({
      map: (() => {
        const canvas = document.createElement("canvas");
        canvas.width = 128;
        canvas.height = 128;
        const context = canvas.getContext("2d")!;
        const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
        gradient.addColorStop(0, "rgba(255,255,255,1)");
        gradient.addColorStop(0.08, "rgba(198,233,255,.85)");
        gradient.addColorStop(0.28, "rgba(92,156,255,.19)");
        gradient.addColorStop(1, "rgba(0,0,0,0)");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 128, 128);
        return new THREE.CanvasTexture(canvas);
      })(),
      color: "#dff5ff",
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMaterial);
    halo.position.set(5.65, 3.05, -137);
    halo.scale.set(7, 7, 1);
    scene.add(halo);

    const pointer = new THREE.Vector2();
    const pointerTarget = new THREE.Vector2();
    let targetSpeed = reduceMotion ? 0.18 : 1;
    let currentSpeed = targetSpeed;
    let warpTimeout = 0;
    let lastTime = performance.now();
    let animationFrame = 0;
    let disposed = false;

    const speedReadout = document.querySelector<HTMLElement>("[data-speed-readout]");
    const launchButton = document.querySelector<HTMLButtonElement>("[data-warp-trigger]");

    const updateGeometry = (time: number, delta: number) => {
      const positionAttribute = streakMesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      const array = positionAttribute.array as Float32Array;

      streaks.forEach((streak, index) => {
        streak.z += streak.speed * currentSpeed * delta;
        if (streak.z > NEAR + streak.length) {
          streak.z = FAR - Math.random() * 36;
          if (!streak.main) {
            streak.speed = randomBetween(9, 34);
            streak.length = randomBetween(4, 25);
          }
        }

        const headZ = Math.min(streak.z, NEAR);
        const tailZ = Math.max(streak.z - streak.length, FAR - 40);
        const head = positionAt(streak, headZ, time);
        const tail = positionAt(streak, tailZ, time);
        const dx = head.x - tail.x;
        const dy = head.y - tail.y;
        const inverseLength = 1 / Math.max(Math.hypot(dx, dy), 0.001);
        const nx = -dy * inverseLength;
        const ny = dx * inverseLength;
        const progress = THREE.MathUtils.clamp((headZ - FAR) / (NEAR - FAR), 0, 1);
        const width = streak.width * (1 + progress * progress * 7);
        const base = index * 12;

        array.set([tail.x - nx * width, tail.y - ny * width, tail.z], base);
        array.set([tail.x + nx * width, tail.y + ny * width, tail.z], base + 3);
        array.set([head.x + nx * width, head.y + ny * width, head.z], base + 6);
        array.set([head.x - nx * width, head.y - ny * width, head.z], base + 9);
      });

      positionAttribute.needsUpdate = true;
    };

    const animate = (now: number) => {
      if (disposed) return;
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const time = now / 1000;

      currentSpeed = THREE.MathUtils.lerp(currentSpeed, targetSpeed, 0.045);
      pointer.lerp(pointerTarget, 0.035);
      camera.position.x = pointer.x * 0.42 + Math.sin(time * 0.18) * 0.08;
      camera.position.y = pointer.y * 0.28 + Math.cos(time * 0.14) * 0.06;
      camera.rotation.z = pointer.x * -0.007;

      updateGeometry(time, delta);
      starField.position.z += delta * currentSpeed * 3.8;
      if (starField.position.z > 24) starField.position.z = 0;
      halo.material.opacity = 0.74 + Math.sin(time * 1.7) * 0.15;
      bloom.strength = 1.25 + currentSpeed * 0.18;

      if (speedReadout) speedReadout.textContent = `${currentSpeed.toFixed(1).padStart(4, "0")} C`;
      composer.render();
      animationFrame = requestAnimationFrame(animate);
    };

    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, width < 700 ? 1.25 : 1.75));
      renderer.setSize(width, height);
      composer.setSize(width, height);
    };

    const onPointerMove = (event: PointerEvent) => {
      pointerTarget.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointerTarget.y = -(event.clientY / window.innerHeight - 0.5) * 2;
    };

    const onWheel = (event: WheelEvent) => {
      if (reduceMotion) return;
      targetSpeed = THREE.MathUtils.clamp(targetSpeed + Math.abs(event.deltaY) * 0.005, 1, 5.4);
      window.clearTimeout(warpTimeout);
      warpTimeout = window.setTimeout(() => {
        targetSpeed = 1;
      }, 680);
    };

    const launchWarp = () => {
      if (reduceMotion) return;
      targetSpeed = 6.8;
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
      streakMesh.geometry.dispose();
      (streakMesh.material as THREE.Material).dispose();
      starField.geometry.dispose();
      (starField.material as THREE.Material).dispose();
      haloMaterial.map?.dispose();
      haloMaterial.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div className="cosmic-canvas" ref={mountRef} aria-hidden="true" />;
}
