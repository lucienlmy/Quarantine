# One sheet of every way of running that tools/gait-study.mjs was run on (shots/gaits/<n>/run-NN.png): a row each,
# eight moments of one stride side-on.
#   python tools/gaits-sheet.py <folder holding 1, 2, 3 ...> <name,name,...>
import sys, os, glob
from PIL import Image, ImageDraw, ImageFont
root, names = sys.argv[1], sys.argv[2].split(',')
w, h, cols, per = 250, 300, 8, 5
try: font = ImageFont.truetype('arialbd.ttf', 22)
except OSError: font = ImageFont.load_default()
for page_n in range(0, len(names), per):
    part = names[page_n:page_n + per]
    page = Image.new('RGB', (cols * w, len(part) * h), (0, 0, 0))
    for r, name in enumerate(part):
        files = sorted(glob.glob(os.path.join(root, str(page_n + r + 1), 'run-*.png')))
        pick = [files[int(i * (len(files) - 1) / (cols - 1))] for i in range(cols)] if files else []
        for i, f in enumerate(pick):
            page.paste(Image.open(f).convert('RGB').crop((340, 0, 940, 720)).resize((w, h), Image.LANCZOS), (i * w, r * h))
        ImageDraw.Draw(page).text((8, r * h + 6), f'{(page_n + r + 1) % 10}  {name}', fill=(255, 220, 60), font=font)
    out = os.path.join(root, f'gaits-{page_n // per + 1}.jpg')
    page.save(out, quality=88)
    print(out, page.size)
