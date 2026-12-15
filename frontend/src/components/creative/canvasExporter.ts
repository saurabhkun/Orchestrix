import type {
  CanvasDocumentState,
  CanvasShapeElement,
  CanvasStickerElement,
  CanvasTextElement,
} from './editorTypes';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load image asset: ${src.slice(0, 60)}`));
    img.src = src;
  });
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetW: number,
  targetH: number
) {
  const iw = img.naturalWidth || img.width || targetW;
  const ih = img.naturalHeight || img.height || targetH;
  const scale = Math.max(targetW / iw, targetH / ih);
  const sw = targetW / scale;
  const sh = targetH / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
}

function drawShape(ctx: CanvasRenderingContext2D, el: CanvasShapeElement) {
  const { width: w, height: h, fill, stroke, strokeWidth, shapeKind } = el;
  ctx.fillStyle = fill === 'transparent' ? 'rgba(0,0,0,0)' : fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = strokeWidth;

  if (shapeKind === 'circle') {
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    if (fill !== 'transparent') ctx.fill();
    if (strokeWidth > 0) ctx.stroke();
    return;
  }

  if (shapeKind === 'pill') {
    const r = Math.min(w, h) / 2;
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, r);
    if (fill !== 'transparent') ctx.fill();
    if (strokeWidth > 0) ctx.stroke();
    return;
  }

  if (shapeKind === 'arch') {
    const r = w / 2;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, r);
    ctx.arc(w / 2, r, r, Math.PI, 0, false);
    ctx.lineTo(w, h);
    ctx.closePath();
    if (fill !== 'transparent') ctx.fill();
    if (strokeWidth > 0) ctx.stroke();
    return;
  }

  if (shapeKind === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w, h / 2);
    ctx.lineTo(w / 2, h);
    ctx.lineTo(0, h / 2);
    ctx.closePath();
    if (fill !== 'transparent') ctx.fill();
    if (strokeWidth > 0) ctx.stroke();
    return;
  }

  if (shapeKind === 'star') {
    const cx = w / 2;
    const cy = h / 2;
    const outerR = Math.min(w, h) / 2;
    const innerR = outerR * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (fill !== 'transparent') ctx.fill();
    if (strokeWidth > 0) ctx.stroke();
    return;
  }

  // rect or divider
  if (fill !== 'transparent') ctx.fillRect(0, 0, w, h);
  if (strokeWidth > 0) ctx.strokeRect(0, 0, w, h);
}

function drawSticker(ctx: CanvasRenderingContext2D, el: CanvasStickerElement) {
  const { width: w, height: h, color, stickerKind } = el;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.42;

  ctx.strokeStyle = '#1F1A17';
  ctx.lineWidth = 3;
  ctx.fillStyle = color;

  if (stickerKind === 'floral') {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      ctx.beginPath();
      ctx.ellipse(
        cx + Math.cos(a) * r * 0.45,
        cy + Math.sin(a) * r * 0.45,
        r * 0.42,
        r * 0.25,
        a,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#FBF5E9';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    return;
  }

  if (stickerKind === 'diya') {
    // Flame
    ctx.fillStyle = '#FF6B35';
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.95);
    ctx.quadraticCurveTo(cx + r * 0.4, cy - r * 0.3, cx, cy);
    ctx.quadraticCurveTo(cx - r * 0.4, cy - r * 0.3, cx, cy - r * 0.95);
    ctx.fill();
    ctx.stroke();
    // Bowl
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.9, cy + r * 0.05);
    ctx.lineTo(cx + r * 0.9, cy + r * 0.05);
    ctx.quadraticCurveTo(cx, cy + r * 0.9, cx - r * 0.9, cy + r * 0.05);
    ctx.fill();
    ctx.stroke();
    return;
  }

  if (stickerKind === 'trophy') {
    ctx.fillRect(cx - r * 0.55, cy - r * 0.7, r * 1.1, r * 0.85);
    ctx.strokeRect(cx - r * 0.55, cy - r * 0.7, r * 1.1, r * 0.85);
    ctx.fillRect(cx - r * 0.15, cy + r * 0.15, r * 0.3, r * 0.45);
    ctx.strokeRect(cx - r * 0.15, cy + r * 0.15, r * 0.3, r * 0.45);
    ctx.fillRect(cx - r * 0.5, cy + r * 0.6, r, r * 0.22);
    ctx.strokeRect(cx - r * 0.5, cy + r * 0.6, r, r * 0.22);
    return;
  }

  if (stickerKind === 'crown') {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.85, cy + r * 0.55);
    ctx.lineTo(cx - r * 0.85, cy - r * 0.35);
    ctx.lineTo(cx - r * 0.35, cy + r * 0.1);
    ctx.lineTo(cx, cy - r * 0.65);
    ctx.lineTo(cx + r * 0.35, cy + r * 0.1);
    ctx.lineTo(cx + r * 0.85, cy - r * 0.35);
    ctx.lineTo(cx + r * 0.85, cy + r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    return;
  }

  // sparkle or ribbon
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + r * 0.15, cy - r * 0.15, cx + r, cy);
  ctx.quadraticCurveTo(cx + r * 0.15, cy + r * 0.15, cx, cy + r);
  ctx.quadraticCurveTo(cx - r * 0.15, cy + r * 0.15, cx - r, cy);
  ctx.quadraticCurveTo(cx - r * 0.15, cy - r * 0.15, cx, cy - r);
  ctx.fill();
  ctx.stroke();
}

function drawWrappedText(ctx: CanvasRenderingContext2D, el: CanvasTextElement) {
  ctx.font = `${el.fontStyle} ${el.fontWeight} ${el.fontSize}px ${el.fontFamily}`;
  ctx.fillStyle = el.color;
  ctx.textBaseline = 'top';
  if ('letterSpacing' in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${el.letterSpacing}px`;
  }

  const maxW = Math.max(40, el.width);
  const lineH = el.fontSize * (el.lineHeight || 1.25);
  const paragraphs = (el.text || '').split('\n');
  const lines: string[] = [];

  for (const p of paragraphs) {
    const words = p.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > maxW && current) {
        lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
  }

  ctx.textAlign = el.textAlign;
  const anchorX =
    el.textAlign === 'center' ? el.width / 2 : el.textAlign === 'right' ? el.width : 0;

  let y = 0;
  for (const line of lines) {
    if (y + lineH > el.height + el.fontSize * 0.3) break;
    ctx.fillText(line, anchorX, y, maxW);
    y += lineH;
  }
}

export async function renderDocumentToCanvas(
  doc: CanvasDocumentState
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    await document.fonts.ready;
  }

  const canvas = document.createElement('canvas');
  canvas.width = doc.width;
  canvas.height = doc.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  // 1. Background
  const bg = doc.background;
  if (bg.kind === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, doc.width, doc.height);
    grad.addColorStop(0, bg.color || '#FBF5E9');
    grad.addColorStop(1, bg.gradientEnd || '#F3E9D7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, doc.width, doc.height);
  } else {
    ctx.fillStyle = bg.color || '#F3E9D7';
    ctx.fillRect(0, 0, doc.width, doc.height);
  }

  if (bg.kind === 'pattern') {
    ctx.strokeStyle = 'rgba(31, 26, 23, 0.10)';
    ctx.fillStyle = 'rgba(31, 26, 23, 0.14)';
    ctx.lineWidth = 1;
    if (bg.patternType === 'dots') {
      for (let x = 24; x < doc.width; x += 28) {
        for (let y = 24; y < doc.height; y += 28) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (bg.patternType === 'stripes') {
      for (let i = -doc.height; i < doc.width + doc.height; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + doc.height, doc.height);
        ctx.stroke();
      }
    } else {
      for (let x = 0; x < doc.width; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, doc.height);
        ctx.stroke();
      }
      for (let y = 0; y < doc.height; y += 36) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(doc.width, y);
        ctx.stroke();
      }
    }
  }

  if (bg.kind === 'image' && bg.imageUrl) {
    try {
      const bgImg = await loadImage(bg.imageUrl);
      drawImageCover(ctx, bgImg, doc.width, doc.height);
    } catch {
      // Preserve solid fallback if remote image blocks CORS
    }
  }

  // 2. Elements in layer order
  for (const el of doc.elements) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, el.opacity ?? 1));
    ctx.translate(el.x + el.width / 2, el.y + el.height / 2);
    ctx.rotate(((el.rotation || 0) * Math.PI) / 180);
    ctx.translate(-el.width / 2, -el.height / 2);

    if (el.type === 'shape') {
      drawShape(ctx, el);
    } else if (el.type === 'sticker') {
      drawSticker(ctx, el);
    } else if (el.type === 'text') {
      drawWrappedText(ctx, el);
    } else if (el.type === 'image') {
      try {
        const img = await loadImage(el.src);
        drawImageCover(ctx, img, el.width, el.height);
      } catch {
        ctx.strokeStyle = '#D93A2B';
        ctx.strokeRect(0, 0, el.width, el.height);
      }
    }
    ctx.restore();
  }

  return canvas;
}

/**
 * Build a minimal valid PDF 1.4 binary wrapping a JPEG byte array with exact canvas dimensions.
 */
export function buildPdfFromJpegBytes(
  jpegBytes: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    bytePos += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    bytePos += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  offsets.push(bytePos);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(bytePos);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(bytePos);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  offsets.push(bytePos);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  const contentStream = `q\n${width} 0 0 ${height} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(bytePos);
  pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  const xrefStart = bytePos;
  pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

  const out = new Uint8Array(bytePos);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return out;
}

export async function downloadCanvasExport(
  doc: CanvasDocumentState,
  format: 'png' | 'jpg' | 'pdf',
  baseFilename: string
): Promise<void> {
  const canvas = await renderDocumentToCanvas(doc);
  const safeName = (baseFilename || 'orchestrix-design')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'orchestrix-design';

  if (format === 'png') {
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.png`;
    a.click();
    return;
  }

  if (format === 'jpg') {
    const url = canvas.toDataURL('image/jpeg', 0.94);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.jpg`;
    a.click();
    return;
  }

  const jpgDataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const b64 = jpgDataUrl.split(',')[1] || '';
  const binary = atob(b64);
  const jpgBytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    jpgBytes[i] = binary.charCodeAt(i);
  }
  const pdfBytes = buildPdfFromJpegBytes(jpgBytes, doc.width, doc.height);
  const pdfBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = `${safeName}.pdf`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}
