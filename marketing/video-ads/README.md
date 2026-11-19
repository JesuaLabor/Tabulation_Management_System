# Video ads

Two ads for ARIHU Tabulation Solutions, built with [HyperFrames](https://hyperframes.heygen.com)
(HTML rendered to video). Everything renders locally, so it costs nothing.

| File | Format | Length |
| --- | --- | --- |
| `index.html` (this folder) | 1920x1080, for YouTube, Facebook feed and presentations | 34 s |
| `../video-ads-vertical/index.html` | 1080x1920, for Reels, TikTok and Shorts | 15 s |

The vertical cut is its own small project because HyperFrames allows one root video per project;
its `assets` and `compositions` are symlinks to the ones here, so there is one copy of everything.
HyperFrames' bundled-font scan doesn't follow those symlinks, so any bundled font a scene uses must
also be named in the `<style>` of `../video-ads-vertical/index.html` (Inter, Montserrat and Playfair
Display are there now).

`SPEC.md` is the shot-by-shot brief. Scenes live in `compositions/` (the vertical ones start with
`v-`), media in `assets/` (sources and licenses in `assets/CREDITS.md`).

## Render

```bash
npx hyperframes render -o renders/tabulation-ad-30s-1920x1080.mp4
(cd ../video-ads-vertical && npx hyperframes render -o ../video-ads/renders/tabulation-ad-15s-1080x1920.mp4)
python3 -I scripts/master-audio.py renders/*.mp4   # mix to -15 LUFS, peaks <= -1.5 dBTP
```

Preview and edit in the browser with `npx hyperframes preview` (or `npm run dev`) in either folder.

## Contact details

The end cards read `0936 806 1993 | robalausej10@gmail.com | facebook.com/JesuaLabor`. To change
them, edit the `data-variable-values` on the `endcard` host in `index.html` and on the
`v-endcard` host in `../video-ads-vertical/index.html` (there, `\n` starts a second line), or
use the Variables panel in the preview, then render again.

## Change a voice line

The voice is Kokoro (free, runs on this computer). It needs the Python environment in `.venv`
(`python3 -m venv .venv && .venv/bin/pip install kokoro-onnx soundfile`).

```bash
PATH="$PWD/.venv/bin:$PATH" npx hyperframes tts "New line." --voice af_heart -o assets/voice/raw/l2.wav
npx hyperframes transcribe assets/voice/raw/l2.wav --engine parakeet   # word timings
mv assets/voice/raw/transcript.json assets/voice/l2.words.json
python3 -I scripts/normalize-audio.py                                    # -16 LUFS
node scripts/gen-captions.mjs                                            # captions follow
```

Then update the line's text in `scripts/gen-captions.mjs`, and its `data-duration` in the root
file (delete it and run `python3 -I scripts/set-audio-durations.py index.html
../video-ads-vertical/index.html`). Other voices: `npx hyperframes tts --list`.

## The screens

All app screens come from separate demo copies of the app (their own databases, filled by
`scripts/seed-demo.mjs` with fictional people), never from a real event. Each demo contestant's
photo is an illustrated portrait from `scripts/avatars.mjs` (DiceBear Lorelei, CC0), stored the
same way the app stores an uploaded photo. Each tablet sequence
needs a freshly seeded database, because the judge really submits contestant #9's scores.
The judge screens are served over HTTPS, as a real deployment behind nginx would be.

```bash
# demo backend on 8091 (DB_NAME=<new demo db>) and web app on 3005, then:
API=http://localhost:8091 ADMIN_KEY=... node scripts/seed-demo.mjs > demo-keys.json
node scripts/https-proxy.mjs 3443 3005 <dir with key.pem and cert.pem>   # see the file for openssl
BASE=https://127.0.0.1:3443 ADMIN_KEY=... JUDGE_KEY=<James Okafor's key> \
  node scripts/capture-screens.mjs assets/screens --judge=tablet-l:1180x820:2   # or tablet-p:1024x1366:2
BASE=http://127.0.0.1:3005 ADMIN_KEY=... node scripts/capture-screens.mjs assets/screens --admin=monitor:monitor-after
API=http://localhost:8091 ADMIN_KEY=... KEYS=demo-keys.json node scripts/finish-demo.mjs   # final results
```

`capture-screens.mjs` drives your installed Chrome through `playwright-core`
(`npm install` in this folder).
