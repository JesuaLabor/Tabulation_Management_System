# Two-pass EBU R128 loudness normalization with ffmpeg: every voice line and music bed lands at
# -16 LUFS with true peaks at or below -1.5 dBTP, so levels in the compositions are predictable.
#
#   python3 -I scripts/normalize-audio.py

import json
import re
import subprocess

TARGET = "I=-16:TP=-1.5:LRA=11"

JOBS = [(f"assets/voice/raw/{n}.wav", f"assets/voice/{n}.wav") for n in
        ["l1", "l2", "l3", "l4", "l5", "l6", "v1", "v2", "v3", "v4"]]
JOBS += [
    ("assets/bgm/corporate-intro-bertsz.mp3", "assets/bgm/bgm-landscape.wav"),
    ("assets/bgm/upbeat-loop-circlevalley.mp3", "assets/bgm/bgm-vertical.wav"),
]


def measure(path):
    out = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af",
         f"loudnorm={TARGET}:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True).stderr
    return json.loads(re.findall(r"\{[^{}]*\}", out, re.S)[-1])


for src, dst in JOBS:
    m = measure(src)
    flt = (f"loudnorm={TARGET}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
           f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:"
           f"offset={m['target_offset']}:linear=true")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", src,
                    "-af", flt, "-ar", "48000", dst], check=True)
    after = measure(dst)
    if abs(float(after["input_i"]) + 16) > 1:
        # Linear gain was capped by the peak ceiling (loudnorm's dynamic mode needs clips over
        # 3 s), so apply the full gain and limit sample peaks to -2 dBFS instead.
        gain = -16 - float(m["input_i"])
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-af",
                        f"aresample=192000,volume={gain:.2f}dB,"
                        "alimiter=limit=0.79:attack=1:release=30:level=false,aresample=48000",
                        dst], check=True)
        after = measure(dst)
    print(f"{dst:34s} {m['input_i']:>7} LUFS -> {after['input_i']:>7} LUFS, peak {after['input_tp']} dBTP")
