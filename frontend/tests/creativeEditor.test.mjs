import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');

function loadTsModule(relPath) {
  const fullPath = path.join(frontendRoot, relPath);
  const source = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  const context = {
    module: mod,
    exports: mod.exports,
    require: (id) => {
      if (id === './editorTypes') return loadTsModule('src/components/creative/editorTypes.ts');
      return require(id);
    },
    TextEncoder,
    Uint8Array,
    Date,
    Math,
    URL,
    window: globalThis,
    document: {},
  };
  vm.createContext(context);
  vm.runInContext(transpiled.outputText, context);
  return mod.exports;
}

test('buildTemplateDocument creates portrait, landscape, square and Devanagari templates', () => {
  const { buildTemplateDocument, CANVAS_FORMAT_DIMENSIONS } = loadTsModule(
    'src/components/creative/editorTypes.ts'
  );

  const portrait = buildTemplateDocument('wedding', {
    headline: 'Ananya & Rohan',
    dateText: '2027-02-14',
    venueText: 'Pune Palace',
  });
  assert.equal(portrait.format, 'portrait');
  assert.equal(portrait.width, CANVAS_FORMAT_DIMENSIONS.portrait.width);
  assert.equal(portrait.height, CANVAS_FORMAT_DIMENSIONS.portrait.height);
  assert.ok(portrait.elements.some((el) => el.type === 'text' && el.text.includes('Ananya & Rohan')));

  const devanagari = buildTemplateDocument('wedding_hi');
  assert.equal(devanagari.format, 'portrait');
  assert.ok(
    devanagari.elements.some(
      (el) => el.type === 'text' && el.fontFamily.includes('Noto Sans Devanagari')
    )
  );

  const festPoster = buildTemplateDocument('college_fest');
  assert.equal(festPoster.format, 'portrait');
  assert.equal(festPoster.width, 800);
  assert.equal(festPoster.height, 1120);
  assert.equal(CANVAS_FORMAT_DIMENSIONS.square.width, 900);
  assert.equal(CANVAS_FORMAT_DIMENSIONS.square.height, 900);

  const corpLandscape = buildTemplateDocument('corporate_landscape');
  assert.equal(corpLandscape.format, 'landscape');
  assert.equal(corpLandscape.width, 1120);
  assert.equal(corpLandscape.height, 760);
});

test('buildPdfFromJpegBytes produces a valid PDF-1.4 document with exact MediaBox dimensions', () => {
  const { buildPdfFromJpegBytes } = loadTsModule('src/components/creative/canvasExporter.ts');

  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
  const pdfBytes = buildPdfFromJpegBytes(fakeJpeg, 800, 1120);
  const text = Buffer.from(pdfBytes).toString('latin1');

  assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF should start with %PDF-1.4 header');
  assert.ok(text.includes('/MediaBox [0 0 800 1120]'), 'PDF should declare exact page MediaBox');
  assert.ok(text.includes('/Filter /DCTDecode'), 'PDF should embed JPEG XObject stream');
  assert.ok(text.includes('xref\n0 6\n'), 'PDF should contain valid xref table');
  assert.ok(text.endsWith('%%EOF'), 'PDF should end with %%EOF trailer');
});

test('imageUtils normalizes incomplete AI payloads, formats 429 limits, and enforces 1024px / 2MB bounds', () => {
  const {
    computeDownscaledDimensions,
    formatCreativeImageError,
    isPayloadOverAutosaveLimit,
    MAX_AUTOSAVE_BYTES,
    normalizeCreativeContent,
  } = loadTsModule('src/components/creative/imageUtils.ts');

  const fallback = {
    theme_name: 'Default',
    description: '',
    visual_direction: '',
    typography: { heading: 'Space Grotesk Bold', body: 'Space Grotesk', accent: 'Space Mono' },
    colors: [{ name: 'Cream', hex: '#F3E9D7', role: 'background' }],
    decor: null,
    moodboard_references: [],
    budget_alternatives: [],
    cost_assumptions: [],
    headline: 'Default Title',
    subtitle: '',
    date_text: '',
    venue_text: '',
    rsvp_text: '',
    cta_text: '',
    disclaimer: 'AI-generated creative concept.',
  };

  // Incomplete AI-shaped payload: missing typography keys, invalid hex, null decor
  const normalized = normalizeCreativeContent(
    {
      theme_name: 'AI Poster',
      typography: {},
      colors: [{ name: 'Bad', hex: 'not-a-hex', role: 'primary' }],
      decor: null,
    },
    fallback
  );
  assert.equal(normalized.typography.heading, 'Space Grotesk Bold');
  assert.equal(normalized.typography.body, 'Space Grotesk');
  assert.equal(normalized.colors[0].hex, '#F3E9D7');
  assert.equal(normalized.decor, null);

  // 1024x1024 stays 1024x1024; 2048x1024 scales to 1024x512
  const d1 = computeDownscaledDimensions(1024, 1024, 1024);
  assert.equal(d1.width, 1024);
  assert.equal(d1.height, 1024);
  const d2 = computeDownscaledDimensions(2048, 1024, 1024);
  assert.equal(d2.width, 1024);
  assert.equal(d2.height, 512);

  // 429 rate-limit message
  assert.equal(
    formatCreativeImageError(new Error('HTTP 429 Too Many Requests')),
    'Image limit reached, try again in a few minutes'
  );

  // 2 MB autosave guard
  assert.equal(isPayloadOverAutosaveLimit({ small: 'ok' }), false);
  assert.equal(isPayloadOverAutosaveLimit({ blob: 'a'.repeat(MAX_AUTOSAVE_BYTES + 10) }), true);
});
