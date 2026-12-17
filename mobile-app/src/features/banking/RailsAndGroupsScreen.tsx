import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Banknote, FileSpreadsheet, Plus, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { MobileSelect } from "@/components/mobile/MobileSelect";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiRequest, ApiError } from "@/lib/api";
import { formatPaise, parseRupeesToPaise } from "@/lib/money";
import type { AccountInfo } from "@/types/api";
import { Screen } from "./controls";

interface ChequeRow {
  id: string;
  cheque_no: string;
  amount: number;
  status: string;
}

interface WalletRow {
  id: string;
  provider: string;
  balance: number;
  account_id: number;
}

interface GroupRow {
  id: string;
  group_type: string;
  name: string;
  contribution_amount: number;
  frequency: string;
}

export function RailsAndGroupsScreen({ back }: { back: () => void }) {
  const [tab, setTab] = useState("cash");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [cheques, setCheques] = useState<ChequeRow[]>([]);
  const [wallets, setWallets] = useState<WalletRow[]>([]);
  const [groups, setGroups] = useState<GroupRow[]>([]);

  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [cashDir, setCashDir] = useState<"deposit" | "withdraw">("deposit");
  const [cashApp, setCashApp] = useState("branch");
  const [pointCode, setPointCode] = useState("");
  const [amountRupees, setAmountRupees] = useState("");

  const [chequeDrawer, setChequeDrawer] = useState<"issue" | "deposit" | null>(null);
  const [chequeNo, setChequeNo] = useState("");

  const [walletDrawer, setWalletDrawer] = useState(false);
  const [walletMove, setWalletMove] = useState<{ id: string; dir: "load" | "to-bank" } | null>(null);
  const [walletProvider, setWalletProvider] = useState("KamaPay");
  const [sourceTag, setSourceTag] = useState<"own_money" | "customer_money">("own_money");

  const [groupDrawer, setGroupDrawer] = useState(false);
  const [groupType, setGroupType] = useState<"shg" | "chit" | "rosca">("shg");
  const [groupName, setGroupName] = useState("");
  const [groupFreq, setGroupFreq] = useState<"weekly" | "monthly">("monthly");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [accs, chqs, wals, grps] = await Promise.all([
        apiRequest<AccountInfo[]>("/accounts"),
        apiRequest<ChequeRow[]>("/cheques"),
        apiRequest<WalletRow[]>("/wallets"),
        apiRequest<GroupRow[]>("/groups"),
      ]);
      const active = accs.filter((a) => a.status === "active");
      setAccounts(active);
      if (active.length && !selectedAccountId) {
        setSelectedAccountId(String(active[0].id));
      }
      setCheques(chqs);
      setWallets(wals);
      setGroups(grps);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load rails & groups.");
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const accountOptions = accounts.map((a) => ({
    value: String(a.id),
    label: `${a.nickname || "Kama INR"} · ${a.account_number.slice(-4)}`,
  }));

  async function handleCashSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || !selectedAccountId) return;
    const amount = parseRupeesToPaise(amountRupees);
    if (!amount || amount <= 0) {
      toast.error("Enter a valid amount.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/cash/${cashDir}`, {
        method: "POST",
        body: {
          account_id: Number(selectedAccountId),
          amount,
          channel_app: cashApp,
          point_code: pointCode.trim() || null,
        },
      });
      toast.success(`Cash ${cashDir} recorded.`);
      setAmountRupees("");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Cash operation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleChequeSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || !chequeDrawer || !selectedAccountId) return;
    setBusy(true);
    try {
      if (chequeDrawer === "issue") {
        const amount = parseRupeesToPaise(amountRupees);
        if (!amount || amount <= 0) {
          toast.error("Enter a valid cheque amount.");
          setBusy(false);
          return;
        }
        await apiRequest("/cheques/issue", {
          method: "POST",
          body: {
            issuer_account_id: Number(selectedAccountId),
            cheque_no: chequeNo.trim(),
            amount,
          },
        });
        toast.success("Cheque issued.");
      } else {
        await apiRequest("/cheques/deposit", {
          method: "POST",
          body: {
            payee_account_id: Number(selectedAccountId),
            cheque_no: chequeNo.trim(),
          },
        });
        toast.success("Cheque deposited for clearing.");
      }
      setChequeNo("");
      setAmountRupees("");
      setChequeDrawer(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Cheque action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateWallet(e: FormEvent) {
    e.preventDefault();
    if (busy || !selectedAccountId) return;
    setBusy(true);
    try {
      await apiRequest("/wallets", {
        method: "POST",
        body: { account_id: Number(selectedAccountId), provider: walletProvider.trim() || "KamaPay" },
      });
      toast.success("Wallet created.");
      setWalletDrawer(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not create wallet.");
    } finally {
      setBusy(false);
    }
  }

  async function handleWalletMove(e: FormEvent) {
    e.preventDefault();
    if (busy || !walletMove) return;
    const amount = parseRupeesToPaise(amountRupees);
    if (!amount || amount <= 0) {
      toast.error("Enter a valid amount.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/wallets/${walletMove.id}/${walletMove.dir}`, {
        method: "POST",
        body: { amount, source_tag: sourceTag },
      });
      toast.success(walletMove.dir === "load" ? "Wallet loaded." : "Transferred to bank.");
      setAmountRupees("");
      setWalletMove(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Wallet transfer failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const contribution_amount = parseRupeesToPaise(amountRupees);
    if (!contribution_amount || contribution_amount <= 0) {
      toast.error("Enter a valid contribution amount.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/groups", {
        method: "POST",
        body: {
          group_type: groupType,
          name: groupName.trim(),
          contribution_amount,
          frequency: groupFreq,
        },
      });
      toast.success("Group created.");
      setGroupName("");
      setAmountRupees("");
      setGroupDrawer(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not create group.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Cash, Cheques, Wallets & SHG" back={back}>
      <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-4">
        <TabsList className="grid h-11 w-full grid-cols-4 rounded-xl bg-muted p-1">
          <TabsTrigger value="cash" className="rounded-lg text-xs">Cash</TabsTrigger>
          <TabsTrigger value="cheques" className="rounded-lg text-xs">Cheques</TabsTrigger>
          <TabsTrigger value="wallets" className="rounded-lg text-xs">Wallets</TabsTrigger>
          <TabsTrigger value="groups" className="rounded-lg text-xs">Groups</TabsTrigger>
        </TabsList>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        ) : (
          <>
            <TabsContent value="cash" className="mt-0">
              <Card className="border-border bg-card">
                <CardContent className="p-4">
                  <form onSubmit={handleCashSubmit} className="space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Banknote className="size-4 text-primary" />
                      <span>Cash Channel Operations</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Button type="button" variant={cashDir === "deposit" ? "default" : "outline"} className="h-11 rounded-xl" onClick={() => setCashDir("deposit")}>
                        Deposit
                      </Button>
                      <Button type="button" variant={cashDir === "withdraw" ? "default" : "outline"} className="h-11 rounded-xl" onClick={() => setCashDir("withdraw")}>
                        Withdraw
                      </Button>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Account</Label>
                      <MobileSelect ariaLabel="Account" value={selectedAccountId} onValueChange={setSelectedAccountId} options={accountOptions} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Channel</Label>
                      <MobileSelect
                        ariaLabel="Cash Channel"
                        value={cashApp}
                        onValueChange={setCashApp}
                        options={[
                          { value: "branch", label: "Bank Branch" },
                          { value: "cdm", label: "Cash Deposit Machine (CDM)" },
                          { value: "agent", label: "BC / Kirana Agent" },
                          { value: "atm", label: "ATM" },
                        ]}
                      />
                    </div>
                    {cashApp !== "branch" && (
                      <div className="space-y-1.5">
                        <Label className="text-xs">Physical Point Code</Label>
                        <Input required value={pointCode} onChange={(e) => setPointCode(e.target.value)} placeholder="PT_ATM_01" className="h-11 bg-background" />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label className="text-xs">Amount (₹)</Label>
                      <Input required inputMode="decimal" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} placeholder="1000" className="h-11 bg-background" />
                    </div>
                    <Button type="submit" disabled={busy || !accounts.length} className="h-11 w-full rounded-xl">
                      {busy ? "Recording…" : `Submit Cash ${cashDir === "deposit" ? "Deposit" : "Withdrawal"}`}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="cheques" className="mt-0 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" className="h-11 gap-1.5 rounded-xl" disabled={!accounts.length} onClick={() => setChequeDrawer("issue")}>
                  <Plus className="size-4" /> Issue Cheque
                </Button>
                <Button type="button" variant="outline" className="h-11 gap-1.5 rounded-xl" disabled={!accounts.length} onClick={() => setChequeDrawer("deposit")}>
                  Deposit Cheque
                </Button>
              </div>
              {cheques.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">No cheques recorded yet.</CardContent>
                </Card>
              ) : (
                cheques.map((c) => (
                  <Card key={c.id} className="border-border bg-card">
                    <CardContent className="flex items-center justify-between gap-2 p-4">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="size-4 text-primary" />
                        <div>
                          <p className="font-mono text-sm font-semibold">{c.cheque_no}</p>
                          <p className="text-xs text-muted-foreground">{formatPaise(c.amount)}</p>
                        </div>
                      </div>
                      <Badge variant="secondary" className="capitalize">{c.status}</Badge>
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="wallets" className="mt-0 space-y-3">
              <Button type="button" className="h-11 w-full gap-2 rounded-xl" disabled={!accounts.length} onClick={() => setWalletDrawer(true)}>
                <Plus className="size-4" /> Create Sandbox Wallet
              </Button>
              {wallets.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">No wallets created yet.</CardContent>
                </Card>
              ) : (
                wallets.map((w) => (
                  <Card key={w.id} className="border-border bg-card">
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Wallet className="size-4 text-primary" />
                          <span className="text-sm font-semibold">{w.provider}</span>
                        </div>
                        <strong className="text-sm tabular-nums">{formatPaise(w.balance)}</strong>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Button size="sm" variant="outline" className="h-10 rounded-xl" onClick={() => setWalletMove({ id: w.id, dir: "load" })}>
                          Load Wallet
                        </Button>
                        <Button size="sm" className="h-10 rounded-xl" onClick={() => setWalletMove({ id: w.id, dir: "to-bank" })}>
                          Move to Bank
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="groups" className="mt-0 space-y-3">
              <Button type="button" className="h-11 w-full gap-2 rounded-xl" onClick={() => setGroupDrawer(true)}>
                <Plus className="size-4" /> Create SHG / Chit / ROSCA
              </Button>
              {groups.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">No savings groups yet.</CardContent>
                </Card>
              ) : (
                groups.map((g) => (
                  <Card key={g.id} className="border-border bg-card">
                    <CardContent className="flex items-center justify-between gap-2 p-4">
                      <div className="flex items-center gap-2">
                        <Users className="size-4 text-primary" />
                        <div>
                          <p className="text-sm font-semibold">{g.name}</p>
                          <p className="text-xs capitalize text-muted-foreground">
                            {g.group_type.toUpperCase()} · {g.frequency}
                          </p>
                        </div>
                      </div>
                      <strong className="text-sm tabular-nums">{formatPaise(g.contribution_amount)}</strong>
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>
          </>
        )}
      </Tabs>

      {/* Cheque Drawer */}
      <Drawer open={Boolean(chequeDrawer)} onOpenChange={(o) => { if (!o) setChequeDrawer(null); }}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>{chequeDrawer === "issue" ? "Issue Cheque" : "Deposit Cheque"}</DrawerTitle>
          </DrawerHeader>
          <form onSubmit={handleChequeSubmit} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label className="text-xs">{chequeDrawer === "issue" ? "Issuer Account" : "Payee Account"}</Label>
              <MobileSelect ariaLabel="Account" value={selectedAccountId} onValueChange={setSelectedAccountId} options={accountOptions} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Cheque Number</Label>
              <Input required minLength={4} value={chequeNo} onChange={(e) => setChequeNo(e.target.value)} placeholder="CHQ1001" className="h-11 bg-background font-mono" />
            </div>
            {chequeDrawer === "issue" && (
              <div className="space-y-1.5">
                <Label className="text-xs">Amount (₹)</Label>
                <Input required inputMode="decimal" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} placeholder="2500" className="h-11 bg-background" />
              </div>
            )}
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
                {busy ? "Submitting…" : chequeDrawer === "issue" ? "Issue" : "Deposit"}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      {/* Create Wallet Drawer */}
      <Drawer open={walletDrawer} onOpenChange={setWalletDrawer}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Create Sandbox Wallet</DrawerTitle>
          </DrawerHeader>
          <form onSubmit={handleCreateWallet} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Linked Account</Label>
              <MobileSelect ariaLabel="Account" value={selectedAccountId} onValueChange={setSelectedAccountId} options={accountOptions} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Provider</Label>
              <Input required value={walletProvider} onChange={(e) => setWalletProvider(e.target.value)} className="h-11 bg-background" />
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">Create Wallet</Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      {/* Wallet Move Drawer */}
      <Drawer open={Boolean(walletMove)} onOpenChange={(o) => { if (!o) setWalletMove(null); }}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>{walletMove?.dir === "load" ? "Load Wallet" : "Move Wallet to Bank"}</DrawerTitle>
            <DrawerDescription>Transfers funds between wallet and linked account.</DrawerDescription>
          </DrawerHeader>
          <form onSubmit={handleWalletMove} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Source Tag</Label>
              <MobileSelect
                ariaLabel="Source Tag"
                value={sourceTag}
                onValueChange={(v) => setSourceTag(v as "own_money" | "customer_money")}
                options={[
                  { value: "own_money", label: "Own Money" },
                  { value: "customer_money", label: "Customer Money" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Amount (₹)</Label>
              <Input required inputMode="decimal" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} placeholder="500" className="h-11 bg-background" />
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">Confirm Transfer</Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      {/* Create SHG Group Drawer */}
      <Drawer open={groupDrawer} onOpenChange={setGroupDrawer}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Create Savings Group</DrawerTitle>
          </DrawerHeader>
          <form onSubmit={handleCreateGroup} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Group Type</Label>
              <MobileSelect
                ariaLabel="Group Type"
                value={groupType}
                onValueChange={(v) => setGroupType(v as "shg" | "chit" | "rosca")}
                options={[
                  { value: "shg", label: "Self Help Group (SHG)" },
                  { value: "chit", label: "Chit Fund" },
                  { value: "rosca", label: "ROSCA" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Group Name</Label>
              <Input required minLength={2} value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Mahila Bachat" className="h-11 bg-background" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Frequency</Label>
              <MobileSelect
                ariaLabel="Frequency"
                value={groupFreq}
                onValueChange={(v) => setGroupFreq(v as "weekly" | "monthly")}
                options={[
                  { value: "monthly", label: "Monthly" },
                  { value: "weekly", label: "Weekly" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Contribution (₹)</Label>
              <Input required inputMode="decimal" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} placeholder="500" className="h-11 bg-background" />
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">Create Group</Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>
    </Screen>
  );
}
