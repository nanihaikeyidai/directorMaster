import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_LIPSYNC_QC_MIN_CLOSEUP_RATIO,
  DEFAULT_LIPSYNC_QC_MIN_FRAMES,
  DEFAULT_LIPSYNC_QC_MIN_CLOSED_MOUTH_RATIO,
  DEFAULT_LIPSYNC_QC_MIN_OPEN_MOUTH_RATIO,
  DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX,
  assessOutputFrameCloseUp,
  assessOutputFrameMouth,
  planLipsyncQc,
} from '../lib/mv-lipsync-qc.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'cli/director-master.mjs');

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: 'utf8',
  });
}

function midFrame(tSec, extra = {}) {
  return { tSec, width: 1280, height: 736, faceHeightRatio: 0.12, ...extra };
}

function closeFrame(tSec, extra = {}) {
  return { tSec, width: 1280, height: 736, faceHeightRatio: 0.4, ...extra };
}

function wideClosed(tSec, extra = {}) {
  return { tSec, width: 1920, height: 1080, faceHeightRatio: 0.05, mouthClosed: true, ...extra };
}

function wideOpen(tSec, extra = {}) {
  return { tSec, width: 1920, height: 1080, faceHeightRatio: 0.05, mouthOpen: true, ...extra };
}

// --- defaults ---
{
  assert.equal(DEFAULT_LIPSYNC_QC_MIN_CLOSEUP_RATIO, 0.6);
  assert.equal(DEFAULT_LIPSYNC_QC_MIN_FRAMES, 3);
  assert.equal(DEFAULT_LIPSYNC_QC_MIN_CLOSED_MOUTH_RATIO, 0.8);
  assert.equal(DEFAULT_LIPSYNC_QC_MIN_OPEN_MOUTH_RATIO, 0.2);
  assert.equal(DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX, 0.25);
}

// --- output frame: ignore path close-up hints; require geometry ---
{
  const namedOnly = assessOutputFrameCloseUp({
    path: '/out/frame-close-up-03.png',
    width: 1280,
    height: 736,
  });
  assert.equal(namedOnly.ok, false);
  assert.ok(namedOnly.score < 0.25);
  assert.match(namedOnly.reason, /几何|人脸|近脸/);

  const namedCrop = assessOutputFrameCloseUp({
    path: '/out/ref-crop-frame.jpg',
    width: 1280,
    height: 736,
  });
  assert.equal(namedCrop.ok, false);

  const byFace = assessOutputFrameCloseUp({
    path: '/out/wide-name.png',
    width: 1280,
    height: 736,
    faceHeightRatio: 0.4,
  });
  assert.equal(byFace.ok, true);
  assert.ok(byFace.score >= 0.25);

  const portraitSkin = assessOutputFrameCloseUp({
    path: '/out/frame-01.png',
    width: 768,
    height: 1200,
    centerSkinFraction: 0.2,
  });
  assert.equal(portraitSkin.ok, true);

  const landscapeSkinOnly = assessOutputFrameCloseUp({
    path: '/out/frame-02.png',
    width: 1280,
    height: 736,
    centerSkinFraction: 0.2,
  });
  assert.equal(landscapeSkinOnly.ok, false);

  const invalid = assessOutputFrameCloseUp({ width: 0, height: 736 });
  assert.equal(invalid.ok, false);
}

// --- mouth: ignore path hints; require explicit signals; conflicts are open ---
{
  const namedOnly = assessOutputFrameMouth({
    path: '/out/closed-mouth-闭口-instrumental.png',
    width: 1920,
    height: 1080,
  });
  assert.equal(namedOnly.known, false);
  assert.equal(namedOnly.closed, false);
  assert.equal(namedOnly.ok, false);
  assert.match(namedOnly.reason, /缺失|未知|没有/);

  const closedBool = assessOutputFrameMouth({ mouthClosed: true });
  assert.equal(closedBool.known, true);
  assert.equal(closedBool.closed, true);
  assert.equal(closedBool.ok, true);

  const closedAlias = assessOutputFrameMouth({ mouthClosed: '闭口' });
  assert.equal(closedAlias.ok, true);
  assert.equal(closedAlias.closed, true);

  const openBool = assessOutputFrameMouth({ mouthOpen: true });
  assert.equal(openBool.known, true);
  assert.equal(openBool.closed, false);
  assert.equal(openBool.ok, false);

  const closedByRatio = assessOutputFrameMouth({ mouthOpenRatio: 0.25 });
  assert.equal(closedByRatio.closed, true);
  assert.equal(closedByRatio.ok, true);

  const openByRatio = assessOutputFrameMouth({ mouthOpenRatio: 0.26 });
  assert.equal(openByRatio.closed, false);
  assert.equal(openByRatio.ok, false);

  const conflict = assessOutputFrameMouth({ mouthClosed: true, mouthOpen: true });
  assert.equal(conflict.known, true);
  assert.equal(conflict.closed, false);
  assert.equal(conflict.ok, false);
  assert.match(conflict.reason, /开口|冲突/);

  const conflictRatio = assessOutputFrameMouth({ mouthClosed: true, mouthOpenRatio: 0.9 });
  assert.equal(conflictRatio.closed, false);
  assert.equal(conflictRatio.known, true);
}

// --- missing / too few frames ---
{
  const empty = planLipsyncQc();
  assert.equal(empty.ok, false);
  assert.equal(empty.code, 'MISSING_FRAMES');
  assert.match(empty.reason, /帧/);

  const few = planLipsyncQc({ frames: [closeFrame(0), closeFrame(1)] });
  assert.equal(few.ok, false);
  assert.equal(few.code, 'MISSING_FRAMES');
  assert.equal(few.frameCount, 2);
}

// --- vocal 7/10 close-ups pass (11/26-style) ---
{
  const frames = [
    closeFrame(0), closeFrame(1), closeFrame(2),
    midFrame(3), midFrame(4), midFrame(5),
    closeFrame(6), closeFrame(7), closeFrame(8), closeFrame(9),
  ];
  const report = planLipsyncQc({ frames });
  assert.equal(report.ok, true);
  assert.equal(report.purpose, 'vocal');
  assert.equal(report.frameCount, 10);
  assert.equal(report.closeUpCount, 7);
  assert.equal(report.closeUpRatio, 0.7);
  assert.equal(report.minCloseUpRatio, 0.6);
  assert.equal(report.code, undefined);
  assert.match(report.reason, /近脸/);
  assert.equal(report.frames.length, 10);
  assert.equal(report.frames[0].ok, true);
  assert.equal(report.frames[3].ok, false);
  assert.equal(report.mouthCheck, 'skipped');
  assert.equal(report.openMouthCount, 0);
  assert.equal(report.openMouthRatio, 0);
}

// --- all mid-shots fail coverage ---
{
  const frames = Array.from({ length: 10 }, (_, i) => midFrame(i));
  const report = planLipsyncQc({ frames });
  assert.equal(report.ok, false);
  assert.equal(report.code, 'LOW_CLOSEUP_COVERAGE');
  assert.equal(report.closeUpCount, 0);
  assert.equal(report.closeUpRatio, 0);
  assert.match(report.reason, /覆盖|中景|近脸/);
}

// --- instrumental does not require close-ups; no mouth metrics skips mouth check ---
{
  const frames = Array.from({ length: 5 }, (_, i) => ({
    tSec: i,
    width: 1920,
    height: 1080,
    faceHeightRatio: 0.05,
  }));
  const report = planLipsyncQc({ frames, purpose: 'instrumental' });
  assert.equal(report.ok, true);
  assert.equal(report.purpose, 'instrumental');
  assert.equal(report.closeUpCount, 0);
  assert.equal(report.mouthKnownCount, 0);
  assert.equal(report.mouthCheck, 'skipped');
  assert.match(report.reason, /伴奏|无人声|不要求|未检查|闭口/);
}

// --- vocal open mouth still only checks close-up coverage ---
{
  const frames = Array.from({ length: 5 }, (_, i) => closeFrame(i, { mouthOpen: true }));
  const report = planLipsyncQc({ frames, purpose: 'vocal' });
  assert.equal(report.ok, true);
  assert.equal(report.purpose, 'vocal');
  assert.equal(report.closeUpCount, 5);
  assert.equal(report.closedMouthCount, 0);
  assert.equal(report.mouthKnownCount, 5);
}

// --- instrumental closed-mouth coverage passes ---
{
  const frames = [
    wideClosed(0), wideClosed(1), wideClosed(2), wideClosed(3),
    wideOpen(4),
  ];
  const report = planLipsyncQc({ frames, purpose: 'instrumental' });
  assert.equal(report.ok, true);
  assert.equal(report.mouthCheck, 'checked');
  assert.equal(report.closedMouthCount, 4);
  assert.equal(report.mouthKnownCount, 5);
  assert.equal(report.closedMouthRatio, 0.8);
  assert.equal(report.minClosedMouthRatio, 0.8);
  assert.equal(report.code, undefined);
  assert.match(report.reason, /闭口/);
  assert.equal(report.frames[0].mouth.closed, true);
  assert.equal(report.frames[4].mouth.closed, false);
}

// --- instrumental singing mouth fails ---
{
  const frames = [
    wideClosed(0), wideClosed(1),
    wideOpen(2), wideOpen(3), wideOpen(4),
  ];
  const report = planLipsyncQc({ frames, purpose: 'instrumental' });
  assert.equal(report.ok, false);
  assert.equal(report.code, 'OPEN_MOUTH_ON_INSTRUMENTAL');
  assert.equal(report.closedMouthCount, 2);
  assert.equal(report.closedMouthRatio, 0.4);
  assert.match(report.reason, /开口|闭口|演唱|无人声|伴奏/);
}

// --- partial mouth metrics below minFrames fail ---
{
  const frames = [
    wideClosed(0),
    { tSec: 1, width: 1920, height: 1080, faceHeightRatio: 0.05 },
    { tSec: 2, width: 1920, height: 1080, faceHeightRatio: 0.05 },
    { tSec: 3, width: 1920, height: 1080, faceHeightRatio: 0.05 },
    { tSec: 4, width: 1920, height: 1080, faceHeightRatio: 0.05 },
  ];
  const report = planLipsyncQc({ frames, purpose: 'instrumental' });
  assert.equal(report.ok, false);
  assert.equal(report.code, 'MISSING_MOUTH_METRICS');
  assert.equal(report.mouthKnownCount, 1);
}


// --- instrumental guitar close-ups without a face must not dilute closed-mouth ratio ---
// 12/03 SelfLift prelude shape: 3 closed faces + 4 unknown guitar/hand frames.
// Old rule used frameCount as the denominator (3/7 ≈ 0.43) and failed the window.
{
  const guitar = (tSec, extra = {}) => ({
    tSec,
    width: 1920,
    height: 1080,
    faceHeightRatio: 0.04,
    path: '/out/guitar-soundhole.png',
    ...extra,
  });
  const prelude = [
    wideClosed(0), wideClosed(1), wideClosed(2),
    guitar(3), guitar(4), guitar(5), guitar(6),
  ];
  const pass = planLipsyncQc({ frames: prelude, purpose: 'instrumental' });
  assert.equal(pass.ok, true, pass.reason);
  assert.equal(pass.mouthCheck, 'checked');
  assert.equal(pass.frameCount, 7);
  assert.equal(pass.closedMouthCount, 3);
  assert.equal(pass.mouthKnownCount, 3);
  assert.equal(pass.closedMouthRatio, 1);
  assert.equal(pass.code, undefined);
  assert.match(pass.reason, /闭口|有嘴巴指标|不计入/);

  const mixedOpen = [
    wideClosed(0), wideOpen(1), wideOpen(2), wideOpen(3),
    guitar(4), guitar(5), guitar(6), guitar(7),
  ];
  const fail = planLipsyncQc({ frames: mixedOpen, purpose: 'instrumental' });
  assert.equal(fail.ok, false);
  assert.equal(fail.code, 'OPEN_MOUTH_ON_INSTRUMENTAL');
  assert.equal(fail.closedMouthCount, 1);
  assert.equal(fail.mouthKnownCount, 4);
  assert.equal(fail.frameCount, 8);
  assert.equal(fail.closedMouthRatio, 0.25);
  assert.match(fail.reason, /开口|闭口|演唱|不计入/);
}

// --- requireMouthMetrics fails when instrumental has no mouth signals ---
{
  const frames = Array.from({ length: 5 }, (_, i) => midFrame(i));
  const report = planLipsyncQc({ frames, purpose: 'instrumental', requireMouthMetrics: true });
  assert.equal(report.ok, false);
  assert.equal(report.code, 'MISSING_MOUTH_METRICS');
  assert.match(report.reason, /嘴巴|闭口|指标/);
}


// --- vocal all-closed close-ups fail even when coverage passes ---
{
  const frames = Array.from({ length: 5 }, (_, i) => closeFrame(i, { mouthClosed: true }));
  const report = planLipsyncQc({ frames, purpose: 'vocal' });
  assert.equal(report.ok, false);
  assert.equal(report.code, 'CLOSED_MOUTH_ON_VOCAL');
  assert.equal(report.mouthCheck, 'checked');
  assert.equal(report.purpose, 'vocal');
  assert.equal(report.closeUpCount, 5);
  assert.equal(report.openMouthCount, 0);
  assert.equal(report.mouthKnownCount, 5);
  assert.equal(report.openMouthRatio, 0);
  assert.equal(report.minOpenMouthRatio, 0.2);
  assert.match(report.reason, /开口|闭口|人声/);
  assert.match(report.reason, /0\/5/);
}

// --- vocal 1 open / 4 closed meets default 0.2 threshold ---
{
  const frames = [
    closeFrame(0, { mouthOpen: true }),
    closeFrame(1, { mouthClosed: true }),
    closeFrame(2, { mouthClosed: true }),
    closeFrame(3, { mouthClosed: true }),
    closeFrame(4, { mouthClosed: true }),
  ];
  const report = planLipsyncQc({ frames, purpose: 'vocal' });
  assert.equal(report.ok, true);
  assert.equal(report.code, undefined);
  assert.equal(report.mouthCheck, 'checked');
  assert.equal(report.openMouthCount, 1);
  assert.equal(report.mouthKnownCount, 5);
  assert.equal(report.openMouthRatio, 0.2);
  assert.equal(report.minOpenMouthRatio, 0.2);
  assert.match(report.reason, /开口/);
}

// --- mid-shots stay LOW_CLOSEUP_COVERAGE even if mouths are open ---
{
  const frames = Array.from({ length: 5 }, (_, i) => midFrame(i, { mouthOpen: true }));
  const report = planLipsyncQc({ frames, purpose: 'vocal' });
  assert.equal(report.ok, false);
  assert.equal(report.code, 'LOW_CLOSEUP_COVERAGE');
  assert.equal(report.openMouthCount, 5);
}

// --- requireMouthMetrics fails vocal when there are no mouth signals ---
{
  const frames = Array.from({ length: 5 }, (_, i) => closeFrame(i));
  const report = planLipsyncQc({ frames, purpose: 'vocal', requireMouthMetrics: true });
  assert.equal(report.ok, false);
  assert.equal(report.code, 'MISSING_MOUTH_METRICS');
  assert.equal(report.mouthCheck, 'checked');
  assert.match(report.reason, /嘴巴|指标/);
}

// --- partial mouth metrics without requireMouthMetrics skip the open-mouth gate ---
{
  const frames = [
    closeFrame(0, { mouthClosed: true }),
    closeFrame(1),
    closeFrame(2),
    closeFrame(3),
    closeFrame(4),
  ];
  const report = planLipsyncQc({ frames, purpose: 'vocal' });
  assert.equal(report.ok, true);
  assert.equal(report.mouthCheck, 'skipped');
  assert.equal(report.mouthKnownCount, 1);
  assert.equal(report.code, undefined);
}

// --- CLI ---
{
  const dir = mkdtempSync(path.join(tmpdir(), 'mv-lipsync-qc-'));
  try {
    const passPath = path.join(dir, 'pass.json');
    const failPath = path.join(dir, 'fail.json');
    const closedPath = path.join(dir, 'closed.json');
    const openPath = path.join(dir, 'open.json');
    const skipPath = path.join(dir, 'skip-instrumental.json');
    writeFileSync(passPath, JSON.stringify({
      frames: [
        closeFrame(0), closeFrame(1), closeFrame(2),
        midFrame(3), midFrame(4), midFrame(5),
        closeFrame(6), closeFrame(7), closeFrame(8), closeFrame(9),
      ],
    }));
    writeFileSync(failPath, JSON.stringify({
      frames: Array.from({ length: 10 }, (_, i) => midFrame(i)),
    }));
    writeFileSync(closedPath, JSON.stringify({
      purpose: 'instrumental',
      frames: [wideClosed(0), wideClosed(1), wideClosed(2), wideClosed(3), wideOpen(4)],
    }));
    writeFileSync(openPath, JSON.stringify({
      purpose: 'instrumental',
      frames: [wideClosed(0), wideClosed(1), wideOpen(2), wideOpen(3), wideOpen(4)],
    }));
    writeFileSync(skipPath, JSON.stringify({
      frames: Array.from({ length: 5 }, (_, i) => midFrame(i)),
    }));

    const guitarPath = path.join(dir, 'guitar-prelude.json');
    writeFileSync(guitarPath, JSON.stringify({
      purpose: 'instrumental',
      frames: [
        wideClosed(0), wideClosed(1), wideClosed(2),
        { tSec: 3, width: 1920, height: 1080, faceHeightRatio: 0.04 },
        { tSec: 4, width: 1920, height: 1080, faceHeightRatio: 0.04 },
        { tSec: 5, width: 1920, height: 1080, faceHeightRatio: 0.04 },
        { tSec: 6, width: 1920, height: 1080, faceHeightRatio: 0.04 },
      ],
    }));

    const missing = runCli(['mv-lipsync-qc', '--json']);
    assert.notEqual(missing.status, 0);

    const okRun = runCli(['mv-lipsync-qc', '--frames-json', passPath, '--json']);
    assert.equal(okRun.status, 0, okRun.stderr || okRun.stdout);
    const okJson = JSON.parse(okRun.stdout);
    assert.equal(okJson.ok, true);
    assert.equal(okJson.closeUpCount, 7);

    const badRun = runCli(['mv-lipsync-qc', '--frames-json', failPath, '--json']);
    assert.equal(badRun.status, 1);
    const badJson = JSON.parse(badRun.stdout);
    assert.equal(badJson.ok, false);
    assert.equal(badJson.code, 'LOW_CLOSEUP_COVERAGE');

    const closedRun = runCli(['mv-lipsync-qc', '--frames-json', closedPath, '--json']);
    assert.equal(closedRun.status, 0, closedRun.stderr || closedRun.stdout);
    const closedJson = JSON.parse(closedRun.stdout);
    assert.equal(closedJson.ok, true);
    assert.equal(closedJson.purpose, 'instrumental');
    assert.equal(closedJson.closedMouthCount, 4);

    const openRun = runCli(['mv-lipsync-qc', '--frames-json', openPath, '--purpose', 'instrumental', '--json']);
    assert.equal(openRun.status, 1);
    const openJson = JSON.parse(openRun.stdout);
    assert.equal(openJson.ok, false);
    assert.equal(openJson.code, 'OPEN_MOUTH_ON_INSTRUMENTAL');

    const requireRun = runCli(['mv-lipsync-qc', '--frames-json', skipPath, '--purpose', 'instrumental', '--require-mouth', '--json']);
    assert.equal(requireRun.status, 1);
    const requireJson = JSON.parse(requireRun.stdout);
    assert.equal(requireJson.code, 'MISSING_MOUTH_METRICS');

    const guitarRun = runCli(['mv-lipsync-qc', '--frames-json', guitarPath, '--json']);
    assert.equal(guitarRun.status, 0, guitarRun.stderr || guitarRun.stdout);
    const guitarJson = JSON.parse(guitarRun.stdout);
    assert.equal(guitarJson.ok, true);
    assert.equal(guitarJson.closedMouthRatio, 1);
    assert.equal(guitarJson.mouthKnownCount, 3);
    assert.equal(guitarJson.frameCount, 7);

    const guitarText = runCli(['mv-lipsync-qc', '--frames-json', guitarPath]);
    assert.equal(guitarText.status, 0, guitarText.stderr || guitarText.stdout);
    assert.match(guitarText.stdout, /3\/3/);
    assert.doesNotMatch(guitarText.stdout, /3\/7/);

    const vocalClosedPath = path.join(dir, 'vocal-closed.json');
    writeFileSync(vocalClosedPath, JSON.stringify({
      purpose: 'vocal',
      frames: Array.from({ length: 5 }, (_, i) => closeFrame(i, { mouthClosed: true })),
    }));
    const vocalClosedRun = runCli(['mv-lipsync-qc', '--frames-json', vocalClosedPath, '--json']);
    assert.equal(vocalClosedRun.status, 1);
    const vocalClosedJson = JSON.parse(vocalClosedRun.stdout);
    assert.equal(vocalClosedJson.ok, false);
    assert.equal(vocalClosedJson.code, 'CLOSED_MOUTH_ON_VOCAL');
    assert.equal(vocalClosedJson.openMouthRatio, 0);

    const vocalClosedText = runCli(['mv-lipsync-qc', '--frames-json', vocalClosedPath]);
    assert.equal(vocalClosedText.status, 1);
    assert.match(vocalClosedText.stdout, /近脸\/开口 QC：未通过/);
    assert.match(vocalClosedText.stdout, /开口：0\/5/);

    const vocalOpenPath = path.join(dir, 'vocal-open.json');
    writeFileSync(vocalOpenPath, JSON.stringify({
      purpose: 'vocal',
      frames: [
        closeFrame(0, { mouthOpen: true }),
        closeFrame(1, { mouthClosed: true }),
        closeFrame(2, { mouthClosed: true }),
        closeFrame(3, { mouthClosed: true }),
        closeFrame(4, { mouthClosed: true }),
      ],
    }));
    const vocalOpenRun = runCli(['mv-lipsync-qc', '--frames-json', vocalOpenPath, '--json']);
    assert.equal(vocalOpenRun.status, 0, vocalOpenRun.stderr || vocalOpenRun.stdout);
    const vocalOpenJson = JSON.parse(vocalOpenRun.stdout);
    assert.equal(vocalOpenJson.ok, true);
    assert.equal(vocalOpenJson.openMouthRatio, 0.2);
    assert.equal(vocalOpenJson.minOpenMouthRatio, 0.2);

  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log('test-mv-lipsync-qc: ok');
