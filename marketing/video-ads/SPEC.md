# ARIHU Tabulation Solutions: video ads

GOAL:    A pageant organizer (school, event company, local government) recognizes the pain of
         tallying scores by hand, sees the real app take the work away, and contacts us for a demo.

OUTPUT:  A) `index.html`    1920x1080, 30 fps, 34.0 s = 1020 frames (YouTube, Facebook feed, decks)
         B) `../video-ads-vertical/index.html` 1080x1920, 30 fps, 15.0 s = 450 frames (Reels, TikTok,
            Shorts); its own project because HyperFrames allows one root per project

VOICE:   Kokoro-82M `af_heart`, neutral American English, speed 1.0 (free, local, Apache-2.0).
         One clip per line in `assets/voice/`, normalized to -16 LUFS. The voice is the clock.
         A: l1 0.40 · l2 4.10 · l3 10.40 · l4 17.60 · l5 24.00 · l6 28.10
         B: v1 0.25 · v2 2.70 · v3 6.70 · v4 9.30

LOOK:    The ARIHU brand (frontend/public/brand/): slate #131720, the folded-A gradients (cyan
         #38F9D7 -> #00D2FF -> #0052D4, royal #2563EB -> #1E3A8A), accent cyan #22D3EE, text
         #FFFFFF / #E2E8F0 / #CBD5E1; the admin canvas #EEF0F4 inside the product shots.
         Brand type: Montserrat 800 (ARIHU, 150-156 px, +3.5%) and 600 (TABULATION SOLUTIONS,
         32 px, +24%). Winner's name: Playfair Display 700 at 168 px (the app's title face).
         Body and captions: Inter 700, 46 px landscape / 58 px vertical.
         Handwriting (old way only): Caveat 600 from assets/fonts.
         Medium: the real product UI, captured from a demo copy of the app at 2x/3x, shown at
         1.6-2.4x its CSS size so text stays >= 26 px. Windows get a 28 px radius and a
         0 30px 80px rgba(13,21,39,.28) shadow. Grounds are flat; one local light at most.

OBJECTS: Score sheets: white paper #FBFAF6, ruled table, printed header, handwritten marks in
         graphite #3A3F4B, one sum crossed out and rewritten. A yellow pencil.
         Tablet: iPad-style, 26 px space-grey bezel, 46-52 px radius, front camera dot; real judge
         screens captured at 1180x820 (landscape, A) and 1024x1366 (portrait, B) over HTTPS.
         Official PDF: the app's own "Overall leaderboard summary" with signature lines.
         Crown: the gold crown cut from the app's earlier logo, used only as the winner's prop.
         ARIHU mark: the brand SVG's own polygons, never redrawn; built facet by facet.

MOTION:  Enter power3.out 0.5 s; camera moves power2.inOut 0.5-0.7 s; exits power2.in 0.35 s;
         landings with a 0.6 s back.out(1.6). One hero move per shot; secondary moves start
         0.1-0.2 s later and travel 50-70% as far. Nothing drifts after it lands.

SHOTS (A):
  0.0-3.8   HOOK desk at night, three score sheets already on screen (frame 0 is the thumbnail).
            Camera pushes 1.0->1.12 toward row #9; 1.7 pencil strikes "26.0"; 2.6 "27.0" written;
            3.2 zoom-through the row (x4, blur) into the next world. SFX paper flip, pencil.
  3.8-10.2  TABLET on royal blue. Opens punched in on the tablet's own "#09 Isla Navarro" card
            (match on #9), pulls back to the whole tablet (Elegance 9.2 already entered).
            5.95 / 6.5 Overall Impact 8.8 and Poise & Carriage 9.0 land, total 9.20 -> 27.00
            (key ticks). 7.8 press on SUBMIT & LOCK SCORE, 8.1 #9 turns Scored and the
            "Score Submitted" toast drops. 9.6 the toast lifts out and exits right.
  10.2-17.4 MONITOR on the admin canvas. The toast enters and lands on James / #9; 10.6 the
            empty cell becomes a tick and the counters update (real before/after captures).
            12.0 camera to "Projected top 5" (weighted criteria). 13.9 pull back to the whole
            Live monitor (rounds and cuts).
  17.4-23.8 TRUST. Audit trail rows (who changed what) 17.4-19.3, then the official PDF slides
            onto the desk 19.3; push to "[WINNER] Hannah Ortiz"; 21.0 pan to the signature
            lines and a signature is written on "Chief Adjudicator" (pencil).
  23.8-28.0 CROWN on slate. "Hannah Ortiz" lifts out of the PDF row at 160 px; the crown drops
            onto it at 24.70 with the film's one impact; at 27.6 the crown lifts out of frame.
  28.0-34.0 END CARD. The ARIHU mark assembles facet by facet as "Arihu" is spoken, the
            wordmark wipes in, TABULATION SOLUTIONS, the tagline word by word, then the cyan
            "Contact us for a demo" button (3.5, moved earlier in Studio) and the contact line
            0936 806 1993 | robalausej10@gmail.com | facebook.com/JesuaLabor, held 2.3 s.

SHOTS (B): 0-2.2 sheets fill the frame, swept off on "paper"; 1.6-4.4 tablet, scores land and
            submit; 4.6-6.7 Projected top 5; 6.7-9.2 official PDF, signature written;
            9.2-15 end card. All words and product inside y 168-1330.

SOUND:   A: hook is near silent but for paper and pencil; the music (CC0, Bertsz) opens with the
         tablet at 3.8 at volume 0.3 and fades 1.8 s under the end card. B: CC0 loop from frame 0, 0.3.
         Both files are mastered to -15 LUFS, -1.5 dBTP (scripts/master-audio.py).
         Effects only on visible actions: paper, pencil, key ticks, one tap, toast, cell pop,
         whoosh on two cuts, one impact on the crown, pops on the mark and the button.
         In Studio the voice clips are grouped and the music has a voiceover carve and automation.

CAPTIONS: Burned in, one group at a time, 2-5 words, navy scrim at 82%, radius 14 px.
         "Arihu" is voiced from the spelling "Ah reehoo" (ah-REE-hoo).
         Landscape 96 px from the bottom; vertical inside the band above y 1330.
         Not over the end card, where the same words are on screen.

BANNED:  showing a judge's empty-round screen (it wrongly reads "STATUS: COMPLETED", app bug);
         dark void with small floating UI; glow, bloom, particles; purple/blue gradients and
         glass cards; three cards in a row; a title over a dimmed screenshot; the logo docked in
         a corner; everything fading and sliding up; text moving while it is read; tilted 3D UI;
         invented product screens; the projector screen; claims the app can't back up
         (no "works offline" until the offline sync bug is fixed; capture the judge screens over
         HTTPS so its "Offline-safe scoring" panel isn't shown).

QA:      A 1.0 sheets readable; 3.0 "9.06" written; 5.0 tablet legible; 6.6 all three scores clear of captions;
         8.5 toast; 10.9 tick in James/#9; 12.8 top 5 bars; 15.5 whole monitor; 18.4 audit rows;
         20.4 winner row; 22.3 signature; 25.2 crown on name; 32.5 end card with CTA.
         B 0.5, 3.6, 5.5, 8.4, 13.0.
