import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { DateRange } from "react-day-picker";
import { CalendarDays, Compass, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMeta } from "@/hooks/useMe";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const CITY_OPTS = ["Mumbai", "Pune", "Nashik", "Thane", "Navi Mumbai", "Other", "Any"];
const CITY_LABEL: Record<string, string> = { Other: "Other", Any: "Any departure city" };
const BUDGETS: Record<string, string> = { any: "Any budget", "0-500": "Under ₹500", "500-1000": "₹500–₹1,000", "1000-1500": "₹1,000–₹1,500", "1500-2500": "₹1,500–₹2,500", custom: "Custom budget" };
const DIFFS: Record<string, string> = { any: "Any", Beginner: "Beginner", Easy: "Easy", Moderate: "Moderate", Difficult: "Difficult", Advanced: "Advanced" };
const TRAVELLERS: Record<string, string> = { "1": "Solo", "2": "2 people", "3": "3 people", group: "Group (5+)", custom: "Custom number" };

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function SearchForm() {
  const navigate = useNavigate();
  const { data: meta } = useMeta();
  const [city, setCity] = useState("Mumbai");
  const [destination, setDestination] = useState("");
  const [preset, setPreset] = useState<string | null>("this_weekend");
  const [range, setRange] = useState<DateRange | undefined>();
  const [flexible, setFlexible] = useState(false);
  const [budget, setBudget] = useState("any");
  const [customBudget, setCustomBudget] = useState("");
  const [difficulty, setDifficulty] = useState("any");
  const [travellers, setTravellers] = useState("2");
  const [customTravellers, setCustomTravellers] = useState("");

  const presetObj = meta?.presets.find((p) => p.key === preset);

  function submit() {
    const sp = new URLSearchParams();
    if (city !== "Any" && city !== "Other") sp.set("city", city);
    if (destination && !destination.toLowerCase().startsWith("anywhere")) sp.set("destination", destination);
    if (presetObj) {
      sp.set("date_from", presetObj.date_from);
      sp.set("date_to", presetObj.date_to);
      sp.set("date_label", presetObj.label);
    } else if (range?.from) {
      sp.set("date_from", iso(range.from));
      sp.set("date_to", iso(range.to ?? range.from));
    }
    if (flexible) sp.set("flexible_dates", "true");
    if (budget === "custom" && Number(customBudget) > 0) sp.set("max_price", String(Number(customBudget)));
    else if (budget !== "any" && budget !== "custom") {
      const [lo, hi] = budget.split("-");
      if (Number(lo) > 0) sp.set("min_price", lo);
      sp.set("max_price", hi);
    }
    if (difficulty !== "any") sp.set("difficulty", difficulty);
    const t = travellers === "custom" ? Number(customTravellers) : travellers === "group" ? 5 : Number(travellers);
    if (t > 0) sp.set("travellers", String(Math.min(t, 60)));
    navigate(`/explore?${sp.toString()}`);
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      className="relative z-20 mx-auto -mt-24 max-w-5xl rounded-3xl border bg-card p-4 shadow-[0_12px_40px_rgba(36,77,59,0.14)] sm:p-6 lg:p-7"
      data-testid="hero-search-form"
    >
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Departure city</Label>
          <Select value={city} onValueChange={setCity}>
            <SelectTrigger className="h-11 w-full rounded-xl" data-testid="search-city-select"><SelectValue>{(v) => CITY_LABEL[v as string] ?? (v as string)}</SelectValue></SelectTrigger>
            <SelectContent>{CITY_OPTS.map((c) => <SelectItem key={c} value={c} data-testid={`search-city-option-${c.toLowerCase().replace(/\s/g, "-")}`}>{CITY_LABEL[c] ?? c}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dest" className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Destination (optional)</Label>
          <div className="flex gap-2">
            <Input id="dest" list="dest-list" value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Kalsubai, Harihar, Rajmachi… or leave blank"
              className="h-11 rounded-xl" data-testid="search-destination-input" maxLength={80} />
            <datalist id="dest-list">
              <option value="Anywhere — Surprise Me" />
              {meta?.destinations.map((d) => <option key={d.name} value={d.name}>{d.region}</option>)}
            </datalist>
            <Button type="button" variant="outline" className="h-11 shrink-0 rounded-xl" onClick={() => setDestination("Anywhere — Surprise Me")} data-testid="search-anywhere-button">
              <Sparkles className="size-4 text-[#E07B39]" /><span className="hidden sm:inline">Anywhere</span>
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-5 space-y-2">
        <Label className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">When (Asia/Kolkata)</Label>
        <div className="flex flex-wrap items-center gap-2">
          {meta?.presets.map((p) => (
            <button key={p.key} type="button" onClick={() => { setPreset(p.key); setRange(undefined); }}
              className={cn("rounded-full border px-3.5 py-2 text-sm font-medium transition-colors duration-150",
                preset === p.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-secondary")}
              data-testid={`search-date-preset-${p.key}`} title={p.date_from === p.date_to ? fmtDate(p.date_from) : `${fmtDate(p.date_from)} – ${fmtDate(p.date_to)}`}>
              {p.label}
            </button>
          ))}
          <Popover>
            <PopoverTrigger render={<button type="button" className={cn("inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors duration-150",
              !preset && range?.from ? "border-primary bg-primary text-primary-foreground" : "hover:bg-secondary")} data-testid="search-custom-dates-button" />}>
              <CalendarDays className="size-4" />
              {!preset && range?.from ? (range.to && iso(range.to) !== iso(range.from) ? `${fmtDate(iso(range.from))} – ${fmtDate(iso(range.to))}` : fmtDate(iso(range.from))) : "Custom Dates"}
            </PopoverTrigger>
            <PopoverContent className="w-auto p-2" align="start">
              <Calendar mode="range" selected={range} onSelect={(r) => { setRange(r); setPreset(null); }} disabled={{ before: new Date() }} numberOfMonths={1} data-testid="search-calendar" />
              <p className="px-2 pb-1 text-xs text-muted-foreground">Tap one day for a single date, or two days for a range.</p>
            </PopoverContent>
          </Popover>
          <button type="button" onClick={() => { setPreset(null); setRange(undefined); }} className={cn("rounded-full px-3 py-2 text-sm text-muted-foreground underline-offset-2 hover:underline", !preset && !range && "font-semibold text-foreground")} data-testid="search-any-date-button">Any date</button>
          <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
            <Checkbox checked={flexible} onCheckedChange={(v) => setFlexible(!!v)} data-testid="search-flexible-dates-checkbox" /> Flexible ±1 day
          </label>
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Budget / person</Label>
          <Select value={budget} onValueChange={setBudget}>
            <SelectTrigger className="h-11 w-full rounded-xl" data-testid="search-budget-select"><SelectValue>{(v) => BUDGETS[v as string]}</SelectValue></SelectTrigger>
            <SelectContent>{Object.entries(BUDGETS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
          {budget === "custom" && <Input type="number" min={100} placeholder="Max ₹ per person" value={customBudget} onChange={(e) => setCustomBudget(e.target.value)} className="h-10 rounded-xl" data-testid="search-custom-budget-input" />}
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Difficulty</Label>
          <Select value={difficulty} onValueChange={setDifficulty}>
            <SelectTrigger className="h-11 w-full rounded-xl" data-testid="search-difficulty-select"><SelectValue>{(v) => DIFFS[v as string]}</SelectValue></SelectTrigger>
            <SelectContent>{Object.entries(DIFFS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Travellers</Label>
          <Select value={travellers} onValueChange={setTravellers}>
            <SelectTrigger className="h-11 w-full rounded-xl" data-testid="search-travellers-select"><SelectValue>{(v) => TRAVELLERS[v as string]}</SelectValue></SelectTrigger>
            <SelectContent>{Object.entries(TRAVELLERS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
          {travellers === "custom" && <Input type="number" min={1} max={60} placeholder="Number of people" value={customTravellers} onChange={(e) => setCustomTravellers(e.target.value)} className="h-10 rounded-xl" data-testid="search-custom-travellers-input" />}
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Button type="submit" size="lg" className="h-12 flex-1 rounded-full bg-sunset text-base font-semibold text-[#1A2E24] transition-transform hover:bg-[#E76F51] hover:text-white active:scale-[0.98]" data-testid="search-find-my-trek-button">
          <Search className="size-5" /> Find My Trek
        </Button>
        <Button type="button" size="lg" variant="outline" className="h-12 rounded-full text-base" onClick={() => navigate("/explore")} data-testid="search-explore-all-button">
          <Compass className="size-5" /> Explore All Upcoming Treks
        </Button>
      </div>
    </form>
  );
}
