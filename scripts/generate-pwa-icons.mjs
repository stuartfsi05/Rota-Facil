import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);

  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);

  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgbaBuffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgbaBuffer.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, width, height, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= height || a <= 0) return;
  const idx = (y * width + x) * 4;
  const alpha = Math.min(1, a / 255);
  const inv = 1 - alpha;
  buf[idx] = Math.round(r * alpha + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
  buf[idx + 3] = Math.min(255, Math.round(255 * (alpha + (buf[idx + 3] / 255) * inv)));
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderIcon(size, maskable) {
  const buf = Buffer.alloc(size * size * 4);
  const bgR = 5;
  const bgG = 150;
  const bgB = 105; // #059669 emerald-600
  const cornerRadius = maskable ? 0 : size * 0.22;

  // Fill rounded square background
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let inside = true;
      if (cornerRadius > 0) {
        const cx =
          x < cornerRadius
            ? cornerRadius
            : x >= size - cornerRadius
            ? size - 1 - cornerRadius
            : x;
        const cy =
          y < cornerRadius
            ? cornerRadius
            : y >= size - cornerRadius
            ? size - 1 - cornerRadius
            : y;
        const d = Math.hypot(x - cx, y - cy);
        if (d > cornerRadius + 0.5) {
          inside = false;
        }
      }
      const idx = (y * size + x) * 4;
      if (inside) {
        buf[idx] = bgR;
        buf[idx + 1] = bgG;
        buf[idx + 2] = bgB;
        buf[idx + 3] = 255;
      } else {
        buf[idx + 3] = 0;
      }
    }
  }

  const pad = maskable ? size * 0.16 : size * 0.08;
  const mapCoord = (norm) => pad + norm * (size - pad * 2);

  // Route path segments (start dot -> smooth S-bend -> destination pin base)
  const pts = [
    [mapCoord(0.24), mapCoord(0.74)],
    [mapCoord(0.24), mapCoord(0.56)],
    [mapCoord(0.72), mapCoord(0.56)],
    [mapCoord(0.72), mapCoord(0.42)],
  ];
  const strokeWidth = size * (maskable ? 0.065 : 0.075);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let minSeg = Infinity;
      for (let i = 0; i < pts.length - 1; i += 1) {
        const d = distToSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
        if (d < minSeg) minSeg = d;
      }
      if (minSeg <= strokeWidth * 0.5) {
        blendPixel(buf, size, size, x, y, 255, 255, 255, 255);
      } else if (minSeg <= strokeWidth * 0.5 + 1.2) {
        const aa = Math.max(0, 1 - (minSeg - strokeWidth * 0.5) / 1.2);
        blendPixel(buf, size, size, x, y, 255, 255, 255, Math.round(aa * 255));
      }
    }
  }

  // Start circle (bottom-left)
  const startX = mapCoord(0.24);
  const startY = mapCoord(0.74);
  const startR = size * (maskable ? 0.075 : 0.085);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x - startX, y - startY);
      if (d <= startR) {
        blendPixel(buf, size, size, x, y, 255, 255, 255, 255);
      }
    }
  }

  // Destination map pin (top-right)
  const pinX = mapCoord(0.72);
  const pinCy = mapCoord(0.26);
  const pinR = size * (maskable ? 0.13 : 0.145);
  const tipY = mapCoord(0.47);
  const innerR = pinR * 0.42;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dCircle = Math.hypot(x - pinX, y - pinCy);
      // Triangle cone below circle center down to tipY
      let inCone = false;
      if (y >= pinCy && y <= tipY) {
        const ratio = 1 - (y - pinCy) / (tipY - pinCy);
        if (Math.abs(x - pinX) <= pinR * 0.88 * ratio) {
          inCone = true;
        }
      }
      if (dCircle <= pinR || inCone) {
        if (dCircle <= innerR) {
          blendPixel(buf, size, size, x, y, bgR, bgG, bgB, 255);
        } else {
          blendPixel(buf, size, size, x, y, 255, 255, 255, 255);
        }
      }
    }
  }

  return encodePng(size, size, buf);
}

const publicDir = path.resolve(process.cwd(), "public");
fs.mkdirSync(publicDir, { recursive: true });

const targets = [
  { name: "icon-192x192.png", size: 192, maskable: false },
  { name: "icon-512x512.png", size: 512, maskable: false },
  { name: "icon-maskable-512x512.png", size: 512, maskable: true },
  { name: "apple-touch-icon.png", size: 180, maskable: false },
];

for (const t of targets) {
  const png = renderIcon(t.size, t.maskable);
  fs.writeFileSync(path.join(publicDir, t.name), png);
  console.log(`Generated ${t.name} (${png.length} bytes)`);
}
