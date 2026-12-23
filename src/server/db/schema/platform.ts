import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, organizationId, updatedAt } from "./_shared";
import type { SubscriptionLimits } from "@/lib/subscription-limits";
import type { PracticeSpecialty } from "@/lib/practice-specialties";

// ---------------------------------------------------------------------------
// Platform level (not tenant-scoped). Contains no clinical data.
// ---------------------------------------------------------------------------

export const userStatus = pgEnum("user_status", ["active", "disabled"]);
export const platformRole = pgEnum("platform_role", ["none", "operator"]);

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    locale: text("locale").notNull().default("fr"),
    status: userStatus("status").notNull().default("active"),
    /** Platform operators administer tenants; this grants NO patient-data access. */
    platformRole: platformRole("platform_role").notNull().default("none"),
    mfaEnabled: boolean("mfa_enabled").notNull().default(false),
    /** AES-GCM protected TOTP secret; never returned by account reads. */
    mfaSecret: text("mfa_secret"),
    /** SHA-256 hashes of single-use recovery codes. */
    mfaRecoveryCodes: text("mfa_recovery_codes").array().notNull().default(sql`'{}'::text[]`),
    mfaPendingSecret: text("mfa_pending_secret"),
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_lower_uq").on(sql`lower(${t.email})`)],
);

/** Singleton commercial settings. Platform-only: no clinic can read or change these rows directly. */
export const platformSettings = pgTable(
  "platform_settings",
  {
    singleton: boolean("singleton").primaryKey().default(true),
    autoAcceptTrials: boolean("auto_accept_trials").notNull().default(false),
    /** Operator who explicitly authorized the current automatic-provisioning mode. */
    authorizedByUserId: uuid("authorized_by_user_id").references(() => users.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("platform_settings_singleton_ck", sql`${t.singleton} = true`),
    check("platform_settings_auto_authorizer_ck", sql`not ${t.autoAcceptTrials} or ${t.authorizedByUserId} is not null`),
  ],
);

/** Append-only audit of platform-setting changes (platform data, never tenant or clinical data). */
export const platformSettingEvents = pgTable(
  "platform_setting_events",
  {
    id: id(),
    setting: text("setting").notNull(),
    previousValue: boolean("previous_value").notNull(),
    newValue: boolean("new_value").notNull(),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("platform_setting_events_time_idx").on(t.occurredAt),
    check("platform_setting_events_setting_ck", sql`${t.setting} in ('auto_accept_trials')`),
  ],
);

/** Commercial catalogue identity. Prices and included limits live in immutable versions below. */
export const subscriptionPlans = pgTable(
  "subscription_plans",
  {
    id: id(),
    code: text("code").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("subscription_plans_code_lower_uq").on(sql`lower(${t.code})`),
    check("subscription_plans_code_ck", sql`${t.code} ~ '^[a-z][a-z0-9_-]{1,39}$'`),
  ],
);

/** A price/module/limit change always creates a new immutable version. */
export const subscriptionPlanVersions = pgTable(
  "subscription_plan_versions",
  {
    id: id(),
    planId: uuid("plan_id").notNull().references(() => subscriptionPlans.id),
    version: integer("version").notNull(),
    nameFr: text("name_fr").notNull(),
    nameEn: text("name_en").notNull(),
    nameAr: text("name_ar").notNull(),
    priceMinor: bigint("price_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    billingPeriodMonths: integer("billing_period_months").notNull().default(1),
    includedModules: text("included_modules").array().notNull(),
    limits: jsonb("limits").$type<SubscriptionLimits>().notNull().default({}),
    reason: text("reason").notNull(),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("subscription_plan_versions_plan_version_uq").on(t.planId, t.version),
    index("subscription_plan_versions_plan_idx").on(t.planId, t.version),
    check("subscription_plan_versions_version_ck", sql`${t.version} > 0`),
    check("subscription_plan_versions_price_ck", sql`${t.priceMinor} >= 0`),
    check("subscription_plan_versions_currency_ck", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("subscription_plan_versions_period_ck", sql`${t.billingPeriodMonths} between 1 and 36`),
    check("subscription_plan_versions_names_ck", sql`
      length(trim(${t.nameFr})) between 1 and 120
      and length(trim(${t.nameEn})) between 1 and 120
      and length(trim(${t.nameAr})) between 1 and 120
      and length(trim(${t.reason})) between 1 and 1000
    `),
  ],
);

/** Append-only operator journal for catalogue lifecycle changes. */
export const subscriptionPlanEvents = pgTable(
  "subscription_plan_events",
  {
    id: id(),
    planId: uuid("plan_id").notNull().references(() => subscriptionPlans.id),
    planVersionId: uuid("plan_version_id").references(() => subscriptionPlanVersions.id),
    action: text("action").notNull(),
    reason: text("reason").notNull(),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("subscription_plan_events_plan_time_idx").on(t.planId, t.occurredAt),
    check("subscription_plan_events_action_ck", sql`${t.action} in ('created', 'versioned', 'activated', 'archived')`),
    check("subscription_plan_events_reason_ck", sql`length(trim(${t.reason})) between 1 and 1000`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    /** SHA-256 hex of the opaque token; the raw token only lives in the cookie. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    activeOrganizationId: uuid("active_organization_id").references(
      () => organizations.id,
    ),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

// ---------------------------------------------------------------------------
// Organization (tenant) boundary
// ---------------------------------------------------------------------------

export const organizationKind = pgEnum("organization_kind", [
  "solo",
  "group",
  "specialist",
  "pediatric",
  "multi_branch",
]);
export const organizationStatus = pgEnum("organization_status", [
  "onboarding",
  "active",
  "suspended",
  "closed",
]);
export const verificationStatus = pgEnum("verification_status", [
  "unverified",
  "pending",
  "verified",
  "rejected",
]);
export const subscriptionAccessStatus = pgEnum("subscription_access_status", [
  "active",
  "suspended",
  "revoked",
]);
export const subscriptionPaymentMethod = pgEnum("subscription_payment_method", [
  "ccp",
  "baridimob",
  "bank_transfer",
  "cash",
  "other",
]);

export type OrganizationSettings = {
  /** Display symbol for the default currency, e.g. "DA" for DZD. */
  currencyDisplay?: string;
  dateFormat?: "DD/MM/YYYY";
  /** Max discount (basis points) a user with price.override may apply without approval. */
  discountLimitBp?: number;
  /**
   * Stock use from completed procedures: "suggest" (default) lists consumables
   * for staff confirmation; "auto" consumes FEFO immediately when stock allows.
   * Planned appointments never reduce stock.
   */
  consumablesMode?: "suggest" | "auto";
  /** Automatic WhatsApp appointment reminders (module whatsapp_reminders), switched on by the clinic. */
  autoReminders?: { enabled: boolean };
  /** Patient follow-ups: recall delay and per-language message templates (empty = built-in default). */
  followUps?: {
    recallMonths?: number;
    templates?: Partial<Record<"appointment_reminder" | "recall" | "treatment_followup" | "estimate_followup" | "no_show" | "after_visit" | "referral_thanks" | "installment_due" | "vaccination_due", Partial<Record<"fr" | "en" | "ar", string>>>>;
    /** Google (or other) review page, https only; appended to after-visit messages when set. */
    reviewUrl?: string | null;
    /** Clinic-written care instructions per catalog category id and language (none by default). */
    aftercare?: Record<string, Partial<Record<"fr" | "en" | "ar", string>>>;
  };
  /** Clinic financing rules for payment schedules (see src/lib/financing.ts); no fee or interest is ever added. */
  financing?: { minDepositPercent?: number; maxMonths?: number };
};

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  kind: organizationKind("kind").notNull().default("solo"),
  /** Specialties practised (one or more, docs/SPECIALTIES.md); decide default roles, price list and dental-only tools. */
  practiceSpecialties: text("practice_specialties").array().$type<PracticeSpecialty[]>().notNull().default(sql`'{dentistry}'::text[]`),
  status: organizationStatus("status").notNull().default("onboarding"),
  /** Unverified organizations may not request access to shared patient profiles. */
  verificationStatus: verificationStatus("verification_status")
    .notNull()
    .default("unverified"),
  countryCode: text("country_code").notNull().default("DZ"),
  defaultLocale: text("default_locale").notNull().default("fr"),
  defaultCurrency: text("default_currency").notNull().default("DZD"),
  timezone: text("timezone").notNull().default("Africa/Algiers"),
  enabledModules: text("enabled_modules")
    .array()
    .notNull()
    .default(sql`ARRAY['core']::text[]`),
  /** Free trial end, set by the platform operator; null = not on trial (paid). After it the clinic is read-only. */
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  /** Inclusive paid subscription period. Null dates preserve older unlimited paid clinics until the operator reviews them. */
  subscriptionStartsOn: date("subscription_starts_on"),
  subscriptionPaidUntil: date("subscription_paid_until"),
  /** Commercial access is independent from the clinic's operational onboarding/status lifecycle. */
  subscriptionAccess: subscriptionAccessStatus("subscription_access").notNull().default("active"),
  subscriptionAccessReason: text("subscription_access_reason"),
  subscriptionAccessChangedAt: timestamp("subscription_access_changed_at", { withTimezone: true }),
  /** Current immutable catalogue version, if this clinic has been put on a named plan. */
  subscriptionPlanVersionId: uuid("subscription_plan_version_id").references(() => subscriptionPlanVersions.id),
  /** Effective limits for this clinic; absent keys are unlimited. Platform-controlled. */
  subscriptionLimits: jsonb("subscription_limits").$type<SubscriptionLimits>().notNull().default({}),
  settings: jsonb("settings").$type<OrganizationSettings>().notNull().default({}),
  /**
   * Which copy is in charge of this clinic's data: "cloud" (the hosted copy is the only one) or "clinic"
   * (a computer at the clinic is in charge and works offline; the hosted copy is kept in sync and is
   * read-only for staff). See docs/ARCHITECTURE.md "Offline clinic computer and cloud sync".
   */
  dataHome: text("data_home").$type<"cloud" | "clinic">().notNull().default("cloud"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  check("organizations_practice_specialties_ck", sql`cardinality(${t.practiceSpecialties}) between 1 and 14 and ${t.practiceSpecialties} <@ ARRAY['dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other']::text[]`),
]);

/** Append-only history of plan assignment and exact effective modules/limits. */
export const subscriptionPlanAssignments = pgTable(
  "subscription_plan_assignments",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => organizations.id),
    planVersionId: uuid("plan_version_id").notNull().references(() => subscriptionPlanVersions.id),
    effectiveModules: text("effective_modules").array().notNull(),
    effectiveLimits: jsonb("effective_limits").$type<SubscriptionLimits>().notNull(),
    reason: text("reason").notNull(),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("subscription_plan_assignments_clinic_time_idx").on(t.clinicId, t.assignedAt),
    check("subscription_plan_assignments_reason_ck", sql`length(trim(${t.reason})) between 1 and 1000`),
  ],
);

/** Platform-only subscription receipts. They contain commercial metadata, never clinic, patient, or clinical data. */
export const subscriptionPayments = pgTable(
  "subscription_payments",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => organizations.id),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    method: subscriptionPaymentMethod("method").notNull(),
    reference: text("reference"),
    receivedOn: date("received_on").notNull(),
    periodStartsOn: date("period_starts_on").notNull(),
    periodEndsOn: date("period_ends_on").notNull(),
    note: text("note"),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("subscription_payments_clinic_date_idx").on(t.clinicId, t.receivedOn),
    check("subscription_payments_amount_ck", sql`${t.amountMinor} > 0`),
    check("subscription_payments_currency_ck", sql`${t.currency} ~ '^[A-Z]{3}$'`),
    check("subscription_payments_period_ck", sql`${t.periodEndsOn} >= ${t.periodStartsOn}`),
    check("subscription_payments_text_ck", sql`
      (${t.reference} is null or length(trim(${t.reference})) between 1 and 160)
      and (${t.note} is null or length(${t.note}) <= 1000)
    `),
  ],
);

/** Append-only commercial decisions. This is the operator-visible source of truth for access and date changes. */
export const subscriptionEvents = pgTable(
  "subscription_events",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => organizations.id),
    action: text("action").notNull(),
    paymentId: uuid("payment_id").references(() => subscriptionPayments.id),
    previousAccess: subscriptionAccessStatus("previous_access"),
    newAccess: subscriptionAccessStatus("new_access").notNull(),
    previousStartsOn: date("previous_starts_on"),
    newStartsOn: date("new_starts_on"),
    previousPaidUntil: date("previous_paid_until"),
    newPaidUntil: date("new_paid_until"),
    reason: text("reason"),
    actorUserId: uuid("actor_user_id").notNull().references(() => users.id),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("subscription_events_clinic_time_idx").on(t.clinicId, t.occurredAt),
    check("subscription_events_action_ck", sql`${t.action} in ('payment_recorded', 'period_adjusted', 'access_changed')`),
    check("subscription_events_reason_ck", sql`${t.reason} is null or length(trim(${t.reason})) between 1 and 1000`),
  ],
);

export const legalEntities = pgTable("legal_entities", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  legalName: text("legal_name").notNull(),
  /** Country-specific identifiers (e.g. NIF, NIS, RC, AI in Algeria). Configurable, not assumed. */
  identifiers: jsonb("identifiers").$type<Record<string, string>>().notNull().default({}),
  address: text("address"),
  currency: text("currency").notNull().default("DZD"),
  invoicePrefix: text("invoice_prefix").notNull().default("F"),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: createdAt(),
});

export const branches = pgTable("branches", {
  id: id(),
  organizationId: organizationId().references(() => organizations.id),
  legalEntityId: uuid("legal_entity_id")
    .notNull()
    .references(() => legalEntities.id),
  name: text("name").notNull(),
  address: text("address"),
  /** Two-digit wilaya code (src/lib/wilayas.ts). The professional directory opens on this wilaya. */
  wilaya: text("wilaya"),
  phone: text("phone"),
  email: text("email"),
  timezone: text("timezone").notNull().default("Africa/Algiers"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
}, (t) => [
  check("branches_wilaya_ck", sql`${t.wilaya} is null or ${t.wilaya} ~ '^(0[1-9]|[1-5][0-9]|6[0-9])$'`),
]);

export const roles = pgTable(
  "roles",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    key: text("key").notNull(),
    name: text("name").notNull(),
    permissions: text("permissions").array().notNull().default(sql`'{}'::text[]`),
    isSystem: boolean("is_system").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("roles_org_key_uq").on(t.organizationId, t.key),
    // Target of tenant-bound composite foreign keys (membership_roles).
    unique("roles_id_org_uq").on(t.id, t.organizationId),
  ],
);

export const membershipStatus = pgEnum("membership_status", [
  "invited",
  "active",
  "deactivated",
]);

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id),
    status: membershipStatus("status").notNull().default("active"),
    displayName: text("display_name").notNull(),
    /** Professional title shown on documents, e.g. "Dr". */
    title: text("title"),
    /** Provider profile used by the honoraria (practitioner fees) ledger. */
    specialty: text("specialty"),
    /** Clinical modules this staff member may work in. A database trigger fills the clinic scope for legacy inserts. */
    practiceSpecialties: text("practice_specialties").array().$type<PracticeSpecialty[]>().notNull().default(sql`'{}'::text[]`),
    /** Default practitioner share of the fees, in basis points (3000 = 30%). */
    defaultFeeRateBp: integer("default_fee_rate_bp").notNull().default(0),
    isProvider: boolean("is_provider").notNull().default(false),
    /** Curated, accessible color key used to identify this practitioner in the agenda. */
    agendaColor: text("agenda_color").notNull().default("forest"),
    /** null = all branches of the organization. */
    branchIds: uuid("branch_ids").array(),
    createdAt: createdAt(),
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("memberships_org_user_uq").on(t.organizationId, t.userId),
    index("memberships_user_idx").on(t.userId),
    // Target of tenant-bound composite foreign keys (membership_roles).
    unique("memberships_id_org_uq").on(t.id, t.organizationId),
    check("memberships_default_fee_rate_valid", sql`${t.defaultFeeRateBp} between 0 and 10000`),
    check("memberships_agenda_color_ck", sql`${t.agendaColor} in ('forest','ocean','sky','amber','rose','violet','teal','slate')`),
    check("memberships_practice_specialties_ck", sql`cardinality(${t.practiceSpecialties}) between 1 and 14 and ${t.practiceSpecialties} <@ ARRAY['dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other']::text[]`),
  ],
);

/**
 * Roles attached to one clinic membership. `memberships.role_id` remains the
 * primary/display role for rolling-deployment compatibility; authorization is
 * the union of every row in this table.
 */
export const membershipRoles = pgTable(
  "membership_roles",
  {
    organizationId: organizationId(),
    membershipId: uuid("membership_id").notNull(),
    roleId: uuid("role_id").notNull(),
    assignedByUserId: uuid("assigned_by_user_id"),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Names match migration 0063 (written by hand), so the Drizzle snapshot equals the database.
    primaryKey({ name: "membership_roles_pkey", columns: [t.membershipId, t.roleId] }),
    foreignKey({ name: "membership_roles_organization_id_fkey", columns: [t.organizationId], foreignColumns: [organizations.id] }),
    foreignKey({ name: "membership_roles_assigned_by_user_id_fkey", columns: [t.assignedByUserId], foreignColumns: [users.id] }),
    foreignKey({
      columns: [t.membershipId, t.organizationId],
      foreignColumns: [memberships.id, memberships.organizationId],
      name: "membership_roles_membership_org_fk",
    }),
    foreignKey({
      columns: [t.roleId, t.organizationId],
      foreignColumns: [roles.id, roles.organizationId],
      name: "membership_roles_role_org_fk",
    }),
    index("membership_roles_org_idx").on(t.organizationId),
    index("membership_roles_role_idx").on(t.roleId),
  ],
);

/** Tenant-owned, single-use staff onboarding link. */
export const staffInvitations = pgTable(
  "staff_invitations",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    email: text("email").notNull(),
    fullName: text("full_name").notNull(),
    roleId: uuid("role_id").notNull().references(() => roles.id),
    title: text("title"),
    isProvider: boolean("is_provider").notNull().default(false),
    /** Clinical scope copied to the membership when the invitation is accepted. */
    practiceSpecialties: text("practice_specialties").array().$type<PracticeSpecialty[]>().notNull().default(sql`'{}'::text[]`),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("staff_invitations_token_uq").on(t.tokenHash),
    index("staff_invitations_org_idx").on(t.organizationId, t.createdAt),
    check("staff_invitations_practice_specialties_ck", sql`cardinality(${t.practiceSpecialties}) between 1 and 14 and ${t.practiceSpecialties} <@ ARRAY['dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other']::text[]`),
  ],
);

/** Password-first, short-lived challenge used before a staff MFA session. */
export const staffMfaChallenges = pgTable("staff_mfa_challenges", {
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attemptsRemaining: integer("attempts_remaining").notNull().default(5),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("staff_mfa_challenges_user_idx").on(t.userId, t.expiresAt)]);

/**
 * Single-use staff password reset link (platform auth table, like MFA challenges: no clinical data, no RLS).
 * Created by a clinic admin for one of its staff, by email when SMTP is configured, or by the server
 * command for the owner. The column is deliberately not named organization_id: email/server links have none.
 */
export const staffPasswordResetChannel = pgEnum("staff_password_reset_channel", ["admin_link", "email", "server_command"]);
export const staffPasswordResets = pgTable("staff_password_resets", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id),
  tokenHash: text("token_hash").notNull(),
  channel: staffPasswordResetChannel("channel").notNull(),
  issuedByOrganizationId: uuid("issued_by_organization_id").references(() => organizations.id),
  issuedByUserId: uuid("issued_by_user_id").references(() => users.id),
  /** Also turn off two-step verification (lost phone); the person sets it up again. */
  resetMfa: boolean("reset_mfa").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("staff_password_resets_token_uq").on(t.tokenHash),
  index("staff_password_resets_user_idx").on(t.userId, t.createdAt),
]);

/**
 * Shared authentication throttle buckets. This is platform infrastructure rather than tenant data:
 * the runtime role reaches it only through app_private.consume_auth_rate_limit(), and keyHash is an
 * HMAC fingerprint of the client address rather than the address itself.
 */
export const authRateLimits = pgTable("auth_rate_limits", {
  scope: text("scope").notNull(),
  keyHash: text("key_hash").notNull(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  attemptCount: integer("attempt_count").notNull().default(0),
  blockedUntil: timestamp("blocked_until", { withTimezone: true }),
  updatedAt: updatedAt(),
}, (t) => [
  primaryKey({ columns: [t.scope, t.keyHash] }),
  index("auth_rate_limits_updated_idx").on(t.updatedAt),
  check("auth_rate_limits_scope_ck", sql`${t.scope} in ('staff_login', 'patient_login', 'password_reset', 'trial_request')`),
  check("auth_rate_limits_key_hash_ck", sql`char_length(${t.keyHash}) = 64`),
  check("auth_rate_limits_attempt_count_ck", sql`${t.attemptCount} >= 0`),
]);

/** Concurrency-safe per-tenant sequences (patient numbers, invoice numbers...). */
export const counters = pgTable(
  "counters",
  {
    organizationId: organizationId().references(() => organizations.id),
    scope: text("scope").notNull(),
    nextValue: bigint("next_value", { mode: "number" }).notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.scope] })],
);

// ---------------------------------------------------------------------------
// Audit trail: append-only (UPDATE/DELETE are not granted to the app role).
// ---------------------------------------------------------------------------

export const actorType = pgEnum("actor_type", ["staff", "patient", "system", "platform"]);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: id(),
    /** null only for platform-level events (e.g. failed login for unknown org). */
    organizationId: uuid("organization_id"),
    actorType: actorType("actor_type").notNull(),
    actorUserId: uuid("actor_user_id"),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    patientId: uuid("patient_id"),
    ipAddress: text("ip_address"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_org_time_idx").on(t.organizationId, t.occurredAt),
    index("audit_entity_idx").on(t.entityType, t.entityId),
    index("audit_org_actor_time_idx").on(t.organizationId, t.actorUserId, t.occurredAt),
    index("audit_org_patient_time_idx").on(t.organizationId, t.patientId, t.occurredAt),
  ],
);

/**
 * Safety net under the audit trail: every insert, update and delete on a clinic table, with who did it, written by
 * the `record_change` trigger (migration 0048), so no change escapes even if a service forgets `audit()`.
 * Holds the names of the changed columns only, never their values (no clinical content). Append-only. Repeated
 * saves of the same record by the same person within 10 minutes (autosave) are kept as one line.
 */
export const recordChanges = pgTable(
  "record_changes",
  {
    id: id(),
    organizationId: organizationId().references(() => organizations.id),
    tableName: text("table_name").notNull(),
    rowId: text("row_id"),
    operation: text("operation").notNull(),
    changedColumns: text("changed_columns").array().notNull().default(sql`'{}'::text[]`),
    actorType: actorType("actor_type").notNull(),
    actorUserId: uuid("actor_user_id"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("record_changes_org_time_idx").on(t.organizationId, t.occurredAt),
    index("record_changes_row_idx").on(t.tableName, t.rowId, t.occurredAt),
    index("record_changes_actor_idx").on(t.organizationId, t.actorUserId, t.occurredAt),
    check("record_changes_operation_valid", sql`${t.operation} in ('insert', 'update', 'delete')`),
  ],
);

/**
 * Requests for a free trial sent from the public /essai page (platform level, no clinic yet). Readable and writable
 * only through SECURITY DEFINER functions: submit (public, rate-limited by the app) and the operator console.
 */
export const trialRequests = pgTable(
  "trial_requests",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    clinicName: text("clinic_name").notNull(),
    contactName: text("contact_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    city: text("city"),
    practitioners: integer("practitioners"),
    practiceSpecialties: text("practice_specialties").array().$type<PracticeSpecialty[]>().notNull().default(sql`'{dentistry}'::text[]`),
    message: text("message"),
    locale: text("locale").notNull().default("fr"),
    status: text("status").notNull().default("new"),
    /** Clinic created from this request (not "organization_id": this is platform data, not a clinic's). */
    convertedOrganizationId: uuid("converted_organization_id").references(() => organizations.id),
    /** Answer to "how did you hear about us?" (src/lib/clinic-acquisition.ts); null on requests older than the question. */
    source: text("source"),
    sourceDetail: text("source_detail"),
    /** Clinic whose referral link brought this request (resolved from the code at submission). */
    referredByOrganizationId: uuid("referred_by_organization_id").references(() => organizations.id),
    handledByUserId: uuid("handled_by_user_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("trial_requests_created_idx").on(t.createdAt),
    check("trial_requests_status_valid", sql`${t.status} in ('new', 'contacted', 'converted', 'declined')`),
    check("trial_requests_locale_valid", sql`${t.locale} in ('fr', 'en', 'ar')`),
    check("trial_requests_practice_specialties_ck", sql`cardinality(${t.practiceSpecialties}) between 1 and 14 and ${t.practiceSpecialties} <@ ARRAY['dentistry','general_medicine','pediatrics','gynecology_obstetrics','cardiology','dermatology','ophthalmology','otolaryngology','endocrinology','physiotherapy','psychiatry','radiology','laboratory','other']::text[]`),
    check(
      "trial_requests_text_valid",
      sql`length(trim(${t.clinicName})) between 2 and 160 and length(trim(${t.contactName})) between 2 and 120
        and length(${t.phone}) between 6 and 32 and length(${t.email}) between 5 and 200
        and (${t.message} is null or length(${t.message}) <= 1000) and (${t.city} is null or length(${t.city}) <= 120)
        and (${t.practitioners} is null or ${t.practitioners} between 1 and 100)`,
    ),
    check(
      "trial_requests_source_valid",
      sql`(${t.source} is null or ${t.source} in ('colleague', 'facebook', 'instagram', 'supplier', 'event', 'search', 'visit', 'other'))
        and (${t.sourceDetail} is null or length(${t.sourceDetail}) <= 120)`,
    ),
  ],
);

/**
 * Commercial request sent by a clinic owner from the trial banner. This deliberately uses `clinic_id` rather than
 * `organization_id`: it is platform inbox data, is never part of the tenant sync stream and is exposed only through
 * narrow SECURITY DEFINER functions. The request text must never contain patient or clinical information.
 */
export const trialExtensionRequests = pgTable(
  "trial_extension_requests",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    clinicId: uuid("clinic_id").notNull().references(() => organizations.id),
    requestedByUserId: uuid("requested_by_user_id").notNull().references(() => users.id),
    note: text("note"),
    status: text("status").notNull().default("pending"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedByUserId: uuid("decided_by_user_id").references(() => users.id),
    extensionDays: integer("extension_days"),
  },
  (t) => [
    index("trial_extension_requests_created_idx").on(t.requestedAt),
    uniqueIndex("trial_extension_requests_pending_clinic_uq").on(t.clinicId).where(sql`${t.status} = 'pending'`),
    check("trial_extension_requests_status_valid", sql`${t.status} in ('pending', 'approved', 'declined')`),
    check("trial_extension_requests_note_valid", sql`${t.note} is null or length(${t.note}) <= 1000`),
    check(
      "trial_extension_requests_decision_valid",
      sql`(${t.status} = 'pending' and ${t.decidedAt} is null and ${t.decidedByUserId} is null and ${t.extensionDays} is null)
        or (${t.status} = 'approved' and ${t.decidedAt} is not null and ${t.decidedByUserId} is not null and ${t.extensionDays} between 1 and 120)
        or (${t.status} = 'declined' and ${t.decidedAt} is not null and ${t.decidedByUserId} is not null and ${t.extensionDays} is null)`,
    ),
  ],
);

/**
 * One referral code per clinic, created the first time its owner opens the referral page. Platform data (no
 * "organization_id" column: not synced to clinic computers, not part of the clinic's own records).
 */
export const referralCodes = pgTable(
  "referral_codes",
  {
    code: text("code").primaryKey(),
    referrerOrganizationId: uuid("referrer_organization_id").notNull().references(() => organizations.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("referral_codes_referrer_uq").on(t.referrerOrganizationId),
    check("referral_codes_code_valid", sql`${t.code} ~ '^[A-Z0-9]{8}$'`),
  ],
);

/**
 * Append-only: reward given to a referring clinic for one clinic it brought (at most one per referred clinic). A
 * clinic on trial gets the days added to its trial; a paying clinic gets a credit to apply at its next renewal.
 */
export const referralRewards = pgTable(
  "referral_rewards",
  {
    id: uuid("id").primaryKey().default(sql`uuidv7()`),
    referrerOrganizationId: uuid("referrer_organization_id").notNull().references(() => organizations.id),
    referredOrganizationId: uuid("referred_organization_id").notNull().references(() => organizations.id),
    days: integer("days").notNull(),
    appliedAs: text("applied_as").notNull(),
    createdByUserId: uuid("created_by_user_id").notNull().references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("referral_rewards_referred_uq").on(t.referredOrganizationId),
    index("referral_rewards_referrer_idx").on(t.referrerOrganizationId),
    check("referral_rewards_days_valid", sql`${t.days} between 1 and 120`),
    check("referral_rewards_applied_valid", sql`${t.appliedAs} in ('trial_extension', 'credit')`),
    check("referral_rewards_not_self", sql`${t.referrerOrganizationId} <> ${t.referredOrganizationId}`),
  ],
);
