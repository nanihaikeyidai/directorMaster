# 2026-12-05 MV 本地默认改为 VRGDG Audio Drive 数字人工作流

## 背景

2026-12-03 用户审片指出，梅林上「能文能武」H3 成片没有把参考音频真正喂进工作流，嘴型没有对着原曲走。同日指定把 RunningHub「H3数字人对口型」（曹同学，源帖 2092500387885576193）单独做成梅林数字人工作流，复用已有 `comfyui-vrgamedevgirl-main` 节点包，并作为 directorMaster / MV Master 的本地默认。12/03 晚已在梅林写出 API 图，但提交落在过期分支 `feature/mv-character-pack-ui`，且 MV 页默认路径 / localStorage 迁移 / `npm test` 接线因该分支上有无关 WIP 而未提交。12/04 02:00 试跑因梅林离线未开始。

本夜把这套工作流接到最新栈顶 `feature/mv-lipsync-qc-known-ratio`，补上页面默认与测试，不新开曲风，不把抽帧 QC 接到 finalize / MV 页。

## 目标

本地生成默认走 MiniMaxH3ReferenceToVideo + VRGDG_MiniMaxH3AudioDrive（源音频锁定潜空间口型，成片封装原声）。仍兼容原 MiniMaxH3Director 工作流。云端路径不得误用这张本机图。

## 行为

1. 默认本地工作流为 `workspace/workflows/mv/local/minimax_h3_vrgdg_digital_human.json`（梅林 16GB：NVFP4 编码、896×512、LightX2V LoRA）。归档目录保留官方 API 参考图 `h3-digital-lipsync-cao-rh-official-api.json` 与原 Director 混合图。
2. `detectLocalWorkflowKind` / `isSupportedLocalWorkflow`：识别 `director` 与 `digital-human`。校验、编译、提交按种类分支。
3. `patchDigitalHumanWorkflow` 每次只编译一个片段：绑定参考图与源音频到 ReferenceToVideo 与 AudioDrive（同一条修剪/源音频），写入提示词与 896×512 等设置。多段由 CLI / MV 页按段依次提交，不再编进 Director 时间线。
4. `resolveSavedLocalWorkflowPath`：空值、旧默认混合图、以及遗留 `workspace\\workflows\\mv-local` 路径迁移到新默认；用户自选的其他本地 JSON 保留。
5. MV 页校验不再只认 MiniMaxH3Director；批量文案说明数字人按段提交。本地默认生成设置为 6 步、896×512、res_multistep。
6. `runCloud` 若读到数字人图则报错，避免把本机默认图交给 RunningHub / Director 云端路径。
7. 将 UI 图转 API 时，若 CLIP 已是 MiniMax H3 编码器（含 NVFP4）则不再改写；只有非 H3 编码器才落到 `qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors`。

## 非目标

- 不在本夜修改云端默认工作流（仍是像素幻想）。
- 不把 `mv-lipsync-qc --video` 接到 finalize / MV 页。
- 不提交密钥、隐私路径或大生成物；工作流 JSON 只含模型名与节点拓扑。

## 验收

- 默认图与官方 API 参考图都判定为 `digital-human`；原混合图仍判定为 `director` 且 `isSupportedLocalWorkflow` 为真。
- `resolveSavedLocalWorkflowPath`：空 / 旧默认 / 遗留 `mv-local` 路径回到新默认，自定义路径保持不变。
- `patchDigitalHumanWorkflow` 后，ReferenceToVideo 的图/音频与 AudioDrive `source_audio` 绑定一致，提示词写入，校验通过；缺图、多段校验失败。
- `npm test` 全绿，含 `scripts/test-mv-local-digital-human.mjs`。
