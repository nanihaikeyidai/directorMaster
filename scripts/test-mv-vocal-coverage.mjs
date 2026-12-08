import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { instrumentalCoverageNote } from '../lib/mv-lyric-segments.mjs';
import {
  DEFAULT_MAX_SEGMENT_SEC,
  DEFAULT_MIN_INSTRUMENTAL_SEC,
  DEFAULT_MIN_USABLE_VOCAL_SEC,
  planVocalCoverageSegments,
  findBreathPoints,
  regionsFromEnergyHops,
  regionsFromVocalMap,
} from '../lib/mv-vocal-coverage.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'cli/director-master.mjs');
const camillaMap = JSON.parse(
  readFileSync(path.join(repoRoot, 'examples/mv-vocal-map-camilla.json'), 'utf8'),
);

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
}

assert.equal(DEFAULT_MAX_SEGMENT_SEC, 15);
assert.equal(DEFAULT_MIN_INSTRUMENTAL_SEC, 2);

const closedMouthNote = instrumentalCoverageNote();
assert.equal(closedMouthNote.kind, 'instrumental');
assert.equal(closedMouthNote.coverage, 'instrumental-wide');
assert.match(closedMouthNote.direction, /远景|演奏|琴弦/);
assert.match(closedMouthNote.direction, /闭合|口型/);
assert.match(closedMouthNote.direction, /不对歌手脸/);

{
  const empty = planVocalCoverageSegments({ regions: [], durationSec: 0 });
  assert.equal(empty.ok, false);
  assert.match(empty.reason, /时长/);
  assert.deepEqual(empty.cuts, []);
  assert.deepEqual(empty.segments, []);
}

{
  const noRegions = planVocalCoverageSegments({ durationSec: 20, regions: [] });
  assert.equal(noRegions.ok, false);
  assert.match(noRegions.reason, /区域|人声/);
}

// Synthetic: intro inst, vocal with a short breath packed in, long inst, final vocal.
{
  const planned = planVocalCoverageSegments({
    durationSec: 30,
    regions: [
      { start: 0, end: 5, vocal: false },
      { start: 5, end: 12, vocal: true },
      { start: 12, end: 12.8, vocal: false },
      { start: 12.8, end: 20, vocal: true },
      { start: 20, end: 25, vocal: false },
      { start: 25, end: 30, vocal: true },
    ],
  });
  assert.equal(planned.ok, true);
  assert.deepEqual(planned.cuts, [5, 20, 25]);
  assert.equal(planned.segments.length, 4);
  assert.equal(planned.notes.length, 4);
  assert.equal(planned.segments[0].kind, 'instrumental');
  assert.equal(planned.segments[0].start, 0);
  assert.equal(planned.segments[0].end, 5);
  assert.equal(planned.segments[0].coverage, 'instrumental-wide');
  assert.match(planned.notes[0].direction, /闭合|口型/);
  assert.equal(planned.segments[1].kind, 'vocal');
  assert.equal(planned.segments[1].start, 5);
  assert.equal(planned.segments[1].end, 20);
  assert.equal(planned.segments[1].coverage, 'singing-closeup');
  assert.match(planned.notes[1].direction, /近景|特写|口型/);
  assert.equal(planned.segments[2].kind, 'instrumental');
  assert.equal(planned.segments[2].start, 20);
  assert.equal(planned.segments[2].end, 25);
  assert.equal(planned.segments[3].kind, 'vocal');
  assert.equal(planned.segments[3].start, 25);
  assert.equal(planned.segments[3].end, 30);
  assert.ok(planned.segments.every((seg) => seg.duration <= 15 + 1e-6));
  assert.ok(
    planned.segments
      .filter((seg) => seg.kind === 'instrumental')
      .every((seg) => seg.duration >= 2 - 1e-6),
  );
}

// Continuous vocal longer than maxSegmentSec splits at the cap.
{
  const planned = planVocalCoverageSegments({
    durationSec: 40,
    regions: [{ start: 0, end: 40, vocal: true }],
  });
  assert.equal(planned.ok, true);
  assert.deepEqual(planned.cuts, [15, 30]);
  assert.equal(planned.segments.length, 3);
  assert.ok(planned.segments.every((seg) => seg.kind === 'vocal'));
  assert.equal(planned.segments[0].cutReason, 'max-duration');
  assert.equal(planned.segments[1].cutReason, 'max-duration');
  assert.equal(planned.segments[0].end, 15);
  assert.equal(planned.segments[2].end, 40);
}

// regionsFromEnergyHops collapses adjacent hops with the same vocal flag.
{
  const hops = [
    { t: 0, rmsDb: -40, midDb: -40, bassDb: -20 },
    { t: 0.25, rmsDb: -40, midDb: -40, bassDb: -20 },
    { t: 0.5, rmsDb: -10, midDb: -12, bassDb: -30 },
    { t: 0.75, rmsDb: -10, midDb: -12, bassDb: -30 },
    { t: 1.0, rmsDb: -40, midDb: -40, bassDb: -20 },
  ];
  const regions = regionsFromEnergyHops(hops, { hopSec: 0.25 });
  assert.ok(regions.length >= 2);
  assert.equal(regions[0].vocal, false);
  const vocal = regions.find((row) => row.vocal);
  assert.ok(vocal);
  assert.ok(vocal.start >= 0.5 - 1e-6);
  assert.ok(vocal.end <= 1.0 + 1e-6);
}

// Camilla 2026-11-28 vocal map: intro/outro and the 3.22s mid-song gap are instrumental.
{
  const regions = regionsFromVocalMap(camillaMap);
  const planned = planVocalCoverageSegments({
    regions,
    durationSec: camillaMap.duration,
  });
  assert.equal(planned.ok, true);
  assert.equal(planned.segments[0].kind, 'instrumental');
  assert.equal(planned.segments[0].start, 0);
  assert.equal(planned.segments[0].end, 7.01);
  const midInst = planned.segments.find(
    (seg) => seg.kind === 'instrumental' && Math.abs(seg.start - 181.9) < 0.02,
  );
  assert.ok(midInst, 'expected 181.9–185.12 instrumental segment');
  assert.ok(Math.abs(midInst.end - 185.12) < 0.02);
  const last = planned.segments[planned.segments.length - 1];
  assert.equal(last.kind, 'instrumental');
  assert.ok(Math.abs(last.start - 214.92) < 0.02);
  assert.ok(Math.abs(last.end - camillaMap.duration) < 0.05 || last.end === 223.33);
  assert.ok(planned.segments.every((seg) => seg.duration <= 15 + 1e-6));
  assert.ok(
    planned.segments
      .filter((seg) => seg.kind === 'instrumental')
      .every((seg) => seg.duration >= 2 - 1e-6),
  );
  assert.ok(planned.notes.every((note) => note.kind !== 'instrumental' || /闭合|口型/.test(note.direction)));
}

// CLI
{
  const dir = mkdtempSync(path.join(tmpdir(), 'mv-vocal-coverage-'));
  try {
    const missing = runCli(['mv-vocal-plan', '--json']);
    assert.notEqual(missing.status, 0);

    const okRun = runCli([
      'mv-vocal-plan',
      '--map',
      path.join(repoRoot, 'examples/mv-vocal-map-camilla.json'),
      '--json',
    ]);
    assert.equal(okRun.status, 0, okRun.stderr || okRun.stdout);
    const okJson = JSON.parse(okRun.stdout);
    assert.equal(okJson.ok, true);
    assert.equal(okJson.segments[0].kind, 'instrumental');
    assert.equal(okJson.segments[0].end, 7.01);

    const simpleMap = path.join(dir, 'simple.json');
    writeFileSync(
      simpleMap,
      JSON.stringify({
        duration: 10,
        regions: [
          { start: 0, end: 3, vocal: false },
          { start: 3, end: 10, vocal: true },
        ],
      }),
    );
    const simple = runCli(['mv-vocal-plan', '--map', simpleMap, '--json']);
    assert.equal(simple.status, 0, simple.stderr || simple.stdout);
    const simpleJson = JSON.parse(simple.stdout);
    assert.deepEqual(simpleJson.cuts, [3]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}



function makeSteadyVocalHops(durationSec, hopSec = 0.25, quietRanges = []) {
  const hops = [];
  for (let t = 0; t < durationSec - 1e-9; t += hopSec) {
    const quiet = quietRanges.some((range) => t >= range[0] - 1e-9 && t < range[1] - 1e-9);
    hops.push({
      t: Number(t.toFixed(3)),
      rmsDb: quiet ? -24 : -8,
      midDb: quiet ? -24 : -10,
      bassDb: -30,
    });
  }
  return hops;
}

// findBreathPoints marks the end of a prominent quiet trough.
{
  const hops = makeSteadyVocalHops(20, 0.25, [[13.5, 14.25]]);
  const points = findBreathPoints(hops, { hopSec: 0.25 });
  assert.ok(points.some((t) => Math.abs(t - 14.25) < 0.26), 'expected a breath point near 14.25, got ' + points.join(','));
}

// Explicit breath points snap long vocals inside the 15s cap; later point wins.
{
  const planned = planVocalCoverageSegments({
    durationSec: 40,
    regions: [{ start: 0, end: 40, vocal: true }],
    breathPoints: [8.0, 14.2, 15.4, 28.8],
  });
  assert.equal(planned.ok, true);
  assert.equal(planned.segments[0].end, 14.2);
  assert.equal(planned.segments[0].cutReason, 'breath-snap');
  assert.equal(planned.segments[1].end, 28.8);
  assert.equal(planned.segments[1].cutReason, 'breath-snap');
  assert.equal(planned.segments[2].end, 40);
  assert.ok(!planned.cuts.includes(15));
  assert.ok(!planned.cuts.includes(15.4), 'breath after the cap must be ignored');
  assert.ok(planned.segments.every((seg) => seg.duration <= 15 + 1e-6));
}

// Breath earlier than minSnapSec (default 4) is ignored; fall back to hard cap.
{
  const planned = planVocalCoverageSegments({
    durationSec: 20,
    regions: [{ start: 0, end: 20, vocal: true }],
    breathPoints: [3.0],
  });
  assert.equal(planned.ok, true);
  assert.equal(planned.segments[0].end, 15);
  assert.equal(planned.segments[0].cutReason, 'max-duration');
}

// No breath points: existing hard-cap behavior is unchanged.
{
  const planned = planVocalCoverageSegments({
    durationSec: 40,
    regions: [{ start: 0, end: 40, vocal: true }],
    breathPoints: [],
  });
  assert.deepEqual(planned.cuts, [15, 30]);
  assert.equal(planned.segments[0].cutReason, 'max-duration');
}

// hops passed to the planner auto-extract breath points.
{
  const hops = makeSteadyVocalHops(40, 0.25, [[13.5, 14.25], [28.0, 28.75]]);
  const planned = planVocalCoverageSegments({
    durationSec: 40,
    regions: [{ start: 0, end: 40, vocal: true }],
    hops,
    hopSec: 0.25,
  });
  assert.equal(planned.ok, true);
  assert.equal(planned.segments[0].cutReason, 'breath-snap');
  assert.ok(Math.abs(planned.segments[0].end - 14.25) < 0.26);
  assert.equal(planned.segments[1].cutReason, 'breath-snap');
  assert.ok(Math.abs(planned.segments[1].end - 28.75) < 0.26);
}

// Camilla map without hops stays on the previous 18-segment plan.
{
  const regions = regionsFromVocalMap(camillaMap);
  const planned = planVocalCoverageSegments({
    regions,
    durationSec: camillaMap.duration,
  });
  assert.equal(planned.segments.length, 18);
}

// CLI --hops-json snaps instead of hard-cutting at 15.
{
  const dir = mkdtempSync(path.join(tmpdir(), 'mv-vocal-breath-snap-'));
  try {
    const hopsPath = path.join(dir, 'hops.json');
    const hops = makeSteadyVocalHops(40, 0.25, [[13.5, 14.25], [28.0, 28.75]]);
    writeFileSync(hopsPath, JSON.stringify({ duration: 40, hops }));
    const run = runCli(['mv-vocal-plan', '--hops-json', hopsPath, '--duration', '40', '--json']);
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const json = JSON.parse(run.stdout);
    assert.equal(json.ok, true);
    assert.equal(json.segments[0].cutReason, 'breath-snap');
    assert.ok(Math.abs(json.segments[0].end - 14.25) < 0.26);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}



assert.equal(DEFAULT_MIN_USABLE_VOCAL_SEC, 2);

// Short leftover vocal after breath-snap is absorbed into the previous vocal.
{
  const regions = [{ start: 0, end: 40, vocal: true }];
  const hops = makeSteadyVocalHops(40, 0.25, [[13.5, 14.25], [28.0, 28.75], [38.5, 38.75]]);
  const planned = planVocalCoverageSegments({
    regions,
    durationSec: 40,
    hops,
    maxSegmentSec: 15,
  });
  assert.equal(planned.ok, true);
  const shortVocals = planned.segments.filter((s) => s.kind === 'vocal' && s.duration < 2 - 1e-6);
  assert.equal(shortVocals.length, 0, JSON.stringify(planned.segments.map((s) => [s.start, s.end, s.duration, s.cutReason])));
  assert.ok(planned.segments.some((s) => s.cutReason === 'breath-snap'));
}

// minUsableVocalSec: 0 keeps a short residual vocal tail.
{
  const regions = [{ start: 0, end: 16, vocal: true }];
  const hops = makeSteadyVocalHops(16, 0.25, [[14.0, 14.25]]);
  const off = planVocalCoverageSegments({
    regions,
    durationSec: 16,
    hops,
    maxSegmentSec: 15,
    minUsableVocalSec: 0,
  });
  assert.equal(off.ok, true);
  const residual = off.segments.filter((s) => s.kind === 'vocal' && s.duration < 2 - 1e-6);
  assert.equal(residual.length, 1, JSON.stringify(off.segments));
  assert.ok(Math.abs(residual[0].duration - 1.75) < 0.26);
  const on = planVocalCoverageSegments({
    regions,
    durationSec: 16,
    hops,
    maxSegmentSec: 15,
  });
  assert.equal(on.ok, true);
  assert.equal(on.segments.filter((s) => s.kind === 'vocal' && s.duration < 2 - 1e-6).length, 0);
  assert.equal(on.segments.length, 1);
  assert.ok(Math.abs(on.segments[0].end - 16) < 0.02);
}

// CLI --map + --hops-json must enable breath-snap (parity with mv-cut).
{
  const dir = mkdtempSync(path.join(tmpdir(), 'mv-vocal-map-hops-'));
  try {
    const hopsPath = path.join(dir, 'hops.json');
    const hops = makeSteadyVocalHops(60, 0.25, [
      [14.0, 14.25],
      [29.0, 29.25],
      [44.0, 44.25],
      [54.0, 54.25],
    ]);
    // Stretch camilla-like: one long vocal region that needs snaps.
    const mapPath = path.join(dir, 'map.json');
    writeFileSync(mapPath, JSON.stringify({
      duration: 60,
      regions: [
        { vocal: false, start: 0, end: 5 },
        { vocal: true, start: 5, end: 58 },
        { vocal: false, start: 58, end: 60 },
      ],
    }));
    writeFileSync(hopsPath, JSON.stringify({ duration: 60, hops }));
    const withHops = runCli(['mv-vocal-plan', '--map', mapPath, '--hops-json', hopsPath, '--json']);
    assert.equal(withHops.status, 0, withHops.stderr || withHops.stdout);
    const snapped = JSON.parse(withHops.stdout);
    assert.equal(snapped.ok, true);
    assert.ok(snapped.segments.some((s) => s.cutReason === 'breath-snap'), JSON.stringify(snapped.segments.map((s) => s.cutReason)));

    const mapOnly = runCli(['mv-vocal-plan', '--map', mapPath, '--json']);
    assert.equal(mapOnly.status, 0, mapOnly.stderr || mapOnly.stdout);
    const hard = JSON.parse(mapOnly.stdout);
    assert.ok(hard.segments.some((s) => s.cutReason === 'max-duration'));
    assert.ok(!hard.segments.some((s) => s.cutReason === 'breath-snap'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log('test-mv-vocal-coverage: ok');

