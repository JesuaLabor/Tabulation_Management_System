# Gives every <audio> without a data-duration its file's real length, so lint and Studio know
# where each clip ends instead of assuming it runs to the end of the film.
#
#   python3 -I scripts/set-audio-durations.py index.html vertical.html

import re
import subprocess
import sys


def length(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                          "-of", "csv=p=0", path], capture_output=True, text=True, check=True)
    return float(out.stdout.strip())


for page in sys.argv[1:]:
    html = open(page).read()

    def fix(match):
        tag = match.group(0)
        if "data-duration" in tag:
            return tag
        src = re.search(r'src="([^"]+)"', tag).group(1)
        media_start = re.search(r'data-media-start="([\d.]+)"', tag)
        dur = length(src) - (float(media_start.group(1)) if media_start else 0)
        return tag.replace(f'src="{src}"', f'src="{src}" data-duration="{dur:.2f}"', 1)

    html = re.sub(r"<audio\b[^>]*>", fix, html)
    open(page, "w").write(html)
    print("updated", page)
