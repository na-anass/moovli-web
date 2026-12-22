import { apiClient } from "./client";
import type { PaginatedResponse } from "./admin";

/**
 * Recurring action scope (Google-Calendar style):
 * - single    → just this occurrence
 * - following → this occurrence + later ones in the series
 * - series    → every occurrence in the series
 */
export type SessionScope = "single" | "following" | "series";

export type SetupStepKey =
  | "profile"
  | "services"
  | "schedule"
  | "team"
  | "policies"
  | "payout";

export interface SetupStep {
  key: SetupStepKey;
  complete: boolean;
  required: boolean;
}

export interface SetupStatus {
  overallComplete: boolean;
  completionPercentage: number;
  steps: SetupStep[];
}

export interface StudioDashboardMetrics {
  /** The resolved range (inclusive days) the numbers below cover. */
  range: { from: string; to: string };
  /**
   * Earned revenue for sessions held in the range (by session date): checked-in/completed
   * bookings plus marketplace no-shows, at the studio's amount — direct full price,
   * marketplace net of commission.
   */
  revenueMad: number;
  /** revenueMad split by channel family. */
  revenueByChannel: { marketplace: number; direct: number };
  /** Confirmed bookings for sessions in the range that haven't happened yet. */
  expectedRevenueMad: number;
  /** Same as revenueMad for the equal-length period right before the range. */
  previousRevenueMad: number;
  /** Pending/confirmed/checked_in/completed bookings made in the range. */
  bookings: number;
  previousBookings: number;
  /** Customers first seen on or before the last day of the range. */
  totalCustomers: number;
  /** Customers first seen within the range. */
  newCustomers: number;
  /** Published, non-cancelled sessions starting within the range. */
  sessions: number;
  /** Marketplace vs direct bookings made in the range. */
  channelSplit: { marketplace: number; direct: number };
  /** Direct-channel bookings awaiting studio confirmation (not range-bound). */
  /** Up to 5 sessions starting in the next 24 hours (not range-bound). */
  upcomingSessions: DashboardUpcomingSession[];
  /** V2-19: sales declared by the studio in the range (payment date). */
  declaredRevenueMad: number;
  previousDeclaredRevenueMad: number;
  /** V2-19: owed for sessions already held (not range-bound). */
  toCollect: { amountMad: number; customers: number; bookings: number };
  /** V2-19: packs with sessions to book, expiring within 14 days. */
  packsToFollowUp: DeclaredSalesStats["followUp"];
}

export interface InsightsDailyPoint {
  date: string;
  bookings: number;
  cancelled: number;
}

export interface InsightsDailyRevenuePoint {
  date: string;
  direct: number;
  marketplace: number;
  other: number;
}

export interface InsightsSlot {
  /** 1 = Monday … 7 = Sunday. */
  weekday: number;
  hour: number;
  sessions: number;
  capacity: number;
  booked: number;
}

export interface InsightsService {
  id: string;
  name: string;
  durationMinutes: number | null;
  sessions: number;
  capacity: number;
  booked: number;
  /** Active bookings on this service's sessions. */
  bookings: number;
  /** The bookings that produced `revenue` — the average basket's denominator. */
  delivered: number;
  revenue: number;
  listedOnMarketplace: boolean;
}

/** Declared-sales indicators (V2-18, API migration 074). Amounts in MAD. */
export type SaleKindKey = "trial" | "single" | "pack";
export interface DeclaredSalesStats {
  sales: {
    total: number;
    previousTotal: number;
    count: number;
    catalog: number;
    discounts: number;
    byKind: Record<SaleKindKey, { amount: number; count: number }>;
    daily: { date: string; trial: number; single: number; pack: number }[];
  };
  consumed: {
    total: number;
    unitPrice: number | null;
    byKind: Record<SaleKindKey, { sessions: number; unitPrice: number | null }>;
  };
  yield: { value: number; potential: number };
  trials: {
    booked: number;
    attended: number;
    customers: number;
    converted: number;
    toSingle: number;
    toPack: number;
    avgDays: number | null;
  };
  checkin: { bookings: number; present: number; absent: number; unpaid: number };
  loyalty: { activeCustomers: number; attendedSessions: number; recurringCustomers: number };
  packs: {
    sold: number;
    soldSessions: number;
    usedSessions: number;
    dormantSessions: number;
    dormantValue: number;
    speed: number | null;
    timeToUseUp: number | null;
    ended: number;
    renewed: number;
  };
  followUp: {
    pack_id: string;
    label: string;
    expires_at: string;
    customer_id: string;
    name: string;
    email: string | null;
    phone: string | null;
    left: number;
  }[];
}

export interface StudioInsights {
  range: { from: string; to: string };
  /** V2-18: sales declared by the studio and the indicators built on them. */
  declared: DeclaredSalesStats;

  // ── Counted on the day the booking was MADE ───────────────────────────────
  /** All statuses except waitlist. */
  totalBookings: number;
  cancelledCount: number;
  noShowCount: number;
  cancellationRate: number;
  noShowRate: number;
  previousTotalBookings: number;
  previousCancellationRate: number;
  daily: InsightsDailyPoint[];

  // ── Counted on the day the SESSION ran (same rule as the dashboard) ───────
  /** Earned revenue at the studio's amount: direct full price, marketplace net. */
  revenue: number;
  previousRevenue: number;
  revenueByChannel: { direct: number; marketplace: number; other: number };
  /** The bookings behind `revenue` — the average basket's denominator. */
  deliveredBookings: number;
  averageBasket: number;
  previousAverageBasket: number;
  dailyRevenue: InsightsDailyRevenuePoint[];

  /** Sessions that have already started within the range. */
  fill: {
    sessions: number;
    capacity: number;
    booked: number;
    emptySeats: number;
    rate: number;
    slots: InsightsSlot[];
  };

  services: InsightsService[];
}

export interface DashboardUpcomingSession {
  id: string;
  start_time: string;
  end_time: string;
  capacity: number;
  booked_count: number;
  status: string;
  service: { id: string; name: string } | null;
  provider: { id: string; name: string } | null;
}

// Desk (V2-08)
export type DeskAttendance = "unmarked" | "present" | "absent";
export type DeskPaymentStatus = "to_pay" | "paid" | "covered_by_pack" | "voided";
export type DeskSaleKind = "single" | "trial" | "pack";
export type DeskPaymentMethod = "cash" | "card_tpe" | "transfer";

export interface DeskPack {
  pack_id: string;
  label: string;
  sessions_total: number;
  remaining: number;
  expires_at: string | null;
}

/** available · used · known (already a customer: trial is for new ones). */
export type TrialStatus = "available" | "used" | "known";

export interface DeskBooking {
  id: string;
  status: string;
  name: string;
  email: string | null;
  phone: string | null;
  reference: string | null;
  channel_type: string | null;
  price_mad: number;
  payment_status: DeskPaymentStatus | null;
  attendance_status: DeskAttendance;
  /** When the desk marked the customer present (null otherwise). */
  checked_in_at: string | null;
  sale_type: DeskSaleKind | null;
  sale: { amount_mad: number; payment_method: DeskPaymentMethod; label: string } | null;
  customer_pack_id: string | null;
  /** Trial / pack chosen on the booking page (V2-14). */
  offer_id: string | null;
  /** Price of a single session for this booking (price_mad may be an offer price). */
  single_price_mad: number;
  entity_customer_id: string | null;
  packs: DeskPack[];
  trial_status: TrialStatus;
}

export interface DeskSession {
  id: string;
  start_time: string;
  end_time: string;
  capacity: number;
  closed_at: string | null;
  service: { id: string; name: string } | null;
  provider: { name: string } | null;
  bookings: DeskBooking[];
}

export type StudioOfferKind = "trial" | "pack";

/** A trial (one session, linked to services) or a pack (N sessions, every service). */
export interface StudioOffer {
  id: string;
  entity_id: string;
  kind: StudioOfferKind;
  name: string;
  description: string | null;
  price_mad: number;
  sessions_count: number;
  /** Days from purchase; null = no expiry. */
  validity_days: number | null;
  is_active: boolean;
  sort_order: number;
  /** Trial only: the services it applies to. Empty for packs. */
  service_ids: string[];
}

export interface StudioOfferInput {
  kind: StudioOfferKind;
  name: string;
  description?: string | null;
  price_mad: number;
  sessions_count?: number;
  validity_days?: number | null;
  is_active?: boolean;
  service_ids?: string[];
}

export interface EntityMembership {
  entityId: string;
  role: string;
  isPrimary: boolean;
  entity: {
    id: string;
    name: string;
    slug: string;
    city: string;
    logo_url: string | null;
    status: string;
  };
}

export interface BookingListParams {
  page?: number;
  limit?: number;
  status?: string;
  channel_type?: string;
  channel_id?: string;
  search?: string;
  payment_status?: string;
  unclosed?: boolean;
  date_from?: string;
  date_to?: string;
}

export interface BookingsSummary {
  bookings: number;
  to_pay_mad: number;
  to_check_in_today: number;
}

const bookingListQuery = (params?: BookingListParams) => {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.limit) query.set("limit", String(params.limit));
  if (params?.status) query.set("status", params.status);
  if (params?.payment_status) query.set("payment_status", params.payment_status);
  if (params?.unclosed) query.set("unclosed", "true");
  if (params?.date_from) query.set("date_from", params.date_from);
  if (params?.date_to) query.set("date_to", params.date_to);
  if (params?.channel_type) query.set("channel_type", params.channel_type);
  if (params?.channel_id) query.set("channel_id", params.channel_id);
  if (params?.search) query.set("search", params.search);
  return query.toString();
};

export const studioApi = {
  getMyEntities: () =>
    apiClient<{ success: boolean; data: EntityMembership[] }>("/api/studio/me"),

  getDashboard: (entityId: string, range: { from: string; to: string }) => {
    const params = new URLSearchParams({
      from: range.from,
      to: range.to,
      tz: String(new Date().getTimezoneOffset()),
    });
    return apiClient<{ success: boolean; data: StudioDashboardMetrics }>(
      `/api/studio/${entityId}/dashboard?${params}`
    );
  },

  getSetupStatus: (entityId: string) =>
    apiClient<{ success: boolean; data: SetupStatus }>(
      `/api/studio/${entityId}/setup-status`
    ),

  getSessions: (
    entityId: string,
    params?: {
      page?: number;
      limit?: number;
      status?: string;
      lifecycle_status?: string;
      include_archived?: boolean;
      date_from?: string;
      date_to?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.page) query.set("page", String(params.page));
    if (params?.limit) query.set("limit", String(params.limit));
    if (params?.status) query.set("status", params.status);
    if (params?.lifecycle_status) query.set("lifecycle_status", params.lifecycle_status);
    if (params?.include_archived) query.set("include_archived", "true");
    if (params?.date_from) query.set("date_from", params.date_from);
    if (params?.date_to) query.set("date_to", params.date_to);
    return apiClient<PaginatedResponse<any>>(`/api/studio/${entityId}/sessions?${query}`);
  },

  createSession: (entityId: string, data: Record<string, any>) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/sessions`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  // Update a session. scope controls how a recurring series is affected:
  // "single" (this one) · "following" (this + later) · "series" (all).
  updateSession: (
    entityId: string,
    sessionId: string,
    data: Record<string, any>,
    scope: SessionScope = "single",
  ) =>
    apiClient<{ success: boolean; updated: number; session?: any; bookings_cancelled?: number }>(
      `/api/studio/${entityId}/sessions/${sessionId}?scope=${scope}`,
      { method: "PUT", body: JSON.stringify(data) },
    ),

  // Publish a draft session — goes live on its channels. Optionally pass the
  // same channel-publish options used at create time.
  publishSession: (entityId: string, sessionId: string, data: Record<string, any> = {}) =>
    apiClient<{ success: boolean; data: any }>(
      `/api/studio/${entityId}/sessions/${sessionId}/publish`,
      { method: "POST", body: JSON.stringify(data) },
    ),

  // Cancel a published session. scope selects the slice of a recurring series.
  cancelSession: (entityId: string, sessionId: string, scope: SessionScope = "single") =>
    apiClient<{ success: boolean; message: string; cancelled: number; bookings_cancelled?: number }>(
      `/api/studio/${entityId}/sessions/${sessionId}/cancel?scope=${scope}`,
      { method: "POST" },
    ),

  // Delete draft session(s). Published occurrences in a series are skipped.
  deleteSession: (entityId: string, sessionId: string, scope: SessionScope = "single") =>
    apiClient<{ success: boolean; deleted: number; skipped_published: number; message: string }>(
      `/api/studio/${entityId}/sessions/${sessionId}?scope=${scope}`,
      { method: "DELETE" },
    ),

  // Archive / unarchive session(s). Only cancelled/completed sessions can be archived.
  archiveSession: (
    entityId: string,
    sessionId: string,
    opts: { archived: boolean; scope?: SessionScope },
  ) =>
    apiClient<{ success: boolean; count: number; message: string }>(
      `/api/studio/${entityId}/sessions/${sessionId}/archive`,
      { method: "POST", body: JSON.stringify({ archived: opts.archived, scope: opts.scope ?? "single" }) },
    ),

  getBookings: (entityId: string, params?: BookingListParams) =>
    apiClient<PaginatedResponse<StudioBookingRow>>(`/api/studio/${entityId}/bookings?${bookingListQuery(params)}`),

  /** KPI cards above the bookings list (same filters as the list). */
  getBookingsSummary: (entityId: string, params?: BookingListParams) =>
    apiClient<{ success: boolean; data: BookingsSummary }>(
      `/api/studio/${entityId}/bookings/summary?${bookingListQuery({ ...params, page: undefined, limit: undefined })}`,
    ),

  // V2-09 — the studio books for a customer, or cancels a booking.
  createManualBooking: (
    entityId: string,
    data: { session_id: string; customer: { name: string; email: string; phone: string }; notes?: string | null },
  ) =>
    apiClient<{ success: boolean; data: { id: string } }>(`/api/studio/${entityId}/bookings`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  cancelBooking: (entityId: string, bookingId: string, reason?: string) =>
    apiClient<{ success: boolean; data: { cancelled: boolean; credit_pack_id: string | null } }>(
      `/api/studio/${entityId}/bookings/${bookingId}/cancel`,
      { method: "POST", body: JSON.stringify({ reason: reason || null }) },
    ),

  checkinBooking: (entityId: string, bookingId: string) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/bookings/${bookingId}/checkin`, {
      method: "POST",
    }),

  // Spec C — direct-channel confirmation flow
  // Scan a guest QR (or type its BK- code) at the desk: a pending direct
  // reservation is confirmed AND checked in one step.
  scanBooking: (entityId: string, code: string) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/bookings/scan`, {
      method: "POST",
      body: JSON.stringify({ code }),
    }),

  updatePricing: (entityId: string, serviceId: string, pricing: { credit_price?: number }) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/services/${serviceId}/pricing`, {
      method: "PUT",
      body: JSON.stringify(pricing),
    }),

  getServices: (entityId: string, all?: boolean) =>
    apiClient<{ success: boolean; data: any[] }>(`/api/studio/${entityId}/services${all ? "?all=true" : ""}`),

  createService: (entityId: string, data: Record<string, any>) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/services`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateService: (entityId: string, serviceId: string, data: Record<string, any>) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/services/${serviceId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteService: (entityId: string, serviceId: string) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/services/${serviceId}`, {
      method: "DELETE",
    }),

  // Desk (V2-08) — day view, attendance, payment at the desk, close session.
  getDeskDay: (entityId: string, date: string) =>
    apiClient<{ success: boolean; data: DeskSession[] }>(`/api/studio/${entityId}/desk/day?date=${date}`),

  setAttendance: (entityId: string, bookingId: string, value: DeskAttendance) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/bookings/${bookingId}/attendance`, {
      method: "POST",
      body: JSON.stringify({ value }),
    }),

  collectPayment: (
    entityId: string,
    bookingId: string,
    data: {
      kind: DeskSaleKind;
      offer_id?: string;
      method: DeskPaymentMethod;
      discount?: { type: "amount" | "percent"; value: number; reason: string } | null;
    },
  ) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/bookings/${bookingId}/collect`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  usePack: (entityId: string, bookingId: string, packId?: string) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/bookings/${bookingId}/use-pack`, {
      method: "POST",
      body: JSON.stringify(packId ? { pack_id: packId } : {}),
    }),

  closeSession: (entityId: string, sessionId: string, markRemainingAbsent: boolean) =>
    apiClient<{ success: boolean; data: { closed: boolean; marked_absent: number } }>(
      `/api/studio/${entityId}/sessions/${sessionId}/close`,
      { method: "POST", body: JSON.stringify({ mark_remaining_absent: markRemainingAbsent }) },
    ),

  // Offers — trials (linked to services) and session packs (all services).
  getOffers: (entityId: string, all?: boolean) =>
    apiClient<{ success: boolean; data: StudioOffer[] }>(
      `/api/studio/${entityId}/offers${all ? "?all=true" : ""}`,
    ),

  createOffer: (entityId: string, data: StudioOfferInput) =>
    apiClient<{ success: boolean; data: StudioOffer }>(`/api/studio/${entityId}/offers`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateOffer: (entityId: string, offerId: string, data: Partial<Omit<StudioOfferInput, "kind">>) =>
    apiClient<{ success: boolean; data: StudioOffer }>(`/api/studio/${entityId}/offers/${offerId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteOffer: (entityId: string, offerId: string) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/offers/${offerId}`, {
      method: "DELETE",
    }),

  getProfile: (entityId: string) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/profile`),

  updateProfile: (entityId: string, data: Record<string, any>) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/profile`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  // Gallery / media — studio photos. The default cover is the item with
  // is_primary = true (also synced to the entity's cover_image_url).
  getMedia: (entityId: string) =>
    apiClient<{ success: boolean; data: EntityMedia[] }>(`/api/studio/${entityId}/media`),

  // Mint a signed upload URL for direct browser→Storage upload of a gallery photo.
  createMediaUploadUrl: (
    entityId: string,
    data: { filename?: string; contentType?: string },
  ) =>
    apiClient<{
      success: boolean;
      data: { bucket: string; path: string; token: string; signedUrl: string; publicUrl: string };
    }>(`/api/studio/${entityId}/media/upload-url`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  addMedia: (entityId: string, data: { url: string; title?: string }) =>
    apiClient<{ success: boolean; data: EntityMedia }>(`/api/studio/${entityId}/media`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  setPrimaryMedia: (entityId: string, mediaId: string) =>
    apiClient<{ success: boolean; data: EntityMedia }>(
      `/api/studio/${entityId}/media/${mediaId}/primary`,
      { method: "POST" },
    ),

  deleteMedia: (entityId: string, mediaId: string) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/media/${mediaId}`, {
      method: "DELETE",
    }),

  // Booking policies (studio-wide defaults).
  // rc.10 — studio notifications: the signed-in member's bell and choices.
  getNotifications: (entityId: string, params: { limit?: number; offset?: number; unread?: boolean } = {}) => {
    const q = new URLSearchParams();
    if (params.limit) q.set("limit", String(params.limit));
    if (params.offset) q.set("offset", String(params.offset));
    if (params.unread) q.set("unread", "true");
    return apiClient<{ success: boolean; data: StudioNotificationPage }>(
      `/api/studio/${entityId}/notifications?${q.toString()}`,
    );
  },

  getUnreadNotificationCount: (entityId: string) =>
    apiClient<{ success: boolean; data: { unread: number } }>(`/api/studio/${entityId}/notifications/unread-count`),

  markNotificationsRead: (entityId: string, ids?: string[]) =>
    apiClient<{ success: boolean; data: { unread: number } }>(`/api/studio/${entityId}/notifications/read`, {
      method: "POST",
      body: JSON.stringify(ids ? { ids } : {}),
    }),

  getNotificationPrefs: (entityId: string) =>
    apiClient<{ success: boolean; data: StudioNotificationPref[] }>(`/api/studio/${entityId}/notification-prefs`),

  updateNotificationPrefs: (entityId: string, prefs: StudioNotificationPref[]) =>
    apiClient<{ success: boolean; data: StudioNotificationPref[] }>(`/api/studio/${entityId}/notification-prefs`, {
      method: "PUT",
      body: JSON.stringify({ prefs }),
    }),

  getPolicies: (entityId: string) =>
    apiClient<{ success: boolean; data: EntityPolicies }>(`/api/studio/${entityId}/policies`),

  updatePolicies: (entityId: string, data: Partial<EntityPolicies>) =>
    apiClient<{ success: boolean; data: EntityPolicies }>(`/api/studio/${entityId}/policies`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  // `all` includes inactive instructors (studio management table).
  getProviders: (entityId: string, all?: boolean) =>
    apiClient<{ success: boolean; data: any[] }>(
      `/api/studio/${entityId}/providers${all ? "?all=true" : ""}`,
    ),

  createProvider: (entityId: string, data: Record<string, any>) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/providers`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateProvider: (entityId: string, providerId: string, data: Record<string, any>) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/providers/${providerId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    }),

  deleteProvider: (entityId: string, providerId: string) =>
    apiClient<{ success: boolean; message: string }>(`/api/studio/${entityId}/providers/${providerId}`, {
      method: "DELETE",
    }),

  inviteProvider: (entityId: string, data: { name: string; email?: string }) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/providers/invite`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  getInsights: (entityId: string, range: { from: string; to: string }) => {
    const params = new URLSearchParams({
      from: range.from,
      to: range.to,
      tz: String(new Date().getTimezoneOffset()),
    });
    return apiClient<{ success: boolean; data: StudioInsights }>(
      `/api/studio/${entityId}/insights?${params}`
    );
  },

  searchUsers: (entityId: string, email: string) =>
    apiClient<{ success: boolean; data: { id: string; name: string; email: string; avatar_url: string | null; city: string | null }[] }>(
      `/api/studio/${entityId}/search-users?email=${encodeURIComponent(email)}`
    ),

  getTeam: (entityId: string) =>
    apiClient<{ success: boolean; data: any[] }>(`/api/studio/${entityId}/team`),

  addTeamMember: (
    entityId: string,
    data: { email: string; name?: string; role: "manager" | "staff" },
  ) =>
    apiClient<{
      success: boolean;
      data: { member: any; invited: boolean; alreadyMember: boolean };
    }>(`/api/studio/${entityId}/team`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateTeamMemberRole: (entityId: string, userId: string, role: string) =>
    apiClient<{ success: boolean; data: any }>(`/api/studio/${entityId}/team/${userId}`, {
      method: "PUT",
      body: JSON.stringify({ role }),
    }),

  removeTeamMember: (entityId: string, userId: string) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/team/${userId}`, {
      method: "DELETE",
    }),

  // ==========================================================================
  // CUSTOMERS (CRM) — Spec C
  // ==========================================================================

  listCustomers: (
    entityId: string,
    params?: {
      search?: string;
      channelId?: string;
      acquisitionSource?: string;
      filter?: CustomerListFilter;
      sortBy?: "last_booking_at" | "lifetime_value_mad" | "total_bookings" | "created_at" | "name";
      sortOrder?: "asc" | "desc";
      limit?: number;
      offset?: number;
    },
  ) => {
    const q = new URLSearchParams();
    if (params?.search) q.set("search", params.search);
    if (params?.channelId) q.set("channelId", params.channelId);
    if (params?.acquisitionSource) q.set("acquisitionSource", params.acquisitionSource);
    if (params?.filter) q.set("filter", params.filter);
    if (params?.sortBy) q.set("sortBy", params.sortBy);
    if (params?.sortOrder) q.set("sortOrder", params.sortOrder);
    if (params?.limit != null) q.set("limit", String(params.limit));
    if (params?.offset != null) q.set("offset", String(params.offset));
    return apiClient<{ success: boolean; data: EntityCustomer[]; total: number }>(
      `/api/studio/${entityId}/customers?${q}`,
    );
  },

  getCustomer: (entityId: string, customerId: string) =>
    apiClient<{ success: boolean; data: EntityCustomer }>(
      `/api/studio/${entityId}/customers/${customerId}`,
    ),

  updateCustomer: (
    entityId: string,
    customerId: string,
    update: { notes?: string | null; tags?: string[]; marketing_email_consent?: boolean; trial_used?: boolean },
  ) =>
    apiClient<{ success: boolean; data: EntityCustomer }>(
      `/api/studio/${entityId}/customers/${customerId}`,
      { method: "PATCH", body: JSON.stringify(update) },
    ),

  /** V2-11 — "Nouveau client", optionally with a pack sold right away. */
  createCustomer: (
    entityId: string,
    data: {
      name: string;
      email: string;
      phone: string;
      notes?: string | null;
      trial_used?: boolean;
      /** Language of the customer's emails. */
      preferred_language?: "fr" | "en";
      /** Welcome email (default true). */
      send_welcome?: boolean;
      sale?: CounterSaleInput | null;
    },
  ) =>
    apiClient<{ success: boolean; data: { customer: EntityCustomer; sale: CounterSaleResult | null } }>(
      `/api/studio/${entityId}/customers`,
      { method: "POST", body: JSON.stringify(data) },
    ),

  /** V2-12 — Fiche client. */
  getCustomerProfile: (entityId: string, customerId: string) =>
    apiClient<{ success: boolean; data: CustomerProfile }>(
      `/api/studio/${entityId}/customers/${customerId}/profile`,
    ),

  /** V2-12 — contact edit (name / email / phone) + notes + trial flag. */
  editCustomer: (
    entityId: string,
    customerId: string,
    data: { name?: string; email?: string; phone?: string; notes?: string | null; trial_used?: boolean },
  ) =>
    apiClient<{ success: boolean; data: EntityCustomer }>(`/api/studio/${entityId}/customers/${customerId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  adjustPack: (
    entityId: string,
    packId: string,
    data: { delta?: number; expires_at?: string | null; reason: string },
  ) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/packs/${packId}/adjust`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  /** Give a late cancellation back (V2-15, manager). */
  waiveLateCancel: (entityId: string, bookingId: string) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/bookings/${bookingId}/waive-late-cancel`, {
      method: "POST",
    }),

  voidSale: (entityId: string, saleId: string, data: { reason: SaleVoidReason; note?: string | null }) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/sales/${saleId}/void`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  mergeCustomer: (entityId: string, targetId: string, sourceId: string) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/customers/${targetId}/merge`, {
      method: "POST",
      body: JSON.stringify({ source_id: sourceId }),
    }),

  dismissDuplicate: (entityId: string, customerId: string, otherId: string) =>
    apiClient<{ success: boolean }>(`/api/studio/${entityId}/customers/${customerId}/not-duplicate`, {
      method: "POST",
      body: JSON.stringify({ other_id: otherId }),
    }),

  /** V2-11 — "Ajouter une vente": a pack sold at the counter, no booking. */
  sellToCustomer: (entityId: string, customerId: string, data: CounterSaleInput) =>
    apiClient<{ success: boolean; data: CounterSaleResult }>(
      `/api/studio/${entityId}/customers/${customerId}/sales`,
      { method: "POST", body: JSON.stringify(data) },
    ),

  // ==========================================================================
  // CHANNEL PREFERENCES (per-entity opt-out for channel types)
  // ==========================================================================

  getChannelPrefs: (entityId: string) =>
    apiClient<{ success: boolean; data: ChannelPrefs }>(
      `/api/studio/${entityId}/channel-prefs`,
    ),

  updateChannelPrefs: (entityId: string, prefs: Partial<ChannelPrefs>) =>
    apiClient<{ success: boolean; data: ChannelPrefs }>(
      `/api/studio/${entityId}/channel-prefs`,
      { method: "PATCH", body: JSON.stringify(prefs) },
    ),

  // Spec C — branding
  getBranding: (entityId: string) =>
    apiClient<{ success: boolean; data: { primary_color: string | null } }>(
      `/api/studio/${entityId}/branding`,
    ),

  updateBranding: (entityId: string, primary_color: string | null) =>
    apiClient<{ success: boolean; data: { primary_color: string | null } }>(
      `/api/studio/${entityId}/branding`,
      { method: "PATCH", body: JSON.stringify({ primary_color }) },
    ),

  // Spec D groundwork — payout method
  getPayoutMethod: (entityId: string) =>
    apiClient<{ success: boolean; data: EntityPayoutMethod | null }>(
      `/api/studio/${entityId}/payout-method`,
    ),

  updatePayoutMethod: (entityId: string, body: PayoutMethodInput) =>
    apiClient<{ success: boolean; data: EntityPayoutMethod }>(
      `/api/studio/${entityId}/payout-method`,
      { method: "PUT", body: JSON.stringify(body) },
    ),

  // Tier 2 — mark onboarding wizard complete (stamps entities.onboarded_at)
  completeOnboarding: (entityId: string) =>
    apiClient<{ success: boolean; data: { id: string; onboarded_at: string } }>(
      `/api/studio/${entityId}/onboarding/complete`,
      { method: "POST" },
    ),

  // Channel deactivation — impact preview + apply with policy.
  // Used when a studio is about to turn off a channel that has live sessions.
  getChannelImpact: (entityId: string, type: ChannelDeactivationType) =>
    apiClient<{ success: boolean; data: ChannelImpact }>(
      `/api/studio/${entityId}/channels/${type}/impact`,
    ),

  deactivateChannel: (
    entityId: string,
    type: ChannelDeactivationType,
    policy: ChannelDeactivationPolicy,
  ) =>
    apiClient<{
      success: boolean;
      data: { policy: ChannelDeactivationPolicy; affected_sessions: number; channel_disabled: true };
    }>(`/api/studio/${entityId}/channels/${type}/deactivate`, {
      method: "POST",
      body: JSON.stringify({ policy }),
    }),
};

export type ChannelDeactivationType =
  | "marketplace"
  | "direct_hosted"
  | "direct_link"
  | "direct_embed";

export type ChannelDeactivationPolicy = "release" | "unpublish" | "keep";

export interface ChannelImpact {
  /** Future sessions currently published to this channel. */
  upcoming_sessions: number;
  /** Sum of allocated_capacity across those sessions for this channel. */
  allocated_seats: number;
  /** Pending / confirmed / checked-in bookings on this channel for those sessions. */
  confirmed_bookings: number;
  /** Sessions where this is the ONLY channel — would go dark under `unpublish`. */
  only_channel_sessions: number;
}

export interface EntityPayoutMethod {
  id: string;
  entity_id: string;
  method_type: "bank_transfer";
  account_holder: string;
  iban: string | null;
  bank_name: string | null;
  swift_bic: string | null;
  provider_recipient_id: string | null;
  is_verified: boolean;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PayoutMethodInput {
  account_holder: string;
  iban?: string;
  bank_name?: string;
  swift_bic?: string;
}

export interface EntityMedia {
  id: string;
  entity_id: string;
  url: string;
  thumbnail_url: string | null;
  title: string | null;
  display_order: number;
  is_primary: boolean;
  media_type: string;
}

export interface EntityPolicies {
  /** Cancel at least this many hours before start for a full refund. */
  cancellation_free_hours: number;
  /** Bookings close this many minutes before start (0 = no cutoff). */
  booking_cutoff_minutes: number;
  /** Customers can book at most this many days ahead (direct channels). */
  booking_horizon_days: number;
  /** Max upcoming bookings per customer without a pack (0 = no limit). */
  max_open_bookings: number;
  /** Email the customer when the desk marks them absent. Off by default. */
  absence_email: boolean;
}

export interface ChannelPrefs {
  marketplace_enabled: boolean;
  direct_hosted_enabled: boolean;
  direct_link_enabled: boolean;
  direct_embed_enabled: boolean;
  /** Studio-set marketplace markup %. null = dynamic pricing (no override). */
  marketplace_markup_pct: number | null;
}

export interface StudioBookingRow {
  id: string;
  entity_id: string;
  service_id: string;
  session_id: string;
  channel_id: string | null;
  /** Booking reference (BK-…). */
  qr_code: string | null;
  user_id: string | null;
  status: string;
  payment_type: string;
  booking_date: string | null;
  price_mad_at_booking: number | null;
  markup_pct_at_booking: number | null;
  credits_charged: number | null;
  guest_email: string | null;
  guest_name: string | null;
  guest_phone: string | null;
  notes: string | null;
  cancellation_reason: string | null;
  created_at: string;
  // v2.0.0 desk states (V2-08)
  payment_status: DeskPaymentStatus | null;
  attendance_status: DeskAttendance;
  /** Cancelled after the free-cancellation window (V2-15). */
  late_cancel?: boolean | null;
  sale_type: DeskSaleKind | null;
  metadata: { source?: string } | null;
  service: { id: string; name: string } | null;
  session: {
    start_time: string;
    end_time: string;
    closed_at?: string | null;
    provider: { name: string } | null;
  } | null;
  channel: { id: string; type: AcquisitionSource; label: string; slug: string } | null;
  user: { id: string; name: string | null; email: string } | null;
}

export type AcquisitionSource =
  | "marketplace"
  | "direct_hosted"
  | "direct_link"
  | "direct_embed"
  | "manual"
  | "unknown";

export interface EntityCustomer {
  id: string;
  entity_id: string;
  user_id: string | null;
  email: string;
  name: string;
  phone: string | null;
  first_seen_at: string;
  first_seen_via_channel_id: string | null;
  acquisition_source: AcquisitionSource;
  total_bookings: number;
  confirmed_bookings: number;
  completed_bookings: number;
  cancelled_bookings: number;
  no_shows: number;
  lifetime_value_mad: number;
  last_booking_at: string | null;
  notes: string | null;
  tags: string[];
  marketing_email_consent: boolean;
  trial_used: boolean;
  created_at: string;
  updated_at: string;
  // From the entity_customer_overview view (V2-11)
  sessions_remaining: number;
  active_packs: number;
  pack_expires_at: string | null;
  balance_due_mad: number;
  unpaid_bookings: number;
}

export type CustomerListFilter = "active_pack" | "expiring" | "balance_due";

export interface CounterSaleInput {
  offer_id: string;
  method: DeskPaymentMethod;
  discount?: { type: "amount" | "percent"; value: number; reason: string } | null;
}

export type SaleVoidReason = "entry_error" | "wrong_customer" | "wrong_amount_or_method" | "duplicate" | "other";

export interface CustomerPackEntry {
  id: string;
  type: "purchase" | "consume" | "return" | "adjust" | "void";
  delta: number;
  booking_id: string | null;
  reason: string | null;
  created_at: string;
}

export interface CustomerPack {
  id: string;
  label: string;
  sessions_total: number;
  unit_price_mad: number;
  purchased_at: string;
  expires_at: string | null;
  voided_at: string | null;
  sale_id: string | null;
  remaining: number;
  /** Sessions booked with the pack, not checked in yet. */
  booked: number;
  /** Sessions the customer can still book. */
  available: number;
  /** Sessions taken (attended, absent, late cancellation). */
  used: number;
  status: "active" | "exhausted" | "expired" | "voided";
  entries: CustomerPackEntry[];
}

export interface CustomerSale {
  id: string;
  kind: DeskSaleKind;
  label: string;
  sessions_count: number;
  catalog_price_mad: number;
  discount_mad: number;
  discount_reason: string | null;
  amount_mad: number;
  status: "to_pay" | "paid" | "voided";
  payment_method: DeskPaymentMethod | null;
  paid_at: string | null;
  voided_at: string | null;
  void_reason: SaleVoidReason | null;
  void_note: string | null;
  booking_id: string | null;
  created_at: string;
}

export interface CustomerBooking {
  id: string;
  status: string;
  payment_status: string | null;
  attendance_status: string | null;
  sale_type: DeskSaleKind | null;
  price_mad_at_booking: number | null;
  late_cancel: boolean | null;
  /** Late cancellation given back by the studio (V2-15). */
  late_cancel_waived_at: string | null;
  qr_code: string | null;
  created_at: string;
  customer_pack_id: string | null;
  cancellation_type: string | null;
  session: { start_time: string; end_time: string } | null;
  service: { name: string } | null;
  channel: { type: string } | null;
}

export interface CustomerDuplicate {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  total_bookings: number;
  created_at: string;
}

export interface CustomerProfile {
  customer: EntityCustomer;
  packs: CustomerPack[];
  sales: CustomerSale[];
  bookings: CustomerBooking[];
  duplicates: CustomerDuplicate[];
  /** Same rule as the booking page and the desk (API trialEligibility). */
  trial_status: TrialStatus;
}

export interface CounterSaleResult {
  sale_id: string;
  pack_id: string | null;
  amount_mad: number;
}

// ============================================================================
// STUDIO NOTIFICATIONS (rc.10)
// ============================================================================

export type StudioNotificationEvent = "booking_created" | "booking_cancelled" | "customer_created";

export interface StudioNotification {
  id: string;
  type: `studio.${StudioNotificationEvent}`;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
  data: {
    entity_id: string;
    link: string;
    booking_id?: string;
    entity_customer_id?: string | null;
    customer_name?: string;
    session_name?: string;
    start?: string | null;
    late?: boolean;
  };
}

export interface StudioNotificationPage {
  notifications: StudioNotification[];
  total: number;
  unread: number;
}

export interface StudioNotificationPref {
  event: StudioNotificationEvent;
  in_app: boolean;
  email: boolean;
}
