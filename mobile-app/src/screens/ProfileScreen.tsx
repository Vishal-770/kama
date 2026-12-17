import { useEffect, useState, type FormEvent } from "react";
import {
  Camera,
  ChevronRight,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  Server,
  Smartphone,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDrawer } from "@/components/mobile/ConfirmDrawer";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/context/AuthContext";
import { useAvatar } from "@/features/banking/avatar";
import { LoadState, Screen, dateTime, errorText, useBankData } from "@/features/banking/controls";
import { apiRequest, clearStoredTokens, getApiBaseUrl, setApiBaseUrlOverride } from "@/lib/api";
import type { SessionInfo } from "@/types/api";

interface ProfileScreenProps {
  onPin: () => void;
  onBeneficiaries: () => void;
}

type PendingConfirm =
  | { kind: "revoke"; sessionId: string }
  | { kind: "server"; href: string }
  | { kind: "logout" }
  | { kind: "logoutAll" };

export function ProfileScreen({ onPin, onBeneficiaries }: ProfileScreenProps) {
  const { user, logout, logoutAll, refreshProfile } = useAuth();
  const avatar = useAvatar(user?.avatar_url, user?.updated_at);
  const sessions = useBankData<SessionInfo[]>("/auth/sessions");

  const [working, setWorking] = useState(false);
  const [hide, setHide] = useState(() => localStorage.getItem("kama-hide-balance") === "yes");
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  // Drawers
  const [editDrawer, setEditDrawer] = useState(false);
  const [passwordDrawer, setPasswordDrawer] = useState(false);
  const [sessionsDrawer, setSessionsDrawer] = useState(false);
  const [serverDrawer, setServerDrawer] = useState(false);

  // Form inputs
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [dob, setDob] = useState("");
  const [stateName, setStateName] = useState("");
  const [district, setDistrict] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [addressLine, setAddressLine] = useState("");
  const [occupationTag, setOccupationTag] = useState("");
  const [householdSize, setHouseholdSize] = useState("1");
  const [dependantsCount, setDependantsCount] = useState("0");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [serverUrl, setServerUrl] = useState(() => getApiBaseUrl());

  useEffect(() => {
    apiRequest<{
      dob: string | null;
      state: string | null;
      district: string | null;
      pin_code: string | null;
      address_line: string | null;
      occupation_tag: string | null;
      household_size: number;
      dependants_count: number;
    }>("/persons/me")
      .then((p) => {
        if (p.dob) setDob(p.dob);
        if (p.state) setStateName(p.state);
        if (p.district) setDistrict(p.district);
        if (p.pin_code) setPinCode(p.pin_code);
        if (p.address_line) setAddressLine(p.address_line);
        if (p.occupation_tag) setOccupationTag(p.occupation_tag);
        setHouseholdSize(String(p.household_size ?? 1));
        setDependantsCount(String(p.dependants_count ?? 0));
      })
      .catch(() => undefined);
  }, []);

  function openEditProfile() {
    setFullName(user?.full_name ?? "");
    setPhone(user?.phone_number ?? "");
    setEditDrawer(true);
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (working) return;
    setWorking(true);
    try {
      await Promise.all([
        apiRequest("/users/me", {
          method: "PATCH",
          body: {
            full_name: fullName.trim() || null,
            phone_number: phone.trim() || null,
          },
        }),
        apiRequest("/persons/me", {
          method: "PATCH",
          body: {
            ...(fullName.trim() ? { full_name: fullName.trim() } : {}),
            ...(dob ? { dob } : {}),
            ...(stateName.trim() ? { state: stateName.trim() } : {}),
            ...(district.trim() ? { district: district.trim() } : {}),
            ...(pinCode.trim() ? { pin_code: pinCode.trim() } : {}),
            ...(addressLine.trim() ? { address_line: addressLine.trim() } : {}),
            ...(occupationTag.trim() ? { occupation_tag: occupationTag.trim() } : {}),
            household_size: Math.max(1, Number(householdSize) || 1),
            dependants_count: Math.max(0, Number(dependantsCount) || 0),
          },
        }),
      ]);
      await refreshProfile();
      toast.success("Profile updated.");
      setEditDrawer(false);
    } catch (cause) {
      toast.error(errorText(cause));
    } finally {
      setWorking(false);
    }
  }

  async function handleAvatarUpload(file: File | undefined) {
    if (!file || working) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Choose a PNG or JPEG image up to 2 MB.");
      return;
    }
    setWorking(true);
    try {
      const form = new FormData();
      form.append("file", file);
      await apiRequest("/users/me/avatar", { method: "POST", body: form });
      await refreshProfile();
      toast.success("Profile photo updated.");
    } catch (cause) {
      toast.error(errorText(cause));
    } finally {
      setWorking(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (working) return;
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }
    setWorking(true);
    try {
      await apiRequest("/auth/password", {
        method: "PATCH",
        body: {
          current_password: currentPassword,
          new_password: newPassword,
        },
      });
      clearStoredTokens();
      toast.success("Password updated. Sign in with your new password.");
      setPasswordDrawer(false);
      await logout();
    } catch (cause) {
      toast.error(errorText(cause));
    } finally {
      setWorking(false);
    }
  }

  function handleServerSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const parsed = new URL(serverUrl.trim());
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        toast.error("Enter a valid http:// or https:// URL.");
        return;
      }
      setServerDrawer(false);
      setPendingConfirm({ kind: "server", href: parsed.href });
    } catch {
      toast.error("Enter a valid server URL.");
    }
  }

  async function executeConfirm() {
    if (!pendingConfirm || working) return;
    setWorking(true);
    try {
      if (pendingConfirm.kind === "revoke") {
        await apiRequest(`/auth/sessions/${pendingConfirm.sessionId}`, { method: "DELETE" });
        await refreshProfile();
        sessions.reload();
        toast.success("Session revoked.");
      } else if (pendingConfirm.kind === "server") {
        await logout();
        setApiBaseUrlOverride(pendingConfirm.href);
      } else if (pendingConfirm.kind === "logout") {
        await logout();
      } else {
        await logoutAll();
      }
      setPendingConfirm(null);
    } catch (cause) {
      toast.error(errorText(cause));
      setPendingConfirm(null);
    } finally {
      setWorking(false);
    }
  }

  const confirmCopy = pendingConfirm
    ? pendingConfirm.kind === "revoke"
      ? {
          title: "Revoke device session?",
          description: "This device will be signed out immediately.",
          confirmLabel: "Revoke session",
        }
      : pendingConfirm.kind === "server"
        ? {
            title: "Change sandbox server?",
            description: "You will be signed out before switching backend servers.",
            confirmLabel: "Sign out and switch",
          }
        : pendingConfirm.kind === "logout"
          ? {
              title: "Sign out of Kama?",
              description: "You can sign back in anytime using your credentials.",
              confirmLabel: "Sign out",
            }
          : {
              title: "Sign out all devices?",
              description: "Every active session on all devices will be revoked.",
              confirmLabel: "Sign out everywhere",
            }
    : { title: "", description: "", confirmLabel: "Confirm" };

  return (
    <Screen title="Profile & Settings">
      <div className="flex flex-col gap-5">
        {/* Profile Header Card */}
        <Card className="border-border bg-card">
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <label className="relative cursor-pointer">
                <Avatar className="size-14 border border-border">
                  {avatar && <AvatarImage src={avatar} alt={user?.username ?? "Avatar"} />}
                  <AvatarFallback className="bg-primary/10 font-bold text-primary">
                    {user?.username.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <span className="absolute -right-0.5 -bottom-0.5 grid size-6 place-items-center rounded-full border border-border bg-background text-foreground shadow-xs">
                  <Camera className="size-3" />
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only"
                  onChange={(e) => void handleAvatarUpload(e.target.files?.[0])}
                />
              </label>
              <div className="min-w-0">
                <h2 className="truncate text-base font-bold text-foreground">
                  {user?.full_name || user?.username}
                </h2>
                <p className="text-xs font-medium text-primary">@{user?.username}</p>
                <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 shrink-0 gap-1.5 rounded-xl"
              onClick={openEditProfile}
            >
              <Pencil className="size-3.5" /> Edit
            </Button>
          </CardContent>
        </Card>

        {/* Security Group */}
        <section className="space-y-2">
          <h3 className="px-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Security
          </h3>
          <Card className="border-border bg-card">
            <CardContent className="p-0">
              <button
                type="button"
                onClick={onPin}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-muted/60"
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                    <KeyRound className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">Transaction PIN</p>
                    <p className="text-xs text-muted-foreground">Manage 4-digit payment PIN</p>
                  </div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
              <Separator />
              <button
                type="button"
                onClick={() => setPasswordDrawer(true)}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-muted/60"
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Lock className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">Change Password</p>
                    <p className="text-xs text-muted-foreground">Update your login password</p>
                  </div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
              <Separator />
              <button
                type="button"
                onClick={() => setSessionsDrawer(true)}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-muted/60"
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Smartphone className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">Active Devices</p>
                    <p className="text-xs text-muted-foreground">
                      {sessions.data ? `${sessions.data.length} active session(s)` : "View & revoke logins"}
                    </p>
                  </div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
            </CardContent>
          </Card>
        </section>

        {/* Preferences & Connections */}
        <section className="space-y-2">
          <h3 className="px-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Preferences & Sandbox
          </h3>
          <Card className="border-border bg-card">
            <CardContent className="p-0">
              <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                    <EyeOff className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">Hide Balances</p>
                    <p className="text-xs text-muted-foreground">Mask INR balances on Home</p>
                  </div>
                </div>
                <Switch
                  checked={hide}
                  onCheckedChange={(checked) => {
                    setHide(checked);
                    localStorage.setItem("kama-hide-balance", checked ? "yes" : "no");
                  }}
                />
              </div>
              <Separator />
              <button
                type="button"
                onClick={onBeneficiaries}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-muted/60"
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Users className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">Saved Recipients</p>
                    <p className="text-xs text-muted-foreground">Quick contacts for transfers</p>
                  </div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
              <Separator />
              <button
                type="button"
                onClick={() => {
                  setServerUrl(getApiBaseUrl());
                  setServerDrawer(true);
                }}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-muted/60"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Server className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Sandbox Server</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">
                      {getApiBaseUrl()}
                    </p>
                  </div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </CardContent>
          </Card>
        </section>

        {/* Sign Out */}
        <div className="flex flex-col gap-2.5 pt-1">
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full justify-center gap-2 rounded-xl font-semibold active:scale-[0.98]"
            disabled={working}
            onClick={() => setPendingConfirm({ kind: "logout" })}
          >
            <LogOut className="size-4" /> Sign out
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-11 w-full rounded-xl text-xs font-medium text-destructive active:scale-[0.98]"
            disabled={working}
            onClick={() => setPendingConfirm({ kind: "logoutAll" })}
          >
            Sign out of all devices
          </Button>
        </div>
      </div>

      {/* Edit Profile Drawer */}
      <Drawer open={editDrawer} onOpenChange={setEditDrawer}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Edit Profile</DrawerTitle>
            <DrawerDescription>Update your display name and phone number.</DrawerDescription>
          </DrawerHeader>
          <form onSubmit={handleSaveProfile} className="max-h-[65vh] space-y-3 overflow-y-auto px-4">
            <div className="space-y-1.5">
              <Label htmlFor="prof-name" className="text-xs">Full Name</Label>
              <Input
                id="prof-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ravi Kumar"
                className="h-11 bg-background"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <Label htmlFor="prof-phone" className="text-xs">Phone Number</Label>
                <Input
                  id="prof-phone"
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  className="h-11 bg-background"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-dob" className="text-xs">Date of Birth</Label>
                <Input
                  id="prof-dob"
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="h-11 bg-background"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prof-occ" className="text-xs">Occupation</Label>
              <Input
                id="prof-occ"
                value={occupationTag}
                onChange={(e) => setOccupationTag(e.target.value)}
                placeholder="Kirana / Driver / Salaried"
                className="h-11 bg-background"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="prof-state" className="text-xs">State</Label>
                <Input id="prof-state" value={stateName} onChange={(e) => setStateName(e.target.value)} className="h-11 bg-background" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-dist" className="text-xs">District</Label>
                <Input id="prof-dist" value={district} onChange={(e) => setDistrict(e.target.value)} className="h-11 bg-background" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-pin" className="text-xs">PIN</Label>
                <Input id="prof-pin" inputMode="numeric" maxLength={6} value={pinCode} onChange={(e) => setPinCode(e.target.value)} className="h-11 bg-background" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prof-addr" className="text-xs">Address</Label>
              <Input id="prof-addr" value={addressLine} onChange={(e) => setAddressLine(e.target.value)} placeholder="Street / Area" className="h-11 bg-background" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <Label htmlFor="prof-hh" className="text-xs">Household Size</Label>
                <Input id="prof-hh" type="number" min={1} max={50} value={householdSize} onChange={(e) => setHouseholdSize(e.target.value)} className="h-11 bg-background" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-dep" className="text-xs">Dependants</Label>
                <Input id="prof-dep" type="number" min={0} max={50} value={dependantsCount} onChange={(e) => setDependantsCount(e.target.value)} className="h-11 bg-background" />
              </div>
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={working} className="h-11 w-full rounded-xl">
                {working ? "Saving…" : "Save Changes"}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      {/* Change Password Drawer */}
      <Drawer open={passwordDrawer} onOpenChange={setPasswordDrawer}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Change Password</DrawerTitle>
            <DrawerDescription>You will be signed out after updating your password.</DrawerDescription>
          </DrawerHeader>
          <form onSubmit={handleChangePassword} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label htmlFor="cur-pw" className="text-xs">Current Password</Label>
              <Input
                id="cur-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="h-11 bg-background"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-pw" className="text-xs">New Password (8+ characters)</Label>
              <Input
                id="new-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="h-11 bg-background"
              />
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={working} className="h-11 w-full rounded-xl">
                {working ? "Updating…" : "Update Password"}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      {/* Active Sessions Drawer */}
      <Drawer open={sessionsDrawer} onOpenChange={setSessionsDrawer}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Active Devices</DrawerTitle>
            <DrawerDescription>Manage signed-in devices for @{user?.username}.</DrawerDescription>
          </DrawerHeader>
          <div className="max-h-72 space-y-2 overflow-y-auto px-4">
            {!sessions.data ? (
              <LoadState error={sessions.error} reload={sessions.reload} />
            ) : (
              sessions.data.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="uppercase">{s.client}</Badge>
                      <span className="truncate font-medium">{s.user_agent}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">Signed in {dateTime(s.created_at)}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-9 shrink-0 rounded-lg"
                    disabled={working}
                    onClick={() => setPendingConfirm({ kind: "revoke", sessionId: s.id })}
                  >
                    Revoke
                  </Button>
                </div>
              ))
            )}
          </div>
          <DrawerFooter>
            <Button className="h-11 w-full rounded-xl" onClick={() => setSessionsDrawer(false)}>
              Done
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Sandbox Server Drawer */}
      <Drawer open={serverDrawer} onOpenChange={setServerDrawer}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Sandbox Server URL</DrawerTitle>
            <DrawerDescription>Point the app to your local or ngrok Kama backend.</DrawerDescription>
          </DrawerHeader>
          <form onSubmit={handleServerSubmit} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label htmlFor="srv-url" className="text-xs">API Base URL</Label>
              <Input
                id="srv-url"
                type="url"
                required
                value={serverUrl}
                onChange={(e) => setServerUrl(e.target.value)}
                className="h-11 bg-background font-mono text-xs"
              />
            </div>
            <DrawerFooter className="gap-2 px-0 pt-2">
              <Button type="submit" className="h-11 w-full rounded-xl">
                Switch Server
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-11 w-full rounded-xl"
                onClick={() => setApiBaseUrlOverride(null)}
              >
                Reset to Default
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      <ConfirmDrawer
        open={Boolean(pendingConfirm)}
        onOpenChange={(open) => { if (!open) setPendingConfirm(null); }}
        title={confirmCopy.title}
        description={confirmCopy.description}
        confirmLabel={confirmCopy.confirmLabel}
        destructive={pendingConfirm?.kind !== "server"}
        busy={working}
        onConfirm={executeConfirm}
      />
    </Screen>
  );
}
