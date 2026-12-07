import type { FaceCloseUpAssessment } from './mv-face-closeup.d.ts';

export const DEFAULT_LIPSYNC_QC_MIN_CLOSEUP_RATIO: number;
export const DEFAULT_LIPSYNC_QC_MIN_FRAMES: number;
export const DEFAULT_LIPSYNC_QC_MIN_CLOSED_MOUTH_RATIO: number;
export const DEFAULT_LIPSYNC_QC_MIN_OPEN_MOUTH_RATIO: number;
export const DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX: number;

export type LipsyncQcFrameInput = {
  tSec?: number;
  path?: string;
  width?: number;
  height?: number;
  faceHeightRatio?: number;
  centerSkinFraction?: number;
  mouthClosed?: boolean | number | string;
  mouthOpen?: boolean | number | string;
  mouthOpenRatio?: number;
};

export type MouthClosedAssessment = {
  ok: boolean;
  closed: boolean;
  known: boolean;
  reason: string;
  signals: {
    mouthClosed?: boolean | null;
    mouthOpen?: boolean | null;
    mouthOpenRatio?: number | null;
  };
};

export type LipsyncQcFrameResult = FaceCloseUpAssessment & {
  index: number;
  tSec?: number;
  path?: string;
  mouth: MouthClosedAssessment;
};

export type LipsyncQcPlan = {
  ok: boolean;
  reason: string;
  purpose: 'vocal' | 'instrumental';
  frameCount: number;
  closeUpCount: number;
  closeUpRatio: number;
  minCloseUpRatio: number;
  minFrames: number;
  closedMouthCount: number;
  mouthKnownCount: number;
  /** closedMouthCount / mouthKnownCount; 0 when no mouth metrics are present. */
  closedMouthRatio: number;
  minClosedMouthRatio: number;
  openMouthCount: number;
  /** openMouthCount / mouthKnownCount; 0 when no mouth metrics are present. */
  openMouthRatio: number;
  minOpenMouthRatio: number;
  mouthCheck?: 'skipped' | 'checked';
  frames: LipsyncQcFrameResult[];
  code?: 'MISSING_FRAMES' | 'LOW_CLOSEUP_COVERAGE' | 'MISSING_MOUTH_METRICS' | 'OPEN_MOUTH_ON_INSTRUMENTAL' | 'CLOSED_MOUTH_ON_VOCAL';
};

export function assessOutputFrameCloseUp(frame?: LipsyncQcFrameInput): FaceCloseUpAssessment;

export function assessOutputFrameMouth(frame?: LipsyncQcFrameInput): MouthClosedAssessment;

export function planLipsyncQc(input?: {
  frames?: LipsyncQcFrameInput[];
  purpose?: string;
  minCloseUpRatio?: number;
  minFrames?: number;
  minClosedMouthRatio?: number;
  minOpenMouthRatio?: number;
  requireMouthMetrics?: boolean;
}): LipsyncQcPlan;
