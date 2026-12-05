# 2026-12-06 口型试片封装后自动接抽帧 QC

## 背景

`planLipsyncFinalize` / CLI `mv-lipsync-finalize` 已能在合成校验通过后封装原曲，`mv-lipsync-qc --video` 也能对成片抽帧并估计近脸覆盖与开口。两条路径仍要人工串起来：封装完成后不会自动 QC，MV 页官方成片导出也不展示抽帧结论。伴奏开口或人声远景只能靠事后另跑 CLI 才发现。

本夜把抽帧 QC 接到 finalize，并让单段官方成片（原曲母带）的 MV 页导出带上同一份报告。不新开曲风。

## 目标

封装计划与 QC 报告合成一份可验收结果：默认 QC 不过则整体不通过，但仍保留 mux 计划（文件可以已经写出）。库不引入 `node:`，抽帧仍只发生在 CLI / 本机 API。

## 行为

1. 新增 `planLipsyncFinalizeQc`（`lib/mv-lipsync-finalize-qc.mjs`）：
   - 入参：`finalize`（`planLipsyncFinalize` 的结果）、可选已算好的 `qc`，或 `frames` / `rgbaFrames`（分别走 `planLipsyncQc` / `planLipsyncQcFromRgbaFrames`），以及 `purpose`、既有 QC 门槛、`gate`（默认 `true`）。
   - 若 finalize 未通过：整体 `ok: false`，`qc` 为 `null`，理由保持 finalize 原句，不因缺少 QC 再失败。
   - 若 finalize 已通过且提供了 `qc` 或帧：附上 QC。`gate: true` 且 QC 失败时，整体 `ok: false`，理由用 QC 理由，`mux` 仍保留。`gate: false` 时整体仍可通过，报告里标明 QC 未通过。
   - 若 finalize 已通过但既没有 QC 也没有帧：`gate: true` 时 `ok: false`，`code: 'MISSING_QC'`，理由说明缺少抽帧或 QC 报告，`mux` 保留；`gate: false` 时 `ok: true`，`qcCheck: 'skipped'`。
2. `formatLipsyncFinalizeQcNotice(plan)` 返回中文说明，供 CLI 与 MV 页展示。
3. `buildLipsyncQcComposeField({ segmentCount, audioMode, coverage })`：仅在单段且 `audioMode` 为官方原曲（`source` / 缺省）时返回 `{ purpose }`。`coverage === 'instrumental-wide'` 则为 `instrumental`，否则 `vocal`。多段或导出「视频原声」时返回 `null`，避免把整首混剪误当成一段试片 QC。
4. CLI `mv-lipsync-finalize --qc`：在规划（及非 dry-run 的封装）之后附加 QC。可用 `--frames-json`，或对已有成片（优先封装输出，否则 `--video`）抽帧。默认 `--qc-gate`；`--no-qc-gate` 只报告不否决。`--purpose` 默认为 `vocal`。
5. MV 页官方导出（原曲、单段）在 `/api/local/mv/compose` 请求里带上 `lipsyncQc`；API 在合成成功后对输出抽帧并附上报告。页面把 `formatLipsyncFinalizeQcNotice` 追加到成功/失败提示。QC 门禁失败不删除已生成文件，只让提示与 `ok` 反映不合格。

## 非目标

- 不把整首多段成片当成单一 purpose 做 QC。
- 不改口型 QC 的近脸/闭口规则本身。
- 不在本夜跑付费 RunningHub 试片（余额不足则跳过；亦避开 02:00 梅林数字人试跑）。

## 验收

- finalize 失败时不要求 QC，理由不变。
- 人声近脸抽帧且 finalize 通过 → 整体通过；人声远景或伴奏开口且 `gate: true` → 整体失败但 `mux` 仍在。
- 缺帧且 `gate: true` → `MISSING_QC`；`gate: false` 可跳过。
- `buildLipsyncQcComposeField`：单段原曲 + singing-closeup → vocal；单段原曲 + instrumental-wide → instrumental；多段或视频原声 → null。
- 库源码不含 `node:`。
- `npm test` 全绿，含 `scripts/test-mv-lipsync-finalize-qc.mjs`。
