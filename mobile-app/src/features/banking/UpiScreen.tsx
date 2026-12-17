import { useEffect, useRef, useState } from "react";
import { Camera, Flashlight, ImagePlus } from "lucide-react";
import decodeQr from "jsqr";
import { toDataURL } from "qrcode";
import { toast } from "sonner";
import { ConfirmDrawer } from "@/components/mobile/ConfirmDrawer";
import { MobileSelect } from "@/components/mobile/MobileSelect";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import type { AccountInfo } from "@/types/api";
import type { UpiHandleInfo, UpiQrParsed, UpiQrPayload, UpiResolution } from "@/types/banking";
import {
  AccountSelect,
  ActionForm,
  AmountField,
  ErrorBanner,
  LoadState,
  Screen,
  accountLabel,
  amountFrom,
  errorText,
  fieldClassName,
  notifyBankingChange,
  textField,
  useBankData,
} from "./controls";
import { androidExport, exportOnAndroid, saveFile } from "./export";
import { PaymentReview, type Payment } from "./PaymentReview";

type TorchTrack = Omit<MediaStreamTrack, "getCapabilities"> & { getCapabilities(): MediaTrackCapabilities & { torch?: boolean } };

function decodeImage(source: CanvasImageSource, width: number, height: number, canvas: HTMLCanvasElement) {
  const reduction = Math.max(1, width / 960, height / 960);
  canvas.width = width / reduction;
  canvas.height = height / reduction;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("The image could not be read.");
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const data = context.getImageData(0, 0, canvas.width, canvas.height);
  return decodeQr(data.data, data.width, data.height)?.data;
}

function Scanner({ resolve }: { resolve: (uri: string) => Promise<void> }) {
  const video = useRef<HTMLVideoElement>(null);
  const resolver = useRef(resolve);
  resolver.current = resolve;
  const [scan, setScan] = useState(false);
  const [error, setError] = useState("");
  const [track, setTrack] = useState<TorchTrack>();
  const [torch, setTorch] = useState(false);

  useEffect(() => {
    if (!scan) return;
    let active = true;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    const canvas = document.createElement("canvas");
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access is unavailable here. Import a QR image or enter the Kama VPA.");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
        if (!active || !video.current) {
          stream.getTracks().forEach(item => item.stop());
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
        if (!active) return;
        setTrack(stream.getVideoTracks()[0] as TorchTrack);
        timer = window.setInterval(() => {
          const element = video.current;
          if (!element?.videoWidth) return;
          try {
            const uri = decodeImage(element, element.videoWidth, element.videoHeight, canvas);
            if (!uri) return;
            window.clearInterval(timer);
            setScan(false);
            void resolver.current(uri).catch(cause => setError(errorText(cause)));
          } catch (cause) {
            setScan(false);
            setError(errorText(cause));
          }
        }, 230);
      } catch (cause) {
        if (!active) return;
        setScan(false);
        setError(cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "SecurityError")
          ? "Camera permission is off. Allow camera access in your app or browser settings, or import a QR image."
          : errorText(cause));
      }
    }
    const stopWhenHidden = () => { if (document.hidden) setScan(false); };
    document.addEventListener("visibilitychange", stopWhenHidden);
    void start();
    return () => {
      active = false;
      window.clearInterval(timer);
      stream?.getTracks().forEach(item => item.stop());
      setTrack(undefined);
      setTorch(false);
      document.removeEventListener("visibilitychange", stopWhenHidden);
    };
  }, [scan]);

  async function importImage(file?: File) {
    if (!file) return;
    setScan(false);
    setError("");
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const uri = decodeImage(bitmap, bitmap.width, bitmap.height, document.createElement("canvas"));
        if (!uri) throw new Error("No readable QR code was found in this image.");
        await resolve(uri);
      } finally { bitmap.close(); }
    } catch (cause) { setError(errorText(cause)); }
  }

  return (
    <div className="flex flex-col gap-3.5">
      {scan && (
        <div className="relative aspect-[4/3] w-full max-w-md overflow-hidden rounded-2xl bg-secondary">
          <video ref={video} playsInline muted className="h-full w-full object-cover" />
          <div aria-hidden className="pointer-events-none absolute inset-[16%_22%] rounded-2xl border-2 border-primary-foreground shadow-[0_0_0_100vw_rgba(0,0,0,0.35)]" />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11 rounded-xl" onClick={() => { setError(""); setScan(!scan); }}>
          <Camera className="size-4" /> {scan ? "Stop camera" : "Scan with camera"}
        </Button>
        {track?.getCapabilities?.().torch && (
          <Button
            aria-pressed={torch}
            variant="outline"
            className="h-11 rounded-xl"
            onClick={async () => {
              try {
                await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
                setTorch(!torch);
              } catch (cause) { setError(errorText(cause)); }
            }}
          >
            <Flashlight className="size-4" /> Flashlight
          </Button>
        )}
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3 py-2 text-sm font-medium focus-within:ring-2 focus-within:ring-ring">
          <ImagePlus size={16} /> Import QR image
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={event => {
              void importImage(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
        </label>
      </div>
      {error && <ErrorBanner message={error} />}
    </div>
  );
}

export function UpiScreen({ activity }: { activity: (entry?: number) => void }) {
  const accounts = useBankData<AccountInfo[]>("/accounts");
  const [mode, setMode] = useState<"pay" | "receive" | "lite">("pay");
  const [recipient, setRecipient] = useState<(UpiResolution & { amount?: number | null; note?: string | null })>();
  const [payment, setPayment] = useState<Payment>();
  const active = (accounts.data ?? []).filter(item => item.status === "active");

  async function readQr(uri: string) {
    const parsed = await apiRequest<UpiQrParsed>("/upi/qr/parse", { method: "POST", body: { uri } });
    const identity = await apiRequest<UpiResolution>(`/upi/resolve?vpa=${encodeURIComponent(parsed.vpa)}`);
    setRecipient({ ...identity, amount: parsed.amount, note: parsed.note });
  }

  if (payment) return <PaymentReview payment={payment} back={() => setPayment(undefined)}
    done={() => { setPayment(undefined); setRecipient(undefined); }} activity={activity} />;
  return <Screen title={mode === "pay" ? "Scan & Pay" : mode === "receive" ? "Receive money" : "UPI Lite & Circle"}>
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">Kama @kama addresses work within the sandbox.</p>
      <div className="kama-segments grid grid-cols-3 gap-1 rounded-full bg-muted p-1">
        <Button aria-pressed={mode === "pay"} className="h-11 rounded-xl" variant={mode === "pay" ? "default" : "outline"} onClick={() => setMode("pay")}>Pay</Button>
        <Button aria-pressed={mode === "receive"} className="h-11 rounded-xl" variant={mode === "receive" ? "default" : "outline"} onClick={() => setMode("receive")}>Receive</Button>
        <Button aria-pressed={mode === "lite"} className="h-11 rounded-xl" variant={mode === "lite" ? "default" : "outline"} onClick={() => setMode("lite")}>Lite & Circle</Button>
      </div>
      {!accounts.data ? <LoadState error={accounts.error} reload={accounts.reload} /> : mode === "receive"
        ? <Receive accounts={active} />
        : mode === "lite"
        ? <LiteAndCircle accounts={active} />
        : recipient ? <ActionForm label="Review UPI payment" submit={form => {
          const amount = amountFrom(form);
          const from_account_id = Number(form.get("account"));
          const description = textField(form, "description") || null;
          setPayment({
            title: "Kama UPI payment", path: "/upi/pay", amount,
            recipient: [recipient.full_name || `@${recipient.username}`, recipient.vpa].join(" · "),
            source: accountLabel(active, from_account_id), details: description ?? undefined,
            body: { from_account_id, vpa: recipient.vpa, amount, description },
            challenge: { operation: "upi_pay", from_account_id, vpa: recipient.vpa, amount },
          });
        }}>
          <div className="rounded-2xl border border-border bg-card p-3.5">
            <h2 className="text-base font-semibold">{recipient.full_name || recipient.username}</h2>
            <p className="font-mono text-xs text-muted-foreground">{recipient.vpa}</p>
            <Button variant="ghost" type="button" className="mt-1 h-9 px-2 text-xs text-primary" onClick={() => setRecipient(undefined)}>Change recipient</Button>
          </div>
          <AccountSelect accounts={active} label="Pay from" />
          <AmountField value={recipient.amount} />
          <label className="flex flex-col gap-1.5 text-sm font-medium">Description<input name="description" defaultValue={recipient.note ?? ""} maxLength={255} className={fieldClassName} /></label>
        </ActionForm> : <>
          <Scanner resolve={readQr} />
          <ActionForm label="Find recipient" submit={async form => {
            const vpa = textField(form, "vpa").toLowerCase();
            setRecipient(await apiRequest<UpiResolution>(`/upi/resolve?vpa=${encodeURIComponent(vpa)}`));
          }}>
            <label className="flex flex-col gap-1.5 text-sm font-medium">Kama VPA<input name="vpa" placeholder="name@kama" autoCapitalize="none" inputMode="email" required minLength={7} maxLength={54} className={fieldClassName} /></label>
          </ActionForm>
        </>}
    </div>
  </Screen>;
}

function Receive({ accounts }: { accounts: AccountInfo[] }) {
  const handles = useBankData<UpiHandleInfo[]>("/upi/handles");
  const [edit, setEdit] = useState(false);
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const active = handles.data?.filter(item => item.status === "active") ?? [];

  async function change(id: number, remove: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest(`/upi/handles/${id}${remove ? "" : "/primary"}`, { method: remove ? "DELETE" : "PATCH" });
      setImage("");
      handles.reload();
      toast.success(remove ? "Kama address deleted." : "Primary address updated.");
    } catch (cause) { toast.error(errorText(cause)); }
    finally { setBusy(false); }
  }

  if (!handles.data) return <LoadState error={handles.error} reload={handles.reload} />;
  return <div className="flex flex-col gap-4">
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-4">{active.map(handle => <li key={handle.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div><strong>{handle.vpa}</strong>{handle.is_primary && <p className="text-xs text-muted-foreground">Primary address</p>}</div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11 rounded-xl" onClick={async () => {
          try { await navigator.clipboard.writeText(handle.vpa); toast.success("Address copied."); }
          catch (cause) { toast.error(errorText(cause)); }
        }}>Copy</Button>
        {!handle.is_primary && <Button variant="outline" className="h-11 rounded-xl" disabled={busy} onClick={() => change(handle.id, false)}>Set primary</Button>}
        <Button variant="destructive" className="h-11 rounded-xl" disabled={busy} onClick={() => setConfirmDeleteId(handle.id)}>Delete</Button>
      </div>
    </li>)}</ul>
    {edit || !active.length ? <ActionForm label="Create address" submit={async form => {
      await apiRequest("/upi/handles", { method: "POST", body: {
        account_id: Number(form.get("account")), vpa: textField(form, "vpa"), is_primary: !active.length,
      } });
      setEdit(false);
      notifyBankingChange();
    }}>
      <AccountSelect accounts={accounts} />
      <label className="flex flex-col gap-1.5 text-sm font-medium">New address<input name="vpa" placeholder="name@kama" required autoCapitalize="none" className={fieldClassName} /></label>
    </ActionForm> : <Button variant="outline" className="h-11 rounded-xl" onClick={() => setEdit(true)}>Add an address</Button>}
    {active.length > 0 && <ActionForm label="Generate payment QR" submit={async form => {
      const amount = textField(form, "amount") ? amountFrom(form) : null;
      const payload = await apiRequest<UpiQrPayload>("/upi/qr", { method: "POST", body: { vpa: textField(form, "vpa"), amount } });
      setImage(await toDataURL(payload.uri, { width: 480, margin: 3 }));
    }}>
      <label className="flex flex-col gap-1.5 text-sm font-medium">QR address<MobileSelect ariaLabel="QR address" name="vpa" defaultValue={active.find(h => h.is_primary)?.vpa ?? active[0]?.vpa} options={active.map(h => ({ value: h.vpa, label: h.vpa }))} /></label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">Request amount (optional)<input inputMode="decimal" name="amount" className={fieldClassName} /></label>
    </ActionForm>}
    {image && <>
      <img className="aspect-square w-full max-w-60 rounded-2xl border border-border bg-card p-2" src={image} alt="Kama payment QR code" />
      <Button variant="outline" className="h-11 rounded-xl" onClick={async () => {
        try { await saveFile(await (await fetch(image)).blob(), "kama-payment.png"); toast.success("QR image saved."); }
        catch (cause) { toast.error(errorText(cause)); }
      }}>Save QR image</Button>
      {(androidExport || typeof navigator.share === "function") && <Button variant="outline" className="h-11 rounded-xl" onClick={async () => {
        try {
          const blob = await (await fetch(image)).blob();
          if (androidExport) {
            await exportOnAndroid(blob, "kama-payment.png", true);
            return;
          }
          const file = new File([blob], "kama-payment.png", { type: "image/png" });
          if (!navigator.canShare?.({ files: [file] })) throw new Error("Image sharing is unavailable. Save the QR image to share it.");
          await navigator.share({ files: [file], title: "Kama payment QR" });
        } catch (cause) {
          if (!(cause instanceof DOMException && cause.name === "AbortError")) toast.error(errorText(cause));
        }
      }}>Share QR image</Button>}
    </>}
    <ConfirmDrawer
      open={confirmDeleteId !== null}
      onOpenChange={open => { if (!open) setConfirmDeleteId(null); }}
      title="Delete Kama address?"
      description="People will no longer be able to pay this @kama address."
      confirmLabel="Delete address"
      destructive
      busy={busy}
      onConfirm={async () => {
        if (confirmDeleteId === null) return;
        await change(confirmDeleteId, true);
        setConfirmDeleteId(null);
      }}
    />
  </div>;
}

function LiteAndCircle({ accounts }: { accounts: AccountInfo[] }) {
  const [circleId, setCircleId] = useState("");
  return (
    <div className="flex flex-col gap-5">
      <ActionForm
        label="Top up UPI Lite"
        submit={async form => {
          const res = await apiRequest<{ lite_balance: number }>("/upi/lite/topup", {
            method: "POST",
            body: { account_id: Number(form.get("account")), amount: amountFrom(form) },
          });
          toast.success(`UPI Lite balance: ₹${(res.lite_balance / 100).toFixed(2)}`);
          notifyBankingChange();
        }}
      >
        <AccountSelect accounts={accounts} label="Source account" />
        <AmountField label="Top-up amount (₹)" />
      </ActionForm>

      <ActionForm
        label="Pay via UPI Lite"
        submit={async form => {
          const res = await apiRequest<{ lite_balance: number }>("/upi/lite/pay", {
            method: "POST",
            body: {
              account_id: Number(form.get("account")),
              vpa: textField(form, "vpa"),
              amount: amountFrom(form),
            },
          });
          toast.success(`Paid via UPI Lite. Remaining: ₹${(res.lite_balance / 100).toFixed(2)}`);
          notifyBankingChange();
        }}
      >
        <AccountSelect accounts={accounts} label="Lite account" />
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Merchant / Recipient VPA
          <input name="vpa" required placeholder="chai@okaxis" autoCapitalize="none" className={fieldClassName} />
        </label>
        <AmountField label="Amount (₹)" />
      </ActionForm>

      <ActionForm
        label="Refund UPI Lite to bank"
        submit={async form => {
          const res = await apiRequest<{ refunded: number }>("/upi/lite/refund", {
            method: "POST",
            body: { account_id: Number(form.get("account")) },
          });
          toast.success(`Refunded ₹${(res.refunded / 100).toFixed(2)} back to account.`);
          notifyBankingChange();
        }}
      >
        <AccountSelect accounts={accounts} label="Account to refund" />
      </ActionForm>

      <ActionForm
        label="Create UPI Circle delegation"
        submit={async form => {
          const res = await apiRequest<{ id: string }>("/upi/circle", {
            method: "POST",
            body: {
              account_id: Number(form.get("account")),
              secondary_username: textField(form, "secondary"),
              per_tx_limit: amountFrom(form, "per_tx"),
              total_limit: amountFrom(form, "total"),
            },
          });
          setCircleId(res.id);
          toast.success(`UPI Circle created: ${res.id}`);
        }}
      >
        <AccountSelect accounts={accounts} label="Primary account" />
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Delegate username
          <input name="secondary" required minLength={3} placeholder="family_member" autoCapitalize="none" className={fieldClassName} />
        </label>
        <AmountField name="per_tx" label="Per-transaction limit (₹)" />
        <AmountField name="total" label="Total limit (₹)" />
      </ActionForm>

      <ActionForm
        label="Pay using UPI Circle"
        submit={async form => {
          const id = textField(form, "delegation_id");
          await apiRequest(`/upi/circle/${encodeURIComponent(id)}/pay`, {
            method: "POST",
            body: { vpa: textField(form, "vpa"), amount: amountFrom(form) },
          });
          toast.success("UPI Circle payment completed.");
          notifyBankingChange();
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Delegation ID
          <input name="delegation_id" required value={circleId} onChange={e => setCircleId(e.target.value)} placeholder="circ_..." className={fieldClassName} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Recipient VPA
          <input name="vpa" required placeholder="grocer@okicici" autoCapitalize="none" className={fieldClassName} />
        </label>
        <AmountField label="Amount (₹)" />
      </ActionForm>
    </div>
  );
}
