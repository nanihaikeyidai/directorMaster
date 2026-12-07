import type { LipsyncFinalizePlan } from './mv-lipsync-finalize.d.ts';
import type { LipsyncQcPlan, LipsyncQcFrameInput } from './mv-lipsync-qc.d.ts';
import type { MouthEstimateInput } from './mv-lipsync-qc-estimate.d.ts';

export type LipsyncQcComposeField = {
  purpose: 'vocal' | 'instrumental';
};

export type LipsyncFinalizeQcPlan = LipsyncFinalizePlan & {
  qc: LipsyncQcPlan | null;
  qcGate: boolean;
  qcCheck?: 'checked' | 'skipped' | 'missing';
  code?: LipsyncQcPlan['code'] | 'MISSING_QC';
};

export function buildLipsyncQcComposeField(input?: {
  segmentCount?: number;
  audioMode?: string;
  coverage?: string;
}): LipsyncQcComposeField | null;

export function formatLipsyncFinalizeQcNotice(plan?: Partial<LipsyncFinalizeQcPlan> | Record<string, unknown>): string;

export function planLipsyncFinalizeQc(input?: {
  finalize?: LipsyncFinalizePlan;
  qc?: LipsyncQcPlan;
  frames?: LipsyncQcFrameInput[];
  rgbaFrames?: MouthEstimateInput[];
  purpose?: string;
  minCloseUpRatio?: number;
  minFrames?: number;
  minClosedMouthRatio?: number;
  minOpenMouthRatio?: number;
  requireMouthMetrics?: boolean;
  gate?: boolean;
}): LipsyncFinalizeQcPlan;
