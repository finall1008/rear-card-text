#!/usr/bin/env python3
"""Generate a clean 256x256 pure-black icon.png with a bold white 'T' display emblem."""
import os
import struct
import zlib

SIZE = 256


def clamp01(v):
    return 0.0 if v < 0.0 else (1.0 if v > 1.0 else v)


def smoothstep(edge0, edge1, x):
    t = clamp01((x - edge0) / (edge1 - edge0))
    return t * t * (3.0 - 2.0 * t)


def sd_round_box(px, py, cx, cy, hw, hh, r):
    dx = abs(px - cx) - hw + r
    dy = abs(py - cy) - hh + r
    ox = max(dx, 0.0)
    oy = max(dy, 0.0)
    return (ox * ox + oy * oy) ** 0.5 + min(max(dx, dy), 0.0) - r


def write_png(path, width, height, rgba_rows):
    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw = b"".join(b"\x00" + row for row in rgba_rows)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_path = os.path.join(root, "icon.png")
    rows = []
    for y in range(SIZE):
        row = bytearray(SIZE * 4)
        for x in range(SIZE):
            px = x + 0.5
            py = y + 0.5
            # Outer card frame subtle border
            d_outer = sd_round_box(px, py, 128.0, 128.0, 118.0, 118.0, 46.0)
            d_inner = sd_round_box(px, py, 128.0, 128.0, 113.0, 113.0, 42.0)
            border_alpha = (1.0 - smoothstep(-0.8, 0.8, d_outer)) * smoothstep(-0.8, 0.8, d_inner)

            # Bold geometric 'T'
            d_bar = sd_round_box(px, py, 128.0, 76.0, 74.0, 18.0, 9.0)
            d_stem = sd_round_box(px, py, 128.0, 140.0, 19.0, 64.0, 9.0)
            d_t = min(d_bar, d_stem)
            t_alpha = 1.0 - smoothstep(-0.8, 0.8, d_t)

            # Accent underline dot
            d_accent = sd_round_box(px, py, 188.0, 188.0, 12.0, 12.0, 12.0)
            accent_alpha = 1.0 - smoothstep(-0.8, 0.8, d_accent)

            r = 8 + border_alpha * 34 + t_alpha * 247 + accent_alpha * 247
            g = 8 + border_alpha * 36 + t_alpha * 247 + accent_alpha * 220
            b = 10 + border_alpha * 40 + t_alpha * 245 + accent_alpha * 0

            idx = x * 4
            row[idx] = max(0, min(255, int(round(r))))
            row[idx + 1] = max(0, min(255, int(round(g))))
            row[idx + 2] = max(0, min(255, int(round(b))))
            row[idx + 3] = 255
        rows.append(bytes(row))

    write_png(out_path, SIZE, SIZE, rows)
    print(f"Generated {out_path}")


if __name__ == "__main__":
    main()
