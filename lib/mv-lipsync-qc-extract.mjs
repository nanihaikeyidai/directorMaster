/**
 * Node-only helper: extract RGBA frames from a video with ffmpeg.
 * Do not import this module from browser-safe libraries.
 */

import { execFileSync } from 'node:child_process';
import { parsePpmSequence } from './mv-lipsync-qc-estimate.mjs';

function runExec(execFile, cmd, args, opts) {
  const result = execFile(cmd, args, opts);
  if (result == null) return result;
  if (typeof result === 'string' || result instanceof Uint8Array) return result;
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(result)) return result;
  if (typeof result === 'object' && result.stdout != null) return result.stdout;
  return result;
}

/**
 * @param {string} videoPath
 * @param {{
 *   fps?: number,
 *   ss?: number,
 *   duration?: number,
 *   maxWidth?: number,
 *   execFile?: Function,
 *   ffmpeg?: string,
 *   ffprobe?: string,
 * }} [options]
 */
export function extractVideoRgbaFrames(videoPath, options = {}) {
  if (!videoPath) throw new Error('extractVideoRgbaFrames 需要视频路径。');
  const execFile = options.execFile || ((cmd, args, opts) => execFileSync(cmd, args, opts));
  const ffmpeg = options.ffmpeg || 'ffmpeg';
  const ffprobe = options.ffprobe || 'ffprobe';
  const fps = Number(options.fps) > 0 ? Number(options.fps) : 1;
  const maxWidth = Number(options.maxWidth) > 0 ? Math.floor(Number(options.maxWidth)) : 480;
  const ss = options.ss == null || options.ss === '' ? null : Number(options.ss);
  const duration = options.duration == null || options.duration === '' ? null : Number(options.duration);

  const probeOut = runExec(execFile, ffprobe, [
    '-v', 'error',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height',
    '-of', 'json',
    videoPath,
  ], { encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  const probeText = typeof probeOut === 'string' ? probeOut : new TextDecoder().decode(probeOut || new Uint8Array());
  let probe;
  try {
    probe = JSON.parse(probeText);
  } catch {
    throw new Error('ffprobe 无法读取视频尺寸。');
  }
  const stream = probe && Array.isArray(probe.streams) ? probe.streams[0] : null;
  if (!stream || !(Number(stream.width) > 0 && Number(stream.height) > 0)) {
    throw new Error('视频没有可用的画面流。');
  }

  const filters = ['fps=' + fps, "scale='min(" + maxWidth + ",iw)':-2"];
  const args = ['-hide_banner', '-loglevel', 'error'];
  if (ss != null && Number.isFinite(ss)) args.push('-ss', String(ss));
  args.push('-i', videoPath);
  if (duration != null && Number.isFinite(duration)) args.push('-t', String(duration));
  args.push('-vf', filters.join(','), '-an', '-c:v', 'ppm', '-f', 'image2pipe', 'pipe:1');

  const ppmOut = runExec(execFile, ffmpeg, args, {
    encoding: 'buffer',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  const frames = parsePpmSequence(ppmOut || new Uint8Array());
  const offset = ss != null && Number.isFinite(ss) ? ss : 0;
  return frames.map((frame, index) => ({
    ...frame,
    tSec: offset + index / fps,
  }));
}
