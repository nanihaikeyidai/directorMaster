#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""H3 段间续接小实验：用官方 MiniMaxH3AddGuide 把上一段末 22 帧锚定到 frame_idx 0。

做法（依据 docs.comfy.org「MiniMax H3 native」）：
  - 上一段最后 22 帧作为 image batch 锚定到下一段的 frame_idx 0
  - 这 22 帧对应的音频裁出来接 AddGuide.audio（音频从 frame_idx 处开始）
  - AddGuide 只输出 positive，latent 仍走 R2V -> AudioDrive -> Sampler 原链路
  - 生成后裁掉前 22 帧（重叠段）再与上一段拼接
"""
import argparse, json, os, shutil, time, urllib.request

BASE = os.path.dirname(os.path.abspath(__file__))
COMFY = 'http://127.0.0.1:8188'
COMFY_INPUT = 'F:/Work-Fisher纯净包2026.8.7/ComfyUI/input'
COMFY_OUTPUT = 'F:/Work-Fisher纯净包2026.8.7/ComfyUI/output'
WF = 'F:/Work-Fisher纯净包2026.8.7/ComfyUI/user/default/workflows/H3数字人对口型-VRGDG-AudioDrive-Meilin-mystxx0.5-896x512.json'
REPO = 'D:/HermesWorkspace/directorMaster'

op = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def http_json(path, payload=None, timeout=60):
    data = None if payload is None else json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(COMFY + path, data=data,
                                 headers={'Content-Type': 'application/json'})
    return json.loads(op.open(req, timeout=timeout).read())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--prev-video', required=True, help='上一段视频绝对路径')
    ap.add_argument('--main-audio', required=True, help='主音频文件名(已在 ComfyUI input)')
    ap.add_argument('--guide-audio', required=True, help='重叠段音频文件名(已在 ComfyUI input)')
    ap.add_argument('--person', default='kamila_new_front_pad.png')
    ap.add_argument('--scene', default='beach_scene.png')
    ap.add_argument('--prompt-file', required=True)
    ap.add_argument('--skip', type=int, default=306)
    ap.add_argument('--frames', type=int, default=22)
    ap.add_argument('--frame-idx', type=int, default=0)
    ap.add_argument('--seed', type=int, default=704)
    ap.add_argument('--prefix', default='video/chain-test')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    wf = json.load(open(WF, encoding='utf-8'))

    # 1) 参考图 / 主音频 / 提示词
    wf['137']['inputs']['image'] = a.person
    wf['139']['inputs']['image'] = a.scene
    wf['225']['inputs']['audio'] = a.main_audio
    wf['144']['inputs']['prompt'] = open(a.prompt_file, encoding='utf-8').read().strip()

    # 2) 新节点 id
    ids = [int(k) for k in wf if str(k).isdigit()]
    nxt = max(ids) + 1
    id_load = str(nxt)       # VHS_LoadVideoPath
    id_guide_audio = str(nxt + 1)   # LoadAudio（重叠段）
    id_add = str(nxt + 2)    # MiniMaxH3AddGuide

    wf[id_load] = {
        'class_type': 'VHS_LoadVideoPath',
        'inputs': {
            'video': a.prev_video,
            'force_rate': 0,
            'custom_width': 0,
            'custom_height': 0,
            'frame_load_cap': a.frames,
            'skip_first_frames': a.skip,
            'select_every_nth': 1,
            'format': 'None',
        },
    }
    wf[id_guide_audio] = {
        'class_type': 'LoadAudio',
        'inputs': {'audio': a.guide_audio, 'audioUI': ''},
    }
    wf[id_add] = {
        'class_type': 'MiniMaxH3AddGuide',
        'inputs': {
            'positive': ['136', 0],      # R2V 的 conditioning
            'latent': ['136', 1],        # R2V 的 latent
            'frame_idx': a.frame_idx,
            'vae': ['119', 0],           # video vae
            'audio_vae': ['120', 0],     # audio vae
            'image': [id_load, 0],       # 上一段末 N 帧
            'audio': [id_guide_audio, 0],
        },
    }

    # 3) BasicGuider 改吃 AddGuide 的 positive；latent 链路不变
    wf['126']['inputs']['conditioning'] = [id_add, 0]

    # 4) seed 与输出前缀
    wf['129']['inputs']['noise_seed'] = a.seed
    wf['218']['inputs']['filename_prefix'] = a.prefix

    print('提交工作流：AddGuide node=%s  frame_idx=%d  frames=%d  skip=%d  seed=%d'
          % (id_add, a.frame_idx, a.frames, a.skip, a.seed))
    res = http_json('/prompt', {'prompt': wf, 'client_id': 'chain-test'})
    pid = res['prompt_id']
    print('prompt_id =', pid)

    t0 = time.time()
    while True:
        time.sleep(10)
        hist = http_json('/history/' + pid)
        if pid in hist:
            h = hist[pid]
            st = h.get('status', {})
            if st.get('status_str') == 'error':
                print('ERROR:', json.dumps(st, ensure_ascii=False)[:1500])
                for nid, nout in h.get('outputs', {}).items():
                    print(' node', nid, json.dumps(nout, ensure_ascii=False)[:300])
                raise SystemExit(1)
            vids = []
            for nid, nout in h.get('outputs', {}).items():
                for key in ('gifs', 'videos', 'images'):
                    for item in nout.get(key, []) or []:
                        if isinstance(item, dict) and str(item.get('filename', '')).endswith('.mp4'):
                            vids.append(item)
            if vids:
                v = vids[0]
                src = os.path.join(COMFY_OUTPUT, v.get('subfolder', ''), v['filename'])
                if not os.path.exists(src):
                    src = os.path.join(COMFY_OUTPUT, 'video', v['filename'])
                shutil.copy2(src, a.out)
                print('完成 %.0fs -> %s' % (time.time() - t0, a.out))
                print('meta:', json.dumps(v.get('metadata', {}), ensure_ascii=False))
                return
        if time.time() - t0 > 1500:
            print('超时')
            raise SystemExit(2)


if __name__ == '__main__':
    main()
