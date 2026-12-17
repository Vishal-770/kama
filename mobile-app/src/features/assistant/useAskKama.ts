import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { newIdempotencyKey } from "@/lib/api";
import {
  clearAssistantHistory,
  clearAssistantPreferences,
  fetchAssistantHistory,
  fetchAssistantPreferences,
  sendAssistantMessage,
  updateAssistantPreferences,
} from "./api";
import type {
  AssistantMessage,
  AssistantPreferences,
  AssistantPreferencesUpdate,
  ListeningPhase,
  MemorySuggestion,
  VoiceCapabilities,
} from "./types";
import {
  cancelVoiceListening,
  getVoiceCapabilities,
  releaseVoice,
  requestMicPermission,
  resolveLocaleTag,
  speakReply,
  startVoiceListening,
  stopSpeaking,
  stopVoiceListening,
  subscribeVoiceEvents,
} from "./voice";

export function useAskKama() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [preferences, setPreferences] = useState<AssistantPreferences>({
    occupation: null,
    financial_goal: null,
    preferred_language: null,
    updated_at: null,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [isSavingPrefs, setIsSavingPrefs] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState("");
  const pendingClientIdRef = useRef<string | null>(null);
  const lastDraftRef = useRef<string>("");

  const [voiceCaps, setVoiceCaps] = useState<VoiceCapabilities>({
    micPermission: "unknown",
    sttAvailable: false,
    onDeviceSttSupported: false,
    processingMode: "unavailable",
    ttsReady: false,
    supportedLocales: [],
  });
  const [listeningPhase, setListeningPhase] = useState<ListeningPhase>("idle");
  const [partialTranscript, setPartialTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<number | null>(
    null
  );
  const [isMuted, setIsMuted] = useState(false);
  const [dismissedSuggestions, setDismissedSuggestions] = useState<Set<number>>(
    () => new Set()
  );

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [hist, prefs, caps] = await Promise.all([
        fetchAssistantHistory(),
        fetchAssistantPreferences(),
        getVoiceCapabilities().catch(() => ({
          micPermission: "unsupported" as const,
          sttAvailable: false,
          onDeviceSttSupported: false,
          processingMode: "unavailable" as const,
          ttsReady: false,
          supportedLocales: [],
        })),
      ]);
      setMessages(hist.messages);
      setPreferences(prefs);
      setVoiceCaps(caps);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load Ask Kama."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Subscribe to native Android STT & TTS events, and release voice on leave or sign-out
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;

    void subscribeVoiceEvents({
      onSttEvent: (ev) => {
        if (disposed) return;
        if (ev.type === "listening") {
          setListeningPhase("listening");
          setVoiceError(null);
        } else if (ev.type === "partial") {
          setPartialTranscript(ev.transcript ?? "");
        } else if (ev.type === "processing") {
          setListeningPhase("processing");
        } else if (ev.type === "result") {
          const text = (ev.transcript ?? "").trim();
          setListeningPhase("idle");
          setPartialTranscript("");
          if (text) {
            setDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
          }
        } else if (ev.type === "cancelled") {
          setListeningPhase("cancelled");
          setPartialTranscript("");
        } else if (ev.type === "error") {
          setListeningPhase("error");
          setPartialTranscript("");
          setVoiceError(
            ev.message || "Voice input failed. Please type your question."
          );
        }
      },
      onTtsEvent: (ev) => {
        if (disposed) return;
        if (ev.type === "done" || ev.type === "stopped") {
          setSpeakingMessageId(null);
        } else if (ev.type === "error") {
          setSpeakingMessageId(null);
          setVoiceNotice(ev.message || "Audio playback interrupted.");
        }
      },
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });

    return () => {
      disposed = true;
      unlisten?.();
      void releaseVoice();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      void releaseVoice();
      setSpeakingMessageId(null);
      setListeningPhase("idle");
    }
  }, [user]);

  const sendMessage = useCallback(
    async (explicitText?: string) => {
      const text = (explicitText ?? draft).trim();
      if (!text || isSending) return;

      const clientId =
        lastDraftRef.current === text && pendingClientIdRef.current
          ? pendingClientIdRef.current
          : newIdempotencyKey();
      lastDraftRef.current = text;
      pendingClientIdRef.current = clientId;

      setIsSending(true);
      setError(null);
      if (!explicitText) setDraft("");

      try {
        const res = await sendAssistantMessage({
          message: text,
          clientMessageId: clientId,
        });
        pendingClientIdRef.current = null;
        lastDraftRef.current = "";
        setMessages((prev) => {
          const ids = new Set(prev.map((m) => m.id));
          const additions = [res.user_message, res.assistant_message].filter(
            (m) => !ids.has(m.id)
          );
          return [...prev, ...additions];
        });
      } catch (err) {
        if (!explicitText) setDraft(text);
        setError(
          err instanceof Error
            ? err.message
            : "Could not send message. Tap Send to retry."
        );
      } finally {
        setIsSending(false);
      }
    },
    [draft, isSending]
  );

  const clearHistory = useCallback(async () => {
    setError(null);
    await stopSpeaking();
    setSpeakingMessageId(null);
    await clearAssistantHistory();
    setMessages([]);
  }, []);

  const savePreferences = useCallback(
    async (payload: AssistantPreferencesUpdate) => {
      setIsSavingPrefs(true);
      setError(null);
      try {
        const updated = await updateAssistantPreferences(payload);
        setPreferences(updated);
        return updated;
      } finally {
        setIsSavingPrefs(false);
      }
    },
    []
  );

  const clearPreferences = useCallback(async () => {
    setIsSavingPrefs(true);
    setError(null);
    try {
      await clearAssistantPreferences();
      setPreferences({
        occupation: null,
        financial_goal: null,
        preferred_language: null,
        updated_at: null,
      });
    } finally {
      setIsSavingPrefs(false);
    }
  }, []);

  const acceptMemorySuggestion = useCallback(
    async (messageId: number, suggestion: MemorySuggestion) => {
      await savePreferences({ [suggestion.field]: suggestion.value });
      setDismissedSuggestions((prev) => new Set(prev).add(messageId));
    },
    [savePreferences]
  );

  const dismissMemorySuggestion = useCallback((messageId: number) => {
    setDismissedSuggestions((prev) => new Set(prev).add(messageId));
  }, []);

  const startMic = useCallback(async () => {
    setVoiceError(null);
    setVoiceNotice(null);
    if (listeningPhase === "listening") {
      await stopVoiceListening();
      return;
    }

    if (voiceCaps.micPermission !== "granted") {
      setListeningPhase("requesting_permission");
      const status = await requestMicPermission();
      const refreshed = await getVoiceCapabilities().catch(() => voiceCaps);
      setVoiceCaps({ ...refreshed, micPermission: status });
      if (status !== "granted") {
        setListeningPhase("error");
        setVoiceError(
          status === "unsupported"
            ? "Voice input requires an Android device. Please type your question."
            : "Microphone permission denied. Type your question or grant mic permission in Android Settings."
        );
        return;
      }
    }

    try {
      const locale = resolveLocaleTag(
        preferences.preferred_language,
        voiceCaps.supportedLocales
      );
      setPartialTranscript("");
      setListeningPhase("listening");
      const res = await startVoiceListening(locale);
      if (res.processingMode === "system_service") {
        setVoiceNotice(
          "System speech service may process audio remotely. You can always type instead."
        );
      }
    } catch (err) {
      setListeningPhase("error");
      setVoiceError(
        err instanceof Error
          ? err.message
          : "Unable to start speech recognition. Please type your question."
      );
    }
  }, [listeningPhase, preferences.preferred_language, voiceCaps]);

  const stopMic = useCallback(async () => {
    await stopVoiceListening();
    setListeningPhase("processing");
  }, []);

  const cancelMic = useCallback(async () => {
    await cancelVoiceListening();
    setPartialTranscript("");
    setListeningPhase("cancelled");
  }, []);

  const playReply = useCallback(
    async (msg: AssistantMessage) => {
      if (isMuted) {
        setVoiceNotice("Audio replies are muted. Unmute to hear replies.");
        return;
      }
      setVoiceNotice(null);
      if (speakingMessageId === msg.id) {
        await stopSpeaking();
        setSpeakingMessageId(null);
        return;
      }
      try {
        const locale = resolveLocaleTag(
          preferences.preferred_language,
          voiceCaps.supportedLocales
        );
        setSpeakingMessageId(msg.id);
        const res = await speakReply({
          text: msg.content,
          locale,
          utteranceId: `msg_${msg.id}`,
        });
        if (res.warning) {
          setVoiceNotice(res.warning);
        }
      } catch (err) {
        setSpeakingMessageId(null);
        setVoiceNotice(
          err instanceof Error ? err.message : "Spoken playback unavailable."
        );
      }
    },
    [
      isMuted,
      preferences.preferred_language,
      speakingMessageId,
      voiceCaps.supportedLocales,
    ]
  );

  const stopPlayback = useCallback(async () => {
    await stopSpeaking();
    setSpeakingMessageId(null);
  }, []);

  const toggleMute = useCallback(async () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (next) {
        void stopSpeaking();
        setSpeakingMessageId(null);
      }
      return next;
    });
  }, []);

  return {
    messages,
    preferences,
    isLoading,
    isSending,
    isSavingPrefs,
    error,
    draft,
    setDraft,
    voiceCaps,
    listeningPhase,
    partialTranscript,
    voiceError,
    voiceNotice,
    speakingMessageId,
    isMuted,
    dismissedSuggestions,
    reload: loadAll,
    sendMessage,
    clearHistory,
    savePreferences,
    clearPreferences,
    acceptMemorySuggestion,
    dismissMemorySuggestion,
    startMic,
    stopMic,
    cancelMic,
    playReply,
    stopPlayback,
    toggleMute,
  };
}
