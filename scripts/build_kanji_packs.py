#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Pyxel Font Studio — Copyright (c) 2026 haruka_apps
"""Build data/kanji_packs.json (the 2,136 Joyo kanji used by Pyxel Font Studio)
from the Shinonome bitmap font sources.

The Shinonome font (東雲フォント) is in the public domain:
  "このアーカイブに含まれるすべてのフォントデータ、ドキュメント、スクリプト類は
   すべて Public Domain で提供されています。" (Shinonome LICENSE, /efont/, 2001)

Usage:
  git clone https://github.com/code4fukui/shinonome-font /tmp/shinonome-font
  python3 scripts/build_kanji_packs.py --shinonome /tmp/shinonome-font

The source tree only needs the `.bit` files below (12/14/16 dot, gothic + mincho/maru diffs).
"""

import argparse
import base64
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Four Joyo kanji are not in JIS X 0208 (the Shinonome character set). Their common
# JIS X 0208 forms are used instead; the font stores them under these code points.
JIS0208_SUBSTITUTE = {
    "𠮟": "叱",  # U+20B9F (outside the BMP) -> U+53F1
    "剝": "剥",  # U+525D -> U+5265
    "塡": "填",  # U+5861 -> U+586B
    "頰": "頬",  # U+9830 -> U+982C
}

# Short list of kanji shown first in the preview ("game words").
GAME_KANJI = (
    "一二三四五六七八九十百千万"
    "上下左右中大小山川森海空村城道門"
    "火水木金土日月光闇炎氷風雷"
    "人男女心力量王勇者魔敵剣盾弓薬宝箱鍵"
    "攻撃防御魔法回復装備道具勝負生死"
    "前後内外新旧白黒赤青黄緑文字言葉音色名"
)

PACKS = {
    "12_gothic": (12, "12/kanjic/font_src.bit", None),
    "12_mincho": (12, "12/kanjic/font_src.bit", "12/mincho/font_src_diff.bit"),
    "12_maru": (12, "12/kanjic/font_src.bit", "12/marumoji/font_src_diff.bit"),
    "14_gothic": (14, "14/kanjic/font_src.bit", None),
    "14_mincho": (14, "14/kanjic/font_src.bit", "14/mincho/font_src_diff.bit"),
    "16_gothic": (16, "16/kanjic/font_src.bit", None),
    "16_mincho": (16, "16/kanjic/font_src.bit", "16/mincho/font_src_diff.bit"),
}


def parse_bit_file(path, size):
    """Parse a Shinonome `.bit` file into {unicode_char: packed 1-bit rows}."""
    glyphs = {}
    bytes_per_row = math.ceil(size / 8)
    with open(path, "r", encoding="euc_jp", errors="replace") as f:
        lines = f.read().splitlines()

    i, n = 0, len(lines)
    while i < n:
        line = lines[i]
        if line.startswith("ENCODING "):
            enc = int(line.split()[1])
            hi, lo = (enc >> 8) & 0xFF, enc & 0xFF
            ch = None
            if 0x21 <= hi <= 0x7E and 0x21 <= lo <= 0x7E:
                try:
                    ch = bytes([hi | 0x80, lo | 0x80]).decode("euc_jp")
                except UnicodeDecodeError:
                    ch = None
            i += 1
            while i < n and not lines[i].startswith("BITMAP") and not lines[i].startswith("ENDCHAR"):
                i += 1
            if i < n and lines[i].startswith("BITMAP"):
                i += 1
                packed = bytearray(size * bytes_per_row)
                row = 0
                while i < n and not lines[i].startswith("ENDCHAR") and row < size:
                    for x, pix in enumerate(lines[i].strip()[:size]):
                        if pix in ("@", "#", "*", "1"):
                            packed[row * bytes_per_row + (x >> 3)] |= 1 << (7 - (x & 7))
                    row += 1
                    i += 1
                if ch and len(ch) == 1 and row == size:
                    glyphs[ch] = bytes(packed)
        i += 1
    return glyphs


def load_joyo(path):
    chars = []
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            if line.startswith("#"):
                continue
            chars.extend(c for c in line.strip() if not c.isspace())
    out = []
    for c in chars:
        c = JIS0208_SUBSTITUTE.get(c, c)
        if c not in out:
            out.append(c)
    return out


def pack(src_dir, size, base_rel, diff_rel, chars):
    glyphs = parse_bit_file(os.path.join(src_dir, base_rel), size)
    if diff_rel:
        glyphs.update(parse_bit_file(os.path.join(src_dir, diff_rel), size))
    glyph_bytes = size * math.ceil(size / 8)
    buf = bytearray()
    missing = []
    for ch in chars:
        g = glyphs.get(ch)
        if g is None:
            missing.append(ch)
            g = b"\x00" * glyph_bytes
        buf.extend(g)
    return base64.b64encode(bytes(buf)).decode("ascii"), missing


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--shinonome", required=True, help="Shinonome font source directory (contains 12/ 14/ 16/)")
    ap.add_argument("--joyo", default=os.path.join(HERE, "data", "joyo_kanji.txt"), help="Joyo kanji list")
    ap.add_argument("--out", default=os.path.join(HERE, "data", "kanji_packs.json"), help="Output JSON")
    args = ap.parse_args()

    chars = load_joyo(args.joyo)
    print(f"Joyo kanji: {len(chars)}")
    packs, failed = {}, {}
    for key, (size, base_rel, diff_rel) in PACKS.items():
        b64, missing = pack(args.shinonome, size, base_rel, diff_rel, chars)
        packs[key] = b64
        print(f"  {key}: missing={len(missing)}")
        if missing:
            failed[key] = missing

    joyo_set = set(chars)
    game = "".join(c for c in dict.fromkeys(GAME_KANJI) if c in joyo_set)
    out = {
        "version": 1,
        "license": "Public Domain (Shinonome Font derived)",
        "count": len(chars),
        "chars": "".join(chars),
        "gameKanji": game,
        "packs": packs,
    }
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote {args.out} ({os.path.getsize(args.out)} bytes)")
    if failed:
        print("ERROR: missing glyphs:", failed, file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
