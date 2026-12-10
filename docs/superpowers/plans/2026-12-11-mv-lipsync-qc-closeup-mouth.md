# 2026-12-11 近脸/中景帧人脸与嘴部定位 — 实施计划

基线：`feature/mv-silent-closed-mouth-top`（afc95c1，PR #28）。分支：`feature/mv-lipsync-qc-closeup-mouth`。

1. 设计：docs/superpowers/specs/2026-12-11-mv-lipsync-qc-closeup-mouth-design.md。
2. TDD（红）：在 `scripts/test-mv-lipsync-qc-estimate.mjs` 追加三组合成测试（近脸连胸口、中景上方小脸 vs 下方大肤色块、偏亮粉红/牙齿张嘴），运行确认失败。
3. 实现（绿）：`lib/mv-lipsync-qc-estimate.mjs`
   - `collectSkinBlobs`：肤色连通块全集；
   - `uppermostHeadBox`：靠上显著块 + 上部带外沿列 + 高 1.35 × 宽；
   - `horizontalDarkFeatures`：横向暗特征块；
   - `findEyePair`：双眼锚点与几何校验；
   - `measureEyeAnchoredMouth`：嘴部窗口逐列口腔内部段；
   - `estimateCloseupMouthFallback`：组合以上步骤；
   - `estimateMouthFromRgba`：原路径 unknown 时调用回退。
4. 真实帧：11/24、11/26 两条试片 1 fps 与 2 fps 前后对比；SelfLift 前奏 0–7.010s 回归。
5. `npm test` 全绿；更新迭代笔记与计划；commit / push / 开 PR（base = `feature/mv-silent-closed-mouth-top`）。
