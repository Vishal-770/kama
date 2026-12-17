import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BookmarkCheck,
  Loader2,
  Mic,
  MicOff,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  correctIncomeTransaction,
  fetchIncomeTransactionDetail,
} from "@/features/income-graph/api";
import { TransactionDetailSheet } from "@/features/income-graph/TransactionDetailSheet";
import type {
  CorrectionPayload,
  IncomeTransactionDetail,
} from "@/features/income-graph/types";
import { formatPaise, formatShortDate } from "@/lib/money";
import { FinMemorySheet } from "./FinMemorySheet";
import type { AssistantMessage, SourceLink } from "./types";
import { useAskKama } from "./useAskKama";

interface AskKamaScreenProps {
  onBack: () => void;
  onOpenBankEntry: (entryId: number) => void;
}

const QUICK_QUESTIONS = [
  "Where did my money go this month?",
  "How much did I earn this month?",
  "What was my cash flow this month?",
  "Show my largest transactions",
  "Why are items under review?",
];

export function AskKamaScreen({
  onBack,
  onOpenBankEntry,
}: AskKamaScreenProps) {
  const {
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
    reload,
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
  } = useAskKama();

  const [prefsOpen, setPrefsOpen] = useState(false);
  const [incomeDetailId, setIncomeDetailId] = useState<number | null>(null);
  const [incomeDetail, setIncomeDetail] =
    useState<IncomeTransactionDetail | null>(null);
  const [isIncomeDetailLoading, setIsIncomeDetailLoading] = useState(false);
  const [incomeDetailError, setIncomeDetailError] = useState<string | null>(
    null
  );
  const [isSavingCorrection, setIsSavingCorrection] = useState(false);

  async function handleOpenSource(link: SourceLink) {
    if (link.kind === "bank_entry") {
      onOpenBankEntry(link.target_id);
      return;
    }
    setIncomeDetailId(link.target_id);
    setIncomeDetail(null);
    setIncomeDetailError(null);
    setIsIncomeDetailLoading(true);
    try {
      const detail = await fetchIncomeTransactionDetail(link.target_id);
      setIncomeDetail(detail);
    } catch (err) {
      setIncomeDetailError(
        err instanceof Error
          ? err.message
          : "Unable to load income transaction details."
      );
    } finally {
      setIsIncomeDetailLoading(false);
    }
  }

  async function handleSaveCorrection(
    txId: number,
    payload: CorrectionPayload
  ) {
    setIsSavingCorrection(true);
    try {
      const updated = await correctIncomeTransaction(txId, payload);
      setIncomeDetail(updated);
    } finally {
      setIsSavingCorrection(false);
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage();
  }

  const hasSavedPrefs = Boolean(
    preferences.occupation ||
      preferences.financial_goal ||
      preferences.preferred_language
  );

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-border bg-background/95 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-sm">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onBack}
            aria-label="Back to Home"
            className="size-11 shrink-0 rounded-full active:scale-[0.96]"
          >
            <ArrowLeft className="size-5" />
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold tracking-tight">
              Ask Kama
            </h1>
            <p className="truncate text-[11px] text-muted-foreground">
              Grounded answers · AayVoice
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void toggleMute()}
            aria-label={isMuted ? "Unmute spoken replies" : "Mute spoken replies"}
            className="size-11 rounded-full"
          >
            {isMuted ? (
              <VolumeX className="size-4.5 text-muted-foreground" />
            ) : (
              <Volume2 className="size-4.5 text-primary" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setPrefsOpen(true)}
            aria-label="FinMemory preferences"
            className="relative size-11 rounded-full"
          >
            <Settings2 className="size-4.5" />
            {hasSavedPrefs && (
              <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-primary" />
            )}
          </Button>
          {messages.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => void clearHistory()}
              aria-label="Clear chat history"
              className="size-11 rounded-full text-destructive"
            >
              <Trash2 className="size-4.5" />
            </Button>
          )}
        </div>
      </header>

      {/* Main Message Thread */}
      <main className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        {hasSavedPrefs && (
          <button
            type="button"
            onClick={() => setPrefsOpen(true)}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left text-xs active:scale-[0.99]"
          >
            <span className="flex min-w-0 items-center gap-2 truncate text-muted-foreground">
              <BookmarkCheck className="size-4 shrink-0 text-primary" />
              <span className="truncate">
                {[
                  preferences.occupation,
                  preferences.financial_goal,
                  preferences.preferred_language,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <span className="shrink-0 font-medium text-primary">Edit</span>
          </button>
        )}

        {error && (
          <Alert
            variant="destructive"
            className="rounded-xl border-destructive/30 bg-destructive/10"
          >
            <AlertDescription className="flex items-center justify-between gap-2 text-xs">
              <span>{error}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void reload()}
                className="h-9 rounded-lg text-xs"
              >
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {isLoading && messages.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span>Loading Ask Kama...</span>
          </div>
        ) : messages.length === 0 ? (
          <Card className="border-border bg-card">
            <CardContent className="space-y-4 p-4">
              <div className="flex items-start gap-3">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Sparkles className="size-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold">
                    Ask about your money in plain words
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Every answer is grounded in your Kama ledger and income
                    records, with tappable links back to each transaction.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isSending}
                    onClick={() => void sendMessage(q)}
                    className="min-h-11 rounded-xl border border-border bg-background px-3 py-2 text-left text-xs font-medium text-foreground transition-colors active:scale-[0.98]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                isSpeaking={speakingMessageId === msg.id}
                isMuted={isMuted}
                ttsReady={voiceCaps.ttsReady}
                suggestionDismissed={dismissedSuggestions.has(msg.id)}
                onOpenSource={(link) => void handleOpenSource(link)}
                onPlayReply={() => void playReply(msg)}
                onStopReply={() => void stopPlayback()}
                onAcceptSuggestion={() => {
                  if (msg.memory_suggestion) {
                    void acceptMemorySuggestion(msg.id, msg.memory_suggestion);
                  }
                }}
                onDismissSuggestion={() => dismissMemorySuggestion(msg.id)}
              />
            ))}

            {isSending && (
              <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-3.5 py-2.5 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-primary" />
                <span>Checking your Kama records...</span>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Voice Status & Composer Footer */}
      <footer className="sticky bottom-0 z-20 space-y-2 border-t border-border bg-background/95 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm">
        {/* Privacy / Processing Disclosure for Voice */}
        {voiceCaps.sttAvailable && (
          <p className="px-1 text-[11px] text-muted-foreground">
            {voiceCaps.processingMode === "on_device"
              ? "On-device speech recognition active. Kama backend receives text only."
              : "System speech service may process audio remotely. Type below anytime as fallback."}
          </p>
        )}

        {voiceError && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <span>{voiceError}</span>
            <button
              type="button"
              onClick={() => void cancelMic()}
              aria-label="Dismiss voice error"
              className="p-1"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {voiceNotice && !voiceError && (
          <p className="px-1 text-[11px] text-muted-foreground">
            {voiceNotice}
          </p>
        )}

        {listeningPhase === "listening" && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-primary" />
              <span className="truncate font-medium text-foreground">
                {partialTranscript || "Listening... speak your question"}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                size="sm"
                onClick={() => void stopMic()}
                className="h-9 rounded-lg bg-primary px-2.5 text-xs text-primary-foreground"
              >
                Done
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void cancelMic()}
                className="h-9 rounded-lg px-2 text-xs"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
          <Button
            type="button"
            variant={listeningPhase === "listening" ? "default" : "outline"}
            size="icon"
            onClick={() => void startMic()}
            aria-label={
              listeningPhase === "listening"
                ? "Stop listening"
                : "Push to talk"
            }
            className="size-11 shrink-0 rounded-xl active:scale-[0.96]"
          >
            {listeningPhase === "listening" ? (
              <MicOff className="size-5" />
            ) : (
              <Mic className="size-5" />
            )}
          </Button>

          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Ask about spending, earnings, or cash flow..."
            maxLength={1000}
            className="h-11 flex-1 rounded-xl bg-card text-sm"
          />

          <Button
            type="submit"
            size="icon"
            disabled={!draft.trim() || isSending}
            aria-label="Send question"
            className="size-11 shrink-0 rounded-xl bg-primary text-primary-foreground active:scale-[0.96]"
          >
            <Send className="size-4.5" />
          </Button>
        </form>
      </footer>

      <FinMemorySheet
        open={prefsOpen}
        onOpenChange={setPrefsOpen}
        preferences={preferences}
        isSaving={isSavingPrefs}
        onSave={savePreferences}
        onClear={clearPreferences}
      />

      <TransactionDetailSheet
        open={incomeDetailId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setIncomeDetailId(null);
            setIncomeDetail(null);
            setIncomeDetailError(null);
          }
        }}
        detail={incomeDetail}
        isLoading={isIncomeDetailLoading}
        error={incomeDetailError}
        isSaving={isSavingCorrection}
        onSaveCorrection={handleSaveCorrection}
      />
    </div>
  );
}

function MessageBubble({
  message,
  isSpeaking,
  isMuted,
  ttsReady,
  suggestionDismissed,
  onOpenSource,
  onPlayReply,
  onStopReply,
  onAcceptSuggestion,
  onDismissSuggestion,
}: {
  message: AssistantMessage;
  isSpeaking: boolean;
  isMuted: boolean;
  ttsReady: boolean;
  suggestionDismissed: boolean;
  onOpenSource: (link: SourceLink) => void;
  onPlayReply: () => void;
  onStopReply: () => void;
  onAcceptSuggestion: () => void;
  onDismissSuggestion: () => void;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2.5 text-xs leading-relaxed text-primary-foreground">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <Card className="border-border bg-card">
      <CardContent className="space-y-3 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {message.period_month && (
              <Badge variant="outline" className="text-[10px]">
                {message.period_month} (IST)
              </Badge>
            )}
            {message.used_fallback && (
              <Badge variant="secondary" className="text-[10px]">
                Verified summary
              </Badge>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isMuted && !isSpeaking}
            onClick={isSpeaking ? onStopReply : onPlayReply}
            className="h-9 gap-1 px-2 text-[11px] text-primary"
            aria-label={isSpeaking ? "Stop reading reply" : "Listen to reply"}
          >
            {isSpeaking ? (
              <>
                <Square className="size-3.5" />
                Stop
              </>
            ) : (
              <>
                <Volume2 className="size-3.5" />
                {ttsReady ? "Listen" : "Speak"}
              </>
            )}
          </Button>
        </div>

        <p className="whitespace-pre-line text-xs leading-relaxed text-foreground">
          {message.content}
        </p>

        {message.coverage_note && (
          <p className="rounded-lg bg-muted/70 px-2.5 py-1.5 text-[11px] text-muted-foreground">
            {message.coverage_note}
          </p>
        )}

        {/* Tappable Source Links */}
        {message.source_links.length > 0 && (
          <div className="space-y-1.5 border-t border-border pt-2.5">
            <p className="text-[11px] font-semibold text-muted-foreground">
              Sources behind this answer
            </p>
            <div className="space-y-1.5">
              {message.source_links.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => onOpenSource(link)}
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-left text-xs transition-transform active:scale-[0.98]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {link.label}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {link.kind === "bank_entry"
                        ? "Banking ledger"
                        : "Income record"}{" "}
                      · {formatShortDate(link.created_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`font-semibold tabular-nums ${
                        link.direction === "credit"
                          ? "text-primary"
                          : "text-foreground"
                      }`}
                    >
                      {link.direction === "credit" ? "+" : "-"}
                      {formatPaise(link.amount)}
                    </span>
                    <ArrowUpRight className="size-3.5 text-muted-foreground" />
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Explicit FinMemory Save Suggestion */}
        {message.memory_suggestion && !suggestionDismissed && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs">
            <span className="font-medium text-foreground">
              {message.memory_suggestion.prompt}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                size="sm"
                onClick={onAcceptSuggestion}
                className="h-9 rounded-lg bg-primary px-2.5 text-xs text-primary-foreground"
              >
                Remember
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onDismissSuggestion}
                className="h-9 rounded-lg px-2 text-xs"
              >
                No
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
