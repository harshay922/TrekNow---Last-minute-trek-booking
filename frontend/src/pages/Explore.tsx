import { useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, GitCompareArrows, LayoutGrid, List, Loader2, SlidersHorizontal, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { CardSkeleton, EmptyState, TrekCard, TrekRow } from "@/components/TrekParts";
import { useMeta } from "@/hooks/useMe";
import { apiGet } from "@/lib/api";
import { ago, fmtDate } from "@/lib/format";
import type { SearchResponse, TrekEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

const SORTS: Record<string, string> = { best: "Best match", price_asc: "Lowest price", price_desc: "Highest price", earliest: "Earliest departure", recent: "Recently verified", availability: "Confirmed availability" };
const BOOL_FILTERS: [string, string][] = [["overnight", "Overnight treks"], ["one_day", "One-day treks"], ["transport", "Transport included"], ["meals", "Meals included"], ["beginner", "Beginner-friendly"], ["verified", "Verified event info"]];
const API_KEYS = ["date_from", "date_to", "flexible_dates", "city", "destination", "region", "min_price", "max_price", "difficulty", "organizer_id", "availability", "overnight", "one_day", "transport", "meals", "beginner", "verified", "travellers", "q", "sort", "page", "alternatives", "query_text"];
const STAGES = ["Searching trekking organizers…", "Discovering upcoming events…", "Checking booking information…", "Looking for alternative destinations…"];

function Filters({ sp, set }: { sp: URLSearchParams; set: (k: string, v: string | null) => void }) {
  const { data: meta } = useMeta();
  const diffs = (sp.get("difficulty") ?? "").split(",").filter(Boolean);
  const toggleDiff = (d: string) => set("difficulty", (diffs.includes(d) ? diffs.filter((x) => x !== d) : [...diffs, d]).join(",") || null);
  return (
    <div className="space-y-5 text-sm" data-testid="filter-panel">
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1"><Label>From</Label><Input type="date" value={sp.get("date_from") ?? ""} min={meta?.today} onChange={(e) => set("date_from", e.target.value || null)} data-testid="filter-date-from" /></div>
        <div className="space-y-1"><Label>To</Label><Input type="date" value={sp.get("date_to") ?? ""} min={sp.get("date_from") ?? meta?.today} onChange={(e) => set("date_to", e.target.value || null)} data-testid="filter-date-to" /></div>
      </div>
      <div className="space-y-1">
        <Label>Departure city</Label>
        <Select value={sp.get("city") ?? "any"} onValueChange={(v) => set("city", v === "any" ? null : v)}>
          <SelectTrigger className="w-full" data-testid="filter-city-select"><SelectValue>{(v) => (v === "any" ? "Any city" : (v as string))}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="any">Any city</SelectItem>{meta?.cities.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label>Destination</Label>
        <Input list="filter-dest" defaultValue={sp.get("destination") ?? ""} key={sp.get("destination") ?? ""} placeholder="Any destination" onBlur={(e) => set("destination", e.target.value || null)}
          onKeyDown={(e) => { if (e.key === "Enter") set("destination", (e.target as HTMLInputElement).value || null); }} data-testid="filter-destination-input" />
        <datalist id="filter-dest">{meta?.destinations.map((d) => <option key={d.name} value={d.name} />)}</datalist>
      </div>
      <div className="space-y-1">
        <Label>Region</Label>
        <Select value={sp.get("region") ?? "any"} onValueChange={(v) => set("region", v === "any" ? null : v)}>
          <SelectTrigger className="w-full" data-testid="filter-region-select"><SelectValue>{(v) => (v === "any" ? "All regions" : (v as string))}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="any">All regions</SelectItem>{meta?.regions.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label>Price per person (₹)</Label>
        <div className="grid grid-cols-2 gap-2">
          <Input type="number" min={0} placeholder="Min" defaultValue={sp.get("min_price") ?? ""} key={`mn${sp.get("min_price")}`} onBlur={(e) => set("min_price", e.target.value || null)} data-testid="filter-min-price" />
          <Input type="number" min={0} placeholder="Max" defaultValue={sp.get("max_price") ?? ""} key={`mx${sp.get("max_price")}`} onBlur={(e) => set("max_price", e.target.value || null)} data-testid="filter-max-price" />
        </div>
      </div>
      <div className="space-y-2">
        <Label>Difficulty</Label>
        <div className="flex flex-wrap gap-1.5">
          {meta?.difficulties.map((d) => (
            <button key={d} type="button" onClick={() => toggleDiff(d)} className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", diffs.includes(d) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-secondary")} data-testid={`filter-difficulty-${d.toLowerCase()}`}>{d}</button>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <Label>Organizer</Label>
        <Select value={sp.get("organizer_id") ?? "any"} onValueChange={(v) => set("organizer_id", v === "any" ? null : v)}>
          <SelectTrigger className="w-full" data-testid="filter-organizer-select"><SelectValue>{(v) => (v === "any" ? "All organizers" : meta?.organizers.find((o) => o.id === v)?.name ?? "Organizer")}</SelectValue></SelectTrigger>
          <SelectContent><SelectItem value="any">All organizers</SelectItem>{meta?.organizers.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="space-y-2.5">
        <label className="flex items-center gap-2"><Checkbox checked={sp.get("availability") === "available,limited"} onCheckedChange={(v) => set("availability", v ? "available,limited" : null)} data-testid="filter-available-seats" />Seats confirmed available</label>
        {BOOL_FILTERS.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2"><Checkbox checked={sp.get(k) === "true"} onCheckedChange={(v) => set(k, v ? "true" : null)} data-testid={`filter-${k.replace("_", "-")}`} />{label}</label>
        ))}
      </div>
    </div>
  );
}

function OrganizerGroups({ items }: { items: TrekEvent[] }) {
  const groups = useMemo(() => {
    const m = new Map<string, TrekEvent[]>();
    items.forEach((e) => { const k = `${e.destination}|${e.start_date}`; m.set(k, [...(m.get(k) ?? []), e]); });
    return [...m.values()].filter((g) => new Set(g.map((e) => e.organizer_id)).size > 1).slice(0, 3);
  }, [items]);
  if (!groups.length) return null;
  return (
    <div className="mb-5 space-y-2" data-testid="organizer-groups">
      {groups.map((g) => (
        <div key={g[0].id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-secondary/60 px-4 py-3">
          <span className="text-sm"><b>{new Set(g.map((e) => e.organizer_id)).size} organizers</b> run <b>{g[0].destination}</b> on {fmtDate(g[0].start_date)} — prices {g.map((e) => (e.price ? `₹${e.price.toLocaleString("en-IN")}` : "n/a")).join(" · ")}</span>
          <Link to={`/compare?ids=${g.slice(0, 4).map((e) => e.id).join(",")}`} className={cn(buttonVariants({ size: "sm" }), "rounded-full")} data-testid={`compare-organizers-button-${g[0].id}`}>
            <GitCompareArrows className="size-4" /> Compare Organizers
          </Link>
        </div>
      ))}
    </div>
  );
}

export default function Explore() {
  const [sp, setSp] = useSearchParams();
  const { data: meta } = useMeta();
  const [view, setView] = useState<"grid" | "list">("grid");
  const altRef = useRef<HTMLDivElement>(null);

  // A ?preset=this_weekend link resolves to concrete IST dates from the server.
  const preset = sp.get("preset");
  const presetObj = preset ? meta?.presets.find((p) => p.key === preset) : undefined;
  const apiParams = new URLSearchParams();
  API_KEYS.forEach((k) => { const v = sp.get(k); if (v) apiParams.set(k, v); });
  if (presetObj) { apiParams.set("date_from", presetObj.date_from); apiParams.set("date_to", presetObj.date_to); }
  const qs = apiParams.toString();
  const waiting = !!preset && !presetObj;

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ["treks", qs],
    queryFn: () => apiGet<SearchResponse>(`/treks?${qs}`),
    enabled: !waiting,
    placeholderData: (prev) => prev,
  });

  const set = (k: string, v: string | null) => {
    const n = new URLSearchParams(sp);
    if (presetObj && (k === "date_from" || k === "date_to")) { n.delete("preset"); n.set("date_from", presetObj.date_from); n.set("date_to", presetObj.date_to); }
    if (v === null || v === "") n.delete(k); else n.set(k, v);
    if (k !== "page") n.delete("page");
    setSp(n, { replace: true });
  };
  const clearAll = () => setSp(new URLSearchParams(), { replace: true });
  const page = Number(sp.get("page") ?? "1");
  const label = presetObj?.label ?? sp.get("date_label");
  const dateText = apiParams.get("date_from") ? `${label ? `${label} · ` : ""}${fmtDate(apiParams.get("date_from")!)}${apiParams.get("date_to") && apiParams.get("date_to") !== apiParams.get("date_from") ? ` – ${fmtDate(apiParams.get("date_to")!)}` : ""}` : "Any upcoming date";
  const activeCount = API_KEYS.filter((k) => !["sort", "page", "alternatives", "query_text"].includes(k) && sp.get(k)).length + (preset ? 1 : 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">{preset === "this_weekend" ? "This weekend" : "Explore treks"}</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight" data-testid="explore-title">
            {sp.get("destination") ? `${sp.get("destination")} treks` : "Upcoming treks across Maharashtra"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground" data-testid="explore-summary">
            {dateText}{sp.get("city") ? ` · from ${sp.get("city")}` : ""}{data ? ` · ${data.total} departure${data.total === 1 ? "" : "s"}` : ""}
            {data?.data_status.last_crawl_at && ` · sources refreshed ${ago(data.data_status.last_crawl_at)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Sheet>
            <SheetTrigger render={<Button variant="outline" className="rounded-full lg:hidden" data-testid="mobile-filters-button" />}>
              <SlidersHorizontal className="size-4" /> Filters {activeCount > 0 && `(${activeCount})`}
            </SheetTrigger>
            <SheetContent side="left" className="w-[88vw] max-w-sm overflow-y-auto p-5">
              <SheetTitle className="mb-4">Filters</SheetTitle>
              <Filters sp={sp} set={set} />
              <Button variant="ghost" className="mt-4 w-full" onClick={clearAll} data-testid="mobile-clear-filters-button">Clear all filters</Button>
            </SheetContent>
          </Sheet>
          <Select value={sp.get("sort") ?? "best"} onValueChange={(v) => set("sort", v === "best" ? null : v)}>
            <SelectTrigger className="w-48 rounded-full" data-testid="sort-select"><SelectValue>{(v) => SORTS[v as string]}</SelectValue></SelectTrigger>
            <SelectContent>{Object.entries(SORTS).map(([k, v]) => <SelectItem key={k} value={k} data-testid={`sort-option-${k}`}>{v}</SelectItem>)}</SelectContent>
          </Select>
          <div className="flex rounded-full border p-0.5">
            <Button size="icon-sm" variant={view === "grid" ? "default" : "ghost"} className="rounded-full" onClick={() => setView("grid")} aria-label="Card view" data-testid="view-grid-button"><LayoutGrid className="size-4" /></Button>
            <Button size="icon-sm" variant={view === "list" ? "default" : "ghost"} className="rounded-full" onClick={() => setView("list")} aria-label="List view" data-testid="view-list-button"><List className="size-4" /></Button>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[270px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-24 rounded-2xl border bg-card p-5">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-heading font-semibold">Filters</span>
              <button className="text-xs text-muted-foreground hover:text-foreground" onClick={clearAll} data-testid="clear-filters-button">Clear all</button>
            </div>
            <Filters sp={sp} set={set} />
            <div className="mt-5 flex items-center justify-between border-t pt-4 text-sm">
              <span>Auto alternatives</span>
              <Switch checked={sp.get("alternatives") !== "false"} onCheckedChange={(v) => set("alternatives", v ? null : "false")} data-testid="alternatives-toggle" />
            </div>
          </div>
        </aside>

        <section>
          {(isLoading || waiting) && (
            <div>
              <p className="mb-4 flex items-center gap-2 text-sm text-muted-foreground" data-testid="search-progress"><Loader2 className="size-4 animate-spin" />{STAGES[0]} {STAGES[1]}</p>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <CardSkeleton key={i} />)}</div>
            </div>
          )}
          {isError && !data && (
            <EmptyState title="Search is temporarily unavailable" body="We couldn't reach the TrekNow database. Please try again in a moment — no results are shown rather than guessing." />
          )}
          {data && (
            <>
              {isFetching && <p className="mb-3 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />Updating results…</p>}
              {data.alternatives_triggered && (
                <div className="mb-6 rounded-2xl border border-[#F4A261]/60 bg-[#FFF3E0] p-5 text-[#5C3310] dark:bg-[#E65100]/15 dark:text-[#FFE0B2]" data-testid="alternatives-banner">
                  <p className="font-heading font-semibold">Couldn't find a confirmed available trek for your preferred destination? Here are other adventures for the same dates.</p>
                  <p className="mt-1 text-sm opacity-80">{data.alternatives_reason}</p>
                  {data.alternatives.length > 0 ? (
                    <Button className="mt-3 rounded-full bg-[#244D3B] text-white hover:bg-[#1A382B]" onClick={() => altRef.current?.scrollIntoView({ behavior: "smooth" })} data-testid="explore-alternatives-button">
                      Explore Alternative Treks <ArrowRight className="size-4" />
                    </Button>
                  ) : <p className="mt-2 text-sm">No alternatives with open seats were found for these dates either.</p>}
                </div>
              )}
              <OrganizerGroups items={data.items} />
              {data.items.length === 0 ? (
                <EmptyState title="No matching departures found" body={`None of the ${data.data_status.organizers_total} organizers we track list a departure matching these filters. Try other dates, remove the budget, or turn on flexible dates.`}>
                  <Button variant="outline" className="rounded-full" onClick={clearAll} data-testid="empty-clear-filters-button">Clear all filters</Button>
                  <Link to="/saved?tab=alerts" className={cn(buttonVariants(), "rounded-full")} data-testid="empty-create-alert-link">Create an alert</Link>
                </EmptyState>
              ) : view === "grid" ? (
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" data-testid="results-grid">{data.items.map((e, i) => <TrekCard key={e.id} e={e} index={i} />)}</div>
              ) : (
                <div className="space-y-3" data-testid="results-list">{data.items.map((e) => <TrekRow key={e.id} e={e} />)}</div>
              )}
              {data.pages > 1 && (
                <div className="mt-8 flex items-center justify-center gap-3" data-testid="pagination">
                  <Button variant="outline" className="rounded-full" disabled={page <= 1} onClick={() => { set("page", String(page - 1)); window.scrollTo({ top: 0 }); }} data-testid="pagination-prev-button">Previous</Button>
                  <span className="text-sm text-muted-foreground" data-testid="pagination-status">Page {data.page} of {data.pages}</span>
                  <Button variant="outline" className="rounded-full" disabled={page >= data.pages} onClick={() => { set("page", String(page + 1)); window.scrollTo({ top: 0 }); }} data-testid="pagination-next-button">Next</Button>
                </div>
              )}
              {data.alternatives.length > 0 && (
                <div ref={altRef} className="mt-12 scroll-mt-24" data-testid="alternatives-section">
                  <h2 className="font-heading text-2xl font-semibold">Alternative treks for the same dates</h2>
                  <p className="mb-5 text-sm text-muted-foreground">Ranked by date, departure city, budget, difficulty, distance from your pick and confirmed seats.</p>
                  <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{data.alternatives.map((e, i) => <TrekCard key={e.id} e={e} index={i} />)}</div>
                </div>
              )}
              <p className="mt-10 flex items-center gap-2 text-xs text-muted-foreground"><X className="size-3" />Availability may change before you contact the organizer. TrekNow never shows a seat status without evidence from the organizer's own page.</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
