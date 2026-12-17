/**
 * Integer paise <-> INR formatting helpers.
 * All monetary amounts from/to the backend are integer paise (e.g. 20000 = ₹200.00).
 */

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPaise(paise: number): string {
  return inrFormatter.format(paise / 100);
}

/**
 * Parses a user-entered rupee string (e.g. "250", "250.5", "250.50") into integer paise
 * using string arithmetic (zero floating-point drift). Returns null if invalid or <= 0.
 */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.trim().replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;

  const [wholePart, fracPart = ""] = cleaned.split(".");
  const whole = Number.parseInt(wholePart, 10);
  const paise = Number.parseInt(fracPart.padEnd(2, "0"), 10);
  const total = whole * 100 + paise;
  if (!Number.isSafeInteger(total) || total <= 0) return null;
  return total;
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
