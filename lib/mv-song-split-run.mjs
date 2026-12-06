/**
 * Runner layer for mv-song-split: ffmpeg -> 16k mono wav -> Confucius4-R2T2
 * worker -> energy hops -> planSongSplits. All external process invocation
 * lives here so the planning library stays pure and unit-testable.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { probeEnergyHops } from './mv-lipsync-prep.mjs';
import { planSongSplits } from './mv-song-split.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_NODE_ROOT = String.raw`F:\Work-Fisher纯净包2026.8.7\ComfyUI\custom_nodes\comfyui-confucius-r2t2-t8`;

function resolveWorkerPython(nodeRoot) {
  const candidate = path.join(nodeRoot, '.runtime', 'worker', 'Scripts', 'python.exe');
  if (!existsSync(candidate)) {
    throw new Error(`Confucius worker Python 不存在：${candidate}\n请确认节点已安装，或用 CONFUCIUS_NODE_ROOT 指定节点目录。`);
  }
  return candidate;
}

/**
 * @param {object} input
 * @param {string} input.audio          源音频（mp3/wav/...）
 * @param {string} input.out            输出目录
 * @param {string} [input.language]     R2T2 语言提示，默认 Chinese
 * @param {number} [input.segmentSeconds] R2T2 分段粒度，默认 5
 * @param {number} [input.maxDurationSec] 每段最大秒数，默认 14
 * @param {number} [input.minDurationSec]
 * @param {number} [input.minGapSec]
 * @param {string} [input.nodeRoot]
 * @param {string} [input.transcriptIn] 复用已有 transcript JSON（跳过模型转写）
 */
export function runSongSplit(input = {}) {
  if (!input.audio || !existsSync(path.resolve(input.audio))) {
    throw new Error(`音频不存在：${input.audio}`);
  }
  const outDir = path.resolve(input.out || path.join(REPO_ROOT, 'workspace', 'song-split'));
  const nodeRoot = input.nodeRoot || process.env.CONFUCIUS_NODE_ROOT || DEFAULT_NODE_ROOT;
  const workerPython = resolveWorkerPython(nodeRoot);
  const script = path.join(REPO_ROOT, 'scripts', 'confucius_transcribe.py');
  const tmp = mkdtempSync(path.join(tmpdir(), 'mv-song-split-'));
  const wavPath = path.join(tmp, 'audio_16k_mono.wav');
  try {
    execFileSync('ffmpeg', [
      '-y', '-v', 'error', '-i', path.resolve(input.audio),
      '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wavPath,
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    if (!existsSync(wavPath)) throw new Error('ffmpeg 未能生成 16k mono wav');

    let transcript;
    if (input.transcriptIn && existsSync(path.resolve(input.transcriptIn))) {
      transcript = JSON.parse(readFileSync(path.resolve(input.transcriptIn), 'utf8'));
    } else {
      const transcriptPath = path.join(outDir, 'transcript_r2t2.json');
      execFileSync(workerPython, [
        script, wavPath, transcriptPath,
        input.language || 'Chinese',
        String(Number.isFinite(input.segmentSeconds) ? input.segmentSeconds : 5),
      ], {
        stdio: 'inherit',
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', CONFUCIUS_NODE_ROOT: nodeRoot },
      });
      transcript = JSON.parse(readFileSync(transcriptPath, 'utf8'));
    }

    const hops = probeEnergyHops(path.resolve(input.audio), { hopSec: 0.25 });
    const plan = planSongSplits({
      transcript,
      hops,
      maxDurationSec: input.maxDurationSec,
      minDurationSec: input.minDurationSec,
      minGapSec: input.minGapSec,
    });

    const manifest = {
      ok: plan.ok,
      createdAt: new Date().toISOString(),
      sourceAudio: path.resolve(input.audio),
      language: input.language || 'Chinese',
      segmentSecondsBudget: Number.isFinite(input.segmentSeconds) ? input.segmentSeconds : 5,
      cuts: plan.cuts.map((c) => c.sec),
      cutsDetail: plan.cuts,
      segments: plan.segments,
      evidence: plan.evidence,
      warnings: plan.warnings,
      cutCsv: plan.cuts.map((c) => c.sec).join(','),
    };
    return {
      ...manifest,
      outputs: {
        manifest: path.join(outDir, 'song_split.json'),
        transcript: path.join(outDir, 'transcript_r2t2.json'),
        hops: path.join(outDir, 'hops.json'),
      },
      _artifacts: { manifest, transcript, hops, outDir },
    };
  } finally {
    try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

/** Persist the artifacts returned by runSongSplit (kept separate for testability). */
export function writeSongSplitArtifacts(result) {
  const { manifest, transcript, hops, outDir } = result._artifacts;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'song_split.json'), JSON.stringify(manifest, null, 2), 'utf8');
  writeFileSync(path.join(outDir, 'transcript_r2t2.json'), JSON.stringify(transcript, null, 2), 'utf8');
  writeFileSync(path.join(outDir, 'hops.json'), JSON.stringify(hops, null, 2), 'utf8');
  return result.outputs;
}
