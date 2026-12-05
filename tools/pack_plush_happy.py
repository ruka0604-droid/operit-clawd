"""Prepare the approved eight-frame happy GIF for the Operit sprite player."""
import argparse
from pathlib import Path

from PIL import Image

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("gif", type=Path)
args = parser.parse_args()
out = Path(__file__).resolve().parents[1] / "clawd_pet/sprites/ai_happy.png"
size = 256
with Image.open(args.gif) as source:
    if source.size != (443, 443) or source.n_frames != 8:
        raise ValueError("Expected the approved 443×443, eight-frame happy GIF")
    # Use a single center and foot anchor for the entire action, including
    # frames with raised hands. Match the installed idle sprite's visible height.
    scale = 251 / 412
    anchor_x, anchor_y = 230, 429
    target_x, target_y = 131, 255
    matrix = (1 / scale, 0, anchor_x - target_x / scale,
              0, 1 / scale, anchor_y - target_y / scale)
    strip = Image.new("RGBA", (size * source.n_frames, size))
    for index in range(source.n_frames):
        source.seek(index)
        if source.info.get("duration") != 150:
            raise ValueError(f"Frame {index + 1} does not match the 150 ms player configuration")
        frame = source.convert("RGBA").transform(
            (size, size), Image.Transform.AFFINE, matrix,
            resample=Image.Resampling.BICUBIC,
        )
        strip.paste(frame, (index * size, 0))
    strip.save(out, optimize=True)
