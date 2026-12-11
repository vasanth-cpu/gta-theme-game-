import * as THREE from 'three';
import type { WeaponId } from './types';

export function buildWeaponMesh(id: WeaponId): THREE.Group {
  const grp = new THREE.Group();
  const darkSteel = new THREE.MeshStandardMaterial({
    color: '#20242a',
    metalness: 0.85,
    roughness: 0.28,
  });
  const brushedSteel = new THREE.MeshStandardMaterial({
    color: '#9aa0a8',
    metalness: 0.92,
    roughness: 0.22,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: '#1b1a18',
    roughness: 0.85,
    metalness: 0.05,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#5a3925',
    roughness: 0.65,
  });

  if (id === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.04, 0.22), darkSteel);
    slide.position.set(0, 0.04, 0.07);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.024, 0.19), gripMat);
    frame.position.set(0, 0.015, 0.06);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.11, 0.045), gripMat);
    grip.position.set(0, -0.045, 0);
    grip.rotation.x = 0.22;
    grp.add(slide, frame, grip);
  } else if (id === 'revolver') {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.2, 8), brushedSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, 0.14);
    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.065, 10), brushedSteel);
    cylinder.rotation.x = Math.PI / 2;
    cylinder.position.set(0, 0.035, 0.04);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.045), woodMat);
    grip.position.set(0, -0.035, -0.01);
    grip.rotation.x = 0.28;
    grp.add(barrel, cylinder, grip);
  } else if (id === 'smg') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.07, 0.32), darkSteel);
    receiver.position.set(0, 0.04, 0.09);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 8), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, 0.3);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.16, 0.04), darkSteel);
    mag.position.set(0, -0.055, 0.14);
    mag.rotation.x = -0.12;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.1, 0.045), gripMat);
    grip.position.set(0, -0.035, 0.0);
    grip.rotation.x = 0.2;
    grp.add(receiver, barrel, mag, grip);
  } else if (id === 'rifle') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, 0.36), darkSteel);
    receiver.position.set(0, 0.04, 0.1);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.052, 0.24), gripMat);
    handguard.position.set(0, 0.042, 0.36);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.26, 8), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, 0.56);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.09, 0.22), gripMat);
    stock.position.set(0, 0.028, -0.17);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.055), darkSteel);
    mag.position.set(0, -0.06, 0.16);
    mag.rotation.x = -0.18;
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.034, 0.09), darkSteel);
    optic.position.set(0, 0.095, 0.12);
    grp.add(receiver, handguard, barrel, stock, mag, optic);
  } else {
    // Shotgun
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.07, 0.28), darkSteel);
    receiver.position.set(0, 0.038, 0.08);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.5, 8), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.052, 0.44);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.42, 8), darkSteel);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.025, 0.4);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.045, 0.18), woodMat);
    pump.position.set(0, 0.02, 0.34);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.09, 0.24), woodMat);
    stock.position.set(0, 0.012, -0.15);
    stock.rotation.x = -0.14;
    grp.add(receiver, barrel, tube, pump, stock);
  }

  return grp;
}

export interface BulletTracer {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
}

export class TracerPool {
  private pool: BulletTracer[] = [];

  constructor(scene: THREE.Scene, count = 24) {
    const geo = new THREE.BoxGeometry(0.03, 0.03, 1.0);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffd996' });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.pool.push({ mesh, active: false, life: 0, maxLife: 0.08 });
    }
  }

  public spawn(from: THREE.Vector3, to: THREE.Vector3) {
    const item = this.pool.find((t) => !t.active) || this.pool[0];
    const dist = from.distanceTo(to);
    if (dist < 0.2) return;
    item.active = true;
    item.life = 0;
    item.maxLife = 0.075;
    item.mesh.visible = true;
    item.mesh.position.copy(from).lerp(to, 0.5);
    item.mesh.scale.set(1, 1, Math.min(dist, 16));
    item.mesh.lookAt(to);
  }

  public update(dt: number) {
    for (const t of this.pool) {
      if (!t.active) continue;
      t.life += dt;
      if (t.life >= t.maxLife) {
        t.active = false;
        t.mesh.visible = false;
      }
    }
  }
}
