import { apiRequest } from "@/lib/api";
import type {
  ActionContext,
  AssistantChatResponse,
  AssistantHistoryResponse,
  AssistantPreferences,
  AssistantPreferencesUpdate,
} from "./types";

export async function sendAssistantMessage(params: {
  message: string;
  clientMessageId?: string;
  actionContext?: ActionContext;
}): Promise<AssistantChatResponse> {
  return apiRequest<AssistantChatResponse>("/assistant/chat", {
    method: "POST",
    body: {
      message: params.message,
      client_message_id: params.clientMessageId ?? null,
      action_context: params.actionContext ?? null,
    },
  });
}

export async function fetchAssistantHistory(
  limit = 30
): Promise<AssistantHistoryResponse> {
  return apiRequest<AssistantHistoryResponse>(`/assistant/chat?limit=${limit}`);
}

export async function clearAssistantHistory(): Promise<void> {
  await apiRequest<void>("/assistant/chat", { method: "DELETE" });
}

export async function fetchAssistantPreferences(): Promise<AssistantPreferences> {
  return apiRequest<AssistantPreferences>("/assistant/preferences");
}

export async function updateAssistantPreferences(
  payload: AssistantPreferencesUpdate
): Promise<AssistantPreferences> {
  return apiRequest<AssistantPreferences>("/assistant/preferences", {
    method: "PUT",
    body: payload,
  });
}

export async function clearAssistantPreferences(): Promise<void> {
  await apiRequest<void>("/assistant/preferences", { method: "DELETE" });
}
