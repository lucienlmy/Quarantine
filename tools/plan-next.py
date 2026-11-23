# A proposal, drawn: the place as it is and what could be added to it, both floors, seen from above. What is there
# now is grey; what would be new is tinted; doors to be bought, where creatures would come in, and the loops a player
# could run are marked. Nothing here is built: it is a sheet to be marked up.
#   python -I tools/plan-next.py [out.png]
# x runs along the corridor (left to right); the side rooms are toward the bottom of the page, as they are on your
# right when you stand at the start.
import os, sys
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'concepts', 'map', 'plan-1.png')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
S = 46                      # pixels to a metre
X0, X1, Z0, Z1 = -5.6, 20.4, -10.0, 6.0
PW, PH = int((X1 - X0) * S), int((Z1 - Z0) * S)
LEG = 560
W, H = 60 + PW + 40 + LEG, 70 + 2 * (PH + 80)
img = Image.new('RGB', (W, H), (247, 245, 240))
over = Image.new('RGBA', (W, H), (0, 0, 0, 0))
d, o = ImageDraw.Draw(img), ImageDraw.Draw(over)
def font(n, bold=False):
    for f in (('arialbd.ttf' if bold else 'arial.ttf'), 'arial.ttf'):
        try: return ImageFont.truetype(f, n)
        except Exception: pass
    return ImageFont.load_default()
F, FB, FS, FT = font(19), font(19, True), font(15), font(30, True)

OLD, NEW, YARD, INK, DOOR = (212, 212, 206), (255, 233, 160), (211, 229, 200), (40, 40, 44), (200, 30, 30)
class Floor:
    def __init__(self, top): self.ox, self.oy = 60, top
    def p(self, x, z): return (self.ox + (x - X0) * S, self.oy + (z - Z0) * S)
    def rect(self, x0, z0, x1, z1, fill, new=False, wide=3):
        a, b = self.p(x0, z0), self.p(x1, z1)
        d.rectangle([a, b], fill=fill)
        if new: self.dashed([(x0, z0), (x1, z0), (x1, z1), (x0, z1), (x0, z0)], INK, wide)
        else: d.rectangle([a, b], outline=INK, width=wide)
    def dashed(self, pts, col, wide=3, on=0.28, off=0.2):
        for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
            n = ((x1 - x0) ** 2 + (z1 - z0) ** 2) ** 0.5
            t = 0.0
            while t < n:
                e = min(n, t + on)
                d.line([self.p(x0 + (x1 - x0) * t / n, z0 + (z1 - z0) * t / n), self.p(x0 + (x1 - x0) * e / n, z0 + (z1 - z0) * e / n)], fill=col, width=wide)
                t += on + off
    def gap(self, x0, z0, x1, z1, fill):                    # an opening in a wall
        d.rectangle([self.p(min(x0, x1) - 0.03, min(z0, z1) - 0.03), self.p(max(x0, x1) + 0.03, max(z0, z1) + 0.03)], fill=fill)
    def door(self, x0, z0, x1, z1, name, dx=0.0, dz=0.0):   # one to be bought
        d.line([self.p(x0, z0), self.p(x1, z1)], fill=DOOR, width=9)
        cx, cz = (x0 + x1) / 2 + dx, (z0 + z1) / 2 + dz
        x, y = self.p(cx, cz)
        d.ellipse([x - 19, y - 19, x + 19, y + 19], fill=DOOR)
        d.text((x, y), name, fill='white', font=FB, anchor='mm')
    def text(self, x, z, s, f=F, col=INK, anchor='mm'): d.text(self.p(x, z), s, fill=col, font=f, anchor=anchor)
    def spawn(self, x, z, dx, dz):                         # where they come in: an arrowhead pointing in
        px, pz = -dz, dx
        d.polygon([self.p(x + dx * 0.42, z + dz * 0.42), self.p(x - dx * 0.2 + px * 0.3, z - dz * 0.2 + pz * 0.3), self.p(x - dx * 0.2 - px * 0.3, z - dz * 0.2 - pz * 0.3)], fill=(120, 20, 20))
    def mark(self, x, z, s, col):
        px, py = self.p(x, z)
        d.rectangle([px - 17, py - 17, px + 17, py + 17], fill=col, outline=INK, width=2)
        d.text((px, py), s, fill='white', font=FB, anchor='mm')
    def loop(self, pts, col, shut=True):
        q = [self.p(x, z) for x, z in pts] + ([self.p(*pts[0])] if shut else [])
        o.line(q, fill=col + (150,), width=9, joint='curve')
    def stairs(self, x0, z0, x1, z1, along='x', n=9):
        for i in range(n + 1):
            t = i / n
            if along == 'x': d.line([self.p(x0 + (x1 - x0) * t, z0), self.p(x0 + (x1 - x0) * t, z1)], fill=INK, width=1)
            else: d.line([self.p(x0, z0 + (z1 - z0) * t), self.p(x1, z0 + (z1 - z0) * t)], fill=INK, width=1)

BLUE, GREEN, RED, PURPLE = (40, 110, 220), (30, 150, 70), (215, 60, 40), (150, 60, 190)

# ============================ the ground floor ============================
g = Floor(70)
d.text((60, 22), 'GROUND FLOOR', fill=INK, font=FT)
# the yard (new): along the window side of the corridor and round the end of the hall
g.rect(-0.4, -9.2, 19.5, -1.5, YARD, new=True)
d.rectangle([g.p(14.3, -3.25), g.p(19.5, -1.5)], fill=(247, 245, 240))       # (the hall stands in this corner of it)
g.dashed([(14.3, -1.5), (14.3, -3.25), (19.5, -3.25)], INK)
g.text(4.6, -8.3, 'YARD  (new, outdoors)', FB)
g.rect(6.0, -6.6, 9.2, -4.4, (170, 170, 160)); g.text(7.6, -5.5, 'shed', FS)
g.rect(11.6, -8.3, 13.9, -6.9, (170, 170, 160)); g.text(12.75, -7.6, 'wreck', FS)
# what is there now
g.rect(0, -1.2, 14.3, 1.2, OLD); g.text(11.2, -0.75, 'CORRIDOR', FB)
g.rect(1.5, 1.5, 6.0, 5.0, OLD); g.text(3.75, 4.2, 'ROOM A', FB)
g.rect(7.0, 1.5, 11.5, 4.5, OLD); g.text(9.25, 3.9, 'ROOM B', FB)
g.rect(14.5, -3.0, 19.5, 3.5, OLD); g.text(17.0, 1.2, 'STAIR HALL', FB)
g.gap(3.25, 1.2, 4.0, 1.5, OLD); g.gap(8.75, 1.2, 9.5, 1.5, OLD)               # the two rooms' doorways
g.stairs(15.75, -2.95, 18.0, -1.75); g.text(16.9, -2.35, 'up', FS)
g.stairs(15.6, -1.5, 18.0, -0.3); d.rectangle([g.p(18.0, -3.0), g.p(19.3, -0.3)], outline=INK, width=1)
# new: the two rooms joined; a stair at the corridor's blind end
g.gap(6.0, 2.6, 7.0, 3.6, NEW); g.dashed([(6.0, 2.6), (7.0, 2.6)], INK, 2); g.dashed([(6.0, 3.6), (7.0, 3.6)], INK, 2)
g.text(6.5, 5.45, 'wall broken through', FS)
g.rect(-4.6, -1.2, 0, 3.0, NEW, new=True); g.text(-2.3, 2.3, 'WEST STAIR', FB); g.text(-2.3, 2.75, '(new)', FS)
g.stairs(-4.2, -0.9, -1.2, 0.3); g.text(-2.7, -0.3, 'up', FS)
# doors to be bought
g.door(14.3, -0.95, 14.3, 0.8, 'D1', -0.6, 0.0); g.gap(14.3, -0.9, 14.5, 0.75, OLD)
g.door(0.7, -1.35, 1.9, -1.35, 'D2', 0.0, -0.75)
g.door(14.65, -3.1, 15.55, -3.1, 'D3', 0.0, -0.7)
g.door(0, -0.7, 0, 0.7, 'D5', -0.65, 0.0)
# where they come in
for x in (3.1, 6.7, 10.3): g.spawn(x, -1.35, 0, 1)
g.spawn(3.7, 5.15, 0, -1); g.spawn(11.65, 3.0, -1, 0); g.spawn(19.65, 2.4, -1, 0)
for x, z, dx, dz in ((-0.55, -6.0, 1, 0), (9.0, -9.35, 0, 1), (16.5, -9.35, 0, 1), (19.65, -6.0, -1, 0)): g.spawn(x, z, dx, dz)
# things to buy
g.mark(12.6, 0.85, 'G', (70, 70, 80)); g.mark(8.7, -4.0, 'G', (70, 70, 80))
g.mark(17.6, 2.9, 'B', (30, 110, 140)); g.mark(1.2, -8.3, 'B', (30, 110, 140))
px, py = g.p(1.3, -0.1); d.ellipse([px - 12, py - 12, px + 12, py + 12], fill=INK); g.text(1.3, 0.55, 'you start', FS)
px, py = g.p(9.3, 3.0); d.ellipse([px - 16, py - 16, px + 16, py + 16], outline=PURPLE, width=4); g.text(10.2, 2.1, 'drop lands here', FS, PURPLE)
# the loops
g.loop([(3.6, 0.35), (3.6, 3.1), (9.1, 3.1), (9.1, 0.35)], BLUE)
g.loop([(1.3, -0.6), (1.3, -5.6), (5.2, -7.9), (10.4, -7.9), (15.1, -5.6), (15.1, -0.6)], GREEN)
g.loop([(0.4, 0.0), (-0.9, 0.0), (-0.9, -0.3), (-2.7, -0.3)], RED, shut=False)
g.loop([(14.0, 0.0), (15.3, 0.0), (15.3, -2.35), (16.9, -2.35)], RED, shut=False)
g.loop([(0.4, 0.0), (14.0, 0.0)], RED, shut=False)
g.loop([(7.6, -3.6), (5.4, -5.5), (7.6, -7.2), (9.8, -5.5)], (20, 120, 60))

# ============================ the upper floor ============================
u = Floor(70 + PH + 80)
d.text((60, 70 + PH + 32), 'UPPER FLOOR', fill=INK, font=FT)
d.rectangle([u.p(-0.4, -9.2), u.p(19.5, -1.5)], fill=(232, 240, 226)); u.text(6.0, -6.0, '(the yard, below: seen from the corridor windows)', FS, (110, 120, 105))
d.rectangle([u.p(14.3, -3.25), u.p(19.5, -1.5)], fill=(247, 245, 240))
# what is there now: the hall, open to below, with its landing and gallery
u.rect(14.5, -3.0, 19.5, 3.5, (232, 232, 228)); u.text(17.4, 0.3, 'open to the', FS); u.text(17.4, 0.75, 'hall below', FS)
d.rectangle([u.p(14.5, -3.0), u.p(15.6, 3.0)], fill=OLD, outline=INK, width=2); u.text(13.3, 2.0, 'landing', FS); d.line([u.p(13.9, 2.0), u.p(14.7, 2.0)], fill=INK, width=1)
d.rectangle([u.p(15.6, 1.7), u.p(19.3, 3.0)], fill=OLD, outline=INK, width=2); u.text(17.5, 2.35, 'gallery', FS)
u.stairs(15.6, -1.5, 18.0, -0.3); u.text(16.8, -0.9, 'down', FS)
# new
u.rect(0, -1.2, 14.3, 1.2, NEW, new=True); u.text(10.2, -0.75, 'UPPER CORRIDOR  (new)', FB)
u.rect(4.6, 1.5, 11.5, 5.0, NEW, new=True); u.text(9.4, 4.5, 'WARD  (new)', FB)
u.rect(0.4, 1.5, 4.2, 5.0, NEW, new=True); u.text(2.3, 3.6, 'CHAMBER', FB); u.text(2.3, 4.1, '(new)', FS)
u.rect(-4.6, -1.2, 0, 3.0, NEW, new=True); u.text(-2.3, 2.3, 'WEST STAIR', FB)
u.stairs(-4.2, -0.9, -1.2, 0.3); u.text(-2.7, -0.3, 'down', FS)
u.gap(5.4, 1.2, 6.2, 1.5, NEW); u.gap(9.9, 1.2, 10.7, 1.5, NEW); u.gap(2.0, 1.2, 2.8, 1.5, NEW); u.gap(0, -0.7, 0.03, 0.7, NEW)
d.line([u.p(3.0, 1.35), u.p(4.0, 1.35)], fill=(90, 150, 200), width=7); u.text(3.5, 0.95, 'glass', FS, (60, 110, 160))
u.door(14.3, -0.55, 14.3, 0.55, 'D4', -0.6, 0.0)
u.mark(2.3, 2.6, 'P', (190, 130, 0))
u.mark(11.0, 0.85, 'G', (70, 70, 80)); u.mark(6.0, 4.6, 'B', (30, 110, 140))
px, py = u.p(9.3, 3.0); d.ellipse([px - 20, py - 20, px + 20, py + 20], fill=(60, 60, 60), outline=PURPLE, width=4); u.text(8.2, 3.75, 'hole in the floor:', FS, PURPLE); u.text(8.2, 4.1, 'a one-way drop', FS, PURPLE)
for x in (3.1, 6.7, 10.3): u.spawn(x, -1.35, 0, 1)
u.spawn(8.0, 5.15, 0, -1); u.spawn(19.65, 1.6, -1, 0); u.spawn(-4.75, 1.6, 1, 0)
u.loop([(16.8, -0.9), (15.05, -0.9), (15.05, 0.0), (0.5, 0.0), (-0.9, 0.0), (-0.9, -0.3), (-2.7, -0.3)], RED, shut=False)
u.loop([(5.8, 0.35), (5.8, 3.2), (10.3, 3.2), (10.3, 0.35)], PURPLE)

img = Image.alpha_composite(img.convert('RGBA'), over).convert('RGB')
d = ImageDraw.Draw(img)
# ============================ the key ============================
kx, ky = 60 + PW + 40, 90
def line(s, f=F, col=INK, gap=30):
    global ky
    d.text((kx, ky), s, fill=col, font=f); ky += gap
def swatch(col, s, dashed=False):
    global ky
    d.rectangle([kx, ky + 2, kx + 34, ky + 22], fill=col, outline=INK, width=2); d.text((kx + 46, ky), s, fill=INK, font=F); ky += 32
def stroke(col, s):
    global ky
    d.line([(kx, ky + 12), (kx + 34, ky + 12)], fill=col, width=8); d.text((kx + 46, ky), s, fill=INK, font=F); ky += 32
line('KEY', FT, gap=46)
swatch(OLD, 'there now'); swatch(NEW, 'new, indoors'); swatch(YARD, 'new, outdoors')
d.polygon([(kx + 4, ky + 2), (kx + 30, ky + 12), (kx + 4, ky + 22)], fill=(120, 20, 20)); d.text((kx + 46, ky), 'where they come in', fill=INK, font=F); ky += 32
for col, s in (((70, 70, 80), 'G   a gun on the wall'), ((30, 110, 140), 'B   a spot the box can be'), ((190, 130, 0), 'P   the power')):
    d.rectangle([kx, ky, kx + 30, ky + 24], fill=col, outline=INK, width=2); d.text((kx + 46, ky), s[4:], fill=INK, font=F); d.text((kx + 15, ky + 12), s[0], fill='white', font=FB, anchor='mm'); ky += 32
ky += 14
line('DOORS TO BUY', FB, gap=34)
for s in ('D1  corridor to the stair hall', 'D2  corridor to the yard', 'D3  yard to the stair hall', 'D4  the boarded doorway upstairs', 'D5  shutter to the west stair:', '      opened by the power, not bought'):
    line(s, F, DOOR if s.startswith('D') else INK, 28)
ky += 14
line('THE LOOPS', FB, gap=34)
stroke(BLUE, '1  corridor, room A, room B'); line('      open from the start', FS, gap=26)
stroke(GREEN, '2  corridor, yard, stair hall'); line('      the big one on the ground: D1, D2, D3', FS, gap=26)
stroke(RED, '3  along the corridor, up the hall'); line('      stairs, back along the upper corridor,', FS, gap=22); line('      down the west stair. The biggest:', FS, gap=22); line('      closed by turning the power on', FS, gap=26)
stroke(PURPLE, '4  upper corridor and ward'); line('      and the drop from the ward to room B', FS, gap=26)
stroke((20, 120, 60), '5  round the shed, in the yard')
ky += 14
line('HOW THEY JOIN', FB, gap=34)
for s in ('1, 2 and 3 share the corridor.', '2 and 3 share the stair hall.', '3 and 4 share the upper corridor.', 'The drop takes you from 4 into 1.'): line(s, F, gap=28)
ky += 14
line('SIZE', FB, gap=34)
for s in ('Now: about 95 square metres of floor.', 'With all of this: about 345.'): line(s, F, gap=28)
ky += 14
line('The grid is not shown; the corridor is', FS, gap=22); line('14 m long and 2.4 m wide.', FS, gap=22)
img.save(OUT)
print(OUT, img.size)
