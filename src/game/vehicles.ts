import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getOceanWaveHeight } from './atmosphere';
import { VEHICLES } from './constants';
import { buildHelicopterRig, type HelicopterHandles } from './helicopter';
import type { VehicleClass, VehicleSpec } from './types';
import type { ColliderBox } from './world';

export interface VehicleEntity {
  id: number;
  spec: VehicleSpec;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Group[]; // [FL, FR, RL, RR] or [Front, Rear] for motorcycle
  paintMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  headlightBeamMat: THREE.MeshBasicMaterial | null;
  wakeMesh?: THREE.Mesh;
  wakeMat?: THREE.MeshBasicMaterial;
  sirenBarL?: THREE.MeshStandardMaterial;
  sirenBarR?: THREE.MeshStandardMaterial;
  heli?: HelicopterHandles;
  seatOffset: THREE.Vector3;
  colorHex: string;

  // Physics state
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speed: number; // forward signed speed m/s
  steerAngle: number;
  wheelSpin: number;
  health: number;
  headlightsOn: boolean;

  // AI / Role
  role: 'parked' | 'traffic' | 'police' | 'player' | 'mission_target';
  occupiedByNpc: boolean;
  disembarked?: boolean;
  trafficAxis?: 'x' | 'z';
  trafficDir?: 1 | -1;
  trafficLaneCoord?: number;
  sirenActive?: boolean;
}

const wheelGeoCache = new Map<
  string,
  {
    tire: THREE.BufferGeometry;
    rimBarrel: THREE.BufferGeometry;
    spokes: THREE.BufferGeometry;
    disc: THREE.BufferGeometry;
    hub: THREE.BufferGeometry;
  }
>();

function getWheelGeos(radius: number, width: number) {
  const key = `${radius.toFixed(2)}_${width.toFixed(2)}`;
  let cached = wheelGeoCache.get(key);
  if (!cached) {
    const tire = new THREE.CylinderGeometry(radius, radius, width, 20);
    tire.rotateZ(Math.PI / 2);

    // Recessed dark alloy inner barrel
    const rimBarrel = new THREE.CylinderGeometry(radius * 0.69, radius * 0.69, width * 0.92, 16);
    rimBarrel.rotateZ(Math.PI / 2);

    // Metallic brake rotor disc inside wheel
    const disc = new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, width * 0.36, 14);
    disc.rotateZ(Math.PI / 2);

    // 5-Spoke split alloy rim merged into a single BufferGeometry for zero extra draw calls
    const spokeParts: THREE.BufferGeometry[] = [];
    const outerRing = new THREE.TorusGeometry(radius * 0.67, 0.018, 6, 20);
    outerRing.rotateY(Math.PI / 2);
    outerRing.translate(width * 0.44, 0, 0);
    spokeParts.push(outerRing.toNonIndexed());
    const outerRingIn = outerRing.clone();
    outerRingIn.translate(-width * 0.88, 0, 0);
    spokeParts.push(outerRingIn.toNonIndexed());

    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      for (const sOff of [-0.14, 0.14]) {
        const sp = new THREE.BoxGeometry(0.025, radius * 0.62, 0.026);
        sp.translate(0, radius * 0.34, 0);
        sp.rotateX(ang + sOff);
        sp.translate(width * 0.43, 0, 0);
        spokeParts.push(sp.toNonIndexed());

        const spIn = sp.clone();
        spIn.translate(-width * 0.86, 0, 0);
        spokeParts.push(spIn.toNonIndexed());
      }
    }
    const spokes = mergeGeometries(spokeParts, false)!;
    spokeParts.forEach((p) => p.dispose());

    const hub = new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width + 0.025, 10);
    hub.rotateZ(Math.PI / 2);

    cached = { tire, rimBarrel, spokes, disc, hub };
    wheelGeoCache.set(key, cached);
  }
  return cached;
}

const sharedTireMat = new THREE.MeshStandardMaterial({
  color: '#14161a',
  roughness: 0.82,
  metalness: 0.05,
});
const sharedRimMat = new THREE.MeshStandardMaterial({
  color: '#d4d8df',
  roughness: 0.16,
  metalness: 0.92,
  envMapIntensity: 1.5,
});
const sharedInnerBarrelMat = new THREE.MeshStandardMaterial({
  color: '#1b1e24',
  roughness: 0.45,
  metalness: 0.65,
});
const sharedDiscMat = new THREE.MeshStandardMaterial({
  color: '#8c929c',
  roughness: 0.28,
  metalness: 0.85,
});
const sharedHubMat = new THREE.MeshStandardMaterial({
  color: '#1d2026',
  roughness: 0.25,
  metalness: 0.75,
});
const sharedBlackMirrorMat = new THREE.MeshPhysicalMaterial({
  color: '#0c0e12',
  roughness: 0.12,
  metalness: 0.35,
  clearcoat: 1.0,
  clearcoatRoughness: 0.05,
  envMapIntensity: 1.65,
});
const sharedMirrorGlassMat = new THREE.MeshStandardMaterial({
  color: '#9db4c8',
  roughness: 0.05,
  metalness: 0.96,
  envMapIntensity: 1.9,
});
const sharedChromeMat = new THREE.MeshStandardMaterial({
  color: '#e5e9ef',
  roughness: 0.12,
  metalness: 0.96,
  envMapIntensity: 1.65,
});
const sharedCarbonMat = new THREE.MeshStandardMaterial({
  color: '#17191e',
  roughness: 0.34,
  metalness: 0.32,
});

function createBodyProfile(spec: VehicleSpec): THREE.BufferGeometry {
  const L = spec.length * 0.5;
  const H = spec.height;
  const shape = new THREE.Shape();

  if (spec.id === 'supercar') {
    // Lamborghini sharp low wedge profile
    shape.moveTo(-L, 0.22);
    shape.lineTo(L * 0.97, 0.19);
    shape.lineTo(L, 0.36);
    shape.lineTo(L * 0.68, 0.54);
    shape.lineTo(L * 0.44, 0.63);
    shape.lineTo(L * 0.12, H);
    shape.lineTo(-L * 0.36, H * 0.97);
    shape.lineTo(-L * 0.88, 0.76);
    shape.lineTo(-L, 0.68);
    shape.closePath();
  } else if (spec.id === 'coupe') {
    // Porsche 911 smooth sloped fastback silhouette
    shape.moveTo(-L, 0.25);
    shape.lineTo(L * 0.96, 0.24);
    shape.lineTo(L, 0.52);
    shape.lineTo(L * 0.52, 0.66);
    shape.lineTo(L * 0.16, H * 0.98);
    shape.lineTo(-L * 0.12, H);
    shape.lineTo(-L * 0.58, H * 0.86);
    shape.lineTo(-L * 0.92, 0.72);
    shape.lineTo(-L, 0.62);
    shape.closePath();
  } else if (spec.id === 'muscle') {
    // BMW M4 athletic coupe with sculpted long hood & short rear deck
    shape.moveTo(-L, 0.26);
    shape.lineTo(L * 0.97, 0.24);
    shape.lineTo(L, 0.62);
    shape.lineTo(L * 0.45, 0.76);
    shape.lineTo(L * 0.12, H);
    shape.lineTo(-L * 0.48, H * 0.98);
    shape.lineTo(-L * 0.86, 0.84);
    shape.lineTo(-L, 0.75);
    shape.closePath();
  } else if (spec.id === 'sedan') {
    // Rolls-Royce Phantom tall dignified upright front & formal saloon roofline
    shape.moveTo(-L, 0.26);
    shape.lineTo(L * 0.98, 0.25);
    shape.lineTo(L, 0.86);
    shape.lineTo(L * 0.42, 0.92);
    shape.lineTo(L * 0.16, H);
    shape.lineTo(-L * 0.64, H);
    shape.lineTo(-L * 0.92, 0.86);
    shape.lineTo(-L, 0.78);
    shape.closePath();
  } else if (spec.id === 'suv') {
    shape.moveTo(-L, 0.32);
    shape.lineTo(L * 0.96, 0.3);
    shape.lineTo(L, 0.92);
    shape.lineTo(L * 0.48, 1.02);
    shape.lineTo(L * 0.2, H);
    shape.lineTo(-L * 0.86, H * 0.98);
    shape.lineTo(-L, 0.96);
    shape.closePath();
  } else if (spec.id === 'pickup') {
    shape.moveTo(-L, 0.34);
    shape.lineTo(L * 0.96, 0.32);
    shape.lineTo(L, 0.94);
    shape.lineTo(L * 0.48, 1.04);
    shape.lineTo(L * 0.2, H);
    shape.lineTo(-L * 0.18, H);
    shape.lineTo(-L * 0.22, 0.98);
    shape.lineTo(-L, 0.96);
    shape.closePath();
  } else {
    // Police Interceptor
    shape.moveTo(-L, 0.26);
    shape.lineTo(L * 0.97, 0.24);
    shape.lineTo(L, 0.66);
    shape.lineTo(L * 0.48, 0.78);
    shape.lineTo(L * 0.18, H);
    shape.lineTo(-L * 0.52, H);
    shape.lineTo(-L * 0.85, 0.82);
    shape.lineTo(-L, 0.74);
    shape.closePath();
  }

  const width = spec.width * 0.86;
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.065,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildWheelMesh(radius: number, width: number): THREE.Group {
  const grp = new THREE.Group();
  const geos = getWheelGeos(radius, width);
  grp.add(
    new THREE.Mesh(geos.tire, sharedTireMat),
    new THREE.Mesh(geos.rimBarrel, sharedInnerBarrelMat),
    new THREE.Mesh(geos.disc, sharedDiscMat),
    new THREE.Mesh(geos.spokes, sharedRimMat),
    new THREE.Mesh(geos.hub, sharedHubMat)
  );
  return grp;
}

function addBlackSideMirrors(bodyGroup: THREE.Group, spec: VehicleSpec) {
  const mirrorY =
    spec.id === 'supercar'
      ? 0.78
      : spec.id === 'suv' || spec.id === 'pickup'
      ? 1.18
      : spec.id === 'sedan'
      ? 1.02
      : 0.88;
  const mirrorZ = spec.length * 0.13;

  for (const side of [-1, 1]) {
    const mirrorUnit = new THREE.Group();
    mirrorUnit.position.set(side * (spec.width * 0.45), mirrorY, mirrorZ);

    // Aerodynamic black mounting arm
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.036, 0.055), sharedBlackMirrorMat);
    stalk.position.set(side * 0.06, 0.01, 0);
    stalk.rotation.z = side * 0.25;

    // Gloss-black mirror housing cap
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.088, 0.125), sharedBlackMirrorMat);
    housing.position.set(side * 0.14, 0.038, -0.02);
    housing.rotation.y = side * -0.18;

    // Reflective mirror glass facing driver/rearward (-Z)
    const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.145, 0.068), sharedMirrorGlassMat);
    mirrorGlass.position.set(side * 0.14, 0.038, -0.085);
    mirrorGlass.rotation.y = Math.PI + side * -0.18;

    mirrorUnit.add(stalk, housing, mirrorGlass);
    bodyGroup.add(mirrorUnit);
  }
}

function getCarSeatOffset(vehicleClass: VehicleClass): THREE.Vector3 {
  switch (vehicleClass) {
    case 'motorcycle':
      // Pelvis sits flush on saddle (seat top y = 0.83, z = -0.28; bike hips.y = 0.12)
      return new THREE.Vector3(0, 0.74, -0.28);
    case 'yacht':
      return new THREE.Vector3(0, 1.38, -0.35);
    case 'helicopter':
      return new THREE.Vector3(0.42, 0.72, 0.85);
    case 'supercar':
      return new THREE.Vector3(0.36, 0.2, -0.06);
    case 'coupe':
    case 'muscle':
      return new THREE.Vector3(0.36, 0.28, -0.06);
    case 'suv':
    case 'pickup':
      return new THREE.Vector3(0.38, 0.56, -0.02);
    case 'sedan':
    case 'police':
    default:
      return new THREE.Vector3(0.36, 0.36, -0.05);
  }
}

export function createVehicleEntity(
  id: number,
  vehicleClass: VehicleClass,
  x: number,
  z: number,
  yaw: number,
  colorHex: string | undefined,
  role: VehicleEntity['role'],
  contactShadowTex: THREE.Texture,
  castShadow: boolean,
  isSoftwareGl: boolean
): VehicleEntity {
  const spec = VEHICLES[vehicleClass];
  const finalColor = colorHex || spec.defaultColor;

  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  // Ground contact shadow (cars/bikes only — boats sit on ocean water, helicopters use dynamic downwash dust)
  if (vehicleClass !== 'yacht' && vehicleClass !== 'helicopter') {
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.width * 1.35, spec.length * 1.2),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    group.add(shadow);
  }

  // Deep Showroom Clearcoat Metallic Paint (catches sun & coastal sky reflections)
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: finalColor,
    metalness: 0.78,
    roughness: 0.14,
    clearcoat: isSoftwareGl ? 0.45 : 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.75,
  });

  const trimMat = sharedCarbonMat;
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#111a24',
    roughness: 0.05,
    metalness: 0.35,
    clearcoat: isSoftwareGl ? 0.3 : 0.9,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.62,
    envMapIntensity: 1.6,
  });
  const interiorMat = new THREE.MeshStandardMaterial({
    color: '#2a2420',
    roughness: 0.85,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff8ea',
    emissive: '#ffedd0',
    emissiveIntensity: 0.3,
    roughness: 0.15,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#9b1814',
    emissive: '#eb241b',
    emissiveIntensity: 0.4,
    roughness: 0.2,
  });

  const wheels: THREE.Group[] = [];
  let wakeMesh: THREE.Mesh | undefined;
  let wakeMat: THREE.MeshBasicMaterial | undefined;
  let sirenBarL: THREE.MeshStandardMaterial | undefined;
  let sirenBarR: THREE.MeshStandardMaterial | undefined;
  let heli: HelicopterHandles | undefined;
  const seatOffset = getCarSeatOffset(vehicleClass);

  if (vehicleClass === 'helicopter') {
    const built = buildHelicopterRig(
      paintMat,
      glassMat,
      trimMat,
      interiorMat,
      sharedChromeMat,
      headlightMat,
      taillightMat,
      contactShadowTex,
      isSoftwareGl
    );
    // Transfer built children into existing bodyGroup & extras into group
    while (built.bodyGroup.children.length > 0) {
      bodyGroup.add(built.bodyGroup.children[0]);
    }
    for (const extra of built.groupExtras) {
      group.add(extra);
    }
    heli = built.handles;
  } else if (vehicleClass === 'yacht') {
    const hullWhiteMat = new THREE.MeshPhysicalMaterial({
      color: '#f4f1ea',
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: isSoftwareGl ? 0.3 : 0.85,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.4,
    });
    const teakDeckMat = new THREE.MeshStandardMaterial({
      color: '#825735',
      roughness: 0.78,
      metalness: 0.04,
    });
    const chromeMat = sharedChromeMat;

    // 1. Sculpted Main V-Hull (+Z forward bow)
    const mainHull = new THREE.Mesh(new THREE.BoxGeometry(3.55, 1.35, 9.2), hullWhiteMat);
    mainHull.position.set(0, 0.45, -0.8);

    const bowProw = new THREE.Mesh(new THREE.ConeGeometry(1.88, 3.4, 4), hullWhiteMat);
    bowProw.rotation.x = Math.PI / 2;
    bowProw.rotation.z = Math.PI / 4;
    bowProw.scale.set(1.34, 1.0, 0.52);
    bowProw.position.set(0, 0.54, 4.9);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.64, 0.24, 9.3), paintMat);
    stripe.position.set(0, 0.85, -0.8);
    const bowStripe = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.2, 2.2), paintMat);
    bowStripe.position.set(0, 0.88, 4.35);

    const foredeck = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.1, 4.4), teakDeckMat);
    foredeck.position.set(0, 1.15, 2.7);
    const cockpitFloor = new THREE.Mesh(new THREE.BoxGeometry(2.95, 0.1, 4.8), teakDeckMat);
    cockpitFloor.position.set(0, 1.06, -2.5);
    const swimPlatform = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.16, 1.15), teakDeckMat);
    swimPlatform.position.set(0, 0.46, -5.8);

    const cabinBase = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.65, 3.2), hullWhiteMat);
    cabinBase.position.set(0, 1.46, 1.4);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.62, 1.45), glassMat);
    windshield.position.set(0, 1.98, 1.15);
    windshield.rotation.x = -0.35;

    const archTop = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.14, 0.9), paintMat);
    archTop.position.set(0, 2.72, -0.9);
    for (const side of [-1.28, 1.28]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.32), hullWhiteMat);
      pillar.position.set(side, 2.15, -0.85);
      pillar.rotation.x = 0.22;
      bodyGroup.add(pillar);
    }
    const radome = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.24, 12), hullWhiteMat);
    radome.position.set(0, 2.9, -0.9);

    const helmConsole = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.72, 0.65), trimMat);
    helmConsole.position.set(0, 1.46, 0.48);
    const helmWheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 14), chromeMat);
    helmWheel.position.set(0, 1.84, 0.18);
    helmWheel.rotation.x = -0.38;
    const captainChair = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.56, 0.56), interiorMat);
    captainChair.position.set(0, 1.44, -0.58);
    const captainBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.58, 0.14), interiorMat);
    captainBack.position.set(0, 1.84, -0.82);

    const aftBench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.48, 0.75), hullWhiteMat);
    aftBench.position.set(0, 1.35, -4.5);
    for (const side of [-1.35, 1.35]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.8, 6), chromeMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(side, 1.48, 2.7);
      bodyGroup.add(rail);
    }

    for (const ex of [-0.62, 0.62]) {
      const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.58), trimMat);
      cowl.position.set(ex, 0.88, -5.68);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.68, 0.28), chromeMat);
      leg.position.set(ex, 0.34, -5.68);
      bodyGroup.add(cowl, leg);
    }

    for (const side of [-1, 1]) {
      const bowLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.08), headlightMat);
      bowLight.position.set(side * 0.58, 1.18, 5.15);
      bodyGroup.add(bowLight);
    }
    const navPort = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.18),
      new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 1.5 })
    );
    navPort.position.set(-1.42, 1.85, 1.1);
    const navStbd = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.18),
      new THREE.MeshStandardMaterial({ color: '#16a34a', emissive: '#22c55e', emissiveIntensity: 1.5 })
    );
    navStbd.position.set(1.42, 1.85, 1.1);

    const wakeGeo = new THREE.PlaneGeometry(4.2, 11.5, 1, 1);
    wakeGeo.rotateX(-Math.PI / 2);
    const wPos = wakeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < wPos.count; i++) {
      const wz = wPos.getZ(i);
      if (wz > 0) wPos.setX(i, wPos.getX(i) * 0.42);
    }
    wakeGeo.translate(0, 0, -5.75);
    wakeMat = new THREE.MeshBasicMaterial({
      color: '#eaf6fa',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
    wakeMesh.position.set(0, 0.15, -5.8);
    group.add(wakeMesh);

    bodyGroup.add(
      mainHull,
      bowProw,
      stripe,
      bowStripe,
      foredeck,
      cockpitFloor,
      swimPlatform,
      cabinBase,
      windshield,
      archTop,
      radome,
      helmConsole,
      helmWheel,
      captainChair,
      captainBack,
      aftBench,
      navPort,
      navStbd
    );
  } else if (vehicleClass === 'motorcycle') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 1.35), trimMat);
    frame.position.set(0, 0.55, 0);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.68), paintMat);
    tank.position.set(0, 0.82, 0.12);
    const fairing = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.65, 6), paintMat);
    fairing.rotation.x = Math.PI * 0.42;
    fairing.position.set(0, 0.86, 0.68);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.04), glassMat);
    windshield.rotation.x = -0.55;
    windshield.position.set(0, 1.04, 0.58);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.58), interiorMat);
    seat.position.set(0, 0.78, -0.28);

    const handlebars = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.04, 0.05), sharedChromeMat);
    handlebars.position.set(0, 0.95, 0.38);
    const pegs = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.06), sharedChromeMat);
    pegs.position.set(0, 0.36, -0.22);

    // Dual black sportbike bar-end mirrors
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.04), sharedBlackMirrorMat);
      m.position.set(side * 0.33, 1.02, 0.42);
      bodyGroup.add(m);
    }

    const headLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.08), headlightMat);
    headLight.position.set(0, 0.82, 0.92);
    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.06), taillightMat);
    tailLight.position.set(0, 0.82, -0.82);

    bodyGroup.add(frame, tank, fairing, windshield, seat, handlebars, pegs, headLight, tailLight);

    for (const wz of [0.74, -0.72]) {
      const w = buildWheelMesh(0.33, 0.15);
      w.position.set(0, 0.33, wz);
      group.add(w);
      wheels.push(w);
    }
  } else {
    const bodyGeo = createBodyProfile(spec);
    const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
    bodyGroup.add(bodyMesh);

    if (vehicleClass === 'police') {
      const whiteDoor = new THREE.Mesh(
        new THREE.BoxGeometry(spec.width * 0.94, 0.46, spec.length * 0.36),
        new THREE.MeshPhysicalMaterial({
          color: '#edeae2',
          roughness: 0.2,
          metalness: 0.15,
          clearcoat: isSoftwareGl ? 0.3 : 0.85,
        })
      );
      whiteDoor.position.set(0, 0.64, 0.02);
      bodyGroup.add(whiteDoor);

      sirenBarL = new THREE.MeshStandardMaterial({
        color: '#2563eb',
        emissive: '#2563eb',
        emissiveIntensity: 0.2,
      });
      sirenBarR = new THREE.MeshStandardMaterial({
        color: '#dc2626',
        emissive: '#dc2626',
        emissiveIntensity: 0.2,
      });
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.09, 0.26), trimMat);
      barBase.position.set(0, spec.height + 0.08, -0.15);
      const podL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.24), sirenBarL);
      podL.position.set(-0.34, spec.height + 0.12, -0.15);
      const podR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 0.24), sirenBarR);
      podR.position.set(0.34, spec.height + 0.12, -0.15);
      bodyGroup.add(barBase, podL, podR);
    }

    // Greenhouse / Windshield & Side Windows
    const cabinW = spec.width * 0.78;
    const cabinH =
      spec.id === 'supercar'
        ? 0.33
        : spec.id === 'coupe'
        ? 0.38
        : spec.id === 'sedan'
        ? 0.44
        : 0.41;
    const glassCabin = new THREE.Mesh(
      new THREE.BoxGeometry(cabinW, cabinH, spec.length * 0.38),
      glassMat
    );
    glassCabin.position.set(
      0,
      spec.height - cabinH * 0.55,
      spec.id === 'sedan' ? -spec.length * 0.09 : -spec.length * 0.04
    );
    bodyGroup.add(glassCabin);

    // Visible Interior: Seats, Dash, Steering Wheel
    for (const sx of [-0.36, 0.36]) {
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 0.12), interiorMat);
      seatBack.position.set(sx, seatOffset.y + 0.28, seatOffset.z - 0.18);
      seatBack.rotation.x = -0.18;
      bodyGroup.add(seatBack);
    }
    const dash = new THREE.Mesh(new THREE.BoxGeometry(cabinW * 0.9, 0.16, 0.26), trimMat);
    dash.position.set(0, seatOffset.y + 0.34, 0.38);
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 6, 12), trimMat);
    steeringWheel.position.set(seatOffset.x, seatOffset.y + 0.44, 0.26);
    steeringWheel.rotation.x = -0.35;
    bodyGroup.add(dash, steeringWheel);

    // Gloss-Black Side Mirrors with Stalks & Mirror Glass on every car
    addBlackSideMirrors(bodyGroup, spec);

    // Lower Carbon Side Rocker Skirts for sleek grounded stance
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.09, spec.length * 0.56),
        trimMat
      );
      skirt.position.set(side * (spec.width * 0.46), 0.21, 0);
      bodyGroup.add(skirt);
    }

    // === BRAND-SPECIFIC EXTERIOR STYLING ===
    if (vehicleClass === 'supercar') {
      // LAMBORGHINI-INSPIRED: Carbon front splitter, Y-shaped DRL headlights, side aero scoops,
      // glass louvered V12 engine bay, rear diffuser, GT wing & Y-motif taillights
      const splitter = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.94, 0.05, 0.32), trimMat);
      splitter.position.set(0, 0.18, spec.length * 0.47);
      bodyGroup.add(splitter);

      // Aggressive angular hexagonal front air intakes
      for (const side of [-1, 1]) {
        const intake = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.16, 0.12), trimMat);
        intake.position.set(side * 0.56, 0.27, spec.length * 0.48);
        intake.rotation.y = side * -0.16;
        bodyGroup.add(intake);

        // Signature Y-Shaped LED DRL Headlights
        const hlMain = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.09), headlightMat);
        hlMain.position.set(side * 0.64, 0.46, spec.length * 0.44);
        hlMain.rotation.set(0.24, side * -0.32, side * 0.22);
        const hlFork = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.08), headlightMat);
        hlFork.position.set(side * 0.76, 0.5, spec.length * 0.4);
        hlFork.rotation.set(0.2, side * -0.45, side * -0.42);
        bodyGroup.add(hlMain, hlFork);

        // Mid-Engine Side Air Intake Blades behind doors
        const sideScoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.72), trimMat);
        sideScoop.position.set(side * (spec.width * 0.45), 0.56, -0.45);
        sideScoop.rotation.y = side * 0.14;
        const scoopBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.48), paintMat);
        scoopBlade.position.set(side * (spec.width * 0.49), 0.56, -0.5);
        bodyGroup.add(sideScoop, scoopBlade);

        // Sharp Y-Motif Rear Taillights
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.08), taillightMat);
        tl.position.set(side * 0.64, 0.66, -spec.length * 0.49);
        tl.rotation.z = side * -0.18;
        bodyGroup.add(tl);
      }

      // Transparent V12 Rear Engine Bay & Louvers
      const engineGlass = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.05, 1.05), glassMat);
      engineGlass.position.set(0, 0.88, -1.18);
      engineGlass.rotation.x = 0.22;
      bodyGroup.add(engineGlass);
      for (let i = 0; i < 3; i++) {
        const louver = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.03, 0.16), trimMat);
        louver.position.set(0, 0.94 - i * 0.06, -0.92 - i * 0.28);
        bodyGroup.add(louver);
      }

      // GT Rear Wing + Swan-Neck Struts + Carbon Diffuser + Quad Exhausts
      const wing = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.94, 0.045, 0.3), trimMat);
      wing.position.set(0, 1.05, -spec.length * 0.45);
      for (const sx of [-0.48, 0.48]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.24, 0.18), trimMat);
        strut.position.set(sx, 0.92, -spec.length * 0.44);
        bodyGroup.add(strut);
      }
      const diffuser = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.86, 0.16, 0.22), trimMat);
      diffuser.position.set(0, 0.26, -spec.length * 0.49);
      bodyGroup.add(wing, diffuser);

      for (const ex of [-0.26, -0.12, 0.12, 0.26]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 6), sharedChromeMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(ex, 0.44, -spec.length * 0.51);
        bodyGroup.add(pipe);
      }
    } else if (vehicleClass === 'coupe') {
      // PORSCHE 911 GT3-INSPIRED: Sculpted front fender haunches, oval quad-LED headlights,
      // full-width LED rear lightbar, swan-neck GT wing & twin center exhausts
      const frontChin = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.88, 0.06, 0.26), trimMat);
      frontChin.position.set(0, 0.22, spec.length * 0.47);
      const lowerGrill = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.68, 0.14, 0.1), trimMat);
      lowerGrill.position.set(0, 0.3, spec.length * 0.49);
      bodyGroup.add(frontChin, lowerGrill);

      for (const side of [-1, 1]) {
        // Raised rounded 911 front fender haunch flanking lower hood
        const fenderPod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 1.05), paintMat);
        fenderPod.position.set(side * (spec.width * 0.32), 0.54, spec.length * 0.27);
        bodyGroup.add(fenderPod);

        // Signature Oval Porsche Headlights
        const hlRing = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 14), sharedChromeMat);
        hlRing.rotation.x = Math.PI * 0.32;
        hlRing.position.set(side * (spec.width * 0.32), 0.58, spec.length * 0.42);
        const hlCore = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.09, 14), headlightMat);
        hlCore.rotation.x = Math.PI * 0.32;
        hlCore.position.set(side * (spec.width * 0.32), 0.585, spec.length * 0.425);
        bodyGroup.add(hlRing, hlCore);

        // Wide Rear Haunch Hip Flare
        const rearFlare = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 1.15), paintMat);
        rearFlare.position.set(side * (spec.width * 0.44), 0.58, -spec.length * 0.28);
        bodyGroup.add(rearFlare);
      }

      // Full-Width Porsche LED Lightbar across the rear
      const lightbar = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.82, 0.055, 0.08), taillightMat);
      lightbar.position.set(0, 0.68, -spec.length * 0.49);
      bodyGroup.add(lightbar);

      // GT3 Swan-Neck Rear Wing + Central Twin Sport Exhausts
      const wing = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.88, 0.045, 0.28), trimMat);
      wing.position.set(0, 1.06, -spec.length * 0.44);
      for (const sx of [-0.38, 0.38]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.16), trimMat);
        strut.position.set(sx, 0.93, -spec.length * 0.43);
        bodyGroup.add(strut);
      }
      bodyGroup.add(wing);

      for (const ex of [-0.11, 0.11]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.16, 10), sharedChromeMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(ex, 0.27, -spec.length * 0.51);
        bodyGroup.add(pipe);
      }
    } else if (vehicleClass === 'sedan') {
      // ROLLS-ROYCE PHANTOM/GHOST-INSPIRED: Upright chrome Pantheon grille with vertical slats,
      // metallic Spirit hood ornament, chrome window & coachline trim, formal jewel taillights
      const grilleBack = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.48, 0.08), trimMat);
      grilleBack.position.set(0, 0.58, spec.length * 0.49);
      const grilleTop = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.055, 0.11), sharedChromeMat);
      grilleTop.position.set(0, 0.82, spec.length * 0.495);
      const grilleBot = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.045, 0.11), sharedChromeMat);
      grilleBot.position.set(0, 0.35, spec.length * 0.495);
      bodyGroup.add(grilleBack, grilleTop, grilleBot);

      // 7 Vertical Chrome Pantheon Slats
      for (let i = -3; i <= 3; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.44, 0.1), sharedChromeMat);
        slat.position.set(i * 0.105, 0.58, spec.length * 0.5);
        bodyGroup.add(slat);
      }

      // Metallic Spirit Hood Ornament on Nose Crown
      const ornamentBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.05, 8), sharedChromeMat);
      ornamentBase.position.set(0, 0.88, spec.length * 0.465);
      const ornamentWings = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.04), sharedChromeMat);
      ornamentWings.position.set(0, 0.93, spec.length * 0.46);
      ornamentWings.rotation.x = -0.35;
      bodyGroup.add(ornamentBase, ornamentWings);

      // Framed Luxury Rectangular LED Headlights & Coachline Chrome Belt Trim
      for (const side of [-1, 1]) {
        const hlFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), sharedChromeMat);
        hlFrame.position.set(side * 0.63, 0.66, spec.length * 0.485);
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.09, 0.09), headlightMat);
        hl.position.set(side * 0.63, 0.66, spec.length * 0.49);
        bodyGroup.add(hlFrame, hl);

        // Chrome coachline belt strip along both flanks
        const coachTrim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, spec.length * 0.72), sharedChromeMat);
        coachTrim.position.set(side * (spec.width * 0.47), 0.86, 0.05);
        bodyGroup.add(coachTrim);

        // Upright Jewel Taillights with Chrome Surround
        const tlFrame = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.08), sharedChromeMat);
        tlFrame.position.set(side * 0.68, 0.68, -spec.length * 0.49);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.2, 0.09), taillightMat);
        tl.position.set(side * 0.68, 0.68, -spec.length * 0.495);
        bodyGroup.add(tlFrame, tl);

        const pipe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.12), sharedChromeMat);
        pipe.position.set(side * 0.56, 0.28, -spec.length * 0.5);
        bodyGroup.add(pipe);
      }
    } else if (vehicleClass === 'muscle') {
      // BMW M4 CS-INSPIRED: Sculpted power-dome hood bulge, iconic Twin Kidney Grille
      // with gloss-black surrounds, twin L-halo angel-eye DRLs, M gills & quad exhausts
      const powerDome = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 1.18), paintMat);
      powerDome.position.set(0, 0.72, spec.length * 0.21);
      powerDome.rotation.x = 0.08;
      bodyGroup.add(powerDome);

      const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.92, 0.06, 0.26), sharedBlackMirrorMat);
      frontSplitter.position.set(0, 0.22, spec.length * 0.47);
      bodyGroup.add(frontSplitter);

      // Iconic BMW Twin Kidney Grille (Left + Right tall gloss-black frames)
      for (const side of [-1, 1]) {
        const kidneyFrame = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.09), sharedBlackMirrorMat);
        kidneyFrame.position.set(side * 0.19, 0.47, spec.length * 0.492);
        const kidneyCore = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 0.1), trimMat);
        kidneyCore.position.set(side * 0.19, 0.47, spec.length * 0.495);
        bodyGroup.add(kidneyFrame, kidneyCore);

        // Twin Angel-Eye / L-Shaped BMW DRL Headlights
        const hlOuter = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.08), headlightMat);
        hlOuter.position.set(side * 0.72, 0.56, spec.length * 0.475);
        const hlInner = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.075, 0.08), headlightMat);
        hlInner.position.set(side * 0.53, 0.55, spec.length * 0.482);
        bodyGroup.add(hlOuter, hlInner);

        // Front Fender Black M-Sport Side Air Breather
        const mGill = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.24), sharedBlackMirrorMat);
        mGill.position.set(side * (spec.width * 0.46), 0.54, spec.length * 0.16);
        bodyGroup.add(mGill);

        // Sleek Wrap-Around BMW L-Taillights
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.09), taillightMat);
        tl.position.set(side * 0.62, 0.72, -spec.length * 0.485);
        bodyGroup.add(tl);
      }

      // Gloss-Black Trunk Lip Spoiler & M Quad Exhausts
      const lipSpoiler = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.82, 0.055, 0.14), sharedBlackMirrorMat);
      lipSpoiler.position.set(0, 0.87, -spec.length * 0.46);
      bodyGroup.add(lipSpoiler);

      for (const ex of [-0.56, -0.4, 0.4, 0.56]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 8), sharedChromeMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(ex, 0.27, -spec.length * 0.5);
        bodyGroup.add(pipe);
      }
    } else {
      // SUV / Pickup / Police Interceptor
      const grille = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.62, 0.22, 0.1), trimMat);
      grille.position.set(0, 0.44, spec.length * 0.49);
      bodyGroup.add(grille);

      for (const ex of [-0.46, 0.46]) {
        const pipe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.055, 0.16, 8),
          sharedChromeMat
        );
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(ex, 0.28, -spec.length * 0.5);
        bodyGroup.add(pipe);
      }

      for (const side of [-1, 1]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.08), headlightMat);
        hl.position.set(side * (spec.width * 0.32), 0.62, spec.length * 0.485);
        bodyGroup.add(hl);

        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.08), taillightMat);
        tl.position.set(side * (spec.width * 0.31), 0.68, -spec.length * 0.485);
        bodyGroup.add(tl);
      }
    }

    const wheelR = vehicleClass === 'suv' || vehicleClass === 'pickup' ? 0.42 : 0.34;
    const wheelW = 0.25;
    const trackX = spec.width * 0.45;
    const frontZ = spec.length * 0.31;
    const rearZ = -spec.length * 0.31;

    const wheelCoords: [number, number][] = [
      [-trackX, frontZ],
      [trackX, frontZ],
      [-trackX, rearZ],
      [trackX, rearZ],
    ];
    for (const [wx, wz] of wheelCoords) {
      const w = buildWheelMesh(wheelR, wheelW);
      w.position.set(wx, wheelR, wz);
      group.add(w);
      wheels.push(w);
    }
  }

  // Zero-GPU-light additive headlight projection cones on the road ahead
  let headlightBeamMat: THREE.MeshBasicMaterial | null = null;
  if (role !== 'traffic' && vehicleClass !== 'helicopter') {
    headlightBeamMat = new THREE.MeshBasicMaterial({
      color: '#ffefcc',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamGeo = new THREE.PlaneGeometry(spec.width * 1.45, 13);
    beamGeo.rotateX(-Math.PI / 2);
    const beam = new THREE.Mesh(beamGeo, headlightBeamMat);
    beam.position.set(0, 0.09, spec.length * 0.5 + 6.3);
    group.add(beam);
  }

  if (castShadow) {
    bodyGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
  }

  group.position.set(x, 0, z);
  group.rotation.y = yaw;

  return {
    id,
    spec,
    group,
    bodyGroup,
    wheels,
    paintMat,
    headlightMat,
    taillightMat,
    headlightBeamMat,
    wakeMesh,
    wakeMat,
    sirenBarL,
    sirenBarR,
    heli,
    seatOffset,
    colorHex: finalColor,
    x,
    y: vehicleClass === 'yacht' ? -0.35 : 0,
    z,
    yaw,
    vx: 0,
    vz: 0,
    speed: 0,
    steerAngle: 0,
    wheelSpin: 0,
    health: 100,
    headlightsOn: false,
    role,
    occupiedByNpc: role === 'traffic' || role === 'police',
  };
}

function stepYachtPhysics(
  v: VehicleEntity,
  dt: number,
  throttle: number,
  steer: number,
  handbrake: boolean,
  nightBlend: number,
  time: number,
  onImpact?: (strength: number) => void
) {
  const spec = v.spec;
  const fwdX = Math.sin(v.yaw);
  const fwdZ = Math.cos(v.yaw);
  const rightX = Math.cos(v.yaw);
  const rightZ = -Math.sin(v.yaw);

  let fwdSpeed = v.vx * fwdX + v.vz * fwdZ;
  let latSpeed = v.vx * rightX + v.vz * rightZ;

  // Hydrodynamic propulsion & smooth water glide drag
  if (throttle > 0.05) {
    fwdSpeed += spec.accel * throttle * dt;
  } else if (throttle < -0.05) {
    if (fwdSpeed > 1.2) {
      fwdSpeed -= spec.brake * Math.abs(throttle) * dt;
    } else {
      fwdSpeed -= spec.accel * 0.48 * Math.abs(throttle) * dt;
    }
  } else {
    fwdSpeed = THREE.MathUtils.damp(fwdSpeed, 0, 0.72, dt);
  }

  if (handbrake) {
    fwdSpeed = THREE.MathUtils.damp(fwdSpeed, 0, 2.8, dt);
  }

  fwdSpeed = THREE.MathUtils.clamp(fwdSpeed, -spec.maxSpeed * 0.34, spec.maxSpeed);
  latSpeed = THREE.MathUtils.damp(latSpeed, 0, spec.grip, dt);

  // Rudder turns smoothly even at low dock maneuvering speeds
  const speedRatio = THREE.MathUtils.clamp(Math.abs(fwdSpeed) / 16, 0, 1);
  const rudderAuth = Math.abs(fwdSpeed) > 0.35 || Math.abs(throttle) > 0.1 ? 0.38 + 0.62 * speedRatio : 0;
  const reverseSign = fwdSpeed >= -0.2 ? 1 : -1;
  v.steerAngle = THREE.MathUtils.damp(v.steerAngle, steer * 0.5, 6, dt);
  if (rudderAuth > 0) {
    v.yaw += steer * spec.turnSpeed * rudderAuth * reverseSign * dt;
  }

  const nFwdX = Math.sin(v.yaw);
  const nFwdZ = Math.cos(v.yaw);
  const nRightX = Math.cos(v.yaw);
  const nRightZ = -Math.sin(v.yaw);

  v.vx = nFwdX * fwdSpeed + nRightX * latSpeed;
  v.vz = nFwdZ * fwdSpeed + nRightZ * latSpeed;
  v.speed = fwdSpeed;

  // Deep ocean bounds (-410..-92.8 offshore, -320..320 coastline)
  let nextX = THREE.MathUtils.clamp(v.x + v.vx * dt, -410, -92.8);
  let nextZ = THREE.MathUtils.clamp(v.z + v.vz * dt, -320, 320);

  // Soft shoreline & Marina Pier hull collision
  const pierBox = { minX: -131.5, maxX: -74.0, minZ: 31.8, maxZ: 40.2 };
  const hullR = spec.width * 0.56;
  const cx = THREE.MathUtils.clamp(nextX, pierBox.minX, pierBox.maxX);
  const cz = THREE.MathUtils.clamp(nextZ, pierBox.minZ, pierBox.maxZ);
  const dx = nextX - cx;
  const dz = nextZ - cz;
  const dSq = dx * dx + dz * dz;
  if (dSq < hullR * hullR) {
    const d = Math.sqrt(dSq) || 0.001;
    const overlap = hullR - d;
    nextX += (dx / d) * overlap;
    nextZ += (dz / d) * overlap;
    const impactMag = Math.hypot(v.vx, v.vz);
    if (impactMag > 5 && onImpact) onImpact(impactMag * 0.6);
    v.vx *= -0.25;
    v.vz *= -0.25;
    v.speed *= -0.25;
  }

  v.x = nextX;
  v.z = nextZ;

  // Sample 3D ocean waves at bow/stern/flanks for authentic buoyant heave, pitch & roll
  const hCenter = getOceanWaveHeight(v.x, v.z, time);
  const hBow = getOceanWaveHeight(v.x + nFwdX * 4.2, v.z + nFwdZ * 4.2, time);
  const hStern = getOceanWaveHeight(v.x - nFwdX * 4.2, v.z - nFwdZ * 4.2, time);
  const hPort = getOceanWaveHeight(v.x - nRightX * 1.6, v.z - nRightZ * 1.6, time);
  const hStbd = getOceanWaveHeight(v.x + nRightX * 1.6, v.z + nRightZ * 1.6, time);

  const planingLift = Math.min(0.28, Math.abs(v.speed) * 0.01);
  v.y = hCenter - 0.14 + planingLift;

  v.group.position.set(v.x, v.y, v.z);
  v.group.rotation.y = v.yaw;

  const wavePitch = Math.atan2(hStern - hBow, 8.4);
  const throttleBowRise = -THREE.MathUtils.clamp(v.speed / spec.maxSpeed, -0.3, 1) * 0.065;
  const targetPitch = wavePitch + throttleBowRise;

  const waveRoll = Math.atan2(hStbd - hPort, 3.2);
  const turnHeel = -steer * (0.25 + speedRatio * 0.75) * 0.14;
  const targetRoll = waveRoll + turnHeel;

  v.bodyGroup.rotation.x = THREE.MathUtils.damp(v.bodyGroup.rotation.x, targetPitch, 5.5, dt);
  v.bodyGroup.rotation.z = THREE.MathUtils.damp(v.bodyGroup.rotation.z, targetRoll, 5.5, dt);

  // Dynamic stern foam wake
  if (v.wakeMesh && v.wakeMat) {
    const spdNorm = THREE.MathUtils.clamp(Math.abs(v.speed) / 18, 0, 1.35);
    v.wakeMat.opacity = spdNorm > 0.04 ? Math.min(0.6, spdNorm * 0.48) : 0;
    v.wakeMesh.visible = v.wakeMat.opacity > 0.02;
    v.wakeMesh.scale.set(0.75 + spdNorm * 0.55, 1, 0.35 + spdNorm * 1.15);
  }

  const lightsLit = v.headlightsOn || nightBlend > 0.35;
  v.headlightMat.emissiveIntensity = lightsLit ? 2.4 : 0.25;
  if (v.headlightBeamMat) {
    v.headlightBeamMat.opacity = lightsLit ? (nightBlend > 0.35 ? 0.15 : 0.04) : 0;
  }
}

export function stepVehiclePhysics(
  v: VehicleEntity,
  dt: number,
  throttle: number,
  steer: number,
  handbrake: boolean,
  colliders: ColliderBox[],
  groundHeightAt: (x: number, z: number) => number,
  nightBlend: number,
  time: number,
  onImpact?: (strength: number) => void
) {
  if (v.spec.id === 'yacht') {
    stepYachtPhysics(v, dt, throttle, steer, handbrake, nightBlend, time, onImpact);
    return;
  }

  const spec = v.spec;
  const fwdX = Math.sin(v.yaw);
  const fwdZ = Math.cos(v.yaw);
  const rightX = Math.cos(v.yaw);
  const rightZ = -Math.sin(v.yaw);

  let fwdSpeed = v.vx * fwdX + v.vz * fwdZ;
  let latSpeed = v.vx * rightX + v.vz * rightZ;

  if (throttle > 0.05) {
    fwdSpeed += spec.accel * throttle * dt;
  } else if (throttle < -0.05) {
    if (fwdSpeed > 1.5) {
      fwdSpeed -= spec.brake * Math.abs(throttle) * dt;
    } else {
      fwdSpeed -= spec.accel * 0.55 * Math.abs(throttle) * dt;
    }
  } else {
    fwdSpeed = THREE.MathUtils.damp(fwdSpeed, 0, 1.35, dt);
  }

  if (handbrake) {
    fwdSpeed = THREE.MathUtils.damp(fwdSpeed, 0, 4.5, dt);
  }

  fwdSpeed = THREE.MathUtils.clamp(fwdSpeed, -spec.maxSpeed * 0.36, spec.maxSpeed);

  const grip = handbrake ? spec.grip * 0.25 : spec.grip;
  latSpeed = THREE.MathUtils.damp(latSpeed, 0, grip, dt);

  const speedRatio = THREE.MathUtils.clamp(Math.abs(fwdSpeed) / 14, 0, 1);
  const reverseSign = fwdSpeed >= -0.1 ? 1 : -1;
  const targetSteer = steer * 0.48;
  v.steerAngle = THREE.MathUtils.damp(v.steerAngle, targetSteer, 10, dt);

  if (Math.abs(fwdSpeed) > 0.4) {
    v.yaw += steer * spec.turnSpeed * speedRatio * (1 - speedRatio * 0.28) * reverseSign * dt;
  }

  const nFwdX = Math.sin(v.yaw);
  const nFwdZ = Math.cos(v.yaw);
  const nRightX = Math.cos(v.yaw);
  const nRightZ = -Math.sin(v.yaw);

  v.vx = nFwdX * fwdSpeed + nRightX * latSpeed;
  v.vz = nFwdZ * fwdSpeed + nRightZ * latSpeed;
  v.speed = fwdSpeed;

  const nextX = THREE.MathUtils.clamp(v.x + v.vx * dt, -84, 190);
  const nextZ = THREE.MathUtils.clamp(v.z + v.vz * dt, -172, 318);

  const radius = spec.width * 0.55;
  let resolvedX = nextX;
  let resolvedZ = nextZ;
  let collided = false;

  for (const box of colliders) {
    if ((box.minY ?? 0) > 2.8) continue;
    const closestX = THREE.MathUtils.clamp(resolvedX, box.minX, box.maxX);
    const closestZ = THREE.MathUtils.clamp(resolvedZ, box.minZ, box.maxZ);
    const dx = resolvedX - closestX;
    const dz = resolvedZ - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq) || 0.001;
      const overlap = radius - dist;
      resolvedX += (dx / dist) * overlap;
      resolvedZ += (dz / dist) * overlap;
      collided = true;
    }
  }

  if (collided) {
    const impactMag = Math.hypot(v.vx, v.vz);
    if (impactMag > 7 && onImpact) {
      onImpact(impactMag);
    }
    v.vx *= -0.32;
    v.vz *= -0.32;
    v.speed *= -0.32;
  }

  v.x = resolvedX;
  v.z = resolvedZ;
  v.y = groundHeightAt(v.x, v.z);

  v.group.position.set(v.x, v.y, v.z);
  v.group.rotation.y = v.yaw;

  const targetPitch = -throttle * 0.032;
  const targetRoll =
    spec.id === 'motorcycle'
      ? -steer * speedRatio * 0.42
      : steer * speedRatio * 0.05;
  v.bodyGroup.rotation.x = THREE.MathUtils.damp(v.bodyGroup.rotation.x, targetPitch, 8, dt);
  v.bodyGroup.rotation.z = THREE.MathUtils.damp(v.bodyGroup.rotation.z, targetRoll, 9, dt);

  v.wheelSpin += (v.speed / 0.36) * dt;
  if (v.wheels.length === 2) {
    v.wheels[0].rotation.y = v.steerAngle * 0.65;
    v.wheels[0].rotation.x = v.wheelSpin;
    v.wheels[1].rotation.x = v.wheelSpin;
  } else if (v.wheels.length === 4) {
    v.wheels[0].rotation.y = v.steerAngle;
    v.wheels[1].rotation.y = v.steerAngle;
    for (const w of v.wheels) {
      w.rotation.x = v.wheelSpin;
    }
  }

  const lightsLit = v.headlightsOn || nightBlend > 0.35;
  v.headlightMat.emissiveIntensity = lightsLit ? 2.4 : 0.2;
  if (v.headlightBeamMat) {
    v.headlightBeamMat.opacity = lightsLit ? (nightBlend > 0.35 ? 0.16 : 0.05) : 0;
  }
  const braking = throttle < -0.1 || handbrake;
  v.taillightMat.emissiveIntensity = braking ? 2.8 : lightsLit ? 1.1 : 0.25;

  if (v.sirenBarL && v.sirenBarR) {
    if (v.sirenActive) {
      const flash = Math.sin(time * 16) > 0;
      v.sirenBarL.emissiveIntensity = flash ? 4.0 : 0.25;
      v.sirenBarR.emissiveIntensity = flash ? 0.25 : 4.0;
    } else {
      v.sirenBarL.emissiveIntensity = 0.15;
      v.sirenBarR.emissiveIntensity = 0.15;
    }
  }
}
