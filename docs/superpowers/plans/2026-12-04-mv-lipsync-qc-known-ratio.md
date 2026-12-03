# 伴奏闭口占比按有指标帧计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]` ) syntax for tracking.

**Goal:** 让伴奏/无人声成片的闭口占比只按有嘴巴指标的帧计算，避免无脸演奏特写把窗口拉失败。

**Architecture:** 只改既有 `planLipsyncQc` 的 `closedMouthRatio` 分母（`mouthKnownCount`）和理由/CLI 文案。不新增库，不改估计器。测试先红后绿，用 12/03 前奏形态做回归。

**Tech Stack:** Node.js ESM，无新 npm 依赖。

## Global Constraints

- `lib/mv-lipsync-qc.mjs` 不引入 `node:`，不跑 ffmpeg。
- 人声路径仍只按近脸覆盖判定，近脸占比分母仍是 `frameCount`。
- 不提交密钥或大生成物。
- 不把 QC 接到 finalize 或 MV 页。

---

### Task 1: 分母改为 mouthKnownCount

**Files:**
- Create: `docs/superpowers/specs/2026-12-04-mv-lipsync-qc-known-ratio-design.md`
- Create: `docs/superpowers/plans/2026-12-04-mv-lipsync-qc-known-ratio.md`
- Modify: `scripts/test-mv-lipsync-qc.mjs`
- Modify: `lib/mv-lipsync-qc.mjs`
- Modify: `lib/mv-lipsync-qc.d.ts`
- Modify: `cli/director-master.mjs`（`printMvLipsyncQc` 闭口行分母）
- Modify: `docs/ITERATION_PLAN.md`

**Interfaces:**
- Produces: `closedMouthRatio = mouthKnownCount > 0 ? closedMouthCount / mouthKnownCount : 0`
- Produces: 伴奏理由与 CLI 文本用 `closedMouthCount/mouthKnownCount`

- [x] **Step 1: Write the failing tests** in `scripts/test-mv-lipsync-qc.mjs`（12/03 前奏 3 闭口 + 4 未知应通过且比值为 1；1 闭口 + 3 开口 + 4 未知应失败且比值为 0.25；CLI JSON 覆盖前者）。

- [x] **Step 2: Run** `node scripts/test-mv-lipsync-qc.mjs` — expected FAIL：前奏形态被判 `OPEN_MOUTH_ON_INSTRUMENTAL`，`closedMouthRatio` 为 3/7 而非 1。

- [x] **Step 3: Minimal implementation** — 改分母、理由文案、CLI 文本、d.ts 注释。

- [x] **Step 4: Run** `node scripts/test-mv-lipsync-qc.mjs` then `npm test` — expected PASS.

- [x] **Step 5: Commit** design/plan，然后 feat + tests，试片或跳过原因写入 iteration notes 后再提交文档。
