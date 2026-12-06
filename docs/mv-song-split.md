# MV 歌曲分句（Confucius4-R2T2）

把「用 Confucius 模型拆分歌曲段落」固化成 director-master CLI 命令。

## 为什么不用 ASR 歌词 cue 直接切

实测（卡米拉 bossa nova，89.35s）：ASR 歌词 cue 的句界不可靠——
一条 cue 会合并多个乐句（11.4s / 14.4s），且切点常落在音节中间
（34.55s 处 RMS 0.085，0.05s 后立刻升到 0.186）。

可靠边界 = **VAD 人声间隙 ∩ 低 RMS 能量谷**，ASR cue 只用来限定搜索窗口。

## 命令

### 1. 完整分句（转写 + 切点规划）

```bash
node cli/director-master.mjs mv-song-split \
  --audio path/to/song.mp3 \
  --out workspace/song-split \
  --language Chinese \
  --segment-seconds 5 \
  --max-duration 14
```

流程：ffmpeg 转 16k mono wav → 节点自带 worker Python 3.12 跑
Confucius4-R2T2 → 生成 energy hops → 规划切点。

输出目录（`--out`）：
- `transcript_r2t2.json` — R2T2 转写（含 `segments[]` 的 speech_start/end_sample、end_reason）
- `hops.json` — 0.25s 能量 hops（rmsDb/midDb/bassDb）
- `song_split.json` — 切点清单：`cuts`（秒数组）、`cutCsv`（可直接喂 `mv-cut-check --cuts`）、
  `segments`（每段起止/时长/切点来源）、`evidence`（VAD 间隙、silence 边界、能量谷列表）、`warnings`

### 2. 复用转写结果重新规划（离线，不跑模型）

```bash
node cli/director-master.mjs mv-song-split-plan \
  --transcript workspace/song-split/transcript_r2t2.json \
  --hops workspace/song-split/hops.json \
  --max-duration 14
```

已有 transcript 时只想换切分参数（如从 14s 改 10s）用这个，秒级完成。

## 切分算法（`lib/mv-song-split.mjs`，纯函数）

1. **强边界**：R2T2 `end_reason === 'silence'` 的窗口末尾 + 相邻窗口
   `speech_start` 明显晚于上一窗口 `speech_end` 的 VAD 间隙中点（默认 ≥0.18s）。
2. **弱边界**：非人声活跃且 RMS 低于 -38dB 的局部能量谷（只在强边界缺失于时长窗口时用）。
3. 从 0 开始贪心：在 `[cursor+minDuration, cursor+maxDuration]` 窗口内取最靠后的强边界；
   无强边界则取能量谷；再无则取时长上限并吸附到附近（±0.3s）能量谷。
4. 所有段强制 ≤ `maxDurationSec`（默认 14，VRGDG/MiniMax H3 舒适上限），每段 ≥ `minDurationSec`（默认 2）。

## 与现有体系对接

- `cutCsv` 直接给 `mv-cut-check --cuts <csv> --hops-json hops.json` 做句界校验。
- `mv-cut` 用同一份 cuts 生成分段 spec。

## 环境与铁律

- 必须用 `comfyui-confucius-r2t2-t8` 节点自带的 worker Python 3.12
  （`.runtime/worker/Scripts/python.exe`），系统 Python 的 `.pyd` 版本不匹配。
- 语言显式指定（`Chinese`/`Japanese`/...），`Auto` 对混唱不可靠。
- `--segment-seconds` 默认 5；歌曲/快口播别用 20（一条 cue 塞 40+ 字）。
- 节点路径可用 `CONFUCIUS_NODE_ROOT` 环境变量或 `--node-root` 覆盖。

测试：`npm run test:mv-song-split`
