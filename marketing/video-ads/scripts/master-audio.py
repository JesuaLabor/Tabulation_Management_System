# Final mastering pass on a rendered ad: brings the whole mix to -15 LUFS integrated with true
# peaks at or below -1.5 dBTP (two-pass loudnorm), copying the video stream untouched.
#
#   python3 -I scripts/master-audio.py renders/tabulation-ad-30s-1920x1080.mp4 [...]

import json
import os
import re
import subprocess
import sys

TARGET = "I=-15:TP=-1.5:LRA=11"


def measure(path):
    out = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-vn", "-af",
         f"loudnorm={TARGET}:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True).stderr
    return json.loads(re.findall(r"\{[^{}]*\}", out, re.S)[-1])


for video in sys.argv[1:]:
    m = measure(video)
    tmp = video + ".mastering.mp4"
    flt = (f"loudnorm={TARGET}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
           f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:"
           f"offset={m['target_offset']}:linear=false")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", video,
                    "-c:v", "copy", "-af", flt, "-ar", "48000", "-c:a", "aac", "-b:a", "192k",
                    "-shortest", "-movflags", "+faststart", tmp], check=True)
    os.replace(tmp, video)
    after = measure(video)
    print(f"{video}: {m['input_i']} -> {after['input_i']} LUFS, true peak {after['input_tp']} dBTP")
