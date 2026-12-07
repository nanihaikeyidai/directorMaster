# 2026-12-08 MV 人声段开口 QC

## 背景

2026-12-02 起，伴奏/无人声成片在有足够嘴巴指标时，闭口占比不足会判 `OPEN_MOUTH_ON_INSTRUMENTAL`，用来拦住「没人声时嘴巴还在动」。人声段目前只查近脸覆盖：只要脸够大，即使整段几乎闭口，`planLipsyncQc` 仍会通过。这评不了「有人声演唱但对不上口型 / 嘴巴不怎么张开」这一类失败，也和 11/28 用户审片里「口型与原曲对不上」的诉求不对称。

本夜只补人声路径的开口门禁。不新开曲风，不改伴奏闭口规则，不改开口估计器或抽帧。

## 目标

人声段在近脸覆盖通过、且有足够嘴巴开合指标时，要求有指标帧里开口占比达到门槛；开口不足则判 `CLOSED_MOUTH_ON_VOCAL`。无指标时默认跳过开口检查，保持既有近脸-only 用例绿色。

## 行为

1. 新增字段（对人声与伴奏报告都带上，便于 CLI/JSON 对齐）：
   - `openMouthCount = mouthKnownCount - closedMouthCount`
   - `openMouthRatio`：`mouthKnownCount > 0` 时为 `openMouthCount / mouthKnownCount`，否则为 0。
   - `minOpenMouthRatio`：默认 `DEFAULT_LIPSYNC_QC_MIN_OPEN_MOUTH_RATIO = 0.2`（与伴奏默认闭口门槛 0.8 对称：人声至少两成有指标帧为开口，允许字间闭口）。输入需在 `[0, 1]`，否则回落到默认。

2. 人声判定顺序：
   - 抽帧不足：仍为 `MISSING_FRAMES`（先于近脸与开口）。
   - 近脸覆盖不足：仍为 `LOW_CLOSEUP_COVERAGE`，即使嘴巴是张开的也不改判。
   - 近脸通过后：
     - `mouthKnownCount === 0`：未开 `requireMouthMetrics` 时 `mouthCheck: 'skipped'` 并通过（与 11/28 近脸-only 兼容）；开启后为 `MISSING_MOUTH_METRICS`。
     - `0 < mouthKnownCount < minFrames`：未开 `requireMouthMetrics` 时跳过开口检查并通过（避免只有一两帧有指标就把人声窗判失败）；开启后为 `MISSING_MOUTH_METRICS`。
     - `mouthKnownCount >= minFrames` 且 `openMouthRatio < minOpenMouthRatio`：`ok: false`，`mouthCheck: 'checked'`，`code: 'CLOSED_MOUTH_ON_VOCAL'`。理由写 `openMouthCount/mouthKnownCount`，并说明无指标帧不计入分母。
     - 否则通过，`mouthCheck: 'checked'`，理由同时写近脸覆盖与开口占比。

3. 伴奏路径不使用 `minOpenMouthRatio` 作为失败条件，规则与 12/04 完全一致。

4. CLI：
   - `mv-lipsync-qc` / `mv-lipsync-finalize --qc` 增加 `--min-open-ratio`，并传到 `planLipsyncQc` / `planLipsyncFinalizeQc`。
   - 人声文本标题改为「口型试片近脸/开口 QC」；增加开口行，分母为 `mouthKnownCount`，跳过时写「未检查」。
   - 帮助文案同步 `--min-open-ratio`。

5. `planLipsyncFinalizeQc` 透传 `minOpenMouthRatio`。库 `lib/mv-lipsync-qc.mjs` 仍不引入 `node:`，不跑 ffmpeg。

## 非目标

- 不做人声开口与音轨能量的逐帧对齐（只查整窗开口占比）。
- 不改 `DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX`、伴奏闭口分母或近脸占比分母。
- 不在积分不足时自动提交云端试片。
- 不做 open PR 合并卫生（仍可用 compare 链接）。

## 验收

- 人声近脸通过 + 5 帧全部闭口：`CLOSED_MOUTH_ON_VOCAL`，`openMouthRatio === 0`。
- 人声近脸通过 + 1 开口 / 4 闭口：默认门槛 0.2 下通过，`openMouthRatio === 0.2`。
- 人声近脸失败时，即使全部开口仍为 `LOW_CLOSEUP_COVERAGE`。
- 无人声指标的既有近脸通过用例保持绿色，`mouthCheck` 为 `skipped`。
- `--require-mouth` 且无人声指标：人声为 `MISSING_MOUTH_METRICS`。
- 不足 `minFrames` 的部分指标、未开 `--require-mouth`：跳过开口并近脸通过。
- CLI JSON 对「近脸但整段闭口」返回 `CLOSED_MOUTH_ON_VOCAL`；文本含开口行。
- `npm test` 全绿。
