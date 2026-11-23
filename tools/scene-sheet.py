# Lays a list of subjects' corridor pictures (concepts/<list>/<id>/images_N.png) out to choose from:
# concepts/<list>-sheet-N.jpg, one subject a row, both takes side by side.
#   python tools/scene-sheet.py <list, e.g. subjects-3> [rows a sheet, default 2]
import io, json, os, sys
from PIL import Image, ImageDraw, ImageFont
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
name = sys.argv[1] if len(sys.argv) > 1 else 'subjects-3'
subjects = json.load(io.open(os.path.join(root, 'concepts', name + '.json'), encoding='utf-8'))
rows = int(sys.argv[2]) if len(sys.argv) > 2 else 2
W, H = 1280, 720
try: font = ImageFont.truetype('arialbd.ttf', 34)
except OSError: font = ImageFont.load_default()
for n in range(0, len(subjects), rows):
    part = subjects[n:n + rows]
    page = Image.new('RGB', (2 * W, len(part) * H), (0, 0, 0))
    for i, s in enumerate(part):
        for j in range(2):
            f = os.path.join(root, 'concepts', name, s['id'], f'images_{j}.png')
            if not os.path.exists(f): continue
            page.paste(Image.open(f).convert('RGB').resize((W, H), Image.LANCZOS), (j * W, i * H))
            ImageDraw.Draw(page).text((j * W + 18, i * H + 12), f"{n + i + 1}{'AB'[j]}  {s['label']}", fill=(255, 220, 60), font=font)
    out = os.path.abspath(os.path.join(root, 'concepts', f'{name}-sheet-{n // rows + 1}.jpg'))
    page.save(out, quality=90)
    print(out, page.size)
