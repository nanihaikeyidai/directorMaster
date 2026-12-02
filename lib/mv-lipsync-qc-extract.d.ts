export function extractVideoRgbaFrames(
  videoPath: string,
  options?: {
    fps?: number;
    ss?: number;
    duration?: number;
    maxWidth?: number;
    execFile?: (cmd: string, args: string[], opts?: unknown) => unknown;
    ffmpeg?: string;
    ffprobe?: string;
  },
): { width: number; height: number; data: Uint8ClampedArray; tSec: number }[];
