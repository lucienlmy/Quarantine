# The cover from a real frame of the game: the QUARANTINE lettering lifted off the earlier key art (light letters on
# near black, so how light a point is says how much of it is letter) and laid over the frame, wide and tall.
#   python -I tools/cover-title.py <wide frame .png> [<crop centre x for the tall cover, in the frame's pixels>]
#   -> cover/final/wide.png (2560x1440), cover/final/tall.png (1200x1800), and title-*.png, the lettering alone
import os, sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
C = os.path.join(ROOT, 'cover')
OUT = os.path.join(C, 'final')
os.makedirs(OUT, exist_ok=True)

def lift(path, box):
    """The lettering inside box (left, top, right, bottom) as RGBA: its letters opaque, the dark round them gone."""
    im = np.asarray(Image.open(path).convert('RGB').crop(box), dtype=np.float32) / 255
    lum = im @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    a = np.clip((lum - 0.22) / (0.5 - 0.22), 0, 1)
    a = a * a * (3 - 2 * a)
    img = Image.fromarray((np.dstack([im, a]) * 255).astype(np.uint8), 'RGBA')
    return img.crop(img.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())

def shade(frame, middle, height, strength):
    """Darkens a band of the picture, smoothly, so the letters stand off whatever is behind them."""
    f = np.asarray(frame, dtype=np.float32)
    y = np.arange(f.shape[0], dtype=np.float32)
    t = np.clip(1 - np.abs(y - middle) / height, 0, 1)
    k = 1 - strength * (t * t * (3 - 2 * t))
    return Image.fromarray(np.clip(f * k[:, None, None], 0, 255).astype(np.uint8))

def place(frame, title, width, top):
    t = title.resize((width, round(title.height * width / title.width)), Image.LANCZOS)
    shadow = Image.new('RGBA', t.size, (0, 0, 0, 0))
    shadow.putalpha(t.getchannel('A').point(lambda v: int(v * 0.8)).filter(ImageFilter.GaussianBlur(max(2, width // 200))))
    out = frame.convert('RGBA')
    x = (out.width - t.width) // 2
    out.alpha_composite(shadow, (x + max(1, width // 400), top + max(2, width // 300)))
    out.alpha_composite(t, (x, top))
    return out.convert('RGB'), t.size

frame = Image.open(sys.argv[1]).convert('RGB')
cx = int(sys.argv[2]) if len(sys.argv) > 2 else frame.width // 2
wide_title = lift(os.path.join(C, 'wide-1.png'), (470, 1060, 2080, 1310))
tall_title = lift(os.path.join(C, 'tall-1.png'), (80, 240, 1120, 480))
wide_title.save(os.path.join(OUT, 'title-wide.png'))
tall_title.save(os.path.join(OUT, 'title-tall.png'))

# wide: the title across the top, inside the middle 4:3 (cards crop the sides)
wide, size = place(shade(frame, 210, 260, 0.5), wide_title, 1400, 110)
wide.save(os.path.join(OUT, 'wide.png'))

# tall: 2:3 cut from the frame around cx, scaled to 1200x1800, the title in its top part
h = frame.height
w = round(h * 2 / 3)
left = max(0, min(frame.width - w, cx - w // 2))
tall = frame.crop((left, 0, left + w, h)).resize((1200, 1800), Image.LANCZOS)
tall, tsize = place(shade(tall, 300, 300, 0.55), tall_title, 1020, 190)
tall.save(os.path.join(OUT, 'tall.png'))
print('wide title', size, '| tall title', tsize, '| tall cut from x', left, 'to', left + w)
