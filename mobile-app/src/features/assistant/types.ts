export type SourceLinkKind = "bank_entry" | "income_tx";

export interface SourceLink {
  id: string;
  kind: SourceLinkKind;
  target_id: number;
  label: string;
  amount: number;
  direction: "credit" | "debit";
  created_at: string;
}

export interface MemorySuggestion {
  field: "occupation" | "financial_goal" | "preferred_language";
  value: string;
  prompt: string;
}

export interface AssistantMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  client_message_id: string | null;
  resolved_intent: string | null;
  period_month: string | null;
  period_start: string | null;
  period_end: string | null;
  coverage_note: string | null;
  used_fallback: boolean;
  clarification_needed: boolean;
  source_links: SourceLink[];
  memory_suggestion: MemorySuggestion | null;
  created_at: string;
}

export interface AssistantChatResponse {
  user_message: AssistantMessage;
  assistant_message: AssistantMessage;
}

export interface AssistantHistoryResponse {
  messages: AssistantMessage[];
}

export interface AssistantPreferences {
  occupation: string | null;
  financial_goal: string | null;
  preferred_language: string | null;
  updated_at: string | null;
}

export interface AssistantPreferencesUpdate {
  occupation?: string | null;
  financial_goal?: string | null;
  preferred_language?: string | null;
}

export type MicPermissionState =
  | "unknown"
  | "prompt"
  | "granted"
  | "denied"
  | "restricted"
  | "unsupported";

export type VoiceProcessingMode = "on_device" | "system_service" | "unavailable";

export interface VoiceCapabilities {
  micPermission: MicPermissionState;
  sttAvailable: boolean;
  onDeviceSttSupported: boolean;
  processingMode: VoiceProcessingMode;
  ttsReady: boolean;
  supportedLocales: string[];
}

export type ListeningPhase =
  | "idle"
  | "requesting_permission"
  | "listening"
  | "processing"
  | "cancelled"
  | "error";

export interface VoiceSttEvent {
  type: "listening" | "partial" | "processing" | "result" | "cancelled" | "error";
  transcript?: string;
  processingMode?: VoiceProcessingMode;
  code?: number;
  message?: string;
}

export interface VoiceTtsEvent {
  type: "started" | "done" | "stopped" | "error";
  utteranceId?: string;
  message?: string;
}
