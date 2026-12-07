from PIL import Image

BASE = 'D:/HermesWorkspace/directorMaster/workspace/mv/kamila-jp3/assets/人物/'
# 与 kamila_new_front_pad.png 同规格：896x512 灰底，人物居中缩小，头顶留白
W, H = 896, 512
GRAY = (128, 128, 128)

# 顶部留白充足（约15%），保证生成时头顶完整入画；人物仍足够大保持特写感
TARGET_H = 400  # 人物块高度（占画框78%）
TOP_GAP = 75    # 头顶留白

for src, dst in [('kamila_new_front.png', 'kamila_face_pad.png'),
                 ('kamila_new_side.png', 'kamila_side_pad.png')]:
    im = Image.open(BASE + src).convert('RGB')
    sh = TARGET_H / im.height
    nw = int(im.width * sh)
    im = im.resize((nw, TARGET_H), Image.LANCZOS)
    canvas = Image.new('RGB', (W, H), GRAY)
    x = (W - nw) // 2
    y = TOP_GAP
    canvas.paste(im, (x, y))
    canvas.save(BASE + dst)
    print(dst, '人物块', (nw, TARGET_H), '位置', (x, y), '头顶留白=', y, 'px (%.0f%%)' % (100*y/H))
