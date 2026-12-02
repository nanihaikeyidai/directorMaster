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
