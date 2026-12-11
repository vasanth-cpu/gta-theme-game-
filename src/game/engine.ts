import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AfterhoursAudio } from './audio';
import { AtmosphereController } from './atmosphere';
import { HumanCharacterRig } from './character';
import {
  BOUTIQUE_LOCATION,
  COLLECTIBLE_COORDS,
  DEFAULT_APPEARANCE,
  DEFAULT_SETTINGS,
  GARAGE_LOCATIONS,
  GAS_STATION_LOCATION,
  getDistrictName,
  HAIR_COLORS,
  HELIPAD_ZONES,
  JACKET_COLORS,
  MISSIONS,
  SAVE_STORAGE_KEY,
  SKIN_TONES,
  VEHICLES,
  WEAPON_ORDER,
  WEAPONS,
} from './constants';
import { stepHelicopterPhysics, type HelicopterControlsInput } from './helicopter';
import { computeGpsRoute } from './navigation';
import { createWorldTextures, type WorldTextures } from './textures';
import type {
  CharacterAppearance,
  GamePhase,
  GameSettings,
  HudSnapshot,
  MinimapBlip,
  MissionObjective,
  RoutePoint,
  SavedGameState,
  TouchInputState,
  VehicleClass,
  WeaponId,
} from './types';
import { createVehicleEntity, stepVehiclePhysics, type VehicleEntity } from './vehicles';
import { buildWeaponMesh, TracerPool } from './weapons';
import { buildCoastalCity, CITY_ROADS, type SeatingSpot, type WorldHandles } from './world';

interface NpcEntity {
  rig: HumanCharacterRig;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  health: number;
  kind: 'pedestrian' | 'enemy' | 'police';
  state: 'walk' | 'idle' | 'flee' | 'combat' | 'dead';
  timer: number;
  shootCooldown: number;
  weaponMesh?: THREE.Group;
  homeX: number;
  homeZ: number;
}

interface CollectibleNode {
  id: number;
  x: number;
  z: number;
  mesh: THREE.Group;
  collected: boolean;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

// Reusable module-scope math objects (Zero GC in frame loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _gpsDummy = new THREE.Object3D();

export class AfterhoursEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private textures: WorldTextures;
  private world: WorldHandles;
  private atmosphere: AtmosphereController;
  private audio: AfterhoursAudio;
  private tracers: TracerPool;

  // Player & Controls
  private playerRig: HumanCharacterRig;
  private playerWeaponGroup: THREE.Group | null = null;
  private playerX = -61;
  private playerY = 0;
  private playerZ = -22;
  private playerVy = 0;
  private playerYaw = 0;
  private playerGrounded = true;
  private health = 100;
  private maxHealth = 100;
  private armor = 50;
  private money = 4500;

  // Camera
  private camYaw = Math.PI * 0.65;
  private camPitch = 0.24;
  private camTarget = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private camShake = 0;
  private recoilKick = 0;

  // Input state
  private keys = new Set<string>();
  private touchInput: TouchInputState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    jump: false,
    shoot: false,
    heliAscend: false,
    heliDescend: false,
    heliBoost: false,
  };
  private resizeObserver: ResizeObserver | null = null;
  private mouseDown = false;
  private pointerLocked = false;
  private isDraggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // State & Settings
  private phase: GamePhase = 'title';
  private appearance: CharacterAppearance = { ...DEFAULT_APPEARANCE };
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private audioMuted = false;

  // Vehicles & Seating
  private vehicles: VehicleEntity[] = [];
  private activeVehicle: VehicleEntity | null = null;
  private seatedSpot: SeatingSpot | null = null;
  private nextVehicleId = 1;
  private favoriteVehicle: VehicleClass = 'supercar';
  private favoriteVehicleColor = VEHICLES.supercar.defaultColor;

  // Weapons
  private equippedWeapon: WeaponId = 'pistol';
  private weaponAmmo: Record<WeaponId, { mag: number; reserve: number }> = {
    pistol: { mag: 15, reserve: 90 },
    revolver: { mag: 6, reserve: 36 },
    smg: { mag: 32, reserve: 160 },
    rifle: { mag: 30, reserve: 150 },
    shotgun: { mag: 8, reserve: 40 },
  };
  private fireCooldown = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private muzzleLight: THREE.PointLight;
  private muzzleTimer = 0;
  private hitmarkerTimer = 0;
  private damageFlash = 0;
  private damageGraceTimer = 0;
  private outOfCombatTimer = 0;

  // NPCs & Police Wanted
  private npcs: NpcEntity[] = [];
  private wantedLevel = 0;
  private wantedHeat = 0;
  private wantedCooldown = 0;
  private policeSpawnTimer = 0;
  private policeFootTimer = 0;
  private killCount = 0;

  // Missions, GPS & Collectibles
  private completedMissions: string[] = [];
  private activeMission: MissionObjective | null = null;
  private activeStageIndex = 0;
  private missionBeacon: THREE.Group;
  private missionBeaconRing: THREE.Mesh;
  private gpsArrowsMesh: THREE.InstancedMesh;
  private currentGpsRoute: RoutePoint[] = [];
  private currentGpsInstruction: string | null = null;
  private gpsUpdateTimer = 0;
  private taxiPassengerRig: HumanCharacterRig | null = null;
  private startMarkers: { mission: MissionObjective; mesh: THREE.Group }[] = [];
  private collectibles: CollectibleNode[] = [];
  private collectedIds: number[] = [];

  // VFX Particles
  private sparks: SparkParticle[] = [];

  // UI Banners & Timing
  private bannerTitle: string | null = null;
  private bannerSubtitle: string | null = null;
  private bannerTimer = 0;
  private footstepTimer = 0;
  private hudEmitTimer = 0;
  private nearGarageIndex = -1;
  private gasHealTimer = 0;

  private clock = new THREE.Clock();
  private elapsed = 0;
  private frameId = 0;
  private disposed = false;

  constructor(container: HTMLElement, onHudUpdate: (hud: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    // 1. Software WebGL detection per Three.js skill
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    const isCoarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isCoarsePointer ? 1.2 : 1.15)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const rect = container.getBoundingClientRect();
    const w = Math.max(rect.width, 320);
    const h = Math.max(rect.height, 240);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.45, 1450);

    // Mandatory Studio/Sky Environment Reflection Map
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Load saved settings/progress before building character & collectibles
    this.loadSave();

    // Build Procedural Textures, Atmosphere, Coastal City, Audio & VFX
    this.textures = createWorldTextures(this.renderer);
    this.atmosphere = new AtmosphereController(this.scene, this.isSoftwareGl);
    this.world = buildCoastalCity(this.scene, this.textures, this.isSoftwareGl);
    this.audio = new AfterhoursAudio();
    this.tracers = new TracerPool(this.scene, 24);

    // Muzzle Flash Light
    this.muzzleLight = new THREE.PointLight('#ffbb66', 0, 12, 2);
    this.scene.add(this.muzzleLight);

    // Player Character Rig
    this.playerRig = new HumanCharacterRig(
      this.appearance,
      this.textures.contactShadow,
      !this.isSoftwareGl
    );
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.scene.add(this.playerRig.root);
    this.attachPlayerWeapon(this.equippedWeapon);

    // Spawn Hero Parked Vehicles + Ambient Traffic
    this.spawnInitialVehicles();

    // Spawn Diverse Pedestrians
    this.spawnPedestrians();

    // Mission Waypoint Beacon & Start Portals
    this.missionBeacon = new THREE.Group();
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#e5a345',
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 24, 16, 1, true), beamMat);
    beam.position.y = 12;
    this.missionBeaconRing = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 2.7, 28),
      new THREE.MeshBasicMaterial({ color: '#f4b860', side: THREE.DoubleSide })
    );
    this.missionBeaconRing.rotation.x = -Math.PI / 2;
    this.missionBeaconRing.position.y = 0.12;
    this.missionBeacon.add(beam, this.missionBeaconRing);
    this.missionBeacon.visible = false;
    this.scene.add(this.missionBeacon);

    // 3D Gold Road GPS Waypoint Chevrons (painted gently over roads toward mission target)
    const chevShape = new THREE.Shape();
    chevShape.moveTo(0, 0.95);
    chevShape.lineTo(0.85, -0.55);
    chevShape.lineTo(0.32, -0.55);
    chevShape.lineTo(0, 0.15);
    chevShape.lineTo(-0.32, -0.55);
    chevShape.lineTo(-0.85, -0.55);
    chevShape.closePath();
    const chevGeo = new THREE.ShapeGeometry(chevShape);
    chevGeo.rotateX(-Math.PI / 2);
    const chevMat = new THREE.MeshBasicMaterial({
      color: '#f5b041',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.gpsArrowsMesh = new THREE.InstancedMesh(chevGeo, chevMat, 28);
    this.gpsArrowsMesh.frustumCulled = false;
    this.gpsArrowsMesh.visible = false;
    this.scene.add(this.gpsArrowsMesh);

    this.buildMissionStartMarkers();
    this.buildCollectibles();
    this.buildSparkPool();

    this.applyAtmosphereSettings();
    this.audio.setConfig(this.settings.masterVolume, this.settings.musicEnabled, this.audioMuted);

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  private loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedGameState>;
      if (typeof parsed.money === 'number') this.money = parsed.money;
      if (parsed.appearance) this.appearance = { ...DEFAULT_APPEARANCE, ...parsed.appearance };
      if (parsed.settings) this.settings = { ...DEFAULT_SETTINGS, ...parsed.settings };
      if (Array.isArray(parsed.completedMissions)) this.completedMissions = parsed.completedMissions;
      if (Array.isArray(parsed.collectedIds)) this.collectedIds = parsed.collectedIds;
      if (parsed.favoriteVehicle && VEHICLES[parsed.favoriteVehicle]) {
        this.favoriteVehicle = parsed.favoriteVehicle;
      }
      if (parsed.favoriteVehicleColor) this.favoriteVehicleColor = parsed.favoriteVehicleColor;
      if (parsed.weaponAmmo) {
        for (const w of WEAPON_ORDER) {
          if (parsed.weaponAmmo[w]) {
            this.weaponAmmo[w] = { ...parsed.weaponAmmo[w] };
          }
        }
      }
    } catch {
      // ignore corrupted save
    }
  }

  public saveGame() {
    try {
      const payload: SavedGameState = {
        money: this.money,
        appearance: this.appearance,
        settings: this.settings,
        completedMissions: this.completedMissions,
        collectedIds: this.collectedIds,
        favoriteVehicle: this.favoriteVehicle,
        favoriteVehicleColor: this.favoriteVehicleColor,
        weaponAmmo: this.weaponAmmo,
      };
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota
    }
  }

  public hasSaveData(): boolean {
    try {
      return Boolean(localStorage.getItem(SAVE_STORAGE_KEY));
    } catch {
      return false;
    }
  }

  private spawnInitialVehicles() {
    // Player's Signature Supercar near Oceanfront Boulevard starting point
    const heroCar = createVehicleEntity(
      this.nextVehicleId++,
      this.favoriteVehicle,
      -59,
      -14,
      0.08,
      this.favoriteVehicleColor,
      'parked',
      this.textures.contactShadow,
      !this.isSoftwareGl,
      this.isSoftwareGl
    );
    this.scene.add(heroCar.group);
    this.vehicles.push(heroCar);

    // Showcase parked vehicles across neighborhoods
    const parkedSpecs: [VehicleClass, number, number, number, string | undefined][] = [
      ['motorcycle', -57, -30, 0.4, '#d9cfc5'],
      ['coupe', -46, 32, Math.PI * 0.5, '#1a3658'],
      ['muscle', 44, -42, Math.PI, '#9f2822'],
      ['sedan', 20, -14, -Math.PI * 0.5, '#191b20'],
      ['suv', 96, -34, 0, '#404a42'],
      ['pickup', -36, 128, Math.PI * 0.5, '#8d7352'],
      ['supercar', 48, 40, Math.PI, '#c9562b'],
      ['sedan', -58, -12, 0, '#eab308'],
      ['sedan', -14, -10, 0, '#eab308'],
      ['yacht', -98, 29.0, -Math.PI * 0.5, '#1b3854'],
      ['yacht', -114, 43.0, Math.PI * 0.5, '#8c2d25'],
      ['helicopter', -86, -24, Math.PI * 0.5, '#1b2638'],
      ['helicopter', -34, 246, 0, '#d98c1e'],
    ];
    for (const [cls, vx, vz, yaw, col] of parkedSpecs) {
      const v = createVehicleEntity(
        this.nextVehicleId++,
        cls,
        vx,
        vz,
        yaw,
        col,
        'parked',
        this.textures.contactShadow,
        !this.isSoftwareGl && (cls === 'motorcycle' || cls === 'supercar' || cls === 'helicopter'),
        this.isSoftwareGl
      );
      if (cls === 'helicopter') {
        const padY = vx < -70 ? 1.4 : 0.14;
        v.y = padY;
        v.group.position.y = padY;
        if (v.heli) v.heli.onSurfaceY = padY;
      }
      this.scene.add(v.group);
      this.vehicles.push(v);
    }

    // Ambient City Traffic Cruisers
    const trafficPalette = ['#c7c4bc', '#263445', '#4b4e54', '#7a332b', '#2b473a', '#1c1e22'];
    const trafficClasses: VehicleClass[] = ['sedan', 'coupe', 'suv', 'pickup', 'muscle'];
    const lanes: { axis: 'x' | 'z'; coord: number; dir: 1 | -1; pos: number }[] = [
      { axis: 'z', coord: -64, dir: 1, pos: -80 },
      { axis: 'z', coord: -64, dir: -1, pos: 55 },
      { axis: 'z', coord: -12, dir: 1, pos: -30 },
      { axis: 'z', coord: 34, dir: -1, pos: 80 },
      { axis: 'x', coord: 0, dir: 1, pos: -20 },
      { axis: 'x', coord: -64, dir: -1, pos: 60 },
      { axis: 'x', coord: 68, dir: 1, pos: 10 },
      { axis: 'x', coord: -120, dir: 1, pos: -30 },
    ];

    lanes.forEach((ln, i) => {
      const laneOffset = ln.dir * 2.8;
      const vx = ln.axis === 'z' ? ln.coord + laneOffset : ln.pos;
      const vz = ln.axis === 'z' ? ln.pos : ln.coord - laneOffset;
      const yaw =
        ln.axis === 'z'
          ? ln.dir === 1
            ? 0
            : Math.PI
          : ln.dir === 1
          ? Math.PI * 0.5
          : -Math.PI * 0.5;
      const v = createVehicleEntity(
        this.nextVehicleId++,
        trafficClasses[i % trafficClasses.length],
        vx,
        vz,
        yaw,
        trafficPalette[i % trafficPalette.length],
        'traffic',
        this.textures.contactShadow,
        false,
        this.isSoftwareGl
      );
      v.trafficAxis = ln.axis;
      v.trafficDir = ln.dir;
      v.trafficLaneCoord = ln.coord;
      this.scene.add(v.group);
      this.vehicles.push(v);
    });
  }

  private spawnPedestrians() {
    const hairOpts: CharacterAppearance['hairStyle'][] = ['fade', 'slick', 'waves', 'buzz'];
    const jacketOpts: CharacterAppearance['jacketStyle'][] = ['bomber', 'blazer', 'henley', 'overshirt'];
    const pantOpts: CharacterAppearance['pantsStyle'][] = ['indigo_jeans', 'charcoal_chinos', 'sand_tailored'];

    const spots: [number, number][] = [
      [-73, -65], [-73, -25], [-73, 18], [-73, 62],
      [-56, -42], [-56, 8],
      [-20, -42], [4, -18], [4, 24],
      [42, -32], [42, 12],
      [14, 96], [78, -42], [-24, 154],
    ];

    spots.forEach(([px, pz], idx) => {
      const app: CharacterAppearance = {
        skinTone: SKIN_TONES[idx % SKIN_TONES.length].hex,
        hairStyle: hairOpts[idx % hairOpts.length],
        hairColor: HAIR_COLORS[(idx * 2) % HAIR_COLORS.length].hex,
        beardStyle: idx % 3 === 0 ? 'clean' : 'stubble',
        jacketStyle: jacketOpts[idx % jacketOpts.length],
        jacketColor: JACKET_COLORS[(idx * 3) % JACKET_COLORS.length].hex,
        pantsStyle: pantOpts[idx % pantOpts.length],
        shoesStyle: idx % 2 === 0 ? 'white_lowtops' : 'black_runners',
        accessory: idx % 4 === 0 ? 'aviators' : 'none',
      };
      const rig = new HumanCharacterRig(app, this.textures.contactShadow, false);
      const y = this.world.groundHeightAt(px, pz);
      rig.root.position.set(px, y, pz);
      this.scene.add(rig.root);
      this.npcs.push({
        rig,
        x: px,
        z: pz,
        yaw: Math.random() * Math.PI * 2,
        speed: 1.4 + Math.random() * 0.6,
        health: 60,
        kind: 'pedestrian',
        state: idx % 5 === 0 ? 'idle' : 'walk',
        timer: 2 + Math.random() * 4,
        shootCooldown: 0,
        homeX: px,
        homeZ: pz,
      });
    });
  }

  private buildMissionStartMarkers() {
    for (const m of MISSIONS) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.5, 2.0, 24),
        new THREE.MeshBasicMaterial({
          color: m.type === 'finale' ? '#d9534f' : '#e5a345',
          side: THREE.DoubleSide,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08;
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.MeshStandardMaterial({
          color: m.type === 'finale' ? '#e86a58' : '#f0b865',
          emissive: m.type === 'finale' ? '#d9483b' : '#d99b43',
          emissiveIntensity: 1.4,
          metalness: 0.4,
          roughness: 0.25,
        })
      );
      orb.position.y = 1.35;
      g.add(ring, orb);
      g.position.set(m.startPos.x, 0, m.startPos.z);
      this.scene.add(g);
      this.startMarkers.push({ mission: m, mesh: g });
    }
  }

  private buildCollectibles() {
    const caseMat = new THREE.MeshStandardMaterial({
      color: '#d4a349',
      metalness: 0.85,
      roughness: 0.25,
      emissive: '#8f641c',
      emissiveIntensity: 0.6,
    });
    const latchMat = new THREE.MeshStandardMaterial({ color: '#1b1d21', metalness: 0.8, roughness: 0.3 });

    COLLECTIBLE_COORDS.forEach((c, idx) => {
      const done = this.collectedIds.includes(idx);
      const grp = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.48, 0.22), caseMat);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.08), latchMat);
      handle.position.y = 0.28;
      grp.add(body, handle);
      const baseY = c.x < -100 && Math.abs(c.z - 36) < 6 ? 1.45 : this.world.groundHeightAt(c.x, c.z);
      grp.position.set(c.x, baseY + 0.85, c.z);
      grp.visible = !done;
      this.scene.add(grp);
      this.collectibles.push({ id: idx, x: c.x, z: c.z, mesh: grp, collected: done });
    });
  }

  private buildSparkPool() {
    const geo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffcc78' });
    for (let i = 0; i < 36; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparks.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0 });
    }
  }

  private spawnSparks(x: number, y: number, z: number, count = 8) {
    let spawned = 0;
    for (const s of this.sparks) {
      if (s.life <= 0) {
        s.life = 0.35 + Math.random() * 0.25;
        s.mesh.visible = true;
        s.mesh.position.set(x, y, z);
        s.vx = (Math.random() - 0.5) * 9;
        s.vy = 2 + Math.random() * 5;
        s.vz = (Math.random() - 0.5) * 9;
        spawned++;
        if (spawned >= count) break;
      }
    }
  }

  private attachPlayerWeapon(id: WeaponId) {
    if (this.playerWeaponGroup) {
      this.playerRig.weaponSocket.remove(this.playerWeaponGroup);
    }
    this.playerWeaponGroup = buildWeaponMesh(id);
    this.playerRig.weaponSocket.add(this.playerWeaponGroup);
  }

  // Public Controls called from React HUD
  public startNewGame() {
    this.money = 4500;
    this.completedMissions = [];
    this.collectedIds = [];
    this.collectibles.forEach((c) => {
      c.collected = false;
      c.mesh.visible = true;
    });
    this.respawnPlayer(false);
    this.phase = 'playing';
    this.audio.unlock();
    this.showBanner('WELCOME TO SUNSET BAY', 'Explore the coast or follow gold markers for jobs.');
    this.saveGame();
    this.requestPointerLock();
    this.emitHud();
  }

  public continueGame() {
    this.phase = 'playing';
    this.audio.unlock();
    this.showBanner('AFTERHOURS', 'Returned to Sunset Bay.');
    this.requestPointerLock();
    this.emitHud();
  }

  public setPhase(next: GamePhase) {
    this.phase = next;
    if (next === 'playing') {
      this.audio.unlock();
    } else if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.emitHud();
  }

  public requestPointerLock() {
    if (this.phase === 'playing' && !this.pointerLocked) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // fallback drag look still works seamlessly
      }
    }
  }

  public updateSettings(next: GameSettings) {
    this.settings = { ...next };
    this.applyAtmosphereSettings();
    this.audio.setConfig(this.settings.masterVolume, this.settings.musicEnabled, this.audioMuted);
    this.saveGame();
    this.emitHud();
  }

  public toggleMute(): boolean {
    this.audioMuted = !this.audioMuted;
    this.audio.setConfig(this.settings.masterVolume, this.settings.musicEnabled, this.audioMuted);
    return this.audioMuted;
  }

  public getSettings(): GameSettings {
    return { ...this.settings };
  }

  public getAppearance(): CharacterAppearance {
    return { ...this.appearance };
  }

  public updateAppearance(next: CharacterAppearance) {
    this.appearance = { ...next };
    this.playerRig.applyAppearance(next);
    this.saveGame();
  }

  public getWeaponAmmo() {
    return this.weaponAmmo;
  }

  public selectWeapon(id: WeaponId) {
    if (this.equippedWeapon === id) return;
    this.equippedWeapon = id;
    this.isReloading = false;
    this.attachPlayerWeapon(id);
    this.emitHud();
  }

  public refillAllAmmo() {
    const cost = 450;
    if (this.money < cost) return;
    this.money -= cost;
    for (const w of WEAPON_ORDER) {
      const spec = WEAPONS[w];
      this.weaponAmmo[w] = { mag: spec.magSize, reserve: spec.magSize * 5 };
    }
    this.audio.playReload();
    this.saveGame();
    this.emitHud();
  }

  public spawnGarageVehicle(vehicleClass: VehicleClass, colorHex: string) {
    const gLoc =
      this.nearGarageIndex >= 0
        ? GARAGE_LOCATIONS[this.nearGarageIndex]
        : GARAGE_LOCATIONS[0];

    this.favoriteVehicle = vehicleClass;
    this.favoriteVehicleColor = colorHex;

    if (this.activeVehicle) {
      this.forceDetachVehicle();
    }

    let spawnX = vehicleClass === 'yacht' ? -98 : gLoc.x;
    let spawnY = vehicleClass === 'yacht' ? -0.35 : 0;
    let spawnZ = vehicleClass === 'yacht' ? 29.0 : gLoc.z;
    const spawnYaw = vehicleClass === 'yacht' ? -Math.PI * 0.5 : 0;
    let deliveryLabel = 'Delivered from Garage';

    if (vehicleClass === 'helicopter') {
      // Deliver helicopter cleanly onto the nearest ground/marina helipad (never inside a building!)
      const groundPads = HELIPAD_ZONES.filter((p) => p.y < 5);
      let chosen = groundPads[0] ?? HELIPAD_ZONES[0];
      let bestDist = Infinity;
      for (const pad of groundPads) {
        const d = Math.hypot(this.playerX - pad.x, this.playerZ - pad.z);
        if (d < bestDist) {
          bestDist = d;
          chosen = pad;
        }
      }
      spawnX = chosen.x;
      spawnY = chosen.y;
      spawnZ = chosen.z;
      deliveryLabel = `Delivered to ${chosen.name}`;
    }

    const v = createVehicleEntity(
      this.nextVehicleId++,
      vehicleClass,
      spawnX,
      spawnZ,
      spawnYaw,
      colorHex,
      'parked',
      this.textures.contactShadow,
      !this.isSoftwareGl,
      this.isSoftwareGl
    );
    if (vehicleClass === 'helicopter') {
      v.y = spawnY;
      v.group.position.y = spawnY;
      if (v.heli) v.heli.onSurfaceY = spawnY;
    }
    this.scene.add(v.group);
    this.vehicles.push(v);
    this.enterVehicle(v);
    this.phase = 'playing';
    this.showBanner(v.spec.name.toUpperCase(), deliveryLabel);
    this.saveGame();
    this.requestPointerLock();
    this.emitHud();
  }

  public setTouchInput(patch: Partial<TouchInputState>) {
    this.touchInput = { ...this.touchInput, ...patch };
  }

  public applyTouchLook(dx: number, dy: number) {
    if (this.phase !== 'playing') return;
    const sens = 0.0042 * this.settings.mouseSensitivity;
    this.camYaw -= dx * sens;
    const minPitch = this.activeVehicle?.spec.id === 'helicopter' ? -0.35 : -0.22;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens, minPitch, 1.02);
  }

  public triggerActionButton() {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.handleInteract();
  }

  public triggerReloadAction() {
    if (this.phase !== 'playing') return;
    this.triggerReload();
  }

  public toggleVehicleLights() {
    if (this.activeVehicle) {
      this.activeVehicle.headlightsOn = !this.activeVehicle.headlightsOn;
      this.emitHud();
    }
  }

  public startMissionById(missionId: string) {
    const m = MISSIONS.find((x) => x.id === missionId);
    if (!m) return;
    this.beginMission(m);
    this.phase = 'playing';
    this.requestPointerLock();
    this.emitHud();
  }

  public abandonMission() {
    if (!this.activeMission) return;
    this.cleanupMissionActors();
    this.activeMission = null;
    this.activeStageIndex = 0;
    this.currentGpsRoute = [];
    this.currentGpsInstruction = null;
    this.missionBeacon.visible = false;
    this.gpsArrowsMesh.visible = false;
    this.showBanner('JOB CANCELED', 'Open Map [M] anytime to pick a new job.');
    this.emitHud();
  }

  private applyAtmosphereSettings() {
    this.atmosphere.setSettings(
      this.settings.timePreset,
      this.settings.dynamicTime,
      this.settings.weather,
      this.settings.dynamicWeather,
      this.settings.shadowsEnabled,
      this.isSoftwareGl
    );
  }

  private showBanner(title: string, subtitle: string) {
    this.bannerTitle = title;
    this.bannerSubtitle = subtitle;
    this.bannerTimer = 4.2;
  }

  private bindEvents() {
    const onResize = () => {
      if (this.disposed) return;
      const r = this.container.getBoundingClientRect();
      const w = Math.max(r.width, 320);
      const h = Math.max(r.height, 240);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(onResize);
      this.resizeObserver.observe(this.container);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'Tab' || (this.phase === 'playing' && code === 'Space')) e.preventDefault();

      if (this.phase === 'title') {
        if (code === 'Enter' || code === 'Space') {
          if (this.hasSaveData()) this.continueGame();
          else this.startNewGame();
        }
        return;
      }

      if (code === 'Escape') {
        if (this.phase === 'playing') this.setPhase('paused');
        else if (
          this.phase === 'paused' ||
          this.phase === 'inventory' ||
          this.phase === 'garage' ||
          this.phase === 'map'
        ) {
          this.setPhase('playing');
        }
        return;
      }

      if (code === 'Tab') {
        if (this.phase === 'playing') this.setPhase('inventory');
        else if (this.phase === 'inventory') this.setPhase('playing');
        return;
      }

      if (code === 'KeyM') {
        if (this.phase === 'playing') this.setPhase('map');
        else if (this.phase === 'map') this.setPhase('playing');
        return;
      }

      if (this.phase !== 'playing') return;

      this.keys.add(code);

      if (code === 'KeyE') {
        this.handleInteract();
      } else if (code === 'KeyR') {
        this.triggerReload();
      } else if (code === 'KeyL' && this.activeVehicle) {
        this.activeVehicle.headlightsOn = !this.activeVehicle.headlightsOn;
      } else if (code === 'Digit1') this.selectWeapon('pistol');
      else if (code === 'Digit2') this.selectWeapon('revolver');
      else if (code === 'Digit3') this.selectWeapon('smg');
      else if (code === 'Digit4') this.selectWeapon('rifle');
      else if (code === 'Digit5') this.selectWeapon('shotgun');
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => {
      this.keys.clear();
      this.mouseDown = false;
      this.isDraggingLook = false;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (this.phase !== 'playing') return;
      this.audio.unlock();
      if (e.button === 0) {
        if (!this.pointerLocked) {
          this.requestPointerLock();
          this.isDraggingLook = true;
          this.lastPointerX = e.clientX;
          this.lastPointerY = e.clientY;
        }
        this.mouseDown = true;
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        this.mouseDown = false;
        this.isDraggingLook = false;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.phase !== 'playing') return;
      const sens = 0.0022 * this.settings.mouseSensitivity;
      const minPitch = this.activeVehicle?.spec.id === 'helicopter' ? -0.35 : -0.22;
      if (this.pointerLocked) {
        this.camYaw -= e.movementX * sens;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * sens, minPitch, 1.02);
      } else if (this.isDraggingLook) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.camYaw -= dx * sens * 1.4;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * sens * 1.4, minPitch, 1.02);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (this.phase !== 'playing') return;
      this.settings.cameraDistance = THREE.MathUtils.clamp(
        this.settings.cameraDistance + Math.sign(e.deltaY) * 0.45,
        3.5,
        9.5
      );
    };

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
      this.emitHud();
    };

    window.addEventListener('resize', onResize);
    document.addEventListener('fullscreenchange', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    this.renderer.domElement.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    this.renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
    document.addEventListener('pointerlockchange', onPointerLockChange);

    // Store cleanup on instance
    this.cleanupListeners = () => {
      this.resizeObserver?.disconnect();
      this.resizeObserver = null;
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      this.renderer.domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      this.renderer.domElement.removeEventListener('wheel', onWheel);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    };
  }

  private cleanupListeners: () => void = () => {};

  private handleInteract() {
    if (this.activeVehicle) {
      this.exitVehicle();
      return;
    }

    if (this.seatedSpot) {
      this.standUpFromBench();
      return;
    }

    // 1. Check nearby Garage
    const gIdx = this.findNearestGarage();
    if (gIdx >= 0) {
      this.nearGarageIndex = gIdx;
      this.setPhase('garage');
      return;
    }

    // 2. Check Boutique
    if (Math.hypot(this.playerX - BOUTIQUE_LOCATION.x, this.playerZ - BOUTIQUE_LOCATION.z) < 4.2) {
      this.setPhase('inventory');
      return;
    }

    // 3. Check Mission Start Marker
    if (!this.activeMission) {
      for (const sm of this.startMarkers) {
        const d = Math.hypot(
          this.playerX - sm.mission.startPos.x,
          this.playerZ - sm.mission.startPos.z
        );
        if (d < 4.5) {
          this.beginMission(sm.mission);
          return;
        }
      }
    }

    // 4. Sit at Ocean Overlook or Sunset Lounge Booth
    const seat = this.findNearestSeat(2.6);
    if (seat) {
      this.sitOnBench(seat);
      return;
    }

    // 5. Enter nearest Vehicle
    const car = this.findNearestVehicle(4.2);
    if (car) {
      this.enterVehicle(car);
    }
  }

  private findNearestGarage(): number {
    for (let i = 0; i < GARAGE_LOCATIONS.length; i++) {
      const g = GARAGE_LOCATIONS[i];
      if (Math.hypot(this.playerX - g.x, this.playerZ - g.z) < 5.0) return i;
    }
    return -1;
  }

  private findNearestSeat(maxDist: number): SeatingSpot | null {
    let best: SeatingSpot | null = null;
    let bestD = maxDist;
    for (const s of this.world.seatingSpots) {
      const d = Math.hypot(this.playerX - s.x, this.playerZ - s.z);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  private findNearestVehicle(maxDist: number): VehicleEntity | null {
    let best: VehicleEntity | null = null;
    let bestD = Infinity;
    for (const v of this.vehicles) {
      const limit =
        v.spec.id === 'yacht'
          ? Math.max(maxDist, 7.5)
          : v.spec.id === 'helicopter'
          ? Math.max(maxDist, 6.2)
          : maxDist;
      const d = Math.hypot(this.playerX - v.x, this.playerZ - v.z);
      if (d < limit && Math.abs(this.playerY - v.y) < 3.6 && d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private resolveCircleColliders(x: number, z: number, radius: number, y = this.playerY): [number, number] {
    let rx = x;
    let rz = z;
    for (const box of this.world.colliders) {
      if ((box.minY ?? 0) > y + 1.8 || box.height <= y + 0.15) continue;
      const cx = THREE.MathUtils.clamp(rx, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(rz, box.minZ, box.maxZ);
      const dx = rx - cx;
      const dz = rz - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < radius * radius) {
        const d = Math.sqrt(dSq) || 0.001;
        rx += (dx / d) * (radius - d);
        rz += (dz / d) * (radius - d);
      }
    }
    return [rx, rz];
  }

  private hasLineOfSight(x1: number, z1: number, x2: number, z2: number): boolean {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.2) return true;
    const steps = Math.min(18, Math.ceil(dist / 2.2));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = x1 + dx * t;
      const sz = z1 + dz * t;
      for (const box of this.world.colliders) {
        if (
          (box.minY ?? 0) < 2.2 &&
          box.height >= 2.0 &&
          sx >= box.minX &&
          sx <= box.maxX &&
          sz >= box.minZ &&
          sz <= box.maxZ
        ) {
          return false;
        }
      }
    }
    return true;
  }

  private enterVehicle(v: VehicleEntity) {
    if (this.seatedSpot) this.standUpFromBench();
    if (v.occupiedByNpc && v.role === 'traffic') {
      this.addCrimeHeat(25, 1);
    }
    if (v.role === 'police') {
      this.addCrimeHeat(45, 2);
    }
    v.occupiedByNpc = false;
    v.role = 'player';
    this.activeVehicle = v;
    if (this.playerWeaponGroup) this.playerWeaponGroup.visible = false;

    // Attach character rig locally to vehicle bodyGroup so suspension & bike lean match 1:1
    v.bodyGroup.add(this.playerRig.root);
    this.playerRig.root.position.copy(v.seatOffset);
    this.playerRig.root.rotation.set(0, 0, 0);
    this.playerRig.root.scale.setScalar(
      v.spec.id === 'supercar' ? 0.88 : v.spec.id === 'helicopter' ? 0.92 : 1.0
    );
    this.playerRig.updateAnimation(0.016, {
      speed: 0,
      isSprinting: false,
      isGrounded: true,
      isAiming: false,
      twoHandedWeapon: false,
      recoilKick: 0,
      isReloading: false,
      seated: true,
      seatMode: v.spec.id === 'motorcycle' ? 'bike' : 'car',
      time: this.elapsed,
    });

    this.audio.playChime();
    if (v.spec.id === 'helicopter') {
      this.camPitch = 0.24;
      this.showBanner(
        v.spec.name.toUpperCase(),
        'Spooling rotors · [Space] Ascend · [Ctrl] Descend · [Shift] Boost'
      );
    } else {
      this.showBanner(v.spec.name.toUpperCase(), v.spec.subtitle);
    }
  }

  private forceDetachVehicle() {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    this.activeVehicle = null;
    v.role = 'parked';
    this.scene.add(this.playerRig.root);
    this.playerRig.root.scale.setScalar(1.0);
    if (this.playerWeaponGroup) this.playerWeaponGroup.visible = true;
  }

  private exitVehicle() {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;

    if (v.spec.id === 'helicopter') {
      if (!v.heli?.landedSafe) {
        this.showBanner(
          'LAND SAFELY FIRST',
          'Touch down slowly on ground or a helipad before exiting.'
        );
        this.emitHud();
        return;
      }
      this.activeVehicle = null;
      v.role = 'parked';
      const sideX = Math.cos(v.yaw) * 2.35;
      const sideZ = -Math.sin(v.yaw) * 2.35;
      const [safeX, safeZ] = this.resolveCircleColliders(v.x + sideX, v.z + sideZ, 0.44, v.y);
      this.playerX = safeX;
      this.playerZ = safeZ;
      this.playerY = this.getPlayerGroundHeight(this.playerX, this.playerZ, v.y + 0.6);
      this.playerVy = 0;
      this.playerGrounded = true;
      this.playerYaw = v.yaw;
      this.scene.add(this.playerRig.root);
      this.playerRig.root.scale.setScalar(1.0);
      this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
      this.playerRig.root.rotation.set(0, this.playerYaw, 0);
      if (this.playerWeaponGroup) this.playerWeaponGroup.visible = true;
      this.emitHud();
      return;
    }

    this.activeVehicle = null;
    v.role = 'parked';

    if (v.spec.id === 'yacht') {
      if (v.x >= -134 && v.x <= -73 && Math.abs(v.z - 36) < 12.5) {
        this.playerX = THREE.MathUtils.clamp(v.x, -128, -77);
        this.playerZ = v.z < 36 ? 33.4 : 38.6;
        this.playerY = 1.38;
      } else if (v.x >= -106) {
        this.playerX = -87.2;
        this.playerZ = THREE.MathUtils.clamp(v.z, -165, 215);
        this.playerY = this.getPlayerGroundHeight(this.playerX, this.playerZ);
      } else {
        this.playerX = -102;
        this.playerZ = 34.0;
        this.playerY = 1.38;
        this.showBanner('RETURNED TO MARINA PIER', 'Yacht anchored offshore');
      }
      this.playerYaw = v.yaw;
    } else {
      const sideDist = v.spec.id === 'motorcycle' ? 1.15 : v.spec.width * 0.78 + 0.65;
      const sideX = Math.cos(v.yaw) * sideDist;
      const sideZ = -Math.sin(v.yaw) * sideDist;
      const [safeX, safeZ] = this.resolveCircleColliders(v.x + sideX, v.z + sideZ, 0.44);
      this.playerX = safeX;
      this.playerZ = safeZ;
      this.playerY = this.getPlayerGroundHeight(this.playerX, this.playerZ);
      this.playerYaw = v.yaw;
    }

    this.scene.add(this.playerRig.root);
    this.playerRig.root.scale.setScalar(1.0);
    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    if (this.playerWeaponGroup) this.playerWeaponGroup.visible = true;
  }

  private isPointClear(x: number, z: number, radius: number): boolean {
    for (const box of this.world.colliders) {
      if ((box.minY ?? 0) > 1.8) continue;
      const cx = THREE.MathUtils.clamp(x, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(z, box.minZ, box.maxZ);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < radius * radius) {
        return false;
      }
    }
    return true;
  }

  private getPlayerGroundHeight(x: number, z: number, curY = 0): number {
    // Elevated Landing Surfaces & Rooftop Helipads (only if player is near or above surface elevation)
    let surfaceY = -99;
    for (const s of this.world.landingSurfaces) {
      if (curY < s.y - 1.15) continue;
      const inside =
        s.shape === 'circle'
          ? Math.hypot(x - s.x, z - s.z) <= (s.radius ?? 7)
          : Math.abs(x - s.x) <= (s.w ?? 12) * 0.5 && Math.abs(z - s.z) <= (s.d ?? 12) * 0.5;
      if (inside && s.y > surfaceY) {
        surfaceY = s.y;
      }
    }

    for (const box of this.world.colliders) {
      if (box.height < 4.0) continue;
      if (box.maxX - box.minX < 7.5 || box.maxZ - box.minZ < 7.5) continue;
      if (curY < box.height - 1.15) continue;
      if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ && box.height > surfaceY) {
        surfaceY = box.height;
      }
    }

    // Marina Bay Helipad connector ramp (boardwalk x=-74.2, y=0.26 -> pad x=-78.8, y=1.4)
    if (x >= -79.2 && x <= -74.0 && Math.abs(z + 24) < 2.3) {
      const t = THREE.MathUtils.clamp((x - -79.2) / 5.2, 0, 1);
      surfaceY = Math.max(surfaceY, THREE.MathUtils.lerp(1.4, 0.26, t));
    }

    // Elevated Marina Pier
    if (x >= -131 && x <= -75.8 && Math.abs(z - 36) < 3.6) {
      surfaceY = Math.max(surfaceY, 1.38);
    }
    // Sloped wooden boarding ramp from boardwalk (x=-71.5, y=0.26) up to pier (x=-75.8, y=1.38)
    if (x > -75.8 && x <= -71.5 && Math.abs(z - 36) < 3.0) {
      const t = THREE.MathUtils.clamp((x - -75.8) / 4.3, 0, 1);
      surfaceY = Math.max(surfaceY, THREE.MathUtils.lerp(1.38, 0.26, t));
    }
    // Pacific Sunset Overlook Cedar Deck + Beach/Boardwalk Steps
    if (z >= 2.8 && z <= 13.2 && x >= -82.6 && x <= -75.5) {
      surfaceY = Math.max(surfaceY, 0.34);
    }
    if (z >= 5.9 && z <= 10.1 && x >= -83.4 && x < -82.6) {
      const t = THREE.MathUtils.clamp((x - -83.4) / 0.8, 0, 1);
      surfaceY = Math.max(surfaceY, THREE.MathUtils.lerp(this.world.groundHeightAt(x, z), 0.34, t));
    }
    if (z >= 5.9 && z <= 10.1 && x > -75.5 && x <= -74.7) {
      const t = THREE.MathUtils.clamp((x - -75.5) / 0.8, 0, 1);
      surfaceY = Math.max(surfaceY, THREE.MathUtils.lerp(0.34, 0, t));
    }
    // Boardwalk deck level
    if (x >= -77.6 && x <= -71.3 && z >= -130 && z <= 160) {
      surfaceY = Math.max(surfaceY, 0.26);
    }

    const terrainY = this.world.groundHeightAt(x, z);
    return Math.max(surfaceY, terrainY);
  }

  private sitOnBench(spot: SeatingSpot) {
    this.seatedSpot = spot;
    this.isReloading = false;
    this.mouseDown = false;
    this.playerX = spot.x;
    this.playerY = spot.y;
    this.playerZ = spot.z;
    this.playerVy = 0;
    this.playerGrounded = true;
    this.playerYaw = spot.yaw;
    if (this.playerWeaponGroup) this.playerWeaponGroup.visible = false;

    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    this.playerRig.updateAnimation(0.016, {
      speed: 0,
      isSprinting: false,
      isGrounded: true,
      isAiming: false,
      twoHandedWeapon: false,
      recoilKick: 0,
      isReloading: false,
      seated: true,
      seatMode: 'bench',
      time: this.elapsed,
    });

    // Gently frame camera behind the seat toward the scenic vista
    this.camYaw = spot.yaw + Math.PI;
    this.camPitch = 0.14;
    this.audio.playChime();
    this.showBanner(spot.label.toUpperCase(), 'Take in the view · Press [E] or move to stand up');
    this.emitHud();
  }

  private standUpFromBench() {
    if (!this.seatedSpot) return;
    const spot = this.seatedSpot;
    this.seatedSpot = null;

    const candidates: [number, number][] = [
      [spot.x + Math.sin(spot.yaw) * 1.1, spot.z + Math.cos(spot.yaw) * 1.1],
      [spot.x + Math.cos(spot.yaw) * 1.5, spot.z - Math.sin(spot.yaw) * 1.5],
      [spot.x - Math.cos(spot.yaw) * 1.5, spot.z + Math.sin(spot.yaw) * 1.5],
      [spot.x - Math.sin(spot.yaw) * 1.1, spot.z - Math.cos(spot.yaw) * 1.1],
    ];
    let pickX = candidates[0][0];
    let pickZ = candidates[0][1];
    for (const [cx, cz] of candidates) {
      if (this.isPointClear(cx, cz, 0.44)) {
        pickX = cx;
        pickZ = cz;
        break;
      }
    }

    const [safeX, safeZ] = this.resolveCircleColliders(pickX, pickZ, 0.44);
    this.playerX = safeX;
    this.playerZ = safeZ;
    this.playerY = this.getPlayerGroundHeight(this.playerX, this.playerZ);
    this.playerVy = 0;
    this.playerGrounded = true;

    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    if (this.playerWeaponGroup) this.playerWeaponGroup.visible = true;
    this.emitHud();
  }

  private triggerReload() {
    if (this.activeVehicle || this.seatedSpot || this.isReloading) return;
    const spec = WEAPONS[this.equippedWeapon];
    const ammo = this.weaponAmmo[this.equippedWeapon];
    if (ammo.mag >= spec.magSize || ammo.reserve <= 0) return;
    this.isReloading = true;
    this.reloadTimer = spec.reloadTime;
    this.audio.playReload();
  }

  private addCrimeHeat(amount: number, minStars = 1) {
    this.wantedHeat += amount;
    if (this.wantedLevel < minStars) {
      this.wantedLevel = minStars;
    } else if (this.wantedHeat >= 100 && this.wantedLevel < 5) {
      this.wantedLevel++;
      this.wantedHeat = 0;
    }
    this.wantedCooldown = 14 + this.wantedLevel * 4;
  }

  private registerPersonKilled(isPolice: boolean) {
    this.killCount++;
    if (isPolice) {
      if (this.wantedLevel > 0 || this.killCount >= 2) {
        this.addCrimeHeat(60, Math.min(5, Math.max(1, this.wantedLevel + 1)));
      }
      return;
    }
    if (this.killCount >= 2) {
      if (this.wantedLevel === 0) {
        this.addCrimeHeat(40, 1);
      } else {
        this.addCrimeHeat(45, Math.min(5, this.wantedLevel + (this.killCount % 2 === 0 ? 1 : 0)));
      }
    }
  }

  private cleanupMissionActors() {
    if (this.taxiPassengerRig) {
      this.scene.remove(this.taxiPassengerRig.root);
      this.taxiPassengerRig.dispose();
      this.taxiPassengerRig = null;
    }
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (this.npcs[i].kind === 'enemy') {
        this.scene.remove(this.npcs[i].rig.root);
        this.npcs[i].rig.dispose();
        this.npcs.splice(i, 1);
      }
    }
  }

  private spawnTaxiPassenger(x: number, z: number) {
    if (this.taxiPassengerRig) {
      this.scene.remove(this.taxiPassengerRig.root);
      this.taxiPassengerRig.dispose();
      this.taxiPassengerRig = null;
    }
    const app: CharacterAppearance = {
      skinTone: SKIN_TONES[1].hex,
      hairStyle: 'waves',
      hairColor: HAIR_COLORS[2].hex,
      beardStyle: 'clean',
      jacketStyle: 'blazer',
      jacketColor: '#ded8cc',
      pantsStyle: 'indigo_jeans',
      shoesStyle: 'white_lowtops',
      accessory: 'aviators',
    };
    const rig = new HumanCharacterRig(app, this.textures.contactShadow, false);
    const px = x + 1.8;
    const pz = z;
    rig.root.position.set(px, this.getPlayerGroundHeight(px, pz), pz);
    rig.root.rotation.y = -Math.PI * 0.5;
    this.scene.add(rig.root);
    this.taxiPassengerRig = rig;
  }

  private beginMission(m: MissionObjective) {
    this.cleanupMissionActors();
    this.activeMission = m;
    this.activeStageIndex = 0;
    this.gpsUpdateTimer = 0;
    this.showBanner(m.title.toUpperCase(), m.stages[0].label);
    this.audio.playChime();
    this.setupMissionStage();
  }

  private setupMissionStage() {
    if (!this.activeMission) return;
    const stage = this.activeMission.stages[this.activeStageIndex];
    if (!stage) return;

    if (this.taxiPassengerRig) {
      this.scene.remove(this.taxiPassengerRig.root);
      this.taxiPassengerRig.dispose();
      this.taxiPassengerRig = null;
    }

    if (
      this.activeMission.type === 'taxi' &&
      stage.kind === 'goto' &&
      stage.targetPos &&
      stage.label.startsWith('Pick up')
    ) {
      this.spawnTaxiPassenger(stage.targetPos.x, stage.targetPos.z);
    }

    if (stage.kind === 'eliminate' && stage.targetPos) {
      if (this.activeMission.id === 'sunset_lounge_debt') {
        this.spawnSyndicateAtPoints([
          [52.5, -43.5],
          [57.2, -39.5],
          [63.2, -38.8],
          [64.8, -44.2],
        ]);
      } else {
        this.spawnSyndicateEnemies(stage.targetPos.x, stage.targetPos.z, this.activeMission.type === 'finale' ? 5 : 3);
      }
      if (this.activeMission.id === 'midnight_repo') {
        const targetCar = createVehicleEntity(
          this.nextVehicleId++,
          'supercar',
          stage.targetPos.x + 6,
          stage.targetPos.z - 4,
          Math.PI * 0.4,
          '#c9562b',
          'mission_target',
          this.textures.contactShadow,
          !this.isSoftwareGl,
          this.isSoftwareGl
        );
        this.scene.add(targetCar.group);
        this.vehicles.push(targetCar);
      }
    } else if (stage.kind === 'escape_wanted') {
      this.addCrimeHeat(80, 3);
    }
  }

  private spawnSyndicateAtPoints(points: [number, number][]) {
    points.forEach(([ex, ez], i) => {
      const app: CharacterAppearance = {
        skinTone: SKIN_TONES[i % SKIN_TONES.length].hex,
        hairStyle: 'slick',
        hairColor: '#171717',
        beardStyle: 'stubble',
        jacketStyle: 'moto',
        jacketColor: '#222428',
        pantsStyle: 'charcoal_chinos',
        shoesStyle: 'black_runners',
        accessory: 'aviators',
      };
      const rig = new HumanCharacterRig(app, this.textures.contactShadow, false);
      const wMesh = buildWeaponMesh(i % 2 === 0 ? 'smg' : 'pistol');
      rig.weaponSocket.add(wMesh);
      rig.root.position.set(ex, this.world.groundHeightAt(ex, ez), ez);
      this.scene.add(rig.root);
      this.npcs.push({
        rig,
        x: ex,
        z: ez,
        yaw: -Math.PI * 0.5,
        speed: 3.1,
        health: 85,
        kind: 'enemy',
        state: 'combat',
        timer: 0,
        shootCooldown: 0.9 + Math.random() * 0.8,
        weaponMesh: wMesh,
        homeX: ex,
        homeZ: ez,
      });
    });
  }

  private spawnSyndicateEnemies(cx: number, cz: number, count: number) {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const [ex, ez] = this.resolveCircleColliders(
        cx + Math.cos(ang) * 5.5,
        cz + Math.sin(ang) * 5.5,
        0.5
      );
      const app: CharacterAppearance = {
        skinTone: SKIN_TONES[i % SKIN_TONES.length].hex,
        hairStyle: 'slick',
        hairColor: '#171717',
        beardStyle: 'stubble',
        jacketStyle: 'moto',
        jacketColor: '#222428',
        pantsStyle: 'charcoal_chinos',
        shoesStyle: 'black_runners',
        accessory: 'aviators',
      };
      const rig = new HumanCharacterRig(app, this.textures.contactShadow, false);
      const wMesh = buildWeaponMesh(i % 2 === 0 ? 'smg' : 'pistol');
      rig.weaponSocket.add(wMesh);
      rig.root.position.set(ex, this.world.groundHeightAt(ex, ez), ez);
      this.scene.add(rig.root);
      this.npcs.push({
        rig,
        x: ex,
        z: ez,
        yaw: ang + Math.PI,
        speed: 3.4,
        health: 85,
        kind: 'enemy',
        state: 'combat',
        timer: 0,
        shootCooldown: 0.9 + Math.random() * 0.8,
        weaponMesh: wMesh,
        homeX: cx,
        homeZ: cz,
      });
    }
  }

  private spawnPoliceOfficer(x: number, z: number) {
    const [ox, oz] = this.resolveCircleColliders(x, z, 0.5);
    const idx = this.npcs.length;
    const app: CharacterAppearance = {
      skinTone: SKIN_TONES[idx % SKIN_TONES.length].hex,
      hairStyle: 'buzz',
      hairColor: HAIR_COLORS[idx % HAIR_COLORS.length].hex,
      beardStyle: idx % 2 === 0 ? 'clean' : 'stubble',
      jacketStyle: 'overshirt',
      jacketColor: '#1a273d',
      pantsStyle: 'charcoal_chinos',
      shoesStyle: 'black_runners',
      accessory: idx % 2 === 0 ? 'aviators' : 'none',
    };
    const rig = new HumanCharacterRig(app, this.textures.contactShadow, false, true);
    const weaponId: WeaponId =
      this.wantedLevel >= 4 ? 'rifle' : this.wantedLevel >= 3 ? 'shotgun' : 'pistol';
    const wMesh = buildWeaponMesh(weaponId);
    rig.weaponSocket.add(wMesh);
    rig.root.position.set(ox, this.world.groundHeightAt(ox, oz), oz);
    this.scene.add(rig.root);
    this.npcs.push({
      rig,
      x: ox,
      z: oz,
      yaw: Math.atan2(this.playerX - ox, this.playerZ - oz),
      speed: 3.6,
      health: 55 + this.wantedLevel * 6,
      kind: 'police',
      state: 'combat',
      timer: 0,
      shootCooldown: 1.4 + Math.random() * 0.7,
      weaponMesh: wMesh,
      homeX: ox,
      homeZ: oz,
    });
  }

  private spawnPoliceUnit() {
    const road = CITY_ROADS[Math.floor(Math.random() * CITY_ROADS.length)];
    let px =
      road.axis === 'z'
        ? road.coord
        : THREE.MathUtils.clamp(this.playerX + (Math.random() > 0.5 ? 64 : -64), road.min, road.max);
    let pz =
      road.axis === 'z'
        ? THREE.MathUtils.clamp(this.playerZ + (Math.random() > 0.5 ? 64 : -64), road.min, road.max)
        : road.coord;
    if (Math.hypot(px - this.playerX, pz - this.playerZ) < 38) {
      px += 46;
    }

    const cruiser = createVehicleEntity(
      this.nextVehicleId++,
      'police',
      px,
      pz,
      Math.atan2(this.playerX - px, this.playerZ - pz),
      '#14171d',
      'police',
      this.textures.contactShadow,
      false,
      this.isSoftwareGl
    );
    cruiser.sirenActive = true;
    this.scene.add(cruiser.group);
    this.vehicles.push(cruiser);
  }

  private firePlayerWeapon() {
    if (this.isReloading || this.fireCooldown > 0 || this.activeVehicle || this.seatedSpot) return;
    const spec = WEAPONS[this.equippedWeapon];
    const ammo = this.weaponAmmo[this.equippedWeapon];
    if (ammo.mag <= 0) {
      this.triggerReload();
      return;
    }

    ammo.mag--;
    this.fireCooldown = 1 / spec.fireRate;
    this.recoilKick = Math.min(1, this.recoilKick + 0.65);
    this.camShake = Math.min(0.4, this.camShake + spec.recoil * 1.4);
    this.muzzleTimer = 0.05;
    this.audio.playGunshot(this.equippedWeapon);

    // Alert nearby pedestrians without immediately summoning police on first shots
    for (const n of this.npcs) {
      if (n.kind === 'pedestrian' && n.state !== 'dead') {
        if (Math.hypot(n.x - this.playerX, n.z - this.playerZ) < 34) {
          n.state = 'flee';
          n.timer = 6.0;
        }
      }
    }

    // Orient player along camera look yaw
    this.playerYaw = this.camYaw + Math.PI;

    // World aim ray from camera center
    this.camera.getWorldPosition(_rayOrigin);
    this.camera.getWorldDirection(_rayDir);

    const muzzlePos = _v1.set(
      this.playerX + Math.sin(this.playerYaw) * 0.6,
      this.playerY + 1.42,
      this.playerZ + Math.cos(this.playerYaw) * 0.6
    );
    this.muzzleLight.position.copy(muzzlePos);

    for (let p = 0; p < spec.pellets; p++) {
      const dir = _v2.copy(_rayDir);
      dir.x += (Math.random() - 0.5) * spec.spread;
      dir.y += (Math.random() - 0.5) * spec.spread;
      dir.z += (Math.random() - 0.5) * spec.spread;
      dir.normalize();

      const endPoint = new THREE.Vector3().copy(_rayOrigin).addScaledVector(dir, spec.range);
      let hitNpc: NpcEntity | null = null;
      let minT = spec.range;

      for (const n of this.npcs) {
        if (n.state === 'dead') continue;
        // Ray-sphere intersection against torso center
        const cx = n.x;
        const cy = this.world.groundHeightAt(n.x, n.z) + 1.15;
        const cz = n.z;
        const ocX = _rayOrigin.x - cx;
        const ocY = _rayOrigin.y - cy;
        const ocZ = _rayOrigin.z - cz;
        const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
        const c = ocX * ocX + ocY * ocY + ocZ * ocZ - 0.62 * 0.62;
        const disc = b * b - c;
        if (disc > 0) {
          const t = -b - Math.sqrt(disc);
          if (
            t > 1.5 &&
            t < minT &&
            this.hasLineOfSight(this.playerX, this.playerZ, n.x, n.z)
          ) {
            minT = t;
            hitNpc = n;
          }
        }
      }

      if (hitNpc) {
        endPoint.copy(_rayOrigin).addScaledVector(dir, minT);
        this.spawnSparks(endPoint.x, endPoint.y, endPoint.z, 6);
        hitNpc.health -= spec.damage;
        this.hitmarkerTimer = 0.14;
        if (hitNpc.kind === 'pedestrian') {
          hitNpc.state = 'flee';
          hitNpc.timer = 8;
        } else if (hitNpc.kind === 'police' && this.wantedLevel > 0) {
          this.addCrimeHeat(35, Math.min(5, Math.max(2, this.wantedLevel)));
        }
        if (hitNpc.health <= 0) {
          hitNpc.state = 'dead';
          hitNpc.rig.root.rotation.x = Math.PI * 0.48;
          hitNpc.rig.root.position.y = this.world.groundHeightAt(hitNpc.x, hitNpc.z) + 0.18;
          if (hitNpc.kind === 'enemy') {
            this.money += 180;
            this.registerPersonKilled(false);
          } else if (hitNpc.kind === 'police') {
            this.registerPersonKilled(true);
          } else {
            this.registerPersonKilled(false);
          }
        }
      }

      this.tracers.spawn(muzzlePos, endPoint);
    }

    if (ammo.mag === 0 && ammo.reserve > 0) {
      this.triggerReload();
    }
  }

  private damagePlayer(amount: number) {
    if (this.phase !== 'playing' || this.damageGraceTimer > 0) return;
    this.damageGraceTimer = 0.35;
    this.outOfCombatTimer = 5.0;
    this.damageFlash = 0.7;
    this.camShake = Math.min(0.5, this.camShake + 0.14);
    if (this.armor > 0) {
      const absorb = Math.min(this.armor, amount * 0.65);
      this.armor -= absorb;
      amount -= absorb;
    }
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.phase = 'wasted';
      if (document.pointerLockElement) document.exitPointerLock();
      this.emitHud();
    }
  }

  public respawnPlayer(penalty = true) {
    if (this.activeVehicle) this.forceDetachVehicle();
    this.seatedSpot = null;
    this.killCount = 0;
    this.health = 100;
    this.armor = 50;
    this.wantedLevel = 0;
    this.wantedHeat = 0;
    this.clearPoliceNpcs();
    if (penalty) this.money = Math.max(0, this.money - 500);
    this.playerX = -61;
    this.playerZ = -22;
    this.playerY = 0;
    this.playerVy = 0;
    this.scene.add(this.playerRig.root);
    this.playerRig.root.scale.setScalar(1.0);
    this.playerRig.root.position.set(this.playerX, 0, this.playerZ);
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    if (this.playerWeaponGroup) this.playerWeaponGroup.visible = true;
    this.phase = 'playing';
    this.showBanner('BACK ON THE STREETS', 'Keep your head low.');
    this.saveGame();
    this.emitHud();
  }

  private clearPoliceNpcs() {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (this.npcs[i].kind === 'police') {
        this.scene.remove(this.npcs[i].rig.root);
        this.npcs[i].rig.dispose();
        this.npcs.splice(i, 1);
      }
    }
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const rawDt = this.clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      this.elapsed += dt;

      this.stepSimulation(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    tick();
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepSimulation(dt: number) {
    // Title Screen Cinematic Camera Pan over Golden Hour Coastline
    if (this.phase === 'title') {
      const ang = this.elapsed * 0.11;
      const focusX = -48;
      const focusZ = -10;
      this.camera.position.set(
        focusX + Math.sin(ang) * 42,
        14 + Math.sin(this.elapsed * 0.25) * 3,
        focusZ + Math.cos(ang) * 42
      );
      this.camera.lookAt(-60, 3.5, 4);
      this.atmosphere.update(dt, this.elapsed, -50, 0, this.renderer, this.world.roadMaterial);
      this.world.updateNightLights(this.atmosphere.nightBlend, this.elapsed);
      return;
    }

    // Update Cooldowns & VFX
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - dt);
    this.damageGraceTimer = Math.max(0, this.damageGraceTimer - dt);
    this.outOfCombatTimer = Math.max(0, this.outOfCombatTimer - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8);
    if (this.phase === 'playing' && this.wantedLevel === 0 && this.outOfCombatTimer <= 0 && this.health < this.maxHealth) {
      this.health = Math.min(this.maxHealth, this.health + dt * 4.5);
    }
    this.recoilKick = THREE.MathUtils.damp(this.recoilKick, 0, 14, dt);
    this.camShake = THREE.MathUtils.damp(this.camShake, 0, 10, dt);
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      this.muzzleLight.intensity = 12;
    } else {
      this.muzzleLight.intensity = 0;
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerTitle = null;
        this.bannerSubtitle = null;
      }
    }

    this.tracers.update(dt);
    for (const s of this.sparks) {
      if (s.life > 0) {
        s.life -= dt;
        s.vy -= 14 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        if (s.life <= 0) s.mesh.visible = false;
      }
    }

    if (this.phase === 'playing') {
      // Reloading timer
      if (this.isReloading) {
        this.reloadTimer -= dt;
        if (this.reloadTimer <= 0) {
          this.isReloading = false;
          const spec = WEAPONS[this.equippedWeapon];
          const ammo = this.weaponAmmo[this.equippedWeapon];
          const need = spec.magSize - ammo.mag;
          const give = Math.min(need, ammo.reserve);
          ammo.mag += give;
          ammo.reserve -= give;
        }
      }

      if ((this.mouseDown || this.touchInput.shoot) && !this.activeVehicle && !this.seatedSpot) {
        this.firePlayerWeapon();
      }

      // Update Player On-Foot, Seated OR Driving
      if (this.activeVehicle) {
        this.stepPlayerDriving(dt);
      } else if (this.seatedSpot) {
        this.stepPlayerSeated(dt);
      } else {
        this.stepPlayerOnFoot(dt);
      }

      // Update Vehicles (Traffic & Police Pursuit)
      this.stepVehiclesAI(dt);

      // Update NPCs & Enemies
      this.stepNPCs(dt);

      // Update Wanted Level & Police Spawns
      this.stepPoliceSystem(dt);

      // Update Missions & Collectibles
      this.stepMissionsAndWorld(dt);
    }

    // Update Camera Smoothly
    this.stepCamera(dt);

    // Update Atmosphere, Ocean, Weather & Night Lights
    const focusX = this.activeVehicle ? this.activeVehicle.x : this.playerX;
    const focusZ = this.activeVehicle ? this.activeVehicle.z : this.playerZ;
    this.atmosphere.update(dt, this.elapsed, focusX, focusZ, this.renderer, this.world.roadMaterial);
    this.world.updateNightLights(this.atmosphere.nightBlend, this.elapsed);

    // Update Audio Engine (including helicopter rotor spool up/down even when standing nearby!)
    let heliRotorRpm = 0;
    let heliLoad = 0;
    if (this.activeVehicle?.heli) {
      heliRotorRpm = this.activeVehicle.heli.rotorRpm;
      heliLoad = this.activeVehicle.heli.collectiveLoad;
    } else {
      for (const v of this.vehicles) {
        if (v.heli && v.heli.rotorRpm > 0.01) {
          const d = Math.hypot(v.x - focusX, v.z - focusZ);
          if (d < 55) {
            const att = THREE.MathUtils.clamp(1 - d / 55, 0, 1);
            const eff = v.heli.rotorRpm * att;
            if (eff > heliRotorRpm) {
              heliRotorRpm = eff;
              heliLoad = v.heli.collectiveLoad * att;
            }
          }
        }
      }
    }

    const nearestPoliceDist = this.getNearestPoliceDistance();
    const distToOcean = Math.max(0, focusX - -88);
    this.audio.update(
      dt,
      this.elapsed,
      Boolean(this.activeVehicle),
      this.activeVehicle ? this.activeVehicle.spec.id : null,
      this.activeVehicle ? Math.abs(this.activeVehicle.speed) : 0,
      distToOcean,
      this.atmosphere.getRainAmount(),
      nearestPoliceDist,
      this.phase === 'playing',
      heliRotorRpm,
      heliLoad
    );

    // Throttle React HUD updates to 10Hz for smoother frame pacing
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private stepPlayerSeated(dt: number) {
    if (
      this.keys.has('KeyW') ||
      this.keys.has('KeyS') ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD') ||
      this.keys.has('ArrowUp') ||
      this.keys.has('ArrowDown') ||
      this.keys.has('ArrowLeft') ||
      this.keys.has('ArrowRight') ||
      this.keys.has('Space') ||
      Math.hypot(this.touchInput.moveX, this.touchInput.moveY) > 0.25
    ) {
      this.standUpFromBench();
      return;
    }
    this.playerRig.updateAnimation(dt, {
      speed: 0,
      isSprinting: false,
      isGrounded: true,
      isAiming: false,
      twoHandedWeapon: false,
      recoilKick: 0,
      isReloading: false,
      seated: true,
      seatMode: 'bench',
      time: this.elapsed,
    });
  }

  private stepPlayerOnFoot(dt: number) {
    let moveF = this.touchInput.moveY;
    let moveR = this.touchInput.moveX;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveF -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveR += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveR -= 1;
    moveF = THREE.MathUtils.clamp(moveF, -1, 1);
    moveR = THREE.MathUtils.clamp(moveR, -1, 1);

    const isSprinting =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchInput.sprint;
    const moveSpeed = isSprinting ? 7.6 : 4.2;

    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let dirX = fwdX * moveF + rightX * moveR;
    let dirZ = fwdZ * moveF + rightZ * moveR;
    const len = Math.hypot(dirX, dirZ);
    const actualSpeed = len > 0.05 ? moveSpeed * Math.min(1, len) : 0;

    if (len > 0.05) {
      dirX /= len;
      dirZ /= len;
      if (!this.mouseDown && !this.touchInput.shoot) {
        const targetYaw = Math.atan2(dirX, dirZ);
        let diff = targetYaw - this.playerYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerYaw += diff * Math.min(1, dt * 12);
      }

      // Footstep audio
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0 && this.playerGrounded) {
        this.footstepTimer = isSprinting ? 0.31 : 0.48;
        this.audio.playFootstep(this.world.isOnSand(this.playerX, this.playerZ));
      }
    }

    // Jump
    if ((this.keys.has('Space') || this.touchInput.jump) && this.playerGrounded) {
      this.playerVy = 6.6;
      this.playerGrounded = false;
    }
    this.playerVy -= 18.5 * dt;

    let nextX = this.playerX + dirX * actualSpeed * dt;
    let nextZ = this.playerZ + dirZ * actualSpeed * dt;
    const onPier = nextX <= -74.5 && Math.abs(nextZ - 36) <= 3.8;
    const onMarinaPad = nextX <= -74.0 && Math.abs(nextZ + 24) <= 9.5;
    if (onPier) {
      nextX = THREE.MathUtils.clamp(nextX, -129.4, 190);
      nextZ = nextX < -88
        ? THREE.MathUtils.clamp(nextZ, 32.8, 39.2)
        : THREE.MathUtils.clamp(nextZ, -172, 330);
    } else if (onMarinaPad) {
      nextX = THREE.MathUtils.clamp(nextX, -94.2, 190);
      nextZ = THREE.MathUtils.clamp(nextZ, -32.2, -15.8);
    } else {
      nextX = THREE.MathUtils.clamp(nextX, -88.2, 190);
      nextZ = THREE.MathUtils.clamp(nextZ, -172, 330);
    }

    // Building collisions (height-aware so rooftop helipad walking works cleanly)
    const pRadius = 0.42;
    for (const box of this.world.colliders) {
      if ((box.minY ?? 0) > this.playerY + 1.8 || box.height <= this.playerY + 0.15) continue;
      const cx = THREE.MathUtils.clamp(nextX, box.minX, box.maxX);
      const cz = THREE.MathUtils.clamp(nextZ, box.minZ, box.maxZ);
      const dx = nextX - cx;
      const dz = nextZ - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < pRadius * pRadius) {
        const d = Math.sqrt(dSq) || 0.001;
        nextX += (dx / d) * (pRadius - d);
        nextZ += (dz / d) * (pRadius - d);
      }
    }

    this.playerX = nextX;
    this.playerZ = nextZ;

    // Ground height (including Marina Pier, Marina Helipad, Overlook Deck, and Rooftop Helipads)
    const groundY = this.getPlayerGroundHeight(this.playerX, this.playerZ, this.playerY);

    this.playerY += this.playerVy * dt;
    if (this.playerY <= groundY) {
      this.playerY = groundY;
      this.playerVy = 0;
      this.playerGrounded = true;
    } else if (this.playerY > groundY + 0.35) {
      this.playerGrounded = false;
    }

    this.playerRig.root.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.playerRig.updateAnimation(dt, {
      speed: actualSpeed,
      isSprinting,
      isGrounded: this.playerGrounded,
      isAiming: this.mouseDown || this.touchInput.shoot || this.pointerLocked,
      twoHandedWeapon: WEAPONS[this.equippedWeapon].twoHanded,
      recoilKick: this.recoilKick,
      isReloading: this.isReloading,
      seated: false,
      time: this.elapsed,
    });
  }

  private stepPlayerDriving(dt: number) {
    const v = this.activeVehicle!;

    if (v.spec.id === 'helicopter') {
      let throttle = this.touchInput.moveY;
      let steer = -this.touchInput.moveX;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;

      const heliInput: HelicopterControlsInput = {
        throttle: THREE.MathUtils.clamp(throttle, -1, 1),
        steer: THREE.MathUtils.clamp(steer, -1, 1),
        ascend: this.keys.has('Space') || this.touchInput.heliAscend,
        descend:
          this.keys.has('ControlLeft') ||
          this.keys.has('ControlRight') ||
          this.touchInput.heliDescend,
        boost:
          this.keys.has('ShiftLeft') ||
          this.keys.has('ShiftRight') ||
          this.touchInput.heliBoost,
      };

      stepHelicopterPhysics(
        v,
        dt,
        true,
        heliInput,
        this.world.colliders,
        this.world.landingSurfaces,
        this.world.groundHeightAt,
        this.atmosphere.nightBlend,
        this.elapsed,
        (impactStrength) => {
          this.audio.playCollision(impactStrength);
          this.camShake = Math.min(0.6, impactStrength * 0.025);
          v.health = Math.max(15, v.health - impactStrength * 0.6);
          this.spawnSparks(v.x, v.y + 0.8, v.z, 8);
        }
      );
    } else {
      let throttle = this.touchInput.moveY;
      let steer = -this.touchInput.moveX;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;
      throttle = THREE.MathUtils.clamp(throttle, -1, 1);
      steer = THREE.MathUtils.clamp(steer, -1, 1);
      const handbrake = this.keys.has('Space') || this.touchInput.jump;

      stepVehiclePhysics(
        v,
        dt,
        throttle,
        steer,
        handbrake,
        this.world.colliders,
        this.world.groundHeightAt,
        this.atmosphere.nightBlend,
        this.elapsed,
        (impactStrength) => {
          this.audio.playCollision(impactStrength);
          this.camShake = Math.min(0.65, impactStrength * 0.02);
          v.health = Math.max(10, v.health - impactStrength * 0.55);
          this.spawnSparks(v.x, v.y + 0.6, v.z, 10);
        }
      );
    }

    // Sync logical player coords; rig stays attached cleanly inside v.bodyGroup at v.seatOffset
    this.playerX = v.x;
    this.playerY = v.y;
    this.playerZ = v.z;
    this.playerYaw = v.yaw;
    this.playerRig.updateAnimation(dt, {
      speed: 0,
      isSprinting: false,
      isGrounded: true,
      isAiming: false,
      twoHandedWeapon: false,
      recoilKick: 0,
      isReloading: false,
      seated: true,
      seatMode: v.spec.id === 'motorcycle' ? 'bike' : 'car',
      time: this.elapsed,
    });

    // Gas Station auto-repair
    const distGas = Math.hypot(v.x - GAS_STATION_LOCATION.x, v.z - GAS_STATION_LOCATION.z);
    if (distGas < 7.5 && Math.abs(v.speed) < 3 && v.y < 3) {
      this.gasHealTimer += dt;
      if (this.gasHealTimer > 1.0 && (v.health < 100 || this.armor < 50)) {
        this.gasHealTimer = 0;
        v.health = 100;
        this.armor = 50;
        this.audio.playChime();
        this.showBanner('PACIFIC FUEL & SERVICE', 'Vehicle Repaired & Armor Refilled');
      }
    }
  }

  private stepVehiclesAI(dt: number) {
    for (const v of this.vehicles) {
      if (v === this.activeVehicle) continue;

      if (v.role === 'traffic' && v.trafficAxis && v.trafficDir) {
        const distPlayer = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
        const targetSpeed = distPlayer < 9 ? 0 : 12.5;
        const fwdX = Math.sin(v.yaw);
        const fwdZ = Math.cos(v.yaw);
        v.speed = THREE.MathUtils.damp(v.speed, targetSpeed, 3.5, dt);
        v.x += fwdX * v.speed * dt;
        v.z += fwdZ * v.speed * dt;
        if (v.x > 152) v.x = -68;
        if (v.x < -72) v.x = 148;
        if (v.z > 205) v.z = -155;
        if (v.z < -160) v.z = 200;
        v.group.position.set(v.x, 0, v.z);
        v.wheelSpin += (v.speed / 0.36) * dt;
        for (const w of v.wheels) w.rotation.x = v.wheelSpin;
        const night = this.atmosphere.nightBlend > 0.35;
        v.headlightMat.emissiveIntensity = night ? 2.2 : 0.2;
      } else if (v.role === 'police') {
        if (this.wantedLevel === 0) {
          v.sirenActive = false;
          stepVehiclePhysics(
            v,
            dt,
            0,
            0,
            true,
            this.world.colliders,
            this.world.groundHeightAt,
            this.atmosphere.nightBlend,
            this.elapsed
          );
          continue;
        }
        v.sirenActive = true;
        const dx = this.playerX - v.x;
        const dz = this.playerZ - v.z;
        const dist = Math.hypot(dx, dz);
        const targetYaw = Math.atan2(dx, dz);
        let yawDiff = targetYaw - v.yaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        const steer = THREE.MathUtils.clamp(yawDiff * 1.4, -1, 1);
        const throttle = dist > 11 ? 0.88 : dist < 7 ? -0.3 : 0.1;

        stepVehiclePhysics(
          v,
          dt,
          throttle,
          steer,
          false,
          this.world.colliders,
          this.world.groundHeightAt,
          this.atmosphere.nightBlend,
          this.elapsed
        );

        // Deploy 3D police officers stepping out of pursuing cruiser when near player!
        if (dist < 24 && !v.disembarked) {
          v.disembarked = true;
          const activePolice = this.npcs.filter((n) => n.kind === 'police' && n.state !== 'dead').length;
          if (activePolice < 4) {
            const sideX = Math.cos(v.yaw) * 1.8;
            const sideZ = -Math.sin(v.yaw) * 1.8;
            this.spawnPoliceOfficer(v.x + sideX, v.z + sideZ);
            if (activePolice + 1 < 4) {
              this.spawnPoliceOfficer(v.x - sideX, v.z - sideZ);
            }
          }
        }

        // Cruiser gunfire only when outside and within clear sight
        if (dist < 24 && !this.activeVehicle && Math.random() < dt * 0.22 && this.hasLineOfSight(v.x, v.z, this.playerX, this.playerZ)) {
          this.damagePlayer(2);
          this.tracers.spawn(
            new THREE.Vector3(v.x, 1.3, v.z),
            new THREE.Vector3(this.playerX, this.playerY + 1.1, this.playerZ)
          );
        }
      } else {
        // Parked helicopters coast down rotors & settle smoothly; moored yachts bob on waves
        if (v.spec.id === 'helicopter' && v.heli) {
          if (
            v.heli.rotorRpm > 0.001 ||
            v.heli.altAboveGround > 0.12 ||
            Math.hypot(v.vx, v.vz) > 0.05 ||
            Math.abs(v.heli.vy) > 0.05
          ) {
            stepHelicopterPhysics(
              v,
              dt,
              false,
              { throttle: 0, steer: 0, ascend: false, descend: false, boost: false },
              this.world.colliders,
              this.world.landingSurfaces,
              this.world.groundHeightAt,
              this.atmosphere.nightBlend,
              this.elapsed
            );
          } else {
            const night = this.atmosphere.nightBlend > 0.35;
            v.headlightMat.emissiveIntensity = night ? 0.9 : 0.2;
            v.heli.navStrobeMat.emissiveIntensity = night ? 0.8 : 0.2;
          }
        } else if (v.spec.id === 'yacht' || Math.abs(v.speed) > 0.1 || Math.hypot(v.vx, v.vz) > 0.1) {
          stepVehiclePhysics(
            v,
            dt,
            0,
            0,
            true,
            this.world.colliders,
            this.world.groundHeightAt,
            this.atmosphere.nightBlend,
            this.elapsed
          );
        } else {
          const night = this.atmosphere.nightBlend > 0.35;
          v.headlightMat.emissiveIntensity = night ? 1.0 : 0.2;
          if (v.headlightBeamMat) v.headlightBeamMat.opacity = 0;
        }
      }
    }
  }

  private stepNPCs(dt: number) {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (n.state === 'dead') continue;

      const dx = this.playerX - n.x;
      const dz = this.playerZ - n.z;
      const distPlayer = Math.hypot(dx, dz);
      const shouldAnimate = distPlayer < 75;

      if (n.kind === 'pedestrian') {
        if (n.state === 'flee') {
          n.timer -= dt;
          n.yaw = Math.atan2(-dx, -dz);
          n.x += Math.sin(n.yaw) * 4.8 * dt;
          n.z += Math.cos(n.yaw) * 4.8 * dt;
          if (shouldAnimate) {
            n.rig.updateAnimation(dt, {
              speed: 4.8,
              isSprinting: true,
              isGrounded: true,
              isAiming: false,
              twoHandedWeapon: false,
              recoilKick: 0,
              isReloading: false,
              seated: false,
              time: this.elapsed,
            });
          }
          if (n.timer <= 0) n.state = 'walk';
        } else {
          n.timer -= dt;
          if (n.timer <= 0) {
            n.state = n.state === 'walk' ? 'idle' : 'walk';
            n.timer = 3 + Math.random() * 5;
            if (Math.hypot(n.x - n.homeX, n.z - n.homeZ) > 20) {
              n.yaw = Math.atan2(n.homeX - n.x, n.homeZ - n.z);
            } else {
              n.yaw += (Math.random() - 0.5) * 2.2;
            }
          }
          if (n.state === 'walk') {
            n.x += Math.sin(n.yaw) * n.speed * dt;
            n.z += Math.cos(n.yaw) * n.speed * dt;
          }
          if (shouldAnimate) {
            n.rig.updateAnimation(dt, {
              speed: n.state === 'walk' ? n.speed : 0,
              isSprinting: false,
              isGrounded: true,
              isAiming: false,
              twoHandedWeapon: false,
              recoilKick: 0,
              isReloading: false,
              seated: false,
              time: this.elapsed,
            });
          }
        }

        if (this.activeVehicle && Math.abs(this.activeVehicle.speed) > 8 && distPlayer < 2.1) {
          n.state = 'dead';
          n.rig.root.rotation.x = Math.PI * 0.48;
          this.registerPersonKilled(false);
          this.audio.playCollision(12);
        }
      } else if (n.kind === 'enemy') {
        n.yaw = Math.atan2(dx, dz);
        let moveSpd = 0;
        if (distPlayer > 8 && distPlayer < 45) {
          moveSpd = 3.2;
          n.x += Math.sin(n.yaw) * moveSpd * dt;
          n.z += Math.cos(n.yaw) * moveSpd * dt;
        }
        n.shootCooldown -= dt;
        const los = distPlayer < 36 && this.hasLineOfSight(n.x, n.z, this.playerX, this.playerZ);
        if (los && n.shootCooldown <= 0) {
          n.shootCooldown = 1.2 + Math.random() * 0.9;
          this.audio.playGunshot('pistol');
          const muzzle = new THREE.Vector3(n.x, 1.35, n.z);
          const target = new THREE.Vector3(
            this.playerX + (Math.random() - 0.5) * 0.9,
            this.playerY + 1.1,
            this.playerZ + (Math.random() - 0.5) * 0.9
          );
          this.tracers.spawn(muzzle, target);
          if (Math.random() < 0.42) this.damagePlayer(8);
        }
        if (shouldAnimate) {
          n.rig.updateAnimation(dt, {
            speed: moveSpd,
            isSprinting: false,
            isGrounded: true,
            isAiming: los || distPlayer < 18,
            twoHandedWeapon: true,
            recoilKick: 0,
            isReloading: false,
            seated: false,
            time: this.elapsed,
          });
        }
      } else if (n.kind === 'police') {
        if (this.wantedLevel === 0) {
          // Wanted cleared: patrol away and clean up once distant
          if (distPlayer > 36) {
            this.scene.remove(n.rig.root);
            n.rig.dispose();
            this.npcs.splice(i, 1);
            continue;
          }
          n.x += Math.sin(n.yaw) * 1.8 * dt;
          n.z += Math.cos(n.yaw) * 1.8 * dt;
          if (shouldAnimate) {
            n.rig.updateAnimation(dt, {
              speed: 1.8,
              isSprinting: false,
              isGrounded: true,
              isAiming: false,
              twoHandedWeapon: false,
              recoilKick: 0,
              isReloading: false,
              seated: false,
              time: this.elapsed,
            });
          }
        } else {
          n.yaw = Math.atan2(dx, dz);
          let moveSpd = 0;
          if (distPlayer > 9.5) {
            moveSpd = n.speed;
            n.x += Math.sin(n.yaw) * moveSpd * dt;
            n.z += Math.cos(n.yaw) * moveSpd * dt;
          }
          const los = distPlayer < 34 && this.hasLineOfSight(n.x, n.z, this.playerX, this.playerZ);
          n.shootCooldown -= dt;
          if (los && n.shootCooldown <= 0) {
            n.shootCooldown = Math.max(1.35, 2.3 - this.wantedLevel * 0.16) + Math.random() * 0.75;
            this.audio.playGunshot(this.wantedLevel >= 3 ? 'shotgun' : 'pistol');
            const muzzle = new THREE.Vector3(n.x, 1.38, n.z);
            const target = new THREE.Vector3(
              this.playerX + (Math.random() - 0.5) * 1.4,
              this.playerY + 1.15,
              this.playerZ + (Math.random() - 0.5) * 1.4
            );
            this.tracers.spawn(muzzle, target);
            if (Math.random() < 0.18) this.damagePlayer(3 + Math.floor(this.wantedLevel * 0.6));
          }

          if (this.activeVehicle && Math.abs(this.activeVehicle.speed) > 9 && distPlayer < 2.2) {
            n.state = 'dead';
            n.rig.root.rotation.x = Math.PI * 0.48;
            this.addCrimeHeat(60, Math.min(5, this.wantedLevel + 1));
            this.audio.playCollision(12);
          }

          if (shouldAnimate) {
            n.rig.updateAnimation(dt, {
              speed: moveSpd,
              isSprinting: moveSpd > 3.8,
              isGrounded: true,
              isAiming: los || distPlayer < 20,
              twoHandedWeapon: this.wantedLevel >= 3,
              recoilKick: 0,
              isReloading: false,
              seated: false,
              time: this.elapsed,
            });
          }
        }
      }

      const [rx, rz] = this.resolveCircleColliders(n.x, n.z, 0.4);
      n.x = THREE.MathUtils.clamp(rx, -85, 175);
      n.z = THREE.MathUtils.clamp(rz, -165, 220);
      if (n.state !== 'dead') {
        n.rig.root.position.set(n.x, this.world.groundHeightAt(n.x, n.z), n.z);
        n.rig.root.rotation.y = n.yaw;
        n.rig.shadowDisc.visible = distPlayer < 50;
      }
    }
  }

  private getNearestPoliceDistance(): number {
    let minD = 999;
    for (const v of this.vehicles) {
      if (v.role === 'police') {
        const d = Math.hypot(v.x - this.playerX, v.z - this.playerZ);
        if (d < minD) minD = d;
      }
    }
    for (const n of this.npcs) {
      if (n.kind === 'police' && n.state !== 'dead') {
        const d = Math.hypot(n.x - this.playerX, n.z - this.playerZ);
        if (d < minD) minD = d;
      }
    }
    return minD;
  }

  private stepPoliceSystem(dt: number) {
    if (this.wantedLevel === 0) return;

    const policeCount = this.vehicles.filter((v) => v.role === 'police').length;
    const desiredCruisers = Math.min(3, this.wantedLevel);

    if (policeCount < desiredCruisers) {
      this.policeSpawnTimer -= dt;
      if (this.policeSpawnTimer <= 0) {
        this.policeSpawnTimer = 3.5;
        this.spawnPoliceUnit();
      }
    }

    // Spawn pursuing 3D police officers on foot when stars are active
    const livingOfficers = this.npcs.filter((n) => n.kind === 'police' && n.state !== 'dead').length;
    const desiredOfficers = Math.min(4, this.wantedLevel === 1 ? 2 : this.wantedLevel + 1);
    if (livingOfficers < desiredOfficers) {
      this.policeFootTimer -= dt;
      if (this.policeFootTimer <= 0) {
        this.policeFootTimer = 4.2;
        const ang = Math.random() * Math.PI * 2;
        const spawnR = 26 + Math.random() * 10;
        const ox = THREE.MathUtils.clamp(this.playerX + Math.cos(ang) * spawnR, -80, 170);
        const oz = THREE.MathUtils.clamp(this.playerZ + Math.sin(ang) * spawnR, -160, 215);
        this.spawnPoliceOfficer(ox, oz);
      }
    }

    const nearest = this.getNearestPoliceDistance();
    if (nearest > 52) {
      this.wantedCooldown -= dt;
      if (this.wantedCooldown <= 0) {
        this.wantedLevel = 0;
        this.wantedHeat = 0;
        this.killCount = 0;
        this.showBanner('HEAT EVADED', 'Police lost your trail.');
      }
    } else {
      this.wantedCooldown = 14 + this.wantedLevel * 4;
    }
  }

  private stepMissionsAndWorld(dt: number) {
    // Animate start markers
    for (const sm of this.startMarkers) {
      const done = this.completedMissions.includes(sm.mission.id);
      sm.mesh.visible = !this.activeMission && !done;
      sm.mesh.children[1].rotation.y += dt * 1.8;
    }

    // Check Collectibles
    for (const c of this.collectibles) {
      if (c.collected) continue;
      c.mesh.rotation.y += dt * 1.5;
      if (Math.hypot(this.playerX - c.x, this.playerZ - c.z) < 2.6) {
        c.collected = true;
        c.mesh.visible = false;
        this.collectedIds.push(c.id);
        this.money += 1500;
        this.audio.playChime();
        this.showBanner(
          'STASH COLLECTED',
          `+$1,500 · ${this.collectedIds.length}/${COLLECTIBLE_COORDS.length} Briefcases`
        );
        this.saveGame();
      }
    }

    // Animate waiting taxi passenger if present
    if (this.taxiPassengerRig) {
      this.taxiPassengerRig.updateAnimation(dt, {
        speed: 0,
        isSprinting: false,
        isGrounded: true,
        isAiming: false,
        twoHandedWeapon: false,
        recoilKick: 0,
        isReloading: false,
        seated: false,
        time: this.elapsed,
      });
    }

    // Active Mission Progress
    if (!this.activeMission) {
      this.missionBeacon.visible = false;
      this.gpsArrowsMesh.visible = false;
      this.currentGpsRoute = [];
      this.currentGpsInstruction = null;
      return;
    }

    const stage = this.activeMission.stages[this.activeStageIndex];
    if (!stage) return;

    if (stage.targetPos) {
      this.missionBeacon.visible = true;
      this.missionBeacon.position.set(
        stage.targetPos.x,
        this.getPlayerGroundHeight(stage.targetPos.x, stage.targetPos.z),
        stage.targetPos.z
      );
      this.missionBeaconRing.rotation.z += dt * 1.4;

      // Update road-following GPS route & 3D road arrows every 0.25s
      this.gpsUpdateTimer -= dt;
      if (this.gpsUpdateTimer <= 0 || this.currentGpsRoute.length === 0) {
        this.gpsUpdateTimer = 0.25;
        const gps = computeGpsRoute(this.playerX, this.playerZ, stage.targetPos.x, stage.targetPos.z);
        this.currentGpsRoute = gps.points;
        this.currentGpsInstruction = gps.instruction;
        this.refresh3dGpsArrows();
      }
    } else {
      this.missionBeacon.visible = false;
      this.gpsArrowsMesh.visible = false;
      this.currentGpsRoute = [];
      this.currentGpsInstruction = null;
    }

    let stageComplete = false;
    if (stage.kind === 'enter_car') {
      if (this.activeVehicle && this.activeVehicle.spec.id !== 'yacht') {
        stageComplete = true;
      }
    } else if (stage.kind === 'goto' && stage.targetPos) {
      const r = stage.radius || 6;
      if (Math.hypot(this.playerX - stage.targetPos.x, this.playerZ - stage.targetPos.z) < r) {
        stageComplete = true;
      }
    } else if (stage.kind === 'eliminate') {
      const aliveEnemies = this.npcs.filter((n) => n.kind === 'enemy' && n.state !== 'dead');
      if (aliveEnemies.length === 0) {
        stageComplete = true;
      }
    } else if (stage.kind === 'steal_car') {
      if (this.activeVehicle && this.activeVehicle.spec.id === 'supercar') {
        stageComplete = true;
      }
    } else if (stage.kind === 'escape_wanted') {
      if (this.wantedLevel === 0) {
        stageComplete = true;
      }
    }

    if (stageComplete) {
      this.activeStageIndex++;
      this.gpsUpdateTimer = 0;
      if (this.activeStageIndex >= this.activeMission.stages.length) {
        const reward = this.activeMission.reward;
        this.money += reward;
        if (!this.completedMissions.includes(this.activeMission.id)) {
          this.completedMissions.push(this.activeMission.id);
        }
        this.showBanner(
          `JOB COMPLETE · ${this.activeMission.title.toUpperCase()}`,
          `+$${reward.toLocaleString()} earned`
        );
        this.cleanupMissionActors();
        this.activeMission = null;
        this.missionBeacon.visible = false;
        this.gpsArrowsMesh.visible = false;
        this.currentGpsRoute = [];
        this.currentGpsInstruction = null;
        this.audio.playChime();
        this.saveGame();
      } else {
        const nextStage = this.activeMission.stages[this.activeStageIndex];
        this.showBanner(`STEP ${this.activeStageIndex + 1} OF ${this.activeMission.stages.length}`, nextStage.label);
        this.audio.playChime();
        this.setupMissionStage();
      }
    }
  }

  private refresh3dGpsArrows() {
    const pts = this.currentGpsRoute;
    if (pts.length < 2) {
      this.gpsArrowsMesh.visible = false;
      return;
    }
    const maxArrows = 28;
    let count = 0;
    const spacing = 11.5;
    let carry = 5.0;

    for (let s = 0; s < pts.length - 1 && count < maxArrows; s++) {
      const ax = pts[s].x;
      const az = pts[s].z;
      const bx = pts[s + 1].x;
      const bz = pts[s + 1].z;
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 0.5) continue;

      const yaw = Math.atan2(bx - ax, bz - az);
      let d = carry;
      while (d < segLen && count < maxArrows) {
        const t = d / segLen;
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;
        const py = this.getPlayerGroundHeight(px, pz) + 0.09;
        _gpsDummy.position.set(px, py, pz);
        _gpsDummy.rotation.set(0, yaw, 0);
        _gpsDummy.scale.setScalar(1);
        _gpsDummy.updateMatrix();
        this.gpsArrowsMesh.setMatrixAt(count, _gpsDummy.matrix);
        count++;
        d += spacing;
      }
      carry = d - segLen;
    }

    this.gpsArrowsMesh.count = count;
    this.gpsArrowsMesh.visible = count > 0;
    this.gpsArrowsMesh.instanceMatrix.needsUpdate = true;
  }

  private stepCamera(dt: number) {
    const inCar = Boolean(this.activeVehicle);
    const inYacht = this.activeVehicle?.spec.id === 'yacht';
    const inHeli = this.activeVehicle?.spec.id === 'helicopter';
    const seated = Boolean(this.seatedSpot);
    const indoor = !inCar && this.world.isInsideInterior(this.playerX, this.playerZ);
    const baseDist = indoor
      ? Math.min(this.settings.cameraDistance, 2.75)
      : seated
      ? Math.min(this.settings.cameraDistance, 3.8)
      : this.settings.cameraDistance + (inHeli ? 9.2 : inYacht ? 7.5 : inCar ? 1.8 : 0);
    const focusY = inHeli
      ? this.playerY + 2.0
      : inYacht
      ? this.playerY + 2.35
      : inCar
      ? this.playerY + 1.35
      : seated
      ? this.playerY + 1.18
      : this.playerY + (indoor ? 1.48 : 1.55);

    if (inCar && !this.isDraggingLook && Math.abs(this.activeVehicle!.speed) > 4) {
      const desiredYaw = this.activeVehicle!.yaw + Math.PI;
      let diff = desiredYaw - this.camYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.camYaw += diff * Math.min(1, dt * (inHeli ? 1.4 : 1.8));
    }

    const targetFov = inHeli
      ? 60 + Math.min(12, Math.abs(this.activeVehicle!.speed) * 0.2)
      : inCar
      ? 58 + Math.min(14, Math.abs(this.activeVehicle!.speed) * 0.28)
      : this.mouseDown && !seated
      ? 52
      : indoor
      ? 64
      : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    const shoulderOffset = inCar ? 0 : indoor ? 0.36 : seated ? 0.32 : 0.48;
    const targetPosX = this.playerX + Math.cos(this.camYaw) * shoulderOffset;
    const targetPosZ = this.playerZ - Math.sin(this.camYaw) * shoulderOffset;

    this.camTarget.x = THREE.MathUtils.damp(this.camTarget.x, targetPosX, 14, dt);
    this.camTarget.y = THREE.MathUtils.damp(this.camTarget.y, focusY, 14, dt);
    this.camTarget.z = THREE.MathUtils.damp(this.camTarget.z, targetPosZ, 14, dt);

    const effPitch = indoor ? THREE.MathUtils.clamp(this.camPitch, -0.15, 0.38) : this.camPitch;
    const horiz = Math.cos(effPitch) * baseDist;
    const desiredCamX = this.camTarget.x + Math.sin(this.camYaw) * horiz;
    let desiredCamY = Math.max(0.85, this.camTarget.y + Math.sin(effPitch) * baseDist);
    if (indoor) desiredCamY = Math.min(desiredCamY, 4.35);
    const desiredCamZ = this.camTarget.z + Math.cos(this.camYaw) * horiz;

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredCamX, 12, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredCamY, 12, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredCamZ, 12, dt);

    const shakeX = (Math.random() - 0.5) * this.camShake;
    const shakeY = (Math.random() - 0.5) * this.camShake;

    this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
    this.camera.lookAt(this.camTarget);
  }

  private emitHud() {
    // Determine contextual interaction prompt
    let interactPrompt: string | null = null;
    let interactKind: HudSnapshot['interactKind'] = null;
    this.nearGarageIndex = this.findNearestGarage();

    if (this.seatedSpot) {
      interactPrompt = `[E] Stand Up · ${this.seatedSpot.label}`;
      interactKind = 'seat';
    } else if (!this.activeVehicle) {
      if (this.nearGarageIndex >= 0) {
        interactPrompt = `[E] Open ${GARAGE_LOCATIONS[this.nearGarageIndex].name}`;
        interactKind = 'garage';
      } else if (
        Math.hypot(this.playerX - BOUTIQUE_LOCATION.x, this.playerZ - BOUTIQUE_LOCATION.z) < 4.2
      ) {
        interactPrompt = `[E] Open ${BOUTIQUE_LOCATION.name}`;
        interactKind = 'boutique';
      } else {
        if (!this.activeMission) {
          for (const sm of this.startMarkers) {
            if (
              !this.completedMissions.includes(sm.mission.id) &&
              Math.hypot(
                this.playerX - sm.mission.startPos.x,
                this.playerZ - sm.mission.startPos.z
              ) < 4.5
            ) {
              interactPrompt = `[E] Start ${sm.mission.type === 'taxi' ? 'Taxi Job' : 'Mission'} · ${sm.mission.title}`;
              interactKind = 'mission';
              break;
            }
          }
        }
        if (!interactPrompt) {
          const nearSeat = this.findNearestSeat(2.6);
          if (nearSeat) {
            interactPrompt = `[E] Sit · ${nearSeat.label}`;
            interactKind = 'seat';
          }
        }
        if (!interactPrompt) {
          const nearCar = this.findNearestVehicle(4.2);
          if (nearCar) {
            interactPrompt =
              nearCar.spec.id === 'yacht' || nearCar.spec.id === 'helicopter'
                ? `[E] Board ${nearCar.spec.name}`
                : `[E] Enter ${nearCar.spec.name}`;
            interactKind = 'vehicle';
          }
        }
      }
    }

    // Active mission objective readout
    let activeMissionId: string | null = null;
    let activeMissionTitle: string | null = null;
    let activeStageTotal = 0;
    let activeObjectiveText: string | null = null;
    let activeObjectiveHint: string | null = null;
    let activeObjectiveDistance: number | null = null;
    if (this.activeMission) {
      activeMissionId = this.activeMission.id;
      activeMissionTitle = this.activeMission.title;
      activeStageTotal = this.activeMission.stages.length;
      const st = this.activeMission.stages[this.activeStageIndex];
      if (st) {
        activeObjectiveText = st.label;
        activeObjectiveHint = st.hint;
        if (st.targetPos) {
          activeObjectiveDistance = Math.round(
            Math.hypot(this.playerX - st.targetPos.x, this.playerZ - st.targetPos.z)
          );
        }
      }
    }

    // Minimap blips
    const blips: MinimapBlip[] = [];
    for (const g of GARAGE_LOCATIONS) blips.push({ x: g.x, z: g.z, kind: 'garage' });
    for (const h of HELIPAD_ZONES) blips.push({ x: h.x, z: h.z, kind: 'helipad' });
    blips.push({ x: BOUTIQUE_LOCATION.x, z: BOUTIQUE_LOCATION.z, kind: 'boutique' });
    blips.push({ x: GAS_STATION_LOCATION.x, z: GAS_STATION_LOCATION.z, kind: 'gas' });
    if (!this.activeMission) {
      for (const sm of this.startMarkers) {
        if (!this.completedMissions.includes(sm.mission.id)) {
          blips.push({ x: sm.mission.startPos.x, z: sm.mission.startPos.z, kind: 'mission' });
        }
      }
    } else {
      const st = this.activeMission.stages[this.activeStageIndex];
      if (st?.targetPos) {
        blips.push({ x: st.targetPos.x, z: st.targetPos.z, kind: 'objective' });
      }
    }
    for (const v of this.vehicles) {
      if (v.role === 'police') blips.push({ x: v.x, z: v.z, kind: 'police' });
    }
    for (const n of this.npcs) {
      if (n.state === 'dead') continue;
      if (n.kind === 'enemy') {
        blips.push({ x: n.x, z: n.z, kind: 'enemy' });
      } else if (n.kind === 'police') {
        blips.push({ x: n.x, z: n.z, kind: 'police' });
      }
    }

    const ammo = this.weaponAmmo[this.equippedWeapon];
    const spec = WEAPONS[this.equippedWeapon];
    const nearestPolice = this.getNearestPoliceDistance();
    const maxCool = 14 + this.wantedLevel * 4;
    const isHelicopter = this.activeVehicle?.spec.id === 'helicopter';

    this.onHudUpdate({
      phase: this.phase,
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      armor: Math.round(this.armor),
      money: this.money,
      wantedLevel: this.wantedLevel,
      wantedCooldownProgress:
        this.wantedLevel > 0 ? THREE.MathUtils.clamp(this.wantedCooldown / maxCool, 0, 1) : 0,
      policeSearching: this.wantedLevel > 0 && nearestPolice > 52,
      inVehicle: Boolean(this.activeVehicle),
      isHelicopter,
      vehicleName: this.activeVehicle ? this.activeVehicle.spec.name : '',
      vehicleColor: this.activeVehicle ? this.activeVehicle.colorHex : '#c9562b',
      vehicleSpeedKmh: this.activeVehicle
        ? Math.round(Math.abs(this.activeVehicle.speed) * 3.6)
        : 0,
      vehicleHealth: this.activeVehicle ? Math.round(this.activeVehicle.health) : 100,
      headlightsOn: this.activeVehicle
        ? this.activeVehicle.headlightsOn || this.atmosphere.nightBlend > 0.35
        : false,
      altitudeMeters: isHelicopter ? Math.max(0, Math.round(this.activeVehicle!.y)) : 0,
      rotorRpm: isHelicopter ? this.activeVehicle!.heli?.rotorRpm ?? 0 : 0,
      heliLandedSafe: isHelicopter ? this.activeVehicle!.heli?.landedSafe ?? true : true,
      heliNearestPad: isHelicopter ? this.activeVehicle!.heli?.nearestPadName ?? null : null,
      equippedWeapon: this.equippedWeapon,
      ammoInMag: ammo.mag,
      reserveAmmo: ammo.reserve,
      isReloading: this.isReloading,
      reloadProgress: this.isReloading ? 1 - this.reloadTimer / spec.reloadTime : 0,
      interactPrompt,
      interactKind,
      activeMissionId,
      activeMissionTitle,
      activeStageIndex: this.activeStageIndex,
      activeStageTotal,
      activeObjectiveText,
      activeObjectiveHint,
      activeObjectiveDistance,
      gpsRoute: this.currentGpsRoute,
      gpsInstruction: this.currentGpsInstruction,
      districtName: getDistrictName(this.playerX, this.playerZ),
      timeOfDayLabel: this.atmosphere.getTimeLabel(),
      weatherLabel: this.atmosphere.getWeatherLabel(),
      collectiblesFound: this.collectedIds.length,
      collectiblesTotal: COLLECTIBLE_COORDS.length,
      missionsCompleted: [...this.completedMissions],
      bannerTitle: this.bannerTitle,
      bannerSubtitle: this.bannerSubtitle,
      hitmarkerActive: this.hitmarkerTimer > 0,
      damageFlash: this.damageFlash,
      playerX: this.playerX,
      playerZ: this.playerZ,
      playerYaw: this.camYaw,
      blips,
      pointerLocked: this.pointerLocked,
      nearGarageIndex: this.nearGarageIndex,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.cleanupMissionActors();
    this.playerRig.dispose();
    for (const n of this.npcs) n.rig.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
