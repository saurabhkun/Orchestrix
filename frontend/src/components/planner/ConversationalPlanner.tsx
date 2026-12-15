import { useCallback, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Send } from 'lucide-react';
import api from '../../api/client';
import type {
  ConversationEventBrief,
  ConversationMessage,
  LanguagePreference,
} from '../../api/types';
import { useGeminiLiveVoice } from '../../hooks/useGeminiLiveVoice';
import { Badge } from '@/components/ui/8bit/badge';
import { Button } from '@/components/ui/8bit/button';
import { Card } from '@/components/ui/8bit/card';
import { Input } from '@/components/ui/8bit/input';
import { Select } from '@/components/ui/8bit/select';
import { ErrorState } from '@/components/app/StateNotice';
import LiveEventBriefCard from './LiveEventBriefCard';

interface ConversationalPlannerProps {
  initialBrief?: ConversationEventBrief;
  generating: boolean;
  compact?: boolean;
  onGenerateFromBrief: (brief: ConversationEventBrief) => void;
  onEditInForm: (brief: ConversationEventBrief) => void;
}

const LANGUAGE_OPTIONS: { value: LanguagePreference; label: string }[] = [
  { value: 'auto', label: 'Auto (EN / HI / MR)' },
  { value: 'en', label: 'English' },
  { value: 'hinglish', label: 'Hinglish' },
  { value: 'hi', label: 'हिंदी (Hindi)' },
  { value: 'mr', label: 'मराठी (Marathi)' },
];

const STARTER_PROMPTS = [
  {
    lang: 'Hinglish',
    text: 'Meri behen ki shaadi Solapur mein 15 May 2027 ko hai, 250 guests aur 5 lakh budget, veg menu.',
  },
  {
    lang: 'English',
    text: 'Planning a corporate tech summit in Bengaluru on 2027-09-18 for 180 guests, ₹6,00,000 budget.',
  },
  {
    lang: 'मराठी',
    text: 'माझ्या वाढदिवसाचा कार्यक्रम पुण्यात 80 पाहुणे आणि 1.5 लाख बजेटमध्ये करायचा आहे.',
  },
];

function getMissingRequired(brief: ConversationEventBrief): string[] {
  const missing: string[] = [];
  if (!brief.event_type) missing.push('event_type');
  if (!brief.location || !brief.location.trim()) missing.push('location');
  if (!brief.event_date) missing.push('event_date');
  if (!brief.guest_count || brief.guest_count < 1) missing.push('guest_count');
  if (!brief.total_budget || brief.total_budget < 1000) missing.push('total_budget');
  if (!brief.name || !brief.name.trim()) missing.push('name');
  return missing;
}

export default function ConversationalPlanner({
  initialBrief,
  generating,
  compact = false,
  onGenerateFromBrief,
  onEditInForm,
}: ConversationalPlannerProps) {
  const [brief, setBrief] = useState<ConversationEventBrief>(initialBrief || {});
  const [preferredLanguage, setPreferredLanguage] = useState<LanguagePreference>('auto');
  const [messages, setMessages] = useState<ConversationMessage[]>([
    {
      role: 'assistant',
      content:
        'Tell me about your event in English, Hindi, Marathi, or Hinglish. Share whatever you know so far and I will ask only what is missing.',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [assumptions, setAssumptions] = useState<string[]>([]);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [voiceReadyPrompt, setVoiceReadyPrompt] = useState<string | null>(null);

  const sendingRef = useRef(false);

  const mergeBrief = useCallback((updates: Partial<ConversationEventBrief>) => {
    setBrief((prev) => {
      const next: ConversationEventBrief = { ...prev };
      (Object.keys(updates) as (keyof ConversationEventBrief)[]).forEach((key) => {
        const val = updates[key];
        if (val !== undefined && val !== null && val !== '') {
          (next as Record<string, unknown>)[key] = val;
        } else if (val === null || val === '') {
          // Allow explicit UI clearing when user edits inside LiveEventBriefCard
          (next as Record<string, unknown>)[key] = val;
        }
      });
      return next;
    });
  }, []);

  const appendTranscript = useCallback((role: 'user' | 'assistant', text: string) => {
    setMessages((prev) => [...prev, { role, content: text }]);
  }, []);

  const voice = useGeminiLiveVoice({
    currentBrief: brief,
    preferredLanguage,
    onBriefUpdate: mergeBrief,
    onTranscriptTurn: appendTranscript,
    onReadySuggestion: (summary) => setVoiceReadyPrompt(summary),
  });

  const missingRequired = useMemo(() => getMissingRequired(brief), [brief]);
  const readyToGenerate = missingRequired.length === 0;

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sendingRef.current || generating) return;

    sendingRef.current = true;
    setSending(true);
    setChatError(null);
    setVoiceReadyPrompt(null);

    const historySnapshot = [...messages];
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setInputText('');

    try {
      const res = await api.conversePlanner({
        message: trimmed,
        history: historySnapshot.slice(-10),
        current_brief: brief,
        preferred_language: preferredLanguage,
      });

      setBrief(res.updated_brief);
      setAssumptions(res.assumptions || []);
      setFallbackNotice(res.used_ai ? null : res.fallback_reason || 'Deterministic extractor active.');
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to process message.';
      setChatError(msg);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(inputText);
  };

  const isVoiceActive =
    voice.status === 'connecting' || voice.status === 'listening' || voice.status === 'speaking';

  return (
    <div className={compact ? 'grid grid-cols-1 gap-5 items-start' : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'}>
      {/* Left: Multilingual Chat + Real-Time Gemini Voice */}
      <div className={compact ? '' : 'lg:col-span-7'}>
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b-2 border-[#1F1A17]">
            <div>
              <h2 className="font-pixel text-[22px] font-bold text-[#1F1A17] leading-none">
                Conversational event planner
              </h2>
              <p className="font-retro-body text-xs text-[#4D433C] mt-1">
                Speak via Gemini Live or type naturally in English, Hindi, Marathi, or Hinglish.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="w-44">
                <Select
                  aria-label="Conversation language"
                  value={preferredLanguage}
                  disabled={sending || generating}
                  onChange={(e) => setPreferredLanguage(e.target.value as LanguagePreference)}
                  className="py-1.5 text-xs"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <Button
                type="button"
                variant={isVoiceActive ? 'destructive' : 'secondary'}
                size="sm"
                disabled={generating || voice.status === 'connecting'}
                onClick={isVoiceActive ? voice.stopVoice : voice.startVoice}
              >
                {isVoiceActive ? (
                  <>
                    <MicOff size={14} aria-hidden="true" />
                    Stop voice
                  </>
                ) : (
                  <>
                    <Mic size={14} aria-hidden="true" />
                    Start live voice
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Live Voice Status Strip */}
          {isVoiceActive && (
            <div
              role="status"
              className="p-3 border-2 border-[#1F1A17] bg-[#B8A1FF]/30 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <Badge variant="default" font="mono">
                  {voice.status === 'connecting'
                    ? 'Connecting voice...'
                    : voice.status === 'speaking'
                      ? 'AI speaking'
                      : 'Listening'}
                </Badge>
                <span className="font-retro-body text-xs text-[#1F1A17]">
                  Speak naturally—you can interrupt anytime while AI is talking.
                </span>
              </div>
            </div>
          )}

          {voice.voiceError && <ErrorState message={voice.voiceError} />}
          {chatError && <ErrorState message={chatError} />}

          {fallbackNotice && (
            <div className="px-3 py-2 border-2 border-[#1F1A17] bg-[#EADEC9] font-retro-mono text-[11px] text-[#4D433C]">
              {fallbackNotice}
            </div>
          )}

          {voiceReadyPrompt && (
            <div className="p-3 border-2 border-[#1F1A17] bg-[#A8D5A2] flex flex-wrap items-center justify-between gap-2">
              <span className="font-retro-body text-xs font-bold text-[#1F1A17]">
                {voiceReadyPrompt}
              </span>
              <Button
                type="button"
                size="sm"
                disabled={!readyToGenerate || generating}
                onClick={() => {
                  if (isVoiceActive) voice.stopVoice();
                  onGenerateFromBrief(brief);
                }}
              >
                Generate 3-agent plan
              </Button>
            </div>
          )}

          {/* Conversation Transcript */}
          <div
            className="space-y-3 max-h-[380px] overflow-y-auto pr-1"
            aria-live="polite"
            aria-label="Conversation history"
          >
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`p-3.5 border-2 border-[#1F1A17] ${
                  msg.role === 'user' ? 'bg-[#F3E9D7] ml-6 sm:ml-12' : 'bg-[#FBF5E9] mr-6 sm:mr-12'
                }`}
              >
                <span className="font-retro-mono text-[10px] font-bold uppercase text-[#4D433C] block mb-1">
                  {msg.role === 'user' ? 'You' : 'Orchestrix Planner'}
                </span>
                <p className="font-retro-body text-sm text-[#1F1A17] leading-relaxed whitespace-pre-wrap">
                  {msg.content}
                </p>
              </div>
            ))}

            {voice.liveInputDraft && (
              <div className="p-3 border-2 border-dashed border-[#1F1A17] bg-[#F3E9D7] ml-6 sm:ml-12">
                <span className="font-retro-mono text-[10px] font-bold uppercase text-[#4D433C] block mb-1">
                  You (speaking...)
                </span>
                <p className="font-retro-body text-sm text-[#4D433C]">{voice.liveInputDraft}</p>
              </div>
            )}

            {voice.liveOutputDraft && (
              <div className="p-3 border-2 border-dashed border-[#1F1A17] bg-[#FBF5E9] mr-6 sm:mr-12">
                <span className="font-retro-mono text-[10px] font-bold uppercase text-[#4D433C] block mb-1">
                  Orchestrix (speaking...)
                </span>
                <p className="font-retro-body text-sm text-[#4D433C]">{voice.liveOutputDraft}</p>
              </div>
            )}
          </div>

          {/* Starter prompts (shown before user sends first message) */}
          {messages.length <= 1 && (
            <div className="space-y-2 pt-1">
              <span className="font-retro-mono text-[11px] font-bold uppercase text-[#4D433C] block">
                Try describing an event in one message
              </span>
              <div className="grid grid-cols-1 gap-2">
                {STARTER_PROMPTS.map((sample) => (
                  <button
                    key={sample.lang}
                    type="button"
                    disabled={sending || generating}
                    onClick={() => sendMessage(sample.text)}
                    className="p-2.5 border-2 border-[#1F1A17] bg-[#F3E9D7] hover:bg-[#EADEC9] text-left cursor-pointer transition-colors"
                  >
                    <span className="font-retro-mono text-[10px] font-bold uppercase text-[#4D433C] block">
                      {sample.lang}
                    </span>
                    <span className="font-retro-body text-xs text-[#1F1A17]">{sample.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Text Input Composer */}
          <form onSubmit={handleSubmit} className="pt-3 border-t-2 border-[#1F1A17] flex gap-2">
            <Input
              id="conversational-input"
              type="text"
              aria-label="Describe your event or answer the follow-up question"
              placeholder="Type in English, Hindi, Marathi, or Hinglish..."
              value={inputText}
              disabled={sending || generating}
              onChange={(e) => setInputText(e.target.value)}
            />
            <Button type="submit" disabled={sending || generating || !inputText.trim()}>
              <Send size={14} aria-hidden="true" />
              {sending ? 'Sending...' : 'Send'}
            </Button>
          </form>
        </Card>
      </div>

      {/* Right: Editable Live Event Brief */}
      <div className={compact ? '' : 'lg:col-span-5'}>
        <LiveEventBriefCard
          brief={brief}
          assumptions={assumptions}
          missingRequired={missingRequired}
          readyToGenerate={readyToGenerate}
          generating={generating}
          onChangeBrief={mergeBrief}
          onGeneratePlan={() => {
            if (isVoiceActive) voice.stopVoice();
            onGenerateFromBrief(brief);
          }}
          onSwitchToForm={() => {
            if (isVoiceActive) voice.stopVoice();
            onEditInForm(brief);
          }}
        />
      </div>
    </div>
  );
}
