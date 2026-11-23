# Lays the subjects' concept pictures (concepts/subjects/<id>/images_N.png) out on sheets to choose from:
# concepts/subjects-1.jpg and subjects-2.jpg, four subjects a sheet, both pictures of each side by side.
#   python tools/subject-sheet.py
import io, json, os
from PIL import Image, ImageDraw, ImageFont
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
subjects = json.load(io.open(os.path.join(root, 'concepts', 'subjects.json'), encoding='utf-8'))
W, H, BAR = 480, 640, 44
try: font = ImageFont.truetype('arial.ttf', 26)
except OSError: font = ImageFont.load_default()
for n in range(0, len(subjects), 4):
    row = subjects[n:n + 4]
    page = Image.new('RGB', (len(row) * 2 * W, H + BAR), (18, 18, 18))
    for i, s in enumerate(row):
        for j in range(2):
            f = os.path.join(root, 'concepts', 'subjects', s['id'], f'images_{j}.png')
            if not os.path.exists(f): continue
            page.paste(Image.open(f).convert('RGB').resize((W, H), Image.LANCZOS), ((i * 2 + j) * W, BAR))
        ImageDraw.Draw(page).text((i * 2 * W + 12, 8), f"{n + i + 1}. {s['label']}   (A left, B right)", fill=(235, 235, 235), font=font)
    out = os.path.join(root, 'concepts', f'subjects-{n // 4 + 1}.jpg')
    page.save(out, quality=90)
    print(out, page.size)
