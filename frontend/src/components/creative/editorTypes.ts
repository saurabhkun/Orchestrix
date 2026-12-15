export type CanvasFormat = 'portrait' | 'landscape' | 'square';

export const CANVAS_FORMAT_DIMENSIONS: Record<
  CanvasFormat,
  { width: number; height: number; label: string }
> = {
  portrait: { width: 800, height: 1120, label: 'Portrait (800 x 1120)' },
  landscape: { width: 1120, height: 760, label: 'Landscape (1120 x 760)' },
  square: { width: 900, height: 900, label: 'Square (900 x 900)' },
};

export interface CanvasBackground {
  kind: 'solid' | 'gradient' | 'pattern' | 'image';
  color: string;
  gradientEnd?: string;
  patternType?: 'dots' | 'grid' | 'stripes';
  imageUrl?: string;
}

export interface CanvasElementBase {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number; // 0..1
  locked: boolean;
}

export interface CanvasTextElement extends CanvasElementBase {
  type: 'text';
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: '400' | '600' | '700';
  fontStyle: 'normal' | 'italic';
  color: string;
  textAlign: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineHeight: number;
}

export type ShapeKind = 'rect' | 'circle' | 'arch' | 'pill' | 'divider' | 'star' | 'diamond';

export interface CanvasShapeElement extends CanvasElementBase {
  type: 'shape';
  shapeKind: ShapeKind;
  fill: string;
  stroke: string;
  strokeWidth: number;
}

export type StickerKind = 'floral' | 'diya' | 'sparkle' | 'trophy' | 'ribbon' | 'crown';

export interface CanvasStickerElement extends CanvasElementBase {
  type: 'sticker';
  stickerKind: StickerKind;
  color: string;
  label: string;
}

export interface CanvasImageElement extends CanvasElementBase {
  type: 'image';
  src: string;
  name: string;
}

export type CanvasElement =
  | CanvasTextElement
  | CanvasShapeElement
  | CanvasStickerElement
  | CanvasImageElement;

export interface UploadedAsset {
  id: string;
  name: string;
  dataUrl: string;
}

export interface CanvasDocumentState {
  format: CanvasFormat;
  width: number;
  height: number;
  background: CanvasBackground;
  elements: CanvasElement[];
  uploads: UploadedAsset[];
}

export const FONT_OPTIONS = [
  { value: '"Space Grotesk", sans-serif', label: 'Space Grotesk (Modern)' },
  { value: '"Noto Sans Devanagari", sans-serif', label: 'Noto Sans Devanagari (Hindi / Marathi)' },
  { value: '"Space Mono", monospace', label: 'Space Mono (Editorial)' },
  { value: '"Pixelify Sans", sans-serif', label: 'Pixelify Sans (Retro Display)' },
  { value: 'Georgia, serif', label: 'Georgia (Classic Serif)' },
];

export function makeElementId(prefix = 'el'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function buildTemplateDocument(
  templateKey: string,
  overrides?: {
    headline?: string;
    subtitle?: string;
    dateText?: string;
    venueText?: string;
    rsvpText?: string;
  }
): CanvasDocumentState {
  const headline = overrides?.headline || 'Orchestrix Event';
  const subtitle = overrides?.subtitle || 'Join us for a memorable celebration';
  const dateText = overrides?.dateText || '15 May 2027 · 6:30 PM';
  const venueText = overrides?.venueText || 'Main Courtyard, Pune';
  const rsvpText = overrides?.rsvpText || 'RSVP 7 days prior';

  if (templateKey === 'wedding_hi') {
    const dim = CANVAS_FORMAT_DIMENSIONS.portrait;
    return {
      format: 'portrait',
      width: dim.width,
      height: dim.height,
      background: { kind: 'gradient', color: '#FBF5E9', gradientEnd: '#F3E9D7' },
      uploads: [],
      elements: [
        {
          id: makeElementId('shp'),
          type: 'shape',
          shapeKind: 'rect',
          x: 36,
          y: 36,
          width: 728,
          height: 1048,
          rotation: 0,
          opacity: 1,
          locked: true,
          fill: 'transparent',
          stroke: '#1F1A17',
          strokeWidth: 6,
        },
        {
          id: makeElementId('stk'),
          type: 'sticker',
          stickerKind: 'diya',
          label: 'Diya',
          color: '#FF6B35',
          x: 355,
          y: 80,
          width: 90,
          height: 90,
          rotation: 0,
          opacity: 1,
          locked: false,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 90,
          y: 195,
          width: 620,
          height: 60,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: '|| श्री गणेशाय नमः · स्नेह निमंत्रण ||',
          fontFamily: '"Noto Sans Devanagari", sans-serif',
          fontSize: 24,
          fontWeight: '600',
          fontStyle: 'normal',
          color: '#D93A2B',
          textAlign: 'center',
          letterSpacing: 1,
          lineHeight: 1.3,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 80,
          y: 280,
          width: 640,
          height: 160,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: overrides?.headline || 'अनन्या आणि रोहन\nशुभ विवाह',
          fontFamily: '"Noto Sans Devanagari", sans-serif',
          fontSize: 52,
          fontWeight: '700',
          fontStyle: 'normal',
          color: '#1F1A17',
          textAlign: 'center',
          letterSpacing: 0,
          lineHeight: 1.25,
        },
        {
          id: makeElementId('shp'),
          type: 'shape',
          shapeKind: 'divider',
          x: 220,
          y: 470,
          width: 360,
          height: 10,
          rotation: 0,
          opacity: 1,
          locked: false,
          fill: '#FF6B35',
          stroke: '#1F1A17',
          strokeWidth: 2,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 90,
          y: 520,
          width: 620,
          height: 120,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: overrides?.subtitle || 'आपल्या स्नेहीजनांच्या उपस्थितीत मंगल परिणय सोहळा',
          fontFamily: '"Noto Sans Devanagari", sans-serif',
          fontSize: 26,
          fontWeight: '400',
          fontStyle: 'normal',
          color: '#4D433C',
          textAlign: 'center',
          letterSpacing: 0,
          lineHeight: 1.4,
        },
        {
          id: makeElementId('shp'),
          type: 'shape',
          shapeKind: 'rect',
          x: 110,
          y: 680,
          width: 580,
          height: 220,
          rotation: 0,
          opacity: 1,
          locked: false,
          fill: '#F3E9D7',
          stroke: '#1F1A17',
          strokeWidth: 3,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 140,
          y: 715,
          width: 520,
          height: 160,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: `दिनांक: ${dateText}\nस्थळ: ${venueText}\n${rsvpText}`,
          fontFamily: '"Noto Sans Devanagari", sans-serif',
          fontSize: 22,
          fontWeight: '600',
          fontStyle: 'normal',
          color: '#1F1A17',
          textAlign: 'center',
          letterSpacing: 0,
          lineHeight: 1.5,
        },
      ],
    };
  }

  if (templateKey === 'hackathon_poster' || templateKey === 'college_fest') {
    const dim = CANVAS_FORMAT_DIMENSIONS.portrait;
    return {
      format: 'portrait',
      width: dim.width,
      height: dim.height,
      background: { kind: 'pattern', color: '#F3E9D7', patternType: 'grid' },
      uploads: [],
      elements: [
        {
          id: makeElementId('shp'),
          type: 'shape',
          shapeKind: 'rect',
          x: 32,
          y: 32,
          width: 736,
          height: 110,
          rotation: 0,
          opacity: 1,
          locked: false,
          fill: '#FF6B35',
          stroke: '#1F1A17',
          strokeWidth: 4,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 60,
          y: 64,
          width: 680,
          height: 50,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: templateKey === 'hackathon_poster' ? 'HACKATHON · 24H BUILD' : 'ANNUAL COLLEGE FEST',
          fontFamily: '"Space Mono", monospace',
          fontSize: 26,
          fontWeight: '700',
          fontStyle: 'normal',
          color: '#1F1A17',
          textAlign: 'center',
          letterSpacing: 3,
          lineHeight: 1.2,
        },
        {
          id: makeElementId('stk'),
          type: 'sticker',
          stickerKind: 'trophy',
          label: 'Trophy',
          color: '#B8A1FF',
          x: 350,
          y: 185,
          width: 100,
          height: 100,
          rotation: 0,
          opacity: 1,
          locked: false,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 70,
          y: 320,
          width: 660,
          height: 180,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: headline,
          fontFamily: '"Pixelify Sans", sans-serif',
          fontSize: 60,
          fontWeight: '700',
          fontStyle: 'normal',
          color: '#1F1A17',
          textAlign: 'center',
          letterSpacing: 1,
          lineHeight: 1.15,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 90,
          y: 525,
          width: 620,
          height: 100,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: subtitle,
          fontFamily: '"Space Grotesk", sans-serif',
          fontSize: 26,
          fontWeight: '400',
          fontStyle: 'normal',
          color: '#4D433C',
          textAlign: 'center',
          letterSpacing: 0,
          lineHeight: 1.35,
        },
        {
          id: makeElementId('shp'),
          type: 'shape',
          shapeKind: 'rect',
          x: 90,
          y: 675,
          width: 620,
          height: 230,
          rotation: 0,
          opacity: 1,
          locked: false,
          fill: '#FBF5E9',
          stroke: '#1F1A17',
          strokeWidth: 4,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 120,
          y: 715,
          width: 560,
          height: 160,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: `DATE: ${dateText}\nVENUE: ${venueText}\nINFO: ${rsvpText}`,
          fontFamily: '"Space Mono", monospace',
          fontSize: 22,
          fontWeight: '700',
          fontStyle: 'normal',
          color: '#1F1A17',
          textAlign: 'left',
          letterSpacing: 0,
          lineHeight: 1.55,
        },
      ],
    };
  }

  if (templateKey === 'corporate_landscape') {
    const dim = CANVAS_FORMAT_DIMENSIONS.landscape;
    return {
      format: 'landscape',
      width: dim.width,
      height: dim.height,
      background: { kind: 'solid', color: '#FBF5E9' },
      uploads: [],
      elements: [
        {
          id: makeElementId('shp'),
          type: 'shape',
          shapeKind: 'rect',
          x: 0,
          y: 0,
          width: 340,
          height: 760,
          rotation: 0,
          opacity: 1,
          locked: false,
          fill: '#FF6B35',
          stroke: '#1F1A17',
          strokeWidth: 4,
        },
        {
          id: makeElementId('stk'),
          type: 'sticker',
          stickerKind: 'sparkle',
          label: 'Sparkle',
          color: '#1F1A17',
          x: 120,
          y: 120,
          width: 96,
          height: 96,
          rotation: 0,
          opacity: 1,
          locked: false,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 390,
          y: 110,
          width: 660,
          height: 180,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: headline,
          fontFamily: '"Space Grotesk", sans-serif',
          fontSize: 54,
          fontWeight: '700',
          fontStyle: 'normal',
          color: '#1F1A17',
          textAlign: 'left',
          letterSpacing: -0.5,
          lineHeight: 1.15,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 390,
          y: 310,
          width: 650,
          height: 100,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: subtitle,
          fontFamily: '"Space Grotesk", sans-serif',
          fontSize: 26,
          fontWeight: '400',
          fontStyle: 'normal',
          color: '#4D433C',
          textAlign: 'left',
          letterSpacing: 0,
          lineHeight: 1.35,
        },
        {
          id: makeElementId('shp'),
          type: 'shape',
          shapeKind: 'rect',
          x: 390,
          y: 455,
          width: 650,
          height: 195,
          rotation: 0,
          opacity: 1,
          locked: false,
          fill: '#F3E9D7',
          stroke: '#1F1A17',
          strokeWidth: 3,
        },
        {
          id: makeElementId('txt'),
          type: 'text',
          x: 420,
          y: 485,
          width: 590,
          height: 140,
          rotation: 0,
          opacity: 1,
          locked: false,
          text: `DATE: ${dateText}\nVENUE: ${venueText}\nRSVP: ${rsvpText}`,
          fontFamily: '"Space Mono", monospace',
          fontSize: 21,
          fontWeight: '700',
          fontStyle: 'normal',
          color: '#1F1A17',
          textAlign: 'left',
          letterSpacing: 0,
          lineHeight: 1.5,
        },
      ],
    };
  }

  // Default: Wedding / Birthday Portrait Invitation
  const dim = CANVAS_FORMAT_DIMENSIONS.portrait;
  return {
    format: 'portrait',
    width: dim.width,
    height: dim.height,
    background: { kind: 'solid', color: '#F3E9D7' },
    uploads: [],
    elements: [
      {
        id: makeElementId('shp'),
        type: 'shape',
        shapeKind: 'arch',
        x: 60,
        y: 60,
        width: 680,
        height: 1000,
        rotation: 0,
        opacity: 1,
        locked: false,
        fill: '#FBF5E9',
        stroke: '#1F1A17',
        strokeWidth: 4,
      },
      {
        id: makeElementId('stk'),
        type: 'sticker',
        stickerKind: 'floral',
        label: 'Floral',
        color: '#FF6B35',
        x: 355,
        y: 110,
        width: 90,
        height: 90,
        rotation: 0,
        opacity: 1,
        locked: false,
      },
      {
        id: makeElementId('txt'),
        type: 'text',
        x: 110,
        y: 230,
        width: 580,
        height: 45,
        rotation: 0,
        opacity: 1,
        locked: false,
        text: templateKey === 'birthday' ? 'BIRTHDAY CELEBRATION' : 'YOU ARE INVITED',
        fontFamily: '"Space Mono", monospace',
        fontSize: 20,
        fontWeight: '700',
        fontStyle: 'normal',
        color: '#FF6B35',
        textAlign: 'center',
        letterSpacing: 3,
        lineHeight: 1.2,
      },
      {
        id: makeElementId('txt'),
        type: 'text',
        x: 100,
        y: 300,
        width: 600,
        height: 170,
        rotation: 0,
        opacity: 1,
        locked: false,
        text: headline,
        fontFamily: '"Space Grotesk", sans-serif',
        fontSize: 54,
        fontWeight: '700',
        fontStyle: 'normal',
        color: '#1F1A17',
        textAlign: 'center',
        letterSpacing: 0,
        lineHeight: 1.15,
      },
      {
        id: makeElementId('txt'),
        type: 'text',
        x: 120,
        y: 490,
        width: 560,
        height: 110,
        rotation: 0,
        opacity: 1,
        locked: false,
        text: subtitle,
        fontFamily: '"Space Grotesk", sans-serif',
        fontSize: 24,
        fontWeight: '400',
        fontStyle: 'italic',
        color: '#4D433C',
        textAlign: 'center',
        letterSpacing: 0,
        lineHeight: 1.35,
      },
      {
        id: makeElementId('shp'),
        type: 'shape',
        shapeKind: 'divider',
        x: 240,
        y: 635,
        width: 320,
        height: 8,
        rotation: 0,
        opacity: 1,
        locked: false,
        fill: '#A8D5A2',
        stroke: '#1F1A17',
        strokeWidth: 2,
      },
      {
        id: makeElementId('txt'),
        type: 'text',
        x: 120,
        y: 690,
        width: 560,
        height: 200,
        rotation: 0,
        opacity: 1,
        locked: false,
        text: `DATE: ${dateText}\nVENUE: ${venueText}\nRSVP: ${rsvpText}`,
        fontFamily: '"Space Mono", monospace',
        fontSize: 21,
        fontWeight: '700',
        fontStyle: 'normal',
        color: '#1F1A17',
        textAlign: 'center',
        letterSpacing: 0,
        lineHeight: 1.6,
      },
    ],
  };
}
