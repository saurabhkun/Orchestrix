import type { CreativeColorSwatch, CreativeContentPayload } from '../../api/types';

export const MAX_AUTOSAVE_BYTES = 2 * 1024 * 1024;

export function computeDownscaledDimensions(
  width: number,
  height: number,
  maxLongSide = 1024
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: maxLongSide, height: maxLongSide };
  }
  const longSide = Math.max(width, height);
  if (longSide <= maxLongSide) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxLongSide / longSide;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export async function downscaleImageDataUrl(
  dataUrl: string,
  maxLongSide = 1024,
  quality = 0.85
): Promise<string> {
  if (!dataUrl || typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const { width, height } = computeDownscaledDimensions(
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          maxLongSide
        );
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export function isPayloadOverAutosaveLimit(payload: unknown): boolean {
  try {
    return JSON.stringify(payload).length > MAX_AUTOSAVE_BYTES;
  } catch {
    return true;
  }
}

export function formatCreativeImageError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('too many') ||
    lower.includes('limit reached')
  ) {
    return 'Image limit reached, try again in a few minutes';
  }
  return raw || 'Visual preview unavailable.';
}

const DEFAULT_SWATCHES: CreativeColorSwatch[] = [
  { name: 'Cream Paper', hex: '#F3E9D7', role: 'background' },
  { name: 'Signal Orange', hex: '#FF6B35', role: 'primary' },
  { name: 'Soft Lilac', hex: '#B8A1FF', role: 'secondary' },
  { name: 'Espresso Ink', hex: '#1F1A17', role: 'typography' },
];

export function normalizeCreativeContent(
  raw: Partial<CreativeContentPayload> | null | undefined,
  fallback: CreativeContentPayload
): CreativeContentPayload {
  const safeColors = Array.isArray(raw?.colors)
    ? raw.colors
        .filter((sw): sw is CreativeColorSwatch => Boolean(sw && typeof sw === 'object'))
        .map((sw, idx) => ({
          name: typeof sw.name === 'string' && sw.name.trim() ? sw.name : `Color ${idx + 1}`,
          hex:
            typeof sw.hex === 'string' && /^#[0-9A-Fa-f]{6}$/.test(sw.hex.trim())
              ? sw.hex.trim()
              : DEFAULT_SWATCHES[idx % DEFAULT_SWATCHES.length].hex,
          role: typeof sw.role === 'string' && sw.role.trim() ? sw.role : 'accent',
        }))
    : [];

  const rawTypo = raw?.typography && typeof raw.typography === 'object' ? raw.typography : {};
  const rawDecor = raw?.decor && typeof raw.decor === 'object' ? raw.decor : null;

  return {
    ...fallback,
    ...(raw || {}),
    theme_name: typeof raw?.theme_name === 'string' ? raw.theme_name : fallback.theme_name,
    description: typeof raw?.description === 'string' ? raw.description : fallback.description,
    visual_direction:
      typeof raw?.visual_direction === 'string' ? raw.visual_direction : fallback.visual_direction,
    typography: {
      heading:
        typeof rawTypo.heading === 'string' && rawTypo.heading.trim()
          ? rawTypo.heading
          : fallback.typography.heading || 'Space Grotesk Bold',
      body:
        typeof rawTypo.body === 'string' && rawTypo.body.trim()
          ? rawTypo.body
          : fallback.typography.body || 'Space Grotesk',
      accent:
        typeof rawTypo.accent === 'string' && rawTypo.accent.trim()
          ? rawTypo.accent
          : fallback.typography.accent || 'Space Mono',
    },
    colors: safeColors.length > 0 ? safeColors : DEFAULT_SWATCHES,
    decor: rawDecor
      ? {
          stage: typeof rawDecor.stage === 'string' ? rawDecor.stage : '',
          lighting: typeof rawDecor.lighting === 'string' ? rawDecor.lighting : '',
          flowers: typeof rawDecor.flowers === 'string' ? rawDecor.flowers : '',
          backdrops: typeof rawDecor.backdrops === 'string' ? rawDecor.backdrops : '',
          table_arrangements:
            typeof rawDecor.table_arrangements === 'string' ? rawDecor.table_arrangements : '',
        }
      : null,
    moodboard_references: Array.isArray(raw?.moodboard_references) ? raw.moodboard_references : [],
    budget_alternatives: Array.isArray(raw?.budget_alternatives) ? raw.budget_alternatives : [],
    cost_assumptions: Array.isArray(raw?.cost_assumptions) ? raw.cost_assumptions : [],
    headline: typeof raw?.headline === 'string' ? raw.headline : fallback.headline,
    subtitle: typeof raw?.subtitle === 'string' ? raw.subtitle : fallback.subtitle,
    date_text: typeof raw?.date_text === 'string' ? raw.date_text : fallback.date_text,
    venue_text: typeof raw?.venue_text === 'string' ? raw.venue_text : fallback.venue_text,
    rsvp_text: typeof raw?.rsvp_text === 'string' ? raw.rsvp_text : fallback.rsvp_text,
    cta_text: typeof raw?.cta_text === 'string' ? raw.cta_text : fallback.cta_text,
    disclaimer:
      typeof raw?.disclaimer === 'string' && raw.disclaimer.trim()
        ? raw.disclaimer
        : fallback.disclaimer,
  };
}
