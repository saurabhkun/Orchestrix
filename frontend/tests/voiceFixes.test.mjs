import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');

function loadPcmProcessor(mockSampleRate) {
  const source = fs.readFileSync(
    path.join(frontendRoot, 'public', 'audio', 'pcm-processor.js'),
    'utf8'
  );
  let RegisteredClass = null;
  const postedBuffers = [];

  class MockAudioWorkletProcessor {
    constructor() {
      this.port = {
        postMessage(buf) {
          postedBuffers.push(new Int16Array(buf));
        },
      };
    }
  }

  const context = {
    AudioWorkletProcessor: MockAudioWorkletProcessor,
    Int16Array,
    Math,
    sampleRate: mockSampleRate,
    registerProcessor(_name, cls) {
      RegisteredClass = cls;
    },
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return { instance: new RegisteredClass(), postedBuffers };
}

test('PcmCaptureProcessor preserves fractional phase without cumulative drift at 48kHz and 44.1kHz', () => {
  // 48kHz -> 16kHz: 300 blocks * 128 samples = 38,400 input samples => exact 12,800 output samples (25 * 512)
  const proc48 = loadPcmProcessor(48000);
  const block = new Float32Array(128).fill(0.25);
  for (let b = 0; b < 300; b++) {
    proc48.instance.process([[block]]);
  }
  const emitted48 = proc48.postedBuffers.reduce((sum, arr) => sum + arr.length, 0);
  assert.equal(emitted48 + proc48.instance._buffer.length, 12800);
  assert.equal(proc48.postedBuffers.length, 25);

  // 44.1kHz -> 16kHz: 1000 blocks * 128 samples = 128,000 input samples => ~46,439.9 output samples
  const proc44 = loadPcmProcessor(44100);
  for (let b = 0; b < 1000; b++) {
    proc44.instance.process([[block]]);
  }
  const total44 =
    proc44.postedBuffers.reduce((sum, arr) => sum + arr.length, 0) +
    proc44.instance._buffer.length;
  const expected44 = (128000 * 16000) / 44100;
  assert.ok(
    Math.abs(total44 - expected44) <= 1.5,
    `Expected ~${expected44} samples, got ${total44}`
  );
});

test('sanitizeBriefToolArgs normalizes valid inputs and rejects invalid values', async () => {
  const { sanitizeBriefToolArgs } = await import('../src/hooks/briefToolSanitizer.ts');

  const valid = sanitizeBriefToolArgs({
    name: '  Ananya & Rohan Wedding  ',
    event_type: 'Wedding',
    event_date: '2027-05-15',
    location: ' Solapur ',
    guest_count: '250',
    total_budget: '₹5,00,000',
    preferences: 'Vegetarian catering',
  });

  assert.deepEqual(valid, {
    name: 'Ananya & Rohan Wedding',
    event_type: 'wedding',
    event_date: '2027-05-15',
    location: 'Solapur',
    guest_count: 250,
    total_budget: 500000,
    preferences: 'Vegetarian catering',
  });

  const collegeAlias = sanitizeBriefToolArgs({ event_type: 'College Fest' });
  assert.equal(collegeAlias.event_type, 'college_fest');

  const invalid = sanitizeBriefToolArgs({
    name: '   ',
    event_type: 'unknown_party_xyz',
    event_date: '2027-02-30',
    guest_count: 0,
    total_budget: 500,
  });
  assert.deepEqual(invalid, {});
});
