import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Loader2, Sparkles, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CardSkeleton, EmptyState, TrekCard } from "@/components/TrekParts";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import type { FinderFilters, ParseResponse, SearchResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  "Find me any trek this Sunday from Mumbai.",
  "I want to go trekking tomorrow under ₹1,500.",
  "Find trekking companies going to Harihar Fort this Saturday.",
  "I want a beginner-friendly trek near Pune this weekend.",
  "Find companies organizing Kalsubai treks with Mumbai pickup.",
  "Find an alternative if Harihar Fort is fully booked.",
  "Find overnight treks departing Mumbai on Saturday night.",
  "Find treks where two people can join at the last minute.",
];

function toParams(f: FinderFilters, text: string): string {
  const sp = new URLSearchParams();
  if (f.city) sp.set("city", f.city);
  if (f.destination && !f.flexible_destination) sp.set("destination", f.destination);
  if (f.date_from) sp.set("date_from", f.date_from);
  if (f.date_to) sp.set("date_to", f.date_to);
  if (f.date_label) sp.set("date_label", f.date_label);
  if (f.min_price != null) sp.set("min_price", String(f.min_price));
  if (f.max_price != null) sp.set("max_price", String(f.max_price));
  if (f.difficulty.length && !f.beginner) sp.set("difficulty", f.difficulty.join(","));
  if (f.beginner) sp.set("beginner", "true");
  if (f.travellers) sp.set("travellers", String(f.travellers));
  if (f.transport) sp.set("transport", "true");
  if (f.overnight) sp.set("overnight", "true");
  if (f.one_day && !f.overnight) sp.set("one_day", "true");
  if (f.availability.length) sp.set("availability", f.availability.join(","));
  if (!f.alternatives) sp.set("alternatives", "false");
  sp.set("query_text", text.slice(0, 300));
  return sp.toString();
}

const CLEAR: Record<string, Partial<FinderFilters>> = {
  city: { city: null }, date: { date_from: null, date_to: null, date_label: null }, destination: { destination: null, flexible_destination: false },
  budget: { min_price: null, max_price: null }, difficulty: { difficulty: [], beginner: false }, travellers: { travellers: null },
  transport: { transport: null }, overnight: { overnight: null }, one_day: { one_day: null }, availability: { availability: [] },
};

export default function Finder() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParseResponse | null>(null);
  const [filters, setFilters] = useState<FinderFilters | null>(null);
  const parse = useMutation({
    mutationFn: (t: string) => apiPost<ParseResponse>("/finder/parse", { text: t }),
    onSuccess: (r) => { setParsed(r); setFilters(r.filters); },
  });
  const qs = filters ? toParams(filters, text) : "";
  const results = useQuery({ queryKey: ["treks", "finder", qs], queryFn: () => apiGet<SearchResponse>(`/treks?${qs}&page_size=9`), enabled: !!filters });

  const removeChip = (key: string, label: string) => {
    if (!filters || !parsed) return;
    const next = { ...filters, ...(CLEAR[key] ?? {}) };
    if (key === "difficulty") next.difficulty = filters.difficulty.filter((d) => d !== label);
    setFilters(next);
    setParsed({ ...parsed, chips: parsed.chips.filter((c) => !(c.key === key && (key !== "difficulty" || c.label === label))) });
  };
  const run = (t: string) => { setText(t); if (t.trim()) parse.mutate(t.trim()); };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="max-w-3xl">
        <p className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-semibold uppercase tracking-[0.15em] text-primary dark:text-sage"><Sparkles className="size-3.5" /> AI Trek Finder</p>
        <h1 className="mt-4 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">Tell us your plan in plain words.</h1>
        <p className="mt-2 text-muted-foreground">We turn your sentence into filters you can edit, then search only real departures discovered on organizer websites. Nothing is generated or invented — and it runs instantly, with no AI cost per search.</p>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); run(text); }} className="mt-8 rounded-3xl border bg-card p-4 shadow-[0_12px_40px_rgba(36,77,59,0.10)] sm:p-5" data-testid="finder-form">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={3} placeholder="e.g. Beginner trek near Pune this Sunday under ₹1,200 for 2 people"
          className="resize-none border-0 bg-transparent text-base shadow-none focus-visible:ring-0" data-testid="finder-input"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); run(text); } }} />
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground">{text.length}/500</span>
          <Button type="submit" className="rounded-full bg-sunset text-[#1A2E24] hover:bg-[#E76F51] hover:text-white" disabled={!text.trim() || parse.isPending} data-testid="finder-submit-button">
            {parse.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Find treks
          </Button>
        </div>
      </form>
      {parse.isError && <p className="mt-3 text-sm text-destructive" data-testid="finder-error">{errorMessage(parse.error, "Could not interpret that — please try again.")}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        {EXAMPLES.map((ex, i) => (
          <button key={ex} onClick={() => run(ex)} className="rounded-full border bg-card px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:border-primary hover:text-foreground" data-testid={`finder-example-${i}`}>{ex}</button>
        ))}
      </div>

      {parsed && filters && (
        <div className="mt-8 animate-rise rounded-2xl border bg-secondary/50 p-5" data-testid="finder-interpretation">
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">We understood</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {parsed.chips.map((c) => (
              <span key={`${c.key}-${c.label}`} className="inline-flex items-center gap-1 rounded-full bg-card px-3 py-1.5 text-sm font-medium shadow-sm" data-testid={`finder-chip-${c.key}`}>
                {c.label}
                <button onClick={() => removeChip(c.key, c.label)} aria-label={`Remove ${c.label}`} className="rounded-full p-0.5 hover:bg-secondary" data-testid={`finder-chip-remove-${c.key}`}><X className="size-3.5" /></button>
              </span>
            ))}
            {!parsed.chips.length && <span className="text-sm text-muted-foreground">No specific filters — showing everything upcoming.</span>}
          </div>
          {parsed.notes.map((n, i) => <p key={i} className="mt-2 text-xs text-muted-foreground">{n}</p>)}
          <Link to={`/explore?${qs}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-4 rounded-full")} data-testid="finder-edit-filters-link">Edit all filters & sort <ArrowRight className="size-3.5" /></Link>
        </div>
      )}

      {filters && (
        <div className="mt-8" data-testid="finder-results">
          {results.isLoading && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}</div>}
          {results.data && (
            <>
              <p className="mb-4 text-sm text-muted-foreground" data-testid="finder-results-count">{results.data.total} matching departure{results.data.total === 1 ? "" : "s"}</p>
              {results.data.alternatives_triggered && (
                <div className="mb-5 rounded-2xl bg-[#FFF3E0] p-4 text-sm text-[#5C3310] dark:bg-[#E65100]/15 dark:text-[#FFE0B2]" data-testid="finder-alternatives-banner">
                  Couldn't find a confirmed available trek for your preferred destination? Here are other adventures for the same dates.
                </div>
              )}
              {results.data.items.length === 0 && results.data.alternatives.length === 0 ? (
                <EmptyState title="No departures match yet" body="Try removing a filter chip, or set an alert and we'll notify you when organizers publish a match." />
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {(results.data.items.length ? results.data.items : results.data.alternatives).map((e, i) => <TrekCard key={e.id} e={e} index={i} />)}
                </div>
              )}
              {results.data.total > 9 && <Button variant="outline" className="mt-6 rounded-full" onClick={() => navigate(`/explore?${qs}`)} data-testid="finder-see-all-button">See all {results.data.total} results</Button>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
