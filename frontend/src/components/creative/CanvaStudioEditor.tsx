import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Grid,
  Image as ImageIcon,
  LayoutTemplate,
  Lock,
  Palette,
  Redo2,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import api from '../../api/client';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input, Textarea } from '@/components/ui/8bit/input';
import { Select } from '@/components/ui/8bit/select';
import { ErrorState } from '@/components/app/StateNotice';
import { Dialog } from '@/components/ui/8bit/dialog';
import { useToast } from '@/components/app/ToastContext';
import { downloadCanvasExport } from './canvasExporter';
import { downscaleImageDataUrl, formatCreativeImageError } from './imageUtils';
import {
  buildTemplateDocument,
  CANVAS_FORMAT_DIMENSIONS,
  FONT_OPTIONS,
  makeElementId,
} from './editorTypes';
import type {
  CanvasDocumentState,
  CanvasElement,
  CanvasFormat,
  CanvasShapeElement,
  CanvasStickerElement,
  CanvasTextElement,
  ShapeKind,
  StickerKind,
} from './editorTypes';

interface CanvaStudioEditorProps {
  doc: CanvasDocumentState;
  designTitle: string;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  onChangeDoc: (next: CanvasDocumentState) => void;
}

type LeftToolTab = 'templates' | 'text' | 'uploads' | 'backgrounds' | 'elements' | 'ai_images';

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_UPLOAD_BYTES = 1_200_000;

function renderStickerSvg(kind: StickerKind, color: string) {
  if (kind === 'floral') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full">
        {[0, 60, 120, 180, 240, 300].map((deg) => (
          <ellipse
            key={deg}
            cx="50"
            cy="28"
            rx="14"
            ry="20"
            fill={color}
            stroke="#1F1A17"
            strokeWidth="3"
            transform={`rotate(${deg} 50 50)`}
          />
        ))}
        <circle cx="50" cy="50" r="14" fill="#FBF5E9" stroke="#1F1A17" strokeWidth="3" />
      </svg>
    );
  }
  if (kind === 'diya') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full">
        <path
          d="M50 12 Q68 34 50 52 Q32 34 50 12 Z"
          fill="#FF6B35"
          stroke="#1F1A17"
          strokeWidth="3"
        />
        <path
          d="M14 54 L86 54 Q50 92 14 54 Z"
          fill={color}
          stroke="#1F1A17"
          strokeWidth="3"
        />
      </svg>
    );
  }
  if (kind === 'trophy') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full">
        <rect x="24" y="16" width="52" height="42" fill={color} stroke="#1F1A17" strokeWidth="3" />
        <rect x="43" y="58" width="14" height="20" fill={color} stroke="#1F1A17" strokeWidth="3" />
        <rect x="28" y="78" width="44" height="10" fill={color} stroke="#1F1A17" strokeWidth="3" />
      </svg>
    );
  }
  if (kind === 'crown') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full">
        <polygon
          points="14,76 14,32 34,54 50,20 66,54 86,32 86,76"
          fill={color}
          stroke="#1F1A17"
          strokeWidth="3"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full">
      <path
        d="M50 10 Q56 44 90 50 Q56 56 50 90 Q44 56 10 50 Q44 44 50 10 Z"
        fill={color}
        stroke="#1F1A17"
        strokeWidth="3"
      />
    </svg>
  );
}

function renderShapeSvg(el: CanvasShapeElement) {
  const fill = el.fill === 'transparent' ? 'none' : el.fill;
  if (el.shapeKind === 'circle') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
        <ellipse cx="50" cy="50" rx="48" ry="48" fill={fill} stroke={el.stroke} strokeWidth={el.strokeWidth} />
      </svg>
    );
  }
  if (el.shapeKind === 'arch') {
    return (
      <svg viewBox="0 0 100 140" preserveAspectRatio="none" className="w-full h-full">
        <path
          d="M2 138 L2 50 A48 48 0 0 1 98 50 L98 138 Z"
          fill={fill}
          stroke={el.stroke}
          strokeWidth={Math.max(1, el.strokeWidth / 4)}
        />
      </svg>
    );
  }
  if (el.shapeKind === 'diamond') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
        <polygon points="50,2 98,50 50,98 2,50" fill={fill} stroke={el.stroke} strokeWidth={el.strokeWidth} />
      </svg>
    );
  }
  if (el.shapeKind === 'star') {
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-full">
        <polygon
          points="50,4 62,36 96,38 69,59 78,92 50,73 22,92 31,59 4,38 38,36"
          fill={fill}
          stroke={el.stroke}
          strokeWidth={el.strokeWidth}
        />
      </svg>
    );
  }
  return (
    <div
      className="w-full h-full"
      style={{
        backgroundColor: el.fill === 'transparent' ? 'transparent' : el.fill,
        border: el.strokeWidth > 0 ? `${el.strokeWidth}px solid ${el.stroke}` : 'none',
        borderRadius: el.shapeKind === 'pill' ? '9999px' : '0px',
      }}
    />
  );
}

export default function CanvaStudioEditor({
  doc,
  designTitle,
  saveStatus,
  onChangeDoc,
}: CanvaStudioEditorProps) {
  const { showToast } = useToast();
  const [leftTab, setLeftTab] = useState<LeftToolTab>('templates');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(0.56);
  const [showGrid, setShowGrid] = useState(true);
  const [snapGuideX, setSnapGuideX] = useState<number | null>(null);
  const [snapGuideY, setSnapGuideY] = useState<number | null>(null);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<CanvasDocumentState[]>([]);
  const [redoStack, setRedoStack] = useState<CanvasDocumentState[]>([]);

  // Upload & AI image states
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiGeneratedUrl, setAiGeneratedUrl] = useState<string | null>(null);
  const [aiDisclaimer, setAiDisclaimer] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [canvaExportOpen, setCanvaExportOpen] = useState(false);

  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const inlineEditSnapshotRef = useRef<{ id: string; doc: CanvasDocumentState } | null>(null);
  const dragStateRef = useRef<{
    mode: 'move' | 'resize';
    handle?: 'nw' | 'ne' | 'sw' | 'se';
    elId: string;
    startClientX: number;
    startClientY: number;
    origEl: CanvasElement;
    snapshotDoc: CanvasDocumentState;
  } | null>(null);

  const selectedElement = useMemo(
    () => doc.elements.find((e) => e.id === selectedId) || null,
    [doc.elements, selectedId]
  );

  const commitDoc = useCallback(
    (next: CanvasDocumentState, pushHistory = true) => {
      if (pushHistory) {
        setUndoStack((prev) => [...prev.slice(-29), doc]);
        setRedoStack([]);
      }
      onChangeDoc(next);
    },
    [doc, onChangeDoc]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevDoc = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, doc]);
    onChangeDoc(prevDoc);
  }, [doc, onChangeDoc, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const nextDoc = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, doc]);
    onChangeDoc(nextDoc);
  }, [doc, onChangeDoc, redoStack]);

  const updateSelected = useCallback(
    (patch: Partial<CanvasElement>, pushHistory = true) => {
      if (!selectedId) return;
      const current = doc.elements.find((el) => el.id === selectedId);
      if (!current) return;
      if (current.locked && !('locked' in patch)) return;
      const nextEls = doc.elements.map((el) =>
        el.id === selectedId ? ({ ...el, ...patch } as CanvasElement) : el
      );
      commitDoc({ ...doc, elements: nextEls }, pushHistory);
    },
    [commitDoc, doc, selectedId]
  );

  const handleDuplicateSelected = useCallback(() => {
    if (!selectedElement) return;
    const copy: CanvasElement = {
      ...selectedElement,
      id: makeElementId(selectedElement.type.slice(0, 3)),
      x: Math.min(doc.width - selectedElement.width, selectedElement.x + 28),
      y: Math.min(doc.height - selectedElement.height, selectedElement.y + 28),
      locked: false,
    };
    commitDoc({ ...doc, elements: [...doc.elements, copy] });
    setSelectedId(copy.id);
  }, [commitDoc, doc, selectedElement]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedElement || selectedElement.locked) return;
    commitDoc({
      ...doc,
      elements: doc.elements.filter((e) => e.id !== selectedElement.id),
    });
    setSelectedId(null);
    setEditingTextId(null);
  }, [commitDoc, doc, selectedElement]);

  const moveLayer = (direction: 'forward' | 'backward') => {
    if (!selectedId) return;
    const idx = doc.elements.findIndex((e) => e.id === selectedId);
    if (idx < 0) return;
    const targetIdx = direction === 'forward' ? idx + 1 : idx - 1;
    if (targetIdx < 0 || targetIdx >= doc.elements.length) return;
    const next = [...doc.elements];
    const [item] = next.splice(idx, 1);
    next.splice(targetIdx, 0, item);
    commitDoc({ ...doc, elements: next });
  };

  // Keyboard shortcuts (ignored inside text inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((mod && e.shiftKey && e.key.toLowerCase() === 'z') || (mod && e.key.toLowerCase() === 'y')) {
        e.preventDefault();
        handleRedo();
      } else if (mod && e.key.toLowerCase() === 'd' && selectedElement) {
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElement) {
        e.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDeleteSelected, handleDuplicateSelected, handleRedo, handleUndo, selectedElement]);

  const handleFitZoom = useCallback(() => {
    const el = stageViewportRef.current;
    if (!el) {
      setZoom(0.56);
      return;
    }
    const availW = Math.max(260, el.clientWidth - 48);
    const availH = Math.max(320, 620);
    const ratio = Math.min(availW / doc.width, availH / doc.height, 1);
    setZoom(Number(Math.max(0.25, ratio).toFixed(2)));
  }, [doc.height, doc.width]);

  const didAutoFitRef = useRef(false);
  useEffect(() => {
    if (!didAutoFitRef.current && stageViewportRef.current) {
      didAutoFitRef.current = true;
      handleFitZoom();
    }
  }, [handleFitZoom]);

  const handleFormatChange = (fmt: CanvasFormat) => {
    const dim = CANVAS_FORMAT_DIMENSIONS[fmt];
    const clamped = doc.elements.map((el) => ({
      ...el,
      x: Math.max(0, Math.min(dim.width - el.width, el.x)),
      y: Math.max(0, Math.min(dim.height - el.height, el.y)),
    }));
    commitDoc({
      ...doc,
      format: fmt,
      width: dim.width,
      height: dim.height,
      elements: clamped,
    });
    const viewport = stageViewportRef.current;
    if (viewport) {
      const availW = Math.max(260, viewport.clientWidth - 48);
      if (dim.width * zoom > availW) {
        const ratio = Math.min(availW / dim.width, 620 / dim.height, 1);
        setZoom(Number(Math.max(0.25, ratio).toFixed(2)));
      }
    }
  };

  // Pointer drag/resize on stage
  const startPointerAction = (
    e: React.PointerEvent,
    el: CanvasElement,
    mode: 'move' | 'resize',
    handle?: 'nw' | 'ne' | 'sw' | 'se'
  ) => {
    e.stopPropagation();
    setSelectedId(el.id);
    if (el.locked) return;

    dragStateRef.current = {
      mode,
      handle,
      elId: el.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origEl: { ...el },
      snapshotDoc: doc,
    };
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;

      const dx = (e.clientX - drag.startClientX) / zoom;
      const dy = (e.clientY - drag.startClientY) / zoom;
      const orig = drag.origEl;

      let nextX = orig.x;
      let nextY = orig.y;
      let nextW = orig.width;
      let nextH = orig.height;

      if (drag.mode === 'move') {
        nextX = orig.x + dx;
        nextY = orig.y + dy;

        if (showGrid) {
          const centerX = nextX + nextW / 2;
          const centerY = nextY + nextH / 2;
          if (Math.abs(centerX - doc.width / 2) < 14) {
            nextX = doc.width / 2 - nextW / 2;
            setSnapGuideX(doc.width / 2);
          } else {
            setSnapGuideX(null);
          }
          if (Math.abs(centerY - doc.height / 2) < 14) {
            nextY = doc.height / 2 - nextH / 2;
            setSnapGuideY(doc.height / 2);
          } else {
            setSnapGuideY(null);
          }
        }
        nextX = Math.max(0, Math.min(doc.width - nextW, Math.round(nextX)));
        nextY = Math.max(0, Math.min(doc.height - nextH, Math.round(nextY)));
      } else if (drag.mode === 'resize') {
        const minSize = 36;
        if (drag.handle === 'se') {
          nextW = Math.max(minSize, Math.min(doc.width - orig.x, Math.round(orig.width + dx)));
          nextH = Math.max(minSize, Math.min(doc.height - orig.y, Math.round(orig.height + dy)));
        } else if (drag.handle === 'sw') {
          const rawW = Math.max(minSize, Math.round(orig.width - dx));
          nextX = Math.max(0, orig.x + orig.width - rawW);
          nextW = orig.x + orig.width - nextX;
          nextH = Math.max(minSize, Math.min(doc.height - orig.y, Math.round(orig.height + dy)));
        } else if (drag.handle === 'ne') {
          nextW = Math.max(minSize, Math.min(doc.width - orig.x, Math.round(orig.width + dx)));
          const rawH = Math.max(minSize, Math.round(orig.height - dy));
          nextY = Math.max(0, orig.y + orig.height - rawH);
          nextH = orig.y + orig.height - nextY;
        } else if (drag.handle === 'nw') {
          const rawW = Math.max(minSize, Math.round(orig.width - dx));
          nextX = Math.max(0, orig.x + orig.width - rawW);
          nextW = orig.x + orig.width - nextX;
          const rawH = Math.max(minSize, Math.round(orig.height - dy));
          nextY = Math.max(0, orig.y + orig.height - rawH);
          nextH = orig.y + orig.height - nextY;
        }
      }

      onChangeDoc({
        ...doc,
        elements: doc.elements.map((el) =>
          el.id === drag.elId ? { ...el, x: nextX, y: nextY, width: nextW, height: nextH } : el
        ),
      });
    };

    const onPointerUp = () => {
      if (dragStateRef.current) {
        setUndoStack((prev) => [...prev.slice(-29), dragStateRef.current!.snapshotDoc]);
        setRedoStack([]);
        dragStateRef.current = null;
      }
      setSnapGuideX(null);
      setSnapGuideY(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [doc, onChangeDoc, showGrid, zoom]);

  const addTextElement = (preset: 'heading' | 'subheading' | 'body' | 'devanagari') => {
    const newEl: CanvasTextElement = {
      id: makeElementId('txt'),
      type: 'text',
      x: Math.round(doc.width / 2 - 220),
      y: Math.round(doc.height / 2 - 45),
      width: 440,
      height: preset === 'heading' ? 90 : 70,
      rotation: 0,
      opacity: 1,
      locked: false,
      text:
        preset === 'heading'
          ? 'Main Headline'
          : preset === 'subheading'
            ? 'Subtitle or Venue Detail'
            : preset === 'devanagari'
              ? 'शुभ विवाह · स्नेह निमंत्रण'
              : 'Tap to edit invitation details',
      fontFamily:
        preset === 'devanagari'
          ? '"Noto Sans Devanagari", sans-serif'
          : '"Space Grotesk", sans-serif',
      fontSize: preset === 'heading' ? 42 : preset === 'subheading' ? 28 : 22,
      fontWeight: preset === 'heading' || preset === 'devanagari' ? '700' : '400',
      fontStyle: 'normal',
      color: '#1F1A17',
      textAlign: 'center',
      letterSpacing: 0,
      lineHeight: 1.3,
    };
    commitDoc({ ...doc, elements: [...doc.elements, newEl] });
    setSelectedId(newEl.id);
  };

  const addShapeElement = (shapeKind: ShapeKind) => {
    const newEl: CanvasShapeElement = {
      id: makeElementId('shp'),
      type: 'shape',
      shapeKind,
      x: Math.round(doc.width / 2 - 90),
      y: Math.round(doc.height / 2 - (shapeKind === 'divider' ? 6 : 60)),
      width: shapeKind === 'divider' ? 280 : 180,
      height: shapeKind === 'divider' ? 10 : 120,
      rotation: 0,
      opacity: 1,
      locked: false,
      fill: '#FF6B35',
      stroke: '#1F1A17',
      strokeWidth: 3,
    };
    commitDoc({ ...doc, elements: [...doc.elements, newEl] });
    setSelectedId(newEl.id);
  };

  const addStickerElement = (stickerKind: StickerKind, label: string) => {
    const newEl: CanvasStickerElement = {
      id: makeElementId('stk'),
      type: 'sticker',
      stickerKind,
      label,
      color: '#B8A1FF',
      x: Math.round(doc.width / 2 - 50),
      y: Math.round(doc.height / 2 - 50),
      width: 100,
      height: 100,
      rotation: 0,
      opacity: 1,
      locked: false,
    };
    commitDoc({ ...doc, elements: [...doc.elements, newEl] });
    setSelectedId(newEl.id);
  };

  const insertImageOntoCanvas = (src: string, name: string) => {
    const newEl: CanvasElement = {
      id: makeElementId('img'),
      type: 'image',
      src,
      name,
      x: Math.round(doc.width / 2 - 140),
      y: Math.round(doc.height / 2 - 105),
      width: 280,
      height: 210,
      rotation: 0,
      opacity: 1,
      locked: false,
    };
    commitDoc({ ...doc, elements: [...doc.elements, newEl] });
    setSelectedId(newEl.id);
  };

  const handleUploadImage = (file?: File) => {
    if (!file) return;
    setUploadError(null);
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setUploadError('Only PNG, JPEG, or WEBP files are supported.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('File exceeds 1.2 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const asset = { id: makeElementId('up'), name: file.name, dataUrl };
      const newEl: CanvasElement = {
        id: makeElementId('img'),
        type: 'image',
        src: dataUrl,
        name: file.name,
        x: Math.round(doc.width / 2 - 140),
        y: Math.round(doc.height / 2 - 105),
        width: 280,
        height: 210,
        rotation: 0,
        opacity: 1,
        locked: false,
      };
      commitDoc({
        ...doc,
        uploads: [asset, ...(doc.uploads || [])],
        elements: [...doc.elements, newEl],
      });
      setSelectedId(newEl.id);
      showToast(`Uploaded "${file.name}".`, 'success');
    };
    reader.onerror = () => setUploadError('Failed to read selected image file.');
    reader.readAsDataURL(file);
  };

  const handleGenerateAiArt = async () => {
    const trimmed = aiPrompt.trim();
    if (!trimmed || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await api.generateCreativeVisual(
        `${trimmed}. No text or lettering; title will be drawn by the app.`,
        'moodboard'
      );
      const downscaled = await downscaleImageDataUrl(res.image_data_url, 1024, 0.85);
      setAiGeneratedUrl(downscaled);
      setAiDisclaimer(res.disclaimer || 'AI-generated visual concept, for inspiration only.');
      showToast('AI artwork generated.', 'success');
    } catch (err: unknown) {
      setAiError(formatCreativeImageError(err));
    } finally {
      setAiLoading(false);
    }
  };

  const handleExport = async (fmt: 'png' | 'jpg' | 'pdf', forCanva = false) => {
    const exportKey = forCanva ? `canva-${fmt}` : fmt;
    setExporting(exportKey);
    try {
      const filename = forCanva ? `${designTitle || 'orchestrix-design'}-canva` : designTitle || 'orchestrix-design';
      await downloadCanvasExport(doc, fmt, filename);
      showToast(`Exported ${fmt.toUpperCase()} cleanly.`, 'success');
      if (forCanva) setCanvaExportOpen(false);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(null);
    }
  };

  const bgCss: React.CSSProperties = useMemo(() => {
    const bg = doc.background;
    if (bg.kind === 'gradient') {
      return {
        backgroundImage: `linear-gradient(135deg, ${bg.color}, ${bg.gradientEnd || '#F3E9D7'})`,
      };
    }
    if (bg.kind === 'image' && bg.imageUrl) {
      return {
        backgroundColor: bg.color,
        backgroundImage: `url(${bg.imageUrl})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }
    if (bg.kind === 'pattern') {
      if (bg.patternType === 'dots') {
        return {
          backgroundColor: bg.color,
          backgroundImage: 'radial-gradient(rgba(31,26,23,0.16) 2px, transparent 2px)',
          backgroundSize: '28px 28px',
        };
      }
      if (bg.patternType === 'stripes') {
        return {
          backgroundColor: bg.color,
          backgroundImage:
            'repeating-linear-gradient(45deg, rgba(31,26,23,0.08), rgba(31,26,23,0.08) 2px, transparent 2px, transparent 24px)',
        };
      }
      return {
        backgroundColor: bg.color,
        backgroundImage:
          'linear-gradient(to right, rgba(31,26,23,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(31,26,23,0.09) 1px, transparent 1px)',
        backgroundSize: '36px 36px',
      };
    }
    return { backgroundColor: bg.color };
  }, [doc.background]);

  return (
    <div className="space-y-4">
      {/* Top Editor Toolbar */}
      <Card className="p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Canvas format"
            value={doc.format}
            onChange={(e) => handleFormatChange(e.target.value as CanvasFormat)}
            className="w-48 py-1 text-xs"
          >
            <option value="portrait">{CANVAS_FORMAT_DIMENSIONS.portrait.label}</option>
            <option value="landscape">{CANVAS_FORMAT_DIMENSIONS.landscape.label}</option>
            <option value="square">{CANVAS_FORMAT_DIMENSIONS.square.label}</option>
          </Select>

          <div className="flex items-center border-2 border-[#1F1A17] bg-[#F3E9D7]">
            <button
              type="button"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.1).toFixed(2))))}
              className="p-1.5 hover:bg-[#EADEC9] cursor-pointer"
            >
              <ZoomOut size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Reset zoom to 100%"
              onClick={() => setZoom(1)}
              className="px-2 font-retro-mono text-xs font-bold cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
              className="p-1.5 hover:bg-[#EADEC9] cursor-pointer"
            >
              <ZoomIn size={14} aria-hidden="true" />
            </button>
          </div>

          <Button type="button" size="sm" variant="outline" onClick={handleFitZoom} title="Fit canvas to screen">
            Fit
          </Button>
          <Button
            type="button"
            size="sm"
            variant={showGrid ? 'secondary' : 'outline'}
            onClick={() => setShowGrid((g) => !g)}
            title="Toggle alignment guides & snapping"
          >
            <Grid size={13} aria-hidden="true" />
            Guides
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo (Ctrl/Cmd+Z)"
            aria-label="Undo"
          >
            <Undo2 size={13} aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo (Ctrl/Cmd+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 size={13} aria-hidden="true" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant={
              saveStatus === 'saved'
                ? 'success'
                : saveStatus === 'error'
                  ? 'destructive'
                  : 'secondary'
            }
            font="mono"
          >
            {saveStatus === 'saving'
              ? 'Saving...'
              : saveStatus === 'saved'
                ? 'Saved'
                : saveStatus === 'error'
                  ? 'Save error'
                  : 'Draft'}
          </Badge>

          <Button
            type="button"
            size="sm"
            disabled={exporting !== null}
            onClick={() => handleExport('png')}
          >
            <Download size={13} aria-hidden="true" />
            {exporting === 'png' ? '...' : 'PNG'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={exporting !== null}
            onClick={() => handleExport('jpg')}
          >
            {exporting === 'jpg' ? '...' : 'JPG'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={exporting !== null}
            onClick={() => handleExport('pdf')}
          >
            {exporting === 'pdf' ? '...' : 'PDF'}
          </Button>
          <Button type="button" size="sm" variant="secondary" disabled={exporting !== null} onClick={() => setCanvaExportOpen(true)}>
            Export for Canva
          </Button>
        </div>
      </Card>

      <Dialog open={canvaExportOpen} onClose={() => setCanvaExportOpen(false)} title="Export for Canva" description="Download your current design, then upload it to Canva from Projects → Uploads.">
        <div className="space-y-4">
          <p className="font-retro-body text-sm text-[#1F1A17]">Choose PNG for a crisp graphic or PDF for a print-oriented file. Orchestrix exports are flattened; Canva may offer conversion tools, but separate editable layers are not guaranteed after import.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={exporting !== null} onClick={() => void handleExport('png', true)}>
              {exporting === 'canva-png' ? 'Preparing…' : 'Download PNG'}
            </Button>
            <Button type="button" size="sm" disabled={exporting !== null} onClick={() => void handleExport('pdf', true)}>
              {exporting === 'canva-pdf' ? 'Preparing…' : 'Download PDF'}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Main 3-Pane Studio Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT SIDEBAR: Tools & Assets */}
        <Card className="lg:col-span-3 p-3 space-y-3">
          <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Editor tools">
            {(
              [
                { id: 'templates', label: 'Templates', icon: LayoutTemplate },
                { id: 'text', label: 'Text', icon: Type },
                { id: 'uploads', label: 'Uploads', icon: Upload },
                { id: 'backgrounds', label: 'BG', icon: Palette },
                { id: 'elements', label: 'Elements', icon: Shapes },
                { id: 'ai_images', label: 'AI Art', icon: Sparkles },
              ] as { id: LeftToolTab; label: string; icon: typeof Type }[]
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={leftTab === t.id}
                  onClick={() => setLeftTab(t.id)}
                  className={`p-2 border-2 border-[#1F1A17] flex flex-col items-center gap-1 font-retro-mono text-[10px] font-bold cursor-pointer ${
                    leftTab === t.id ? 'bg-[#FF6B35] text-[#1F1A17]' : 'bg-[#F3E9D7] hover:bg-[#EADEC9]'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t-2 border-[#1F1A17] space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
            {leftTab === 'templates' && (
              <div className="space-y-2">
                <span className="font-retro-mono text-[10px] font-bold uppercase text-[#4D433C] block">
                  Apply Layout Template
                </span>
                {[
                  { key: 'wedding', label: 'Wedding Arch (Portrait)' },
                  { key: 'wedding_hi', label: 'मराठी / हिंदी विवाह निमंत्रण' },
                  { key: 'birthday', label: 'Birthday Celebration' },
                  { key: 'hackathon_poster', label: 'Hackathon Poster' },
                  { key: 'college_fest', label: 'College Fest Poster' },
                  { key: 'corporate_landscape', label: 'Corporate Summit (Landscape)' },
                ].map((tpl) => (
                  <button
                    key={tpl.key}
                    type="button"
                    onClick={() => {
                      const next = buildTemplateDocument(tpl.key);
                      next.uploads = doc.uploads;
                      commitDoc(next);
                      setSelectedId(null);
                      showToast(`Applied "${tpl.label}" template.`, 'success');
                    }}
                    className="w-full p-2.5 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#EADEC9] text-left font-retro-body text-xs font-bold cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            )}

            {leftTab === 'text' && (
              <div className="space-y-2">
                <Button type="button" size="sm" className="w-full" onClick={() => addTextElement('heading')}>
                  + Add Heading
                </Button>
                <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => addTextElement('subheading')}>
                  + Add Subheading
                </Button>
                <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => addTextElement('body')}>
                  + Add Body Text
                </Button>
                <Button type="button" size="sm" variant="secondary" className="w-full" onClick={() => addTextElement('devanagari')}>
                  + हिंदी / मराठी Text
                </Button>
              </div>
            )}

            {leftTab === 'uploads' && (
              <div className="space-y-3">
                <label className="block p-3 border-2 border-dashed border-[#1F1A17] bg-[#F3E9D7] text-center cursor-pointer font-retro-mono text-xs">
                  <Upload size={16} className="mx-auto mb-1" aria-hidden="true" />
                  Upload PNG / JPG / WEBP (max 1.2 MB)
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => {
                      handleUploadImage(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
                {uploadError && <ErrorState message={uploadError} />}
                {(doc.uploads || []).length === 0 ? (
                  <p className="font-retro-mono text-[11px] text-[#4D433C]">
                    Uploaded photos appear here for reuse across your design.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {doc.uploads.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => insertImageOntoCanvas(u.dataUrl, u.name)}
                        className="border-2 border-[#1F1A17] bg-[#FBF5E9] p-1 hover:bg-[#EADEC9] cursor-pointer"
                        title={`Insert ${u.name}`}
                      >
                        <img src={u.dataUrl} alt={u.name} className="w-full h-16 object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {leftTab === 'backgrounds' && (
              <div className="space-y-3 text-xs">
                <div>
                  <span className="font-retro-mono text-[10px] font-bold uppercase block mb-1">Solid Colors</span>
                  <div className="flex flex-wrap gap-1.5">
                    {['#F3E9D7', '#FBF5E9', '#FFE8DC', '#ECE6FF', '#E2F2DF', '#1F1A17'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Background ${hex}`}
                        onClick={() => commitDoc({ ...doc, background: { kind: 'solid', color: hex } })}
                        className="w-7 h-7 border-2 border-[#1F1A17] cursor-pointer"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom background color"
                      value={doc.background.color}
                      onChange={(e) =>
                        commitDoc({ ...doc, background: { kind: 'solid', color: e.target.value } })
                      }
                      className="w-8 h-7 border-2 border-[#1F1A17] cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <span className="font-retro-mono text-[10px] font-bold uppercase block mb-1">Gradients</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { c1: '#FBF5E9', c2: '#FFD6C4', label: 'Peach Cream' },
                      { c1: '#F3E9D7', c2: '#DDD2FF', label: 'Lilac Sand' },
                      { c1: '#FBF5E9', c2: '#CBE8C6', label: 'Mint Paper' },
                      { c1: '#FF6B35', c2: '#B8A1FF', label: 'Sunset Pop' },
                    ].map((g) => (
                      <button
                        key={g.label}
                        type="button"
                        onClick={() =>
                          commitDoc({
                            ...doc,
                            background: { kind: 'gradient', color: g.c1, gradientEnd: g.c2 },
                          })
                        }
                        className="p-2 border-2 border-[#1F1A17] font-retro-mono text-[10px] font-bold cursor-pointer"
                        style={{ backgroundImage: `linear-gradient(135deg, ${g.c1}, ${g.c2})` }}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="font-retro-mono text-[10px] font-bold uppercase block mb-1">Patterns</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['grid', 'dots', 'stripes'] as const).map((pt) => (
                      <Button
                        key={pt}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          commitDoc({
                            ...doc,
                            background: { kind: 'pattern', color: doc.background.color || '#F3E9D7', patternType: pt },
                          })
                        }
                      >
                        {pt}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {leftTab === 'elements' && (
              <div className="space-y-3">
                <div>
                  <span className="font-retro-mono text-[10px] font-bold uppercase block mb-1">Shapes</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['rect', 'circle', 'arch', 'pill', 'divider', 'star', 'diamond'] as ShapeKind[]).map(
                      (sk) => (
                        <Button key={sk} type="button" size="sm" variant="outline" onClick={() => addShapeElement(sk)}>
                          {sk}
                        </Button>
                      )
                    )}
                  </div>
                </div>
                <div>
                  <span className="font-retro-mono text-[10px] font-bold uppercase block mb-1">
                    Motifs &amp; Stickers
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { k: 'floral', l: 'Floral' },
                        { k: 'diya', l: 'Diya' },
                        { k: 'sparkle', l: 'Sparkle' },
                        { k: 'trophy', l: 'Trophy' },
                        { k: 'crown', l: 'Crown' },
                      ] as { k: StickerKind; l: string }[]
                    ).map((st) => (
                      <Button
                        key={st.k}
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => addStickerElement(st.k, st.l)}
                      >
                        {st.l}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {leftTab === 'ai_images' && (
              <div className="space-y-2.5">
                <Textarea
                  aria-label="Describe artwork to generate"
                  rows={3}
                  placeholder="e.g., Marigold floral arch border on warm cream paper, editorial wedding motif"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                />
                <Button type="button" size="sm" className="w-full" disabled={aiLoading || !aiPrompt.trim()} onClick={handleGenerateAiArt}>
                  <Sparkles size={13} aria-hidden="true" />
                  {aiLoading ? 'Generating...' : 'Generate AI Image'}
                </Button>
                {aiError && (
                  <div className="space-y-2">
                    <ErrorState message={aiError} onRetry={handleGenerateAiArt} />
                  </div>
                )}
                {aiGeneratedUrl && (
                  <div className="space-y-2">
                    <div className="relative border-2 border-[#1F1A17] overflow-hidden">
                      <img src={aiGeneratedUrl} alt="Generated AI art" className="w-full block" />
                      {designTitle && (
                        <div className="absolute inset-x-0 top-0 bg-[#FBF5E9]/90 border-b-2 border-[#1F1A17] px-2.5 py-1">
                          <p className="font-retro-body text-xs font-bold text-[#1F1A17] truncate">
                            {designTitle}
                          </p>
                        </div>
                      )}
                    </div>
                    <p className="font-retro-body text-xs text-[#4D433C]">
                      {aiDisclaimer || 'AI-generated visual concept, for inspiration only.'}
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <Button type="button" size="sm" onClick={() => insertImageOntoCanvas(aiGeneratedUrl, 'AI Artwork')}>
                        <ImageIcon size={12} aria-hidden="true" /> Insert
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          commitDoc({
                            ...doc,
                            background: { kind: 'image', color: '#F3E9D7', imageUrl: aiGeneratedUrl },
                          })
                        }
                      >
                        Set BG
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </Card>

        {/* CENTER: Interactive Stage */}
        <div
          ref={stageViewportRef}
          className="lg:col-span-6 border-2 border-[#1F1A17] bg-[#EADEC9] p-4 overflow-auto min-h-[540px] max-h-[700px] flex items-start justify-center"
          onPointerDown={() => {
            setSelectedId(null);
            setEditingTextId(null);
          }}
        >
          <div
            style={{
              width: doc.width * zoom,
              height: doc.height * zoom,
              position: 'relative',
              flexShrink: 0,
            }}
          >
            <div
              className="relative border-2 border-[#1F1A17] shadow-[6px_6px_0_0_#1F1A17] overflow-hidden select-none"
              style={{
                width: doc.width,
                height: doc.height,
                transform: `scale(${zoom})`,
                transformOrigin: 'top left',
                ...bgCss,
              }}
            >
              {/* Alignment Snap Guides */}
              {snapGuideX !== null && (
                <div
                  className="absolute top-0 bottom-0 border-l-2 border-dashed border-[#FF6B35] pointer-events-none z-50"
                  style={{ left: snapGuideX }}
                />
              )}
              {snapGuideY !== null && (
                <div
                  className="absolute left-0 right-0 border-t-2 border-dashed border-[#FF6B35] pointer-events-none z-50"
                  style={{ top: snapGuideY }}
                />
              )}

              {doc.elements.map((el) => {
                const isSelected = el.id === selectedId;
                const isEditingThis = el.id === editingTextId && el.type === 'text';

                return (
                  <div
                    key={el.id}
                    onPointerDown={(e) => startPointerAction(e, el, 'move')}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (el.type === 'text' && !el.locked) {
                        inlineEditSnapshotRef.current = { id: el.id, doc };
                        setSelectedId(el.id);
                        setEditingTextId(el.id);
                      }
                    }}
                    style={{
                      position: 'absolute',
                      left: el.x,
                      top: el.y,
                      width: el.width,
                      height: el.height,
                      opacity: el.opacity,
                      transform: `rotate(${el.rotation || 0}deg)`,
                      cursor: el.locked ? 'not-allowed' : 'move',
                      outline: isSelected ? '3px solid #FF6B35' : 'none',
                    }}
                  >
                    {el.type === 'shape' && renderShapeSvg(el)}
                    {el.type === 'sticker' && renderStickerSvg(el.stickerKind, el.color)}
                    {el.type === 'image' && (
                      <img
                        src={el.src}
                        alt={el.name}
                        draggable={false}
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    )}
                    {el.type === 'text' &&
                      (isEditingThis ? (
                        <textarea
                          autoFocus
                          value={el.text}
                          onPointerDown={(e) => e.stopPropagation()}
                          onChange={(e) => updateSelected({ text: e.target.value }, false)}
                          onBlur={() => {
                            const snap = inlineEditSnapshotRef.current;
                            if (snap && snap.id === el.id) {
                              const prevEl = snap.doc.elements.find((item) => item.id === el.id);
                              if (prevEl && prevEl.type === 'text' && prevEl.text !== el.text) {
                                setUndoStack((prev) => [...prev.slice(-29), snap.doc]);
                                setRedoStack([]);
                              }
                              inlineEditSnapshotRef.current = null;
                            }
                            setEditingTextId(null);
                          }}
                          className="w-full h-full bg-white/80 resize-none p-1 outline-none"
                          style={{
                            fontFamily: el.fontFamily,
                            fontSize: el.fontSize,
                            fontWeight: el.fontWeight,
                            fontStyle: el.fontStyle,
                            color: el.color,
                            textAlign: el.textAlign,
                            letterSpacing: `${el.letterSpacing}px`,
                            lineHeight: el.lineHeight,
                          }}
                        />
                      ) : (
                        <div
                          className="w-full h-full overflow-hidden whitespace-pre-wrap break-words"
                          style={{
                            fontFamily: el.fontFamily,
                            fontSize: el.fontSize,
                            fontWeight: el.fontWeight,
                            fontStyle: el.fontStyle,
                            color: el.color,
                            textAlign: el.textAlign,
                            letterSpacing: `${el.letterSpacing}px`,
                            lineHeight: el.lineHeight,
                          }}
                        >
                          {el.text}
                        </div>
                      ))}

                    {/* Selection Resize Handles */}
                    {isSelected && !el.locked && (
                      <>
                        {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                          <div
                            key={h}
                            onPointerDown={(e) => startPointerAction(e, el, 'resize', h)}
                            className="absolute w-4 h-4 bg-[#FBF5E9] border-2 border-[#1F1A17]"
                            style={{
                              top: h.startsWith('n') ? -8 : undefined,
                              bottom: h.startsWith('s') ? -8 : undefined,
                              left: h.endsWith('w') ? -8 : undefined,
                              right: h.endsWith('e') ? -8 : undefined,
                              cursor:
                                h === 'nw' || h === 'se' ? 'nwse-resize' : 'nesw-resize',
                            }}
                          />
                        ))}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: Properties & Layer Controls */}
        <Card className="lg:col-span-3 p-4 space-y-3">
          <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17] pb-2 border-b-2 border-[#1F1A17]">
            Properties
          </h3>

          {!selectedElement ? (
            <p className="font-retro-body text-xs text-[#4D433C]">
              Click any text, shape, sticker, or photo on the canvas to edit typography, colors, rotation, opacity, and layer order. Double-click text to edit directly.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {/* Layer & Quick Actions */}
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => updateSelected({ locked: !selectedElement.locked })}
                  title={selectedElement.locked ? 'Unlock element' : 'Lock element'}
                >
                  {selectedElement.locked ? <Lock size={12} aria-hidden="true" /> : <Unlock size={12} aria-hidden="true" />}
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => moveLayer('forward')} title="Bring forward">
                  <ArrowUp size={12} aria-hidden="true" />
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => moveLayer('backward')} title="Send backward">
                  <ArrowDown size={12} aria-hidden="true" />
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={handleDuplicateSelected} title="Duplicate (Ctrl/Cmd+D)">
                  <Copy size={12} aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={selectedElement.locked}
                  onClick={handleDeleteSelected}
                  title="Delete element"
                >
                  <Trash2 size={12} aria-hidden="true" />
                </Button>
              </div>

              {selectedElement.type === 'text' && (
                <div className="space-y-2.5 pt-2 border-t border-[#1F1A17]/20">
                  <Textarea
                    aria-label="Selected text content"
                    rows={3}
                    value={selectedElement.text}
                    disabled={selectedElement.locked}
                    onChange={(e) => updateSelected({ text: e.target.value })}
                  />
                  <Select
                    aria-label="Font family"
                    value={selectedElement.fontFamily}
                    disabled={selectedElement.locked}
                    onChange={(e) => updateSelected({ fontFamily: e.target.value })}
                  >
                    {FONT_OPTIONS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </Select>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="font-retro-mono text-[10px] uppercase block">Size</span>
                      <Input
                        type="number"
                        min={10}
                        max={120}
                        disabled={selectedElement.locked}
                        value={selectedElement.fontSize}
                        onChange={(e) => updateSelected({ fontSize: Number(e.target.value) || 18 })}
                      />
                    </div>
                    <div>
                      <span className="font-retro-mono text-[10px] uppercase block">Color</span>
                      <input
                        type="color"
                        disabled={selectedElement.locked}
                        value={selectedElement.color}
                        onChange={(e) => updateSelected({ color: e.target.value })}
                        className="w-full h-9 border-2 border-[#1F1A17] cursor-pointer disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={selectedElement.locked}
                      variant={selectedElement.fontWeight === '700' ? 'default' : 'outline'}
                      onClick={() =>
                        updateSelected({ fontWeight: selectedElement.fontWeight === '700' ? '400' : '700' })
                      }
                    >
                      B
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={selectedElement.locked}
                      variant={selectedElement.fontStyle === 'italic' ? 'default' : 'outline'}
                      onClick={() =>
                        updateSelected({ fontStyle: selectedElement.fontStyle === 'italic' ? 'normal' : 'italic' })
                      }
                    >
                      I
                    </Button>
                    {(['left', 'center', 'right'] as const).map((al) => (
                      <Button
                        key={al}
                        type="button"
                        size="sm"
                        disabled={selectedElement.locked}
                        variant={selectedElement.textAlign === al ? 'default' : 'outline'}
                        onClick={() => updateSelected({ textAlign: al })}
                        aria-label={`Align ${al}`}
                      >
                        {al === 'left' ? (
                          <AlignLeft size={12} aria-hidden="true" />
                        ) : al === 'center' ? (
                          <AlignCenter size={12} aria-hidden="true" />
                        ) : (
                          <AlignRight size={12} aria-hidden="true" />
                        )}
                      </Button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="font-retro-mono text-[10px] uppercase block">Letter Spacing</span>
                      <Input
                        type="number"
                        min={-2}
                        max={20}
                        disabled={selectedElement.locked}
                        value={selectedElement.letterSpacing}
                        onChange={(e) => updateSelected({ letterSpacing: Number(e.target.value) || 0 })}
                      />
                    </div>
                    <div>
                      <span className="font-retro-mono text-[10px] uppercase block">Line Height</span>
                      <Input
                        type="number"
                        step={0.1}
                        min={0.9}
                        max={2.5}
                        disabled={selectedElement.locked}
                        value={selectedElement.lineHeight}
                        onChange={(e) => updateSelected({ lineHeight: Number(e.target.value) || 1.2 })}
                      />
                    </div>
                  </div>
                </div>
              )}

              {selectedElement.type === 'shape' && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1F1A17]/20">
                  <div>
                    <span className="font-retro-mono text-[10px] uppercase block">Fill</span>
                    <input
                      type="color"
                      disabled={selectedElement.locked}
                      value={selectedElement.fill === 'transparent' ? '#F3E9D7' : selectedElement.fill}
                      onChange={(e) => updateSelected({ fill: e.target.value })}
                      className="w-full h-9 border-2 border-[#1F1A17] disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <span className="font-retro-mono text-[10px] uppercase block">Border</span>
                    <input
                      type="color"
                      disabled={selectedElement.locked}
                      value={selectedElement.stroke}
                      onChange={(e) => updateSelected({ stroke: e.target.value })}
                      className="w-full h-9 border-2 border-[#1F1A17] disabled:opacity-50"
                    />
                  </div>
                </div>
              )}

              {selectedElement.type === 'sticker' && (
                <div className="pt-2 border-t border-[#1F1A17]/20">
                  <span className="font-retro-mono text-[10px] uppercase block">Motif Color</span>
                  <input
                    type="color"
                    disabled={selectedElement.locked}
                    value={selectedElement.color}
                    onChange={(e) => updateSelected({ color: e.target.value })}
                    className="w-full h-9 border-2 border-[#1F1A17] disabled:opacity-50"
                  />
                </div>
              )}

              {/* Opacity & Rotation */}
              <div className="space-y-2 pt-2 border-t border-[#1F1A17]/20">
                <div>
                  <span className="font-retro-mono text-[10px] uppercase flex justify-between">
                    <span>Opacity</span>
                    <span>{Math.round(selectedElement.opacity * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    disabled={selectedElement.locked}
                    value={Math.round(selectedElement.opacity * 100)}
                    onChange={(e) => updateSelected({ opacity: Number(e.target.value) / 100 })}
                    className="w-full disabled:opacity-50"
                  />
                </div>
                <div>
                  <span className="font-retro-mono text-[10px] uppercase flex justify-between">
                    <span>Rotation</span>
                    <span>{selectedElement.rotation}°</span>
                  </span>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    disabled={selectedElement.locked}
                    value={selectedElement.rotation}
                    onChange={(e) => updateSelected({ rotation: Number(e.target.value) })}
                    className="w-full disabled:opacity-50"
                  />
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
