import { Link } from "react-router-dom";
import { toast } from "sonner";
import { BadgeCheck, Bus, CalendarDays, Clock, ExternalLink, Heart, Instagram, Mail, MapPin, MessageCircle, Moon, Phone, Ticket, UtensilsCrossed } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useSaveTrek } from "@/hooks/useMe";
import { toggleCompare, useCompare } from "@/lib/compare";
import { ago, dateRangeLabel, fallbackImage, fmtDateTime, inr, STATUS_META, telLink, waLink, whatsappMessage } from "@/lib/format";
import type { AvailabilityStatus, TrekEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

export function StatusBadge({ status, className }: { status: AvailabilityStatus; className?: string }) {
  const m = STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", m.cls, className)} data-testid={`status-badge-${status}`}>
      <span className={cn("size-1.5 rounded-full", m.dot)} aria-hidden />
      {m.label}
    </span>
  );
}

const iconBtn = "h-8 gap-1.5 rounded-full px-3 text-xs";

export function ContactButtons({ e, compact }: { e: TrekEvent; compact?: boolean }) {
  const o = e.organizer;
  const phone = o?.phone ?? null;
  const wa = o?.whatsapp ?? null;
  const items = [
    { key: "call", label: "Call", icon: Phone, href: phone ? telLink(phone) : null, title: phone ?? "Phone not publicly available" },
    { key: "whatsapp", label: "WhatsApp", icon: MessageCircle, href: wa ? waLink(wa, whatsappMessage(e, 2, e.departure_cities[0] ?? null)) : null, title: wa ? "WhatsApp organizer" : "WhatsApp not publicly available" },
    { key: "instagram", label: "Instagram", icon: Instagram, href: o?.instagram_url ?? null, title: o?.instagram_url ? `@${o.instagram_handle}` : "Instagram not publicly available" },
    { key: "email", label: "Email", icon: Mail, href: o?.email ? `mailto:${o.email}?subject=${encodeURIComponent(`Enquiry: ${e.name} on ${e.start_date}`)}` : null, title: o?.email ?? "Email not publicly available" },
  ];
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map(({ key, label, icon: Icon, href, title }) =>
        href ? (
          <a key={key} href={href} target={key === "call" || key === "email" ? undefined : "_blank"} rel="noopener noreferrer" title={title}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), iconBtn)} data-testid={`trek-${key}-button-${e.id}`}>
            <Icon className="size-3.5" />{!compact && label}
          </a>
        ) : (
          <Button key={key} variant="outline" size="sm" disabled title={title} className={iconBtn} data-testid={`trek-${key}-button-${e.id}`}>
            <Icon className="size-3.5" />{!compact && label}
          </Button>
        ),
      )}
    </div>
  );
}

function SaveButton({ e, overlay }: { e: TrekEvent; overlay?: boolean }) {
  const { isSaved, toggle } = useSaveTrek();
  const saved = isSaved(e.id);
  return (
    <button
      type="button"
      onClick={(ev) => { ev.preventDefault(); toggle(e.id); }}
      aria-label={saved ? "Remove from saved" : "Save trek"}
      data-testid={`trek-save-button-${e.id}`}
      className={cn("grid size-9 place-items-center rounded-full transition-transform duration-150 active:scale-90",
        overlay ? "bg-white/90 text-[#1A2E24] shadow hover:scale-105" : "border hover:bg-secondary")}
    >
      <Heart className={cn("size-4", saved && "fill-[#E76F51] text-[#E76F51]")} />
    </button>
  );
}

function CompareToggle({ e }: { e: TrekEvent }) {
  const ids = useCompare();
  const on = ids.includes(e.id);
  return (
    <label className="flex cursor-pointer items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1.5 text-xs font-medium text-[#1A2E24] shadow" data-testid={`trek-compare-toggle-${e.id}`}>
      <Checkbox checked={on} onCheckedChange={() => { if (!toggleCompare(e.id)) toast.info("You can compare up to 4 treks."); }} />
      Compare
    </label>
  );
}

function Meta({ e }: { e: TrekEvent }) {
  return (
    <div className="grid gap-1.5 text-[13px] text-muted-foreground">
      <span className="flex items-center gap-1.5"><CalendarDays className="size-3.5" />{dateRangeLabel(e)}{e.departure_datetime && <> · departs {fmtDateTime(e.departure_datetime).split(", ").slice(-1)}</>}</span>
      <span className="flex items-center gap-1.5"><MapPin className="size-3.5" />
        {e.departure_cities.length ? `From ${e.departure_cities.join(", ")}` : "Meet at base / self travel"}
        {e.pickup_locations.length > 0 && ` · ${e.pickup_locations.slice(0, 3).join(", ")}`}
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {e.duration && <span className="flex items-center gap-1"><Clock className="size-3.5" />{e.duration}</span>}
        {e.overnight && !/overnight/i.test(e.duration ?? "") && <span className="flex items-center gap-1"><Moon className="size-3.5" />Overnight</span>}
        {e.transport && <span className="flex items-center gap-1"><Bus className="size-3.5" />Transport {e.transport.toLowerCase()}</span>}
        {e.meals_included && <span className="flex items-center gap-1"><UtensilsCrossed className="size-3.5" />Meals</span>}
      </span>
    </div>
  );
}

function Price({ e }: { e: TrekEvent }) {
  return e.price != null ? (
    <div className="text-right"><div className="font-heading text-xl font-bold text-primary" data-testid={`trek-price-${e.id}`}>{inr(e.price)}</div><div className="text-[11px] text-muted-foreground">per person{e.price_options.length > 1 ? ", from" : ""}</div></div>
  ) : (
    <div className="text-right text-xs text-muted-foreground" data-testid={`trek-price-${e.id}`}>Price not listed</div>
  );
}

export function TrekCard({ e, index = 0 }: { e: TrekEvent; index?: number }) {
  return (
    <article className="group flex animate-rise flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-xl"
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }} data-testid={`trek-card-${e.id}`}>
      <Link to={`/trek/${e.id}`} className="relative block aspect-[16/10] overflow-hidden bg-muted" data-testid={`trek-card-image-link-${e.id}`}>
        <img src={e.image_url || fallbackImage(e.id)} alt={e.name} loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-105"
          onError={(ev) => { ev.currentTarget.src = fallbackImage(e.id); }} />
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2" onClick={(ev) => ev.preventDefault()}>
          <CompareToggle e={e} />
          <SaveButton e={e} overlay />
        </div>
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
          <StatusBadge status={e.availability_status} className="shadow-sm" />
          {e.difficulty && <span className="rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-[#1A2E24]">{e.difficulty}</span>}
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link to={`/trek/${e.id}`} className="line-clamp-2 font-heading text-[17px] font-medium leading-snug hover:text-primary" data-testid={`trek-card-title-${e.id}`}>{e.name}</Link>
            <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <span className="truncate font-medium text-foreground/80">{e.organizer_name}</span>
              {e.organizer?.verification_status === "verified" && <BadgeCheck className="size-3.5 text-primary" />}
              <span>· {e.region}</span>
            </div>
          </div>
          <Price e={e} />
        </div>
        <Meta e={e} />
        {e.conflicts.length > 0 && <p className="rounded-lg bg-[#FFF3E0] px-2.5 py-1.5 text-xs text-[#B34700] dark:bg-[#E65100]/20 dark:text-[#FFCC80]">Needs confirmation: {e.conflicts[0]}</p>}
        <div className="mt-auto space-y-3 pt-1">
          <ContactButtons e={e} />
          <div className="flex items-center gap-2">
            <Link to={`/trek/${e.id}`} className={cn(buttonVariants({ size: "sm" }), "h-9 flex-1 rounded-full")} data-testid={`trek-view-details-button-${e.id}`}>View Details</Link>
            {e.booking_url && (
              <a href={e.booking_url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "sm" }), "h-9 flex-1 rounded-full bg-sunset text-[#1A2E24] hover:bg-[#E76F51] hover:text-white")} data-testid={`trek-book-now-button-${e.id}`}>
                <Ticket className="size-3.5" />Book Now
              </a>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Checked {ago(e.last_checked_at)}</span>
            <a href={e.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-primary" data-testid={`trek-source-link-${e.id}`}>
              View Original Source <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}

export function TrekRow({ e }: { e: TrekEvent }) {
  return (
    <article className="flex animate-rise flex-col gap-4 rounded-2xl border bg-card p-3 shadow-sm transition-shadow duration-200 hover:shadow-lg sm:flex-row" data-testid={`trek-row-${e.id}`}>
      <Link to={`/trek/${e.id}`} className="relative aspect-[16/10] w-full shrink-0 overflow-hidden rounded-xl bg-muted sm:aspect-auto sm:h-auto sm:w-52">
        <img src={e.image_url || fallbackImage(e.id)} alt={e.name} loading="lazy" className="size-full object-cover" onError={(ev) => { ev.currentTarget.src = fallbackImage(e.id); }} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={e.availability_status} />
          {e.difficulty && <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold">{e.difficulty}</span>}
          <span className="text-xs text-muted-foreground">{e.organizer_name} · {e.region}</span>
        </div>
        <Link to={`/trek/${e.id}`} className="font-heading text-lg font-medium hover:text-primary" data-testid={`trek-row-title-${e.id}`}>{e.name}</Link>
        <Meta e={e} />
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <ContactButtons e={e} compact />
          <Link to={`/trek/${e.id}`} className={cn(buttonVariants({ size: "sm" }), "rounded-full")} data-testid={`trek-row-details-button-${e.id}`}>View Details</Link>
          {e.booking_url && <a href={e.booking_url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "sm", variant: "outline" }), "rounded-full")} data-testid={`trek-row-book-button-${e.id}`}>Book Now</a>}
          <a href={e.source_url} target="_blank" rel="noopener noreferrer" className="text-xs text-muted-foreground underline-offset-2 hover:underline" data-testid={`trek-row-source-link-${e.id}`}>Source</a>
        </div>
      </div>
      <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
        <Price e={e} />
        <SaveButton e={e} />
        <span className="text-[11px] text-muted-foreground">Checked {ago(e.last_checked_at)}</span>
      </div>
    </article>
  );
}

export function CardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <div className="aspect-[16/10] animate-pulse bg-muted" />
      <div className="space-y-3 p-4">
        <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
        <div className="h-8 w-full animate-pulse rounded-full bg-muted" />
      </div>
    </div>
  );
}

export function EmptyState({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-12 text-center" data-testid="empty-state">
      <h3 className="font-heading text-lg font-semibold">{title}</h3>
      <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">{body}</p>
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}
