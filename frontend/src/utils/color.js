const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function parseHex(hex) {
  if (typeof hex !== 'string') return null;
  const match = hex.trim().match(HEX_RE);
  if (!match) return null;
  let value = match[1];
  if (value.length === 3) value = value.split('').map((c) => c + c).join('');
  const num = parseInt(value, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

export function isValidHex(hex) {
  return parseHex(hex) !== null;
}

function channel(c) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

export function contrastRatio(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export function readableTextOn(hex) {
  return contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#0b0b0b') ? '#ffffff' : '#0b0b0b';
}

export const DEFAULT_ACCENT = '#8b5cf6';

const THEME_SURFACES = { dark: '#12151c', light: '#ffffff', soft: '#ffffff' };

// A branding colour is only used as the admin accent when it stays visible on the current surface.
export function resolveAccent(brandHex, theme) {
  const surface = THEME_SURFACES[theme] || THEME_SURFACES.dark;
  if (isValidHex(brandHex) && contrastRatio(brandHex, surface) >= 2.2) {
    return brandHex.startsWith('#') ? brandHex : `#${brandHex}`;
  }
  return DEFAULT_ACCENT;
}
