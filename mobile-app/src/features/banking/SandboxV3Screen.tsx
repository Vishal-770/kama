import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Building2, CheckCircle2, FileCheck2, Home, Landmark, Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDrawer } from "@/components/mobile/ConfirmDrawer";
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
import { parseRupeesToPaise } from "@/lib/money";
import { Screen } from "./controls";

interface IdentityDocRow {
  id: string;
  doc_type: string;
  number_last4: string;
  name_on_document: string;
  verification_status: string;
  is_primary_proof: boolean;
}

interface BusinessProfileRow {
  id: string;
  legal_name: string;
  trade_name: string | null;
  constitution: string;
  gstin: string | null;
  entity_pan_masked: string | null;
  udyam_number: string | null;
  verification_status?: string;
}

interface AaConsentRow {
  id: string;
  purpose: string;
  status: string;
  fi_types: string[];
  fip_ids: string[];
  created_at: string;
}

interface SchemeRow {
  scheme_id: string;
  name: string;
  category: string;
  benefit_summary?: string;
  eligibility_summary?: string;
}

export function SandboxV3Screen({ back }: { back: () => void }) {
  const [tab, setTab] = useState("identity");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [docs, setDocs] = useState<IdentityDocRow[]>([]);
  const [businesses, setBusinesses] = useState<BusinessProfileRow[]>([]);
  const [consents, setConsents] = useState<AaConsentRow[]>([]);
  const [schemes, setSchemes] = useState<SchemeRow[]>([]);
  const [person, setPerson] = useState<{ id: string; full_name: string; household_id: string | null; kyc_level: string } | null>(null);
  const [fiData, setFiData] = useState<{ mode: string; accounts: number; entries: number } | null>(null);

  const [docDrawerOpen, setDocDrawerOpen] = useState(false);
  const [bizDrawerOpen, setBizDrawerOpen] = useState(false);
  const [revokeConsentId, setRevokeConsentId] = useState<string | null>(null);
  const [hhName, setHhName] = useState("");
  const [linkPersonId, setLinkPersonId] = useState("");
  const [linkRelation, setLinkRelation] = useState<"spouse" | "parent" | "child" | "sibling" | "employer" | "co_partner">("spouse");
  const [approveLinkId, setApproveLinkId] = useState("");
  const [confPayeeId, setConfPayeeId] = useState("");
  const [confRupees, setConfRupees] = useState("");

  // Identity doc form
  const [docType, setDocType] = useState<
    "aadhaar_type_id" | "pan" | "voter_id" | "driving_licence" | "passport" | "birth_certificate"
  >("aadhaar_type_id");
  const [docNumber, setDocNumber] = useState("");
  const [docName, setDocName] = useState("");
  const [docDob, setDocDob] = useState("");
  const [docIssuerState, setDocIssuerState] = useState("");

  // Business GST form
  const [legalName, setLegalName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [constitution, setConstitution] = useState<"proprietorship" | "partnership" | "private_limited" | "llp">("proprietorship");
  const [gstin, setGstin] = useState("");
  const [entityPan, setEntityPan] = useState("");
  const [udyamNumber, setUdyamNumber] = useState("");
  const [cin, setCin] = useState("");
  const [bizState, setBizState] = useState("");
  const [primaryMcc, setPrimaryMcc] = useState("");
  const [monthlySalesRupees, setMonthlySalesRupees] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [d, b, c, s, p] = await Promise.all([
        apiRequest<IdentityDocRow[]>("/identity/documents"),
        apiRequest<BusinessProfileRow[]>("/business/profiles"),
        apiRequest<AaConsentRow[]>("/aa/consents"),
        apiRequest<SchemeRow[]>("/schemes"),
        apiRequest<{ id: string; full_name: string; household_id: string | null; kyc_level: string }>("/persons/me"),
      ]);
      setDocs(d);
      setBusinesses(b);
      setConsents(c);
      setSchemes(s);
      setPerson(p);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to load verification data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleAddDoc(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest("/identity/documents", {
        method: "POST",
        body: {
          doc_type: docType,
          number: docNumber.trim(),
          name_on_document: docName.trim(),
          ...(docDob ? { dob_on_document: docDob } : {}),
          ...(docIssuerState.trim() ? { issuer_state: docIssuerState.trim() } : {}),
          is_primary_proof: true,
        },
      });
      toast.success("Identity document added.");
      setDocNumber("");
      setDocName("");
      setDocDob("");
      setDocIssuerState("");
      setDocDrawerOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not add document.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyDoc(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest(`/identity/documents/${id}/verify`, { method: "POST" });
      toast.success("Document checked against simulated registry.");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddBusiness(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const salesPaise = monthlySalesRupees.trim() ? parseRupeesToPaise(monthlySalesRupees) : null;
      await apiRequest("/business/profiles", {
        method: "POST",
        body: {
          legal_name: legalName.trim(),
          trade_name: tradeName.trim() || null,
          constitution,
          gstin: gstin.trim() || null,
          entity_pan: entityPan.trim() || null,
          udyam_number: udyamNumber.trim() || null,
          cin: cin.trim() || null,
          state: bizState.trim() || null,
          primary_mcc: primaryMcc.trim() || null,
          declared_monthly_sales_paise: salesPaise,
        },
      });
      toast.success("Business profile saved.");
      setLegalName("");
      setTradeName("");
      setUdyamNumber("");
      setCin("");
      setBizState("");
      setPrimaryMcc("");
      setMonthlySalesRupees("");
      setGstin("");
      setEntityPan("");
      setBizDrawerOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save business profile.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateConsent() {
    if (busy) return;
    setBusy(true);
    try {
      const now = new Date();
      const from = new Date(now.getTime() - 90 * 86400_000);
      await apiRequest("/aa/consents", {
        method: "POST",
        body: {
          purpose: "Income Verification",
          fi_types: ["DEPOSIT"],
          fip_ids: ["KAMA"],
          date_from: from.toISOString(),
          date_to: now.toISOString(),
        },
      });
      toast.success("AA consent created.");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not create consent.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveConsent(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest(`/aa/consents/${id}/approve`, { method: "POST" });
      toast.success("AA consent approved.");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not approve consent.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmRevokeConsent() {
    if (!revokeConsentId || busy) return;
    setBusy(true);
    try {
      await apiRequest(`/aa/consents/${revokeConsentId}/revoke`, { method: "POST" });
      toast.success("AA consent revoked.");
      setRevokeConsentId(null);
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not revoke consent.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFetchFi(consentId: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ mode: string; accounts: number; entries: number }>(
        `/aa/fi/fetch/${consentId}?mode=clean`,
      );
      setFiData(res);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not fetch AA data.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateHousehold(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest("/households", {
        method: "POST",
        body: { name: hhName.trim() || null },
      });
      toast.success("Household created.");
      setHhName("");
      await loadAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not create household.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateLink(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest("/persons/links", {
        method: "POST",
        body: { target_person_id: linkPersonId.trim(), relation: linkRelation },
      });
      toast.success("Family/business link requested.");
      setLinkPersonId("");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not create link.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateConfirmation(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const amount = parseRupeesToPaise(confRupees);
    if (!amount || amount <= 0) {
      toast.error("Enter a valid amount.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/confirmations", {
        method: "POST",
        body: {
          payee_person_id: confPayeeId.trim(),
          amount,
          paid_date: new Date().toISOString().slice(0, 10),
        },
      });
      toast.success("Payment confirmation recorded.");
      setConfPayeeId("");
      setConfRupees("");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Confirmation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title="Identity, GST & AA" back={back}>
      <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-4">
        <TabsList className="grid h-11 w-full grid-cols-5 rounded-xl bg-muted p-1">
          <TabsTrigger value="identity" className="rounded-lg text-xs">KYC</TabsTrigger>
          <TabsTrigger value="business" className="rounded-lg text-xs">GST</TabsTrigger>
          <TabsTrigger value="aa" className="rounded-lg text-xs">AA</TabsTrigger>
          <TabsTrigger value="schemes" className="rounded-lg text-xs">Schemes</TabsTrigger>
          <TabsTrigger value="family" className="rounded-lg text-xs">Family</TabsTrigger>
        </TabsList>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-24 w-full rounded-2xl" />
          </div>
        ) : (
          <>
            <TabsContent value="identity" className="mt-0 space-y-3">
              <Button
                type="button"
                className="h-11 w-full gap-2 rounded-xl active:scale-[0.98]"
                onClick={() => setDocDrawerOpen(true)}
              >
                <Plus className="size-4" /> Add KYC Document
              </Button>
              {docs.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">
                    No KYC documents submitted yet.
                  </CardContent>
                </Card>
              ) : (
                docs.map((d) => (
                  <Card key={d.id} className="border-border bg-card">
                    <CardContent className="flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <FileCheck2 className="size-4 shrink-0 text-primary" />
                          <span className="text-sm font-semibold uppercase">
                            {d.doc_type.replace(/_/g, " ")}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {d.name_on_document} · •••• {d.number_last4}
                        </p>
                        <Badge variant="secondary" className="text-xs capitalize">
                          {d.verification_status.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      {d.verification_status !== "simulated_verified" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-10 shrink-0 rounded-xl"
                          disabled={busy}
                          onClick={() => void handleVerifyDoc(d.id)}
                        >
                          Verify
                        </Button>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="business" className="mt-0 space-y-3">
              <Button
                type="button"
                className="h-11 w-full gap-2 rounded-xl active:scale-[0.98]"
                onClick={() => setBizDrawerOpen(true)}
              >
                <Plus className="size-4" /> Add Business / GSTIN
              </Button>
              {businesses.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">
                    No business profiles registered yet.
                  </CardContent>
                </Card>
              ) : (
                businesses.map((b) => (
                  <Card key={b.id} className="border-border bg-card">
                    <CardContent className="space-y-1.5 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <Building2 className="size-4 shrink-0 text-primary" />
                          <span className="truncate text-sm font-semibold">{b.legal_name}</span>
                        </div>
                        <Badge variant="outline" className="shrink-0 text-xs capitalize">
                          {b.constitution.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      {b.gstin && (
                        <p className="font-mono text-xs text-muted-foreground">GSTIN: {b.gstin}</p>
                      )}
                      {b.entity_pan_masked && (
                        <p className="font-mono text-xs text-muted-foreground">
                          PAN: {b.entity_pan_masked}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="aa" className="mt-0 space-y-3">
              <Button
                type="button"
                className="h-11 w-full gap-2 rounded-xl active:scale-[0.98]"
                disabled={busy}
                onClick={() => void handleCreateConsent()}
              >
                <ShieldCheck className="size-4" /> Request 90-Day AA Consent
              </Button>
              {consents.length === 0 ? (
                <Card className="border-border bg-card">
                  <CardContent className="py-6 text-center text-sm text-muted-foreground">
                    No Account Aggregator consents yet.
                  </CardContent>
                </Card>
              ) : (
                consents.map((c) => (
                  <Card key={c.id} className="border-border bg-card">
                    <CardContent className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold">{c.purpose}</p>
                          <p className="text-xs text-muted-foreground">
                            {c.fi_types.join(", ")} · {c.fip_ids.join(", ")}
                          </p>
                        </div>
                        <Badge variant="secondary" className="capitalize">
                          {c.status}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {c.status === "pending" && (
                          <Button
                            size="sm"
                            className="h-10 rounded-xl"
                            disabled={busy}
                            onClick={() => void handleApproveConsent(c.id)}
                          >
                            Approve
                          </Button>
                        )}
                        {c.status === "active" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-10 rounded-xl"
                              disabled={busy}
                              onClick={() => void handleFetchFi(c.id)}
                            >
                              Fetch FI Data
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              className="h-10 rounded-xl"
                              disabled={busy}
                              onClick={() => setRevokeConsentId(c.id)}
                            >
                              Revoke
                            </Button>
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="schemes" className="mt-0 space-y-3">
              {schemes.map((s) => (
                <Card key={s.scheme_id} className="border-border bg-card">
                  <CardContent className="space-y-1.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Landmark className="size-4 shrink-0 text-primary" />
                        <span className="text-sm font-semibold">{s.name}</span>
                      </div>
                      <Badge variant="outline" className="shrink-0 text-xs capitalize">
                        {s.category}
                      </Badge>
                    </div>
                    {s.benefit_summary && (
                      <p className="text-xs text-muted-foreground">{s.benefit_summary}</p>
                    )}
                    {s.eligibility_summary && (
                      <p className="flex items-center gap-1 text-xs text-primary">
                        <CheckCircle2 className="size-3.5 shrink-0" />
                        <span>{s.eligibility_summary}</span>
                      </p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </TabsContent>
            <TabsContent value="family" className="mt-0 space-y-3">
              {person && (
                <Card className="border-border bg-card">
                  <CardContent className="space-y-1 p-4 text-xs">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Home className="size-4 text-primary" />
                      <span>{person.full_name}</span>
                    </div>
                    <p className="font-mono text-muted-foreground">Person ID: {person.id}</p>
                    <p className="text-muted-foreground">KYC Level: {person.kyc_level} · Household: {person.household_id || "None"}</p>
                  </CardContent>
                </Card>
              )}
              <Card className="border-border bg-card">
                <CardContent className="p-4">
                  <form onSubmit={handleCreateHousehold} className="space-y-2.5">
                    <Label className="text-xs font-semibold">Create Household</Label>
                    <Input value={hhName} onChange={(e) => setHhName(e.target.value)} placeholder="Family Household Name" className="h-11 bg-background" />
                    <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">Create Household</Button>
                  </form>
                </CardContent>
              </Card>
              <Card className="border-border bg-card">
                <CardContent className="p-4">
                  <form onSubmit={handleCreateLink} className="space-y-2.5">
                    <Label className="text-xs font-semibold">Link Person</Label>
                    <Input required minLength={4} value={linkPersonId} onChange={(e) => setLinkPersonId(e.target.value)} placeholder="Target Person ID (per_...)" className="h-11 bg-background font-mono" />
                    <MobileSelect
                      ariaLabel="Relation"
                      value={linkRelation}
                      onValueChange={(v) => setLinkRelation(v as "spouse" | "parent" | "child" | "sibling" | "employer" | "co_partner")}
                      options={[
                        { value: "spouse", label: "Spouse" },
                        { value: "parent", label: "Parent" },
                        { value: "child", label: "Child" },
                        { value: "sibling", label: "Sibling" },
                        { value: "employer", label: "Employer" },
                        { value: "co_partner", label: "Co-partner" },
                      ]}
                    />
                    <Button type="submit" variant="outline" disabled={busy} className="h-11 w-full rounded-xl">Request Link</Button>
                  </form>
                </CardContent>
              </Card>
              <Card className="border-border bg-card">
                <CardContent className="p-4">
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (busy || !approveLinkId.trim()) return;
                      setBusy(true);
                      try {
                        await apiRequest(`/persons/links/${encodeURIComponent(approveLinkId.trim())}/approve`, { method: "POST" });
                        toast.success("Link approved.");
                        setApproveLinkId("");
                      } catch (err) {
                        toast.error(err instanceof ApiError ? err.message : "Could not approve link.");
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="space-y-2.5"
                  >
                    <Label className="text-xs font-semibold">Approve Incoming Link</Label>
                    <Input required minLength={4} value={approveLinkId} onChange={(e) => setApproveLinkId(e.target.value)} placeholder="Link ID (lnk_...)" className="h-11 bg-background font-mono" />
                    <Button type="submit" variant="outline" disabled={busy} className="h-11 w-full rounded-xl">Approve Link</Button>
                  </form>
                </CardContent>
              </Card>
              <Card className="border-border bg-card">
                <CardContent className="p-4">
                  <form onSubmit={handleCreateConfirmation} className="space-y-2.5">
                    <Label className="text-xs font-semibold">Confirm Cash/Peer Payment</Label>
                    <Input required minLength={4} value={confPayeeId} onChange={(e) => setConfPayeeId(e.target.value)} placeholder="Payee Person ID (per_...)" className="h-11 bg-background font-mono" />
                    <Input required inputMode="decimal" value={confRupees} onChange={(e) => setConfRupees(e.target.value)} placeholder="Amount (₹)" className="h-11 bg-background" />
                    <Button type="submit" variant="outline" disabled={busy} className="h-11 w-full rounded-xl">Record Confirmation</Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>
          </>
        )}
      </Tabs>

      {/* Add KYC Document Drawer */}
      <Drawer open={docDrawerOpen} onOpenChange={setDocDrawerOpen}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Add KYC Document</DrawerTitle>
            <DrawerDescription>
              Validated locally with Verhoeff / PAN rules before saving.
            </DrawerDescription>
          </DrawerHeader>
          <form onSubmit={handleAddDoc} className="space-y-3 px-4">
            <div className="space-y-1.5">
              <Label htmlFor="doc-type" className="text-xs">Document Type</Label>
              <MobileSelect
                id="doc-type"
                ariaLabel="Document Type"
                value={docType}
                onValueChange={(v) =>
                  setDocType(
                    v as "aadhaar_type_id" | "pan" | "voter_id" | "driving_licence" | "passport" | "birth_certificate",
                  )
                }
                options={[
                  { value: "aadhaar_type_id", label: "Aadhaar (12-digit Verhoeff)" },
                  { value: "pan", label: "PAN Card" },
                  { value: "voter_id", label: "Voter ID" },
                  { value: "driving_licence", label: "Driving Licence" },
                  { value: "passport", label: "Passport" },
                  { value: "birth_certificate", label: "Birth Certificate" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-num" className="text-xs">Document Number</Label>
              <Input
                id="doc-num"
                required
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder={docType === "pan" ? "ABCDE1234F" : "Document number"}
                className="h-11 bg-background"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-name" className="text-xs">Name on Document</Label>
              <Input
                id="doc-name"
                required
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                placeholder="Ravi Kumar"
                className="h-11 bg-background"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <Label htmlFor="doc-dob" className="text-xs">DOB on Doc</Label>
                <Input id="doc-dob" type="date" value={docDob} onChange={(e) => setDocDob(e.target.value)} className="h-11 bg-background" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-state" className="text-xs">Issuer State</Label>
                <Input id="doc-state" value={docIssuerState} onChange={(e) => setDocIssuerState(e.target.value)} placeholder="KA / MH" className="h-11 bg-background" />
              </div>
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
                {busy ? "Saving…" : "Save Document"}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      {/* Add Business / GST Drawer */}
      <Drawer open={bizDrawerOpen} onOpenChange={setBizDrawerOpen}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>Add Business Profile</DrawerTitle>
            <DrawerDescription>
              GSTIN check character and PAN format are validated automatically.
            </DrawerDescription>
          </DrawerHeader>
          <form onSubmit={handleAddBusiness} className="max-h-[65vh] space-y-3 overflow-y-auto px-4">
            <div className="space-y-1.5">
              <Label htmlFor="biz-name" className="text-xs">Legal Name</Label>
              <Input
                id="biz-name"
                required
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Ravi Kirana Store"
                className="h-11 bg-background"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-trade" className="text-xs">Trade Name (optional)</Label>
              <Input id="biz-trade" value={tradeName} onChange={(e) => setTradeName(e.target.value)} placeholder="Ravi Mart" className="h-11 bg-background" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-const" className="text-xs">Constitution</Label>
              <MobileSelect
                id="biz-const"
                ariaLabel="Constitution"
                value={constitution}
                onValueChange={(v) =>
                  setConstitution(
                    v as "proprietorship" | "partnership" | "private_limited" | "llp"
                  )
                }
                options={[
                  { value: "proprietorship", label: "Proprietorship" },
                  { value: "partnership", label: "Partnership" },
                  { value: "llp", label: "LLP" },
                  { value: "private_limited", label: "Private Limited" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-gstin" className="text-xs">GSTIN (optional)</Label>
              <Input
                id="biz-gstin"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="27ABCDE1234F1Z5"
                maxLength={15}
                className="h-11 bg-background font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="biz-pan" className="text-xs">Entity PAN (optional)</Label>
              <Input
                id="biz-pan"
                value={entityPan}
                onChange={(e) => setEntityPan(e.target.value.toUpperCase())}
                placeholder="ABCDE1234F"
                maxLength={10}
                className="h-11 bg-background font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <Label htmlFor="biz-udyam" className="text-xs">Udyam (optional)</Label>
                <Input id="biz-udyam" value={udyamNumber} onChange={(e) => setUdyamNumber(e.target.value.toUpperCase())} placeholder="UDYAM-KA-01-0000001" className="h-11 bg-background font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="biz-cin" className="text-xs">CIN (optional)</Label>
                <Input id="biz-cin" value={cin} onChange={(e) => setCin(e.target.value.toUpperCase())} placeholder="U12345KA2024PTC000001" className="h-11 bg-background font-mono" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="biz-state" className="text-xs">State</Label>
                <Input id="biz-state" value={bizState} onChange={(e) => setBizState(e.target.value)} placeholder="KA" className="h-11 bg-background" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="biz-mcc" className="text-xs">MCC</Label>
                <Input id="biz-mcc" maxLength={4} value={primaryMcc} onChange={(e) => setPrimaryMcc(e.target.value)} placeholder="5411" className="h-11 bg-background font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="biz-sales" className="text-xs">Monthly Sales (₹)</Label>
                <Input id="biz-sales" inputMode="decimal" value={monthlySalesRupees} onChange={(e) => setMonthlySalesRupees(e.target.value)} placeholder="50000" className="h-11 bg-background" />
              </div>
            </div>
            <DrawerFooter className="px-0 pt-2">
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl">
                {busy ? "Saving…" : "Save Business"}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>

      <Drawer open={Boolean(fiData)} onOpenChange={(o) => { if (!o) setFiData(null); }}>
        <DrawerContent className="mx-auto max-w-[430px] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <DrawerHeader className="text-left">
            <DrawerTitle>AA Financial Information</DrawerTitle>
            <DrawerDescription>Fetched under active consent ({fiData?.mode})</DrawerDescription>
          </DrawerHeader>
          <div className="space-y-2 px-4 text-sm">
            <div className="flex justify-between rounded-xl border border-border bg-card p-3">
              <span className="text-muted-foreground">Linked Accounts</span>
              <strong>{fiData?.accounts ?? 0}</strong>
            </div>
            <div className="flex justify-between rounded-xl border border-border bg-card p-3">
              <span className="text-muted-foreground">Fetched Entries</span>
              <strong>{fiData?.entries ?? 0}</strong>
            </div>
          </div>
          <DrawerFooter>
            <Button className="h-11 w-full rounded-xl" onClick={() => setFiData(null)}>Done</Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      <ConfirmDrawer
        open={Boolean(revokeConsentId)}
        onOpenChange={(open) => { if (!open) setRevokeConsentId(null); }}
        title="Revoke AA Consent?"
        description="Financial institutions will no longer be able to fetch data under this consent."
        confirmLabel="Revoke consent"
        destructive
        busy={busy}
        onConfirm={confirmRevokeConsent}
      />
    </Screen>
  );
}
