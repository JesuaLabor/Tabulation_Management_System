# Generates AI beauty-queen portraits for the fictional demo contestants, locally and for free:
# Realistic Vision 5.1 (CreativeML OpenRAIL-M, commercial use allowed) on the CPU with diffusers.
# These are not real people.
#
#   .venv/bin/python -I scripts/gen-portraits.py <out dir> [takes per contestant] [name filter]

import os
import sys
import time

import torch
from diffusers import DPMSolverMultistepScheduler, StableDiffusionPipeline

MODEL = "SG161222/Realistic_Vision_V5.1_noVAE"

# One look per contestant so the line-up is varied; every one is a pageant headshot.
LOOKS = {
    "Amelia Hart": "Filipina woman, long wavy dark brown hair",
    "Bianca Moreno": "Latina woman, long sleek black hair",
    "Chloe Bennett": "white woman, long honey blonde waves",
    "Daniela Cruz": "Filipina woman, elegant chignon updo, black hair",
    "Elena Park": "Korean woman, long straight black hair",
    "Fiona Reyes": "Filipina woman, shoulder-length brown curls",
    "Grace Lim": "Chinese Malaysian woman, long glossy black hair",
    "Hannah Ortiz": "Mestiza woman, long caramel highlighted waves",
    "Isla Navarro": "Spanish woman, long auburn hair",
    "Julia Santos": "Black woman, voluminous natural curls",
    "Kara Mendoza": "Filipina woman, sleek high ponytail, dark hair",
    "Lena Torres": "Indian woman, long dark wavy hair",
}
PROMPT = ("professional studio headshot portrait photo of a beauty pageant contestant, {look}, "
          "wearing a sparkling crystal tiara and a satin sash, elegant evening makeup, gentle smile, "
          "looking at camera, soft beauty lighting, plain light background, sharp focus, 85mm, "
          "high detail skin, photorealistic")
NEGATIVE = ("deformed, disfigured, asymmetrical eyes, cross-eyed, extra fingers, hands, bad anatomy, "
            "blurry, lowres, cartoon, painting, 3d render, text, watermark, logo, nudity, cleavage")

out = sys.argv[1]
takes = int(sys.argv[2]) if len(sys.argv) > 2 else 3
only = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(out, exist_ok=True)
torch.set_num_threads(os.cpu_count())

pipe = StableDiffusionPipeline.from_pretrained(MODEL, torch_dtype=torch.float32, safety_checker=None)
pipe.scheduler = DPMSolverMultistepScheduler.from_config(
    pipe.scheduler.config, algorithm_type="dpmsolver++", solver_type="midpoint", use_karras_sigmas=True)

for i, (name, look) in enumerate(LOOKS.items()):
    if only and only not in name:
        continue
    for take in range(takes):
        path = f"{out}/{name.lower().replace(' ', '-')}-{take + 1}.png"
        if os.path.exists(path):
            continue
        start = time.time()
        image = pipe(PROMPT.format(look=look), negative_prompt=NEGATIVE, width=512, height=512,
                     num_inference_steps=25, guidance_scale=6.0,
                     generator=torch.Generator().manual_seed(1000 * i + take)).images[0]
        image.save(path)
        print(f"{path}  {time.time() - start:.0f}s", flush=True)
