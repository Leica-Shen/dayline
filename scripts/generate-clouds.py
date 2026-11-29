#!/usr/bin/env python3
"""Paint the equirectangular cloud layers used by DAYLINE's sky.

The texture is intentionally authored as a cloud *lighting map* rather than a
finished photograph:
  R  cumulus density / alpha
  G  cumulus thickness (used for the shadowed underbelly)
  B  high cirrus / veil
  A  255
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path("public/textures/clouds.png")
PREVIEW = Path("screenshots/upgrade/cloud-map-preview.jpg")
W, H = 2048, 1024
rng = np.random.default_rng(1867)


def lon_lat_to_px(lon_deg, lat_deg):
    u = (lon_deg + 180.0) / 360.0
    v = 0.5 + lat_deg / 180.0
    return u * W, (1.0 - v) * H


def draw_cloud_cluster(draw, lon_deg, lat_deg, width, height, puffs, value=255, wrap=True):
    cx, cy = lon_lat_to_px(lon_deg, lat_deg)
    for _ in range(puffs):
        # Bias the puffs toward the top, giving each bank a heavier base.
        t = rng.random()
        dx = rng.normal(0, width * 0.29)
        dy = rng.normal(-height * 0.06, height * 0.24)
        rw = width * (0.14 + rng.random() * 0.22)
        rh = rw * (0.46 + rng.random() * 0.35)
        alpha = int(value * (0.35 + 0.65 * (1.0 - t)))
        for ox in (-W, 0, W) if wrap else (0,):
            x = cx + dx + ox
            draw.ellipse([x - rw, cy + dy - rh, x + rw, cy + dy + rh], fill=alpha)


def make_clouds():
    mask = Image.new("L", (W, H), 0)
    md = ImageDraw.Draw(mask)
    # Cumulus banks, biased to the visible 5-50 degree band. Longitude is
    # spread around the full circle so the sky is interesting in every view.
    clusters = [
        (-160, 19, 260, 120, 38), (-115, 32, 210, 105, 32), (-74, 13, 180, 78, 27),
        (-20, 23, 300, 145, 44), (24, 34, 230, 100, 34), (70, 16, 240, 90, 30),
        (112, 27, 320, 150, 45), (156, 12, 180, 64, 26), (196, 38, 220, 105, 32),
        (-205, 35, 230, 100, 30), (-48, 42, 180, 82, 24), (48, 45, 150, 55, 18),
    ]
    for lon, lat, w, h, n in clusters:
        draw_cloud_cluster(md, lon, lat, w, h, n, 255)
    # Smaller broken cumulus between the banks.
    for i in range(14):
        lon = -180 + (i + 0.5) * (360 / 14) + rng.uniform(-8, 8)
        lat = 6 + rng.random() * 30
        draw_cloud_cluster(md, lon, lat, 55 + rng.random() * 80, 30 + rng.random() * 28, 9, 240)
    mask = mask.filter(ImageFilter.GaussianBlur(7.0))
    a = np.asarray(mask, dtype=np.float32) / 255.0
    # Contrast the soft painted puffs into defined cloud edges while keeping
    # the interiors smooth and volumetric.
    a = np.clip((a - 0.12) / 0.62, 0, 1)
    a = a * a * (3 - 2 * a)
    # A little low-frequency bank envelope breaks up the individual stamps.
    y, x = np.mgrid[0:H, 0:W]
    envelope = 0.58 + 0.42 * (np.sin(x / W * np.pi * 2 + 1.7) * 0.5 + 0.5)
    envelope *= 0.65 + 0.35 * np.clip(np.sin(y / H * np.pi * 2 + 0.4) * 0.5 + 0.7, 0, 1)
    a *= envelope
    alpha = np.clip(a * 1.55, 0, 1)
    shadow = np.clip(a * 1.25 + 0.17, 0, 1)

    # High, wind-drawn cirrus. Drawn as very thin, long strokes then blurred.
    cirrus = Image.new("L", (W, H), 0)
    cd = ImageDraw.Draw(cirrus)
    for i in range(34):
        lon = -180 + rng.random() * 360
        lat = 22 + rng.random() * 38
        cx, cy = lon_lat_to_px(lon, lat)
        length = 80 + rng.random() * 320
        thickness = 2 + rng.random() * 7
        steps = 18
        for k in range(steps):
            t = k / steps
            x = cx + (t - 0.5) * length
            yy = cy + np.sin(t * np.pi * 2 + i) * 8 + (t - 0.5) * 18
            rw = length * 0.06 + 8
            rh = thickness * (0.8 + 0.8 * np.sin(t * np.pi))
            cd.ellipse([x - rw, yy - rh, x + rw, yy + rh], fill=90)
    cirrus = cirrus.filter(ImageFilter.GaussianBlur(3.0))
    c = np.asarray(cirrus, dtype=np.float32) / 255.0
    c = np.clip(c * 1.8, 0, 1)

    rgba = np.empty((H, W, 4), dtype=np.uint8)
    rgba[..., 0] = np.round(alpha * 255).astype(np.uint8)
    rgba[..., 1] = np.round(shadow * 255).astype(np.uint8)
    rgba[..., 2] = np.round(c * 255).astype(np.uint8)
    rgba[..., 3] = 255
    return Image.fromarray(rgba, "RGBA")


def preview(image):
    arr = np.asarray(image).astype(np.float32) / 255.0
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    u = xx / w
    v = yy / h
    lat = (0.5 - v) * np.pi
    elev = np.sin(lat)
    top = np.array([0.055, 0.13, 0.22])
    horizon = np.array([0.72, 0.49, 0.33])
    t = np.clip(elev / 0.7, 0, 1) ** 0.32
    sky = horizon[None, None, :] * (1 - t[..., None]) + top[None, None, :] * t[..., None]
    c = arr[..., 0:1]
    sh = arr[..., 1:2]
    warm = np.array([1.0, 0.77, 0.55])
    cool = np.array([0.31, 0.35, 0.42])
    light = 0.35 + 0.55 * np.clip(np.sin(lat) * 1.5, 0, 1)[..., None]
    cloud = cool[None, None, :] * (0.45 + 0.55 * sh) + warm[None, None, :] * (0.55 + 0.45 * light) * (0.45 + 0.55 * (1 - sh))
    cloud = np.clip(cloud * (0.7 + 0.5 * light), 0, 1)
    comp = sky * (1 - c * 0.92) + cloud * (c * 0.92)
    b = arr[..., 2:3]
    comp = comp * (1 - b * 0.16) + np.array([0.84, 0.80, 0.75])[None, None, :] * b * 0.16
    Image.fromarray((np.clip(comp, 0, 1) * 255).astype(np.uint8), "RGB").save(PREVIEW, quality=92)


def main():
    image = make_clouds()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    image.save(OUT, optimize=True)
    print("wrote", OUT, image.size, OUT.stat().st_size // 1024, "KB")
    preview(image)
    print("wrote", PREVIEW)
    arr = np.asarray(image)
    print("cumulus coverage", float((arr[..., 0] > 40).mean()), "cirrus coverage", float((arr[..., 2] > 40).mean()))


if __name__ == "__main__":
    main()
