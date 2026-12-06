/**
 * Song phrase splitting from Confucius4-R2T2 transcript + energy hops.
 *
 * Design goals (validated on the Kamila bossa-nova MV):
 *  - ASR lyric cues are NOT reliable phrase boundaries (they merge/split lines).
 *  - Real boundaries are VAD speech gaps (silence between sung phrases) ∩ low-RMS
 *    energy valleys, which avoid cutting through a syllable.
 *  - Every emitted segment must be <= maxDurationSec (VRGDG etc. cap ~14-15s).
 *
 * This module is pure: it never calls ffmpeg / the ASR model / the network.
 * The CLI layer supplies `transcript` (R2T2 JSON) and `hops` (energy hops).
 */

import { isVocalActiveHop } from './mv-energy-hops.mjs';

const DEFAULT_SAMPLE_RATE = 16000;

function finite(value, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Normalize a Confucius4-R2T2 transcript into second-based speech windows.
 * @param {any} transcript
 * @param {{ sampleRate?: number }} [opts]
 * @returns {{ windows: Array<{startSec:number,endSec:number,speechStartSec:number,speechEndSec:number,text:string,endReason:string}>, durationSec:number, sampleRate:number }}
 */
export function normalizeR2t2Transcript(transcript, opts = {}) {
  if (!transcript || typeof transcript !== 'object' || !Array.isArray(transcript.segments)) {
    throw new Error('transcript 缺少 segments 数组（需要 Confucius4-R2T2 转写 JSON）');
  }
  const sampleRate = Number.isFinite(opts.sampleRate)
    ? opts.sampleRate
    : (Number.isFinite(transcript.sample_rate) ? transcript.sample_rate : DEFAULT_SAMPLE_RATE);
  const windows = transcript.segments.map((seg) => ({
    startSec: finite(seg?.start_sample) / sampleRate,
    endSec: finite(seg?.end_sample) / sampleRate,
    speechStartSec: finite(seg?.speech_start_sample, finite(seg?.start_sample)) / sampleRate,
    speechEndSec: finite(seg?.speech_end_sample, finite(seg?.end_sample)) / sampleRate,
    text: String(seg?.text ?? '').trim(),
    endReason: String(seg?.end_reason ?? ''),
  })).filter((w) => w.endSec > w.startSec).sort((a, b) => a.startSec - b.startSec);

  const durationSec = Number.isFinite(transcript.audio_seconds)
    ? transcript.audio_seconds
    : (windows.length ? windows[windows.length - 1].endSec : 0);
  return { windows, durationSec, sampleRate };
}

/**
 * Extract VAD speech gaps: places where the next decoded window's speech starts
 * clearly after the previous window's speech ended. Gap center is a strong
 * phrase-boundary candidate (a real pause, not an ASR lyric cue).
 */
export function extractVadGaps(normalized, opts = {}) {
  const minGapSec = Number.isFinite(opts.minGapSec) ? opts.minGapSec : 0.18;
  const gaps = [];
  const { windows } = normalized;
  for (let i = 1; i < windows.length; i += 1) {
    const prev = windows[i - 1];
    const curr = windows[i];
    const gapStart = prev.speechEndSec;
    const gapEnd = curr.speechStartSec;
    if (gapEnd - gapStart >= minGapSec) {
      gaps.push({
        startSec: gapStart,
        endSec: gapEnd,
        atSec: (gapStart + gapEnd) / 2,
        source: 'vad-gap',
        strength: 'strong',
      });
    }
  }
  return gaps;
}

/** Explicit 'silence'-terminated R2T2 windows are strong phrase boundaries. */
export function extractSilenceBoundaries(normalized) {
  return normalized.windows
    .filter((w) => w.endReason === 'silence')
    .map((w) => ({ startSec: w.endSec, endSec: w.endSec, atSec: w.endSec, source: 'r2t2-silence', strength: 'strong' }));
}

/**
 * Low-RMS, non-vocal hops are weak cut candidates. They never break a syllable
 * by themselves; they are used when no VAD gap exists inside the duration cap.
 */
export function extractEnergyValleys(hops, opts = {}) {
  if (!Array.isArray(hops) || hops.length < 3) return [];
  const radius = Number.isInteger(opts.radius) && opts.radius > 0 ? opts.radius : 2;
  const dbFloor = Number.isFinite(opts.dbFloor) ? opts.dbFloor : -38;
  const sorted = hops
    .filter((h) => Number.isFinite(h?.t) && Number.isFinite(h?.rmsDb))
    .slice()
    .sort((a, b) => a.t - b.t);
  const valleys = [];
  for (let i = radius; i < sorted.length - radius; i += 1) {
    const hop = sorted[i];
    if (isVocalActiveHop(hop)) continue;
    if (hop.rmsDb > dbFloor) continue;
    let isLowest = true;
    for (let j = i - radius; j <= i + radius; j += 1) {
      if (j !== i && sorted[j].rmsDb < hop.rmsDb) { isLowest = false; break; }
    }
    if (isLowest) {
      valleys.push({ startSec: hop.t, endSec: hop.t, atSec: hop.t, source: 'energy-valley', strength: 'weak' });
    }
  }
  return valleys;
}

/**
 * Snap a cut time to the nearest low-RMS hop inside a small window, so a hard
 * duration cap never lands in the middle of a word.
 */
export function snapToEnergyValley(cutSec, hops, opts = {}) {
  if (!Array.isArray(hops) || !hops.length) return { atSec: cutSec, snapped: false };
  const windowSec = Number.isFinite(opts.windowSec) ? opts.windowSec : 0.3;
  let best = null;
  for (const hop of hops) {
    if (!Number.isFinite(hop?.t) || !Number.isFinite(hop?.rmsDb)) continue;
    if (Math.abs(hop.t - cutSec) > windowSec) continue;
    if (isVocalActiveHop(hop)) continue;
    if (!best || hop.rmsDb < best.rmsDb) best = hop;
  }
  if (!best) return { atSec: cutSec, snapped: false };
  return { atSec: Number(best.t.toFixed(3)), snapped: Math.abs(best.t - cutSec) > 0.001 };
}

/**
 * Plan song segments.
 *
 * @param {object} input
 * @param {any} input.transcript  Confucius4-R2T2 transcript JSON
 * @param {Array} [input.hops]    energy hops from probeEnergyHops / mv-energy-hops
 * @param {number} [input.durationSec]
 * @param {number} [input.maxDurationSec] default 14 (VRGDG comfortable cap)
 * @param {number} [input.minDurationSec] default 2 (avoid tiny fragments)
 * @param {number} [input.minGapSec] default 0.18
 * @returns {{ok:boolean, cuts:Array<{sec:number,source:string,snapped:boolean}>, segments:Array<{index:number,startSec:number,endSec:number,durationSec:number,cutReason:string}>, evidence:object, warnings:string[]}}
 */
export function planSongSplits(input = {}) {
  const maxDurationSec = Number.isFinite(input.maxDurationSec) ? input.maxDurationSec : 14;
  const minDurationSec = Number.isFinite(input.minDurationSec) ? input.minDurationSec : 2;
  const minGapSec = Number.isFinite(input.minGapSec) ? input.minGapSec : 0.18;
  if (!(maxDurationSec > minDurationSec) || minDurationSec <= 0) {
    throw new Error('maxDurationSec 必须大于 minDurationSec，且 minDurationSec > 0');
  }
  const normalized = normalizeR2t2Transcript(input.transcript, { sampleRate: input.sampleRate });
  const durationSec = Number.isFinite(input.durationSec) ? input.durationSec : normalized.durationSec;
  if (!(durationSec > 0)) throw new Error('无法确定音频时长：请提供 durationSec 或 transcript.audio_seconds');

  const hops = Array.isArray(input.hops) ? input.hops : [];
  const strong = [
    ...extractSilenceBoundaries(normalized),
    ...extractVadGaps(normalized, { minGapSec }),
  ].sort((a, b) => a.atSec - b.atSec);
  const weak = extractEnergyValleys(hops).sort((a, b) => a.atSec - b.atSec);
  const warnings = [];
  if (!strong.length) warnings.push('未找到 VAD 静音间隙或 R2T2 silence 边界，切点只能依赖能量谷/时长上限，建议人工复核。');
  if (!hops.length) warnings.push('未提供 energy hops，硬切点无法吸附到能量谷，建议人工复核。');

  const cuts = [];
  let cursor = 0;
  let guard = 0;
  while (durationSec - cursor > maxDurationSec + 0.001) {
    guard += 1;
    if (guard > 1000) throw new Error('切分循环异常，请检查 durationSec / maxDurationSec');
    const lower = cursor + minDurationSec;
    const upper = cursor + maxDurationSec;

    // Prefer the latest strong boundary inside the window (maximize phrase length
    // without exceeding the cap). Fall back to an energy valley, then a snapped cap.
    const strongHit = strong.filter((c) => c.atSec >= lower - 0.001 && c.atSec <= upper + 0.001).pop();
    let chosen;
    let source;
    if (strongHit) {
      chosen = strongHit.atSec;
      source = strongHit.source;
    } else {
      const weakHit = weak.filter((c) => c.atSec >= lower - 0.001 && c.atSec <= upper + 0.001).pop();
      if (weakHit) {
        chosen = weakHit.atSec;
        source = weakHit.source;
      } else {
        const snapped = snapToEnergyValley(upper, hops, { windowSec: 0.3 });
        chosen = snapped.atSec;
        source = snapped.snapped ? 'duration-cap→energy-valley' : 'duration-cap';
      }
    }
    // Clamp hard so a valley slightly outside cannot violate the cap.
    chosen = Math.min(Math.max(chosen, lower), upper);
    if (chosen <= cursor + 0.001) break;
    cuts.push({ sec: Number(chosen.toFixed(3)), source, snapped: source.includes('snap') || source.includes('→') });
    cursor = chosen;
  }

  const bounds = [0, ...cuts.map((c) => c.sec), Number(durationSec.toFixed(3))];
  const segments = [];
  for (let i = 0; i < bounds.length - 1; i += 1) {
    const startSec = bounds[i];
    const endSec = bounds[i + 1];
    segments.push({
      index: i,
      startSec,
      endSec,
      durationSec: Number((endSec - startSec).toFixed(3)),
      cutReason: i < cuts.length ? cuts[i].source : 'audio-end',
    });
  }
  const overlong = segments.filter((s) => s.durationSec > maxDurationSec + 0.05);
  if (overlong.length) warnings.push(`有 ${overlong.length} 段超过 ${maxDurationSec}s，请检查切分数据。`);

  return {
    ok: overlong.length === 0,
    cuts,
    segments,
    evidence: {
      vadGaps: strong.filter((c) => c.source === 'vad-gap').map((c) => Number(c.atSec.toFixed(3))),
      silenceBoundaries: strong.filter((c) => c.source === 'r2t2-silence').map((c) => Number(c.atSec.toFixed(3))),
      energyValleys: weak.map((c) => Number(c.atSec.toFixed(3))),
      maxDurationSec,
      minDurationSec,
      durationSec: Number(durationSec.toFixed(3)),
    },
    warnings,
  };
}
