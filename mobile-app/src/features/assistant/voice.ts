import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  MicPermissionState,
  VoiceCapabilities,
  VoiceProcessingMode,
  VoiceSttEvent,
  VoiceTtsEvent,
} from "./types";

const VOICE_STT_EVENT = "voice://stt-event";
const VOICE_TTS_EVENT = "voice://tts-event";

export async function checkMicPermission(): Promise<MicPermissionState> {
  if (!isTauri()) return "unsupported";
  const res = await invoke<{ status: MicPermissionState }>("check_mic_permission");
  return res.status;
}

export async function requestMicPermission(): Promise<MicPermissionState> {
  if (!isTauri()) return "unsupported";
  const res = await invoke<{ status: MicPermissionState }>("request_mic_permission");
  return res.status;
}

export async function getVoiceCapabilities(): Promise<VoiceCapabilities> {
  if (!isTauri()) {
    return {
      micPermission: "unsupported",
      sttAvailable: false,
      onDeviceSttSupported: false,
      processingMode: "unavailable",
      ttsReady: false,
      supportedLocales: [],
    };
  }
  return invoke<VoiceCapabilities>("get_voice_capabilities");
}

export async function startVoiceListening(locale?: string): Promise<{
  started: boolean;
  processingMode: VoiceProcessingMode;
  sessionId?: number;
}> {
  if (!isTauri()) {
    throw new Error("Voice input is only available on Android devices.");
  }
  return invoke("start_voice_listening", { locale: locale ?? null });
}

export async function stopVoiceListening(): Promise<void> {
  if (!isTauri()) return;
  await invoke("stop_voice_listening");
}

export async function cancelVoiceListening(): Promise<void> {
  if (!isTauri()) return;
  await invoke("cancel_voice_listening");
}

export async function speakReply(params: {
  text: string;
  locale?: string;
  utteranceId?: string;
}): Promise<{
  started: boolean;
  utteranceId?: string;
  activeLocale?: string;
  warning?: string | null;
}> {
  if (!isTauri()) {
    throw new Error("Spoken replies are only available on Android devices.");
  }
  return invoke("speak_reply", {
    text: params.text,
    locale: params.locale ?? null,
    utteranceId: params.utteranceId ?? null,
  });
}

export async function stopSpeaking(): Promise<void> {
  if (!isTauri()) return;
  await invoke("stop_speaking");
}

export async function releaseVoice(): Promise<void> {
  if (!isTauri()) return;
  await invoke("release_voice");
}

export async function subscribeVoiceEvents(handlers: {
  onSttEvent: (event: VoiceSttEvent) => void;
  onTtsEvent: (event: VoiceTtsEvent) => void;
}): Promise<UnlistenFn> {
  if (!isTauri()) {
    return () => {};
  }
  const unlistenStt = await listen<VoiceSttEvent>(VOICE_STT_EVENT, (ev) =>
    handlers.onSttEvent(ev.payload)
  );
  const unlistenTts = await listen<VoiceTtsEvent>(VOICE_TTS_EVENT, (ev) =>
    handlers.onTtsEvent(ev.payload)
  );
  return () => {
    unlistenStt();
    unlistenTts();
  };
}

export function resolveLocaleTag(
  preferredLanguage: string | null | undefined,
  supportedLocales: string[]
): string {
  const map: Record<string, string[]> = {
    english: ["en-IN", "en-US"],
    hindi: ["hi-IN"],
    tamil: ["ta-IN"],
    telugu: ["te-IN"],
    kannada: ["kn-IN"],
    marathi: ["mr-IN"],
    bengali: ["bn-IN"],
  };
  const key = (preferredLanguage ?? "english").trim().toLowerCase();
  const candidates = map[key] ?? (key.includes("-") ? [preferredLanguage!] : ["en-IN", "en-US"]);
  if (supportedLocales.length === 0) return candidates[0];
  const matched = candidates.find((c) => supportedLocales.includes(c));
  return matched ?? (supportedLocales.includes("en-IN") ? "en-IN" : supportedLocales[0]);
}
