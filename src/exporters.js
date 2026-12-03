// SPDX-License-Identifier: MIT
// Pyxel Font Studio — Copyright (c) 2026 haruka_apps
/**
 * Pyxel Font Studio Exporters:
 * - Pyxel BDF 2.1 (main & +1px dilated outline) with custom Font Name + Author metadata
 * - Crisp PNG exporters (Specimen Contact Sheet & Live Game Preview upscaler)
 * - Copyable Pyxel 3.0.5 Python snippet
 */

export const PYXEL_PALETTE = [
  "#000000", "#2B335F", "#7E2072", "#19959C",
  "#8B4852", "#395C98", "#A9C1FF", "#EEEEEE",
  "#D4186C", "#D38441", "#E9C35B", "#70C6A9",
  "#7696DE", "#A3A3A3", "#FF9798", "#EDC7B0",
];

function sanitizePsName(name) {
  const s = String(name || "PyxelFontStudio").replace(/[^A-Za-z0-9_-]/g, "");
  return s || "PyxelFontStudio";
}

function sortedCompiledChars(compiled) {
  return [...compiled.chars].sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0));
}

function buildBdfText(charsList, w, h, baseline, meta, getGlyphRecord) {
  const descent = Math.max(0, h - baseline);
  const ascent = Math.max(1, h - descent);
  const bbxYOff = -descent;
  const family = String(meta.name || "PyxelFontStudio").replace(/["\r\n]/g, " ").trim() || "PyxelFontStudio";
  // The font belongs to whoever made it: write an author / copyright line only when one was entered.
  const author = String(meta.author || "").replace(/["\r\n]/g, " ").trim();
  const year = new Date().getFullYear();
  const xlfdName = sanitizePsName(family);
  const hexBytesPerRow = Math.ceil(w / 8);

  const props = [
    `FAMILY_NAME "${family}"`,
    `FONT_ASCENT ${ascent}`,
    `FONT_DESCENT ${descent}`,
    'CHARSET_REGISTRY "iso10646"',
    'CHARSET_ENCODING "1"',
  ];
  if (author) props.push(`COPYRIGHT "Copyright (c) ${year} ${author}"`);

  const lines = [
    "STARTFONT 2.1",
    `COMMENT Made with Pyxel Font Studio (${family})`,
    ...(author ? [`COMMENT Author: ${author}`] : []),
    `FONT -${xlfdName}-${xlfdName}-medium-R-normal--${h}-${h * 10}-75-75-${meta.monospace ? "C" : "P"}-${w * 10}-iso10646-1`,
    `SIZE ${h} 75 75`,
    `FONTBOUNDINGBOX ${w} ${h} 0 ${bbxYOff}`,
    `STARTPROPERTIES ${props.length}`,
    ...props,
    "ENDPROPERTIES",
    `CHARS ${charsList.length}`,
  ];

  for (const ch of charsList) {
    const rec = getGlyphRecord(ch);
    const code = ch.charCodeAt(0);
    const hexCode = code.toString(16).toUpperCase().padStart(4, "0");
    const dwidth = Math.max(1, rec.dwidth);
    const swidth = Math.round((dwidth * 1000) / Math.max(1, h));

    lines.push(`STARTCHAR U+${hexCode}`);
    lines.push(`ENCODING ${code}`);
    lines.push(`SWIDTH ${swidth} 0`);
    lines.push(`DWIDTH ${dwidth} 0`);
    lines.push(`BBX ${w} ${h} 0 ${bbxYOff}`);
    lines.push("BITMAP");

    for (let y = 0; y < h; y++) {
      let rowHex = "";
      for (let bx = 0; bx < hexBytesPerRow; bx++) {
        let byteVal = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = bx * 8 + bit;
          if (x < w && rec.bits[y * w + x]) {
            byteVal |= 1 << (7 - bit);
          }
        }
        rowHex += byteVal.toString(16).toUpperCase().padStart(2, "0");
      }
      lines.push(rowHex);
    }
    lines.push("ENDCHAR");
  }

  lines.push("ENDFONT", "");
  return lines.join("\n");
}

export function exportBDF(compiled) {
  const { meta, glyphs } = compiled;
  const w = meta.width;
  const h = meta.height;
  const sorted = sortedCompiledChars(compiled);

  return buildBdfText(sorted, w, h, meta.baseline, meta, (ch) => {
    const g = glyphs[ch];
    return {
      dwidth: g ? g.dwidth : w,
      bits: g ? g.bits : new Uint8Array(w * h),
    };
  });
}

export function exportOutlineBDF(compiled, diag = true) {
  const { meta, glyphs } = compiled;
  const w = meta.width;
  const h = meta.height;
  const outW = w + 2;
  const outH = h + 2;
  const outBaseline = meta.baseline + 1;
  const sorted = sortedCompiledChars(compiled);
  const outMeta = { ...meta, name: `${meta.name} Outline` };

  return buildBdfText(sorted, outW, outH, outBaseline, outMeta, (ch) => {
    const g = glyphs[ch];
    const outBits = new Uint8Array(outW * outH);
    if (g && g.inkCount > 0) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (!g.bits[y * w + x]) continue;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (!diag && Math.abs(dx) + Math.abs(dy) > 1) continue;
              const ox = x + 1 + dx;
              const oy = y + 1 + dy;
              if (ox >= 0 && ox < outW && oy >= 0 && oy < outH) {
                outBits[oy * outW + ox] = 1;
              }
            }
          }
        }
      }
    }
    return {
      dwidth: g ? g.dwidth : w,
      bits: outBits,
    };
  });
}

/**
 * Renders a crisp specimen sheet PNG showing up to all ~2,406 characters with font metadata.
 */
export function renderSpecimenCanvas(compiled, lintResult, opts = {}) {
  const { meta, chars, glyphs } = compiled;
  const count = chars.length;
  const isDense = count > 450;
  const cols = isDense ? 40 : count > 120 ? 20 : 16;
  const rows = Math.ceil(count / cols);
  const zoom = isDense ? 2 : 3;
  const cellW = meta.width * zoom + (isDense ? 6 : 12);
  const cellH = meta.height * zoom + (isDense ? 11 : 18);
  const pad = 20;
  const headerH = 74;
  const footerH = 92;

  const canvas = document.createElement("canvas");
  canvas.width = pad * 2 + cols * cellW;
  canvas.height = headerH + rows * cellH + footerH;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#10141f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#eeeeee";
  ctx.font = "bold 18px -apple-system, ui-monospace, sans-serif";
  ctx.fillText(`${meta.name}${meta.author ? `  by ${meta.author}` : ""}  |  ${meta.width}x${meta.height} · ${count}文字`, pad, 30);

  ctx.fillStyle = lintResult.score >= 95 ? "#70C6A9" : "#E9C35B";
  ctx.font = "bold 13px -apple-system, ui-monospace, sans-serif";
  ctx.fillText(`Pyxel Font Studio  |  読みやすさスコア: ${lintResult.score}/100  |  商用・ゲーム利用フリー`, pad, 54);

  for (let i = 0; i < count; i++) {
    const ch = chars[i];
    const g = glyphs[ch];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = pad + col * cellW;
    const cy = headerH + row * cellH;

    ctx.fillStyle = "#171d2c";
    ctx.fillRect(cx + 1, cy + 1, cellW - 2, cellH - 2);
    ctx.strokeStyle = "#2b335f";
    ctx.strokeRect(cx + 1.5, cy + 1.5, cellW - 3, cellH - 3);

    const ox = Math.floor(cx + (cellW - meta.width * zoom) * 0.5);
    const oy = cy + 2;

    ctx.fillStyle = "#eeeeee";
    for (let y = 0; y < meta.height; y++) {
      for (let x = 0; x < meta.width; x++) {
        if (g && g.bits[y * meta.width + x]) {
          ctx.fillRect(ox + x * zoom, oy + y * zoom, zoom, zoom);
        }
      }
    }

    if (!isDense || zoom >= 2) {
      ctx.fillStyle = "#8ea0c9";
      ctx.font = isDense ? "8px -apple-system, sans-serif" : "10px -apple-system, sans-serif";
      ctx.fillText(ch === " " || ch === "\u3000" ? "SP" : ch, cx + 3, cy + cellH - 3);
    }
  }

  const fy = headerH + rows * cellH + 10;
  ctx.fillStyle = "#0b0e18";
  ctx.fillRect(pad, fy, canvas.width - pad * 2, footerH - 22);
  ctx.strokeStyle = "#395C98";
  ctx.strokeRect(pad + 0.5, fy + 0.5, canvas.width - pad * 2 - 1, footerH - 23);

  const hasKanji = count > 300;
  const sampleLines = hasKanji
    ? [
        { text: "1UP 012345  勇者は 炎の 魔法を となえた!", color: PYXEL_PALETTE[10] },
        { text: "魔王に 128 の ダメージ! 冒険の 書に 記録した", color: PYXEL_PALETTE[7] },
      ]
    : [
        { text: "1UP 012345  スライムが あらわれた!", color: PYXEL_PALETTE[10] },
        { text: "あいうえお カキクケコ がぎぐ ぱぴぷ 0O 1Il", color: PYXEL_PALETTE[7] },
      ];

  const sampleScale = 2;
  const useOutline = Boolean(opts.outline ?? true);
  let ly = fy + 10;
  for (const item of sampleLines) {
    let lx = pad + 14;
    for (const ch of item.text) {
      const g = glyphs[ch] || glyphs[" "];
      if (g && g.inkCount > 0) {
        if (useOutline) {
          ctx.fillStyle = "#2B335F";
          for (let y = 0; y < meta.height; y++) {
            for (let x = 0; x < meta.width; x++) {
              if (!g.bits[y * meta.width + x]) continue;
              for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                  ctx.fillRect(lx + (x + dx) * sampleScale, ly + (y + dy) * sampleScale, sampleScale, sampleScale);
                }
              }
            }
          }
        }
        ctx.fillStyle = item.color;
        for (let y = 0; y < meta.height; y++) {
          for (let x = 0; x < meta.width; x++) {
            if (g.bits[y * meta.width + x]) {
              ctx.fillRect(lx + x * sampleScale, ly + y * sampleScale, sampleScale, sampleScale);
            }
          }
        }
      }
      lx += (g ? g.dwidth : meta.width) * sampleScale;
    }
    ly += meta.height * sampleScale + 10;
  }

  return canvas;
}

/**
 * Upscales the 256x144 game preview canvas with crisp nearest-neighbor scaling + clean caption bar.
 */
export function renderPreviewPngCanvas(sourceCanvas, meta, scale = 3) {
  const capH = 34;
  const out = document.createElement("canvas");
  out.width = sourceCanvas.width * scale;
  out.height = sourceCanvas.height * scale + capH;
  const ctx = out.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sourceCanvas, 0, 0, out.width, sourceCanvas.height * scale);

  ctx.fillStyle = "#0b0e18";
  ctx.fillRect(0, sourceCanvas.height * scale, out.width, capH);
  ctx.fillStyle = "#e9c35b";
  ctx.font = "bold 14px -apple-system, ui-monospace, sans-serif";
  ctx.fillText(`${meta.name} (${meta.width}x${meta.height})${meta.author ? `  —  by ${meta.author}` : ""}`, 14, out.height - 11);
  return out;
}

// File name used for downloads; the Pyxel snippet must use the same name.
export function fileSlug(name) {
  return String(name || "my_pyxel_font")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "my_pyxel_font";
}

export function buildPyxelSnippet(meta) {
  const slug = fileSlug(meta.name);
  return `import pyxel

pyxel.init(256, 144, title="${String(meta.name || "Pyxel Font").replace(/"/g, "'")}")
font_main = pyxel.Font("${slug}.bdf")
font_edge = pyxel.Font("${slug}_outline.bdf")

def draw_outlined(x, y, text, col=10, edge=1):
    pyxel.text(x - 1, y - 1, text, edge, font_edge)
    pyxel.text(x, y, text, col, font_main)

def update():
    pass

def draw():
    pyxel.cls(0)
    draw_outlined(14, 24, "勇者は 炎の 魔法を となえた!", 7, 1)
    draw_outlined(14, 48, "魔王に 128 の ダメージ!", 10, 1)

pyxel.run(update, draw)
`;
}

/* ---------- Pyxel Code Maker project (.zip) ---------- */

// An empty Pyxel resource file (no images, sounds or music), written by Pyxel 3.0.5 `pyxel.save()`.
// Code Maker needs a my_resource.pyxres next to main.py to open a project.
const EMPTY_PYXRES_BASE64 =
  "UEsDBBQAAAAIAAAAIQDlOu9ZtgAAABEVAAATAAAAcHl4ZWxfcmVzb3VyY2UudG9tbO1YMQ7DIAzceYWfkLZqN16CUIWCkyAFSGMn/X4VKVm7taqq2zjgPFhg37mrcw56X3mWVAtZOhnjXMqhZ/HePFPUgSydrzczcOoH3UEMGsiSc43332JoGjmH6S0n5V7mliw1oP9L6qQuJW7kUpVlO/FGazmWax2XfADuOm51BzIxR7J0aRAGucG7wWdAoUARRWdA14SigEyChIQuhmeAn4JJhIHGcOGDE5O8SGq3MMKP/cLv7r4AUEsBAhQDFAAAAAgAAAAhAOU671m2AAAAERUAABMAAAAAAAAAAAAAAKSBAAAAAHB5eGVsX3Jlc291cmNlLnRvbWxQSwUGAAAAAAEAAQBBAAAA5wAAAAAA";

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Minimal ZIP writer (stored, no compression). entries: [{ name, data: Uint8Array | string }]
 */
export function buildZip(entries) {
  const enc = new TextEncoder();
  const files = entries.map((e) => {
    const data = typeof e.data === "string" ? enc.encode(e.data) : e.data;
    return { name: enc.encode(e.name), data, crc: crc32(data) };
  });
  // DOS date/time: 1980-01-01 00:00 (fixed, so the same input gives the same file)
  const dosTime = 0;
  const dosDate = (0 << 9) | (1 << 5) | 1;

  let size = 22;
  for (const f of files) size += 30 + f.name.length + f.data.length + 46 + f.name.length;
  const out = new Uint8Array(size);
  const dv = new DataView(out.buffer);
  let pos = 0;
  const offsets = [];
  for (const f of files) {
    offsets.push(pos);
    dv.setUint32(pos, 0x04034b50, true);
    dv.setUint16(pos + 4, 20, true);
    dv.setUint16(pos + 6, 0x0800, true); // UTF-8 names
    dv.setUint16(pos + 8, 0, true); // stored
    dv.setUint16(pos + 10, dosTime, true);
    dv.setUint16(pos + 12, dosDate, true);
    dv.setUint32(pos + 14, f.crc, true);
    dv.setUint32(pos + 18, f.data.length, true);
    dv.setUint32(pos + 22, f.data.length, true);
    dv.setUint16(pos + 26, f.name.length, true);
    dv.setUint16(pos + 28, 0, true);
    out.set(f.name, pos + 30);
    out.set(f.data, pos + 30 + f.name.length);
    pos += 30 + f.name.length + f.data.length;
  }
  const cdStart = pos;
  files.forEach((f, i) => {
    dv.setUint32(pos, 0x02014b50, true);
    dv.setUint16(pos + 4, 20, true);
    dv.setUint16(pos + 6, 20, true);
    dv.setUint16(pos + 8, 0x0800, true);
    dv.setUint16(pos + 10, 0, true);
    dv.setUint16(pos + 12, dosTime, true);
    dv.setUint16(pos + 14, dosDate, true);
    dv.setUint32(pos + 16, f.crc, true);
    dv.setUint32(pos + 20, f.data.length, true);
    dv.setUint32(pos + 24, f.data.length, true);
    dv.setUint16(pos + 28, f.name.length, true);
    dv.setUint16(pos + 30, 0, true);
    dv.setUint16(pos + 32, 0, true);
    dv.setUint16(pos + 34, 0, true);
    dv.setUint16(pos + 36, 0, true);
    dv.setUint32(pos + 38, 0, true);
    dv.setUint32(pos + 42, offsets[i], true);
    out.set(f.name, pos + 46);
    pos += 46 + f.name.length;
  });
  dv.setUint32(pos, 0x06054b50, true);
  dv.setUint16(pos + 8, files.length, true);
  dv.setUint16(pos + 10, files.length, true);
  dv.setUint32(pos + 12, pos - cdStart, true);
  dv.setUint32(pos + 16, cdStart, true);
  return out;
}

/**
 * Builds a Pyxel Code Maker project ZIP: <name>/main.py, my_resource.pyxres and both BDF files.
 * Open it with LOAD in Pyxel Code Maker (https://kitao.dev/pyxel/code-maker/) and press RUN.
 */
export function exportCodeMakerZip(compiled) {
  const slug = fileSlug(compiled.meta.name);
  const code = `# ${String(compiled.meta.name || "My Pyxel Font").replace(/[\r\n]/g, " ")}\n` +
    "# Pyxel Font Studio で作ったフォントの見本です。自由に書き換えてください。\n\n" +
    buildPyxelSnippet(compiled.meta);
  return buildZip([
    { name: `${slug}/.pyxapp_startup_script`, data: "main.py" },
    { name: `${slug}/main.py`, data: code },
    { name: `${slug}/my_resource.pyxres`, data: base64ToBytes(EMPTY_PYXRES_BASE64) },
    { name: `${slug}/${slug}.bdf`, data: exportBDF(compiled) },
    { name: `${slug}/${slug}_outline.bdf`, data: exportOutlineBDF(compiled, true) },
  ]);
}
