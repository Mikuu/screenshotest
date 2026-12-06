#!/usr/bin/env python3
"""Generate the 1024x1024 source icon used by `tauri icon`."""

from PIL import Image, ImageDraw

SIZE = 1024
SCALE = 4


def rounded_rect(draw, box, radius, fill):
    draw.rounded_rectangle(box, radius=radius, fill=fill)


def main():
    canvas = Image.new("RGBA", (SIZE * SCALE, SIZE * SCALE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    margin = 52 * SCALE
    rounded_rect(draw, (margin, margin, SIZE * SCALE - margin, SIZE * SCALE - margin), 210 * SCALE, (79, 70, 229, 255))

    white = (255, 255, 255, 255)
    body = (300 * SCALE, 355 * SCALE, 724 * SCALE, 690 * SCALE)
    draw.rounded_rectangle(body, radius=58 * SCALE, outline=white, width=38 * SCALE)

    hump = (405 * SCALE, 300 * SCALE, 619 * SCALE, 400 * SCALE)
    draw.rounded_rectangle(hump, radius=36 * SCALE, outline=white, width=38 * SCALE)

    center = (512 * SCALE, 522 * SCALE)
    radius = 118 * SCALE
    draw.ellipse(
        (center[0] - radius, center[1] - radius, center[0] + radius, center[1] + radius),
        outline=white,
        width=38 * SCALE,
    )
    inner = 58 * SCALE
    draw.ellipse(
        (center[0] - inner, center[1] - inner, center[0] + inner, center[1] + inner),
        fill=white,
    )

    canvas.resize((SIZE, SIZE), Image.LANCZOS).save("icon-src.png")


if __name__ == "__main__":
    main()
