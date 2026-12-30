import fs from 'fs';
import zlib from 'zlib';

// Pure-Node zero-dependency 1024x1024 WW1 Emblem PNG generator for the macOS .icns App Icon!
const W = 1024;
const H = 1024;
const rgba = Buffer.alloc(W * H * 4);

function blendPixel(x, y, r, g, b, a = 1) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const idx = (y * W + x) * 4;
  if (a >= 1) {
    rgba[idx] = r;
    rgba[idx + 1] = g;
    rgba[idx + 2] = b;
    rgba[idx + 3] = 255;
  } else {
    const inv = 1 - a;
    rgba[idx] = Math.round(r * a + rgba[idx] * inv);
    rgba[idx + 1] = Math.round(g * a + rgba[idx + 1] * inv);
    rgba[idx + 2] = Math.round(b * a + rgba[idx + 2] * inv);
    rgba[idx + 3] = 255;
  }
}

// Signed distance to rounded macOS squircle background + 5-pointed Allied Star
function pointInStar(px, py, cx, cy, outerR, innerR) {
  const dx = px - cx;
  const dy = py - cy;
  const dist = Math.hypot(dx, dy);
  if (dist > outerR) return false;
  if (dist < innerR * 0.85) return true;
  let ang = Math.atan2(dy, dx) + Math.PI / 2;
  if (ang < 0) ang += Math.PI * 2;
  const sector = (Math.PI * 2) / 5;
  const half = sector / 2;
  const local = ((ang % sector) + sector) % sector;
  const a = local <= half ? local : sector - local;
  const t = a / half;
  // Linear edge between outer vertex (0, outerR) and inner vertex (half, innerR)
  const x0 = 0;
  const y0 = outerR;
  const x1 = Math.sin(half) * innerR;
  const y1 = Math.cos(half) * innerR;
  const rayX = Math.sin(a);
  const rayY = Math.cos(a);
  // Intersection of ray with edge segment
  const denom = (x1 - x0) * rayY - (y1 - y0) * rayX;
  if (Math.abs(denom) < 1e-6) return dist <= outerR;
  const edgeR = ((x1 - x0) * -y0 - (y1 - y0) * -x0) / denom;
  return dist <= Math.abs(edgeR);
}

const cx = W / 2;
const cy = H / 2;

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const nx = (x - cx) / 450;
    const ny = (y - cy) / 450;
    // Soft macOS rounded icon mask
    const ax = Math.max(Math.abs(nx) - 0.72, 0);
    const ay = Math.max(Math.abs(ny) - 0.72, 0);
    const cornerD = Math.hypot(ax, ay);
    if (cornerD > 0.28) {
      rgba[(y * W + x) * 4 + 3] = 0;
      continue;
    }

    // Diagonal Day of Defeat–style Khaki Olive vs Deep Crimson split
    const diag = (x - cx) * 0.85 + (y - cy) * 0.52;
    const vig = Math.max(0.45, 1 - Math.hypot(nx, ny) * 0.42);
    let r, g, b;
    if (diag < 0) {
      r = Math.round(108 * vig);
      g = Math.round(100 * vig);
      b = Math.round(74 * vig);
    } else {
      r = Math.round(134 * vig);
      g = Math.round(36 * vig);
      b = Math.round(32 * vig);
    }

    // Subtle dark bevel border + antique brass inner frame
    if (cornerD > 0.245) {
      r = 28;
      g = 26;
      b = 22;
    } else if (cornerD > 0.225) {
      r = 212;
      g = 173;
      b = 78;
    }

    // Crisp white Allied Roundel Ring + Star in center
    const d = Math.hypot(x - cx, y - cy);
    if (d >= 248 && d <= 318) {
      r = 246;
      g = 242;
      b = 230;
    } else if (d >= 236 && d < 248) {
      r = 34;
      g = 31;
      b = 26;
    } else if (pointInStar(x, y, cx, cy, 226, 92)) {
      r = 248;
      g = 244;
      b = 232;
    }

    blendPixel(x, y, r, g, b, 1);
  }
}

// Encode valid PNG
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

function encodePNG(width, height, pixels) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    pixels.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function downsampleBox(src, srcW, targetSize) {
  const factor = srcW / targetSize;
  const out = Buffer.alloc(targetSize * targetSize * 4);
  for (let y = 0; y < targetSize; y++) {
    for (let x = 0; x < targetSize; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      const y0 = Math.floor(y * factor);
      const x0 = Math.floor(x * factor);
      for (let dy = 0; dy < factor; dy++) {
        for (let dx = 0; dx < factor; dx++) {
          const i = ((y0 + dy) * srcW + (x0 + dx)) * 4;
          r += src[i]; g += src[i + 1]; b += src[i + 2]; a += src[i + 3]; n++;
        }
      }
      const o = (y * targetSize + x) * 4;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
      out[o + 3] = Math.round(a / n);
    }
  }
  return out;
}

const outPath = process.argv[2] || 'release/AppIcon.icns';
fs.mkdirSync(outPath.split('/').slice(0, -1).join('/') || '.', { recursive: true });

if (outPath.endsWith('.icns')) {
  const entries = [
    ['ic10', encodePNG(1024, 1024, rgba)],
    ['ic09', encodePNG(512, 512, downsampleBox(rgba, 1024, 512))],
    ['ic08', encodePNG(256, 256, downsampleBox(rgba, 1024, 256))],
    ['ic07', encodePNG(128, 128, downsampleBox(rgba, 1024, 128))],
  ];
  const blocks = entries.map(([tag, data]) => {
    const hdr = Buffer.alloc(8);
    hdr.write(tag, 0, 4, 'ascii');
    hdr.writeUInt32BE(data.length + 8, 4);
    return Buffer.concat([hdr, data]);
  });
  const body = Buffer.concat(blocks);
  const top = Buffer.alloc(8);
  top.write('icns', 0, 4, 'ascii');
  top.writeUInt32BE(body.length + 8, 4);
  fs.writeFileSync(outPath, Buffer.concat([top, body]));
  console.log('Generated native multi-res macOS AppIcon.icns:', outPath);
} else {
  fs.writeFileSync(outPath, encodePNG(W, H, rgba));
  console.log('Generated 1024x1024 macOS app icon PNG:', outPath);
}
