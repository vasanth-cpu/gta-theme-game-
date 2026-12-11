import * as THREE from 'three';
import type { BeardStyle } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export interface WorldTextures {
  asphaltRoad: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  sand: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  woodDeck: THREE.CanvasTexture;
  buildingGlass: THREE.CanvasTexture;
  buildingGlassEmissive: THREE.CanvasTexture;
  buildingLimestone: THREE.CanvasTexture;
  buildingStucco: THREE.CanvasTexture;
  buildingIndustrial: THREE.CanvasTexture;
  palmBark: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
}

export function createWorldTextures(renderer: THREE.WebGLRenderer): WorldTextures {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // 1. Asphalt Road (aggregate noise + subtle tire wear + markings)
  const [roadC, roadCtx] = makeCanvas(512, 512);
  roadCtx.fillStyle = '#25272b';
  roadCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 28 + Math.floor(Math.random() * 24);
    roadCtx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    roadCtx.fillRect(x, y, 2, 2);
  }
  // Subtle wheel tracks
  const gradL = roadCtx.createLinearGradient(80, 0, 200, 0);
  gradL.addColorStop(0, 'rgba(15,16,18,0)');
  gradL.addColorStop(0.5, 'rgba(15,16,18,0.22)');
  gradL.addColorStop(1, 'rgba(15,16,18,0)');
  roadCtx.fillStyle = gradL;
  roadCtx.fillRect(80, 0, 120, 512);
  roadCtx.fillRect(312, 0, 120, 512);
  const asphaltRoad = finalizeColorTex(roadC, maxAniso, 1, 1);

  // 2. Sidewalk Concrete Pavers
  const [swC, swCtx] = makeCanvas(512, 512);
  swCtx.fillStyle = '#9b968c';
  swCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    const v = 135 + Math.floor(Math.random() * 28);
    swCtx.fillStyle = `rgb(${v},${v - 3},${v - 9})`;
    swCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  swCtx.strokeStyle = 'rgba(65,61,55,0.45)';
  swCtx.lineWidth = 3;
  for (let i = 0; i <= 512; i += 128) {
    swCtx.beginPath();
    swCtx.moveTo(i, 0);
    swCtx.lineTo(i, 512);
    swCtx.stroke();
    swCtx.beginPath();
    swCtx.moveTo(0, i);
    swCtx.lineTo(512, i);
    swCtx.stroke();
  }
  const sidewalk = finalizeColorTex(swC, maxAniso, 1, 1);

  // 3. Coastal Sand
  const [sandC, sandCtx] = makeCanvas(512, 512);
  sandCtx.fillStyle = '#d9c19c';
  sandCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 2) {
    const ripple = Math.sin(y * 0.09) * 6;
    sandCtx.fillStyle = `rgba(186,155,112,${0.08 + Math.abs(Math.sin(y * 0.04)) * 0.06})`;
    sandCtx.fillRect(0, y + ripple * 0.2, 512, 2);
  }
  for (let i = 0; i < 12000; i++) {
    const r = 195 + Math.floor(Math.random() * 35);
    const g = 168 + Math.floor(Math.random() * 32);
    const b = 128 + Math.floor(Math.random() * 28);
    sandCtx.fillStyle = `rgb(${r},${g},${b})`;
    sandCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const sand = finalizeColorTex(sandC, maxAniso, 16, 28);

  // 4. Park Grass
  const [grC, grCtx] = makeCanvas(512, 512);
  grCtx.fillStyle = '#4e6b3f';
  grCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const g = 88 + Math.floor(Math.random() * 36);
    grCtx.fillStyle = `rgb(${Math.floor(g * 0.68)},${g},${Math.floor(g * 0.54)})`;
    grCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 3);
  }
  const grass = finalizeColorTex(grC, maxAniso, 6, 6);

  // 5. Marina Pier Wood Planks
  const [wdC, wdCtx] = makeCanvas(512, 512);
  wdCtx.fillStyle = '#735840';
  wdCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 32) {
    const shade = (Math.random() - 0.5) * 20;
    wdCtx.fillStyle = `rgb(${115 + shade},${88 + shade * 0.8},${64 + shade * 0.6})`;
    wdCtx.fillRect(0, y + 2, 512, 28);
    wdCtx.fillStyle = 'rgba(35,24,15,0.6)';
    wdCtx.fillRect(0, y, 512, 2);
  }
  const woodDeck = finalizeColorTex(wdC, maxAniso, 1, 6);

  // 6. Modern Glass Skyscraper Curtain Wall + Emissive Windows
  const [glC, glCtx] = makeCanvas(512, 512);
  const [gleC, gleCtx] = makeCanvas(512, 512);
  glCtx.fillStyle = '#242b33';
  glCtx.fillRect(0, 0, 512, 512);
  gleCtx.fillStyle = '#000000';
  gleCtx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 12;
  const cw = 512 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = Math.random() > 0.42;
      const warm = Math.random() > 0.25;
      glCtx.fillStyle = lit ? (warm ? '#4a5a68' : '#3d4c5c') : '#1c242d';
      glCtx.fillRect(c * cw + 5, r * rh + 4, cw - 10, rh - 8);
      if (lit) {
        gleCtx.fillStyle = warm ? 'rgba(255, 214, 152, 0.85)' : 'rgba(182, 212, 232, 0.65)';
        gleCtx.fillRect(c * cw + 6, r * rh + 5, cw - 12, rh - 10);
      }
    }
  }
  const buildingGlass = finalizeColorTex(glC, maxAniso, 2, 4);
  const buildingGlassEmissive = finalizeColorTex(gleC, maxAniso, 2, 4);

  // 7. Limestone / Luxury Apartment Facade
  const [lmC, lmCtx] = makeCanvas(512, 512);
  lmCtx.fillStyle = '#cfc5b4';
  lmCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const v = 192 + Math.floor(Math.random() * 22);
    lmCtx.fillStyle = `rgb(${v},${v - 8},${v - 19})`;
    lmCtx.fillRect(Math.random() * 512, Math.random() * 512, 3, 2);
  }
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 6; c++) {
      lmCtx.fillStyle = '#2c343d';
      lmCtx.fillRect(c * 85 + 14, r * 64 + 12, 56, 38);
      lmCtx.fillStyle = '#8b8376';
      lmCtx.fillRect(c * 85 + 10, r * 64 + 50, 64, 5);
    }
  }
  const buildingLimestone = finalizeColorTex(lmC, maxAniso, 2, 3);

  // 8. Warm Mediterranean Stucco Facade
  const [stC, stCtx] = makeCanvas(512, 512);
  stCtx.fillStyle = '#dfd1bd';
  stCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    const v = 210 + Math.floor(Math.random() * 20);
    stCtx.fillStyle = `rgb(${v},${v - 11},${v - 25})`;
    stCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      stCtx.fillStyle = '#332f2c';
      stCtx.fillRect(c * 128 + 28, r * 128 + 26, 72, 68);
      stCtx.strokeStyle = '#c5b49b';
      stCtx.lineWidth = 4;
      stCtx.strokeRect(c * 128 + 26, r * 128 + 24, 76, 72);
    }
  }
  const buildingStucco = finalizeColorTex(stC, maxAniso, 1, 1);

  // 9. Industrial Brick & Corrugated Steel
  const [indC, indCtx] = makeCanvas(512, 512);
  indCtx.fillStyle = '#6c4f44';
  indCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 16) {
    const offset = (y / 16) % 2 === 0 ? 0 : 16;
    for (let x = -16; x < 512; x += 32) {
      const shade = (Math.random() - 0.5) * 24;
      indCtx.fillStyle = `rgb(${112 + shade},${78 + shade * 0.7},${66 + shade * 0.6})`;
      indCtx.fillRect(x + offset + 1, y + 1, 30, 14);
    }
  }
  const buildingIndustrial = finalizeColorTex(indC, maxAniso, 2, 2);

  // 10. Palm Bark
  const [pbC, pbCtx] = makeCanvas(256, 256);
  pbCtx.fillStyle = '#6d5846';
  pbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 12) {
    pbCtx.fillStyle = 'rgba(42,31,22,0.55)';
    pbCtx.fillRect(0, y, 256, 4);
    pbCtx.fillStyle = 'rgba(138,116,95,0.35)';
    pbCtx.fillRect(0, y + 4, 256, 3);
  }
  const palmBark = finalizeColorTex(pbC, maxAniso, 1, 8);

  // 11. Contact Shadow (radial soft disc)
  const [csC, csCtx] = makeCanvas(128, 128);
  const rad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  rad.addColorStop(0, 'rgba(0,0,0,0.62)');
  rad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = rad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csC);
  contactShadow.needsUpdate = true;

  // 12. Procedural Water Normal Map (linear space)
  const [wnC, wnCtx] = makeCanvas(256, 256);
  const imgData = wnCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const nx = Math.sin(u * 4 + v * 2) * 0.25 + Math.cos(u * 7 - v * 5) * 0.15;
      const ny = Math.cos(v * 4 - u * 3) * 0.25 + Math.sin(v * 6 + u * 4) * 0.15;
      const idx = (y * 256 + x) * 4;
      imgData.data[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
      imgData.data[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      imgData.data[idx + 2] = 240;
      imgData.data[idx + 3] = 255;
    }
  }
  wnCtx.putImageData(imgData, 0, 0);
  const waterNormal = new THREE.CanvasTexture(wnC);
  waterNormal.wrapS = THREE.RepeatWrapping;
  waterNormal.wrapT = THREE.RepeatWrapping;
  waterNormal.needsUpdate = true;

  return {
    asphaltRoad,
    sidewalk,
    sand,
    grass,
    woodDeck,
    buildingGlass,
    buildingGlassEmissive,
    buildingLimestone,
    buildingStucco,
    buildingIndustrial,
    palmBark,
    contactShadow,
    waterNormal,
  };
}

/**
 * Generates a realistic human face texture with eyes, eyebrows, cheek shading,
 * natural lips, and optional stubble/beard for believable close-up portraits.
 */
export function createFaceTexture(
  skinTone: string,
  hairColor: string,
  beardStyle: BeardStyle,
  eyeColor = '#46392d'
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);

  // Base skin
  ctx.fillStyle = skinTone;
  ctx.fillRect(0, 0, 512, 512);

  // Temple & perimeter soft ambient occlusion (avoids flat plastic ball look)
  const faceGlow = ctx.createRadialGradient(256, 250, 45, 256, 260, 265);
  faceGlow.addColorStop(0, 'rgba(255, 240, 226, 0.14)');
  faceGlow.addColorStop(0.65, 'rgba(0, 0, 0, 0)');
  faceGlow.addColorStop(1, 'rgba(28, 12, 8, 0.28)');
  ctx.fillStyle = faceGlow;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle subsurface warmth on cheeks, ears & nose bridge
  const cheekL = ctx.createRadialGradient(176, 286, 8, 176, 286, 58);
  cheekL.addColorStop(0, 'rgba(196, 88, 72, 0.22)');
  cheekL.addColorStop(1, 'rgba(196, 88, 72, 0)');
  ctx.fillStyle = cheekL;
  ctx.fillRect(108, 220, 140, 136);

  const cheekR = ctx.createRadialGradient(336, 286, 8, 336, 286, 58);
  cheekR.addColorStop(0, 'rgba(196, 88, 72, 0.22)');
  cheekR.addColorStop(1, 'rgba(196, 88, 72, 0)');
  ctx.fillStyle = cheekR;
  ctx.fillRect(264, 220, 140, 136);

  // Jaw & neck transition shading
  const jawShade = ctx.createLinearGradient(0, 345, 0, 512);
  jawShade.addColorStop(0, 'rgba(30,15,10,0)');
  jawShade.addColorStop(1, 'rgba(28,14,10,0.28)');
  ctx.fillStyle = jawShade;
  ctx.fillRect(0, 345, 512, 167);

  // Eye socket & brow ridge contour shadow
  for (const ex of [205, 307]) {
    const sock = ctx.createRadialGradient(ex, 228, 4, ex, 228, 38);
    sock.addColorStop(0, 'rgba(42,20,14,0.24)');
    sock.addColorStop(1, 'rgba(42,20,14,0)');
    ctx.fillStyle = sock;
    ctx.fillRect(ex - 42, 188, 84, 80);
  }

  // Natural tapered eyebrows with subtle hair stroke layering
  ctx.strokeStyle = hairColor;
  ctx.lineCap = 'round';
  ctx.lineWidth = 7.5;
  ctx.beginPath();
  ctx.moveTo(172, 201);
  ctx.quadraticCurveTo(205, 188, 234, 196);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(340, 201);
  ctx.quadraticCurveTo(307, 188, 278, 196);
  ctx.stroke();

  // Realistic Almond Eyes (soft sclera shading, limbal ring, layered iris, catchlight, eyelashes)
  for (const ex of [205, 307]) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ex - 22, 226);
    ctx.quadraticCurveTo(ex, 212, ex + 22, 226);
    ctx.quadraticCurveTo(ex, 238, ex - 22, 226);
    ctx.closePath();
    ctx.fillStyle = '#ece8e1';
    ctx.fill();
    ctx.clip();

    // Soft upper eyelid shadow cast onto sclera
    const lidShade = ctx.createLinearGradient(0, 213, 0, 235);
    lidShade.addColorStop(0, 'rgba(20,14,12,0.34)');
    lidShade.addColorStop(0.35, 'rgba(20,14,12,0)');
    ctx.fillStyle = lidShade;
    ctx.fillRect(ex - 24, 212, 48, 26);

    // Outer dark limbal ring + rich iris
    ctx.beginPath();
    ctx.arc(ex, 226, 10.5, 0, Math.PI * 2);
    ctx.fillStyle = '#1b1817';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(ex, 226, 8.8, 0, Math.PI * 2);
    ctx.fillStyle = eyeColor;
    ctx.fill();

    // Pupil
    ctx.beginPath();
    ctx.arc(ex, 226, 4.4, 0, Math.PI * 2);
    ctx.fillStyle = '#09090b';
    ctx.fill();

    // Crisp studio catchlights
    ctx.beginPath();
    ctx.arc(ex - 3.2, 223, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 3.0, 229, 1.0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fill();
    ctx.restore();

    // Upper lash & eyelid crease
    ctx.strokeStyle = 'rgba(24,14,10,0.82)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(ex - 22, 225);
    ctx.quadraticCurveTo(ex, 212, ex + 22, 225);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(55,28,18,0.32)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ex - 19, 216);
    ctx.quadraticCurveTo(ex, 206, ex + 19, 216);
    ctx.stroke();
  }

  // Nose bridge highlight, philtrum & nostrils shadow
  ctx.fillStyle = 'rgba(255,245,235,0.16)';
  ctx.fillRect(251, 224, 10, 68);
  ctx.fillStyle = 'rgba(40,20,12,0.24)';
  ctx.beginPath();
  ctx.ellipse(245, 294, 6.2, 3.6, -0.15, 0, Math.PI * 2);
  ctx.ellipse(267, 294, 6.2, 3.6, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(45,20,14,0.12)';
  ctx.fillRect(253, 306, 6, 18);

  // Natural Sculpted Upper & Lower Lips
  ctx.fillStyle = 'rgba(138, 66, 60, 0.72)';
  ctx.beginPath();
  ctx.moveTo(226, 336);
  ctx.quadraticCurveTo(246, 326, 256, 331);
  ctx.quadraticCurveTo(266, 326, 286, 336);
  ctx.quadraticCurveTo(256, 353, 226, 336);
  ctx.fill();
  ctx.strokeStyle = 'rgba(65, 28, 24, 0.68)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(227, 336);
  ctx.quadraticCurveTo(256, 339, 285, 336);
  ctx.stroke();

  // Beard / Stubble
  if (beardStyle === 'stubble' || beardStyle === 'full') {
    const density = beardStyle === 'full' ? 3200 : 1400;
    const alpha = beardStyle === 'full' ? 0.56 : 0.25;
    ctx.fillStyle = hairColor;
    ctx.globalAlpha = alpha;
    for (let i = 0; i < density; i++) {
      const ang = Math.random() * Math.PI;
      const rx = 148 + Math.random() * 216;
      const ry = 305 + Math.sin(ang) * 95 + (Math.random() - 0.5) * 28;
      if (rx > 224 && rx < 288 && ry > 322 && ry < 354) continue;
      ctx.fillRect(rx, ry, 2, 2.5);
    }
    if (beardStyle === 'full') {
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.ellipse(256, 385, 86, 52, 0, 0, Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
