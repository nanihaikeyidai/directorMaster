import { planLipsyncQc } from './mv-lipsync-qc.mjs';
import { planLipsyncQcFromRgbaFrames } from './mv-lipsync-qc-estimate.mjs';

function qcOptions(input = {}) {
  const opts = {};
  if (input.purpose) opts.purpose = input.purpose;
  if (input.minCloseUpRatio != null) opts.minCloseUpRatio = input.minCloseUpRatio;
  if (input.minFrames != null) opts.minFrames = input.minFrames;
  if (input.minClosedMouthRatio != null) opts.minClosedMouthRatio = input.minClosedMouthRatio;
  if (input.minOpenMouthRatio != null) opts.minOpenMouthRatio = input.minOpenMouthRatio;
  if (input.requireMouthMetrics != null) opts.requireMouthMetrics = input.requireMouthMetrics;
  return opts;
}

export function buildLipsyncQcComposeField(input = {}) {
  const segmentCount = Number(input.segmentCount);
  const audioMode = String(input.audioMode ?? 'source').trim() || 'source';
  if (segmentCount !== 1) return null;
  if (audioMode !== 'source') return null;
  const coverage = String(input.coverage || '').trim();
  return {
    purpose: coverage === 'instrumental-wide' ? 'instrumental' : 'vocal',
  };
}

export function formatLipsyncFinalizeQcNotice(plan = {}) {
  if (plan.code === 'MISSING_QC') {
    return plan.reason || '可以封装原曲，但缺少成片抽帧或 QC 报告。';
  }
  if (plan.qcCheck === 'skipped' && !plan.qc) {
    return plan.reason || '可以封装原曲，已跳过抽帧 QC。';
  }
  if (plan.ok && plan.qc?.ok) {
    return plan.reason || '可以封装原曲，抽帧 QC 通过。';
  }
  if (plan.qc && !plan.qc.ok) {
    const prefix = plan.ok ? '可以封装原曲，但抽帧 QC 未通过：' : '原曲封装计划可用，但抽帧 QC 未通过：';
    return prefix + (plan.qc.reason || plan.reason || '');
  }
  return plan.reason || '';
}

export function planLipsyncFinalizeQc(input = {}) {
  const finalize = input.finalize && typeof input.finalize === 'object' ? input.finalize : {};
  const gate = input.gate !== false;
  const mux = finalize.mux ?? null;
  const workflow = finalize.workflow;
  const compose = finalize.compose;

  if (!finalize.ok) {
    return {
      ok: false,
      reason: finalize.reason || '封装校验未通过。',
      workflow,
      compose,
      mux,
      qc: null,
      qcGate: gate,
    };
  }

  let qc = input.qc && typeof input.qc === 'object' ? input.qc : null;
  const opts = qcOptions(input);
  if (!qc && Array.isArray(input.rgbaFrames)) {
    qc = planLipsyncQcFromRgbaFrames({ ...opts, frames: input.rgbaFrames });
  } else if (!qc && Array.isArray(input.frames)) {
    qc = planLipsyncQc({ ...opts, frames: input.frames });
  }

  if (!qc) {
    if (!gate) {
      return {
        ok: true,
        reason: finalize.reason,
        workflow,
        compose,
        mux,
        qc: null,
        qcCheck: 'skipped',
        qcGate: gate,
      };
    }
    return {
      ok: false,
      reason: '可以封装原曲，但缺少成片抽帧或 QC 报告，无法完成口型验收。',
      workflow,
      compose,
      mux,
      qc: null,
      qcCheck: 'missing',
      qcGate: gate,
      code: 'MISSING_QC',
    };
  }

  if (qc.ok) {
    return {
      ok: true,
      reason: String(finalize.reason || '可以封装原曲。') + ' 抽帧 QC 通过。',
      workflow,
      compose,
      mux,
      qc,
      qcCheck: 'checked',
      qcGate: gate,
    };
  }

  if (!gate) {
    return {
      ok: true,
      reason: String(finalize.reason || '可以封装原曲。') + ' 但抽帧 QC 未通过：' + qc.reason,
      workflow,
      compose,
      mux,
      qc,
      qcCheck: 'checked',
      qcGate: gate,
    };
  }

  return {
    ok: false,
    reason: qc.reason,
    workflow,
    compose,
    mux,
    qc,
    qcCheck: 'checked',
    qcGate: gate,
    code: qc.code,
  };
}
