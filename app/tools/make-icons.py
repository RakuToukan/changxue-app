"""Buat ikon app (kartu flashcard) ke assets/images/. Jalankan: python tools/make-icons.py (butuh Pillow)."""
from PIL import Image, ImageDraw
import pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / 'assets' / 'images'
OUT.mkdir(parents=True, exist_ok=True)
SCARLET = (217, 30, 15, 255)
PAPER = (255, 252, 245, 255)
BACK = (247, 205, 198, 255)
S = 4  # supersampling


def card_layer(size, scale):
    """Dua kartu bertumpuk (belakang miring) di kanvas transparan; scale = lebar kartu / kanvas."""
    big = size * S
    img = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    w, h = big * scale, big * scale * 1.28
    r = w * 0.12

    def card(color, angle, dx, dy, lines=False):
        layer = Image.new('RGBA', (big, big), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        cx, cy = big / 2 + dx * big, big / 2 + dy * big
        d.rounded_rectangle((cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2), radius=r, fill=color)
        if lines:  # satu garis tebal scarlet (judul) + dua garis abu hangat (isi)
            x0, th = cx - w * 0.30, h * 0.055
            for k, (frac, col) in enumerate(((0.0, SCARLET), (0.14, (221, 208, 186, 255)), (0.26, (221, 208, 186, 255)))):
                y = cy - h * 0.20 + h * frac
                xr = cx + w * (0.18 if k == 0 else 0.30 if k == 1 else 0.08)
                d.rounded_rectangle((x0, y, xr, y + th), radius=th / 2, fill=col)
        return layer.rotate(angle, center=(big / 2, big / 2), resample=Image.BICUBIC)

    img = Image.alpha_composite(img, card(BACK, 12, 0.025, 0.0))
    img = Image.alpha_composite(img, card(PAPER, -6, -0.015, 0.0, lines=True))
    return img.resize((size, size), Image.LANCZOS)


def save(name, size, scale, bg):
    layer = card_layer(size, scale)
    if bg:
        base = Image.new('RGBA', (size, size), bg)
        layer = Image.alpha_composite(base, layer)
    layer.save(OUT / name)


save('icon.png', 1024, 0.50, SCARLET)                  # ikon utama / iOS
save('android-icon-foreground.png', 1024, 0.36, None)  # zona aman adaptif ≈ 66%
Image.new('RGBA', (1024, 1024), SCARLET).save(OUT / 'android-icon-background.png')
# Monokrom: siluet kartu putih di transparan
mono = card_layer(1024, 0.36)
a = mono.split()[3]
Image.merge('RGBA', (Image.new('L', mono.size, 255),) * 3 + (a,)).save(OUT / 'android-icon-monochrome.png')
save('favicon.png', 48, 0.56, SCARLET)
save('splash-icon.png', 512, 0.62, None)
print('ikon dibuat di', OUT)
