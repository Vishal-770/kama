import { Bell } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import raviAvatar from "@/assets/ravi-avatar.jpg";

interface MobileTopBarProps {
  userName: string;
  greeting?: string;
  hasUnreadNotifications?: boolean;
  onAvatarClick?: () => void;
  onNotificationClick?: () => void;
}

/** Sticky compact mobile top app bar with user greeting and notification trigger. */
export function MobileTopBar({
  userName,
  greeting = "Good Morning,",
  hasUnreadNotifications = true,
  onAvatarClick,
  onNotificationClick,
}: MobileTopBarProps) {
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between bg-background/95 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-sm">
      <button
        type="button"
        onClick={onAvatarClick}
        className="flex min-h-11 items-center gap-3 rounded-full pr-2 text-left transition-transform active:scale-[0.98]"
      >
        <Avatar className="size-10 border border-border">
          <AvatarImage src={raviAvatar} alt={userName} className="object-cover" />
          <AvatarFallback className="bg-primary/15 text-sm font-semibold text-primary">
            {userName.slice(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="leading-tight">
          <p className="text-xs text-muted-foreground">{greeting}</p>
          <p className="text-base font-semibold tracking-tight text-foreground">
            {userName} 👋
          </p>
        </div>
      </button>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onNotificationClick}
        aria-label="Notifications"
        className="relative size-11 rounded-full bg-card text-foreground active:scale-[0.96]"
      >
        <Bell className="size-5" />
        {hasUnreadNotifications && (
          <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-destructive ring-2 ring-card" />
        )}
      </Button>
    </header>
  );
}
