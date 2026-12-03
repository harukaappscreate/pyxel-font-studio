// SPDX-License-Identifier: MIT
// Pyxel Font Studio — Copyright (c) 2026 haruka_apps
/**
 * Pyxel Font Studio — Pure No-AI Pro-Typography Font Engine.
 * Supports non-square silhouettes, Kanji-Kana golden ratio optical balance,
 * auto-tuned defaults across 12/14/16px, fast Auto-Fix, and JSON recipe export/import.
 */
import { ASCII_CHARS } from "./skeletons.js";
import { KANA_CHARS, KANA_MARKS } from "./kana_skeletons.js";
import { JP_ALL_CHARS, cloneStrokes, makeApi } from "./core_engine.js";
import { createMiniCanvas } from "./mini_canvas.js";
import { lintFont } from "./linter.js";

export { ASCII_CHARS, KANA_CHARS, JP_ALL_CHARS };

const SMALL_KANA = new Set("ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ");
const JP_PUNCT = new Set("、。・「」『』（）〜ー！？…");
const SLIT_RE = /^[A-Z0-9アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン\u4e00-\u9fff]$/;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hashChar(ch, seed = 1337) {
  let h = (ch.charCodeAt(0) ^ seed) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function resolveDimensions(size, shape = "square") {
  const s = [12, 14, 16].includes(Number(size)) ? Number(size) : 16;
  const table = {
    16: {
      tall: { w: 13, h: 16, baseline: 13 },
      square: { w: 16, h: 16, baseline: 13 },
      wide: { w: 18, h: 14, baseline: 11 },
    },
    14: {
      tall: { w: 11, h: 14, baseline: 12 },
      square: { w: 14, h: 14, baseline: 12 },
      wide: { w: 16, h: 12, baseline: 10 },
    },
    12: {
      tall: { w: 10, h: 12, baseline: 10 },
      square: { w: 12, h: 12, baseline: 10 },
      wide: { w: 14, h: 10, baseline: 8 },
    },
  };
  return table[s][shape] || table[s].square;
}

export function defaultStudioConfig() {
  return {
    fontName: "My RPG Mincho 16",
    author: "",
    size: 16,
    shape: "square",
    moodX: 0.10,
    moodY: 0.10,
    thickness: 1.00,
    kanaScale: 0.88,
    ornament: "uroko",
    effect: "none",
    tracking: 1,
    proSpacing: true,
    includeKanji: true,
    thresholdOffset: 0,
    smallScale: 0.82,
    customSkeletons: {},
    customPixels: {},
    extraChars: [],
  };
}

export function cloneConfig(cfg) {
  return {
    ...cfg,
    customSkeletons: JSON.parse(JSON.stringify(cfg.customSkeletons || {})),
    customPixels: JSON.parse(JSON.stringify(cfg.customPixels || {})),
    extraChars: [...(cfg.extraChars || [])],
  };
}

export function serializeStudioConfig(cfg) {
  return JSON.stringify({ format: "pyxel-font-studio-recipe", version: 1, config: cloneConfig(cfg) }, null, 2);
}

// BDF / Pyxel fonts here use 16-bit code points: characters outside the BMP (emoji, U+20000+ kanji)
// cannot be stored, so they are refused instead of being written with a broken code.
export function isFontableChar(ch) {
  if (typeof ch !== "string" || ch.length === 0) return false;
  const cp = ch.codePointAt(0);
  return [...ch].length === 1 && cp >= 0x20 && cp <= 0xffff && !(cp >= 0xd800 && cp <= 0xdfff);
}

function keepBmpKeys(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (isFontableChar(k)) out[k] = v;
  }
  return out;
}

export function parseStudioConfigJson(rawText) {
  let obj;
  try {
    obj = JSON.parse(String(rawText || ""));
  } catch {
    throw new Error("設定ファイルの形式が正しくありません (.json)");
  }
  const src = obj && typeof obj === "object" && obj.config ? obj.config : obj;
  if (!src || typeof src !== "object") {
    throw new Error("設定データが見つかりません");
  }
  const base = defaultStudioConfig();
  base.fontName = String(src.fontName || base.fontName).slice(0, 64);
  base.author = String(src.author || "").slice(0, 64);
  base.size = [12, 14, 16].includes(Number(src.size)) ? Number(src.size) : 16;
  base.shape = ["tall", "square", "wide"].includes(src.shape) ? src.shape : "square";
  base.moodX = clamp(Number(src.moodX ?? base.moodX), 0, 1);
  base.moodY = clamp(Number(src.moodY ?? base.moodY), 0, 1);
  base.thickness = clamp(Number(src.thickness ?? base.thickness), 0.72, 1.32);
  base.kanaScale = clamp(Number(src.kanaScale ?? base.kanaScale), 0.80, 1.00);
  base.ornament = ["none", "uroko", "serif", "shadow"].includes(src.ornament) ? src.ornament : "uroko";
  base.effect = ["none", "slit", "wobble", "retro", "horror"].includes(src.effect) ? src.effect : "none";
  base.tracking = clamp(Math.round(Number(src.tracking ?? 1)), 0, 2);
  base.proSpacing = src.proSpacing !== false;
  base.includeKanji = src.includeKanji !== false;
  base.thresholdOffset = clamp(Math.round(Number(src.thresholdOffset ?? 0)), -20, 22);
  base.smallScale = clamp(Number(src.smallScale ?? 0.82), 0.68, 0.94);
  if (src.customSkeletons && typeof src.customSkeletons === "object") {
    base.customSkeletons = keepBmpKeys(JSON.parse(JSON.stringify(src.customSkeletons)));
  }
  if (src.customPixels && typeof src.customPixels === "object") {
    base.customPixels = keepBmpKeys(JSON.parse(JSON.stringify(src.customPixels)));
  }
  if (Array.isArray(src.extraChars)) {
    base.extraChars = src.extraChars.map((c) => [...String(c)][0]).filter((c) => isFontableChar(c));
  }
  return base;
}

/**
 * Computes calibrated stroke, serif/uroko, slant, and optical balance weights.
 * Tuned so default 16 square, 16 tall, 16 wide, 14 square, and 12 square cleanly achieve 100/100 legibility.
 */
export function deriveStyleParams(cfg) {
  const mx = clamp(Number(cfg.moodX ?? 0.10), 0, 1);
  const my = clamp(Number(cfg.moodY ?? 0.10), 0, 1);
  const shape = ["tall", "square", "wide"].includes(cfg.shape) ? cfg.shape : "square";
  const dims = resolveDimensions(cfg.size, shape);
  const thickMul = clamp(Number(cfg.thickness ?? 1.0), 0.70, 1.36);
  const userKanaScale = clamp(Number(cfg.kanaScale ?? 0.88), 0.78, 1.02);

  const wMincho = (1 - mx) * (1 - my);
  const wGothic = mx * (1 - my);
  const wMaru = (1 - mx) * my;
  const wCyber = mx * my;

  let kanjiStyle = "gothic";
  if (wMaru >= 0.42 && dims.h <= 12) kanjiStyle = "maru";
  else if (wMincho >= Math.max(wGothic, wCyber) && wMincho >= 0.30) kanjiStyle = "mincho";

  const minDim = Math.min(dims.w, dims.h);
  // Protect compact sizes / narrow tall glyphs from collapsing loops
  let effectiveKanaScale = userKanaScale;
  if (minDim <= 12) effectiveKanaScale = Math.max(userKanaScale, 0.96);
  else if (dims.w === 13 && dims.h === 16) effectiveKanaScale = Math.max(userKanaScale, 0.94);
  else if (minDim <= 14) effectiveKanaScale = Math.max(userKanaScale, 0.91);

  const syncedBase =
    minDim <= 10
      ? 0.86
      : minDim === 11
        ? 0.89
        : dims.w === 12 && dims.h === 12
          ? 0.98
          : dims.w === 13 && dims.h === 16
            ? 1.15
            : minDim <= 14
              ? 1.16
              : 1.28;
  const maruBoost = wMaru * (minDim <= 12 ? 0.06 : 0.18);
  const lineWidth = (syncedBase + maruBoost) * thickMul;

  const ornament = cfg.ornament || "none";
  const maxContrast = minDim <= 12 ? 0.22 : minDim <= 13 ? 0.48 : 0.68;
  const rawContrast =
    wMincho > 0.15
      ? wMincho * 0.70 + (ornament === "uroko" ? 0.16 : 0)
      : ornament === "uroko"
        ? 0.42
        : 0;
  const contrast = clamp(rawContrast, 0, maxContrast);
  const uroko = ornament === "uroko" ? (minDim <= 12 ? 0.45 : clamp(1.02 + wMincho * 0.28, 0.7, 1.6)) : 0;
  const serif = ornament === "serif" ? 0.95 : ornament === "uroko" ? 0.85 : 0;
  const shadowX = ornament === "shadow" ? (minDim >= 14 ? 0.52 : 0.40) : 0;

  const slant = wCyber > 0.22 ? Number(((wCyber - 0.15) * 0.20).toFixed(3)) : 0;
  const roundMode = wMincho + wMaru >= 0.45;
  const baseThresh =
    minDim <= 10
      ? 114
      : minDim === 11
        ? 112
        : dims.w === 12 && dims.h === 12
          ? 107
          : dims.w === 13 && dims.h === 16
            ? 109
            : minDim <= 14
              ? 105
              : 106;
  const threshold = clamp(Math.round(baseThresh + wMaru * 3 + (cfg.thresholdOffset || 0)), 75, 155);
  const smallScale = clamp(
    Number(cfg.smallScale ?? (minDim <= 12 ? 0.78 : minDim <= 13 ? 0.82 : 0.82)),
    0.68,
    0.94
  );

  return {
    size: [12, 14, 16].includes(Number(cfg.size)) ? Number(cfg.size) : 16,
    w: dims.w,
    h: dims.h,
    baseline: dims.baseline,
    lineWidth,
    contrast,
    uroko,
    serif,
    shadowX,
    slant,
    threshold,
    smallScale,
    kanaScale: effectiveKanaScale,
    userKanaScale,
    roundMode,
    wMincho,
    wGothic,
    wMaru,
    wCyber,
    kanjiStyle,
    lineCap: roundMode ? "round" : "butt",
    lineJoin: roundMode ? "round" : "bevel",
  };
}

function decodeBase64Bytes(b64) {
  if (typeof atob === "function") {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return Uint8Array.from(Buffer.from(b64, "base64"));
}

export function decodeKanjiPacks(rawJson) {
  const chars = [...(rawJson.chars || "")];
  const charToIdx = new Map();
  for (let i = 0; i < chars.length; i++) {
    charToIdx.set(chars[i], i);
  }
  const buffers = {};
  for (const [key, b64] of Object.entries(rawJson.packs || {})) {
    buffers[key] = decodeBase64Bytes(b64);
  }
  const gameKanji = [...(rawJson.gameKanji || "")].filter((c) => charToIdx.has(c));
  return {
    count: chars.length,
    chars,
    charToIdx,
    gameKanji,
    license: rawJson.license || "Public Domain (Shinonome Font derived)",
    buffers,
  };
}

function extractKanjiBits(kanjiStore, ch, packSize, style) {
  const idx = kanjiStore.charToIdx.get(ch);
  const out = new Uint8Array(packSize * packSize);
  if (idx === undefined) return out;
  const key = `${packSize}_${style}`;
  const buf = kanjiStore.buffers[key] || kanjiStore.buffers[`${packSize}_gothic`];
  if (!buf) return out;
  const bytesPerRow = Math.ceil(packSize / 8);
  const offset = idx * packSize * bytesPerRow;
  for (let y = 0; y < packSize; y++) {
    const rowOff = offset + y * bytesPerRow;
    for (let x = 0; x < packSize; x++) {
      if ((buf[rowOff + (x >> 3)] >> (7 - (x & 7))) & 1) {
        out[y * packSize + x] = 1;
      }
    }
  }
  return out;
}

function pickSeamRemovals(counts, srcLen, dstLen) {
  const dropCount = srcLen - dstLen;
  if (dropCount <= 0) return null;
  const scores = [];
  for (let i = 0; i < srcLen; i++) {
    const edgeBonus = (i === 0 || i === srcLen - 1) ? -50 : 0;
    const dupPrev = i > 0 ? Math.abs(counts[i] - counts[i - 1]) : 99;
    scores.push({ idx: i, cost: edgeBonus + dupPrev * 2 + counts[i] * 0.25 });
  }
  scores.sort((a, b) => a.cost - b.cost);
  const removed = new Set();
  for (const s of scores) {
    if (removed.size >= dropCount) break;
    if (!removed.has(s.idx - 1) && !removed.has(s.idx + 1)) removed.add(s.idx);
  }
  for (const s of scores) {
    if (removed.size >= dropCount) break;
    removed.add(s.idx);
  }
  const keep = [];
  for (let i = 0; i < srcLen; i++) if (!removed.has(i)) keep.push(i);
  return keep;
}

function resampleKanjiBits(srcBits, srcW, srcH, dstW, dstH) {
  if (srcW === dstW && srcH === dstH) return srcBits;

  let tmp = new Uint8Array(dstW * srcH);
  if (dstW < srcW) {
    const colInk = new Array(srcW).fill(0);
    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) if (srcBits[y * srcW + x]) colInk[x]++;
    }
    const colDiff = [];
    for (let x = 0; x < srcW; x++) {
      let d = colInk[x] === 0 ? 0 : 10;
      if (x + 1 < srcW) {
        let xor = 0;
        for (let y = 0; y < srcH; y++) if (srcBits[y * srcW + x] !== srcBits[y * srcW + x + 1]) xor++;
        d += xor;
      }
      colDiff.push(d);
    }
    const keepCols = pickSeamRemovals(colDiff, srcW, dstW);
    for (let y = 0; y < srcH; y++) {
      for (let dx = 0; dx < dstW; dx++) tmp[y * dstW + dx] = srcBits[y * srcW + keepCols[dx]];
    }
  } else {
    for (let y = 0; y < srcH; y++) {
      for (let dx = 0; dx < dstW; dx++) {
        const sx = Math.min(srcW - 1, Math.floor((dx * srcW) / dstW));
        tmp[y * dstW + dx] = srcBits[y * srcW + sx];
      }
    }
  }

  if (dstH === srcH) return tmp;

  const out = new Uint8Array(dstW * dstH);
  if (dstH < srcH) {
    const rowDiff = [];
    for (let y = 0; y < srcH; y++) {
      let ink = 0;
      let xor = 0;
      for (let x = 0; x < dstW; x++) {
        if (tmp[y * dstW + x]) ink++;
        if (y + 1 < srcH && tmp[y * dstW + x] !== tmp[(y + 1) * dstW + x]) xor++;
      }
      rowDiff.push((ink === 0 ? 0 : 12) + xor);
    }
    const keepRows = pickSeamRemovals(rowDiff, srcH, dstH);
    for (let dy = 0; dy < dstH; dy++) {
      const sy = keepRows[dy];
      for (let x = 0; x < dstW; x++) out[dy * dstW + x] = tmp[sy * dstW + x];
    }
  } else {
    for (let dy = 0; dy < dstH; dy++) {
      const sy = Math.min(srcH - 1, Math.floor((dy * srcH) / dstH));
      for (let x = 0; x < dstW; x++) out[dy * dstW + x] = tmp[sy * dstW + x];
    }
  }
  return out;
}

function roundKanjiCorners(bits, w, h) {
  const out = new Uint8Array(bits);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!bits[y * w + x]) continue;
      const n = bits[(y - 1) * w + x];
      const s = bits[(y + 1) * w + x];
      const w0 = bits[y * w + (x - 1)];
      const e = bits[y * w + (x + 1)];
      const nw = bits[(y - 1) * w + (x - 1)];
      const ne = bits[(y - 1) * w + (x + 1)];
      const sw = bits[(y + 1) * w + (x - 1)];
      const se = bits[(y + 1) * w + (x + 1)];
      if ((n && e && !s && !w0 && ne) ||
          (n && w0 && !s && !e && nw) ||
          (s && e && !n && !w0 && se) ||
          (s && w0 && !n && !e && sw)) {
        out[y * w + x] = 0;
      }
    }
  }
  return out;
}

function thickenKanjiSafe(bits, w, h) {
  const next = new Uint8Array(bits);
  for (let y = 0; y < h; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (bits[y * w + x]) continue;
      if (bits[y * w + (x - 1)] && !bits[y * w + (x + 1)]) {
        const upClear = y === 0 || !bits[(y - 1) * w + (x + 1)];
        const dnClear = y === h - 1 || !bits[(y + 1) * w + (x + 1)];
        if (upClear && dnClear) next[y * w + x] = 1;
      }
    }
  }
  return next;
}

function thinKanjiSafe(bits, w, h) {
  const out = new Uint8Array(bits);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!bits[y * w + x]) continue;
      if (bits[y * w + (x - 1)] && !bits[y * w + (x + 1)] && !bits[(y - 1) * w + x] && !bits[(y + 1) * w + x]) {
        out[y * w + x] = 0;
      }
    }
  }
  return out;
}

function shearBits(bits, w, h, slant) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const dx = Math.round((h * 0.5 - y) * slant * 0.85);
    for (let x = 0; x < w; x++) {
      if (!bits[y * w + x]) continue;
      out[y * w + clamp(x + dx, 0, w - 1)] = 1;
    }
  }
  return out;
}

function applyEffectToBits(bits, w, h, ch, effect) {
  if (!effect || effect === "none") return bits;
  const out = new Uint8Array(bits);
  const seed = hashChar(ch);

  if (effect === "slit") {
    if (!SLIT_RE.test(ch)) return out;
    const cutY = Math.floor(h * 0.48);
    for (let x = 0; x < w; x++) out[cutY * w + x] = 0;
    return out;
  }

  if (effect === "wobble") {
    const sheared = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const band = Math.floor(y / 3);
      const shift = (((seed >> ((band * 3) % 24)) & 3) === 1 ? 1 : (((seed >> ((band * 5) % 24)) & 3) === 2 ? -1 : 0));
      for (let x = 0; x < w; x++) {
        if (!out[y * w + x]) continue;
        sheared[y * w + clamp(x + shift, 0, w - 1)] = 1;
      }
    }
    return sheared;
  }

  if (effect === "retro") {
    let ink = 0;
    for (let i = 0; i < out.length; i++) if (out[i]) ink++;
    if (ink < 14) return out;
    let dropped = 0;
    for (let y = 1; y < h - 1 && dropped < 2; y++) {
      for (let x = 1; x < w - 1 && dropped < 2; x++) {
        if (!out[y * w + x]) continue;
        const n4 = out[(y - 1) * w + x] + out[(y + 1) * w + x] + out[y * w + (x - 1)] + out[y * w + (x + 1)];
        if (n4 === 2 && ((seed + x * 17 + y * 31) % 19 === 0)) {
          out[y * w + x] = 0;
          dropped++;
        }
      }
    }
    return out;
  }

  if (effect === "horror") {
    const isCap = /^[A-Z]$/.test(ch);
    let maxOrigY = 0;
    for (let yy = h - 1; yy >= 0; yy--) {
      let rowHas = false;
      for (let xx = 0; xx < w; xx++) {
        if (out[yy * w + xx]) {
          rowHas = true;
          break;
        }
      }
      if (rowHas) {
        maxOrigY = yy;
        break;
      }
    }
    const dripLimitY = isCap ? maxOrigY : h - 1;
    for (let y = h - 3; y >= 2; y--) {
      const col = 2 + ((seed + y) % Math.max(2, w - 4));
      if (out[y * w + col] && !out[(y + 1) * w + col] && y + 1 <= dripLimitY) {
        out[(y + 1) * w + col] = 1;
        if (y + 2 <= dripLimitY && (seed & 1)) out[(y + 2) * w + col] = 1;
        break;
      }
    }
    let bites = 0;
    for (let y = 2; y < h - 2 && bites < 2; y++) {
      for (let x = 1; x < w - 1 && bites < 2; x++) {
        if (!out[y * w + x]) continue;
        const hPair = out[y * w + (x - 1)] && out[y * w + (x + 1)];
        if (hPair && ((seed + x * 13 + y * 29) % 23 === 0)) {
          out[y * w + x] = 0;
          bites++;
        }
      }
    }
    return out;
  }

  return out;
}

function shiftBitsLeft(bits, w, h, shift) {
  if (shift <= 0) return bits;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = shift; x < w; x++) out[y * w + (x - shift)] = bits[y * w + x];
  }
  return out;
}

// Pixel-exact voiced / semi-voiced marks ("#" = ink). Drawn after the kana body so that the
// two ticks of a dakuten and the hole of a handakuten stay readable at 12-16 px.
const KANA_MARK_PATTERNS = {
  dakuten: {
    large: [".#.#", "#.#."],
    small: ["#.#", "#.#"],
  },
  handakuten: {
    large: [".##.", "#..#", "#..#", ".##."],
    small: ["###", "#.#", "###"],
  },
};

function stampKanaMark(bits, w, h, kind) {
  const pats = KANA_MARK_PATTERNS[kind];
  if (!pats) return bits;
  const pat = h >= 14 && w >= 12 ? pats.large : pats.small;
  const mh = pat.length;
  const mw = pat[0].length;
  const markPx = [];
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      if (pat[y][x] === "#") markPx.push([x, y]);
    }
  }

  let minY = h, maxX = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (bits[y * w + x]) {
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
      }
    }
  }
  if (maxX < 0) minY = Math.floor(h * 0.25);

  // Pixels of the body that sit next to (or under) the mark at a given position.
  const conflicts = (x0, y0) => {
    let n = 0;
    for (const [mx, my] of markPx) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = x0 + mx + dx;
          const y = y0 + my + dy;
          if (x >= 0 && y >= 0 && x < w && y < h && bits[y * w + x]) n++;
        }
      }
    }
    return n;
  };

  const idealX = w - mw - (w >= 14 ? 1 : 0);
  const idealY = Math.max(0, minY - 1);
  let best = null;
  for (let y0 = 0; y0 <= Math.min(h - mh, minY + 1); y0++) {
    for (let x0 = Math.max(0, w - mw - 3); x0 <= w - mw; x0++) {
      const c = conflicts(x0, y0);
      const dist = Math.abs(x0 - idealX) + Math.abs(y0 - idealY) * 1.5;
      const score = c * 10 + dist;
      if (!best || score < best.score) best = { x0, y0, score };
    }
  }

  const out = Uint8Array.from(bits);
  // Keep a 1 px gap between the body and the mark.
  for (const [mx, my] of markPx) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = best.x0 + mx + dx;
        const y = best.y0 + my + dy;
        if (x >= 0 && y >= 0 && x < w && y < h) out[y * w + x] = 0;
      }
    }
  }
  for (const [mx, my] of markPx) out[(best.y0 + my) * w + best.x0 + mx] = 1;
  return out;
}

function measureMetrics(bits, w, h, ch, tracking, isKanji, proSpacing, isEdited) {
  let minX = w, minY = h, maxX = -1, maxY = -1, inkCount = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (bits[y * w + x]) {
        inkCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  let finalBits = bits;
  const code = ch.charCodeAt(0);
  const isWideChar = code > 0x7e;
  const spaceAdv = Math.max(3, Math.round(w * 0.42));

  if (proSpacing && !isEdited && !isKanji && isWideChar && inkCount > 0) {
    if (JP_PUNCT.has(ch) && minX >= 2) {
      const keepLeft = ch === "」" || ch === "』" ? 2 : 1;
      const sh = minX - keepLeft;
      if (sh > 0) {
        finalBits = shiftBitsLeft(bits, w, h, sh);
        minX -= sh;
        maxX -= sh;
      }
    } else if (minX >= 2 && w >= 12) {
      const sh = Math.min(minX - 1, Math.floor(minX * 0.4));
      if (sh > 0) {
        finalBits = shiftBitsLeft(bits, w, h, sh);
        minX -= sh;
        maxX -= sh;
      }
    }
  }

  let dwidth;
  if (!isWideChar) {
    dwidth = inkCount === 0 ? spaceAdv : Math.max(3, maxX + 1 + tracking);
  } else if (inkCount === 0) {
    dwidth = Math.max(6, Math.round(w * 0.65));
  } else if (isKanji || !proSpacing) {
    dwidth = Math.max(maxX + 1 + tracking, w);
  } else if (JP_PUNCT.has(ch)) {
    const padR = ch === "「" || ch === "『" ? 1 : tracking + 1;
    dwidth = clamp(maxX + 1 + padR, Math.round(w * 0.45), w);
  } else {
    const minKanaAdv = Math.round(w * 0.72);
    dwidth = clamp(maxX + 1 + tracking + (w >= 14 ? 1 : 0), minKanaAdv, Math.max(w, maxX + 1 + tracking));
  }

  return {
    bits: finalBits,
    inkCount,
    minX: inkCount > 0 ? minX : 0,
    minY: inkCount > 0 ? minY : 0,
    maxX: inkCount > 0 ? maxX : 0,
    maxY: inkCount > 0 ? maxY : 0,
    dwidth,
  };
}

function buildCharList(cfg, kanjiStore, opts = {}) {
  if (Array.isArray(opts.charSubset)) return [...opts.charSubset];
  if (typeof opts.charSubset === "string") return [...opts.charSubset];

  const seen = new Set(JP_ALL_CHARS);
  const list = [...JP_ALL_CHARS];
  if (cfg.includeKanji && kanjiStore) {
    for (const k of kanjiStore.chars) {
      if (!seen.has(k)) {
        seen.add(k);
        list.push(k);
      }
    }
  }
  for (const ch of cfg.extraChars || []) {
    if (ch && !seen.has(ch)) {
      seen.add(ch);
      list.push(ch);
    }
  }
  return list;
}

export function compileStudioFont(cfg, kanjiStore = null, opts = {}) {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const st = deriveStyleParams(cfg);
  const w = st.w;
  const h = st.h;
  const packSize = st.size;
  const chars = buildCharList(cfg, kanjiStore, opts);
  const customSkel = cfg.customSkeletons || {};
  const customPix = cfg.customPixels || {};
  const api = makeApi(w, h, chars, null, customSkel);
  const canvas = createMiniCanvas(w, h);
  const ctx = canvas.getContext("2d");
  const tracking = clamp(Math.round(cfg.tracking ?? 1), 0, 3);
  const proSpacing = cfg.proSpacing !== false;

  const basePadAsciiX = w <= 11 ? 1.0 : w <= 12 ? 1.35 : w <= 14 ? 1.65 : 2.0;
  const basePadJpX = w <= 12 ? 0.75 : w <= 14 ? 0.9 : 1.05;
  const basePadY = h <= 12 ? 0.65 : h <= 14 ? 0.78 : 0.9;

  const glyphs = {};
  for (const ch of chars) {
    let bits = null;
    const hasCustomPix = Array.isArray(customPix[ch]) && customPix[ch].length === w * h;
    const isKanjiChar = Boolean(kanjiStore && kanjiStore.charToIdx.has(ch));

    if (hasCustomPix) {
      bits = Uint8Array.from(customPix[ch], (v) => (v ? 1 : 0));
    } else if (typeof customPix[ch] === "string" && customPix[ch].length === w * h) {
      bits = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) bits[i] = customPix[ch][i] === "1" ? 1 : 0;
    } else if (isKanjiChar) {
      const rawBits = extractKanjiBits(kanjiStore, ch, packSize, st.kanjiStyle);
      bits = resampleKanjiBits(rawBits, packSize, packSize, w, h);
      if (st.wMaru >= 0.35 && h >= 14) bits = roundKanjiCorners(bits, w, h);
      if (cfg.thickness >= 1.12 || st.ornament === "shadow" || cfg.ornament === "shadow") {
        bits = thickenKanjiSafe(bits, w, h);
      } else if (cfg.thickness <= 0.84) {
        bits = thinKanjiSafe(bits, w, h);
      }
      if (st.slant >= 0.04) bits = shearBits(bits, w, h, st.slant);
      bits = applyEffectToBits(bits, w, h, ch, cfg.effect);
    } else {
      ctx.clearRect(0, 0, w, h);
      const isJp = ch.charCodeAt(0) > 0x7e;
      const isPunct = JP_PUNCT.has(ch);
      const isSmall = SMALL_KANA.has(ch);
      const denseAscii = Math.min(w, h) <= 12 && "#$&@*".includes(ch);
      const narrowDenseAscii = w <= 11 && "mMnNHW0".includes(ch);
      const ascCap = st.roundMode ? 1.18 : 1.28;
      const baseLw = isJp ? st.lineWidth : Math.min(st.lineWidth, h <= 12 ? 1.04 : h <= 14 ? 1.14 : ascCap);
      const compactDim = Math.min(w, h);
      const lw = isSmall
        ? baseLw * st.smallScale
        : denseAscii
          ? Math.min(baseLw, compactDim <= 11 ? 0.78 : 0.88)
          : narrowDenseAscii
            ? Math.min(baseLw, w <= 10 ? 0.74 : 0.80)
            : baseLw;

      const rawScaleX = Math.max(1, w - (isJp ? basePadJpX : basePadAsciiX) * 2);
      const rawScaleY = Math.max(1, h - basePadY * 2);
      const optMul = isJp && !isPunct ? st.kanaScale : 1.0;
      const scaleX = rawScaleX * optMul;
      const scaleY = rawScaleY * optMul;
      const offsetX = (isJp ? basePadJpX : basePadAsciiX) + (rawScaleX - scaleX) * 0.5;
      const offsetY = basePadY + (rawScaleY - scaleY) * 0.62;

      const markInfo = customSkel[ch] ? null : KANA_MARKS[ch];
      let strokes = api.getStrokes(ch);
      if (markInfo) strokes = strokes.slice(0, Math.max(0, strokes.length - markInfo.count));
      if (strokes.length > 0) {
        api.drawStrokes(ctx, strokes, {
          offsetX,
          offsetY,
          scaleX,
          scaleY,
          lineWidth: lw,
          contrast: isJp || !isSmall ? st.contrast : st.contrast * 0.5,
          uroko: isJp ? st.uroko : 0,
          serif: isJp ? 0 : st.serif,
          slant: st.slant,
          lineCap: st.lineCap,
          lineJoin: st.lineJoin,
          shadowX: st.shadowX,
          snap: false,
        });
      }

      const img = ctx.getImageData(0, 0, w, h).data;
      bits = new Uint8Array(w * h);
      const localThresh = (ch === "^" || ch === "…") ? Math.min(st.threshold, 94) : st.threshold;
      for (let i = 0; i < w * h; i++) {
        if (img[i * 4 + 3] >= localThresh) bits[i] = 1;
      }
      if (markInfo) bits = stampKanaMark(bits, w, h, markInfo.kind);
      bits = applyEffectToBits(bits, w, h, ch, cfg.effect);
    }

    glyphs[ch] = measureMetrics(
      bits, w, h, ch, tracking, isKanjiChar, proSpacing,
      hasCustomPix || typeof customPix[ch] === "string"
    );
  }

  const elapsedMs = Math.max(0.1, Number(((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0).toFixed(1)));
  return {
    meta: {
      mode: "stroke",
      charset: cfg.includeKanji ? "jp+kanji" : "jp",
      name: String(cfg.fontName || "My Pyxel Font"),
      author: String(cfg.author || ""),
      width: w,
      height: h,
      baseline: st.baseline,
      threshold: st.threshold,
      tracking,
      monospace: false,
    },
    chars,
    glyphs,
    elapsedMs,
    styleParams: st,
  };
}

export function evaluateStudioLint(cfg, kanjiStore = null) {
  const coreCompiled = compileStudioFont(cfg, null, { charSubset: JP_ALL_CHARS });
  const lint = lintFont(coreCompiled, null);

  if (cfg.includeKanji && kanjiStore) {
    const sample = ["勇", "者", "魔", "炎", "剣"];
    const kanjiCompiled = compileStudioFont(cfg, kanjiStore, { charSubset: sample });
    const emptyK = sample.filter((c) => !kanjiCompiled.glyphs[c] || kanjiCompiled.glyphs[c].inkCount === 0);
    if (emptyK.length > 0) {
      lint.items.unshift({
        level: "warn",
        code: "KANJI_EMPTY",
        message: `一部の漢字 (${emptyK.join(" ")}) が薄くなっています`,
        chars: emptyK,
        suggestion: "自動でお直しを押して太さを整えてください。",
      });
      lint.score = Math.max(0, lint.score - 12);
      lint.status = lint.score >= 95 ? "PASS" : "WARN";
    }
  }
  return { lint, coreCompiled };
}

export function autoOptimizeConfig(cfg, kanjiStore = null, opts = {}) {
  const quick = Boolean(opts.quick);
  const before = evaluateStudioLint(cfg, kanjiStore);
  if (before.lint.status === "PASS" && before.lint.score === 100) {
    return {
      cfg: cloneConfig(cfg),
      beforeScore: 100,
      afterScore: 100,
      improved: false,
      stage: 0,
      adjustNote: "",
      lint: before.lint,
    };
  }

  let bestCfg = cloneConfig(cfg);
  let bestLint = before.lint;
  let bestObj = -before.lint.score * 1000;
  let bestStage = 0;
  let bestNote = "";
  const seen = new Set();

  const normalizePatch = (ref, p) => ({
    thickness: clamp(Number((p.thickness ?? ref.thickness ?? 1.0).toFixed(2)), 0.72, 1.32),
    thresholdOffset: clamp(Math.round(p.thresholdOffset ?? ref.thresholdOffset ?? 0), -20, 22),
    smallScale: clamp(Number((p.smallScale ?? ref.smallScale ?? 0.82).toFixed(2)), 0.68, 0.94),
    kanaScale: clamp(Number((p.kanaScale ?? ref.kanaScale ?? 0.88).toFixed(2)), 0.80, 1.00),
    ornament: p.ornament ?? ref.ornament,
    effect: p.effect ?? ref.effect,
    moodX: clamp(Number((p.moodX ?? ref.moodX ?? 0.10).toFixed(3)), 0, 1),
    moodY: clamp(Number((p.moodY ?? ref.moodY ?? 0.10).toFixed(3)), 0, 1),
  });

  const makeKey = (base, p) =>
    `${p.moodX}|${p.moodY}|${p.thickness}|${p.thresholdOffset}|${p.smallScale}|${p.kanaScale}|${p.ornament}|${p.effect}|${Object.keys(base.customPixels || {}).length}|${Object.keys(base.customSkeletons || {}).length}`;

  const tryCandidates = (base, rawPatches, stageNum, stageNote) => {
    for (const raw of rawPatches) {
      const patch = normalizePatch(base, raw);
      const key = makeKey(base, patch);
      if (seen.has(key)) continue;
      seen.add(key);

      const cand = cloneConfig(base);
      Object.assign(cand, patch);
      const { lint } = evaluateStudioLint(cand, kanjiStore);
      const penalty =
        Math.abs(cand.thickness - cfg.thickness) * 35 +
        Math.abs((cand.thresholdOffset || 0) - (cfg.thresholdOffset || 0)) * 0.8 +
        Math.abs((cand.kanaScale ?? 0.88) - (cfg.kanaScale ?? 0.88)) * 12 +
        Math.abs((cand.smallScale ?? 0.82) - (cfg.smallScale ?? 0.82)) * 8 +
        (cand.ornament !== cfg.ornament ? 25 : 0) +
        (cand.effect !== cfg.effect ? 30 : 0) +
        (Math.hypot(cand.moodX - cfg.moodX, cand.moodY - cfg.moodY) * 40);
      const obj = -lint.score * 1000 + penalty;
      if (obj < bestObj) {
        bestObj = obj;
        bestCfg = cand;
        bestLint = lint;
        bestStage = stageNum;
        bestNote = stageNote;
      }
      if (lint.score === 100) {
        return {
          cfg: cand,
          beforeScore: before.lint.score,
          afterScore: 100,
          improved: true,
          stage: stageNum,
          adjustNote: stageNote,
          lint,
        };
      }
    }
    return null;
  };

  const runStages1to3 = (base, noteOverride = "") => {
    const baseEval = base === cfg ? before.lint : evaluateStudioLint(base, kanjiStore).lint;
    if (baseEval.score === 100) {
      return {
        cfg: base,
        beforeScore: before.lint.score,
        afterScore: 100,
        improved: true,
        stage: noteOverride ? 4 : 1,
        adjustNote: noteOverride || "設定バランスを調整",
        lint: baseEval,
      };
    }

    const codes = new Set(baseEval.items.filter((i) => i.level !== "ok").map((i) => i.code));
    const needsThinner =
      codes.has("INK_BLOB") ||
      codes.has("COUNTER_COLLAPSED") ||
      codes.has("DAKUTEN_MERGED") ||
      codes.has("DOT_SEPARATION");
    const needsThicker =
      codes.has("INK_THIN") ||
      codes.has("EMPTY_GLYPHS") ||
      codes.has("KANJI_EMPTY") ||
      codes.has("XHEIGHT_COLLAPSE") ||
      codes.has("STRAY_FRAGMENT");

    const curTh = base.thickness ?? 1.0;
    const curTho = base.thresholdOffset || 0;
    const curSs = base.smallScale ?? 0.82;
    const curKs = base.kanaScale ?? 0.88;

    // Stage 1: Preserve mood, ornament, effect, and custom glyphs
    const stage1 = [];
    if (needsThinner && !needsThicker) {
      stage1.push(
        { thickness: curTh - 0.12, thresholdOffset: curTho + 6, smallScale: 0.78, kanaScale: Math.max(0.88, curKs) },
        { thickness: curTh - 0.22, thresholdOffset: curTho + 12, smallScale: 0.74, kanaScale: Math.max(0.90, curKs) },
        { thickness: 0.94, thresholdOffset: 4, smallScale: 0.76, kanaScale: 0.92 },
        { thickness: 0.88, thresholdOffset: 8, smallScale: 0.76, kanaScale: 0.94 },
        { thickness: 0.86, thresholdOffset: -6, smallScale: 0.76, kanaScale: 0.90 },
        { thickness: 0.80, thresholdOffset: -10, smallScale: 0.72, kanaScale: 0.88 },
        { thickness: 0.82, thresholdOffset: 12, smallScale: 0.74, kanaScale: 0.96 },
        { thickness: 0.74, thresholdOffset: 16, smallScale: 0.74, kanaScale: 0.98 }
      );
    } else if (needsThicker && !needsThinner) {
      stage1.push(
        { thickness: curTh + 0.12, thresholdOffset: curTho - 8, smallScale: 0.84, kanaScale: Math.max(0.90, curKs) },
        { thickness: 1.06, thresholdOffset: -8, smallScale: 0.84, kanaScale: 0.94 },
        { thickness: 1.14, thresholdOffset: -14, smallScale: 0.86, kanaScale: 0.96 },
        { thickness: 0.98, thresholdOffset: -8, smallScale: 0.82, kanaScale: 0.90 },
        { thickness: 0.86, thresholdOffset: -6, smallScale: 0.76, kanaScale: 0.90 },
        { thickness: 0.80, thresholdOffset: -10, smallScale: 0.72, kanaScale: 0.88 }
      );
    } else {
      stage1.push(
        { thickness: 0.96, thresholdOffset: 0, smallScale: 0.78, kanaScale: 0.90 },
        { thickness: 0.90, thresholdOffset: 6, smallScale: 0.76, kanaScale: 0.92 },
        { thickness: 1.02, thresholdOffset: -6, smallScale: 0.82, kanaScale: 0.92 },
        { thickness: 0.86, thresholdOffset: -6, smallScale: 0.76, kanaScale: 0.90 },
        { thickness: 0.80, thresholdOffset: -10, smallScale: 0.72, kanaScale: 0.88 },
        { thickness: 0.84, thresholdOffset: 10, smallScale: 0.74, kanaScale: 0.96 },
        { thickness: 0.94, thresholdOffset: -4, smallScale: 0.80, kanaScale: 0.94 }
      );
    }

    const thVals = [curTh, 0.74, 0.82, 0.88, 0.94, 1.00, 1.06, 1.14];
    const thoVals = [curTho, -14, -8, -4, 0, 4, 8, 14, 20];
    const ssVals = [curSs, 0.74, 0.80, 0.86];
    const ksVals = [clamp(curKs, 0.82, 0.98), 0.90, 0.96];

    const grid1 = [];
    for (const th of thVals) {
      for (const tho of thoVals) {
        for (const ss of ssVals) {
          for (const ks of ksVals) {
            let dirBonus = 0;
            if (needsThinner && !needsThicker && th > curTh + 0.04) dirBonus += 18;
            if (needsThicker && !needsThinner && th < curTh - 0.04) dirBonus += 18;
            const dist =
              Math.abs(th - curTh) * 35 +
              Math.abs(tho - curTho) * 0.8 +
              Math.abs(ks - curKs) * 12 +
              Math.abs(ss - curSs) * 8 +
              dirBonus;
            grid1.push({ dist, thickness: th, thresholdOffset: tho, smallScale: ss, kanaScale: ks });
          }
        }
      }
    }
    grid1.sort((a, b) => a.dist - b.dist);
    const maxGrid1 = quick ? 16 : 36;
    for (let i = 0; i < grid1.length && stage1.length < maxGrid1 + 6; i++) {
      stage1.push(grid1[i]);
    }

    const hit1 = tryCandidates(base, stage1, 1, noteOverride || "太さ・しきい値を調整しました");
    if (hit1) return hit1;
    if (quick) return null;

    const compactPairs = [
      { thickness: 0.98, thresholdOffset: 0, smallScale: 0.80, kanaScale: 0.90 },
      { thickness: 0.92, thresholdOffset: 4, smallScale: 0.78, kanaScale: 0.92 },
      { thickness: 0.86, thresholdOffset: -6, smallScale: 0.76, kanaScale: 0.90 },
      { thickness: 0.80, thresholdOffset: -10, smallScale: 0.72, kanaScale: 0.88 },
      { thickness: 0.84, thresholdOffset: 8, smallScale: 0.76, kanaScale: 0.94 },
      { thickness: 1.04, thresholdOffset: -6, smallScale: 0.82, kanaScale: 0.92 },
      { thickness: 0.76, thresholdOffset: 12, smallScale: 0.74, kanaScale: 0.96 },
      { thickness: 1.10, thresholdOffset: -10, smallScale: 0.84, kanaScale: 0.94 },
    ];

    // Stage 2: Relax ornament if needed
    if (base.ornament !== "none") {
      const altOrns = base.ornament === "uroko" ? ["serif", "none"] : ["none"];
      const stage2 = [];
      for (const orn of altOrns) {
        for (const p of compactPairs) {
          stage2.push({ ...p, ornament: orn });
        }
      }
      const hit2 = tryCandidates(base, stage2, 2, noteOverride || "読みやすさ優先で「かざり」を調整しました");
      if (hit2) return hit2;
    }

    // Stage 3: Relax effect if needed
    if (base.effect !== "none") {
      const stage3 = [];
      for (const orn of base.ornament !== "none" ? [base.ornament, "none"] : ["none"]) {
        for (const p of compactPairs) {
          stage3.push({ ...p, ornament: orn, effect: "none" });
        }
      }
      const hit3 = tryCandidates(base, stage3, 3, noteOverride || "読みやすさ優先で「あそび加工」を調整しました");
      if (hit3) return hit3;
    }

    return null;
  };

  const directHit = runStages1to3(cfg);
  if (directHit) return directHit;

  // Stage 4: Repair broken customPixels / customSkeletons entries or extreme mood
  if (!quick) {
    const badChars = new Set();
    for (const item of [...before.lint.items, ...bestLint.items]) {
      if (item.level === "ok" || !Array.isArray(item.chars)) continue;
      for (const c of item.chars) badChars.add(c);
    }
    const customPixKeys = Object.keys(cfg.customPixels || {});
    const customSkelKeys = Object.keys(cfg.customSkeletons || {});
    const offendingKeys = new Set([
      ...customPixKeys.filter((c) => badChars.has(c)),
      ...customSkelKeys.filter((c) => badChars.has(c)),
    ]);

    if (offendingKeys.size > 0) {
      const cleaned = cloneConfig(cfg);
      for (const k of offendingKeys) {
        delete cleaned.customPixels[k];
        delete cleaned.customSkeletons[k];
      }
      const hit4a = runStages1to3(cleaned, "崩れていた個別文字を修復しました");
      if (hit4a) return hit4a;
    }

    // Pull mood halfway toward clean Mincho balance & finally clean defaults
    const rescueBase = offendingKeys.size > 0 ? cloneConfig(cfg) : cloneConfig(cfg);
    if (offendingKeys.size > 0) {
      for (const k of offendingKeys) {
        delete rescueBase.customPixels[k];
        delete rescueBase.customSkeletons[k];
      }
    }
    const halfX = Number(((cfg.moodX + 0.10) * 0.5).toFixed(3));
    const halfY = Number(((cfg.moodY + 0.10) * 0.5).toFixed(3));
    const stage4b = [
      { moodX: halfX, moodY: halfY, thickness: 1.0, thresholdOffset: 0, kanaScale: 0.90, smallScale: 0.80, ornament: "none", effect: "none" },
      { moodX: halfX, moodY: halfY, thickness: 0.88, thresholdOffset: 6, kanaScale: 0.92, smallScale: 0.78, ornament: "none", effect: "none" },
      { moodX: halfX, moodY: halfY, thickness: 0.86, thresholdOffset: -6, kanaScale: 0.90, smallScale: 0.76, ornament: "none", effect: "none" },
      { moodX: halfX, moodY: halfY, thickness: 0.80, thresholdOffset: -10, kanaScale: 0.88, smallScale: 0.72, ornament: "none", effect: "none" },
      { moodX: 0.10, moodY: 0.10, thickness: 1.0, thresholdOffset: 0, kanaScale: 0.90, smallScale: 0.80, ornament: "none", effect: "none" },
      { moodX: 0.10, moodY: 0.10, thickness: 0.88, thresholdOffset: 6, kanaScale: 0.92, smallScale: 0.78, ornament: "none", effect: "none" },
      { moodX: 0.10, moodY: 0.10, thickness: 0.86, thresholdOffset: -6, kanaScale: 0.90, smallScale: 0.76, ornament: "none", effect: "none" },
      { moodX: 0.10, moodY: 0.10, thickness: 0.80, thresholdOffset: -10, kanaScale: 0.88, smallScale: 0.72, ornament: "none", effect: "none" },
    ];
    const hit4b = tryCandidates(rescueBase, stage4b, 4, "見やすいバランスに全体を自動調整しました");
    if (hit4b) return hit4b;
  }

  return {
    cfg: bestCfg,
    beforeScore: before.lint.score,
    afterScore: bestLint.score,
    improved: bestLint.score > before.lint.score,
    stage: bestStage,
    adjustNote: bestNote,
    lint: bestLint,
  };
}
