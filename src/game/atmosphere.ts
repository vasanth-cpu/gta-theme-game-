import * as THREE from 'three';
import type { TimeOfDayPreset, WeatherPreset } from './types';

export function getOceanWaveHeight(x: number, z: number, time: number): number {
  const w1 = Math.sin(x * 0.14 + time * 1.4) * Math.cos(z * 0.11 + time * 1.1) * 0.32;
  const w2 = Math.sin(x * 0.31 - time * 1.9 + z * 0.24) * 0.14;
  const t = THREE.MathUtils.clamp((-86 - x) / 24, 0, 1);
  const shoreDamp = t * t * (3 - 2 * t);
  return -0.35 + (w1 + w2) * shoreDamp;
}

interface AtmosphereState {
  zenithColor: THREE.Color;
  horizonColor: THREE.Color;
  sunGlowColor: THREE.Color;
  fogColor: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  exposure: number;
  nightFactor: number; // 0 = day/sunset, 1 = night
}

const PRESETS: Record<TimeOfDayPreset, AtmosphereState> = {
  sunset: {
    zenithColor: new THREE.Color('#2b3f5c'),
    horizonColor: new THREE.Color('#e38b59'),
    sunGlowColor: new THREE.Color('#ffb86c'),
    fogColor: new THREE.Color('#c78362'),
    sunDir: new THREE.Vector3(-0.88, 0.21, -0.42).normalize(),
    sunColor: new THREE.Color('#ffaf68'),
    sunIntensity: 2.8,
    hemiSky: new THREE.Color('#a4b8d4'),
    hemiGround: new THREE.Color('#5b4636'),
    hemiIntensity: 0.9,
    exposure: 1.12,
    nightFactor: 0.15,
  },
  day: {
    zenithColor: new THREE.Color('#2c6bb0'),
    horizonColor: new THREE.Color('#b6d6ea'),
    sunGlowColor: new THREE.Color('#fff4d8'),
    fogColor: new THREE.Color('#b8d4e5'),
    sunDir: new THREE.Vector3(-0.45, 0.82, -0.35).normalize(),
    sunColor: new THREE.Color('#fff5e0'),
    sunIntensity: 3.0,
    hemiSky: new THREE.Color('#9fd0f5'),
    hemiGround: new THREE.Color('#6b6355'),
    hemiIntensity: 1.05,
    exposure: 1.05,
    nightFactor: 0.0,
  },
  night: {
    zenithColor: new THREE.Color('#090d17'),
    horizonColor: new THREE.Color('#1a2436'),
    sunGlowColor: new THREE.Color('#6d85a6'),
    fogColor: new THREE.Color('#121824'),
    sunDir: new THREE.Vector3(-0.55, 0.55, 0.45).normalize(),
    sunColor: new THREE.Color('#8eaad1'),
    sunIntensity: 0.72,
    hemiSky: new THREE.Color('#2b3c57'),
    hemiGround: new THREE.Color('#1c1814'),
    hemiIntensity: 0.58,
    exposure: 1.15,
    nightFactor: 1.0,
  },
};

export class AtmosphereController {
  public skyMesh: THREE.Mesh;
  public skyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uCloudCover: { value: number };
    uNight: { value: number };
    uTime: { value: number };
  };

  public oceanMesh: THREE.Mesh;
  public oceanUniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyHorizon: { value: THREE.Color };
    uSkyZenith: { value: THREE.Color };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uDeepColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uChoppy: { value: number };
  };

  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public fog: THREE.FogExp2;

  private rainPoints: THREE.Points;
  private rainPositions: Float32Array;
  private rainCount = 700;
  private rainMaterial: THREE.PointsMaterial;

  private currentPreset: TimeOfDayPreset = 'sunset';
  private targetPreset: TimeOfDayPreset = 'sunset';
  private dynamicTime = false;
  private timeCycle = 0.0; // 0..3 loops sunset -> night -> day

  private currentWeather: WeatherPreset = 'clear';
  private targetWeather: WeatherPreset = 'clear';
  private dynamicWeather = false;
  private weatherTimer = 0;

  private cloudFactor = 0;
  private rainFactor = 0;
  public nightBlend = 0.15;

  private blendedState: AtmosphereState;
  private tmpVec = new THREE.Vector3();
  private tmpCol = new THREE.Color();

  constructor(scene: THREE.Scene, isSoftwareGl: boolean) {
    this.blendedState = {
      zenithColor: PRESETS.sunset.zenithColor.clone(),
      horizonColor: PRESETS.sunset.horizonColor.clone(),
      sunGlowColor: PRESETS.sunset.sunGlowColor.clone(),
      fogColor: PRESETS.sunset.fogColor.clone(),
      sunDir: PRESETS.sunset.sunDir.clone(),
      sunColor: PRESETS.sunset.sunColor.clone(),
      sunIntensity: PRESETS.sunset.sunIntensity,
      hemiSky: PRESETS.sunset.hemiSky.clone(),
      hemiGround: PRESETS.sunset.hemiGround.clone(),
      hemiIntensity: PRESETS.sunset.hemiIntensity,
      exposure: PRESETS.sunset.exposure,
      nightFactor: PRESETS.sunset.nightFactor,
    };

    // Horizon Fog
    this.fog = new THREE.FogExp2(this.blendedState.fogColor.getHex(), 0.0022);
    scene.fog = this.fog;

    // 1. Procedural Sky Dome Shader
    this.skyUniforms = {
      uZenith: { value: this.blendedState.zenithColor.clone() },
      uHorizon: { value: this.blendedState.horizonColor.clone() },
      uSunColor: { value: this.blendedState.sunGlowColor.clone() },
      uSunDir: { value: this.blendedState.sunDir.clone() },
      uCloudCover: { value: 0 },
      uNight: { value: 0.15 },
      uTime: { value: 0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uCloudCover;
        uniform float uNight;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0,0.0)), hash(i + vec2(1.0,0.0)), u.x),
            mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 2; i++) {
            v += a * noise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float horizonBand = pow(1.0 - h, 2.8);
          vec3 col = mix(uZenith, uHorizon, horizonBand);

          // Sun/Moon disc and atmospheric Mie scatter
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float mie = pow(sunDot, 7.0) * (0.48 - 0.3 * uCloudCover);
          float disc = smoothstep(0.9975, 0.9993, sunDot) * (1.0 - uCloudCover * 0.85);
          col += uSunColor * (mie + disc * 1.8) * (1.0 - uNight * 0.65);

          // Soft volumetric-style sky clouds
          if (dir.y > 0.02) {
            vec2 uv = dir.xz / (dir.y + 0.18) * 1.4 + vec2(uTime * 0.008, uTime * 0.004);
            float c = fbm(uv);
            float thresh = mix(0.56, 0.34, uCloudCover);
            float cloudAlpha = smoothstep(thresh, thresh + 0.25, c) * smoothstep(0.02, 0.22, dir.y);
            vec3 cloudCol = mix(uHorizon * 1.05, vec3(0.42, 0.45, 0.50), uCloudCover * 0.72);
            cloudCol += uSunColor * pow(sunDot, 4.0) * 0.35 * (1.0 - uNight);
            col = mix(col, cloudCol, cloudAlpha * (0.45 + uCloudCover * 0.48));
          }

          // Subtle stars at night
          if (uNight > 0.25 && dir.y > 0.08) {
            vec2 starUv = floor(dir.xz / (dir.y + 0.4) * 240.0);
            float s = hash(starUv);
            if (s > 0.9965) {
              float twinkle = 0.6 + 0.4 * sin(uTime * 2.5 + s * 100.0);
              col += vec3(0.85, 0.9, 1.0) * (uNight - 0.25) * 0.9 * twinkle * (1.0 - uCloudCover);
            }
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(720, 32, 20), skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // 2. Animated Coastal Ocean Shader (extends seamlessly into horizon fog)
    this.oceanUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: this.blendedState.sunDir.clone() },
      uSunColor: { value: this.blendedState.sunGlowColor.clone() },
      uSkyHorizon: { value: this.blendedState.horizonColor.clone() },
      uSkyZenith: { value: this.blendedState.zenithColor.clone() },
      uFogColor: { value: this.blendedState.fogColor.clone() },
      uFogDensity: { value: 0.0022 },
      uDeepColor: { value: new THREE.Color('#0c2838') },
      uShallowColor: { value: new THREE.Color('#1f616e') },
      uChoppy: { value: 1.0 },
    };

    const oceanMat = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      transparent: false,
      vertexShader: `
        uniform float uTime;
        uniform float uChoppy;
        varying vec3 vWorldPos;
        varying float vWaveH;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w1 = sin(wp.x * 0.14 + uTime * 1.4) * cos(wp.z * 0.11 + uTime * 1.1) * 0.32;
          float w2 = sin(wp.x * 0.31 - uTime * 1.9 + wp.z * 0.24) * 0.14;
          float h = (w1 + w2) * uChoppy;
          // Damp waves near shoreline x ~ -88
          float shoreDamp = smoothstep(-86.0, -110.0, wp.x);
          wp.y += h * shoreDamp;
          vWaveH = h * shoreDamp;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform float uChoppy;
        varying vec3 vWorldPos;
        varying float vWaveH;

        void main() {
          // Procedural multi-frequency wave normal
          float t = uTime;
          vec2 p = vWorldPos.xz;
          float nx = cos(p.x * 0.35 + t * 1.6) * 0.14 + sin(p.x * 0.9 - p.y * 0.7 + t * 2.4) * 0.08;
          float nz = sin(p.y * 0.31 + t * 1.4) * 0.14 + cos(p.y * 0.85 + p.x * 0.6 - t * 2.1) * 0.08;
          vec3 N = normalize(vec3(-nx * uChoppy, 1.0, -nz * uChoppy));
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);

          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          float shallow = smoothstep(-145.0, -86.0, vWorldPos.x);
          vec3 waterBase = mix(uDeepColor, uShallowColor, shallow);

          vec3 reflDir = reflect(-V, N);
          vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, clamp(reflDir.y * 1.6, 0.0, 1.0));
          vec3 col = mix(waterBase, skyRefl, clamp(fresnel * 0.85 + 0.14, 0.0, 1.0));

          // Sun/moon glitter path across ocean
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 140.0);
          float broadSpec = pow(max(dot(N, H), 0.0), 18.0);
          col += uSunColor * (spec * 2.4 + broadSpec * 0.25);

          // Shoreline surf foam
          float shoreLine = vWorldPos.x + 88.5 + sin(vWorldPos.z * 0.18 + t * 1.5) * 1.4;
          float foamBand = 1.0 - smoothstep(0.0, 3.2, abs(shoreLine));
          float foamRipple = smoothstep(0.25, 0.75, sin(shoreLine * 2.5 - t * 2.8) * 0.5 + 0.5);
          col = mix(col, vec3(0.92, 0.93, 0.95), foamBand * foamRipple * 0.72);

          // Exponential distance fog matching sky horizon
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const oceanGeo = new THREE.PlaneGeometry(780, 900, 28, 28);
    oceanGeo.rotateX(-Math.PI / 2);
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    // Spans x = -470 to -80 (sloping beach meets ocean around x = -88)
    this.oceanMesh.position.set(-275, -0.35, 0);
    scene.add(this.oceanMesh);

    // 3. Key Sun/Moon Light + Hemisphere Fill
    this.sunLight = new THREE.DirectionalLight(
      this.blendedState.sunColor,
      this.blendedState.sunIntensity
    );
    this.sunLight.position.copy(this.blendedState.sunDir).multiplyScalar(140);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 195;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(
      this.blendedState.hemiSky,
      this.blendedState.hemiGround,
      this.blendedState.hemiIntensity
    );
    scene.add(this.hemiLight);

    // 4. Rain Particle System
    const rainGeo = new THREE.BufferGeometry();
    this.rainPositions = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 90;
      this.rainPositions[i * 3 + 1] = Math.random() * 34;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMaterial = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.22,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(rainGeo, this.rainMaterial);
    this.rainPoints.frustumCulled = false;
    this.rainPoints.visible = false;
    scene.add(this.rainPoints);
  }

  public setSettings(
    timePreset: TimeOfDayPreset,
    dynamicTime: boolean,
    weather: WeatherPreset,
    dynamicWeather: boolean,
    shadowsEnabled: boolean,
    isSoftwareGl: boolean
  ) {
    this.targetPreset = timePreset;
    this.dynamicTime = dynamicTime;
    this.targetWeather = weather;
    this.dynamicWeather = dynamicWeather;
    this.sunLight.castShadow = shadowsEnabled && !isSoftwareGl;
  }

  public getTimeLabel(): string {
    if (this.nightBlend > 0.65) return 'Nightlife';
    if (this.currentPreset === 'day' && !this.dynamicTime) return 'Daylight';
    if (this.dynamicTime) {
      const p = this.timeCycle % 3;
      if (p < 1) return 'Golden Hour';
      if (p < 2) return 'Nightlife';
      return 'Daylight';
    }
    return this.targetPreset === 'sunset' ? 'Golden Hour' : this.targetPreset === 'day' ? 'Daylight' : 'Nightlife';
  }

  public getWeatherLabel(): string {
    if (this.rainFactor > 0.4) return 'Rainstorm';
    if (this.cloudFactor > 0.4) return 'Overcast';
    return 'Clear';
  }

  public getRainAmount(): number {
    return this.rainFactor;
  }

  public update(
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
    renderer: THREE.WebGLRenderer,
    roadMat: THREE.MeshStandardMaterial
  ) {
    if (this.dynamicTime) {
      this.timeCycle = (this.timeCycle + dt * 0.018) % 3;
      const idx = Math.floor(this.timeCycle);
      const frac = this.timeCycle - idx;
      const order: TimeOfDayPreset[] = ['sunset', 'night', 'day'];
      const a = PRESETS[order[idx]];
      const b = PRESETS[order[(idx + 1) % 3]];
      this.lerpState(a, b, frac);
    } else {
      this.currentPreset = this.targetPreset;
      const target = PRESETS[this.targetPreset];
      const k = 1 - Math.exp(-2.5 * dt);
      this.lerpState(this.blendedState, target, k);
    }

    if (this.dynamicWeather) {
      this.weatherTimer += dt;
      if (this.weatherTimer > 38) {
        this.weatherTimer = 0;
        const pool: WeatherPreset[] = ['clear', 'cloudy', 'rain', 'clear'];
        this.targetWeather = pool[Math.floor(Math.random() * pool.length)];
      }
    }

    const wantCloud = this.targetWeather === 'cloudy' ? 0.8 : this.targetWeather === 'rain' ? 1.0 : 0.08;
    const wantRain = this.targetWeather === 'rain' ? 1.0 : 0.0;
    this.cloudFactor = THREE.MathUtils.damp(this.cloudFactor, wantCloud, 1.4, dt);
    this.rainFactor = THREE.MathUtils.damp(this.rainFactor, wantRain, 1.8, dt);
    this.currentWeather = this.targetWeather;

    // Apply weather dimming + fog shift
    const weatherDim = 1 - this.cloudFactor * 0.34 - this.rainFactor * 0.22;
    this.nightBlend = this.blendedState.nightFactor;

    // Sky Dome
    this.skyMesh.position.set(focusX, 0, focusZ);
    this.skyUniforms.uZenith.value.copy(this.blendedState.zenithColor).lerp(this.tmpCol.set('#4c545e'), this.cloudFactor * 0.35);
    this.skyUniforms.uHorizon.value.copy(this.blendedState.horizonColor).lerp(this.tmpCol.set('#727982'), this.cloudFactor * 0.45);
    this.skyUniforms.uSunColor.value.copy(this.blendedState.sunGlowColor);
    this.skyUniforms.uSunDir.value.copy(this.blendedState.sunDir);
    this.skyUniforms.uCloudCover.value = this.cloudFactor;
    this.skyUniforms.uNight.value = this.nightBlend;
    this.skyUniforms.uTime.value = elapsed;

    // Ocean Shader
    this.oceanUniforms.uTime.value = elapsed;
    this.oceanUniforms.uSunDir.value.copy(this.blendedState.sunDir);
    this.oceanUniforms.uSunColor.value.copy(this.blendedState.sunGlowColor);
    this.oceanUniforms.uSkyHorizon.value.copy(this.skyUniforms.uHorizon.value);
    this.oceanUniforms.uSkyZenith.value.copy(this.skyUniforms.uZenith.value);
    this.oceanUniforms.uFogColor.value.copy(this.skyUniforms.uHorizon.value);
    this.fog.color.copy(this.skyUniforms.uHorizon.value);
    const fogDens = 0.002 + this.cloudFactor * 0.001 + this.rainFactor * 0.0018;
    this.fog.density = fogDens;
    this.oceanUniforms.uFogDensity.value = fogDens;
    this.oceanUniforms.uChoppy.value = 1.0 + this.rainFactor * 0.9;

    // Key Sun Light tracks snapped 1m neighborhood grid so ground shadows never shimmer
    const snapX = Math.round(focusX);
    const snapZ = Math.round(focusZ);
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.position
      .copy(this.blendedState.sunDir)
      .multiplyScalar(140)
      .add(this.tmpVec.set(snapX, 0, snapZ));
    this.sunLight.color.copy(this.blendedState.sunColor);
    this.sunLight.intensity = this.blendedState.sunIntensity * weatherDim;

    this.hemiLight.color.copy(this.blendedState.hemiSky);
    this.hemiLight.groundColor.copy(this.blendedState.hemiGround);
    this.hemiLight.intensity = this.blendedState.hemiIntensity * (1 - this.rainFactor * 0.2);

    renderer.toneMappingExposure = this.blendedState.exposure;

    // Wet road reflections during rainstorm
    roadMat.roughness = THREE.MathUtils.lerp(0.84, 0.16, this.rainFactor);
    roadMat.metalness = THREE.MathUtils.lerp(0.05, 0.35, this.rainFactor);
    roadMat.envMapIntensity = THREE.MathUtils.lerp(0.45, 1.55, this.rainFactor);

    // Rain particle drift
    if (this.rainFactor > 0.05) {
      this.rainPoints.visible = true;
      this.rainMaterial.opacity = this.rainFactor * 0.55;
      this.rainPoints.position.set(focusX, 0, focusZ);
      const pos = this.rainPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < this.rainCount; i++) {
        arr[i * 3 + 1] -= dt * 36;
        arr[i * 3] -= dt * 3.5;
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3 + 1] = 32 + Math.random() * 4;
          arr[i * 3] = (Math.random() - 0.5) * 90;
        }
      }
      pos.needsUpdate = true;
    } else {
      this.rainPoints.visible = false;
    }
  }

  private lerpState(a: AtmosphereState, b: AtmosphereState, t: number) {
    this.blendedState.zenithColor.copy(a.zenithColor).lerp(b.zenithColor, t);
    this.blendedState.horizonColor.copy(a.horizonColor).lerp(b.horizonColor, t);
    this.blendedState.sunGlowColor.copy(a.sunGlowColor).lerp(b.sunGlowColor, t);
    this.blendedState.fogColor.copy(a.fogColor).lerp(b.fogColor, t);
    this.blendedState.sunDir.copy(a.sunDir).lerp(b.sunDir, t).normalize();
    this.blendedState.sunColor.copy(a.sunColor).lerp(b.sunColor, t);
    this.blendedState.sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
    this.blendedState.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
    this.blendedState.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
    this.blendedState.hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
    this.blendedState.exposure = THREE.MathUtils.lerp(a.exposure, b.exposure, t);
    this.blendedState.nightFactor = THREE.MathUtils.lerp(a.nightFactor, b.nightFactor, t);
  }
}
