import assert from 'node:assert/strict';
import {
  normalizeR2t2Transcript,
  extractVadGaps,
  extractSilenceBoundaries,
  extractEnergyValleys,
  snapToEnergyValley,
  planSongSplits,
} from '../lib/mv-song-split.mjs';

const SR = 16000;
const s = (sec) => Math.round(sec * SR);

// --- normalize ---
const transcript = {
  audio_seconds: 40,
  sample_rate: SR,
  segments: [
    { start_sample: s(0), end_sample: s(5), speech_start_sample: s(0), speech_end_sample: s(5), text: '', end_reason: 'duration_limit' },
    { start_sample: s(5), end_sample: s(9.47), speech_start_sample: s(9.17), speech_end_sample: s(9.28), text: '', end_reason: 'silence' },
    { start_sample: s(9.47), end_sample: s(14.47), speech_start_sample: s(9.47), speech_end_sample: s(14.47), text: '第一句歌词', end_reason: 'duration_limit' },
    { start_sample: s(14.47), end_sample: s(19.48), speech_start_sample: s(14.47), speech_end_sample: s(19.48), text: '第二句歌词', end_reason: 'duration_limit' },
    // 真实停顿：19.48 -> 23.34
    { start_sample: s(19.48), end_sample: s(24.48), speech_start_sample: s(23.34), speech_end_sample: s(24.48), text: '第三句', end_reason: 'duration_limit' },
    { start_sample: s(24.48), end_sample: s(29.48), speech_start_sample: s(24.48), speech_end_sample: s(29.48), text: '第四句', end_reason: 'duration_limit' },
    { start_sample: s(29.48), end_sample: s(34.48), speech_start_sample: s(29.48), speech_end_sample: s(34.48), text: '第五句', end_reason: 'duration_limit' },
    { start_sample: s(34.48), end_sample: s(36.05), speech_start_sample: s(34.48), speech_end_sample: s(35.85), text: '尾句', end_reason: 'silence' },
    { start_sample: s(36.05), end_sample: s(40), speech_start_sample: s(38), speech_end_sample: s(39.9), text: '收尾', end_reason: 'input_end' },
  ],
};

const normalized = normalizeR2t2Transcript(transcript);
assert.equal(normalized.windows.length, transcript.segments.length);
assert.equal(normalized.durationSec, 40);
assert.equal(normalized.windows[2].speechStartSec, 9.47);

// --- VAD gaps: should find 9.28->9.47 (0.19s) and 19.48->23.34 (3.86s) and 35.85->38 (2.15s) ---
const gaps = extractVadGaps(normalized, { minGapSec: 0.18 });
assert.ok(gaps.length >= 3, `expected >=3 gaps, got ${gaps.length}`);
const bigGap = gaps.find((g) => Math.abs(g.atSec - (19.48 + 23.34) / 2) < 0.01);
assert.ok(bigGap, 'missing the 19.48->23.34 VAD gap');

// --- silence boundaries ---
const silences = extractSilenceBoundaries(normalized);
assert.deepEqual(silences.map((x) => Number(x.atSec.toFixed(2))), [9.47, 36.05]);

// --- energy valleys ---
const hops = [];
for (let t = 0; t < 40; t += 0.25) {
  // quiet gaps at ~21.4 and ~37, loud elsewhere
  const quiet = (t > 20.5 && t < 22.3) || (t > 36.5 && t < 37.6);
  const lowest = Math.abs(t - 21.25) < 0.01;
  hops.push({ t, rmsDb: lowest ? -52 : (quiet ? -48 : -20), midDb: quiet ? -50 : -20, bassDb: quiet ? -55 : -25 });
}
const valleys = extractEnergyValleys(hops, { radius: 2, dbFloor: -38 });
assert.ok(valleys.length >= 1, 'expected at least one energy valley');

// --- snap ---
const snapped = snapToEnergyValley(21.4, hops, { windowSec: 0.4 });
assert.equal(snapped.atSec, 21.25);
assert.equal(snapped.snapped, true);

// --- plan: 40s audio, max 14 -> cuts at VAD gaps / valleys, all segments <=14 ---
const plan = planSongSplits({ transcript, hops, maxDurationSec: 14, minDurationSec: 2 });
assert.equal(plan.ok, true, JSON.stringify(plan.warnings));
assert.ok(plan.segments.length >= 3, `expected >=3 segments, got ${plan.segments.length}`);
for (const seg of plan.segments) {
  assert.ok(seg.durationSec <= 14.05, `segment ${seg.index} too long: ${seg.durationSec}`);
  assert.ok(seg.durationSec >= 1.99, `segment ${seg.index} too short: ${seg.durationSec}`);
}
// cuts should coincide with real silence/gap regions, never mid-phrase (9.47-14.47 is a full phrase)
const cutSecs = plan.cuts.map((c) => c.sec);
assert.ok(!cutSecs.some((c) => c > 10 && c < 14), `cut landed mid-phrase: ${cutSecs}`);
assert.ok(cutSecs.some((c) => Math.abs(c - 21.41) < 0.4 || Math.abs(c - 9.47) < 0.4 || Math.abs(c - 36.05) < 0.4),
  `no natural boundary used: ${cutSecs}`);

// --- long 89s synthesized transcript (VAD gaps at 8.6/22.4/51.4/81.1), plan at 14s ---
const longSegments = [];
for (let i = 0; i < 45; i += 1) {
  const start = i * 2;
  const end = start + 2;
  let speechStart = start;
  let speechEnd = end;
  if (i === 4) speechStart = 9.17;   // 8s silence -> 9.17 vocal start
  if (i === 12) speechStart = 23.34; // 21.48 -> 23.34 gap
  if (i === 26) speechStart = 52.29; // 50.49 -> 52.29 gap
  if (i === 40) speechStart = 81.34; // 80.83 -> 81.34 gap
  if (i === 10 || i === 25 || i === 40) speechEnd = end - 0.09;
  longSegments.push({
    start_sample: s(start), end_sample: s(end),
    speech_start_sample: s(speechStart), speech_end_sample: s(speechEnd),
    text: `第${i + 1}句`, end_reason: [5, 10, 25, 40].includes(i) ? 'silence' : 'duration_limit',
  });
}
const longTranscript = { audio_seconds: 89.35, sample_rate: SR, segments: longSegments };
const longPlan = planSongSplits({ transcript: longTranscript, maxDurationSec: 14, minDurationSec: 2 });
assert.equal(longPlan.ok, true, JSON.stringify(longPlan.warnings));
assert.ok(longPlan.segments.every((seg) => seg.durationSec <= 14.05));
assert.ok(longPlan.evidence.vadGaps.length >= 3, 'long audio should expose >=3 VAD gaps');

console.log('test-mv-song-split: ok');
