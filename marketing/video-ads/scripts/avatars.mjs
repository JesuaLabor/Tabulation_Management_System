// Illustrated portraits for the fictional demo contestants: DiceBear "Lorelei" by Lisa Wischofsky,
// CC0 1.0. Seeded by name, so every run draws the same face for the same contestant.

import { existsSync, readFileSync } from 'node:fs';
import { createAvatar } from '@dicebear/core';
import { lorelei } from '@dicebear/collection';

export function contestantAvatar(name) {
  return createAvatar(lorelei, {
    seed: name,
    size: 512,
    backgroundType: ['solid'],
    backgroundColor: ['ffd5dc', 'ffdfbf', 'd1d4f9', 'c0aede', 'b6e3f4', 'c1f0d6'],
    skinColor: ['fde0c9', 'f2d3b1', 'ecad80', 'd08b5b', 'ae5d29', '7d4a2c'],
    hairColor: ['0e0e0e', '2c1b18', '4a312c', '724133', 'a55728', 'b58143'],
    // Contestants smile with open eyes and relaxed brows; no winks, scowls or very short crops.
    eyes: ['variant04', 'variant06', 'variant07', 'variant10', 'variant11', 'variant12', 'variant14', 'variant16', 'variant20', 'variant21', 'variant23', 'variant24'],
    eyebrows: ['variant02', 'variant05', 'variant07', 'variant09', 'variant10', 'variant11', 'variant12'],
    mouth: ['happy01', 'happy02', 'happy03', 'happy05', 'happy06', 'happy08', 'happy14', 'happy15'],
    hair: ['variant10', 'variant13', 'variant14', 'variant15', 'variant16', 'variant17', 'variant18', 'variant19', 'variant21', 'variant23', 'variant24', 'variant26', 'variant29', 'variant30', 'variant31', 'variant32', 'variant33', 'variant35', 'variant37', 'variant40', 'variant41', 'variant42', 'variant45', 'variant48'],
    beardProbability: 0,
    glassesProbability: 0,
    earringsProbability: 70,
    frecklesProbability: 15,
    hairAccessoriesProbability: 25,
  }).toString();
}

// A chosen AI portrait in assets/portraits/<first-last>.jpg (scripts/gen-portraits.py) wins over
// the illustration.
export function avatarDataUrl(name) {
  const photo = new URL(`../assets/portraits/${name.toLowerCase().replace(/ /g, '-')}.jpg`, import.meta.url);
  if (existsSync(photo)) return `data:image/jpeg;base64,${readFileSync(photo).toString('base64')}`;
  return `data:image/svg+xml;base64,${Buffer.from(contestantAvatar(name)).toString('base64')}`;
}
