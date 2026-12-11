import * as THREE from 'three';
import {
  BOUTIQUE_LOCATION,
  GARAGE_LOCATIONS,
  GAS_STATION_LOCATION,
  HELIPAD_ZONES,
} from './constants';
import type { LandingSurface } from './helicopter';
import type { WorldTextures } from './textures';
import type { HelipadZone } from './types';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  minY?: number;
}

export interface RoadSegment {
  axis: 'x' | 'z';
  coord: number; // x if axis==='z' (runs N-S), z if axis==='x' (runs E-W)
  min: number;
  max: number;
  width: number;
}

export const CITY_ROADS: RoadSegment[] = [
  // N-S Avenues (axis 'z')
  { axis: 'z', coord: -64, min: -165, max: 206, width: 12 },
  { axis: 'z', coord: -12, min: -165, max: 206, width: 12 },
  { axis: 'z', coord: 34, min: -165, max: 206, width: 12 },
  { axis: 'z', coord: 84, min: -126, max: 155, width: 12 },
  { axis: 'z', coord: 142, min: -126, max: 74, width: 11 },
  // E-W Streets (axis 'x')
  { axis: 'x', coord: -120, min: -70, max: 148, width: 12 },
  { axis: 'x', coord: -64, min: -70, max: 148, width: 12 },
  { axis: 'x', coord: 0, min: -70, max: 148, width: 12 },
  { axis: 'x', coord: 68, min: -70, max: 148, width: 12 },
  { axis: 'x', coord: 146, min: -70, max: 90, width: 12 },
  { axis: 'x', coord: 200, min: -70, max: 90, width: 12 },
];

export interface SeatingSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  label: string;
}

export interface WorldHandles {
  roadMaterial: THREE.MeshStandardMaterial;
  colliders: ColliderBox[];
  landingSurfaces: LandingSurface[];
  helipads: HelipadZone[];
  seatingSpots: SeatingSpot[];
  updateNightLights: (nightBlend: number, time: number) => void;
  groundHeightAt: (x: number, z: number) => number;
  isOnSand: (x: number, z: number) => boolean;
  isInsideInterior: (x: number, z: number) => boolean;
}

export function buildCoastalCity(
  scene: THREE.Scene,
  textures: WorldTextures,
  isSoftwareGl: boolean
): WorldHandles {
  const colliders: ColliderBox[] = [];
  const landingSurfaces: LandingSurface[] = [];
  const seatingSpots: SeatingSpot[] = [];
  const lampBulbs: THREE.MeshStandardMaterial[] = [];
  const windowEmissives: THREE.MeshStandardMaterial[] = [];
  let fountainSpray: THREE.Points | null = null;

  const addCollider = (cx: number, cz: number, w: number, d: number, h = 10, minY = 0) => {
    colliders.push({
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
      height: h,
      minY,
    });
  };

  // Ground terrain function: flat city plateau at y=0, gentle beach slope west of x=-76
  const groundHeightAt = (x: number, _z: number): number => {
    if (x < -76) {
      const t = THREE.MathUtils.clamp((-76 - x) / 18, 0, 1);
      return -0.55 * t;
    }
    return 0;
  };

  const isOnSand = (x: number, _z: number): boolean => x < -73;
  const isInsideInterior = (x: number, z: number): boolean =>
    x >= 47.0 && x <= 69.0 && z >= -52.0 && z <= -32.0;

  // 1. Base City Ground Plane (extends south to z=345 for Sunset Bay International Airport)
  const cityGroundGeo = new THREE.PlaneGeometry(360, 560);
  cityGroundGeo.rotateX(-Math.PI / 2);
  const cityGroundMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalk,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  textures.sidewalk.repeat.set(30, 44);
  const cityGround = new THREE.Mesh(cityGroundGeo, cityGroundMat);
  cityGround.position.set(105.5, 0, 65);
  cityGround.receiveShadow = true;
  scene.add(cityGround);

  // Sandy Beach Strip (x = -108.5 to -74.5, butts cleanly against city sidewalk)
  const beachGeo = new THREE.PlaneGeometry(34, 560, 14, 8);
  beachGeo.rotateX(-Math.PI / 2);
  const bPos = beachGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) {
    const lx = bPos.getX(i);
    const worldX = lx - 91.5;
    bPos.setY(i, groundHeightAt(worldX, 0));
  }
  beachGeo.computeVertexNormals();
  const beachMat = new THREE.MeshStandardMaterial({
    map: textures.sand,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.1,
  });
  const beachMesh = new THREE.Mesh(beachGeo, beachMat);
  beachMesh.position.set(-91.5, 0, 65);
  beachMesh.receiveShadow = true;
  scene.add(beachMesh);

  // Natural Coastal Hills Perimeter (East, North, South beyond airport & city so no void ever shows)
  const hillMat = new THREE.MeshStandardMaterial({
    color: '#4e5d3e',
    roughness: 0.95,
    metalness: 0.0,
  });
  const hillSpecs: [number, number, number, number, number][] = [
    [235, -40, 85, 34, 150],
    [245, 95, 95, 42, 160],
    [210, -195, 110, 32, 95],
    [45, -235, 160, 28, 70],
    [95, 370, 210, 28, 75],
    [-25, 365, 120, 22, 65],
  ];
  for (const [hx, hz, hw, hh, hd] of hillSpecs) {
    const geo = new THREE.ConeGeometry(Math.max(hw, hd) * 0.65, hh, 9);
    const mesh = new THREE.Mesh(geo, hillMat);
    mesh.position.set(hx, hh * 0.35 - 2, hz);
    mesh.scale.set(hw / Math.max(hw, hd), 1, hd / Math.max(hw, hd));
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // 2. Road Network + Lane Markings + Crosswalks
  const roadMaterial = new THREE.MeshStandardMaterial({
    map: textures.asphaltRoad,
    roughness: 0.84,
    metalness: 0.06,
    envMapIntensity: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const lineMat = new THREE.MeshStandardMaterial({
    color: '#d9c89e',
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: '#8e8980',
    roughness: 0.85,
  });

  for (const r of CITY_ROADS) {
    const len = r.max - r.min;
    const center = (r.min + r.max) * 0.5;
    const geo = new THREE.PlaneGeometry(
      r.axis === 'z' ? r.width : len,
      r.axis === 'z' ? len : r.width
    );
    geo.rotateX(-Math.PI / 2);
    const roadMesh = new THREE.Mesh(geo, roadMaterial);
    const roadY = r.axis === 'z' ? 0.024 : 0.032;
    roadMesh.position.set(r.axis === 'z' ? r.coord : center, roadY, r.axis === 'z' ? center : r.coord);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    // Center dashed lane divider
    const dashCount = Math.floor(len / 8);
    const dashGeo = new THREE.PlaneGeometry(
      r.axis === 'z' ? 0.22 : 3.2,
      r.axis === 'z' ? 3.2 : 0.22
    );
    dashGeo.rotateX(-Math.PI / 2);
    const dashes = new THREE.InstancedMesh(dashGeo, lineMat, dashCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < dashCount; i++) {
      const p = r.min + 4 + i * 8;
      dummy.position.set(r.axis === 'z' ? r.coord : p, roadY + 0.016, r.axis === 'z' ? p : r.coord);
      dummy.updateMatrix();
      dashes.setMatrixAt(i, dummy.matrix);
    }
    dashes.computeBoundingSphere();
    scene.add(dashes);
  }

  // Harbor Inlet Canal under Harbor Bridge (z ~ -120, x = -52..+18)
  // Visual bridge parapets & arches along z=-120 from x=-50 to x=22
  const bridgeRailGeo = new THREE.BoxGeometry(72, 1.05, 0.45);
  for (const dz of [-6.2, 6.2]) {
    const rail = new THREE.Mesh(bridgeRailGeo, curbMat);
    rail.position.set(-14, 0.55, -120 + dz);
    rail.castShadow = !isSoftwareGl;
    rail.receiveShadow = true;
    scene.add(rail);
    addCollider(-14, -120 + dz, 72, 0.6, 2);
  }
  // Suspension Pylons on Harbor Bridge
  const pylonMat = new THREE.MeshStandardMaterial({ color: '#c4bcb0', roughness: 0.55, metalness: 0.25 });
  for (const px of [-34, 6]) {
    for (const pz of [-126.5, -113.5]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.4, 15, 1.4), pylonMat);
      pylon.position.set(px, 7.5, pz);
      pylon.castShadow = !isSoftwareGl;
      scene.add(pylon);
    }
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 14), pylonMat);
    crossBeam.position.set(px, 13.8, -120);
    scene.add(crossBeam);
  }

  // Scenic Concrete Overpass Tunnel on Dockyard Expressway (z = 146, x = 0..24)
  const tunnelMat = new THREE.MeshStandardMaterial({ color: '#5c5a56', roughness: 0.85 });
  const tunnelRoof = new THREE.Mesh(new THREE.BoxGeometry(24, 1.2, 16), tunnelMat);
  tunnelRoof.position.set(12, 6.2, 146);
  tunnelRoof.castShadow = !isSoftwareGl;
  tunnelRoof.receiveShadow = true;
  scene.add(tunnelRoof);
  for (const tz of [138.6, 153.4]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(24, 6.0, 1.2), tunnelMat);
    wall.position.set(12, 3.0, tz);
    wall.castShadow = !isSoftwareGl;
    wall.receiveShadow = true;
    scene.add(wall);
    addCollider(12, tz, 24, 1.2, 6);
  }
  // Warm interior ceiling lights inside the tunnel
  const tunnelGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe0a8',
    emissive: '#ffbe6b',
    emissiveIntensity: 1.6,
  });
  for (const tx of [4, 12, 20]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.2, 0.8), tunnelGlowMat);
    strip.position.set(tx, 5.55, 146);
    scene.add(strip);
  }

  // 3. Oceanfront Boardwalk & Wooden Marina Pier
  const pierWoodMat = new THREE.MeshStandardMaterial({ map: textures.woodDeck, roughness: 0.8 });
  const boardwalk = new THREE.Mesh(
    new THREE.BoxGeometry(6.5, 0.25, 290),
    pierWoodMat
  );
  boardwalk.position.set(-74.5, 0.14, 15);
  boardwalk.receiveShadow = true;
  scene.add(boardwalk);

  // Sloped wooden access ramp connecting boardwalk (x=-71.5, y=0.26) up onto Marina Pier (x=-75.8, y=1.38)
  const pierRamp = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 5.6), pierWoodMat);
  pierRamp.position.set(-73.65, 0.72, 36);
  pierRamp.rotation.z = -Math.atan2(1.12, 4.3);
  pierRamp.receiveShadow = true;
  scene.add(pierRamp);

  // Marina Pier jutting into ocean at z = 36, from x = -75.5 to x = -131
  const pierDeck = new THREE.Mesh(
    new THREE.BoxGeometry(56, 0.45, 7.2),
    pierWoodMat
  );
  pierDeck.position.set(-103, 1.15, 36);
  pierDeck.castShadow = !isSoftwareGl;
  pierDeck.receiveShadow = true;
  scene.add(pierDeck);
  landingSurfaces.push({
    id: 'marina_pier_surface',
    name: 'Marina Pier',
    x: -103,
    z: 36,
    y: 1.38,
    shape: 'box',
    w: 55,
    d: 7.0,
  });

  // Pier wooden pilings & mooring bollards
  const pilingGeo = new THREE.CylinderGeometry(0.24, 0.26, 3.8, 8);
  const pilingMat = new THREE.MeshStandardMaterial({ color: '#4c3a2b', roughness: 0.9 });
  const bollardGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.55, 8);
  for (let px = -80; px >= -128; px -= 8) {
    for (const pz of [32.8, 39.2]) {
      const p = new THREE.Mesh(pilingGeo, pilingMat);
      p.position.set(px, -0.3, pz);
      scene.add(p);
      const b = new THREE.Mesh(bollardGeo, pilingMat);
      b.position.set(px, 1.62, pz);
      scene.add(b);
    }
  }

  // Lifeguard Tower & Beach Umbrellas
  const towerGrp = new THREE.Group();
  const tStilts = new THREE.MeshStandardMaterial({ color: '#d8d0c2', roughness: 0.85 });
  for (const sx of [-1.2, 1.2]) {
    for (const sz of [-1.2, 1.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.18), tStilts);
      leg.position.set(sx, 1.2, sz);
      towerGrp.add(leg);
    }
  }
  const tBooth = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.0, 2.8), tStilts);
  tBooth.position.y = 3.2;
  const tRoof = new THREE.Mesh(
    new THREE.ConeGeometry(2.3, 1.1, 4),
    new THREE.MeshStandardMaterial({ color: '#a84132', roughness: 0.75 })
  );
  tRoof.rotation.y = Math.PI / 4;
  tRoof.position.y = 4.7;
  towerGrp.add(tBooth, tRoof);
  towerGrp.position.set(-83, -0.18, -76);
  scene.add(towerGrp);

  const umbrellaColors = ['#c96f45', '#d9b56c', '#3c6e71', '#b84a39'];
  for (let i = 0; i < 8; i++) {
    const uz = -52 + i * 18 + (i > 4 ? 16 : 0);
    if (uz > -1 && uz < 16) continue; // Keep ocean overlook view completely clear
    const ux = -80 - (i % 2) * 3.5;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6),
      new THREE.MeshStandardMaterial({ color: '#cbbba4', roughness: 0.7 })
    );
    pole.position.set(ux, 1.0, uz);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.55, 0.65, 8),
      new THREE.MeshStandardMaterial({ color: umbrellaColors[i % umbrellaColors.length], roughness: 0.8 })
    );
    canopy.position.set(ux, 2.25, uz);
    scene.add(pole, canopy);
  }

  // 3B. Pacific Sunset Overlook & Coastal Seating Deck (x: -82.4..-75.6, z: 2.8..13.2)
  {
    const deckGrp = new THREE.Group();
    const cedarMat = new THREE.MeshStandardMaterial({ map: textures.woodDeck, color: '#a87d56', roughness: 0.78 });
    const teakMat = new THREE.MeshStandardMaterial({ color: '#6b4528', roughness: 0.52, metalness: 0.06 });
    const cushionMat = new THREE.MeshStandardMaterial({ color: '#ebe4d6', roughness: 0.85 });
    const pillowWarmMat = new THREE.MeshStandardMaterial({ color: '#c45b3b', roughness: 0.85 });
    const pillowTealMat = new THREE.MeshStandardMaterial({ color: '#35666b', roughness: 0.85 });
    const railSteelMat = new THREE.MeshStandardMaterial({ color: '#373b42', roughness: 0.35, metalness: 0.82 });
    const railGlassMat = new THREE.MeshStandardMaterial({
      color: '#b8d7e6',
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.34,
    });
    const lanternGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffe4b5',
      emissive: '#ffb85c',
      emissiveIntensity: 1.4,
    });
    lampBulbs.push(lanternGlowMat);

    // Raised Deck Platform + Skirt down into sand
    const deckBase = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.84, 10.4), cedarMat);
    deckBase.position.set(-79.0, -0.08, 8.0);
    deckBase.receiveShadow = true;
    deckGrp.add(deckBase);

    // Steps connecting boardwalk (-75.3) & beach (-82.8)
    const eastStep = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 4.4), cedarMat);
    eastStep.position.set(-75.2, 0.14, 8.0);
    const westStep = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.26, 3.8), cedarMat);
    westStep.position.set(-82.8, 0.04, 8.0);
    deckGrp.add(eastStep, westStep);

    // 4 Corner Cedar Pergola Posts + Header Beams + 8 Overhead Sun Slats
    for (const px of [-82.0, -76.2]) {
      for (const pz of [3.2, 12.8]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.26, 3.4, 0.26), teakMat);
        post.position.set(px, 2.04, pz);
        post.castShadow = !isSoftwareGl;
        deckGrp.add(post);
        addCollider(px, pz, 0.36, 0.36, 3.5);
      }
    }
    for (const px of [-82.0, -76.2]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 10.2), teakMat);
      beam.position.set(px, 3.74, 8.0);
      beam.castShadow = !isSoftwareGl;
      deckGrp.add(beam);
    }
    for (let i = 0; i < 8; i++) {
      const rz = 3.4 + i * (9.2 / 7);
      const rafter = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.14, 0.16), teakMat);
      rafter.position.set(-79.1, 3.9, rz);
      rafter.castShadow = !isSoftwareGl;
      deckGrp.add(rafter);
    }

    // Warm Hanging Brass Deck Lanterns on Ocean-Facing Posts
    for (const pz of [3.2, 12.8]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.08), railSteelMat);
      bracket.position.set(-82.22, 2.95, pz);
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.26, 8), lanternGlowMat);
      bulb.position.set(-82.34, 2.76, pz);
      deckGrp.add(bracket, bulb);
    }

    // Unobstructed Glass Windbreak Railings along North, South, and Ocean flanks (opening in center for beach stairs)
    for (const pz of [3.05, 12.95]) {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.9, 0.06), railGlassMat);
      glass.position.set(-79.1, 0.82, pz);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.06, 0.09), teakMat);
      topRail.position.set(-79.1, 1.3, pz);
      deckGrp.add(glass, topRail);
      addCollider(-79.1, pz, 5.8, 0.25, 1.4);
    }
    for (const [rz, rl] of [
      [4.55, 2.6],
      [11.45, 2.6],
    ] as [number, number][]) {
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, rl), railGlassMat);
      glass.position.set(-82.15, 0.82, rz);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, rl + 0.1), teakMat);
      topRail.position.set(-82.15, 1.3, rz);
      deckGrp.add(glass, topRail);
      addCollider(-82.15, rz, 0.25, rl, 1.4);
    }

    // Two Plush Teak & Linen Lounge Benches Facing Sunset (-X)
    for (const [idx, bz] of [5.8, 10.2].entries()) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.24, 2.5), teakMat);
      frame.position.set(-79.5, 0.46, bz);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.14, 2.38), cushionMat);
      seat.position.set(-79.52, 0.62, bz);
      const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.56, 2.42), cushionMat);
      backrest.position.set(-79.08, 0.92, bz);
      backrest.rotation.z = -0.14;
      for (const armZ of [bz - 1.2, bz + 1.2]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.36, 0.1), teakMat);
        arm.position.set(-79.5, 0.68, armZ);
        deckGrp.add(arm);
      }
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.36), idx === 0 ? pillowWarmMat : pillowTealMat);
      p1.position.set(-79.22, 0.82, bz - 0.72);
      p1.rotation.z = -0.24;
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.36), idx === 0 ? pillowTealMat : pillowWarmMat);
      p2.position.set(-79.22, 0.82, bz + 0.72);
      p2.rotation.z = -0.24;

      deckGrp.add(frame, seat, backrest, p1, p2);
      addCollider(-79.45, bz, 0.95, 2.5, 1.2);
      seatingSpots.push({
        x: -79.6,
        y: 0.44,
        z: bz,
        yaw: -Math.PI / 2,
        label: 'Sunset Ocean Lounge',
      });
    }

    // Center Teak Drinks Table with Hurricane Lantern
    const tblTop = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 1.15), teakMat);
    tblTop.position.set(-79.55, 0.72, 8.0);
    const tblLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.24, 0.36, 8), railSteelMat);
    tblLeg.position.set(-79.55, 0.52, 8.0);
    const tableLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 8), lanternGlowMat);
    tableLantern.position.set(-79.55, 0.87, 8.0);
    deckGrp.add(tblTop, tblLeg, tableLantern);
    addCollider(-79.55, 8.0, 0.85, 1.15, 1.0);

    scene.add(deckGrp);
  }

  // 4. Botanical Park (Miramar Park: strictly inside block x = -5..27, z = 76..138 so it never overlaps roads)
  textures.grass.repeat.set(3, 6);
  const parkLawn = new THREE.Mesh(
    new THREE.PlaneGeometry(32, 62),
    new THREE.MeshStandardMaterial({
      map: textures.grass,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  parkLawn.rotation.x = -Math.PI / 2;
  parkLawn.position.set(11, 0.036, 107);
  parkLawn.receiveShadow = true;
  scene.add(parkLawn);

  // Clean stone park perimeter curbs
  for (const px of [-5.2, 27.2]) {
    const border = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 62.6), curbMat);
    border.position.set(px, 0.07, 107);
    scene.add(border);
  }
  for (const pz of [75.8, 138.2]) {
    const border = new THREE.Mesh(new THREE.BoxGeometry(32.8, 0.14, 0.45), curbMat);
    border.position.set(11, 0.07, pz);
    scene.add(border);
  }

  // Park Fountain Plaza
  const fRing = new THREE.Mesh(
    new THREE.TorusGeometry(4.2, 0.45, 10, 28),
    new THREE.MeshStandardMaterial({ color: '#c7bfb0', roughness: 0.65 })
  );
  fRing.rotation.x = Math.PI / 2;
  fRing.position.set(11, 0.38, 107);
  const fWater = new THREE.Mesh(
    new THREE.CircleGeometry(4.0, 20),
    new THREE.MeshStandardMaterial({ color: '#2b6c7a', roughness: 0.14, metalness: 0.25 })
  );
  fWater.rotation.x = -Math.PI / 2;
  fWater.position.set(11, 0.32, 107);
  const fPillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.75, 2.4, 12),
    new THREE.MeshStandardMaterial({ color: '#c7bfb0', roughness: 0.6 })
  );
  fPillar.position.set(11, 1.2, 107);
  scene.add(fRing, fWater, fPillar);
  addCollider(11, 107, 8.6, 8.6, 2);

  // Fountain water spray particles
  const fSprayGeo = new THREE.BufferGeometry();
  const fPos = new Float32Array(90 * 3);
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 1.4;
    fPos[i * 3] = 11 + Math.cos(a) * r;
    fPos[i * 3 + 1] = 1.6 + Math.random() * 2.2;
    fPos[i * 3 + 2] = 107 + Math.sin(a) * r;
  }
  fSprayGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
  fountainSpray = new THREE.Points(
    fSprayGeo,
    new THREE.PointsMaterial({ color: '#d9eef5', size: 0.22, transparent: true, opacity: 0.7 })
  );
  scene.add(fountainSpray);

  // 5. Buildings & Architecture Across Distinct Districts
  const glassMat = new THREE.MeshStandardMaterial({
    map: textures.buildingGlass,
    emissiveMap: textures.buildingGlassEmissive,
    emissive: new THREE.Color('#ffcf87'),
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.68,
    envMapIntensity: 1.15,
  });
  windowEmissives.push(glassMat);

  const limestoneMat = new THREE.MeshStandardMaterial({
    map: textures.buildingLimestone,
    roughness: 0.78,
    metalness: 0.05,
  });
  const stuccoMat = new THREE.MeshStandardMaterial({
    map: textures.buildingStucco,
    roughness: 0.85,
    metalness: 0.02,
  });
  const industrialMat = new THREE.MeshStandardMaterial({
    map: textures.buildingIndustrial,
    roughness: 0.88,
    metalness: 0.12,
  });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#393d42', roughness: 0.85 });

  const silverCladMat = new THREE.MeshStandardMaterial({
    color: '#c8cfd6',
    roughness: 0.28,
    metalness: 0.85,
    envMapIntensity: 1.35,
  });
  const darkTitaniumMat = new THREE.MeshStandardMaterial({
    color: '#222831',
    roughness: 0.35,
    metalness: 0.72,
    envMapIntensity: 1.2,
  });
  const warmGoldTrimMat = new THREE.MeshStandardMaterial({
    color: '#c8a45c',
    roughness: 0.25,
    metalness: 0.88,
    envMapIntensity: 1.3,
  });
  const whiteSailMat = new THREE.MeshStandardMaterial({
    color: '#e8e4dc',
    roughness: 0.42,
    metalness: 0.18,
  });
  const towerGlassBlueMat = new THREE.MeshStandardMaterial({
    map: textures.buildingGlass,
    emissiveMap: textures.buildingGlassEmissive,
    emissive: new THREE.Color('#ffd394'),
    emissiveIntensity: 0.35,
    color: '#b8d4e8',
    roughness: 0.14,
    metalness: 0.78,
    envMapIntensity: 1.45,
  });
  windowEmissives.push(towerGlassBlueMat);

  const skyCrownGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe0a8',
    emissive: '#ffbd69',
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });
  lampBulbs.push(skyCrownGlowMat);

  const aviationBeaconMat = new THREE.MeshStandardMaterial({
    color: '#ff2b2b',
    emissive: '#ff1f1f',
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  // Helper to attach architectural skyscrapers cleanly without breaking road/sidewalk clearances
  const addShadowedBase = (mesh: THREE.Mesh, castLowerOnly = true) => {
    mesh.castShadow = !isSoftwareGl && castLowerOnly;
    mesh.receiveShadow = true;
    return mesh;
  };

  // Shared helipad materials & builder
  const helipadDeckMat = new THREE.MeshStandardMaterial({
    color: '#282d36',
    roughness: 0.72,
    metalness: 0.25,
  });
  const helipadMarkMat = new THREE.MeshStandardMaterial({
    color: '#f5b942',
    emissive: '#d9911e',
    emissiveIntensity: 0.55,
    roughness: 0.35,
  });
  const helipadBeaconMat = new THREE.MeshStandardMaterial({
    color: '#34d399',
    emissive: '#10b981',
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  lampBulbs.push(helipadBeaconMat);

  const buildHelipadDeck = (
    id: string,
    name: string,
    x: number,
    y: number,
    z: number,
    radius: number,
    withBasePad = true
  ) => {
    const padGrp = new THREE.Group();
    padGrp.position.set(x, y, z);

    if (withBasePad) {
      const slab = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius * 1.04, 0.45, 24),
        helipadDeckMat
      );
      slab.position.y = -0.225;
      slab.receiveShadow = true;
      padGrp.add(slab);
    }

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.55, radius - 0.15, 28),
      helipadMarkMat
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.02;

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.55, radius * 0.62, 24),
      helipadMarkMat
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.022;

    // Crisp "H" marking
    const hW = radius * 0.48;
    const hThick = Math.max(0.45, radius * 0.09);
    const barL = new THREE.Mesh(new THREE.PlaneGeometry(hThick, hW), helipadMarkMat);
    barL.rotation.x = -Math.PI / 2;
    barL.position.set(-hW * 0.34, 0.025, 0);
    const barR = new THREE.Mesh(new THREE.PlaneGeometry(hThick, hW), helipadMarkMat);
    barR.rotation.x = -Math.PI / 2;
    barR.position.set(hW * 0.34, 0.025, 0);
    const barMid = new THREE.Mesh(new THREE.PlaneGeometry(hW * 0.68, hThick), helipadMarkMat);
    barMid.rotation.x = -Math.PI / 2;
    barMid.position.set(0, 0.025, 0);

    padGrp.add(outerRing, innerRing, barL, barR, barMid);

    // 8 Perimeter safety beacons
    const beaconGeo = new THREE.SphereGeometry(0.18, 6, 6);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const b = new THREE.Mesh(beaconGeo, helipadBeaconMat);
      b.position.set(Math.cos(ang) * (radius - 0.22), 0.12, Math.sin(ang) * (radius - 0.22));
      padGrp.add(b);
    }

    scene.add(padGrp);
    landingSurfaces.push({
      id,
      name,
      x,
      z,
      y,
      shape: 'circle',
      radius,
      isHelipad: true,
    });
  };

  // === ICONIC DOWNTOWN SIGNATURE TOWERS ===
  // 1. BURJ KHALIFA-INSPIRED CENTRAL LANDMARK ("Solis Khalifa", 285m tall) at (11, -36)
  {
    const grp = new THREE.Group();
    grp.position.set(11, 0, -36);

    // Monumental glass & titanium podium lobby base
    const podium = addShadowedBase(new THREE.Mesh(new THREE.BoxGeometry(24, 12, 24), darkTitaniumMat));
    podium.position.y = 6;
    const podiumGlass = addShadowedBase(new THREE.Mesh(new THREE.BoxGeometry(24.5, 9, 24.5), towerGlassBlueMat));
    podiumGlass.position.y = 5.4;
    grp.add(podium, podiumGlass);

    // Central Y-Core hexagonal spine rising up to 232m
    const coreHeights = [
      { y0: 12, y1: 174, r: 5.2 },
      { y0: 174, y1: 210, r: 3.4 },
      { y0: 210, y1: 234, r: 1.9 },
    ];
    for (const seg of coreHeights) {
      const hSeg = seg.y1 - seg.y0;
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(seg.r * 0.9, seg.r, hSeg, 6),
        towerGlassBlueMat
      );
      core.position.y = seg.y0 + hSeg * 0.5;
      grp.add(core);
    }

    // 3 Helical Y-Wings stepping back sequentially like Burj Khalifa
    const wingAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
    const wingSetbacks: Array<{ wingIdx: number; y0: number; y1: number; reach: number; w: number }> = [
      { wingIdx: 0, y0: 12, y1: 54, reach: 10.8, w: 5.8 },
      { wingIdx: 1, y0: 12, y1: 68, reach: 10.6, w: 5.8 },
      { wingIdx: 2, y0: 12, y1: 82, reach: 10.4, w: 5.8 },
      { wingIdx: 0, y0: 54, y1: 102, reach: 8.4, w: 4.8 },
      { wingIdx: 1, y0: 68, y1: 122, reach: 8.1, w: 4.7 },
      { wingIdx: 2, y0: 82, y1: 142, reach: 7.8, w: 4.6 },
      { wingIdx: 0, y0: 102, y1: 162, reach: 5.8, w: 3.6 },
      { wingIdx: 1, y0: 122, y1: 178, reach: 5.4, w: 3.4 },
      { wingIdx: 2, y0: 142, y1: 196, reach: 5.0, w: 3.2 },
      { wingIdx: 0, y0: 162, y1: 206, reach: 3.4, w: 2.3 },
      { wingIdx: 1, y0: 178, y1: 218, reach: 3.0, w: 2.0 },
    ];

    for (const s of wingSetbacks) {
      const ang = wingAngles[s.wingIdx];
      const hSeg = s.y1 - s.y0;
      const wingGrp = new THREE.Group();
      wingGrp.rotation.y = ang;

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(s.w, hSeg, s.reach),
        towerGlassBlueMat
      );
      body.position.set(0, s.y0 + hSeg * 0.5, s.reach * 0.5);
      if (s.y0 < 20) addShadowedBase(body);

      const outerFin = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, hSeg + 0.4, 0.55),
        silverCladMat
      );
      outerFin.position.set(0, s.y0 + hSeg * 0.5, s.reach + 0.16);

      const collar = new THREE.Mesh(
        new THREE.BoxGeometry(s.w + 0.35, 0.55, s.reach + 0.38),
        silverCladMat
      );
      collar.position.set(0, s.y1, s.reach * 0.5);

      wingGrp.add(body, outerFin, collar);
      grp.add(wingGrp);
    }

    // Cantilevered Skydeck Truss Arm supporting Solis Khalifa Skydeck Helipad at (11, 186.5, -23.5)
    const trussArm = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.2, 13.0), darkTitaniumMat);
    trussArm.position.set(0, 184.9, 6.2);
    const trussStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 13.5), silverCladMat);
    trussStrutL.position.set(-2.4, 180.5, 6.0);
    trussStrutL.rotation.x = -0.58;
    const trussStrutR = trussStrutL.clone();
    trussStrutR.position.x = 2.4;
    grp.add(trussArm, trussStrutL, trussStrutR);

    // Telescopic Silver Spire & Pulsing Red Aviation Beacon (234m -> 285m)
    const spireBase = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.35, 24, 8), silverCladMat);
    spireBase.position.y = 246;
    const spireNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.5, 27, 8), silverCladMat);
    spireNeedle.position.y = 271.5;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.58, 8, 8), aviationBeaconMat);
    beacon.position.y = 285.4;
    const crownHalo = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.22, 6, 18), skyCrownGlowMat);
    crownHalo.rotation.x = Math.PI / 2;
    crownHalo.position.y = 210;

    grp.add(spireBase, spireNeedle, beacon, crownHalo);
    scene.add(grp);

    // Tiered 3D Colliders so upper spire & skydeck helipad airspace are accurately protected
    addCollider(11, -36, 24, 24, 12, 0);
    addCollider(11, -36, 20, 20, 120, 12);
    addCollider(11, -36, 13, 13, 210, 120);
    addCollider(11, -36, 5.5, 5.5, 285, 210);
    addCollider(11, -23.5, 16.2, 16.2, 186.3, 183.5);
    buildHelipadDeck('khalifa_pad', 'Solis Khalifa Skydeck Helipad', 11, 186.5, -23.5, 8.5, true);
  }

  // 2. TWISTED HELICAL DIAGRID TOWER ("Aurora Twist", 152m tall) at (-38, -34)
  {
    const grp = new THREE.Group();
    grp.position.set(-38, 0, -34);

    const podium = addShadowedBase(new THREE.Mesh(new THREE.BoxGeometry(23, 10, 25), darkTitaniumMat));
    podium.position.y = 5;
    grp.add(podium);

    const tiers = 18;
    const tierH = 7.2;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1);
      const w = 18.8 - t * 5.2;
      const d = 18.8 - t * 5.2;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(w, tierH - 0.18, d), towerGlassBlueMat);
      tier.position.y = 10 + i * tierH + tierH * 0.5;
      tier.rotation.y = i * 0.085;
      if (i < 2) addShadowedBase(tier);

      const floorRing = new THREE.Mesh(new THREE.BoxGeometry(w + 0.48, 0.38, d + 0.48), silverCladMat);
      floorRing.position.y = 10 + (i + 1) * tierH;
      floorRing.rotation.y = i * 0.085;
      grp.add(tier, floorRing);
    }

    const topY = 10 + tiers * tierH;
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(10.8, 5.0, 10.8), skyCrownGlowMat);
    lantern.position.y = topY + 2.5;
    lantern.rotation.y = tiers * 0.085;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.38, 16, 8), silverCladMat);
    mast.position.y = topY + 12;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), aviationBeaconMat);
    beacon.position.y = topY + 20.2;
    grp.add(lantern, mast, beacon);

    scene.add(grp);
    addCollider(-38, -34, 23, 25, 10, 0);
    addCollider(-38, -34, 19, 19, topY + 4, 10);
  }

  // 3. TWIN SKYBRIDGE TOWERS ("Meridian Twins", 122.5m East Helipad / 138m West Spire) at (11, -92)
  {
    const grp = new THREE.Group();
    grp.position.set(11, 0, -92);

    const podium = addShadowedBase(new THREE.Mesh(new THREE.BoxGeometry(24, 9, 20), darkTitaniumMat));
    podium.position.y = 4.5;
    grp.add(podium);

    // West Twin Tower (x = 11 - 6.2 = 4.8) — 138m tall with glowing crown
    {
      const tx = -6.2;
      const lower = addShadowedBase(new THREE.Mesh(new THREE.BoxGeometry(9.6, 82, 16.5), glassMat));
      lower.position.set(tx, 9 + 41, 0);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(8.4, 34, 14.5), glassMat);
      upper.position.set(tx, 91 + 17, 0);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(10.0, 116, 1.2), silverCladMat);
      frame.position.set(tx, 9 + 58, 0);
      const crown = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.5, 14.8), skyCrownGlowMat);
      crown.position.set(tx, 125.8, 0);
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.28, 12, 6), silverCladMat);
      spire.position.set(tx, 132.5, 0);
      grp.add(lower, upper, frame, crown, spire);
    }

    // East Twin Tower (x = 11 + 6.2 = 17.2) — Flat-topped 122.2m deck hosting Meridian Tower Helipad
    {
      const tx = 6.2;
      const body = addShadowedBase(new THREE.Mesh(new THREE.BoxGeometry(10.6, 113.2, 16.8), glassMat));
      body.position.set(tx, 9 + 56.6, 0);
      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1.0, 15.2), darkTitaniumMat);
      roofCap.position.set(tx, 121.8, 0);
      const crownTrim = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.45, 15.5), skyCrownGlowMat);
      crownTrim.position.set(tx, 121.3, 0);
      grp.add(body, roofCap, crownTrim);
    }

    // Elevated Double-Deck Glass & Steel Skybridge at y = 78m
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.4, 7.6), towerGlassBlueMat);
    bridge.position.set(0, 78, 0);
    const bridgeFloor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.8, 8.2), silverCladMat);
    bridgeFloor.position.set(0, 75.1, 0);
    const bridgeGlow = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.45, 7.8), skyCrownGlowMat);
    bridgeGlow.position.set(0, 80.9, 0);
    grp.add(bridge, bridgeFloor, bridgeGlow);

    scene.add(grp);
    addCollider(11, -92, 24, 20, 9, 0);
    addCollider(4.8, -92, 10.2, 17, 138, 9);
    addCollider(17.2, -92, 15.2, 16.8, 122.3, 9);
    buildHelipadDeck('meridian_pad', 'Meridian Tower Helipad', 17.2, 122.5, -92, 7.5, true);
  }

  // 4. OCEAN SAIL CRESCENT TOWER ("Miramar Sail", 138m tall) at (-38, -92)
  {
    const grp = new THREE.Group();
    grp.position.set(-38, 0, -92);

    const podium = addShadowedBase(new THREE.Mesh(new THREE.BoxGeometry(22, 9, 22), whiteSailMat));
    podium.position.y = 4.5;
    grp.add(podium);

    const sailSteps = 13;
    for (let i = 0; i < sailSteps; i++) {
      const frac = i / (sailSteps - 1);
      const archBulge = Math.sin(frac * Math.PI) * 4.2;
      const stepD = 12.5 + archBulge;
      const stepW = 14.5 - frac * 5.6;
      const hTier = 8.4;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(stepW, hTier - 0.15, stepD), towerGlassBlueMat);
      tier.position.set(frac * 1.4, 9 + i * hTier + hTier * 0.5, 0);
      if (i < 2) addShadowedBase(tier);
      grp.add(tier);
    }

    const spine = new THREE.Mesh(new THREE.BoxGeometry(2.4, 122, 3.4), whiteSailMat);
    spine.position.set(7.0, 66, 0);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 4.6, 0.9, 16), whiteSailMat);
    deck.position.set(-4.4, 102, 0);
    const deckRim = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.18, 6, 20), skyCrownGlowMat);
    deckRim.rotation.x = Math.PI / 2;
    deckRim.position.set(-4.4, 102.5, 0);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.42, 22, 8), silverCladMat);
    mast.position.set(7.0, 128, 0);
    grp.add(spine, deck, deckRim, mast);

    scene.add(grp);
    addCollider(-38, -92, 22, 22, 138, 0);
  }

  // 5. ART-DECO LIMESTONE & GOLD TERRACED SPIRE (132m tall) at (11, 30)
  {
    const grp = new THREE.Group();
    grp.position.set(11, 0, 30);

    const tierSpecs = [
      { w: 23, d: 21, h: 42, y: 21 },
      { w: 18.5, d: 17, h: 34, y: 59 },
      { w: 14, d: 13, h: 26, y: 89 },
      { w: 8.5, d: 8.5, h: 16, y: 110 },
    ];
    tierSpecs.forEach((t, idx) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.d), limestoneMat);
      m.position.y = t.y;
      if (idx === 0) addShadowedBase(m);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(t.w + 0.5, 0.75, t.d + 0.5), warmGoldTrimMat);
      trim.position.y = t.y + t.h * 0.5;
      grp.add(m, trim);
    });

    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 3.6, 9, 8), skyCrownGlowMat);
    lantern.position.y = 122.5;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.5, 13, 8), warmGoldTrimMat);
    spire.position.y = 132;
    grp.add(lantern, spire);

    scene.add(grp);
    addCollider(11, 30, 23, 21, 76, 0);
    addCollider(11, 30, 14, 13, 136, 76);
  }

  // 6. VERTEX DIAGONAL-CROWN GLASS TOWER (116m tall) at (-38, 32)
  {
    const grp = new THREE.Group();
    grp.position.set(-38, 0, 32);

    const base = addShadowedBase(new THREE.Mesh(new THREE.BoxGeometry(22, 12, 23), darkTitaniumMat));
    base.position.y = 6;
    const shaft = addShadowedBase(new THREE.Mesh(new THREE.BoxGeometry(19.5, 70, 20), glassMat));
    shaft.position.y = 12 + 35;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(16.0, 22, 16.5), towerGlassBlueMat);
    upper.position.y = 82 + 11;

    const crownWedge = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 11.0, 18, 4), towerGlassBlueMat);
    crownWedge.rotation.y = Math.PI / 4;
    crownWedge.position.y = 113;
    const crownFin = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.7, 16.8), skyCrownGlowMat);
    crownFin.position.y = 104.5;
    crownFin.rotation.z = 0.24;

    grp.add(base, shaft, upper, crownWedge, crownFin);
    scene.add(grp);
    addCollider(-38, 32, 22, 23, 122, 0);
  }

  // === SHARED ROOFTOP DETAIL LOD (HVAC UNITS & GARDEN PLANTERS FOR SKYSCRAPERS) ===
  const poolWaterMat = new THREE.MeshStandardMaterial({
    color: '#22a6b3',
    emissive: '#0e7490',
    emissiveIntensity: 0.35,
    roughness: 0.12,
    metalness: 0.3,
  });
  const roofGardenMat = new THREE.MeshStandardMaterial({
    color: '#3f6e3a',
    roughness: 0.9,
  });

  // === LUXURY METROPOLIS SKYSCRAPER GRID (25+ HIGH-RISE TOWERS, HOTELS, RESIDENCES & COMPLEXES) ===
  interface SkyscraperSpec {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    minY?: number;
    style: 'glass' | 'blueGlass' | 'limestone' | 'titanium' | 'sail';
    crownType: 'helipad' | 'spire' | 'pool' | 'garden' | 'stepped' | 'diagrid';
    accentSign?: string;
    helipadId?: string;
    helipadName?: string;
    helipadRadius?: number;
  }

  const skyscrapers: SkyscraperSpec[] = [
    // SUNSET STRIP & LUXURY HOTEL CORRIDOR (x = 58)
    {
      x: 58,
      z: -92,
      w: 22,
      d: 20,
      h: 132.2,
      style: 'blueGlass',
      crownType: 'helipad',
      helipadId: 'hotel_north_pad',
      helipadName: 'Azure Crown Hotel Helipad',
      helipadRadius: 7.5,
    },
    { x: 58, z: 18, w: 22, d: 20, h: 112, style: 'glass', crownType: 'pool', accentSign: '#c44d3c' },
    // Atelier Sol Arcade & Luxury Suites (ground boutique plaza remains at 18, -22; 58, -12 gets 78m luxury complex)
    { x: 58, z: -12, w: 18, d: 14, h: 78, style: 'limestone', crownType: 'garden' },

    // VISTA HILLS LUXURY HOTEL & RESIDENTIAL SKYLINE (x = 112)
    { x: 112, z: -92, w: 24, d: 20, h: 98, style: 'sail', crownType: 'garden' },
    {
      x: 112,
      z: -36,
      w: 26,
      d: 22,
      h: 142.2,
      style: 'titanium',
      crownType: 'helipad',
      helipadId: 'skyline_east_pad',
      helipadName: 'Apex Grand Hotel Helipad',
      helipadRadius: 7.5,
    },
    { x: 112, z: 32, w: 22, d: 20, h: 108, style: 'blueGlass', crownType: 'pool' },

    // EAST FINANCIAL & RESIDENTIAL CORRIDOR (x = 162)
    { x: 162, z: -92, w: 22, d: 22, h: 118, style: 'glass', crownType: 'spire' },
    { x: 162, z: -40, w: 22, d: 24, h: 128, style: 'titanium', crownType: 'diagrid' },
    { x: 162, z: 26, w: 22, d: 22, h: 96, style: 'limestone', crownType: 'stepped' },
    { x: 162, z: 92, w: 22, d: 22, h: 94, style: 'blueGlass', crownType: 'garden' },

    // MIDTOWN & OCEANFRONT SOUTH TOWERS (preserving Miramar Park & Pacific Fuel at -34, 118!)
    { x: 56, z: 108, w: 20, d: 20, h: 88, style: 'glass', crownType: 'stepped' },
    { x: 106, z: 108, w: 22, d: 20, h: 104, style: 'titanium', crownType: 'spire' },
    { x: -38, z: 92, w: 20, d: 18, h: 106, style: 'blueGlass', crownType: 'pool' },
    { x: -38, z: 138, w: 18, d: 14, h: 90, style: 'sail', crownType: 'garden' },

    // DOCKSIDE & HARBOR TRADE TOWERS (clear of midnight_repo yard at -18, 192!)
    { x: -38, z: 174, w: 22, d: 18, h: 48, style: 'titanium', crownType: 'stepped' },
    { x: 12, z: 174, w: 24, d: 20, h: 64, style: 'glass', crownType: 'diagrid' },
    { x: 60, z: 174, w: 22, d: 18, h: 74, style: 'limestone', crownType: 'stepped' },
    { x: 112, z: 168, w: 22, d: 20, h: 84, style: 'blueGlass', crownType: 'spire' },

    // OUTER HORIZON SKYLINE TOWERS (framing city skyline density along North & East perimeter)
    { x: -38, z: -144, w: 22, d: 18, h: 102, style: 'blueGlass', crownType: 'spire' },
    { x: 11, z: -144, w: 22, d: 18, h: 118, style: 'titanium', crownType: 'diagrid' },
    { x: 58, z: -144, w: 22, d: 18, h: 96, style: 'glass', crownType: 'stepped' },
    { x: 112, z: -144, w: 22, d: 18, h: 88, style: 'limestone', crownType: 'garden' },
    { x: 200, z: -88, w: 22, d: 22, h: 114, style: 'glass', crownType: 'spire' },
    { x: 200, z: -28, w: 24, d: 24, h: 136, style: 'blueGlass', crownType: 'diagrid' },
    { x: 200, z: 36, w: 22, d: 22, h: 108, style: 'titanium', crownType: 'stepped' },
  ];

  // Shared geometries for rooftop details & mullions (zero per-building geometry churn)
  const hvacUnitGeo = new THREE.BoxGeometry(2.6, 1.4, 2.2);
  const antennaMastGeo = new THREE.CylinderGeometry(0.12, 0.35, 16, 6);
  const beaconSphereGeo = new THREE.SphereGeometry(0.32, 6, 6);

  for (const b of skyscrapers) {
    const mat =
      b.style === 'glass'
        ? glassMat
        : b.style === 'blueGlass'
        ? towerGlassBlueMat
        : b.style === 'limestone'
        ? limestoneMat
        : b.style === 'titanium'
        ? darkTitaniumMat
        : whiteSailMat;

    const grp = new THREE.Group();
    const minY = b.minY ?? 0;
    const totalH = b.h - minY;

    // Podium base (first 11m) + Main Glass/Stone Shaft + Upper Setback Tier
    const podiumH = Math.min(10, totalH * 0.16);
    const podium = new THREE.Mesh(new THREE.BoxGeometry(b.w, podiumH, b.d), darkTitaniumMat);
    podium.position.y = minY + podiumH * 0.5;
    addShadowedBase(podium);
    grp.add(podium);

    const shaftH = b.crownType === 'helipad' ? totalH - podiumH - 1.0 : (totalH - podiumH) * 0.72;
    const shaft = new THREE.Mesh(
      new THREE.BoxGeometry(b.w * 0.9, shaftH, b.d * 0.9),
      mat
    );
    shaft.position.y = minY + podiumH + shaftH * 0.5;
    shaft.receiveShadow = true;
    grp.add(shaft);

    // Vertical structural silver/gold architectural fins on corners
    const finMat = b.style === 'limestone' ? warmGoldTrimMat : silverCladMat;
    for (const fx of [-1, 1]) {
      for (const fz of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.55, shaftH + 1.2, 0.55), finMat);
        fin.position.set(fx * (b.w * 0.455), minY + podiumH + shaftH * 0.5, fz * (b.d * 0.455));
        grp.add(fin);
      }
    }

    if (b.crownType === 'helipad') {
      // Flat structural concrete/steel helicopter-ready roof cap + glowing safety parapet corners
      const cap = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.92, 1.0, b.d * 0.92), darkTitaniumMat);
      cap.position.y = b.h - 0.5;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.94, 0.35, b.d * 0.94), skyCrownGlowMat);
      trim.position.y = b.h - 1.1;
      grp.add(cap, trim);
    } else {
      const upperH = totalH - podiumH - shaftH;
      const upper = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.74, upperH, b.d * 0.74), mat);
      upper.position.y = minY + podiumH + shaftH + upperH * 0.5;
      grp.add(upper);

      // Glowing night crown band
      const crownBand = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.76, 0.55, b.d * 0.76),
        skyCrownGlowMat
      );
      crownBand.position.y = b.h - 0.5;
      grp.add(crownBand);

      // Rooftop LOD details (culls cleanly beyond 190m on integrated GPUs)
      const lod = new THREE.LOD();
      const detailGrp = new THREE.Group();
      detailGrp.position.y = b.h;

      if (b.crownType === 'pool') {
        const poolDeck = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.56, 0.4, b.d * 0.56), limestoneMat);
        poolDeck.position.y = 0.2;
        const poolWater = new THREE.Mesh(new THREE.PlaneGeometry(b.w * 0.42, b.d * 0.42), poolWaterMat);
        poolWater.rotation.x = -Math.PI / 2;
        poolWater.position.y = 0.42;
        detailGrp.add(poolDeck, poolWater);
      } else if (b.crownType === 'garden') {
        const lawn = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.58, 0.35, b.d * 0.58), roofGardenMat);
        lawn.position.y = 0.18;
        detailGrp.add(lawn);
      } else if (b.crownType === 'spire') {
        const mast = new THREE.Mesh(antennaMastGeo, silverCladMat);
        mast.position.y = 8;
        const beacon = new THREE.Mesh(beaconSphereGeo, aviationBeaconMat);
        beacon.position.y = 16.2;
        detailGrp.add(mast, beacon);
      } else if (b.crownType === 'diagrid') {
        const wedge = new THREE.Mesh(
          new THREE.ConeGeometry(Math.min(b.w, b.d) * 0.44, 11, 4),
          towerGlassBlueMat
        );
        wedge.rotation.y = Math.PI / 4;
        wedge.position.y = 5.5;
        detailGrp.add(wedge);
      } else {
        const mech = new THREE.Mesh(hvacUnitGeo, roofMat);
        mech.position.set(-1.6, 0.7, 0);
        const mech2 = new THREE.Mesh(hvacUnitGeo, roofMat);
        mech2.position.set(1.8, 0.7, 0.8);
        detailGrp.add(mech, mech2);
      }

      lod.addLevel(detailGrp, 0);
      lod.addLevel(new THREE.Object3D(), 210);
      grp.add(lod);
    }

    if (b.accentSign) {
      const signMat = new THREE.MeshStandardMaterial({
        color: b.accentSign,
        emissive: b.accentSign,
        emissiveIntensity: 1.35,
      });
      lampBulbs.push(signMat);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.2, b.d * 0.52), signMat);
      sign.position.set(-b.w * 0.5 - 0.2, 4.8, 0);
      grp.add(sign);
    }

    grp.position.set(b.x, 0, b.z);
    scene.add(grp);

    // Register solid 3D building collider + flat rooftop landing surface!
    addCollider(b.x, b.z, b.w, b.d, b.h, minY);
    if (b.crownType === 'helipad' && b.helipadId && b.helipadName) {
      buildHelipadDeck(
        b.helipadId,
        b.helipadName,
        b.x,
        b.h + 0.3,
        b.z,
        b.helipadRadius ?? 7.5,
        true
      );
    } else {
      landingSurfaces.push({
        id: `roof_${b.x}_${b.z}`,
        name: 'Skyscraper Rooftop',
        x: b.x,
        z: b.z,
        y: b.h,
        shape: 'box',
        w: b.w * 0.72,
        d: b.d * 0.72,
      });
    }
  }

  // === MARINA BAY HELIPAD PLATFORM (at x: -86, y: 1.4, z: -24, connected to boardwalk) ===
  {
    const padX = -86;
    const padY = 1.4;
    const padZ = -24;
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 9.0, 0.6, 24), darkTitaniumMat);
    deck.position.set(padX, padY - 0.3, padZ);
    deck.receiveShadow = true;
    scene.add(deck);

    // Pilings down into ocean bed
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 3.4, 8), pilingMat);
      pil.position.set(padX + Math.cos(a) * 6.8, -0.3, padZ + Math.sin(a) * 6.8);
      scene.add(pil);
    }

    // Sloped boardwalk connector ramp (x = -77.6..-74.5 -> y = 1.38..0.25)
    const connRamp = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.25, 4.4), pierWoodMat);
    connRamp.position.set(-76.2, 0.78, padZ);
    connRamp.rotation.z = -Math.atan2(1.12, 5.2);
    scene.add(connRamp);

    buildHelipadDeck('marina_pad', 'Marina Bay Helipad', padX, padY, padZ, 8.5, false);
  }

  // === SUNSET BAY INTERNATIONAL AIRPORT & HELIPORT (z = 224..330) ===
  {
    const tarmacMat = new THREE.MeshStandardMaterial({
      color: '#25282e',
      roughness: 0.88,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const whitePaintMat = new THREE.MeshStandardMaterial({
      color: '#e6e3dc',
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    // Airport Connector Boulevard extending Downtown Ave (x = -12) south into Airport Apron
    const connector = new THREE.Mesh(new THREE.PlaneGeometry(14, 46), roadMaterial);
    connector.rotation.x = -Math.PI / 2;
    connector.position.set(-12, 0.03, 223);
    connector.receiveShadow = true;
    scene.add(connector);

    // Helipad & Apron Tarmac Slab (x: -58..64, z: 228..274)
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(124, 48), tarmacMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(4, 0.04, 252);
    apron.receiveShadow = true;
    scene.add(apron);

    // Main Runway 09/27 (x: -24..116, z: 294, 140m long x 24m wide)
    const runway = new THREE.Mesh(new THREE.PlaneGeometry(144, 24), tarmacMat);
    runway.rotation.x = -Math.PI / 2;
    runway.position.set(46, 0.05, 294);
    runway.receiveShadow = true;
    scene.add(runway);
    landingSurfaces.push({
      id: 'airport_runway_surface',
      name: 'Sunset Bay Runway 09/27',
      x: 46,
      z: 294,
      y: 0.06,
      shape: 'box',
      w: 144,
      d: 24,
    });

    // Runway Centerline & Threshold Piano Keys (InstancedMesh for 1 draw call)
    const rDashGeo = new THREE.PlaneGeometry(5.5, 0.55);
    rDashGeo.rotateX(-Math.PI / 2);
    const rDashes = new THREE.InstancedMesh(rDashGeo, whitePaintMat, 12);
    const rDummy = new THREE.Object3D();
    for (let i = 0; i < 12; i++) {
      rDummy.position.set(-12 + i * 10.5, 0.07, 294);
      rDummy.updateMatrix();
      rDashes.setMatrixAt(i, rDummy.matrix);
    }
    rDashes.computeBoundingSphere();
    scene.add(rDashes);

    // Runway Edge Lights (InstancedMesh)
    const edgeLightGeo = new THREE.SphereGeometry(0.24, 6, 6);
    const edgeLightMat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      emissive: '#38bdf8',
      emissiveIntensity: 1.5,
    });
    lampBulbs.push(edgeLightMat);
    const edgeLights = new THREE.InstancedMesh(edgeLightGeo, edgeLightMat, 28);
    let elIdx = 0;
    for (let i = 0; i < 14; i++) {
      const lx = -20 + i * 10.2;
      for (const lz of [282.4, 305.6]) {
        rDummy.position.set(lx, 0.16, lz);
        rDummy.updateMatrix();
        edgeLights.setMatrixAt(elIdx++, rDummy.matrix);
      }
    }
    edgeLights.computeBoundingSphere();
    scene.add(edgeLights);

    // Airport Passenger Terminal (x: 24, z: 248)
    const termHall = new THREE.Mesh(new THREE.BoxGeometry(56, 13, 20), glassMat);
    termHall.position.set(24, 6.5, 248);
    termHall.castShadow = !isSoftwareGl;
    termHall.receiveShadow = true;
    const termRoof = new THREE.Mesh(new THREE.BoxGeometry(60, 1.4, 23), silverCladMat);
    termRoof.position.set(24, 13.5, 248);
    const termFascia = new THREE.Mesh(new THREE.BoxGeometry(58, 0.7, 22.5), skyCrownGlowMat);
    termFascia.position.set(24, 12.6, 248);
    scene.add(termHall, termRoof, termFascia);
    addCollider(24, 248, 56, 20, 14.2, 0);
    landingSurfaces.push({
      id: 'airport_terminal_roof',
      name: 'Airport Terminal Roof',
      x: 24,
      z: 248,
      y: 14.2,
      shape: 'box',
      w: 54,
      d: 18,
    });

    // Air Traffic Control Tower (x: 68, z: 248, 44m tall)
    const atcShaft = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.8, 36, 10), limestoneMat);
    atcShaft.position.set(68, 18, 248);
    const atcCab = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 4.4, 5.2, 10), towerGlassBlueMat);
    atcCab.position.set(68, 38.2, 248);
    const atcRoof = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 0.8, 10), darkTitaniumMat);
    atcRoof.position.set(68, 41.2, 248);
    const atcBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 8), aviationBeaconMat);
    atcBeacon.position.set(68, 43.2, 248);
    scene.add(atcShaft, atcCab, atcRoof, atcBeacon);
    addCollider(68, 248, 9, 9, 42, 0);

    // Aviation Hangars
    for (const [hx, hz] of [
      [-48, 276],
      [96, 254],
    ] as [number, number][]) {
      const hBox = new THREE.Mesh(new THREE.BoxGeometry(20, 11, 18), industrialMat);
      hBox.position.set(hx, 5.5, hz);
      const hRoof = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 18, 12, 1, false, 0, Math.PI), silverCladMat);
      hRoof.rotation.z = Math.PI / 2;
      hRoof.rotation.y = Math.PI / 2;
      hRoof.position.set(hx, 11, hz);
      scene.add(hBox, hRoof);
      addCollider(hx, hz, 20, 18, 14, 0);
    }

    // Sunset Bay Airport Helipad at (-34, 0.14, 246)
    buildHelipadDeck('airport_pad', 'Sunset Bay Airport Helipad', -34, 0.14, 246, 9.5, true);
  }

  // 5B. Walkable Interior Building: SUNSET LOUNGE (x: 47..69, z: -52..-32, entrance at x=47, z=-42)
  // Upper luxury hotel tower rises above y = 14.5 while keeping ground-floor club 100% walkable!
  {
    const upperClubTower = new THREE.Mesh(new THREE.BoxGeometry(19, 54, 17), glassMat);
    upperClubTower.position.set(58, 14.5 + 27, -42);
    const upperCrown = new THREE.Mesh(new THREE.BoxGeometry(19.4, 0.7, 17.4), skyCrownGlowMat);
    upperCrown.position.set(58, 68.8, -42);
    scene.add(upperClubTower, upperCrown);
    addCollider(58, -42, 19, 17, 69, 14.5);
    landingSurfaces.push({
      id: 'sunset_lounge_tower_roof',
      name: 'Sunset Lounge Tower Roof',
      x: 58,
      z: -42,
      y: 69.2,
      shape: 'box',
      w: 17,
      d: 15,
    });
  }

  // 5B. Walkable Interior Building: SUNSET LOUNGE (x: 47..69, z: -52..-32, entrance at x=47, z=-42)
  {
    const loungeGrp = new THREE.Group();
    const wallH = 5.4;
    const extWallMat = stuccoMat;
    const intWallMat = new THREE.MeshStandardMaterial({ color: '#3b302a', roughness: 0.78 });
    const floorMat = new THREE.MeshStandardMaterial({ color: '#2b211b', roughness: 0.42, metalness: 0.12 });
    const rugMat = new THREE.MeshStandardMaterial({ color: '#6b2924', roughness: 0.92 });
    const mahoganyMat = new THREE.MeshStandardMaterial({ color: '#4c2b1b', roughness: 0.36, metalness: 0.08 });
    const velvetMat = new THREE.MeshStandardMaterial({ color: '#8c3128', roughness: 0.88 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#c9a152', roughness: 0.25, metalness: 0.88 });
    const doorGlassMat = new THREE.MeshStandardMaterial({
      color: '#a8cbe0',
      roughness: 0.1,
      metalness: 0.3,
      transparent: true,
      opacity: 0.42,
    });
    const coveGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffdba8',
      emissive: '#ffbe6b',
      emissiveIntensity: 1.5,
    });
    lampBulbs.push(coveGlowMat);

    // Polished Hardwood Lounge Floor + Carpet
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(21.8, 19.8), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(58, 0.05, -42);
    floor.receiveShadow = true;
    loungeGrp.add(floor);

    const rug = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 5.6), rugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(54, 0.06, -37.2);
    loungeGrp.add(rug);

    // Interior Ceiling Plane (visible looking upward from inside)
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(21.8, 19.8), intWallMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(58, wallH - 0.04, -42);
    loungeGrp.add(ceiling);

    // Warm Ceiling Light Coves
    for (const [lx, lz] of [
      [53.5, -43],
      [54.5, -36.5],
      [64.5, -43],
    ]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 0.65), coveGlowMat);
      strip.position.set(lx, wallH - 0.1, lz);
      loungeGrp.add(strip);
    }

    // Perimeter Walls + Colliders
    const addWall = (wx: number, wz: number, ww: number, wd: number, wh = wallH, wy = wh * 0.5, mat = extWallMat, collide = true) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), mat);
      m.position.set(wx, wy, wz);
      m.castShadow = !isSoftwareGl;
      m.receiveShadow = true;
      loungeGrp.add(m);
      if (collide) addCollider(wx, wz, ww, wd, wh);
    };

    // North, South, East exterior walls
    addWall(58, -51.7, 22, 0.6);
    addWall(58, -32.3, 22, 0.6);
    addWall(68.7, -42, 0.6, 20);

    // West Street Facade split around open 4.6m double doorway (z = -44.3..-39.7)
    addWall(47.3, -48.15, 0.6, 7.7);
    addWall(47.3, -35.85, 0.6, 7.7);
    // Transom above doorway (y = 3.4..5.4) — no collider so player walks right under!
    addWall(47.3, -42, 0.5, 4.6, 2.0, 4.4, extWallMat, false);

    // Swung-open Glass Double Doors + Marquee Sign
    for (const side of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3.1, 0.08), doorGlassMat);
      door.position.set(46.5, 1.6, -42 + side * 2.2);
      door.rotation.y = side * 0.28;
      loungeGrp.add(door);
    }
    const marqueeMat = new THREE.MeshStandardMaterial({
      color: '#d9863b',
      emissive: '#d9863b',
      emissiveIntensity: 1.5,
    });
    lampBulbs.push(marqueeMat);
    const marquee = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.95, 7.2), marqueeMat);
    marquee.position.set(46.75, 4.5, -42);
    loungeGrp.add(marquee);

    // Upper Story Facade + Terracotta Roof above y = 5.4 so skyline stays cohesive
    const upperBox = new THREE.Mesh(new THREE.BoxGeometry(22, 8.6, 20), stuccoMat);
    upperBox.position.set(58, wallH + 4.3, -42);
    upperBox.castShadow = !isSoftwareGl;
    upperBox.receiveShadow = true;
    const upperRoof = new THREE.Mesh(
      new THREE.ConeGeometry(16, 3.0, 4),
      new THREE.MeshStandardMaterial({ color: '#9c563b', roughness: 0.82 })
    );
    upperRoof.rotation.y = Math.PI / 4;
    upperRoof.scale.set(1.0, 1, 20 / 22);
    upperRoof.position.set(58, wallH + 8.6 + 1.5, -42);
    loungeGrp.add(upperBox, upperRoof);

    // Interior Partition Wall separating Main Lounge & VIP Back Office (x = 60.5, open doorway z = -40.1..-36.9)
    addWall(60.5, -46.05, 0.45, 11.9, wallH, wallH * 0.5, intWallMat, true);
    addWall(60.5, -34.45, 0.45, 4.9, wallH, wallH * 0.5, intWallMat, true);
    addWall(60.5, -38.5, 0.45, 3.2, 2.2, 4.3, intWallMat, false);

    // Main Lounge Props: Mahogany Bar Counter, Backlit Bottle Shelf, Barstools & Lounge Tables
    addWall(53.5, -48.0, 8.2, 1.15, 1.15, 0.58, mahoganyMat, true);
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.08, 1.35), brassMat);
    barTop.position.set(53.5, 1.18, -48.0);
    loungeGrp.add(barTop);

    const bottleShelf = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.8, 0.5), mahoganyMat);
    bottleShelf.position.set(53.5, 1.8, -51.1);
    const shelfGlow = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 0.1), coveGlowMat);
    shelfGlow.position.set(53.5, 2.0, -50.82);
    loungeGrp.add(bottleShelf, shelfGlow);

    for (let i = 0; i < 4; i++) {
      const sx = 50.6 + i * 1.9;
      const stoolStem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.18, 0.72, 8), brassMat);
      stoolStem.position.set(sx, 0.36, -46.6);
      const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 10), velvetMat);
      cushion.position.set(sx, 0.76, -46.6);
      loungeGrp.add(stoolStem, cushion);
    }

    for (const [tx, tz] of [
      [51.8, -35.4],
      [56.4, -35.4],
    ]) {
      const tbl = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.2, 0.72, 10), mahoganyMat);
      tbl.position.set(tx, 0.36, tz);
      loungeGrp.add(tbl);
      addCollider(tx, tz, 1.4, 1.4, 1.0);
      const sofa = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 0.85), velvetMat);
      sofa.position.set(tx, 0.38, tz + 1.45);
      loungeGrp.add(sofa);
      addCollider(tx, tz + 1.45, 2.2, 0.85, 1.0);
      seatingSpots.push({
        x: tx,
        y: 0.14,
        z: tz + 1.2,
        yaw: Math.PI,
        label: 'Sunset Lounge Booth',
      });
    }

    // VIP Back Office Props: Executive Desk, Safe, & Golden Ledger Case
    addWall(65.5, -46.2, 2.8, 1.25, 0.84, 0.42, mahoganyMat, true);
    const vipChair = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.1, 0.75), velvetMat);
    vipChair.position.set(65.5, 0.55, -47.6);
    const vipSafe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.6, 1.1), roofMat);
    vipSafe.position.set(67.7, 0.8, -50.4);
    const ledger = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.4), brassMat);
    ledger.position.set(65.5, 0.9, -46.2);
    loungeGrp.add(vipChair, vipSafe, ledger);
    addCollider(67.7, -50.4, 1.2, 1.2, 1.8);

    scene.add(loungeGrp);
  }

  // Shipping Containers at Industrial Dockyard
  const containerColors = ['#2d4a5e', '#8b3b30', '#485942', '#7e6844'];
  const containerSpecs: [number, number, number][] = [
    [-46, 214, 0],
    [-22, 218, 0.2],
    [4, 215, 0],
    [48, 214, -0.15],
  ];
  containerSpecs.forEach(([cx, cz, ry], idx) => {
    const c = new THREE.Mesh(
      new THREE.BoxGeometry(9.2, 2.9, 2.7),
      new THREE.MeshStandardMaterial({ color: containerColors[idx % containerColors.length], roughness: 0.7 })
    );
    c.position.set(cx, 1.45, cz);
    c.rotation.y = ry;
    c.castShadow = !isSoftwareGl;
    c.receiveShadow = true;
    scene.add(c);
    addCollider(cx, cz, 9.2, 2.7, 3);
  });

  // 6. Petrol Station (Pacific Fuel & Service)
  {
    const gx = GAS_STATION_LOCATION.x;
    const gz = GAS_STATION_LOCATION.z;
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.7, 10),
      new THREE.MeshStandardMaterial({ color: '#e3ded4', roughness: 0.4, metalness: 0.2 })
    );
    canopy.position.set(gx, 4.6, gz);
    canopy.castShadow = !isSoftwareGl;
    scene.add(canopy);
    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(14.1, 0.35, 10.1),
      new THREE.MeshStandardMaterial({ color: '#b5492e', emissive: '#b5492e', emissiveIntensity: 0.4 })
    );
    fascia.position.set(gx, 4.9, gz);
    scene.add(fascia);
    for (const px of [-4.5, 4.5]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, 4.6, 0.55), roofMat);
      col.position.set(gx + px, 2.3, gz);
      scene.add(col);
      // Fuel pump islands
      const pump = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 1.65, 0.7),
        new THREE.MeshStandardMaterial({ color: '#c45135', roughness: 0.45 })
      );
      pump.position.set(gx + px * 0.5, 0.82, gz);
      scene.add(pump);
      addCollider(gx + px * 0.5, gz, 1.2, 0.8, 2);
    }
  }

  // 7. Garage Bays & Boutique Landmark Portals
  for (const g of GARAGE_LOCATIONS) {
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.2, 28),
      new THREE.MeshStandardMaterial({
        color: '#d99b43',
        emissive: '#d99b43',
        emissiveIntensity: 0.7,
        side: THREE.DoubleSide,
      })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(g.x, 0.08, g.z);
    scene.add(pad);
  }
  {
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(1.8, 2.3, 28),
      new THREE.MeshStandardMaterial({
        color: '#88b3a6',
        emissive: '#88b3a6',
        emissiveIntensity: 0.7,
        side: THREE.DoubleSide,
      })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(BOUTIQUE_LOCATION.x, 0.08, BOUTIQUE_LOCATION.z);
    scene.add(pad);
  }

  // 8. Ordered, Flush-Matched Palm Trees along Oceanfront Promenade & Boulevards
  const palmPositions: [number, number, number][] = [];
  // Cleanly ordered Oceanfront Promenade palms (skipping cross-streets, Marina Pier, and Sunset Overlook)
  for (const z of [-104, -88, -76, -50, -34, -18, 22, 50, 82, 98, 114, 130]) {
    palmPositions.push([-70.8, 0, z]);
  }
  for (const z of [-104, -76, -50, -18, 22, 50, 82, 114]) {
    palmPositions.push([-57.2, 0, z]);
  }
  // Ordered Downtown, Sunset Strip, and Vista Hills Boulevard palms (never inside intersections or doorways)
  for (const z of [-104, -80, -48, -24, 18, 44, 84, 112]) {
    palmPositions.push([-19.2, 0, z]);
    palmPositions.push([26.8, 0, z]);
    palmPositions.push([76.5, 0, z]);
  }
  for (const z of [-104, -80, -51, -33, 18, 44, 84, 112]) {
    palmPositions.push([41.2, 0, z]);
  }

  const trunkH = 8.2;
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, trunkH, 8);
  trunkGeo.translate(0, trunkH * 0.5, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ map: textures.palmBark, roughness: 0.92 });
  const palmTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmPositions.length);
  palmTrunks.castShadow = false;

  // Arched natural palm frond blade extending along +Z with smooth downward droop
  const frondGeo = new THREE.PlaneGeometry(0.76, 3.7, 2, 6);
  frondGeo.rotateX(-Math.PI / 2);
  frondGeo.translate(0, 0, 1.85);
  const fVerts = frondGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fVerts.count; i++) {
    const vx = fVerts.getX(i);
    const vz = fVerts.getZ(i);
    const t = THREE.MathUtils.clamp(vz / 3.7, 0, 1);
    const taper = Math.sin(t * Math.PI * 0.92);
    fVerts.setX(i, vx * (0.25 + 0.95 * taper));
    // Gentle upward arch near base, graceful coastal droop toward tip
    const archY = Math.sin(t * Math.PI) * 0.42 - t * t * 0.95;
    // Slight V-fold along midrib
    const vFold = -Math.abs(vx) * 0.14;
    fVerts.setY(i, archY + vFold);
  }
  frondGeo.computeVertexNormals();

  const frondMat = new THREE.MeshStandardMaterial({
    color: '#3f6d36',
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const frondsPerTree = 8;
  const palmFronds = new THREE.InstancedMesh(
    frondGeo,
    frondMat,
    palmPositions.length * frondsPerTree
  );

  // Coconut cluster nestled cleanly under each palm crown
  const coconutGeo = new THREE.SphereGeometry(0.18, 7, 6);
  const coconutMat = new THREE.MeshStandardMaterial({ color: '#4c321d', roughness: 0.85 });
  const coconutsPerTree = 3;
  const palmCoconuts = new THREE.InstancedMesh(
    coconutGeo,
    coconutMat,
    palmPositions.length * coconutsPerTree
  );

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const trunkEuler = new THREE.Euler();
  const trunkQuat = new THREE.Quaternion();
  const crownOffset = new THREE.Vector3();

  palmPositions.forEach(([px, py, pz], idx) => {
    const scale = 0.9 + ((idx * 17) % 18) / 100;
    const tiltX = ((idx % 3) - 1) * 0.025;
    const tiltZ = (((idx + 1) % 3) - 1) * 0.025;
    const yaw = (idx * 0.75) % (Math.PI * 2);

    trunkEuler.set(tiltX, yaw, tiltZ);
    trunkQuat.setFromEuler(trunkEuler);

    dummy.position.set(px, py, pz);
    dummy.quaternion.copy(trunkQuat);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    palmTrunks.setMatrixAt(idx, dummy.matrix);

    // Exact world-space top tip of this trunk so crown & coconuts sit 100% flush!
    crownOffset.set(0, trunkH * scale, 0).applyQuaternion(trunkQuat);
    const topX = px + crownOffset.x;
    const topY = py + crownOffset.y;
    const topZ = pz + crownOffset.z;

    for (let f = 0; f < frondsPerTree; f++) {
      const fYaw = (f / frondsPerTree) * Math.PI * 2 + yaw;
      const tierPitch = f % 2 === 0 ? -0.18 : 0.16;
      dummy.position.set(topX, topY - 0.05, topZ);
      dummy.rotation.set(tierPitch, fYaw, 0, 'YXZ');
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      const fIdx = idx * frondsPerTree + f;
      palmFronds.setMatrixAt(fIdx, dummy.matrix);
      cTmp.setHSL(0.28 + (f % 3) * 0.012, 0.38, 0.25 + (f % 2) * 0.04);
      palmFronds.setColorAt(fIdx, cTmp);
    }

    for (let c = 0; c < coconutsPerTree; c++) {
      const ca = (c / coconutsPerTree) * Math.PI * 2 + yaw;
      dummy.position.set(
        topX + Math.sin(ca) * 0.22 * scale,
        topY - 0.22 * scale,
        topZ + Math.cos(ca) * 0.22 * scale
      );
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      palmCoconuts.setMatrixAt(idx * coconutsPerTree + c, dummy.matrix);
    }
  });
  palmTrunks.computeBoundingSphere();
  palmFronds.computeBoundingSphere();
  palmCoconuts.computeBoundingSphere();
  if (palmFronds.instanceColor) palmFronds.instanceColor.needsUpdate = true;
  scene.add(palmTrunks, palmFronds, palmCoconuts);

  // 9. Warm Streetlights (Instanced Poles + Bulbs + Dynamic Night PointLights)
  const streetLampCoords: [number, number][] = [];
  for (let z = -110; z <= 135; z += 34) {
    streetLampCoords.push([-57.5, z], [-5.5, z], [40.5, z]);
  }
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6);
  poleGeo.translate(0, 3.1, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#272a2e', roughness: 0.5, metalness: 0.7 });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, streetLampCoords.length);

  const bulbGeo = new THREE.SphereGeometry(0.22, 8, 8);
  const sharedBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffe2b0',
    emissive: '#ffbe6b',
    emissiveIntensity: 0.2,
    roughness: 0.3,
  });
  lampBulbs.push(sharedBulbMat);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, sharedBulbMat, streetLampCoords.length);

  streetLampCoords.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 0, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lx, 6.2, lz);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(idx, dummy.matrix);
  });
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  scene.add(poleInst, bulbInst);

  // Warm Ground Light-Pool Discs under streetlamps (active only at night to keep day/sunset ground overdraw zero)
  const poolGeo = new THREE.PlaneGeometry(8.5, 8.5);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    color: '#ffbe73',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, streetLampCoords.length);
  streetLampCoords.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 0.06, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    poolInst.setMatrixAt(idx, dummy.matrix);
  });
  poolInst.computeBoundingSphere();
  scene.add(poolInst);

  return {
    roadMaterial,
    colliders,
    landingSurfaces,
    helipads: HELIPAD_ZONES,
    seatingSpots,
    groundHeightAt,
    isOnSand,
    isInsideInterior,
    updateNightLights: (nightBlend: number, time: number) => {
      const lampStrength = THREE.MathUtils.smoothstep(nightBlend, 0.08, 0.75);
      for (const m of lampBulbs) {
        m.emissiveIntensity = 0.25 + lampStrength * 2.4;
      }
      for (const m of windowEmissives) {
        m.emissiveIntensity = 0.25 + lampStrength * 1.15;
      }
      const beaconPulse = Math.sin(time * 3.4) > 0.2 ? 3.8 : 0.45;
      aviationBeaconMat.emissiveIntensity = beaconPulse * (0.45 + lampStrength * 0.85);
      poolMat.opacity = lampStrength * 0.4;
      poolInst.visible = lampStrength > 0.28;
      if (fountainSpray) {
        const arr = fountainSpray.geometry.attributes.position.array as Float32Array;
        for (let i = 0; i < 90; i++) {
          arr[i * 3 + 1] += 0.045;
          if (arr[i * 3 + 1] > 4.0) arr[i * 3 + 1] = 1.4;
        }
        fountainSpray.geometry.attributes.position.needsUpdate = true;
      }
    },
  };
}
