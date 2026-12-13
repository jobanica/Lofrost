"""Builds the app's logo and icon files from the owner's logo files in assets/brand/.

Run from the repo root:  python3 scripts/make-brand-assets.py
Needs Python 3 with Pillow, numpy and scipy (pip install pillow numpy scipy).

Writes:
  public/brand/logo-horizontal.webp   wide logo for the app header (transparent)
  public/brand/logo-stacked.webp      stacked logo for the login screen (transparent)
  public/icons/icon-192.png, icon-512.png          round emblem, transparent (install icon)
  public/icons/icon-maskable-512.png               emblem on navy, inside the 80% safe zone
  public/icons/apple-touch-icon.png                emblem on navy (iPhone home screen)
  src/app/favicon.ico                              browser tab
After changing icons, bump STATIC_CACHE in public/sw.js so phones fetch the new ones.
"""
import numpy as np
from PIL import Image
from scipy import ndimage

SRC_STACKED = "assets/brand/logo-stacked-original.webp"
SRC_HORIZONTAL = "assets/brand/logo-horizontal-original.png"
NAVY = (8, 28, 65)  # #081c41, the logo's background


def cut_out(path):
    """White background touching the border -> transparent, soft anti-aliased edge, stray marks removed."""
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.float64)
    lo = rgb.min(axis=2)
    whiteish = (lo >= 232) & (rgb.max(axis=2) - lo <= 18)
    lab, _ = ndimage.label(whiteish)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(border))

    # The 2 px next to the background is the anti-aliased edge: a mix of white and the
    # logo's light-blue outline (darkest channel about 170).
    dist = ndimage.distance_transform_edt(~bg)
    alpha = np.ones(lo.shape)
    alpha[bg] = 0.0
    ring = (~bg) & (dist <= 2.5)
    alpha[ring] = np.minimum(alpha[ring], np.clip((255.0 - lo[ring]) / 85.0, 0.0, 1.0))

    # Keep only the biggest piece (drops stray specks next to the logo).
    solid = alpha > 0.05
    lab2, n = ndimage.label(solid)
    if n > 1:
        sizes = ndimage.sum(solid, lab2, range(1, n + 1))
        alpha[lab2 != 1 + int(np.argmax(sizes))] = 0.0

    # Take the white back out of the edge colours so they also look right on dark backgrounds.
    m = (alpha > 0) & (alpha < 1)
    for c in range(3):
        ch = rgb[:, :, c]
        ch[m] = np.clip((ch[m] - (1 - alpha[m]) * 255.0) / alpha[m], 0, 255)
    im = Image.fromarray(np.dstack([rgb, alpha * 255.0]).round().astype(np.uint8), "RGBA")
    return im.crop(im.getbbox())


def emblem_from(horizontal):
    """The round emblem (soft-serve in a circle) from the wide logo, keeping the swirl tip that pokes out."""
    a = np.asarray(horizontal).copy()
    h, w = a.shape[:2]
    cx, cy, r = 157.7, 170.9, 155.7  # circle found by fitting its outline
    yy, xx = np.mgrid[0:h, 0:w]
    edge = np.clip((r + 1.0 - np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)) / 1.5, 0.0, 1.0)
    tip = (yy < cy - 0.6 * r) & (np.abs(xx - cx) < 70)
    a[:, :, 3] = (a[:, :, 3] * np.where(tip, 1.0, edge)).round().astype(np.uint8)
    im = Image.fromarray(a, "RGBA")
    im = im.crop(im.getbbox())
    side = max(im.size)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    return sq


def icon(emblem, size, fill, bg=None):
    canvas = Image.new("RGBA", (size, size), (bg + (255,)) if bg else (0, 0, 0, 0))
    e = round(size * fill)
    canvas.alpha_composite(emblem.resize((e, e), Image.LANCZOS), ((size - e) // 2, (size - e) // 2))
    return canvas


def webp(im, path, height=None, width=None):
    if height:
        im = im.resize((round(im.width * height / im.height), height), Image.LANCZOS)
    else:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, "WEBP", quality=88, method=6)
    print(f"{path} {im.size}")


def main():
    stacked = cut_out(SRC_STACKED)
    horizontal = cut_out(SRC_HORIZONTAL)
    emblem = emblem_from(horizontal)

    webp(horizontal, "public/brand/logo-horizontal.webp", height=120)  # shown 40 px tall
    webp(stacked, "public/brand/logo-stacked.webp", width=520)  # shown 220-260 px wide

    icon(emblem, 512, 0.94).save("public/icons/icon-512.png", optimize=True)
    icon(emblem, 192, 0.94).save("public/icons/icon-192.png", optimize=True)
    icon(emblem, 512, 0.76, NAVY).convert("RGB").save("public/icons/icon-maskable-512.png", optimize=True)
    icon(emblem, 180, 0.86, NAVY).convert("RGB").save("public/icons/apple-touch-icon.png", optimize=True)
    icon(emblem, 256, 0.98).save("src/app/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    print("icons written")


if __name__ == "__main__":
    main()
