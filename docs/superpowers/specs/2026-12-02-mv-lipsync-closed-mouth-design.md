# 2026-12-02 MV 伴奏/无人声成片闭口 QC

## 背景

2026-11-28 的 `planLipsyncQc` 已能检查人声试片近脸覆盖；对 `purpose: 'instrumental'` 只放宽「不要求近脸」，只要帧数足够就通过。用户在 2026-11-28 否决梅林 SelfLift 三段成片的原因之一是：**没有人声时嘴巴还在动**。2026-11-29 已在切段与提示词里写入闭口、不对脸约束，2026-12-01 整首 18 段重跑也按人声/伴奏切开，但成片侧仍没有可重复的闭口检查，无法把「伴奏段还在做演唱口型」判为不合格。

本夜只补这一块。不新开曲风，不做自动抽帧或嘴巴开合视觉检测，不提交付费任务。

## 目标

在已有成片 QC 上，当目的是伴奏/无人声时，用调用方注入的嘴巴开合元数据判断是否有足够多的闭口帧。检查必须看明确的口型信号，**不能**因为文件名带 closed / 闭口 / instrumental 就放行。

人声试片（默认 `purpose: 'vocal'`）行为与 11/28 完全一致：仍只检查近脸覆盖，不因嘴巴张开而失败。

## 行为

1. `assessOutputFrameMouth(frame)`：评估单帧是否闭口。
   - 只依据 `mouthClosed`、`mouthOpen`、`mouthOpenRatio`。忽略路径里的闭口/开口提示。
   - `mouthClosed === true`（或 `1` / `'true'` / `'closed'` / `'闭口'`）视为闭口；`mouthClosed === false`（或 `0` / `'false'` / `'open'` / `'开口'`）视为开口。
   - `mouthOpen` 与上面相反：`true` / `1` / `'true'` / `'open'` / `'开口'` 为开口，`false` 等为闭口。
   - `mouthOpenRatio` 为 0–1 的开口程度：`<= DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX`（`0.25`）为闭口，大于该值为开口。
   - 冲突时从严：任一明确开口信号即判开口（例如 `mouthClosed: true` 且 `mouthOpen: true`，或闭口布尔与开口比例冲突）。
   - 没有任何可用信号则为未知：`ok: false`，`closed: false`，`known: false`。宽高或近脸字段不影响本函数。
   - 返回 `{ ok, closed, known, reason, signals }`。`ok` 仅在判定为闭口时为 true。

2. `planLipsyncQc` 增加嘴巴字段，默认 `minClosedMouthRatio = 0.8`，并接受可选覆盖。
   - 报告始终带 `closedMouthCount`、`mouthKnownCount`、`closedMouthRatio`（`closedMouthCount / frameCount`；无帧时为 0）、`minClosedMouthRatio`，以及每帧的 `mouth` 评估。未知帧不计为闭口。
   - **人声**：既有近脸规则不变。即使提供了嘴巴指标，也不因开口失败。
   - **伴奏/无人声**：
     - 仍不要求近脸覆盖。
     - `mouthKnownCount === 0`（完全未提供嘴巴指标）：保持 11/28 兼容，`ok: true`，`mouthCheck: 'skipped'`，reason 写明未检查闭口。
     - 提供了部分或全部嘴巴指标（`mouthKnownCount > 0`）但 `mouthKnownCount < minFrames`：`ok: false`，code `MISSING_MOUTH_METRICS`。
     - `mouthKnownCount >= minFrames` 且 `closedMouthRatio < minClosedMouthRatio`：`ok: false`，code `OPEN_MOUTH_ON_INSTRUMENTAL`（例如 5 帧里 3 帧开口演唱）。
     - 否则 `ok: true`，`mouthCheck: 'checked'`，reason 写明闭口占比通过。
   - 可选 `requireMouthMetrics: true`（CLI `--require-mouth`）：伴奏段在 `mouthKnownCount === 0` 时改为 `ok: false`，code `MISSING_MOUTH_METRICS`，不再跳过。人声目的忽略该开关。

3. 库约束不变：`lib/mv-lipsync-qc.mjs` 不引入 `node:`，不跑 ffmpeg。调用方注入帧元数据。

4. CLI `mv-lipsync-qc` 在现有 `--frames-json` / `--purpose` / `--min-ratio` / `--min-frames` / `--json` 上增加：
   - `--min-closed-ratio <0-1>` → `minClosedMouthRatio`
   - `--require-mouth` → `requireMouthMetrics: true`
   - 文本输出在伴奏段补充闭口占比；JSON 输出完整报告。不通过时仍 `exitCode = 1`。

## 非目标

- 不在本夜做自动抽帧、唇部分割或开口程度视觉估计。
- 不把闭口 QC 硬接到 `mv-lipsync-finalize` 或 MV 页导出（可作下一晚）。
- 不改人声近脸门槛，不改切段规划器。
- 不在积分不足时自动提交云端试片。

## 验收

见对应 plan 中的测试断言；既有「伴奏不要求近脸、且无嘴巴指标时通过」的用例保持绿色；新增开口伴奏帧失败、闭口伴奏帧通过、人声开口不失败、路径提示无效、`--require-mouth` 与 CLI 用例；`npm test` 全绿。
