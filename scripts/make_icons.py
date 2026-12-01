"""Draw the app icon as PNGs (pure Python, no Pillow): dark square with a 4-colour donut."""
import math, struct, zlib, sys
from pathlib import Path

SEGS = [(0, 0.45, (0x2f, 0x5f, 0xd0)), (0.46, 0.70, (0x1f, 0x8a, 0x7a)), (0.71, 0.86, (0xb7, 0x79, 0x1f)), (0.87, 0.99, (0x6d, 0x4f, 0xc2))]
BG = (0x08, 0x09, 0x0a)


def px(x, y, n):
    cx = cy = n / 2
    d = math.hypot(x - cx, y - cy) / n
    if 0.19 <= d <= 0.34:
        f = (math.atan2(y - cy, x - cx) + math.pi / 2) / (2 * math.pi) % 1
        for a, b, c in SEGS:
            if a <= f <= b:
                return c
    return BG


def png(n, path):
    raw = b""
    for y in range(n):
        raw += b"\0"
        for x in range(n):
            acc = [0, 0, 0]
            for sy in (0.25, 0.75):          # 2x2 supersampling for smooth edges
                for sx in (0.25, 0.75):
                    c = px(x + sx, y + sy, n)
                    acc = [acc[i] + c[i] for i in range(3)]
            raw += bytes(v // 4 for v in acc)
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    Path(path).write_bytes(data)


if __name__ == "__main__":
    out = Path(__file__).resolve().parent.parent / "icons"
    for n in (180, 192, 512):
        png(n, out / f"icon-{n}.png")
