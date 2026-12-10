// Hand-written mirrors of backend/models/schemas.py — keep in sync with the Pydantic models.

export type AvailabilityStatus = "available" | "limited" | "sold_out" | "contact_to_confirm" | "cancelled";

export interface PriceOption { label: string; amount: number | null; note: string | null }
export interface NoteSection { heading: string; items: string[] }

export interface OrganizerContact {
  id: string;
  name: string;
  website: string | null;
  phone: string | null;
  phones: string[];
  whatsapp: string | null;
  email: string | null;
  instagram_url: string | null;
  instagram_handle: string | null;
  booking_url: string | null;
  logo_url: string | null;
  verification_status: string;
  contact_source_url: string | null;
  last_verified_at: string | null;
}

export interface Organizer extends OrganizerContact {
  platform: string;
  address: string | null;
  active: boolean;
  discovered_via: string;
  notes: string | null;
  last_crawled_at: string | null;
  last_crawl_status: string | null;
  created_at: string | null;
  updated_at: string | null;
  upcoming_count: number;
}

export interface TrekEvent {
  id: string;
  organizer_id: string;
  organizer_name: string;
  name: string;
  destination: string;
  region: string;
  category: string;
  departure_cities: string[];
  pickup_locations: string[];
  departure_datetime: string | null;
  return_datetime: string | null;
  start_date: string;
  end_date: string;
  overnight: boolean;
  duration: string | null;
  price: number | null;
  currency: string;
  price_options: PriceOption[];
  difficulty: string | null;
  description: string | null;
  image_url: string | null;
  images: string[];
  inclusions: string[];
  exclusions: string[];
  notes: NoteSection[];
  meals_included: boolean | null;
  transport: string | null;
  location_text: string | null;
  availability_status: AvailabilityStatus;
  availability_evidence: string;
  availability_source: string;
  seats_left: number | null;
  booking_url: string | null;
  source_url: string;
  source_type: string;
  last_checked_at: string | null;
  first_seen_at: string | null;
  confidence: string;
  recurring: boolean;
  conflicts: string[];
  flagged: boolean;
  flag_reason: string | null;
  organizer: OrganizerContact | null;
}

export interface DataStatus {
  last_crawl_at: string | null;
  last_crawl_status: string | null;
  events_total: number;
  organizers_total: number;
}

export interface SearchResponse {
  items: TrekEvent[];
  total: number;
  page: number;
  pages: number;
  alternatives: TrekEvent[];
  alternatives_triggered: boolean;
  alternatives_reason: string | null;
  data_status: DataStatus;
}

export interface DatePreset { key: string; label: string; date_from: string; date_to: string }
export interface DestinationInfo { name: string; region: string }
export interface OrganizerLite { id: string; name: string }

export interface MetaResponse {
  today: string;
  timezone: string;
  presets: DatePreset[];
  cities: string[];
  destinations: DestinationInfo[];
  regions: string[];
  difficulties: string[];
  organizers: OrganizerLite[];
}

export interface HomeSection { key: string; title: string; subtitle: string; items: TrekEvent[] }
export interface HomeResponse { sections: HomeSection[]; organizers: Organizer[]; data_status: DataStatus }

export interface TrekDetailResponse {
  event: TrekEvent;
  organizer: Organizer | null;
  same_trip_dates: TrekEvent[];
  other_organizers: TrekEvent[];
  similar: TrekEvent[];
  destination_info: DestinationInfo | null;
}

export interface OrganizerDetail { organizer: Organizer; events: TrekEvent[] }

export interface FinderFilters {
  city: string | null;
  destination: string | null;
  flexible_destination: boolean;
  date_from: string | null;
  date_to: string | null;
  date_label: string | null;
  min_price: number | null;
  max_price: number | null;
  difficulty: string[];
  travellers: number | null;
  transport: boolean | null;
  overnight: boolean | null;
  one_day: boolean | null;
  beginner: boolean;
  availability: string[];
  alternatives: boolean;
}
export interface Chip { key: string; label: string }
export interface ParseResponse { filters: FinderFilters; chips: Chip[]; notes: string[] }

export interface Prefs { departure_city: string | null; budget_max: number | null; notify_in_app: boolean; notify_email: boolean }
export interface MeResponse {
  user_id: string;
  role: string;
  email: string | null;
  prefs: Prefs;
  saved_trek_ids: string[];
  saved_organizer_ids: string[];
  unread_notifications: number;
}
export interface Snapshot { name: string; organizer_name: string; start_date: string; destination: string }
export interface SavedTrek { event_id: string; created_at: string; snapshot: Snapshot; event: TrekEvent | null }
export interface SavedOrganizer { organizer_id: string; created_at: string; organizer: Organizer | null }
export interface SearchHistoryItem { id: string; query: string | null; filters: Record<string, unknown>; results_count: number; created_at: string }

export interface AlertCriteria {
  kind: "new_events" | "becomes_available";
  destination: string | null;
  city: string | null;
  max_price: number | null;
  weekday: number | null;
  date_from: string | null;
  date_to: string | null;
}
export interface Alert {
  id: string;
  label: string;
  criteria: AlertCriteria;
  method: string;
  active: boolean;
  last_checked_at: string | null;
  created_at: string;
  matches_count: number;
}
export interface Notification { id: string; alert_id: string | null; title: string; body: string; event_id: string | null; read: boolean; created_at: string }

export interface Report { id: string; event_id: string; event_name: string | null; reason: string; details: string; status: string; created_at: string; resolved_at: string | null }
export interface SourceLog { url: string; organizer_id: string | null; kind: string; fetch_status: string; http_status: number | null; extraction_status: string; error: string | null; events_found: number; last_fetched_at: string }
export interface CrawlRun {
  id: string; trigger: string; status: string; started_at: string; finished_at: string | null; organizers: number;
  pages_fetched: number; events_upserted: number; events_removed: number; errors: number; requests_made: number;
  discovery_queries: number; notes: string[];
}
export interface Settings {
  discovery_enabled: boolean;
  discovery_provider: "duckduckgo" | "off";
  max_tours_per_organizer: number;
  horizon_days: number;
  fetch_timeout_s: number;
  max_concurrency: number;
}
export interface Candidate { id: string; url: string; domain: string; kind: string; title: string | null; query: string | null; status: string; note: string | null; created_at: string }
export interface CountItem { label: string; count: number }
export interface AdminStats {
  total_organizers: number;
  upcoming_events: number;
  verified_availability: number;
  requiring_confirmation: number;
  recently_updated: number;
  failed_extractions: number;
  flagged_events: number;
  open_reports: number;
  searches_total: number;
  searches_7d: number;
  zero_result_searches_7d: number;
  top_destinations: CountItem[];
  runs: CrawlRun[];
  requests_24h: number;
  scheduled_refresh: string;
}
export interface AdminEventsResponse { items: TrekEvent[]; total: number }
export interface AdminUser { user_id: string; email: string | null; role: string; created_at: string | null }
export interface AdminUsersResponse { roles: string[]; users: AdminUser[] }
export interface MessageResponse { ok: boolean; message: string }
export interface RefreshResponse { ok: boolean; message: string; event: TrekEvent | null }

export interface OrganizerIn {
  name: string; website: string | null; platform: "vacationlabs" | "generic"; instagram_url: string | null;
  phone: string | null; whatsapp: string | null; email: string | null; booking_url: string | null;
  address: string | null; active: boolean; notes: string | null;
}
