# 2026-12-12 近脸回退开/闭口判定校准 — 实施计划

设计：docs/superpowers/specs/2026-12-12-mv-lipsync-qc-mouth-calibration-design.md

## 步骤
1. 基线测量：在 604c95d 上对 11/24、11/26（1/2 fps）与 SelfLift 12/01 前奏抽帧，记录逐帧 known/open/closed/ratio；放大目视已知误判帧并标注。
2. RED：在 `scripts/test-mv-lipsync-qc-estimate.mjs` 增加合成用例（微张、闭合、横向偏位张嘴），运行 `node scripts/test-mv-lipsync-qc-estimate.mjs`，确认因缺少新判据而失败。
3. GREEN：在 `lib/mv-lipsync-qc-estimate.mjs` 回退路径实现：
   - 把逐列段长计算抽成函数，便于横向滑动复用；
   - 眼睛形状校验；
   - 近空窗口的横向滑动搜索；
   - 微张宽度判据；
   - signals 记录 mouthThicknessRatio / mouthWidthRatio / mouthWideColumns / mouthLateralSearch。
   - 同步 `lib/mv-lipsync-qc-estimate.d.ts`（如需导出常量）。
4. 回归：`npm test`。
5. 真实帧复测：前后对比表；列出其它视频中判定变化的帧并目视核对。
6. 文档：ITERATION_NOTES 顶部新增 2026-12-12 小节；ITERATION_PLAN 更新最高优先级与清单。
7. 提交并推送 `feature/mv-lipsync-qc-mouth-calibration`，向 `feature/mv-lipsync-qc-closeup-mouth` 开 PR。

## 验收清单
- [ ] 新合成测试先失败后通过
- [ ] 11/24 2fps #2、#3、#9 与 11/26 2fps #2、#3 判开口
- [ ] SelfLift 12/01 前奏 0–7.010s 3/3 闭口通过
- [ ] 目视闭合回退帧仍闭口；吉他特写误判帧不变开口
- [ ] npm test 全绿
- [ ] lib 无 node: 引入
- [ ] 文档更新、提交、推送、PR
