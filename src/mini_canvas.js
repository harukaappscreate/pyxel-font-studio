// SPDX-License-Identifier: MIT
// Pyxel Font Studio — Copyright (c) 2026 haruka_apps
/**
 * Zero-dependency pure-JS Canvas 2D subset using 4x4 supersampled rasterization (SSAA).
 * Shared identically by both the Browser sandboxed iframe and the Node.js CLI
 * so Way A / Way B font compilation produces 100% bit-exact results everywhere.
 */

function parseColorIntensity(style, globalAlpha = 1) {
  const ga = Math.max(0, Math.min(1, Number.isFinite(globalAlpha) ? globalAlpha : 1));
  if (ga <= 0) return 0;
  const s = String(style ?? "#fff").trim().toLowerCase();
  if (!s || s === "transparent") return 0;
  if (s === "black" || s === "#000" || s === "#000000") return 0;
  if (s === "white" || s === "#fff" || s === "#ffffff") return Math.round(255 * ga);

  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if ([r, g, b, a].every(Number.isFinite)) {
        return Math.round(Math.max(r, g, b) * a * ga);
      }
    } else if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].every(Number.isFinite)) {
        return Math.round(Math.max(r, g, b) * a * ga);
      }
    }
  }

  const m = s.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/);
  if (m) {
    const r = Math.max(0, Math.min(255, Number(m[1])));
    const g = Math.max(0, Math.min(255, Number(m[2])));
    const b = Math.max(0, Math.min(255, Number(m[3])));
    const a = m[4] !== undefined ? Math.max(0, Math.min(1, Number(m[4]))) : 1;
    return Math.round(Math.max(r, g, b) * a * ga);
  }

  return Math.round(255 * ga);
}

function mulMat(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function applyMat(mat, x, y) {
  return [
    mat[0] * x + mat[2] * y + mat[4],
    mat[1] * x + mat[3] * y + mat[5],
  ];
}

function isIdentityMat(mat) {
  return (
    Math.abs(mat[0] - 1) < 1e-9 &&
    Math.abs(mat[1]) < 1e-9 &&
    Math.abs(mat[2]) < 1e-9 &&
    Math.abs(mat[3] - 1) < 1e-9 &&
    Math.abs(mat[4]) < 1e-9 &&
    Math.abs(mat[5]) < 1e-9
  );
}

function matAvgScale(mat) {
  const sx = Math.hypot(mat[0], mat[1]);
  const sy = Math.hypot(mat[2], mat[3]);
  return (sx + sy) * 0.5 || 1;
}

export function createMiniCanvas(width, height) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const S = 4;
  const sw = w * S;
  const sh = h * S;
  const subVal = new Uint8Array(sw * sh);

  let currentPath = [];
  const stateStack = [];
  let state = {
    fillStyle: "#fff",
    strokeStyle: "#fff",
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "bevel",
    miterLimit: 1.6,
    mat: [1, 0, 0, 1, 0, 0],
  };

  function writeSubpixel(sx, sy, val) {
    if (sx >= 0 && sx < sw && sy >= 0 && sy < sh) {
      subVal[sy * sw + sx] = val;
    }
  }

  function fillRectAxisAligned(x, y, rw, rh, val) {
    if (rw <= 0 || rh <= 0) return;
    const x0 = Math.max(0, Math.floor(x * S));
    const y0 = Math.max(0, Math.floor(y * S));
    const x1 = Math.min(sw - 1, Math.ceil((x + rw) * S) - 1);
    const y1 = Math.min(sh - 1, Math.ceil((y + rh) * S) - 1);
    for (let sy = y0; sy <= y1; sy++) {
      const py = (sy + 0.5) / S;
      if (py < y || py > y + rh) continue;
      for (let sx = x0; sx <= x1; sx++) {
        const px = (sx + 0.5) / S;
        if (px >= x && px <= x + rw) {
          subVal[sy * sw + sx] = val;
        }
      }
    }
  }

  function fillPolygons(polygons, val, rule = "nonzero") {
    if (!polygons || polygons.length === 0) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const closedPolys = [];
    for (const poly of polygons) {
      if (!poly || poly.length < 3) continue;
      closedPolys.push(poly);
      for (const pt of poly) {
        if (pt[0] < minX) minX = pt[0];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      }
    }
    if (closedPolys.length === 0) return;

    const sy0 = Math.max(0, Math.floor(minY * S));
    const sy1 = Math.min(sh - 1, Math.ceil(maxY * S));
    const sx0 = Math.max(0, Math.floor(minX * S));
    const sx1 = Math.min(sw - 1, Math.ceil(maxX * S));

    for (let sy = sy0; sy <= sy1; sy++) {
      const py = (sy + 0.5) / S;
      if (rule === "evenodd") {
        const xs = [];
        for (const poly of closedPolys) {
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i];
            const b = poly[(i + 1) % poly.length];
            if ((a[1] <= py && b[1] > py) || (b[1] <= py && a[1] > py)) {
              const t = (py - a[1]) / (b[1] - a[1]);
              xs.push(a[0] + t * (b[0] - a[0]));
            }
          }
        }
        if (xs.length < 2) continue;
        xs.sort((u, v) => u - v);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const ix0 = Math.max(sx0, Math.ceil(xs[k] * S - 0.5));
          const ix1 = Math.min(sx1, Math.floor(xs[k + 1] * S - 0.5));
          for (let sx = ix0; sx <= ix1; sx++) {
            subVal[sy * sw + sx] = val;
          }
        }
      } else {
        const events = [];
        for (const poly of closedPolys) {
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i];
            const b = poly[(i + 1) % poly.length];
            if (a[1] <= py && b[1] > py) {
              const x = a[0] + ((py - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
              events.push([x, 1]);
            } else if (b[1] <= py && a[1] > py) {
              const x = a[0] + ((py - a[1]) / (b[1] - a[1])) * (b[0] - a[0]);
              events.push([x, -1]);
            }
          }
        }
        if (events.length < 2) continue;
        events.sort((u, v) => u[0] - v[0]);
        let winding = 0;
        for (let k = 0; k + 1 < events.length; k++) {
          winding += events[k][1];
          if (winding !== 0) {
            const ix0 = Math.max(sx0, Math.ceil(events[k][0] * S - 0.5));
            const ix1 = Math.min(sx1, Math.floor(events[k + 1][0] * S - 0.5));
            for (let sx = ix0; sx <= ix1; sx++) {
              subVal[sy * sw + sx] = val;
            }
          }
        }
      }
    }
  }

  function stampDisc(cx, cy, r, val) {
    const rSq = r * r;
    const x0 = Math.max(0, Math.floor((cx - r) * S) - 1);
    const y0 = Math.max(0, Math.floor((cy - r) * S) - 1);
    const x1 = Math.min(sw - 1, Math.ceil((cx + r) * S) + 1);
    const y1 = Math.min(sh - 1, Math.ceil((cy + r) * S) + 1);
    for (let sy = y0; sy <= y1; sy++) {
      const dy = (sy + 0.5) / S - cy;
      for (let sx = x0; sx <= x1; sx++) {
        const dx = (sx + 0.5) / S - cx;
        if (dx * dx + dy * dy <= rSq) {
          subVal[sy * sw + sx] = val;
        }
      }
    }
  }

  function stampSegment(x0, y0, x1, y1, r, startCap, endCap, val) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) {
      if (startCap === "square") {
        fillRectAxisAligned(x0 - r, y0 - r, r * 2, r * 2, val);
      } else {
        stampDisc(x0, y0, r, val);
      }
      return;
    }
    const ux = dx / len;
    const uy = dy / len;
    const pad = r + 0.5;
    const bx0 = Math.max(0, Math.floor((Math.min(x0, x1) - pad) * S));
    const by0 = Math.max(0, Math.floor((Math.min(y0, y1) - pad) * S));
    const bx1 = Math.min(sw - 1, Math.ceil((Math.max(x0, x1) + pad) * S));
    const by1 = Math.min(sh - 1, Math.ceil((Math.max(y0, y1) + pad) * S));

    for (let sy = by0; sy <= by1; sy++) {
      const py = (sy + 0.5) / S;
      const rx = py - y0;
      for (let sx = bx0; sx <= bx1; sx++) {
        const px = (sx + 0.5) / S;
        const qx = px - x0;
        const along = qx * ux + rx * uy;
        const perp = Math.abs(-qx * uy + rx * ux);
        if (perp > r + 0.001) continue;

        let inside = false;
        if (along >= 0 && along <= len) {
          inside = true;
        } else if (along < 0) {
          if (startCap === "square") inside = along >= -r;
          else if (startCap === "round") inside = along * along + perp * perp <= r * r;
        } else {
          const over = along - len;
          if (endCap === "square") inside = over <= r;
          else if (endCap === "round") inside = over * over + perp * perp <= r * r;
        }
        if (inside) subVal[sy * sw + sx] = val;
      }
    }
  }

  function stampJoin(pPrev, pCur, pNext, r, join, miterLimit, val) {
    const dx0 = pCur[0] - pPrev[0];
    const dy0 = pCur[1] - pPrev[1];
    const len0 = Math.hypot(dx0, dy0);
    const dx1 = pNext[0] - pCur[0];
    const dy1 = pNext[1] - pCur[1];
    const len1 = Math.hypot(dx1, dy1);
    if (len0 < 1e-6 || len1 < 1e-6) return;

    if (join === "round") {
      stampDisc(pCur[0], pCur[1], r, val);
      return;
    }

    const ux0 = dx0 / len0, uy0 = dy0 / len0;
    const ux1 = dx1 / len1, uy1 = dy1 / len1;
    const cross = ux0 * uy1 - uy0 * ux1;
    if (Math.abs(cross) < 1e-5) {
      if (ux0 * ux1 + uy0 * uy1 < 0) {
        stampDisc(pCur[0], pCur[1], r, val);
      }
      return;
    }

    // Outer normals pointing outside the convex corner
    const s = cross > 0 ? 1 : -1;
    const n0x = uy0 * s, n0y = -ux0 * s;
    const n1x = uy1 * s, n1y = -ux1 * s;
    const a0 = [pCur[0] + n0x * r, pCur[1] + n0y * r];
    const a1 = [pCur[0] + n1x * r, pCur[1] + n1y * r];

    if (join === "miter") {
      // Intersect a0 + t0 * u0 = a1 - t1 * u1 => t0 * u0 + t1 * u1 = a1 - a0
      const rx = a1[0] - a0[0];
      const ry = a1[1] - a0[1];
      const denom = ux0 * uy1 - uy0 * ux1;
      if (Math.abs(denom) > 1e-5) {
        const t0 = (rx * uy1 - ry * ux1) / denom;
        const mx = a0[0] + t0 * ux0;
        const my = a0[1] + t0 * uy0;
        const mLen = Math.hypot(mx - pCur[0], my - pCur[1]);
        if (Number.isFinite(mLen) && mLen / r <= miterLimit) {
          fillPolygons([[pCur, a0, [mx, my], a1]], val, "nonzero");
          return;
        }
      }
    }

    fillPolygons([[pCur, a0, a1]], val, "nonzero");
  }

  function ensureSubpath(x, y) {
    if (currentPath.length === 0) {
      currentPath.push({ pts: [[x, y]], closed: false });
    }
    return currentPath[currentPath.length - 1];
  }

  const ctx = {
    get fillStyle() { return state.fillStyle; },
    set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; },
    set strokeStyle(v) { state.strokeStyle = v; },
    get globalAlpha() { return state.globalAlpha; },
    set globalAlpha(v) { state.globalAlpha = Number.isFinite(Number(v)) ? Number(v) : 1; },
    get lineWidth() { return state.lineWidth; },
    set lineWidth(v) { state.lineWidth = Number(v) || 1; },
    get lineCap() { return state.lineCap; },
    set lineCap(v) { state.lineCap = String(v || "butt"); },
    get lineJoin() { return state.lineJoin; },
    set lineJoin(v) { state.lineJoin = String(v || "bevel"); },
    get miterLimit() { return state.miterLimit; },
    set miterLimit(v) { state.miterLimit = Number(v) || 1.6; },

    save() {
      stateStack.push({
        fillStyle: state.fillStyle,
        strokeStyle: state.strokeStyle,
        globalAlpha: state.globalAlpha,
        lineWidth: state.lineWidth,
        lineCap: state.lineCap,
        lineJoin: state.lineJoin,
        miterLimit: state.miterLimit,
        mat: state.mat.slice(),
      });
    },
    restore() {
      if (stateStack.length > 0) state = stateStack.pop();
    },
    resetTransform() {
      state.mat = [1, 0, 0, 1, 0, 0];
    },
    setTransform(a, b, c, d, e, f) {
      if (a && typeof a === "object") {
        state.mat = [Number(a.a ?? 1), Number(a.b ?? 0), Number(a.c ?? 0), Number(a.d ?? 1), Number(a.e ?? 0), Number(a.f ?? 0)];
      } else {
        state.mat = [Number(a ?? 1), Number(b ?? 0), Number(c ?? 0), Number(d ?? 1), Number(e ?? 0), Number(f ?? 0)];
      }
    },
    transform(a, b, c, d, e, f) {
      state.mat = mulMat(state.mat, [Number(a), Number(b), Number(c), Number(d), Number(e), Number(f)]);
    },
    translate(tx, ty) {
      state.mat = mulMat(state.mat, [1, 0, 0, 1, Number(tx) || 0, Number(ty) || 0]);
    },
    scale(sx, sy) {
      state.mat = mulMat(state.mat, [Number(sx), 0, 0, Number(sy), 0, 0]);
    },
    rotate(rad) {
      const c = Math.cos(Number(rad) || 0);
      const s = Math.sin(Number(rad) || 0);
      state.mat = mulMat(state.mat, [c, s, -s, c, 0, 0]);
    },
    clearRect(x, y, rw, rh) {
      if (isIdentityMat(state.mat)) {
        if (x <= 0 && y <= 0 && rw >= w && rh >= h) {
          subVal.fill(0);
        } else {
          fillRectAxisAligned(x, y, rw, rh, 0);
        }
      } else {
        const poly = [
          applyMat(state.mat, x, y),
          applyMat(state.mat, x + rw, y),
          applyMat(state.mat, x + rw, y + rh),
          applyMat(state.mat, x, y + rh),
        ];
        fillPolygons([poly], 0, "nonzero");
      }
    },
    fillRect(x, y, rw, rh) {
      const val = parseColorIntensity(state.fillStyle, state.globalAlpha);
      if (isIdentityMat(state.mat)) {
        fillRectAxisAligned(x, y, rw, rh, val);
      } else {
        const poly = [
          applyMat(state.mat, x, y),
          applyMat(state.mat, x + rw, y),
          applyMat(state.mat, x + rw, y + rh),
          applyMat(state.mat, x, y + rh),
        ];
        fillPolygons([poly], val, "nonzero");
      }
    },
    beginPath() {
      currentPath = [];
    },
    moveTo(x, y) {
      currentPath.push({ pts: [applyMat(state.mat, Number(x), Number(y))], closed: false });
    },
    lineTo(x, y) {
      const pt = applyMat(state.mat, Number(x), Number(y));
      if (currentPath.length === 0) {
        currentPath.push({ pts: [pt], closed: false });
      } else {
        currentPath[currentPath.length - 1].pts.push(pt);
      }
    },
    closePath() {
      if (currentPath.length > 0) currentPath[currentPath.length - 1].closed = true;
    },
    rect(x, y, rw, rh) {
      const poly = [
        applyMat(state.mat, x, y),
        applyMat(state.mat, x + rw, y),
        applyMat(state.mat, x + rw, y + rh),
        applyMat(state.mat, x, y + rh),
      ];
      currentPath.push({ pts: poly, closed: true });
    },
    arc(cx, cy, r, a0, a1, ccw = false) {
      const radius = Math.max(0, Number(r) || 0);
      let start = Number(a0) || 0;
      let end = Number(a1) || 0;
      let delta = end - start;
      if (!ccw && delta < 0) delta = (delta % (Math.PI * 2)) + Math.PI * 2;
      else if (ccw && delta > 0) delta = (delta % (Math.PI * 2)) - Math.PI * 2;
      if (Math.abs(end - start) >= Math.PI * 2 - 1e-6) {
        delta = ccw ? -Math.PI * 2 : Math.PI * 2;
      }
      const steps = Math.max(12, Math.ceil(Math.abs(delta) * Math.max(4, radius * 3)));
      const sub = currentPath.length === 0 ? null : currentPath[currentPath.length - 1];
      for (let i = 0; i <= steps; i++) {
        const ang = start + (delta * i) / steps;
        const pt = applyMat(state.mat, cx + Math.cos(ang) * radius, cy + Math.sin(ang) * radius);
        if (i === 0) {
          if (!sub) currentPath.push({ pts: [pt], closed: false });
          else sub.pts.push(pt);
        } else {
          currentPath[currentPath.length - 1].pts.push(pt);
        }
      }
    },
    quadraticCurveTo(cpx, cpy, x, y) {
      const sub = ensureSubpath(Number(x), Number(y));
      const p0 = sub.pts[sub.pts.length - 1];
      const p1 = applyMat(state.mat, Number(cpx), Number(cpy));
      const p2 = applyMat(state.mat, Number(x), Number(y));
      const steps = 12;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        sub.pts.push([
          u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
          u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
        ]);
      }
    },
    bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) {
      const sub = ensureSubpath(Number(x), Number(y));
      const p0 = sub.pts[sub.pts.length - 1];
      const p1 = applyMat(state.mat, Number(cp1x), Number(cp1y));
      const p2 = applyMat(state.mat, Number(cp2x), Number(cp2y));
      const p3 = applyMat(state.mat, Number(x), Number(y));
      const steps = 16;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        sub.pts.push([
          u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
          u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
        ]);
      }
    },
    fill(rule = "nonzero") {
      const val = parseColorIntensity(state.fillStyle, state.globalAlpha);
      const polys = currentPath.map((s) => s.pts).filter((p) => p.length >= 3);
      fillPolygons(polys, val, rule === "evenodd" ? "evenodd" : "nonzero");
    },
    stroke() {
      const val = parseColorIntensity(state.strokeStyle, state.globalAlpha);
      const r = Math.max(0.35, state.lineWidth * 0.5 * matAvgScale(state.mat));
      for (const sub of currentPath) {
        const pts = sub.pts;
        if (pts.length < 2) continue;
        for (let i = 0; i < pts.length - 1; i++) {
          const isFirst = i === 0 && !sub.closed;
          const isLast = i === pts.length - 2 && !sub.closed;
          const cap0 = isFirst ? state.lineCap : "butt";
          const cap1 = isLast ? state.lineCap : "butt";
          stampSegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], r, cap0, cap1, val);
        }
        if (sub.closed && pts.length >= 2) {
          const last = pts[pts.length - 1];
          stampSegment(last[0], last[1], pts[0][0], pts[0][1], r, "butt", "butt", val);
        }
        // Render line joins cleanly
        for (let i = 1; i < pts.length - 1; i++) {
          stampJoin(pts[i - 1], pts[i], pts[i + 1], r, state.lineJoin, state.miterLimit, val);
        }
        if (sub.closed && pts.length >= 3) {
          stampJoin(pts[pts.length - 2], pts[pts.length - 1], pts[0], r, state.lineJoin, state.miterLimit, val);
          stampJoin(pts[pts.length - 1], pts[0], pts[1], r, state.lineJoin, state.miterLimit, val);
        }
      }
    },
    getImageData(gx, gy, gw, gh) {
      const out = new Uint8ClampedArray(gw * gh * 4);
      const area = S * S;
      for (let y = 0; y < gh; y++) {
        const py = gy + y;
        if (py < 0 || py >= h) continue;
        for (let x = 0; x < gw; x++) {
          const px = gx + x;
          if (px < 0 || px >= w) continue;
          let sum = 0;
          const syBase = py * S;
          const sxBase = px * S;
          for (let sy = 0; sy < S; sy++) {
            const rowOff = (syBase + sy) * sw + sxBase;
            for (let sx = 0; sx < S; sx++) sum += subVal[rowOff + sx];
          }
          const alpha = Math.round(sum / area);
          const di = (y * gw + x) * 4;
          out[di] = 255;
          out[di + 1] = 255;
          out[di + 2] = 255;
          out[di + 3] = alpha;
        }
      }
      return { width: gw, height: gh, data: out };
    },
  };

  return { width: w, height: h, getContext: () => ctx };
}
