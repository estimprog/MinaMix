// Genera los PNG reales de MinaMix sin dependencias externas.
// Renderiza el icono en un búfer RGBA con supersampling y lo codifica como PNG
// usando únicamente node:zlib. Uso: node scripts/generate-icons.mjs

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DESIGN = 512;

const TILE = 84;
const GAP = 10;
const START = (DESIGN - (TILE * 3 + GAP * 2)) / 2;

const TILE_HEX = [
  '#f472b6',
  '#fbbf24',
  '#34d399',
  '#22d3ee',
  '#22d3ee',
  '#a78bfa',
  '#2dd4bf',
  '#e8b4a0',
  '#f472b6',
];
const DOT_COUNT = [1, 2, 0, 3, 0, 2, 3, 3, 1];
const DOT_PATTERNS = {
  1: [[0.5, 0.5]],
  2: [
    [0.35, 0.35],
    [0.65, 0.65],
  ],
  3: [
    [0.35, 0.35],
    [0.5, 0.5],
    [0.65, 0.65],
  ],
};

const BG_TOP = [8, 13, 28];
const BG_BOTTOM = [20, 27, 58];
const INK = [6, 16, 31, 255];

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function createSurface(size, superSample) {
  const w = size * superSample;
  const h = size * superSample;
  return {
    w,
    h,
    k: w / DESIGN,
    data: new Uint8ClampedArray(w * h * 4),
  };
}

function blend(surface, x, y, color) {
  if (x < 0 || y < 0 || x >= surface.w || y >= surface.h) return;
  const [r, g, b, a = 255] = color;
  const alpha = a / 255;
  if (alpha <= 0) return;
  const i = (y * surface.w + x) * 4;
  const d = surface.data;
  d[i] = Math.round(d[i] * (1 - alpha) + r * alpha);
  d[i + 1] = Math.round(d[i + 1] * (1 - alpha) + g * alpha);
  d[i + 2] = Math.round(d[i + 2] * (1 - alpha) + b * alpha);
  d[i + 3] = 255;
}

function fillShape(surface, bbox, test, color) {
  const k = surface.k;
  const x0 = Math.max(0, Math.floor(bbox.x0 * k));
  const y0 = Math.max(0, Math.floor(bbox.y0 * k));
  const x1 = Math.min(surface.w - 1, Math.ceil(bbox.x1 * k));
  const y1 = Math.min(surface.h - 1, Math.ceil(bbox.y1 * k));
  for (let py = y0; py <= y1; py++) {
    const dy = (py + 0.5) / k;
    for (let px = x0; px <= x1; px++) {
      const dx = (px + 0.5) / k;
      if (test(dx, dy)) blend(surface, px, py, color);
    }
  }
}

function roundedRect(surface, x, y, w, h, r, color) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const hw = w / 2;
  const hh = h / 2;
  const radius = Math.min(r, hw, hh);
  fillShape(
    surface,
    { x0: x, x1: x + w, y0: y, y1: y + h },
    (dx, dy) => {
      const qx = Math.abs(dx - cx) - (hw - radius);
      const qy = Math.abs(dy - cy) - (hh - radius);
      const dist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
      return dist <= 0;
    },
    color,
  );
}

function circle(surface, cx, cy, r, color) {
  fillShape(
    surface,
    { x0: cx - r, x1: cx + r, y0: cy - r, y1: cy + r },
    (dx, dy) => (dx - cx) ** 2 + (dy - cy) ** 2 <= r * r,
    color,
  );
}

function line(surface, x1, y1, x2, y2, width, color) {
  const r = width / 2;
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy || 1;
  fillShape(
    surface,
    {
      x0: Math.min(x1, x2) - r,
      x1: Math.max(x1, x2) + r,
      y0: Math.min(y1, y2) - r,
      y1: Math.max(y1, y2) + r,
    },
    (dx, dy) => {
      const t = Math.max(0, Math.min(1, ((dx - x1) * vx + (dy - y1) * vy) / len2));
      const px = x1 + t * vx;
      const py = y1 + t * vy;
      return (dx - px) ** 2 + (dy - py) ** 2 <= r * r;
    },
    color,
  );
}

function polygon(surface, points, color) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  fillShape(
    surface,
    { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) },
    (dx, dy) => {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (yi > dy !== yj > dy && dx < ((xj - xi) * (dy - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    },
    color,
  );
}

function radialGlow(surface, cx, cy, radius, rgb, strength) {
  const k = surface.k;
  const x0 = Math.max(0, Math.floor((cx - radius) * k));
  const x1 = Math.min(surface.w - 1, Math.ceil((cx + radius) * k));
  const y0 = Math.max(0, Math.floor((cy - radius) * k));
  const y1 = Math.min(surface.h - 1, Math.ceil((cy + radius) * k));
  for (let py = y0; py <= y1; py++) {
    const dy = (py + 0.5) / k;
    for (let px = x0; px <= x1; px++) {
      const dx = (px + 0.5) / k;
      const d = Math.hypot(dx - cx, dy - cy);
      if (d >= radius) continue;
      const falloff = (1 - d / radius) ** 2;
      blend(surface, px, py, [rgb[0], rgb[1], rgb[2], Math.round(255 * falloff * strength)]);
    }
  }
}

function paintBackground(surface) {
  for (let y = 0; y < surface.h; y++) {
    const t = y / (surface.h - 1);
    const r = Math.round(BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * t);
    const g = Math.round(BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * t);
    const b = Math.round(BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * t);
    for (let x = 0; x < surface.w; x++) {
      const i = (y * surface.w + x) * 4;
      surface.data[i] = r;
      surface.data[i + 1] = g;
      surface.data[i + 2] = b;
      surface.data[i + 3] = 255;
    }
  }
}

function drawIcon(surface) {
  paintBackground(surface);
  radialGlow(surface, 110, 70, 250, [34, 211, 238], 0.3);
  radialGlow(surface, 430, 450, 270, [244, 114, 182], 0.28);

  for (let i = 64; i < DESIGN; i += 64) {
    line(surface, i, 0, i, DESIGN, 1, [148, 163, 184, 10]);
    line(surface, 0, i, DESIGN, i, 1, [148, 163, 184, 10]);
  }

  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const index = row * 3 + col;
      const x = START + col * (TILE + GAP);
      const y = START + row * (TILE + GAP);
      const rgb = hexToRgb(TILE_HEX[index]);

      if (index === 4) {
        radialGlow(surface, x + TILE / 2, y + TILE / 2, 60, [165, 243, 252], 0.55);
        roundedRect(surface, x, y, TILE, TILE, 18, [165, 243, 252, 255]);
        roundedRect(surface, x + 2.5, y + 2.5, TILE - 5, TILE - 5, 15.5, [8, 145, 178, 255]);
        radialGlow(surface, x + 32, y + 30, 42, [103, 232, 249], 0.4);

        const cx = x + TILE / 2;
        const cy = y + TILE / 2;
        for (let a = 0; a < 8; a++) {
          const angle = (a * Math.PI) / 4;
          line(
            surface,
            cx + Math.cos(angle) * 11,
            cy + Math.sin(angle) * 11,
            cx + Math.cos(angle) * 23,
            cy + Math.sin(angle) * 23,
            4,
            INK,
          );
        }
        circle(surface, cx, cy, 15, INK);
        circle(surface, cx - 5, cy - 5, 4.5, [224, 242, 254, 140]);
        continue;
      }

      roundedRect(surface, x, y, TILE, TILE, 18, [...rgb, 230]);
      roundedRect(surface, x + 2.5, y + 2.5, TILE - 5, TILE - 5, 15.5, [16, 26, 51, 255]);
      roundedRect(surface, x + 8, y + 8, TILE - 16, TILE - 16, 12, [...rgb, 20]);

      if (index === 2) {
        line(surface, x + 32, y + 60, x + 32, y + 24, 4, [248, 250, 252, 255]);
        polygon(
          surface,
          [
            [x + 34, y + 26],
            [x + 56, y + 26],
            [x + 52, y + 33],
            [x + 56, y + 40],
            [x + 34, y + 40],
          ],
          [244, 114, 182, 255],
        );
        continue;
      }

      const count = DOT_COUNT[index];
      for (const [fx, fy] of DOT_PATTERNS[count] || []) {
        circle(surface, x + TILE * fx, y + TILE * fy, 4.5, [...rgb, 230]);
      }
    }
  }
}

function downsample(surface, size, superSample) {
  const out = new Uint8ClampedArray(size * size * 4);
  const samples = superSample * superSample;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < superSample; sy++) {
        for (let sx = 0; sx < superSample; sx++) {
          const i = ((y * superSample + sy) * surface.w + (x * superSample + sx)) * 4;
          r += surface.data[i];
          g += surface.data[i + 1];
          b += surface.data[i + 2];
          a += surface.data[i + 3];
        }
      }
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / samples);
      out[o + 1] = Math.round(g / samples);
      out[o + 2] = Math.round(b / samples);
      out[o + 3] = Math.round(a / samples);
    }
  }
  return out;
}

/* ---------------------------------------------------------------- PNG */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePNG(size, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filtro None
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function render(size) {
  const superSample = size >= 512 ? 2 : 3;
  const surface = createSurface(size, superSample);
  drawIcon(surface);
  const rgba = downsample(surface, size, superSample);
  return encodePNG(size, rgba);
}

const outputs = [
  ['icon-512.png', 512],
  ['icon-192.png', 192],
  ['apple-touch-icon.png', 180],
];

for (const [name, size] of outputs) {
  const png = render(size);
  fs.writeFileSync(path.join(ROOT, name), png);
  console.log(`✓ ${name} (${size}×${size}, ${(png.length / 1024).toFixed(1)} KB)`);
}
console.log('Iconos generados en', ROOT);
