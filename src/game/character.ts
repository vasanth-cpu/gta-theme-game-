import * as THREE from 'three';
import { createFaceTexture } from './textures';
import type { CharacterAppearance } from './types';

export interface CharacterAnimInput {
  speed: number; // m/s
  isSprinting: boolean;
  isGrounded: boolean;
  isAiming: boolean;
  twoHandedWeapon: boolean;
  recoilKick: number;
  isReloading: boolean;
  seated: boolean;
  seatMode?: 'car' | 'bike' | 'bench';
  time: number;
}

// Module-scope shared geometries so 20+ rigs share GPU buffers cleanly
const headGeo = new THREE.SphereGeometry(0.118, 20, 16);
headGeo.rotateY(-Math.PI / 2);
headGeo.scale(0.88, 1.08, 0.96);

const CHAR_GEO = {
  shadowPlane: new THREE.PlaneGeometry(0.95, 0.95),
  pelvis: new THREE.CylinderGeometry(0.146, 0.138, 0.16, 14),
  belt: new THREE.CylinderGeometry(0.149, 0.149, 0.036, 14),
  beltBuckle: new THREE.BoxGeometry(0.048, 0.038, 0.02),
  waist: new THREE.CylinderGeometry(0.162, 0.14, 0.24, 14),
  chest: new THREE.CylinderGeometry(0.188, 0.16, 0.28, 16),
  shoulderTrap: new THREE.CylinderGeometry(0.09, 0.175, 0.075, 14),
  shirtPanel: new THREE.BoxGeometry(0.105, 0.34, 0.042),
  jacketHem: new THREE.CylinderGeometry(0.156, 0.162, 0.042, 14),
  neck: new THREE.CylinderGeometry(0.052, 0.06, 0.11, 12),
  head: headGeo,
  jaw: new THREE.SphereGeometry(0.088, 14, 12),
  nose: new THREE.ConeGeometry(0.017, 0.048, 7),
  ear: new THREE.SphereGeometry(0.022, 8, 8),
  shoulderCap: new THREE.SphereGeometry(0.064, 12, 10),
  upperArm: new THREE.CylinderGeometry(0.054, 0.045, 0.27, 12),
  elbowCap: new THREE.SphereGeometry(0.043, 10, 8),
  lowerArm: new THREE.CylinderGeometry(0.044, 0.034, 0.245, 12),
  wristCuff: new THREE.CylinderGeometry(0.037, 0.037, 0.028, 10),
  hand: new THREE.SphereGeometry(0.037, 10, 8),
  thigh: new THREE.CylinderGeometry(0.08, 0.061, 0.41, 12),
  kneeCap: new THREE.SphereGeometry(0.059, 10, 8),
  shin: new THREE.CylinderGeometry(0.059, 0.046, 0.4, 12),
  shoeUpper: new THREE.BoxGeometry(0.094, 0.068, 0.215),
  shoeToe: new THREE.SphereGeometry(0.047, 10, 8),
  shoeSole: new THREE.BoxGeometry(0.1, 0.026, 0.245),
  hairCap: new THREE.SphereGeometry(0.123, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
  pompadour: new THREE.BoxGeometry(0.14, 0.055, 0.17),
  fadeTop: new THREE.BoxGeometry(0.138, 0.058, 0.155),
  backWaves: new THREE.SphereGeometry(0.126, 12, 12),
  fringe: new THREE.BoxGeometry(0.16, 0.05, 0.09),
  lapel: new THREE.BoxGeometry(0.058, 0.22, 0.025),
  bomberCollar: new THREE.TorusGeometry(0.085, 0.022, 8, 14, Math.PI * 1.4),
  lens: new THREE.BoxGeometry(0.042, 0.028, 0.012),
  bridge: new THREE.BoxGeometry(0.04, 0.005, 0.008),
  chain: new THREE.TorusGeometry(0.072, 0.008, 8, 16),
  policeCapCrown: new THREE.CylinderGeometry(0.122, 0.114, 0.075, 14),
  policeCapVisor: new THREE.BoxGeometry(0.16, 0.016, 0.095),
  policeBadge: new THREE.BoxGeometry(0.042, 0.05, 0.02),
};

const sharedBeltMat = new THREE.MeshStandardMaterial({ color: '#241c16', roughness: 0.42 });
const sharedBomberCollarMat = new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.7 });
const sharedGoldMat = new THREE.MeshStandardMaterial({ color: '#d4af57', metalness: 0.92, roughness: 0.2 });
const sharedSilverMat = new THREE.MeshStandardMaterial({ color: '#cfd4dc', metalness: 0.9, roughness: 0.22 });
const sharedAviatorFrameMat = new THREE.MeshStandardMaterial({ color: '#b89f6b', metalness: 0.9, roughness: 0.2 });
const sharedAviatorLensMat = new THREE.MeshStandardMaterial({ color: '#171b21', roughness: 0.12, metalness: 0.55 });
const sharedPoliceCapMat = new THREE.MeshStandardMaterial({ color: '#131d2d', roughness: 0.65, metalness: 0.08 });
const sharedPoliceVisorMat = new THREE.MeshStandardMaterial({ color: '#0d1015', roughness: 0.25, metalness: 0.2 });

export class HumanCharacterRig {
  public root: THREE.Group;
  public hips: THREE.Group;
  public spine: THREE.Group;
  public headGroup: THREE.Group;
  public armL: THREE.Group;
  public forearmL: THREE.Group;
  public armR: THREE.Group;
  public forearmR: THREE.Group;
  public thighL: THREE.Group;
  public shinL: THREE.Group;
  public footL: THREE.Group;
  public thighR: THREE.Group;
  public shinR: THREE.Group;
  public footR: THREE.Group;
  public weaponSocket: THREE.Group;
  public shadowDisc: THREE.Mesh;

  private appearance: CharacterAppearance;
  private faceTex: THREE.CanvasTexture | null = null;
  private contactShadowTex: THREE.Texture;

  private skinMat: THREE.MeshPhysicalMaterial;
  private faceMat: THREE.MeshPhysicalMaterial;
  private hairMat: THREE.MeshStandardMaterial;
  private jacketMat: THREE.MeshPhysicalMaterial;
  private shirtMat: THREE.MeshStandardMaterial;
  private pantsMat: THREE.MeshStandardMaterial;
  private shoeMat: THREE.MeshStandardMaterial;
  private soleMat: THREE.MeshStandardMaterial;

  private hairGroup: THREE.Group;
  private accessoryGroup: THREE.Group;
  private jacketDetailGroup: THREE.Group;

  private walkPhase = 0;

  constructor(
    appearance: CharacterAppearance,
    contactShadowTex: THREE.Texture,
    castShadow: boolean,
    isPolice = false
  ) {
    this.appearance = { ...appearance };
    this.contactShadowTex = contactShadowTex;

    this.root = new THREE.Group();

    this.shadowDisc = new THREE.Mesh(
      CHAR_GEO.shadowPlane,
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.03;
    this.root.add(this.shadowDisc);

    // Subtle skin sheen eliminates hard plastic look under coastal sunlight
    this.skinMat = new THREE.MeshPhysicalMaterial({
      color: appearance.skinTone,
      roughness: 0.68,
      metalness: 0.0,
      sheen: 0.28,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color('#ffd8c2'),
    });
    this.faceTex = createFaceTexture(
      appearance.skinTone,
      appearance.hairColor,
      appearance.beardStyle
    );
    this.faceMat = new THREE.MeshPhysicalMaterial({
      map: this.faceTex,
      roughness: 0.64,
      metalness: 0.0,
      sheen: 0.24,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color('#ffd8c2'),
    });
    this.hairMat = new THREE.MeshStandardMaterial({
      color: appearance.hairColor,
      roughness: 0.82,
      metalness: 0.04,
    });
    this.jacketMat = new THREE.MeshPhysicalMaterial({
      color: appearance.jacketColor,
      roughness: this.getJacketRoughness(appearance.jacketStyle),
      metalness: 0.04,
      sheen: appearance.jacketStyle === 'moto' ? 0.1 : 0.42,
      sheenRoughness: 0.72,
    });
    this.shirtMat = new THREE.MeshStandardMaterial({
      color: isPolice ? '#23354d' : '#ebe6dc',
      roughness: 0.86,
    });
    this.pantsMat = new THREE.MeshStandardMaterial({
      color: this.getPantsColor(appearance.pantsStyle),
      roughness: 0.88,
    });
    this.shoeMat = new THREE.MeshStandardMaterial({
      color: this.getShoeColor(appearance.shoesStyle),
      roughness: 0.48,
      metalness: 0.06,
    });
    this.soleMat = new THREE.MeshStandardMaterial({
      color: isPolice ? '#181a1f' : '#e2ded6',
      roughness: 0.72,
    });

    // Hips / Pelvis
    this.hips = new THREE.Group();
    this.hips.position.y = 0.92;
    this.root.add(this.hips);

    const pelvis = new THREE.Mesh(CHAR_GEO.pelvis, this.pantsMat);
    pelvis.scale.set(1.08, 1, 0.78);
    this.hips.add(pelvis);

    const belt = new THREE.Mesh(CHAR_GEO.belt, sharedBeltMat);
    belt.scale.set(1.09, 1, 0.8);
    belt.position.y = 0.065;
    const buckle = new THREE.Mesh(CHAR_GEO.beltBuckle, sharedSilverMat);
    buckle.position.set(0, 0.065, 0.12);
    this.hips.add(belt, buckle);

    // Spine / Torso
    this.spine = new THREE.Group();
    this.spine.position.y = 0.08;
    this.hips.add(this.spine);

    const waist = new THREE.Mesh(CHAR_GEO.waist, this.jacketMat);
    waist.scale.set(1.12, 1, 0.76);
    waist.position.y = 0.12;
    this.spine.add(waist);

    const chest = new THREE.Mesh(CHAR_GEO.chest, this.jacketMat);
    chest.scale.set(1.2, 1, 0.78);
    chest.position.y = 0.36;
    this.spine.add(chest);

    const shoulderTrap = new THREE.Mesh(CHAR_GEO.shoulderTrap, this.jacketMat);
    shoulderTrap.scale.set(1.16, 1, 0.76);
    shoulderTrap.position.y = 0.51;
    this.spine.add(shoulderTrap);

    const shirtPanel = new THREE.Mesh(CHAR_GEO.shirtPanel, this.shirtMat);
    shirtPanel.position.set(0, 0.32, 0.128);
    this.spine.add(shirtPanel);

    if (isPolice) {
      const badge = new THREE.Mesh(CHAR_GEO.policeBadge, sharedSilverMat);
      badge.position.set(0.085, 0.39, 0.145);
      this.spine.add(badge);
    }

    this.jacketDetailGroup = new THREE.Group();
    this.spine.add(this.jacketDetailGroup);
    this.rebuildJacketDetails();

    // Neck & Head
    const neck = new THREE.Mesh(CHAR_GEO.neck, this.skinMat);
    neck.position.y = 0.545;
    this.spine.add(neck);

    this.headGroup = new THREE.Group();
    this.headGroup.position.y = 0.64;
    this.spine.add(this.headGroup);

    const headMesh = new THREE.Mesh(CHAR_GEO.head, this.faceMat);
    headMesh.position.y = 0.05;
    this.headGroup.add(headMesh);

    const jaw = new THREE.Mesh(CHAR_GEO.jaw, this.skinMat);
    jaw.scale.set(0.86, 0.72, 0.92);
    jaw.position.set(0, -0.015, 0.024);
    this.headGroup.add(jaw);

    const nose = new THREE.Mesh(CHAR_GEO.nose, this.skinMat);
    nose.rotation.x = Math.PI * 0.38;
    nose.position.set(0, 0.032, 0.118);
    this.headGroup.add(nose);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(CHAR_GEO.ear, this.skinMat);
      ear.scale.set(0.45, 1.1, 0.75);
      ear.position.set(side * 0.104, 0.038, 0.0);
      this.headGroup.add(ear);
    }

    this.hairGroup = new THREE.Group();
    this.headGroup.add(this.hairGroup);
    this.rebuildHair();

    if (isPolice) {
      const crown = new THREE.Mesh(CHAR_GEO.policeCapCrown, sharedPoliceCapMat);
      crown.position.set(0, 0.155, 0.005);
      const visor = new THREE.Mesh(CHAR_GEO.policeCapVisor, sharedPoliceVisorMat);
      visor.rotation.x = 0.18;
      visor.position.set(0, 0.125, 0.105);
      const capBadge = new THREE.Mesh(CHAR_GEO.policeBadge, sharedGoldMat);
      capBadge.scale.setScalar(0.55);
      capBadge.position.set(0, 0.16, 0.116);
      this.headGroup.add(crown, visor, capBadge);
    }

    this.accessoryGroup = new THREE.Group();
    this.headGroup.add(this.accessoryGroup);
    this.rebuildAccessories();

    // Arms with seamless deltoid shoulder caps, elbow joints & wrist cuffs
    const buildArm = (side: -1 | 1): [THREE.Group, THREE.Group] => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.228, 0.455, 0);
      this.spine.add(shoulder);

      const deltoid = new THREE.Mesh(CHAR_GEO.shoulderCap, this.jacketMat);
      deltoid.scale.set(0.95, 1.05, 0.92);
      shoulder.add(deltoid);

      const upper = new THREE.Mesh(CHAR_GEO.upperArm, this.jacketMat);
      upper.position.y = -0.135;
      shoulder.add(upper);

      const forearm = new THREE.Group();
      forearm.position.y = -0.27;
      shoulder.add(forearm);

      const sleeveOrSkin =
        appearance.jacketStyle === 'henley' ? this.skinMat : this.jacketMat;
      const elbow = new THREE.Mesh(CHAR_GEO.elbowCap, sleeveOrSkin);
      forearm.add(elbow);

      const lower = new THREE.Mesh(CHAR_GEO.lowerArm, sleeveOrSkin);
      lower.position.y = -0.122;
      forearm.add(lower);

      const cuff = new THREE.Mesh(CHAR_GEO.wristCuff, sleeveOrSkin);
      cuff.position.y = -0.235;
      forearm.add(cuff);

      const hand = new THREE.Mesh(CHAR_GEO.hand, this.skinMat);
      hand.scale.set(0.84, 1.18, 0.62);
      hand.position.y = -0.27;
      forearm.add(hand);

      return [shoulder, forearm];
    };

    [this.armL, this.forearmL] = buildArm(-1);
    [this.armR, this.forearmR] = buildArm(1);

    this.weaponSocket = new THREE.Group();
    this.weaponSocket.position.set(0, -0.27, 0.04);
    this.forearmR.add(this.weaponSocket);

    // Legs with knee articulation & ankle/foot pivot for heel-to-toe walking mechanics
    const buildLeg = (side: -1 | 1): [THREE.Group, THREE.Group, THREE.Group] => {
      const thigh = new THREE.Group();
      thigh.position.set(side * 0.104, -0.04, 0);
      this.hips.add(thigh);

      const thighMesh = new THREE.Mesh(CHAR_GEO.thigh, this.pantsMat);
      thighMesh.position.y = -0.205;
      thigh.add(thighMesh);

      const shin = new THREE.Group();
      shin.position.y = -0.415;
      thigh.add(shin);

      const knee = new THREE.Mesh(CHAR_GEO.kneeCap, this.pantsMat);
      shin.add(knee);

      const shinMesh = new THREE.Mesh(CHAR_GEO.shin, this.pantsMat);
      shinMesh.position.y = -0.2;
      shin.add(shinMesh);

      const foot = new THREE.Group();
      foot.position.set(0, -0.41, 0);
      shin.add(foot);

      const shoeUpper = new THREE.Mesh(CHAR_GEO.shoeUpper, this.shoeMat);
      shoeUpper.position.set(0, -0.02, 0.036);
      const shoeToe = new THREE.Mesh(CHAR_GEO.shoeToe, this.shoeMat);
      shoeToe.scale.set(1.0, 0.68, 1.15);
      shoeToe.position.set(0, -0.025, 0.145);
      const shoeSole = new THREE.Mesh(CHAR_GEO.shoeSole, this.soleMat);
      shoeSole.position.set(0, -0.056, 0.045);
      foot.add(shoeUpper, shoeToe, shoeSole);

      return [thigh, shin, foot];
    };

    [this.thighL, this.shinL, this.footL] = buildLeg(-1);
    [this.thighR, this.shinR, this.footR] = buildLeg(1);

    if (castShadow) {
      this.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && obj !== this.shadowDisc) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
    }
  }

  private getJacketRoughness(style: CharacterAppearance['jacketStyle']): number {
    if (style === 'moto') return 0.34;
    if (style === 'bomber') return 0.65;
    return 0.82;
  }

  private getPantsColor(style: CharacterAppearance['pantsStyle']): string {
    if (style === 'indigo_jeans') return '#233145';
    if (style === 'charcoal_chinos') return '#2b2d30';
    return '#b5a288';
  }

  private getShoeColor(style: CharacterAppearance['shoesStyle']): string {
    if (style === 'white_lowtops') return '#e5e2dc';
    if (style === 'cognac_boots') return '#6e4228';
    return '#1c1e22';
  }

  private rebuildJacketDetails() {
    this.jacketDetailGroup.clear();
    if (this.appearance.jacketStyle === 'blazer' || this.appearance.jacketStyle === 'moto') {
      for (const side of [-1, 1]) {
        const lapel = new THREE.Mesh(CHAR_GEO.lapel, this.jacketMat);
        lapel.position.set(side * 0.065, 0.38, 0.145);
        lapel.rotation.z = side * -0.18;
        this.jacketDetailGroup.add(lapel);
      }
    } else if (this.appearance.jacketStyle === 'bomber') {
      const collar = new THREE.Mesh(CHAR_GEO.bomberCollar, sharedBomberCollarMat);
      collar.rotation.x = Math.PI / 2;
      collar.rotation.z = -Math.PI * 0.2;
      collar.position.set(0, 0.515, -0.01);
      const hem = new THREE.Mesh(CHAR_GEO.jacketHem, sharedBomberCollarMat);
      hem.scale.set(1.12, 1, 0.78);
      hem.position.set(0, 0.02, 0);
      this.jacketDetailGroup.add(collar, hem);
    }
  }

  private rebuildHair() {
    this.hairGroup.clear();
    const style = this.appearance.hairStyle;

    const cap = new THREE.Mesh(CHAR_GEO.hairCap, this.hairMat);
    cap.scale.set(0.89, 1.06, 0.98);
    cap.position.set(0, 0.056, -0.006);
    cap.rotation.x = -0.16;
    this.hairGroup.add(cap);

    if (style === 'slick') {
      const pompadour = new THREE.Mesh(CHAR_GEO.pompadour, this.hairMat);
      pompadour.position.set(0, 0.148, 0.01);
      pompadour.rotation.x = -0.12;
      this.hairGroup.add(pompadour);
    } else if (style === 'fade') {
      const top = new THREE.Mesh(CHAR_GEO.fadeTop, this.hairMat);
      top.position.set(0, 0.15, 0.012);
      this.hairGroup.add(top);
    } else if (style === 'waves') {
      const backWaves = new THREE.Mesh(CHAR_GEO.backWaves, this.hairMat);
      backWaves.scale.set(0.95, 1.15, 0.92);
      backWaves.position.set(0, 0.04, -0.036);
      const fringe = new THREE.Mesh(CHAR_GEO.fringe, this.hairMat);
      fringe.position.set(0, 0.13, 0.05);
      fringe.rotation.x = 0.25;
      this.hairGroup.add(backWaves, fringe);
    }
  }

  private rebuildAccessories() {
    this.accessoryGroup.clear();
    const acc = this.appearance.accessory;

    if (acc === 'aviators' || acc === 'both') {
      for (const side of [-1, 1]) {
        const lens = new THREE.Mesh(CHAR_GEO.lens, sharedAviatorLensMat);
        lens.position.set(side * 0.033, 0.058, 0.106);
        this.accessoryGroup.add(lens);
      }
      const bridge = new THREE.Mesh(CHAR_GEO.bridge, sharedAviatorFrameMat);
      bridge.position.set(0, 0.068, 0.109);
      this.accessoryGroup.add(bridge);
    }

    if (acc === 'gold_chain' || acc === 'both') {
      const chain = new THREE.Mesh(CHAR_GEO.chain, sharedGoldMat);
      chain.rotation.x = Math.PI * 0.45;
      chain.position.set(0, -0.145, 0.06);
      this.accessoryGroup.add(chain);
    }
  }

  public applyAppearance(next: CharacterAppearance) {
    this.appearance = { ...next };
    this.skinMat.color.set(next.skinTone);
    this.hairMat.color.set(next.hairColor);
    this.jacketMat.color.set(next.jacketColor);
    this.jacketMat.roughness = this.getJacketRoughness(next.jacketStyle);
    this.jacketMat.sheen = next.jacketStyle === 'moto' ? 0.1 : 0.42;
    this.pantsMat.color.set(this.getPantsColor(next.pantsStyle));
    this.shoeMat.color.set(this.getShoeColor(next.shoesStyle));

    if (this.faceTex) this.faceTex.dispose();
    this.faceTex = createFaceTexture(next.skinTone, next.hairColor, next.beardStyle);
    this.faceMat.map = this.faceTex;
    this.faceMat.needsUpdate = true;

    this.rebuildJacketDetails();
    this.rebuildHair();
    this.rebuildAccessories();
  }

  public updateAnimation(dt: number, input: CharacterAnimInput) {
    if (input.seated) {
      this.shadowDisc.visible = false;
      this.hips.position.set(0, 0.12, 0);
      this.hips.rotation.set(0, 0, 0);
      this.footL.rotation.set(0, 0, 0);
      this.footR.rotation.set(0, 0, 0);

      if (input.seatMode === 'bike') {
        this.spine.rotation.set(0.38, 0, 0);
        this.headGroup.rotation.set(-0.32, 0, 0);
        this.thighL.rotation.set(-0.78, 0.24, -0.26);
        this.shinL.rotation.set(1.38, 0, 0);
        this.thighR.rotation.set(-0.78, -0.24, 0.26);
        this.shinR.rotation.set(1.38, 0, 0);
        this.armL.rotation.set(-1.28, 0.14, -0.12);
        this.forearmL.rotation.set(-0.22, 0, 0);
        this.armR.rotation.set(-1.28, -0.14, 0.12);
        this.forearmR.rotation.set(-0.22, 0, 0);
      } else if (input.seatMode === 'bench') {
        const sway = Math.sin(input.time * 1.4) * 0.018;
        this.hips.position.y = 0.28;
        this.spine.rotation.set(-0.14 + sway, 0, 0);
        this.headGroup.rotation.set(0.06, Math.sin(input.time * 0.45) * 0.14, 0);
        this.thighL.rotation.set(-1.45, 0.08, -0.04);
        this.shinL.rotation.set(1.42, 0, 0);
        this.thighR.rotation.set(-1.45, -0.08, 0.04);
        this.shinR.rotation.set(1.42, 0, 0);
        this.armL.rotation.set(-0.48, 0.18, -0.16);
        this.forearmL.rotation.set(-0.65, 0, 0);
        this.armR.rotation.set(-0.48, -0.18, 0.16);
        this.forearmR.rotation.set(-0.65, 0, 0);
      } else {
        this.spine.rotation.set(-0.18, 0, 0);
        this.headGroup.rotation.set(0.14, 0, 0);
        this.thighL.rotation.set(-1.42, 0, -0.05);
        this.shinL.rotation.set(1.28, 0, 0);
        this.thighR.rotation.set(-1.42, 0, 0.05);
        this.shinR.rotation.set(1.28, 0, 0);
        this.armL.rotation.set(-1.05, 0.16, -0.08);
        this.forearmL.rotation.set(-0.38, 0, 0);
        this.armR.rotation.set(-1.05, -0.16, 0.08);
        this.forearmR.rotation.set(-0.38, 0, 0);
      }
      return;
    }

    this.thighL.rotation.y = 0;
    this.thighL.rotation.z = 0;
    this.thighR.rotation.y = 0;
    this.thighR.rotation.z = 0;

    this.shadowDisc.visible = input.isGrounded;
    const speed = input.speed;
    const moving = speed > 0.25;

    if (moving) {
      const rate = input.isSprinting ? 11.4 : 7.6;
      this.walkPhase += dt * rate;
    }

    const amp = moving ? THREE.MathUtils.clamp(speed / (input.isSprinting ? 7.6 : 4.1), 0.25, 1.08) : 0;
    const s = Math.sin(this.walkPhase);
    const c = Math.cos(this.walkPhase);

    if (!input.isGrounded) {
      // Mid-air athletic stride tuck
      this.hips.position.x = THREE.MathUtils.damp(this.hips.position.x, 0, 8, dt);
      this.hips.position.y = THREE.MathUtils.damp(this.hips.position.y, 0.94, 10, dt);
      this.hips.rotation.y = THREE.MathUtils.damp(this.hips.rotation.y, 0, 8, dt);
      this.hips.rotation.z = THREE.MathUtils.damp(this.hips.rotation.z, 0, 8, dt);

      this.thighL.rotation.x = THREE.MathUtils.damp(this.thighL.rotation.x, -0.58, 10, dt);
      this.shinL.rotation.x = THREE.MathUtils.damp(this.shinL.rotation.x, 0.92, 10, dt);
      this.footL.rotation.x = THREE.MathUtils.damp(this.footL.rotation.x, 0.28, 10, dt);

      this.thighR.rotation.x = THREE.MathUtils.damp(this.thighR.rotation.x, 0.22, 10, dt);
      this.shinR.rotation.x = THREE.MathUtils.damp(this.shinR.rotation.x, 0.45, 10, dt);
      this.footR.rotation.x = THREE.MathUtils.damp(this.footR.rotation.x, 0.22, 10, dt);
    } else if (moving) {
      // Realistic pelvis bounce, lateral weight shift & hip counter-rotation
      const hipBob = Math.abs(c) * (input.isSprinting ? 0.052 : 0.026) * amp;
      this.hips.position.y = THREE.MathUtils.damp(this.hips.position.y, 0.905 + hipBob, 14, dt);
      this.hips.position.x = THREE.MathUtils.damp(this.hips.position.x, c * 0.015 * amp, 12, dt);
      this.hips.rotation.y = THREE.MathUtils.damp(this.hips.rotation.y, s * 0.075 * amp, 12, dt);
      this.hips.rotation.z = THREE.MathUtils.damp(this.hips.rotation.z, c * 0.032 * amp, 12, dt);

      // Leg stride + knee flexion + natural ankle heel-strike & toe-off pitch
      this.thighL.rotation.x = s * 0.68 * amp;
      this.thighR.rotation.x = -s * 0.68 * amp;
      this.shinL.rotation.x = Math.max(0, -c * 0.92 * amp) + 0.1 * amp;
      this.shinR.rotation.x = Math.max(0, c * 0.92 * amp) + 0.1 * amp;
      this.footL.rotation.x = -s * 0.26 * amp + Math.max(0, c * 0.22 * amp);
      this.footR.rotation.x = s * 0.26 * amp + Math.max(0, -c * 0.22 * amp);
    } else {
      // Relaxed grounded idle: rhythmic breathing + subtle natural weight shift
      const breath = Math.sin(input.time * 2.0);
      const weightShift = Math.sin(input.time * 0.72);
      this.hips.position.y = THREE.MathUtils.damp(this.hips.position.y, 0.918 + breath * 0.006, 8, dt);
      this.hips.position.x = THREE.MathUtils.damp(this.hips.position.x, weightShift * 0.014, 5, dt);
      this.hips.rotation.y = THREE.MathUtils.damp(this.hips.rotation.y, weightShift * 0.025, 5, dt);
      this.hips.rotation.z = THREE.MathUtils.damp(this.hips.rotation.z, weightShift * 0.022, 5, dt);

      this.thighL.rotation.x = THREE.MathUtils.damp(this.thighL.rotation.x, -0.035 + weightShift * 0.02, 7, dt);
      this.thighR.rotation.x = THREE.MathUtils.damp(this.thighR.rotation.x, 0.035 - weightShift * 0.02, 7, dt);
      this.shinL.rotation.x = THREE.MathUtils.damp(this.shinL.rotation.x, 0.055, 7, dt);
      this.shinR.rotation.x = THREE.MathUtils.damp(this.shinR.rotation.x, 0.045, 7, dt);
      this.footL.rotation.x = THREE.MathUtils.damp(this.footL.rotation.x, -0.02, 7, dt);
      this.footR.rotation.x = THREE.MathUtils.damp(this.footR.rotation.x, -0.02, 7, dt);
    }

    // Upper torso counter-twist & breathing chest motion
    const breathChest = moving ? 0 : Math.sin(input.time * 2.0) * 0.018;
    const forwardLean = moving ? (input.isSprinting ? 0.2 : 0.065) : 0.02 + breathChest;
    const torsoTwist = moving && !input.isAiming ? -s * 0.095 * amp : 0;
    const torsoTilt = moving && !input.isAiming ? -c * 0.024 * amp : 0;

    this.spine.rotation.x = THREE.MathUtils.damp(this.spine.rotation.x, forwardLean, 10, dt);
    this.spine.rotation.y = THREE.MathUtils.damp(this.spine.rotation.y, torsoTwist, 10, dt);
    this.spine.rotation.z = THREE.MathUtils.damp(this.spine.rotation.z, torsoTilt, 10, dt);

    if (input.isReloading) {
      const reloadDip = Math.sin(input.time * 10) * 0.15;
      this.armR.rotation.set(-0.95 + reloadDip, 0.35, 0);
      this.forearmR.rotation.set(-0.8, 0, 0);
      this.armL.rotation.set(-0.95 - reloadDip, -0.35, 0);
      this.forearmL.rotation.set(-0.8, 0, 0);
    } else if (input.isAiming) {
      const kick = input.recoilKick * 0.45;
      this.armR.rotation.set(-1.45 - kick, -0.08, 0);
      this.forearmR.rotation.set(-0.15, 0, 0);
      if (input.twoHandedWeapon) {
        this.armL.rotation.set(-1.35 - kick, 0.45, 0);
        this.forearmL.rotation.set(-0.55, 0, 0);
      } else {
        this.armL.rotation.set(-0.2 + s * 0.25 * amp, 0, -0.08);
        this.forearmL.rotation.set(-0.35, 0, 0);
      }
    } else if (moving) {
      // Natural bent-elbow counter-swinging arms
      const swingL = -s * (input.isSprinting ? 0.78 : 0.56) * amp;
      const swingR = s * (input.isSprinting ? 0.78 : 0.56) * amp;
      this.armL.rotation.x = THREE.MathUtils.damp(this.armL.rotation.x, swingL, 12, dt);
      this.armR.rotation.x = THREE.MathUtils.damp(this.armR.rotation.x, swingR, 12, dt);
      this.armL.rotation.y = THREE.MathUtils.damp(this.armL.rotation.y, 0.05 * amp, 10, dt);
      this.armR.rotation.y = THREE.MathUtils.damp(this.armR.rotation.y, -0.05 * amp, 10, dt);
      this.armL.rotation.z = THREE.MathUtils.damp(this.armL.rotation.z, -0.075, 10, dt);
      this.armR.rotation.z = THREE.MathUtils.damp(this.armR.rotation.z, 0.075, 10, dt);

      const elbowBase = input.isSprinting ? -1.05 : -0.32;
      const elbowL = elbowBase - Math.max(0, -s) * 0.28 * amp;
      const elbowR = elbowBase - Math.max(0, s) * 0.28 * amp;
      this.forearmL.rotation.x = THREE.MathUtils.damp(this.forearmL.rotation.x, elbowL, 12, dt);
      this.forearmR.rotation.x = THREE.MathUtils.damp(this.forearmR.rotation.x, elbowR, 12, dt);
    } else {
      // Gentle living idle arm sway & relaxed elbow bend
      const idleBreathArm = Math.sin(input.time * 2.0) * 0.025;
      this.armL.rotation.x = THREE.MathUtils.damp(this.armL.rotation.x, -0.04 + idleBreathArm, 7, dt);
      this.armR.rotation.x = THREE.MathUtils.damp(this.armR.rotation.x, 0.04 - idleBreathArm, 7, dt);
      this.armL.rotation.y = THREE.MathUtils.damp(this.armL.rotation.y, 0.06, 7, dt);
      this.armR.rotation.y = THREE.MathUtils.damp(this.armR.rotation.y, -0.06, 7, dt);
      this.armL.rotation.z = THREE.MathUtils.damp(this.armL.rotation.z, -0.085 - Math.abs(idleBreathArm) * 0.4, 7, dt);
      this.armR.rotation.z = THREE.MathUtils.damp(this.armR.rotation.z, 0.085 + Math.abs(idleBreathArm) * 0.4, 7, dt);
      this.forearmL.rotation.x = THREE.MathUtils.damp(this.forearmL.rotation.x, -0.26, 7, dt);
      this.forearmR.rotation.x = THREE.MathUtils.damp(this.forearmR.rotation.x, -0.26, 7, dt);
    }

    // Natural head stabilization + gentle human gaze scanning
    const gazeLook = input.isAiming
      ? 0
      : Math.sin(input.time * 0.62) * 0.07 + Math.sin(input.time * 0.27) * 0.045;
    this.headGroup.rotation.y = THREE.MathUtils.damp(
      this.headGroup.rotation.y,
      gazeLook - this.spine.rotation.y * 0.65,
      8,
      dt
    );
    this.headGroup.rotation.x = THREE.MathUtils.damp(
      this.headGroup.rotation.x,
      input.isAiming ? 0 : -this.spine.rotation.x * 0.52,
      8,
      dt
    );
  }

  public dispose() {
    if (this.faceTex) this.faceTex.dispose();
  }
}
