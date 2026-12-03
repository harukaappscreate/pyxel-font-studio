// SPDX-License-Identifier: MIT
// Pyxel Font Studio — Copyright (c) 2026 haruka_apps
import {
  ASCII_CHARS,
  KANA_CHARS,
  JP_ALL_CHARS,
  resolveDimensions,
  defaultStudioConfig,
  cloneConfig,
  serializeStudioConfig,
  parseStudioConfigJson,
  deriveStyleParams,
  decodeKanjiPacks,
  compileStudioFont,
  evaluateStudioLint,
  autoOptimizeConfig,
  isFontableChar,
} from "./studio_engine.js";
import { cloneStrokes } from "./core_engine.js";
import {
  PYXEL_PALETTE,
  exportBDF,
  exportOutlineBDF,
  renderSpecimenCanvas,
  renderPreviewPngCanvas,
  buildPyxelSnippet,
  fileSlug,
  exportCodeMakerZip,
} from "./exporters.js";

const STORAGE_SAVED_KEY = "pyxel_font_studio_saved";
const STORAGE_AUTHOR_KEY = "pyxel_font_studio_author";

const JP_PUNCT_LIST = "、。・「」『』（）〜ー！？…";
const PYXEL_COLOR_NAMES = [
  "0: 黒", "1: 濃紺", "2: 紫", "3: 青緑",
  "4: 茶", "5: 青", "6: 水色", "7: 白",
  "8: 赤ピンク", "9: 橙", "10: 黄", "11: 緑",
  "12: 空青", "13: 灰", "14: 桃", "15: 肌色",
];

let kanjiStore = null;
let cfg = defaultStudioConfig();
try {
  const rememberedAuthor = localStorage.getItem(STORAGE_AUTHOR_KEY);
  if (rememberedAuthor) cfg.author = rememberedAuthor;
} catch {
  // ignore sandboxed iframe storage blocks
}

// Per-char undo history map & global undo/redo stacks
const charUndoMap = new Map();
const globalUndoStack = [];
const globalRedoStack = [];

let previewHitboxes = [];
let nativeHitboxes = [];

let state = {
  leftTab: "create", // "create" | "char"
  rightTab: "rpg", // "rpg" | "arcade" | "horror" | "grid"
  activeChar: "勇",
  charMode: "pixel", // "pixel" | "skeleton"
  ghostOverlay: false,
  gridFilter: "game_kanji",
  gridSearch: "",
  gridPage: 0,
  previewTextColor: 10,
  previewOutline: true,
  sampleText: "「勇者の剣」炎と氷の魔法で、魔王に980ダメージ！",
  lastWrappedLineCount: 1,
  exportScope: "all",
  lastCompiled: null,
  lastLint: { status: "PASS", score: 100, items: [] },
  lastAutoFixNote: "",
};

const els = {
  dimsBadge: document.getElementById("dimsBadge"),
  moodCanvas: document.getElementById("moodCanvas"),
  moodSummaryBadge: document.getElementById("moodSummaryBadge"),
  resetStyleBtn: document.getElementById("resetStyleBtn"),
  sizeGroup: document.getElementById("sizeGroup"),
  shapeGroup: document.getElementById("shapeGroup"),
  thicknessSlider: document.getElementById("thicknessSlider"),
  thicknessLabel: document.getElementById("thicknessLabel"),
  kanaScaleSlider: document.getElementById("kanaScaleSlider"),
  kanaScaleLabel: document.getElementById("kanaScaleLabel"),
  trackingGroup: document.getElementById("trackingGroup"),
  ornamentGroup: document.getElementById("ornamentGroup"),
  effectGroup: document.getElementById("effectGroup"),
  includeKanjiToggle: document.getElementById("includeKanjiToggle"),

  activeCharBig: document.getElementById("activeCharBig"),
  activeCharCode: document.getElementById("activeCharCode"),
  activeCharKind: document.getElementById("activeCharKind"),
  charSelectInput: document.getElementById("charSelectInput"),
  charSelectBtn: document.getElementById("charSelectBtn"),
  addCharInput: document.getElementById("addCharInput"),
  addCharBtn: document.getElementById("addCharBtn"),
  charModeGroup: document.getElementById("charModeGroup"),
  charResetBtn: document.getElementById("charResetBtn"),
  charModeHint: document.getElementById("charModeHint"),
  charEditorCanvas: document.getElementById("charEditorCanvas"),
  charUndoBtn: document.getElementById("charUndoBtn"),
  ghostToggleBtn: document.getElementById("ghostToggleBtn"),

  totalCharCount: document.getElementById("totalCharCount"),
  previewCanvas: document.getElementById("previewCanvas"),
  native1xCanvas: document.getElementById("native1xCanvas"),
  sampleTextInput: document.getElementById("sampleTextInput"),
  textColorSelect: document.getElementById("textColorSelect"),
  outlineToggle: document.getElementById("outlineToggle"),

  gridFilterGroup: document.getElementById("gridFilterGroup"),
  gridSearchInput: document.getElementById("gridSearchInput"),
  gridSearchClearBtn: document.getElementById("gridSearchClearBtn"),
  glyphGrid: document.getElementById("glyphGrid"),
  gridPrevBtn: document.getElementById("gridPrevBtn"),
  gridNextBtn: document.getElementById("gridNextBtn"),
  gridPageInfo: document.getElementById("gridPageInfo"),

  lintBadge: document.getElementById("lintBadge"),
  lintSummaryText: document.getElementById("lintSummaryText"),
  autoFixBtn: document.getElementById("autoFixBtn"),

  openSavedBtn: document.getElementById("openSavedBtn"),
  savedCountBadge: document.getElementById("savedCountBadge"),
  savedModal: document.getElementById("savedModal"),
  saveSlotNameInput: document.getElementById("saveSlotNameInput"),
  saveSlotBtn: document.getElementById("saveSlotBtn"),
  exportJsonBtn: document.getElementById("exportJsonBtn"),
  importJsonBtn: document.getElementById("importJsonBtn"),
  importJsonFile: document.getElementById("importJsonFile"),
  jsonStatusMsg: document.getElementById("jsonStatusMsg"),
  savedList: document.getElementById("savedList"),

  openExportBtn: document.getElementById("openExportBtn"),
  exportModal: document.getElementById("exportModal"),
  exportFontNameInput: document.getElementById("exportFontNameInput"),
  exportAuthorInput: document.getElementById("exportAuthorInput"),
  exportScopeGroup: document.getElementById("exportScopeGroup"),
  scopeAllCount: document.getElementById("scopeAllCount"),
  scopeCoreCount: document.getElementById("scopeCoreCount"),
  dlMainBdfBtn: document.getElementById("dlMainBdfBtn"),
  dlOutlineBdfBtn: document.getElementById("dlOutlineBdfBtn"),
  copyPyxelCodeBtn: document.getElementById("copyPyxelCodeBtn"),
  dlCodeMakerZipBtn: document.getElementById("dlCodeMakerZipBtn"),
  dlPreviewPngBtn: document.getElementById("dlPreviewPngBtn"),
  dlSpecimenPngBtn: document.getElementById("dlSpecimenPngBtn"),
  exportStatusBanner: document.getElementById("exportStatusBanner"),
  pyxelSnippetBox: document.getElementById("pyxelSnippetBox"),
};

function sanitizeSlug(name) {
  return fileSlug(name);
}

function pushGlobalUndo() {
  state.lastAutoFixNote = "";
  globalUndoStack.push(cloneConfig(cfg));
  if (globalUndoStack.length > 40) globalUndoStack.shift();
  globalRedoStack.length = 0;
}

function resolveEditorPadX(gw, isJp) {
  if (isJp) return gw <= 12 ? 0.75 : gw <= 14 ? 0.9 : 1.05;
  return gw <= 11 ? 1.0 : gw <= 12 ? 1.35 : gw <= 14 ? 1.65 : 2.0;
}

function globalUndo() {
  if (globalUndoStack.length === 0) return false;
  globalRedoStack.push(cloneConfig(cfg));
  cfg = globalUndoStack.pop();
  reconcileCustomPixelsForDims();
  updateAll();
  return true;
}

function globalRedo() {
  if (globalRedoStack.length === 0) return false;
  globalUndoStack.push(cloneConfig(cfg));
  cfg = globalRedoStack.pop();
  reconcileCustomPixelsForDims();
  updateAll();
  return true;
}

function undoKey(ch) {
  const dims = resolveDimensions(cfg.size, cfg.shape);
  return `${ch}@${dims.w}x${dims.h}`;
}

function pushCharUndo(ch) {
  const key = undoKey(ch);
  const stack = charUndoMap.get(key) || [];
  stack.push({
    pixels: cfg.customPixels[ch] ? [...cfg.customPixels[ch]] : null,
    strokes: cfg.customSkeletons[ch] ? JSON.parse(JSON.stringify(cfg.customSkeletons[ch])) : null,
  });
  if (stack.length > 25) stack.shift();
  charUndoMap.set(key, stack);
}

function undoActiveChar() {
  const ch = state.activeChar;
  const key = undoKey(ch);
  const stack = charUndoMap.get(key) || [];
  if (stack.length === 0) return false;
  pushGlobalUndo();
  const snap = stack.pop();
  if (snap.pixels) cfg.customPixels[ch] = snap.pixels;
  else delete cfg.customPixels[ch];
  if (snap.strokes) cfg.customSkeletons[ch] = snap.strokes;
  else delete cfg.customSkeletons[ch];
  updateAll();
  return true;
}

function loadSavedList() {
  try {
    const raw = localStorage.getItem(STORAGE_SAVED_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeSavedList(list) {
  try {
    localStorage.setItem(STORAGE_SAVED_KEY, JSON.stringify(list));
  } catch {
    // ignore storage blocks
  }
  els.savedCountBadge.textContent = String(list.length);
}

function hasSkeletonStrokes(ch) {
  if (cfg.customSkeletons && cfg.customSkeletons[ch] && cfg.customSkeletons[ch].length > 0) {
    return true;
  }
  return cloneStrokes(ch, null).length > 0;
}

function getFilteredGridChars() {
  let pool = [];
  const f = state.gridFilter;
  if (f === "game_kanji") {
    pool = cfg.includeKanji && kanjiStore ? [...kanjiStore.gameKanji] : [];
  } else if (f === "kana") {
    pool = [...KANA_CHARS];
  } else if (f === "ascii") {
    pool = [...ASCII_CHARS];
  } else if (f === "all_kanji") {
    pool = cfg.includeKanji && kanjiStore ? [...kanjiStore.chars] : [];
  } else if (f === "edited") {
    const editedSet = new Set([
      ...Object.keys(cfg.customPixels || {}),
      ...Object.keys(cfg.customSkeletons || {}),
      ...(cfg.extraChars || []),
    ]);
    pool = [...editedSet];
  }

  const q = state.gridSearch.trim();
  if (q) {
    const allSearchable = new Set([
      ...JP_ALL_CHARS,
      ...(cfg.includeKanji && kanjiStore ? kanjiStore.chars : []),
      ...(cfg.extraChars || []),
    ]);
    const tokens = [...q];
    pool = [...allSearchable].filter((ch) => tokens.includes(ch));
  }
  return pool;
}

function collectPreviewSubset() {
  const set = new Set(JP_ALL_CHARS);
  const samplePool = [
    state.sampleText,
    state.activeChar,
    "「勇者の剣」炎と氷の魔法で、魔王に980ダメージ！",
    "勇者 LV.18  HP 240",
    "勇者は 炎の魔法を となえた!",
    "スライムに 128 ダメージ!",
    "レベルUP! あいう カキク",
    "1UP 012345  HI 999900",
    "STAGE 3  魔王の城へ",
    "魔法剣と 回復薬を 装備!",
    "午前2時 · 古びた洋館",
    "扉の 奥から 足音が 近づく…",
    "鍵を みつけないと 出られない",
    "HP 14 / 100   暗闇の 部屋",
    ...(cfg.extraChars || []),
    ...(kanjiStore ? kanjiStore.gameKanji.slice(0, 96) : []),
  ];
  for (const item of samplePool) {
    for (const ch of String(item || "")) set.add(ch);
  }
  if (state.rightTab === "grid") {
    const filtered = getFilteredGridChars();
    const pageSize = 140;
    const start = state.gridPage * pageSize;
    for (const ch of filtered.slice(start, start + pageSize)) {
      set.add(ch);
    }
  }
  return [...set];
}

function updateCounts() {
  const extraOnly = (cfg.extraChars || []).filter(
    (c) => !JP_ALL_CHARS.includes(c) && (!kanjiStore || !kanjiStore.charToIdx.has(c))
  ).length;
  const total = JP_ALL_CHARS.length + (cfg.includeKanji && kanjiStore ? kanjiStore.count : 0) + extraOnly;
  els.totalCharCount.textContent = String(total);
  els.scopeAllCount.textContent = String(
    JP_ALL_CHARS.length + (kanjiStore ? kanjiStore.count : 0) + extraOnly
  );
  els.scopeCoreCount.textContent = String(JP_ALL_CHARS.length);
}

function drawMoodPad() {
  const canvas = els.moodCanvas;
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const pad = 9;
  const bw = W - pad * 2;
  const bh = H - pad * 2;

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#090d18";
  ctx.fillRect(0, 0, W, H);

  const corners = [
    { x: pad, y: pad, col: "rgba(240, 201, 92, 0.24)" },
    { x: pad + bw, y: pad, col: "rgba(91, 140, 255, 0.24)" },
    { x: pad, y: pad + bh, col: "rgba(255, 140, 178, 0.24)" },
    { x: pad + bw, y: pad + bh, col: "rgba(91, 214, 176, 0.24)" },
  ];
  for (const c of corners) {
    const grad = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, bw * 0.72);
    grad.addColorStop(0, c.col);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(pad, pad, bw, bh);
  }

  ctx.strokeStyle = "rgba(152, 166, 201, 0.2)";
  ctx.lineWidth = 1;
  ctx.strokeRect(pad + 0.5, pad + 0.5, bw - 1, bh - 1);
  ctx.beginPath();
  ctx.moveTo(pad + bw * 0.5, pad);
  ctx.lineTo(pad + bw * 0.5, pad + bh);
  ctx.moveTo(pad, pad + bh * 0.5);
  ctx.lineTo(pad + bw, pad + bh * 0.5);
  ctx.stroke();

  ctx.font = "bold 11.5px -apple-system, sans-serif";
  ctx.fillStyle = "#f5d77f";
  ctx.textAlign = "left";
  ctx.fillText("明朝 (和風・RPG)", pad + 7, pad + 16);

  ctx.fillStyle = "#8eb2ff";
  ctx.textAlign = "right";
  ctx.fillText("ゴシック (くっきり)", pad + bw - 7, pad + 16);

  ctx.fillStyle = "#ffa8c5";
  ctx.textAlign = "left";
  ctx.fillText("丸文字 (かわいい)", pad + 7, pad + bh - 7);

  ctx.fillStyle = "#76e4c4";
  ctx.textAlign = "right";
  ctx.fillText("サイバー (SF・斜体)", pad + bw - 7, pad + bh - 7);

  const hx = pad + cfg.moodX * bw;
  const hy = pad + cfg.moodY * bh;
  ctx.beginPath();
  ctx.arc(hx, hy, 9.5, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(hx, hy, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#5b8cff";
  ctx.stroke();

  const st = deriveStyleParams(cfg);
  const parts = [
    { name: "明朝", w: st.wMincho },
    { name: "ゴシック", w: st.wGothic },
    { name: "丸文字", w: st.wMaru },
    { name: "サイバー", w: st.wCyber },
  ].sort((a, b) => b.w - a.w);
  const top = parts[0];
  const sec = parts[1];
  els.moodSummaryBadge.textContent =
    top.w >= 0.72
      ? `${top.name}メイン`
      : `${top.name}${Math.round(top.w * 100)}%＋${sec.name}${Math.round(sec.w * 100)}%`;
}

function drawGlyphBitmap(ctx, g, meta, x, y, colHex, edgeHex, scale = 1) {
  if (!g || g.inkCount === 0) return;
  if (edgeHex) {
    ctx.fillStyle = edgeHex;
    for (let py = 0; py < meta.height; py++) {
      for (let px = 0; px < meta.width; px++) {
        if (!g.bits[py * meta.width + px]) continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            ctx.fillRect(x + (px + dx) * scale, y + (py + dy) * scale, scale, scale);
          }
        }
      }
    }
  }
  ctx.fillStyle = colHex;
  for (let py = 0; py < meta.height; py++) {
    for (let px = 0; px < meta.width; px++) {
      if (g.bits[py * meta.width + px]) {
        ctx.fillRect(x + px * scale, y + py * scale, scale, scale);
      }
    }
  }
}

function drawBitmapText(ctx, compiled, text, startX, startY, colHex, edgeHex, scale = 1, hitsOut = null) {
  const { meta, glyphs } = compiled;
  let x = Math.round(startX);
  const y = Math.round(startY);
  for (const ch of String(text || "")) {
    const g = glyphs[ch] || glyphs[" "] || glyphs["　"];
    const adv = (g ? g.dwidth : meta.width) * scale;
    drawGlyphBitmap(ctx, g, meta, x, y, colHex, edgeHex, scale);
    if (hitsOut && ch !== " " && ch !== "　") {
      hitsOut.push({ ch, x, y, w: adv, h: meta.height * scale });
    }
    x += adv;
  }
}

function drawWrappedBitmapText(ctx, compiled, text, startX, startY, maxW, lineStep, colHex, edgeHex, maxLines = 4, hitsOut = null) {
  const { meta, glyphs } = compiled;
  let line = 0;
  let x = Math.round(startX);
  let y = Math.round(startY);
  const rightLimit = startX + maxW;

  for (const ch of String(text || "")) {
    if (ch === "\n") {
      line++;
      if (line >= maxLines) break;
      x = Math.round(startX);
      y += lineStep;
      continue;
    }
    const g = glyphs[ch] || glyphs[" "] || glyphs["　"];
    const adv = g ? g.dwidth : meta.width;
    if (x + adv > rightLimit && x > startX) {
      line++;
      if (line >= maxLines) break;
      x = Math.round(startX);
      y += lineStep;
      if (ch === " " || ch === "　") continue;
    }
    drawGlyphBitmap(ctx, g, meta, x, y, colHex, edgeHex, 1);
    if (hitsOut && ch !== " " && ch !== "　") {
      hitsOut.push({ ch, x, y, w: adv, h: meta.height });
    }
    x += adv;
  }
  return { lineCount: Math.min(maxLines, line + 1) };
}

function renderGamePreview(compiled) {
  const canvas = els.previewCanvas;
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const h = compiled.meta.height;
  const lineStep = h + 4;
  const mainCol = PYXEL_PALETTE[state.previewTextColor] || PYXEL_PALETTE[10];
  const edgeCol = state.previewOutline ? "#1d2445" : null;

  previewHitboxes = [];
  nativeHitboxes = [];
  ctx.clearRect(0, 0, W, H);

  if (state.rightTab === "arcade") {
    ctx.fillStyle = "#080b18";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#161f3b";
    ctx.fillRect(0, 0, W, 24);
    ctx.fillStyle = "#395C98";
    ctx.fillRect(0, 24, W, 1);

    drawBitmapText(ctx, compiled, "1UP 012345  HI 999900", 8, 4, PYXEL_PALETTE[10], edgeCol, 1, previewHitboxes);
    const wrap = drawWrappedBitmapText(
      ctx, compiled, state.sampleText || "「勇者の剣」炎と氷の魔法で、魔王に980ダメージ！",
      8, 34, W - 16, lineStep, mainCol, edgeCol, 3, previewHitboxes
    );
    state.lastWrappedLineCount = wrap.lineCount;
    const footerY = Math.min(H - h - 8, 34 + wrap.lineCount * lineStep + 4);
    drawBitmapText(ctx, compiled, "STAGE 3  魔王の城へ", 8, footerY, PYXEL_PALETTE[6], edgeCol, 1, previewHitboxes);
  } else if (state.rightTab === "horror") {
    ctx.fillStyle = "#07040a";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#6e1c38";
    ctx.strokeRect(6.5, 6.5, W - 13, H - 13);
    ctx.fillStyle = "#140812";
    ctx.fillRect(8, 8, W - 16, H - 16);

    drawBitmapText(ctx, compiled, "午前2時 · 古びた洋館", 14, 14, PYXEL_PALETTE[8], "#000000", 1, previewHitboxes);
    const wrap = drawWrappedBitmapText(
      ctx, compiled, state.sampleText || "扉の 奥から 足音が 近づく…",
      14, 18 + lineStep, W - 28, lineStep, mainCol, "#000000", 3, previewHitboxes
    );
    state.lastWrappedLineCount = wrap.lineCount;
    drawBitmapText(ctx, compiled, "HP 14 / 100   暗闇の 部屋", 14, H - h - 12, PYXEL_PALETTE[14], "#000000", 1, previewHitboxes);
  } else {
    ctx.fillStyle = "#10162b";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#192647";
    ctx.fillRect(0, 0, W, 34);
    drawBitmapText(ctx, compiled, "勇者 LV.18  HP 240", 10, 9, PYXEL_PALETTE[11], "#0c1020", 1, previewHitboxes);

    ctx.fillStyle = "#0c1226";
    ctx.fillRect(6, 38, W - 12, H - 44);
    ctx.strokeStyle = "#eeeeee";
    ctx.lineWidth = 2;
    ctx.strokeRect(7, 39, W - 14, H - 46);
    ctx.lineWidth = 1;

    const wrap = drawWrappedBitmapText(
      ctx, compiled, state.sampleText || "「勇者の剣」炎と氷の魔法で、魔王に980ダメージ！",
      13, 47, W - 26, lineStep, mainCol, edgeCol, 3, previewHitboxes
    );
    state.lastWrappedLineCount = wrap.lineCount;
    const subY = 47 + Math.max(2, wrap.lineCount) * lineStep;
    if (subY + h <= H - 8) {
      drawBitmapText(ctx, compiled, "レベルUP! あいう カキク", 13, subY, PYXEL_PALETTE[6], edgeCol, 1, previewHitboxes);
    }
  }

  const ncv = els.native1xCanvas;
  const nctx = ncv.getContext("2d");
  nctx.clearRect(0, 0, ncv.width, ncv.height);
  nctx.fillStyle = "#080b14";
  nctx.fillRect(0, 0, ncv.width, ncv.height);
  const ny = Math.max(2, Math.floor((ncv.height - h) * 0.5));
  drawBitmapText(
    nctx, compiled, state.sampleText || "「勇者の剣」炎と氷の魔法で、魔王に980ダメージ！",
    6, ny, mainCol, edgeCol, 1, nativeHitboxes
  );
}

function openCharFromHit(hit) {
  if (!hit || !hit.ch) return;
  state.activeChar = hit.ch;
  setLeftTab("char");
  updateAll();
}

function renderCharEditor() {
  const ch = state.activeChar;
  const code = ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
  els.activeCharBig.textContent = ch === " " ? "SP" : ch;
  els.activeCharCode.textContent = `U+${code}`;

  const canSkel = hasSkeletonStrokes(ch);
  const isKanji = kanjiStore && kanjiStore.charToIdx.has(ch);
  els.activeCharKind.textContent = isKanji ? "常用漢字" : canSkel ? "自前骨格" : "追加文字";

  if (state.charMode === "skeleton" && !canSkel) {
    els.charModeHint.textContent = "※漢字や追加文字は「ドット編集」で1マスずつ直せます。";
  } else if (state.charMode === "skeleton") {
    els.charModeHint.textContent = "丸い点をドラッグして文字の形（芯）を変えられます。";
  } else {
    els.charModeHint.textContent = "マス目をクリック／ドラッグして1ドットずつ直せます。";
  }

  for (const btn of els.charModeGroup.querySelectorAll(".pill-btn")) {
    btn.classList.toggle("active", btn.dataset.charMode === state.charMode);
  }

  const stack = charUndoMap.get(undoKey(ch)) || [];
  els.charUndoBtn.disabled = stack.length === 0;
  els.ghostToggleBtn.classList.toggle("active", state.ghostOverlay);

  const canvas = els.charEditorCanvas;
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const compiled = state.lastCompiled;
  const gw = compiled.meta.width;
  const gh = compiled.meta.height;
  const g = compiled.glyphs[ch];
  const cell = Math.floor(Math.min(W, H) / Math.max(gw, gh));
  const ox = Math.floor((W - cell * gw) * 0.5);
  const oy = Math.floor((H - cell * gh) * 0.5);

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#0b0f1b";
  ctx.fillRect(0, 0, W, H);

  let ghostBits = null;
  if (state.ghostOverlay) {
    const baseCfg = cloneConfig(cfg);
    baseCfg.customPixels = {};
    baseCfg.customSkeletons = {};
    const baseCompiled = compileStudioFont(baseCfg, kanjiStore, { charSubset: [ch] });
    ghostBits = baseCompiled.glyphs[ch] ? baseCompiled.glyphs[ch].bits : null;
  }

  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const idx = y * gw + x;
      const on = g && g.bits[idx];
      const ghostOn = ghostBits && ghostBits[idx];
      ctx.fillStyle = "#151c2e";
      ctx.fillRect(ox + x * cell + 1, oy + y * cell + 1, cell - 2, cell - 2);
      if (ghostOn && !on) {
        ctx.fillStyle = "rgba(91, 214, 176, 0.36)";
        ctx.fillRect(ox + x * cell + 2, oy + y * cell + 2, cell - 4, cell - 4);
      }
      if (on) {
        ctx.fillStyle = ghostOn ? "#eef2ff" : "#ffe082";
        ctx.fillRect(ox + x * cell + 1, oy + y * cell + 1, cell - 2, cell - 2);
      }
    }
  }

  const by = oy + compiled.meta.baseline * cell;
  ctx.fillStyle = "rgba(240, 101, 149, 0.7)";
  ctx.fillRect(ox, by - 1, cell * gw, 2);

  if (state.charMode === "skeleton" && canSkel) {
    const isJp = ch.charCodeAt(0) > 0x7e;
    const isPunct = JP_PUNCT_LIST.includes(ch);
    const st = deriveStyleParams(cfg);
    const padX = resolveEditorPadX(gw, isJp);
    const padY = gh <= 12 ? 0.65 : gh <= 14 ? 0.78 : 0.9;
    const rawScaleX = Math.max(1, gw - padX * 2);
    const rawScaleY = Math.max(1, gh - padY * 2);
    const optMul = isJp && !isPunct ? st.kanaScale : 1.0;
    const scaleX = rawScaleX * optMul;
    const scaleY = rawScaleY * optMul;
    const offX = padX + (rawScaleX - scaleX) * 0.5;
    const offY = padY + (rawScaleY - scaleY) * 0.62;
    const strokes = cloneStrokes(ch, cfg.customSkeletons);

    const toPx = (nx, ny) => [
      ox + (offX + nx * scaleX) * cell,
      oy + (offY + ny * scaleY) * cell,
    ];

    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(91, 214, 176, 0.9)";
    for (const poly of strokes) {
      if (poly.length < 2) continue;
      ctx.beginPath();
      const [sx, sy] = toPx(poly[0][0], poly[0][1]);
      ctx.moveTo(sx, sy);
      for (let i = 1; i < poly.length; i++) {
        const [px, py] = toPx(poly[i][0], poly[i][1]);
        ctx.lineTo(px, py);
      }
      ctx.stroke();

      for (const pt of poly) {
        const [px, py] = toPx(pt[0], pt[1]);
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#f0c95c";
        ctx.fill();
        ctx.strokeStyle = "#10141f";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }
}

function renderGlyphBrowser(compiled) {
  if (state.rightTab !== "grid") return;
  const allFiltered = getFilteredGridChars();
  const pageSize = 140;
  const totalPages = Math.max(1, Math.ceil(allFiltered.length / pageSize));
  if (state.gridPage >= totalPages) state.gridPage = totalPages - 1;

  const pageChars = allFiltered.slice(state.gridPage * pageSize, (state.gridPage + 1) * pageSize);
  els.gridPageInfo.textContent = `${state.gridPage + 1} / ${totalPages} (${allFiltered.length}字)`;
  els.gridPrevBtn.disabled = state.gridPage <= 0;
  els.gridNextBtn.disabled = state.gridPage >= totalPages - 1;
  els.gridSearchClearBtn.hidden = state.gridSearch.trim().length === 0;

  const gw = compiled.meta.width;
  const gh = compiled.meta.height;
  els.glyphGrid.innerHTML = "";
  const frag = document.createDocumentFragment();

  for (const ch of pageChars) {
    const g = compiled.glyphs[ch];
    const btn = document.createElement("button");
    btn.className = "glyph-cell";
    if (ch === state.activeChar) btn.classList.add("active");
    if ((cfg.customPixels && cfg.customPixels[ch]) || (cfg.customSkeletons && cfg.customSkeletons[ch])) {
      btn.classList.add("edited");
    }

    const cv = document.createElement("canvas");
    cv.width = 36;
    cv.height = 36;
    const gctx = cv.getContext("2d");
    gctx.fillStyle = "#0d1220";
    gctx.fillRect(0, 0, 36, 36);
    const scale = Math.max(1, Math.floor(32 / Math.max(gw, gh)));
    const gox = Math.floor((36 - gw * scale) * 0.5);
    const goy = Math.floor((36 - gh * scale) * 0.5);
    if (g) {
      gctx.fillStyle = "#eef2ff";
      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          if (g.bits[y * gw + x]) {
            gctx.fillRect(gox + x * scale, goy + y * scale, scale, scale);
          }
        }
      }
    }

    const sp = document.createElement("span");
    sp.textContent = ch === " " ? "SPC" : ch;
    btn.appendChild(cv);
    btn.appendChild(sp);
    btn.addEventListener("click", () => {
      state.activeChar = ch;
      setLeftTab("char");
      updateAll();
    });
    frag.appendChild(btn);
  }
  els.glyphGrid.appendChild(frag);
}

function renderReadabilityBar() {
  const { lint } = evaluateStudioLint(cfg, kanjiStore);
  state.lastLint = lint;
  els.lintBadge.textContent = `${lint.score}点`;
  els.lintBadge.className = `lint-pill ${lint.score >= 95 ? "pass" : "warn"}`;

  if (lint.score >= 95) {
    els.lintSummaryText.textContent = state.lastAutoFixNote
      ? `◎ ${state.lastAutoFixNote}`
      : "◎ 読みやすさバッチリ！漢字とかなの均衡も良好です";
    els.autoFixBtn.textContent = "✨ 自動でお直し";
  } else {
    const firstWarn = lint.items.find((i) => i.level !== "ok");
    els.lintSummaryText.textContent = firstWarn
      ? `△ ${firstWarn.message.slice(0, 42)}`
      : "△ 少し潰れやすい箇所があります";
    els.autoFixBtn.textContent = "✨ いま自動でお直し！";
  }
}

function syncControlsFromConfig() {
  const dims = resolveDimensions(cfg.size, cfg.shape);
  els.dimsBadge.textContent = `${dims.w}×${dims.h}`;

  for (const btn of els.sizeGroup.querySelectorAll(".pill-btn")) {
    btn.classList.toggle("active", Number(btn.dataset.size) === Number(cfg.size));
  }
  for (const btn of els.shapeGroup.querySelectorAll(".pill-btn")) {
    btn.classList.toggle("active", btn.dataset.shape === (cfg.shape || "square"));
  }
  for (const btn of els.trackingGroup.querySelectorAll(".pill-btn")) {
    btn.classList.toggle("active", Number(btn.dataset.tracking) === Number(cfg.tracking ?? 1));
  }

  els.thicknessSlider.value = String(cfg.thickness);
  els.thicknessLabel.textContent = Number(cfg.thickness).toFixed(2);
  els.kanaScaleSlider.value = String(cfg.kanaScale ?? 0.88);
  els.kanaScaleLabel.textContent = `${Math.round((cfg.kanaScale ?? 0.88) * 100)}%`;

  for (const btn of els.ornamentGroup.querySelectorAll(".pill-btn")) {
    btn.classList.toggle("active", btn.dataset.ornament === cfg.ornament);
  }
  for (const btn of els.effectGroup.querySelectorAll(".pill-btn")) {
    btn.classList.toggle("active", btn.dataset.effect === cfg.effect);
  }
  els.includeKanjiToggle.checked = Boolean(cfg.includeKanji);
  for (const fbtn of els.gridFilterGroup.querySelectorAll("[data-filter]")) {
    const isKanjiFilter = fbtn.dataset.filter === "game_kanji" || fbtn.dataset.filter === "all_kanji";
    fbtn.disabled = isKanjiFilter && !cfg.includeKanji;
    fbtn.style.opacity = fbtn.disabled ? "0.45" : "";
  }
  drawMoodPad();
}

function updateAll() {
  updateCounts();
  syncControlsFromConfig();
  const subset = collectPreviewSubset();
  state.lastCompiled = compileStudioFont(cfg, kanjiStore, { charSubset: subset });
  renderGamePreview(state.lastCompiled);
  renderCharEditor();
  renderGlyphBrowser(state.lastCompiled);
  renderReadabilityBar();
}

function setLeftTab(tab) {
  state.leftTab = tab;
  for (const btn of document.querySelectorAll("[data-left-tab]")) {
    btn.classList.toggle("active", btn.dataset.leftTab === tab);
  }
  document.getElementById("leftCreatePane").classList.toggle("active", tab === "create");
  document.getElementById("leftCharPane").classList.toggle("active", tab === "char");
  if (tab === "char") renderCharEditor();
}

function setRightTab(tab) {
  state.rightTab = tab;
  for (const btn of document.querySelectorAll("[data-right-tab]")) {
    btn.classList.toggle("active", btn.dataset.rightTab === tab);
  }
  const isGrid = tab === "grid";
  document.getElementById("rightPreviewPane").classList.toggle("active", !isGrid);
  document.getElementById("rightGridPane").classList.toggle("active", isGrid);
  updateAll();
}

// Characters that are not in the built-in set start from an empty grid and are drawn by hand.
// (Nothing is traced from the fonts installed on the computer.)
function blankGlyph(gw, gh) {
  return new Array(gw * gh).fill(0);
}

function refuseChar(inputEl) {
  if (!inputEl) return;
  const prev = inputEl.dataset.placeholder || inputEl.placeholder;
  inputEl.dataset.placeholder = prev;
  inputEl.placeholder = "この文字は入れられません（絵文字など）";
  setTimeout(() => { inputEl.placeholder = prev; }, 2500);
}

function reconcileCustomPixelsForDims() {
  const dims = resolveDimensions(cfg.size, cfg.shape);
  const expected = dims.w * dims.h;
  const nextPix = {};
  for (const [ch, arr] of Object.entries(cfg.customPixels || {})) {
    if (Array.isArray(arr) && arr.length === expected) nextPix[ch] = arr;
  }
  for (const ch of cfg.extraChars || []) {
    const knownInCore = JP_ALL_CHARS.includes(ch) || (kanjiStore && kanjiStore.charToIdx.has(ch));
    if (!knownInCore && !nextPix[ch]) {
      nextPix[ch] = blankGlyph(dims.w, dims.h);
    }
  }
  cfg.customPixels = nextPix;
}

function addOrSelectExtraChar(raw, inputEl = null) {
  const ch = [...String(raw || "").trim()][0];
  if (!ch) return;
  if (!isFontableChar(ch)) {
    refuseChar(inputEl);
    return;
  }
  pushGlobalUndo();
  if (!cfg.extraChars.includes(ch)) cfg.extraChars.push(ch);
  const dims = resolveDimensions(cfg.size, cfg.shape);
  const knownInCore = JP_ALL_CHARS.includes(ch) || (kanjiStore && kanjiStore.charToIdx.has(ch));
  if (!knownInCore && !cfg.customPixels[ch]) {
    cfg.customPixels[ch] = blankGlyph(dims.w, dims.h);
  }
  state.activeChar = ch;
  state.charMode = "pixel";
  setLeftTab("char");
  updateAll();
}

function ensureEditablePixelArray(ch) {
  const dims = resolveDimensions(cfg.size, cfg.shape);
  const expected = dims.w * dims.h;
  if (!cfg.customPixels[ch] || cfg.customPixels[ch].length !== expected) {
    const compiled = compileStudioFont(cfg, kanjiStore, { charSubset: [ch] });
    const g = compiled.glyphs[ch];
    cfg.customPixels[ch] = g ? Array.from(g.bits) : new Array(expected).fill(0);
  }
  return cfg.customPixels[ch];
}

function shiftActiveChar(dx, dy) {
  const ch = state.activeChar;
  const dims = resolveDimensions(cfg.size, cfg.shape);
  pushGlobalUndo();
  pushCharUndo(ch);
  const src = ensureEditablePixelArray(ch);
  const next = new Array(dims.w * dims.h).fill(0);
  for (let y = 0; y < dims.h; y++) {
    for (let x = 0; x < dims.w; x++) {
      const sx = x - dx;
      const sy = y - dy;
      if (sx >= 0 && sx < dims.w && sy >= 0 && sy < dims.h) {
        next[y * dims.w + x] = src[sy * dims.w + sx];
      }
    }
  }
  cfg.customPixels[ch] = next;
  updateAll();
}

function buildFullCompiled(scope = state.exportScope) {
  const exportCfg = cloneConfig(cfg);
  exportCfg.includeKanji = scope === "all";
  exportCfg.fontName = els.exportFontNameInput.value.trim() || cfg.fontName || "My RPG Mincho 16";
  exportCfg.author = els.exportAuthorInput.value.trim();
  cfg.fontName = exportCfg.fontName;
  cfg.author = exportCfg.author;
  try {
    localStorage.setItem(STORAGE_AUTHOR_KEY, cfg.author);
  } catch {
    // ignore storage blocks
  }
  const compiled = compileStudioFont(exportCfg, kanjiStore);
  const { lint } = evaluateStudioLint(exportCfg, kanjiStore);
  return { compiled, lint, exportCfg };
}

function triggerDownload(filename, content, mime = "application/octet-stream") {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showExportStatus(msg) {
  els.exportStatusBanner.textContent = msg;
  els.exportStatusBanner.hidden = false;
}

function showJsonStatus(msg) {
  els.jsonStatusMsg.textContent = msg;
  els.jsonStatusMsg.hidden = false;
}

function renderSavedModal() {
  const list = loadSavedList();
  els.savedCountBadge.textContent = String(list.length);
  els.savedList.innerHTML = "";
  if (list.length === 0) {
    const emptyHint = document.createElement("p");
    emptyHint.className = "hint-text";
    emptyHint.textContent = "まだブラウザ内に保存されたフォントはありません。設定ファイル (.json) 保存も使えます。";
    els.savedList.appendChild(emptyHint);
    return;
  }
  for (const item of list) {
    const row = document.createElement("div");
    row.className = "saved-item";
    const dims = resolveDimensions(item.cfg.size, item.cfg.shape || "square");
    const info = document.createElement("div");
    const titleEl = document.createElement("strong");
    titleEl.textContent = item.name;
    const metaEl = document.createElement("span");
    metaEl.textContent = `${dims.w}×${dims.h} · ${item.savedAt}`;
    info.appendChild(titleEl);
    info.appendChild(metaEl);

    const actions = document.createElement("div");
    actions.className = "saved-item-actions";
    const loadBtn = document.createElement("button");
    loadBtn.className = "btn btn-primary btn-sm";
    loadBtn.textContent = "読み込む";
    loadBtn.addEventListener("click", () => {
      pushGlobalUndo();
      cfg = cloneConfig(item.cfg);
      reconcileCustomPixelsForDims();
      els.savedModal.hidden = true;
      updateAll();
    });
    const delBtn = document.createElement("button");
    delBtn.className = "btn btn-soft btn-sm";
    delBtn.textContent = "削除";
    delBtn.addEventListener("click", () => {
      const next = loadSavedList().filter((s) => s.id !== item.id);
      writeSavedList(next);
      renderSavedModal();
    });
    actions.appendChild(loadBtn);
    actions.appendChild(delBtn);
    row.appendChild(info);
    row.appendChild(actions);
    els.savedList.appendChild(row);
  }
}

function findHitboxAtCanvasPoint(canvas, hits, ev) {
  const rect = canvas.getBoundingClientRect();
  const cx = (ev.clientX - rect.left) * (canvas.width / rect.width);
  const cy = (ev.clientY - rect.top) * (canvas.height / rect.height);
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    if (cx >= h.x - 1 && cx <= h.x + h.w + 1 && cy >= h.y - 1 && cy <= h.y + h.h + 1) {
      return h;
    }
  }
  return null;
}

function bindEvents() {
  for (const btn of document.querySelectorAll("[data-left-tab]")) {
    btn.addEventListener("click", () => setLeftTab(btn.dataset.leftTab));
  }
  for (const btn of document.querySelectorAll("[data-right-tab]")) {
    btn.addEventListener("click", () => setRightTab(btn.dataset.rightTab));
  }

  // Global Cmd/Ctrl+Z Undo & Cmd/Ctrl+Shift+Z / Ctrl+Y Redo
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      els.savedModal.hidden = true;
      els.exportModal.hidden = true;
      return;
    }
    const activeTag = document.activeElement ? document.activeElement.tagName : "";
    if (["INPUT", "TEXTAREA", "SELECT"].includes(activeTag)) return;

    const mod = ev.metaKey || ev.ctrlKey;
    if (!mod) return;
    if (ev.key.toLowerCase() === "z" && !ev.shiftKey) {
      if (globalUndo()) ev.preventDefault();
    } else if ((ev.key.toLowerCase() === "z" && ev.shiftKey) || ev.key.toLowerCase() === "y") {
      if (globalRedo()) ev.preventDefault();
    }
  });

  // Reset button
  els.resetStyleBtn.addEventListener("click", () => {
    pushGlobalUndo();
    const keptAuthor = cfg.author;
    cfg = defaultStudioConfig();
    cfg.author = keptAuthor;
    updateAll();
  });

  // Mood Map Drag + Clickable 4-Corner Snap
  let moodDragging = false;
  let moodDragMoved = false;
  let moodStartPt = null;

  const mapMoodPoint = (ev, snapCorner = false) => {
    const rect = els.moodCanvas.getBoundingClientRect();
    const pad = 9 * (rect.width / els.moodCanvas.width);
    let nx = Math.max(0, Math.min(1, (ev.clientX - rect.left - pad) / Math.max(1, rect.width - pad * 2)));
    let ny = Math.max(0, Math.min(1, (ev.clientY - rect.top - pad) / Math.max(1, rect.height - pad * 2)));
    if (snapCorner) {
      if (nx < 0.22 && ny < 0.25) { nx = 0.06; ny = 0.06; }
      else if (nx > 0.78 && ny < 0.25) { nx = 0.94; ny = 0.06; }
      else if (nx < 0.22 && ny > 0.75) { nx = 0.06; ny = 0.94; }
      else if (nx > 0.78 && ny > 0.75) { nx = 0.94; ny = 0.94; }
    }
    cfg.moodX = Number(nx.toFixed(3));
    cfg.moodY = Number(ny.toFixed(3));
    updateAll();
  };

  els.moodCanvas.addEventListener("pointerdown", (ev) => {
    pushGlobalUndo();
    moodDragging = true;
    moodDragMoved = false;
    moodStartPt = { x: ev.clientX, y: ev.clientY };
    els.moodCanvas.setPointerCapture(ev.pointerId);
    mapMoodPoint(ev, false);
  });
  els.moodCanvas.addEventListener("pointermove", (ev) => {
    if (!moodDragging) return;
    if (moodStartPt && Math.hypot(ev.clientX - moodStartPt.x, ev.clientY - moodStartPt.y) > 4) {
      moodDragMoved = true;
    }
    mapMoodPoint(ev, false);
  });
  els.moodCanvas.addEventListener("pointerup", (ev) => {
    if (moodDragging && !moodDragMoved) {
      mapMoodPoint(ev, true);
    }
    moodDragging = false;
  });

  // Preview Direct Click-to-Edit (both 2x canvas and 1x strip)
  els.previewCanvas.addEventListener("click", (ev) => {
    const hit = findHitboxAtCanvasPoint(els.previewCanvas, previewHitboxes, ev);
    if (hit) openCharFromHit(hit);
  });
  els.native1xCanvas.addEventListener("click", (ev) => {
    const hit = findHitboxAtCanvasPoint(els.native1xCanvas, nativeHitboxes, ev);
    if (hit) openCharFromHit(hit);
  });

  els.sizeGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-size]");
    if (!btn) return;
    const nextSize = Number(btn.dataset.size);
    if (nextSize !== cfg.size) {
      pushGlobalUndo();
      cfg.size = nextSize;
      reconcileCustomPixelsForDims();
      updateAll();
    }
  });

  els.shapeGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-shape]");
    if (!btn) return;
    const nextShape = btn.dataset.shape;
    if (nextShape !== cfg.shape) {
      pushGlobalUndo();
      cfg.shape = nextShape;
      reconcileCustomPixelsForDims();
      updateAll();
    }
  });

  els.thicknessSlider.addEventListener("pointerdown", () => pushGlobalUndo());
  els.thicknessSlider.addEventListener("input", () => {
    cfg.thickness = Number(els.thicknessSlider.value);
    updateAll();
  });

  els.kanaScaleSlider.addEventListener("pointerdown", () => pushGlobalUndo());
  els.kanaScaleSlider.addEventListener("input", () => {
    cfg.kanaScale = Number(els.kanaScaleSlider.value);
    updateAll();
  });

  els.trackingGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-tracking]");
    if (!btn) return;
    pushGlobalUndo();
    cfg.tracking = Number(btn.dataset.tracking);
    updateAll();
  });

  els.ornamentGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-ornament]");
    if (!btn) return;
    pushGlobalUndo();
    cfg.ornament = btn.dataset.ornament;
    updateAll();
  });

  els.effectGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-effect]");
    if (!btn) return;
    pushGlobalUndo();
    cfg.effect = btn.dataset.effect;
    updateAll();
  });

  els.includeKanjiToggle.addEventListener("change", () => {
    pushGlobalUndo();
    cfg.includeKanji = els.includeKanjiToggle.checked;
    if (!cfg.includeKanji && (state.gridFilter === "game_kanji" || state.gridFilter === "all_kanji")) {
      state.gridFilter = "kana";
      state.gridPage = 0;
      for (const b of els.gridFilterGroup.querySelectorAll(".pill-btn")) {
        b.classList.toggle("active", b.dataset.filter === "kana");
      }
    }
    updateAll();
  });

  els.charSelectBtn.addEventListener("click", () => {
    const ch = [...els.charSelectInput.value.trim()][0];
    if (!ch) return;
    addOrSelectExtraChar(ch, els.charSelectInput);
    els.charSelectInput.value = "";
  });
  els.addCharBtn.addEventListener("click", () => {
    addOrSelectExtraChar(els.addCharInput.value, els.addCharInput);
    els.addCharInput.value = "";
  });
  els.charModeGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-char-mode]");
    if (!btn) return;
    state.charMode = btn.dataset.charMode;
    renderCharEditor();
  });
  els.charResetBtn.addEventListener("click", () => {
    pushGlobalUndo();
    pushCharUndo(state.activeChar);
    delete cfg.customPixels[state.activeChar];
    delete cfg.customSkeletons[state.activeChar];
    updateAll();
  });
  els.charUndoBtn.addEventListener("click", () => undoActiveChar());
  els.ghostToggleBtn.addEventListener("click", () => {
    state.ghostOverlay = !state.ghostOverlay;
    renderCharEditor();
  });
  for (const nb of document.querySelectorAll(".nudge-btn")) {
    nb.addEventListener("click", () => {
      shiftActiveChar(Number(nb.dataset.dx), Number(nb.dataset.dy));
    });
  }

  let pixDragging = false;
  let pixPaintVal = 1;
  let skelDrag = null;

  const editorCoords = (ev) => {
    const rect = els.charEditorCanvas.getBoundingClientRect();
    const x = (ev.clientX - rect.left) * (els.charEditorCanvas.width / rect.width);
    const y = (ev.clientY - rect.top) * (els.charEditorCanvas.height / rect.height);
    const dims = resolveDimensions(cfg.size, cfg.shape);
    const cell = Math.floor(Math.min(els.charEditorCanvas.width, els.charEditorCanvas.height) / Math.max(dims.w, dims.h));
    const ox = Math.floor((els.charEditorCanvas.width - cell * dims.w) * 0.5);
    const oy = Math.floor((els.charEditorCanvas.height - cell * dims.h) * 0.5);
    return { x, y, gw: dims.w, gh: dims.h, cell, ox, oy };
  };

  els.charEditorCanvas.addEventListener("pointerdown", (ev) => {
    const ch = state.activeChar;
    const { x, y, gw, gh, cell, ox, oy } = editorCoords(ev);

    if (state.charMode === "skeleton" && hasSkeletonStrokes(ch)) {
      const isJp = ch.charCodeAt(0) > 0x7e;
      const isPunct = JP_PUNCT_LIST.includes(ch);
      const st = deriveStyleParams(cfg);
      const padX = resolveEditorPadX(gw, isJp);
      const padY = gh <= 12 ? 0.65 : gh <= 14 ? 0.78 : 0.9;
      const rawScaleX = Math.max(1, gw - padX * 2);
      const rawScaleY = Math.max(1, gh - padY * 2);
      const optMul = isJp && !isPunct ? st.kanaScale : 1.0;
      const scaleX = rawScaleX * optMul;
      const scaleY = rawScaleY * optMul;
      const offX = padX + (rawScaleX - scaleX) * 0.5;
      const offY = padY + (rawScaleY - scaleY) * 0.62;
      const strokes = cloneStrokes(ch, cfg.customSkeletons);
      let bestDist = 14;
      let bestHit = null;
      for (let si = 0; si < strokes.length; si++) {
        for (let pi = 0; pi < strokes[si].length; pi++) {
          const px = ox + (offX + strokes[si][pi][0] * scaleX) * cell;
          const py = oy + (offY + strokes[si][pi][1] * scaleY) * cell;
          const d = Math.hypot(x - px, y - py);
          if (d < bestDist) {
            bestDist = d;
            bestHit = { si, pi };
          }
        }
      }
      if (bestHit) {
        pushGlobalUndo();
        pushCharUndo(ch);
        if (!cfg.customSkeletons[ch]) cfg.customSkeletons[ch] = cloneStrokes(ch, null);
        delete cfg.customPixels[ch];
        skelDrag = bestHit;
        els.charEditorCanvas.setPointerCapture(ev.pointerId);
        return;
      }
    }

    const gx = Math.floor((x - ox) / cell);
    const gy = Math.floor((y - oy) / cell);
    if (gx >= 0 && gx < gw && gy >= 0 && gy < gh) {
      pushGlobalUndo();
      pushCharUndo(ch);
      const arr = ensureEditablePixelArray(ch);
      pixPaintVal = arr[gy * gw + gx] ? 0 : 1;
      arr[gy * gw + gx] = pixPaintVal;
      pixDragging = true;
      els.charEditorCanvas.setPointerCapture(ev.pointerId);
      updateAll();
    }
  });

  els.charEditorCanvas.addEventListener("pointermove", (ev) => {
    const ch = state.activeChar;
    const { x, y, gw, gh, cell, ox, oy } = editorCoords(ev);
    if (skelDrag) {
      const isJp = ch.charCodeAt(0) > 0x7e;
      const isPunct = JP_PUNCT_LIST.includes(ch);
      const st = deriveStyleParams(cfg);
      const padX = resolveEditorPadX(gw, isJp);
      const padY = gh <= 12 ? 0.65 : gh <= 14 ? 0.78 : 0.9;
      const rawScaleX = Math.max(1, gw - padX * 2);
      const rawScaleY = Math.max(1, gh - padY * 2);
      const optMul = isJp && !isPunct ? st.kanaScale : 1.0;
      const scaleX = rawScaleX * optMul;
      const scaleY = rawScaleY * optMul;
      const offX = padX + (rawScaleX - scaleX) * 0.5;
      const offY = padY + (rawScaleY - scaleY) * 0.62;
      const nx = Math.max(-0.08, Math.min(1.08, ((x - ox) / cell - offX) / scaleX));
      const ny = Math.max(-0.08, Math.min(1.08, ((y - oy) / cell - offY) / scaleY));
      cfg.customSkeletons[ch][skelDrag.si][skelDrag.pi] = [Number(nx.toFixed(3)), Number(ny.toFixed(3))];
      updateAll();
      return;
    }
    if (pixDragging) {
      const gx = Math.floor((x - ox) / cell);
      const gy = Math.floor((y - oy) / cell);
      if (gx >= 0 && gx < gw && gy >= 0 && gy < gh) {
        const arr = ensureEditablePixelArray(ch);
        if (arr[gy * gw + gx] !== pixPaintVal) {
          arr[gy * gw + gx] = pixPaintVal;
          updateAll();
        }
      }
    }
  });

  els.charEditorCanvas.addEventListener("pointerup", () => {
    pixDragging = false;
    skelDrag = null;
  });

  els.sampleTextInput.addEventListener("input", () => {
    state.sampleText = els.sampleTextInput.value;
    updateAll();
  });
  for (const qb of document.querySelectorAll("[data-sample]")) {
    qb.addEventListener("click", () => {
      state.sampleText = qb.dataset.sample;
      els.sampleTextInput.value = state.sampleText;
      updateAll();
    });
  }
  els.textColorSelect.addEventListener("change", () => {
    state.previewTextColor = Number(els.textColorSelect.value);
    renderGamePreview(state.lastCompiled);
  });
  els.outlineToggle.addEventListener("change", () => {
    state.previewOutline = els.outlineToggle.checked;
    renderGamePreview(state.lastCompiled);
  });

  els.gridFilterGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-filter]");
    if (!btn || btn.disabled) return;
    state.gridFilter = btn.dataset.filter;
    state.gridPage = 0;
    for (const b of els.gridFilterGroup.querySelectorAll(".pill-btn")) {
      b.classList.toggle("active", b === btn);
    }
    updateAll();
  });
  els.gridSearchInput.addEventListener("input", () => {
    state.gridSearch = els.gridSearchInput.value;
    state.gridPage = 0;
    updateAll();
  });
  els.gridSearchClearBtn.addEventListener("click", () => {
    state.gridSearch = "";
    els.gridSearchInput.value = "";
    state.gridPage = 0;
    updateAll();
  });
  els.gridPrevBtn.addEventListener("click", () => {
    if (state.gridPage > 0) {
      state.gridPage--;
      updateAll();
    }
  });
  els.gridNextBtn.addEventListener("click", () => {
    state.gridPage++;
    updateAll();
  });

  els.autoFixBtn.addEventListener("click", () => {
    pushGlobalUndo();
    const res = autoOptimizeConfig(cfg, kanjiStore);
    cfg = res.cfg;
    state.lastAutoFixNote = res.adjustNote || "";
    updateAll();
  });

  els.openSavedBtn.addEventListener("click", () => {
    els.saveSlotNameInput.value = cfg.fontName || "マイフォント";
    els.jsonStatusMsg.hidden = true;
    renderSavedModal();
    els.savedModal.hidden = false;
  });
  els.openExportBtn.addEventListener("click", () => {
    els.exportFontNameInput.value = cfg.fontName || "My RPG Mincho 16";
    els.exportAuthorInput.value = cfg.author || "";
    state.exportScope = cfg.includeKanji ? "all" : "kana";
    for (const b of els.exportScopeGroup.querySelectorAll(".pill-btn")) {
      b.classList.toggle("active", b.dataset.scope === state.exportScope);
    }
    els.exportStatusBanner.hidden = true;
    els.pyxelSnippetBox.hidden = true;
    els.exportModal.hidden = false;
  });
  for (const closeBtn of document.querySelectorAll("[data-close-modal]")) {
    closeBtn.addEventListener("click", () => {
      document.getElementById(closeBtn.dataset.closeModal).hidden = true;
    });
  }
  for (const modalEl of [els.savedModal, els.exportModal]) {
    modalEl.addEventListener("click", (ev) => {
      if (ev.target === modalEl) modalEl.hidden = true;
    });
  }

  els.saveSlotBtn.addEventListener("click", () => {
    const name = els.saveSlotNameInput.value.trim() || cfg.fontName || "無題フォント";
    const list = loadSavedList();
    list.unshift({
      id: `save_${Date.now()}`,
      name,
      savedAt: new Date().toLocaleString("ja-JP"),
      cfg: cloneConfig({ ...cfg, fontName: name }),
    });
    writeSavedList(list);
    renderSavedModal();
  });

  // JSON Recipe File Save / Load (for itch.io iframe persistence & cross-PC backup)
  els.exportJsonBtn.addEventListener("click", () => {
    const json = serializeStudioConfig(cfg);
    const filename = `${sanitizeSlug(cfg.fontName)}_recipe.json`;
    triggerDownload(filename, json, "application/json;charset=utf-8");
    showJsonStatus(`${filename} を保存しました！`);
  });

  els.importJsonBtn.addEventListener("click", () => {
    els.importJsonFile.value = "";
    els.importJsonFile.click();
  });

  els.importJsonFile.addEventListener("change", async () => {
    const file = els.importJsonFile.files && els.importJsonFile.files[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const loaded = parseStudioConfigJson(txt);
      pushGlobalUndo();
      cfg = loaded;
      reconcileCustomPixelsForDims();
      updateAll();
      showJsonStatus(`「${cfg.fontName}」を読み込みました！`);
    } catch (err) {
      showJsonStatus(`エラー: ${err.message}`);
    }
  });

  els.exportScopeGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-scope]");
    if (!btn) return;
    state.exportScope = btn.dataset.scope;
    for (const b of els.exportScopeGroup.querySelectorAll(".pill-btn")) {
      b.classList.toggle("active", b === btn);
    }
  });

  els.dlMainBdfBtn.addEventListener("click", () => {
    const { compiled } = buildFullCompiled();
    const text = exportBDF(compiled);
    const filename = `${sanitizeSlug(compiled.meta.name)}.bdf`;
    triggerDownload(filename, text, "text/plain;charset=utf-8");
    showExportStatus(`${filename} (${compiled.chars.length}文字 · ${compiled.meta.width}x${compiled.meta.height}) を保存しました！`);
  });

  els.dlOutlineBdfBtn.addEventListener("click", () => {
    const { compiled } = buildFullCompiled();
    const text = exportOutlineBDF(compiled, true);
    const filename = `${sanitizeSlug(compiled.meta.name)}_outline.bdf`;
    triggerDownload(filename, text, "text/plain;charset=utf-8");
    showExportStatus(`${filename} (${compiled.chars.length}文字) を保存しました！`);
  });

  els.dlCodeMakerZipBtn.addEventListener("click", () => {
    const { compiled } = buildFullCompiled();
    const bytes = exportCodeMakerZip(compiled);
    const filename = `${sanitizeSlug(compiled.meta.name)}.zip`;
    triggerDownload(filename, bytes, "application/zip");
    showExportStatus(`${filename} (${compiled.chars.length}文字) を保存しました。Pyxel Code Maker の LOAD で開けます`);
  });

  els.copyPyxelCodeBtn.addEventListener("click", async () => {
    const { compiled } = buildFullCompiled();
    const code = buildPyxelSnippet(compiled.meta);
    els.pyxelSnippetBox.textContent = code;
    els.pyxelSnippetBox.hidden = false;
    let copied = false;
    try {
      await navigator.clipboard.writeText(code);
      copied = true;
    } catch {
      try {
        const range = document.createRange();
        range.selectNodeContents(els.pyxelSnippetBox);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
    }
    showExportStatus(copied ? "Pyxel 用 Python コードをコピーしました！" : "下のコードを選択してコピーできます。");
  });

  els.dlPreviewPngBtn.addEventListener("click", () => {
    const { compiled } = buildFullCompiled("kana");
    const pngCanvas = renderPreviewPngCanvas(els.previewCanvas, compiled.meta, 3);
    const filename = `${sanitizeSlug(compiled.meta.name)}_preview.png`;
    pngCanvas.toBlob((blob) => {
      if (blob) triggerDownload(filename, blob, "image/png");
    }, "image/png");
    showExportStatus(`${filename} を書き出しました！`);
  });

  els.dlSpecimenPngBtn.addEventListener("click", () => {
    const { compiled, lint } = buildFullCompiled();
    const sheetCanvas = renderSpecimenCanvas(compiled, lint, { outline: state.previewOutline });
    const filename = `${sanitizeSlug(compiled.meta.name)}_specimen.png`;
    sheetCanvas.toBlob((blob) => {
      if (blob) triggerDownload(filename, blob, "image/png");
    }, "image/png");
    showExportStatus(`${filename} (${compiled.chars.length}文字) を書き出しました！`);
  });
}

function populateColorDropdown() {
  els.textColorSelect.innerHTML = "";
  PYXEL_COLOR_NAMES.forEach((label, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    opt.textContent = label;
    if (idx === state.previewTextColor) opt.selected = true;
    els.textColorSelect.appendChild(opt);
  });
}

async function init() {
  populateColorDropdown();
  writeSavedList(loadSavedList());
  bindEvents();

  try {
    const resp = await fetch("data/kanji_packs.json");
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();
    kanjiStore = decodeKanjiPacks(json);
  } catch (err) {
    console.error("Failed to load kanji_packs.json:", err);
  }

  updateAll();
}

init();
