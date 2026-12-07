# 梅林工作流改造逐节点清单

基线模板：`H3数字人对口型-VRGDG-AudioDrive-Meilin-mystxx0.5-896x512.json`（896×512 / 24fps）。
所有改造**另存新文件**，spec 的 `workflow` 字段指向新文件。原模板不动。

## 节点 ID 速查（基线模板固定）

| ID | 节点 | 作用 | 改造 |
|---|---|---|---|
| 136 | MiniMaxH3ReferenceToVideo | R2V 生视频主节点 | `ref_image_size` match→max |
| 137 / 139 | LoadImage | 人物 / 场景参考图 | 每次替换图片 |
| 144 | 提示词输入 | 最终 prompt | 每次替换 |
| 225 | LoadAudio | 主音频（口型权威） | 每次替换 |
| 119 / 120 | VAE / AudioVAE | 视频/音频 VAE | 不动 |
| 179 | LoraLoaderModelOnly | turbo 加速 LoRA (0.75) | **保留**，维持 6 步 |
| 239 | LoraLoaderModelOnly | MysticXXX (0.5) | **0.5 → 0.0** |

## 改造 1：身份保真

```python
w['239']['inputs']['strength_model'] = 0.0          # 关欧美化 LoRA
w['136']['inputs']['ref_image_size'] = 'max'        # 2048px 身份保真管线
```

两个改动缺一不可。实测：
- 基线（mystxx 0.5 + match）：大圆眼、高鼻梁、厚唇、长脸，明显欧美化。
- 只 mystxx=0（match 不变）：眼睛略小、脸略短，仍偏欧美。
- mystxx=0 + max：眼睛细长内双、鼻梁降低、脸变小，**接近参考图**。

`ref_image_size` 官方 tooltip：
> 'match' scales each ref (down only, keeping aspect) to the generation's pixel area; 'max' uses the reference pipeline's 2048px short edge for best identity fidelity. Reference tokens ride through every sampling step, so 'max' can be several times slower.

代价：max 明显变慢（参考 tokens 贯穿每步采样），实测单段 6.58s 视频生成时间可接受。

## 改造 2/3：硬约束提示词

见 `PROMPT_BLOCKS.md`。光线与种族两块要同时写进 `summary` 和 `detailed_description`，并在 `retention_analysis` 重复恒定约束。

## 改造 4：AddGuide 续接（动态注入，不进静态 JSON）

由 `scripts/run_chain_test.py` 在提交前改 API prompt：

```
VHS_LoadVideoPath(上段, skip_first_frames=总帧-N, frame_load_cap=N)
  └─ image → MiniMaxH3AddGuide.image
LoadAudio(重叠段 N 帧对应音频) → AddGuide.audio
AddGuide(positive=136:0, latent=136:1, frame_idx=0, vae=119, audio_vae=120)
  └─ positive → BasicGuider.conditioning   # 原 conditioning 改吃 AddGuide 输出
```

AddGuide 只输出 positive；latent 仍走 R2V → AudioDrive → Sampler 原链路，口型驱动不受影响。

### 参数

- `N=22` 帧（24fps 下 0.92s）。
- 主音频：从重叠起点到本段结束（含 N 帧重叠）。
- 重叠段音频：单独裁出这 N 帧的源音频。
- 生成后：`ffmpeg -vf "select=gte(n\,N),setpts=PTS-STARTPTS" -an` 裁掉前 N 帧。
- 拼接：concat 上段 + 裁头段，音轨从源音频按时间范围重新封装。

### 实测验收数据（22 帧重叠）

| 指标 | 独立生成 | 续接后 |
|---|---|---|
| 接缝帧差 | 52.92 | 8.23（降 84%） |
| 段内正常相邻帧差 | 3.8–5.96 | 6.0–10.5 |
| 亮度跳变 | 121.0→126.2 (+5.2) | 131.7→132.1 (+0.4) |
| 重叠段与上段末 22 帧差 | — | 4.58（≈段内相邻差 4.55） |

AddGuide 是条件引导不是硬 pin，重叠段有轻微重绘但肉眼不可见。

### 代价

- 每段多生成 N 帧（+0.92s），单段耗时约 200s→273s。
- **必须串行**：后段依赖前段末帧，不能并行。
- 跨机位切换不要用续接（视角本就不同，硬切即可）。

## 参考图 pad（构图修正）

见 `templates/make_pad_refs.py`。顶部留白需迭代：15% 留白时头仍可能贴边，逐步加大 `TOP_GAP` 直到验收通过。中景必用 pad；特写 pad 要平衡「头顶留白」与「脸部特写感」。
