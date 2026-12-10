"""Pydantic v2 models. Every model here has a hand-written TS twin in frontend/src/lib/types.ts."""

from datetime import datetime, timezone
from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, field_validator

AvailabilityStatus = Literal["available", "limited", "sold_out", "contact_to_confirm", "cancelled"]


class UTCModel(BaseModel):
    @field_validator("*", mode="after")
    @classmethod
    def _aware(cls, v):
        if isinstance(v, datetime) and v.tzinfo is None:
            return v.replace(tzinfo=timezone.utc)
        return v


class PriceOption(BaseModel):
    label: str
    amount: Optional[float] = None
    note: Optional[str] = None


class NoteSection(BaseModel):
    heading: str
    items: list[str] = []


class OrganizerContact(UTCModel):
    id: str
    name: str
    website: Optional[str] = None
    phone: Optional[str] = None
    phones: list[str] = []
    whatsapp: Optional[str] = None
    email: Optional[str] = None
    instagram_url: Optional[str] = None
    instagram_handle: Optional[str] = None
    booking_url: Optional[str] = None
    logo_url: Optional[str] = None
    verification_status: str = "auto_extracted"
    contact_source_url: Optional[str] = None
    last_verified_at: Optional[datetime] = None


class Organizer(OrganizerContact):
    platform: str = "generic"
    address: Optional[str] = None
    active: bool = True
    discovered_via: str = "seed"
    notes: Optional[str] = None
    last_crawled_at: Optional[datetime] = None
    last_crawl_status: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    upcoming_count: int = 0


class TrekEvent(UTCModel):
    id: str
    organizer_id: str
    organizer_name: str
    name: str
    destination: str
    region: str
    category: str = "trek"
    departure_cities: list[str] = []
    pickup_locations: list[str] = []
    departure_datetime: Optional[str] = None
    return_datetime: Optional[str] = None
    start_date: str
    end_date: str
    overnight: bool = False
    duration: Optional[str] = None
    price: Optional[float] = None
    currency: str = "INR"
    price_options: list[PriceOption] = []
    difficulty: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    images: list[str] = []
    inclusions: list[str] = []
    exclusions: list[str] = []
    notes: list[NoteSection] = []
    meals_included: Optional[bool] = None
    transport: Optional[str] = None
    location_text: Optional[str] = None
    availability_status: AvailabilityStatus = "contact_to_confirm"
    availability_evidence: str = ""
    availability_source: str = "listing"
    seats_left: Optional[int] = None
    booking_url: Optional[str] = None
    source_url: str
    source_type: str = "organizer_website"
    last_checked_at: Optional[datetime] = None
    first_seen_at: Optional[datetime] = None
    confidence: str = "medium"
    recurring: bool = False
    conflicts: list[str] = []
    flagged: bool = False
    flag_reason: Optional[str] = None
    organizer: Optional[OrganizerContact] = None


class DataStatus(UTCModel):
    last_crawl_at: Optional[datetime] = None
    last_crawl_status: Optional[str] = None
    events_total: int = 0
    organizers_total: int = 0


class SearchResponse(BaseModel):
    items: list[TrekEvent]
    total: int
    page: int
    pages: int
    alternatives: list[TrekEvent] = []
    alternatives_triggered: bool = False
    alternatives_reason: Optional[str] = None
    data_status: DataStatus


class DatePreset(BaseModel):
    key: str
    label: str
    date_from: str
    date_to: str


class DestinationInfo(BaseModel):
    name: str
    region: str


class OrganizerLite(BaseModel):
    id: str
    name: str


class MetaResponse(BaseModel):
    today: str
    timezone: str
    presets: list[DatePreset]
    cities: list[str]
    destinations: list[DestinationInfo]
    regions: list[str]
    difficulties: list[str]
    organizers: list[OrganizerLite]


class HomeSection(BaseModel):
    key: str
    title: str
    subtitle: str
    items: list[TrekEvent]


class HomeResponse(BaseModel):
    sections: list[HomeSection]
    organizers: list[Organizer]
    data_status: DataStatus


class TrekDetailResponse(BaseModel):
    event: TrekEvent
    organizer: Optional[Organizer] = None
    same_trip_dates: list[TrekEvent] = []
    other_organizers: list[TrekEvent] = []
    similar: list[TrekEvent] = []
    destination_info: Optional[DestinationInfo] = None


class FinderFilters(BaseModel):
    city: Optional[str] = None
    destination: Optional[str] = None
    flexible_destination: bool = False
    date_from: Optional[str] = None
    date_to: Optional[str] = None
    date_label: Optional[str] = None
    min_price: Optional[int] = None
    max_price: Optional[int] = None
    difficulty: list[str] = []
    travellers: Optional[int] = None
    transport: Optional[bool] = None
    overnight: Optional[bool] = None
    one_day: Optional[bool] = None
    beginner: bool = False
    availability: list[str] = []
    alternatives: bool = True


class Chip(BaseModel):
    key: str
    label: str


class ParseRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class ParseResponse(BaseModel):
    filters: FinderFilters
    chips: list[Chip]
    notes: list[str]


class Prefs(BaseModel):
    departure_city: Optional[str] = Field(default=None, max_length=40)
    budget_max: Optional[int] = Field(default=None, ge=0, le=100000)
    notify_in_app: bool = True
    notify_email: bool = False


class MeResponse(BaseModel):
    user_id: str
    role: str
    email: Optional[str] = None
    prefs: Prefs
    saved_trek_ids: list[str]
    saved_organizer_ids: list[str]
    unread_notifications: int


class Snapshot(BaseModel):
    name: str
    organizer_name: str
    start_date: str
    destination: str


class SavedTrek(UTCModel):
    event_id: str
    created_at: datetime
    snapshot: Snapshot
    event: Optional[TrekEvent] = None


class SavedOrganizer(UTCModel):
    organizer_id: str
    created_at: datetime
    organizer: Optional[Organizer] = None


class SearchHistoryItem(UTCModel):
    id: str
    query: Optional[str] = None
    filters: dict[str, Any] = {}
    results_count: int = 0
    created_at: datetime


class AlertCriteria(BaseModel):
    kind: Literal["new_events", "becomes_available"] = "new_events"
    destination: Optional[str] = Field(default=None, max_length=80)
    city: Optional[str] = Field(default=None, max_length=40)
    max_price: Optional[int] = Field(default=None, ge=0, le=100000)
    weekday: Optional[int] = Field(default=None, ge=0, le=6)
    date_from: Optional[str] = None
    date_to: Optional[str] = None


class AlertCreate(BaseModel):
    label: Optional[str] = Field(default=None, max_length=120)
    criteria: AlertCriteria
    method: Literal["in_app"] = "in_app"


class AlertPatch(BaseModel):
    active: bool


class Alert(UTCModel):
    id: str
    label: str
    criteria: AlertCriteria
    method: str
    active: bool
    last_checked_at: Optional[datetime] = None
    created_at: datetime
    matches_count: int = 0


class Notification(UTCModel):
    id: str
    alert_id: Optional[str] = None
    title: str
    body: str
    event_id: Optional[str] = None
    read: bool = False
    created_at: datetime


class ReportCreate(BaseModel):
    event_id: str = Field(max_length=64)
    reason: Literal["wrong_price", "wrong_date", "wrong_contact", "sold_out", "cancelled", "duplicate", "other"]
    details: str = Field(default="", max_length=1000)


class Report(UTCModel):
    id: str
    event_id: str
    event_name: Optional[str] = None
    reason: str
    details: str
    status: str
    created_at: datetime
    resolved_at: Optional[datetime] = None


class ReportPatch(BaseModel):
    status: Literal["open", "resolved", "dismissed"]


class SourceLog(UTCModel):
    url: str
    organizer_id: Optional[str] = None
    kind: str
    fetch_status: str
    http_status: Optional[int] = None
    extraction_status: str
    error: Optional[str] = None
    events_found: int = 0
    last_fetched_at: datetime


class CrawlRun(UTCModel):
    id: str
    trigger: str
    status: str
    started_at: datetime
    finished_at: Optional[datetime] = None
    organizers: int = 0
    pages_fetched: int = 0
    events_upserted: int = 0
    events_removed: int = 0
    errors: int = 0
    requests_made: int = 0
    discovery_queries: int = 0
    notes: list[str] = []


class Settings(BaseModel):
    discovery_enabled: bool = True
    discovery_provider: Literal["duckduckgo", "off"] = "duckduckgo"
    max_tours_per_organizer: int = Field(default=50, ge=5, le=150)
    horizon_days: int = Field(default=75, ge=7, le=180)
    fetch_timeout_s: int = Field(default=20, ge=5, le=60)
    max_concurrency: int = Field(default=4, ge=1, le=8)


class Candidate(UTCModel):
    id: str
    url: str
    domain: str
    kind: str
    title: Optional[str] = None
    query: Optional[str] = None
    status: str = "pending"
    note: Optional[str] = None
    created_at: datetime


class CountItem(BaseModel):
    label: str
    count: int


class AdminStats(UTCModel):
    total_organizers: int
    upcoming_events: int
    verified_availability: int
    requiring_confirmation: int
    recently_updated: int
    failed_extractions: int
    flagged_events: int
    open_reports: int
    searches_total: int
    searches_7d: int
    zero_result_searches_7d: int
    top_destinations: list[CountItem]
    runs: list[CrawlRun]
    requests_24h: int
    scheduled_refresh: str


class OrganizerIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    website: Optional[str] = Field(default=None, max_length=300)
    platform: Literal["vacationlabs", "generic"] = "generic"
    instagram_url: Optional[str] = Field(default=None, max_length=300)
    phone: Optional[str] = Field(default=None, max_length=30)
    whatsapp: Optional[str] = Field(default=None, max_length=30)
    email: Optional[str] = Field(default=None, max_length=120)
    booking_url: Optional[str] = Field(default=None, max_length=300)
    address: Optional[str] = Field(default=None, max_length=300)
    active: bool = True
    notes: Optional[str] = Field(default=None, max_length=1000)


class OrganizerPatch(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    website: Optional[str] = Field(default=None, max_length=300)
    platform: Optional[Literal["vacationlabs", "generic"]] = None
    instagram_url: Optional[str] = Field(default=None, max_length=300)
    phone: Optional[str] = Field(default=None, max_length=30)
    whatsapp: Optional[str] = Field(default=None, max_length=30)
    email: Optional[str] = Field(default=None, max_length=120)
    booking_url: Optional[str] = Field(default=None, max_length=300)
    address: Optional[str] = Field(default=None, max_length=300)
    active: Optional[bool] = None
    notes: Optional[str] = Field(default=None, max_length=1000)
    verification_status: Optional[Literal["auto_extracted", "verified", "unverified"]] = None


class EventIn(BaseModel):
    organizer_id: str
    name: str = Field(min_length=2, max_length=160)
    destination: str = Field(min_length=2, max_length=80)
    start_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    departure_datetime: Optional[str] = None
    return_datetime: Optional[str] = None
    departure_cities: list[str] = []
    pickup_locations: list[str] = []
    price: Optional[float] = Field(default=None, ge=0, le=200000)
    difficulty: Optional[str] = None
    duration: Optional[str] = None
    description: Optional[str] = Field(default=None, max_length=3000)
    availability_status: AvailabilityStatus = "contact_to_confirm"
    availability_evidence: str = Field(default="", max_length=500)
    booking_url: Optional[str] = None
    source_url: str = Field(min_length=8, max_length=400)
    image_url: Optional[str] = None


class EventPatch(BaseModel):
    name: Optional[str] = Field(default=None, max_length=160)
    destination: Optional[str] = Field(default=None, max_length=80)
    price: Optional[float] = Field(default=None, ge=0, le=200000)
    difficulty: Optional[str] = None
    availability_status: Optional[AvailabilityStatus] = None
    availability_evidence: Optional[str] = Field(default=None, max_length=500)
    flagged: Optional[bool] = None
    flag_reason: Optional[str] = Field(default=None, max_length=300)


class RoleIn(BaseModel):
    role: str


class AdminUser(UTCModel):
    user_id: str
    email: Optional[str] = None
    role: str
    created_at: Optional[datetime] = None


class AdminUsersResponse(BaseModel):
    roles: list[str]
    users: list[AdminUser]


class MessageResponse(BaseModel):
    ok: bool = True
    message: str = ""


class RefreshResponse(BaseModel):
    ok: bool
    message: str
    event: Optional[TrekEvent] = None


class OrganizerDetail(BaseModel):
    organizer: Organizer
    events: list[TrekEvent]


class AdminEventsResponse(BaseModel):
    items: list[TrekEvent]
    total: int
