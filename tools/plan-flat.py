# A proposal, drawn: the place as it is and what could be added to it, all on the ground floor, seen from above.
# (The first sheet, tools/plan-next.py, had an upper floor; the designer asked whether one was needed, and it is not.)
# What is there now is grey; what would be new is tinted; doors to be bought, shutters the power opens, where
# creatures would come in, and the loops a player could run are marked. Nothing here is built: it is to be marked up.
#   python -I tools/plan-flat.py [out.png]
# x runs along the corridor (left to right); the side rooms are toward the bottom of the page, as they are on your
# right when you stand at the start.
import os, sys
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'concepts', 'map', 'plan-2.png')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
S = 50                      # pixels to a metre
X0, X1, Z0, Z1 = -3.6, 20.5, -10.0, 12.3
PW, PH = int((X1 - X0) * S), int((Z1 - Z0) * S)
W, H = 50 + PW + 40 + 600, 80 + PH + 150
img = Image.new('RGB', (W, H), (247, 245, 240))
over = Image.new('RGBA', (W, H), (0, 0, 0, 0))
d, o = ImageDraw.Draw(img), ImageDraw.Draw(over)
def font(n, bold=False):
    for f in (('arialbd.ttf' if bold else 'arial.ttf'), 'arial.ttf'):
        try: return ImageFont.truetype(f, n)
        except Exception: pass
    return ImageFont.load_default()
F, FB, FS, FT = font(20), font(20, True), font(16), font(32, True)
OLD, NEW, YARD, INK, DOOR, SHUT = (212, 212, 206), (255, 233, 160), (211, 229, 200), (40, 40, 44), (200, 30, 30), (200, 130, 0)
OX, OY = 50, 80
def p(x, z): return (OX + (x - X0) * S, OY + (z - Z0) * S)
def dashed(pts, col=INK, wide=3, on=0.28, off=0.2):
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        n = ((x1 - x0) ** 2 + (z1 - z0) ** 2) ** 0.5
        t = 0.0
        while t < n:
            e = min(n, t + on)
            d.line([p(x0 + (x1 - x0) * t / n, z0 + (z1 - z0) * t / n), p(x0 + (x1 - x0) * e / n, z0 + (z1 - z0) * e / n)], fill=col, width=wide)
            t += on + off
def rect(x0, z0, x1, z1, fill, new=False):
    d.rectangle([p(x0, z0), p(x1, z1)], fill=fill)
    if new: dashed([(x0, z0), (x1, z0), (x1, z1), (x0, z1), (x0, z0)])
    else: d.rectangle([p(x0, z0), p(x1, z1)], outline=INK, width=3)
def gap(x0, z0, x1, z1, fill): d.rectangle([p(min(x0, x1) - 0.04, min(z0, z1) - 0.04), p(max(x0, x1) + 0.04, max(z0, z1) + 0.04)], fill=fill)
def door(x0, z0, x1, z1, name, dx=0.0, dz=0.0, col=DOOR):
    d.line([p(x0, z0), p(x1, z1)], fill=col, width=10)
    x, y = p((x0 + x1) / 2 + dx, (z0 + z1) / 2 + dz)
    d.ellipse([x - 20, y - 20, x + 20, y + 20], fill=col)
    d.text((x, y), name, fill='white', font=FB, anchor='mm')
def text(x, z, s, f=F, col=INK): d.text(p(x, z), s, fill=col, font=f, anchor='mm')
def spawn(x, z, dx, dz):
    px, pz = -dz, dx
    d.polygon([p(x + dx * 0.42, z + dz * 0.42), p(x - dx * 0.2 + px * 0.3, z - dz * 0.2 + pz * 0.3), p(x - dx * 0.2 - px * 0.3, z - dz * 0.2 - pz * 0.3)], fill=(120, 20, 20))
def mark(x, z, s, col):
    px, py = p(x, z)
    d.rectangle([px - 17, py - 17, px + 17, py + 17], fill=col, outline=INK, width=2)
    d.text((px, py), s, fill='white', font=FB, anchor='mm')
def loop(pts, col): o.line([p(x, z) for x, z in pts] + [p(*pts[0])], fill=col + (150,), width=9, joint='curve')
def stairs(x0, z0, x1, z1, n=9):
    for i in range(n + 1): d.line([p(x0 + (x1 - x0) * i / n, z0), p(x0 + (x1 - x0) * i / n, z1)], fill=INK, width=1)
BLUE, GREEN, RED, PURPLE, ORANGE, DKGREEN = (40, 110, 220), (30, 150, 70), (215, 60, 40), (150, 60, 190), (230, 130, 20), (20, 110, 60)

d.text((50, 24), 'THE MAP ON ONE FLOOR', fill=INK, font=FT)
# ---- the yard (new, outdoors): along the window side of the corridor ----
rect(-0.4, -9.2, 19.5, -1.5, YARD, new=True)
d.rectangle([p(14.3, -3.25), p(19.5, -1.5)], fill=(247, 245, 240)); dashed([(14.3, -1.5), (14.3, -3.25), (19.5, -3.25)])
text(4.4, -8.5, 'YARD  (new, outdoors)', FB)
rect(6.0, -6.6, 9.2, -4.4, (170, 170, 160)); text(7.6, -5.5, 'shed', FS)
rect(11.6, -8.3, 13.9, -6.9, (170, 170, 160)); text(12.75, -7.6, 'wreck', FS)
# ---- the back wing (new, indoors): a second corridor behind the rooms, joined to the first at both ends ----
rect(-2.6, 5.3, 19.5, 7.5, NEW, new=True); text(15.2, 6.95, 'BACK CORRIDOR  (new)', FB)
rect(-2.6, -1.2, 0, 5.3, NEW, new=True); d.rectangle([p(-2.56, 5.2), p(-0.04, 5.4)], fill=NEW); text(-1.3, 2.6, 'WEST', FB); text(-1.3, 3.1, 'PASSAGE', FB); text(-1.3, 3.6, '(new)', FS)
rect(15.4, 3.5, 17.2, 5.3, NEW, new=True); d.rectangle([p(15.44, 5.2), p(17.16, 5.4)], fill=NEW); text(18.3, 4.4, 'link', FS); d.line([p(17.3, 4.4), p(17.9, 4.4)], fill=INK, width=1)
rect(2.0, 7.8, 9.5, 11.3, NEW, new=True); text(5.75, 10.6, 'WARD  (new)', FB)
rect(9.8, 7.8, 13.8, 11.3, NEW, new=True); text(11.8, 10.1, 'CHAMBER', FB); text(11.8, 10.6, '(new)', FS)
gap(3.0, 7.5, 3.8, 7.8, NEW); gap(7.7, 7.5, 8.5, 7.8, NEW)                       # the ward's two doorways
d.line([p(10.6, 7.65), p(12.9, 7.65)], fill=(90, 150, 200), width=8); text(11.75, 7.2, 'glass', FS, (60, 110, 160))
# ---- what is there now ----
rect(0, -1.2, 14.3, 1.2, OLD); text(11.6, -0.75, 'CORRIDOR', FB)
rect(1.5, 1.5, 6.0, 5.0, OLD); text(2.7, 4.5, 'ROOM A', FB)
rect(7.0, 1.5, 11.5, 4.5, OLD); text(8.2, 4.05, 'ROOM B', FB)
rect(14.5, -3.0, 19.5, 3.5, OLD); text(18.0, 0.6, 'STAIR HALL', FB)
gap(3.25, 1.2, 4.0, 1.5, OLD); gap(8.75, 1.2, 9.5, 1.5, OLD)
stairs(15.75, -2.95, 18.0, -1.75); stairs(15.6, -1.5, 18.0, -0.3); d.rectangle([p(18.0, -3.0), p(19.3, -0.3)], outline=INK, width=1)
text(16.9, -2.35, 'stairs: shut', FS)
gap(6.0, 2.6, 7.0, 3.6, NEW); dashed([(6.0, 2.6), (7.0, 2.6)], INK, 2); dashed([(6.0, 3.6), (7.0, 3.6)], INK, 2)
gap(9.6, 4.5, 10.4, 5.3, NEW); dashed([(9.6, 4.5), (9.6, 5.3)], INK, 2); dashed([(10.4, 4.5), (10.4, 5.3)], INK, 2)
# ---- doors to buy, and shutters the power opens ----
door(14.3, -0.95, 14.3, 0.8, 'D1', -0.65, -0.45); gap(14.3, -0.9, 14.5, 0.75, OLD)
door(0.7, -1.35, 1.9, -1.35, 'D2', 0.0, -0.75)
door(9.6, 4.5, 10.4, 4.5, 'D3', 0.95, 0.0)
door(14.65, -3.1, 15.55, -3.1, 'D4', 0.0, -0.7)
door(15.5, 3.5, 17.1, 3.5, 'D5', -1.4, 0.0)
door(9.65, 9.2, 9.65, 10.0, 'D6', 0.0, -0.9)
door(0, -0.7, 0, 0.7, 'S1', -0.7, -0.5, SHUT)
door(4.3, 5.15, 5.1, 5.15, 'S2', 0.95, 0.0, SHUT)
# ---- where they come in ----
for x in (3.1, 6.7, 10.3): spawn(x, -1.35, 0, 1)
for x, z, dx, dz in ((-0.55, -6.0, 1, 0), (9.0, -9.35, 0, 1), (16.5, -9.35, 0, 1), (19.65, -6.0, -1, 0)): spawn(x, z, dx, dz)
for x, z, dx, dz in ((15.0, 7.65, 0, -1), (18.2, 7.65, 0, -1), (19.65, 6.4, -1, 0), (-2.75, 2.0, 1, 0), (0.3, 7.65, 0, -1), (5.75, 11.45, 0, -1), (11.65, 3.0, -1, 0)): spawn(x, z, dx, dz)
px, py = p(15.05, 1.9); d.ellipse([px - 15, py - 15, px + 15, py + 15], outline=(120, 20, 20), width=5); spawn(15.05, 1.9, 0, 0.6)
text(16.3, 2.75, 'they drop from the landing', FS, (120, 20, 20))
# ---- things to buy ----
mark(12.6, 0.85, 'G', (70, 70, 80)); mark(8.7, -4.0, 'G', (70, 70, 80)); mark(13.0, 5.65, 'G', (70, 70, 80))
mark(18.8, 2.9, 'B', (30, 110, 140)); mark(1.2, -8.3, 'B', (30, 110, 140)); mark(2.6, 8.4, 'B', (30, 110, 140))
mark(12.9, 8.5, 'P', SHUT)
px, py = p(1.3, -0.1); d.ellipse([px - 12, py - 12, px + 12, py + 12], fill=INK); text(1.3, 0.6, 'you start', FS)
text(6.5, 2.3, 'wall', FS); text(6.5, 3.95, 'broken', FS)
# ---- the loops ----
loop([(3.6, 0.35), (3.6, 3.1), (8.9, 3.1), (8.9, 0.35)], BLUE)
loop([(1.3, -0.6), (1.3, -5.6), (5.2, -7.9), (10.4, -7.9), (15.1, -5.6), (15.1, -0.6)], GREEN)
loop([(0.5, -0.05), (14.0, -0.05), (16.6, -0.05), (16.6, 6.65), (-1.6, 6.65), (-1.6, -0.05)], RED)
loop([(9.3, 0.75), (9.3, 3.6), (10.0, 3.6), (10.0, 6.0), (16.0, 6.0), (16.0, 0.75)], PURPLE)
loop([(3.4, 7.0), (3.4, 9.5), (8.1, 9.5), (8.1, 7.0)], ORANGE)
loop([(7.6, -3.6), (5.4, -5.5), (7.6, -7.2), (9.8, -5.5)], DKGREEN)

img = Image.alpha_composite(img.convert('RGBA'), over).convert('RGB')
d = ImageDraw.Draw(img)
# ---- the key ----
kx, ky = 50 + PW + 40, 90
def line(s, f=F, col=INK, gap=30):
    global ky
    d.text((kx, ky), s, fill=col, font=f); ky += gap
def swatch(col, s):
    global ky
    d.rectangle([kx, ky + 2, kx + 34, ky + 22], fill=col, outline=INK, width=2); d.text((kx + 46, ky), s, fill=INK, font=F); ky += 32
def stroke(col, s):
    global ky
    d.line([(kx, ky + 12), (kx + 34, ky + 12)], fill=col, width=8); d.text((kx + 46, ky), s, fill=INK, font=F); ky += 30
line('KEY', FT, gap=48)
swatch(OLD, 'there now'); swatch(NEW, 'new, indoors'); swatch(YARD, 'new, outdoors')
d.polygon([(kx + 4, ky + 2), (kx + 30, ky + 12), (kx + 4, ky + 22)], fill=(120, 20, 20)); d.text((kx + 46, ky), 'where they come in', fill=INK, font=F); ky += 32
for col, c, s in (((70, 70, 80), 'G', 'a gun on the wall'), ((30, 110, 140), 'B', 'a spot the box can be'), (SHUT, 'P', 'the power')):
    d.rectangle([kx, ky, kx + 30, ky + 24], fill=col, outline=INK, width=2); d.text((kx + 46, ky), s, fill=INK, font=F); d.text((kx + 15, ky + 12), c, fill='white', font=FB, anchor='mm'); ky += 32
ky += 12
line('DOORS TO BUY', FB, gap=34)
for s in ('D1  corridor to the stair hall', 'D2  corridor to the yard', 'D3  back of room B to the back corridor', 'D4  yard to the stair hall', 'D5  stair hall to the back corridor', 'D6  ward to the chamber (the power)'): line(s, F, DOOR, 28)
ky += 8
line('SHUTTERS THE POWER OPENS', FB, gap=34)
for s in ('S1  corridor to the west passage', 'S2  back of room A to the back corridor'): line(s, F, SHUT, 28)
ky += 12
line('THE LOOPS', FB, gap=34)
stroke(BLUE, '1  corridor, room A, room B'); line('      open from the start', FS, gap=26)
stroke(GREEN, '2  corridor, yard, stair hall'); line('      D1, D2, D4', FS, gap=26)
stroke(PURPLE, '3  corridor, room B, back corridor,'); line('      stair hall.  D1, D3, D5', FS, gap=26)
stroke(RED, '4  right round the building: corridor,'); line('      stair hall, back corridor, west passage.', FS, gap=22); line('      The biggest: closed by the power (S1)', FS, gap=26)
stroke(ORANGE, '5  back corridor and ward'); stroke(DKGREEN, '6  round the shed, in the yard')
ky += 12
line('HOW THEY JOIN', FB, gap=34)
for s in ('1, 2, 3 and 4 share the corridor.', '2, 3 and 4 share the stair hall.', '3, 4 and 5 share the back corridor.', 'Room B is a crossing from the start;', 'room A becomes one with the power (S2).'): line(s, F, gap=28)
ky += 12
line('SIZE', FB, gap=34)
for s in ('Now: about 95 square metres of floor.', 'With all of this: about 335.'): line(s, F, gap=28)
img.save(OUT)
print(OUT, img.size)
