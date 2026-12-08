# vocal-plan breath-snap CLI + short vocal tail merge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `mv-vocal-plan --map + --hops-json` 真正启用 breath-snap，并合并过短人声残段。

**Architecture:** 修复 CLI 入参装配；在 `planVocalCoverageSegments` 末尾增加纯函数式短尾合并。测试先红后绿；示例 JSON 只含规划摘要。

**Tech Stack:** Node.js ESM (`lib/mv-vocal-coverage.mjs`), CLI `cli/director-master.mjs`, `scripts/test-mv-vocal-coverage.mjs`, `npm test`.

## Global Constraints

- `lib/mv-vocal-coverage.mjs` 不新增 `node:` 依赖。
- 默认 `minUsableVocalSec = 2`；`0` 关闭合并；不改 instrumental 规则。
- 仅 `--map` 的 18 段卡米拉回归必须保持。
- 先写失败测试，再实现，最后 `npm test` 全绿。
- 不提交密钥、大媒体、隐私路径。

---

## File map

- Modify: `lib/mv-vocal-coverage.mjs`, `lib/mv-vocal-coverage.d.ts`
- Modify: `cli/director-master.mjs` (`mvVocalPlan` + help)
- Modify: `scripts/test-mv-vocal-coverage.mjs`
- Create: `examples/mv-vocal-breath-snap-camilla-plan.json`
- Docs: design + this plan + `docs/ITERATION_NOTES.md` / `docs/ITERATION_PLAN.md`

### Task 1: Failing tests

**Files:**
- Modify: `scripts/test-mv-vocal-coverage.mjs`

- [ ] **Step 1: Add failing cases**
  - Export/default: `DEFAULT_MIN_USABLE_VOCAL_SEC === 2`
  - Synthetic: 40s vocal + breath valleys → after plan, force a residual short vocal by asserting merge: e.g. segments that would leave `<2s` vocal get absorbed when default on; with `minUsableVocalSec: 0` residual remains.
  - CLI: write temp hops with valleys; run `mv-vocal-plan --map <camilla fixture> --hops-json <temp>` and assert some `breath-snap` in 81–140 window; without hops still 18 segs.
  - CLI `--min-usable-vocal 0` keeps a crafted short vocal if present in library test.

- [ ] **Step 2: Run** `node scripts/test-mv-vocal-coverage.mjs` and confirm RED on missing export / CLI still ignoring hops / no merge.

### Task 2: Library merge + CLI hops wiring

**Files:**
- Modify: `lib/mv-vocal-coverage.mjs`, `lib/mv-vocal-coverage.d.ts`
- Modify: `cli/director-master.mjs`

- [ ] **Step 1: Implement** `DEFAULT_MIN_USABLE_VOCAL_SEC`, `absorbShortVocalSegments(segments, minUsableVocalSec)` (or inline), call before cuts.
- [ ] **Step 2: Fix** `mvVocalPlan` to set `input.hops` when hops file present alongside map; add `--min-usable-vocal`.
- [ ] **Step 3: Re-run** `node scripts/test-mv-vocal-coverage.mjs` → GREEN.

### Task 3: Camilla example + docs + full test

- [ ] Generate `examples/mv-vocal-breath-snap-camilla-plan.json` from map+real hops (no media).
- [ ] Update ITERATION_NOTES / ITERATION_PLAN.
- [ ] `npm test` full green.
- [ ] Commit / push branch.
