// SPDX-License-Identifier: MIT
// Pyxel Font Studio — Copyright (c) 2026 haruka_apps
const CONFUSABLE_PAIRS = [
  ["0", "O"],
  ["1", "l"],
  ["1", "I"],
  ["I", "l"],
  ["5", "S"],
  ["8", "B"],
  ["c", "C"],
  ["o", "O"],
  ["s", "S"],
  ["v", "V"],
  ["x", "X"],
  ["z", "Z"],
];

const KANA_CONFUSABLE_PAIRS = [
  ["シ", "ツ"],
  ["ソ", "ン"],
  ["ア", "マ"],
  ["ク", "ワ"],
  ["ウ", "ワ"],
  ["ぬ", "め"],
  ["ね", "れ"],
  ["わ", "れ"],
  ["は", "ほ"],
  ["る", "ろ"],
];

const VOICED_KANA_PAIRS = [
  ["か", "が"], ["き", "ぎ"], ["く", "ぐ"], ["け", "げ"], ["こ", "ご"],
  ["さ", "ざ"], ["し", "じ"], ["す", "ず"], ["せ", "ぜ"], ["そ", "ぞ"],
  ["た", "だ"], ["ち", "ぢ"], ["つ", "づ"], ["て", "で"], ["と", "ど"],
  ["は", "ば"], ["ひ", "び"], ["ふ", "ぶ"], ["へ", "べ"], ["ほ", "ぼ"],
  ["は", "ぱ"], ["ひ", "ぴ"], ["ふ", "ぷ"], ["へ", "ぺ"], ["ほ", "ぽ"],
  ["カ", "ガ"], ["キ", "ギ"], ["ク", "グ"], ["ケ", "ゲ"], ["コ", "ゴ"],
  ["サ", "ザ"], ["シ", "ジ"], ["ス", "ズ"], ["セ", "ゼ"], ["ソ", "ゾ"],
  ["タ", "ダ"], ["チ", "ヂ"], ["ツ", "ヅ"], ["テ", "デ"], ["ト", "ド"],
  ["ハ", "バ"], ["ヒ", "ビ"], ["フ", "ブ"], ["ヘ", "ベ"], ["ホ", "ボ"],
  ["ハ", "パ"], ["ヒ", "ピ"], ["フ", "プ"], ["ヘ", "ペ"], ["ホ", "ポ"],
];

const COUNTER_CHARS_BASE = ["0", "6", "8", "9", "A", "B", "D", "O", "P", "Q", "R"];
const COUNTER_CHARS_LOWER = ["a", "b", "d", "e", "o", "p", "q"];
const COUNTER_CHARS_KANA = ["あ", "お", "の", "ぬ", "ね", "め", "ほ", "ロ"];
const XHEIGHT_CHARS = ["a", "c", "e", "m", "n", "o", "r", "s", "u", "v", "w", "x", "z"];
const CAPS_BASELINE_SAMPLE = ["A", "E", "H", "M", "T", "Z"];
const DESCENDER_SAMPLE = ["g", "j", "p", "q", "y"];
const DOT_CHARS = ["i", "j", "!", "?"];
const LIGHT_PUNCT = new Set([" ", "\u3000", ".", ",", ":", ";", "'", "`", "\"", "-", "_", "|", "!", "！", "^", "~", "、", "。", "・", "ー", "゛", "゜", "i", "l"]);
const MULTI_COMPONENT_ALLOWED = new Set([" ", "\u3000", "i", "j", "!", "?", "！", "？", "…", "『", "』", "〜", ":", ";", "\"", "=", "%", "*", "#", "~", "^", "っ", "ッ"]);
const VOICED_SET = new Set(VOICED_KANA_PAIRS.map((p) => p[1]).concat(["ゔ", "ヴ"]));

function sameBits(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function hammingDistance(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diff++;
  }
  return diff;
}

function countInkBands(bits, w, h) {
  let bands = 0;
  let prevOn = false;
  for (let y = 0; y < h; y++) {
    let rowOn = false;
    for (let x = 0; x < w; x++) {
      if (bits[y * w + x]) {
        rowOn = true;
        break;
      }
    }
    if (rowOn && !prevOn) bands++;
    prevOn = rowOn;
  }
  return bands;
}

function hasInternalEmptyRow(bits, w, h, minY, maxY) {
  if (minY < 0 || maxY <= minY + 1) return false;
  for (let y = minY + 1; y < maxY; y++) {
    let empty = true;
    for (let x = 0; x < w; x++) {
      if (bits[y * w + x]) {
        empty = false;
        break;
      }
    }
    if (empty) return true;
  }
  return false;
}

/**
 * Counts enclosed background holes (4-connected regions not reaching the padded border).
 */
export function countHoles(bits, w, h) {
  if (!bits || w <= 0 || h <= 0) return 0;
  const pw = w + 2;
  const ph = h + 2;
  const vis = new Uint8Array(pw * ph);
  const queue = [0];
  vis[0] = 1;

  for (let qi = 0; qi < queue.length; qi++) {
    const idx = queue[qi];
    const x = idx % pw;
    const y = (idx / pw) | 0;
    const neighbors = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || nx >= pw || ny < 0 || ny >= ph) continue;
      const nidx = ny * pw + nx;
      if (vis[nidx]) continue;
      const isInk = nx >= 1 && nx <= w && ny >= 1 && ny <= h && bits[(ny - 1) * w + (nx - 1)];
      if (!isInk) {
        vis[nidx] = 1;
        queue.push(nidx);
      }
    }
  }

  let holes = 0;
  for (let y = 1; y <= h; y++) {
    for (let x = 1; x <= w; x++) {
      const idx = y * pw + x;
      if (vis[idx] || bits[(y - 1) * w + (x - 1)]) continue;
      holes++;
      const hq = [idx];
      vis[idx] = 1;
      for (let qi = 0; qi < hq.length; qi++) {
        const cur = hq[qi];
        const cx = cur % pw;
        const cy = (cur / pw) | 0;
        const neighbors = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < 1 || nx > w || ny < 1 || ny > h) continue;
          const nidx = ny * pw + nx;
          if (!vis[nidx] && !bits[(ny - 1) * w + (nx - 1)]) {
            vis[nidx] = 1;
            hq.push(nidx);
          }
        }
      }
    }
  }
  return holes;
}

/**
 * Counts 8-connected foreground ink components and detects tiny 1px isolated dust.
 */
export function analyzeForegroundComponents(bits, w, h) {
  if (!bits || w <= 0 || h <= 0) return { count: 0, tinyCount: 0 };
  const vis = new Uint8Array(w * h);
  let count = 0;
  let tinyCount = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const start = y * w + x;
      if (!bits[start] || vis[start]) continue;
      count++;
      let size = 0;
      const q = [start];
      vis[start] = 1;
      for (let qi = 0; qi < q.length; qi++) {
        const cur = q[qi];
        size++;
        const cx = cur % w;
        const cy = (cur / w) | 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const nidx = ny * w + nx;
            if (bits[nidx] && !vis[nidx]) {
              vis[nidx] = 1;
              q.push(nidx);
            }
          }
        }
      }
      if (size === 1) tinyCount++;
    }
  }
  return { count, tinyCount };
}

export function countFgComponents(bits, w, h) {
  return analyzeForegroundComponents(bits, w, h).count;
}

export function hasTinyDetachedDust(bits, w, h) {
  const { count, tinyCount } = analyzeForegroundComponents(bits, w, h);
  return count >= 2 && tinyCount > 0;
}

/**
 * Automated Pyxel-3-aware Font Linter:
 * - Topology hole checks (Way A + Way B Kana/Kanji)
 * - Case-folding-aware confusable & dot checks for base BDFs
 * - Lowercase x-height / top-cut detection
 * - Japanese dakuten/handakuten preservation & kana collision checks
 * - Canvas clipping & stray dust checks
 */
export function lintFont(compiled, baseFont = null) {
  const { meta, chars, glyphs } = compiled;
  const w = meta.width;
  const h = meta.height;
  const area = w * h;
  const items = [];

  // 1. Pyxel 3 BDF size cap (<= 32x32)
  if (w > 32 || h > 32) {
    items.push({
      level: "error",
      code: "PYXEL_SIZE_LIMIT",
      message: `サイズ ${w}x${h} が Pyxel 3 の BDF 上限 (32x32) を超えています。`,
      chars: [],
      suggestion: "width と height を 32 以下（縁取り併用時は 30 以下）に下げてください。",
    });
  } else if (w > 30 || h > 30) {
    items.push({
      level: "warn",
      code: "OUTLINE_SIZE_LIMIT",
      message: `本体 ${w}x${h} は OK ですが、縁取り (+2px) が ${w + 2}x${h + 2} になり 32x32 上限を超えます。`,
      chars: [],
      suggestion: "2 層縁取りを使う場合は width/height を 30 以下にしてください。",
    });
  } else {
    items.push({
      level: "ok",
      code: "PYXEL_SIZE_OK",
      message: `Pyxel BDF サイズ適合 (${w}x${h} / 縁取り ${w + 2}x${h + 2} <= 32x32)`,
      chars: [],
    });
  }

  // 2. Empty printable glyphs check (excluding space)
  const emptyChars = [];
  for (const ch of chars) {
    if (ch === " " || ch === "\u3000") continue;
    if (!glyphs[ch] || glyphs[ch].inkCount === 0) {
      emptyChars.push(ch);
    }
  }
  if (emptyChars.length > 0) {
    items.push({
      level: "error",
      code: "EMPTY_GLYPHS",
      message: `空白になっている印字文字が ${emptyChars.length} 件あります: ${emptyChars.slice(0, 12).join(" ")}`,
      chars: emptyChars,
      suggestion: "threshold を下げるか、drawStrokes/drawBaseGlyph の描画位置と太さを見直してください。",
    });
  }

  // Detect whether base BDF intentionally folds lowercase into uppercase (e.g. Famicom-style haruka_apps_8)
  const baseCaseFolded = Boolean(
    meta.mode === "bdf" &&
    baseFont &&
    baseFont.glyphs &&
    baseFont.glyphs.a &&
    baseFont.glyphs.A &&
    sameBits(baseFont.glyphs.a.bits, baseFont.glyphs.A.bits)
  );

  // 3. Smart Confusable character collision check
  const collisions = [];
  let baseCaseFoldSkipped = 0;
  for (const [a, b] of CONFUSABLE_PAIRS) {
    if (!glyphs[a] || !glyphs[b]) continue;
    if (!sameBits(glyphs[a].bits, glyphs[b].bits)) continue;
    if (
      meta.mode === "bdf" &&
      baseFont &&
      baseFont.glyphs &&
      baseFont.glyphs[a] &&
      baseFont.glyphs[b] &&
      sameBits(baseFont.glyphs[a].bits, baseFont.glyphs[b].bits)
    ) {
      baseCaseFoldSkipped++;
      continue;
    }
    collisions.push(`${a}/${b}`);
  }
  if (collisions.length > 0) {
    items.push({
      level: "warn",
      code: "CONFUSABLE_COLLISION",
      message: `見分けがつかない文字ペアがあります (${collisions.join(", ")})`,
      chars: collisions.flatMap((p) => p.split("/")),
      suggestion: "0 に斜線を入れる・I/l/1 を描き分ける・大文字/小文字の差別化を行ってください。",
    });
  } else if (baseCaseFolded && baseCaseFoldSkipped > 0) {
    items.push({
      level: "ok",
      code: "BASE_CASEFOLD_OK",
      message: `ベース BDF の大文字統一仕様 (${baseCaseFoldSkipped} ペア) を維持しつつ識別性を確保`,
      chars: [],
    });
  }

  // 4. Ink density (collapsed counters / too sparse)
  const blobbed = [];
  const tooThin = [];
  for (const ch of chars) {
    const g = glyphs[ch];
    if (!g || ch === " " || ch === "\u3000" || g.inkCount === 0) continue;
    const ratio = g.inkCount / area;
    const bboxW = Math.max(1, g.maxX - g.minX + 1);
    const bboxH = Math.max(1, g.maxY - g.minY + 1);
    const bboxFill = g.inkCount / (bboxW * bboxH);
    const isBlob = meta.mode === "bdf"
      ? (ratio > 0.78 || (bboxW >= 6 && bboxH >= 6 && bboxFill > 0.78))
      : (ratio > 0.78 || (bboxW >= 5 && bboxH >= 5 && bboxFill > (bboxW <= 6 || bboxH <= 6 ? 0.78 : 0.68)));
    if (isBlob) {
      blobbed.push(ch);
    } else if (!LIGHT_PUNCT.has(ch) && ratio < 0.04) {
      tooThin.push(ch);
    } else if (LIGHT_PUNCT.has(ch) && ch !== "." && ch !== "," && ch !== "'" && ch !== "`" && ch !== "、" && ch !== "。" && ch !== "・" && g.inkCount < 2) {
      tooThin.push(ch);
    }
  }
  if (blobbed.length > 0) {
    items.push({
      level: "warn",
      code: "INK_BLOB",
      message: `塗りつぶれ気味 (高密度) が ${blobbed.length} 文字: ${blobbed.slice(0, 12).join(" ")}`,
      chars: blobbed,
      suggestion: "線の太さ (lineWidth / boldX / boldY) を少し抑えるか threshold を上げてください。",
    });
  }
  if (tooThin.length > 0) {
    items.push({
      level: "warn",
      code: "INK_THIN",
      message: `線が細すぎ (4%未満) が ${tooThin.length} 文字: ${tooThin.slice(0, 12).join(" ")}`,
      chars: tooThin,
      suggestion: "線幅を増やすか threshold を下げてください。",
    });
  }

  // 5. Smart Dot separation check (i, j, !, ?)
  const dotIssueChars = [];
  for (const ch of DOT_CHARS) {
    const g = glyphs[ch];
    if (!g || g.inkCount === 0) continue;
    if (meta.mode === "bdf" && baseFont && baseFont.glyphs && baseFont.glyphs[ch]) {
      const bg = baseFont.glyphs[ch];
      if (countInkBands(bg.bits, bg.width, bg.height) < 2) continue;
    }
    if (countInkBands(g.bits, w, h) < 2) {
      dotIssueChars.push(ch);
    }
  }
  if (dotIssueChars.length > 0) {
    items.push({
      level: "warn",
      code: "DOT_SEPARATION",
      message: `点と本体が繋がったか点が消えている文字があります: ${dotIssueChars.join(" ")}`,
      chars: dotIssueChars,
      suggestion: "boldY や lineWidth を下げるか threshold を上げて点と本体の隙間を残してください。",
    });
  }

  const hasJapanese = chars.some((c) => c.charCodeAt(0) >= 0x3040);

  // 6. Way A Topology: Counter holes preserved (ASCII + Japanese Kana when h >= 14)
  if (meta.mode !== "bdf" && h >= 10) {
    let holeTargets = h >= 12 ? COUNTER_CHARS_BASE.concat(COUNTER_CHARS_LOWER) : COUNTER_CHARS_BASE;
    if (hasJapanese && h >= 14) holeTargets = holeTargets.concat(COUNTER_CHARS_KANA);
    const lostCounters = [];
    for (const ch of holeTargets) {
      const g = glyphs[ch];
      if (!g || g.inkCount === 0) continue;
      if (hasInternalEmptyRow(g.bits, w, h, g.minY, g.maxY)) continue; // intentional horizontal slit
      const bboxW = Math.max(1, g.maxX - g.minX + 1);
      const bboxH = Math.max(1, g.maxY - g.minY + 1);
      const bboxFill = g.inkCount / (bboxW * bboxH);
      if (countHoles(g.bits, w, h) === 0 && bboxFill >= 0.56) {
        lostCounters.push(ch);
      }
    }
    if (lostCounters.length >= 2 || (lostCounters.length === 1 && (h >= 14 || lostCounters[0] !== "e"))) {
      items.push({
        level: "warn",
        code: "COUNTER_COLLAPSED",
        message: `文字内部の穴 (カウンター) が潰れています (${lostCounters.length} 文字): ${lostCounters.slice(0, 12).join(" ")}`,
        chars: lostCounters,
        suggestion: "過密文字の lineWidth を細くする・pad を整える・threshold を上げて内側の白抜きを復元してください。",
      });
    }
  }

  // 7. Way A Topology: Lowercase x-height collapse / upper-cut / mid-slit severing check
  if (meta.mode !== "bdf" && h >= 10) {
    const minExpectedH = Math.max(3, Math.floor(h * 0.38));
    const maxLowMinY = Math.ceil(meta.baseline * 0.62);
    const collapsed = [];
    for (const ch of XHEIGHT_CHARS) {
      const g = glyphs[ch];
      if (!g || g.inkCount === 0) continue;
      const inkH = g.maxY - g.minY + 1;
      const severed = hasInternalEmptyRow(g.bits, w, h, g.minY, g.maxY);
      if (inkH <= minExpectedH || g.minY > maxLowMinY || severed) {
        collapsed.push(ch);
      }
    }
    if (collapsed.length >= 3) {
      items.push({
        level: "warn",
        code: "XHEIGHT_COLLAPSE",
        message: `小文字の高さ不足／上端欠け・分断が ${collapsed.length} 文字あります: ${collapsed.slice(0, 12).join(" ")}`,
        chars: collapsed,
        suggestion: "スリット加工等を小文字から除外するか (/^[A-Z0-9]$/)、小文字の描画位置・scaleY を広げてください。",
      });
    }
  }

  // 8. Way B Topology: Preserve holes from base BDF (ASCII + Kana + Kanji)
  if (meta.mode === "bdf" && baseFont && baseFont.glyphs) {
    const bdfLost = [];
    for (const ch of chars) {
      const bg = baseFont.glyphs[ch];
      const g = glyphs[ch];
      if (!bg || !g || g.inkCount === 0) continue;
      if (hasInternalEmptyRow(g.bits, w, h, g.minY, g.maxY)) continue; // intentional slit
      let baseInk = 0;
      for (let i = 0; i < bg.bits.length; i++) if (bg.bits[i]) baseInk++;
      if (baseInk < 10) continue; // skip tiny 3x3 punctuation rings like 。/゜
      const baseHoles = countHoles(bg.bits, bg.width, bg.height);
      if (baseHoles > 0) {
        const outHoles = countHoles(g.bits, w, h);
        if (outHoles < baseHoles) {
          bdfLost.push(ch);
        }
      }
    }
    if (bdfLost.length >= 2) {
      items.push({
        level: "warn",
        code: "BDF_COUNTER_LOST",
        message: `元 BDF にあった穴 (白抜き) が ${bdfLost.length} 文字で潰れています: ${bdfLost.slice(0, 12).join(" ")}`,
        chars: bdfLost,
        suggestion: "boldX/boldY を弱める・canvas の width/height を拡大する・threshold を調整して穴を保ってください。",
      });
    }
  }

  // 9. Japanese: Dakuten / Handakuten merged or lost (Way A & Way B)
  if (hasJapanese) {
    const mergedDakuten = [];
    const upperXStart = Math.floor(w * 0.55);
    const upperYEnd = Math.floor(h * 0.48);
    for (const [unvoiced, voiced] of VOICED_KANA_PAIRS) {
      const gu = glyphs[unvoiced];
      const gv = glyphs[voiced];
      if (!gu || !gv) continue;
      if (meta.mode === "bdf" && baseFont && baseFont.glyphs) {
        const bgu = baseFont.glyphs[unvoiced];
        const bgv = baseFont.glyphs[voiced];
        if (!bgu || !bgv || sameBits(bgu.bits, bgv.bits)) continue;
      }

      if (sameBits(gu.bits, gv.bits)) {
        mergedDakuten.push(voiced);
        continue;
      }

      let upperDiff = 0;
      for (let y = 0; y <= upperYEnd; y++) {
        for (let x = upperXStart; x < w; x++) {
          if (gu.bits[y * w + x] !== gv.bits[y * w + x]) upperDiff++;
        }
      }
      const bboxW = Math.max(1, gv.maxX - gv.minX + 1);
      const bboxH = Math.max(1, gv.maxY - gv.minY + 1);
      const bboxFill = gv.inkCount / (bboxW * bboxH);
      if (upperDiff === 0 || bboxFill > 0.80) {
        mergedDakuten.push(voiced);
      }
    }
    if (mergedDakuten.length >= 2) {
      items.push({
        level: "warn",
        code: "DAKUTEN_MERGED",
        message: `濁点・半濁点の判別が潰れているか欠けています (${mergedDakuten.length} 文字): ${mergedDakuten.slice(0, 12).join(" ")}`,
        chars: mergedDakuten,
        suggestion: "太さ (lineWidth / boldX / boldY) を抑えるか余白・width を見直して右上の濁点を分離してください。",
      });
    }
  }

  // 10. Japanese: Confusable Kana pairs collision (Way A & Way B)
  if (hasJapanese) {
    const kanaCol = [];
    for (const [a, b] of KANA_CONFUSABLE_PAIRS) {
      const ga = glyphs[a];
      const gb = glyphs[b];
      if (!ga || !gb) continue;
      if (meta.mode === "bdf" && baseFont && baseFont.glyphs && baseFont.glyphs[a] && baseFont.glyphs[b]) {
        if (hammingDistance(baseFont.glyphs[a].bits, baseFont.glyphs[b].bits) <= 1) continue;
      }
      if (hammingDistance(ga.bits, gb.bits) <= 1) {
        kanaCol.push(`${a}/${b}`);
      }
    }
    if (kanaCol.length > 0) {
      items.push({
        level: "warn",
        code: "KANA_COLLISION",
        message: `似た仮名文字の判別が失われています (${kanaCol.join(", ")})`,
        chars: kanaCol.flatMap((p) => p.split("/")),
        suggestion: "斜体・変形量を抑えるか、個別文字の骨格・ドットを微調整してください。",
      });
    }
  }

  // 11. Way B Canvas Edge Clipping detection
  if (meta.mode === "bdf" && baseFont && baseFont.glyphs) {
    const clipped = [];
    const nonSpace = chars.filter((c) => c !== " " && c !== "\u3000" && glyphs[c] && glyphs[c].inkCount > 0);
    for (const ch of nonSpace) {
      const g = glyphs[ch];
      const bg = baseFont.glyphs[ch];
      if (!bg) continue;
      const hitsBorder = g.maxX === w - 1 || g.maxY === h - 1;
      if (!hitsBorder) continue;
      // Check if base glyph wasn't already empty or heavily scaled, and transformed ink shrunk or slammed right edge
      const scaleArea = (w / Math.max(1, bg.width)) * (h / Math.max(1, bg.height));
      let baseInk = 0;
      for (let i = 0; i < bg.bits.length; i++) if (bg.bits[i]) baseInk++;
      const expectedMin = baseInk * scaleArea * 0.72;
      if (g.maxX === w - 1 && (g.inkCount < expectedMin || g.minX === 0)) {
        clipped.push(ch);
      } else if (g.maxY === h - 1 && g.inkCount < expectedMin) {
        clipped.push(ch);
      }
    }
    if (clipped.length >= Math.max(5, Math.floor(nonSpace.length * 0.08))) {
      items.push({
        level: "warn",
        code: "CLIPPED_EDGE",
        message: `斜体やオフセットにより右端・下端で文字切れが起きています (${clipped.length} 文字): ${clipped.slice(0, 12).join(" ")}`,
        chars: clipped,
        suggestion: "width/height を 1〜2px 広げるか slant・scale・offset を控えて余白を確保してください。",
      });
    }
  }

  // 12. Stray dust / fragmented glyphs (when not intended glitch or voiced)
  const dustChars = [];
  for (const ch of chars) {
    if (MULTI_COMPONENT_ALLOWED.has(ch) || VOICED_SET.has(ch)) continue;
    const g = glyphs[ch];
    if (!g || g.inkCount === 0) continue;
    if (hasInternalEmptyRow(g.bits, w, h, g.minY, g.maxY)) continue; // intentional horizontal slit
    if (meta.mode === "bdf" && baseFont && baseFont.glyphs && baseFont.glyphs[ch]) {
      const bg = baseFont.glyphs[ch];
      if (hasTinyDetachedDust(bg.bits, bg.width, bg.height)) continue;
    }
    const { count, tinyCount } = analyzeForegroundComponents(g.bits, w, h);
    if (count >= 4 || (tinyCount > 0 && count >= 3)) {
      dustChars.push(ch);
    }
  }
  if (dustChars.length >= 3) {
    items.push({
      level: "warn",
      code: "STRAY_FRAGMENT",
      message: `孤立ドットや断片化が ${dustChars.length} 文字で検出されました: ${dustChars.slice(0, 12).join(" ")}`,
      chars: dustChars,
      suggestion: "threshold 境界での途切れや過剰な欠け加工を見直してください。",
    });
  }

  // 13. Descender check for tall Way A fonts (>= 10px with room below baseline)
  if (h >= 10 && meta.baseline <= h - 2 && meta.mode !== "bdf") {
    const descendersBelow = DESCENDER_SAMPLE.filter((ch) => glyphs[ch] && glyphs[ch].maxY >= meta.baseline);
    if (DESCENDER_SAMPLE.every((ch) => Boolean(glyphs[ch])) && descendersBelow.length === 0) {
      items.push({
        level: "warn",
        code: "NO_DESCENDER",
        message: `g,j,p,q,y がベースライン (y=${meta.baseline}) より下に伸びていません`,
        chars: DESCENDER_SAMPLE,
        suggestion: "baseline を 1〜2px 上へ移動してディセンダ用の余白を確保してください。",
      });
    }
  }

  // 14. Uppercase baseline alignment
  const baselineMaxYs = CAPS_BASELINE_SAMPLE
    .map((ch) => glyphs[ch])
    .filter((g) => g && g.inkCount > 0)
    .map((g) => g.maxY);

  if (baselineMaxYs.length > 0) {
    const minBy = Math.min(...baselineMaxYs);
    const maxBy = Math.max(...baselineMaxYs);
    if (maxBy - minBy > 1) {
      items.push({
        level: "warn",
        code: "BASELINE_JITTER",
        message: `大文字下端 (A,E,H,M,T,Z) が ${maxBy - minBy}px ばらつき (${minBy}..${maxBy})`,
        chars: CAPS_BASELINE_SAMPLE,
        suggestion: "padY や snap: true を設定して大文字下端を揃えてください。",
      });
    } else {
      items.push({
        level: "ok",
        code: "BASELINE_OK",
        message: `ベースライン良好 (下端行 ${minBy}${maxBy !== minBy ? `..${maxBy}` : ""}, 全 ${chars.length} 文字描画)`,
        chars: [],
      });
    }
  }

  const errCount = items.filter((i) => i.level === "error").length;
  const warnCount = items.filter((i) => i.level === "warn").length;
  const status = errCount > 0 ? "FAIL" : warnCount > 0 ? "WARN" : "PASS";
  const score = Math.max(0, 100 - errCount * 35 - warnCount * 12);

  return { status, score, errCount, warnCount, items };
}
