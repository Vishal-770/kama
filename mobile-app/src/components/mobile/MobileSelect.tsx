import { useEffect, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";

export interface MobileSelectOption {
  value: string;
  label: string;
}

export interface MobileSelectProps {
  id?: string;
  name?: string;
  ariaLabel?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: MobileSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/** Mobile-native Drawer-based picker that also supports FormData via name. */
export function MobileSelect({
  id,
  name,
  ariaLabel,
  value,
  defaultValue,
  onValueChange,
  options,
  placeholder = "Select…",
  disabled,
  className,
}: MobileSelectProps) {
  const [open, setOpen] = useState(false);
  const [internal, setInternal] = useState(value ?? defaultValue ?? "");
  useEffect(() => {
    if (value !== undefined) setInternal(value);
  }, [value]);

  const current = value !== undefined ? value : internal;
  const currentLabel = options.find((o) => o.value === current)?.label;

  function choose(nextValue: string) {
    if (value === undefined) setInternal(nextValue);
    onValueChange?.(nextValue);
    setOpen(false);
  }

  return (
    <>
      {name && <input type="hidden" name={name} value={current} />}
      <Button
        id={id}
        type="button"
        variant="outline"
        role="combobox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={cn(
          "h-11 w-full justify-between rounded-xl border-input bg-background px-3 font-normal text-foreground active:scale-[0.99]",
          !currentLabel && "text-muted-foreground",
          className,
        )}
      >
        <span className="truncate text-sm">{currentLabel ?? placeholder}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </Button>

      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>{ariaLabel || placeholder}</DrawerTitle>
          </DrawerHeader>
          <div className="max-h-80 space-y-1.5 overflow-y-auto px-4 pb-2">
            {options.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No options available.
              </p>
            ) : (
              options.map((opt) => {
                const selected = opt.value === current;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => choose(opt.value)}
                    className={cn(
                      "flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors active:scale-[0.99]",
                      selected
                        ? "bg-primary/10 font-semibold text-primary"
                        : "bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    <span className="truncate">{opt.label}</span>
                    {selected && <Check className="size-4 shrink-0 text-primary" />}
                  </button>
                );
              })
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
