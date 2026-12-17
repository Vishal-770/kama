import { useEffect, useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type {
  AssistantPreferences,
  AssistantPreferencesUpdate,
} from "./types";

interface FinMemorySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preferences: AssistantPreferences;
  isSaving: boolean;
  onSave: (payload: AssistantPreferencesUpdate) => Promise<unknown>;
  onClear: () => Promise<void>;
}

const LANGUAGE_OPTIONS = [
  { value: "", label: "Default (English)" },
  { value: "English", label: "English" },
  { value: "Hindi", label: "Hindi" },
  { value: "Tamil", label: "Tamil" },
  { value: "Telugu", label: "Telugu" },
  { value: "Kannada", label: "Kannada" },
  { value: "Marathi", label: "Marathi" },
  { value: "Bengali", label: "Bengali" },
];

export function FinMemorySheet({
  open,
  onOpenChange,
  preferences,
  isSaving,
  onSave,
  onClear,
}: FinMemorySheetProps) {
  const [occupation, setOccupation] = useState(preferences.occupation ?? "");
  const [goal, setGoal] = useState(preferences.financial_goal ?? "");
  const [language, setLanguage] = useState(preferences.preferred_language ?? "");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setOccupation(preferences.occupation ?? "");
      setGoal(preferences.financial_goal ?? "");
      setLanguage(preferences.preferred_language ?? "");
      setError(null);
    }
  }, [open, preferences]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await onSave({
        occupation: occupation.trim() || null,
        financial_goal: goal.trim() || null,
        preferred_language: language.trim() || null,
      });
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save preferences."
      );
    }
  }

  async function handleClear() {
    setError(null);
    try {
      await onClear();
      setOccupation("");
      setGoal("");
      setLanguage("");
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not clear preferences."
      );
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[85dvh] max-w-[430px] overflow-y-auto rounded-t-3xl bg-background px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <SheetHeader className="px-0 text-left">
          <SheetTitle>FinMemory Preferences</SheetTitle>
        </SheetHeader>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Kama uses only these saved details to tailor explanations. Fresh
          balances and earnings are always fetched live for each answer.
        </p>

        {error && (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </p>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="finmem-occupation" className="text-xs">
              Occupation / Work
            </Label>
            <Input
              id="finmem-occupation"
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              placeholder="e.g. Delivery driver, Tailor, Freelancer"
              maxLength={120}
              className="h-11 rounded-xl text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="finmem-goal" className="text-xs">
              Financial Goal
            </Label>
            <Input
              id="finmem-goal"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="e.g. Save ₹5,000/month for bike maintenance"
              maxLength={240}
              className="h-11 rounded-xl text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="finmem-language" className="text-xs">
              Preferred Language
            </Label>
            <select
              id="finmem-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2 pt-1">
            <Button
              type="submit"
              disabled={isSaving}
              className="h-11 flex-1 rounded-xl bg-primary text-xs font-semibold text-primary-foreground active:scale-[0.98]"
            >
              {isSaving ? "Saving..." : "Save Preferences"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => void handleClear()}
              className="h-11 gap-1.5 rounded-xl border-destructive/30 px-3 text-xs text-destructive active:scale-[0.98]"
            >
              <Trash2 className="size-4" />
              Clear
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
