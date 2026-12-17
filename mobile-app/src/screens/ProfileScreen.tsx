import { useState } from "react";
import { KeyRound, LogOut, Smartphone, Users } from "lucide-react";
import { ConfirmDrawer } from "@/components/mobile/ConfirmDrawer";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useAvatar } from "@/features/banking/avatar";
import {
  ActionForm,
  LoadState,
  Screen,
  dateTime,
  errorText,
  fieldClassName,
  textField,
  useBankData,
} from "@/features/banking/controls";
import { apiRequest, clearStoredTokens, getApiBaseUrl, setApiBaseUrlOverride } from "@/lib/api";
import type { SessionInfo } from "@/types/api";

interface ProfileScreenProps {
  onOpenSmsReader: () => void;
  onPin: () => void;
  onBeneficiaries: () => void;
}

type PendingConfirm =
  | { kind: "revoke"; sessionId: string }
  | { kind: "server"; href: string }
  | { kind: "logoutAll" };

export function ProfileScreen({ onOpenSmsReader, onPin, onBeneficiaries }: ProfileScreenProps) {
  const { user, logout, logoutAll, refreshProfile } = useAuth();
  const avatar = useAvatar(user?.avatar_url, user?.updated_at);
  const sessions = useBankData<SessionInfo[]>("/auth/sessions");
  const [status, setStatus] = useState("");
  const [working, setWorking] = useState(false);
  const [hide, setHide] = useState(() => localStorage.getItem("kama-hide-balance") === "yes");
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  async function signOut(all: boolean) {
    if (working) return;
    setWorking(true);
    try { await (all ? logoutAll() : logout()); }
    catch (cause) { setStatus(errorText(cause)); }
    finally { setWorking(false); }
  }

  async function executeConfirm() {
    if (!pendingConfirm || working) return;
    setWorking(true);
    try {
      if (pendingConfirm.kind === "revoke") {
        await apiRequest(`/auth/sessions/${pendingConfirm.sessionId}`, { method: "DELETE" });
        await refreshProfile();
        sessions.reload();
      } else if (pendingConfirm.kind === "server") {
        await logout();
        setApiBaseUrlOverride(pendingConfirm.href);
      } else {
        await logoutAll();
      }
      setPendingConfirm(null);
    } catch (cause) {
      setStatus(errorText(cause));
      setPendingConfirm(null);
    } finally {
      setWorking(false);
    }
  }

  const confirmCopy = pendingConfirm
    ? pendingConfirm.kind === "revoke"
      ? {
          title: "Revoke session?",
          description: "This device will be signed out immediately.",
          confirmLabel: "Revoke session",
        }
      : pendingConfirm.kind === "server"
        ? {
            title: "Change sandbox server?",
            description: "You will be signed out of your current session before switching servers.",
            confirmLabel: "Sign out and switch",
          }
        : {
            title: "Sign out all devices?",
            description: "Every active session on all devices will be revoked.",
            confirmLabel: "Sign out everywhere",
          }
    : { title: "", description: "", confirmLabel: "Confirm" };

  return (
    <Screen title="Profile">
      <div className="flex flex-col gap-4">
        <div className="my-1 flex items-center gap-4">
          {avatar ? (
            <img src={avatar} alt="" className="size-14 shrink-0 rounded-full object-cover" />
          ) : (
            <span
              aria-hidden
              className="grid size-14 shrink-0 place-items-center rounded-full bg-muted font-bold text-primary"
            >
              {user?.username.slice(0, 2).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">{user?.full_name || user?.username}</h2>
            <p className="text-sm text-foreground">@{user?.username}</p>
            <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
          </div>
        </div>

        {status && (
          <Alert className="rounded-xl border-border bg-card">
            <AlertDescription>{status}</AlertDescription>
          </Alert>
        )}

        <ActionForm
          label="Save profile"
          submit={async form => {
            const values = {
              full_name: textField(form, "name") || null,
              phone_number: textField(form, "phone") || null,
            };
            await apiRequest("/users/me", { method: "PATCH", body: values });
            await refreshProfile();
            setStatus("Profile saved.");
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Full name
            <input name="name" autoComplete="name" defaultValue={user?.full_name ?? ""} maxLength={100} className={fieldClassName} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Phone number
            <input name="phone" type="tel" autoComplete="tel" placeholder="+91" defaultValue={user?.phone_number ?? ""} className={fieldClassName} />
          </label>
        </ActionForm>

        <ActionForm
          label="Upload profile photo"
          submit={async form => {
            const file = form.get("file");
            if (!(file instanceof File) || !file.size) throw new Error("Choose a photo to upload.");
            await apiRequest("/users/me/avatar", { method: "POST", body: form });
            await refreshProfile();
            setStatus("Profile photo updated.");
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Profile photo
            <input name="file" type="file" accept="image/png,image/jpeg" required className="text-sm text-muted-foreground" />
          </label>
        </ActionForm>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-11 rounded-xl" onClick={onPin}><KeyRound className="size-4" /> Transaction PIN</Button>
          <Button variant="outline" className="h-11 rounded-xl" onClick={onBeneficiaries}><Users className="size-4" /> Saved recipients</Button>
          <Button variant="outline" className="h-11 rounded-xl" onClick={onOpenSmsReader}><Smartphone className="size-4" /> Android SMS reader</Button>
        </div>

        <label className="flex min-h-11 items-center gap-2.5 text-sm font-medium">
          <input
            type="checkbox"
            checked={hide}
            className="size-4 accent-primary"
            onChange={event => {
              setHide(event.target.checked);
              localStorage.setItem("kama-hide-balance", event.target.checked ? "yes" : "no");
            }}
          />
          Hide balance on Home
        </label>

        <h2 className="pt-2 text-lg font-semibold">Change password</h2>
        <ActionForm
          label="Update password and sign out"
          submit={async form => {
            await apiRequest("/auth/password", {
              method: "PUT",
              body: {
                current_password: String(form.get("current") ?? ""),
                new_password: String(form.get("new") ?? ""),
              },
            });
            await clearStoredTokens();
            window.dispatchEvent(new Event("kama:session-expired"));
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Current password
            <input name="current" type="password" autoComplete="current-password" required className={fieldClassName} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            New password
            <input name="new" type="password" minLength={8} maxLength={256} autoComplete="new-password" required className={fieldClassName} />
          </label>
        </ActionForm>

        <h2 className="pt-2 text-lg font-semibold">Active sessions</h2>
        {!sessions.data ? (
          <LoadState error={sessions.error} reload={sessions.reload} />
        ) : (
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4">
            {sessions.data.map(session => (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="space-y-0.5">
                  <strong className="capitalize">{session.client}</strong>
                  <p className="text-muted-foreground">{session.user_agent || "Device session"}</p>
                  <p className="text-xs text-muted-foreground">Started {dateTime(session.created_at)}</p>
                  <p className="text-xs text-muted-foreground">Expires {dateTime(session.expires_at)}</p>
                </div>
                <Button
                  variant="destructive"
                  className="h-11 rounded-xl"
                  onClick={() => setPendingConfirm({ kind: "revoke", sessionId: session.id })}
                  disabled={working}
                >
                  Revoke session
                </Button>
              </li>
            ))}
            {!sessions.data.length && <li className="py-3 text-sm text-muted-foreground">No active sessions returned.</li>}
          </ul>
        )}

        <details className="rounded-2xl border border-border bg-card px-4 py-2">
          <summary className="cursor-pointer py-2 text-sm font-medium">Sandbox server settings</summary>
          <div className="pt-2 pb-2">
            <ActionForm
              label="Sign out and change server"
              submit={form => {
                const next = new URL(textField(form, "server"));
                if (next.protocol !== "https:" && next.protocol !== "http:") {
                  throw new Error("Enter an HTTP or HTTPS server URL.");
                }
                if (next.username || next.password || next.search || next.hash) {
                  throw new Error("Use a server URL without credentials, a query, or a fragment.");
                }
                setPendingConfirm({ kind: "server", href: next.href });
              }}
            >
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Backend API URL
                <input name="server" type="url" defaultValue={getApiBaseUrl()} required className={fieldClassName} />
              </label>
            </ActionForm>
          </div>
        </details>

        <div className="flex flex-wrap gap-2">
          <Button disabled={working} variant="outline" className="h-11 flex-1 rounded-xl" onClick={() => signOut(false)}>
            <LogOut className="size-4" /> Sign out
          </Button>
          <Button
            disabled={working}
            variant="destructive"
            className="h-11 flex-1 rounded-xl"
            onClick={() => setPendingConfirm({ kind: "logoutAll" })}
          >
            Sign out all devices
          </Button>
        </div>
      </div>

      <ConfirmDrawer
        open={Boolean(pendingConfirm)}
        onOpenChange={open => { if (!open) setPendingConfirm(null); }}
        title={confirmCopy.title}
        description={confirmCopy.description}
        confirmLabel={confirmCopy.confirmLabel}
        destructive
        busy={working}
        onConfirm={executeConfirm}
      />
    </Screen>
  );
}
