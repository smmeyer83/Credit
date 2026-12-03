import { deflateSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bg = [0x12, 0x11, 0x0e, 255];
const fg = [0xf4, 0xf0, 0xe6, 255];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

function encodePNG(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIcon(size, radiusRatio, strokeRatio) {
  const scale = 4;
  const big = size * scale;
  const pix = new Uint8Array(big * big * 4);
  for (let i = 0; i < pix.length; i += 4) {
    pix[i] = bg[0];
    pix[i + 1] = bg[1];
    pix[i + 2] = bg[2];
    pix[i + 3] = 255;
  }
  const cx = (big - 1) / 2;
  const cy = (big - 1) / 2;
  const radius = big * radiusRatio;
  const half = (big * strokeRatio) / 2;
  const gap = (50 * Math.PI) / 180;
  const caps = [-gap, gap].map((angle) => ({
    x: cx + radius * Math.cos(angle),
    y: cy - radius * Math.sin(angle),
  }));
  const min = Math.max(0, Math.floor(cx - radius - half - 2));
  const max = Math.min(big - 1, Math.ceil(cx + radius + half + 2));
  for (let y = min; y <= max; y += 1) {
    for (let x = min; x <= max; x += 1) {
      const dx = x - cx;
      const dy = -(y - cy);
      const distance = Math.hypot(dx, dy);
      let on = false;
      if (Math.abs(distance - radius) <= half) {
        const angle = Math.atan2(dy, dx);
        if (!(angle > -gap && angle < gap)) on = true;
      }
      if (!on) {
        for (const cap of caps) {
          if (Math.hypot(x - cap.x, y - cap.y) <= half) {
            on = true;
            break;
          }
        }
      }
      if (!on) continue;
      const i = (y * big + x) * 4;
      pix[i] = fg[0];
      pix[i + 1] = fg[1];
      pix[i + 2] = fg[2];
      pix[i + 3] = 255;
    }
  }
  const out = Buffer.alloc(size * size * 4);
  const area = scale * scale;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const i = ((y * scale + sy) * big + (x * scale + sx)) * 4;
          r += pix[i];
          g += pix[i + 1];
          b += pix[i + 2];
          a += pix[i + 3];
        }
      }
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / area);
      out[o + 1] = Math.round(g / area);
      out[o + 2] = Math.round(b / area);
      out[o + 3] = Math.round(a / area);
    }
  }
  return encodePNG(size, size, out);
}

const icons = join(root, 'public', 'icons');
await mkdir(icons, { recursive: true });
const apple = renderIcon(180, 0.3, 0.07);
await writeFile(join(icons, 'icon-192.png'), renderIcon(192, 0.3, 0.07));
await writeFile(join(icons, 'icon-512.png'), renderIcon(512, 0.3, 0.068));
await writeFile(join(icons, 'icon-maskable-512.png'), renderIcon(512, 0.22, 0.05));
await writeFile(join(icons, 'apple-touch-icon.png'), apple);
await writeFile(join(root, 'public', 'apple-touch-icon.png'), apple);
console.log('Wrote icons under public/icons and public/apple-touch-icon.png');
