import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface TeamMember {
  name: string;
  phone: string;
  age?: number;
  ageGroup: 'under_18' | '18_25' | '26_40' | '41_60' | '60_plus';
  role?: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface PriceTrendPoint {
  month: string;
  price: number;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  role: text('role').notNull().default('member'),
  createdAt: timestamp('created_at').defaultNow(),
  lastLoginAt: timestamp('last_login_at').defaultNow(),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  titleTe: text('title_te').notNull().default(''),
  summary: text('summary').notNull(),
  summaryTe: text('summary_te').notNull().default(''),
  description: text('description').notNull(),
  descriptionTe: text('description_te').notNull().default(''),
  location: text('location').notNull(),
  latitude: numeric('latitude', { precision: 9, scale: 6 }),
  longitude: numeric('longitude', { precision: 9, scale: 6 }),
  eventDate: text('event_date').notNull(),
  status: text('status').notNull().default('upcoming'), // upcoming | ongoing | done
  plasticTypes: jsonb('plastic_types').$type<string[]>().notNull().default([]),
  goalKg: integer('goal_kg').notNull().default(500),
  collectedKg: integer('collected_kg').notNull().default(0),
  coverImage: text('cover_image').notNull(),
  whatsappLink: text('whatsapp_link').notNull().default(''),
  teamLimit: integer('team_limit').notNull().default(20),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const teams = pgTable('teams', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  teamName: text('team_name').notNull(),
  leaderName: text('leader_name').notNull(),
  leaderPhone: text('leader_phone').notNull(),
  leaderEmail: text('leader_email').notNull(),
  memberCount: integer('member_count').notNull().default(1),
  membersJson: jsonb('members_json').$type<TeamMember[]>().notNull().default([]),
  parentConsent: boolean('parent_consent').notNull().default(false),
  uploadToken: text('upload_token').notNull().unique(),
  autoApprovePhotos: boolean('auto_approve_photos').notNull().default(false),
  status: text('status').notNull().default('approved'), // approved | pending | removed
  createdAt: timestamp('created_at').defaultNow(),
});

export const projectPhotos = pgTable('project_photos', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  teamId: integer('team_id').references(() => teams.id, { onDelete: 'set null' }),
  imageData: text('image_data').notNull(),
  caption: text('caption').notNull(),
  altText: text('alt_text').notNull().default(''),
  photographer: text('photographer').notNull().default('Punarchakra Volunteer Team'),
  license: text('license').notNull().default('Community Contribution'),
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  isCover: boolean('is_cover').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const projectUpdates = pgTable('project_updates', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  teamId: integer('team_id').references(() => teams.id, { onDelete: 'set null' }),
  authorName: text('author_name').notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const aboutPages = pgTable('about_pages', {
  id: serial('id').primaryKey(),
  language: text('language').notNull().unique(), // en | te
  status: text('status').notNull().default('published'), // draft | published
  title: text('title').notNull(),
  contentHtml: text('content_html').notNull(),
  draftTitle: text('draft_title').notNull().default(''),
  draftContentHtml: text('draft_content_html').notNull().default(''),
  faqJson: jsonb('faq_json').$type<FaqItem[]>().notNull().default([]),
  draftFaqJson: jsonb('draft_faq_json').$type<FaqItem[]>().notNull().default([]),
  seoTitle: text('seo_title').notNull().default(''),
  seoDescription: text('seo_description').notNull().default(''),
  shareImage: text('share_image').notNull().default(''),
  updatedBy: text('updated_by').notNull().default('Admin'),
  publishedAt: timestamp('published_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const aboutRevisions = pgTable('about_revisions', {
  id: serial('id').primaryKey(),
  language: text('language').notNull(),
  title: text('title').notNull(),
  contentHtml: text('content_html').notNull(),
  faqJson: jsonb('faq_json').$type<FaqItem[]>().notNull().default([]),
  seoTitle: text('seo_title').notNull().default(''),
  seoDescription: text('seo_description').notNull().default(''),
  savedBy: text('saved_by').notNull().default('Admin'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const funds = pgTable('funds', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  titleTe: text('title_te').notNull().default(''),
  description: text('description').notNull(),
  descriptionTe: text('description_te').notNull().default(''),
  category: text('category').notNull(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'set null' }),
  goalInr: integer('goal_inr').notNull().default(100000),
  raisedInr: integer('raised_inr').notNull().default(0),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

export const donations = pgTable('donations', {
  id: serial('id').primaryKey(),
  fundId: integer('fund_id')
    .references(() => funds.id, { onDelete: 'cascade' })
    .notNull(),
  donorName: text('donor_name').notNull(),
  donorEmail: text('donor_email').notNull(),
  donorPhone: text('donor_phone').notNull().default(''),
  amountInr: integer('amount_inr').notNull(),
  frequency: text('frequency').notNull().default('one_time'), // one_time | monthly
  paymentMethod: text('payment_method').notNull().default('upi'),
  paymentRef: text('payment_ref').notNull(),
  showOnWall: boolean('show_on_wall').notNull().default(false),
  panNumber: text('pan_number').notNull().default(''),
  status: text('status').notNull().default('completed'), // completed | pending | recorded_offline
  receiptNumber: text('receipt_number').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const plasticTypes = pgTable('plastic_types', {
  id: serial('id').primaryKey(),
  resinCode: integer('resin_code').notNull().unique(),
  shortName: text('short_name').notNull(),
  fullName: text('full_name').notNull(),
  fullNameTe: text('full_name_te').notNull().default(''),
  imageUrl: text('image_url').notNull(),
  usedFor: text('used_for').notNull(),
  usedForTe: text('used_for_te').notNull().default(''),
  harmLevel: text('harm_level').notNull(), // Low | Moderate | High | Very High
  harmNote: text('harm_note').notNull(),
  harmNoteTe: text('harm_note_te').notNull().default(''),
  recyclable: text('recyclable').notNull(), // Yes | Limited | Rarely
  howToRecycle: text('how_to_recycle').notNull(),
  howToRecycleTe: text('how_to_recycle_te').notNull().default(''),
  madeInto: text('made_into').notNull(),
  madeIntoTe: text('made_into_te').notNull().default(''),
  processStepsJson: jsonb('process_steps_json').$type<string[]>().notNull().default([]),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const plasticPrices = pgTable('plastic_prices', {
  id: serial('id').primaryKey(),
  resinCode: text('resin_code').notNull(),
  grade: text('grade').notNull(),
  pricePerKgMin: integer('price_per_kg_min').notNull(),
  pricePerKgMax: integer('price_per_kg_max').notNull(),
  city: text('city').notNull().default('Hyderabad / National Avg'),
  sourceName: text('source_name').notNull(),
  sourceUrl: text('source_url').notNull().default(''),
  isOverride: boolean('is_override').notNull().default(false),
  trendJson: jsonb('trend_json').$type<PriceTrendPoint[]>().notNull().default([]),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const statistics = pgTable('statistics', {
  id: serial('id').primaryKey(),
  metricKey: text('metric_key').notNull().unique(),
  label: text('label').notNull(),
  labelTe: text('label_te').notNull().default(''),
  valueNumeric: numeric('value_numeric', { precision: 16, scale: 2 }).notNull(),
  unit: text('unit').notNull(),
  displayValue: text('display_value').notNull(),
  scope: text('scope').notNull(), // punarchakra | india | global
  sourceName: text('source_name').notNull(),
  sourceUrl: text('source_url').notNull().default(''),
  dataYear: text('data_year').notNull(),
  lastFetchedAt: timestamp('last_fetched_at').defaultNow(),
});

export const knowledgeSources = pgTable('knowledge_sources', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  organization: text('organization').notNull(),
  url: text('url').notNull(),
  category: text('category').notNull().default('Research'),
  excerpt: text('excerpt').notNull(),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const siteSettings = pgTable('site_settings', {
  id: serial('id').primaryKey(),
  settingKey: text('setting_key').notNull().unique(),
  valueJson: jsonb('value_json').$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  adminEmail: text('admin_email').notNull(),
  action: text('action').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const aiFeedback = pgTable('ai_feedback', {
  id: serial('id').primaryKey(),
  question: text('question').notNull(),
  answerSnippet: text('answer_snippet').notNull(),
  helpful: boolean('helpful').notNull(),
  language: text('language').notNull().default('en'),
  createdAt: timestamp('created_at').defaultNow(),
});
