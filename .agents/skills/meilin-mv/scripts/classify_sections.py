#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
按人声位置 + 歌词时间轴，把 MV 的每个分段判定为 前奏 / 间奏 / 尾奏 / 演唱，
并给出该段应使用的提示词模板。

用法：
  python scripts/classify_sections.py \
      --srt workspace/mv/kamila-jp3/成片/kamila-jp3_lyrics_v2.srt \
      --cuts 0,9,20,36.2,49.6,61.15,76.07,89.35 \
      --out  workspace/mv/kamila-jp3/sections.json

  # 或用分段 JSON（[{"id":"c01","start":0,"end":9}, ...]）
  python scripts/classify_sections.py --srt x.srt --segments segs.json

判定规则（只依赖歌词时间轴，不重新做 ASR）：
  - 歌词行之前的时间      → 前奏 intro
  - 两行歌词之间的空隙    → 间奏 interlude
  - 最后一行歌词之后      → 尾奏 outro
  - 有歌词覆盖的时间      → 演唱 vocal
  - 整段无任何歌词        → 纯器乐 instrumental（再按全局位置归入前奏/间奏/尾奏）

阈值：
  --min-gap   两行歌词间隔小于该值视为连唱，不算间奏（默认 1.0s）
  --long-silent  段内无人声空隙 ≥ 该值时，建议单独切段换模板（默认 3.0s）
  --pad       歌词时间戳误差补偿，判定边界向外扩（默认 0.15s）

退出码 0；任何段落若出现「有人脸机位却含无人声空隙」会在报告里标 WARN。
"""
import argparse
import json
import re
import sys

TPL = {
    "intro": "T_INTRO（无人声前奏模板）",
    "interlude": "T_INTERLUDE（间奏模板）",
    "outro": "T_OUTRO（尾奏模板）",
    "vocal": "T_VOCAL（演唱对口型模板）",
    "instrumental": "T_INSTRUMENTAL（纯器乐模板）",
}


def parse_srt(path):
    txt = open(path, encoding="utf-8-sig").read()
    blocks = re.split(r"\n\s*\n", txt.strip())
    lines = []
    pat = re.compile(
        r"(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)")
    for b in blocks:
        rows = [x.strip() for x in b.strip().splitlines() if x.strip()]
        if len(rows) < 2:
            continue
        m = None
        for r in rows:
            m = pat.search(r)
            if m:
                break
        if not m:
            continue
        g = [int(x) for x in m.groups()]
        s = g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000.0
        e = g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000.0
        text = "".join(rows[rows.index(r) + 1:]) if r in rows else ""
        lines.append({"start": round(s, 3), "end": round(e, 3), "text": text})
    lines.sort(key=lambda x: x["start"])
    return lines


def subtract(a, b):
    """区间 a - b，a/b = (start, end)"""
    out, cur = [], a[0]
    for s, e in sorted(b):
        if e <= cur:
            continue
        if s >= a[1]:
            break
        if s > cur:
            out.append((cur, min(s, a[1])))
        cur = max(cur, e)
        if cur >= a[1]:
            break
    if cur < a[1]:
        out.append((cur, a[1]))
    return out


def classify(lyrics, segs, min_gap, long_silent, pad):
    first_vocal = lyrics[0]["start"] if lyrics else None
    last_vocal = lyrics[-1]["end"] if lyrics else None
    report = []
    for sg in segs:
        s, e = sg["start"], sg["end"]
        inside = []
        for l in lyrics:
            ls, le = max(s, l["start"] - pad), min(e, l["end"] + pad)
            if le > ls:
                inside.append((ls, le, l["text"]))
        vocal = [(x[0], x[1]) for x in inside]
        silent = subtract((s, e), vocal)
        # 合并过短的静音碎片
        merged = []
        for a, b in silent:
            if merged and a - merged[-1][1] < min_gap:
                merged[-1] = (merged[-1][0], b)
            else:
                merged.append((a, b))
        parts = []
        for a, b in merged:
            if b - a < min_gap:
                continue
            if first_vocal is not None and b <= first_vocal + pad:
                kind = "intro"
            elif last_vocal is not None and a >= last_vocal - pad:
                kind = "outro"
            else:
                kind = "interlude"
            parts.append({"kind": kind, "start": round(a, 3), "end": round(b, 3),
                          "dur": round(b - a, 3)})
        if not vocal:
            if first_vocal is not None and e <= first_vocal + pad:
                main = "intro"
            elif last_vocal is not None and s >= last_vocal - pad:
                main = "outro"
            else:
                main = "instrumental"
        else:
            main = "vocal"
        # 模板建议
        if main == "vocal":
            tpl = TPL["vocal"] + " + 块 0 闭嘴约束（置顶）"
        else:
            tpl = TPL[main]
        long_sil = [p for p in parts if p["dur"] >= long_silent]
        advice = []
        if main == "vocal" and parts:
            advice.append("段内含无人声空隙：闭嘴约束必须置顶写入 finalPrompt")
        if long_sil:
            advice.append("存在 ≥%.1fs 的无人声空隙（%s），建议单独切段改用对应无人声模板"
                          % (long_silent, ", ".join("%s %.2f-%.2f" % (p["kind"], p["start"], p["end"]) for p in long_sil)))
        if main in ("intro", "interlude", "outro", "instrumental"):
            advice.append("本段全程无人声：优先用空镜/远景风景/器乐手部特写，不出脸；若出脸必须闭嘴")
        report.append({
            "id": sg.get("id", "seg%02d" % (len(report) + 1)),
            "start": s, "end": e, "dur": round(e - s, 3),
            "main": main,
            "template": tpl,
            "vocal_ranges": [{"start": round(a, 3), "end": round(b, 3), "text": t}
                             for a, b, t in inside],
            "silent_ranges": parts,
            "advice": advice,
        })
    return report


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--srt", required=True)
    ap.add_argument("--cuts", help="逗号分隔的切点，如 0,9,20,36.2")
    ap.add_argument("--segments", help="分段 JSON 文件")
    ap.add_argument("--out", help="输出 JSON 路径")
    ap.add_argument("--min-gap", type=float, default=1.0)
    ap.add_argument("--long-silent", type=float, default=3.0)
    ap.add_argument("--pad", type=float, default=0.15)
    a = ap.parse_args()

    lyrics = parse_srt(a.srt)
    if not lyrics:
        print("ERROR: SRT 解析不到歌词行", file=sys.stderr)
        return 2
    if a.segments:
        segs = json.load(open(a.segments, encoding="utf-8"))
    elif a.cuts:
        c = [float(x) for x in a.cuts.split(",") if x.strip()]
        segs = [{"id": "seg%02d" % (i + 1), "start": c[i], "end": c[i + 1]}
                for i in range(len(c) - 1)]
    else:
        print("ERROR: 需要 --cuts 或 --segments", file=sys.stderr)
        return 2

    rep = classify(lyrics, segs, a.min_gap, a.long_silent, a.pad)

    print("全局：首句 %.2fs，末句结束 %.2fs" % (lyrics[0]["start"], lyrics[-1]["end"]))
    print("-" * 78)
    for r in rep:
        print("[%s] %.2f-%.2f (%.2fs)  类型=%s" % (r["id"], r["start"], r["end"], r["dur"], r["main"]))
        print("    模板：%s" % r["template"])
        for v in r["vocal_ranges"]:
            print("    演唱 %.2f-%.2f  %s" % (v["start"], v["end"], v["text"]))
        for p in r["silent_ranges"]:
            print("    %s %.2f-%.2f (%.2fs) → 必须闭嘴" % (p["kind"], p["start"], p["end"], p["dur"]))
        for ad in r["advice"]:
            print("    ! %s" % ad)
    print("-" * 78)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump({"lyrics": lyrics, "sections": rep}, f, ensure_ascii=False, indent=2)
        print("已写出：%s" % a.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
