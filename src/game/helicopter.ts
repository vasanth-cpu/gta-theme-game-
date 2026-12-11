import * as THREE from 'three';
import { HELIPAD_ZONES } from './constants';
import type { ColliderBox } from './world';

export interface LandingSurface {
  id: string;
  name: string;
  x: number;
  z: number;
  y: number;
  shape: 'box' | 'circle';
  w?: number;
  d?: number;
  radius?: number;
  isHelipad?: boolean;
}

export interface HelicopterHandles {
  mainRotorPivot: THREE.Group;
  tailRotorPivot: THREE.Group;
  rotorBlurDisc: THREE.Mesh;
  rotorBlurMat: THREE.MeshBasicMaterial;
  bladeMeshes: THREE.Mesh[];
  navStrobeMat: THREE.MeshStandardMaterial;
  searchlightBeamMat: THREE.MeshBasicMaterial;
  dustRing: THREE.Mesh;
  dustMat: THREE.MeshBasicMaterial;
  engineState: 'off' | 'starting' | 'running' | 'stopping';
  rotorRpm: number; // 0..1
  rotorAngle: number;
  tailAngle: number;
  collectiveLoad: number; // 0..1
  vy: number;
  landedSafe: boolean;
  nearestPadName: string | null;
  onSurfaceY: number;
  altAboveGround: number;
}

export interface HelicopterControlsInput {
  throttle: number; // -1..1 (W/S)
  steer: number; // -1..1 (A/D)
  ascend: boolean; // Space
  descend: boolean; // Ctrl
  boost: boolean; // Shift
}

export function buildHelicopterRig(
  paintMat: THREE.MeshPhysicalMaterial,
  glassMat: THREE.MeshPhysicalMaterial,
  trimMat: THREE.MeshStandardMaterial,
  interiorMat: THREE.MeshStandardMaterial,
  chromeMat: THREE.MeshStandardMaterial,
  headlightMat: THREE.MeshStandardMaterial,
  taillightMat: THREE.MeshStandardMaterial,
  dustTex: THREE.Texture,
  isSoftwareGl: boolean
): {
  bodyGroup: THREE.Group;
  groupExtras: THREE.Object3D[];
  handles: HelicopterHandles;
} {
  const bodyGroup = new THREE.Group();
  const groupExtras: THREE.Object3D[] = [];

  const accentStripeMat = new THREE.MeshStandardMaterial({
    color: '#d9a441',
    roughness: 0.28,
    metalness: 0.72,
  });
  const rotorCarbonMat = new THREE.MeshStandardMaterial({
    color: '#181b20',
    roughness: 0.42,
    metalness: 0.32,
  });
  const rotorTipMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.35,
  });
  const avionicsGlowMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0ea5e9',
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  const canopyGlassMat = new THREE.MeshPhysicalMaterial({
    color: '#1b2c3b',
    roughness: 0.04,
    metalness: 0.22,
    clearcoat: isSoftwareGl ? 0.25 : 0.9,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.38,
    envMapIntensity: 1.75,
  });
  // Keep reference to glassMat for side door tint consistency
  void glassMat;

  // 1. TUBULAR LANDING SKIDS & CROSS-STRUTS (ground level y = 0)
  for (const side of [-1, 1]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 4.7, 10), chromeMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(side * 1.12, 0.075, 0.15);
    bodyGroup.add(skid);

    const skidFrontTip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.65, 8), chromeMat);
    skidFrontTip.rotation.x = Math.PI * 0.34;
    skidFrontTip.position.set(side * 1.12, 0.2, 2.68);
    bodyGroup.add(skidFrontTip);

    const skidPad = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 4.2), trimMat);
    skidPad.position.set(side * 1.12, 0.03, 0.12);
    bodyGroup.add(skidPad);

    for (const sz of [-0.95, 1.15]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.92, 8), trimMat);
      strut.position.set(side * 0.92, 0.48, sz);
      strut.rotation.z = side * 0.42;
      bodyGroup.add(strut);
    }
  }

  // 2. LOWER FUSELAGE BELLY, CABIN FLOOR & SCULPTED NOSE
  const cabinBelly = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.44, 4.5), paintMat);
  cabinBelly.position.set(0, 0.88, 0.2);
  bodyGroup.add(cabinBelly);

  // Tapered aerodynamic nose lower hull
  const noseLower = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.56, 1.55), paintMat);
  noseLower.position.set(0, 1.04, 2.65);
  noseLower.rotation.x = 0.22;
  const noseCone = new THREE.Mesh(new THREE.SphereGeometry(0.86, 14, 10), paintMat);
  noseCone.scale.set(1.0, 0.68, 1.35);
  noseCone.position.set(0, 1.12, 3.05);
  bodyGroup.add(noseLower, noseCone);

  // Gold/Champagne livery trim band along flanks
  for (const side of [-1, 1]) {
    const flankStripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 4.65), accentStripeMat);
    flankStripe.position.set(side * 1.04, 1.02, 0.28);
    bodyGroup.add(flankStripe);
  }

  // Aft bulkhead + rear cabin walls + side door frames
  const aftWall = new THREE.Mesh(new THREE.BoxGeometry(1.98, 1.25, 0.85), paintMat);
  aftWall.position.set(0, 1.58, -1.65);
  bodyGroup.add(aftWall);

  for (const side of [-1, 1]) {
    const lowerDoor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 2.25), paintMat);
    lowerDoor.position.set(side * 0.98, 1.22, -0.05);
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 1.85), canopyGlassMat);
    doorGlass.position.set(side * 0.97, 1.78, -0.05);
    const doorPillar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.14), trimMat);
    doorPillar.position.set(side * 0.98, 1.56, 0.92);
    const rearPillar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.18), trimMat);
    rearPillar.position.set(side * 0.98, 1.56, -1.08);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.22), chromeMat);
    handle.position.set(side * 1.06, 1.28, 0.35);
    bodyGroup.add(lowerDoor, doorGlass, doorPillar, rearPillar, handle);
  }

  // Transparent Curved Cockpit Canopy & Mullion Frame
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.95, 1.65), canopyGlassMat);
  windshield.position.set(0, 1.66, 2.02);
  windshield.rotation.x = -0.58;
  bodyGroup.add(windshield);

  const centerMullion = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.02, 0.09), trimMat);
  centerMullion.position.set(0, 1.72, 2.38);
  centerMullion.rotation.x = -0.58;
  const canopyBrow = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.14, 0.24), paintMat);
  canopyBrow.position.set(0, 2.1, 1.48);
  bodyGroup.add(centerMullion, canopyBrow);

  // 3. DETAILED COCKPIT & PASSENGER INTERIOR
  const cockpitFloor = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 3.6), interiorMat);
  cockpitFloor.position.set(0, 1.08, 0.45);
  const consolePedestal = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.85), trimMat);
  consolePedestal.position.set(0, 1.32, 1.78);
  const instrumentDash = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.24, 0.48), trimMat);
  instrumentDash.position.set(0, 1.46, 1.98);
  const avionicsDisplay = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.15, 0.04), avionicsGlowMat);
  avionicsDisplay.position.set(0, 1.49, 1.73);
  avionicsDisplay.rotation.x = -0.22;
  bodyGroup.add(cockpitFloor, consolePedestal, instrumentDash, avionicsDisplay);

  // Pilot & Co-pilot seats + cyclic sticks + rear executive seats
  for (const sx of [-0.42, 0.42]) {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.46), interiorMat);
    cushion.position.set(sx, 1.18, 0.92);
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.58, 0.12), interiorMat);
    backrest.position.set(sx, 1.48, 0.72);
    backrest.rotation.x = -0.14;
    const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.1), interiorMat);
    headrest.position.set(sx, 1.82, 0.67);
    const cyclicStick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.42, 6), trimMat);
    cyclicStick.position.set(sx, 1.3, 1.32);
    cyclicStick.rotation.x = -0.22;
    bodyGroup.add(cushion, backrest, headrest, cyclicStick);
  }
  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.16, 0.52), interiorMat);
  rearBench.position.set(0, 1.18, -0.55);
  const rearBack = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 0.14), interiorMat);
  rearBack.position.set(0, 1.48, -0.82);
  bodyGroup.add(rearBench, rearBack);

  // 4. CABIN ROOF & TWIN-TURBINE ENGINE COWLING
  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 3.2), paintMat);
  cabinRoof.position.set(0, 2.16, 0.05);
  const turbinePod = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.56, 2.85), trimMat);
  turbinePod.position.set(0, 2.46, -0.35);
  const turbineFairing = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.42, 2.1), paintMat);
  turbineFairing.position.set(0, 2.42, -0.15);
  bodyGroup.add(cabinRoof, turbinePod, turbineFairing);

  // Dual Air Intakes + Brushed Titanium Exhausts
  for (const side of [-1, 1]) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.42), trimMat);
    intake.position.set(side * 0.46, 2.46, 1.08);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.52, 10), chromeMat);
    exhaust.rotation.x = Math.PI * 0.48;
    exhaust.rotation.z = side * -0.16;
    exhaust.position.set(side * 0.44, 2.46, -1.86);
    bodyGroup.add(intake, exhaust);
  }

  // 5. TAPERED TAIL BOOM, HORIZONTAL STABILIZERS & VERTICAL FIN
  const tailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.48, 4.15, 10), paintMat);
  tailBoom.rotation.x = Math.PI / 2;
  tailBoom.position.set(0, 1.78, -3.72);
  bodyGroup.add(tailBoom);

  const hStab = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.08, 0.56), paintMat);
  hStab.position.set(0, 1.82, -4.45);
  bodyGroup.add(hStab);
  for (const side of [-1, 1]) {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.62), accentStripeMat);
    endplate.position.set(side * 1.16, 1.9, -4.45);
    bodyGroup.add(endplate);
  }

  const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.38, 0.88), paintMat);
  vFin.position.set(0, 2.38, -5.45);
  vFin.rotation.x = -0.34;
  const vFinTrim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.72), accentStripeMat);
  vFinTrim.position.set(0, 2.95, -5.66);
  vFinTrim.rotation.x = -0.34;
  const tailSkid = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.68, 6), chromeMat);
  tailSkid.rotation.x = 0.55;
  tailSkid.position.set(0, 1.38, -5.25);
  bodyGroup.add(vFin, vFinTrim, tailSkid);

  // 6. LIGHTS: LANDING SPOTLIGHT, NAV LIGHTS & TAIL STROBE BEACON
  const noseSpot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 10), headlightMat);
  noseSpot.rotation.x = Math.PI * 0.42;
  noseSpot.position.set(0, 0.88, 3.68);
  bodyGroup.add(noseSpot);

  const portNav = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 8, 8),
    new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 1.8 })
  );
  portNav.position.set(-1.18, 1.92, -4.45);
  const stbdNav = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 8, 8),
    new THREE.MeshStandardMaterial({ color: '#16a34a', emissive: '#22c55e', emissiveIntensity: 1.8 })
  );
  stbdNav.position.set(1.18, 1.92, -4.45);

  const navStrobeMat = new THREE.MeshStandardMaterial({
    color: '#ff3b30',
    emissive: '#ff2b2b',
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });
  const tailBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), navStrobeMat);
  tailBeacon.position.set(0, 3.12, -5.74);
  const aftTaillight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.08), taillightMat);
  aftTaillight.position.set(0, 1.78, -5.78);
  bodyGroup.add(portNav, stbdNav, tailBeacon, aftTaillight);

  // Searchlight projection cone underneath nose
  const searchlightBeamMat = new THREE.MeshBasicMaterial({
    color: '#ffefc8',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamCone = new THREE.Mesh(new THREE.ConeGeometry(4.2, 16, 16, 1, true), searchlightBeamMat);
  beamCone.position.set(0, -6.2, 5.2);
  beamCone.rotation.x = -0.32;
  bodyGroup.add(beamCone);

  // 7. MAIN ROTOR MAST & RIGGED MAIN ROTOR PIVOT (y = 3.04, z = 0.1)
  const mastShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.45, 10), chromeMat);
  mastShaft.position.set(0, 2.86, 0.1);
  const swashplate = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 12), trimMat);
  swashplate.position.set(0, 2.82, 0.1);
  bodyGroup.add(mastShaft, swashplate);

  const mainRotorPivot = new THREE.Group();
  mainRotorPivot.position.set(0, 3.04, 0.1);

  const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.18, 12), trimMat);
  const hubSpinner = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 12), chromeMat);
  hubSpinner.position.y = 0.15;
  mainRotorPivot.add(hubCap, hubSpinner);

  const bladeMeshes: THREE.Mesh[] = [];
  const bladeRadius = 4.65;
  for (let i = 0; i < 4; i++) {
    const bladeCarrier = new THREE.Group();
    bladeCarrier.rotation.y = (i / 4) * Math.PI * 2;

    const rootGrip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.56), chromeMat);
    rootGrip.position.set(0, 0, 0.42);
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.032, bladeRadius - 0.55),
      rotorCarbonMat.clone()
    );
    blade.position.set(0, 0.005, 0.55 + (bladeRadius - 0.55) * 0.5);
    // Slight collective pitch twist along blade
    blade.rotation.z = 0.06;

    const tipStripe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.036, 0.28), rotorTipMat);
    tipStripe.position.set(0, 0.005, bladeRadius - 0.14);
    tipStripe.rotation.z = 0.06;

    bladeMeshes.push(blade);
    bladeCarrier.add(rootGrip, blade, tipStripe);
    mainRotorPivot.add(bladeCarrier);
  }

  // High-RPM Subtle Rotor Motion-Blur Disc (child of mainRotorPivot so it sits identically in rotor plane)
  const rotorBlurGeo = new THREE.RingGeometry(0.45, bladeRadius + 0.08, 36);
  rotorBlurGeo.rotateX(-Math.PI / 2);
  const rotorBlurMat = new THREE.MeshBasicMaterial({
    color: '#cbd5e1',
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rotorBlurDisc = new THREE.Mesh(rotorBlurGeo, rotorBlurMat);
  rotorBlurDisc.position.y = 0.01;
  mainRotorPivot.add(rotorBlurDisc);

  bodyGroup.add(mainRotorPivot);

  // 8. TAIL ROTOR GEARBOX & RIGGED TAIL ROTOR PIVOT (spins cleanly on local X axis)
  const tailGearbox = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.22, 10), trimMat);
  tailGearbox.rotation.z = Math.PI / 2;
  tailGearbox.position.set(-0.16, 2.26, -5.42);
  bodyGroup.add(tailGearbox);

  const tailRotorPivot = new THREE.Group();
  tailRotorPivot.position.set(-0.28, 2.26, -5.42);

  const tailHub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 10), chromeMat);
  tailHub.rotation.z = Math.PI / 2;
  tailRotorPivot.add(tailHub);

  for (let i = 0; i < 4; i++) {
    const tCarrier = new THREE.Group();
    tCarrier.rotation.x = (i / 4) * Math.PI * 2;
    const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.72, 0.1), rotorCarbonMat);
    tBlade.position.set(0, 0.42, 0);
    const tTip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.11, 0.105), rotorTipMat);
    tTip.position.set(0, 0.76, 0);
    tCarrier.add(tBlade, tTip);
    tailRotorPivot.add(tCarrier);
  }
  bodyGroup.add(tailRotorPivot);

  // 9. GROUND DOWNWASH DUST RING (attached directly to vehicle root group, kept horizontal over surface)
  const dustMat = new THREE.MeshBasicMaterial({
    map: dustTex,
    color: '#e6dcc8',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const dustRing = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 11.5), dustMat);
  dustRing.rotation.x = -Math.PI / 2;
  dustRing.position.set(0, 0.12, 0);
  dustRing.visible = false;
  groupExtras.push(dustRing);

  return {
    bodyGroup,
    groupExtras,
    handles: {
      mainRotorPivot,
      tailRotorPivot,
      rotorBlurDisc,
      rotorBlurMat,
      bladeMeshes,
      navStrobeMat,
      searchlightBeamMat,
      dustRing,
      dustMat,
      engineState: 'off',
      rotorRpm: 0,
      rotorAngle: 0,
      tailAngle: 0,
      collectiveLoad: 0,
      vy: 0,
      landedSafe: true,
      nearestPadName: null,
      onSurfaceY: 0,
      altAboveGround: 0,
    },
  };
}

function getSupportSurfaceHeight(
  x: number,
  z: number,
  heliY: number,
  groundHeightAt: (x: number, z: number) => number,
  landingSurfaces: LandingSurface[],
  colliders: ColliderBox[]
): { y: number; validLandSurface: boolean; surfaceName: string | null } {
  const groundY = groundHeightAt(x, z);
  const onLand = x >= -76.5;
  let bestY = onLand ? groundY : -99;
  let validLandSurface = onLand;
  let surfaceName: string | null = onLand ? 'Ground' : null;

  for (const s of landingSurfaces) {
    if (heliY < s.y - 0.85) continue;
    let inside = false;
    if (s.shape === 'circle') {
      const r = s.radius ?? 7;
      inside = Math.hypot(x - s.x, z - s.z) <= r;
    } else {
      const hw = (s.w ?? 14) * 0.5;
      const hd = (s.d ?? 14) * 0.5;
      inside = Math.abs(x - s.x) <= hw && Math.abs(z - s.z) <= hd;
    }
    if (inside && s.y >= bestY) {
      bestY = s.y;
      validLandSurface = true;
      surfaceName = s.name;
    }
  }

  for (const box of colliders) {
    if (box.height < 4.0) continue;
    if (box.maxX - box.minX < 7.5 || box.maxZ - box.minZ < 7.5) continue;
    if (heliY < box.height - 0.85) continue;
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ && box.height > bestY) {
      bestY = box.height;
      validLandSurface = true;
      surfaceName = surfaceName === 'Ground' || !surfaceName ? 'Skyscraper Rooftop' : surfaceName;
    }
  }

  if (!validLandSurface) {
    return { y: -0.4, validLandSurface: false, surfaceName: null };
  }
  return { y: bestY, validLandSurface, surfaceName };
}

export function stepHelicopterPhysics(
  v: {
    group: THREE.Group;
    bodyGroup: THREE.Group;
    x: number;
    y: number;
    z: number;
    yaw: number;
    vx: number;
    vz: number;
    speed: number;
    headlightsOn: boolean;
    headlightMat: THREE.MeshStandardMaterial;
    taillightMat: THREE.MeshStandardMaterial;
    heli?: HelicopterHandles;
    spec: { maxSpeed: number; turnSpeed: number };
  },
  dt: number,
  isPiloted: boolean,
  input: HelicopterControlsInput,
  colliders: ColliderBox[],
  landingSurfaces: LandingSurface[],
  groundHeightAt: (x: number, z: number) => number,
  nightBlend: number,
  time: number,
  onImpact?: (strength: number) => void
) {
  const h = v.heli;
  if (!h) return;

  // 1. ENGINE & ROTOR SPOOL STATE MACHINE
  if (isPiloted) {
    if (h.engineState === 'off' || h.engineState === 'stopping') {
      h.engineState = 'starting';
    }
    if (h.rotorRpm >= 0.96) {
      h.engineState = 'running';
    }
  } else {
    if (h.engineState === 'starting' || h.engineState === 'running') {
      h.engineState = 'stopping';
    }
  }

  if (h.engineState === 'starting' || h.engineState === 'running') {
    h.rotorRpm = Math.min(1, THREE.MathUtils.damp(h.rotorRpm, 1, 1.4, dt) + 0.06 * dt);
  } else if (h.engineState === 'stopping') {
    h.rotorRpm = Math.max(0, THREE.MathUtils.damp(h.rotorRpm, 0, 0.85, dt) - 0.1 * dt);
    if (h.rotorRpm <= 0.005) {
      h.rotorRpm = 0;
      h.engineState = 'off';
    }
  }

  // 2. MAIN ROTOR & TAIL ROTOR PIVOT ANIMATION (rotates blades strictly around their own pivots!)
  if (h.rotorRpm > 0.001) {
    h.rotorAngle = (h.rotorAngle + h.rotorRpm * 34 * dt) % (Math.PI * 2);
    h.tailAngle = (h.tailAngle + h.rotorRpm * 58 * dt) % (Math.PI * 2);
  }
  h.mainRotorPivot.rotation.y = h.rotorAngle;
  h.tailRotorPivot.rotation.x = h.tailAngle;

  // High-RPM Motion Blur Disc & Subtle Blade Opacity Blend
  const blurFactor = THREE.MathUtils.smoothstep(h.rotorRpm, 0.45, 0.98);
  h.rotorBlurMat.opacity = blurFactor * 0.27;
  h.rotorBlurDisc.visible = h.rotorBlurMat.opacity > 0.01;
  const bladeMatOpacity = 1 - blurFactor * 0.35;
  for (const bm of h.bladeMeshes) {
    const mat = bm.material as THREE.MeshStandardMaterial;
    mat.transparent = bladeMatOpacity < 0.98;
    mat.opacity = bladeMatOpacity;
  }

  // 3. FLIGHT DYNAMICS & COLLECTIVE / CYCLIC CONTROLS
  const canFly = isPiloted && h.rotorRpm >= 0.58;
  const maxAirSpeed = input.boost ? v.spec.maxSpeed : 36;
  const accelRate = input.boost ? 28 : 19;

  // Yaw control (works smoothly both hovering and in forward flight)
  if (canFly && Math.abs(input.steer) > 0.04) {
    v.yaw += input.steer * v.spec.turnSpeed * dt;
  }

  const fwdX = Math.sin(v.yaw);
  const fwdZ = Math.cos(v.yaw);
  const rightX = Math.cos(v.yaw);
  const rightZ = -Math.sin(v.yaw);

  let fwdVel = v.vx * fwdX + v.vz * fwdZ;
  let latVel = v.vx * rightX + v.vz * rightZ;

  const isAirborne = h.altAboveGround > 0.28;

  if (canFly && (isAirborne || input.ascend)) {
    if (Math.abs(input.throttle) > 0.04) {
      fwdVel += input.throttle * accelRate * dt;
    } else {
      fwdVel = THREE.MathUtils.damp(fwdVel, 0, 1.9, dt);
    }
    fwdVel = THREE.MathUtils.clamp(fwdVel, -22, maxAirSpeed);
    latVel = THREE.MathUtils.damp(latVel, 0, 3.6, dt);
  } else {
    // Skid friction when resting on surface or engine off
    fwdVel = THREE.MathUtils.damp(fwdVel, 0, 6.5, dt);
    latVel = THREE.MathUtils.damp(latVel, 0, 7.0, dt);
  }

  v.vx = fwdX * fwdVel + rightX * latVel;
  v.vz = fwdZ * fwdVel + rightZ * latVel;
  v.speed = Math.hypot(v.vx, v.vz);

  // Vertical thrust & hover hold
  let targetLoad = 0.22 * h.rotorRpm;
  if (canFly) {
    if (input.ascend) {
      h.vy = Math.min(16, h.vy + 18.5 * dt);
      targetLoad = 0.95;
    } else if (input.descend) {
      h.vy = Math.max(-13, h.vy - 17.5 * dt);
      targetLoad = 0.35;
    } else if (isAirborne) {
      // Auto-hover stabilization
      h.vy = THREE.MathUtils.damp(h.vy, 0, 4.8, dt);
      targetLoad = 0.58 + Math.min(0.32, Math.abs(fwdVel) / maxAirSpeed * 0.32);
    } else {
      h.vy = Math.min(0, h.vy);
      targetLoad = 0.38;
    }
  } else {
    // Gravity when unpiloted or spooling below liftoff power
    const liftSupport = THREE.MathUtils.clamp(h.rotorRpm / 0.65, 0, 0.65);
    const gravity = -15 * (1 - liftSupport);
    h.vy = Math.max(-16, h.vy + gravity * dt);
    targetLoad = h.rotorRpm * 0.3;
  }
  h.collectiveLoad = THREE.MathUtils.damp(h.collectiveLoad, targetLoad, 5.5, dt);

  // 4. SWEPT / SUB-STEPPED 3D BUILDING & SURFACE COLLISION
  const rawNextX = THREE.MathUtils.clamp(v.x + v.vx * dt, -220, 220);
  const rawNextY = THREE.MathUtils.clamp(v.y + h.vy * dt, -2, 265);
  const rawNextZ = THREE.MathUtils.clamp(v.z + v.vz * dt, -195, 340);

  const moveX = rawNextX - v.x;
  const moveY = rawNextY - v.y;
  const moveZ = rawNextZ - v.z;
  const moveDist = Math.hypot(moveX, moveY, moveZ);
  const subSteps = Math.max(1, Math.min(10, Math.ceil(moveDist / 0.7)));

  const heliRadius = 3.05;
  const heliHeight = 3.15;

  let curX = v.x;
  let curY = v.y;
  let curZ = v.z;
  let insideBuilding = false;
  let maxImpact = 0;

  for (let step = 0; step < subSteps; step++) {
    const prevY = curY;
    curX += moveX / subSteps;
    curY += moveY / subSteps;
    curZ += moveZ / subSteps;

    for (const box of colliders) {
      const boxMinY = box.minY ?? 0;
      const boxMaxY = box.height;
      // Ignore tiny low street curbs / props under 1.2m when flying well above them,
      // and check full 3D vertical overlap `[curY + 0.08, curY + heliHeight]` vs `[boxMinY, boxMaxY]`.
      if (curY + heliHeight <= boxMinY + 0.05 || curY + 0.08 >= boxMaxY) continue;

      const closestX = THREE.MathUtils.clamp(curX, box.minX, box.maxX);
      const closestZ = THREE.MathUtils.clamp(curZ, box.minZ, box.maxZ);
      const dx = curX - closestX;
      const dz = curZ - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < heliRadius * heliRadius) {
        // Check if landing onto flat building roof (`prevY >= boxMaxY - 0.5` and moving down/level)
        if (prevY >= boxMaxY - 0.55 && h.vy <= 1.2 && boxMaxY > 4.0) {
          curY = boxMaxY;
          if (h.vy < -5.5) maxImpact = Math.max(maxImpact, Math.abs(h.vy));
          h.vy = Math.max(0, h.vy);
          continue;
        }
        // Check underside ceiling bump (`prevY + heliHeight <= boxMinY + 0.5` and ascending)
        if (prevY + heliHeight <= boxMinY + 0.55 && h.vy > 0) {
          curY = boxMinY - heliHeight;
          h.vy = -1.2;
          continue;
        }

        // Solid wall push-out along radial normal
        insideBuilding = true;
        let nx = dx;
        let nz = dz;
        let dist = Math.sqrt(distSq);
        if (dist < 0.001) {
          // Center inside AABB: push out nearest edge
          const dLeft = Math.abs(curX - box.minX);
          const dRight = Math.abs(box.maxX - curX);
          const dBack = Math.abs(curZ - box.minZ);
          const dFront = Math.abs(box.maxZ - curZ);
          const minEdge = Math.min(dLeft, dRight, dBack, dFront);
          if (minEdge === dLeft) {
            curX = box.minX - heliRadius;
            nx = -1;
            nz = 0;
          } else if (minEdge === dRight) {
            curX = box.maxX + heliRadius;
            nx = 1;
            nz = 0;
          } else if (minEdge === dBack) {
            curZ = box.minZ - heliRadius;
            nx = 0;
            nz = -1;
          } else {
            curZ = box.maxZ + heliRadius;
            nx = 0;
            nz = 1;
          }
        } else {
          nx /= dist;
          nz /= dist;
          const overlap = heliRadius - dist;
          curX += nx * overlap;
          curZ += nz * overlap;
        }

        const vn = v.vx * nx + v.vz * nz;
        if (vn < 0) {
          maxImpact = Math.max(maxImpact, Math.abs(vn));
          v.vx -= vn * 1.28 * nx;
          v.vz -= vn * 1.28 * nz;
        }
      }
    }
  }

  // Clamp onto terrain / helipads / airport / Marina pier / flat skyscraper rooftops
  const support = getSupportSurfaceHeight(curX, curZ, curY, groundHeightAt, landingSurfaces, colliders);
  if (curY <= support.y) {
    if (h.vy < -7.5) {
      maxImpact = Math.max(maxImpact, Math.abs(h.vy));
    }
    curY = support.y;
    h.vy = Math.max(0, h.vy);
  }

  if (maxImpact > 6.5 && onImpact) {
    onImpact(maxImpact);
  }

  v.x = curX;
  v.y = curY;
  v.z = curZ;
  h.onSurfaceY = support.y;
  h.altAboveGround = Math.max(0, v.y - support.y);

  // Nearest helipad lookup for HUD guidance & landing indicator
  let nearestPadName: string | null = null;
  let nearestPadDist = Infinity;
  for (const pad of HELIPAD_ZONES) {
    const d = Math.hypot(v.x - pad.x, v.z - pad.z);
    if (d < nearestPadDist) {
      nearestPadDist = d;
      nearestPadName = pad.name;
    }
  }
  h.nearestPadName = nearestPadDist < 42 ? nearestPadName : support.surfaceName !== 'Ground' ? support.surfaceName : null;

  // Check if helicopter is safely landed (stable on valid surface, not over deep water, not inside buildings)
  const onSurface = h.altAboveGround <= 0.24;
  const gentleSpeed = Math.hypot(v.vx, v.vz) < 2.6 && Math.abs(h.vy) < 1.6;
  h.landedSafe = onSurface && support.validLandSurface && !insideBuilding && gentleSpeed;

  // Stabilize on ground when landed & not actively thrusting
  if (onSurface && !input.ascend && Math.abs(input.throttle) < 0.08) {
    v.vx = THREE.MathUtils.damp(v.vx, 0, 8, dt);
    v.vz = THREE.MathUtils.damp(v.vz, 0, 8, dt);
  }

  // 5. FUSELAGE ATTITUDE, ENGINE VIBRATION & EFFECTS
  v.group.position.set(v.x, v.y, v.z);
  v.group.rotation.y = v.yaw;

  const flightBlend = isAirborne && canFly ? 1 : 0;
  const pitchAngle = THREE.MathUtils.clamp((fwdVel / maxAirSpeed) * 0.22, -0.18, 0.24) * flightBlend;
  const bankAngle = -input.steer * 0.26 * flightBlend;

  v.bodyGroup.rotation.x = THREE.MathUtils.damp(v.bodyGroup.rotation.x, pitchAngle, 5.2, dt);
  v.bodyGroup.rotation.z = THREE.MathUtils.damp(v.bodyGroup.rotation.z, bankAngle, 5.5, dt);

  // Subtle engine vibration proportional to RPM & collective load
  if (h.rotorRpm > 0.05) {
    const vibAmp = (0.005 + h.collectiveLoad * 0.005) * h.rotorRpm;
    v.bodyGroup.position.y = Math.sin(time * 74) * vibAmp;
    v.bodyGroup.rotation.z += Math.cos(time * 58) * 0.003 * h.rotorRpm;
  } else {
    v.bodyGroup.position.y = THREE.MathUtils.damp(v.bodyGroup.position.y, 0, 10, dt);
  }

  // Downwash Dust Ring close to ground/helipad
  const groundProximity = 1 - THREE.MathUtils.clamp(h.altAboveGround / 8.5, 0, 1);
  const dustStrength = THREE.MathUtils.smoothstep(h.rotorRpm, 0.28, 0.95) * groundProximity;
  if (dustStrength > 0.02 && support.validLandSurface) {
    h.dustRing.visible = true;
    h.dustRing.position.y = support.y - v.y + 0.14;
    const pulse = 0.94 + Math.sin(time * 15) * 0.06;
    const scale = (0.68 + h.rotorRpm * 0.55) * pulse;
    h.dustRing.scale.set(scale, scale, 1);
    h.dustRing.rotation.z = time * 1.4;
    h.dustMat.opacity = dustStrength * 0.38;
  } else {
    h.dustRing.visible = false;
    h.dustMat.opacity = 0;
  }

  // Lights & Aviation Tail Strobe
  const lightsLit = v.headlightsOn || nightBlend > 0.35 || h.rotorRpm > 0.15;
  v.headlightMat.emissiveIntensity = lightsLit ? 2.6 : 0.2;
  v.taillightMat.emissiveIntensity = lightsLit ? 1.8 : 0.25;
  h.searchlightBeamMat.opacity = v.headlightsOn ? (nightBlend > 0.3 ? 0.14 : 0.04) : 0;

  const strobeFlash = h.rotorRpm > 0.1 ? (Math.sin(time * 8.5) > 0.45 ? 4.2 : 0.25) : 0.2;
  h.navStrobeMat.emissiveIntensity = strobeFlash;
}
