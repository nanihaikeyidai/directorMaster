export const MOUTH_FULL_OPEN_FACE_RATIO: number;
export const MIN_FACE_HEIGHT_PX: number;
export const CLOSEUP_HEAD_HEIGHT_PER_WIDTH: number;

export type MouthEstimateInput = {
  width?: number;
  height?: number;
  data?: ArrayBuffer | ArrayBufferView | number[];
  path?: string;
  tSec?: number;
};

export type MouthEstimate = {
  known: boolean;
  mouthOpenRatio: number | null;
  mouthClosed: boolean;
  mouthOpen: boolean;
  faceHeightRatio: number | null;
  faceBox: { x: number; y: number; width: number; height: number } | null;
  reason: string;
  signals: Record<string, unknown>;
};

export type RgbaFrame = {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
  tSec?: number;
  path?: string;
};

export function isSkinTone(r: number, g: number, b: number): boolean;

export function estimateMouthFromRgba(frame?: MouthEstimateInput): MouthEstimate;

export function planLipsyncQcFromRgbaFrames(input?: {
  frames?: MouthEstimateInput[];
  purpose?: string;
  minCloseUpRatio?: number;
  minFrames?: number;
  minClosedMouthRatio?: number;
  requireMouthMetrics?: boolean;
}): import('./mv-lipsync-qc').LipsyncQcPlan;

export function parsePpmSequence(input: ArrayBuffer | ArrayBufferView | number[]): RgbaFrame[];
