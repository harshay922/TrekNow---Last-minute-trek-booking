import { useState } from "react";
import { toast } from "sonner";
import { Copy, Globe, Instagram, Mail, MessageCircle, Phone } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { telLink, waLink, whatsappMessage } from "@/lib/format";
import type { Organizer, TrekEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

const NA = "Not publicly available";

function copy(text: string, what: string) {
  navigator.clipboard.writeText(text).then(() => toast.success(`${what} copied`), () => toast.error("Copy failed"));
}

export default function ContactPanel({ e, o }: { e: TrekEvent; o: Organizer | null }) {
  const [people, setPeople] = useState(2);
  const [msg, setMsg] = useState(() => whatsappMessage(e, 2, e.departure_cities[0] ?? null));
  const setCount = (n: number) => { setPeople(n); setMsg(whatsappMessage(e, n, e.departure_cities[0] ?? null)); };
  const phone = o?.phone ?? null;
  const wa = o?.whatsapp ?? null;
  const row = "flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm";
  const verified = o?.verification_status === "verified";

  return (
    <div className="space-y-4" data-testid="contact-panel">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">Message the organizer</p>
        <div className="mt-2 flex gap-1.5">
          {[1, 2, 4, 6].map((n) => (
            <button key={n} onClick={() => setCount(n)} className={cn("rounded-full border px-3 py-1 text-xs font-medium", people === n ? "border-primary bg-primary text-primary-foreground" : "hover:bg-secondary")} data-testid={`contact-people-${n}`}>
              {n === 6 ? "6+" : n} {n === 1 ? "person" : "people"}
            </button>
          ))}
        </div>
        <Textarea value={msg} onChange={(ev) => setMsg(ev.target.value)} rows={6} maxLength={1000} className="mt-2 text-sm" data-testid="contact-message-textarea" />
        <div className="mt-2 grid grid-cols-2 gap-2">
          {wa ? (
            <a href={waLink(wa, msg)} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants(), "rounded-full bg-[#1F8F4E] text-white hover:bg-[#187540]")} data-testid="contact-whatsapp-now-button"><MessageCircle className="size-4" />WhatsApp Now</a>
          ) : (
            <Button disabled className="rounded-full" title="No public WhatsApp number found" data-testid="contact-whatsapp-now-button"><MessageCircle className="size-4" />WhatsApp n/a</Button>
          )}
          <Button variant="outline" className="rounded-full" onClick={() => copy(msg, "Message")} data-testid="contact-copy-message-button"><Copy className="size-4" />Copy message</Button>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Nothing is sent automatically — WhatsApp opens with your edited message for you to send.</p>
      </div>

      <div className="space-y-2">
        <div className={row}>
          <span className="flex min-w-0 items-center gap-2"><Phone className="size-4 shrink-0 text-primary" /><span className="truncate" data-testid="contact-phone-value">{phone ?? NA}</span></span>
          {phone && <span className="flex gap-1">
            <a href={telLink(phone)} className={cn(buttonVariants({ size: "sm" }), "rounded-full")} data-testid="contact-call-now-button">Call Now</a>
            <Button size="icon-sm" variant="ghost" onClick={() => copy(phone, "Phone number")} aria-label="Copy phone number" data-testid="contact-copy-phone-button"><Copy className="size-3.5" /></Button>
          </span>}
        </div>
        <div className={row}>
          <span className="flex min-w-0 items-center gap-2"><Mail className="size-4 shrink-0 text-primary" /><span className="truncate" data-testid="contact-email-value">{o?.email ?? NA}</span></span>
          {o?.email && <span className="flex gap-1">
            <a href={`mailto:${o.email}?subject=${encodeURIComponent(`Enquiry: ${e.name} (${e.start_date})`)}&body=${encodeURIComponent(msg)}`} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")} data-testid="contact-email-organizer-button">Email</a>
            <Button size="icon-sm" variant="ghost" onClick={() => copy(o.email!, "Email address")} aria-label="Copy email address" data-testid="contact-copy-email-button"><Copy className="size-3.5" /></Button>
          </span>}
        </div>
        <div className={row}>
          <span className="flex min-w-0 items-center gap-2"><Instagram className="size-4 shrink-0 text-primary" /><span className="truncate">{o?.instagram_handle ? `@${o.instagram_handle}` : NA}</span></span>
          {o?.instagram_url && <a href={o.instagram_url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")} data-testid="contact-open-instagram-button">Open Instagram</a>}
        </div>
        <div className={row}>
          <span className="flex min-w-0 items-center gap-2"><Globe className="size-4 shrink-0 text-primary" /><span className="truncate">{o?.website?.replace(/^https?:\/\/(www\.)?/, "") ?? NA}</span></span>
          {o?.website && <a href={o.website} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")} data-testid="contact-visit-website-button">Visit Website</a>}
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground" data-testid="contact-source-note">
        {verified ? "Contact details verified by a TrekNow admin." : "Contact details auto-extracted from the organizer's own website"}
        {o?.contact_source_url && <> (<a href={o.contact_source_url} target="_blank" rel="noopener noreferrer" className="underline">source</a>)</>}.
        Instagram posts are not read (they require login); only the public profile link is shown.
      </p>
    </div>
  );
}
