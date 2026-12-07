/**
 * Browser-safe QC for lipsync trial output frames.
 * Callers inject sampled-frame metadata; no node:, no ffmpeg, no filesystem.
 */

import { assessFaceCloseUpRef } from './mv-face-closeup.mjs';

export const DEFAULT_LIPSYNC_QC_MIN_CLOSEUP_RATIO = 0.6;
export const DEFAULT_LIPSYNC_QC_MIN_FRAMES = 3;
export const DEFAULT_LIPSYNC_QC_MIN_CLOSED_MOUTH_RATIO = 0.8;
export const DEFAULT_LIPSYNC_QC_MIN_OPEN_MOUTH_RATIO = 0.2;
export const DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX = 0.25;

function toNum(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normToken(value) {
  return String(value).trim().toLowerCase();
}

const CLOSED_TOKENS = new Set(['true', '1', 'closed', '闭口']);
const OPEN_TOKENS = new Set(['false', '0', 'open', '开口']);
const MOUTH_OPEN_TRUE = new Set(['true', '1', 'open', '开口']);
const MOUTH_OPEN_FALSE = new Set(['false', '0', 'closed', '闭口']);

function parseClosedFlag(value) {
  if (value === true || value === 1) return { known: true, closed: true };
  if (value === false || value === 0) return { known: true, closed: false };
  if (value === null || value === undefined || value === '') return { known: false };
  const token = normToken(value);
  if (CLOSED_TOKENS.has(token)) return { known: true, closed: true };
  if (OPEN_TOKENS.has(token)) return { known: true, closed: false };
  return { known: false };
}

function parseOpenFlag(value) {
  if (value === true || value === 1) return { known: true, closed: false };
  if (value === false || value === 0) return { known: true, closed: true };
  if (value === null || value === undefined || value === '') return { known: false };
  const token = normToken(value);
  if (MOUTH_OPEN_TRUE.has(token)) return { known: true, closed: false };
  if (MOUTH_OPEN_FALSE.has(token)) return { known: true, closed: true };
  return { known: false };
}

/**
 * Assess a generated trial frame. Path close-up/scene hints are ignored —
 * those rules are for reference stills, not output frames.
 *
 * @param {{
 *   path?: string,
 *   width?: number,
 *   height?: number,
 *   faceHeightRatio?: number,
 *   centerSkinFraction?: number,
 *   tSec?: number,
 * }} [frame]
 */
export function assessOutputFrameCloseUp(frame) {
  if (!frame || typeof frame !== 'object') {
    return { ok: false, score: 0, reason: '成片帧元数据缺失。', signals: {} };
  }
  return assessFaceCloseUpRef({
    width: frame.width,
    height: frame.height,
    faceHeightRatio: frame.faceHeightRatio,
    centerSkinFraction: frame.centerSkinFraction,
  });
}

/**
 * Assess whether a generated frame shows a closed mouth.
 * Path hints such as closed / 闭口 are ignored.
 *
 * @param {{
 *   path?: string,
 *   mouthClosed?: unknown,
 *   mouthOpen?: unknown,
 *   mouthOpenRatio?: number,
 * }} [frame]
 */
export function assessOutputFrameMouth(frame) {
  if (!frame || typeof frame !== 'object') {
    return {
      ok: false,
      closed: false,
      known: false,
      reason: '成片帧嘴巴开合指标缺失。',
      signals: {},
    };
  }

  const closedFlag = parseClosedFlag(frame.mouthClosed);
  const openFlag = parseOpenFlag(frame.mouthOpen);
  const ratio = toNum(frame.mouthOpenRatio);
  const ratioKnown = ratio !== null;
  const ratioClosed = ratioKnown ? ratio <= DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX : false;

  const signals = {
    mouthClosed: closedFlag.known ? closedFlag.closed : null,
    mouthOpen: openFlag.known ? !openFlag.closed : null,
    mouthOpenRatio: ratioKnown ? ratio : null,
  };

  const votes = [];
  if (closedFlag.known) votes.push({ source: 'mouthClosed', closed: closedFlag.closed });
  if (openFlag.known) votes.push({ source: 'mouthOpen', closed: openFlag.closed });
  if (ratioKnown) votes.push({ source: 'mouthOpenRatio', closed: ratioClosed });

  if (!votes.length) {
    return {
      ok: false,
      closed: false,
      known: false,
      reason: '成片帧没有可用的嘴巴开合指标。',
      signals,
    };
  }

  const hasOpen = votes.some((vote) => !vote.closed);
  const hasClosed = votes.some((vote) => vote.closed);
  if (hasOpen) {
    return {
      ok: false,
      closed: false,
      known: true,
      reason: hasClosed
        ? '嘴巴开合信号冲突，按从严规则判为开口。'
        : '成片帧判定为开口。',
      signals,
    };
  }

  return {
    ok: true,
    closed: true,
    known: true,
    reason: '成片帧判定为闭口。',
    signals,
  };
}

function normalizePurpose(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (value === 'instrumental' || value === 'accompaniment' || value === 'none' || value === '无人声' || value === '伴奏') {
    return 'instrumental';
  }
  return 'vocal';
}

function normalizeFrames(input) {
  if (Array.isArray(input)) return input;
  if (input && typeof input === 'object' && Array.isArray(input.frames)) return input.frames;
  return [];
}

function truthyFlag(value) {
  if (value === true || value === 1) return true;
  if (value === false || value === 0 || value == null || value === '') return false;
  const token = normToken(value);
  return token === 'true' || token === '1' || token === 'yes';
}

/**
 * @param {{
 *   frames?: Array<{ tSec?: number, path?: string, width?: number, height?: number, faceHeightRatio?: number, centerSkinFraction?: number, mouthClosed?: unknown, mouthOpen?: unknown, mouthOpenRatio?: number }>,
 *   purpose?: string,
 *   minCloseUpRatio?: number,
 *   minFrames?: number,
 *   minClosedMouthRatio?: number,
 *   minOpenMouthRatio?: number,
 *   requireMouthMetrics?: boolean,
 * }} [input]
 */
export function planLipsyncQc(input = {}) {
  const purpose = normalizePurpose(input?.purpose);
  const minCloseUpRatio = toNum(input?.minCloseUpRatio) != null && toNum(input.minCloseUpRatio) >= 0 && toNum(input.minCloseUpRatio) <= 1
    ? toNum(input.minCloseUpRatio)
    : DEFAULT_LIPSYNC_QC_MIN_CLOSEUP_RATIO;
  const minFrames = toNum(input?.minFrames) != null && toNum(input.minFrames) > 0
    ? Math.floor(toNum(input.minFrames))
    : DEFAULT_LIPSYNC_QC_MIN_FRAMES;
  const minClosedMouthRatio = toNum(input?.minClosedMouthRatio) != null && toNum(input.minClosedMouthRatio) >= 0 && toNum(input.minClosedMouthRatio) <= 1
    ? toNum(input.minClosedMouthRatio)
    : DEFAULT_LIPSYNC_QC_MIN_CLOSED_MOUTH_RATIO;
  const minOpenMouthRatio = toNum(input?.minOpenMouthRatio) != null && toNum(input.minOpenMouthRatio) >= 0 && toNum(input.minOpenMouthRatio) <= 1
    ? toNum(input.minOpenMouthRatio)
    : DEFAULT_LIPSYNC_QC_MIN_OPEN_MOUTH_RATIO;
  const requireMouthMetrics = truthyFlag(input?.requireMouthMetrics);

  const rawFrames = normalizeFrames(input?.frames ?? input);
  const frames = rawFrames.map((frame, index) => {
    const assessment = assessOutputFrameCloseUp(frame);
    const mouth = assessOutputFrameMouth(frame);
    const row = {
      index,
      ok: assessment.ok,
      score: assessment.score,
      reason: assessment.reason,
      signals: assessment.signals,
      mouth,
    };
    const tSec = toNum(frame?.tSec);
    if (tSec !== null) row.tSec = tSec;
    if (typeof frame?.path === 'string' && frame.path) row.path = frame.path;
    return row;
  });

  const frameCount = frames.length;
  const closeUpCount = frames.filter((row) => row.ok).length;
  const closeUpRatio = frameCount > 0 ? closeUpCount / frameCount : 0;
  const mouthKnownCount = frames.filter((row) => row.mouth.known).length;
  const closedMouthCount = frames.filter((row) => row.mouth.closed).length;
  const closedMouthRatio = mouthKnownCount > 0 ? closedMouthCount / mouthKnownCount : 0;
  const openMouthCount = mouthKnownCount - closedMouthCount;
  const openMouthRatio = mouthKnownCount > 0 ? openMouthCount / mouthKnownCount : 0;

  const base = {
    purpose,
    frameCount,
    closeUpCount,
    closeUpRatio,
    minCloseUpRatio,
    minFrames,
    closedMouthCount,
    mouthKnownCount,
    closedMouthRatio,
    minClosedMouthRatio,
    openMouthCount,
    openMouthRatio,
    minOpenMouthRatio,
    frames,
  };

  if (frameCount < minFrames) {
    return {
      ...base,
      ok: false,
      code: 'MISSING_FRAMES',
      reason: frameCount === 0
        ? `缺少成片抽帧，无法检查近脸覆盖（至少需要 ${minFrames} 帧）。`
        : `成片抽帧不足：只有 ${frameCount} 帧，至少需要 ${minFrames} 帧才能检查近脸覆盖。`,
    };
  }

  if (purpose === 'instrumental') {
    if (mouthKnownCount === 0) {
      if (requireMouthMetrics) {
        return {
          ...base,
          ok: false,
          mouthCheck: 'checked',
          code: 'MISSING_MOUTH_METRICS',
          reason: `伴奏/无人声段要求提供嘴巴开合指标才能检查闭口（至少需要 ${minFrames} 帧）。`,
        };
      }
      return {
        ...base,
        ok: true,
        mouthCheck: 'skipped',
        reason: `伴奏/无人声段不要求歌手近脸覆盖（当前近脸占比 ${closeUpCount}/${frameCount} = ${closeUpRatio.toFixed(2)}）。未提供嘴巴开合指标，未检查闭口。`,
      };
    }

    if (mouthKnownCount < minFrames) {
      return {
        ...base,
        ok: false,
        mouthCheck: 'checked',
        code: 'MISSING_MOUTH_METRICS',
        reason: `伴奏/无人声段嘴巴开合指标不足：只有 ${mouthKnownCount} 帧有指标，至少需要 ${minFrames} 帧才能检查闭口。`,
      };
    }

    if (closedMouthRatio < minClosedMouthRatio) {
      return {
        ...base,
        ok: false,
        mouthCheck: 'checked',
        code: 'OPEN_MOUTH_ON_INSTRUMENTAL',
        reason: `伴奏/无人声段闭口不足：${closedMouthCount}/${mouthKnownCount} 帧有嘴巴指标且为闭口（占比 ${closedMouthRatio.toFixed(2)}，门槛 ${minClosedMouthRatio}）。无指标的演奏特写或远景不计入分母。开口演唱口型不应出现在无人声镜头。`,
      };
    }

    return {
      ...base,
      ok: true,
      mouthCheck: 'checked',
      reason: `伴奏/无人声段闭口检查通过：${closedMouthCount}/${mouthKnownCount} 帧有嘴巴指标且为闭口（占比 ${closedMouthRatio.toFixed(2)}，门槛 ${minClosedMouthRatio}）。无指标的演奏特写或远景不计入分母。不要求歌手近脸覆盖。`,
    };
  }

  if (closeUpRatio < minCloseUpRatio) {
    return {
      ...base,
      ok: false,
      code: 'LOW_CLOSEUP_COVERAGE',
      reason: `人声试片近脸覆盖不足：${closeUpCount}/${frameCount} 帧为近脸（占比 ${closeUpRatio.toFixed(2)}，门槛 ${minCloseUpRatio}）。中景或脸太小，评不了口型；请加大面部特写后再评。`,
    };
  }

  if (mouthKnownCount === 0) {
    if (requireMouthMetrics) {
      return {
        ...base,
        ok: false,
        mouthCheck: 'checked',
        code: 'MISSING_MOUTH_METRICS',
        reason: `人声段要求提供嘴巴开合指标才能检查开口（至少需要 ${minFrames} 帧）。`,
      };
    }
    return {
      ...base,
      ok: true,
      mouthCheck: 'skipped',
      reason: `人声试片近脸覆盖通过：${closeUpCount}/${frameCount} 帧为近脸（占比 ${closeUpRatio.toFixed(2)}，门槛 ${minCloseUpRatio}）。未提供嘴巴开合指标，未检查开口。`,
    };
  }

  if (mouthKnownCount < minFrames) {
    if (requireMouthMetrics) {
      return {
        ...base,
        ok: false,
        mouthCheck: 'checked',
        code: 'MISSING_MOUTH_METRICS',
        reason: `人声段嘴巴开合指标不足：只有 ${mouthKnownCount} 帧有指标，至少需要 ${minFrames} 帧才能检查开口。`,
      };
    }
    return {
      ...base,
      ok: true,
      mouthCheck: 'skipped',
      reason: `人声试片近脸覆盖通过：${closeUpCount}/${frameCount} 帧为近脸（占比 ${closeUpRatio.toFixed(2)}，门槛 ${minCloseUpRatio}）。嘴巴开合指标不足（${mouthKnownCount}/${minFrames}），未检查开口。`,
    };
  }

  if (openMouthRatio < minOpenMouthRatio) {
    return {
      ...base,
      ok: false,
      mouthCheck: 'checked',
      code: 'CLOSED_MOUTH_ON_VOCAL',
      reason: `人声段开口不足：${openMouthCount}/${mouthKnownCount} 帧有嘴巴指标且为开口（占比 ${openMouthRatio.toFixed(2)}，门槛 ${minOpenMouthRatio}）。无指标帧不计入分母。有人声演唱时嘴巴不应几乎一直闭合。`,
    };
  }

  return {
    ...base,
    ok: true,
    mouthCheck: 'checked',
    reason: `人声试片近脸覆盖通过：${closeUpCount}/${frameCount} 帧为近脸（占比 ${closeUpRatio.toFixed(2)}，门槛 ${minCloseUpRatio}）。开口检查通过：${openMouthCount}/${mouthKnownCount} 帧有嘴巴指标且为开口（占比 ${openMouthRatio.toFixed(2)}，门槛 ${minOpenMouthRatio}）。`,
  };
}
