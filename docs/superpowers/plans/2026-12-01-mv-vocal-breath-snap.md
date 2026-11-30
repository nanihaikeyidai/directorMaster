# 超长人声切段贴近呼吸点 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `planVocalCoverageSegments` 在 15 秒上限内把超长人声切点贴到呼吸点，而不是固定硬切。

**Architecture:** 在现有 `lib/mv-vocal-coverage.mjs` 增加纯函数 `findBreathPoints`；规划器在必须按上限切开时先查呼吸点窗口。CLI 把 hops 原样传入。测试先红后绿。

**Tech Stack:** Node.js ESM，现有 `scripts/test-mv-vocal-coverage.mjs` 断言风格，无新依赖。

## Global Constraints

- 核心库不引入 `node:`。
- 不传 `breathPoints` / `hops` 时行为与 11/29 完全一致。
- 切点不得超过 `maxSegmentSec`。
- 不提交密钥或大生成物。

---

### Task 1: 呼吸点提取与规划器贴点

**Files:**
- Modify: `lib/mv-vocal-coverage.mjs`
- Modify: `lib/mv-vocal-coverage.d.ts`
- Modify: `scripts/test-mv-vocal-coverage.mjs`
- Modify: `cli/director-master.mjs`（`mvVocalPlan` 与 `mv-cut --vocal-map` 传入 hops）
- Create: `docs/superpowers/specs/2026-12-01-mv-vocal-breath-snap-design.md`
- Create: `docs/superpowers/plans/2026-12-01-mv-vocal-breath-snap.md`

**Interfaces:**
- Produces: `findBreathPoints(hops, opts?) => number[]`
- Produces: `planVocalCoverageSegments` 接受 `breathPoints` / `hops` / `hopSec` / `minProminenceDb` / `minSnapSec`；`cutReason` 可为本 `"breath-snap"`

- [ ] **Step 1: Write the failing tests** in `scripts/test-mv-vocal-coverage.mjs`（`findBreathPoints` 谷值、显式呼吸点贴切、窗口外忽略、无呼吸点仍硬切、CLI `--hops-json`）。
- [ ] **Step 2: Run** `node scripts/test-mv-vocal-coverage.mjs` — expected FAIL（`findBreathPoints` 未导出或切点仍为 15/30）。
- [ ] **Step 3: Minimal implementation** in the library + typings + CLI hops pass-through.
- [ ] **Step 4: Run** `node scripts/test-mv-vocal-coverage.mjs` then `npm test` — expected PASS.
- [ ] **Step 5: Commit** design/plan, then feat + tests, then iteration notes after the nightly trial.
