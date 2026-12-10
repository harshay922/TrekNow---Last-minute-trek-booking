import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Clock, ExternalLink, Flag, GitCompareArrows, Heart, Info, Loader2, RefreshCw, Ticket } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import ContactPanel from "@/components/ContactPanel";
import { EmptyState, StatusBadge, TrekCard } from "@/components/TrekParts";
import { useSaveTrek } from "@/hooks/useMe";
import { ApiError, apiGet, apiPost, errorMessage } from "@/lib/api";
import { toggleCompare } from "@/lib/compare";
import { ago, fallbackImage, fmtDate, fmtDateLong, fmtDateTime, inr } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import type { MessageResponse, RefreshResponse, TrekDetailResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const REASONS: Record<string, string> = { wrong_price: "Wrong price", wrong_date: "Wrong date", wrong_contact: "Wrong contact details", sold_out: "Actually sold out", cancelled: "Event cancelled", duplicate: "Duplicate listing", other: "Other" };

function ReportDialog({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("wrong_price");
  const [details, setDetails] = useState("");
  const m = useMutation({
    mutationFn: () => apiPost<MessageResponse>("/reports", { event_id: eventId, reason, details }),
    onSuccess: (r) => { toast.success(r.message); setOpen(false); setDetails(""); },
    onError: (e) => toast.error(errorMessage(e, "Could not send report")),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" data-testid="report-listing-button" />}><Flag className="size-3.5" />Report incorrect info</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Report this listing</DialogTitle></DialogHeader>
        <Select value={reason} onValueChange={setReason}>
          <SelectTrigger className="w-full" data-testid="report-reason-select"><SelectValue>{(v) => REASONS[v as string]}</SelectValue></SelectTrigger>
          <SelectContent>{Object.entries(REASONS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
        </Select>
        <Textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} placeholder="What's wrong? (optional)" data-testid="report-details-textarea" />
        <DialogFooter><Button onClick={() => m.mutate()} disabled={m.isPending} data-testid="report-submit-button">Send report</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Section({ title, children, tag }: { title: string; children: React.ReactNode; tag?: string }) {
  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-lg font-semibold">{title}</h2>
        {tag && <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">{tag}</span>}
      </div>
      {children}
    </section>
  );
}

export default function TrekDetail() {
  const { id = "" } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey: ["trek", id], queryFn: () => apiGet<TrekDetailResponse>(`/treks/${id}`), retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2 });
  const { isSaved, toggle } = useSaveTrek();
  const [img, setImg] = useState(0);
  const refresh = useMutation({
    mutationFn: () => apiPost<RefreshResponse>(`/treks/${id}/refresh`),
    onSuccess: (r) => { (r.ok ? toast.success : toast.warning)(r.message); queryClient.invalidateQueries({ queryKey: ["trek", id] }); },
    onError: (e) => toast.error(errorMessage(e, "Refresh failed")),
  });

  if (isLoading) return <div className="mx-auto max-w-6xl px-4 py-10"><div className="aspect-[21/9] animate-pulse rounded-3xl bg-muted" /></div>;
  if (error || !data) return (
    <div className="mx-auto max-w-3xl px-4 py-16">
      <EmptyState title="Trek not available" body={errorMessage(error, "This listing could not be loaded. It may have expired.")}>
        <Link to="/explore" className={cn(buttonVariants(), "rounded-full")} data-testid="detail-back-to-explore">Explore upcoming treks</Link>
      </EmptyState>
    </div>
  );
  const e = data.event;
  const o = data.organizer;
  const imgs = [e.image_url, ...e.images].filter((x, i, a): x is string => !!x && a.indexOf(x) === i);
  const shown = imgs[img] ?? fallbackImage(e.id);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <Link to="/explore" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="detail-back-link"><ArrowLeft className="size-4" />All treks</Link>
      <div className="mt-4 grid gap-3 md:grid-cols-[3fr_1fr]">
        <div className="relative aspect-[16/9] overflow-hidden rounded-3xl bg-muted">
          <img src={shown} alt={e.name} className="size-full object-cover" onError={(ev) => { ev.currentTarget.src = fallbackImage(e.id); }} data-testid="detail-main-image" />
          {!e.image_url && <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] text-white">Representative photo (Unsplash)</span>}
        </div>
        {imgs.length > 1 && (
          <div className="grid grid-cols-4 gap-2 md:grid-cols-1 md:grid-rows-4">
            {imgs.slice(0, 4).map((u, i) => (
              <button key={u} onClick={() => setImg(i)} className={cn("overflow-hidden rounded-xl border-2", i === img ? "border-primary" : "border-transparent")} data-testid={`detail-thumb-${i}`}>
                <img src={u} alt="" className="aspect-video size-full object-cover md:aspect-auto" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={e.availability_status} />
              {e.difficulty && <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold">{e.difficulty}</span>}
              <span className="rounded-full bg-secondary px-2.5 py-1 text-xs">{e.region}</span>
              {e.recurring && <span className="rounded-full bg-secondary px-2.5 py-1 text-xs">Recurring departure</span>}
            </div>
            <h1 className="mt-3 font-heading text-3xl font-semibold tracking-tight" data-testid="detail-title">{e.name}</h1>
            <p className="mt-1 text-muted-foreground">by <Link to={`/organizers/${e.organizer_id}`} className="font-medium text-foreground hover:text-primary" data-testid="detail-organizer-link">{e.organizer_name}</Link> · {e.destination}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" className="rounded-full" onClick={() => toggle(e.id)} data-testid="detail-save-button"><Heart className={cn("size-4", isSaved(e.id) && "fill-[#E76F51] text-[#E76F51]")} />{isSaved(e.id) ? "Saved" : "Save"}</Button>
              <Button variant="outline" className="rounded-full" onClick={() => { toggleCompare(e.id); toast.success("Compare list updated"); }} data-testid="detail-compare-button"><GitCompareArrows className="size-4" />Add to compare</Button>
              {data.other_organizers.length > 0 && <Link to={`/compare?ids=${[e.id, ...data.other_organizers.slice(0, 3).map((x) => x.id)].join(",")}`} className={cn(buttonVariants(), "rounded-full")} data-testid="detail-compare-organizers-button"><GitCompareArrows className="size-4" />Compare Organizers ({data.other_organizers.length + 1})</Link>}
              <ReportDialog eventId={e.id} />
            </div>
          </div>

          {e.conflicts.length > 0 && <div className="flex gap-2 rounded-2xl bg-[#FFF3E0] p-4 text-sm text-[#5C3310] dark:bg-[#E65100]/15 dark:text-[#FFE0B2]" data-testid="detail-conflicts"><AlertTriangle className="size-4 shrink-0" /><div><b>Requires confirmation:</b> {e.conflicts.join(" ")}</div></div>}

          <Section title="Booking availability" tag={`Checked ${ago(e.last_checked_at)}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2"><StatusBadge status={e.availability_status} /><span className="text-sm" data-testid="detail-availability-evidence">{e.availability_evidence}</span></div>
              <Button variant="outline" size="sm" className="rounded-full" onClick={() => refresh.mutate()} disabled={refresh.isPending} data-testid="detail-refresh-availability-button">
                {refresh.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}Refresh Availability
              </Button>
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" />Availability may change before you contact the organizer. Always confirm seats directly before travelling.</p>
          </Section>

          <Section title="Date & schedule" tag="From organizer">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-muted-foreground">Event date</dt><dd className="font-medium" data-testid="detail-event-date">{fmtDateLong(e.start_date)}{e.end_date !== e.start_date && ` → ${fmtDate(e.end_date)}`}</dd></div>
              <div><dt className="text-muted-foreground">Duration</dt><dd className="font-medium">{e.duration ?? (e.overnight ? "Overnight" : "Not specified")}{e.overnight && e.duration && !/overnight|night/i.test(e.duration) && " · overnight"}</dd></div>
              <div><dt className="text-muted-foreground">Departure</dt><dd className="font-medium">{e.departure_datetime ? fmtDateTime(e.departure_datetime) : "Not specified"}</dd></div>
              <div><dt className="text-muted-foreground">Return</dt><dd className="font-medium">{e.return_datetime ? fmtDateTime(e.return_datetime) : "Not specified"}</dd></div>
              <div><dt className="text-muted-foreground">Departure city</dt><dd className="font-medium">{e.departure_cities.join(", ") || "Not specified (meet at base / self travel)"}</dd></div>
              <div><dt className="text-muted-foreground">Pickup points mentioned</dt><dd className="font-medium">{e.pickup_locations.join(", ") || "Not specified"}</dd></div>
              <div><dt className="text-muted-foreground">Transport</dt><dd className="font-medium">{e.transport ?? "Not specified"}</dd></div>
              <div><dt className="text-muted-foreground">Meals</dt><dd className="font-medium">{e.meals_included ? "Included (see inclusions)" : "Not specified"}</dd></div>
            </dl>
            {data.same_trip_dates.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                <span className="text-xs text-muted-foreground">Other dates:</span>
                {data.same_trip_dates.map((d) => <Link key={d.id} to={`/trek/${d.id}`} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs hover:bg-secondary" data-testid={`detail-other-date-${d.id}`}><Clock className="size-3" />{fmtDate(d.start_date)}</Link>)}
              </div>
            )}
          </Section>

          <Section title="Price breakdown" tag="From organizer">
            {e.price_options.length ? (
              <ul className="divide-y text-sm">{e.price_options.map((p, i) => <li key={i} className="flex justify-between gap-3 py-2"><span>{p.label}{p.note && <span className="block text-xs text-muted-foreground">{p.note}</span>}</span><b>{inr(p.amount) ?? "—"}</b></li>)}</ul>
            ) : <p className="text-sm">{e.price != null ? `${inr(e.price)} per person` : "Price not published — ask the organizer."}</p>}
          </Section>

          {e.description && <Section title="Trek overview" tag="Organizer's description"><p className="whitespace-pre-line text-sm leading-relaxed text-foreground/90">{e.description}</p></Section>}

          <div className="grid gap-5 md:grid-cols-2">
            <Section title="Inclusions" tag="From organizer">{e.inclusions.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{e.inclusions.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-sm text-muted-foreground">Not specified by the organizer.</p>}</Section>
            <Section title="Exclusions" tag="From organizer">{e.exclusions.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{e.exclusions.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-sm text-muted-foreground">Not specified by the organizer.</p>}</Section>
          </div>
          {e.notes.map((n, ni) => <Section key={ni} title={n.heading} tag="From organizer"><ul className="list-disc space-y-1 pl-5 text-sm">{n.items.map((x, i) => <li key={i}>{x}</li>)}</ul></Section>)}

          <Section title="About the destination" tag="General info — not from organizer">
            <p className="text-sm">{data.destination_info?.name} is in the <b>{data.destination_info?.region}</b> area of the Sahyadri range, Maharashtra.</p>
            <p className="mt-2 text-sm text-muted-foreground">Safety: carry 2–3 L water, a torch and proper trekking shoes; avoid edges in monsoon; follow the trek leader and forest department rules. Fitness level: {e.difficulty ? `organizer grades this as ${e.difficulty}.` : "not specified by the organizer."}</p>
          </Section>

          <Section title="Original source">
            <div className="flex flex-wrap gap-2">
              <a href={e.source_url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full")} data-testid="detail-view-source-button">View Original Source <ExternalLink className="size-3.5" /></a>
              <span className="text-xs text-muted-foreground">Organizer website · data confidence: {e.confidence} · first seen {ago(e.first_seen_at)}</span>
            </div>
          </Section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="space-y-4 rounded-3xl border bg-card p-5 shadow-[0_12px_40px_rgba(36,77,59,0.10)]">
            <div className="flex items-end justify-between">
              <div><p className="text-xs text-muted-foreground">Price per person</p><p className="font-heading text-3xl font-bold text-primary" data-testid="detail-price">{inr(e.price) ?? "Not listed"}</p></div>
              <StatusBadge status={e.availability_status} />
            </div>
            {e.booking_url && <a href={e.booking_url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: "lg" }), "h-12 w-full rounded-full bg-sunset text-base text-[#1A2E24] hover:bg-[#E76F51] hover:text-white")} data-testid="detail-book-now-button"><Ticket className="size-4" />Book Now on organizer's site</a>}
            <ContactPanel e={e} o={o} />
          </div>
        </aside>
      </div>

      {data.other_organizers.length > 0 && (
        <section className="mt-12"><h2 className="mb-4 font-heading text-2xl font-semibold">Other organizers for {e.destination} on this date</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{data.other_organizers.map((x, i) => <TrekCard key={x.id} e={x} index={i} />)}</div></section>
      )}
      <section className="mt-12" data-testid="detail-similar-section"><h2 className="mb-4 font-heading text-2xl font-semibold">Similar upcoming treks</h2>
        {data.similar.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{data.similar.map((x, i) => <TrekCard key={x.id} e={x} index={i} />)}</div>
          : <EmptyState title="No similar treks found" body="No other departures in this region within a week of this date." />}
      </section>
    </div>
  );
}
