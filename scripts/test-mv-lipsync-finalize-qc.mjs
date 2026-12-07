import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planLipsyncFinalize } from '../lib/mv-lipsync-finalize.mjs';
import {
  buildLipsyncQcComposeField,
  formatLipsyncFinalizeQcNotice,
  planLipsyncFinalizeQc,
} from '../lib/mv-lipsync-finalize-qc.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'cli/director-master.mjs');

function closeFrame(tSec, extras = {}) {
  return {
    tSec,
    width: 720,
    height: 1280,
    faceHeightRatio: 0.42,
    centerSkinFraction: 0.28,
    mouthClosed: true,
    mouthOpen: false,
    mouthOpenRatio: 0.08,
    ...extras,
  };
}

function midShotFrame(tSec) {
  return {
    tSec,
    width: 1280,
    height: 720,
    faceHeightRatio: 0.12,
    centerSkinFraction: 0.04,
    mouthClosed: false,
    mouthOpen: true,
    mouthOpenRatio: 0.7,
  };
}

function openInstrumentalFrame(tSec) {
  return {
    tSec,
    width: 720,
    height: 1280,
    faceHeightRatio: 0.4,
    centerSkinFraction: 0.25,
    mouthClosed: false,
    mouthOpen: true,
    mouthOpenRatio: 0.8,
  };
}


function openCloseFrame(tSec, extras = {}) {
  return closeFrame(tSec, {
    mouthClosed: false,
    mouthOpen: true,
    mouthOpenRatio: 0.7,
    ...extras,
  });
}

function okFinalize(overrides = {}) {
  return planLipsyncFinalize({
    videoPath: '/tmp/nightly-trial.mp4',
    audioPath: '/tmp/camilla-vocal-10s.wav',
    startSec: 176,
    endSec: 186,
    sourceAudioDuration: 10,
    videoDuration: 10,
    ...overrides,
  });
}

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: 'utf8',
    cwd: repoRoot,
    env: { ...process.env },
  });
}

// --- finalize failure is unchanged and does not require QC ---
{
  const finalize = planLipsyncFinalize({ audioPath: '/tmp/song.wav' });
  const plan = planLipsyncFinalizeQc({ finalize });
  assert.equal(finalize.ok, false);
  assert.equal(plan.ok, false);
  assert.equal(plan.qc, null);
  assert.equal(plan.mux, null);
  assert.equal(plan.reason, finalize.reason);
  assert.match(plan.reason, /视频|成片/);
}

// --- vocal close-up frames + passing finalize => overall pass ---
{
  const finalize = okFinalize();
  const frames = [openCloseFrame(0), openCloseFrame(1), openCloseFrame(2), openCloseFrame(3)];
  const plan = planLipsyncFinalizeQc({ finalize, frames, purpose: 'vocal' });
  assert.equal(finalize.ok, true);
  assert.equal(plan.ok, true);
  assert.ok(plan.qc);
  assert.equal(plan.qc.ok, true);
  assert.equal(plan.qc.purpose, 'vocal');
  assert.ok(plan.mux);
  assert.equal(plan.mux.audioSource, 'original');
  assert.match(plan.reason, /封装|原曲/);
  assert.match(plan.reason, /QC|近脸|通过/);
  const notice = formatLipsyncFinalizeQcNotice(plan);
  assert.match(notice, /封装/);
  assert.match(notice, /通过/);
}

// --- low close-up coverage with gate => fail but mux kept ---
{
  const finalize = okFinalize();
  const frames = [midShotFrame(0), midShotFrame(1), midShotFrame(2), midShotFrame(3)];
  const plan = planLipsyncFinalizeQc({ finalize, frames, purpose: 'vocal' });
  assert.equal(plan.ok, false);
  assert.equal(plan.qc?.ok, false);
  assert.equal(plan.qc?.code, 'LOW_CLOSEUP_COVERAGE');
  assert.ok(plan.mux);
  assert.equal(plan.mux.outPath, finalize.mux.outPath);
  assert.equal(plan.reason, plan.qc.reason);
  assert.match(formatLipsyncFinalizeQcNotice(plan), /近脸|未通过|不合格/);
}

// --- gate false keeps overall ok when QC fails ---
{
  const finalize = okFinalize();
  const frames = [midShotFrame(0), midShotFrame(1), midShotFrame(2), midShotFrame(3)];
  const plan = planLipsyncFinalizeQc({ finalize, frames, purpose: 'vocal', gate: false });
  assert.equal(plan.ok, true);
  assert.equal(plan.qc?.ok, false);
  assert.ok(plan.mux);
  assert.match(plan.reason, /QC|未通过|近脸/);
}

// --- missing frames/qc + gate true => MISSING_QC, mux kept ---
{
  const finalize = okFinalize();
  const plan = planLipsyncFinalizeQc({ finalize, gate: true });
  assert.equal(plan.ok, false);
  assert.equal(plan.qc, null);
  assert.equal(plan.code, 'MISSING_QC');
  assert.ok(plan.mux);
  assert.match(plan.reason, /抽帧|QC|报告/);
}

// --- missing frames/qc + gate false => skipped ---
{
  const finalize = okFinalize();
  const plan = planLipsyncFinalizeQc({ finalize, gate: false });
  assert.equal(plan.ok, true);
  assert.equal(plan.qc, null);
  assert.equal(plan.qcCheck, 'skipped');
  assert.ok(plan.mux);
}

// --- instrumental open mouth + gate => fail, mux kept ---
{
  const finalize = okFinalize();
  const frames = [
    openInstrumentalFrame(0),
    openInstrumentalFrame(1),
    openInstrumentalFrame(2),
    openInstrumentalFrame(3),
  ];
  const plan = planLipsyncFinalizeQc({ finalize, frames, purpose: 'instrumental' });
  assert.equal(plan.ok, false);
  assert.equal(plan.qc?.code, 'OPEN_MOUTH_ON_INSTRUMENTAL');
  assert.ok(plan.mux);
}


// --- vocal closed mouths + gate => fail, mux kept ---
{
  const finalize = okFinalize();
  const frames = [closeFrame(0), closeFrame(1), closeFrame(2), closeFrame(3)];
  const plan = planLipsyncFinalizeQc({ finalize, frames, purpose: 'vocal' });
  assert.equal(plan.ok, false);
  assert.equal(plan.qc?.ok, false);
  assert.equal(plan.qc?.code, 'CLOSED_MOUTH_ON_VOCAL');
  assert.ok(plan.mux);
  assert.equal(plan.mux.outPath, finalize.mux.outPath);
}

// --- precomputed qc report is attached as-is ---
{
  const finalize = okFinalize();
  const qc = {
    ok: true,
    reason: '近脸覆盖通过',
    purpose: 'vocal',
    frameCount: 4,
    closeUpCount: 4,
    closeUpRatio: 1,
    minCloseUpRatio: 0.6,
    minFrames: 3,
    closedMouthCount: 0,
    mouthKnownCount: 4,
    closedMouthRatio: 0,
    minClosedMouthRatio: 0.8,
    frames: [],
  };
  const plan = planLipsyncFinalizeQc({ finalize, qc });
  assert.equal(plan.ok, true);
  assert.equal(plan.qc, qc);
}

// --- library must stay browser-safe ---
{
  const src = readFileSync(path.join(repoRoot, 'lib/mv-lipsync-finalize-qc.mjs'), 'utf8');
  assert.doesNotMatch(src, /from ['"]node:/);
  assert.doesNotMatch(src, /require\(['"]node:/);
}

// --- compose field: only official single-segment original-audio exports ---
{
  assert.deepEqual(
    buildLipsyncQcComposeField({
      segmentCount: 1,
      audioMode: 'source',
      coverage: 'singing-closeup',
    }),
    { purpose: 'vocal' },
  );
  assert.deepEqual(
    buildLipsyncQcComposeField({
      segmentCount: 1,
      audioMode: 'source',
      coverage: 'instrumental-wide',
    }),
    { purpose: 'instrumental' },
  );
  assert.equal(
    buildLipsyncQcComposeField({
      segmentCount: 1,
      coverage: 'singing-closeup',
    })?.purpose,
    'vocal',
  );
  assert.equal(
    buildLipsyncQcComposeField({
      segmentCount: 2,
      audioMode: 'source',
      coverage: 'singing-closeup',
    }),
    null,
  );
  assert.equal(
    buildLipsyncQcComposeField({
      segmentCount: 1,
      audioMode: 'video',
      coverage: 'singing-closeup',
    }),
    null,
  );
  assert.equal(
    buildLipsyncQcComposeField({
      segmentCount: 1,
      audioMode: 'both',
      coverage: 'singing-closeup',
    }),
    null,
  );
}

// --- CLI help mentions --qc ---
{
  const help = runCli([]);
  assert.match(help.stdout + help.stderr, /mv-lipsync-finalize/);
  assert.match(help.stdout + help.stderr, /--qc/);
}

// --- CLI dry-run --qc with close-up frames exits 0 and includes qc ---
{
  const tmp = mkdtempSync(path.join(tmpdir(), 'mv-lipsync-finalize-qc-'));
  const framesPath = path.join(tmp, 'frames.json');
  writeFileSync(
    framesPath,
    JSON.stringify({
      frames: [openCloseFrame(0), openCloseFrame(1), openCloseFrame(2), openCloseFrame(3)],
    }),
  );
  const result = runCli([
    'mv-lipsync-finalize',
    '--video', 'trial.mp4',
    '--audio', 'vocal.wav',
    '--start', '0',
    '--end', '10',
    '--source-duration', '10',
    '--video-duration', '10',
    '--qc',
    '--frames-json', framesPath,
    '--purpose', 'vocal',
    '--dry-run',
    '--json',
  ]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.ok, true);
  assert.equal(plan.qc?.ok, true);
  assert.equal(plan.mux?.audioSource, 'original');
}

// --- CLI dry-run --qc with mid-shots exits 1 but keeps mux ---
{
  const tmp = mkdtempSync(path.join(tmpdir(), 'mv-lipsync-finalize-qc-'));
  const framesPath = path.join(tmp, 'frames.json');
  writeFileSync(
    framesPath,
    JSON.stringify({
      frames: [midShotFrame(0), midShotFrame(1), midShotFrame(2), midShotFrame(3)],
    }),
  );
  const result = runCli([
    'mv-lipsync-finalize',
    '--video', 'trial.mp4',
    '--audio', 'vocal.wav',
    '--start', '0',
    '--end', '10',
    '--source-duration', '10',
    '--video-duration', '10',
    '--qc',
    '--frames-json', framesPath,
    '--dry-run',
    '--json',
  ]);
  assert.equal(result.status, 1, result.stderr || result.stdout);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.ok, false);
  assert.equal(plan.qc?.code, 'LOW_CLOSEUP_COVERAGE');
  assert.ok(plan.mux);
}

// --- existing dry-run without --qc stays unchanged ---
{
  const result = runCli([
    'mv-lipsync-finalize',
    '--video', 'trial.mp4',
    '--audio', 'vocal.wav',
    '--start', '0',
    '--end', '15',
    '--dry-run',
    '--json',
  ]);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const plan = JSON.parse(result.stdout);
  assert.equal(plan.ok, true);
  assert.equal(plan.qc, undefined);
}

console.log('test-mv-lipsync-finalize-qc: ok');
