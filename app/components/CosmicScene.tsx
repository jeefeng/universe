"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { AfterimagePass } from "three/examples/jsm/postprocessing/AfterimagePass.js";

type FilamentSpec = {
  laneX: number;
  laneY: number;
  offsetX: number;
  offsetY: number;
  nearSpread: number;
  waveAmplitude: number;
  waveFrequency: number;
  width: number;
  color: THREE.Color;
  intensity: number;
  spectral: number;
  segmented: number;
  phase: number;
  flowSpeed: number;
};

type GuideParticle = {
  base: number;
  speed: number;
  laneX: number;
  laneY: number;
  offsetX: number;
  offsetY: number;
  phase: number;
  brightness: number;
  color: THREE.Color;
};

type DustParticle = {
  distance: number;
  offsetX: number;
  offsetY: number;
};

type AsteroidState = {
  distance: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  stretchX: number;
  stretchY: number;
  stretchZ: number;
  shade: number;
};

const PATH_SPACING = 72;
const START_DISTANCE = 40;
const FOLLOW_OFFSET = 9;
const LOOK_AHEAD = 38;
const VISIBLE_AHEAD = 560;
// 常规巡航速度：调大更快，调小更慢（建议范围 35–90）。
const NORMAL_CRUISE_SPEED = 75;
// 双光束及周围彩色光纤的整体宽度倍率。
const BEAM_WIDTH_SCALE = 1.28;
// 每束光内部彩色光纤相对主光束的横向包络倍率。
const BEAM_BUNDLE_SCALE = 2.28;
const WARP_BOOST_DURATION_MS = 3600;
const ASTEROID_DESKTOP_COUNT = 18;
const ASTEROID_MOBILE_COUNT = 10;
const ASTEROID_NEAR_SCALE_BOOST = 0.68;
const LANE_FAR_CONVERGENCE_POWER = 0.72;
const LANE_LONGITUDINAL_STAGGER = 7;
const LANE_VERTICAL_CURVE_STAGGER = 0.58;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const lightPalette = [
  "#f2fbff",
  "#86e7ff",
  "#78a8ff",
  "#72f2df",
  "#f0d686",
  "#ffa671",
  "#bdcaff",
];
const BEAM_LANES = [
  { x: -5.34, y: 0 },
  { x: -1.34, y: 0 },
] as const;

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

function damp(current: number, target: number, lambda: number, delta: number) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * delta));
}

function smoothstep(value: number) {
  const clamped = THREE.MathUtils.clamp(value, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

class DynamicFlightPath {
  private readonly points: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
  private readonly initialHeading = new THREE.Vector3(
    0.035,
    0.018,
    -1,
  ).normalize();
  private readonly heading = this.initialHeading.clone();
  private readonly phaseA: number;
  private readonly phaseB: number;
  private readonly phaseC: number;
  private readonly scratchBefore = new THREE.Vector3();
  private readonly scratchAfter = new THREE.Vector3();

  constructor(seed: number) {
    const random = mulberry32(seed);
    this.phaseA = random() * Math.PI * 2;
    this.phaseB = random() * Math.PI * 2;
    this.phaseC = random() * Math.PI * 2;
    this.ensureDistance(1300);
  }

  ensureDistance(distance: number) {
    const requiredPoints = Math.floor(Math.max(distance, 0) / PATH_SPACING) + 5;

    while (this.points.length < requiredPoints) {
      const index = this.points.length;
      const desiredX =
        Math.sin(index * 0.39 + this.phaseA) * 0.13 +
        Math.sin(index * 0.16 + this.phaseB) * 0.045;
      const desiredY =
        Math.sin(index * 0.31 + this.phaseB) * 0.065 +
        Math.cos(index * 0.13 + this.phaseC) * 0.025;
      const desired = new THREE.Vector3(desiredX, desiredY, -1).normalize();
      this.heading.lerp(desired, 0.24).normalize();

      const previous = this.points[this.points.length - 1];
      this.points.push(
        previous.clone().addScaledVector(this.heading, PATH_SPACING),
      );
    }
  }

  sample(distance: number, output: THREE.Vector3) {
    if (distance < 0) {
      return output.copy(this.initialHeading).multiplyScalar(distance);
    }
    const safeDistance = Math.max(distance, 0);
    this.ensureDistance(safeDistance + PATH_SPACING * 3);
    const scaled = safeDistance / PATH_SPACING;
    const index = Math.floor(scaled);
    const t = scaled - index;
    const t2 = t * t;
    const t3 = t2 * t;
    const p0 = this.points[Math.max(index - 1, 0)];
    const p1 = this.points[index];
    const p2 = this.points[index + 1];
    const p3 = this.points[index + 2];

    output.set(
      0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
      0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
    );
    return output;
  }

  frame(
    distance: number,
    tangent: THREE.Vector3,
    right: THREE.Vector3,
    up: THREE.Vector3,
  ) {
    this.sample(Math.max(distance - 0.45, 0), this.scratchBefore);
    this.sample(distance + 0.45, this.scratchAfter);
    tangent.subVectors(this.scratchAfter, this.scratchBefore).normalize();
    right.crossVectors(tangent, WORLD_UP);
    if (right.lengthSq() < 0.0001) right.set(1, 0, 0);
    right.normalize();
    up.crossVectors(right, tangent).normalize();
  }
}

function makeFilaments(count: number, seed: number) {
  const random = mulberry32(seed ^ 0x83a1d53);
  const filaments: FilamentSpec[] = [];

  BEAM_LANES.forEach((lane, laneIndex) => {
    filaments.push({
      laneX: lane.x,
      laneY: lane.y,
      offsetX: lane.x,
      offsetY: lane.y,
      nearSpread: 0,
      waveAmplitude: 0,
      waveFrequency: 0,
      width: 0.24,
      color: new THREE.Color("#c9eaff"),
      intensity: 0.13,
      spectral: 0,
      segmented: 0,
      phase: laneIndex * Math.PI,
      flowSpeed: 0.52,
    });
    filaments.push({
      laneX: lane.x,
      laneY: lane.y,
      offsetX: lane.x,
      offsetY: lane.y,
      nearSpread: 0,
      waveAmplitude: 0,
      waveFrequency: 0,
      width: 0.082,
      color: new THREE.Color("#fbfdff"),
      intensity: 1.34,
      spectral: 0,
      segmented: 0,
      phase: laneIndex * Math.PI,
      flowSpeed: 0.68,
    });

    const companionOffsets = [
      [-0.19, 0.08],
      [0.17, -0.07],
      [-0.08, -0.15],
      [0.11, 0.16],
    ];
    companionOffsets.forEach(([offsetX, offsetY], companionIndex) => {
      filaments.push({
        laneX: lane.x,
        laneY: lane.y,
        offsetX: lane.x + offsetX,
        offsetY: lane.y + offsetY,
        nearSpread: between(random, 0.12, 0.32),
        waveAmplitude: 0.012 + companionIndex * 0.004,
        waveFrequency: between(random, 0.009, 0.016),
        width: between(random, 0.014, 0.03),
        color: new THREE.Color(
          companionIndex % 2 === 0 ? "#ecf9ff" : "#9bdcff",
        ),
        intensity: between(random, 0.48, 0.76),
        spectral: between(random, 0.12, 0.28),
        segmented: 1,
        phase: random() * Math.PI * 2,
        flowSpeed: between(random, 0.48, 0.76),
      });
    });
  });

  while (filaments.length < count) {
    const laneIndex = filaments.length % 2;
    const lane = BEAM_LANES[laneIndex];
    const angle = random() * Math.PI * 2;
    const radialDistance = between(random, 0.18, 0.58);
    const relativeX = Math.cos(angle) * radialDistance;
    const relativeY = Math.sin(angle) * radialDistance;
    const pointsInward = laneIndex === 0 ? relativeX > 0 : relativeX < 0;
    filaments.push({
      laneX: lane.x,
      laneY: lane.y,
      offsetX: lane.x + relativeX,
      offsetY: lane.y + relativeY,
      nearSpread: pointsInward
        ? between(random, 0.28, 0.72)
        : between(random, 0.78, 2.15),
      waveAmplitude: between(random, 0.008, 0.028),
      waveFrequency: between(random, 0.008, 0.018),
      width: between(random, 0.009, 0.023),
      color: new THREE.Color("#d9efff"),
      intensity: between(random, 0.38, 0.68),
      spectral: between(random, 0.72, 1),
      segmented: 1,
      phase: random() * Math.PI * 2,
      flowSpeed: between(random, 0.4, 0.78),
    });
  }

  return filaments;
}

function createRibbonField(filaments: FilamentSpec[], samples: number) {
  const vertexCount = filaments.length * samples * 2;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const progresses = new Float32Array(vertexCount);
  const acrosses = new Float32Array(vertexCount);
  const intensities = new Float32Array(vertexCount);
  const phases = new Float32Array(vertexCount);
  const flowSpeeds = new Float32Array(vertexCount);
  const spectrals = new Float32Array(vertexCount);
  const segmenteds = new Float32Array(vertexCount);
  const indices: number[] = [];

  filaments.forEach((filament, filamentIndex) => {
    for (let sample = 0; sample < samples; sample += 1) {
      const progress = sample / (samples - 1);
      const left = (filamentIndex * samples + sample) * 2;
      const right = left + 1;
      progresses[left] = progress;
      progresses[right] = progress;
      acrosses[left] = 0;
      acrosses[right] = 1;
      intensities[left] = filament.intensity;
      intensities[right] = filament.intensity;
      phases[left] = filament.phase;
      phases[right] = filament.phase;
      flowSpeeds[left] = filament.flowSpeed;
      flowSpeeds[right] = filament.flowSpeed;
      spectrals[left] = filament.spectral;
      spectrals[right] = filament.spectral;
      segmenteds[left] = filament.segmented;
      segmenteds[right] = filament.segmented;

      colors.set(
        [filament.color.r, filament.color.g, filament.color.b],
        left * 3,
      );
      colors.set(
        [filament.color.r, filament.color.g, filament.color.b],
        right * 3,
      );

      if (sample < samples - 1) {
        indices.push(left, right, right + 2, left, right + 2, left + 2);
      }
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aProgress", new THREE.BufferAttribute(progresses, 1));
  geometry.setAttribute("aAcross", new THREE.BufferAttribute(acrosses, 1));
  geometry.setAttribute(
    "aIntensity",
    new THREE.BufferAttribute(intensities, 1),
  );
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aFlowSpeed", new THREE.BufferAttribute(flowSpeeds, 1));
  geometry.setAttribute("aSpectral", new THREE.BufferAttribute(spectrals, 1));
  geometry.setAttribute("aSegmented", new THREE.BufferAttribute(segmenteds, 1));
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexColors: true,
    uniforms: {
      uTravel: { value: 0 },
      uOpacity: { value: 0 },
      uWarp: { value: 0 },
    },
    vertexShader: `
      attribute float aProgress;
      attribute float aAcross;
      attribute float aIntensity;
      attribute float aPhase;
      attribute float aFlowSpeed;
      attribute float aSpectral;
      attribute float aSegmented;
      varying float vProgress;
      varying float vAcross;
      varying float vIntensity;
      varying float vPhase;
      varying float vFlowSpeed;
      varying float vSpectral;
      varying float vSegmented;
      varying vec3 vColor;

      void main() {
        vProgress = aProgress;
        vAcross = aAcross;
        vIntensity = aIntensity;
        vPhase = aPhase;
        vFlowSpeed = aFlowSpeed;
        vSpectral = aSpectral;
        vSegmented = aSegmented;
        vColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTravel;
      uniform float uOpacity;
      uniform float uWarp;
      varying float vProgress;
      varying float vAcross;
      varying float vIntensity;
      varying float vPhase;
      varying float vFlowSpeed;
      varying float vSpectral;
      varying float vSegmented;
      varying vec3 vColor;

      vec3 dispersedSunlight(float wavelength) {
        float red = smoothstep(0.46, 0.68, wavelength) + 0.38 * (1.0 - smoothstep(0.02, 0.16, wavelength));
        float green = smoothstep(0.1, 0.34, wavelength) * (1.0 - smoothstep(0.66, 0.88, wavelength));
        float blue = 1.0 - smoothstep(0.4, 0.66, wavelength);
        return pow(clamp(vec3(red, green, blue), 0.0, 1.0), vec3(0.82));
      }

      void main() {
        float core = pow(max(sin(vAcross * 3.14159265), 0.0), 0.55);
        float startFade = smoothstep(0.0, 0.005, vProgress);
        float endFade = 1.0 - smoothstep(0.91, 1.0, vProgress);
        float wave = 0.5 + 0.5 * sin((vProgress * 8.0 - uTravel * vFlowSpeed) * 6.2831853 + vPhase);
        float stableFlow = 0.955 + wave * 0.045;
        float nearField = 1.0 - smoothstep(0.28, 0.62, vProgress);
        float forwardCoordinate =
          vProgress * 11.0 -
          uTravel * vFlowSpeed * (0.72 + uWarp * 0.2) +
          vPhase / 6.2831853;
        float forwardWave = 0.5 + 0.5 * sin(forwardCoordinate * 6.2831853);
        float forwardPulse = pow(forwardWave, 11.0) * nearField;
        float dashCoordinate = vProgress * 18.0 + vProgress * vProgress * 34.0 - uTravel * vFlowSpeed * 0.024 + vPhase / 6.2831853;
        float dashPosition = fract(dashCoordinate);
        float softSegment = smoothstep(0.025, 0.11, dashPosition) * (1.0 - smoothstep(0.42 + uWarp * 0.08, 0.56 + uWarp * 0.1, dashPosition));
        float distanceVisibility = 1.0 - smoothstep(0.48, 0.9, vProgress);
        float segmentMask = mix(1.0, softSegment * distanceVisibility, vSegmented);
        float motionAlpha = 1.0 + forwardPulse * (0.1 + uWarp * 0.08);
        float alpha = core * startFade * endFade * segmentMask * min(vIntensity, 1.0) * 0.9 * uOpacity * motionAlpha;
        float wavelength = fract(vProgress * 0.82 + (vAcross - 0.5) * 0.16 + vPhase / 6.2831853);
        vec3 spectrum = dispersedSunlight(wavelength);
        vec3 dispersed = mix(spectrum, vec3(1.0), 0.14);
        vec3 lightColor = mix(vColor, dispersed, vSpectral * 0.82);
        float forwardEnergy = 1.0 + forwardPulse * (0.24 + uWarp * 0.2);
        float speedEnergy = 1.0 + uWarp * vSpectral * 0.22;
        gl_FragColor = vec4(lightColor * vIntensity * stableFlow * forwardEnergy * speedEnergy, alpha * (1.0 - vSpectral * 0.12));
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
}

function updateRibbonField(
  mesh: THREE.Mesh,
  filaments: FilamentSpec[],
  samples: number,
  path: DynamicFlightPath,
  currentDistance: number,
  visibleAhead: number,
) {
  const attribute = mesh.geometry.getAttribute(
    "position",
  ) as THREE.BufferAttribute;
  const positions = attribute.array as Float32Array;
  // Keep a long hidden section behind the camera. This remains behind the near
  // plane even while warp moves the camera forward and widens its field of view.
  const tailOverlap = 112;
  const startDistance = currentDistance - tailOverlap;
  const span = visibleAhead + tailOverlap;
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const center = new THREE.Vector3();
  const widthVector = new THREE.Vector3();

  filaments.forEach((filament, filamentIndex) => {
    for (let sample = 0; sample < samples; sample += 1) {
      const progress = sample / (samples - 1);
      const distance = startDistance + progress * span;
      const laneDirection = Math.sign(filament.laneX);
      const staggerEnvelope = Math.sin(progress * Math.PI);
      const pathDistance =
        distance + laneDirection * staggerEnvelope * LANE_LONGITUDINAL_STAGGER;
      path.sample(pathDistance, point);
      path.frame(pathDistance, tangent, right, up);
      const proximity = Math.pow(1 - progress, 1.65);
      const fanScale = 1 + proximity * filament.nearSpread;
      const farConvergence = Math.pow(
        Math.max(1 - progress, 0),
        LANE_FAR_CONVERGENCE_POWER,
      );
      const projectedLaneX = filament.laneX * farConvergence;
      const projectedLaneY =
        filament.laneY * farConvergence +
        laneDirection *
          Math.sin(progress * Math.PI) *
          LANE_VERTICAL_CURVE_STAGGER;
      const wave =
        Math.sin(pathDistance * filament.waveFrequency + filament.phase) *
        filament.waveAmplitude *
        BEAM_BUNDLE_SCALE;
      const offsetX =
        projectedLaneX +
        (filament.offsetX - filament.laneX) * fanScale * BEAM_BUNDLE_SCALE +
        wave;
      const offsetY =
        projectedLaneY +
        (filament.offsetY - filament.laneY) * fanScale * BEAM_BUNDLE_SCALE +
        Math.cos(
          pathDistance * filament.waveFrequency * 0.77 + filament.phase,
        ) *
          filament.waveAmplitude *
          BEAM_BUNDLE_SCALE *
          0.62;
      center
        .copy(point)
        .addScaledVector(right, offsetX)
        .addScaledVector(up, offsetY);
      const nearWidth =
        1 +
        proximity * filament.segmented * (1.55 + filament.nearSpread * 0.48);
      const farTaper =
        1 - smoothstep((progress - 0.2) / 0.8) * filament.segmented * 0.93;
      widthVector
        .copy(right)
        .multiplyScalar(
          filament.width *
            BEAM_WIDTH_SCALE *
            nearWidth *
            farTaper *
            (1 - progress * 0.22),
        );

      const vertex = (filamentIndex * samples + sample) * 2;
      positions.set(
        [
          center.x + widthVector.x,
          center.y + widthVector.y,
          center.z + widthVector.z,
        ],
        vertex * 3,
      );
      positions.set(
        [
          center.x - widthVector.x,
          center.y - widthVector.y,
          center.z - widthVector.z,
        ],
        (vertex + 1) * 3,
      );
    }
  });

  attribute.needsUpdate = true;
}

function makeGuideParticles(count: number, seed: number) {
  const random = mulberry32(seed ^ 0x5f4b239);
  const particles: GuideParticle[] = [];

  for (let index = 0; index < count; index += 1) {
    const lane = BEAM_LANES[index % 2];
    particles.push({
      base: random(),
      speed: between(random, 0.055, 0.14),
      laneX: lane.x,
      laneY: lane.y,
      offsetX: lane.x + between(random, -0.46, 0.46),
      offsetY: lane.y + between(random, -0.38, 0.38),
      phase: random() * Math.PI * 2,
      brightness: between(random, 0.38, 1),
      color: new THREE.Color(
        lightPalette[Math.floor(random() * lightPalette.length)],
      ),
    });
  }

  return particles;
}

function createGuideParticleField(particles: GuideParticle[]) {
  const positions = new Float32Array(particles.length * 3);
  const colors = new Float32Array(particles.length * 3);
  const progresses = new Float32Array(particles.length);
  const brightness = new Float32Array(particles.length);

  particles.forEach((particle, index) => {
    colors.set(
      [particle.color.r, particle.color.g, particle.color.b],
      index * 3,
    );
    brightness[index] = particle.brightness;
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute(
    "aProgress",
    new THREE.BufferAttribute(progresses, 1).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute(
    "aBrightness",
    new THREE.BufferAttribute(brightness, 1),
  );

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: `
      attribute float aProgress;
      attribute float aBrightness;
      varying float vProgress;
      varying float vBrightness;
      varying vec3 vColor;

      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        float perspectiveSize = 34.0 / max(-viewPosition.z, 2.0);
        gl_PointSize = clamp(1.2 + perspectiveSize * 2.8, 1.1, 7.2) * aBrightness;
        gl_Position = projectionMatrix * viewPosition;
        vProgress = aProgress;
        vBrightness = aBrightness;
        vColor = color;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vProgress;
      varying float vBrightness;
      varying vec3 vColor;

      void main() {
        vec2 centered = gl_PointCoord - vec2(0.5);
        float radial = 1.0 - smoothstep(0.05, 0.5, length(centered));
        float edgeFade = smoothstep(0.0, 0.08, vProgress) * (1.0 - smoothstep(0.9, 1.0, vProgress));
        gl_FragColor = vec4(vColor * (1.08 + vBrightness * 0.35), radial * edgeFade * vBrightness * 0.82 * uOpacity);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

function updateGuideParticles(
  field: THREE.Points,
  particles: GuideParticle[],
  path: DynamicFlightPath,
  currentDistance: number,
  visibleAhead: number,
  guideTravel: number,
) {
  const positionAttribute = field.geometry.getAttribute(
    "position",
  ) as THREE.BufferAttribute;
  const progressAttribute = field.geometry.getAttribute(
    "aProgress",
  ) as THREE.BufferAttribute;
  const positions = positionAttribute.array as Float32Array;
  const progresses = progressAttribute.array as Float32Array;
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();

  particles.forEach((particle, index) => {
    const progress = (particle.base + guideTravel * particle.speed) % 1;
    const laneDirection = Math.sign(particle.laneX);
    const distance =
      currentDistance +
      4 +
      progress * Math.max(visibleAhead - 8, 1) +
      laneDirection * Math.sin(progress * Math.PI) * LANE_LONGITUDINAL_STAGGER;
    path.sample(distance, point);
    path.frame(distance, tangent, right, up);
    const drift = Math.sin(guideTravel * 0.5 + particle.phase) * 0.04;
    const farConvergence = Math.pow(
      Math.max(1 - progress, 0),
      LANE_FAR_CONVERGENCE_POWER,
    );
    const offsetX =
      particle.laneX * farConvergence +
      (particle.offsetX - particle.laneX) +
      drift;
    const offsetY =
      particle.laneY * farConvergence +
      laneDirection *
        Math.sin(progress * Math.PI) *
        LANE_VERTICAL_CURVE_STAGGER +
      (particle.offsetY - particle.laneY) -
      drift * 0.5;
    point.addScaledVector(right, offsetX).addScaledVector(up, offsetY);
    positions.set([point.x, point.y, point.z], index * 3);
    progresses[index] = progress;
  });

  positionAttribute.needsUpdate = true;
  progressAttribute.needsUpdate = true;
}

function placeBackdropStar(
  positions: Float32Array,
  index: number,
  random: () => number,
  aspect: number,
  initial = false,
) {
  const depth = initial ? between(random, 55, 920) : between(random, 760, 940);
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(32)) * depth;
  const halfWidth = halfHeight * aspect;
  positions[index * 3] = between(random, -halfWidth * 1.08, halfWidth * 1.08);
  positions[index * 3 + 1] = between(
    random,
    -halfHeight * 1.08,
    halfHeight * 1.08,
  );
  positions[index * 3 + 2] = -depth;
}

function createBackdropStarfield(count: number, seed: number, aspect: number) {
  const random = mulberry32(seed ^ 0x31c7a5d);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);

  for (let index = 0; index < count; index += 1) {
    placeBackdropStar(positions, index, random, aspect, true);
    const brightness = between(random, 0.42, random() > 0.965 ? 1 : 0.78);
    const warmth = random();
    colors.set(
      [
        brightness * (warmth > 0.86 ? 1 : 0.82),
        brightness * 0.92,
        brightness * (warmth < 0.18 ? 1 : 0.94),
      ],
      index * 3,
    );
    sizes[index] = between(random, 0.68, random() > 0.955 ? 2.35 : 1.35);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 0.72 },
    },
    vertexShader: `
      attribute float aSize;
      varying vec3 vColor;

      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * 920.0 / max(-viewPosition.z, 1.0), 0.68, 3.4);
        gl_Position = projectionMatrix * viewPosition;
        vColor = color;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vColor;

      void main() {
        float radial = length(gl_PointCoord - vec2(0.5));
        float disc = 1.0 - smoothstep(0.15, 0.5, radial);
        if (disc < 0.002) discard;
        float core = 1.0 - smoothstep(0.0, 0.13, radial);
        gl_FragColor = vec4(vColor * (1.0 + core * 0.5), disc * uOpacity);
      }
    `,
  });
  const field = new THREE.Points(geometry, material);
  field.frustumCulled = false;
  field.renderOrder = -10;
  return { field, geometry, material, random };
}

function updateBackdropStarfield(
  field: THREE.Points,
  delta: number,
  speed: number,
  aspect: number,
  random: () => number,
) {
  if (speed <= 0.01) return;
  const attribute = field.geometry.getAttribute(
    "position",
  ) as THREE.BufferAttribute;
  const positions = attribute.array as Float32Array;
  const approach = speed * delta * 0.3;

  for (let index = 0; index < attribute.count; index += 1) {
    const offset = index * 3;
    positions[offset + 2] += approach;
    const depth = -positions[offset + 2];
    const halfHeight = Math.max(
      depth * Math.tan(THREE.MathUtils.degToRad(35)),
      1,
    );
    const halfWidth = halfHeight * aspect;
    const outsideView =
      Math.abs(positions[offset]) > halfWidth * 1.28 ||
      Math.abs(positions[offset + 1]) > halfHeight * 1.28;
    if (depth < 26 || outsideView) {
      placeBackdropStar(positions, index, random, aspect);
    }
  }

  attribute.needsUpdate = true;
}

function createDustField(path: DynamicFlightPath, count: number, seed: number) {
  const random = mulberry32(seed ^ 0xa1172c9);
  const states: DustParticle[] = [];
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();

  for (let index = 0; index < count; index += 1) {
    const state = {
      distance: between(random, START_DISTANCE - 12, START_DISTANCE + 920),
      offsetX: between(random, -28, 28),
      offsetY: between(random, -17, 17),
    };
    states.push(state);
    path.sample(state.distance, point);
    path.frame(state.distance, tangent, right, up);
    point
      .addScaledVector(right, state.offsetX)
      .addScaledVector(up, state.offsetY);
    positions.set([point.x, point.y, point.z], index * 3);
    const value = between(random, 0.22, 0.82);
    colors.set(
      [
        value * between(random, 0.72, 0.94),
        value * between(random, 0.84, 1),
        value,
      ],
      index * 3,
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    vertexColors: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uSize: { value: 0.085 },
      uOpacity: { value: 0.5 },
    },
    vertexShader: `
      uniform float uSize;
      varying vec3 vColor;

      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(uSize * 650.0 / max(-viewPosition.z, 1.0), 0.75, 7.0);
        gl_Position = projectionMatrix * viewPosition;
        vColor = color;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vColor;

      void main() {
        float distanceFromCenter = length(gl_PointCoord - vec2(0.5));
        float softDisc = 1.0 - smoothstep(0.08, 0.5, distanceFromCenter);
        if (softDisc < 0.002) discard;
        float hotCore = 1.0 - smoothstep(0.0, 0.16, distanceFromCenter);
        gl_FragColor = vec4(vColor * (1.05 + hotCore * 0.42), softDisc * uOpacity);
      }
    `,
  });
  const field = new THREE.Points(geometry, material);
  field.frustumCulled = false;

  return { field, states, random, nextDistance: START_DISTANCE + 930 };
}

function updateDustField(
  field: THREE.Points,
  states: DustParticle[],
  path: DynamicFlightPath,
  currentDistance: number,
  random: () => number,
  nextDistanceRef: { value: number },
) {
  const attribute = field.geometry.getAttribute(
    "position",
  ) as THREE.BufferAttribute;
  const positions = attribute.array as Float32Array;
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  let changed = false;

  states.forEach((state, index) => {
    if (state.distance >= currentDistance - 24) return;
    nextDistanceRef.value =
      Math.max(nextDistanceRef.value, currentDistance + 820) +
      between(random, 0.8, 2.8);
    state.distance = nextDistanceRef.value;
    state.offsetX = between(random, -28, 28);
    state.offsetY = between(random, -17, 17);
    path.sample(state.distance, point);
    path.frame(state.distance, tangent, right, up);
    point
      .addScaledVector(right, state.offsetX)
      .addScaledVector(up, state.offsetY);
    positions.set([point.x, point.y, point.z], index * 3);
    changed = true;
  });

  if (changed) attribute.needsUpdate = true;
}

function makeAsteroidState(
  random: () => number,
  distance: number,
): AsteroidState {
  const angle = random() * Math.PI * 2;
  const radius = between(random, 10, 32);
  return {
    distance,
    offsetX: Math.cos(angle) * radius,
    offsetY: Math.sin(angle) * radius * 0.64,
    scale: between(random, 0.36, random() > 0.88 ? 1.5 : 1.08),
    rotationX: between(random, -0.62, 0.62),
    rotationY: between(random, -0.78, 0.78),
    rotationZ: random() * Math.PI * 2,
    spinX: between(random, -0.09, 0.09),
    spinY: between(random, -0.12, 0.12),
    spinZ: between(random, -0.075, 0.075),
    stretchX: between(random, 1.08, 1.46),
    stretchY: between(random, 0.76, 1.02),
    stretchZ: between(random, 0.84, 1.12),
    shade: between(random, 0.88, 1.12),
  };
}

function createAsteroidSurfaceTextures(random: () => number) {
  const size = 384;
  const albedoCanvas = document.createElement("canvas");
  const bumpCanvas = document.createElement("canvas");
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const albedoContext = albedoCanvas.getContext("2d")!;
  const bumpContext = bumpCanvas.getContext("2d")!;
  const albedo = albedoContext.createImageData(size, size);
  const bump = bumpContext.createImageData(size, size);
  const craters = Array.from({ length: 28 }, () => ({
    x: random() * size,
    y: random() * size,
    radius: between(random, 5, 30),
    depth: between(random, 12, 38),
  }));

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const index = (y * size + x) * 4;
      let height =
        112 +
        Math.sin(x * 0.043 + Math.sin(y * 0.017) * 2.3) * 18 +
        Math.sin(y * 0.081 - x * 0.026) * 11 +
        Math.sin((x + y) * 0.19) * 5 +
        between(random, -13, 13);

      craters.forEach((crater) => {
        const dx = x - crater.x;
        const dy = y - crater.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance >= crater.radius) return;
        const normalized = distance / crater.radius;
        const bowl = (1 - normalized) * crater.depth;
        const rim =
          Math.exp(-Math.pow((normalized - 0.82) * 8, 2)) * crater.depth * 0.42;
        height += rim - bowl;
      });

      const value = THREE.MathUtils.clamp(height, 38, 188);
      albedo.data[index] = value * 0.86;
      albedo.data[index + 1] = value * 0.9;
      albedo.data[index + 2] = value * 0.94;
      albedo.data[index + 3] = 255;
      bump.data[index] = value;
      bump.data[index + 1] = value;
      bump.data[index + 2] = value;
      bump.data[index + 3] = 255;
    }
  }

  albedoContext.putImageData(albedo, 0, 0);
  bumpContext.putImageData(bump, 0, 0);
  const albedoTexture = new THREE.CanvasTexture(albedoCanvas);
  const bumpTexture = new THREE.CanvasTexture(bumpCanvas);
  albedoTexture.colorSpace = THREE.SRGBColorSpace;
  [albedoTexture, bumpTexture].forEach((texture) => {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(2.2, 1.35);
  });
  return { albedoTexture, bumpTexture };
}

function createAsteroidField(
  path: DynamicFlightPath,
  count: number,
  seed: number,
) {
  const random = mulberry32(seed ^ 0x79b4e21);
  const geometry = new THREE.IcosahedronGeometry(1, 4);
  const positionAttribute = geometry.getAttribute(
    "position",
  ) as THREE.BufferAttribute;
  const vertex = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const craterDirections = [
    new THREE.Vector3(0.16, 0.46, 0.88).normalize(),
    ...Array.from({ length: 7 }, () =>
      new THREE.Vector3(
        between(random, -1, 1),
        between(random, -1, 1),
        between(random, -0.4, 1),
      ).normalize(),
    ),
  ];
  const craterThresholds = craterDirections.map((_, index) =>
    index === 0 ? 0.82 : between(random, 0.91, 0.97),
  );
  const craterDepths = craterDirections.map((_, index) =>
    index === 0 ? 0.31 : between(random, 0.055, 0.145),
  );

  for (let index = 0; index < positionAttribute.count; index += 1) {
    vertex.fromBufferAttribute(positionAttribute, index);
    direction.copy(vertex).normalize();
    let deformation =
      0.97 +
      Math.sin(direction.x * 7.1 + direction.y * 3.7) * 0.075 +
      Math.sin(direction.y * 11.3 - direction.z * 5.4) * 0.052 +
      Math.sin(direction.z * 18.7 + direction.x * 6.2) * 0.028 +
      between(random, -0.018, 0.018);
    craterDirections.forEach((craterDirection, craterIndex) => {
      const alignment = direction.dot(craterDirection);
      const threshold = craterThresholds[craterIndex];
      if (alignment <= threshold) return;
      const crater = (alignment - threshold) / (1 - threshold);
      const bowl = smoothstep(crater) * craterDepths[craterIndex];
      const rim =
        Math.exp(-Math.pow((crater - 0.14) * 11, 2)) *
        craterDepths[craterIndex] *
        0.42;
      deformation += rim - bowl;
    });
    vertex.copy(direction).multiplyScalar(deformation);
    positionAttribute.setXYZ(index, vertex.x, vertex.y, vertex.z);
  }
  positionAttribute.needsUpdate = true;
  geometry.computeVertexNormals();

  const { albedoTexture, bumpTexture } = createAsteroidSurfaceTextures(random);

  const material = new THREE.MeshStandardMaterial({
    color: "#b5bbc0",
    map: albedoTexture,
    bumpMap: bumpTexture,
    bumpScale: 0.18,
    roughness: 0.96,
    metalness: 0.025,
    emissive: "#010203",
    emissiveIntensity: 0.035,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;

  const states = Array.from({ length: count }, (_, index) =>
    makeAsteroidState(
      random,
      START_DISTANCE + 28 + (index / count) * 860 + between(random, -18, 18),
    ),
  );

  updateAsteroidField(mesh, states, path, START_DISTANCE, 0, random);
  return {
    mesh,
    states,
    random,
    geometry,
    material,
    albedoTexture,
    bumpTexture,
  };
}

function updateAsteroidField(
  mesh: THREE.InstancedMesh,
  states: AsteroidState[],
  path: DynamicFlightPath,
  currentDistance: number,
  travel: number,
  random: () => number,
) {
  const point = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Euler();
  const rockColor = new THREE.Color();

  states.forEach((state, index) => {
    if (state.distance < currentDistance - 34) {
      Object.assign(
        state,
        makeAsteroidState(random, currentDistance + between(random, 680, 960)),
      );
    }

    path.sample(state.distance, point);
    path.frame(state.distance, tangent, right, up);
    point
      .addScaledVector(right, state.offsetX)
      .addScaledVector(up, state.offsetY);
    rotation.set(
      state.rotationX + travel * state.spinX,
      state.rotationY + travel * state.spinY,
      state.rotationZ + travel * state.spinZ,
    );
    quaternion.setFromEuler(rotation);
    const cameraDistance = state.distance - currentDistance;
    const nearFactor = smoothstep(
      1 - THREE.MathUtils.clamp(cameraDistance, 0, 190) / 190,
    );
    const perspectiveScale = THREE.MathUtils.clamp(
      state.scale * (1 + nearFactor * ASTEROID_NEAR_SCALE_BOOST),
      0.2,
      2.45,
    );
    scale.set(
      perspectiveScale * state.stretchX,
      perspectiveScale * state.stretchY,
      perspectiveScale * state.stretchZ,
    );
    matrix.compose(point, quaternion, scale);
    mesh.setMatrixAt(index, matrix);
    rockColor.setRGB(
      0.68 * state.shade,
      0.71 * state.shade,
      0.74 * state.shade,
    );
    mesh.setColorAt(index, rockColor);
  });

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

function createHaloTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.075, "rgba(214,241,255,.9)");
  gradient.addColorStop(0.3, "rgba(100,169,255,.18)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function createEnergyCoreTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.34, "rgba(250,253,255,1)");
  gradient.addColorStop(0.5, "rgba(207,237,255,.96)");
  gradient.addColorStop(0.66, "rgba(118,188,255,.26)");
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
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const seedBuffer = new Uint32Array(1);
    window.crypto.getRandomValues(seedBuffer);
    const sessionSeed = seedBuffer[0];
    const path = new DynamicFlightPath(sessionSeed);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#02060b");
    scene.fog = new THREE.FogExp2("#06101a", 0.0038);

    const camera = new THREE.PerspectiveCamera(56, 1, 0.1, 1500);
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.86;
    mount.appendChild(renderer.domElement);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.72,
      0.56,
      0.2,
    );
    composer.addPass(bloom);
    const afterimage = new AfterimagePass(0.68);
    composer.addPass(afterimage);

    const filamentSamples = mobile ? 96 : 164;
    const filaments = makeFilaments(mobile ? 44 : 82, sessionSeed);
    const ribbonField = createRibbonField(filaments, filamentSamples);
    scene.add(ribbonField);

    const guideParticles = makeGuideParticles(mobile ? 130 : 360, sessionSeed);
    const guideField = createGuideParticleField(guideParticles);
    scene.add(guideField);

    const dust = createDustField(path, mobile ? 480 : 1050, sessionSeed);
    scene.add(dust.field);
    const dustMaterial = dust.field.material as THREE.ShaderMaterial;
    const nextDustDistance = { value: dust.nextDistance };

    const backdropStars = createBackdropStarfield(
      mobile ? 950 : 2200,
      sessionSeed,
      window.innerWidth / window.innerHeight,
    );
    scene.add(backdropStars.field);

    const asteroids = createAsteroidField(
      path,
      mobile ? ASTEROID_MOBILE_COUNT : ASTEROID_DESKTOP_COUNT,
      sessionSeed,
    );
    scene.add(asteroids.mesh);
    const asteroidLight = new THREE.HemisphereLight("#bcd8e8", "#030405", 0.64);
    const asteroidKeyLight = new THREE.DirectionalLight("#e9f6ff", 3.1);
    asteroidKeyLight.position.set(-9, 13, 7);
    const asteroidRimLight = new THREE.DirectionalLight("#7fa9d8", 1.05);
    asteroidRimLight.position.set(9, -3, -8);
    scene.add(asteroidLight, asteroidKeyLight, asteroidRimLight);

    const haloTexture = createHaloTexture();
    const haloMaterial = new THREE.SpriteMaterial({
      map: haloTexture,
      color: "#e3f7ff",
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halos = BEAM_LANES.map(() => new THREE.Sprite(haloMaterial));
    halos[1].visible = false;
    scene.add(...halos);

    const energyCoreTexture = createEnergyCoreTexture();
    const energyCoreMaterial = new THREE.SpriteMaterial({
      map: energyCoreTexture,
      color: "#f7fcff",
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const energyCores = BEAM_LANES.map(
      () => new THREE.Sprite(energyCoreMaterial),
    );
    energyCores[1].visible = false;
    scene.add(...energyCores);

    const ribbonMaterial = ribbonField.material as THREE.ShaderMaterial;
    const guideMaterial = guideField.material as THREE.ShaderMaterial;
    const speedReadout = document.querySelector<HTMLElement>(
      "[data-speed-readout]",
    );
    const distanceReadout = document.querySelector<HTMLElement>(
      "[data-distance-readout]",
    );
    const launchButton = document.querySelector<HTMLButtonElement>(
      "[data-warp-trigger]",
    );
    const travelPrompt = document.querySelector<HTMLElement>(
      "[data-travel-prompt]",
    );
    const lensFlare = document.querySelector<HTMLElement>("[data-lens-flare]");

    const pointer = new THREE.Vector2();
    const pointerTarget = new THREE.Vector2();
    const pathPoint = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const tangentAhead = new THREE.Vector3();
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const aheadRight = new THREE.Vector3();
    const aheadUp = new THREE.Vector3();
    const desiredCamera = new THREE.Vector3();
    const desiredLookAt = new THREE.Vector3();
    const haloPosition = new THREE.Vector3();
    const rotationMatrix = new THREE.Matrix4();
    const desiredQuaternion = new THREE.Quaternion();
    const bankQuaternion = new THREE.Quaternion();
    const pointerQuaternion = new THREE.Quaternion();
    const pointerEuler = new THREE.Euler(0, 0, 0, "YXZ");

    let currentDistance = START_DISTANCE;
    let currentSpeed = 0;
    let guideTravel = 0;
    let cruising = false;
    let interacted = false;
    let warpActive = false;
    let warpStartedAt = 0;
    let touchY = 0;
    let lastTime = performance.now();
    const introStartedAt = lastTime;
    let animationFrame = 0;
    let disposed = false;

    const hidePrompt = () => {
      if (interacted) return;
      interacted = true;
      travelPrompt?.classList.add("is-dismissed");
    };

    const startCruising = () => {
      hidePrompt();
      cruising = true;
      path.ensureDistance(currentDistance + 1500);
    };

    const updateCamera = (
      delta: number,
      warpIntensity = 0,
      immediate = false,
    ) => {
      path.sample(currentDistance, pathPoint);
      path.frame(currentDistance, tangent, right, up);
      desiredCamera
        .copy(pathPoint)
        .addScaledVector(right, 2.1)
        .addScaledVector(up, 7.4)
        .addScaledVector(tangent, -FOLLOW_OFFSET + warpIntensity * 8.5);

      path.sample(currentDistance + LOOK_AHEAD, desiredLookAt);
      path.frame(
        currentDistance + LOOK_AHEAD,
        tangentAhead,
        aheadRight,
        aheadUp,
      );
      tangentAhead.lerp(tangent, 0.62).normalize();
      desiredLookAt
        .copy(pathPoint)
        .addScaledVector(tangentAhead, LOOK_AHEAD + warpIntensity * 10)
        .addScaledVector(right, -7.2)
        .addScaledVector(up, -4.8);

      rotationMatrix.lookAt(desiredCamera, desiredLookAt, up);
      desiredQuaternion.setFromRotationMatrix(rotationMatrix);
      const turn = THREE.MathUtils.clamp(
        right.dot(tangentAhead) * 0.75,
        -0.06,
        0.06,
      );
      bankQuaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -turn);
      pointerEuler.set(
        pointer.y * 0.012,
        pointer.x * -0.016,
        pointer.x * -0.004,
      );
      pointerQuaternion.setFromEuler(pointerEuler);
      desiredQuaternion.multiply(bankQuaternion).multiply(pointerQuaternion);

      if (immediate) {
        camera.position.copy(desiredCamera);
        camera.quaternion.copy(desiredQuaternion);
      } else {
        camera.position.lerp(desiredCamera, 1 - Math.exp(-7 * delta));
        camera.quaternion.slerp(desiredQuaternion, 1 - Math.exp(-5 * delta));
      }
    };

    const animate = (now: number) => {
      if (disposed) return;
      const delta = Math.min((now - lastTime) / 1000, 0.04);
      lastTime = now;
      const elapsed = (now - introStartedAt) / 1000;
      const reveal = smoothstep((elapsed - 0.38) / 0.82);
      let warpIntensity = 0;

      if (warpActive) {
        const warpProgress = (now - warpStartedAt) / WARP_BOOST_DURATION_MS;
        if (warpProgress >= 1) {
          warpActive = false;
          launchButton?.classList.remove("is-active");
          lensFlare?.classList.remove("is-warping");
        } else {
          const attack = smoothstep(warpProgress / 0.14);
          const release = smoothstep((1 - warpProgress) / 0.38);
          warpIntensity = attack * release;
        }
      }

      const normalSpeed = reduceMotion ? 16 : NORMAL_CRUISE_SPEED;
      let desiredSpeed = cruising ? normalSpeed : 0;
      if (warpActive) {
        desiredSpeed += warpIntensity * (reduceMotion ? 38 : 158);
      }
      currentSpeed = damp(
        currentSpeed,
        desiredSpeed,
        desiredSpeed > currentSpeed ? 5.2 : 2.35,
        delta,
      );
      if (!cruising && !warpActive && currentSpeed < 0.02) currentSpeed = 0;

      currentDistance += currentSpeed * delta;

      pointer.lerp(pointerTarget, 1 - Math.exp(-5 * delta));
      guideTravel += delta * currentSpeed * (0.025 + warpIntensity * 0.022);
      path.ensureDistance(currentDistance + VISIBLE_AHEAD + 950);

      updateCamera(delta, warpIntensity);
      backdropStars.field.position.copy(camera.position);
      backdropStars.field.quaternion.copy(camera.quaternion);
      updateBackdropStarfield(
        backdropStars.field,
        delta,
        currentSpeed,
        camera.aspect,
        backdropStars.random,
      );
      updateRibbonField(
        ribbonField,
        filaments,
        filamentSamples,
        path,
        currentDistance,
        VISIBLE_AHEAD,
      );
      updateGuideParticles(
        guideField,
        guideParticles,
        path,
        currentDistance,
        VISIBLE_AHEAD,
        guideTravel,
      );
      updateDustField(
        dust.field,
        dust.states,
        path,
        currentDistance,
        dust.random,
        nextDustDistance,
      );
      updateAsteroidField(
        asteroids.mesh,
        asteroids.states,
        path,
        currentDistance,
        guideTravel,
        asteroids.random,
      );

      const haloDistance = currentDistance + VISIBLE_AHEAD;
      path.sample(haloDistance, haloPosition);
      path.frame(haloDistance, tangent, right, up);
      const haloScale = 6 + VISIBLE_AHEAD * 0.032;
      halos[0].position.copy(haloPosition);
      halos[0].scale.set(haloScale, haloScale, 1);
      energyCores[0].position.copy(haloPosition);
      const coreScale = 7.4 + warpIntensity * 2.8;
      energyCores[0].scale.set(coreScale, coreScale, 1);
      haloMaterial.opacity = reveal * 0.48;
      energyCoreMaterial.opacity = reveal * (0.68 + warpIntensity * 0.18);
      ribbonMaterial.uniforms.uOpacity.value = reveal;
      ribbonMaterial.uniforms.uTravel.value =
        guideTravel + currentDistance * 0.008;
      ribbonMaterial.uniforms.uWarp.value = warpIntensity;
      guideMaterial.uniforms.uOpacity.value = reveal;

      const targetFov =
        56 + Math.min(currentSpeed / 200, 1) * 8 + warpIntensity * 9;
      camera.fov = damp(camera.fov, targetFov, warpActive ? 5.8 : 3.2, delta);
      camera.updateProjectionMatrix();
      bloom.strength = damp(
        bloom.strength,
        0.72 + warpIntensity * 0.16,
        3.4,
        delta,
      );
      const afterimageTarget = currentSpeed > 0.05 ? 0.84 : 0.68;
      afterimage.damp = damp(afterimage.damp, afterimageTarget, 4.2, delta);
      dustMaterial.uniforms.uSize.value = damp(
        dustMaterial.uniforms.uSize.value,
        0.085 + warpIntensity * 0.055,
        5,
        delta,
      );
      dustMaterial.uniforms.uOpacity.value = damp(
        dustMaterial.uniforms.uOpacity.value,
        0.5 + warpIntensity * 0.22,
        4,
        delta,
      );

      if (speedReadout)
        speedReadout.textContent = `${(currentSpeed / 22).toFixed(1).padStart(4, "0")} C`;
      if (distanceReadout)
        distanceReadout.textContent = `${Math.max(
          0,
          Math.round(currentDistance - START_DISTANCE),
        )
          .toString()
          .padStart(6, "0")} U`;

      composer.render();
      animationFrame = requestAnimationFrame(animate);
    };

    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(
        Math.min(window.devicePixelRatio, width < 700 ? 1.5 : 1.9),
      );
      renderer.setSize(width, height);
      composer.setSize(width, height);
    };

    const onPointerMove = (event: PointerEvent) => {
      pointerTarget.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointerTarget.y = -(event.clientY / window.innerHeight - 0.5) * 2;
    };

    const onWheel = (event: WheelEvent) => {
      if (event.deltaY > 0) startCruising();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLButtonElement ||
        event.target instanceof HTMLAnchorElement
      )
        return;
      if (["ArrowDown", "PageDown", " "].includes(event.key)) {
        startCruising();
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      touchY = event.touches[0]?.clientY ?? 0;
    };

    const onTouchMove = (event: TouchEvent) => {
      const nextY = event.touches[0]?.clientY ?? touchY;
      const deltaY = touchY - nextY;
      touchY = nextY;
      if (deltaY > 2) {
        startCruising();
      }
    };

    const launchWarp = () => {
      hidePrompt();
      if (warpActive) return;
      cruising = true;
      warpActive = true;
      warpStartedAt = performance.now();
      path.ensureDistance(currentDistance + 1600);
      launchButton?.classList.add("is-active");
      lensFlare?.classList.add("is-warping");
    };

    const onVisibilityChange = () => {
      if (!document.hidden) lastTime = performance.now();
    };

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    launchButton?.addEventListener("click", launchWarp);
    resize();
    updateCamera(0, 0, true);
    animationFrame = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      launchButton?.removeEventListener("click", launchWarp);
      ribbonField.geometry.dispose();
      ribbonMaterial.dispose();
      guideField.geometry.dispose();
      guideMaterial.dispose();
      dust.field.geometry.dispose();
      dustMaterial.dispose();
      backdropStars.geometry.dispose();
      backdropStars.material.dispose();
      asteroids.geometry.dispose();
      asteroids.material.dispose();
      asteroids.albedoTexture.dispose();
      asteroids.bumpTexture.dispose();
      haloTexture.dispose();
      haloMaterial.dispose();
      energyCoreTexture.dispose();
      energyCoreMaterial.dispose();
      afterimage.dispose();
      composer.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div className="cosmic-canvas" ref={mountRef} aria-hidden="true" />;
}
