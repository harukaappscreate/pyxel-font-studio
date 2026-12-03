# Pyxel Font Studio

ブラウザで、Pyxel 用の日本語ドットフォント（BDF）を作る道具です。AI は使いません。インストールも要りません。

英数字・かな・記号・常用漢字 2,136 字の、合わせて 2,414 字が入ったフォントを書き出せます。

![Pyxel Font Studio の画面](images/screenshot.png)

書き出したフォントを Pyxel 3 で表示した例（縁取りつき）：

![書き出したフォントを Pyxel で表示](images/pyxel_sample.png)

## 使い方

**ブラウザで開くだけで使えます：https://harukaappscreate.github.io/pyxel-font-studio/**

手元で動かすときは、`index.html` をそのまま開くと動きません（データを読み込むため）。フォルダで簡単なサーバーを立てて開いてください。

```sh
cd pyxel-font-studio
python3 -m http.server 8000
# ブラウザで http://localhost:8000/ を開く
```

1. 「つくる」で、ムード地図・大きさ（12 / 14 / 16）・かたち（縦長 / 正方形 / ワイド）・太さ・かざり・あそび加工を選ぶ
2. 気になる字は、プレビューの字をクリックするか「1文字」で、1 ドットずつ直す
3. 「書き出す」で、本体 `.bdf` と縁取り `.bdf` を保存する。「Pyxelコードをコピー」で、そのまま動くコードも出せます
4. 「Code Maker 用 .zip」を保存すると、[Pyxel Code Maker](https://kitao.dev/pyxel/code-maker/) の Load でそのまま開けます。Run を押すと、作ったフォントで文字が出ます（`main.py`・空の `my_resource.pyxres`・BDF 2 本入り）

作った設定は「マイ保存」に残せます。設定を `.json` で保存・読み込みもできます。

### Pyxel で使う

```python
import pyxel

pyxel.init(256, 144)
font = pyxel.Font("my_rpg_mincho_16.bdf")

def draw():
    pyxel.cls(0)
    pyxel.text(8, 8, "勇者は 炎の 魔法を となえた!", 7, font)

pyxel.run(lambda: None, draw)
```

## 入っている字

- 英数字・記号（ASCII）95 字、かな・記号 183 字：この道具の中で、線の骨組みから作っています
- 常用漢字 2,136 字：東雲フォント（Public Domain）の 12 / 14 / 16 ドットの字を使っています
- 「𠮟」「剝」「塡」「頰」は、東雲フォントにないため、「叱」「剥」「填」「頬」の字として入っています
- ほかの字は「1文字」→「文字を追加」で足せます。足した字は空のマスから、自分で描きます
- 絵文字など、U+FFFF より後ろの字は入れられません

## 確かめたこと

- 書き出した `.bdf`（2,414 字）を Pyxel 3.0.5 の `pyxel.Font` で読み込み、表示できること
- 「Pyxelコードをコピー」で出るコードが、書き出したファイル名のまま動くこと
- 「Code Maker 用 .zip」（全部入り 2,414 字、約 0.9 MB）を Pyxel Code Maker（Pyxel 3.0.5）の Load で開き、Run で表示できること
- デスクトップの Chrome（幅 1400 / 1024）と、スマホ幅（390）で表示が崩れないこと

## ライセンス

- この道具のコードは MIT License です（`LICENSE`、Copyright (c) 2026 haruka_apps）。
- **書き出したフォントは、作った人のものです。** この道具の名前やクレジットを書く必要はありません。作者名は、入れたときだけフォントに書き込みます。
- 漢字のデータ `data/kanji_packs.json` は東雲フォント由来で、Public Domain です。詳しくは `THIRD_PARTY_NOTICES.md` を見てください。

## 漢字データの作り直し

`data/kanji_packs.json` は、東雲フォントのソースから作り直せます（同じ内容のファイルができることを確認済み）。

```sh
git clone https://github.com/code4fukui/shinonome-font /tmp/shinonome-font
python3 scripts/build_kanji_packs.py --shinonome /tmp/shinonome-font
```

常用漢字の一覧は `data/joyo_kanji.txt` です。

ブラウザを使わずに `.bdf` を書き出すこともできます（Node.js 18 以降）。

```sh
node tools/export_bdf.mjs my_font.bdf '{"size":12,"author":"your_name"}'
```

## 注意

- Pyxel の公式の道具ではありません。
- 画面の「読みやすさ」の点数は目安です。最後は自分の目で確かめてください。

---

## English

Pyxel Font Studio is a browser tool for making Japanese pixel fonts (BDF) for [Pyxel](https://github.com/kitao/pyxel). No AI, no install.

- Exports 2,414 characters: ASCII (95) and kana/punctuation (183) drawn from the tool's own stroke skeletons, plus the 2,136 Joyo kanji taken from the public-domain Shinonome font (12 / 14 / 16 px).
- Try it in your browser: https://harukaappscreate.github.io/pyxel-font-studio/ (or run it locally with `python3 -m http.server` and open `http://localhost:8000/`).
- Exports: main `.bdf`, outline `.bdf`, a project `.zip` that opens directly in [Pyxel Code Maker](https://kitao.dev/pyxel/code-maker/), PNG previews, a ready-to-run Pyxel snippet, and `.json` recipes.
- Checked: exported BDF loads and renders in Pyxel 3.0.5; desktop Chrome and a 390 px phone width.

License: the code is MIT (Copyright (c) 2026 haruka_apps). **Fonts you export are yours**; no credit to this tool is needed. The kanji data (`data/kanji_packs.json`) comes from the Shinonome font, which is in the public domain (see `THIRD_PARTY_NOTICES.md`). This is not an official Pyxel tool.
