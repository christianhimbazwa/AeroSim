import * as THREE from 'three';

/**
 * Génère une texture procédurale de la Terre (océans, continents, calottes glaciaires, nuages).
 */
export function createEarthTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const oceanGrad = ctx.createLinearGradient(0, 0, 0, h);
  oceanGrad.addColorStop(0, '#dbeafe');
  oceanGrad.addColorStop(0.08, '#0c4a6e');
  oceanGrad.addColorStop(0.5, '#075985');
  oceanGrad.addColorStop(0.92, '#0c4a6e');
  oceanGrad.addColorStop(1, '#dbeafe');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, w, h);

  let seed = 8821;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 42; i++) {
    const cx = rand() * w;
    const cy = 65 + rand() * (h - 130);
    const rx = 28 + rand() * 85;
    const ry = 18 + rand() * 52;
    const rot = rand() * Math.PI;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    const latFactor = Math.abs(cy / h - 0.5) * 2;
    ctx.fillStyle = latFactor > 0.62 ? '#647461' : i % 3 === 0 ? '#a18655' : '#3d6b44';
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (let i = 0; i < 110; i++) {
    const cx = rand() * w;
    const cy = 20 + rand() * (h - 40);
    const rx = 30 + rand() * 110;
    const ry = 4 + rand() * 14;
    ctx.fillStyle = `rgba(248, 250, 252, ${0.14 + rand() * 0.28})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, (rand() - 0.5) * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Génère une texture procédurale de la Lune (mers basaltiques sombres et cratères).
 */
export function createMoonTexture(anisotropy: number): THREE.CanvasTexture {
  return createCrateredTexture('#9ca3af', 'rgba(75, 85, 99, 0.38)', 3197, anisotropy);
}

function createCrateredTexture(
  baseHex: string,
  patchRgba: string,
  seedInit: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  let seed = seedInit;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = patchRgba;
    ctx.beginPath();
    ctx.ellipse(
      rand() * w,
      30 + rand() * (h - 60),
      20 + rand() * 52,
      14 + rand() * 34,
      rand() * Math.PI,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  for (let i = 0; i < 150; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 2 + rand() * 10;
    ctx.fillStyle = 'rgba(20, 24, 34, 0.22)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

function createBandedTexture(
  colors: string[],
  spotColor: string | null,
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bandH = h / colors.length;
  for (let i = 0; i < colors.length; i++) {
    ctx.fillStyle = colors[i];
    ctx.fillRect(0, i * bandH, w, bandH + 2);
  }

  // Turbulence douce entre les bandes
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(255, 255, 255, ${0.05 + (i % 5) * 0.025})`;
    ctx.beginPath();
    ctx.ellipse(
      (i * 73) % w,
      ((i * 41) % (h - 20)) + 10,
      30 + (i % 40),
      3 + (i % 6),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  if (spotColor) {
    ctx.fillStyle = spotColor;
    ctx.beginPath();
    ctx.ellipse(w * 0.62, h * 0.64, 24, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Retourne une texture procédurale adaptée pour n'importe quelle planète du système solaire.
 */
export function createPlanetTexture(bodyId: string, anisotropy: number): THREE.CanvasTexture {
  switch (bodyId) {
    case 'earth':
      return createEarthTexture(anisotropy);
    case 'moon':
      return createMoonTexture(anisotropy);
    case 'mercury':
      return createCrateredTexture('#8b8f96', 'rgba(90, 94, 102, 0.35)', 1409, anisotropy);
    case 'venus':
      return createBandedTexture(
        ['#eab308', '#facc15', '#fde047', '#f59e0b', '#fbbf24', '#ca8a04'],
        null,
        anisotropy,
      );
    case 'mars':
      return createCrateredTexture('#c2542d', 'rgba(124, 45, 18, 0.42)', 5501, anisotropy);
    case 'jupiter':
      return createBandedTexture(
        ['#d6b38d', '#b47746', '#e7d4ba', '#9c5a33', '#d9a473', '#c88f5d', '#e5ccb0'],
        '#b91c1c',
        anisotropy,
      );
    case 'saturn':
      return createBandedTexture(
        ['#e5d3a3', '#d4bc84', '#f3e5bd', '#c2a66c', '#e6d39f'],
        null,
        anisotropy,
      );
    case 'uranus':
      return createBandedTexture(['#67e8f9', '#22d3ee', '#a5f3fc', '#22d3ee'], null, anisotropy);
    case 'neptune':
      return createBandedTexture(['#2563eb', '#1d4ed8', '#3b82f6', '#1e40af'], '#1e3a8a', anisotropy);
    case 'sun':
      return createBandedTexture(
        ['#fef08a', '#facc15', '#f59e0b', '#fbbf24', '#fef08a'],
        '#fffbeb',
        anisotropy,
      );
    default:
      return createMoonTexture(anisotropy);
  }
}

export function createSaturnRingsTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, 'rgba(212, 188, 132, 0.0)');
  grad.addColorStop(0.18, 'rgba(212, 188, 132, 0.55)');
  grad.addColorStop(0.45, 'rgba(243, 229, 189, 0.85)');
  grad.addColorStop(0.55, 'rgba(120, 100, 70, 0.12)'); // Division de Cassini
  grad.addColorStop(0.78, 'rgba(229, 211, 163, 0.72)');
  grad.addColorStop(1.0, 'rgba(212, 188, 132, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}
