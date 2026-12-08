# 段落类型 → 提示词模板（按人声位置自动判定）

先用 `scripts/classify_sections.py` 读歌词 SRT + 分段切点，判定每段属于哪一类，再套对应模板。**不同类型用不同模板，不要一套提示词打天下。**

```bash
python .agents/skills/meilin-mv/scripts/classify_sections.py \
  --srt <歌词.srt> --cuts 0,9,20,36.2,49.6,61.15,76.07,89.35 --out <sections.json>
```

判定规则（只依赖歌词时间轴，不重新做 ASR）：

| 位置 | 类型 | 判定 |
|---|---|---|
| 第一句歌词之前 | **前奏 intro** | 段末 ≤ 首句起点 |
| 两句歌词之间 | **间奏 interlude** | 空隙 ≥ `--min-gap`（默认 1.0s） |
| 最后一句歌词之后 | **尾奏 outro** | 段首 ≥ 末句终点 |
| 歌词覆盖 | **演唱 vocal** | 有歌词交集 |
| 整段无歌词 | **纯器乐 instrumental** | 无交集，再按全局位置归类 |

脚本会同时输出每段内的**无人声空隙**（必须闭嘴）和**建议**（空隙 ≥3s 时建议单独切段换模板）。

---

## T_INTRO — 前奏（无人声）

**机位原则：不出脸。** 前奏是给观众建立场景的时间，出脸就必然出现「没唱却在动嘴」。优先顺序：空镜远景风景 → 器乐/手部特写 → 人物背影/远景小人。

置顶块（写在 `finalPrompt` 第一行）：

```text
INTRO / INTERLUDE / OUTRO — NO FACE AND MOUTH COMPLETELY CLOSED (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):
Her face, chin, lips and mouth are NEVER in the frame at any time. <Audio 1> has NO vocals in this shot, so there is no singing and no lip movement: if any part of her face ever appears, her mouth is COMPLETELY CLOSED — lips together, no mouth opening, no mouthing words.
```

正文要点：
- `summary` 写死「EMPTY / NO people」或「face NOT in the frame」，并加一句「the shot stays this way for its entire duration」。
- `retention_analysis` 重复「her face never enters the frame」。
- `detailed_description` 末尾重复「no singing, no mouth movement」。
- 器乐特写要写清演奏方式（扫弦 strumming / 指弹 finger-picking），否则模型会给随机手部动作。

## T_INTERLUDE — 间奏（无唱词空隙）

间奏分两种情况：

**a) 段内空隙（< 3s，不切段）** → 用 T_VOCAL 模板 + 块 0 闭嘴约束置顶（见 PROMPT_BLOCKS.md）。切勿单独换模板，否则机位跳变。

**b) 独立间奏段（≥ 3s，单独切段）** → 用 T_INTRO 的「不出脸」写法，措辞改为：

```text
INTERLUDE — NO FACE AND MOUTH COMPLETELY CLOSED (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):
This shot covers an instrumental interlude with NO sung vocal. Her face, chin, lips and mouth are NEVER in the frame at any time. If any part of her face ever appears, her mouth is COMPLETELY CLOSED — no mouth opening, no mouthing words, no humming.
```

间奏适合做**机位切换点**：风景空镜、器乐特写、人物远景/背影，用来打破连续人脸特写的疲劳。

## T_OUTRO — 尾奏（末句之后）

尾奏是情绪收束，**不要停在张嘴状态**。置顶块：

```text
OUTRO — MOUTH COMPLETELY CLOSED, SHE HAS STOPPED SINGING (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):
The last sung line has already ended. She has stopped singing: her mouth is COMPLETELY CLOSED, lips gently together, teeth not visible, a calm soft closed-mouth smile, jaw relaxed. She does NOT open her mouth, does NOT part her lips, does NOT mouth words, does NOT hum, and makes NO mouth movement at all for the entire shot.
```

正文要点：
- 写「she holds a soft closed-mouth smile and looks out at the sea」，给一个不张嘴的情绪出口。
- 镜头语言：缓慢拉远 / 轻微后移 / 定格，**不要**切到新机位再硬切回。
- 若尾奏极短（< 1s），不必单独切段，用 T_VOCAL + 块 0 即可。

## T_VOCAL — 演唱（对口型）

标准六段式 + 块 0 闭嘴约束置顶 + 光线/身份/构图块（见 PROMPT_BLOCKS.md）。要点：
- `<Audio 1>` 是口型唯一权威，写「Mouth shape, breathing, and phrasing must stay in sync with <Audio 1>」。
- 段首前奏空隙、句间间奏、段尾尾奏一律闭嘴——由块 0 覆盖，**不要**在正文里写「she sings continuously」，那会覆盖闭嘴约束。
- `overall_soundscape` 写「Follow <Audio 1> exactly for lip motion and timing; do not add extra voices or repeated syllables.」

## T_INSTRUMENTAL — 纯器乐（无歌词段落）

用于纯音乐/伴奏段。按全局位置套 T_INTRO / T_INTERLUDE / T_OUTRO 的置顶块，正文按内容选空镜或器乐特写。

---

## 常见坑

1. **只写「before the first sung line」** → 句间间奏照样张嘴。必须写全 intro + interlude + outro。
2. **闭嘴块写在末尾** → 压不住模型自发跟唱，必须置顶并标 `HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW`。
3. **前奏出脸** → 无论怎么写闭嘴，音频驱动下仍可能动嘴。前奏/独立间奏优先不出脸。
4. **尾奏停不住** → 末句结束后模型会延续口型，必须显式写「she has stopped singing」+ 闭嘴 + 一个不张嘴的情绪动作。
5. **歌词时间戳有 ±0.15s 误差** → 判定边界用 `--pad` 外扩，验收时按画面实际张嘴时刻核对。
