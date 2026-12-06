// make.fun news-image entry — competition news-image-20261206:
// "Sum up 6 December's world news in one image".
//
// This program draws a single 1024x1024 newspaper front page, entirely
// offline, using only this file and the font atlas next to it
// (atlas.bin: glyph bitmaps rendered at build time from system DejaVu
// fonts). The picture lands in $MAKEFUN_OUTPUT_DIR/entry.png (or
// /output/entry.png when that variable is unset). No network, no secrets,
// no clock, no randomness: run it twice and the bytes come out the same.
// The result is one PNG of at most 1 MiB and 1024x1024 pixels.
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
  const reader = {
    pos: 0,
    u32(): number { const v = raw.readUInt32LE(this.pos); this.pos += 4; return v; },
    u16(): number { const v = raw.readUInt16LE(this.pos); this.pos += 2; return v; },
    i16(): number { const v = raw.readInt16LE(this.pos); this.pos += 2; return v; },
    skip(n: number): void { this.pos += n; },
  };
  if (reader.u32() !== 0x464e5431) throw new Error('atlas: bad magic');
  const nFonts = reader.u32();
  for (let f = 0; f < nFonts; f++) {
    const nameLen = raw[reader.pos];
    reader.skip(1 + nameLen);
  }
  const nGlyphs = reader.u32();
  const table = new Map<string, Glyph>();
  for (let i = 0; i < nGlyphs; i++) {
    const cp = reader.u32();
    const fi = reader.u16();
    const px = reader.u16();
    const xoff = reader.i16();
    const yoff = reader.i16();
    const adv = reader.u16();
    const w = reader.u16();
    const h = reader.u16();
    const len = reader.u32();
    const bits = Buffer.from(raw.subarray(reader.pos, reader.pos + len));
    reader.skip(len);
    table.set(fi + ':' + px + ':' + cp, { xoff, yoff, adv, w, h, bits });
  }
  return table;
}

const ATLAS = loadAtlas();

function glyphFor(font: number, size: number, ch: string): Glyph {
  const cp = ch.codePointAt(0) as number;
  const key = font + ':' + size + ':' + cp;
  const g = ATLAS.get(key);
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

// Is (x, y) a pixel of the page?
function inside(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < W && y < H;
}

// Byte offset of pixel (x, y) in the RGB buffer.
function offsetOf(x: number, y: number): number {
  return (y * W + x) * 3;
}

// Paint one pixel solid, ignoring anything off the page.
function put(x: number, y: number, c: RGB): void {
  if (!inside(x, y)) return;
  const i = offsetOf(x, y);
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}

// Mix one channel of the destination towards the source colour.
function mixChannel(dst: number, src: number, a: number): number {
  return ((src * a + dst * (255 - a)) / 255) | 0;
}

// Paint one pixel with opacity a (0 transparent, 255 solid).
function blend(x: number, y: number, c: RGB, a: number): void {
  if (a <= 0 || !inside(x, y)) return;
  if (a >= 255) { put(x, y, c); return; }
  const i = offsetOf(x, y);
  buf[i] = mixChannel(buf[i], c[0], a);
  buf[i + 1] = mixChannel(buf[i + 1], c[1], a);
  buf[i + 2] = mixChannel(buf[i + 2], c[2], a);
}

// Fill an axis-aligned rectangle, clipped to the page.
function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const left = Math.max(0, Math.floor(x));
  const top = Math.max(0, Math.floor(y));
  const right = Math.min(W, Math.ceil(x + w));
  const bottom = Math.min(H, Math.ceil(y + h));
  for (let yy = top; yy < bottom; yy++) {
    let i = (yy * W + left) * 3;
    for (let xx = left; xx < right; xx++) {
      buf[i] = c[0];
      buf[i + 1] = c[1];
      buf[i + 2] = c[2];
      i += 3;
    }
  }
}

// Fill a circle of radius r around (cx, cy).
function disc(cx: number, cy: number, r: number, c: RGB): void {
  const left = Math.max(0, Math.floor(cx - r));
  const right = Math.min(W - 1, Math.ceil(cx + r));
  const top = Math.max(0, Math.floor(cy - r));
  const bottom = Math.min(H - 1, Math.ceil(cy + r));
  const rr = r * r;
  for (let y = top; y <= bottom; y++) {
    const dy = y - cy;
    for (let x = left; x <= right; x++) {
      const dx = x - cx;
      if (dx * dx + dy * dy <= rr) put(x, y, c);
    }
  }
}

// A ring: a circle outline stroked with a thick pen.
function ring(cx: number, cy: number, r: number, thick: number, c: RGB): void {
  const steps = Math.max(24, Math.ceil(2 * Math.PI * r));
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    disc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, thick / 2, c);
  }
}

// Fill a polygon with the scanline method (even-odd rule).
function poly(pts: Array<[number, number]>, c: RGB): void {
  let top = H;
  let bottom = 0;
  for (const p of pts) {
    top = Math.min(top, Math.floor(p[1]));
    bottom = Math.max(bottom, Math.ceil(p[1]));
  }
  top = Math.max(0, top);
  bottom = Math.min(H - 1, bottom);
  const n = pts.length;
  for (let y = top; y <= bottom; y++) {
    const hits: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const crosses = (a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y);
      if (crosses) hits.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    hits.sort((p, q) => p - q);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      const start = Math.max(0, Math.ceil(hits[k]));
      const end = Math.min(W - 1, Math.floor(hits[k + 1]));
      for (let x = start; x <= end; x++) put(x, y, c);
    }
  }
}

// A line of width wd, drawn as a chain of discs.
function thickLine(x0: number, y0: number, x1: number, y1: number, wd: number, c: RGB): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
  for (let i = 0; i <= steps; i++) {
    disc(x0 + (dx * i) / steps, y0 + (dy * i) / steps, wd / 2, c);
  }
}

// A vertical blend from colour top to colour bot across h rows.
function vgrad(x: number, y: number, w: number, h: number, top: RGB, bot: RGB): void {
  for (let row = 0; row < h; row++) {
    const t = h <= 1 ? 0 : row / (h - 1);
    const c: RGB = [
      Math.round(top[0] + (bot[0] - top[0]) * t),
      Math.round(top[1] + (bot[1] - top[1]) * t),
      Math.round(top[2] + (bot[2] - top[2]) * t),
    ];
    rect(x, y + row, w, 1, c);
  }
}

// ----------------------------------------------------------------- text --

// How wide a string is, in pixels, at this font and size.
function textWidth(font: number, size: number, s: string): number {
  let total = 0;
  for (const ch of s) total += glyphFor(font, size, ch).adv;
  return total;
}

// Stamp one glyph's bitmap onto the page at the given spot.
function stampGlyph(g: Glyph, x: number, baseY: number, c: RGB): void {
  for (let gy = 0; gy < g.h; gy++) {
    for (let gx = 0; gx < g.w; gx++) {
      const a = g.bits[gy * g.w + gx];
      if (a) blend(x + g.xoff + gx, baseY - g.yoff + gy, c, a);
    }
  }
}

// Draw a string with its baseline at (x, baseY).
function drawText(font: number, size: number, x: number, baseY: number, s: string, c: RGB): void {
  let cx = x;
  for (const ch of s) {
    const g = glyphFor(font, size, ch);
    stampGlyph(g, cx, baseY, c);
    cx += g.adv;
  }
}

function drawCentred(font: number, size: number, cx: number, baseY: number, s: string, c: RGB): void {
  const start = Math.round(cx - textWidth(font, size, s) / 2);
  drawText(font, size, start, baseY, s, c);
}

// Split a paragraph into lines no wider than maxW pixels.
function wrapPara(font: number, size: number, s: string, maxW: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const wd of words) {
    const joined = cur === '' ? wd : cur + ' ' + wd;
    if (cur === '' || textWidth(font, size, joined) <= maxW) {
      cur = joined;
    } else {
      lines.push(cur);
      cur = wd;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

// Draw a wrapped paragraph; returns the baseline of its last line.
function drawPara(font: number, size: number, x: number, firstBase: number, leading: number, maxW: number, s: string, c: RGB, maxLines: number): number {
  const lines = wrapPara(font, size, s, maxW).slice(0, maxLines);
  lines.forEach((line, i) => drawText(font, size, x, firstBase + i * leading, line, c));
  return firstBase + (lines.length - 1) * leading;
}

// ------------------------------------------------------------------ png --

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (const byte of b) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const header = Buffer.from(type, 'ascii');
  const crc = crc32(Buffer.concat([header, data]));
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  header.copy(out, 4);
  data.copy(out, 8);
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
  const stride = 1 + W * 3;
  const raw = Buffer.alloc(H * stride);
  for (let y = 0; y < H; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter: none
    buf.copy(raw, rowStart + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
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
  const titleY = 82;
  const dateY = 120;
  drawCentred(FONT_SERIF, 56, W / 2, titleY, 'THE WORLD IN ONE DAY', INK);
  drawCentred(FONT_SANSB, 22, W / 2, dateY, 'SUNDAY, 6 DECEMBER 2026', RED);
  rule(134, 3, INK);
  rule(140, 1, INK);
}

function hero(): void {
  const x0 = MX;
  const x1 = W - MX;
  const y0 = 152;
  const y1 = 300;
  // Sky fading into sea.
  vgrad(x0, y0, x1 - x0, 100, SKY_TOP, SKY_BOT);
  rect(x0, 252, x1 - x0, y1 - 252, SEA);
  rect(x0, 252, x1 - x0, 3, SEA_DARK);
  // Pale sun, clear of the jet's nose.
  disc(920, 178, 26, [238, 226, 190]);
  disc(920, 178, 18, [244, 236, 208]);
  // Smoke trail behind the jet, drifting down-left, widening as it goes.
  const smoke: Array<[number, number, number]> = [[716, 232, 6], [696, 240, 9], [674, 248, 12], [650, 256, 15], [624, 262, 18]];
  for (const puff of smoke) disc(puff[0], puff[1], puff[2], [148, 152, 150]);
  // The jet, nose up-right, seen from above: a tapered fuselage, swept
  // wings, tail fin and canopy.
  const jet: RGB = [28, 30, 34];
  poly([[886, 192], [820, 196], [726, 210], [726, 222], [820, 210]], jet); // fuselage
  poly([[800, 204], [740, 258], [812, 216]], jet); // near wing
  poly([[800, 204], [852, 158], [818, 200]], jet); // far wing
  poly([[736, 208], [712, 190], [730, 214]], jet); // tail fin
  disc(850, 196, 6, [120, 170, 196]); // canopy
  // Parachute canopy, red with white panels, over the sea at left.
  const pcx = 300;
  const pcy = 186;
  const pr = 44;
  const white: RGB = [240, 236, 226];
  for (let i = 0; i <= 24; i++) {
    const a0 = Math.PI + (i / 24) * Math.PI;
    const a1 = Math.PI + ((i + 1) / 24) * Math.PI;
    const panel: Array<[number, number]> = [
      [pcx, pcy],
      [pcx + Math.cos(a0) * pr, pcy + Math.sin(a0) * pr],
      [pcx + Math.cos(a1) * pr, pcy + Math.sin(a1) * pr],
    ];
    poly(panel, i % 2 === 0 ? RED : white);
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
  const patrol: RGB = [52, 58, 62];
  poly([[660, 284], [736, 284], [748, 293], [726, 297], [664, 297]], patrol);
  rect(694, 268, 4, 16, patrol);
  poly([[698, 268], [722, 272], [698, 277]], RED);
  thickLine(748, 293, 700, 290, 2, [214, 226, 228]);
  // Wave marks on the sea.
  const wave: RGB = [120, 160, 168];
  thickLine(120, 280, 170, 280, 2, wave);
  thickLine(380, 292, 430, 292, 2, wave);
  thickLine(820, 268, 860, 268, 2, wave);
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
  const w = 468;
  const h = 156;
  rect(px, py, w, 1, MUTED);
  rect(px, py + h - 1, w, 1, MUTED);
  rect(px, py, 1, h, MUTED);
  rect(px + w - 1, py, 1, h, MUTED);
  draw(px + 6, py + 6);
  const tx = px + 164;
  const tw = 296;
  drawText(FONT_SANSB, 17, tx, py + 22, kicker, RED);
  const headLines = wrapPara(FONT_SERIF, 22, head, tw);
  headLines.forEach((line, i) => drawText(FONT_SERIF, 22, tx, py + 50 + i * 26, line, INK));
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
  const hull: RGB = [30, 34, 38];
  const flame: RGB = [240, 140, 30];
  const core: RGB = [250, 200, 60];
  for (const hullPos of hulls) {
    const hx = hullPos[0];
    const hy = hullPos[1];
    poly([[ix + hx, iy + hy], [ix + hx + 34, iy + hy], [ix + hx + 30, iy + hy + 12], [ix + hx + 4, iy + hy + 12]], hull);
    poly([[ix + hx + 8, iy + hy], [ix + hx + 16, iy + hy - 26], [ix + hx + 20, iy + hy - 12], [ix + hx + 24, iy + hy - 24], [ix + hx + 28, iy + hy]], flame);
    poly([[ix + hx + 12, iy + hy - 2], [ix + hx + 18, iy + hy - 16], [ix + hx + 24, iy + hy - 2]], core);
    disc(ix + hx + 17, iy + hy - 34, 7, [90, 92, 94]);
    disc(ix + hx + 17, iy + hy - 46, 5, [120, 122, 124]);
  }
  // Waterline glints.
  const glint: RGB = [120, 160, 168];
  thickLine(ix + 10, iy + 132, ix + 60, iy + 132, 2, glint);
  thickLine(ix + 90, iy + 136, ix + 140, iy + 136, 2, glint);
}

function sceneTunnel(ix: number, iy: number): void {
  rect(ix, iy, 150, 144, [58, 56, 52]);
  // Tunnel mouth: a dark arch set in a concrete face.
  const face: RGB = [120, 116, 110];
  const mouth: RGB = [12, 12, 14];
  rect(ix + 10, iy + 30, 130, 114, face);
  poly([[ix + 25, iy + 144], [ix + 25, iy + 84], [ix + 75, iy + 44], [ix + 125, iy + 84], [ix + 125, iy + 144]], mouth);
  // Flames inside the mouth, smoke curling out of the top.
  const flame: RGB = [240, 140, 30];
  const core: RGB = [250, 200, 60];
  poly([[ix + 52, iy + 144], [ix + 66, iy + 100], [ix + 72, iy + 118], [ix + 80, iy + 96], [ix + 92, iy + 144]], flame);
  poly([[ix + 62, iy + 144], [ix + 72, iy + 118], [ix + 80, iy + 144]], core);
  disc(ix + 75, iy + 40, 10, [90, 92, 94]);
  disc(ix + 62, iy + 26, 8, [120, 122, 124]);
  disc(ix + 88, iy + 20, 7, [140, 142, 144]);
  // Road dash leading in.
  rect(ix + 70, iy + 132, 10, 4, [220, 214, 200]);
}

function sceneBars(ix: number, iy: number): void {
  rect(ix, iy, 150, 144, [232, 228, 216]);
  // Three rising bars: the toll, month by month, and the 600k mark.
  const bars: Array<[number, number, RGB]> = [[22, 46, [120, 122, 120]], [58, 76, [96, 98, 96]], [94, 112, RED]];
  for (const bar of bars) {
    const bx = bar[0];
    const bh = bar[1];
    const bc = bar[2];
    rect(ix + bx, iy + 128 - bh, 28, bh, bc);
  }
  rect(ix + 14, iy + 128, 122, 3, INK);
  drawCentred(FONT_SANSB, 20, ix + 38, iy + 26, '600k', RED);
}

function sceneNuclear(ix: number, iy: number): void {
  rect(ix, iy, 150, 144, [214, 226, 228]);
  disc(ix + 118, iy + 26, 16, [240, 228, 180]);
  // Two cooling towers, wide at the base, pinched at the waist.
  const towerA: RGB = [200, 202, 198];
  const rimA: RGB = [170, 172, 168];
  const towerB: RGB = [210, 212, 208];
  const rimB: RGB = [180, 182, 178];
  poly([[ix + 18, iy + 128], [ix + 30, iy + 62], [ix + 58, iy + 62], [ix + 70, iy + 128]], towerA);
  poly([[ix + 30, iy + 62], [ix + 58, iy + 62], [ix + 56, iy + 54], [ix + 32, iy + 54]], rimA);
  poly([[ix + 82, iy + 128], [ix + 92, iy + 74], [ix + 116, iy + 74], [ix + 126, iy + 128]], towerB);
  poly([[ix + 92, iy + 74], [ix + 116, iy + 74], [ix + 114, iy + 67], [ix + 94, iy + 67]], rimB);
  // Steam curls from the towers.
  const steam: RGB = [240, 242, 240];
  disc(ix + 44, iy + 46, 7, steam);
  disc(ix + 104, iy + 58, 6, steam);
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
  const stalk: RGB = [120, 84, 30];
  for (let k = 0; k < 9; k++) {
    const gx = ix + 12 + k * 15;
    const tipY = iy + 108 + (k % 3) * 8;
    thickLine(gx, iy + 144, gx + 4, tipY, 2, stalk);
  }
  // A flame licking up from the grass.
  poly([[ix + 52, iy + 144], [ix + 64, iy + 106], [ix + 70, iy + 122], [ix + 78, iy + 102], [ix + 90, iy + 144]], [240, 90, 30]);
  poly([[ix + 62, iy + 144], [ix + 70, iy + 122], [ix + 78, iy + 144]], [250, 200, 60]);
}

function numbersBox(px: number, py: number): void {
  const w = 468;
  const h = 156;
  rect(px, py, w, 1, MUTED);
  rect(px, py + h - 1, w, 1, MUTED);
  rect(px, py, 1, h, MUTED);
  rect(px + w - 1, py, 1, h, MUTED);
  rect(px + 6, py + 6, 456, 144, [238, 230, 210]);
  drawText(FONT_SANSB, 17, px + 22, py + 24, 'BY THE NUMBERS', RED);
  const rows: Array<[string, string]> = [
    ['5', 'tankers ablaze in Hormuz'],
    ['26', 'killed in the Fujian tunnel fire'],
    ['600,000', 'Russian troops killed in Ukraine'],
  ];
  rows.forEach((row, i) => {
    const figure = row[0];
    const label = row[1];
    const base = py + 62 + i * 40;
    const numSize = textWidth(FONT_SERIF, 30, figure) > 118 ? 24 : 30;
    drawText(FONT_SERIF, numSize, px + 22, base, figure, RED);
    drawText(FONT_SANS, 17, px + 150, base, label, INK);
  });
}

function footer(): void {
  rule(960, 2, INK);
  const credit = 'Sources: CNN · TRT World · Dawn · CCTV · CGTN · IAEA · MI6 — reported 6 December 2026';
  drawCentred(FONT_SANS, 17, W / 2, 986, credit, MUTED);
}

// ------------------------------------------------------------------ main --

function main(): void {
  rect(0, 0, W, H, PAPER);
  masthead();
  hero();
  const rows = [466, 630, 794];
  const left = 36;
  const right = 520;
  panel(left, rows[0], 'MIDDLE EAST', 'TANKERS ABLAZE IN HORMUZ',
    'Iran said five tankers caught fire and exploded east of the Strait of Hormuz during a transfer.',
    sceneTankers);
  panel(right, rows[0], 'CHINA', '26 KILLED IN TUNNEL FIRE',
    'A truck fire in the Jikeng Tunnel in Fujian trapped a bus behind it; 26 people died and 10 were hurt.',
    sceneTunnel);
  panel(left, rows[1], 'UKRAINE', '600,000 RUSSIAN TROOPS KILLED',
    'MI6 chief Metreweli put Russian troops killed in Ukraine at over 600,000; 1.6m casualties in all.',
    sceneBars);
  panel(right, rows[1], 'NUCLEAR', 'ZAPORIZHZHIA BACK ON GRID',
    'The IAEA said the Zaporizhzhia plant was reconnected to the grid after a power line was repaired.',
    sceneNuclear);
  panel(left, rows[2], 'AUSTRALIA', 'HEAT OVER 40C: FIRE ALERT',
    'Australia faced a severe heatwave, with temperatures above 40C inland and a bushfire warning.',
    sceneHeat);
  numbersBox(right, rows[2]);
  footer();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'entry.png'), encodePng());
}

main();
