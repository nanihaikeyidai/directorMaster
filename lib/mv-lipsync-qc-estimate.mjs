/**
 * Browser-safe mouth-open estimation from decoded RGBA frames.
 * No node: imports and no ffmpeg; callers inject pixels.
 */

import {
  DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX,
  planLipsyncQc,
} from './mv-lipsync-qc.mjs';

export const MOUTH_FULL_OPEN_FACE_RATIO = 0.2;
export const MIN_FACE_HEIGHT_PX = 24;

function luma(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function isSkinTone(r, g, b) {
  if (r < 80 || g < 30 || b < 15) return false;
  if (r < g || r < b) return false;
  if (r - g < 30) return false;
  const y = luma(r, g, b);
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return y >= 60 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173;
}

function asBytes(data) {
  if (!data) return null;
  if (data instanceof Uint8Array || data instanceof Uint8ClampedArray) return data;
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (Array.isArray(data)) return Uint8Array.from(data);
  return null;
}

function pixel(data, width, x, y) {
  const o = (y * width + x) * 4;
  return [data[o], data[o + 1], data[o + 2]];
}

function largestSkinBlob(width, height, data) {
  const seen = new Uint8Array(width * height);
  const qx = new Int32Array(width * height);
  const qy = new Int32Array(width * height);
  let best = null;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (seen[idx]) continue;
      const [r, g, b] = pixel(data, width, x, y);
      if (!isSkinTone(r, g, b)) continue;

      let head = 0;
      let tail = 0;
      qx[tail] = x;
      qy[tail] = y;
      tail += 1;
      seen[idx] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;
      const hist = new Uint32Array(256);

      while (head < tail) {
        const cx = qx[head];
        const cy = qy[head];
        head += 1;
        count += 1;
        const [cr, cg, cb] = pixel(data, width, cx, cy);
        hist[Math.max(0, Math.min(255, Math.round(luma(cr, cg, cb))))] += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        const neigh = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (let n = 0; n < neigh.length; n++) {
          const nx = neigh[n][0];
          const ny = neigh[n][1];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const ni = ny * width + nx;
          if (seen[ni]) continue;
          const [nr, ng, nb] = pixel(data, width, nx, ny);
          if (!isSkinTone(nr, ng, nb)) continue;
          seen[ni] = 1;
          qx[tail] = nx;
          qy[tail] = ny;
          tail += 1;
        }
      }

      if (!best || count > best.count) {
        let seenLuma = 0;
        let median = 0;
        const mid = Math.max(1, Math.floor((count + 1) / 2));
        for (let bin = 0; bin < 256; bin++) {
          seenLuma += hist[bin];
          if (seenLuma >= mid) {
            median = bin;
            break;
          }
        }
        best = { minX, maxX, minY, maxY, count, skinLumaMedian: median };
      }
    }
  }
  return best;
}

function isDark(r, g, b, skinLumaMedian) {
  if (isSkinTone(r, g, b)) return false;
  const y = luma(r, g, b);
  const threshold = Math.min(60, skinLumaMedian * 0.45);
  return y <= threshold;
}

function refineHeadBox(blob, width, height, data) {
  const faceWidth = blob.maxX - blob.minX + 1;
  const faceHeight = blob.maxY - blob.minY + 1;
  const aspect = faceHeight / Math.max(1, faceWidth);
  const heightRatio = faceHeight / height;
  const widthRatio = faceWidth / width;
  const looksLikeHead = aspect >= 0.85 && aspect <= 1.8 && widthRatio <= 0.62 && heightRatio <= 0.7;
  if (looksLikeHead) return blob;

  const topBandY1 = blob.minY + Math.max(MIN_FACE_HEIGHT_PX, Math.round(faceHeight * 0.38));
  const colCounts = new Uint32Array(width);
  let minX = width;
  let maxX = -1;
  let minY = height;
  let maxY = -1;
  let count = 0;
  const hist = new Uint32Array(256);
  const yEnd = Math.min(topBandY1, blob.maxY + 1);
  for (let y = blob.minY; y < yEnd; y++) {
    for (let x = blob.minX; x <= blob.maxX; x++) {
      const [r, g, b] = pixel(data, width, x, y);
      if (!isSkinTone(r, g, b)) continue;
      colCounts[x] += 1;
      count += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      hist[Math.max(0, Math.min(255, Math.round(luma(r, g, b))))] += 1;
    }
  }
  if (count < MIN_FACE_HEIGHT_PX * 8 || maxX < minX || maxY < minY) return null;

  const colThreshold = Math.max(2, Math.round((maxY - minY + 1) * 0.25));
  let bestStart = minX;
  let bestEnd = maxX;
  let bestLen = -1;
  let runStart = -1;
  for (let x = minX; x <= maxX + 1; x++) {
    const on = x <= maxX && colCounts[x] >= colThreshold;
    if (on && runStart < 0) runStart = x;
    if (!on && runStart >= 0) {
      const len = x - runStart;
      if (len > bestLen) {
        bestLen = len;
        bestStart = runStart;
        bestEnd = x - 1;
      }
      runStart = -1;
    }
  }
  minX = bestStart;
  maxX = bestEnd;
  const headW = maxX - minX + 1;
  if (headW > faceWidth * 0.7) return null;

  // Stop the head box at a neck pinch, or about 1.25x the head width from the top.
  const rowWidths = [];
  for (let y = minY; y <= Math.min(maxY, minY + Math.round(headW * 2)); y++) {
    let rowSkin = 0;
    for (let x = minX; x <= maxX; x++) {
      const [r, g, b] = pixel(data, width, x, y);
      if (isSkinTone(r, g, b)) rowSkin += 1;
    }
    rowWidths.push({ y, rowSkin });
  }
  const typical = Math.max(1, Math.round(headW * 0.5));
  let neckY = null;
  for (let i = 4; i < rowWidths.length; i++) {
    if (rowWidths[i].rowSkin <= typical * 0.55 && rowWidths[i].rowSkin < headW * 0.55) {
      neckY = rowWidths[i].y;
      break;
    }
  }
  const aspectCap = minY + Math.max(MIN_FACE_HEIGHT_PX, Math.round(headW * 1.25)) - 1;
  maxY = neckY != null ? Math.max(minY + MIN_FACE_HEIGHT_PX - 1, neckY - 1) : Math.min(maxY, aspectCap);
  const headH = maxY - minY + 1;
  const headAspect = headH / Math.max(1, headW);
  if (headH / height >= 0.5) return null;
  if (headAspect < 0.7 || headAspect > 2.2) return null;
  if (headH < MIN_FACE_HEIGHT_PX) return null;

  // Recompute luma median for the tightened head box only.
  hist.fill(0);
  let headCount = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const [r, g, b] = pixel(data, width, x, y);
      if (!isSkinTone(r, g, b)) continue;
      headCount += 1;
      hist[Math.max(0, Math.min(255, Math.round(luma(r, g, b))))] += 1;
    }
  }
  if (headCount < MIN_FACE_HEIGHT_PX * 8) return null;
  let seenLuma = 0;
  let median = 0;
  const mid = Math.max(1, Math.floor((headCount + 1) / 2));
  for (let bin = 0; bin < 256; bin++) {
    seenLuma += hist[bin];
    if (seenLuma >= mid) {
      median = bin;
      break;
    }
  }
  return { minX, maxX, minY, maxY, count: headCount, skinLumaMedian: median };
}

// ---------------------------------------------------------------------------
// Close-up / medium-shot fallback (2026-12-11).
// Used only when the primary estimate is unknown. Picks the uppermost
// significant skin blob, sizes a head box from its top, anchors an eye pair of
// horizontal dark features, and measures the mouth-interior thickness in an
// eye-anchored mouth window (dark cavity, reddish inner mouth, bright teeth).
// ---------------------------------------------------------------------------

export const CLOSEUP_HEAD_HEIGHT_PER_WIDTH = 1.35;
const CLOSEUP_UPPER_BLOB_MIN_FRACTION = 0.15;
const EYE_FEATURE_DARK_REL = 0.75;
const EYE_PAIR_SEP_MIN_FW = 0.3;
const EYE_PAIR_SEP_MAX_FW = 0.85;
const EYE_PAIR_Y_MIN_FH = 0.08;
const EYE_PAIR_Y_MAX_FH = 0.55;
const MOUTH_WINDOW_HALF_SEP = 0.3;
const MOUTH_WINDOW_TOP_SEP = 0.62;
const MOUTH_WINDOW_BOTTOM_SEP = 1.25;
const MOUTH_INTERIOR_DARKER_REF = 0.85;
const MOUTH_TEETH_SAT_MAX = 0.3;
const MOUTH_MAX_RUN_SEP = 0.3;
const MOUTH_TOP_COLUMN_FRACTION = 0.35;
const MOUTH_FULL_OPEN_EYE_SEP_RATIO = 0.16;

function skinMaskOf(width, height, data) {
  const skin = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (isSkinTone(data[o], data[o + 1], data[o + 2])) skin[y * width + x] = 1;
    }
  }
  return skin;
}

function lumaAt(data, width, x, y) {
  const o = (y * width + x) * 4;
  return luma(data[o], data[o + 1], data[o + 2]);
}

function collectSkinBlobs(width, height, skin) {
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const blobs = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !skin[start]) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    let minX = start % width;
    let maxX = minX;
    let minY = (start - minX) / width;
    let maxY = minY;
    let count = 0;
    while (top > 0) {
      const i = stack[--top];
      const cx = i % width;
      const cy = (i - cx) / width;
      count += 1;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      if (cx > 0 && !seen[i - 1] && skin[i - 1]) { seen[i - 1] = 1; stack[top++] = i - 1; }
      if (cx < width - 1 && !seen[i + 1] && skin[i + 1]) { seen[i + 1] = 1; stack[top++] = i + 1; }
      if (cy > 0 && !seen[i - width] && skin[i - width]) { seen[i - width] = 1; stack[top++] = i - width; }
      if (cy < height - 1 && !seen[i + width] && skin[i + width]) { seen[i + width] = 1; stack[top++] = i + width; }
    }
    blobs.push({ minX, maxX, minY, maxY, count });
  }
  return blobs.sort((a, b) => b.count - a.count);
}

function uppermostHeadBox(width, height, skin) {
  const blobs = collectSkinBlobs(width, height, skin);
  if (!blobs.length) return null;
  const largest = blobs[0].count;
  const significant = blobs.filter((b) => b.count >= CLOSEUP_UPPER_BLOB_MIN_FRACTION * largest);
  significant.sort((a, b) => a.minY - b.minY || b.count - a.count);
  const cand = significant[0];
  const bandH = Math.max(8, Math.round((cand.maxY - cand.minY + 1) * 0.25));
  const cols = new Uint32Array(width);
  for (let y = cand.minY; y < Math.min(height, cand.minY + bandH); y++) {
    for (let x = cand.minX; x <= cand.maxX; x++) {
      if (skin[y * width + x]) cols[x] += 1;
    }
  }
  const thr = Math.max(1, Math.round(bandH * 0.2));
  let x0 = -1;
  let x1 = -1;
  for (let x = cand.minX; x <= cand.maxX; x++) {
    if (cols[x] >= thr) {
      if (x0 < 0) x0 = x;
      x1 = x;
    }
  }
  if (x0 < 0) return null;
  const headW = x1 - x0 + 1;
  if (headW < MIN_FACE_HEIGHT_PX / 2) return null;
  return {
    minX: x0,
    maxX: x1,
    minY: cand.minY,
    maxY: Math.min(height - 1, cand.minY + Math.round(CLOSEUP_HEAD_HEIGHT_PER_WIDTH * headW) - 1),
    blobCount: cand.count,
  };
}

function horizontalDarkFeatures(width, height, data, skin, box) {
  const fw = box.maxX - box.minX + 1;
  const fh = box.maxY - box.minY + 1;
  const V = Math.max(3, Math.round(fh * 0.2));
  const HG = Math.max(2, Math.round(fw * 0.08)) * 3;
  const x0 = Math.max(0, box.minX - Math.round(fw * 0.1));
  const x1 = Math.min(width - 1, box.maxX + Math.round(fw * 0.1));
  const y0 = Math.max(1, box.minY);
  const y1 = Math.min(height - 2, box.maxY + Math.round(fh * 0.1));
  const mask = new Uint8Array(width * height);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * width + x;
      if (skin[i]) continue;
      let up = -1;
      let down = -1;
      for (let k = 1; k <= V; k++) {
        if (y - k < 0) break;
        if (skin[i - k * width]) { up = k; break; }
      }
      for (let k = 1; k <= V; k++) {
        if (y + k >= height) break;
        if (skin[i + k * width]) { down = k; break; }
      }
      if (up < 0 && down < 0) continue;
      const lu = up > 0 ? lumaAt(data, width, x, y - up) : Infinity;
      const ld = down > 0 ? lumaAt(data, width, x, y + down) : Infinity;
      const ref = Math.min(lu, ld);
      if (!(lumaAt(data, width, x, y) <= EYE_FEATURE_DARK_REL * ref)) continue;
      let left = false;
      let right = false;
      for (let k = 1; k <= HG; k++) {
        if (x - k < 0) break;
        if (skin[i - k]) { left = true; break; }
      }
      for (let k = 1; k <= HG; k++) {
        if (x + k >= width) break;
        if (skin[i + k]) { right = true; break; }
      }
      if (left && right) mask[i] = 1;
    }
  }
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const comps = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !mask[start]) continue;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    let count = 0;
    while (top > 0) {
      const i = stack[--top];
      const cx = i % width;
      const cy = (i - cx) / width;
      count += 1;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const ni = ny * width + nx;
          if (seen[ni] || !mask[ni]) continue;
          seen[ni] = 1;
          stack[top++] = ni;
        }
      }
    }
    const w = maxX - minX + 1;
    const h = maxY - minY + 1;
    comps.push({ count, minX, maxX, minY, maxY, w, h, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 });
  }
  const minW = Math.max(3, Math.round(fw * 0.08));
  return comps.filter((c) => c.w >= minW && c.w >= 1.2 * c.h);
}

function findEyePair(features, box) {
  const fw = box.maxX - box.minX + 1;
  const fh = box.maxY - box.minY + 1;
  const pairs = [];
  for (let i = 0; i < features.length; i++) {
    for (let j = i + 1; j < features.length; j++) {
      let A = features[i];
      let B = features[j];
      if (A.cx > B.cx) { const t = A; A = B; B = t; }
      const sep = B.cx - A.cx;
      if (sep <= 0) continue;
      const avgW = (A.w + B.w) / 2;
      if (sep < avgW || sep > 4.5 * avgW) continue;
      if (Math.abs(A.cy - B.cy) > 0.6 * sep) continue;
      const eyeY = (A.cy + B.cy) / 2;
      const mid = (A.cx + B.cx) / 2;
      const sepFw = sep / fw;
      const eyeFh = (eyeY - box.minY) / fh;
      const midFw = (mid - box.minX) / fw;
      if (sepFw < EYE_PAIR_SEP_MIN_FW || sepFw > EYE_PAIR_SEP_MAX_FW) continue;
      if (eyeFh < EYE_PAIR_Y_MIN_FH || eyeFh > EYE_PAIR_Y_MAX_FH) continue;
      if (midFw < 0.3 || midFw > 0.7) continue;
      pairs.push({ A, B, sep, eyeY, mid, score: A.count + B.count });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  return pairs[0] || null;
}

function medianOf(values) {
  if (!values.length) return 128;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

const MOUTH_LATERAL_EMPTY_SEP = 0.01; // centered window counts as near-empty when cavity <= 0.01 × eye separation
const MOUTH_LATERAL_SEARCH_SEP = 0.5; // lateral search range: eye midpoint ± 0.5 × eye separation
const EYE_FEATURE_MAX_HEIGHT_SEP = 0.35; // eye-like features are flatter than 0.35 × eye separation (guitar holes are taller)
const MOUTH_WIDE_MIN_RUN_PX = 2; // a column counts as "wide-open interior" when its interior run is at least 2 px
const MOUTH_WIDE_RATIO_MIN = 0.05; // longest run of such columns / eye separation that marks a slightly open mouth
const MOUTH_CALIBRATED_OPEN_RATIO = 0.26; // reported ratio when a calibration rule overrides a closed thickness ratio

function mouthColumnRun(width, height, data, skin, x, y0, y1, VR, cheekMedian, darkThr, sep) {
  let best = 0;
  let run = 0;
  for (let y = y0; y <= y1 + 1; y++) {
    let interior = false;
    const i = y * width + x;
    if (y <= y1 && !skin[i]) {
      let up = -1;
      let down = -1;
      for (let k = 1; k <= VR; k++) {
        if (y - k < 0) break;
        if (skin[i - k * width]) { up = k; break; }
      }
      for (let k = 1; k <= VR; k++) {
        if (y + k >= height) break;
        if (skin[i + k * width]) { down = k; break; }
      }
      if (up > 0 && down > 0) {
        const L = lumaAt(data, width, x, y);
        const ref = Math.min(lumaAt(data, width, x, y - up), lumaAt(data, width, x, y + down));
        const o = i * 4;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const sat = (mx - mn) / Math.max(1, mx);
        const teeth = L >= cheekMedian && sat <= MOUTH_TEETH_SAT_MAX;
        if (L <= darkThr || L <= MOUTH_INTERIOR_DARKER_REF * ref || teeth) interior = true;
      }
    }
    if (interior) {
      run += 1;
    } else {
      if (run > best && run <= MOUTH_MAX_RUN_SEP * sep) best = run;
      run = 0;
    }
  }
  return best;
}

function topFractionMean(runs) {
  const sorted = runs.slice().sort((a, b) => b - a);
  const k = Math.max(1, Math.round(sorted.length * MOUTH_TOP_COLUMN_FRACTION));
  let sum = 0;
  for (let i = 0; i < k && i < sorted.length; i++) sum += sorted[i];
  return sorted.length ? sum / Math.min(k, sorted.length) : 0;
}

function longestWideColumns(runs) {
  let best = 0;
  let cur = 0;
  for (const v of runs) {
    if (v >= MOUTH_WIDE_MIN_RUN_PX) {
      cur += 1;
      if (cur > best) best = cur;
    } else {
      cur = 0;
    }
  }
  return best;
}

function measureEyeAnchoredMouth(width, height, data, skin, pair) {
  const sep = pair.sep;
  const mid = pair.mid;
  const eyeY = pair.eyeY;
  const x0 = Math.max(0, Math.round(mid - MOUTH_WINDOW_HALF_SEP * sep));
  const x1 = Math.min(width - 1, Math.round(mid + MOUTH_WINDOW_HALF_SEP * sep));
  const cheek = [];
  for (let y = Math.max(0, Math.round(eyeY + 0.45 * sep)); y <= Math.min(height - 1, Math.round(eyeY + 0.7 * sep)); y++) {
    for (let x = Math.max(0, Math.round(mid - 0.6 * sep)); x <= Math.min(width - 1, Math.round(mid + 0.6 * sep)); x++) {
      if (skin[y * width + x]) cheek.push(lumaAt(data, width, x, y));
    }
  }
  const cheekMedian = medianOf(cheek);
  const darkThr = Math.min(60, 0.45 * cheekMedian);
  const y0 = Math.max(1, Math.round(eyeY + MOUTH_WINDOW_TOP_SEP * sep));
  const y1 = Math.min(height - 2, Math.round(eyeY + MOUTH_WINDOW_BOTTOM_SEP * sep));
  const VR = Math.max(2, Math.round(0.35 * sep));
  const runCache = new Map();
  const columnRun = (x) => {
    if (!runCache.has(x)) runCache.set(x, mouthColumnRun(width, height, data, skin, x, y0, y1, VR, cheekMedian, darkThr, sep));
    return runCache.get(x);
  };
  const runsIn = (a, b) => {
    const runs = [];
    for (let x = a; x <= b; x++) runs.push(columnRun(x));
    return runs;
  };
  let columnRuns = runsIn(x0, x1);
  let cavity = topFractionMean(columnRuns);
  let mouthWindow = { x0, x1, y0, y1 };
  const eyeShapeOk = Math.max(pair.A.h, pair.B.h) <= EYE_FEATURE_MAX_HEIGHT_SEP * sep;
  let lateralSearch = false;
  if (eyeShapeOk && cavity <= MOUTH_LATERAL_EMPTY_SEP * sep) {
    const winW = x1 - x0;
    const lo = Math.max(0, Math.round(mid - MOUTH_LATERAL_SEARCH_SEP * sep));
    const hi = Math.min(width - 1, Math.round(mid + MOUTH_LATERAL_SEARCH_SEP * sep));
    let bestCavity = cavity;
    for (let a = lo; a + winW <= hi; a++) {
      const runs = runsIn(a, a + winW);
      const c = topFractionMean(runs);
      if (c > bestCavity) {
        bestCavity = c;
        columnRuns = runs;
        mouthWindow = { x0: a, x1: a + winW, y0, y1 };
        lateralSearch = true;
      }
    }
    cavity = bestCavity;
  }
  const fullOpen = Math.max(1, sep * MOUTH_FULL_OPEN_EYE_SEP_RATIO);
  const thicknessRatio = Math.max(0, Math.min(1, cavity / fullOpen));
  const wideColumns = longestWideColumns(columnRuns);
  const widthRatio = wideColumns / sep;
  let ratio = thicknessRatio;
  let calibration = null;
  if (thicknessRatio > DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX) {
    if (lateralSearch) calibration = 'lateral-search';
  } else if (eyeShapeOk && widthRatio >= MOUTH_WIDE_RATIO_MIN) {
    ratio = Math.max(thicknessRatio, MOUTH_CALIBRATED_OPEN_RATIO);
    calibration = 'wide-slightly-open';
  }
  return {
    cavity,
    ratio,
    thicknessRatio,
    wideColumns,
    widthRatio,
    eyeShapeOk,
    lateralSearch,
    calibration,
    cheekMedian,
    mouthWindow,
  };
}

function estimateCloseupMouthFallback(width, height, data) {
  const skin = skinMaskOf(width, height, data);
  const box = uppermostHeadBox(width, height, skin);
  if (!box) return null;
  const features = horizontalDarkFeatures(width, height, data, skin, box);
  const pair = findEyePair(features, box);
  if (!pair) return null;
  const mouth = measureEyeAnchoredMouth(width, height, data, skin, pair);
  const faceWidth = box.maxX - box.minX + 1;
  const faceHeight = box.maxY - box.minY + 1;
  const faceBox = { x: box.minX, y: box.minY, width: faceWidth, height: faceHeight };
  const mouthClosed = mouth.ratio <= DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX;
  return {
    known: true,
    mouthOpenRatio: mouth.ratio,
    mouthClosed,
    mouthOpen: !mouthClosed,
    faceHeightRatio: faceHeight / height,
    faceBox,
    reason: mouthClosed
      ? '近脸回退（双眼锚点）像素估计为闭口。'
      : mouth.calibration === 'wide-slightly-open'
        ? '近脸回退（双眼锚点）像素估计为开口（微张：口腔内部横向连续覆盖）。'
        : mouth.calibration === 'lateral-search'
          ? '近脸回退（双眼锚点）像素估计为开口（横向搜索到偏位的嘴）。'
          : '近脸回退（双眼锚点）像素估计为开口。',
    signals: {
      faceBox,
      faceHeightRatio: faceHeight / height,
      faceSource: 'closeup-eye-pair',
      eyePair: {
        sep: pair.sep,
        eyeY: pair.eyeY,
        mid: pair.mid,
        left: { x: pair.A.minX, y: pair.A.minY, width: pair.A.w, height: pair.A.h },
        right: { x: pair.B.minX, y: pair.B.minY, width: pair.B.w, height: pair.B.h },
      },
      mouthWindow: mouth.mouthWindow,
      cavityHeight: mouth.cavity,
      cheekLumaMedian: mouth.cheekMedian,
      mouthThicknessRatio: mouth.thicknessRatio,
      mouthWideColumns: mouth.wideColumns,
      mouthWidthRatio: mouth.widthRatio,
      eyeShapeOk: mouth.eyeShapeOk,
      mouthLateralSearch: mouth.lateralSearch,
      mouthCalibration: mouth.calibration,
    },
  };
}

function unknown(reason, signals = {}) {
  return {
    known: false,
    mouthOpenRatio: null,
    mouthClosed: false,
    mouthOpen: false,
    faceHeightRatio: null,
    faceBox: null,
    reason,
    signals,
  };
}

/**
 * @param {{ width?: number, height?: number, data?: ArrayLike<number>, path?: string }} [frame]
 */
export function estimateMouthFromRgba(frame = {}) {
  const width = Number(frame.width);
  const height = Number(frame.height);
  const data = asBytes(frame.data);
  if (!(width > 0 && height > 0) || !data || data.length < width * height * 4) {
    return unknown('成片帧像素或宽高无效。', { width, height, bytes: data ? data.length : 0 });
  }

  const body = largestSkinBlob(width, height, data);
  const blob = body ? refineHeadBox(body, width, height, data) : null;
  if (!blob) {
    const fallback = estimateCloseupMouthFallback(width, height, data);
    if (fallback) return fallback;
    return unknown('未找到可用的人脸，无法估计嘴巴开合。', { width, height });
  }

  const faceWidth = blob.maxX - blob.minX + 1;
  const faceHeight = blob.maxY - blob.minY + 1;
  const faceHeightRatio = faceHeight / height;
  const faceBox = { x: blob.minX, y: blob.minY, width: faceWidth, height: faceHeight };
  const signals = {
    faceBox,
    faceHeightRatio,
    skinPixelCount: blob.count,
    skinLumaMedian: blob.skinLumaMedian,
  };

  if (faceHeight < MIN_FACE_HEIGHT_PX || blob.count < MIN_FACE_HEIGHT_PX * 12) {
    const fallback = estimateCloseupMouthFallback(width, height, data);
    if (fallback) return fallback;
    return unknown('未找到可用的人脸，无法估计嘴巴开合。', signals);
  }

  const x0 = blob.minX + Math.round(faceWidth * 0.25);
  const x1 = Math.max(x0 + 1, blob.minX + Math.round(faceWidth * 0.75));
  const y0 = blob.minY + Math.round(faceHeight * 0.6);
  const y1 = Math.max(y0 + 1, blob.minY + Math.round(faceHeight * 0.92));
  const rowWidth = x1 - x0;
  const darkRowMin = Math.max(1, Math.round(rowWidth * 0.15));

  let bestRun = 0;
  let run = 0;
  let darkRows = 0;
  for (let y = y0; y < y1; y++) {
    let dark = 0;
    for (let x = x0; x < x1; x++) {
      const [r, g, b] = pixel(data, width, x, y);
      if (isDark(r, g, b, blob.skinLumaMedian)) dark += 1;
    }
    if (dark >= darkRowMin) {
      darkRows += 1;
      run += 1;
      if (run > bestRun) bestRun = run;
    } else {
      run = 0;
    }
  }

  const cavityHeight = bestRun;
  const fullOpen = Math.max(12, faceHeight * MOUTH_FULL_OPEN_FACE_RATIO);
  const mouthOpenRatio = Math.max(0, Math.min(1, cavityHeight / fullOpen));
  const mouthClosed = mouthOpenRatio <= DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX;
  signals.cavityHeight = cavityHeight;
  signals.darkRows = darkRows;
  signals.mouthBand = { x0, x1, y0, y1 };

  return {
    known: true,
    mouthOpenRatio,
    mouthClosed,
    mouthOpen: !mouthClosed,
    faceHeightRatio,
    faceBox,
    reason: mouthClosed ? '像素估计为闭口。' : '像素估计为开口。',
    signals,
  };
}

export function planLipsyncQcFromRgbaFrames(input = {}) {
  const rawFrames = Array.isArray(input.frames) ? input.frames : [];
  const frames = rawFrames.map((frame) => {
    const estimated = estimateMouthFromRgba(frame);
    const row = {
      width: frame.width,
      height: frame.height,
    };
    const tSec = Number(frame.tSec);
    if (Number.isFinite(tSec)) row.tSec = tSec;
    if (typeof frame.path === 'string' && frame.path) row.path = frame.path;
    if (estimated.faceHeightRatio != null) row.faceHeightRatio = estimated.faceHeightRatio;
    if (estimated.known) {
      row.mouthOpenRatio = estimated.mouthOpenRatio;
      row.mouthClosed = estimated.mouthClosed;
      row.mouthOpen = estimated.mouthOpen;
    }
    return row;
  });
  return planLipsyncQc({ ...input, frames });
}

function tokenAt(buf, start) {
  let i = start;
  const len = buf.length;
  const skip = () => {
    while (i < len) {
      const c = buf[i];
      if (c === 35) {
        while (i < len && buf[i] !== 10) i += 1;
        continue;
      }
      if (c === 32 || c === 9 || c === 10 || c === 13) {
        i += 1;
        continue;
      }
      break;
    }
  };
  skip();
  const from = i;
  while (i < len && buf[i] > 32 && buf[i] !== 35) i += 1;
  return { token: String.fromCharCode(...buf.subarray(from, i)), next: i };
}

/**
 * Parse one or more concatenated binary P6 PPM images into RGBA frames.
 * @param {ArrayBuffer | ArrayBufferView | number[]} input
 */
export function parsePpmSequence(input) {
  const buf = asBytes(input);
  if (!buf) throw new Error('PPM 数据无效。');
  const frames = [];
  let i = 0;
  while (i < buf.length) {
    const magic = tokenAt(buf, i);
    if (!magic.token) break;
    if (magic.token !== 'P6') {
      throw new Error('不支持的 PPM 格式：需要二进制 P6。');
    }
    const widthTok = tokenAt(buf, magic.next);
    const heightTok = tokenAt(buf, widthTok.next);
    const maxTok = tokenAt(buf, heightTok.next);
    const width = Number(widthTok.token);
    const height = Number(heightTok.token);
    const maxVal = Number(maxTok.token);
    if (!(width > 0 && height > 0 && maxVal === 255)) {
      throw new Error('PPM 头无效。');
    }
    i = maxTok.next;
    if (i >= buf.length) throw new Error('PPM 像素不足。');
    i += 1;
    const need = width * height * 3;
    if (i + need > buf.length) throw new Error('PPM 像素不足。');
    const data = new Uint8ClampedArray(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      data[p * 4] = buf[i++];
      data[p * 4 + 1] = buf[i++];
      data[p * 4 + 2] = buf[i++];
      data[p * 4 + 3] = 255;
    }
    frames.push({ width, height, data });
  }
  return frames;
}
