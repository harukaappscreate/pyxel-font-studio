// SPDX-License-Identifier: MIT
// Pyxel Font Studio — Copyright (c) 2026 haruka_apps
// Export a BDF from the command line (no browser), using the same engine as the web page.
// Usage: node tools/export_bdf.mjs out.bdf ['{"size":12,"moodX":0.9,"author":"you"}']
import fs from "node:fs";
import path from "node:path";
import url from "node:url";

const root = path.dirname(path.dirname(url.fileURLToPath(import.meta.url)));
const [, , out = "font.bdf", overrides] = process.argv;
const imp = (p) => import(url.pathToFileURL(path.join(root, p)).href);
const se = await imp("src/studio_engine.js");
const ex = await imp("src/exporters.js");

const store = se.decodeKanjiPacks(JSON.parse(fs.readFileSync(path.join(root, "data/kanji_packs.json"), "utf8")));
const cfg = Object.assign(se.defaultStudioConfig(), overrides ? JSON.parse(overrides) : {});
const compiled = se.compileStudioFont(cfg, store);
fs.writeFileSync(out, ex.exportBDF(compiled));
console.log(`${out}: ${compiled.chars.length} chars, ${compiled.meta.width}x${compiled.meta.height}`);
