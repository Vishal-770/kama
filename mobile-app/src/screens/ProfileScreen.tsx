import { useEffect, useState, type FormEvent } from "react";
import { LogOut, Shield, Smartphone, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/AuthContext";
import {
  apiRequest,
  ApiError,
  getApiBaseUrl,
  setApiBaseUrlOverride,
} from "@/lib/api";
import { formatShortDate } from "@/lib/money";
import type { SessionInfo } from "@/types/api";

interface ProfileScreenProps {
  onOpenSmsReader: () => void;
}

/** Phase 2 Profile management + Auth sessions + Password + Server URL + SMS Reader PoC. */
export function ProfileScreen({ onOpenSmsReader }: ProfileScreenProps) {
  const { user, logout, logoutAll, refreshProfile } = useAuth();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [phoneNumber, setPhoneNumber] = useState(user?.phone_number || "");
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [serverUrl, setServerUrl] = useState(getApiBaseUrl());

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<SessionInfo[]>("/auth/sessions")
      .then(setSessions)
      .catch(() => {});
  }, []);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);

    const payload: Record<string, string> = {};
    if (fullName.trim()) payload.full_name = fullName.trim();
    if (phoneNumber.trim()) payload.phone_number = phoneNumber.trim();
    if (Object.keys(payload).length === 0) {
      setError("Enter a name or E.164 phone number (+91...).");
      return;
    }

    setIsSaving(true);
    try {
      await apiRequest("/users/me", { method: "PATCH", body: payload });
      await refreshProfile();
      setFeedback("Profile updated.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Update failed.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (newPassword.length < 15) {
      setError("New password must be at least 15 characters.");
      return;
    }
    setIsSaving(true);
    try {
      await apiRequest("/auth/password", {
        method: "PUT",
        body: {
          current_password: currentPassword,
          new_password: newPassword,
        },
      });
      setCurrentPassword("");
      setNewPassword("");
      setFeedback("Password updated.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Password update failed."
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRevokeSession(id: string) {
    try {
      await apiRequest(`/auth/sessions/${id}`, { method: "DELETE" });
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not revoke session."
      );
    }
  }

  function handleSaveServerUrl() {
    setApiBaseUrlOverride(serverUrl);
    setFeedback(`API URL set to ${getApiBaseUrl()}`);
  }

  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 backdrop-blur-sm">
        <h1 className="text-lg font-bold tracking-tight">More & Profile</h1>
        <p className="text-xs text-muted-foreground">
          @{user?.username} · {user?.email}
        </p>
      </header>

      <main className="flex-1 space-y-4 px-4 py-4 pb-6">
        {feedback && (
          <div className="rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs font-medium text-primary">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive">
            {error}
          </div>
        )}

        {/* Local Android SMS Reader PoC */}
        <Card className="border-border bg-card">
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-primary/12 text-primary">
                <Smartphone className="size-5" />
              </div>
              <div>
                <p className="text-sm font-semibold">Android SMS Reader</p>
                <p className="text-xs text-muted-foreground">
                  Local TRAI registry PoC
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onOpenSmsReader}
              className="h-9 rounded-xl text-xs font-semibold"
            >
              Open
            </Button>
          </CardContent>
        </Card>

        {/* Edit Profile */}
        <Card className="border-border bg-card">
          <CardContent className="p-4">
            <h2 className="mb-3 text-sm font-semibold">Profile Details</h2>
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="prof-name" className="text-xs">
                  Full Name
                </Label>
                <Input
                  id="prof-name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ravi Kumar"
                  className="h-11 bg-background"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-phone" className="text-xs">
                  Phone Number (E.164)
                </Label>
                <Input
                  id="prof-phone"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+919876543210"
                  className="h-11 bg-background"
                />
              </div>
              <Button
                type="submit"
                disabled={isSaving}
                className="h-11 w-full rounded-xl bg-primary font-semibold text-primary-foreground"
              >
                Save Profile
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Change Password */}
        <Card className="border-border bg-card">
          <CardContent className="p-4">
            <h2 className="mb-3 text-sm font-semibold">Change Password</h2>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <Input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                className="h-11 bg-background"
              />
              <Input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 15 chars)"
                className="h-11 bg-background"
              />
              <Button
                type="submit"
                variant="secondary"
                disabled={isSaving}
                className="h-11 w-full rounded-xl font-semibold"
              >
                Update Password
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Active Sessions */}
        <Card className="border-border bg-card">
          <CardContent className="space-y-2.5 p-4">
            <div className="flex items-center gap-2">
              <Shield className="size-4 text-primary" />
              <h2 className="text-sm font-semibold">
                Active Sessions ({sessions.length})
              </h2>
            </div>
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background p-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px] uppercase">
                      {s.client}
                    </Badge>
                    <span className="text-muted-foreground">
                      {formatShortDate(s.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-muted-foreground">
                    {s.user_agent || "Device session"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleRevokeSession(s.id)}
                  className="size-8 shrink-0 text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* API Endpoint Config */}
        <Card className="border-border bg-card">
          <CardContent className="space-y-2.5 p-4">
            <Label htmlFor="api-url" className="text-xs font-semibold">
              Backend API URL
            </Label>
            <div className="flex gap-2">
              <Input
                id="api-url"
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                className="h-10 bg-background text-xs"
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleSaveServerUrl}
                className="h-10 rounded-xl px-3 text-xs"
              >
                Save
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Sign Out Actions */}
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={logout}
            className="h-11 gap-1.5 rounded-xl text-xs font-semibold text-destructive"
          >
            <LogOut className="size-4" />
            Sign Out
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={logoutAll}
            className="h-11 rounded-xl text-xs font-semibold"
          >
            Sign Out All
          </Button>
        </div>
      </main>
    </div>
  );
}
