# Lays the side-on frames of a gait study (tools/gait-study.mjs) out as two sheets to read left to right, top to bottom:
# start-side.jpg (every 0.05 s from the moment it sets off) and run-side.jpg (every 1/30 s at speed).
#   python tools/gait-sheet.py <the study's folder>
import sys, os, glob
from PIL import Image, ImageDraw
out = sys.argv[1]
def sheet(pattern, name, every, step, cols):
    files = sorted(glob.glob(os.path.join(out, pattern)))[::every]
    if not files: return
    w, h = 300, 360
    rows = (len(files) + cols - 1) // cols
    page = Image.new('RGB', (cols * w, rows * h), (0, 0, 0))
    for i, f in enumerate(files):
        im = Image.open(f).convert('RGB')
        im = im.crop((340, 0, 940, 720)).resize((w, h), Image.LANCZOS)
        ImageDraw.Draw(im).text((6, 4), f'{i * step:.2f} s', fill=(255, 255, 0))
        page.paste(im, ((i % cols) * w, (i // cols) * h))
    page.save(os.path.join(out, name), quality=88)
    print(name, page.size)
sheet('start-*.png', 'start-side.jpg', 1, 0.05, 9)
sheet('run-*.png', 'run-side.jpg', 2, 1 / 30, 10)
