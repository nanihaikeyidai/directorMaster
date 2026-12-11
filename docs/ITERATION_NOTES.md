# 2026-12-12 00:00 Asia/Shanghai — 近脸回退开/闭口判定校准（微张宽度 + 偏位横向搜索）

**模块**：MV / 口型流程优化。12/11 的近脸回退让近脸试片大多数帧变 known，但开/闭口偏保守：2 fps 中 11/24 #2、#3、#9 与 11/26 #2、#3 判闭口。本夜只改回退路径（`signals.faceSource = 'closeup-eye-pair'`）的开/闭口判定；原路径、共享闭口阈值 0.25、QC 规划语义均不变。无新曲风。

**目视结论**（抽帧放大裁剪后逐帧看嘴）：
- 11/24 #2、#3：微张，上排牙齿可见 → 开口。
- 11/24 #9：侧转脸，嘴张开露齿；嘴部窗口（双眼中点 ± 0.3 × 眼距）落在嘴右侧脸颊，ratio 0.013 → 开口，属于窗口横向偏位。
- 11/26 #2、#3：微张，露上排牙齿，牙齿带仅约 3 px 厚 → 开口。
- 不直接下调 0.25：SelfLift 12/01 前奏第 3 帧走原路径 ratio 0.208（吉他特写），阈值降到 0.208 以下会让伴奏闭口检查失败；且闭合与微张在厚度 ratio 上重叠（闭合 x23 #15 = 0.149，微张 yusu #54 = 0.092、yz #53 = 0.139）。

**验收标准**：见 docs/superpowers/specs/2026-12-12-mv-lipsync-qc-mouth-calibration-design.md（合成近脸微张 → 开口且 ratio > 0.25；合成近脸闭合、仅唇线 → 仍闭口；合成张嘴横向偏出中心窗口 → 开口；既有测试全部通过；真实帧 11/24 #2/#3/#9 与 11/26 #2/#3 改判开口；SelfLift 12/01 前奏 0–7.010s 仍 3/3 闭口；目视闭合的回退帧仍闭口；吉他特写误判 known 的帧不变开口；npm test 全绿；库不引入 node:）。

**完成**
- lib/mv-lipsync-qc-estimate.mjs（仅回退路径）：
  - 逐列口腔内部段长抽成 `mouthColumnRun`，聚合抽成 `topFractionMean`，中心窗口的厚度计算与原来一致。
  - 眼睛形状校验 `eyeShapeOk`：两块眼部特征高度都 ≤ 0.35 × 眼距。吉他音孔等大块暗区高度可达 0.47–0.52 × 眼距，真实眼睛 ≤ 0.31 × 眼距。
  - 偏位搜索：`eyeShapeOk` 且中心窗口口腔厚度 ≤ 0.01 × 眼距时，在双眼中点 ± 0.5 × 眼距内滑动同宽（0.6 × 眼距）窗口，取厚度最大的位置。
  - 微张补充：厚度 ratio ≤ 0.25 且 `eyeShapeOk` 时，统计段长 ≥ 2 px 的最长连续列数 / 眼距（`mouthWidthRatio`），≥ 0.05 判开口。
  - 补充判据判开口时 `mouthOpenRatio` 报告为 max(厚度比, 0.26)，使只看 ratio 的调用方与 `mouthOpen` 一致；signals 新增 mouthThicknessRatio / mouthWideColumns / mouthWidthRatio / eyeShapeOk / mouthLateralSearch / mouthCalibration。
- 测试 scripts/test-mv-lipsync-qc-estimate.mjs 新增合成近脸用例：微张（内部 3 px 牙齿带）、闭合、仅唇线、张嘴横向偏位。
- 设计 docs/superpowers/specs/2026-12-12-mv-lipsync-qc-mouth-calibration-design.md、计划 docs/superpowers/plans/2026-12-12-mv-lipsync-qc-mouth-calibration.md。

**验证**：
- TDD：新增测试在基线 604c95d 上失败（「close-up slightly open mouth (thin teeth band across the lips) should be open, ratio=0.20833333333333331」）；偏位用例基线为闭口 0.000；实现后 `node scripts/test-mv-lipsync-qc-estimate.mjs` 输出 ok。
- npm test 全绿（exit 0，37 个测试脚本）。`lib/mv-lipsync-qc-estimate.mjs` 无 node: 引入。
- `mv-lipsync-qc --video` 前后对比（前 = 604c95d，后 = 本分支）：

| 片段 | fps | 目的 | 前 总/known/open/closed | 后 总/known/open/closed |
| --- | --- | --- | --- | --- |
| 11/24 像素幻想 176–186s | 1 | vocal | 10 / 8 / 8 / 0（ok） | 10 / 8 / 8 / 0（ok） |
| 11/26 像素幻想 176–186s | 1 | vocal | 10 / 9 / 9 / 0（ok） | 10 / 9 / 9 / 0（ok） |
| 11/24 像素幻想 176–186s | 2 | vocal | 20 / 20 / 16 / 4（ok） | 20 / 20 / 19 / 1（ok） |
| 11/26 像素幻想 176–186s | 2 | vocal | 20 / 18 / 16 / 2（ok） | 20 / 18 / 18 / 0（ok） |
| SelfLift 18 段前奏 0–7.010s | 1 | instrumental | 7 / 3 / 0 / 3（ok，3/3 闭口） | 7 / 3 / 0 / 3（ok，3/3 闭口，逐帧一致） |

- 目标帧逐帧（ratio 前 → 后）：

| 帧（2 fps） | 目视 | 前 | 后 | 触发规则 |
| --- | --- | --- | --- | --- |
| 11/24 #2 | 微张露齿 | 闭口 0.233 | 开口 0.260 | 微张宽度（mouthWidthRatio 0.144） |
| 11/24 #3 | 微张露齿 | 闭口 0.224 | 开口 0.260 | 微张宽度（0.171） |
| 11/24 #9 | 张口露齿，侧脸，窗口偏右 | 闭口 0.013 | 开口 0.376 | 偏位横向搜索 |
| 11/26 #2 | 微张露齿 | 闭口 0.225 | 开口 0.260 | 微张宽度（0.144） |
| 11/26 #3 | 微张露齿 | 闭口 0.222 | 开口 0.260 | 微张宽度（0.130） |
| 11/24 #0 | 吉他/腿（原路径误框） | 闭口 0.182 | 闭口 0.182 | 原路径不变 |
| SelfLift 前奏 #0 / #1 / #2 | 低头闭口 / 低头闭口 / 吉他特写 | 闭口 0.000 / 0.000 / 0.208 | 同前 | 原路径不变 |

- 其它历史视频 2 fps 抽帧（48 个文件）前后对比：所有变化都是回退帧「闭口 → 开口」，没有「开口 → 闭口」，known 数不变。逐帧放大目视变化帧：11/23 #1、#14；h3-flash test #8（偏位搜索 0.000 → 0.415）、#10；h3-flash wide #15（远景小脸，0.000 → 0.368）；yusu 系列 #21、#49、#50、#51、#54 及对应分段；yz 系列 #18、#19、#20、#22、#25、#28、#52、#53 及对应分段；folk-solo #48、#50、#53 及 seg03 #6、#11；threeview seg-sing-raw #0、#1、#2、#6（远景小脸）。目视均为张口或微张，未见把闭合嘴改成开口。
- 保持闭口的回退帧：x23 #15（目视闭合，0.149，mouthWidthRatio 0.022）、yusu #22（0.011）、#52（0.026）、#53（0.000）、yz #26（0.048）；吉他特写被回退误判 known 的 folk-solo #1、#4、#7 仍闭口（#1、#4 被眼睛形状校验排除，#7 宽度不足）。
- 局限：① x23 #19 目视张口，仍判闭口 0.086：嘴部窗口落在眼/脸颊一带（纵向定位偏差），横向搜索与宽度判据都看不到口腔；② threeview seg-sing-raw #0–#2、#6 的回退双眼对与嘴部窗口并不在脸上（窗口在画面底部），虽然这几帧远景小脸目视张口、改判开口结果一致，但依据不可靠，属于回退定位问题；③ 12/11 遗留项未做：11/24 2 fps #0 原路径框吉他/腿判闭口，#14、#15 原路径框左眼/头发附近；回退头框高 = 1.35 × 头宽延伸到胸口；11/26 2 fps #4、#5 仍 unknown；④ 微张宽度阈值 0.05 × 眼距来自本批卡米拉素材，其他角色/画风未验证；2 px 最小段长依赖 480 px 抽帧宽度。

**15s 口型试片**：今晚**跳过**，0 积分消耗，也未在梅林提交生成。
- 云端：本夜 00:21（Asia/Shanghai）只读查询 RunningHub NORMAL 钱包 remainPoint=5.76（remainCoins=0，remainMoney=-0.0130），与前几晚一致，低于 10s 门槛约 97–103 积分，未上传、未创建任务。
- 本地：按用户 12/10「凌晨定时任务取消」及既有约束，本夜不在梅林生成，未启动/重启 ComfyUI，未碰 Spark / comfy-kitchen / 8191。

**下一晚**：x23 #19 类纵向定位偏差（嘴部窗口落在眼/脸颊）；回退双眼对不在脸上的远景帧（threeview seg-sing-raw）应判 unknown 或交叉校验；原路径误框吉他/腿、左眼/头发的已知帧与回退交叉校验；回退头框延伸到胸口对近脸占比的影响；合入旁支 `feature/mv-character-pack-ui` 的 mv-song-split；钱包达到门槛时再跑 10s 人声窗试片并用 `mv-lipsync-finalize --qc`；open PR 合并卫生。

# 2026-12-11 00:00 Asia/Shanghai — 近脸/中景帧人脸与嘴部定位（口型 QC 像素估计回退）

**模块**：MV / 口型流程优化。12/10 排查发现成片抽帧开口估计（`estimateMouthFromRgba`）在卡米拉像素幻想 176–186s 两条近脸试片（11/24、11/26）上几乎全部 `known=false`，口型 QC 评不了这些帧。本夜在原路径返回 unknown 时增加「靠上肤色块 + 双眼锚点」回退。无新曲风。

**验收标准**：见 docs/superpowers/specs/2026-12-11-mv-lipsync-qc-closeup-mouth-design.md（合成近脸连胸口 → known；合成中景下方大肤色块 + 上方小脸 → 选上方脸；口腔为偏亮粉红/牙齿的张嘴 → known 且开口 ratio > 0.25；既有测试含「躯干/吉他特写有音孔、无人头 → unknown」全部通过；真实帧有可见脸的大多数变 known；SelfLift 12/01 前奏 0–7.010s 仍 3/3 闭口通过；npm test 全绿；库不引入 node:）。

**完成**
- lib/mv-lipsync-qc-estimate.mjs：新增回退 `estimateCloseupMouthFallback`，仅在原路径两个 unknown 出口调用：
  - `collectSkinBlobs` 肤色连通块全集 → `uppermostHeadBox` 取靠上显著块（≥ 最大块 15%）并用上部带外沿列定头宽，头高 = 1.35 × 头宽（导出 `CLOSEUP_HEAD_HEIGHT_PER_WIDTH`）
  - `horizontalDarkFeatures` 横向暗特征 → `findEyePair` 双眼锚点（sep/头宽 0.3–0.85、眼线/头高 0.08–0.55、中点 30–70%）；无合格双眼对仍 unknown，保护吉他特写/无人头躯干
  - `measureEyeAnchoredMouth` 双眼定位嘴部窗口，逐列统计口腔内部段（暗腔、比上下皮肤更暗的红褐口腔、亮低饱和牙齿），前 35% 列均值 = 口腔厚度；ratio = 厚度 / (0.16 × 双眼间距)，≤ 0.25 闭口
  - 回退结果 `signals.faceSource = 'closeup-eye-pair'`，附 eyePair / mouthWindow / cavityHeight
- lib/mv-lipsync-qc-estimate.d.ts：补导出常量
- 测试 scripts/test-mv-lipsync-qc-estimate.mjs 新增 2 组（近脸连胸口 闭口/粉红牙齿张嘴；中景上方小脸）
- 设计 docs/superpowers/specs/2026-12-11-mv-lipsync-qc-closeup-mouth-design.md、计划 docs/superpowers/plans/2026-12-11-mv-lipsync-qc-closeup-mouth.md

**验证**：
- TDD：新增合成测试在基线 afc95c1 上失败（「close-up connected to chest should be known: 未找到可用的人脸」），实现后通过。
- npm test 全绿（exit 0），含新增测试与既有吉他/躯干特写 unknown。
- 真实帧（extractVideoRgbaFrames 抽帧）前后对比：

| 片段 | fps | 前 总/known/open/closed | 后 总/known/open/closed |
| --- | --- | --- | --- |
| 11/24 像素幻想 176–186s | 1 | 10 / 0 / 0 / 0 | 10 / 8 / 8 / 0 |
| 11/26 像素幻想 176–186s | 1 | 10 / 0 / 0 / 0 | 10 / 9 / 9 / 0 |
| 11/24 像素幻想 176–186s | 2 | 20 / 3 / 2 / 1 | 20 / 20 / 16 / 4 |
| 11/26 像素幻想 176–186s | 2 | 20 / 0 / 0 / 0 | 20 / 18 / 16 / 2 |
| SelfLift 18 段前奏 0–7.010s | 1 | 7 / 3 / 0 / 3（plan ok，3/3 闭口） | 7 / 3 / 0 / 3（plan ok，3/3 闭口，逐帧一致） |

  对照目视：两条试片 2 fps 共 40 帧均有可见脸，多数在张嘴唱。known 达到大多数目标（2 fps 38/40）。
- 局限：① 开/闭口判定偏保守：2 fps 中 11/24 #2、#3（ratio 0.233 / 0.224）、#9（0.013），11/26 #2、#3（0.225 / 0.222）判闭口，目视多为张口或微张；② 基线遗留：11/24 2 fps #0 原路径框在吉他/腿上判闭口，#14、#15 原路径框在左眼/头发附近，回退未触碰（原路径已知帧不改）；③ 近脸回退头框高 = 1.35 × 头宽，会延伸到胸口，近脸占比（faceHeightRatio ≥ 0.25）判断可能偏大；④ 11/26 2 fps #4、#5 找不到合格双眼对仍 unknown。

**15s 口型试片**：今晚**跳过**，0 积分消耗，也未在梅林提交生成。
- 云端：本夜约 00:10（Asia/Shanghai）只读查询 RunningHub 钱包 remainPoint=5.76（remainCoins=0，remainMoney=-0.0130），远低于 10s 门槛约 97–103 积分，未上传、未创建任务。
- 本地：梅林在线，ComfyUI 127.0.0.1:8188 在监听（python pid 31672），但启动参数带 `--disable-all-custom-nodes`，VRGDG Audio Drive 数字人节点不可用；队列为空；显存约 8.8/16.4 GB；8191 未监听。按用户规则不重启 ComfyUI、不碰 Spark / comfy-kitchen，因此本地也未试片。

**下一晚**：用双眼间距标定开/闭口阈值或嘴部窗口，修正近脸微张被判闭口的帧；原路径误框吉他/头发的已知帧可考虑回退交叉校验；合入旁支 `feature/mv-character-pack-ui` 的 mv-song-split；钱包达到门槛或梅林 Comfy（含自定义节点）可用时再跑 10s 人声窗试片并用 `mv-lipsync-finalize --qc`；open PR 合并卫生。

# 2026-12-10 00:00 Asia/Shanghai — 无人声段闭嘴约束置顶（块 0）

**模块**：MV / 口型流程优化。11/28 用户审片指出无人声时嘴巴还在动。口型栈已能按人声/伴奏切段、在提示词中段写闭口句、并在成片做闭口 QC；但旁支 meilin-mv skill 的实测结论是：闭口约束不放在提示词第一行就压不住模型在前奏/间奏/尾奏自发跟唱。本夜把该「块 0」接进全部注册模板的输出顶部。无新曲风。

**验收标准**：见 docs/superpowers/specs/2026-12-10-mv-silent-closed-mouth-top-design.md（7 个模板 instrumental 段以无人脸闭嘴块开头、vocal 段以演唱安全闭嘴块开头；块只出现一次；H3 六段顺序不变；pre_vocal 用无人脸块；幂等；库不引入 node:）。

**完成**
- lib/mv-prompt.mjs：新增 `SILENT_PASSAGE_CLOSED_MOUTH_TOP`、`NO_FACE_CLOSED_MOUTH_TOP`、`prependSilentPassageClosedMouth(prompt, vocalMode)`
- 7 个 build 函数（band / folk-solo / folk-duo / piano-ballad / rock-solo / dance-edm / rap-hiphop）返回前统一置顶块 0，位于 `subject_definitions:` 之前；mv-cut CLI 与 MV 页都经这些函数
- 代词改为中性「the lead vocalist」
- 测试 scripts/test-mv-silent-closed-mouth-top.mjs 接入 npm test
- d.ts 补导出

**验证**：npm test 全绿（exit 0），含新增 test-mv-silent-closed-mouth-top。抽查 folk-solo 前奏段：首行 `INTRO / INTERLUDE / OUTRO — NO FACE AND MOUTH COMPLETELY CLOSED (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):`，其后才是 `subject_definitions:`。

**顺带排查（未改代码）**：成片抽帧开口估计在卡米拉像素幻想 176–186s 两条近脸试片（11/24、11/26）上几乎全部 `known=false`。原因有二：① 近脸时肤色块从头顶连到胸口/肩，`refineHeadBox` 的「头宽 > 0.7 倍块宽」与「头框过扁」规则直接判无人脸；② 中景里吉他/手臂肤色块比脸更大，最大块不是脸。即便改用靠上的肤色块并按「头高≈1.35×块宽」截取，嘴部张口处是偏亮的红褐色/牙齿，暗腔阈值也判成闭口。结论：现有像素开口估计不能用来评这两条近脸试片的口型；口型对齐 QC 需要更可靠的嘴部定位，列入后续。

**15s 口型试片**：今晚**跳过**，0 积分消耗，也未在梅林提交生成。
- 人声门禁：已验证的卡米拉源曲 176–186s 摘录仍可用（vocal-map：176.57–179.5s、180.04–181.9s 为人声，181.9–185.12s 为无人声空隙）。
- 云端：本夜 00:16（Asia/Shanghai）只读查询 RunningHub NORMAL 钱包 remainPoint=5.76（remainCoins=0，remainMoney=-0.0130），与 12/04–12/09 一致，低于 10s 门槛约 103 积分，未上传、未创建任务。
- 本地：梅林本机 disconnected，未启动 ComfyUI、未碰 Spark / comfy-kitchen。

**下一晚**：把旁支 `feature/mv-character-pack-ui` 的 `mv-song-split`（Confucius4-R2T2 分句）合入口型栈（cherry-pick 仅 cli 帮助文本与 package.json 冲突）；改进近脸帧的人脸/嘴部定位（按靠上肤色块选脸、嘴部不只靠暗腔）；钱包达到门槛或梅林 Comfy 可用时再跑 10s 人声窗试片并用 `mv-lipsync-finalize --qc`；open PR 合并卫生。

# 2026-12-09 00:00 Asia/Shanghai — vocal-plan 呼吸吸附 CLI + 短人声尾合并

**模块**：MV / 口型流程优化。12/01 已支持 breath-snap，但 `mv-vocal-plan --map` 与 `--hops-json` 同时给出时会丢弃 hops，卡米拉 81.73–139.94s 仍显示硬切；breath-snap 后还会留下约 1s 人声残段，不适合作独立口型任务。本夜修 CLI 入参，并默认合并过短人声尾。无新曲风。

**验收标准**：见 docs/superpowers/specs/2026-12-09-mv-vocal-breath-snap-cli-design.md（map+hops 启用 breath-snap；默认 minUsableVocalSec=2 合并短人声；仅 map 仍 18 段；库不新增 node:）。

**完成**
- CLI `mv-vocal-plan`：`--map` 可与 `--hops-json` 同用并传入 hops；新增 `--min-usable-vocal`
- `lib/mv-vocal-coverage.mjs`：`DEFAULT_MIN_USABLE_VOCAL_SEC` + `absorbShortVocalSegments`；短人声优先并入前一段 vocal
- 示例 `examples/mv-vocal-breath-snap-camilla-plan.json`（真实 hops：19 段、8 处 breath-snap；81.73 起不再连续 max-duration）
- 测试 scripts/test-mv-vocal-coverage.mjs 扩展已接入 npm test

**验证**：npm test 全绿（exit 0），含扩展后的 test-mv-vocal-coverage。先写失败测试（缺 DEFAULT_MIN_USABLE_VOCAL_SEC；CLI map+hops 无 breath-snap），再实现后转绿。用卡米拉真实 hops 复跑：81.73–96.25 / 96.25–111 / 111–121 / 121–135.75 等为 breath-snap；原 213.75–214.92 的 1.17s 残段并入前段（该段约 15.92s，略超 15 上限，属短尾合并约定）。

**15s 口型试片**：今晚**跳过**，0 积分消耗，也未在梅林提交生成。
- 人声门禁：卡米拉源曲 176–186s 摘录仍可通过（10.00s，活跃比 0.425）；近脸可沿用泳装 ref-crop。
- 云端：只读查询 RunningHub NORMAL 钱包 remainPoint=5.76（remainCoins=0，remainMoney=-0.0130），低于 10s 门槛（预检约 97–103 积分），未上传、未创建任务。
- 本地：梅林在线，GPU 约 3.5GB / 0%，但 :8188 与 :8191 均 down；本夜不启动 Comfy、不碰 Spark / comfy-kitchen。

**下一晚**：钱包达到门槛后再用 folk-solo v4 跑已验证的 10s 人声窗，并用 `mv-lipsync-finalize --qc` 记录近脸与开口占比；梅林 Comfy 可用时用数字人默认图做本地试片；可选把 char-pack 侧的 mv-song-split / meilin-mv skill 合入本口型栈；open PR 合并卫生仍在。

# 2026-12-08 00:00 Asia/Shanghai — 人声段开口 QC

**模块**：MV / 口型流程优化。伴奏段已能拦住「没人声时嘴巴还在动」，但人声段此前只查近脸覆盖：脸够大、嘴巴几乎一直闭合也会通过。这评不了「有人声演唱但对不上口型」。本夜补上开口门禁。无新曲风。12/07 未留下独立迭代记录，本夜直接基于 12/06 栈顶继续。

**验收标准**：见 docs/superpowers/specs/2026-12-08-mv-lipsync-qc-vocal-open-design.md（近脸通过且 mouthKnownCount ≥ minFrames 时，openMouthRatio 须 ≥ 默认 0.2，否则 CLOSED_MOUTH_ON_VOCAL；无指标默认跳过开口检查；--require-mouth 时缺指标为 MISSING_MOUTH_METRICS；近脸失败优先于开口；库不引入 node:）。

**完成**
- lib/mv-lipsync-qc.mjs（+ d.ts）：openMouthCount / openMouthRatio / minOpenMouthRatio；人声开口门禁与 CLOSED_MOUTH_ON_VOCAL
- CLI `mv-lipsync-qc` / `mv-lipsync-finalize --qc` 增加 `--min-open-ratio`；人声文本改为「近脸/开口 QC」
- `planLipsyncFinalizeQc` 透传 minOpenMouthRatio
- 测试 scripts/test-mv-lipsync-qc.mjs、scripts/test-mv-lipsync-finalize-qc.mjs 扩展已接入 npm test

**验证**：npm test 全绿（exit 0），含扩展后的 test-mv-lipsync-qc 与 test-mv-lipsync-finalize-qc。先写失败测试（缺 DEFAULT_LIPSYNC_QC_MIN_OPEN_MOUTH_RATIO 导出；全闭口近脸人声窗仍通过），再实现后转绿。

**15s 口型试片**：今晚**跳过**，0 积分消耗，也未在梅林提交生成。
- 人声门禁：已验证的卡米拉源曲 176–186s 摘录仍可通过（10.00s，活跃比 0.425）；近脸可沿用卡米拉海边胸像。
- 云端：只读查询 RunningHub NORMAL 钱包 remainPoint=5.76（remainCoins=0，remainMoney=-0.0130），与 12/04–12/06 预检一致，低于 10s 门槛 103 积分，未上传、未创建任务。
- 本地：梅林本机 disconnected，未启动 ComfyUI、不占显卡。12/06 02:00 数字人试跑曾因 comfy-kitchen 缺 int8_decode 失败，本夜不改 Spark / comfy-kitchen 环境。

**下一晚**：钱包达到 103 积分后再用 folk-solo v4 跑已验证的 10s 人声窗，并用已接线的 `mv-lipsync-finalize --qc` 记录近脸覆盖与开口占比；用卡米拉真实 hops 重跑 81.73–139.94s breath-snap；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。

# 2026-12-06 00:00 Asia/Shanghai — 封装原曲后自动接抽帧 QC

**模块**：MV / 口型流程优化。抽帧 QC（近脸覆盖与伴奏闭口估计）此前只能另跑 `mv-lipsync-qc --video`，封装原曲的 `mv-lipsync-finalize` 和 MV 页官方导出不会自动带上报告。本夜把两者接上。无新曲风。

**验收标准**：见 docs/superpowers/specs/2026-12-06-mv-lipsync-finalize-qc-design.md（`planLipsyncFinalizeQc` 在 finalize 失败时不要求 QC；finalize 通过后默认 QC 门禁，失败则整体不通过但保留 mux；缺帧且门禁开启为 `MISSING_QC`；`buildLipsyncQcComposeField` 只对单段官方原曲导出返回 purpose；库不引入 node:）。

**完成**
- lib/mv-lipsync-finalize-qc.mjs（+ d.ts）：planLipsyncFinalizeQc、formatLipsyncFinalizeQcNotice、buildLipsyncQcComposeField
- CLI `mv-lipsync-finalize --qc`（`--frames-json` / 对已有成片抽帧，默认门禁，`--no-qc-gate` 只报告）
- `/api/local/mv/compose` 在请求带 `lipsyncQc` 时对输出抽帧并附上报告
- MV 页单段官方成片（原曲母带）导出与云端整片合成会带上该字段，并把中文 QC 说明追加到提示
- 测试 scripts/test-mv-lipsync-finalize-qc.mjs 接入 npm test

**验证**：npm test 全绿（exit 0），含新增 test-mv-lipsync-finalize-qc 与既有 test-mv-lipsync-finalize / test-mv-lipsync-qc。先写失败测试（缺少 lib 时报 ERR_MODULE_NOT_FOUND），再实现后转绿。

**15s 口型试片**：今晚**跳过**，0 积分消耗，也未在梅林提交生成。
- 人声门禁：已验证的卡米拉源曲 176–186s 摘录仍可通过（10.00s，活跃比 0.425）；近脸可沿用卡米拉海边胸像。
- 云端：只读查询 RunningHub NORMAL 钱包 remainPoint=5.76（remainCoins=0，remainMoney=-0.0130），与 12/04、12/05 预检一致，低于 10s 门槛 103 积分，未上传、未创建任务。
- 本地：今晚 02:00 Asia/Shanghai 另有「数字人唱歌试跑」定时任务，本夜不启动 ComfyUI、不占显卡，以免影响该试跑。

**下一晚**：钱包达到 103 积分后再用 folk-solo v4 跑已验证的 10s 人声窗，并用本夜接线的 `mv-lipsync-finalize --qc` 记录近脸覆盖与开口估计；用卡米拉真实 hops 重跑 81.73–139.94s breath-snap；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。

# 2026-12-05 00:00 Asia/Shanghai — 本地默认改为 VRGDG Audio Drive 数字人工作流

**模块**：MV / 口型流程优化。12/03 用户指定把「H3数字人对口型」做成梅林本地默认，以补上参考音频未锁定口型的问题。图已在梅林写出，但提交落在过期分支且页面默认未提交。本夜移植到最新栈 `feature/mv-lipsync-qc-known-ratio`，并补上 MV 页默认路径、localStorage 迁移与测试接线。无新曲风。

**验收标准**：见 docs/superpowers/specs/2026-12-05-mv-local-digital-human-design.md（默认图为 MiniMaxH3ReferenceToVideo + VRGDG_MiniMaxH3AudioDrive；旧混合图默认与遗留 mv-local 路径会迁到新默认；自定义路径保留；数字人按段编译与提交；Director 路径仍可用；runCloud 拒绝数字人图；npm test 全绿）。

**完成**
- lib/mv-local-digital-human.mjs（+ d.ts）：种类识别、路径迁移、按段 patch/validate
- 默认 API 图 workspace/workflows/mv/local/minimax_h3_vrgdg_digital_human.json，以及官方 API 参考图
- lib/workflow.ts：patchDirectorProject / validateDirectorReferences 按种类分支；UI 转 API 时保留已有 MiniMax H3 CLIP
- CLI：compileDigitalHuman；本地 run 按段提交；runCloud 拒绝数字人图
- MV 页：默认路径、校验、按段提交、批量说明；本地默认 896×512 / 6 步 / res_multistep
- 测试 scripts/test-mv-local-digital-human.mjs 接入 npm test

**验证**：npm test 全绿（exit 0），含新增 test-mv-local-digital-human（默认图/官方参考图识别为 digital-human，原混合图仍为 director；路径迁移；patch 绑定 Audio Drive 与参考图后校验通过）。

**15s 口型试片**：今晚**跳过**，0 积分消耗，也未在梅林提交生成。
- 人声门禁：已验证的卡米拉源曲 176–186s 摘录仍通过（10.00s，活跃比 0.425）。12/04 约定的演唱会人物 15s 窗（原曲 7.01–21.74s，官方 vocal-map 标为 vocal-pack）被 nightly 能量门禁判为活跃比 0.025，低于 0.35，本夜未用该窗硬跑；若 GPU 空闲，本应改用 176–186s + 卡米拉海边近脸（CamillaMJ_beach_face_v2，928×1024）走新的本地默认数字人图。
- 云端：00:12 Asia/Shanghai 只读查询 RunningHub NORMAL 钱包 remainPoint=5.76（remainCoins=0，remainMoney=-0.0130），与 12/04 预检一致，低于 10s 门槛 103 积分，未上传、未创建任务。
- 本地：梅林在线且 :8188 已有 Comfy（队列为空），但 GPU 正被《Street Fighter 6》与两份 Comfy Python（:8188 / :8191）占用，约 13GB / 83% 利用率。为避免抢显卡或重开实例，本夜未提交、未重启 Comfy、未调用 /free。

**下一晚**：钱包达到 103 积分后再用 folk-solo v4 跑已验证的 10s 人声窗，并用 mv-lipsync-qc --video 记录近脸覆盖与开口估计；可选把抽帧 QC 接到 finalize / MV 页；用卡米拉真实 hops 重跑 81.73–139.94s breath-snap；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。

# 2026-12-04 00:00 Asia/Shanghai — 伴奏闭口占比按有指标帧计

**模块**：MV / 口型流程优化。12/03 用自动抽帧+开口估计抽检 12/01 SelfLift 十八段成片时，前奏 0–7.010s 有脸的 3 帧都是闭口，后面 4 帧是无头吉他/手部特写（正确地没有嘴巴指标），却因闭口 3/7 被判 OPEN_MOUTH_ON_INSTRUMENTAL。分母含未知帧会把穿插演奏特写的伴奏窗拉失败。本夜把闭口占比分母改为 mouthKnownCount。无新曲风。

**验收标准**：见 docs/superpowers/specs/2026-12-04-mv-lipsync-qc-known-ratio-design.md（closedMouthRatio = closedMouthCount / mouthKnownCount，无指标时为 0；无脸演奏特写不计入分母也不当作开口；mouthKnownCount < minFrames 仍为 MISSING_MOUTH_METRICS；全无指标且未开 --require-mouth 时保持 skipped；人声近脸占比分母仍是全部抽帧；库不引入 node:）。

**完成**
- lib/mv-lipsync-qc.mjs：closedMouthRatio 分母改为 mouthKnownCount；伴奏理由写明无指标帧不计入分母
- CLI mv-lipsync-qc 文本闭口行改用有指标帧作分母
- d.ts 注释同步
- 测试 scripts/test-mv-lipsync-qc.mjs 增加 12/03 前奏形态回归（3 闭口 + 4 未知通过且比值为 1；开口过多仍按有指标帧失败）

**验证**：npm test 全绿（exit 0），含扩展后的 test-mv-lipsync-qc 与既有 test-mv-lipsync-qc-estimate。先写失败测试（旧规则对前奏形态报 3/7、占比 0.43），再改分母后转绿。用本夜 CLI 复检同一份 12/01 十八段成片（Camilla-selflift-full-18seg-origmux.mp4，封装原曲，不扣积分）：
- 前奏 0–7.010s：7 帧里 3 帧有指标且全部闭口，closedMouthRatio=1，检查通过（昨夜为 3/7 误判失败）。
- 间奏空隙 181.900–185.120s：3 帧里只有 1 帧有指标（闭口），仍为 MISSING_MOUTH_METRICS。
- 尾奏 214.920–223.360s：8 帧均无可用人脸，mouthCheck=skipped。

**15s 口型试片**：今晚**跳过**，0 积分消耗。人声与近脸门禁仍可沿用已验证的卡米拉源曲 176–186s 摘录（10.00s，活跃比 0.425）+ 泳装 ref-crop 近脸，提示词已是 folk-solo v4。只读查询 RunningHub NORMAL 钱包 remainPoint=5.76（remainCoins=0，remainMoney=-0.0130），低于口型预检 10s 门槛 103 积分，未上传、未创建任务。余额较 12/02–12/03 预检时的 87.56 减少了 81.80 积分，本夜未创建云端任务，具体扣减不在本夜范围。本夜未改走梅林本地试片：今晚 02:00 Asia/Shanghai 另有「口型工作流试跑」定时任务，且用户要求白天不占显卡；此时段不启动 ComfyUI。

**下一晚**：钱包达到 103 积分后再用 v4 提示词跑同一 10s 人声窗，检查话筒支架是否还出现，并用 mv-lipsync-qc --video 记录近脸覆盖与开口估计；可选把抽帧 QC 接到 finalize / MV 页；用卡米拉真实 hops 重跑 81.73–139.94s breath-snap；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。

# 2026-12-03 00:00 Asia/Shanghai — 成片自动抽帧与开口估计

**模块**：MV / 口型流程优化。12/02 的闭口 QC 已能在注入嘴巴指标后拦住「伴奏段还在做演唱口型」，但实际成片仍要人工提供 mouthOpenRatio；笔记写明自动抽帧+开口估计未做。本夜补这一块。无新曲风。

**验收标准**：见 docs/superpowers/specs/2026-12-03-mv-lipsync-qc-estimate-design.md（estimateMouthFromRgba 从 RGBA 估计 mouthOpenRatio，完全开口分母为 max(12, faceHeight*0.2)；全身肤色块要切出头框，无头的胸腹/吉他特写不得把音孔判成开口；沙滩等高亮偏黄像素不算肤色；planLipsyncQcFromRgbaFrames 把估计接到既有 QC；parsePpmSequence + extractVideoRgbaFrames；CLI mv-lipsync-qc --video；估计库不引入 node:）。

**完成**
- lib/mv-lipsync-qc-estimate.mjs（+ d.ts）：estimateMouthFromRgba、planLipsyncQcFromRgbaFrames、parsePpmSequence、isSkinTone
- lib/mv-lipsync-qc-extract.mjs（+ d.ts，仅 CLI/测试导入）：ffmpeg 按 fps 抽 PPM 再解析，可截 --ss / --duration
- CLI mv-lipsync-qc 支持 --video / --fps / --ss / --duration，与 --frames-json 互斥
- 测试 scripts/test-mv-lipsync-qc-estimate.mjs 已接入 npm test

**验证**：npm test 全绿（exit 0），含新的 test-mv-lipsync-qc-estimate 与既有 test-mv-lipsync-qc。合成闭口/开口肖像、全身切头框、无头吉他音孔、沙滩背景小人脸，以及 CLI 对合成短片判 OPEN_MOUTH_ON_INSTRUMENTAL，均通过。

用本夜 CLI 抽检了 12/01 SelfLift 十八段成片（Camilla-selflift-full-18seg-origmux.mp4，223.36s，封装原曲，不扣积分）的三段伴奏窗：
- 前奏 0–7.010s：7 帧里 0–2s 找到头框（faceHeightRatio ≈ 0.26–0.30）且判闭口；3–6s 多为吉他/手部特写，正确地没有脸、不把音孔当开口。窗口按 12/02 规则仍为 OPEN_MOUTH_ON_INSTRUMENTAL（闭口 3/7，分母含未知帧）。
- 间奏空隙 181.900–185.120s：3 帧里只有 1 帧有指标（闭口），MISSING_MOUTH_METRICS。
- 尾奏 214.920–223.360s：8 帧均未找到可用人脸（目视为吉他/身体特写），mouthCheck=skipped。
目视抽帧确认：前奏/间奏有脸的远中景是闭口弹唱，不是开口演唱；无人脸的吉他特写不应再被判开口。12/02 的「未知帧不计为闭口、分母仍是全部抽帧」会把穿插演奏特写的伴奏窗判不合格，可作下一晚规则修正。

**15s 口型试片**：今晚**跳过**，0 积分消耗。人声与近脸门禁仍可沿用已验证的卡米拉源曲 176–186s 摘录（10.00s，活跃比 0.425）+ 泳装 ref-crop 近脸，提示词已是 folk-solo v4。只读查询 RunningHub NORMAL 钱包 remainPoint=87.56（remainCoins=0，remainMoney=-0.0130），低于口型预检 10s 门槛 103 积分，未上传、未创建任务。余额与 12/02 预检时一致。本夜未改走梅林本地试片：今晚 02:00 Asia/Shanghai 另有「能文能武 H3 出片」定时任务，且用户要求白天不占显卡；此时段不启动 ComfyUI。

**下一晚**：钱包达到 103 积分后再用 v4 提示词跑同一 10s 人声窗，检查话筒支架是否还出现，并用 mv-lipsync-qc --video 记录近脸覆盖与开口估计；考虑把伴奏闭口占比改为按 mouthKnownCount（或只评估有脸帧）计算，避免吉他特写把窗口拉失败；可选把抽帧 QC 接到 finalize / MV 页；用卡米拉真实 hops 重跑 81.73–139.94s breath-snap；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。

# 2026-12-02 00:00 Asia/Shanghai — 伴奏/无人声成片闭口 QC

**模块**：MV / 口型流程优化。11/28 的 planLipsyncQc 对人声检查近脸覆盖，对伴奏只放宽「不要求近脸」，只要帧数足够就通过。用户 11/28 否决 SelfLift 三段成片的原因之一是没人声时嘴巴还在动；11/29 已在切段和提示词里写上闭口、不对脸约束，12/01 也按 18 段人声/伴奏重跑了整首并封装原曲，但成片侧仍不能把「伴奏段还在做演唱口型」判为不合格。本夜补这一块。无新曲风。

**验收标准**：见 docs/superpowers/specs/2026-12-02-mv-lipsync-closed-mouth-design.md（assessOutputFrameMouth 只认 mouthClosed / mouthOpen / mouthOpenRatio，忽略路径里的闭口提示，冲突信号从严判开口；伴奏段在有足够嘴巴指标时要求闭口占比 ≥ 0.8，否则 OPEN_MOUTH_ON_INSTRUMENTAL；完全未提供指标且未开 --require-mouth 时保持 11/28 兼容并标记 mouthCheck=skipped；人声路径仍只检查近脸；库不引入 node:）。

**完成**
- lib/mv-lipsync-qc.mjs：assessOutputFrameMouth；planLipsyncQc 增加 closedMouthCount / mouthKnownCount / closedMouthRatio，以及 MISSING_MOUTH_METRICS、OPEN_MOUTH_ON_INSTRUMENTAL
- 默认 minClosedMouthRatio=0.8、mouthOpenRatio ≤ 0.25 视为闭口；可选 requireMouthMetrics
- CLI mv-lipsync-qc 增加 --min-closed-ratio 与 --require-mouth
- 测试 scripts/test-mv-lipsync-qc.mjs 扩展已接入 npm test
- d.ts 同步

**验证**：npm test 全绿（exit 0），含扩展后的 test-mv-lipsync-qc。既有「伴奏不要求近脸、且无嘴巴指标时通过」的用例保持绿色；开口伴奏帧会被拦住，人声开口不因此失败。

**15s 口型试片**：今晚**跳过**，0 积分消耗。人声与近脸门禁仍可沿用已验证的卡米拉源曲 176–186s 摘录（10.00s，活跃比 0.425）+ 泳装 ref-crop 近脸，提示词已是 folk-solo v4。只读查询 RunningHub NORMAL 钱包 remainPoint=87.56（remainCoins=0，remainMoney=-0.0130），低于口型预检 10s 门槛 103 积分，未上传、未创建任务。余额较 11/26 试片后至 12/01 预检时的 57.56 增加了 30 积分，仍不够一次 10s 云端试片。梅林本机当前 disconnected，无法按「积分不足改走本地工作流」补跑，也未启动 ComfyUI。

12/01 白天已把 H3 Flash 远景全身样片（7.0–17.1s，封装原曲）和 SelfLift 1124 十八段整首成片（223.4s，封装原曲）发给用户，待审片。那版整首仍使用 11/29 无呼吸点贴切的 18 段规划。

**下一晚**：钱包达到 103 积分后再用 v4 提示词跑同一 10s 人声窗，检查话筒支架是否还出现，并用 mv-lipsync-qc 记录近脸覆盖；可用本夜闭口 QC 抽检 12/01 十八段成片的前奏/间奏/尾奏（需提供嘴巴开合指标；自动抽帧+开口估计仍未做）；可选把闭口 QC 接到 finalize / MV 页，或做 MV 页导入 vocal-map；用卡米拉真实 hops 重跑 81.73–139.94s 的 breath-snap 规划，供下次整首；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。

# 2026-12-01 00:00 Asia/Shanghai — 超长人声切段贴近呼吸点

**模块**：MV / 口型流程优化。11/29 已能按人声/伴奏覆盖切段，但连续人声超过 15 秒、人声图里又没有 ≥2 秒空隙时，仍在 15.000 / 30.000 处硬切。这和「切点只落在乐句/句尾、呼吸或空白处，禁止按固定秒数硬切」不符；卡米拉 81.73–139.94s（约 58 秒）就会被切成整 15 秒块。11/29 笔记已把「在 15s 上限内尽量落在更靠近呼吸点」列为后续。本夜补这一块。无新曲风。11/30 没有代码迭代（仅有一条已失败的梅林远景/整首定时任务）。

**验收标准**：见 docs/superpowers/specs/2026-12-01-mv-vocal-breath-snap-design.md（findBreathPoints 从能量 hops 取突出安静谷的结束时刻，以及短于 2 秒的非人声空隙终点；planVocalCoverageSegments 在必须按上限切开时，于 (packStart+minSnapSec, packStart+maxSegmentSec] 内取最晚呼吸点，cutReason 为 breath-snap；没有候选则仍硬切并标 max-duration；不传 breathPoints/hops 时行为与 11/29 完全一致；CLI mv-vocal-plan --hops-json 与 mv-cut --vocal-map 同时提供 --hops-json 时传入 hops；库不引入 node:）。

**完成**
- lib/mv-vocal-coverage.mjs：findBreathPoints、规划器贴呼吸点（默认 minSnapSec=4、minProminenceDb=6）
- cutReason 增加 breath-snap；d.ts 同步
- CLI mv-vocal-plan / mv-cut 把 hops 传给规划器
- 测试 scripts/test-mv-vocal-coverage.mjs 扩展已接入 npm test

**验证**：npm test 全绿（exit 0），含扩展后的 test-mv-vocal-coverage。无呼吸点时卡米拉夹具仍是 18 段；40 秒纯人声硬切 15/30 的既有断言不变。合成 hops 在 14.25 / 28.75 处有能量谷时，切点贴到这两处而不是 15/30。

**15s 口型试片**：今晚**跳过**，0 积分消耗。人声与近脸门禁仍可沿用已验证的卡米拉源曲 176–186s 摘录（10.00s，活跃比 0.425）+ 泳装 ref-crop 近脸，提示词已是 folk-solo v4。只读查询 RunningHub NORMAL 钱包 remainPoint=57.56（remainCoins=0，remainMoney=-0.0130），低于口型预检 10s 门槛 103 积分，未上传、未创建任务。余额与 11/26 试片后至 11/29 预检时一致。本夜未改走梅林本地试片：11/29 凌晨用户曾要求先不要停掉当时占用显卡的进程，完整 SelfLift 重跑改期；11/30 01:00 的「远景样片 + SelfLift 整首重跑」定时任务已失败（01:07），原因尚未在本夜排查。为避免在情况不明时启动 ComfyUI 占卡，本夜只做了仓库迭代。

**下一晚**：钱包达到 103 积分后再用 v4 提示词跑同一 10s 人声窗，检查话筒支架是否还出现，并用 mv-lipsync-qc 记录近脸覆盖；用卡米拉能量 hops 重跑 81.73–139.94s 这一段超长人声，确认呼吸点是否把 15s 硬切拆开，供梅林整首重跑使用；排查并视情况重试 11/30 未完成的远景小脸样片与 18 段 SelfLift 整首（显卡空闲、凌晨再跑）；可选：MV 页导入 vocal-map；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。

# 2026-11-29 00:00 Asia/Shanghai — 按人声/伴奏覆盖自动切段（无人声闭口）

**模块**：MV / 口型流程优化。11/28 梅林 SelfLift 三段成片被用户否决：切点按显存而不是人声/伴奏划分，口型对不上原曲，而且没有人声时嘴巴还在动。仓库已有按歌词句界分段的 planLyricPhraseSegments，但没有完整歌词、只有人声活跃图时，无法排出「人声近景对口型 / 伴奏远景闭口不对脸」的切段。本夜补这一块。无新曲风。

**验收标准**：见 docs/superpowers/specs/2026-11-29-mv-vocal-coverage-design.md（planVocalCoverageSegments：至少 2 秒的无人声区为 instrumental-wide，direction 含闭口且不对脸；短于 2 秒的空隙并入相邻人声段；连续人声超过 15 秒且没有呼吸空隙才按上限切开并标记 cutReason max-duration；regionsFromEnergyHops / regionsFromVocalMap 无 node:；CLI mv-vocal-plan；mv-cut 省略 --cuts 且提供 --vocal-map、无 --lyrics 时走该规划器；共用 instrumentalCoverageNote 补上闭口约束）。

**完成**
- lib/mv-vocal-coverage.mjs：planVocalCoverageSegments、regionsFromVocalMap、regionsFromEnergyHops
- instrumentalCoverageNote() 改为「不对歌手脸；嘴巴自然闭合，不要做演唱口型」
- CLI mv-vocal-plan --map|--hops-json，以及 mv-cut --vocal-map
- 夹具 examples/mv-vocal-map-camilla.json（2026-11-28 卡米拉能量图）
- 测试 scripts/test-mv-vocal-coverage.mjs 已接入 npm test

**验证**：npm test 全绿（exit 0），含新的 test-mv-vocal-coverage 与既有 test-mv-lyric-segments。用卡米拉夹具跑 mv-vocal-plan 得到 18 段：前奏 0–7.010s、181.900–185.120s（3.22s）与尾奏 214.920–223.360s 为伴奏远景闭口段；其余 15 段为人声近景，均不超过 15s；短于 2s 的呼吸空隙不单独成段。规划结果副本写在 /workspace/camilla-beach-mv/selflift-2026-11-27/vocal-coverage-plan-2026-11-29.json，供 01:00 梅林整首重跑使用（若显存需要更短，可把 --max-segment 调到 12）。

**15s 口型试片**：今晚**跳过**，0 积分消耗。人声与近脸门禁仍可沿用已验证的卡米拉源曲 176–186s 摘录（10.00s，活跃比 0.425）+ 泳装 ref-crop 近脸，提示词已是 folk-solo v4。00:13 Asia/Shanghai 只读查询 RunningHub NORMAL 钱包 remainPoint=57.56（remainCoins=0，remainMoney=-0.0130），低于口型预检 10s 门槛 103 积分，未上传、未创建任务。余额与 11/26 试片后、11/27 与 11/28 预检时一致。本夜未改走梅林本地试片，以免占用显卡、影响已约在 01:00 Asia/Shanghai 的整首 MV 修正重跑。

**下一晚**：钱包达到 103 积分后再用 v4 提示词跑同一 10s 人声窗，检查话筒支架是否还出现，并用 mv-lipsync-qc 记录近脸覆盖；可选把 11/26 像素幻想 10s / 69.53 写入计费观测（低于现有最高费率 8.228，不会降低门槛）；01:00 梅林重跑应使用本夜人声覆盖切段（伴奏段闭口不对脸，成片封装原曲）；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。可选后续：MV 页导入 vocal-map、以及超长连续人声在 15s 上限内尽量落在更靠近呼吸点的位置。

# 2026-11-28 00:00 Asia/Shanghai — 口型试片成片近脸覆盖 QC

**模块**：MV / 口型流程优化。输入门禁（人声活跃比、近脸参考、按时长计积分预检）和锁定词（身份/场景/话筒支架）已齐，但成片仍靠人工抽帧或云端视频模型目检：11/22 迅风试片口型能对上却是中景；11/26 像素幻想约 7/10 秒是特写，视频模型 QC 又因 resource_exhausted 失败。本夜补可重复的成片近脸覆盖检查。无新曲风。

**验收标准**：见 `docs/superpowers/specs/2026-11-28-mv-lipsync-qc-design.md`（`assessOutputFrameCloseUp` 忽略生成帧路径里的 close-up/ref-crop 提示，只认 `faceHeightRatio >= 0.25` 或竖幅 + `centerSkinFraction >= 0.18`；人声默认至少 3 帧且近脸占比 ≥ 0.6，否则 `MISSING_FRAMES` / `LOW_CLOSEUP_COVERAGE`；伴奏/无人声不要求近脸；库不引入 node:；CLI `mv-lipsync-qc --frames-json`）。

**完成**
- `lib/mv-lipsync-qc.mjs`：`assessOutputFrameCloseUp` + `planLipsyncQc`（默认 `minCloseUpRatio=0.6`、`minFrames=3`、`purpose=vocal`）
- CLI `mv-lipsync-qc --frames-json`：不通过时 exit 1
- 测试 `scripts/test-mv-lipsync-qc.mjs` 已接入 `npm test`

**验证**：`npm test` 全绿（exit 0），含新的 `test-mv-lipsync-qc`。用 11/26 试片的抽帧结论（0–2s/6–9s 近脸、3–5s 半身，7/10）走 `planLipsyncQc` 可通过；整段中景样本会被 `LOW_CLOSEUP_COVERAGE` 拦住。本夜未做自动抽帧或人脸检测。

**15s 口型试片**：今晚**跳过**，0 积分消耗。人声与近脸门禁沿用已验证的卡米拉源曲 176–186s 摘录（10.00s，活跃比 0.425）+ 泳装 `ref-crop` 近脸，提示词已是 folk-solo v4。00:36 Asia/Shanghai 只读查询 RunningHub NORMAL 钱包 remainPoint=57.56（remainCoins=0，remainMoney=-0.0130），低于口型预检 10s 门槛 103 积分，未上传、未创建任务。余额与 11/26 试片后、11/27 预检时一致。本夜未改走梅林本地试片，以免占用显卡、影响已约在 01:00 Asia/Shanghai 的分段整首 MV 续跑。

**下一晚**：钱包达到 103 积分后再用 v4 提示词跑同一 10s 人声窗，检查话筒支架是否还出现，并用 `mv-lipsync-qc` 记录近脸覆盖（需提供每帧 `faceHeightRatio` / 肤色信号）；可选把 11/26 像素幻想 10s / 69.53 写入计费观测（低于现有最高费率 8.228，不会降低门槛）；自动抽帧+几何探测可作后续；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。01:00 的梅林分段整首续跑是另一条定时任务，不在本夜范围。

# 2026-11-27 00:00 Asia/Shanghai — 禁止凭空生成话筒支架

**模块**：MV / 人物一致性与口型流程。11/26 像素幻想试片已保住白天海边与木吉他，紧近脸也没有再掉回室内暗舞台灯，但画面右侧仍出现了参考图里没有的话筒支架。既有 sceneLockText 只禁止在有吉他时「改成手持麦克风」，民谣 v3 特写镜头也没点名支架。本夜收紧道具锁定。无新曲风。

**验收标准**：见 `docs/superpowers/specs/2026-11-27-mv-no-invented-mic-design.md`（有场景时 sceneLockText 含 microphone stand / boom arm / mic hardware / 话筒支架，以及「除非场景参考中可见」；无场景仍为空；folk-solo/duo 升至 v4，唱词特写与全体 continuity 禁止发明话筒支架，无人声段仍不加面部特写留背景句；库不引入 node:；不改钢琴/摇滚/电音/说唱）。

**完成**
- `lib/mv-character-consistency.mjs`：`buildSceneLockText` 追加禁止凭空添加麦克风、话筒支架、吊杆或其他话筒器材
- `lib/mv-prompt.mjs`：新增 `FOLK_NO_INVENTED_MIC`，写入特写 hold/camera tail 与 folk-solo/duo continuity；模板版本 `folk-solo-ref2va-v4` / `folk-duo-ref2va-v4`
- 标准文档同步；测试扩展已接入 `npm test`

**验证**：`npm test` 全绿（exit 0），含扩展后的 `test-mv-character-consistency` / `test-folk-mv-prompt` / `test-folk-duo-mv-prompt`。

**15s 口型试片**：今晚**跳过**，0 积分消耗。人声与近脸门禁已通过：卡米拉源曲 176–186s 摘录（10.00s，活跃比 0.425）+ 泳装 `ref-crop` 近脸。00:24 Asia/Shanghai 只读查询 RunningHub NORMAL 钱包 remainPoint=57.56（remainCoins=0，remainMoney=-0.0130），低于口型预检 10s 门槛 103 积分，`planLipsyncPreflight` 返回 INSUFFICIENT_COINS，未上传、未创建任务。余额与 11/26 试片后一致。本夜未改走梅林本地试片，以免占用显卡、影响已约在 02:00 Asia/Shanghai 的整首 MV 重跑。

**下一晚**：钱包达到 103 积分后再用本夜 v4 提示词跑同一 10s 人声窗，检查话筒支架是否还出现；可选把 11/26 像素幻想 10s / 69.53 写入计费观测（低于现有最高费率，不会降低门槛）；积分不足时再考虑梅林短试片（整首任务已另约 02:00）；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。

# 2026-11-26 00:00 Asia/Shanghai — 口型试片按实际时长计门槛

**模块**：MV / 口型流程优化（计费预检）。11/25 已备好 folk-solo v3 提示词与 10s 人声窗，但预检仍按 15s 门槛 146 积分拦截（当时钱包 132.36）。库虽接受 `durationSec`，`planLipsyncPreflight` / CLI 未传入选出的窗口时长，文案也写死「15s」；11/24 像素幻想 10s / 82.28 观测也还没入库。本夜补这两处。无新曲风。

**验收标准**：见 `docs/superpowers/specs/2026-11-26-mv-lipsync-duration-budget-design.md`（种子含 11/24 task `2124900188027047937`；像素幻想取最高观测费率 8.228 积分/秒 ×1.25；15s 门槛 155、10s 门槛 103、15+7.5s 预估 233；预检继承 `trialPlan.durationSec` / `audio.durationSec`；文案使用实际时长；CLI `--duration 10` + 132.36 积分应 go）。

**完成**
- `lib/mv-rh-cost-calibrate.mjs`：写入 11/24 像素幻想 10s / chargedPoint 82.28 种子观测
- `lib/mv-lipsync-preflight.mjs`：`planLipsyncPreflight` 默认使用试片窗口时长；余额文案改为「单次 10s/15s 试片门槛」
- 测试与 design/plan 已更新并接入 `npm test`

**验证**：`npm test` 全绿（exit 0），含更新后的 `test-mv-rh-cost-calibrate` / `test-mv-lipsync-preflight`。

**15s 口型试片**：已跑 **1 次成功**（无技术重试）。人声门禁通过：卡米拉源曲 176–186s 摘录（10.00s，活跃比 0.425）+ 泳装 `ref-crop` 近脸，folk-solo v3 提示词注入身份锁定 + 特写场景锁定。工作流：像素幻想 MiniMaxH3ReferenceToVideo `2087128116820013058`，taskId `2125623468555993090`。钱包 127.09→57.56 积分，实扣 chargedPoint 69.53（settleMode=POINT，两路输出只扣一次，约 6.953 积分/秒，低于 11/24 的 8.228，不抬高最高费率门槛）。若仍按 15s / 155 预检会跳过；按时长预检 10s 门槛为 103，127.09 ≥ 103 才提交。成片已封装原曲摘录音轨：`/workspace/camilla-beach-mv/nightly-lipsync/2026-11-26/Camilla-nightly-2026-11-26-pixel-fantasy-swimsuit-176-186-origmux.mp4`（1280×736，10.00s）。1 fps 抽帧：约 0–3s 与 6–10s 是面部特写，约 3–6s 是半身弹唱可见木吉他；**全部抽帧背景都是白天海边（海水、沙滩、蓝天），紧近脸没有再掉回室内暗舞台灯**，银发与五官前后一致，多帧开口。右侧仍出现话筒支架（参考图里没有），吉他在中景段保留。视频模型 QC 因 resource_exhausted 未跑成，细对口型请看成片。

**下一晚**：本夜试片后余额 57.56，低于 10s 门槛 103，云端试片需先补积分；可用梅林本地工作流按歌词再跑一段；可选把本夜 10s / 69.53 写入观测（低于现有最高费率，不会降低门槛）；继续抑制参考中没有的麦克风；open PR 合并卫生仍在（11/15 起分支多为 compare 链接）。

# 2026-11-25 00:00 Asia/Shanghai — 特写镜头也锁定场景

**模块**：MV / 人物一致性与口型流程。11/24 像素幻想试片在中景保住了白天海边和木吉他，但紧近脸（约 0–3s、7–10s）又掉回偏暗室内舞台灯。既有 sceneLockText 禁止另造灰幕舞台，却没点名面部大特写的背景仍须是同一场景；民谣 v2 特写镜头只写锁机位与口型。本夜收紧特写场景锁定。无新曲风。

**验收标准**：见 `docs/superpowers/specs/2026-11-25-mv-closeup-scene-lock-design.md`（有场景时 sceneLockText 含 tight facial close-ups / 面部大特写、soft-focus / 可虚化、theatrical stage lighting / 舞台灯、black void / 黑底；无场景仍为空；folk-solo/duo 升至 v3，唱词特写须写背景留下参考场景，无人声段不加这句；库不引入 node:）。

**完成**
- `lib/mv-character-consistency.mjs`：`buildSceneLockText` 追加特写背景条款
- `lib/mv-prompt.mjs`：`FOLK_CLOSEUP_SCENE_HOLD` 写入民谣独唱/双人唱词镜头；模板版本 `folk-solo-ref2va-v3` / `folk-duo-ref2va-v3`
- 标准文档同步；测试扩展已接入 `npm test`

**验证**：`npm test` 全绿（exit 0），含扩展后的 `test-mv-character-consistency` / `test-folk-mv-prompt` / `test-folk-duo-mv-prompt`。

**15s 口型试片**：今晚**跳过**，0 积分消耗。人声与近脸门禁已通过：卡米拉源曲 176–186s 摘录（10.03s，活跃比 0.425）+ 泳装 `ref-crop` 近脸（335×357，score 0.85），场景原图为海边泳装吉他。提示词已按 folk-solo v3 生成并注入身份锁定 + 特写场景锁定，工作流预定像素幻想 `2087128116820013058`。00:07 Asia/Shanghai 只读查询 RunningHub NORMAL 钱包 remainPoint=132.36（remainCoins=0，remainMoney=-0.0130），低于口型预检 15s 门槛 146 积分（按实扣校准），`planLipsyncPreflight` 返回 INSUFFICIENT_COINS，未上传、未创建任务。较 11/24 试片后的 242.99，期间余额已减少约 110.63，原因未在本夜核验。

**下一晚**：钱包达到 146 积分后再用今晚已备好的 v3 提示词跑同一 10s 人声窗，检查紧近脸是否还掉回室内暗背景；可选把 11/24 像素幻想 10s / 82.28 写入计费观测；梅林在本夜检测为在线，可用本机工作流先跑一段完整曲（完整原曲仍在梅林）；open PR 合并卫生仍在（11/15 起分支只有 compare 链接）。

## 2026-11-24 00:00 Asia/Shanghai — 近脸裁切后的场景锁定

**模块**：MV / 人物一致性与口型流程。11/23 泳装近脸试片保住了银发与泳衣，但迅风自动版没有 prompt 节点，海边和吉他变成了室内灰幕舞台和麦克风。人物包只写锁脸词；beach 文件名未标 role 时也不会分成 scene；只传裁切图时原图场景会丢掉。本夜补场景锁定，并用可写 prompt 的像素幻想跑口型试片。无新曲风。

**验收标准**：见 `docs/superpowers/specs/2026-11-24-mv-scene-lock-design.md`（beach/海边文件名分类为 scene，newface-beach B 仍是近脸；sourcePath/croppedFrom 自动带回场景；sceneLockText 点名 Picture N 并禁止室内灰幕/无依据换麦克风；裁切近脸且无场景时告警；锁词插在 overall_soundscape 之前；库无 node:）。另修 `generateFullMv` 成功提示误写「币」。

**完成**
- `lib/mv-character-consistency.mjs`：海边文件名分类、裁切原图回挂为 scene、`sceneLockText`、裁切无场景告警、`appendIdentityLockToPrompt` 第三参
- 透传到 `planMvCharacterPackUi`、`mv-cut`、MV 页 `buildPackedPrompt`
- `formatGenerateFullMvSuccessNotice`：积分账户写「积分」，纯币账户仍写「币」
- 测试扩展已接入 `npm test`

**验证**：`npm test` 全绿（exit 0），含扩展后的 `test-mv-character-consistency` / `test-mv-character-pack-ui` / `test-mv-generate-ui-preflight`。

**15s 口型试片**：已跑 **1 次成功**（无技术重试）。人声门禁沿用已验证的卡米拉源曲 176–186s 摘录（活跃比 0.425）。人物主参考为昨夜同一张泳装 `ref-crop`，原图作场景，提示词走 folk-solo v2 并注入身份锁定 + 场景锁定。工作流：像素幻想 MiniMaxH3ReferenceToVideo 2087128116820013058（可写 prompt；迅风自动版仍无 prompt 字段），taskId 2124900188027047937。钱包 325.27→242.99 积分，实扣 chargedPoint 82.28（settleMode=POINT，两路输出只扣一次，约 8.228 积分/秒）。成片已封装原曲摘录音轨：/workspace/camilla-beach-mv/nightly-lipsync/2026-11-24/Camilla-nightly-2026-11-24-pixel-fantasy-swimsuit-176-186-origmux.mp4（1280×736，10.00s）。抽帧（1 fps）：约 0–3s 与 7–10s 是近脸，背景偏暗舞台灯；约 4–6s 明确是白天海边，可见木吉他和浅绿色泳衣，没有麦克风。银发与五官前后一致，多帧开口。镜头按民谣 v2 三拍切了景别，不是整段完全锁死。视频模型 QC 因 resource_exhausted 未跑成，细对口型请看成片。

**下一晚**：收紧特写镜头的场景锁定，避免近脸段落掉回室内暗背景；可选把本夜像素幻想 10s / 82.28 写入计费观测（约 8.228/秒，会抬高该工作流门槛）；open PR 合并卫生仍在（11/15 起分支只有 compare 链接）。

## 2026-11-23 00:00 Asia/Shanghai — MV 页导入歌词并按语句分段

**模块**：MV / 切镜流程（口型与覆盖流程优化）。11/22 已把 folk-solo/duo 升到 v2，并让 CLI `mv-cut --lyrics` 按语句自动分段；页面仍只有「智能建议切点」，不能导入歌词，也不会写入近景/远景笔记和 `phraseEndsSec`。本夜把同一 planner 接到 MV 页。无新曲风。

**验收标准**：见 `docs/superpowers/specs/2026-11-23-mv-lyric-import-ui-design.md`（空时长/非法 JSON/无时间轴失败；2–6s 与 10–14s 两句在 16s 曲上切点 `[2,6,10,14]` 且唱词 lead、空档 wide；trim 30–46 切点平移为绝对时间；单句超过 15s 失败且 cuts 为空；UI 库无 `node:`；页面按钮、JSON 文件选择、`SegmentNote` 与项目恢复保留 `phraseEndsSec` / `coverage`）。

**完成**
- `lib/mv-lyric-import-ui.mjs`（+ d.ts）：`parseLyricImportText`、`planMvLyricImportUi`；有 trim 时先平移歌词再调用已有 `planLyricPhraseSegments`，返回绝对时间切点
- `app/mv/page.tsx`：波形栏「导入歌词并按语句分段」；失败只提示不改切点；成功写入切点与近景/远景笔记并进入撤销栈；`SegmentNote` 增加可选 `coverage` / `phraseEndsSec`，生成提示词时可供 folk v2 按句界切镜
- 测试 `scripts/test-mv-lyric-import-ui.mjs` 接入 `npm test`

**验证**：`npm test` 全绿（exit 0），含新的 `test-mv-lyric-import-ui` 以及既有 `test-mv-lyric-segments` / `test-mv-cut-ui-precheck` / `test-folk-mv-prompt`。

**15s 口型试片**：已跑 **1 次成功**（无技术重试）。人声门禁通过：卡米拉源曲 176–186s 摘录（活跃比 0.425）。全身泳装吉他参考图未过近脸门禁，故从同一张图裁出 `ref-crop` 作人物主参考，全图作场景。工作流：迅风幻影自动版 2089048490512052225，taskId 2124537007215693826。钱包 400.02→325.27 积分，实扣 chargedPoint 74.75（settleMode=POINT，约 7.475 积分/秒）。成片已封装原曲摘录音轨：/workspace/camilla-beach-mv/nightly-lipsync/2026-11-23/Camilla-nightly-2026-11-23-xunfeng-swimsuit-176-186-origmux.mp4（1056×608，10.00s）。抽帧：银发绿泳衣近景手持麦克风演唱，多数帧开口，人脸与发型稳定；场景未保住海边/吉他，变成室内舞台灰幕。完整原曲文件本机已不在，只用了该 10s 人声摘录。

**下一晚**：按今晚泳装近脸试片反馈收紧构图或锁机位；可选把「导入歌词一键分段」的结果预览到分段列表；`generateFullMv` 成功 notice 仍有一处写「币」；open PR 合并卫生（11/15 起分支只有 compare 链接）。


# Iteration Notes

## 2026-11-22 11:00 Asia/Shanghai — 民谣唱词锁机位 + 按歌词语句分段选模板

**模块**：MV / 民谣提示词模板与切段。用户确认 11/22 迅风试片口型能对上，但要求唱歌时镜头固定、多加人脸近景、没歌词可用远景，并按语句合理选模板。

**完成**
- 民谣独唱/双人模板升级到 `folk-solo-ref2va-v2` / `folk-duo-ref2va-v2`：唱词段完全锁死机位，面部近景与半身弹唱合理搭配，唱词中不再排场地远景；无人声仍只走远景或琴弦
- 新增 `lib/mv-lyric-segments.mjs`：按歌词时间轴自动分段、打包不超过 15 秒且不在句中切开，≥2 秒空档作为远景段，并回填 `kind` / `shotType` / `coverage` / `phraseEndsSec`
- `mv-cut` 省略 `--cuts` 且提供 `--lyrics` 时走自动分段；仅有切点和歌词时也可回填笔记
- 修改文档：`docs/2026-11-22-folk-lyric-segments-and-locked-coverage.md`

**验证**：`npm test`（含 `test-folk-mv-prompt`、`test-folk-duo-mv-prompt`、`test-mv-lyric-segments`、`test-mv-cut-apply`）。

**下一晚**：用用户提供的海边泳装吉他参考图，按歌词段落生成民谣独唱；MV 页的「导入歌词一键分段」尚未做。


## 2026-11-22 00:18 Asia/Shanghai — RunningHub 积分预估按实扣 chargedPoint 校准

**模块**：MV / 流程优化（计费预估）。昨夜门禁已改认 `remainPoint` / `chargedPoint`，但 24 分/秒估算仍沿用币时代 15s 试片（312/356 币 ≈ 23.7/秒）。同日一笔像素幻想 MiniMaxH3ReferenceToVideo（`2087128116820013058`，task `2124001118332866561`，15s）实扣 `chargedPoint` 116.28，钱包差额一致，约 7.752 积分/秒。本夜按观测费率加 1.25 安全边际校准 POINT 预估；无匹配观测时仍回退 24/秒与口型 400。不发明币↔积分汇率，不改 24/400 常量值。无新曲风、无 RH 付费。

**验收标准**：见 `docs/superpowers/specs/2026-11-22-mv-rh-cost-calibrate-design.md`（seed 116.28/15=7.752，×1.25→9.69，15s 门槛 146，15s+7.5s 合计 219；无 workflowId 或迅风无观测仍 24/400/540；像素幻想+积分 219 放行 / 218 拦截，口型 146 放行 / 145 拦截；显式 `coinsPerSec` / `minCoins` 覆盖校准；纯币账户+像素幻想仍 24；同一 taskId 去重；`observationFromSettledJob` 优先 chargedPoint；校准库无 `node:`；既有 24/540/400 断言不改且保持绿色；CLI 与 MV 页透传当前 workflowId）。

**完成**
- `lib/mv-rh-cost-calibrate.mjs`（+ d.ts）：seed 一条 2026-11-21 像素幻想观测（两输出只记一次）；`appendCostObservation` / `observationFromSettledJob` / `resolveMvCostPerSec` / `resolveLipsyncMinCost`；费率取 `max(cost/durationSec) * 1.25`，不平均
- 生成预检在未传 `coinsPerSec` 且有 `workflowId` 时按账户可消费单位校准，并在 `estimate` 上挂 `source` / `observationCount` / `maxObservedPerSec`；UI 标签仅在 `source === 'calibrated'` 时写「按实扣校准」
- 口型预检在未传 minCoins 且有 workflowId（可取自 trialPlan.workflowId）时校准门槛；校准 reason 含门槛与「按实扣校准」。同夜试片后补上迅风 seed（10s / 77.05），15s 门槛改为 145；未知工作流仍回退 400
- `lib/mv-cloud-generate.mjs` 把实际/默认 `workflowId` 传入预检；`app/mv/page.tsx` 把 `cloudWorkflowId` 透传到现有 UI 预检调用，无页面重设计
- 测试 `scripts/test-mv-rh-cost-calibrate.mjs` 接入 `npm test`

**验证**：`npm test` 全绿（exit 0），含新的 `test-mv-rh-cost-calibrate` 以及未改断言的 `test-mv-lipsync-preflight` / `test-mv-generate-preflight` / `test-mv-generate-ui-preflight`。

**15s 口型试片**：已跑 **1 次成功**（无技术重试）。选段为人声门禁通过的卡米拉源曲 176–186s（目标约 15s，可靠窗口 10s，活跃比 0.425；未向两侧扩以免混入间奏）。人物参考 still-B 胸像近脸通过，场景参考 still-A。工作流：迅风幻影自动版 2089048490512052225，taskId 2124176812794929154。钱包 1158.16→1081.11 积分，实扣 chargedPoint 77.05（settleMode=POINT，约 7.705 积分/秒，与像素幻想 7.752 接近）。成片已封装原曲：/workspace/camilla-beach-mv/nightly-lipsync/2026-11-22/Camilla-nightly-2026-11-22-xunfeng-176-186-origmux.mp4（1056×608，10.00s）。抽帧：银发白衫海边舞台中景演唱，6 帧里 5 帧开口、1 帧（约 8s）低头闭口，人脸与造型稳定；成片是中景而非嘴唇特写。视频模型 QC 因 resource_exhausted 未跑成，口型是否逐字对齐请看成片。同夜已把该迅风观测写入 seed：15s 校准门槛 145，15s+7.5s 预估 218。

**下一晚**：看用户对今晚迅风成片口型/中景构图的反馈；generateFullMv 成功 notice 仍有一处写「币」（共享预估标签已写「积分」）。open PR 合并卫生（11/15 起分支只有 compare 链接）。

## 2026-11-21 10:22 Asia/Shanghai — RunningHub 积分余额接入钱包解析、门禁与费用记录

**模块**：MV / 流程优化（计费单位）。官方账户查询接口未换，但已单独返回 `remainPoint`（积分）与任务 `chargedPoint`；仓库仍只读 `remainCoins` / `consumeCoins`，积分账户在币为 0 时会被门禁误拦。本夜把门禁和页面改成认积分，费用优先记实扣积分。无新曲风、无 RH 付费。

**验收标准**：见 `docs/superpowers/specs/2026-11-21-mv-rh-points-billing-design.md`（官方形账户解析 remainPoint；coins=0 且 points=1939.39 口型预检放行；points=0 拦截且文案含 0/400/积分；2 段 15s+7.5s @ 24/秒 = 540，points=540/coins=0 放行，points=539/coins=99999 仍拦；`mapUiAccount` 透传 points；`pickRhJobCost` 优先 chargedPoint；错误码仍用 `INSUFFICIENT_COINS`；UI 库无 `node:`）。

**完成**
- `normalizeRhAccount` / `rhSpendable`：解析可选 `remainPoint`（缺失不加 0）；可消费余额在积分在场（含 0）时只用积分，否则回退币；禁止相加
- 口型与生成/UI 预检共用该规则；走积分时用户可见 reason / 预估标签写「积分」；24 币/秒估算公式不变
- `vite-plugins/runninghub.ts` 透传 `points`；`app/mv/page.tsx` 页头与历史在积分是当前余额时显示「积分」；`mapUiAccount` 把 points 映到 remainPoint
- `pickRhJobCost`：优先 `chargedPoint`，否则 `consumeCoins`，仍写入已有 `costCoins` / `consumeCoins` 字段；云端摘要带 remainPoint

**验证**：`npm test` 全绿（exit 0），含扩展后的 `test-mv-lipsync-preflight` / `test-mv-generate-preflight` / `test-mv-generate-ui-preflight`。

**15s 口型试片**：今晚**跳过**，0 积分 / 0 币消耗。本夜按任务要求不提交任何付费任务。门禁现已认积分：若钱包 `remainPoint` ≥ 400（即便 remainCoins=0），预检可放行。24/秒预估与积分是否 1:1 尚未用实跑 `chargedPoint` 核对。

**下一晚**：用积分跑 15s 试片（prep → preflight → 默认迅风或已批准的像素幻想 → finalize 封装原曲），并对照 `chargedPoint` 校准估算 / open PR 合并卫生（11/15 起分支只有 compare 链接）。

## 2026-11-21 00:00 Asia/Shanghai — MV 页人物一致性包预检与应用

**模块**：MV / 人物一致性（流程优化）。按 2026-11-07 用户优先级：流程优化与对口型/人物一致性优先于新曲风。CLI `mv-character-pack` / `mv-cut` 已强制近脸锁脸并注入 identity lock，但 MV 页主路径仍按上传顺序取图、不写锁脸词；一致性核心库还带 `node:`，不能直接进页面。本夜把组包接到参考图栏与提示词/云端提交，并把核心库改成浏览器可导入。无新曲风、无 RH 付费。

**验收标准**：见 `docs/superpowers/specs/2026-11-21-mv-character-pack-ui-design.md`（NO_ASSETS / MISSING_FACE_LOCK / still-B 通过且近脸在前并写入锁脸词 / `role` 可覆盖普通文件名 / label 文案 / 核心库与 UI 库无 `node:` 且不导入 `mv-lipsync-prep.mjs` / 页面 import 与四道硬门禁 / `normalizeRefPath` 收拢 `..`）。

**完成**
- `lib/mv-face-closeup.mjs`：抽出 `assessFaceCloseUpRef`；`mv-lipsync-prep.mjs` 再导出，既有测试不改调用点
- `lib/mv-character-consistency.mjs` 去掉 `node:` 与对 `mv-lipsync-prep` 的导入；`listCharacterRefPaths` 迁到 `lib/mv-character-consistency-fs.mjs`（仅 CLI/测试使用）
- `lib/mv-character-pack-ui.mjs`（+ d.ts）：`planMvCharacterPackUi` / `formatMvCharacterPackLabel` / `CHARACTER_REF_ROLE_LABELS`，委托已有 `applyCharacterPackToAssets`
- `app/mv/page.tsx`：参考图栏显示一致性标签、角色下拉、「按一致性包整理顺序」；生成提示词用排序后素材并 `appendIdentityLockToPrompt`；`generatePrompts` / `generateFullMv` / `enqueueGeneration` / `generateCloud` 硬门禁；导出与云端 pictures 同步用打包后顺序，避免 Picture N 对不上锁脸词
- 测试 `scripts/test-mv-character-pack-ui.mjs` 接入 `npm test`

**验证**：`npm test` 全绿（exit 0），含新测试 `test-mv-character-pack-ui ok`，以及 `test-mv-character-consistency` / `test-mv-lipsync-prep` / `test-mv-cut-ui-precheck`。

**15s 口型试片**：今晚**跳过**，0 币消耗。00:1x Asia/Shanghai 只读查询 RunningHub NORMAL 钱包 remainCoins=0、remainMoney=-0.013，低于 400 币门槛。人声门禁可用：bot 附件卡米拉源曲 176–186s（活跃比 0.425）+ still-B 胸像通过近脸门禁 + 默认迅风幻影自动版；因钱包不足未提交。

**下一晚**：钱包有币则 15s 试片（prep → preflight → 默认迅风提交 → finalize 封装原曲）/ open PR 合并卫生（11/15 起分支只有 compare 链接）。

## 2026-11-20 00:00 Asia/Shanghai — MV 页云端生成预算预估与硬门禁

**模块**：MV / 流程优化（与昨夜 `mv-generate` 同一预算公式）。昨夜 `planMvGeneratePreflight` 已拦住 CLI `mv-generate --watch` 的上传/create，但 MV 页「一键云端出完整 MV」只切段+生成提示词且 notice 不带预估币数；真正付费路径 `enqueueGeneration` → `generateCloud` → POST `/api/local/runninghub/jobs` 仍可在钱包不足或输入不全时入队并提交。本夜把同一预检接到页面展示与两道硬门禁。无新曲风、无 RH 付费。

**验收标准**：见 `docs/superpowers/specs/2026-11-20-mv-generate-ui-preflight-design.md`（2 段 15s+7.5s 默认 24 币/秒 → 540；缺 prompt / 无图 / 段>15s 对应 code；`{ coins: 0 }` → `INSUFFICIENT_COINS`；余额=预估且输入齐全 → `go:true`；account 缺省 → `NO_ACCOUNT`；indexes 子集只计那些段；`mapUiAccount({ coins: 0, walletBalance: "-0.013" })` 可 normalize 为 remainCoins=0；UI 库无 `node:`；页面确实 import）。

**完成**
- `lib/mv-generate-ui-preflight.mjs`（+ d.ts）：`mapUiAccount` / `buildMvGenerateUiManifest`（段音频占位 `ui://segment-audio`，避免内存 buffer 被判 `MISSING_AUDIO`）/ `planMvGenerateUiPreflight`（委托已有预检，不重写公式）/ `formatMvGenerateEstimateLabel`
- `app/mv/page.tsx`：工具栏与云端批量 footer 显示预估；`generateFullMv` 成功 notice 附带全部段预估币数；`refreshRhAccount` 返回账户；`enqueueGeneration` 入队前刷新余额并硬拦；`generateCloud` 第一次 jobs POST 前同样预检（重试也拦）。本地批量不显示币门禁。
- 测试 `scripts/test-mv-generate-ui-preflight.mjs` 接入 `npm test`

**验证**：`npm test` 全绿（exit 0），含新测试 `test-mv-generate-ui-preflight ok`。

**15s 口型试片**：今晚**跳过**，0 币。00:0x Asia/Shanghai 只读查询 RunningHub NORMAL 钱包 remainCoins=0、remainMoney=-0.0130，低于 400 币门槛。可用素材不变（卡米拉海边吉他 MV 0–15s 人声段 + still-B 胸像 + 迅风幻影自动版）。

**下一晚**：钱包有币则 15s 试片（prep → 默认迅风提交 → finalize 封装原曲）/ open PR 合并卫生（11/15 起分支只有 compare 链接）。


## 2026-11-19 00:00 Asia/Shanghai — mv-generate 云端整片提交前硬门禁（输入完整性 + 钱包预估）

**模块**：MV / 流程优化 + RH 加固（与口型试片同一提交通道）。昨夜 `mv-lipsync-preflight` 只管 15s 试片；整片入口 `runMvGenerate --watch` 查了余额却不用，钱包不足要等第 1 段 create 回 605 才知道；每段 prompt 缺失只在循环里检查，第 3 段缺 prompt 时前两段已扣币（连环烧币）。本夜把门禁前移到任何上传之前。无新曲风、无 RH 付费。

**验收标准**：见 `docs/superpowers/specs/2026-11-19-mv-generate-preflight-design.md`（估算 24 币/秒、缺时长按 15s；`MISSING_PROMPT`/`MISSING_AUDIO`/`MISSING_PICTURE`/`SEGMENT_TOO_LONG`/`NO_SEGMENTS`/`NO_PICTURES`；`INSUFFICIENT_COINS`/`NO_ACCOUNT`；`--watch` 失败时上传/创建零调用；dry-run 写 `generate-preflight.json`；库无 `node:` 依赖）。

**完成**
- `lib/mv-generate-preflight.mjs`（+ d.ts）：`estimateMvGenerateCoins` / `validateMvGenerateInputs` / `planMvGeneratePreflight`（复用 `normalizeRhAccount`）
- `lib/mv-cloud-generate.mjs`：`runMvGenerate` 上传前两道硬门禁（输入完整性 → 实时只读余额 ≥ 预估 + 预留）；RH 调用可注入（测试桩）；`waitRh` 不再依赖模块级 callRh
- CLI `mv-generate`：`--coins-per-sec`、`--reserve-coins`、`--account-json`（仅 dry-run；`--watch` 一律实时查询，不能用离线 JSON 绕过）；预检不通过 exit 1
- 测试 `scripts/test-mv-generate-preflight.mjs` 接入 `npm test`

**验证**：`npm test` 全绿（exit 0）。真实工程 `CamillaBeachFolkSolo`（3 段）dry-run：输入齐全，预估 721 币，实时余额 0 → `INSUFFICIENT_COINS` exit 1；`--watch` 实跑同样在上传前拦截，输出目录只有 plan/preflight 两个 JSON，零上传、零 create。

**15s 口型试片**：今晚**跳过**，0 币。00:0x Asia/Shanghai 只读查询 RunningHub NORMAL 钱包 remainCoins=0、remainMoney=-0.0130，低于 400 币门槛。可用素材不变（卡米拉海边吉他 MV 0–15s 人声段 + still-B 胸像 + 迅风幻影自动版）。

**下一晚**：钱包有币则 preflight → 试片 → ledger → finalize / MV 页「一键云端出完整 MV」接同一预算预估（页面显示预估币数）/ open PR 合并卫生（11/15 起分支只有 compare 链接）。

## 2026-11-18 00:00 Asia/Shanghai — 口型试片提交前预检（钱包 + 每日配额 + 不连环烧币）

**模块**：MV / 口型试片流程（用户 2026-11-07 优先级：流程优化 + 对口型）。现状：`mv-lipsync-prep` 管人声段与近脸参考，`mv-lipsync-finalize` 管封装原曲，但「提交 RunningHub」前没有可测试的预检：11/14 起连续多晚钱包 0 币全靠人工查；「每晚最多 1 次成功 + 至多 1 次技术重试；选段/参考图错误当晚不再重跑」只写在 routine 文字里。本夜把这些规则落成代码。无新曲风、无 RH 付费。

**验收标准**：见 `docs/superpowers/specs/2026-11-18-mv-lipsync-preflight-design.md`（余额字符串解析；0 币 → `INSUFFICIENT_COINS`；配额 first/retry/`RETRY_EXHAUSTED`/`DAILY_SUCCESS_REACHED`/`NON_TECH_FAILURE`；台账不可变追加与校验；合并 skip reason；CLI exit code；库无 `node:` 依赖）。

**完成**
- `lib/mv-lipsync-preflight.mjs`（+ d.ts）：`normalizeRhAccount` / `checkLipsyncBudget`（默认门槛 400 币，实测 15s 试片 312/356 币）/ `checkLipsyncDailyQuota` / `recordLipsyncAttempt` / `planLipsyncPreflight`
- CLI `mv-lipsync-preflight`（参数同 prep + `--account-json` 或 `RUNNINGHUB_API_KEY` 只读查 accountStatus、`--ledger`、`--date` 默认 Asia/Shanghai、`--min-coins`）与 `mv-lipsync-ledger`
- 测试 `scripts/test-mv-lipsync-preflight.mjs` 接入 `npm test`
- 试片流程更新为：prep → **preflight** → 提交 → **ledger** → finalize 封装原曲

**验证**：`npm test` 全绿（exit 0）。真实数据：卡米拉海边吉他 MV 音轨 + still-B 胸像，preflight 输出 trial 通过（0–10s 活跃比 0.600、近脸参考接受），budget `INSUFFICIENT_COINS`（实时只读查询 0 币，remainMoney=-0.013）→ SKIP，exit 1，未提交。

**15s 口型试片**：今晚**跳过**，0 币消耗；原因由新 preflight 自动给出：RunningHub 钱包 0 币 < 400 门槛。充值后直接 `mv-lipsync-preflight` 得 GO 即可提交。

**下一晚**：钱包有币则跑试片并用 ledger 记账 / 把 preflight 接到 `lib/mv-cloud-generate.mjs` 提交入口（硬门禁）/ 页面切点预检真浏览器实测 / PR 合并卫生。

## 2026-11-17 00:00 Asia/Shanghai — MV 页切点句界预检 + 客户端 node:path 崩溃修复

**模块**：MV / 流程优化（切镜只落在句尾、换气或人声空白）。按 2026-11-07 用户优先级：流程优化优先于新曲风。昨夜 CLI `mv-cut` 已硬门禁，但页面「智能建议切点」和手动切点仍可落在句中直接生成提示词、提交云端。排查时还发现 11/14 页面接入的合成门禁间接引入 `node:path`，浏览器端会崩（主路径 bug，一并修）。无新曲风、无 RH。

**验收标准**
- `lib/mv-energy-hops.mjs` 无 `node:` 依赖；`computeEnergyHops` 对 48 kHz 输入重采样到 16 kHz，与 16 kHz 路径人声判定一致（合成信号 ≤2 hop 差异）
- `probeEnergyHops` 重构后对 `camilla-30s.mp3` 输出与改前逐字节一致
- `planMvCutPrecheck`：句间空白切点 → pass；句中手动切点 → block（中文 reason，不改切点）；autoSnap → snap 到句界；吸附后段长超出 [MIN, 15s] → block；无内部切点 → skip；有切点无 hops → block
- 页面 `autoSplit` 自动吸附；`generatePrompts` 与 `generateFullMv` 生成提示词前跑同一预检，失败只提示不生成
- 页面 lib 导入图无 `node:` 内置模块（测试递归检查）；esbuild browser 打包 `app/mv/page.tsx` 通过
- `npm test` 含 `test-mv-cut-ui-precheck`；无密钥 / 无大媒体 / 无 RH 调用

**完成**
- `lib/mv-energy-hops.mjs`（+ d.ts）：`isVocalActiveHop` / `computeEnergyHops` / `mixToMono`；`mv-lipsync-prep` 与 `mv-cut-gate` 改用之
- `lib/mv-cut-precheck.mjs`（+ d.ts）：`planMvCutPrecheck`
- `app/mv/page.tsx`：`runCutPrecheck`（按 AudioBuffer 缓存 hops）接入三处
- `lib/mv-compose-validate.mjs`：去掉 `node:path`，改用纯函数 posix normalize
- 测试 `scripts/test-mv-cut-ui-precheck.mjs` 接入 `npm test`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-17-mv-cut-ui-precheck*.md`

**验证**：`npm test` 全绿（exit 0）。`probeEnergyHops` 回归逐字节一致。真实音频 44.1 kHz 浏览器路径 vs CLI 16 kHz：120 hops 人声判定差异 0。esbuild `--platform=browser` 打包页面成功（修复前因 `node:path` 报错）。未在真浏览器里点测（箱内无 node_modules / 本机离线）。

**15s 口型试片**：今晚**跳过**，未提交、0 币。原因：RunningHub NORMAL 钱包仍为 0 币（remainCoins=0，remainMoney=-0.0130 CNY，00:0x Asia/Shanghai 实查）。可用演唱段仍是 bot 附件早期卡米拉海边吉他 MV 0–15s（人声活跃比 0.433）+ still-B 胸像参考 + 迅风幻影自动版；充值后即可按 prep → 提交 → finalize 封装原曲跑。

**下一晚**：钱包有币则跑 15s 试片 / 页面切点预检在真浏览器实测（拖动到句中 → 生成提示词应被拦）/ open PR 合并卫生（#4、#6–#27 仍 open；compare 分支未开 PR）。

## 2026-11-16 00:00 Asia/Shanghai — 切镜门禁接入 mv-cut

**模块**：MV / 流程优化（切镜只落在乐句/句尾、呼吸或人声空白）。按 2026-11-07 用户优先级：流程优化优先于新曲风。昨夜已落地 `checkMvCuts` + `mv-cut-check`，但故意不改 `mv-cut` 默认行为，句中切点仍会直接 ffmpeg 导出。本夜把硬门禁接到 `mv-cut`，并增加可选吸附。无新曲风、无 RH。

**验收标准**
- `planMvCutGate`：空切点 / 无内部切点 → `ok: true` / `mode: skip` / `appliedCuts: []`（不把 `NO_CUTS` 当阻断）；单段是否超过 15 秒仍由 `mv-cut` 既有规则拦截
- 有切点但既无歌词也无 hops → `ok: false` / `mode: block` / `NO_EVIDENCE`
- `checkMvCuts` 通过 → `mode: pass`，`appliedCuts` 为原始合法切点
- 失败且未开 snap → `mode: block`；句中失败的中文 reason 需带吸附建议；`appliedCuts` 不得伪装成已接受的 snapped 列表
- 失败且 `snap: true`：可吸附的 `MID_LYRIC` 吸附后复检通过 → `mode: snap`；吸附后重复/越界/非法 → `mode: block`
- CLI `mv-cut` 在 ffmpeg 导出分段前调用门禁；无 `--lyrics` / `--hops-json` 时默认 `probeEnergyHops`；探测失败不得静默跳过；`!plan.ok` 抛中文错误
- 可选 `--lyrics`、`--hops-json`、`--snap-cuts`、`--tolerance`；清单写入精简 `cutGate`；无跳过门禁开关
- `npm test` 含 `test-mv-cut-apply`；无密钥 / 无大媒体 / 无 RH 调用
- MV 页已有切点编辑器，本夜不发明新 UI、不接页面预检

**完成**
- `lib/mv-cut-gate.mjs` + typings：新增 `planMvCutGate`
- CLI `mv-cut` 硬门禁 + help 列出新参数；manifest 增加 `cutGate`
- 测试 `scripts/test-mv-cut-apply.mjs` 接入 `npm test`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-16-mv-cut-apply*.md`

**验证**：已在本工作树运行 `npm test`，全绿（含 `test-mv-cut-gate` 与 `test-mv-cut-apply`）。无 RH 付费。

**15s 口型试片**：今晚**跳过**，未烧 RunningHub 币。原因：电脑 meilin 离线，无法读取本机虚拟偶像有人声源曲；箱内 `camilla-30s.mp3` 经 `mv-lipsync-prep` 最高人声活跃比 0.100，低于门槛 0.35。禁止用间奏/器乐或剧集对白、TTS 口语评演唱口型。

**下一晚**：有人声源曲验证 15s 试片（prep → 默认迅风工作流提交 → finalize 封装原曲）/ open PR 合并卫生（#4、#6–#27 仍 open；Cursor GitHub App 未安装，PR 可能只有 compare URL）/ UI 切点预检（`app/mv/page.tsx` 已有切点编辑：播放头裁切、智能建议切点、拖动/右键新增，本夜未接 `planMvCutGate`）。


## 2026-11-15 00:00 Asia/Shanghai — 切镜句界门禁

**模块**：MV / 流程优化（切镜只落在乐句/句尾、呼吸或人声空白）。按 2026-11-07 用户优先级：流程优化优先于新曲风。各模板虽已把「禁止句中切」写入提示词，但 `mv-cut --cuts` 仍接受任意秒数，没有可测试的门禁。本夜落地纯函数校验与 CLI。无新曲风、无 RH。

**验收标准**
- `checkMvCuts`：有歌词时间码时，切点落在句首/句尾容差内通过；严格落在一句内部 → `MID_LYRIC`，吸附到较近句界（距离相等时向后吸到句尾）
- 无歌词、仅有 hops 时，复用 `isVocalActiveHop`：人声段边界、空白/间奏、曲首曲尾通过；连续人声段内部 → `MID_LYRIC`，吸附到较近能量谷（平局向后）
- 默认容差 120 ms；hops 有效容差为 `max(toleranceSec, hopSec / 2)`
- 空切点 / 无法解析 → `NO_CUTS`；既无歌词也无 hops → `NO_EVIDENCE`；重复切点 → `DUPLICATE_CUT`；超出时长 → `OUT_OF_RANGE`；非法数字或负值 → `INVALID_CUT`
- 库内不跑 ffmpeg/ffprobe；本夜不默认改 `mv-cut` 行为
- CLI `mv-cut-check --cuts`；可配 `--lyrics` / `--hops-json` / `--audio`；`!ok` exit 1；help 列出该命令
- `npm test` 含 `test-mv-cut-gate`；无密钥 / 无大媒体 / 无 RH 调用

**完成**
- `lib/mv-cut-gate.mjs` + typings：`parseLyricCues` / `findVocalRuns` / `classifyCutPoint` / `checkMvCuts`
- CLI `mv-cut-check`；夹具 `examples/mv-cut-hops.json` / `examples/mv-cut-lyrics.json`
- 测试 `scripts/test-mv-cut-gate.mjs` 接入 `npm test`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-15-mv-cut-gate*.md`

**验证**：`npm test` 全绿（含 `test-mv-cut-gate`）。CLI 对句界切点 exit 0 / `ok:true`，对句中切点 exit 1 / `MID_LYRIC`。无 RH 付费。

**15s 口型试片**：今晚**跳过**，未烧 RunningHub 币。原因：电脑 meilin 离线，无法读取本机虚拟偶像有人声源曲；箱内 `camilla-30s.mp3` 经 `mv-lipsync-prep` 最高人声活跃比 0.100，低于门槛 0.35。禁止用间奏/器乐或剧集对白、TTS 口语评演唱口型。

**下一晚**：有人声源曲验证 15s 试片（prep → 默认迅风工作流提交 → finalize 封装原曲）/ 把 `mv-cut-check` 接到 `mv-cut` 或 UI 预检 / open PR 合并卫生（#4、#6–#27 仍 open）。

## 2026-11-14 00:00 Asia/Shanghai — UI/API 合成硬门禁（P0-4 / P0-5）

**模块**：MV / Sprint 1 遗留 UI 合成硬门禁。按 2026-11-07 用户优先级：流程优化优先于新曲风。`checkMvCompose` / `checkAvAlignment` 与 mux 预检已落地，但 `/api/local/mv/compose` 与 MV 页在 ffmpeg 拼接前没有硬门禁，段顺序、空洞、重复或误把生成音轨当母带仍可能静默出片。本夜把同一套校验接到 API、页面预检和 CLI。无新曲风、无 RH。

**验收标准**
- `planMvComposeGate`：省略 audioMode/purpose → 官方导出（source）；`audioMode: both` → 预览；官方成片缺原曲证据或 `audioSource=generated` → `ok: false`
- 导出「视频原声」视为 QC 试听：不要求原曲母带，reason 标明不是母带成片
- trim 窗口（trimEnd − trimStart）作为母带时长期望，不因整首 90s 对 16s 成片误报总时长
- 提供 `videoDuration` 且与段时长偏差过大时，alignment 失败并否决门禁
- `/api/local/mv/compose` 在 ffmpeg 之前跑门禁；`!ok` 返回 400 且不拼接
- MV 页三条合成请求（预览 / 导出 / 云端完成后成片）先跑同一函数，失败只展示 reason
- CLI `mv-compose-gate --manifest`；`!ok` exit 1；help 列出该命令
- `npm test` 含 `test-mv-compose-gate`；无密钥 / 无大媒体 / 无 RH 调用

**完成**
- `lib/mv-compose-gate.mjs` + typings：`normalizeComposeAudioMode` / `buildComposeSegments` / `planMvComposeGate`
- `composeMvVideos` 硬门禁 + 400 报告；页面预检；CLI `mv-compose-gate`
- 测试 `scripts/test-mv-compose-gate.mjs` 接入 `npm test`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-14-mv-compose-ui-gate*.md`

**验证**：`npm test` 全绿（含 `test-mv-compose-gate`）。CLI 对 ok 夹具 exit 0 / `ok:true`，对缺段夹具 exit 1。无 RH 付费。

**15s 口型试片**：今晚**跳过**，未烧 RunningHub 币。原因：电脑 meilin 离线，无法读取本机虚拟偶像有人声源曲；箱内 `camilla-30s.mp3` 经 `mv-lipsync-prep` 最高人声活跃比 0.100，低于门槛 0.35。禁止用间奏/器乐或剧集对白、TTS 口语评演唱口型。

**下一晚**：有人声源曲验证 15s 试片（prep → 默认迅风工作流提交 → finalize 封装原曲）/ open PR 合并卫生（#4、#6–#26 仍 open）。

## 2026-11-13 00:00 Asia/Shanghai — 口型试片工作流默认 + 成片封装原曲

**模块**：MV / 口型试片流程（工作流默认与参数、封装原曲）。按 2026-11-07 用户优先级：流程优化与对口型/人物一致性优先于新曲风。人声段门禁、近脸参考和人物一致性包已落地，但试片默认工作流只写在 CLI 字符串里，`buildLipsyncTrialPlan` 省略 id 时留空；试片成片也没有可测试的「封装原曲」收口，容易把生成音轨当母带发出去。本夜集中注册工作流并加上 finalize 计划。无新曲风、无 RH。

**验收标准**
- `listLipsyncWorkflows` / `resolveLipsyncWorkflow`：省略或空白 → 默认迅风幻影自动版 `2089048490512052225`；别名 `像素幻想` / `pixel-fantasy` → `2087128116820013058`；10–30 位数字视为自定义；非法 id → `ok: false` 并列出可选项
- `buildLipsyncTrialPlan` 不传 `workflowId` 时填入上述默认，并带 `workflow.name`；非法 id 则计划失败
- `planLipsyncFinalize`：缺视频 / 缺原曲 / `audioSource=generated` → `ok: false` 且 `mux === null`
- 成片 + 原曲路径 → `ok: true`，`mux.audioSource === 'original'`，默认输出名以 `-original-audio.mp4` 结尾，附带 `checkMvCompose` 通过报告
- CLI `mv-lipsync-finalize --video --audio [--dry-run] [--json]`；`!ok` 时 exit 1 且不跑 ffmpeg；help 列出该命令
- `npm test` 含 `test-mv-lipsync-finalize`；无密钥 / 无大媒体 / 无 RH 调用
- 不改变 `mv-generate` / UI 的像素幻想生产默认

**完成**
- `lib/mv-lipsync-finalize.mjs` + typings：工作流注册表、`resolveLipsyncWorkflow`、`planLipsyncFinalize`
- `buildLipsyncTrialPlan` 与 CLI `mv-lipsync-prep` 共用 `DEFAULT_LIPSYNC_WORKFLOW_ID`
- CLI `mv-lipsync-finalize`（`--dry-run` 只打印计划，正式模式调用已有 `muxOriginalAudio`）
- 测试 `scripts/test-mv-lipsync-finalize.mjs` 接入 `npm test`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-13-mv-lipsync-finalize*.md`

**验证**：`npm test` 全绿（含 `test-mv-lipsync-finalize`）。CLI `--dry-run --json` 对成片+原曲计划 exit 0 / `ok:true`，缺音频 exit 1。无 RH 付费。

**15s 口型试片**：今晚**跳过**，未烧 RunningHub 币。原因：电脑 meilin 离线，无法读取本机虚拟偶像有人声源曲；箱内已探测的 Camilla 片段（camilla-30s / yusu src·raw / vocal-seg / sing-20-30 / audio-segs / yz-jinyu segs / rh-lipsync-survey·pixel-fantasy seg20）最高人声活跃比约 0.03–0.13，远低于 `mv-lipsync-prep` 门槛 0.35（最高为 yusu raw 约 0.125）；禁止用间奏/器乐或 Downloads 里的 TTS 口语、剧集对白评演唱口型。

**下一晚**：有人声源曲验证 15s 试片（prep → 默认迅风工作流提交 → finalize 封装原曲）/ open PR 合并卫生 / P0-4 与 P0-5 的 UI 硬门禁。


## 2026-11-12 00:00 Asia/Shanghai — 最终合成校验（P0-5）

**模块**：MV / Sprint 1 遗留 P0-5（最终合成校验）。按 2026-11-07 用户优先级：流程优化与对口型/人物一致性优先于新曲风。`muxOriginalAudio` 已能拼接视频并用原曲覆盖音轨，但合成前没有可测试的报告：段顺序、缺段空洞、重复、时间轴缺口/重叠、总时长与原曲、以及误把生成音轨当母带都可能静默出片。本夜落地纯函数合成前校验，并接到 CLI 与 mux 预检。无新曲风、无 RH。

**验收标准**
- `checkMvCompose`：空/非法输入 → `NO_SEGMENTS`；重复段号 / 非连续 1..n / 输入顺序错乱 / 重复成片路径分别为 error
- 相邻段 start/end 超出 80ms 容差报 `TIMELINE_GAP` / `TIMELINE_OVERLAP`；8.00 与 8.05 首尾相接不报缺口
- 提供 `sourceAudioDuration` 且与期望总时长偏差 > 容差 → `TOTAL_DURATION_MISMATCH`（带 delta）
- 默认要求原曲母带：无路径/正时长且未标记 `original` → `MISSING_SOURCE_AUDIO`；`audioSource=generated` 即使有路径也是 error；`unknown` 有证据为 warning，无证据为 error
- 默认 `requireVideo`：既无 `videoPath` 也无正数 `videoDuration` → `MISSING_VIDEO`；关闭后不报该错
- CLI `mv-compose-check --manifest`；stdout 为报告 JSON；`!ok` 时 exit 1
- `muxOriginalAudio` 在 ffmpeg 前跑校验；重复路径或缺原曲在调用 ffmpeg 前被拦住
- `npm test` 含 `test-mv-compose-validate`；无密钥 / 无大媒体 / 无 RH 调用

**完成**
- `lib/mv-compose-validate.mjs` + typings：`checkMvCompose` / `formatComposeReport`（中文 message + suggestion）
- CLI `mv-compose-check`；夹具 `examples/mv-compose-fixture.json` / `examples/mv-compose-fixture-bad.json`
- `muxOriginalAudio` 合成前预检；`scripts/test-mv-compose-validate.mjs` 接入 `npm test`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-12-mv-compose-validate*.md`

**验证**：`npm test` 全绿（含 `test-mv-compose-validate`）。CLI 对 ok 夹具 exit 0 / `ok:true`，对 bad 夹具 exit 1。无 RH 付费。

**15s 口型试片**：今晚**跳过**，未烧 RunningHub 币。原因：电脑 meilin 离线，无法读取本机虚拟偶像有人声源曲；箱内已探测的 Camilla 片段（camilla-30s / yusu src·raw / vocal-seg / sing-20-30 / audio-segs / yz-jinyu segs）最高人声活跃比约 0.03–0.13，远低于 `mv-lipsync-prep` 门槛 0.35（最高为 yusu raw 约 0.125）；禁止用间奏/器乐或 Downloads 里的 TTS 口语、剧集对白评演唱口型。

**下一晚**：有人声源曲验证 15s 试片 / open PR 合并卫生。

## 2026-11-11 00:00 Asia/Shanghai — 把人物一致性包接入 mv-cut 与口型试片

**模块**：MV / 人物一致性（把一致性包接入 mv-cut 与口型试片）。按 2026-11-07 用户优先级：流程优化与对口型/人物一致性优先于新曲风。PR #22 已落地分类/组包/CLI `mv-character-pack`，但 `mv-cut` 与口型试片仍按文件系统顺序取图、中途 9 张截断，且不注入 `identityLockText`。本夜加 apply 层并接到裁切与试片计划。无新曲风、无 RH。

**验收标准**
- 场景分类素材（`category: 场景`）即使文件名通用也归为 `scene`
- 打包后顺序为近脸 → 三视图 → 换装 → 场景；换装排在脸后；满 9 张时保留锁脸、丢掉靠后的场景
- 无近脸锁脸 → `ok: false` 与提及近脸/锁脸的中文理由；`mv-cut` 抛出该理由
- `appendIdentityLockToPrompt` 在 `overall_soundscape:` 前插入锁定词，且幂等
- `buildLipsyncTrialPlan({ hops, refs })` 成功时附带 pack + identity lock；无锁脸失败；旧 `{ hops, person }` 且无 `refs` 行为不变
- CLI `mv-lipsync-prep` help 列出 `--ref` / `--dir`
- `npm test` 含扩展的 `test-mv-character-consistency` 与 `test-mv-lipsync-prep`；无密钥 / 无大媒体 / 无 RH 调用

**完成**
- `applyCharacterPackToAssets` / `appendIdentityLockToPrompt`（`lib/mv-character-consistency.mjs` + typings）
- `mv-cut`：先收齐人物+场景图再打包，满 9 张改为打包后截断，段提示词注入身份锁定词，manifest 写入 JSON-safe `characterPack` 快照
- `buildLipsyncTrialPlan` 可选 `refs`；CLI `mv-lipsync-prep` 增加可重复 `--ref` 与 `--dir`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-11-mv-character-pack-apply*.md`

**验证**：`npm test` 全绿（含 `test-mv-character-consistency` 与 `test-mv-lipsync-prep`）。无 RH 付费。

**15s 口型试片**：今晚**跳过**，未烧 RunningHub 币。原因：电脑 meilin 离线，无法读取本机虚拟偶像有人声源曲；箱内已探测的 Camilla 片段（camilla-30s / yusu src·raw / vocal-seg / sing-20-30）最高人声活跃比约 0.03–0.13，远低于 `mv-lipsync-prep` 门槛 0.35；禁止用间奏/器乐或 Downloads 里的 TTS 口语评演唱口型。

**下一晚**：有人声源曲验证 15s 试片 / open PR 合并卫生。

## 2026-11-10 00:00 Asia/Shanghai — MV 人物一致性包（三视图/近脸锁脸）

**模块**：MV / 人物一致性（流程优化）。按 2026-11-07 用户优先级：流程优化与对口型/人物一致性优先于新曲风。PR #20（口型试片门禁）与 PR #21（音频 hops → 推荐模板）之后，剩余缺口是 Ref2VA / 口型试片仍手工挑定妆与三视图，换装后容易丢脸。本夜落地纯函数人物一致性包：分类参考图、强制近脸锁脸、稳定排序并生成身份锁定提示词。无新曲风、无 RH。

**验收标准**
- `classifyCharacterRef`：still-B / ref-crop / face-front / close-up / bust / 胸像 / 近脸 → `face_closeup`；threeview-A / still-A / `*-A` / front → `threeview_front`；threeview-C / side → `threeview_side`；back / 背 → `threeview_back`；costume / outfit / 换装 / look- → `costume`；scene / 场景 / wide / `newface-beach A.jpg` → `scene`；meta.role 覆盖路径猜测
- `buildCharacterConsistencyPack`：无近脸锁脸 → `ok:false` 与中文理由；有锁脸则 `ok`，缺三视图仅警告；`orderedRefs` 为近脸 → 三视图 → 换装 → 场景；换装排在脸后
- `identityLockText` 含 face/identity 与中文锁脸约束，并指向 Picture N（主锁脸）
- CLI `mv-character-pack --ref/--dir/--json`；`!ok` 时 exit 1
- `npm test` 含 `test-mv-character-consistency`；无密钥 / 无大媒体

**完成**
- `lib/mv-character-consistency.mjs` + `.d.ts`：分类、组包、中文报告、目录扫描；复用 `assessFaceCloseUpRef`
- CLI `mv-character-pack`；`scripts/test-mv-character-consistency.mjs` 接入 `npm test`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-10-mv-character-consistency*.md`

**验证**：`npm test` 全绿（含 `test-mv-character-consistency`）；CLI 对路径名 `--ref still-B.jpg --ref look-summer.jpg --ref scene-wide.jpg` 通过并输出身份锁定词。无 RH 付费。

**15s 口型试片**：今晚**跳过**，未烧 RunningHub 币。原因：电脑 meilin 离线，无法读取本机虚拟偶像有人声源曲；箱内已探测的 Camilla 片段（sing-20-30 / seg20 / vocal-seg / audio-segs / yz-jinyu segs）人声活跃比约 0.03–0.12，远低于 `mv-lipsync-prep` 门槛 0.35；禁止用间奏/器乐或 Downloads 里的 TTS 口语评演唱口型。

**下一晚**：有人声演唱源曲再跑 15s 口型试片；open PR #4、#6–#22 合并卫生；或把人物一致性包接入 `mv-cut` / 口型试片提交流程。

## 2026-11-09 00:00 Asia/Shanghai — 音频能量 hops → 推荐模板

**模块**：MV / 流程优化。按 2026-11-07 用户优先级：流程优化与对口型/人物一致性优先于新曲风。PR #19（推荐）与 PR #20（口型试片门禁）之后，剩余缺口是 `mv-recommend` 仍需手填 BPM/能量/密度；本夜把已有 `probeEnergyHops` 信号喂进 `recommendMvPromptTemplate`。无新曲风、无 RH。

**验收标准**
- `extractMusicSignalsFromHops`：大声人声 hops → `energy=high` / `vocalDensity=dense`；安静低音器乐 → `low`/`sparse`；中段混合 → medium 映射；空 hops 不抛错，省略 energy/density/bpm，理由含「信号不足」
- extras 覆盖提取的 energy/hints；`recommendMvPromptTemplate(extract(...).signals)` 始终返回注册表 `templateId`（low+sparse+piano 偏向 piano-ballad）
- 规则 120 BPM 脉冲可给出 100–140 BPM（或明确省略）；噪声/平坦 hops 省略 bpm
- CLI `mv-recommend --audio` / `--hops-json`；`--json` 为 `{ ...recommendResult, extraction }`；无音频时旧手动信号路径不变
- `npm test` 含 `test-mv-music-signals`；无密钥 / 无大媒体

**完成**
- `lib/mv-music-signals.mjs` + `.d.ts`：纯函数提取 + 薄 IO `probeMusicSignals`
- CLI `mv-recommend --audio/--hops-json`；人类可读输出打印推断信号；`scripts/test-mv-music-signals.mjs` 接入 `npm test`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-09-mv-recommend-from-audio*.md`

**验证**：`npm test` 全绿（含 `test-mv-music-signals`）；`node cli/director-master.mjs mv-recommend --hints 说唱 --json` → rap-hiphop（无 extraction）；临时 hops-json 大声人声序列 → `extraction.signals.energy=high` / `vocalDensity=dense`。无 RH 付费。

**下一晚**：有人声源曲验证 15s 试片 / open PR 合并卫生 / character-consistency pipeline。

## 2026-11-08 00:00 Asia/Shanghai — MV 口型试片门禁（人声段 + 近脸）

**模块**：MV / 口型流程优化（人物近脸门禁一并落地）。按 2026-11-07 用户优先级：流程优化与对口型/人物一致性优先于新曲风。

**验收标准**
- `isVocalActiveHop` / `selectVocalSegment`：器乐主导 hops → `ok:false`；人声活跃比 ≥0.35 的窗口可选出 ≥10s（优先 15s）
- `assessFaceCloseUpRef`：`ref-crop`/人脸框/竖幅+肤色通过；场景/远景路径拒绝
- `buildLipsyncTrialPlan` 双门禁；CLI `mv-lipsync-prep`；`npm test` 含新用例
- 实机：`camilla-30s.mp3` 最高人声活跃比约 0.10 → **拒绝试片**（不烧 RH 币）

**完成**
- `lib/mv-lipsync-prep.mjs` + `.d.ts`：纯函数门禁 + `probeEnergyHops`（ffmpeg）
- CLI `mv-lipsync-prep`；`scripts/test-mv-lipsync-prep.mjs`；design/plan 文档
- 今晚 15s 口型试片：**跳过**（音频门禁未通过；人物 `ref-crop.jpg` 近脸门禁通过）

**验证**：`npm test` 全绿；CLI 对 Camilla 返回 exit 1 + 中文拒绝理由。无 RH 付费。

**下一晚**：换真正有人声演唱的源曲再跑 15s 试片；或 ffprobe 信号喂 `mv-recommend`；open PR #4、#6–#20 合并卫生。

## 2026-11-07 00:00 Asia/Shanghai — MV 音乐信号 → 模板推荐

**模块**：MV / 模板推荐。最高优先级未完成项：按昨晚计划落地「音乐 → 自动推荐模板（BPM/人声密度/乐器/hints）」；无新曲风、无 RH。

**验收标准**
- `recommendMvPromptTemplate(signals)`：空 → band 低置信；hints 说唱 → rap-hiphop；bpm130+synth+high → dance-edm；piano+sparse+bpm72 → piano-ballad；performers2+acoustic → folk-duo；dense+urban → rap-hiphop；electric-guitar+high → rock-solo；templateId 始终在 `MV_PROMPT_TEMPLATES`
- CLI `mv-recommend` 人类可读中文 + `--json`；help 已更新
- `npm test` 全绿（含 `test-mv-template-recommend`）

**完成**
- `lib/mv-prompt.mjs` + `.d.ts`：`recommendMvPromptTemplate`（hints 硬加分 + BPM/能量/密度/乐器/人数组合）
- CLI `mv-recommend`；`package.json` `test` / `test:mv-template-recommend`
- Design/plan：`docs/superpowers/{specs,plans}/2026-11-07-mv-template-recommend*.md`；`.gitignore` 忽略 `.worktrees/`

**验证**：`npm test` 全绿；`node cli/director-master.mjs mv-recommend --hints 说唱 --json` → rap-hiphop。无 RH 付费。

**下一晚**：open PR #4、#6–#19 合并卫生；或音乐→自动抽信号（ffprobe/BPM 估）喂 recommend；或下一曲风（jazz-solo / vocal-duo）模板。

## 2026-11-06 00:00 Asia/Shanghai — MV rap-hiphop 模板（第七类）

**模块**：MV / 模板库扩展。最高优先级未完成项判断：主路径无阻塞 bug，UI picker 已读注册表，按 nightly 计划扩展下一曲风 **rap-hiphop（说唱嘻哈 · 街头/舞台独唱）**。

**验收标准**
- 注册表含 7 个模板，`buildMvPromptForTemplate('rap-hiphop')` 可用；UI picker / `mv-templates` / `mv-cut --template rap-hiphop` 自动可用
- 无人声段不对脸（街头远景/搓碟/涂鸦霓虹/逆光剪影）；人声段首镜面部特写并要求 dense-syllable 逐字口型；切点只在小节/乐句边界

**完成**
- `buildRapHiphopMvPrompt` + `RAP_HIPHOP_MV_PROMPT_TEMPLATE_VERSION=rap-hiphop-ref2va-v1`，`.d.ts`、CLI help、`npm test` 接入
- 文档 `docs/RAP_HIPHOP_MV_PROMPT_STANDARD.md`；spec/plan `docs/superpowers/{specs,plans}/2026-11-06-rap-hiphop-mv-prompt*.md`

**验证**：`npm test` 全绿；`mv-templates` 输出 7 个。代码侧无 RH 付费（每晚 15s 口型试片另计）。

**下一晚**：MV 一键「音乐 → 自动推荐模板」（按 BPM/人声密度建议曲风）或 open PR #4、#6–#18 合并卫生。

## 2026-11-05 00:00 Asia/Shanghai — MV dance-edm 模板（第六类）

### Module chosen
**MV / 模板库扩展**（每晚至少新增一类曲风模板）。UI picker 已落地，本晚加第六类 **dance-edm（电子舞曲 · 舞台/俱乐部独唱表演）**，挂进既有 `MV_PROMPT_TEMPLATES` 注册表。无 RH 付费。

### 验收标准
- 无人声段只出俱乐部/LED/舞台远景 / deck·controller 手部 / 雾与激光剪影，不出歌手面部特写；人声段首镜为面部特写；vocal_enters 起点前不对脸、起点后切脸
- 句中不切；人设表/缺场景报错；六段顺序正确
- 注册表含 band/folk-solo/folk-duo/piano-ballad/rock-solo/dance-edm，`buildMvPromptForTemplate('dance-edm')` 可用；未知模板报错并列出可选项
- `npm test` 全绿；`mv-templates` 输出 6 个模板

### Landed
- `buildDanceEdmMvPrompt` + `DANCE_EDM_MV_PROMPT_TEMPLATE_VERSION=dance-edm-ref2va-v1`
- 注册表追加 `dance-edm`（label：电子舞曲（舞台/俱乐部））；`listMvPromptTemplates` / `buildMvPromptForTemplate` / UI picker 自动覆盖
- CLI：`mv-cut --template` help 列出 dance-edm（allowlist 来自注册表）
- 测试 `scripts/test-dance-edm-mv-prompt.mjs` 接入 `npm test`；软更新 UI picker 期望 id；文档 `docs/DANCE_EDM_MV_PROMPT_STANDARD.md`
- Design/plan：`docs/superpowers/specs/2026-11-05-dance-edm-mv-prompt-design.md`、`docs/superpowers/plans/2026-11-05-dance-edm-mv-prompt.md`

### Verification
- `npm test` 全绿（含 dance-edm + mv-ui-template-picker）
- `node cli/director-master.mjs mv-templates` 输出 6 个模板
- 无 RunningHub / 无密钥 / 无大媒体

### Remaining / next night
- 下一曲风：说唱（rap-hiphop）或其他变体，或 vocal-duo / live-band 变体
- open PR 合并卫生：#4、#6–#16 仍可能 open；本 PR 堆叠在 mv-ui-template-picker (#16) 之上

## 2026-11-04 00:00 Asia/Shanghai — MV UI 模板下拉读注册表

### Module chosen
**MV / UI 模板 picker**（CLI 注册表已有 band/folk-solo/folk-duo/piano-ballad/rock-solo，本晚把 `app/mv/page.tsx` 从硬编码 band 接到 `listMvPromptTemplates` / `buildMvPromptForTemplate`）。无 RH 付费。

### 验收标准
- `normalizeMvPromptTemplateId`：空/未知 → `band`；已注册 id 原样返回
- `GET /api/local/mv/templates` → `{ templates: listMvPromptTemplates() }`
- 项目持久化 `promptTemplateId`（create/PUT 规范化）；恢复项目时 soft-normalize
- MV 页工具栏 `<select aria-label="MV 提示词模板">`；生成走 `buildMvPromptForTemplate`；signature 含 templateId+version
- `npm test` 全绿；无 RH / 无密钥 / 无大媒体

### Landed
- `normalizeMvPromptTemplateId` + d.ts
- local-runtime：GET templates；create/PUT 写 `promptTemplateId`
- `app/mv/page.tsx`：模板下拉、生成路径、signature、save/restore
- 测试 `scripts/test-mv-ui-template-picker.mjs` 接入 `npm test`
- Design/plan：`docs/superpowers/specs/2026-11-04-mv-ui-template-picker-design.md`、`docs/superpowers/plans/2026-11-04-mv-ui-template-picker.md`

### Verification
- `npm test` 全绿（含 mv-ui-template-picker）
- 无 RunningHub / 无密钥 / 无大媒体

### Remaining / next night
- 下一曲风：dance-edm（电子舞曲）或其他变体
- open PR 合并卫生：#4、#6–#15 仍可能 open；本 PR 堆叠在 mv-master-rebrand (#15) 之上

## 2026-11-03 00:00 Asia/Shanghai — MV rock-solo 模板（第五类）

### Module chosen
**MV / 模板库扩展**（每晚至少新增一类曲风模板）。piano-ballad 已落地，本晚加第五类 **rock-solo（摇滚独唱 · 电吉他舞台弹唱）**，挂进既有 `MV_PROMPT_TEMPLATES` 注册表。无 RH 付费。

### 验收标准
- 无人声段只出舞台远景 / 电吉他手部·琴颈 / 音箱踏板细节，不出歌手面部特写；人声段首镜为面部特写；vocal_enters 起点前不对脸、起点后切脸
- 句中不切；人设表/缺场景报错；六段顺序正确
- 注册表含 band/folk-solo/folk-duo/piano-ballad/rock-solo，`buildMvPromptForTemplate('rock-solo')` 可用；未知模板报错并列出可选项
- `npm test` 全绿；`mv-templates` 输出 5 个模板

### Landed
- `buildRockSoloMvPrompt` + `ROCK_SOLO_MV_PROMPT_TEMPLATE_VERSION=rock-solo-ref2va-v1`
- 注册表追加 `rock-solo`（label：摇滚独唱（电吉他舞台））；`listMvPromptTemplates` / `buildMvPromptForTemplate` 自动覆盖
- CLI：`mv-cut --template` help 列出 rock-solo（allowlist 来自注册表）
- 测试 `scripts/test-rock-solo-mv-prompt.mjs` 接入 `npm test`；文档 `docs/ROCK_SOLO_MV_PROMPT_STANDARD.md`

### Verification
- `npm test` 全绿（band / folk-solo / folk-duo / piano-ballad / rock-solo / redub / subtitle / review / resume / align）
- `node cli/director-master.mjs mv-templates` 输出 5 个模板
- 无 RunningHub / 无密钥 / 无大媒体

### Remaining / next night
- UI 模板下拉直接读 `listMvPromptTemplates()`
- 下一曲风：电子舞曲（dance-edm）或其他变体
- open PR 合并卫生：#4、#6–#13 仍 open，本 PR 堆叠在 piano-ballad #13 之上

## 2026-11-02 00:00 Asia/Shanghai — MV piano-ballad 模板 + 模板注册表

### Module chosen
**MV / 模板库扩展**（每晚至少新增一类曲风模板）。folk-duo 已落地，本晚加第四类 **piano-ballad（钢琴自弹自唱）**，并把 CLI 的模板 if/else 收敛为注册表，后续加曲风只需注册一项。无 RH 付费。

### 验收标准
- 无人声段只出场地远景/琴键手部/琴槌细节，不出歌手面部特写；人声段首镜为面部特写；vocal_enters 起点前不对脸、起点后切脸
- 句中不切；人设表/缺场景报错；六段顺序正确
- 注册表含 band/folk-solo/folk-duo/piano-ballad，`buildMvPromptForTemplate('folk-solo')` 与原函数输出一致；未知模板报错并列出可选项
- `npm test` 全绿

### Landed
- `buildPianoBalladMvPrompt` + `PIANO_BALLAD_MV_PROMPT_TEMPLATE_VERSION=piano-ballad-ref2va-v1`
- `MV_PROMPT_TEMPLATES` / `listMvPromptTemplates()` / `buildMvPromptForTemplate()`（+ d.ts）
- CLI：`mv-cut --template piano-ballad`（allowlist 来自注册表）；新增 `mv-templates` 列出模板，方便 AI 调用
- 测试 `scripts/test-piano-ballad-mv-prompt.mjs` 接入 `npm test`；文档 `docs/PIANO_BALLAD_MV_PROMPT_STANDARD.md`

### Verification
- `npm test` 全绿（band / folk-solo / folk-duo / piano-ballad / redub / subtitle / review / resume / align）
- `node cli/director-master.mjs mv-templates` 输出 4 个模板
- 无 RunningHub / 无密钥 / 无大媒体

### Remaining / next night
- UI 模板下拉直接读 `listMvPromptTemplates()`
- 下一曲风：电子/舞曲（dance-performance）或 摇滚独唱 / 说唱
- open PR 合并卫生：#4、#6–#12 仍 open，本 PR 堆叠在 #12 之上

## 2026-11-01 00:00 Asia/Shanghai — MV folk-duo 提示词模板 + CLI

### Module chosen
**MV / folk-duo 模板库扩展**（用户定稿方案 A：扩展 `lib/mv-prompt.mjs` + CLI；folk-solo 之后落地 folk-duo；参考 BV1dsxM6EEKn 吉他手+主唱）。无 RH 付费。

### Landed
- `buildFolkDuoMvPrompt` + `FOLK_DUO_MV_PROMPT_TEMPLATE_VERSION=folk-duo-ref2va-v1`
- 角色启发式（主唱/singer vs 吉他/guitar）；≥2 人物 + ≥1 场景；禁 identical-twin/copy，允许两张不同定妆
- 切镜：句中不切；无人声=场地远景或吉他手手部（不对主唱脸）；人声优先主唱脸 CU + 吉他手点缀；`vocal_enters` 混成
- CLI：`mv-cut --template folk-duo`（allowlist `band|folk-solo|folk-duo`）
- 测试：`scripts/test-folk-duo-mv-prompt.mjs` 接入 `npm test`
- Docs：design/plan + `docs/FOLK_DUO_MV_PROMPT_STANDARD.md`

### Verification
- `node scripts/test-folk-duo-mv-prompt.mjs` → ok
- `npm test` 全绿（含 band / folk-solo / folk-duo）
- 无 RunningHub / 无密钥 / 无大媒体提交

### Remaining / next night
- 下一曲风模板变体 **或** UI 模板下拉选择器 **或** Sprint 2 open PR 合并卫生（#4 / #6–#11 仍 open）
- folk-solo PR #11 与本 folk-duo 分支为堆叠关系，合入时注意 base

### Paths
- Design: `docs/superpowers/specs/2026-11-01-folk-duo-mv-prompt-design.md`
- Plan: `docs/superpowers/plans/2026-11-01-folk-duo-mv-prompt.md`

## 2026-10-26 会话 — Sprint 1 余项：MV 音画对齐检查（P0-4）

### Module chosen
**MV 音画对齐检查**（Sprint 1 剩余 P0-4）：导出/合成前纯函数报告，默认容差 80ms。

### Landed
- `lib/mv-av-alignment.mjs` (+ `.d.ts`)：`checkAvAlignment` / `formatAlignmentReport`
  - codes：AUDIO/VIDEO_DURATION_MISMATCH、AV_MISMATCH、TAIL_TRUNCATION、LEAD_SILENCE_MISMATCH、MISSING_AUDIO/VIDEO、INVALID_DURATION
  - 每条 issue 含中文 `message` + `suggestion`；`ok === false` 仅当存在 `severity: error`
- CLI：`mv-align-check --manifest <json> [--tolerance 0.08] [--require-video] [--require-audio|--no-require-audio]`
  - 字段别名：`duration`/`expectedDuration`、`exportedDuration`/`audioDuration`、顶层 lead silence
  - stdout JSON；`!ok` → `process.exitCode = 1`
- 示例：`examples/mv-align-fixture.json`（ok）、`examples/mv-align-fixture-bad.json`（多错误）
- 测试：`scripts/test-mv-av-alignment.mjs` 已接入 `npm test`

### Verification
- `npm test` → 既有套件 + mv-av-alignment 全绿
- CLI ok fixture → exit 0 / `ok:true`；bad fixture → exit 1 + issues
- 无 RH/网络/密钥；未合 main

### Remaining / next
- UI 导出前硬门禁（可选 soft report）未做
- P0-5 最终合成校验（顺序/空洞/重复）仍未做
- Sprint 2：RunningHub 多段显式化 / 可移植密钥 / 可观测

### Paths
- Design: `docs/superpowers/specs/2026-10-26-mv-av-alignment-design.md`
- Plan: `docs/superpowers/plans/2026-10-26-mv-av-alignment.md`

## 2026-10-25 会话 — Sprint 1 MV 审核状态 + 可恢复任务

### Module chosen
**MV 生产正确性**（定稿优先）：分段审核门禁 + 生成队列持久化 / jobId 续跑 / 失败重试。

### Landed
- `lib/mv-segment-review.mjs`：`pending|approved|submitted|failed` 纯函数 + 批量过滤
- `app/mv/page.tsx`：
  - 每段「通过审核」+ 状态标签（待审核/已审核/已提交/失败）
  - `enqueueGeneration` / 批量弹窗只接受 `approved`；无一 approved 则提示不入队
  - 「一键云端出完整 MV」自动切段+提示词后**停在 pending**，不再自动入队
  - 项目保存：`segmentReviews` / `generationQueue`（queued）/ `generationActive`
  - 恢复项目：按 jobId 续 `waitCloud`；恢复排队项并 `drain`；失败段「重试」
- `lib/mv-generation-resume.mjs`：resume 索引、队列规范化、active 序列化/恢复
- 测试：`test-mv-segment-review` + `test-mv-generation-resume` 已接入 `npm test`

### Verification
- `npm test` → mv-prompt + redub + subtitle + segment-review + generation-resume 全绿
- 未合 main；推送 `feature/mv-review-and-resume` → PR #4

### Manual checklist（需本机导演台）
1. 生成提示词 → 未点「通过审核」时本地/云端/批量均不可提交
2. 审核 2 段 → 批量默认只勾已审核；未审核 checkbox 禁用
3. 一键完整 MV → 只出提示词并提示去审核，不入队
4. 提交云端后刷新：有 jobId 的 running 段应继续轮询（需本地 RH 服务）
5. 人为失败段出现「重试」→ 可再次入队

### Remaining / next
- 音画对齐检查（Sprint 1 余力）→ 已在 2026-10-26 落地 lib+CLI
- Sprint 2：RunningHub 多段显式化 / 可移植密钥 / 可观测
- 实机 RH 续跑未在本环境验证（无本机 Comfy/RH）

### Paths
- Design: `docs/superpowers/specs/2026-10-25-mv-review-and-resume-design.md`
- Plan: `docs/superpowers/plans/2026-10-25-mv-review-and-resume.md`

## 2026-10-25 00:00 Asia/Shanghai — Subtitle V0 offline cues

### Module chosen
**视频后期配字幕** — highest gap (plan-only, zero code). Video gen / MV already wired. Standing rule: no RH paid retries → ship offline cue normalize + SRT/ASS exporters first.

### Landed
- `lib/subtitle-cues.mjs` (+ `.d.ts`): `normalizeCues`, `formatSrtTimestamp`, `cuesToSrt`, `cuesToAssBilingual`, `writeBilingualSubtitles`, `detectSubtitleWorkflowKind`
- CLI: `npm run director -- subtitle --cues <json> --out <dir> [--langs zh,en]`
- Missing-key path: `--video` without cues and without `RUNNINGHUB_API_KEY` → clear error, exit 1, no network
- Adapter stub: `detectSubtitleWorkflowKind` in `vite-plugins/runninghub-workflow-adapters.ts` (heuristic)
- Tests: `scripts/test-subtitle-cues.mjs` wired into `npm test`
- Docs: cherry-picked bilingual plan + Superpowers PM; design/plan under `docs/superpowers/`; V0.5 checkboxes updated

### Verification
- `node scripts/test-subtitle-cues.mjs` → ok
- `npm test` → mv-prompt + redub + subtitle ok
- CLI fixture dry-run wrote `.zh.srt` / `.en.srt` / `.bilingual.ass`
- No RH calls; no secrets committed

### New product asks (for backlog)
1. **V1 ASR adapter**: load RH API workflow JSON for Confucius4-R2T2; map upload + poll + parse to cues. Acceptance: with key, `--video` produces cues JSON under `workspace/subtitles/<jobId>/` without crashing on missing nodes.
2. **Cue editor API**: PATCH cues then re-export SRT/ASS without re-ASR. Acceptance: edit one cue text/times → exporters reflect change; invalid times rejected.
3. **Optional burn-in**: `ffmpeg` soft→hard sub when `--burn`. Acceptance: output mp4 plays with visible dual-line subs; skip cleanly if ffmpeg missing.

### Remaining gaps / blockers
- No live RH ASR until workflow JSON exported and key available (no paid retries tonight)
- Translation still caller-supplied (`translation` field); no LLM/API layer
- No UI entry on成片车厢 yet
- Open docs PRs #1 / #2 may overlap; this PR consolidates those docs + V0 code

### Suggested next-night plan
1. Export/save subtitle RH workflow JSON to `workspace/workflows/subtitle/cloud/` (account-side ID)
2. Wire `asr-r2t2` create/poll path behind key gate (single dry validate if free, else stub parse of fixture ASR output)
3. Map RH text/JSON outputs → `normalizeCues`
4. Minimal成片「配字幕」entry or task-center stub pointing at offline CLI for now

### Paths
- Design: `docs/superpowers/specs/2026-10-25-subtitle-v0-cues-design.md`
- Plan: `docs/superpowers/plans/2026-10-25-subtitle-v0-cues.md`
- Product plan: `docs/SUBTITLE_BILINGUAL_PLAN.md`
