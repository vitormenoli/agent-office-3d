/**
 * Procedural CanvasTextures (no downloaded assets, no network).
 * Textures are cached module-level and created lazily in the browser.
 * Text textures draw immediately with fallback fonts and redraw once the page fonts
 * ('Space Grotesk Variable' / 'JetBrains Mono Variable', bundled via @fontsource) are ready.
 */
import * as THREE from 'three';
import { activeTheme, BRAND, PALETTE } from './materials.ts';
import type { ThemeId } from './themes.ts';
import { mulberry32 } from './util/random.ts';

export const SANS = '"Space Grotesk Variable", "Space Grotesk", ui-sans-serif, system-ui, sans-serif';
export const MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, Consolas, monospace';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const cache = new Map<string, THREE.CanvasTexture>();

let fontsPromise: Promise<void> | null = null;
/** Resolves when the bundled web fonts are usable in canvas (never rejects). */
export function fontsReady(): Promise<void> {
  if (fontsPromise) return fontsPromise;
  if (typeof document === 'undefined' || !document.fonts) {
    fontsPromise = Promise.resolve();
    return fontsPromise;
  }
  const loads = [
    document.fonts.load('700 64px "Space Grotesk Variable"'),
    document.fonts.load('500 64px "Space Grotesk Variable"'),
    document.fonts.load('500 32px "JetBrains Mono Variable"'),
    document.fonts.load('700 32px "JetBrains Mono Variable"'),
  ];
  fontsPromise = Promise.allSettled(loads)
    .then(() => document.fonts.ready)
    .then(
      () => undefined,
      () => undefined,
    );
  return fontsPromise;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Create (or reuse) a cached canvas texture (one per theme). `text` textures redraw after fonts load. */
export function canvasTexture(key: string, w: number, h: number, draw: Draw, opts: { text?: boolean; repeat?: [number, number]; anisotropy?: number; srgb?: boolean } = {}): THREE.CanvasTexture {
  const id = `${activeTheme()}:${key}`;
  const hit = cache.get(id);
  if (hit) return hit;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 4;
  if (opts.repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  if (opts.text) {
    void fontsReady().then(() => {
      ctx.clearRect(0, 0, w, h);
      draw(ctx, w, h);
      tex.needsUpdate = true;
    });
  }
  cache.set(id, tex);
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amount)));
  return `#${c.getHexString()}`;
}

/* --------------------------------- Floors --------------------------------- */

/** Warm wood planks. One tile = 1.92 m × 1.92 m (8 rows of 0.24 m planks). */
export function woodFloorTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'floor-wood',
    1024,
    1024,
    (ctx, w, h) => {
      const rng = mulberry32(7);
      const rows = 8;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = -rng() * 400;
        while (x < w) {
          const len = 380 + rng() * 420;
          const tone = shade(PALETTE.floorWood, (rng() - 0.5) * 0.09);
          ctx.fillStyle = tone;
          ctx.fillRect(x, r * rh, len, rh);
          // grain
          ctx.globalAlpha = 0.08;
          ctx.strokeStyle = PALETTE.walnutDark;
          ctx.lineWidth = 1.2;
          for (let g = 0; g < 7; g++) {
            const gy = r * rh + 8 + rng() * (rh - 16);
            ctx.beginPath();
            ctx.moveTo(x, gy);
            for (let gx = 0; gx <= len; gx += 40) ctx.lineTo(x + gx, gy + Math.sin((gx + g * 17) * 0.02) * 3);
            ctx.stroke();
          }
          // knot
          if (rng() < 0.25) {
            ctx.globalAlpha = 0.12;
            ctx.beginPath();
            ctx.ellipse(x + len * rng(), r * rh + rh / 2, 10, 5, 0, 0, Math.PI * 2);
            ctx.fillStyle = PALETTE.walnutDark;
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          // end gap
          ctx.fillStyle = 'rgba(60,38,22,0.45)';
          ctx.fillRect(x + len - 2, r * rh, 2, rh);
          x += len;
        }
        ctx.fillStyle = 'rgba(60,38,22,0.5)';
        ctx.fillRect(0, r * rh, w, 2);
      }
    },
    { repeat: [26 / 1.92, 18 / 1.92], anisotropy: 8 },
  );
}

/** Castle flagstones: irregular stone slabs in courses, texture = 2 m × 2 m. */
export function stoneFloorTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'floor-stone',
    1024,
    1024,
    (ctx, w, h) => {
      const rng = mulberry32(13);
      ctx.fillStyle = '#4a453f';
      ctx.fillRect(0, 0, w, h);
      const rows = 4;
      const rh = h / rows;
      const gap = 7;
      for (let r = 0; r < rows; r++) {
        let x = -rng() * 200;
        while (x < w) {
          const len = 190 + rng() * 210;
          const base = shade(PALETTE.stone, (rng() - 0.55) * 0.14);
          const draw = (ox: number) => {
            ctx.fillStyle = base;
            ctx.beginPath();
            roundRect(ctx, x + ox + gap / 2, r * rh + gap / 2, len - gap, rh - gap, 14);
            ctx.fill();
          };
          draw(0);
          if (x + len > w) draw(-w); // wrap horizontally so the texture tiles seamlessly
          x += len;
        }
      }
      // weathering: speckles, darker patches and a few cracks
      for (let i = 0; i < 26000; i++) {
        ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.045)';
        ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 2, 2 + rng() * 2);
      }
      for (let i = 0; i < 18; i++) {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 90);
        g.addColorStop(0, 'rgba(40,34,28,0.16)');
        g.addColorStop(1, 'rgba(40,34,28,0)');
        ctx.save();
        ctx.translate(rng() * w, rng() * h);
        ctx.fillStyle = g;
        ctx.fillRect(-90, -90, 180, 180);
        ctx.restore();
      }
      ctx.strokeStyle = 'rgba(30,26,22,0.35)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 10; i++) {
        let cx = rng() * w;
        let cy = rng() * h;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 5; s++) {
          cx += (rng() - 0.5) * 40;
          cy += (rng() - 0.5) * 40;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    },
    { repeat: [26 / 2, 18 / 2], anisotropy: 8 },
  );
}

/** Space station deck: metal plates with bolts and a few lit seams, texture = 2 m × 2 m. */
export function metalFloorTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'floor-metal',
    1024,
    1024,
    (ctx, w, h) => {
      const rng = mulberry32(17);
      const n = 2;
      const s = w / n;
      ctx.fillStyle = '#39435a';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const x = i * s;
          const y = j * s;
          ctx.fillStyle = shade(PALETTE.floorWood, (rng() - 0.5) * 0.08);
          roundRect(ctx, x + 6, y + 6, s - 12, s - 12, 22);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.lineWidth = 3;
          roundRect(ctx, x + 12, y + 12, s - 24, s - 24, 18);
          ctx.stroke();
          ctx.fillStyle = 'rgba(20,26,40,0.5)';
          for (const bx of [40, s - 40])
            for (const by of [40, s - 40]) {
              ctx.beginPath();
              ctx.arc(x + bx, y + by, 8, 0, Math.PI * 2);
              ctx.fill();
            }
          if ((i + j) % 2 === 0) {
            // anti-slip grip
            ctx.fillStyle = 'rgba(20,26,40,0.16)';
            for (let k = 0; k < 7; k++) ctx.fillRect(x + 110, y + 130 + k * 42, s - 220, 14);
          }
        }
      ctx.fillStyle = PALETTE.torch;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(0, s - 3, w, 6);
      ctx.globalAlpha = 1;
      for (let i = 0; i < 9000; i++) {
        ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(rng() * w, rng() * h, 2, 2);
      }
    },
    { repeat: [26 / 2, 18 / 2], anisotropy: 8 },
  );
}

const FLOORS: Record<ThemeId, () => THREE.CanvasTexture> = { office: woodFloorTexture, castle: stoneFloorTexture, space: metalFloorTexture };

/** Main floor of the active theme. */
export const mainFloorTexture = (): THREE.CanvasTexture => FLOORS[activeTheme()]();

const TILE_COLORS: Record<ThemeId, readonly [string, string, string]> = {
  office: ['#e9e3d7', '#d9d2c4', '#b9b0a0'],
  castle: ['#9a5a3c', '#7a4630', '#4a3a2e'],
  space: ['#d3dce8', '#b9c5d5', '#6d7b92'],
};
const CARPET_COLORS: Record<ThemeId, string> = { office: '#6d8571', castle: '#6a2424', space: '#34457a' };

/** Kitchen tiles: one tile 0.4 m, texture = 4×4 tiles (1.6 m). */
export function tileTexture(): THREE.CanvasTexture {
  const [light, dark, grout] = TILE_COLORS[activeTheme()];
  return canvasTexture(
    'floor-tile',
    512,
    512,
    (ctx, w, h) => {
      const n = 4;
      const s = w / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          ctx.fillStyle = (i + j) % 2 === 0 ? light : dark;
          ctx.fillRect(i * s, j * s, s, s);
        }
      ctx.strokeStyle = grout;
      ctx.lineWidth = 4;
      for (let i = 0; i <= n; i++) {
        ctx.beginPath();
        ctx.moveTo(i * s, 0);
        ctx.lineTo(i * s, h);
        ctx.moveTo(0, i * s);
        ctx.lineTo(w, i * s);
        ctx.stroke();
      }
    },
    { repeat: [7 / 1.6, 4.8 / 1.6] },
  );
}

/** Meeting room carpet (soft sage noise). */
export function carpetTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'floor-carpet',
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = CARPET_COLORS[activeTheme()];
      ctx.fillRect(0, 0, w, h);
      const rng = mulberry32(3);
      for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
        ctx.fillRect(rng() * w, rng() * h, 2, 2);
      }
    },
    { repeat: [7, 5.6] },
  );
}

/** Workspace rug under a desk cluster: muted teal low pile, cream pinstripe border. */
export function workspaceRugTexture(): THREE.CanvasTexture {
  return canvasTexture('rug-workspace', 768, 512, (ctx, w, h) => {
    ctx.fillStyle = PALETTE.tealDark;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = PALETTE.teal;
    ctx.fillRect(26, 26, w - 52, h - 52);
    ctx.strokeStyle = PALETTE.cream;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 5;
    ctx.strokeRect(44, 44, w - 88, h - 88);
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = '#ffffff';
    for (let y = 60; y < h - 60; y += 22) ctx.fillRect(60, y, w - 120, 6);
    ctx.globalAlpha = 1;
    const rng = mulberry32(21);
    for (let i = 0; i < 7000; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(rng() * w, rng() * h, 2, 2);
    }
  });
}

/** Lounge rug: cream field, sage border, terracotta & mustard diamonds. */
export function loungeRugTexture(): THREE.CanvasTexture {
  return canvasTexture('rug-lounge', 1024, 812, (ctx, w, h) => {
    ctx.fillStyle = PALETTE.cream;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = PALETTE.sageDark;
    ctx.lineWidth = 34;
    ctx.strokeRect(30, 30, w - 60, h - 60);
    ctx.strokeStyle = PALETTE.mustard;
    ctx.lineWidth = 8;
    ctx.strokeRect(70, 70, w - 140, h - 140);
    const cols = 5;
    const rows = 3;
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        const cx = 150 + (i * (w - 300)) / (cols - 1);
        const cy = 190 + (j * (h - 380)) / (rows - 1);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = (i + j) % 2 === 0 ? PALETTE.terracotta : PALETTE.teal;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(-36, -36, 72, 72);
        ctx.fillStyle = PALETTE.cream;
        ctx.fillRect(-14, -14, 28, 28);
        ctx.restore();
      }
    ctx.globalAlpha = 1;
    const rng = mulberry32(11);
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.05)';
      ctx.fillRect(rng() * w, rng() * h, 2, 2);
    }
  });
}

export function doorMatTexture(): THREE.CanvasTexture {
  return canvasTexture('rug-door', 256, 384, (ctx, w, h) => {
    ctx.fillStyle = '#3b3530';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#4a433c';
    for (let y = 14; y < h; y += 16) ctx.fillRect(14, y, w - 28, 7);
    ctx.strokeStyle = PALETTE.torch;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.globalAlpha = 1;
  });
}

/* ------------------------------ Soft sprites ------------------------------ */

export function blobShadowTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'blob-shadow',
    128,
    128,
    (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,0.85)');
      g.addColorStop(0.45, 'rgba(0,0,0,0.45)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
    { srgb: false },
  );
}

export function softDotTexture(): THREE.CanvasTexture {
  return canvasTexture('soft-dot', 64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Ring gradient for selection / status rings on the floor. */
export function ringTexture(): THREE.CanvasTexture {
  return canvasTexture('ring', 256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.25)');
    g.addColorStop(0.78, 'rgba(255,255,255,1)');
    g.addColorStop(0.86, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Daylight over a distant skyline. */
const officeSky: Draw = (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#9fcdf2');
  g.addColorStop(0.55, '#d9ecf7');
  g.addColorStop(1, '#fff1dc');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rng = mulberry32(5);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 6; i++) {
    const cx = rng() * w;
    const cy = 40 + rng() * 120;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.ellipse(cx + k * 22 - 30, cy + Math.sin(k) * 6, 34, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // distant skyline
  let x = 0;
  while (x < w) {
    const bw = 24 + rng() * 46;
    const bh = 40 + rng() * 110;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(150,175,195,0.55)' : 'rgba(170,192,208,0.5)';
    ctx.fillRect(x, h - bh, bw, bh);
    x += bw + 2;
  }
  // trees
  ctx.fillStyle = 'rgba(110,150,110,0.75)';
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    ctx.arc(rng() * w, h - 8 + rng() * 10, 18 + rng() * 22, 0, Math.PI * 2);
    ctx.fill();
  }
};

/** Dusk over the kingdom, with a distant keep. */
const castleSky: Draw = (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  // dusk over the kingdom: deep blue above, ember-orange at the horizon
  g.addColorStop(0, '#2c3a66');
  g.addColorStop(0.5, '#8a6a8c');
  g.addColorStop(0.8, '#e59a5c');
  g.addColorStop(1, '#f6c27a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rng = mulberry32(5);
  // a few stars
  ctx.fillStyle = 'rgba(255,248,220,0.8)';
  for (let i = 0; i < 40; i++) ctx.fillRect(rng() * w, rng() * h * 0.4, 1.5, 1.5);
  // wispy clouds
  ctx.fillStyle = 'rgba(255,214,170,0.35)';
  for (let i = 0; i < 5; i++) {
    const cx = rng() * w;
    const cy = 80 + rng() * 120;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70 + rng() * 50, 7 + rng() * 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // rolling hills
  const hill = (base: number, amp: number, color: string, seed: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h - base - Math.sin(x * 0.012 + seed) * amp - Math.sin(x * 0.031 + seed * 2) * amp * 0.4);
    ctx.lineTo(w, h);
    ctx.fill();
  };
  hill(95, 22, 'rgba(70,62,92,0.85)', 1);
  // a distant keep on the far hill
  ctx.fillStyle = 'rgba(52,46,72,0.95)';
  const kx = w * 0.68;
  ctx.fillRect(kx, h - 190, 46, 90);
  ctx.fillRect(kx - 30, h - 150, 26, 50);
  ctx.fillRect(kx + 50, h - 160, 24, 60);
  for (let i = 0; i < 4; i++) ctx.fillRect(kx + i * 13, h - 200, 8, 10);
  ctx.beginPath();
  ctx.moveTo(kx - 32, h - 150);
  ctx.lineTo(kx - 17, h - 178);
  ctx.lineTo(kx - 2, h - 150);
  ctx.fill();
  hill(55, 16, 'rgba(44,58,44,0.95)', 4);
  // forest
  ctx.fillStyle = 'rgba(30,44,32,1)';
  for (let i = 0; i < 40; i++) {
    const tx = rng() * w;
    const th = 22 + rng() * 26;
    ctx.beginPath();
    ctx.moveTo(tx - 9, h - 20);
    ctx.lineTo(tx, h - 20 - th);
    ctx.lineTo(tx + 9, h - 20);
    ctx.fill();
  }
  ctx.fillRect(0, h - 22, w, 22);
};

/** Deep space: stars, a nebula and a ringed planet. */
/** Planets of the space theme, already lit from the upper left (they are drawn unlit). */
export function planetTexture(kind: 'gas' | 'moon'): THREE.CanvasTexture {
  return canvasTexture(`planet-${kind}`, 512, 256, (ctx, w, h) => {
    const rng = mulberry32(kind === 'gas' ? 5 : 9);
    if (kind === 'gas') {
      const bands = ['#7c3f34', '#c9744c', '#e6a56c', '#d98a55', '#f0c48c', '#b9623f', '#e2965e', '#8f4a39'];
      const bh = h / bands.length;
      bands.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(0, i * bh);
        // whole waves, so the seam at the back matches
        for (let x = 0; x <= w; x += 16) ctx.lineTo(x, i * bh + Math.sin((x / w) * Math.PI * 2 * (2 + (i % 3))) * 4);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.fill();
      });
    } else {
      ctx.fillStyle = '#aeb6c8';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 46; i++) {
        ctx.fillStyle = rng() < 0.6 ? 'rgba(70,78,104,0.35)' : 'rgba(235,240,255,0.25)';
        ctx.beginPath();
        ctx.arc(rng() * w, h * (0.12 + rng() * 0.76), 4 + rng() * 17, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const shadow = ctx.createLinearGradient(0, 0, 0, h);
    shadow.addColorStop(0, 'rgba(255,255,255,0.18)');
    shadow.addColorStop(0.45, 'rgba(10,8,30,0.05)');
    shadow.addColorStop(1, 'rgba(6,6,24,0.88)');
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, w, h);
  });
}

const spaceSky: Draw = (ctx, w, h) => {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#070a1c');
  g.addColorStop(0.55, '#141a42');
  g.addColorStop(1, '#2a1c4e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const rng = mulberry32(9);
  for (let i = 0; i < 4; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 90 + rng() * 80;
    const n = ctx.createRadialGradient(x, y, 0, x, y, r);
    n.addColorStop(0, i % 2 ? 'rgba(120,80,220,0.35)' : 'rgba(60,150,230,0.3)');
    n.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = n;
    ctx.fillRect(0, 0, w, h);
  }
  for (let i = 0; i < 220; i++) {
    const s = rng() < 0.12 ? 2.6 : 1.3;
    ctx.fillStyle = `rgba(255,255,255,${(0.4 + rng() * 0.6).toFixed(2)})`;
    ctx.fillRect(rng() * w, rng() * h, s, s);
  }
  const px = w * 0.62;
  const py = h * 0.46;
  const p = ctx.createRadialGradient(px - 24, py - 24, 6, px, py, 66);
  p.addColorStop(0, '#ffd9a8');
  p.addColorStop(0.6, '#e08a5c');
  p.addColorStop(1, '#6a2f4e');
  ctx.fillStyle = p;
  ctx.beginPath();
  ctx.arc(px, py, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,225,190,0.7)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.ellipse(px, py, 108, 24, -0.35, 0.18, Math.PI - 0.18);
  ctx.stroke();
};

const SKIES: Record<ThemeId, Draw> = { office: officeSky, castle: castleSky, space: spaceSky };

/** Daylight seen through the windows: sky gradient, soft clouds, distant skyline. */
export function skyTexture(): THREE.CanvasTexture {
  return canvasTexture('sky', 512, 384, SKIES[activeTheme()]);
}

/** Sky around the building in first person: gradient with the horizon at mid-height, and clouds. */
export function skyDomeTexture(): THREE.CanvasTexture {
  return canvasTexture('skyDome', 1024, 512, (ctx, w, h) => {
    const castle = activeTheme() === 'castle';
    const g = ctx.createLinearGradient(0, 0, 0, h);
    const stops: [number, string][] = castle
      ? [[0, '#33406f'], [0.3, '#7d79a4'], [0.44, '#e6a27c'], [0.5, '#f7c98b'], [0.52, '#7f8f6a'], [1, '#4d5c3f']]
      : [[0, '#5f9fd6'], [0.32, '#a3cdea'], [0.48, '#e4f0f3'], [0.52, '#a9bba6'], [1, '#71866a']];
    for (const [at, color] of stops) g.addColorStop(at, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const rng = mulberry32(castle ? 21 : 9);
    ctx.fillStyle = castle ? 'rgba(255,214,186,0.16)' : 'rgba(255,255,255,0.3)';
    for (let i = 0; i < 26; i++) {
      const x = rng() * w;
      const y = h * (0.16 + rng() * 0.27);
      const r = 14 + rng() * 26;
      // drawn twice so the seam at the back of the dome does not cut a cloud
      for (const ox of [0, x > w / 2 ? -w : w])
        for (let k = 0; k < 5; k++) {
          ctx.beginPath();
          ctx.ellipse(x + ox + (k - 2) * r * 0.7, y + (k % 2) * r * 0.16, r, r * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();
        }
    }
    // hills on the horizon
    ctx.fillStyle = castle ? '#5b5f66' : '#8ba594';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.52);
    for (let x = 0; x <= w; x += 8) ctx.lineTo(x, h * (0.485 - 0.018 * Math.sin((x / w) * Math.PI * 10) - 0.012 * Math.sin((x / w) * Math.PI * 26)));
    ctx.lineTo(w, h * 0.52);
    ctx.fill();
  });
}

/* --------------------------------- Badges --------------------------------- */

export type BadgeKind = 'waiting' | 'error' | 'unknown' | 'done' | 'toolError';

const BADGE_STYLE: Record<BadgeKind, { bg: string; fg: string }> = {
  waiting: { bg: '#ffc84a', fg: '#3a2a00' },
  error: { bg: '#ff5f5f', fg: '#ffffff' },
  unknown: { bg: '#b39dff', fg: '#1f1440' },
  done: { bg: '#77dd77', fg: '#0d2a0d' },
  toolError: { bg: '#ff7a59', fg: '#ffffff' },
};

/** Round status badge (sprite) with a symbol. */
export function badgeTexture(kind: BadgeKind): THREE.CanvasTexture {
  return canvasTexture(
    `badge-${kind}`,
    160,
    160,
    (ctx, w, h) => {
      const { bg, fg } = BADGE_STYLE[kind];
      const cx = w / 2;
      const cy = h / 2;
      ctx.clearRect(0, 0, w, h);
      // glow
      const g = ctx.createRadialGradient(cx, cy, 40, cx, cy, 80);
      g.addColorStop(0, bg);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 56, 0, Math.PI * 2);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.strokeStyle = fg;
      if (kind === 'done') {
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 26, cy + 2);
        ctx.lineTo(cx - 6, cy + 22);
        ctx.lineTo(cx + 28, cy - 20);
        ctx.stroke();
      } else if (kind === 'waiting') {
        // hourglass
        ctx.lineWidth = 7;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 22, cy - 30);
        ctx.lineTo(cx + 22, cy - 30);
        ctx.lineTo(cx + 3, cy);
        ctx.lineTo(cx + 22, cy + 30);
        ctx.lineTo(cx - 22, cy + 30);
        ctx.lineTo(cx - 3, cy);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx - 13, cy + 24);
        ctx.lineTo(cx + 13, cy + 24);
        ctx.lineTo(cx, cy + 10);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx - 12, cy - 22);
        ctx.lineTo(cx + 12, cy - 22);
        ctx.lineTo(cx, cy - 10);
        ctx.closePath();
        ctx.fill();
      } else {
        const sym = kind === 'unknown' ? '?' : '!';
        ctx.font = `700 78px ${SANS}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sym, cx, cy + 4);
      }
    },
    { text: true },
  );
}

/** Small white code glyph (tinted by sprite color) for typing particles. */
export function glyphTexture(glyph: string): THREE.CanvasTexture {
  return canvasTexture(
    `glyph-${glyph}`,
    128,
    64,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.font = `700 40px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(glyph, w / 2, h / 2 + 2);
    },
    { text: true },
  );
}

/* ------------------------------- Wall decor ------------------------------- */

/** "Agent Office 3D" logo panel: brand green on a dark panel. */
export function logoTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'logo',
    1280,
    392,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      roundRect(ctx, 6, 6, w - 12, h - 12, 46);
      ctx.fillStyle = '#111311';
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(119,221,119,0.35)';
      ctx.stroke();
      // prompt glyph
      ctx.textBaseline = 'middle';
      ctx.font = `700 128px ${MONO}`;
      ctx.fillStyle = BRAND;
      ctx.fillText('>', 70, h / 2 - 34);
      ctx.font = `700 120px ${SANS}`;
      ctx.fillStyle = BRAND;
      ctx.fillText('Agent Office', 180, h / 2 - 34);
      const tw = ctx.measureText('Agent Office').width;
      ctx.fillStyle = '#e7eae7';
      ctx.fillText(' 3D', 180 + tw, h / 2 - 34);
      ctx.font = `500 40px ${MONO}`;
      ctx.fillStyle = '#9aa29a';
      ctx.fillText('your ai agents · your virtual office', 184, h / 2 + 82);
      // blinking-cursor block (static)
      ctx.fillStyle = BRAND;
      ctx.fillRect(w - 140, h / 2 + 64, 42, 40);
    },
    { text: true },
  );
}

export function posterTexture(variant: number): THREE.CanvasTexture {
  return canvasTexture(
    `poster-${variant}`,
    512,
    704,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      switch (variant % 4) {
        case 0: {
          ctx.fillStyle = '#1c1f1c';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = BRAND;
          ctx.beginPath();
          ctx.moveTo(w / 2, 120);
          ctx.lineTo(w / 2 + 80, 330);
          ctx.lineTo(w / 2 - 80, 330);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = PALETTE.mustard;
          ctx.beginPath();
          ctx.moveTo(w / 2 - 40, 340);
          ctx.lineTo(w / 2 + 40, 340);
          ctx.lineTo(w / 2, 420);
          ctx.closePath();
          ctx.fill();
          ctx.font = `700 92px ${SANS}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#e7eae7';
          ctx.fillText('SHIP IT', w / 2, 560);
          ctx.font = `500 26px ${MONO}`;
          ctx.fillStyle = '#9aa29a';
          ctx.fillText('git push --tags', w / 2, 620);
          break;
        }
        case 1: {
          ctx.fillStyle = PALETTE.cream;
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = PALETTE.terracotta;
          ctx.beginPath();
          ctx.arc(190, 240, 130, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = PALETTE.teal;
          ctx.fillRect(250, 300, 200, 200);
          ctx.fillStyle = PALETTE.mustard;
          ctx.beginPath();
          ctx.moveTo(80, 620);
          ctx.lineTo(280, 420);
          ctx.lineTo(380, 620);
          ctx.closePath();
          ctx.fill();
          ctx.font = `700 34px ${SANS}`;
          ctx.fillStyle = PALETTE.graphite;
          ctx.fillText('form · function', 60, 675);
          break;
        }
        case 2: {
          ctx.fillStyle = '#26302a';
          ctx.fillRect(0, 0, w, h);
          ctx.font = `700 54px ${MONO}`;
          ctx.fillStyle = BRAND;
          ctx.fillText('{', 56, 180);
          ctx.fillStyle = '#e7eae7';
          ctx.fillText('  hello,', 56, 260);
          ctx.fillText('  world', 56, 340);
          ctx.fillStyle = BRAND;
          ctx.fillText('}', 56, 420);
          ctx.font = `500 24px ${MONO}`;
          ctx.fillStyle = '#9aa29a';
          ctx.fillText('// it compiles', 56, 560);
          ctx.fillText('// on my machine', 56, 600);
          break;
        }
        default: {
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, '#f6d8b8');
          g.addColorStop(1, '#e9a98b');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#fff3d6';
          ctx.beginPath();
          ctx.arc(w / 2, 280, 80, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = PALETTE.sageDark;
          ctx.beginPath();
          ctx.moveTo(0, 520);
          ctx.lineTo(160, 340);
          ctx.lineTo(300, 500);
          ctx.lineTo(400, 390);
          ctx.lineTo(w, 520);
          ctx.lineTo(w, h);
          ctx.lineTo(0, h);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = PALETTE.tealDark;
          ctx.fillRect(0, 590, w, h - 590);
          ctx.font = `700 30px ${SANS}`;
          ctx.fillStyle = PALETTE.cream;
          ctx.textAlign = 'center';
          ctx.fillText('touch grass', w / 2, 660);
        }
      }
      // frame inner border
      ctx.lineWidth = 14;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.strokeRect(7, 7, w - 14, h - 14);
    },
    { text: true },
  );
}

export function clockFaceTexture(): THREE.CanvasTexture {
  return canvasTexture('clock-face', 256, 256, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.cream;
    ctx.fill();
    ctx.strokeStyle = PALETTE.graphite;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r0 = i % 3 === 0 ? 88 : 98;
      ctx.lineWidth = i % 3 === 0 ? 8 : 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0);
      ctx.lineTo(cx + Math.sin(a) * 112, cy - Math.cos(a) * 112);
      ctx.stroke();
    }
  });
}

/** Meeting room TV: a tiny dashboard (bars + line in brand colors). */
export function tvTexture(): THREE.CanvasTexture {
  return canvasTexture(
    'tv',
    512,
    292,
    (ctx, w, h) => {
      ctx.fillStyle = '#0f1210';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1c201d';
      ctx.fillRect(0, 0, w, 40);
      ctx.font = `600 20px ${SANS}`;
      ctx.fillStyle = '#e7eae7';
      ctx.fillText('Sprint board', 18, 27);
      ctx.fillStyle = BRAND;
      ctx.beginPath();
      ctx.arc(w - 24, 20, 7, 0, Math.PI * 2);
      ctx.fill();
      const colors = ['#77DD77', '#7FB8FF', '#FFB36B', '#E58CFF', '#6EE7D8', '#FFE07A'];
      const vals = [0.55, 0.8, 0.4, 0.68, 0.9, 0.6];
      vals.forEach((v, i) => {
        const bh = v * 150;
        ctx.fillStyle = colors[i];
        ctx.fillRect(30 + i * 42, 250 - bh, 28, bh);
      });
      ctx.strokeStyle = BRAND;
      ctx.lineWidth = 4;
      ctx.beginPath();
      const pts = [0.3, 0.42, 0.38, 0.6, 0.55, 0.72, 0.85];
      pts.forEach((v, i) => {
        const x = 300 + i * 32;
        const y = 250 - v * 160;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.fillStyle = '#9aa29a';
      ctx.font = `500 14px ${MONO}`;
      ctx.fillText('velocity ↑ 12%', 300, 272);
    },
    { text: true },
  );
}
