import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Image as ImageIcon,
  Layers,
  Palette,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import api from '../api/client';
import type {
  CreativeBudgetTier,
  CreativeContentPayload,
  CreativeDesignItem,
  CreativeDesignType,
} from '../api/types';
import { useApp } from '../context/AppContext';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input, Textarea } from '@/components/ui/8bit/input';
import { Select } from '@/components/ui/8bit/select';
import { PageHeader } from '@/components/app/PageHeader';
import { ErrorBoundary } from '@/components/app/ErrorBoundary';
import { EmptyState, ErrorState, LoadingState } from '@/components/app/StateNotice';
import { useToast } from '@/components/app/ToastContext';
import CanvaStudioEditor from '@/components/creative/CanvaStudioEditor';
import { buildTemplateDocument, CANVAS_FORMAT_DIMENSIONS, type CanvasDocumentState, type CanvasFormat } from '@/components/creative/editorTypes';
import {
  downscaleImageDataUrl,
  formatCreativeImageError,
  isPayloadOverAutosaveLimit,
  normalizeCreativeContent,
} from '@/components/creative/imageUtils';
import { APP_CONTAINER_CLASS } from '../data/landingContent';
import type { CanvasElement } from '@/components/creative/editorTypes';

type StudioTab = 'theme' | 'decor' | 'moodboard' | 'invitation' | 'poster' | 'saved';
type GeneratedOption = {
  id: string;
  direction: string;
  format: CanvasFormat;
  response: import('../api/types').CreativeGenerateResponse;
  imageDataUrl?: string;
  imageDisclaimer?: string;
  imageError?: string;
};

const CREATIVE_DIRECTIONS = ['Elegant and modern', 'Traditional and luxurious', 'Minimal and aesthetic'];

const EMPTY_CONTENT: CreativeContentPayload = {
  theme_name: '',
  description: '',
  visual_direction: '',
  typography: { heading: 'Space Grotesk Bold', body: 'Space Grotesk', accent: 'Space Mono' },
  colors: [
    { name: 'Cream Paper', hex: '#F3E9D7', role: 'background' },
    { name: 'Signal Orange', hex: '#FF6B35', role: 'primary' },
    { name: 'Soft Lilac', hex: '#B8A1FF', role: 'secondary' },
    { name: 'Espresso Ink', hex: '#1F1A17', role: 'typography' },
  ],
  decor: {
    stage: '',
    lighting: '',
    flowers: '',
    backdrops: '',
    table_arrangements: '',
  },
  moodboard_references: [],
  budget_alternatives: [],
  cost_assumptions: [],
  headline: 'Orchestrix Event',
  subtitle: 'Save the date and join us',
  date_text: '2027-05-15',
  venue_text: 'Main Courtyard',
  rsvp_text: 'RSVP 7 days prior',
  cta_text: 'Confirm Attendance',
  disclaimer:
    'AI-generated creative concept and cost assumptions are illustrative only — not verified vendor quotations.',
};

export default function CreativeStudio() {
  const { activeEvent, activeEventId, events } = useApp();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<StudioTab>('theme');
  const [selectedEventId, setSelectedEventId] = useState<string>(activeEventId || '');
  const [eventName, setEventName] = useState(activeEvent?.name || '');
  const [eventType, setEventType] = useState<string>(activeEvent?.event_type || 'wedding');
  const [audience, setAudience] = useState(activeEvent ? `${activeEvent.guest_count} guests` : '');
  const [location, setLocation] = useState(activeEvent?.location || '');
  const [eventDate, setEventDate] = useState(activeEvent?.event_date || '');
  const [targetBudget, setTargetBudget] = useState(
    activeEvent?.total_budget ? String(activeEvent.total_budget) : ''
  );
  const [budgetTier, setBudgetTier] = useState<CreativeBudgetTier>('balanced');
  const [eventPreferences, setEventPreferences] = useState(activeEvent?.preferences || '');
  const [preferences, setPreferences] = useState('');

  // Generated / active concept state
  const [editingDesignId, setEditingDesignId] = useState<string | null>(null);
  const [currentDesignType, setCurrentDesignType] = useState<CreativeDesignType>('theme');
  const [designTitle, setDesignTitle] = useState('');
  const [content, setContent] = useState<CreativeContentPayload>(EMPTY_CONTENT);
  const [usedAi, setUsedAi] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [visualDataUrl, setVisualDataUrl] = useState<string | null>(null);
  const [visualDisclaimer, setVisualDisclaimer] = useState<string | null>(null);
  const [generatedOptions, setGeneratedOptions] = useState<GeneratedOption[]>([]);
  const [generationProgress, setGenerationProgress] = useState('');
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const lastGlobalEventIdRef = useRef(activeEventId);
  const generationRunRef = useRef(0);
  const [canvasDoc, setCanvasDoc] = useState<CanvasDocumentState>(() =>
    buildTemplateDocument('wedding', {
      headline: activeEvent?.name || EMPTY_CONTENT.headline,
      dateText: activeEvent?.event_date || EMPTY_CONTENT.date_text,
      venueText: activeEvent?.location || EMPTY_CONTENT.venue_text,
    })
  );
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const autosaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
    };
  }, []);

  const [generating, setGenerating] = useState(false);
  const [generatingVisual, setGeneratingVisual] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Saved designs library
  const [savedDesigns, setSavedDesigns] = useState<CreativeDesignItem[]>([]);
  const [loadingSaved, setLoadingSaved] = useState(false);

  const loadSavedDesigns = useCallback(async () => {
    setLoadingSaved(true);
    try {
      const rows = await api.listCreativeDesigns();
      setSavedDesigns(rows);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to load saved designs.', 'error');
    } finally {
      setLoadingSaved(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadSavedDesigns();
  }, [loadSavedDesigns]);

  const applyEventBrief = useCallback((nextEventId: string, resetStandalone = true, force = false) => {
    if (nextEventId !== selectedEventId) {
      generationRunRef.current += 1;
      setGenerating(false);
      setGenerationProgress('');
      setGeneratedOptions([]);
      setSelectedOptionId(null);
      setVisualDataUrl(null);
    }
    setSelectedEventId(nextEventId);
    const ev = events.find((e) => e.id === nextEventId);
    if (ev) {
      setEventName(ev.name);
      setEventType(ev.event_type);
      setLocation(ev.location);
      setEventDate(ev.event_date);
      setTargetBudget(String(ev.total_budget));
      setAudience(`${ev.guest_count} guests`);
      setEventPreferences(ev.preferences || '');
      setContent((prev) => ({
        ...prev,
        headline: ev.name,
        date_text: ev.event_date,
        venue_text: ev.location,
      }));
      if (!editingDesignId || force) {
        setCanvasDoc(
          buildTemplateDocument(ev.event_type === 'birthday' ? 'birthday' : 'wedding', {
            headline: ev.name,
            dateText: ev.event_date,
            venueText: ev.location,
          })
        );
      }
    } else if (resetStandalone) {
      setEventName('');
      setEventType('other');
      setLocation('');
      setEventDate('');
      setTargetBudget('');
      setAudience('');
      setEventPreferences('');
      setContent((prev) => ({ ...prev, headline: '', date_text: '', venue_text: '' }));
      if (!editingDesignId || force) {
        setCanvasDoc(buildTemplateDocument('wedding', {
          headline: EMPTY_CONTENT.headline,
          dateText: EMPTY_CONTENT.date_text,
          venueText: EMPTY_CONTENT.venue_text,
        }));
      }
    }
  }, [editingDesignId, events, selectedEventId]);

  const handleAttachEventChange = (nextEventId: string) => applyEventBrief(nextEventId);

  useEffect(() => {
    const globalEventChanged = lastGlobalEventIdRef.current !== activeEventId;
    lastGlobalEventIdRef.current = activeEventId;
    if (editingDesignId) return;
    if (globalEventChanged) {
      applyEventBrief(activeEventId || '');
      return;
    }
    if (activeEventId && selectedEventId === activeEventId && !eventName) {
      applyEventBrief(activeEventId, false);
    }
  }, [activeEventId, applyEventBrief, editingDesignId, eventName, events, selectedEventId]);

  const tabToDesignType = (tab: StudioTab): CreativeDesignType => {
    if (tab === 'decor') return 'decor';
    if (tab === 'moodboard') return 'moodboard';
    if (tab === 'invitation') return 'invitation';
    if (tab === 'poster') return 'poster';
    return 'theme';
  };

  const handleGenerate = async (explicitType?: CreativeDesignType) => {
    if (generating) return;
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    setEditingDesignId(null);
    setSaveStatus('idle');
    setGenerating(true);
    setError(null);
    setGeneratedOptions([]);
    setSelectedOptionId(null);
    setVisualDataUrl(null);
    setGenerationProgress('Generating three event-specific creative directions…');
    const generationRunId = ++generationRunRef.current;
    const targetType = explicitType || tabToDesignType(activeTab);
    setCurrentDesignType(targetType);
    const basePayload = {
      design_type: targetType,
      event_id: selectedEventId || undefined,
      event_name: eventName.trim() || undefined,
      event_type: eventType,
      sub_category: eventType,
      audience: audience.trim() || undefined,
      location: location.trim() || undefined,
      event_date: eventDate.trim() || undefined,
      target_budget: targetBudget ? Number(targetBudget) : undefined,
      budget_tier: budgetTier,
      preferences: preferences.trim() || undefined,
    };
    const nextOptions: GeneratedOption[] = [];
    const directions = await Promise.allSettled(
      CREATIVE_DIRECTIONS.map(async (direction, index) => {
        const response = await api.generateCreativeConcept({
          ...basePayload,
          creative_direction: direction,
        });
        const safeContent = normalizeCreativeContent(response?.content, EMPTY_CONTENT);
        return {
          id: `${Date.now()}-${index}`,
          direction,
          format: canvasDoc.format,
          response: { ...response, content: safeContent },
        };
      })
    );
    if (generationRunId !== generationRunRef.current) return;
    directions.forEach((result) => {
      if (result.status === 'fulfilled') nextOptions.push(result.value);
    });
    if (nextOptions.length !== CREATIVE_DIRECTIONS.length) {
      const failed = directions.find((result) => result.status === 'rejected');
      setError(failed?.status === 'rejected' && failed.reason instanceof Error
        ? `Could not generate all three directions: ${failed.reason.message}`
        : 'Could not generate all three design directions. Please retry.');
      setGenerationProgress('');
      setGenerating(false);
      return;
    }

    setGeneratedOptions(nextOptions);
    setSelectedOptionId(null);
    setGenerationProgress('Generating real visual previews…');
    let imageFailures = 0;
    for (let index = 0; index < nextOptions.length; index += 1) {
      const option = nextOptions[index];
      const safeColors = Array.isArray(option.response.content.colors) ? option.response.content.colors : [];
      const palette = safeColors.map((swatch) => swatch.hex).filter(Boolean).join(', ');
      const dims = CANVAS_FORMAT_DIMENSIONS[option.format] || CANVAS_FORMAT_DIMENSIONS.portrait;
      const prompt = [
        `${targetType} artwork for ${option.response.content.headline || eventName || eventType}`,
        `${option.response.content.date_text} at ${option.response.content.venue_text}`,
        `${option.response.audience || 'event guests'}; planned budget INR ${option.response.target_budget ?? (targetBudget || 'not specified')}`,
        `${option.format} layout ${dims.width} by ${dims.height} pixels`,
        `creative direction: ${option.direction}`,
        `event type: ${option.response.event_type}`,
        `palette: ${palette || preferences}`,
        `style preferences: ${preferences}`,
        `visual direction: ${option.response.content.visual_direction}`,
        'No text or lettering; event details will be added as editable text.',
      ].filter(Boolean).join('. ').slice(0, 600);
      setGenerationProgress(`Generating visual ${index + 1} of ${nextOptions.length}…`);
      try {
        const visual = await api.generateCreativeVisual(prompt, targetType);
        if (generationRunId !== generationRunRef.current) return;
        const downscaled = await downscaleImageDataUrl(visual.image_data_url, 1024, 0.85);
        if (generationRunId !== generationRunRef.current) return;
        nextOptions[index] = {
          ...option,
          imageDataUrl: downscaled,
          imageDisclaimer: visual.disclaimer,
        };
      } catch (err: unknown) {
        if (generationRunId !== generationRunRef.current) return;
        imageFailures += 1;
        nextOptions[index] = {
          ...option,
          imageError: formatCreativeImageError(err),
        };
      }
      setGeneratedOptions([...nextOptions]);
    }

    setDesignTitle(nextOptions[0].response.title);
    setContent(nextOptions[0].response.content);
    setUsedAi(nextOptions[0].response.used_ai);
    setFallbackReason(nextOptions[0].response.fallback_reason || null);
    setGenerationProgress('');
    setGenerating(false);
    if (imageFailures === nextOptions.length) {
      setError('Concepts were generated, but Gemini did not return any visual previews. Check image generation configuration and retry.');
    } else {
      showToast(`Generated ${nextOptions.length} creative directions${imageFailures ? `; ${imageFailures} visual preview(s) unavailable` : ' with visual previews'}.`, imageFailures ? 'error' : 'success');
    }
  };

  const handleSelectOption = (option: GeneratedOption) => {
    if (!option.imageDataUrl) return;
    try {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      setEditingDesignId(null);
      setSaveStatus('idle');
      setCurrentDesignType(option.response.design_type);
      setError(null);
      setSelectedOptionId(option.id);
      const safeContent = normalizeCreativeContent(option.response.content, EMPTY_CONTENT);
      setDesignTitle(option.response.title || safeContent.theme_name || 'Creative Concept');
      setContent({
        ...safeContent,
        creative_direction: option.direction,
        creative_preferences: preferences,
        creative_format: option.format,
      });
      setUsedAi(option.response.used_ai || !!option.imageDataUrl);
      setFallbackReason(option.response.fallback_reason || null);
      // Store artwork once inside canvasDoc rather than duplicating the data URL in visualDataUrl
      setVisualDataUrl(null);
      setVisualDisclaimer(option.imageDisclaimer || 'AI-generated visual concept, for inspiration only.');

      const templateKey = option.response.design_type === 'poster'
        ? eventType === 'college_fest' ? 'college_fest' : 'hackathon_poster'
        : eventType === 'birthday' ? 'birthday' : 'wedding';
      const userConceptTitle = (designTitle || eventName || safeContent.headline || 'Creative Concept').trim();
      const sourceTemplate = buildTemplateDocument(templateKey, {
        headline: userConceptTitle,
        subtitle: safeContent.subtitle,
        dateText: safeContent.date_text,
        venueText: safeContent.venue_text,
        rsvpText: safeContent.rsvp_text,
      });
      const safeFormat: CanvasFormat = CANVAS_FORMAT_DIMENSIONS[option.format] ? option.format : 'portrait';
      const dimensions = CANVAS_FORMAT_DIMENSIONS[safeFormat];
      const scaleX = dimensions.width / sourceTemplate.width;
      const scaleY = dimensions.height / sourceTemplate.height;
      const template: CanvasDocumentState = {
        ...sourceTemplate,
        format: safeFormat,
        width: dimensions.width,
        height: dimensions.height,
        elements: sourceTemplate.elements.map((element) => ({
          ...element,
          x: Math.round(element.x * scaleX),
          y: Math.round(element.y * scaleY),
          width: Math.round(element.width * scaleX),
          height: Math.round(element.height * scaleY),
          ...(element.type === 'text' ? { fontSize: Math.max(12, Math.round(element.fontSize * Math.min(scaleX, scaleY))) } : {}),
        })),
      };
      const colors = safeContent.colors;
      const backgroundColor = colors.find((swatch) => swatch.role === 'background')?.hex || colors[0]?.hex || '#F3E9D7';
      const typographyColor = colors.find((swatch) => swatch.role === 'typography')?.hex || '#1F1A17';
      const primaryColor = colors.find((swatch) => swatch.role === 'primary')?.hex || colors[1]?.hex || '#FF6B35';
      let shapeIndex = 0;
      const headingSuggestion = (safeContent.typography?.heading || '').toLowerCase();
      const bodySuggestion = (safeContent.typography?.body || '').toLowerCase();
      const mapFont = (suggestion: string) => suggestion.includes('serif')
        ? 'Georgia, serif'
        : suggestion.includes('mono')
          ? '"Space Mono", monospace'
          : suggestion.includes('deva')
            ? '"Noto Sans Devanagari", sans-serif'
            : '"Space Grotesk", sans-serif';
      const headingFont = mapFont(headingSuggestion);
      const bodyFont = mapFont(bodySuggestion);
      const styledElements: CanvasElement[] = template.elements.map((element) => {
        if (element.type === 'text') {
          return { ...element, color: typographyColor, fontFamily: element.fontSize >= 40 ? headingFont : bodyFont };
        }
        if (element.type === 'shape') {
          const color = shapeIndex++ % 2 === 0 ? primaryColor : (colors[2]?.hex || primaryColor);
          return { ...element, fill: color };
        }
        if (element.type === 'sticker') return { ...element, color: primaryColor };
        return element;
      });
      const artwork: CanvasElement = {
        id: `generated-art-${option.id}`,
        type: 'image',
        src: option.imageDataUrl,
        name: `${option.direction} artwork`,
        x: 0,
        y: 0,
        width: template.width,
        height: template.height,
        rotation: 0,
        opacity: 0.72,
        locked: false,
      };
      setCanvasDoc({
        ...template,
        background: { kind: 'solid', color: backgroundColor },
        elements: [artwork, ...styledElements],
      });
      setActiveTab(option.response.design_type);
    } catch (err: unknown) {
      console.error('[CreativeStudio.handleSelectOption]', err);
      showToast(
        err instanceof Error ? err.message : 'Could not open this design in the editor.',
        'error'
      );
    }
  };

  const handleGenerateVisual = async () => {
    if (generatingVisual) return;
    setGeneratingVisual(true);
    setError(null);
    const conceptTitle = (designTitle || content.theme_name || eventName || eventType).trim();
    const prompt = `${conceptTitle} — ${content.visual_direction || preferences || 'Warm editorial decor'}. No text or lettering; title will be drawn by the app.`;
    try {
      const res = await api.generateCreativeVisual(prompt, tabToDesignType(activeTab));
      const downscaled = await downscaleImageDataUrl(res.image_data_url, 1024, 0.85);
      setVisualDataUrl(downscaled);
      setVisualDisclaimer(res.disclaimer || 'AI-generated visual concept, for inspiration only.');
      showToast('AI visual inspiration generated.', 'success');
    } catch (err: unknown) {
      setError(formatCreativeImageError(err));
    } finally {
      setGeneratingVisual(false);
    }
  };

  const handleSaveDesign = async () => {
    if (saving) return;
    const finalTitle = (designTitle || content.theme_name || eventName || 'Creative Concept').trim();
    if (!finalTitle) {
      setError('Generate or enter a design title before saving.');
      return;
    }

    setSaving(true);
    setSaveStatus('saving');
    setError(null);
    const payloadContent: CreativeContentPayload = {
      ...content,
      canvas: canvasDoc,
    };
    const visualLivesInCanvas = !!visualDataUrl && canvasDoc.elements.some(
      (element) => element.type === 'image' && element.src === visualDataUrl
    );
    try {
      if (editingDesignId) {
        await api.updateCreativeDesign(editingDesignId, {
          event_id: selectedEventId || null,
          title: finalTitle,
          budget_tier: budgetTier,
          target_budget: targetBudget ? Number(targetBudget) : null,
          content: payloadContent,
          image_data_url: visualLivesInCanvas ? null : visualDataUrl,
        });
        setSaveStatus('saved');
        showToast('Saved design updated.', 'success');
      } else {
        const created = await api.saveCreativeDesign({
          event_id: selectedEventId || null,
          design_type: currentDesignType,
          title: finalTitle,
          event_type: eventType,
          budget_tier: budgetTier,
          target_budget: targetBudget ? Number(targetBudget) : null,
          content: payloadContent,
          image_data_url: visualLivesInCanvas ? null : visualDataUrl,
          used_ai: usedAi,
        });
        setEditingDesignId(created.id);
        setSaveStatus('saved');
        showToast('Design saved to your Creative Studio library.', 'success');
      }
      await loadSavedDesigns();
    } catch (err: unknown) {
      setSaveStatus('error');
      setError(err instanceof Error ? err.message : 'Failed to save design.');
    } finally {
      setSaving(false);
    }
  };

  const handleNewDraft = () => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    generationRunRef.current += 1;
    setGenerating(false);
    setGenerationProgress('');
    setGeneratedOptions([]);
    setSelectedOptionId(null);
    setEditingDesignId(null);
    setDesignTitle('');
    setContent(EMPTY_CONTENT);
    setVisualDataUrl(null);
    setUsedAi(false);
    setFallbackReason(null);
    setSaveStatus('idle');
    const nextDesignType = activeTab === 'saved' ? currentDesignType : tabToDesignType(activeTab);
    setCurrentDesignType(nextDesignType);
    if (activeTab === 'saved') setActiveTab(nextDesignType);
    lastGlobalEventIdRef.current = activeEventId;
    applyEventBrief(activeEventId || '', true, true);
  };

  const handleCanvasChange = useCallback(
    (nextDoc: CanvasDocumentState) => {
      setCanvasDoc(nextDoc);
      if (!editingDesignId) return;
      setSaveStatus('saving');
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
      const snapshotTitle = (designTitle || content.theme_name || eventName || 'Creative Concept').trim();
      const snapshotContent: CreativeContentPayload = { ...content, canvas: nextDoc };
      if (isPayloadOverAutosaveLimit(snapshotContent)) {
        setSaveStatus('idle');
        return;
      }
      const visualLivesInCanvas = !!visualDataUrl && nextDoc.elements.some(
        (element) => element.type === 'image' && element.src === visualDataUrl
      );
      autosaveTimerRef.current = window.setTimeout(async () => {
        try {
          await api.updateCreativeDesign(editingDesignId, {
            event_id: selectedEventId || null,
            title: snapshotTitle,
            budget_tier: budgetTier,
            target_budget: targetBudget ? Number(targetBudget) : null,
            content: snapshotContent,
            image_data_url: visualLivesInCanvas ? null : visualDataUrl,
          });
          setSavedDesigns((prev) =>
            prev.map((d) =>
              d.id === editingDesignId ? { ...d, title: snapshotTitle, content: snapshotContent } : d
            )
          );
          setSaveStatus('saved');
        } catch {
          setSaveStatus('error');
        }
      }, 1500);
    },
    [budgetTier, content, designTitle, editingDesignId, eventName, selectedEventId, targetBudget, visualDataUrl]
  );

  const handleLoadDesign = (item: CreativeDesignItem) => {
    generationRunRef.current += 1;
    setGenerating(false);
    setGenerationProgress('');
    setEditingDesignId(item.id);
    setCurrentDesignType(item.design_type as CreativeDesignType);
    setDesignTitle(item.title);
    setSelectedEventId(item.event_id || '');
    setEventType(item.event_type);
    setBudgetTier((item.budget_tier as CreativeBudgetTier) || 'balanced');
    setTargetBudget(item.target_budget ? String(item.target_budget) : '');
    setContent(normalizeCreativeContent(item.content, EMPTY_CONTENT));
    setPreferences(item.content?.creative_preferences || '');
    setGeneratedOptions([]);
    setSelectedOptionId(null);
    const linkedEvent = events.find((ev) => ev.id === item.event_id);
    setEventName(linkedEvent?.name || item.content?.headline || item.title);
    setLocation(linkedEvent?.location || item.content?.venue_text || '');
    setEventDate(linkedEvent?.event_date || item.content?.date_text || '');
    setAudience(linkedEvent ? `${linkedEvent.guest_count} guests` : '');
    setEventPreferences(linkedEvent?.preferences || '');
    const savedCanvasImage = item.content?.canvas?.elements.find((element) => element.type === 'image');
    setVisualDataUrl(item.image_data_url || (savedCanvasImage?.type === 'image' ? savedCanvasImage.src : null));
    setUsedAi(item.used_ai);
    if (item.content?.canvas) {
      setCanvasDoc(item.content.canvas);
    } else {
      setCanvasDoc(
        buildTemplateDocument(item.design_type === 'poster' ? 'hackathon_poster' : 'wedding', {
          headline: item.content?.headline || item.title,
          subtitle: item.content?.subtitle,
          dateText: item.content?.date_text,
          venueText: item.content?.venue_text,
          rsvpText: item.content?.rsvp_text,
        })
      );
    }
    setSaveStatus('saved');
    if (['theme', 'decor', 'invitation', 'moodboard', 'poster'].includes(item.design_type)) {
      setActiveTab(item.design_type as StudioTab);
    } else {
      setActiveTab('theme');
    }
    showToast(`Loaded "${item.title}" into editor.`, 'success');
  };

  const handleDeleteDesign = async (id: string) => {
    try {
      await api.deleteCreativeDesign(id);
      if (editingDesignId === id) setEditingDesignId(null);
      showToast('Design deleted.', 'success');
      await loadSavedDesigns();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not delete design.', 'error');
    }
  };

  const handleReattachDesignEvent = async (designId: string, nextEventId: string) => {
    try {
      await api.updateCreativeDesign(designId, { event_id: nextEventId || null });
      showToast('Design event attachment updated.', 'success');
      await loadSavedDesigns();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not update attachment.', 'error');
    }
  };

  const handleCopyShareSummary = async () => {
    const summary = [
      content.headline || designTitle,
      content.subtitle,
      `Date: ${content.date_text} | Venue: ${content.venue_text}`,
      content.rsvp_text,
      content.visual_direction,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      showToast('Shareable concept summary copied.', 'success');
    } catch {
      showToast('Clipboard copy failed.', 'error');
    }
  };

  const generatedOptionsPanel = (generatedOptions.length > 0 || generationProgress) ? (
    <Card className="p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17]">Generated design directions</h3>
          <p className="font-retro-mono text-xs text-[#4D433C]">Choose a visual to open it with editable event text in the canvas.</p>
        </div>
        {generationProgress && <span role="status" className="font-retro-mono text-xs">{generationProgress}</span>}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {generatedOptions.map((option) => (
          <div key={option.id} className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-2">
            {option.imageDataUrl ? (
              <div className="space-y-1">
                <div className="relative border-2 border-[#1F1A17] overflow-hidden">
                  <img src={option.imageDataUrl} alt={`${option.direction} generated design preview`} className="w-full aspect-[4/5] object-cover block" />
                  {(designTitle || eventName || option.response.content.headline) && (
                    <div className="absolute inset-x-0 top-0 bg-[#FBF5E9]/90 border-b-2 border-[#1F1A17] px-2.5 py-1.5">
                      <p className="font-retro-body text-xs font-bold text-[#1F1A17] truncate">
                        {(designTitle || eventName || option.response.content.headline).trim()}
                      </p>
                    </div>
                  )}
                </div>
                <p className="font-retro-body text-xs text-[#4D433C]">
                  {option.imageDisclaimer || 'AI-generated visual concept, for inspiration only.'}
                </p>
              </div>
            ) : (
              <div className="w-full aspect-[4/5] border-2 border-[#1F1A17] bg-[#EADEC9] flex items-center justify-center p-3 text-center font-retro-mono text-xs">
                {option.imageError ? 'Visual preview unavailable' : 'Preparing real AI preview…'}
              </div>
            )}
            <h4 className="font-pixel text-sm font-bold">{option.direction}</h4>
            <p className="font-retro-body text-xs text-[#4D433C] line-clamp-3">{option.response.content.visual_direction}</p>
            {option.imageError && <p className="font-retro-mono text-[10px] text-[#8B2E24]">{option.imageError}</p>}
            <Button type="button" size="sm" className="w-full" disabled={!option.imageDataUrl} onClick={() => handleSelectOption(option)}>
              {selectedOptionId === option.id ? 'Selected · Open in Editor' : 'Edit this design'}
            </Button>
          </div>
        ))}
      </div>
    </Card>
  ) : null;

  return (
    <div className={`${APP_CONTAINER_CLASS} py-6 space-y-6`}>
      <PageHeader
        title="Creative Studio"
        subtitle="Generate themes, decoration concepts, moodboards, downloadable invitations, and posters grounded in your budget."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(activeTab === 'invitation' || activeTab === 'poster') && (
              <Button type="button" size="sm" variant="secondary" disabled={generating} onClick={() => handleGenerate()}>
                <Sparkles size={13} aria-hidden="true" />
                {generating ? 'Generating…' : 'Generate 3 Options'}
              </Button>
            )}
            {editingDesignId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleNewDraft}
              >
                New Draft
              </Button>
            )}
            <Button type="button" size="sm" disabled={saving} onClick={handleSaveDesign}>
              <Save size={13} aria-hidden="true" />
              {saving ? 'Saving...' : editingDesignId ? 'Update Saved Design' : 'Save Design'}
            </Button>
          </div>
        }
      />

      {/* Studio Navigation Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Creative Studio modes">
        {(
          [
            { id: 'theme', label: 'Theme & Decor' },
            { id: 'decor', label: 'Decoration Studio' },
            { id: 'moodboard', label: 'Moodboard' },
            { id: 'invitation', label: 'Invitation Studio' },
            { id: 'poster', label: 'Poster Studio' },
            { id: 'saved', label: `Saved Designs (${savedDesigns.length})` },
          ] as { id: StudioTab; label: string }[]
        ).map((tab) => (
          <Button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            variant={activeTab === tab.id ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setActiveTab(tab.id);
              if (!editingDesignId && tab.id !== 'saved') setCurrentDesignType(tabToDesignType(tab.id));
            }}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {error && <ErrorState message={error} />}

      {(activeTab === 'invitation' || activeTab === 'poster') && (
        <div className="space-y-5">
          <Card className="p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
              <div className="space-y-1">
                <label htmlFor="cs-editor-event" className="block font-retro-mono text-[11px] font-bold uppercase">Design for event</label>
              <Select id="cs-editor-event" value={selectedEventId} onChange={(e) => applyEventBrief(e.target.value)} disabled={generating || !!editingDesignId}>
                  <option value="">Standalone draft</option>
                  {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.name} ({ev.event_date})</option>)}
                </Select>
              </div>
              <div className="space-y-1">
                <label htmlFor="cs-editor-style" className="block font-retro-mono text-[11px] font-bold uppercase">Creative style and color preferences</label>
                <Input id="cs-editor-style" value={preferences} onChange={(e) => setPreferences(e.target.value)} placeholder="e.g. Elegant modern, lavender and silver" />
              </div>
            </div>
            {selectedEventId && <p className="font-retro-mono text-xs text-[#4D433C]">Using {eventName} · {eventDate} · {location} · INR {targetBudget}</p>}
            {eventPreferences && <p className="font-retro-body text-xs text-[#4D433C]">Event preferences: {eventPreferences}</p>}
            <p className="font-retro-mono text-[10px] text-[#4D433C]">Linked event details stay canonical; style preferences apply only to this creative work.</p>
          </Card>
          {generatedOptionsPanel}
        <ErrorBoundary contextLabel="CreativeStudioEditor" onReset={handleNewDraft}>
          <CanvaStudioEditor
            doc={canvasDoc}
            designTitle={designTitle || content.theme_name || eventName || 'Creative Concept'}
            saveStatus={saveStatus}
            onChangeDoc={handleCanvasChange}
          />
        </ErrorBoundary>
        </div>
      )}

      {(activeTab === 'theme' || activeTab === 'decor' || activeTab === 'moodboard') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Brief & Generator Controls */}
          <Card className="lg:col-span-4 p-5 space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b-2 border-[#1F1A17]">
              <Palette size={17} aria-hidden="true" />
              <h2 className="font-pixel text-[20px] font-bold text-[#1F1A17] leading-none">
                Creative Brief
              </h2>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="cs-event" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Attach to event (optional)
                </label>
                <Select
                  id="cs-event"
                  value={selectedEventId}
                  onChange={(e) => handleAttachEventChange(e.target.value)}
                  disabled={generating || !!editingDesignId}
                >
                  <option value="">Standalone draft</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} ({ev.event_date})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1">
                <label htmlFor="cs-name" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Event / concept name
                </label>
                <Input
                  id="cs-name"
                  placeholder="e.g., Royal Courtyard Sangeet"
                  value={eventName}
                  onChange={(e) => setEventName(e.target.value)}
                  disabled={!!selectedEventId}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="cs-type" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Event type
                  </label>
                  <Select id="cs-type" value={eventType} onChange={(e) => setEventType(e.target.value)} disabled={!!selectedEventId}>
                    <option value="wedding">Wedding</option>
                    <option value="birthday">Birthday</option>
                    <option value="college_fest">College Fest</option>
                    <option value="corporate">Corporate</option>
                    <option value="community">Community</option>
                    <option value="other">Other</option>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="cs-tier" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Budget tier
                  </label>
                  <Select
                    id="cs-tier"
                    value={budgetTier}
                    onChange={(e) => setBudgetTier(e.target.value as CreativeBudgetTier)}
                  >
                    <option value="economy">Economy</option>
                    <option value="balanced">Balanced</option>
                    <option value="premium">Premium</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="cs-budget" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Budget (INR)
                  </label>
                  <Input
                    id="cs-budget"
                    type="number"
                    min={0}
                    placeholder="e.g., 350000"
                    value={targetBudget}
                    onChange={(e) => setTargetBudget(e.target.value)}
                    disabled={!!selectedEventId}
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="cs-audience" className="block font-retro-mono text-[11px] font-bold uppercase">
                    Audience
                  </label>
                  <Input
                    id="cs-audience"
                    placeholder="e.g., 200 students"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    disabled={!!selectedEventId}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="cs-prefs" className="block font-retro-mono text-[11px] font-bold uppercase">
                  Creative style &amp; color preferences
                </label>
                <Textarea
                  id="cs-prefs"
                  rows={2}
                  placeholder="Elegant modern, lavender and silver, warm lighting..."
                  value={preferences}
                  onChange={(e) => setPreferences(e.target.value)}
                />
                {eventPreferences && <p className="font-retro-mono text-[10px] text-[#4D433C]">Event preferences are included automatically: {eventPreferences}</p>}
              </div>

              <Button
                type="button"
                className="w-full"
                disabled={generating}
                onClick={() => handleGenerate()}
              >
                {generating ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Sparkles size={14} aria-hidden="true" />
                    Generate 3 Options
                  </>
                )}
              </Button>
              <p className="font-retro-body text-xs text-[#4D433C]">
                Generate 3 Options uses 3 of the 5 image requests allowed per 15 minutes.
              </p>
            </div>
          </Card>

          {/* RIGHT: Workspace Output + Editors */}
          <div className="lg:col-span-8 space-y-5">
            {generatedOptionsPanel}
            {fallbackReason && (
              <div className="px-3.5 py-2 border-2 border-[#1F1A17] bg-[#EADEC9] font-retro-mono text-xs text-[#4D433C]">
                {fallbackReason}
              </div>
            )}

            {/* Theme, Color Palette & Typography */}
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                <div className="min-w-0 flex-1">
                  <Input
                    aria-label="Design title"
                    placeholder="Concept title"
                    value={designTitle || content.theme_name}
                    onChange={(e) => setDesignTitle(e.target.value)}
                    className="font-pixel text-lg font-bold"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={usedAi ? 'success' : 'secondary'} font="mono">
                    {usedAi ? 'Live Groq AI' : 'Template Concept'}
                  </Badge>
                  <Button type="button" size="sm" variant="outline" onClick={handleCopyShareSummary}>
                    <Copy size={13} aria-hidden="true" />
                    Share Copy
                  </Button>
                </div>
              </div>

              {content.description && (
                <p className="font-retro-body text-sm text-[#1F1A17] leading-relaxed">
                  {content.description}
                </p>
              )}
              {content.visual_direction && (
                <p className="font-retro-mono text-xs text-[#4D433C]">
                  Visual direction: {content.visual_direction}
                </p>
              )}

              {/* Palette & Typography */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <span className="font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17] block">
                    Color palette
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {content.colors.map((sw, idx) => (
                      <div key={idx} className="p-2 border-2 border-[#1F1A17] bg-[#F3E9D7] flex items-center gap-2">
                        <span
                          className="w-6 h-6 border-2 border-[#1F1A17] shrink-0"
                          style={{ backgroundColor: sw.hex }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <span className="font-retro-body text-xs font-bold text-[#1F1A17] block truncate">
                            {sw.name}
                          </span>
                          <span className="font-retro-mono text-[10px] text-[#4D433C] uppercase">
                            {sw.hex}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17] block">
                    Typography pairing
                  </span>
                  <div className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-1 font-retro-mono text-xs">
                    <div>Heading: {content.typography.heading || 'Space Grotesk Bold'}</div>
                    <div>Body: {content.typography.body || 'Space Grotesk Regular'}</div>
                    <div>Accent: {content.typography.accent || 'Space Mono Uppercase'}</div>
                  </div>
                </div>
              </div>
            </Card>

            {/* Decor Breakdown (Theme & Decor Tab) */}
            {(activeTab === 'theme' || activeTab === 'decor') && content.decor && (
              <Card className="p-5 space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b-2 border-[#1F1A17]">
                  <Layers size={16} aria-hidden="true" />
                  <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-none">
                    Decoration Blueprint
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {[
                    { label: 'Stage decoration', val: content.decor.stage },
                    { label: 'Lighting setup', val: content.decor.lighting },
                    { label: 'Flowers & botanicals', val: content.decor.flowers },
                    { label: 'Backdrops & photo spots', val: content.decor.backdrops },
                    { label: 'Table arrangements', val: content.decor.table_arrangements },
                  ].map((d) => (
                    <div key={d.label} className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-1">
                      <span className="font-retro-mono text-[11px] font-bold uppercase text-[#1F1A17] block">
                        {d.label}
                      </span>
                      <p className="font-retro-body text-xs text-[#4D433C]">
                        {d.val || 'Click Generate Concept to populate recommendations.'}
                      </p>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Moodboard + Optional AI Image Preview */}
            {activeTab === 'moodboard' && (
              <Card className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-[#1F1A17]">
                  <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-none">
                    Moodboard &amp; Visual Reference
                  </h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={generatingVisual}
                    onClick={handleGenerateVisual}
                  >
                    <ImageIcon size={13} aria-hidden="true" />
                    {generatingVisual ? 'Generating visual...' : 'Generate AI Visual Concept'}
                  </Button>
                </div>

                {content.moodboard_references.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1 font-retro-body text-sm text-[#1F1A17]">
                    {content.moodboard_references.map((ref, i) => (
                      <li key={i}>{ref}</li>
                    ))}
                  </ul>
                )}

                {visualDataUrl ? (
                  <div className="space-y-2">
                    <div className="relative border-2 border-[#1F1A17] overflow-hidden">
                      <img
                        src={visualDataUrl}
                        alt="Generated event moodboard visual"
                        className="w-full max-h-[380px] object-cover block"
                      />
                      {(designTitle || eventName || content.theme_name) && (
                        <div className="absolute inset-x-0 top-0 bg-[#FBF5E9]/90 border-b-2 border-[#1F1A17] px-3 py-2">
                          <p className="font-retro-body text-sm font-bold text-[#1F1A17] truncate">
                            {(designTitle || eventName || content.theme_name).trim()}
                          </p>
                        </div>
                      )}
                    </div>
                    <p className="font-retro-body text-xs text-[#4D433C]">
                      {visualDisclaimer || 'AI-generated visual concept, for inspiration only.'}
                    </p>
                    <a
                      href={visualDataUrl}
                      download="orchestrix-moodboard.png"
                      className="inline-flex items-center gap-1.5 font-retro-mono text-xs font-bold underline text-[#1F1A17]"
                    >
                      <Download size={12} aria-hidden="true" />
                      Download Visual PNG
                    </a>
                  </div>
                ) : (
                  <p className="font-retro-mono text-xs text-[#4D433C]">
                    Optional: Click &quot;Generate AI Visual Concept&quot; for an AI-rendered moodboard image (rate-limited to conserve API quota).
                  </p>
                )}
              </Card>
            )}

            {/* Budget-Based Alternatives & Cost Assumptions */}
            {(content.budget_alternatives.length > 0 || content.cost_assumptions.length > 0) && (
              <Card className="p-5 space-y-3">
                <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-none">
                  Budget-Based Alternatives &amp; Cost Assumptions
                </h3>
                {content.budget_alternatives.length > 0 && (
                  <div className="space-y-2">
                    {content.budget_alternatives.map((alt, i) => (
                      <div key={i} className="p-3 border-2 border-[#1F1A17] bg-[#F3E9D7] space-y-1 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-retro-mono font-bold text-[#1F1A17]">{alt.area}</span>
                          <Badge variant="success" font="mono">Est. savings: {alt.estimated_saving_pct}</Badge>
                        </div>
                        <p className="font-retro-body text-[#4D433C]">
                          <strong>Standard:</strong> {alt.premium_option}
                        </p>
                        <p className="font-retro-body text-[#1F1A17]">
                          <strong>Affordable swap:</strong> {alt.affordable_alternative}
                        </p>
                        <p className="font-retro-mono text-[11px] text-[#4D433C]">
                          Assumption: {alt.cost_assumption}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
                <p className="font-retro-mono text-[11px] text-[#4D433C] pt-1">
                  {content.disclaimer}
                </p>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: SAVED DESIGNS LIBRARY */}
      {activeTab === 'saved' && (
        <div className="space-y-4">
          {loadingSaved ? (
            <LoadingState message="Loading saved Creative Studio designs..." />
          ) : savedDesigns.length === 0 ? (
            <EmptyState
              title="No saved designs yet"
              description="Generate a theme, moodboard, invitation, or poster and click Save Design to store it here."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedDesigns.map((d) => (
                <Card key={d.id} className="p-4 space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="secondary" font="mono">{d.design_type}</Badge>
                      <Badge variant="outline" font="mono">{d.budget_tier}</Badge>
                    </div>
                    <h3 className="font-pixel text-[18px] font-bold text-[#1F1A17] leading-tight">
                      {d.title}
                    </h3>
                    <p className="font-retro-body text-xs text-[#4D433C] line-clamp-3">
                      {d.content?.description || d.content?.visual_direction || ''}
                    </p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-[#1F1A17]/20">
                    <Select
                      aria-label={`Attach ${d.title} to event`}
                      value={d.event_id || ''}
                      onChange={(e) => handleReattachDesignEvent(d.id, e.target.value)}
                      className="py-1 text-xs"
                    >
                      <option value="">Standalone (unattached)</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.name}
                        </option>
                      ))}
                    </Select>
                    <div className="flex items-center justify-between gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => handleLoadDesign(d)}>
                        Edit / Regenerate
                      </Button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDesign(d.id)}
                        aria-label={`Delete ${d.title}`}
                        className="p-1.5 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#D93A2B] hover:text-white cursor-pointer"
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
