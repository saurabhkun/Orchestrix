import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/client';
import type { ConversationEventBrief, LanguagePreference } from '../api/types';
import { sanitizeBriefToolArgs } from './briefToolSanitizer';

export type VoiceStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error';

interface UseGeminiLiveVoiceOptions {
  currentBrief: ConversationEventBrief;
  preferredLanguage: LanguagePreference;
  onBriefUpdate: (updates: Partial<ConversationEventBrief>) => void;
  onTranscriptTurn: (role: 'user' | 'assistant', text: string) => void;
  onReadySuggestion: (summary: string) => void;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToInt16Array(base64: string): Int16Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

export function useGeminiLiveVoice({
  currentBrief,
  preferredLanguage,
  onBriefUpdate,
  onTranscriptTurn,
  onReadySuggestion,
}: UseGeminiLiveVoiceOptions) {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [liveInputDraft, setLiveInputDraft] = useState('');
  const [liveOutputDraft, setLiveOutputDraft] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const captureCtxRef = useRef<AudioContext | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextPlayTimeRef = useRef<number>(0);

  const inputTranscriptRef = useRef('');
  const outputTranscriptRef = useRef('');

  const callbacksRef = useRef({
    onBriefUpdate,
    onTranscriptTurn,
    onReadySuggestion,
  });
  useEffect(() => {
    callbacksRef.current = {
      onBriefUpdate,
      onTranscriptTurn,
      onReadySuggestion,
    };
  }, [onBriefUpdate, onTranscriptTurn, onReadySuggestion]);

  const clearScheduledAudio = useCallback(() => {
    scheduledSourcesRef.current.forEach((src) => {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    });
    scheduledSourcesRef.current = [];
    if (playbackCtxRef.current) {
      nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
  }, []);

  const playPcm24kChunk = useCallback((base64Data: string) => {
    const ctx = playbackCtxRef.current;
    if (!ctx) return;

    const pcm16 = base64ToInt16Array(base64Data);
    if (pcm16.length === 0) return;

    const float32 = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) {
      float32[i] = pcm16[i] / 0x8000;
    }

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.008, nextPlayTimeRef.current);
    source.start(startAt);
    nextPlayTimeRef.current = startAt + buffer.duration;

    scheduledSourcesRef.current.push(source);
    source.onended = () => {
      scheduledSourcesRef.current = scheduledSourcesRef.current.filter((s) => s !== source);
      if (scheduledSourcesRef.current.length === 0) {
        setStatus((prev) => (prev === 'speaking' ? 'listening' : prev));
      }
    };
    setStatus('speaking');
  }, []);

  const stopVoice = useCallback((nextStatus?: VoiceStatus | unknown) => {
    const finalStatus: VoiceStatus = nextStatus === 'error' ? 'error' : 'idle';
    clearScheduledAudio();

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      workletNodeRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (captureCtxRef.current) {
      captureCtxRef.current.close().catch(() => {});
      captureCtxRef.current = null;
    }

    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
    }

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        // Ignore
      }
    }

    if (inputTranscriptRef.current.trim()) {
      callbacksRef.current.onTranscriptTurn('user', inputTranscriptRef.current.trim());
    }
    if (outputTranscriptRef.current.trim()) {
      callbacksRef.current.onTranscriptTurn('assistant', outputTranscriptRef.current.trim());
    }
    inputTranscriptRef.current = '';
    outputTranscriptRef.current = '';
    setLiveInputDraft('');
    setLiveOutputDraft('');
    setStatus(finalStatus);
  }, [clearScheduledAudio]);

  useEffect(() => {
    return () => {
      stopVoice();
    };
  }, [stopVoice]);

  const startVoice = useCallback(async () => {
    if (status === 'connecting' || status === 'listening' || status === 'speaking') {
      return;
    }
    setVoiceError(null);
    setStatus('connecting');

    try {
      const tokenData = await api.getPlannerLiveToken({
        preferred_language: preferredLanguage,
        current_brief: currentBrief,
      });

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = mediaStream;

      const captureCtx = new AudioContext();
      captureCtxRef.current = captureCtx;
      if (captureCtx.state === 'suspended') {
        await captureCtx.resume();
      }

      const playbackCtx = new AudioContext({ sampleRate: 24000 });
      playbackCtxRef.current = playbackCtx;
      if (playbackCtx.state === 'suspended') {
        await playbackCtx.resume();
      }

      await captureCtx.audioWorklet.addModule('/audio/pcm-processor.js');
      const sourceNode = captureCtx.createMediaStreamSource(mediaStream);
      const workletNode = new AudioWorkletNode(captureCtx, 'pcm-capture-processor');
      workletNodeRef.current = workletNode;
      sourceNode.connect(workletNode);

      const wsUrl = `${tokenData.ws_url}?access_token=${encodeURIComponent(tokenData.token)}`;
      const ws = new WebSocket(wsUrl);
      ws.binaryType = 'arraybuffer';
      const decoder = new TextDecoder();
      wsRef.current = ws;
      let setupReady = false;

      workletNode.port.onmessage = (event) => {
        if (!setupReady || ws.readyState !== WebSocket.OPEN) return;
        const b64 = arrayBufferToBase64(event.data as ArrayBuffer);
        ws.send(
          JSON.stringify({
            realtimeInput: {
              mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: b64 }],
            },
          })
        );
      };

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            setup: {
              model: tokenData.model,
            },
          })
        );
      };

      ws.onmessage = (event) => {
        const rawText =
          typeof event.data === 'string'
            ? event.data
            : event.data instanceof ArrayBuffer
              ? decoder.decode(event.data)
              : '';
        if (!rawText) return;
        let msg: Record<string, any>;
        try {
          msg = JSON.parse(rawText);
        } catch {
          return;
        }

        if (msg.setupComplete) {
          setupReady = true;
          setStatus('listening');
          return;
        }

        const toolCall = msg.toolCall;
        if (toolCall && Array.isArray(toolCall.functionCalls)) {
          const responses: Record<string, unknown>[] = [];
          for (const fn of toolCall.functionCalls) {
            if (fn.name === 'update_event_brief' && fn.args) {
              const sanitized = sanitizeBriefToolArgs(fn.args);
              if (Object.keys(sanitized).length > 0) {
                callbacksRef.current.onBriefUpdate(sanitized);
                responses.push({
                  id: fn.id,
                  name: fn.name,
                  response: { result: { ok: true, applied: sanitized } },
                });
              } else {
                responses.push({
                  id: fn.id,
                  name: fn.name,
                  response: { result: { ok: false, error: 'No valid event brief fields provided.' } },
                });
              }
            } else if (fn.name === 'suggest_plan_generation') {
              const summaryText = String(fn.args?.summary || 'Event brief ready for 3-agent planning.');
              callbacksRef.current.onReadySuggestion(summaryText);
              responses.push({
                id: fn.id,
                name: fn.name,
                response: { result: { ok: true } },
              });
            }
          }
          if (responses.length > 0 && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
          }
        }

        const serverContent = msg.serverContent;
        if (!serverContent) return;

        if (serverContent.interrupted) {
          clearScheduledAudio();
          setStatus('listening');
        }

        const inText = serverContent.inputTranscription?.text;
        if (inText) {
          inputTranscriptRef.current += inText;
          setLiveInputDraft(inputTranscriptRef.current);
        }

        const outText = serverContent.outputTranscription?.text;
        if (outText) {
          outputTranscriptRef.current += outText;
          setLiveOutputDraft(outputTranscriptRef.current);
        }

        const parts = serverContent.modelTurn?.parts;
        if (Array.isArray(parts)) {
          for (const part of parts) {
            const inline = part.inlineData;
            if (inline?.data && String(inline.mimeType || '').includes('audio/pcm')) {
              playPcm24kChunk(inline.data);
            }
          }
        }

        if (serverContent.turnComplete) {
          if (inputTranscriptRef.current.trim()) {
            callbacksRef.current.onTranscriptTurn('user', inputTranscriptRef.current.trim());
            inputTranscriptRef.current = '';
            setLiveInputDraft('');
          }
          if (outputTranscriptRef.current.trim()) {
            callbacksRef.current.onTranscriptTurn('assistant', outputTranscriptRef.current.trim());
            outputTranscriptRef.current = '';
            setLiveOutputDraft('');
          }
        }
      };

      ws.onerror = () => {
        setVoiceError('Live voice connection interrupted. You can continue by typing.');
        stopVoice('error');
      };

      ws.onclose = (ev) => {
        if (ev.code !== 1000) {
          setVoiceError(
            ev.reason
              ? `Voice session closed: ${ev.reason}`
              : 'Voice session disconnected unexpectedly. You can continue by typing.'
          );
          stopVoice('error');
          return;
        }
        stopVoice('idle');
      };
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not start live voice session. You can continue by typing.';
      setVoiceError(msg);
      stopVoice('error');
    }
  }, [clearScheduledAudio, currentBrief, playPcm24kChunk, preferredLanguage, status, stopVoice]);

  return {
    status,
    voiceError,
    liveInputDraft,
    liveOutputDraft,
    startVoice,
    stopVoice,
  };
}
