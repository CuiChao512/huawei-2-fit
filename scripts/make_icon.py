"""Generate the source app icon for Huawei2Fit.

Run with Pillow available:
    python scripts/make_icon.py
Then regenerate platform icons with:
    npx tauri icon scripts/app-icon.png
"""
from pathlib import Path

from PIL import Image, ImageDraw

SIZE = 2048  # draw at 2x and downsample for smooth edges


def cubic(p0, p1, p2, p3, steps=120):
    points = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
        points.append((x, y))
    return points


def make_icon(output: Path) -> None:
    canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

    # Rounded-square background with a warm diagonal gradient.
    gradient = Image.new("RGBA", (SIZE, SIZE))
    pixels = gradient.load()
    for y in range(SIZE):
        for x in range(SIZE):
            t = (x / SIZE * 0.45 + y / SIZE * 0.55)
            r = round(255 - 30 * t)
            g = round(128 - 62 * t)
            b = round(76 - 44 * t)
            pixels[x, y] = (r, g, b, 255)

    mask = Image.new("L", (SIZE, SIZE), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.rounded_rectangle((136, 136, SIZE - 136, SIZE - 136), radius=430, fill=255)
    canvas.paste(gradient, (0, 0), mask)

    # Soft light sweep in the top-right corner.
    shine = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shine)
    sdraw.ellipse((1230, -540, 2360, 560), fill=(255, 235, 210, 34))
    shine.putalpha(Image.composite(shine.getchannel("A"), Image.new("L", (SIZE, SIZE), 0), mask))
    canvas.alpha_composite(shine)

    # Stylised route from a dark start marker to a lime finish dot.
    scale = SIZE / 1024
    route = []
    route += cubic((282, 704), (382, 728), (476, 648), (518, 558))
    route += cubic((518, 558), (578, 470), (686, 488), (754, 334))
    route = [(x * scale, y * scale) for x, y in route]

    draw = ImageDraw.Draw(canvas)
    width = int(86 * scale)
    # Stamping round stamps gives a smoother curve than Pillow's join handling
    # at this stroke width.
    for point in route:
        r = width / 2
        draw.ellipse((point[0] - r, point[1] - r, point[0] + r, point[1] + r), fill=(255, 251, 243, 255))

    # Start point: ink disc with a small warm centre.
    sx, sy = route[0]
    r = 77 * scale
    draw.ellipse((sx - r, sy - r, sx + r, sy + r), fill=(23, 28, 27, 255))
    r2 = 27 * scale
    draw.ellipse((sx - r2, sy - r2, sx + r2, sy + r2), fill=(255, 112, 58, 255))

    # Finish point: lime disc with an ink rim.
    ex, ey = route[-1]
    r = 88 * scale
    draw.ellipse((ex - r, ey - r, ex + r, ey + r), fill=(23, 28, 27, 255))
    r = 65 * scale
    draw.ellipse((ex - r, ey - r, ex + r, ey + r), fill=(214, 255, 115, 255))

    canvas = canvas.resize((1024, 1024), Image.Resampling.LANCZOS)
    output.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(output)


if __name__ == "__main__":
    root = Path(__file__).resolve().parent.parent
    make_icon(root / "scripts" / "app-icon.png")
