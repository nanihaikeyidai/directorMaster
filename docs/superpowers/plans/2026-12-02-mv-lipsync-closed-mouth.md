# 伴奏/无人声成片闭口 QC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `planLipsyncQc` 在伴奏/无人声目的下，用注入的嘴巴开合元数据拦住「没人声时嘴巴还在动」的成片。

**Architecture:** 在现有 `lib/mv-lipsync-qc.mjs` 增加纯函数 `assessOutputFrameMouth`；规划器在 `purpose === 'instrumental'` 且存在嘴巴指标时检查闭口占比。CLI 只透传新开关。测试先红后绿。人声路径与「无嘴巴指标的伴奏段」行为保持 11/28 兼容。

**Tech Stack:** Node.js ESM，现有 `scripts/test-mv-lipsync-qc.mjs` 断言风格，无新依赖。

## Global Constraints

- 核心库不引入 `node:`，不跑 ffmpeg。
- 人声 `purpose: 'vocal'` 的近脸规则与通过/失败条件与 11/28 完全一致。
- 伴奏段完全未提供嘴巴指标且未开 `requireMouthMetrics` 时，仍 `ok: true`。
- 文件名里的 closed / 闭口 / open 不得当作口型证据。
- 冲突信号从严：任一明确开口即判开口。
- 不提交密钥或大生成物。

---

### Task 1: 闭口评估与伴奏 QC

**Files:**
- Modify: `lib/mv-lipsync-qc.mjs`
- Modify: `lib/mv-lipsync-qc.d.ts`
- Modify: `scripts/test-mv-lipsync-qc.mjs`
- Modify: `cli/director-master.mjs`（`mvLipsyncQc` / `printMvLipsyncQc` 透传 `--min-closed-ratio` / `--require-mouth`，文本输出闭口占比）
- Create: `docs/superpowers/specs/2026-12-02-mv-lipsync-closed-mouth-design.md`
- Create: `docs/superpowers/plans/2026-12-02-mv-lipsync-closed-mouth.md`

**Interfaces:**
- Produces: `assessOutputFrameMouth(frame) => { ok, closed, known, reason, signals }`
- Produces: `DEFAULT_LIPSYNC_QC_MIN_CLOSED_MOUTH_RATIO = 0.8`
- Produces: `DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX = 0.25`
- Produces: `planLipsyncQc` 接受 `minClosedMouthRatio` / `requireMouthMetrics`；报告增加 `closedMouthCount` / `mouthKnownCount` / `closedMouthRatio` / `minClosedMouthRatio` / 可选 `mouthCheck` / 每帧 `mouth`；code 可为本 `"MISSING_MOUTH_METRICS"` 或 `"OPEN_MOUTH_ON_INSTRUMENTAL"`

- [ ] **Step 1: Write the failing tests** in `scripts/test-mv-lipsync-qc.mjs`（单帧闭口/开口/未知/路径无效/冲突从严；伴奏闭口通过；伴奏开口失败；无指标跳过；`requireMouthMetrics` 失败；人声开口仍只看近脸；CLI `--purpose instrumental` 与 `--require-mouth`）。
- [ ] **Step 2: Run** `node scripts/test-mv-lipsync-qc.mjs` — expected FAIL（`assessOutputFrameMouth` 未导出，或伴奏开口帧仍 `ok: true`）。
- [ ] **Step 3: Minimal implementation** in the library + typings + CLI flag pass-through.
- [ ] **Step 4: Run** `node scripts/test-mv-lipsync-qc.mjs` then `npm test` — expected PASS.
- [ ] **Step 5: Commit** design/plan, then feat + tests, then iteration notes after the nightly trial.
