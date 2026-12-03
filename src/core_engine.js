// SPDX-License-Identifier: MIT
// Pyxel Font Studio — Copyright (c) 2026 haruka_apps
/**
 * Single shared compilation kernel for Pyxel Font Studio.
 * Runs identically in both the Browser sandboxed iframe and the Node.js CLI,
 * supporting both zero-from-scratch ASCII (95) + Japanese Kana (270 chars) and Way B BDF shaders.
 */
import { ASCII_CHARS, SKELETONS } from "./skeletons.js";
import { KANA_CHARS, KANA_SKELETONS } from "./kana_skeletons.js";
import { createMiniCanvas } from "./mini_canvas.js";

const ALPHANUM_RE = /^[A-Za-z0-9]$/;
export const JP_ALL_CHARS = ASCII_CHARS.concat(KANA_CHARS);

export function cloneStrokes(ch, customSkeletons = null) {
  const list =
    (customSkeletons && customSkeletons[ch]) ||
    SKELETONS[ch] ||
    KANA_SKELETONS[ch] ||
    [];
  const cloned = list.map((poly) => poly.map((pt) => [pt[0], pt[1]]));
  Object.defineProperty(cloned, "_char", { value: ch, enumerable: false });
  return cloned;
}

export function dilateBits(bits, w, h, diag = true) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!bits[y * w + x]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!diag && Math.abs(dx) + Math.abs(dy) > 1) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            out[ny * w + nx] = 1;
          }
        }
      }
    }
  }
  return out;
}

export function makeApi(w, h, activeChars, baseFont, customSkeletons = null) {
  return {
    ASCII: ASCII_CHARS,
    KANA: KANA_CHARS,
    JP_ALL: JP_ALL_CHARS,
    CHARS: activeChars,
    width: w,
    height: h,
    baseFont: baseFont
      ? {
          name: baseFont.name,
          width: baseFont.width,
          height: baseFont.height,
          baseline: baseFont.baseline,
          count: baseFont.chars.length,
        }
      : null,
    getStrokes(ch) {
      return cloneStrokes(ch, customSkeletons);
    },
    getBaseStrokes(ch) {
      return cloneStrokes(ch, null);
    },
    getBaseGlyph(ch) {
      return baseFont && baseFont.glyphs ? baseFont.glyphs[ch] || null : null;
    },
    dilate(bits, bw = w, bh = h, diag = true) {
      return dilateBits(bits, bw, bh, diag);
    },
    outlineOnly(bits, bw = w, bh = h, diag = true) {
      const d = dilateBits(bits, bw, bh, diag);
      for (let i = 0; i < d.length; i++) {
        if (bits[i]) d[i] = 0;
      }
      return d;
    },
    shift(bits, bw = w, bh = h, dx = 0, dy = 0) {
      const out = new Uint8Array(bw * bh);
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          const sx = x - dx;
          const sy = y - dy;
          if (sx >= 0 && sx < bw && sy >= 0 && sy < bh) {
            out[y * bw + x] = bits[sy * bw + sx];
          }
        }
      }
      return out;
    },
    drawBitmap(ctx, rows, scale = 1, offsetX = 0, offsetY = 0) {
      if (!Array.isArray(rows)) return;
      ctx.save();
      ctx.fillStyle = "#fff";
      for (let y = 0; y < rows.length; y++) {
        const row = String(rows[y] || "");
        for (let x = 0; x < row.length; x++) {
          const c = row[x];
          if (c !== "." && c !== " " && c !== "0" && c !== "_") {
            ctx.fillRect(offsetX + x * scale, offsetY + y * scale, scale, scale);
          }
        }
      }
      ctx.restore();
    },
    drawBaseGlyph(ctx, ch, opts = {}) {
      const g = baseFont && baseFont.glyphs ? baseFont.glyphs[ch] : null;
      if (!g) return;
      const bw = g.width;
      const bh = g.height;
      const scaleX = opts.scaleX ?? (w / Math.max(1, bw));
      const scaleY = opts.scaleY ?? (h / Math.max(1, bh));
      const offsetX = opts.offsetX ?? 0;
      const offsetY = opts.offsetY ?? 0;
      const slant = opts.slant ?? 0;
      const boldX = opts.boldX ?? 0;
      const boldY = opts.boldY ?? 0;
      const pw = Math.max(0.75, scaleX * (1 + boldX * 0.45));
      const ph = Math.max(0.75, scaleY * (1 + boldY * 0.45));

      ctx.save();
      ctx.fillStyle = "#fff";
      for (let y = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++) {
          if (!g.bits[y * bw + x]) continue;
          const px = offsetX + x * scaleX + (bh * 0.5 - y) * slant;
          const py = offsetY + y * scaleY;
          ctx.fillRect(px, py, pw, ph);
        }
      }
      ctx.restore();
    },
    drawStrokes(ctx, strokes, opts = {}) {
      if (!Array.isArray(strokes) || strokes.length === 0) return;
      const padX = opts.padX ?? 0;
      const padY = opts.padY ?? 0;
      const scaleX = opts.scaleX ?? Math.max(1, w - padX * 2);
      const scaleY = opts.scaleY ?? Math.max(1, h - padY * 2);
      const offsetX = opts.offsetX ?? padX;
      const offsetY = opts.offsetY ?? padY;
      const slant = opts.slant ?? 0;
      const lineWidth = opts.lineWidth ?? Math.max(1, Math.min(w, h) * 0.13);
      const lineCap = opts.lineCap ?? "butt";
      const lineJoin = opts.lineJoin ?? "bevel";
      const serif = opts.serif ?? 0;
      const contrast = opts.contrast ?? 0;
      const uroko = opts.uroko ?? 0;
      const snap = opts.snap ?? (w <= 12 && h <= 12);
      const shadowX = opts.shadowX ?? 0;
      const shadowY = opts.shadowY ?? 0;

      const mapPt = (nx, ny) => {
        let px = offsetX + nx * scaleX + (0.5 - ny) * slant * scaleX;
        let py = offsetY + ny * scaleY;
        if (snap) {
          px = Math.round(px - 0.5) + 0.5;
          py = Math.round(py - 0.5) + 0.5;
        }
        return [px, py];
      };

      const glyphChar = strokes._char || "";
      const allowSerif = serif > 0 && (!glyphChar || ALPHANUM_RE.test(glyphChar));

      const renderPass = (dx, dy) => {
        ctx.save();
        ctx.strokeStyle = "#fff";
        ctx.fillStyle = "#fff";
        ctx.lineWidth = lineWidth;
        ctx.lineCap = lineCap;
        ctx.lineJoin = lineJoin;
        ctx.miterLimit = 1.6;

        for (const poly of strokes) {
          if (!poly || poly.length < 2) continue;

          if (
            poly.length === 2 &&
            Math.hypot(poly[1][0] - poly[0][0], poly[1][1] - poly[0][1]) < 0.09
          ) {
            const mx = (poly[0][0] + poly[1][0]) * 0.5;
            const my = (poly[0][1] + poly[1][1]) * 0.5;
            const [cx, cy] = mapPt(mx, my);
            if (snap) {
              const dw = Math.max(1, Math.round(lineWidth));
              const ix = Math.floor(cx + dx) - Math.floor((dw - 1) / 2);
              const iy = Math.floor(cy + dy) - Math.floor((dw - 1) / 2);
              ctx.fillRect(ix, iy, dw, dw);
            } else {
              const dotSize = Math.max(1.6, lineWidth);
              ctx.fillRect(cx + dx - dotSize * 0.5, cy + dy - dotSize * 0.5, dotSize, dotSize);
            }
            continue;
          }

          if (contrast > 0) {
            for (let i = 1; i < poly.length; i++) {
              const p0 = poly[i - 1];
              const p1 = poly[i];
              const [x0, y0] = mapPt(p0[0], p0[1]);
              const [x1, y1] = mapPt(p1[0], p1[1]);
              const sdx = x1 - x0;
              const sdy = y1 - y0;
              const slen = Math.hypot(sdx, sdy);
              const cosT = slen > 1e-6 ? Math.abs(sdx) / slen : 0;
              const sinT = slen > 1e-6 ? Math.abs(sdy) / slen : 0;
              const factor = 1 - contrast * 0.55 * cosT * cosT + contrast * 0.45 * sinT * sinT;
              ctx.lineWidth = Math.max(0.55, lineWidth * factor);
              ctx.beginPath();
              ctx.moveTo(x0 + dx, y0 + dy);
              ctx.lineTo(x1 + dx, y1 + dy);
              ctx.stroke();
            }
            ctx.lineWidth = lineWidth;
          } else {
            ctx.beginPath();
            const [sx, sy] = mapPt(poly[0][0], poly[0][1]);
            ctx.moveTo(sx + dx, sy + dy);
            for (let i = 1; i < poly.length; i++) {
              const [px, py] = mapPt(poly[i][0], poly[i][1]);
              ctx.lineTo(px + dx, py + dy);
            }
            ctx.stroke();
          }

          if (uroko > 0) {
            const pPrev = poly[poly.length - 2];
            const pEnd = poly[poly.length - 1];
            const hdx = pEnd[0] - pPrev[0];
            const hdy = pEnd[1] - pPrev[1];
            const hlen = Math.hypot(hdx, hdy);
            const isClosedRing = Math.hypot(poly[0][0] - pEnd[0], poly[0][1] - pEnd[1]) < 0.05;
            if (!isClosedRing && hlen >= 0.16 && hdx > Math.abs(hdy) * 1.4) {
              const [ex, ey] = mapPt(pEnd[0], pEnd[1]);
              const u = uroko * Math.max(0.85, lineWidth * 0.72);
              ctx.beginPath();
              ctx.moveTo(ex + dx - u * 0.85, ey + dy);
              ctx.lineTo(ex + dx + u * 0.15, ey + dy - u * 1.05);
              ctx.lineTo(ex + dx + u * 0.25, ey + dy + 0.2);
              ctx.closePath();
              ctx.fill();
            }
          }

          if (allowSerif) {
            const ends = [
              [0, 1],
              [poly.length - 1, poly.length - 2],
            ];
            for (const [endIdx, adjIdx] of ends) {
              const p = poly[endIdx];
              const adj = poly[adjIdx];
              const isVerticalEnd = Math.abs(adj[1] - p[1]) > Math.abs(adj[0] - p[0]) * 1.1;
              if (isVerticalEnd && (p[1] <= 0.16 || Math.abs(p[1] - 0.80) <= 0.05 || p[1] >= 0.90)) {
                const [ex, ey] = mapPt(p[0], p[1]);
                ctx.beginPath();
                ctx.moveTo(ex + dx - serif, ey + dy);
                ctx.lineTo(ex + dx + serif, ey + dy);
                ctx.stroke();
              }
            }
          }
        }
        ctx.restore();
      };

      renderPass(0, 0);
      if (shadowX !== 0 || shadowY !== 0) {
        renderPass(shadowX, shadowY);
      }
    },
  };
}

export function buildParamsValues(paramDefs, overrides) {
  const out = {};
  if (paramDefs && typeof paramDefs === "object") {
    for (const [k, def] of Object.entries(paramDefs)) {
      out[k] = def && typeof def === "object" && "value" in def ? def.value : def;
    }
  }
  if (overrides && typeof overrides === "object") {
    for (const [k, v] of Object.entries(overrides)) {
      out[k] = v;
    }
  }
  return out;
}

export function extractParamSchema(paramDefs, params) {
  const paramSchema = [];
  if (paramDefs && typeof paramDefs === "object") {
    for (const [k, def] of Object.entries(paramDefs)) {
      if (def && typeof def === "object" && "value" in def) {
        paramSchema.push({
          key: k,
          label: String(def.label ?? k),
          value: Number(params[k] ?? def.value),
          min: Number(def.min ?? 0),
          max: Number(def.max ?? 10),
          step: Number(def.step ?? 0.1),
        });
      }
    }
  }
  return paramSchema;
}

export function compileFontSpec(spec, {
  paramOverrides = {},
  baseFont = null,
  invokeDrawGlyph = null,
  invokePostProcess = null,
  missingBaseError = "このレシピは mode: 'bdf' です。ベースフォントを読み込んでください。",
} = {}) {
  const started = performance.now();
  const mode = spec.mode === "bdf" ? "bdf" : "stroke";
  if (mode === "bdf" && !baseFont) {
    throw new Error(missingBaseError);
  }

  const params = buildParamsValues(spec.params, paramOverrides);
  const charset = String(spec.charset || "ascii").toLowerCase();
  let activeChars = ASCII_CHARS;
  if (mode === "bdf" && baseFont) {
    activeChars = baseFont.chars;
  } else if (charset === "jp" || charset === "ascii+kana") {
    activeChars = JP_ALL_CHARS;
  } else if (charset === "kana") {
    activeChars = KANA_CHARS;
  }

  const rawW = typeof spec.width === "function" ? spec.width(params, baseFont) : spec.width;
  const rawH = typeof spec.height === "function" ? spec.height(params, baseFont) : spec.height;
  const w = Math.max(4, Math.min(48, Math.round(Number(rawW ?? (baseFont ? baseFont.width : 12)))));
  const h = Math.max(4, Math.min(48, Math.round(Number(rawH ?? (baseFont ? baseFont.height : 12)))));
  const rawBase = typeof spec.baseline === "function" ? spec.baseline(params, baseFont, h) : spec.baseline;
  const baseline = Math.max(
    1,
    Math.min(h, Math.round(Number(rawBase ?? Math.round(h * (baseFont ? baseFont.baseline / Math.max(1, baseFont.height) : 0.82)))))
  );
  const threshold = Math.max(1, Math.min(254, Math.round(Number(spec.threshold ?? 110))));
  const monospace = Boolean(spec.monospace ?? false);
  const defaultTracking = Math.max(0, Math.min(6, Math.round(Number(spec.tracking ?? 1))));

  const canvas = createMiniCanvas(w, h);
  const ctx = canvas.getContext("2d");
  const customSkeletons = spec.skeletons && typeof spec.skeletons === "object" ? spec.skeletons : null;
  const api = makeApi(w, h, activeChars, baseFont, customSkeletons);

  const glyphs = {};
  for (const ch of activeChars) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const customRows = spec.glyphs && spec.glyphs[ch];
    if (Array.isArray(customRows)) {
      api.drawBitmap(ctx, customRows, 1, 0, 0);
    } else if (typeof spec.drawGlyph === "function") {
      if (invokeDrawGlyph) invokeDrawGlyph(spec.drawGlyph, ctx, ch, params, api);
      else spec.drawGlyph(ctx, ch, params, api);
    } else if (mode === "bdf") {
      api.drawBaseGlyph(ctx, ch, { slant: params.slant ?? 0 });
    } else {
      api.drawStrokes(ctx, api.getStrokes(ch), {
        lineWidth: params.thickness ?? 1.4,
        slant: params.slant ?? 0,
        serif: params.serif ?? 0,
      });
    }

    const img = ctx.getImageData(0, 0, w, h).data;
    let bits = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const a = img[i * 4 + 3];
      const lum = Math.max(img[i * 4], img[i * 4 + 1], img[i * 4 + 2]);
      bits[i] = (lum * a) / 255 >= threshold ? 1 : 0;
    }

    if (typeof spec.postProcess === "function" && !Array.isArray(customRows)) {
      const processed = invokePostProcess
        ? invokePostProcess(spec.postProcess, bits, w, h, ch, params, api)
        : spec.postProcess(bits, w, h, ch, params, api);
      if (processed && processed.length === w * h) {
        bits = processed instanceof Uint8Array ? processed : Uint8Array.from(processed, (v) => (v ? 1 : 0));
      }
    }

    let minX = w, maxX = -1, minY = h, maxY = -1, inkCount = 0;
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

    let dwidth = w;
    if (spec.glyphWidths && Number.isFinite(Number(spec.glyphWidths[ch]))) {
      dwidth = Math.max(2, Math.min(w + 6, Math.round(Number(spec.glyphWidths[ch]))));
    } else if (!monospace) {
      if (ch === " ") {
        dwidth = Math.max(2, Math.round(w * 0.45));
      } else if (ch === "\u3000") {
        dwidth = w;
      } else if (mode === "bdf" && baseFont && baseFont.glyphs[ch]) {
        const baseDw = baseFont.glyphs[ch].dwidth;
        const scaledDw = Math.round((baseDw / Math.max(1, baseFont.width)) * w);
        const inkBased = inkCount > 0 ? maxX + 1 + defaultTracking : scaledDw;
        dwidth = Math.max(3, Math.min(w + 2, ch.charCodeAt(0) > 0x7e ? Math.max(scaledDw, inkBased) : inkBased));
      } else if (ch.charCodeAt(0) >= 0x3040) {
        dwidth = inkCount > 0
          ? Math.max(Math.round(w * 0.78), Math.min(w + 2, maxX + 1 + defaultTracking))
          : w;
      } else if (inkCount > 0) {
        dwidth = Math.max(3, Math.min(w + 2, maxX + 1 + defaultTracking));
      } else {
        dwidth = Math.max(3, Math.round(w * 0.5));
      }
    }

    glyphs[ch] = {
      code: ch.charCodeAt(0),
      bits,
      inkCount,
      minX: inkCount > 0 ? minX : 0,
      maxX: inkCount > 0 ? maxX : -1,
      minY: inkCount > 0 ? minY : 0,
      maxY: inkCount > 0 ? maxY : -1,
      dwidth,
    };
  }

  return {
    meta: {
      mode,
      charset,
      name: String(spec.name ?? "Custom Retro Font"),
      author: String(spec.author ?? ""),
      width: w,
      height: h,
      baseline,
      monospace,
      tracking: defaultTracking,
      paramSchema: extractParamSchema(spec.params, params),
      params,
      baseFontName: mode === "bdf" && baseFont ? baseFont.name : null,
    },
    chars: activeChars,
    glyphs,
    elapsedMs: Number((performance.now() - started).toFixed(2)),
  };
}
