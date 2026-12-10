import type { AvailabilityStatus, TrekEvent } from "./types";

export const STATUS_META: Record<AvailabilityStatus, { label: string; cls: string; dot: string }> = {
  available: { label: "Available", cls: "bg-[#E8F5E9] text-[#1B5E20] dark:bg-[#1B5E20]/30 dark:text-[#A5D6A7]", dot: "bg-[#2E7D32]" },
  limited: { label: "Limited Seats", cls: "bg-[#FFF3E0] text-[#B34700] dark:bg-[#E65100]/25 dark:text-[#FFCC80]", dot: "bg-[#E65100]" },
  sold_out: { label: "Sold Out", cls: "bg-[#FFEBEE] text-[#C62828] dark:bg-[#C62828]/25 dark:text-[#FF8A80]", dot: "bg-[#C62828]" },
  contact_to_confirm: { label: "Contact to Confirm", cls: "bg-[#ECEFF1] text-[#37474F] dark:bg-white/10 dark:text-[#CFD8DC]", dot: "bg-[#607D8B]" },
  cancelled: { label: "Cancelled", cls: "bg-[#E0E0E0] text-[#424242] line-through dark:bg-white/10 dark:text-[#BDBDBD]", dot: "bg-[#757575]" },
};

export const FALLBACK_IMAGES = [
  "https://images.unsplash.com/photo-1750766514909-67a9f1c2023b?crop=entropy&cs=srgb&fm=jpg&q=70&w=1200",
  "https://images.unsplash.com/photo-1750766515250-041d45e76021?crop=entropy&cs=srgb&fm=jpg&q=70&w=1200",
  "https://images.unsplash.com/photo-1750766514691-d3f94f7bc024?crop=entropy&cs=srgb&fm=jpg&q=70&w=1200",
  "https://images.unsplash.com/photo-1692626453173-7af2d5b64426?crop=entropy&cs=srgb&fm=jpg&q=70&w=1200",
];
export const HERO_IMAGE =
  "https://images.unsplash.com/photo-1750766514909-67a9f1c2023b?crop=entropy&cs=srgb&fm=jpg&q=80&w=2000";

export function fallbackImage(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return FALLBACK_IMAGES[h % FALLBACK_IMAGES.length];
}

export const inr = (n: number | null | undefined) =>
  n == null ? null : `₹${Math.round(n).toLocaleString("en-IN")}`;

function parseLocal(d: string): Date {
  // "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" — organizer times are already IST wall-clock.
  const [date, time] = d.split("T");
  const [y, m, day] = date.split("-").map(Number);
  const [hh, mm] = (time ?? "00:00").split(":").map(Number);
  return new Date(y, m - 1, day, hh || 0, mm || 0);
}

export const fmtDate = (d: string) =>
  parseLocal(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
export const fmtDateLong = (d: string) =>
  parseLocal(d).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const fmtDateTime = (d: string) =>
  parseLocal(d).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function ago(iso: string | null): string {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export const telLink = (p: string) => `tel:${p.replace(/\s/g, "")}`;
export const waLink = (p: string, text?: string) =>
  `https://wa.me/${p.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

export function whatsappMessage(e: TrekEvent, travellers: number, city: string | null): string {
  const day = parseLocal(e.start_date).toLocaleDateString("en-IN", { weekday: "long" });
  const date = parseLocal(e.start_date).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const from = city ?? e.departure_cities[0] ?? null;
  return `Hi, I found your ${e.name} on TrekNow. I am interested in joining your trek on ${day}, ${date}${from ? `, from ${from}` : ""}. Are seats available for ${travellers} ${travellers === 1 ? "person" : "people"}? Please confirm the price, pickup location and booking process. Thank you.`;
}

export const dateRangeLabel = (e: TrekEvent) =>
  e.end_date !== e.start_date ? `${fmtDate(e.start_date)} → ${fmtDate(e.end_date)}` : fmtDate(e.start_date);
