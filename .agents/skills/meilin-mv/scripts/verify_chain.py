#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""验证续接实验：重叠 22 帧是否被锚定、裁掉后接缝是否连续。"""
import subprocess, os, sys
import numpy as np
from PIL import Image

BASE = os.path.dirname(os.path.abspath(__file__))
REPO = 'D:/HermesWorkspace/directorMaster'
PREV = REPO + '/workspace/outputs/videos/director-mv-digital-human-segment-seg03-fix_00002-audio.mp4'
RAW = os.path.join(BASE, '续接实验', 'chain_raw.mp4')
N = 22
TMP = os.path.join(BASE, '_frames')
os.makedirs(TMP, exist_ok=True)


def frames(path, start, count, tag):
    out = os.path.join(TMP, tag)
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        os.remove(os.path.join(out, f))
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', path, '-vf',
                    'select=between(n\\,%d\\,%d)' % (start, start + count - 1),
                    '-vsync', '0', os.path.join(out, '%03d.png')], check=True)
    files = sorted(os.listdir(out))
    return [np.array(Image.open(os.path.join(out, f)).convert('RGB')).astype(float) for f in files]


def mad(a, b):
    return float(np.abs(a - b).mean())


print('=== 1) 重叠段锚定检查：上段末22帧 vs 新段前22帧 ===')
prev_tail = frames(PREV, 328 - N, N, 'prev_tail')
new_head = frames(RAW, 0, N, 'new_head')
print('帧数 prev_tail=%d new_head=%d' % (len(prev_tail), len(new_head)))
diffs = [mad(prev_tail[i], new_head[i]) for i in range(min(len(prev_tail), len(new_head)))]
print('逐帧平均绝对差(0-255):', [round(d, 1) for d in diffs])
print('重叠段平均差: %.2f' % (sum(diffs) / len(diffs)))

print()
print('=== 2) 正常运动基准：上段内部相邻帧差 ===')
prev_mid = frames(PREV, 150, 12, 'prev_mid')
inner = [mad(prev_mid[i], prev_mid[i + 1]) for i in range(len(prev_mid) - 1)]
print('相邻帧差:', [round(d, 2) for d in inner])
print('平均相邻帧差: %.2f' % (sum(inner) / len(inner)))

print()
print('=== 3) 接缝处跳变：上段末帧 -> 新段第22帧（裁掉重叠后） ===')
last_prev = prev_tail[-1]
first_after = frames(RAW, N, 6, 'new_after')
print('上段末帧 vs 新段裁后首帧 差: %.2f' % mad(last_prev, first_after[0]))
print('新段裁后相邻帧差:', [round(mad(first_after[i], first_after[i + 1]), 2)
                          for i in range(len(first_after) - 1)])

print()
print('=== 4) 亮度连续性（排查闪烁） ===')
for name, arr in [('上段末22帧', prev_tail), ('新段前22帧', new_head), ('新段裁后6帧', first_after)]:
    print(' %s 平均亮度: %.1f' % (name, np.mean([f.mean() for f in arr])))
