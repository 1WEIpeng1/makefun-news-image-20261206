// make.fun news-image entry — competition news-image-20261206:
// "Sum up 6 December's world news in one image".
//
// This program paints one 1024x1024 newspaper front page, fully offline,
// from the code in this file plus the font atlas shipped beside it
// (atlas.bin: glyph bitmaps rendered at build time from system DejaVu
// fonts). It writes the picture to $MAKEFUN_OUTPUT_DIR/entry.png (or
// /output/entry.png when that variable is unset). No network, no secrets,
// no clock, no randomness: two runs write identical bytes. The picture
// is one PNG of at most 1 MiB and 1024x1024 pixels.
//
// Sunday 6 December 2026, six stories as reported that day:
//   1. The US is investigating whether friendly fire brought down the
//      F-16 that crashed over the Strait of Hormuz on Friday; Iran
//      says another American jet fired the missile, and its
//      Revolutionary Guards say they have seized the Corsair drone
//      boat sent to rescue the pilot (CNN / TRT World / Dawn, 6 Dec
//      2026).
//   2. Iran said five oil tankers caught fire and exploded east of the
//      Strait of Hormuz while transferring crude oil between vessels
//      (6 Dec 2026).
//   3. A truck caught fire in the Jikeng Tunnel in Fujian, trapping a
//      bus behind it; 26 people died and 10 were hurt (CCTV / CGTN /
//      Dawn, 6 Dec 2026).
//   4. MI6 chief Blaise Metreweli said more than 600,000 Russian
//      troops have been killed in Ukraine, with 1.6 million
//      casualties in all (Doha Forum, reported 6 Dec 2026).
//   5. The IAEA said the Zaporizhzhia nuclear plant was reconnected
//      to the grid after a damaged power line was repaired (6 Dec
//      2026).
//   6. Australia faced a severe heatwave, with temperatures above 40C
//      forecast inland and a serious bushfire warning in force
//      (6 Dec 2026).

import { inflateSync, deflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const W = 1024;
const H = 1024;

// ------------------------------------------------------------ font atlas --

// atlas.bin holds a zlib stream. Layout, all little-endian:
//   u32 magic 0x464E5431, u32 font count, then per font one u8 name
//   length plus the name bytes; then u32 glyph count, then per glyph:
//   u32 codepoint, u16 font index, u16 pixel size, i16 x offset,
//   i16 y offset, u16 advance, u16 width, u16 height, u32 data length,
//   then the raw grey bitmap bytes. The y offset runs from the top of
//   the bitmap down to the baseline.
type Glyph = { xoff: number; yoff: number; adv: number; w: number; h: number; bits: Buffer };
const FONT_SERIF = 0;
const FONT_SANS = 1;
const FONT_SANSB = 2;

function loadAtlas(): Map<string, Glyph> {
  const raw = inflateSync(readFileSync(new URL('./atlas.bin', import.meta.url)));
  let at = 0;
  const u32 = (): number => { const v = raw.readUInt32LE(at); at += 4; return v; };
  const u16 = (): number => { const v = raw.readUInt16LE(at); at += 2; return v; };
  const i16 = (): number => { const v = raw.readInt16LE(at); at += 2; return v; };
  if (u32() !== 0x464e5431) throw new Error('atlas: bad magic');
  const nFonts = u32();
  for (let f = 0; f < nFonts; f++) { const n = raw[at]; at += 1 + n; }
  const nGlyphs = u32();
  const table = new Map<string, Glyph>();
  for (let i = 0; i < nGlyphs; i++) {
    const cp = u32();
    const fi = u16();
    const px = u16();
    const xoff = i16();
    const yoff = i16();
    const adv = u16();
    const w = u16();
    const h = u16();
    const len = u32();
    const bits = Buffer.from(raw.subarray(at, at + len));
    at += len;
    table.set(fi + ':' + px + ':' + cp, { xoff, yoff, adv, w, h, bits });
  }
  return table;
}

const ATLAS = loadAtlas();

function glyphFor(font: number, size: number, ch: string): Glyph {
  const cp = ch.codePointAt(0) as number;
  const g = ATLAS.get(font + ':' + size + ':' + cp);
  if (!g) throw new Error('atlas: missing glyph U+' + cp.toString(16) + ' font ' + font + ' size ' + size);
  return g;
}

// ------------------------------------------------------------ the canvas --

type RGB = [number, number, number];
const PAPER: RGB = [247, 242, 228];
const INK: RGB = [26, 24, 20];
const RED: RGB = [168, 40, 28];
const MUTED: RGB = [108, 102, 90];
const SKY_TOP: RGB = [150, 184, 206];
const SKY_BOT: RGB = [208, 224, 228];
const SEA: RGB = [36, 88, 100];
const SEA_DARK: RGB = [24, 62, 74];

const buf = Buffer.alloc(W * H * 3);

function put(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}

function blend(x: number, y: number, c: RGB, a: number): void {
  if (a <= 0 || x < 0 || y < 0 || x >= W || y >= H) return;
  if (a >= 255) { put(x, y, c); return; }
  const i = (y * W + x) * 3;
  buf[i] = (c[0] * a + buf[i] * (255 - a)) / 255 | 0;
  buf[i + 1] = (c[1] * a + buf[i + 1] * (255 - a)) / 255 | 0;
  buf[i + 2] = (c[2] * a + buf[i + 2] * (255 - a)) / 255 | 0;
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
      i += 3;
    }
  }
}

function disc(cx: number, cy: number, r: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(W - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(H - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r * r) put(x, y, c);
    }
  }
}

// Ring outline: a circle drawn as a thick stroked loop.
function ring(cx: number, cy: number, r: number, thick: number, c: RGB): void {
  const steps = Math.max(24, Math.ceil(2 * Math.PI * r));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    disc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, thick / 2, c);
  }
}

// Filled polygon, scanline, even-odd rule.
function poly(pts: Array<[number, number]>, c: RGB): void {
  let lo = H;
  let hi = 0;
  for (const [, y] of pts) { lo = Math.min(lo, Math.floor(y)); hi = Math.max(hi, Math.ceil(y)); }
  lo = Math.max(0, lo);
  hi = Math.min(H - 1, hi);
  for (let y = lo; y <= hi; y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k]));
      const b = Math.min(W - 1, Math.floor(xs[k + 1]));
      for (let x = a; x <= b; x++) put(x, y, c);
    }
  }
}

function thickLine(x0: number, y0: number, x1: number, y1: number, wd: number, c: RGB): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
  for (let i = 0; i <= n; i++) disc(x0 + (dx * i) / n, y0 + (dy * i) / n, wd / 2, c);
}

// Vertical gradient band.
function vgrad(x: number, y: number, w: number, h: number, top: RGB, bot: RGB): void {
  for (let yy = 0; yy < h; yy++) {
    const t = h <= 1 ? 0 : yy / (h - 1);
    const c: RGB = [
      Math.round(top[0] + (bot[0] - top[0]) * t),
      Math.round(top[1] + (bot[1] - top[1]) * t),
      Math.round(top[2] + (bot[2] - top[2]) * t),
    ];
    rect(x, y + yy, w, 1, c);
  }
}

// ----------------------------------------------------------------- text --

function textWidth(font: number, size: number, s: string): number {
  let w = 0;
  for (const ch of s) w += glyphFor(font, size, ch).adv;
  return w;
}

// Draw a string with its baseline at (x, baseY).
function drawText(font: number, size: number, x: number, baseY: number, s: string, c: RGB): void {
  let cx = x;
  for (const ch of s) {
    const g = glyphFor(font, size, ch);
    for (let gy = 0; gy < g.h; gy++) {
      for (let gx = 0; gx < g.w; gx++) {
        const a = g.bits[gy * g.w + gx];
        if (a) blend(cx + g.xoff + gx, baseY - g.yoff + gy, c, a);
      }
    }
    cx += g.adv;
  }
}

function drawCentred(font: number, size: number, cx: number, baseY: number, s: string, c: RGB): void {
  drawText(font, size, Math.round(cx - textWidth(font, size, s) / 2), baseY, s, c);
}

// Word-wrap a paragraph to at most maxW pixels; returns the lines.
function wrapPara(font: number, size: number, s: string, maxW: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const wd of words) {
    const trial = cur === '' ? wd : cur + ' ' + wd;
    if (textWidth(font, size, trial) <= maxW || cur === '') {
      cur = trial;
    } else {
      lines.push(cur);
      cur = wd;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

// Draw a wrapped paragraph; returns the baseline of the last line drawn.
function drawPara(font: number, size: number, x: number, firstBase: number, leading: number, maxW: number, s: string, c: RGB, maxLines: number): number {
  const lines = wrapPara(font, size, s, maxW).slice(0, maxLines);
  for (let i = 0; i < lines.length; i++) drawText(font, size, x, firstBase + i * leading, lines[i], c);
  return firstBase + (lines.length - 1) * leading;
}

// ------------------------------------------------------------------ png --

const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  const crc = crc32(Buffer.concat([Buffer.from(type, 'ascii'), data]));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    buf.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------- the page --

const MX = 36; // page margin

function rule(y: number, thick: number, c: RGB): void {
  rect(MX, y, W - 2 * MX, thick, c);
}

function masthead(): void {
  drawCentred(FONT_SERIF, 56, W / 2, 82, 'THE WORLD IN ONE DAY', INK);
  drawCentred(FONT_SANSB, 22, W / 2, 120, 'SUNDAY, 6 DECEMBER 2026', RED);
  rule(134, 3, INK);
  rule(140, 1, INK);
}

function hero(): void {
  const x0 = MX;
  const x1 = W - MX;
  const y0 = 152;
  const y1 = 300;
  // Sky and sea.
  vgrad(x0, y0, x1 - x0, 100, SKY_TOP, SKY_BOT);
  rect(x0, 252, x1 - x0, y1 - 252, SEA);
  rect(x0, 252, x1 - x0, 3, SEA_DARK);
  // Pale sun, clear of the jet's nose.
  disc(920, 178, 26, [238, 226, 190]);
  disc(920, 178, 18, [244, 236, 208]);
  // Smoke trail behind the jet, drifting down-left.
  const smoke: Array<[number, number, number]> = [[716, 232, 6], [696, 240, 9], [674, 248, 12], [650, 256, 15], [624, 262, 18]];
  for (const [sx, sy, sr] of smoke) disc(sx, sy, sr, [148, 152, 150]);
  // The jet, nose up-right, seen from above: tapered fuselage, swept
  // wings, tail fin, canopy.
  poly([[886, 192], [820, 196], [726, 210], [726, 222], [820, 210]], [28, 30, 34]);
  poly([[800, 204], [740, 258], [812, 216]], [28, 30, 34]); // near wing
  poly([[800, 204], [852, 158], [818, 200]], [28, 30, 34]); // far wing
  poly([[736, 208], [712, 190], [730, 214]], [28, 30, 34]); // tail fin
  disc(850, 196, 6, [120, 170, 196]); // canopy
  // Parachute canopy, red with white panels, over the sea at left.
  const pcx = 300;
  const pcy = 186;
  const pr = 44;
  for (let i = 0; i <= 24; i++) {
    const a0 = Math.PI + (i / 24) * Math.PI;
    const a1 = Math.PI + ((i + 1) / 24) * Math.PI;
    const seg = (i % 2 === 0) ? RED : [240, 236, 226];
    poly([[pcx, pcy], [pcx + Math.cos(a0) * pr, pcy + Math.sin(a0) * pr], [pcx + Math.cos(a1) * pr, pcy + Math.sin(a1) * pr]], seg as RGB);
  }
  // Shroud lines down to the pilot.
  thickLine(pcx - 38, pcy + 12, pcx, 268, 2, INK);
  thickLine(pcx + 38, pcy + 12, pcx, 268, 2, INK);
  thickLine(pcx, pcy + 44, pcx, 268, 2, INK);
  disc(pcx, 262, 6, INK); // pilot's helmet
  rect(pcx - 4, 268, 8, 14, INK); // pilot's body
  // The drone boat on the water, with a white wake.
  poly([[520, 282], [612, 282], [628, 292], [602, 297], [524, 297]], [96, 102, 106]);
  rect(556, 270, 6, 14, [70, 76, 80]);
  rect(548, 264, 22, 8, [220, 224, 226]);
  thickLine(516, 292, 470, 288, 2, [214, 226, 228]);
  thickLine(516, 296, 478, 296, 2, [214, 226, 228]);
  // A patrol boat alongside it, red pennant flying: the seized boat
  // is being taken in.
  poly([[660, 284], [736, 284], [748, 293], [726, 297], [664, 297]], [52, 58, 62]);
  rect(694, 268, 4, 16, [52, 58, 62]);
  poly([[698, 268], [722, 272], [698, 277]], RED);
  thickLine(748, 293, 700, 290, 2, [214, 226, 228]);
  // Wave marks on the sea.
  thickLine(120, 280, 170, 280, 2, [120, 160, 168]);
  thickLine(380, 292, 430, 292, 2, [120, 160, 168]);
  thickLine(820, 268, 860, 268, 2, [120, 160, 168]);
  // Headline and standfirst.
  drawCentred(FONT_SERIF, 34, W / 2, 340, 'F-16 DOWN: WAS IT', INK);
  drawCentred(FONT_SERIF, 34, W / 2, 380, 'FRIENDLY FIRE?', INK);
  drawPara(FONT_SANS, 18, MX, 412, 22, W - 2 * MX,
    "The US is investigating whether friendly fire brought down the F-16 that crashed over the Strait of Hormuz on Friday. Iran says another American jet fired the missile — and its Revolutionary Guards say they have seized the Corsair drone boat sent to rescue the pilot.",
    INK, 3);
}

// One story panel: flat illustration on the left, kicker, headline and
// body text on the right. px, py is the panel's top-left; panels are
// 468 wide and 156 tall.
function panel(px: number, py: number, kicker: string, head: string, body: string, draw: (ix: number, iy: number) => void): void {
  rect(px, py, 468, 1, MUTED);
  rect(px, py + 155, 468, 1, MUTED);
  rect(px, py, 1, 156, MUTED);
  rect(px + 467, py, 1, 156, MUTED);
  draw(px + 6, py + 6);
  const tx = px + 164;
  const tw = 296;
  drawText(FONT_SANSB, 17, tx, py + 22, kicker, RED);
  const headLines = wrapPara(FONT_SERIF, 22, head, tw);
  for (let i = 0; i < headLines.length; i++) drawText(FONT_SERIF, 22, tx, py + 50 + i * 26, headLines[i], INK);
  const bodyTop = py + 50 + headLines.length * 26 + 2;
  // Never let the body run past the panel's bottom edge: cap its lines
  // to what fits above py+148 (last baseline plus descenders).
  const room = Math.max(1, Math.floor((py + 148 - bodyTop) / 20) + 1);
  drawPara(FONT_SANS, 17, tx, bodyTop, 20, tw, body, INK, Math.min(3, room));
}

function sceneTankers(ix: number, iy: number): void {
  rect(ix, iy, 150, 144, [20, 44, 58]);
  // Three tanker hulls on a dark sea, flames and smoke above each.
  const hulls: Array<[number, number]> = [[14, 108], [58, 116], [102, 108]];
  for (const [hx, hy] of hulls) {
    poly([[ix + hx, iy + hy], [ix + hx + 34, iy + hy], [ix + hx + 30, iy + hy + 12], [ix + hx + 4, iy + hy + 12]], [30, 34, 38]);
    poly([[ix + hx + 8, iy + hy], [ix + hx + 16, iy + hy - 26], [ix + hx + 20, iy + hy - 12], [ix + hx + 24, iy + hy - 24], [ix + hx + 28, iy + hy]], [240, 140, 30]);
    poly([[ix + hx + 12, iy + hy - 2], [ix + hx + 18, iy + hy - 16], [ix + hx + 24, iy + hy - 2]], [250, 200, 60]);
    disc(ix + hx + 17, iy + hy - 34, 7, [90, 92, 94]);
    disc(ix + hx + 17, iy + hy - 46, 5, [120, 122, 124]);
  }
  // Waterline glints.
  thickLine(ix + 10, iy + 132, ix + 60, iy + 132, 2, [120, 160, 168]);
  thickLine(ix + 90, iy + 136, ix + 140, iy + 136, 2, [120, 160, 168]);
}

function sceneTunnel(ix: number, iy: number): void {
  rect(ix, iy, 150, 144, [58, 56, 52]);
  // Tunnel mouth: dark arch in a concrete face.
  rect(ix + 10, iy + 30, 130, 114, [120, 116, 110]);
  poly([[ix + 25, iy + 144], [ix + 25, iy + 84], [ix + 75, iy + 44], [ix + 125, iy + 84], [ix + 125, iy + 144]], [12, 12, 14]);
  // Flames inside the mouth, smoke curling out of the top.
  poly([[ix + 52, iy + 144], [ix + 66, iy + 100], [ix + 72, iy + 118], [ix + 80, iy + 96], [ix + 92, iy + 144]], [240, 140, 30]);
  poly([[ix + 62, iy + 144], [ix + 72, iy + 118], [ix + 80, iy + 144]], [250, 200, 60]);
  disc(ix + 75, iy + 40, 10, [90, 92, 94]);
  disc(ix + 62, iy + 26, 8, [120, 122, 124]);
  disc(ix + 88, iy + 20, 7, [140, 142, 144]);
  // Road dashes leading in.
  rect(ix + 70, iy + 132, 10, 4, [220, 214, 200]);
}

function sceneBars(ix: number, iy: number): void {
  rect(ix, iy, 150, 144, [232, 228, 216]);
  // Three rising bars: the toll, month by month, and the 600k mark.
  const bars: Array<[number, number, RGB]> = [[22, 46, [120, 122, 120]], [58, 76, [96, 98, 96]], [94, 112, RED]];
  for (const [bx, bh, bc] of bars) rect(ix + bx, iy + 128 - bh, 28, bh, bc);
  rect(ix + 14, iy + 128, 122, 3, INK);
  drawCentred(FONT_SANSB, 20, ix + 38, iy + 26, '600k', RED);
}

function sceneNuclear(ix: number, iy: number): void {
  rect(ix, iy, 150, 144, [214, 226, 228]);
  disc(ix + 118, iy + 26, 16, [240, 228, 180]);
  // Two cooling towers, wide at the base, pinched at the waist.
  poly([[ix + 18, iy + 128], [ix + 30, iy + 62], [ix + 58, iy + 62], [ix + 70, iy + 128]], [200, 202, 198]);
  poly([[ix + 30, iy + 62], [ix + 58, iy + 62], [ix + 56, iy + 54], [ix + 32, iy + 54]], [170, 172, 168]);
  poly([[ix + 82, iy + 128], [ix + 92, iy + 74], [ix + 116, iy + 74], [ix + 126, iy + 128]], [210, 212, 208]);
  poly([[ix + 92, iy + 74], [ix + 116, iy + 74], [ix + 114, iy + 67], [ix + 94, iy + 67]], [180, 182, 178]);
  // Steam curls from the towers.
  disc(ix + 44, iy + 46, 7, [240, 242, 240]);
  disc(ix + 104, iy + 58, 6, [240, 242, 240]);
  // A pylon carrying the line back out.
  thickLine(ix + 138, iy + 128, ix + 138, iy + 96, 3, INK);
  thickLine(ix + 128, iy + 100, ix + 148, iy + 100, 3, INK);
  thickLine(ix + 132, iy + 128, ix + 138, iy + 104, 2, INK);
  thickLine(ix + 144, iy + 128, ix + 138, iy + 104, 2, INK);
}

function sceneHeat(ix: number, iy: number): void {
  vgrad(ix, iy, 150, 144, [240, 180, 90], [214, 120, 52]);
  // A hard sun over dry ground.
  disc(ix + 108, iy + 38, 24, [250, 230, 140]);
  disc(ix + 108, iy + 38, 16, [252, 240, 170]);
  // Dry grass stalks.
  for (let k = 0; k < 9; k++) {
    const gx = ix + 12 + k * 15;
    thickLine(gx, iy + 144, gx + 4, iy + 108 + (k % 3) * 8, 2, [120, 84, 30]);
  }
  // A flame licking up from the grass.
  poly([[ix + 52, iy + 144], [ix + 64, iy + 106], [ix + 70, iy + 122], [ix + 78, iy + 102], [ix + 90, iy + 144]], [240, 90, 30]);
  poly([[ix + 62, iy + 144], [ix + 70, iy + 122], [ix + 78, iy + 144]], [250, 200, 60]);
}

function numbersBox(px: number, py: number): void {
  rect(px, py, 468, 1, MUTED);
  rect(px, py + 155, 468, 1, MUTED);
  rect(px, py, 1, 156, MUTED);
  rect(px + 467, py, 1, 156, MUTED);
  rect(px + 6, py + 6, 456, 144, [238, 230, 210]);
  drawText(FONT_SANSB, 17, px + 22, py + 24, 'BY THE NUMBERS', RED);
  const rows: Array<[string, string]> = [
    ['5', 'tankers ablaze in Hormuz'],
    ['26', 'killed in the Fujian tunnel fire'],
    ['600,000', 'Russian troops killed in Ukraine'],
  ];
  for (let i = 0; i < rows.length; i++) {
    const base = py + 62 + i * 40;
    const numSize = textWidth(FONT_SERIF, 30, rows[i][0]) > 118 ? 24 : 30;
    drawText(FONT_SERIF, numSize, px + 22, base, rows[i][0], RED);
    drawText(FONT_SANS, 17, px + 150, base, rows[i][1], INK);
  }
}

function footer(): void {
  rule(960, 2, INK);
  drawCentred(FONT_SANS, 17, W / 2, 986,
    'Sources: CNN · TRT World · Dawn · CCTV · CGTN · IAEA · MI6 — reported 6 December 2026',
    MUTED);
}

// ------------------------------------------------------------------ main --

function main(): void {
  rect(0, 0, W, H, PAPER);
  masthead();
  hero();
  const rows = [466, 630, 794];
  panel(36, rows[0], 'MIDDLE EAST', 'TANKERS ABLAZE IN HORMUZ',
    'Iran said five tankers caught fire and exploded east of the Strait of Hormuz during a transfer.',
    sceneTankers);
  panel(520, rows[0], 'CHINA', '26 KILLED IN TUNNEL FIRE',
    'A truck fire in the Jikeng Tunnel in Fujian trapped a bus behind it; 26 people died and 10 were hurt.',
    sceneTunnel);
  panel(36, rows[1], 'UKRAINE', '600,000 RUSSIAN TROOPS KILLED',
    'MI6 chief Metreweli put Russian troops killed in Ukraine at over 600,000; 1.6m casualties in all.',
    sceneBars);
  panel(520, rows[1], 'NUCLEAR', 'ZAPORIZHZHIA BACK ON GRID',
    'The IAEA said the Zaporizhzhia plant was reconnected to the grid after a power line was repaired.',
    sceneNuclear);
  panel(36, rows[2], 'AUSTRALIA', 'HEAT OVER 40C: FIRE ALERT',
    'Australia faced a severe heatwave, with temperatures above 40C inland and a bushfire warning.',
    sceneHeat);
  numbersBox(520, rows[2]);
  footer();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'entry.png'), encodePng());
}

main();
