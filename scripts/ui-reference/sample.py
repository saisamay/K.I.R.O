"""Sample a PNG from stdin. Preserve only explicit static UI regions in a lossless PNG."""
import argparse
from collections import Counter
import io
import json
from pathlib import Path
import sys
from PIL import Image

def measure(image, boxes, density):
    if density <= 0:
        raise ValueError("density must be positive")
    image = image.convert("RGB")
    output = Image.new("RGB", image.size, "#808080")
    samples = {}
    for name, bounds in boxes.items():
        x, y, r, b = bounds
        if not (0 <= x < r <= image.width and 0 <= y < b <= image.height):
            raise ValueError("rectangle outside capture")
        region = image.crop(bounds)
        output.paste(region, (x, y))
        color, count = Counter(region.getdata()).most_common(1)[0]
        samples[name] = dict(bounds_px=bounds, size_dp=[round((r-x)*160/density, 2),
                             round((b-y)*160/density, 2)], rgb=color,
                             hex="#%02x%02x%02x" % color, fraction=round(count/(region.width*region.height), 5))
    return output, samples

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("out", type=Path)
    p.add_argument("density", type=int)
    p.add_argument("rectangles", help="JSON object mapping labels to exclusive pixel bounds")
    args = p.parse_args()
    raw = Image.open(io.BytesIO(sys.stdin.buffer.read()))
    if raw.format != "PNG":
        p.error("lossless PNG capture required")
    masked, samples = measure(raw, json.loads(args.rectangles), args.density)
    masked.save(args.out, format="PNG")
    print(json.dumps(dict(size_px=raw.size, density_dpi=args.density, regions=samples), indent=2))
