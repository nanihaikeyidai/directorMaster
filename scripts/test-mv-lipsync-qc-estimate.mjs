import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX } from '../lib/mv-lipsync-qc.mjs';
import {
  MOUTH_FULL_OPEN_FACE_RATIO,
  estimateMouthFromRgba,
  planLipsyncQcFromRgbaFrames,
  parsePpmSequence,
  isSkinTone,
} from '../lib/mv-lipsync-qc-estimate.mjs';
import { extractVideoRgbaFrames } from '../lib/mv-lipsync-qc-extract.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(repoRoot, 'cli/director-master.mjs');

const SKY = [80, 160, 220];
const SKIN = [220, 170, 140];
const MOUTH = [12, 10, 10];

function runCli(args) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
}

function makeImage(width, height, fill = SKY) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = fill[0];
    data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2];
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
}

function fillRect(img, x, y, w, h, rgb) {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(img.width, x + w);
  const y1 = Math.min(img.height, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * img.width + xx) * 4;
      img.data[i] = rgb[0];
      img.data[i + 1] = rgb[1];
      img.data[i + 2] = rgb[2];
      img.data[i + 3] = 255;
    }
  }
}

function portrait(mouthHeight) {
  const img = makeImage(160, 200, SKY);
  const faceX = 40;
  const faceY = 30;
  const faceW = 80;
  const faceH = 140;
  fillRect(img, faceX, faceY, faceW, faceH, SKIN);
  if (mouthHeight > 0) {
    const mw = 28;
    const mx = faceX + Math.round((faceW - mw) / 2);
    const my = faceY + Math.round(faceH * 0.70);
    fillRect(img, mx, my, mw, mouthHeight, MOUTH);
  }
  return { ...img, faceHeight: 140, imageHeight: 200 };
}

function encodePpm(frame) {
  const header = Buffer.from('P6\n' + frame.width + ' ' + frame.height + '\n255\n');
  const rgb = Buffer.alloc(frame.width * frame.height * 3);
  for (let i = 0; i < frame.width * frame.height; i++) {
    rgb[i * 3] = frame.data[i * 4];
    rgb[i * 3 + 1] = frame.data[i * 4 + 1];
    rgb[i * 3 + 2] = frame.data[i * 4 + 2];
  }
  return Buffer.concat([header, rgb]);
}

assert.equal(MOUTH_FULL_OPEN_FACE_RATIO, 0.2);
assert.equal(isSkinTone(220, 170, 140), true);
assert.equal(isSkinTone(136, 94, 74), true);
assert.equal(isSkinTone(207, 186, 173), false);

assert.equal(DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX, 0.25);

// --- estimate: closed slit vs open cavity ---
{
  const closed = estimateMouthFromRgba(portrait(3));
  assert.equal(closed.known, true, closed.reason);
  assert.ok(closed.mouthOpenRatio <= DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX, 'closed ratio=' + closed.mouthOpenRatio);
  assert.equal(closed.mouthClosed, true);
  assert.equal(closed.mouthOpen, false);
  assert.ok(Math.abs(closed.faceHeightRatio - 140 / 200) < 0.08, 'faceHeightRatio=' + closed.faceHeightRatio);

  const opened = estimateMouthFromRgba(portrait(28));
  assert.equal(opened.known, true, opened.reason);
  assert.ok(opened.mouthOpenRatio > DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX, 'open ratio=' + opened.mouthOpenRatio);
  assert.equal(opened.mouthClosed, false);
  assert.equal(opened.mouthOpen, true);
  assert.ok(opened.mouthOpenRatio >= 0.9, 'full open should be near 1, got ' + opened.mouthOpenRatio);
}

// --- estimate: solid skin face is closed; no face / bad pixels are unknown ---
{
  const solid = estimateMouthFromRgba(portrait(0));
  assert.equal(solid.known, true, solid.reason);
  assert.equal(solid.mouthOpenRatio, 0);
  assert.equal(solid.mouthClosed, true);

  const sky = estimateMouthFromRgba(makeImage(80, 80, SKY));
  assert.equal(sky.known, false);
  assert.equal(sky.mouthOpenRatio, null);
  assert.match(sky.reason, /脸|人脸|未找到/);

  const bad = estimateMouthFromRgba({ width: 10, height: 10, data: new Uint8ClampedArray(12) });
  assert.equal(bad.known, false);
  assert.match(bad.reason, /像素|宽高|无效/);

  const named = estimateMouthFromRgba({
    ...portrait(28),
    path: '/out/closed-mouth-frame.png',
  });
  assert.equal(named.known, true);
  assert.equal(named.mouthOpen, true);
}

// --- planLipsyncQcFromRgbaFrames: instrumental open fails; vocal open close-up passes ---
{
  const closedFrames = [0, 1, 2, 3, 4].map((tSec) => ({ ...portrait(3), tSec }));
  const closedPlan = planLipsyncQcFromRgbaFrames({ frames: closedFrames, purpose: 'instrumental' });
  assert.equal(closedPlan.ok, true, closedPlan.reason);
  assert.equal(closedPlan.mouthCheck, 'checked');
  assert.ok(closedPlan.closedMouthRatio >= 0.8);

  const mixedFrames = [
    { ...portrait(3), tSec: 0 },
    { ...portrait(3), tSec: 1 },
    { ...portrait(28), tSec: 2 },
    { ...portrait(28), tSec: 3 },
    { ...portrait(28), tSec: 4 },
  ];
  const openPlan = planLipsyncQcFromRgbaFrames({ frames: mixedFrames, purpose: 'instrumental' });
  assert.equal(openPlan.ok, false);
  assert.equal(openPlan.code, 'OPEN_MOUTH_ON_INSTRUMENTAL');

  const vocalPlan = planLipsyncQcFromRgbaFrames({
    frames: [0, 1, 2, 3].map((tSec) => ({ ...portrait(28), tSec })),
    purpose: 'vocal',
  });
  assert.equal(vocalPlan.ok, true, vocalPlan.reason);
  assert.ok(vocalPlan.closeUpRatio >= 0.6);
}

// --- parsePpmSequence roundtrip ---
{
  const a = portrait(3);
  const b = portrait(28);
  const frames = parsePpmSequence(Buffer.concat([encodePpm(a), encodePpm(b)]));
  assert.equal(frames.length, 2);
  assert.equal(frames[0].width, 160);
  assert.equal(frames[0].height, 200);
  assert.equal(frames[1].width, 160);
  assert.deepEqual([...frames[0].data.slice(0, 4)], [SKY[0], SKY[1], SKY[2], 255]);
  const parsedOpen = estimateMouthFromRgba(frames[1]);
  assert.equal(parsedOpen.mouthOpen, true);
}

// --- estimate library stays browser-safe ---
{
  const src = readFileSync(path.join(repoRoot, 'lib/mv-lipsync-qc-estimate.mjs'), 'utf8');
  assert.equal(/from\s+['"]node:/.test(src), false);
  assert.equal(/require\(['"]node:/.test(src), false);
}

// --- extract + CLI --video on a synthetic clip ---
{
  const tmp = mkdtempSync(path.join(tmpdir(), 'mv-lipsync-qc-estimate-'));
  try {
    const closedPath = path.join(tmp, 'closed.ppm');
    const openPath = path.join(tmp, 'open.ppm');
    writeFileSync(closedPath, encodePpm(portrait(3)));
    writeFileSync(openPath, encodePpm(portrait(28)));
    const videoPath = path.join(tmp, 'clip.mp4');
    const listPath = path.join(tmp, 'list.txt');
    writeFileSync(
      listPath,
      "file '" + closedPath.replace(/'/g, "'\\''") + "'\nduration 4\nfile '" + openPath.replace(/'/g, "'\\''") + "'\nduration 4\n",
    );
    const made = spawnSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'concat', '-safe', '0', '-i', listPath,
      '-r', '1', '-pix_fmt', 'yuv420p', videoPath,
    ], { encoding: 'utf8' });
    assert.equal(made.status, 0, 'ffmpeg make clip: ' + made.stderr);

    const extracted = extractVideoRgbaFrames(videoPath, { fps: 1, maxWidth: 160 });
    assert.ok(extracted.length >= 3, 'extracted=' + extracted.length);
    const estimates = extracted.map((frame) => estimateMouthFromRgba(frame));
    assert.ok(estimates.every((row) => row.known), estimates.map((row) => row.reason).join(' | '));
    assert.ok(estimates.some((row) => row.mouthClosed), 'expected at least one closed frame');
    assert.ok(estimates.some((row) => row.mouthOpen), 'expected at least one open frame');

    const cli = runCli([
      'mv-lipsync-qc',
      '--video', videoPath,
      '--fps', '1',
      '--purpose', 'instrumental',
      '--json',
    ]);
    assert.equal(cli.status, 1, 'CLI should fail open instrumental, stderr=' + cli.stderr + ' stdout=' + cli.stdout);
    const plan = JSON.parse(cli.stdout);
    assert.equal(plan.ok, false);
    assert.equal(plan.code, 'OPEN_MOUTH_ON_INSTRUMENTAL');
    assert.ok(plan.mouthKnownCount >= 3);

    const missing = runCli(['mv-lipsync-qc', '--json']);
    assert.notEqual(missing.status, 0);
    assert.match(String(missing.stderr || missing.stdout), /frames-json|video/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}


// --- body-length skin blob should use the head, not the whole body ---
{
  const img = makeImage(160, 200, SKY);
  fillRect(img, 50, 90, 60, 95, SKIN); // torso/legs
  fillRect(img, 75, 70, 10, 25, SKIN); // neck
  fillRect(img, 65, 35, 30, 40, SKIN); // head
  fillRect(img, 74, 58, 12, 3, MOUTH); // closed slit on the face
  const closed = estimateMouthFromRgba(img);
  assert.equal(closed.known, true, closed.reason);
  assert.equal(closed.mouthClosed, true, 'ratio=' + closed.mouthOpenRatio);
  assert.ok(closed.faceHeightRatio < 0.4, 'should measure the head, not the body, faceHeightRatio=' + closed.faceHeightRatio);

  const openImg = makeImage(160, 200, SKY);
  fillRect(openImg, 50, 90, 60, 95, SKIN);
  fillRect(openImg, 75, 70, 10, 25, SKIN);
  fillRect(openImg, 65, 35, 30, 40, SKIN);
  fillRect(openImg, 74, 54, 12, 16, MOUTH);
  const opened = estimateMouthFromRgba(openImg);
  assert.equal(opened.known, true, opened.reason);
  assert.equal(opened.mouthOpen, true, 'ratio=' + opened.mouthOpenRatio);
  assert.ok(opened.faceHeightRatio < 0.4, 'open body-shot head ratio=' + opened.faceHeightRatio);
}

// --- torso/guitar close-up with a sound hole and no head is unknown, not an open mouth ---
{
  const img = makeImage(160, 200, SKY);
  fillRect(img, 10, 30, 140, 160, SKIN);
  fillRect(img, 40, 80, 50, 50, MOUTH); // large dark cavity like a guitar hole
  const estimated = estimateMouthFromRgba(img);
  assert.equal(estimated.known, false, 'guitar hole should not count as a mouth, got ratio=' + estimated.mouthOpenRatio + ' reason=' + estimated.reason);
  assert.equal(estimated.mouthOpenRatio, null);
}


// --- beach sand should not swallow the face ---
{
  const SAND = [207, 186, 173];
  const img = makeImage(160, 200, SAND);
  fillRect(img, 65, 35, 30, 40, SKIN);
  fillRect(img, 74, 58, 12, 3, MOUTH);
  const estimated = estimateMouthFromRgba(img);
  assert.equal(estimated.known, true, estimated.reason);
  assert.equal(estimated.mouthClosed, true, 'ratio=' + estimated.mouthOpenRatio);
  assert.ok(estimated.faceHeightRatio < 0.4, 'faceHeightRatio=' + estimated.faceHeightRatio);
}


// --- 2026-12-11 close-up fallback: face skin connected to chest/shoulders is known ---
const EYE = [25, 18, 16];
const PINK_MOUTH = [225, 120, 130];
const TEETH = [240, 236, 230];

function closeupConnectedToChest(mouthRgb, mouthHeight) {
  const img = makeImage(480, 276, SKY);
  fillRect(img, 110, 10, 260, 266, SKIN); // face continues down into chest
  fillRect(img, 40, 210, 400, 66, SKIN); // shoulders
  fillRect(img, 175, 60, 40, 12, EYE);
  fillRect(img, 265, 60, 40, 12, EYE);
  if (mouthHeight > 0) {
    fillRect(img, 205, 150, 70, mouthHeight, mouthRgb);
    // bright teeth strip inside the upper part of the opening
    if (mouthRgb === PINK_MOUTH && mouthHeight >= 8) fillRect(img, 215, 152, 50, 4, TEETH);
  }
  return img;
}

{
  const closed = estimateMouthFromRgba(closeupConnectedToChest(PINK_MOUTH, 0));
  assert.equal(closed.known, true, 'close-up connected to chest should be known: ' + closed.reason);
  assert.equal(closed.mouthClosed, true, 'close-up without mouth opening should be closed, ratio=' + closed.mouthOpenRatio);
  assert.equal(closed.signals.faceSource, 'closeup-eye-pair');

  const pink = estimateMouthFromRgba(closeupConnectedToChest(PINK_MOUTH, 18));
  assert.equal(pink.known, true, pink.reason);
  assert.ok(pink.mouthOpenRatio > DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX, 'bright pink/teeth open mouth ratio=' + pink.mouthOpenRatio);
  assert.equal(pink.mouthOpen, true);
}

// --- 2026-12-11 close-up fallback: medium shot, larger lower skin blob + smaller upper face -> picks the face ---
{
  const img = makeImage(480, 276, SKY);
  fillRect(img, 215, 30, 60, 80, SKIN); // upper small face
  fillRect(img, 228, 44, 12, 4, EYE);
  fillRect(img, 252, 44, 12, 4, EYE);
  fillRect(img, 236, 70, 20, 6, PINK_MOUTH); // open mouth, bright pink interior
  fillRect(img, 20, 150, 220, 126, SKIN); // lower, larger arm / guitar skin blob
  const estimated = estimateMouthFromRgba(img);
  assert.equal(estimated.known, true, 'medium shot should be known: ' + estimated.reason);
  assert.ok(estimated.faceBox, 'faceBox missing');
  assert.ok(estimated.faceBox.y <= 40, 'faceBox should start at the upper face, y=' + estimated.faceBox.y);
  assert.ok(
    estimated.faceBox.y + estimated.faceBox.height <= 150,
    'faceBox should not extend into the lower skin blob, bottom=' + (estimated.faceBox.y + estimated.faceBox.height),
  );
  assert.ok(estimated.faceBox.x >= 200 && estimated.faceBox.x <= 230, 'faceBox x=' + estimated.faceBox.x);
  assert.equal(estimated.mouthOpen, true, 'medium open mouth ratio=' + estimated.mouthOpenRatio);
}

// --- 2026-12-12 close-up fallback calibration: slightly open / laterally shifted mouths ---
const LIP = [150, 70, 70];

function closeupMouth({ mouthX = 205, interiorH = 0, lipLineH = 0 } = {}) {
  const img = makeImage(480, 276, SKY);
  fillRect(img, 110, 10, 260, 266, SKIN); // face continues down into chest
  fillRect(img, 40, 210, 400, 66, SKIN); // shoulders
  fillRect(img, 175, 60, 40, 12, EYE);
  fillRect(img, 265, 60, 40, 12, EYE);
  if (lipLineH > 0) fillRect(img, mouthX, 150, 70, lipLineH, LIP);
  if (interiorH > 0) {
    fillRect(img, mouthX, 146, 70, 4, LIP); // upper lip
    fillRect(img, mouthX, 150, 70, interiorH, TEETH); // visible upper teeth = slightly open
    fillRect(img, mouthX, 150 + interiorH, 70, 5, LIP); // lower lip
  }
  return img;
}

{
  const slight = estimateMouthFromRgba(closeupMouth({ interiorH: 3 }));
  assert.equal(slight.known, true, slight.reason);
  assert.equal(slight.signals.faceSource, 'closeup-eye-pair');
  assert.equal(slight.mouthOpen, true, 'close-up slightly open mouth (thin teeth band across the lips) should be open, ratio=' + slight.mouthOpenRatio);
  assert.ok(slight.mouthOpenRatio > DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX, 'slightly open ratio should exceed 0.25, got ' + slight.mouthOpenRatio);

  const shut = estimateMouthFromRgba(closeupMouth({}));
  assert.equal(shut.known, true, shut.reason);
  assert.equal(shut.mouthClosed, true, 'close-up closed mouth should stay closed, ratio=' + shut.mouthOpenRatio);

  const lipLine = estimateMouthFromRgba(closeupMouth({ lipLineH: 3 }));
  assert.equal(lipLine.known, true, lipLine.reason);
  assert.equal(lipLine.mouthClosed, true, 'close-up closed lips with a lip line should stay closed, ratio=' + lipLine.mouthOpenRatio);

  const shifted = estimateMouthFromRgba(closeupMouth({ mouthX: 140, interiorH: 10 }));
  assert.equal(shifted.known, true, shifted.reason);
  assert.equal(shifted.mouthOpen, true, 'open mouth shifted sideways out of the centered mouth window should be open, ratio=' + shifted.mouthOpenRatio);
}

console.log('ok');
