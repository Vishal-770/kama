import {
  FileBadge2,
  Home,
  LayoutGrid,
  MessageSquareText,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type MobileTabId = "home" | "passport" | "chat" | "more";

interface MobileBottomNavProps {
  activeTab: MobileTabId;
  onTabChange: (tab: MobileTabId) => void;
  onActionPress?: () => void;
}

const LEFT_TABS: { id: MobileTabId; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "passport", label: "Passport", icon: FileBadge2 },
];

const RIGHT_TABS: { id: MobileTabId; label: string; icon: typeof Home }[] = [
  { id: "chat", label: "AI Chat", icon: MessageSquareText },
  { id: "more", label: "More", icon: LayoutGrid },
];

/** Thumb-reachable mobile bottom navigation bar with centered primary action button. */
export function MobileBottomNav({
  activeTab,
  onTabChange,
  onActionPress,
}: MobileBottomNavProps) {
  const renderTab = ({
    id,
    label,
    icon: Icon,
  }: {
    id: MobileTabId;
    label: string;
    icon: typeof Home;
  }) => {
    const isActive = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onTabChange(id)}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "flex min-h-11 min-w-14 flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 transition-all active:scale-[0.95]",
          isActive
            ? "text-primary font-semibold"
            : "text-muted-foreground font-medium"
        )}
      >
        <Icon className="size-5" strokeWidth={isActive ? 2.25 : 1.75} />
        <span className="text-[11px] leading-none">{label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="sticky bottom-0 z-20 border-t border-border bg-background/95 px-3 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
    >
      <div className="flex items-center justify-around">
        {LEFT_TABS.map(renderTab)}

        <button
          type="button"
          onClick={onActionPress}
          aria-label="Add or connect financial record"
          className="-mt-4 flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md ring-4 ring-background transition-transform active:scale-[0.94]"
        >
          <Plus className="size-6" strokeWidth={2.5} />
        </button>

        {RIGHT_TABS.map(renderTab)}
      </div>
    </nav>
  );
}
