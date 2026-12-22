import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { and, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  aboutPages,
  aboutRevisions,
  activityLogs,
  aiFeedback,
  contactMessages,
  donations,
  funds,
  knowledgeSources,
  plasticPrices,
  plasticTypes,
  projectPhotos,
  projectUpdates,
  projects,
  siteSettings,
  statistics,
  teams,
} from './src/db/schema.ts';
import { ensurePlasticResinImages, ensureStarterProjectsIfEmpty, seedDatabaseIfEmpty } from './src/db/seed.ts';
import {
  ADMIN_EMAIL,
  MAX_ADMIN_FELLOWS,
  getAdminAuthRecord,
  getAdminFellows,
  hashPassword,
  isAuthorizedAdminEmail,
  requireAdmin,
  saveAdminAuthRecord,
  saveAdminFellowsList,
  signAdminSession,
  verifyAdminSession,
  verifyFellowCredentials,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { sanitizeCsvCell, sanitizeRichHtml } from './src/lib/sanitize.ts';
import {
  askAiGateway,
  draftProjectWithAi,
  getDeepPlasticInfo,
  refreshScrapPricesFromWeb,
  scanPlasticImage,
} from './src/lib/ai-gateway.ts';
import {
  DEFAULT_ADMIN_WHATSAPP,
  DEFAULT_CONTACT_PHONE,
  DEFAULT_WHATSAPP_GROUP_URL,
  buildWhatsAppDirectUrl,
} from './src/lib/utils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Security headers (iframe-friendly: no X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), camera=(self), microphone=(self)');
  next();
});

// Resilient in-memory rate limiter (bounded for 100+ concurrent visitors)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const MAX_RATE_BUCKETS = 5000;

function cleanupRateBuckets() {
  const now = Date.now();
  for (const [k, v] of rateBuckets.entries()) {
    if (now > v.resetAt) rateBuckets.delete(k);
  }
}

setInterval(cleanupRateBuckets, 60_000).unref();

function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    if (rateBuckets.size >= MAX_RATE_BUCKETS) {
      cleanupRateBuckets();
    }
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

// Short-TTL public read cache + in-flight request coalescing (prevents DB stampedes at 100+ simultaneous users)
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const publicCache = new Map<string, CacheEntry<unknown>>();
const inflightRequests = new Map<string, Promise<unknown>>();

async function getCached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = publicCache.get(key);
  if (hit && now < hit.expiresAt) {
    return hit.data as T;
  }
  const existing = inflightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = loader()
    .then((data) => {
      publicCache.set(key, { data, expiresAt: Date.now() + ttlMs });
      inflightRequests.delete(key);
      return data;
    })
    .catch((err) => {
      inflightRequests.delete(key);
      throw err;
    });
  inflightRequests.set(key, promise);
  return promise;
}

function clearPublicCache() {
  publicCache.clear();
}

// Bounded ring buffer for auto-captured anonymized errors
interface CapturedError {
  id: string;
  source: 'client' | 'server';
  kind: string;
  message: string;
  path: string;
  at: string;
}
const recentErrors: CapturedError[] = [];

function recordCapturedError(source: 'client' | 'server', kind: string, message: string, reqPath = '/') {
  const cleanMsg = String(message || 'Unknown error').slice(0, 300);
  recentErrors.unshift({
    id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    source,
    kind: String(kind).slice(0, 60),
    message: cleanMsg,
    path: String(reqPath).slice(0, 120),
    at: new Date().toISOString(),
  });
  if (recentErrors.length > 30) recentErrors.length = 30;
}

// Safety guards so unexpected async errors never crash the live server
process.on('unhandledRejection', (reason) => {
  const msg = reason instanceof Error ? reason.message : String(reason);
  console.error('Unhandled rejection (caught safely):', msg);
  recordCapturedError('server', 'unhandled_rejection', msg);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception (caught safely):', err.message);
  recordCapturedError('server', 'uncaught_exception', err.message);
});

let resinSyncedOnce = false;
// Lazy seed on first API hit (no eager startup DB probe)
app.use('/api', async (req, res, next) => {
  try {
    await seedDatabaseIfEmpty();
    if (!resinSyncedOnce) {
      await ensurePlasticResinImages();
      await ensureStarterProjectsIfEmpty();
      await ensureDefaultContactPhone();
      await syncFundRaisedTotals();
      resinSyncedOnce = true;
    }
  } catch (err) {
    console.warn('Startup DB sync hit a transient error (will retry on next request):', err instanceof Error ? err.message : err);
  }
  if (
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
    !req.path.startsWith('/ai/') &&
    !req.path.startsWith('/health') &&
    !req.path.startsWith('/admin/auth')
  ) {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        clearPublicCache();
      }
    });
  }
  next();
});

async function logAdminAction(email: string, action: string, details: string) {
  try {
    await db.insert(activityLogs).values({
      adminEmail: email,
      action,
      details,
    });
  } catch (err) {
    console.error('Failed to write activity log:', err);
  }
}

function smartCapitalize(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
}

async function getGeneralSettings(): Promise<Record<string, unknown>> {
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.settingKey, 'general'));
  return rows[0]?.valueJson || {};
}

async function ensureDefaultContactPhone(): Promise<void> {
  const current = await getGeneralSettings();
  const next: Record<string, unknown> = { ...current };
  let changed = false;

  const rawContact = String(current['contactPhone'] || '').trim();
  if (!rawContact || rawContact === '+91 90000 00000') {
    next['contactPhone'] = DEFAULT_CONTACT_PHONE;
    changed = true;
  }
  const rawAdminWa = String(current['adminWhatsappNumber'] || '').trim();
  if (!rawAdminWa || rawAdminWa === '+91 90000 00000') {
    next['adminWhatsappNumber'] = DEFAULT_ADMIN_WHATSAPP;
    changed = true;
  }
  const rawFundPhone = String(current['fundContactPhone'] || '').trim();
  if (!rawFundPhone || rawFundPhone === '+91 90000 00000') {
    next['fundContactPhone'] = DEFAULT_CONTACT_PHONE;
    changed = true;
  }
  if (!String(current['whatsappGroupUrl'] || '').trim()) {
    next['whatsappGroupUrl'] = DEFAULT_WHATSAPP_GROUP_URL;
    changed = true;
  }

  if (changed) {
    await db
      .insert(siteSettings)
      .values({ settingKey: 'general', valueJson: next, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: siteSettings.settingKey,
        set: { valueJson: next, updatedAt: new Date() },
      });
    clearPublicCache();
  }
}

function isValidImageDataUrl(dataUrl: string): boolean {
  return /^data:image\/(jpeg|jpg|png|webp|gif|bmp|avif);base64,[A-Za-z0-9+/=\s]+$/.test(dataUrl);
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function syncLivePunarchakraStats() {
  const [projectTotals] = await db
    .select({
      projectCount: sql<number>`count(*)::int`,
      totalKg: sql<number>`coalesce(sum(${projects.collectedKg}), 0)::int`,
      cityCount: sql<number>`count(distinct lower(trim(${projects.location})))::int`,
    })
    .from(projects);

  const [teamTotals] = await db
    .select({
      teamCount: sql<number>`count(*)::int`,
      memberSum: sql<number>`coalesce(sum(${teams.memberCount}), 0)::int`,
    })
    .from(teams)
    .where(eq(teams.status, 'approved'));

  const now = new Date();
  const updates = [
    {
      key: 'punarchakra_collected_kg',
      num: projectTotals?.totalKg ?? 0,
      display: `${(projectTotals?.totalKg ?? 0).toLocaleString('en-IN')} kg`,
    },
    {
      key: 'punarchakra_projects',
      num: projectTotals?.projectCount ?? 0,
      display: (projectTotals?.projectCount ?? 0).toLocaleString('en-IN'),
    },
    {
      key: 'punarchakra_volunteers',
      num: teamTotals?.memberSum ?? 0,
      display: (teamTotals?.memberSum ?? 0).toLocaleString('en-IN'),
    },
    {
      key: 'punarchakra_teams',
      num: teamTotals?.teamCount ?? 0,
      display: (teamTotals?.teamCount ?? 0).toLocaleString('en-IN'),
    },
    {
      key: 'punarchakra_cities',
      num: projectTotals?.cityCount ?? 0,
      display: (projectTotals?.cityCount ?? 0).toLocaleString('en-IN'),
    },
  ];

  await Promise.all(
    updates.map((u) =>
      db
        .update(statistics)
        .set({
          valueNumeric: String(u.num),
          displayValue: u.display,
          lastFetchedAt: now,
        })
        .where(eq(statistics.metricKey, u.key))
    )
  );

  return {
    projectCount: projectTotals?.projectCount ?? 0,
    totalKg: projectTotals?.totalKg ?? 0,
    cityCount: projectTotals?.cityCount ?? 0,
    teamCount: teamTotals?.teamCount ?? 0,
    memberSum: teamTotals?.memberSum ?? 0,
  };
}

// =====================================================================
// SEO: sitemap.xml & robots.txt
// =====================================================================
app.get('/robots.txt', (_req, res) => {
  const baseUrl = process.env['APP_URL'] || 'https://punarchakra.org';
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${baseUrl}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', async (_req, res) => {
  try {
    const baseUrl = (process.env['APP_URL'] || 'https://punarchakra.org').replace(/\/$/, '');
    const projectRows = await db.select({ slug: projects.slug, updatedAt: projects.updatedAt }).from(projects);
    const staticPaths = ['/', '/projects', '/plastic', '/stats', '/prices', '/scan', '/funds', '/about', '/join', '/contact', '/privacy', '/terms'];
    const urls = [
      ...staticPaths.map((p) => `<url><loc>${baseUrl}${p}</loc><changefreq>weekly</changefreq></url>`),
      ...projectRows.map((p) => `<url><loc>${baseUrl}/projects/${p.slug}</loc><changefreq>weekly</changefreq></url>`),
    ];
    res.type('application/xml').send(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
    );
  } catch (err) {
    console.error('Sitemap error:', err);
    res.status(500).send('Error generating sitemap');
  }
});

// =====================================================================
// PUBLIC API ROUTES
// =====================================================================
// Auto error finder public report endpoint (rate-limited, sanitized)
app.post('/api/health/report', rateLimit('health_report', 30, 5 * 60 * 1000), (req, res) => {
  const kind = typeof req.body?.kind === 'string' ? req.body.kind : 'client_error';
  const message = typeof req.body?.message === 'string' ? req.body.message : '';
  const reqPath = typeof req.body?.path === 'string' ? req.body.path : '/';
  if (message.trim()) {
    recordCapturedError('client', kind, message, reqPath);
  }
  res.json({ recorded: true });
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'punarchakra',
    uptimeSec: Math.round(process.uptime()),
    env: {
      geminiConfigured: Boolean(process.env['GEMINI_API_KEY']),
      dbConfigured: Boolean(process.env['SQL_HOST'] && process.env['SQL_DB_NAME']),
      razorpayConfigured: Boolean(process.env['RAZORPAY_KEY_ID'] && process.env['RAZORPAY_KEY_SECRET']),
    },
  });
});

app.get('/api/bootstrap', async (req, res) => {
  try {
    const lang = req.query['lang'] === 'te' ? 'te' : 'en';
    const payload = await getCached(`bootstrap:${lang}`, 8_000, async () => {
      const [
        settingsRows,
        statsRows,
        plasticRows,
        projectRows,
        photoRows,
        fundRows,
        aboutRows,
        priceRows,
        projectTeamCounts,
      ] = await Promise.all([
        db.select().from(siteSettings),
        db.select().from(statistics).orderBy(statistics.id),
        db.select().from(plasticTypes).orderBy(plasticTypes.resinCode),
        db.select().from(projects).orderBy(desc(projects.eventDate)).limit(6),
        db
          .select({
            id: projectPhotos.id,
            projectId: projectPhotos.projectId,
            teamId: projectPhotos.teamId,
            imageData: projectPhotos.imageData,
            caption: projectPhotos.caption,
            altText: projectPhotos.altText,
            photographer: projectPhotos.photographer,
            license: projectPhotos.license,
            status: projectPhotos.status,
            isCover: projectPhotos.isCover,
            createdAt: projectPhotos.createdAt,
            projectTitle: projects.title,
            projectSlug: projects.slug,
            teamName: teams.teamName,
          })
          .from(projectPhotos)
          .leftJoin(projects, eq(projectPhotos.projectId, projects.id))
          .leftJoin(teams, eq(projectPhotos.teamId, teams.id))
          .where(eq(projectPhotos.status, 'approved'))
          .orderBy(desc(projectPhotos.createdAt))
          .limit(12),
        db.select().from(funds).where(eq(funds.active, true)).orderBy(funds.id),
        db.select().from(aboutPages).where(eq(aboutPages.language, lang)),
        db.select().from(plasticPrices).orderBy(plasticPrices.id),
        db
          .select({
            projectId: teams.projectId,
            count: sql<number>`count(*)::int`,
            members: sql<number>`coalesce(sum(${teams.memberCount}), 0)::int`,
          })
          .from(teams)
          .where(eq(teams.status, 'approved'))
          .groupBy(teams.projectId),
      ]);

      let about = aboutRows[0];
      if (!about || !about.contentHtml.trim()) {
        const enRows = await db.select().from(aboutPages).where(eq(aboutPages.language, 'en'));
        about = enRows[0];
      }

      const settingsMap: Record<string, Record<string, unknown>> = {};
      for (const row of settingsRows) {
        if (row.settingKey === 'admin_auth' || row.settingKey === 'admin_fellows') continue; // never expose auth hashes in public bootstrap
        settingsMap[row.settingKey] = row.valueJson;
      }

      const tcMap = new Map<number, { count: number; members: number }>();
      let totalTeams = 0;
      let totalVolunteers = 0;
      for (const tc of projectTeamCounts) {
        tcMap.set(tc.projectId, { count: tc.count, members: tc.members });
        totalTeams += tc.count;
        totalVolunteers += tc.members;
      }

      return {
        settings: settingsMap,
        statistics: statsRows,
        liveTeamAdditions: { teamCount: totalTeams, memberSum: totalVolunteers },
        plastics: plasticRows,
        projects: projectRows.map((p) => ({
          ...p,
          teamCount: tcMap.get(p.id)?.count ?? 0,
          volunteerCount: tcMap.get(p.id)?.members ?? 0,
        })),
        gallery: photoRows,
        funds: fundRows,
        aboutPreview: about
          ? {
              title: about.title,
              excerpt: about.contentHtml
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 320),
              updatedAt: about.publishedAt || about.updatedAt,
            }
          : null,
        prices: priceRows,
      };
    });

    res.setHeader('Cache-Control', 'public, max-age=5, stale-while-revalidate=15');
    res.json(payload);
  } catch (err) {
    console.error('Bootstrap error:', err);
    recordCapturedError('server', 'bootstrap_error', err instanceof Error ? err.message : 'Bootstrap failed', '/api/bootstrap');
    res.status(500).json({ error: 'Unable to load Punarchakra data right now. Please try again.' });
  }
});

app.get('/api/projects', async (req, res) => {
  try {
    const statusFilter = typeof req.query['status'] === 'string' ? req.query['status'].trim() : '';
    const plasticFilter = typeof req.query['plastic'] === 'string' ? req.query['plastic'].trim() : '';
    const placeFilter = typeof req.query['place'] === 'string' ? req.query['place'].trim() : '';
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';

    const conditions = [];
    if (statusFilter && ['upcoming', 'ongoing', 'done'].includes(statusFilter)) {
      conditions.push(eq(projects.status, statusFilter));
    }
    if (placeFilter) {
      conditions.push(ilike(projects.location, `%${placeFilter}%`));
    }
    if (q) {
      conditions.push(
        or(
          ilike(projects.title, `%${q}%`),
          ilike(projects.summary, `%${q}%`),
          ilike(projects.location, `%${q}%`)
        )
      );
    }

    const rows =
      conditions.length > 0
        ? await db.select().from(projects).where(and(...conditions)).orderBy(desc(projects.eventDate))
        : await db.select().from(projects).orderBy(desc(projects.eventDate));

    const filtered = plasticFilter
      ? rows.filter((p) => (p.plasticTypes || []).some((t) => t.toLowerCase() === plasticFilter.toLowerCase()))
      : rows;

    const teamCounts = await db
      .select({
        projectId: teams.projectId,
        count: sql<number>`count(*)::int`,
        members: sql<number>`coalesce(sum(${teams.memberCount}), 0)::int`,
      })
      .from(teams)
      .where(eq(teams.status, 'approved'))
      .groupBy(teams.projectId);

    const countMap = new Map<number, { count: number; members: number }>();
    for (const tc of teamCounts) {
      countMap.set(tc.projectId, { count: tc.count, members: tc.members });
    }

    res.json({
      projects: filtered.map((p) => ({
        ...p,
        teamCount: countMap.get(p.id)?.count ?? 0,
        volunteerCount: countMap.get(p.id)?.members ?? 0,
      })),
    });
  } catch (err) {
    console.error('Get projects error:', err);
    res.status(500).json({ error: 'Unable to load projects.' });
  }
});

app.get('/api/projects/:slugOrId', async (req, res) => {
  try {
    const param = req.params['slugOrId'] || '';
    const isNum = /^\d+$/.test(param);
    const [project] = isNum
      ? await db.select().from(projects).where(eq(projects.id, Number(param)))
      : await db.select().from(projects).where(eq(projects.slug, param));

    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const [teamRows, photoRows, updateRows] = await Promise.all([
      db
        .select({
          id: teams.id,
          teamName: teams.teamName,
          leaderName: teams.leaderName,
          memberCount: teams.memberCount,
          status: teams.status,
          createdAt: teams.createdAt,
        })
        .from(teams)
        .where(and(eq(teams.projectId, project.id), eq(teams.status, 'approved')))
        .orderBy(desc(teams.createdAt)),
      db
        .select()
        .from(projectPhotos)
        .where(and(eq(projectPhotos.projectId, project.id), eq(projectPhotos.status, 'approved')))
        .orderBy(desc(projectPhotos.createdAt)),
      db
        .select()
        .from(projectUpdates)
        .where(eq(projectUpdates.projectId, project.id))
        .orderBy(desc(projectUpdates.createdAt)),
    ]);

    res.json({ project, teams: teamRows, photos: photoRows, updates: updateRows });
  } catch (err) {
    console.error('Get project detail error:', err);
    res.status(500).json({ error: 'Unable to load project details.' });
  }
});

const joinTeamSchema = z.object({
  mode: z.enum(['create', 'join']).default('create'),
  existingTeamId: z.number().int().positive().optional(),
  teamName: z.string().trim().min(2).max(80).optional(),
  leaderName: z.string().trim().min(2).max(80),
  leaderPhone: z.string().trim().min(7).max(24),
  leaderEmail: z.string().trim().email(),
  memberCount: z.number().int().min(1).max(100),
  parentConsent: z.boolean().default(false),
  members: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        phone: z.string().trim().max(24).default(''),
        age: z.number().int().min(1).max(110).optional(),
        ageGroup: z.enum(['under_18', '18_25', '26_40', '41_60', '60_plus']).default('18_25'),
        role: z.string().trim().max(50).optional(),
      })
    )
    .max(50)
    .default([]),
});

function buildTeamWhatsAppSummary(opts: {
  mode: 'create' | 'join';
  projectTitle: string;
  projectLocation: string;
  projectDate: string;
  teamName: string;
  leaderName: string;
  leaderPhone: string;
  leaderEmail: string;
  memberCount: number;
  members: Array<{ name: string; age?: number; ageGroup: string; role?: string }>;
  uploadUrl: string;
}): string {
  const ageLabels: Record<string, string> = {
    under_18: 'Under 18',
    '18_25': '18–25',
    '26_40': '26–40',
    '41_60': '41–60',
    '60_plus': '60+',
  };
  const header =
    opts.mode === 'create'
      ? `🚨 *New Punarchakra Team Registered!*`
      : `🙌 *New Members Joined a Punarchakra Team!*`;
  const memberLines =
    opts.members.length > 0
      ? opts.members
          .map((m, idx) => {
            const ageText = m.age ? `Age ${m.age} (${ageLabels[m.ageGroup] || m.ageGroup})` : ageLabels[m.ageGroup] || m.ageGroup;
            return `${idx + 1}. ${m.name} — ${ageText}`;
          })
          .join('\n')
      : `1. ${opts.leaderName}`;

  const hasSafetyHeadsUp = opts.members.some(
    (m) => m.ageGroup === 'under_18' || m.ageGroup === '60_plus' || (typeof m.age === 'number' && (m.age < 18 || m.age >= 60))
  );

  return [
    header,
    ``,
    `📌 *Project:* ${opts.projectTitle}`,
    `📍 *Location:* ${opts.projectLocation}`,
    `📅 *Date:* ${opts.projectDate}`,
    `👥 *Team:* ${opts.teamName}`,
    `🙋 *Leader:* ${opts.leaderName}`,
    `📞 *Phone:* ${opts.leaderPhone}`,
    `📧 *Email:* ${opts.leaderEmail}`,
    `🔢 *Members Added:* ${opts.memberCount}`,
    ``,
    `*Volunteer List:*`,
    memberLines,
    hasSafetyHeadsUp
      ? `\n⚠️ *Safety Note:* Includes younger/senior volunteers — please follow age-safe precautions (gloves, hydration, shade breaks, supervision).`
      : `\n🛡️ *Safety Note:* Everyone wears gloves & closed footwear and carries water.`,
    ``,
    `📸 *Team Photo Upload Link:* ${opts.uploadUrl}`,
  ].join('\n');
}

async function notifyAdminOfTeamRegistration(opts: {
  mode: 'create' | 'join';
  projectTitle: string;
  teamName: string;
  leaderName: string;
  leaderPhone: string;
  leaderEmail: string;
  whatsappMessage: string;
}) {
  try {
    // 1. Save unread admin notification inside Inbox (contact_messages)
    await db.insert(contactMessages).values({
      name: opts.leaderName,
      email: opts.leaderEmail,
      phone: opts.leaderPhone,
      subject:
        opts.mode === 'create'
          ? `New Team: ${opts.teamName} — ${opts.projectTitle}`
          : `New Volunteer(s) joined ${opts.teamName} — ${opts.projectTitle}`,
      message: opts.whatsappMessage,
      isRead: false,
    });

    // 2. Log in Admin activity ledger
    await logAdminAction(
      'system@punarchakra',
      opts.mode === 'create' ? 'New team registered' : 'Volunteers joined team',
      `${opts.teamName} (${opts.leaderName}) · ${opts.projectTitle}`
    );

    // 3. Optional WhatsApp Business API / Webhook forwarder if configured in Secrets
    const webhookUrl = process.env['WHATSAPP_WEBHOOK_URL'];
    if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
      fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: opts.mode === 'create' ? 'team_created' : 'team_joined',
          projectTitle: opts.projectTitle,
          teamName: opts.teamName,
          leaderName: opts.leaderName,
          leaderPhone: opts.leaderPhone,
          message: opts.whatsappMessage,
          whatsappGroupUrl: DEFAULT_WHATSAPP_GROUP_URL,
        }),
      }).catch((err) => console.error('WhatsApp webhook notify failed:', err));
    }
  } catch (err) {
    console.error('Admin team notification warning:', err);
  }
}

app.post('/api/projects/:id/teams', rateLimit('join', 120, 10 * 60 * 1000), async (req, res) => {
  try {
    const projectId = Number(req.params['id']);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const parsed = joinTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please check your form details and try again.', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    // Open to EVERYONE — no age restriction! Safety warnings are shown on the form & forwarded to admin.
    const cleanMembers = data.members.map((m) => {
      let resolvedGroup = m.ageGroup;
      if (typeof m.age === 'number') {
        if (m.age < 18) resolvedGroup = 'under_18';
        else if (m.age <= 25) resolvedGroup = '18_25';
        else if (m.age <= 40) resolvedGroup = '26_40';
        else if (m.age <= 60) resolvedGroup = '41_60';
        else resolvedGroup = '60_plus';
      }
      return {
        ...m,
        ageGroup: resolvedGroup,
        name: smartCapitalize(m.name),
        phone: m.phone.trim(),
      };
    });

    const baseAppUrl = (process.env['APP_URL'] || `${req.protocol}://${req.get('host') || 'punarchakra.org'}`).replace(/\/$/, '');
    const generalSettings = await getGeneralSettings();
    const rawGroupLink = String(generalSettings['whatsappGroupUrl'] || project.whatsappLink || DEFAULT_WHATSAPP_GROUP_URL).trim();
    const groupLink = /^https?:\/\//i.test(rawGroupLink) ? rawGroupLink : DEFAULT_WHATSAPP_GROUP_URL;
    const adminWhatsappNumber =
      String(generalSettings['adminWhatsappNumber'] || generalSettings['contactPhone'] || DEFAULT_ADMIN_WHATSAPP).trim() ||
      DEFAULT_ADMIN_WHATSAPP;

    if (data.mode === 'join' && data.existingTeamId) {
      const [existing] = await db
        .select()
        .from(teams)
        .where(and(eq(teams.id, data.existingTeamId), eq(teams.projectId, projectId)));
      if (!existing) {
        res.status(404).json({ error: 'Selected team was not found.' });
        return;
      }
      const nextMembers = [...(existing.membersJson || []), ...cleanMembers];
      const [updated] = await db
        .update(teams)
        .set({
          memberCount: existing.memberCount + data.memberCount,
          membersJson: nextMembers,
          parentConsent: existing.parentConsent || data.parentConsent,
        })
        .where(eq(teams.id, existing.id))
        .returning();

      await syncLivePunarchakraStats();
      clearPublicCache();

      const uploadUrl = `${baseAppUrl}/upload/${updated!.uploadToken}`;
      const whatsappMessage = buildTeamWhatsAppSummary({
        mode: 'join',
        projectTitle: project.title,
        projectLocation: project.location,
        projectDate: project.eventDate,
        teamName: updated!.teamName,
        leaderName: smartCapitalize(data.leaderName),
        leaderPhone: data.leaderPhone.trim(),
        leaderEmail: data.leaderEmail.toLowerCase().trim(),
        memberCount: data.memberCount,
        members: cleanMembers,
        uploadUrl,
      });

      await notifyAdminOfTeamRegistration({
        mode: 'join',
        projectTitle: project.title,
        teamName: updated!.teamName,
        leaderName: smartCapitalize(data.leaderName),
        leaderPhone: data.leaderPhone.trim(),
        leaderEmail: data.leaderEmail.toLowerCase().trim(),
        whatsappMessage,
      });

      res.json({
        success: true,
        mode: 'join',
        team: {
          id: updated!.id,
          teamName: updated!.teamName,
          uploadToken: updated!.uploadToken,
          memberCount: updated!.memberCount,
        },
        whatsappLink: groupLink,
        whatsappMessage,
        whatsappShareUrl: buildWhatsAppDirectUrl(adminWhatsappNumber, whatsappMessage),
        adminWhatsappNumber,
        uploadPath: `/upload/${updated!.uploadToken}`,
        message: `Welcome to ${updated!.teamName}!`,
      });
      return;
    }

    if (!data.teamName || data.teamName.length < 2) {
      res.status(400).json({ error: 'Please enter a team name.' });
      return;
    }

    const uploadToken = crypto.randomBytes(16).toString('hex');
    const [created] = await db
      .insert(teams)
      .values({
        projectId,
        teamName: smartCapitalize(data.teamName),
        leaderName: smartCapitalize(data.leaderName),
        leaderPhone: data.leaderPhone.trim(),
        leaderEmail: data.leaderEmail.toLowerCase().trim(),
        memberCount: data.memberCount,
        membersJson: cleanMembers,
        parentConsent: data.parentConsent,
        uploadToken,
        autoApprovePhotos: false,
        status: 'approved',
      })
      .returning();

    await syncLivePunarchakraStats();
    clearPublicCache();

    const uploadUrl = `${baseAppUrl}/upload/${created!.uploadToken}`;
    const whatsappMessage = buildTeamWhatsAppSummary({
      mode: 'create',
      projectTitle: project.title,
      projectLocation: project.location,
      projectDate: project.eventDate,
      teamName: created!.teamName,
      leaderName: created!.leaderName,
      leaderPhone: created!.leaderPhone,
      leaderEmail: created!.leaderEmail,
      memberCount: created!.memberCount,
      members: cleanMembers,
      uploadUrl,
    });

    await notifyAdminOfTeamRegistration({
      mode: 'create',
      projectTitle: project.title,
      teamName: created!.teamName,
      leaderName: created!.leaderName,
      leaderPhone: created!.leaderPhone,
      leaderEmail: created!.leaderEmail,
      whatsappMessage,
    });

    res.status(201).json({
      success: true,
      mode: 'create',
      team: {
        id: created!.id,
        teamName: created!.teamName,
        uploadToken: created!.uploadToken,
        memberCount: created!.memberCount,
      },
      whatsappLink: groupLink,
      whatsappMessage,
      whatsappShareUrl: buildWhatsAppDirectUrl(adminWhatsappNumber, whatsappMessage),
      adminWhatsappNumber,
      uploadPath: `/upload/${created!.uploadToken}`,
      message: `Team "${created!.teamName}" is registered!`,
    });
  } catch (err) {
    console.error('Join project error:', err);
    recordCapturedError('server', 'join_team_error', err instanceof Error ? err.message : 'Team save failed', req.path);
    res.status(500).json({ error: 'Could not save your team right now. Please try again.' });
  }
});

// Private team photo & update posting (no login needed, token-verified)
app.get('/api/upload/:token', async (req, res) => {
  try {
    const token = req.params['token'] || '';
    const [team] = await db.select().from(teams).where(eq(teams.uploadToken, token));
    if (!team) {
      res.status(404).json({ error: 'This private team upload link is invalid or expired.' });
      return;
    }
    const [project] = await db.select().from(projects).where(eq(projects.id, team.projectId));
    const photos = await db
      .select({
        id: projectPhotos.id,
        caption: projectPhotos.caption,
        status: projectPhotos.status,
        createdAt: projectPhotos.createdAt,
      })
      .from(projectPhotos)
      .where(eq(projectPhotos.teamId, team.id))
      .orderBy(desc(projectPhotos.createdAt));

    res.json({
      team: {
        id: team.id,
        teamName: team.teamName,
        leaderName: team.leaderName,
        autoApprovePhotos: team.autoApprovePhotos,
      },
      project: project
        ? { id: project.id, title: project.title, slug: project.slug, location: project.location }
        : null,
      photos,
    });
  } catch (err) {
    console.error('Upload token lookup error:', err);
    res.status(500).json({ error: 'Unable to load team upload page.' });
  }
});

const photoPostSchema = z.object({
  imageData: z.string().min(50).max(5_500_000),
  caption: z.string().trim().min(3).max(240),
  updateNote: z.string().trim().max(500).optional(),
  photographer: z.string().trim().max(80).optional(),
});

app.post('/api/upload/:token/photo', rateLimit('photo_upload', 15, 10 * 60 * 1000), async (req, res) => {
  try {
    const token = req.params['token'] || '';
    const [team] = await db.select().from(teams).where(eq(teams.uploadToken, token));
    if (!team) {
      res.status(404).json({ error: 'Invalid upload link.' });
      return;
    }

    const parsed = photoPostSchema.safeParse(req.body);
    if (!parsed.success || !isValidImageDataUrl(parsed.data.imageData)) {
      res.status(400).json({ error: 'Please upload a valid JPEG, PNG, or WebP photo under 4 MB with a short caption.' });
      return;
    }

    // Auto-keep & display team/leader shared photos immediately until deleted
    const status = 'approved';
    const [photo] = await db
      .insert(projectPhotos)
      .values({
        projectId: team.projectId,
        teamId: team.id,
        imageData: parsed.data.imageData,
        caption: parsed.data.caption,
        altText: parsed.data.caption,
        photographer: parsed.data.photographer?.trim() || team.teamName,
        license: 'Team Contribution',
        status,
        isCover: false,
      })
      .returning();

    if (parsed.data.updateNote && parsed.data.updateNote.trim().length > 2) {
      await db.insert(projectUpdates).values({
        projectId: team.projectId,
        teamId: team.id,
        authorName: parsed.data.photographer?.trim() || team.teamName,
        content: parsed.data.updateNote.trim(),
      });
    }

    clearPublicCache();
    res.status(201).json({
      success: true,
      status,
      photo,
      photoId: photo!.id,
      message: 'Your photo is now live on the project page and Home gallery.',
    });
  } catch (err) {
    console.error('Team photo upload error:', err);
    res.status(500).json({ error: 'Photo upload failed. Please try a smaller image.' });
  }
});

// Direct project photo upload for Admin, Team Leaders, or Registered Group Members
const directProjectPhotoSchema = z.object({
  imageData: z.string().min(50).max(7_500_000),
  caption: z.string().trim().min(2).max(240),
  uploaderName: z.string().trim().min(2).max(80).optional(),
  teamId: z.number().int().positive().optional(),
  plasticTag: z.string().trim().max(40).optional(),
  updateNote: z.string().trim().max(500).optional(),
});

app.post('/api/projects/:id/photos', rateLimit('direct_photo_upload', 30, 10 * 60 * 1000), async (req, res) => {
  try {
    const projectId = Number(req.params['id']);
    if (!Number.isInteger(projectId) || projectId <= 0) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
    if (!project) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    const parsed = directProjectPhotoSchema.safeParse(req.body);
    if (!parsed.success || !isValidImageDataUrl(parsed.data.imageData)) {
      res.status(400).json({ error: 'Please select a valid JPEG, PNG, or WebP photo and add a short caption.' });
      return;
    }

    // Check if caller is an authenticated admin fellow
    let isAdminCaller = false;
    let adminLabel = '';
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token.startsWith('pcs.')) {
        const session = verifyAdminSession(token);
        if (session && (await isAuthorizedAdminEmail(session.email))) {
          isAdminCaller = true;
          adminLabel = `Admin (${session.email.split('@')[0]})`;
        }
      }
    }

    let linkedTeamId: number | null = null;
    let photographerLabel = parsed.data.uploaderName?.trim() || 'Community Volunteer';
    let licenseLabel = 'Community Contribution';

    if (isAdminCaller) {
      photographerLabel = parsed.data.uploaderName?.trim() || adminLabel || 'Punarchakra Admin';
      licenseLabel = 'Official Admin Photo';
    } else if (parsed.data.teamId) {
      const [team] = await db
        .select()
        .from(teams)
        .where(and(eq(teams.id, parsed.data.teamId), eq(teams.projectId, projectId)));
      if (!team) {
        res.status(400).json({ error: 'Selected team was not found on this project.' });
        return;
      }
      linkedTeamId = team.id;
      photographerLabel = parsed.data.uploaderName?.trim()
        ? `${parsed.data.uploaderName.trim()} (${team.teamName})`
        : team.teamName;
      licenseLabel = 'Team Contribution';
    }

    const finalCaption = parsed.data.plasticTag
      ? `[${parsed.data.plasticTag}] ${parsed.data.caption}`
      : parsed.data.caption;

    const [created] = await db
      .insert(projectPhotos)
      .values({
        projectId,
        teamId: linkedTeamId,
        imageData: parsed.data.imageData,
        caption: finalCaption,
        altText: finalCaption,
        photographer: photographerLabel,
        license: licenseLabel,
        status: 'approved',
        isCover: false,
      })
      .returning();

    if (parsed.data.updateNote && parsed.data.updateNote.trim().length > 2) {
      await db.insert(projectUpdates).values({
        projectId,
        teamId: linkedTeamId,
        authorName: photographerLabel,
        content: parsed.data.updateNote.trim(),
      });
    }

    clearPublicCache();
    res.status(201).json({
      success: true,
      photo: created,
      message: 'Photo uploaded and published on the project and Home gallery!',
    });
  } catch (err) {
    console.error('Direct project photo upload error:', err);
    res.status(500).json({ error: 'Photo upload failed. Please try a smaller image.' });
  }
});

app.get('/api/plastics', async (_req, res) => {
  try {
    const rows = await db.select().from(plasticTypes).orderBy(plasticTypes.resinCode);
    res.json({ plastics: rows });
  } catch (err) {
    console.error('Plastics error:', err);
    res.status(500).json({ error: 'Unable to load plastic resin guide.' });
  }
});

app.get('/api/prices', async (_req, res) => {
  try {
    const rows = await db.select().from(plasticPrices).orderBy(plasticPrices.id);
    res.json({ prices: rows });
  } catch (err) {
    console.error('Prices error:', err);
    res.status(500).json({ error: 'Unable to load recycled scrap prices.' });
  }
});

app.get('/api/stats', async (_req, res) => {
  try {
    await syncLivePunarchakraStats();
    const rows = await db.select().from(statistics).orderBy(statistics.id);
    res.json({ statistics: rows });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(500).json({ error: 'Unable to load statistics.' });
  }
});

app.get('/api/about', async (req, res) => {
  try {
    const requestedLang = req.query['lang'] === 'te' ? 'te' : 'en';
    const [requested] = await db.select().from(aboutPages).where(eq(aboutPages.language, requestedLang));
    const hasContent = requested && requested.contentHtml && requested.contentHtml.trim().length > 20;

    if (hasContent) {
      res.json({ page: requested, fellBackToEnglish: false });
      return;
    }

    const [fallback] = await db.select().from(aboutPages).where(eq(aboutPages.language, 'en'));
    res.json({ page: fallback || null, fellBackToEnglish: requestedLang === 'te' });
  } catch (err) {
    console.error('About page error:', err);
    res.status(500).json({ error: 'Unable to load the About page.' });
  }
});

const VERIFIED_DONATION_STATUSES = ['paid', 'recorded_offline'] as const;

async function syncFundRaisedTotals() {
  try {
    const allFunds = await db.select({ id: funds.id }).from(funds);
    for (const f of allFunds) {
      const [agg] = await db
        .select({
          total: sql<number>`coalesce(sum(${donations.amountInr}), 0)::int`,
        })
        .from(donations)
        .where(
          and(
            eq(donations.fundId, f.id),
            inArray(donations.status, [...VERIFIED_DONATION_STATUSES])
          )
        );
      await db
        .update(funds)
        .set({ raisedInr: agg?.total ?? 0 })
        .where(eq(funds.id, f.id));
    }
  } catch (err) {
    console.error('syncFundRaisedTotals error:', err);
  }
}

function getRazorpayCredentials() {
  const keyId = (process.env['RAZORPAY_KEY_ID'] || '').trim();
  const keySecret = (process.env['RAZORPAY_KEY_SECRET'] || '').trim();
  return {
    configured: Boolean(keyId && keySecret),
    keyId: keyId && keySecret ? keyId : '',
    keySecret,
  };
}

function normalizeUpiId(raw: unknown): string {
  const v = String(raw ?? '').trim();
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(v) ? v : '';
}

app.get('/api/funds', async (_req, res) => {
  try {
    const [fundRows, donorWall, settingsRow] = await Promise.all([
      db.select().from(funds).where(eq(funds.active, true)).orderBy(funds.id),
      db
        .select({
          id: donations.id,
          donorName: donations.donorName,
          amountInr: donations.amountInr,
          frequency: donations.frequency,
          fundId: donations.fundId,
          createdAt: donations.createdAt,
        })
        .from(donations)
        .where(
          and(
            eq(donations.showOnWall, true),
            inArray(donations.status, [...VERIFIED_DONATION_STATUSES])
          )
        )
        .orderBy(desc(donations.createdAt))
        .limit(20),
      db.select().from(siteSettings).where(eq(siteSettings.settingKey, 'general')).then((r) => r[0]),
    ]);

    const general = settingsRow?.valueJson || {};
    const upiId = normalizeUpiId(general['upiId']);
    const upiPayeeName = String(general['upiPayeeName'] || 'Punarchakra').trim() || 'Punarchakra';
    const bankDetailsNote = String(general['bankDetailsNote'] || '').trim();
    const rzp = getRazorpayCredentials();

    res.json({
      funds: fundRows,
      donorWall,
      enableTaxReceipts80G: Boolean(general['enableTaxReceipts80G']),
      razorpayConfigured: rzp.configured,
      razorpayKeyId: rzp.keyId || undefined,
      upiConfigured: Boolean(upiId),
      upiId: upiId || undefined,
      upiPayeeName,
      bankDetailsNote,
      contactEmail: String(general['contactEmail'] || '').trim(),
      contactPhone:
        String(general['contactPhone'] || '').trim() === '+91 90000 00000'
          ? DEFAULT_CONTACT_PHONE
          : String(general['contactPhone'] || DEFAULT_CONTACT_PHONE).trim(),
      fundContactPhone:
        String(general['fundContactPhone'] || '').trim() === '+91 90000 00000'
          ? DEFAULT_CONTACT_PHONE
          : String(general['fundContactPhone'] || general['contactPhone'] || DEFAULT_CONTACT_PHONE).trim(),
      adminWhatsappNumber:
        String(general['adminWhatsappNumber'] || '').trim() === '+91 90000 00000'
          ? DEFAULT_ADMIN_WHATSAPP
          : String(general['adminWhatsappNumber'] || general['contactPhone'] || DEFAULT_ADMIN_WHATSAPP).trim(),
      whatsappGroupUrl: String(general['whatsappGroupUrl'] || DEFAULT_WHATSAPP_GROUP_URL).trim(),
    });
  } catch (err) {
    console.error('Funds error:', err);
    res.status(500).json({ error: 'Unable to load funds right now.' });
  }
});

const donationBaseSchema = z.object({
  fundId: z.number().int().positive(),
  donorName: z.string().trim().min(2).max(80),
  donorEmail: z.string().trim().email(),
  donorPhone: z.string().trim().max(24).default(''),
  amountInr: z.number().int().min(1).max(10_000_000),
  frequency: z.enum(['one_time', 'monthly']).default('one_time'),
  showOnWall: z.boolean().default(false),
  panNumber: z.string().trim().max(15).default(''),
});

// Path A: Real Razorpay Checkout Order Creation
app.post('/api/donations/razorpay/order', rateLimit('donate_rzp', 20, 10 * 60 * 1000), async (req, res) => {
  try {
    const rzp = getRazorpayCredentials();
    if (!rzp.configured) {
      res.status(400).json({
        error: 'Live Razorpay checkout is not configured yet. Please use Direct UPI Transfer or ask the admin to add Razorpay keys.',
      });
      return;
    }

    const parsed = donationBaseSchema.safeParse(req.body);
    if (!parsed.success || parsed.data.amountInr < 10) {
      res.status(400).json({ error: 'Please enter valid donor details and an amount of at least ₹10.' });
      return;
    }

    const d = parsed.data;
    const [fund] = await db.select().from(funds).where(eq(funds.id, d.fundId));
    if (!fund || !fund.active) {
      res.status(404).json({ error: 'Selected fund is not active.' });
      return;
    }

    const amountPaise = d.amountInr * 100;
    const receiptNumber = `PC-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;

    const basicAuth = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basicAuth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: receiptNumber,
        notes: {
          fundTitle: fund.title.slice(0, 80),
          donorName: d.donorName.slice(0, 80),
        },
      }),
    });

    const rzpData = (await rzpRes.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
    if (!rzpRes.ok || !rzpData.id) {
      res.status(502).json({
        error: rzpData.error?.description || 'Could not start Razorpay payment order. Please try Direct UPI instead.',
      });
      return;
    }

    const [record] = await db
      .insert(donations)
      .values({
        fundId: d.fundId,
        donorName: smartCapitalize(d.donorName),
        donorEmail: d.donorEmail.toLowerCase(),
        donorPhone: d.donorPhone,
        amountInr: d.amountInr,
        frequency: d.frequency,
        paymentMethod: 'razorpay',
        paymentRef: rzpData.id,
        showOnWall: d.showOnWall,
        panNumber: d.panNumber.toUpperCase(),
        status: 'awaiting_payment',
        receiptNumber,
      })
      .returning();

    res.status(201).json({
      success: true,
      orderId: rzpData.id,
      keyId: rzp.keyId,
      amountPaise,
      donationId: record!.id,
      receiptNumber: record!.receiptNumber,
      fundTitle: fund.title,
    });
  } catch (err) {
    console.error('Razorpay order error:', err);
    res.status(500).json({ error: 'Unable to initiate payment right now. Please try again.' });
  }
});

// Path A Verification: Real server-side HMAC-SHA256 Razorpay signature verification
app.post('/api/donations/razorpay/verify', rateLimit('donate_verify', 30, 10 * 60 * 1000), async (req, res) => {
  try {
    const rzp = getRazorpayCredentials();
    if (!rzp.configured) {
      res.status(400).json({ error: 'Razorpay is not configured on this server.' });
      return;
    }

    const schema = z.object({
      donationId: z.number().int().positive(),
      razorpay_order_id: z.string().trim().min(5).max(120),
      razorpay_payment_id: z.string().trim().min(5).max(120),
      razorpay_signature: z.string().trim().min(16).max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing payment verification details.' });
      return;
    }

    const [record] = await db.select().from(donations).where(eq(donations.id, parsed.data.donationId));
    if (!record) {
      res.status(404).json({ error: 'Donation record not found.' });
      return;
    }
    if (record.paymentRef !== parsed.data.razorpay_order_id && record.status !== 'paid') {
      res.status(400).json({ error: 'Payment order ID does not match our record.' });
      return;
    }

    const expectedSig = crypto
      .createHmac('sha256', rzp.keySecret)
      .update(`${parsed.data.razorpay_order_id}|${parsed.data.razorpay_payment_id}`)
      .digest('hex');

    const sigBuf = Buffer.from(parsed.data.razorpay_signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(400).json({ error: 'Payment signature verification failed. No amount was recorded.' });
      return;
    }

    const [updated] = await db
      .update(donations)
      .set({
        status: 'paid',
        paymentRef: parsed.data.razorpay_payment_id,
      })
      .where(eq(donations.id, record.id))
      .returning();

    await syncFundRaisedTotals();
    clearPublicCache();

    const [fund] = await db.select().from(funds).where(eq(funds.id, updated!.fundId));
    res.json({
      success: true,
      verified: true,
      receipt: {
        receiptNumber: updated!.receiptNumber,
        donorName: updated!.donorName,
        amountInr: updated!.amountInr,
        frequency: updated!.frequency,
        fundTitle: fund?.title || 'Punarchakra Fund',
        paymentMethod: 'Razorpay',
        paymentRef: updated!.paymentRef,
        status: 'paid',
        createdAt: updated!.createdAt,
        note: 'Payment verified live via Razorpay. Thank you for supporting Punarchakra!',
      },
    });
  } catch (err) {
    console.error('Razorpay verify error:', err);
    res.status(500).json({ error: 'Unable to verify payment signature.' });
  }
});

// Path B: Real Direct UPI Transfer (waits for Admin bank verification before counting!)
const upiSubmitSchema = donationBaseSchema.extend({
  utrRef: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{10,22}$/, 'Please enter the valid 12-digit UPI UTR / Transaction Reference ID from your payment app.'),
});

app.post('/api/donations/upi-submit', rateLimit('donate_upi', 15, 10 * 60 * 1000), async (req, res) => {
  try {
    const [settingsRow] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.settingKey, 'general'));
    const upiId = normalizeUpiId(settingsRow?.valueJson?.['upiId']);
    if (!upiId) {
      res.status(400).json({
        error: 'Direct UPI receiving ID is not configured yet. Please ask the admin to add their real UPI ID in Admin Settings.',
      });
      return;
    }

    const parsed = upiSubmitSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0]?.message || 'Please check your donor details and 12-digit UPI UTR number.';
      res.status(400).json({ error: firstErr });
      return;
    }

    const d = parsed.data;
    const [fund] = await db.select().from(funds).where(eq(funds.id, d.fundId));
    if (!fund || !fund.active) {
      res.status(404).json({ error: 'Selected fund is not active.' });
      return;
    }

    const cleanUtr = d.utrRef.toUpperCase();
    const refToken = `UPI-UTR-${cleanUtr}`;
    const [duplicate] = await db
      .select({ id: donations.id })
      .from(donations)
      .where(eq(donations.paymentRef, refToken))
      .limit(1);
    if (duplicate) {
      res.status(409).json({ error: 'This UPI transaction reference (UTR) has already been submitted.' });
      return;
    }

    const receiptNumber = `PC-UPI-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
    const [record] = await db
      .insert(donations)
      .values({
        fundId: d.fundId,
        donorName: smartCapitalize(d.donorName),
        donorEmail: d.donorEmail.toLowerCase(),
        donorPhone: d.donorPhone,
        amountInr: d.amountInr,
        frequency: d.frequency,
        paymentMethod: 'upi',
        paymentRef: refToken,
        showOnWall: d.showOnWall,
        panNumber: d.panNumber.toUpperCase(),
        status: 'pending_verification',
        receiptNumber,
      })
      .returning();

    // Notice: Do NOT increment funds.raised_inr here!
    // Funds only count & appear publicly after Admin verifies the real bank/UPI credit.
    res.status(201).json({
      success: true,
      mode: 'upi_pending_verification',
      receipt: {
        receiptNumber: record!.receiptNumber,
        donorName: record!.donorName,
        amountInr: record!.amountInr,
        frequency: record!.frequency,
        fundTitle: fund.title,
        paymentMethod: 'UPI Transfer',
        paymentRef: cleanUtr,
        status: 'pending_verification',
        createdAt: record!.createdAt,
        note: 'Submitted for verification. Your name and amount will appear on the public Supporter Wall and total raised as soon as the admin confirms receipt in their bank/UPI app.',
      },
    });
  } catch (err) {
    console.error('UPI submit error:', err);
    res.status(500).json({ error: 'Unable to submit your UPI transfer reference right now.' });
  }
});

// Disabled legacy fake-completion endpoint
app.post('/api/donations', (_req, res) => {
  res.status(400).json({
    error: 'Simulated test donations are disabled. Please pay via live Razorpay checkout or Direct UPI Transfer with your real UTR reference.',
  });
});

const contactSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  phone: z.string().trim().max(24).default(''),
  subject: z.string().trim().min(2).max(120),
  message: z.string().trim().min(5).max(2000),
});

app.post('/api/contact', rateLimit('contact', 10, 10 * 60 * 1000), async (req, res) => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required fields with a valid email.' });
      return;
    }
    const [saved] = await db
      .insert(contactMessages)
      .values({
        name: smartCapitalize(parsed.data.name),
        email: parsed.data.email.toLowerCase(),
        phone: parsed.data.phone,
        subject: parsed.data.subject,
        message: parsed.data.message,
      })
      .returning();

    res.status(201).json({
      success: true,
      id: saved!.id,
      message: 'Thank you for reaching out. Our team replies within 24 hours.',
    });
  } catch (err) {
    console.error('Contact submit error:', err);
    res.status(500).json({ error: 'Unable to send your message right now.' });
  }
});

app.get('/api/search', async (req, res) => {
  try {
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    if (q.length < 2) {
      res.json({ projects: [], plastics: [], aboutMatch: null, sources: [] });
      return;
    }
    const [projRows, plasticRows, sourceRows, aboutRows] = await Promise.all([
      db
        .select({ id: projects.id, slug: projects.slug, title: projects.title, location: projects.location, status: projects.status })
        .from(projects)
        .where(or(ilike(projects.title, `%${q}%`), ilike(projects.summary, `%${q}%`), ilike(projects.location, `%${q}%`)))
        .limit(5),
      db
        .select({ resinCode: plasticTypes.resinCode, shortName: plasticTypes.shortName, fullName: plasticTypes.fullName })
        .from(plasticTypes)
        .where(or(ilike(plasticTypes.shortName, `%${q}%`), ilike(plasticTypes.fullName, `%${q}%`), ilike(plasticTypes.usedFor, `%${q}%`)))
        .limit(5),
      db
        .select({ id: knowledgeSources.id, title: knowledgeSources.title, organization: knowledgeSources.organization, url: knowledgeSources.url })
        .from(knowledgeSources)
        .where(or(ilike(knowledgeSources.title, `%${q}%`), ilike(knowledgeSources.content, `%${q}%`)))
        .limit(4),
      db
        .select({ language: aboutPages.language, title: aboutPages.title, contentHtml: aboutPages.contentHtml })
        .from(aboutPages)
        .where(eq(aboutPages.language, 'en'))
        .limit(1),
    ]);

    const aboutPlain = aboutRows[0]?.contentHtml.replace(/<[^>]+>/g, ' ') || '';
    const idx = aboutPlain.toLowerCase().indexOf(q.toLowerCase());
    const aboutMatch = idx >= 0 ? aboutPlain.slice(Math.max(0, idx - 50), idx + 120).trim() : null;

    res.json({ projects: projRows, plastics: plasticRows, aboutMatch, sources: sourceRows });
  } catch (err) {
    console.error('Search error:', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

// AI Guide & Scan-to-Check
const aiAskSchema = z.object({
  question: z.string().trim().min(2).max(800),
  language: z.enum(['en', 'te']).default('en'),
  imageDataUrl: z.string().optional(),
});

app.post('/api/ai/ask', rateLimit('ai_ask', 20, 5 * 60 * 1000), async (req, res) => {
  try {
    const parsed = aiAskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please type a short question about plastic, recycling, or Punarchakra.' });
      return;
    }

    let imageBase64: string | undefined;
    let imageMimeType: string | undefined;
    if (parsed.data.imageDataUrl) {
      const m = /^data:(image\/(?:jpeg|jpg|png|webp|gif|bmp|avif));base64,([\s\S]+)$/i.exec(
        parsed.data.imageDataUrl.trim()
      );
      if (!m || !m[1] || !m[2]) {
        res.status(400).json({ error: 'Unsupported image format. Please choose a JPEG, PNG, or WebP photo.' });
        return;
      }
      imageMimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
      imageBase64 = m[2].replace(/\s+/g, '');
    }

    const result = await askAiGateway({
      question: parsed.data.question,
      language: parsed.data.language,
      imageBase64,
      imageMimeType,
    });
    res.json(result);
  } catch (err) {
    console.error('AI ask error:', err);
    const msg = err instanceof Error ? err.message : 'Unable to reach AI Guide right now.';
    res.status(502).json({ error: msg });
  }
});

const aiScanSchema = z.object({
  imageDataUrl: z.string().min(40).max(12_000_000),
  language: z.enum(['en', 'te']).default('en'),
});

app.post('/api/ai/scan', rateLimit('ai_scan', 25, 5 * 60 * 1000), async (req, res) => {
  try {
    const parsed = aiScanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select or capture a clear photo of a plastic item.' });
      return;
    }
    const m = /^data:(image\/(?:jpeg|jpg|png|webp|gif|bmp|avif));base64,([\s\S]+)$/i.exec(
      parsed.data.imageDataUrl.trim()
    );
    if (!m || !m[1] || !m[2]) {
      res.status(400).json({ error: 'Unsupported photo format. Please choose a JPEG, PNG, or WebP image.' });
      return;
    }
    const mimeLower = m[1].toLowerCase();
    const mime = mimeLower === 'image/jpg' ? 'image/jpeg' : mimeLower;
    const cleanBase64 = m[2].replace(/\s+/g, '');
    if (cleanBase64.length < 40) {
      res.status(400).json({ error: 'The uploaded image appears empty. Please choose another photo.' });
      return;
    }
    // Image is never stored in DB or disk (respects user privacy requirement)
    const result = await scanPlasticImage({
      imageMimeType: mime,
      imageBase64: cleanBase64,
      language: parsed.data.language,
    });
    res.json({ result });
  } catch (err) {
    console.error('AI scan error:', err);
    recordCapturedError('server', 'ai_scan_error', err instanceof Error ? err.message : 'Scan failed', '/api/ai/scan');
    const msg = err instanceof Error ? err.message : 'Could not scan photo right now.';
    res.status(502).json({ error: msg });
  }
});

const aiScanDetailsSchema = z.object({
  item: z.string().trim().min(1).max(200),
  resinCode: z.string().trim().min(1).max(60),
  resinNumber: z.number().int().min(1).max(7).nullable().optional(),
  plasticShortName: z.string().trim().max(40).optional(),
  imageDataUrl: z.string().max(12_000_000).optional(),
  language: z.enum(['en', 'te']).default('en'),
});

app.post('/api/ai/scan/details', rateLimit('ai_scan_details', 25, 5 * 60 * 1000), async (req, res) => {
  try {
    const parsed = aiScanDetailsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing scanned plastic details.' });
      return;
    }
    let imageBase64: string | undefined;
    let imageMimeType: string | undefined;
    if (parsed.data.imageDataUrl) {
      const m = /^data:(image\/(?:jpeg|jpg|png|webp|gif|bmp|avif));base64,([\s\S]+)$/i.exec(
        parsed.data.imageDataUrl.trim()
      );
      if (m && m[1] && m[2]) {
        imageMimeType = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
        imageBase64 = m[2].replace(/\s+/g, '');
      }
    }
    const details = await getDeepPlasticInfo({
      item: parsed.data.item,
      resinCode: parsed.data.resinCode,
      resinNumber: parsed.data.resinNumber ?? null,
      plasticShortName: parsed.data.plasticShortName,
      imageBase64,
      imageMimeType,
      language: parsed.data.language,
    });
    res.json({ details });
  } catch (err) {
    console.error('AI deep plastic info error:', err);
    res.status(502).json({ error: 'Could not load extra AI information right now. Please try again.' });
  }
});

app.post('/api/ai/feedback', rateLimit('ai_fb', 30, 10 * 60 * 1000), async (req, res) => {
  try {
    const schema = z.object({
      question: z.string().max(400),
      answerSnippet: z.string().max(400),
      helpful: z.boolean(),
      language: z.enum(['en', 'te']).default('en'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid feedback payload.' });
      return;
    }
    await db.insert(aiFeedback).values(parsed.data);
    res.json({ success: true });
  } catch (err) {
    console.error('AI feedback error:', err);
    res.status(500).json({ error: 'Failed to record feedback.' });
  }
});

// =====================================================================
// GMAIL + PASSWORD ADMIN AUTHENTICATION ROUTES
// =====================================================================
app.get('/api/admin/auth/status', async (_req, res) => {
  try {
    const envPasscodeConfigured = Boolean(process.env['ADMIN_PASSCODE']);
    const existing = await getAdminAuthRecord();
    const fellows = await getAdminFellows();
    res.json({
      adminEmail: ADMIN_EMAIL,
      maxAdmins: MAX_ADMIN_FELLOWS,
      configuredAdminsCount: fellows.length,
      hasPassword: Boolean(existing) || envPasscodeConfigured,
      envPasscodeConfigured,
    });
  } catch (err) {
    console.error('Auth status error:', err);
    res.status(500).json({ error: 'Unable to check admin sign-in status.' });
  }
});

const adminPasswordSetupSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
});

app.post('/api/admin/auth/setup', rateLimit('admin_setup', 5, 15 * 60 * 1000), async (req, res) => {
  try {
    if (process.env['ADMIN_PASSCODE']) {
      res.status(403).json({
        error: 'Primary admin passcode is managed via server Secrets. Please sign in directly.',
      });
      return;
    }
    const existing = await getAdminAuthRecord();
    if (existing) {
      res.status(409).json({
        error: 'Primary admin password is already set. Please sign in with your Gmail and password.',
      });
      return;
    }
    const parsed = adminPasswordSetupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please use a valid Gmail address and a password with at least 8 characters.' });
      return;
    }
    const email = parsed.data.email.toLowerCase().trim();
    if (email !== ADMIN_EMAIL) {
      res.status(403).json({ error: `Only the primary admin email (${ADMIN_EMAIL}) can complete initial setup.` });
      return;
    }

    await saveAdminAuthRecord(email, parsed.data.password);
    const token = signAdminSession(email);
    await logAdminAction(email, 'Configured admin password', 'First-time Gmail + password setup');
    res.status(201).json({ token, email });
  } catch (err) {
    console.error('Admin setup error:', err);
    res.status(500).json({ error: 'Could not save admin password. Please try again.' });
  }
});

const adminLoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

app.post('/api/admin/auth/login', rateLimit('admin_login', 10, 10 * 60 * 1000), async (req, res) => {
  try {
    const parsed = adminLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter both your Gmail address and password.' });
      return;
    }
    const email = parsed.data.email.toLowerCase().trim();
    const envPasscode = process.env['ADMIN_PASSCODE'];

    const matchedFellow = await verifyFellowCredentials(email, parsed.data.password, envPasscode);
    if (!matchedFellow) {
      const authorized = await isAuthorizedAdminEmail(email);
      if (authorized && !envPasscode && email === ADMIN_EMAIL && !(await getAdminAuthRecord())) {
        res.status(400).json({
          error: 'No password has been set yet. Use the first-time setup form to create one.',
        });
        return;
      }
      res.status(401).json({ error: 'Access denied. Only the 3 authorized Punarchakra admin fellows can sign in.' });
      return;
    }

    const token = signAdminSession(matchedFellow.email);
    await logAdminAction(matchedFellow.email, 'Admin signed in', 'Separate admin login (3-fellow limit)');
    res.json({ token, email: matchedFellow.email, name: matchedFellow.name });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

app.post('/api/admin/auth/logout', (_req, res) => {
  res.json({ success: true });
});

// =====================================================================
// PROTECTED ADMIN API ROUTES (Strictly 3 Authorized Admin Fellows)
// =====================================================================
app.get('/api/admin/me', requireAdmin, (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

// Manage the 3 Admin Fellows (strictly max 3!)
app.get('/api/admin/fellows', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const fellows = await getAdminFellows();
    res.json({
      maxAdmins: MAX_ADMIN_FELLOWS,
      fellows: fellows.map((f) => ({
        email: f.email,
        name: f.name,
        isPrimary: f.isPrimary,
        hasPassword: Boolean(f.passwordHash) || (f.isPrimary && Boolean(process.env['ADMIN_PASSCODE'])),
        addedAt: f.addedAt,
      })),
    });
  } catch (err) {
    console.error('Get fellows error:', err);
    res.status(500).json({ error: 'Unable to load admin fellows list.' });
  }
});

app.post('/api/admin/fellows', requireAdmin, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser?.isPrimary) {
      res.status(403).json({ error: 'Only the Lead Admin can add or update fellow admin accounts.' });
      return;
    }
    const schema = z.object({
      email: z.string().trim().email(),
      name: z.string().trim().min(2).max(60),
      password: z.string().min(8).max(128).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid Gmail, name, and password (8+ characters).' });
      return;
    }
    const email = parsed.data.email.toLowerCase().trim();
    const fellows = await getAdminFellows();
    const existingIdx = fellows.findIndex((f) => f.email === email);

    if (existingIdx < 0 && fellows.length >= MAX_ADMIN_FELLOWS) {
      res.status(400).json({ error: `Limit reached: Punarchakra allows strictly ${MAX_ADMIN_FELLOWS} admin fellows only. Remove one before adding another.` });
      return;
    }

    if (existingIdx >= 0) {
      const current = fellows[existingIdx]!;
      const creds = parsed.data.password ? hashPassword(parsed.data.password) : null;
      fellows[existingIdx] = {
        ...current,
        name: parsed.data.name,
        salt: creds ? creds.salt : current.salt,
        passwordHash: creds ? creds.hash : current.passwordHash,
      };
    } else {
      if (!parsed.data.password) {
        res.status(400).json({ error: 'Please set an initial password (8+ characters) for this admin fellow.' });
        return;
      }
      const { salt, hash } = hashPassword(parsed.data.password);
      fellows.push({
        email,
        name: parsed.data.name,
        salt,
        passwordHash: hash,
        isPrimary: email === ADMIN_EMAIL,
        addedAt: new Date().toISOString(),
      });
    }

    await saveAdminFellowsList(fellows);
    await logAdminAction(req.dbUser.email, 'Updated admin fellows', `${parsed.data.name} (${email})`);
    res.json({
      success: true,
      maxAdmins: MAX_ADMIN_FELLOWS,
      fellows: fellows.slice(0, MAX_ADMIN_FELLOWS).map((f) => ({
        email: f.email,
        name: f.name,
        isPrimary: f.isPrimary,
        hasPassword: Boolean(f.passwordHash) || (f.isPrimary && Boolean(process.env['ADMIN_PASSCODE'])),
        addedAt: f.addedAt,
      })),
    });
  } catch (err) {
    console.error('Save fellow error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not save admin fellow.' });
  }
});

app.delete('/api/admin/fellows/:email', requireAdmin, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser?.isPrimary) {
      res.status(403).json({ error: 'Only the Lead Admin can remove fellow admin accounts.' });
      return;
    }
    const targetEmail = decodeURIComponent(req.params['email'] || '').toLowerCase().trim();
    if (targetEmail === ADMIN_EMAIL) {
      res.status(400).json({ error: 'The Lead Admin account cannot be removed.' });
      return;
    }
    const fellows = await getAdminFellows();
    const filtered = fellows.filter((f) => f.email !== targetEmail);
    await saveAdminFellowsList(filtered);
    await logAdminAction(req.dbUser.email, 'Removed admin fellow', targetEmail);
    res.json({ success: true });
  } catch (err) {
    console.error('Delete fellow error:', err);
    res.status(500).json({ error: 'Could not remove admin fellow.' });
  }
});

app.get('/api/admin/dashboard', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [projCount] = await db.select({ count: sql<number>`count(*)::int` }).from(projects);
    const [teamStats] = await db
      .select({
        count: sql<number>`count(*)::int`,
        volunteers: sql<number>`coalesce(sum(${teams.memberCount}), 0)::int`,
      })
      .from(teams);
    const [fundStats] = await db
      .select({ totalRaised: sql<number>`coalesce(sum(${funds.raisedInr}), 0)::int` })
      .from(funds);
    const [pendingPhotos] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(projectPhotos)
      .where(eq(projectPhotos.status, 'pending'));
    const [unreadMsgs] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(contactMessages)
      .where(eq(contactMessages.isRead, false));
    const [pendingDonations] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(donations)
      .where(eq(donations.status, 'pending_verification'));
    const logs = await db.select().from(activityLogs).orderBy(desc(activityLogs.createdAt)).limit(12);

    res.json({
      counts: {
        projects: projCount?.count ?? 0,
        teams: teamStats?.count ?? 0,
        volunteers: teamStats?.volunteers ?? 0,
        fundsRaisedInr: fundStats?.totalRaised ?? 0,
        pendingPhotos: pendingPhotos?.count ?? 0,
        unreadMessages: unreadMsgs?.count ?? 0,
        pendingDonations: pendingDonations?.count ?? 0,
      },
      activityLogs: logs,
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    res.status(500).json({ error: 'Unable to load dashboard.' });
  }
});

// Admin Projects
const projectBodySchema = z.object({
  title: z.string().trim().min(3).max(120),
  titleTe: z.string().trim().max(150).default(''),
  summary: z.string().trim().min(5).max(300),
  summaryTe: z.string().trim().max(350).default(''),
  description: z.string().trim().min(10).max(4000),
  descriptionTe: z.string().trim().max(4000).default(''),
  location: z.string().trim().min(2).max(120),
  latitude: z.string().trim().optional().nullable(),
  longitude: z.string().trim().optional().nullable(),
  eventDate: z.string().trim().min(4).max(30),
  status: z.enum(['upcoming', 'ongoing', 'done']).default('upcoming'),
  plasticTypes: z.array(z.string()).default(['PET']),
  goalKg: z.number().int().min(10).max(1_000_000),
  collectedKg: z.number().int().min(0).max(1_000_000).default(0),
  coverImage: z.string().trim().min(1),
  whatsappLink: z.string().trim().max(300).default(''),
  teamLimit: z.number().int().min(1).max(200).default(20),
});

app.get('/api/admin/projects', requireAdmin, async (_req, res) => {
  const rows = await db.select().from(projects).orderBy(desc(projects.createdAt));
  res.json({ projects: rows });
});

const aiDraftSchema = z.object({
  title: z.string().trim().min(2).max(120),
  location: z.string().trim().min(2).max(120),
  eventDate: z.string().trim().min(4).max(30),
  goalKg: z.number().int().min(10).max(1_000_000).default(500),
  notes: z.string().trim().max(600).optional(),
});

app.post('/api/admin/projects/ai-draft', requireAdmin, rateLimit('ai_draft', 20, 10 * 60 * 1000), async (req: AuthRequest, res) => {
  try {
    const parsed = aiDraftSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter project name, location, date, and goal kg first.' });
      return;
    }
    const draft = await draftProjectWithAi(parsed.data);
    res.json({ draft });
  } catch (err) {
    console.error('AI project draft error:', err);
    res.status(500).json({ error: 'Unable to auto-generate project details right now.' });
  }
});

app.post('/api/admin/projects', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = projectBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all project fields properly.' });
      return;
    }
    const data = parsed.data;
    const baseSlug = slugify(data.title) || `project-${Date.now()}`;
    const [existing] = await db.select({ id: projects.id }).from(projects).where(eq(projects.slug, baseSlug));
    const slug = existing ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const [created] = await db
      .insert(projects)
      .values({
        slug,
        title: data.title,
        titleTe: data.titleTe,
        summary: data.summary,
        summaryTe: data.summaryTe,
        description: data.description,
        descriptionTe: data.descriptionTe,
        location: data.location,
        latitude: data.latitude || null,
        longitude: data.longitude || null,
        eventDate: data.eventDate,
        status: data.status,
        plasticTypes: data.plasticTypes,
        goalKg: data.goalKg,
        collectedKg: data.collectedKg ?? 0,
        coverImage: data.coverImage,
        whatsappLink: data.whatsappLink || DEFAULT_WHATSAPP_GROUP_URL,
        teamLimit: data.teamLimit,
      })
      .returning();

    await syncLivePunarchakraStats();
    await logAdminAction(req.dbUser!.email, 'Created project', created!.title);
    res.status(201).json({ project: { ...created, teamCount: 0, volunteerCount: 0 } });
  } catch (err) {
    console.error('Create project error:', err);
    res.status(500).json({ error: 'Could not create project.' });
  }
});

app.put('/api/admin/projects/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const parsed = projectBodySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project update.' });
      return;
    }
    const [updated] = await db
      .update(projects)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(projects.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    await syncLivePunarchakraStats();
    await logAdminAction(req.dbUser!.email, 'Updated project', updated.title);
    res.json({ project: updated });
  } catch (err) {
    console.error('Update project error:', err);
    res.status(500).json({ error: 'Could not update project.' });
  }
});

app.delete('/api/admin/projects/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const bodyPassword =
      req.body && typeof req.body === 'object' && typeof (req.body as Record<string, unknown>)['adminPassword'] === 'string'
        ? String((req.body as Record<string, unknown>)['adminPassword'])
        : '';
    const headerPassword = typeof req.headers['x-admin-password'] === 'string' ? req.headers['x-admin-password'] : '';
    const providedPassword = (bodyPassword || headerPassword).trim();

    if (!providedPassword) {
      res.status(403).json({
        error: 'Admin password is required to remove a project. Please enter your password.',
      });
      return;
    }

    const verifiedAdmin = await verifyFellowCredentials(
      req.dbUser!.email,
      providedPassword,
      process.env['ADMIN_PASSCODE']
    );
    if (!verifiedAdmin) {
      await logAdminAction(
        req.dbUser!.email,
        'Blocked project deletion',
        `Incorrect password entered while trying to delete project #${id}`
      );
      res.status(403).json({
        error: 'Incorrect admin password. Project was NOT removed.',
      });
      return;
    }

    const [deleted] = await db.delete(projects).where(eq(projects.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }
    await syncLivePunarchakraStats();
    clearPublicCache();
    await logAdminAction(
      req.dbUser!.email,
      'Deleted project (password verified)',
      deleted.title
    );
    res.json({ success: true });
  } catch (err) {
    console.error('Delete project error:', err);
    res.status(500).json({ error: 'Could not delete project.' });
  }
});

// Admin Teams & CSV export
app.get('/api/admin/teams', requireAdmin, async (_req, res) => {
  const rows = await db
    .select({
      id: teams.id,
      projectId: teams.projectId,
      projectTitle: projects.title,
      teamName: teams.teamName,
      leaderName: teams.leaderName,
      leaderPhone: teams.leaderPhone,
      leaderEmail: teams.leaderEmail,
      memberCount: teams.memberCount,
      membersJson: teams.membersJson,
      parentConsent: teams.parentConsent,
      autoApprovePhotos: teams.autoApprovePhotos,
      uploadToken: teams.uploadToken,
      status: teams.status,
      createdAt: teams.createdAt,
    })
    .from(teams)
    .leftJoin(projects, eq(teams.projectId, projects.id))
    .orderBy(desc(teams.createdAt));
  res.json({ teams: rows });
});

app.patch('/api/admin/teams/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const schema = z.object({
      status: z.enum(['approved', 'pending', 'removed']).optional(),
      autoApprovePhotos: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid team update.' });
      return;
    }
    const [updated] = await db.update(teams).set(parsed.data).where(eq(teams.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    await logAdminAction(req.dbUser!.email, 'Updated team', `${updated.teamName} (${updated.status})`);
    res.json({ team: updated });
  } catch (err) {
    console.error('Update team error:', err);
    res.status(500).json({ error: 'Could not update team.' });
  }
});

app.delete('/api/admin/teams/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const [deleted] = await db.delete(teams).where(eq(teams.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }
    await syncLivePunarchakraStats();
    clearPublicCache();
    await logAdminAction(req.dbUser!.email, 'Deleted team', deleted.teamName);
    res.json({ success: true });
  } catch (err) {
    console.error('Delete team error:', err);
    res.status(500).json({ error: 'Could not delete team.' });
  }
});

app.get('/api/admin/teams/export.csv', requireAdmin, async (_req, res) => {
  const rows = await db
    .select({
      teamName: teams.teamName,
      projectTitle: projects.title,
      leaderName: teams.leaderName,
      leaderPhone: teams.leaderPhone,
      leaderEmail: teams.leaderEmail,
      memberCount: teams.memberCount,
      status: teams.status,
      createdAt: teams.createdAt,
    })
    .from(teams)
    .leftJoin(projects, eq(teams.projectId, projects.id))
    .orderBy(desc(teams.createdAt));

  const header = ['Team Name', 'Project', 'Leader', 'Phone', 'Email', 'Members', 'Status', 'Joined'].join(',');
  const lines = rows.map((r) =>
    [
      sanitizeCsvCell(r.teamName),
      sanitizeCsvCell(r.projectTitle),
      sanitizeCsvCell(r.leaderName),
      sanitizeCsvCell(r.leaderPhone),
      sanitizeCsvCell(r.leaderEmail),
      sanitizeCsvCell(r.memberCount),
      sanitizeCsvCell(r.status),
      sanitizeCsvCell(r.createdAt?.toISOString().slice(0, 10)),
    ].join(',')
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="punarchakra-teams.csv"');
  res.send([header, ...lines].join('\n'));
});

// Admin Photo Moderation
app.get('/api/admin/photos', requireAdmin, async (_req, res) => {
  const rows = await db
    .select({
      id: projectPhotos.id,
      projectId: projectPhotos.projectId,
      projectTitle: projects.title,
      imageData: projectPhotos.imageData,
      caption: projectPhotos.caption,
      photographer: projectPhotos.photographer,
      status: projectPhotos.status,
      isCover: projectPhotos.isCover,
      createdAt: projectPhotos.createdAt,
    })
    .from(projectPhotos)
    .leftJoin(projects, eq(projectPhotos.projectId, projects.id))
    .orderBy(desc(projectPhotos.createdAt));
  res.json({ photos: rows });
});

app.patch('/api/admin/photos/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const schema = z.object({
      status: z.enum(['pending', 'approved', 'rejected']).optional(),
      setAsCover: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid photo action.' });
      return;
    }
    const [photo] = await db.select().from(projectPhotos).where(eq(projectPhotos.id, id));
    if (!photo) {
      res.status(404).json({ error: 'Photo not found.' });
      return;
    }
    if (parsed.data.setAsCover) {
      await db.update(projects).set({ coverImage: photo.imageData }).where(eq(projects.id, photo.projectId));
      await db.update(projectPhotos).set({ isCover: false }).where(eq(projectPhotos.projectId, photo.projectId));
      await db.update(projectPhotos).set({ isCover: true, status: 'approved' }).where(eq(projectPhotos.id, id));
      await logAdminAction(req.dbUser!.email, 'Set cover photo', `Photo #${id}`);
    } else if (parsed.data.status) {
      await db.update(projectPhotos).set({ status: parsed.data.status }).where(eq(projectPhotos.id, id));
      await logAdminAction(req.dbUser!.email, 'Moderated photo', `Photo #${id} -> ${parsed.data.status}`);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Moderate photo error:', err);
    res.status(500).json({ error: 'Could not update photo.' });
  }
});

app.delete('/api/admin/photos/:id', requireAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  await db.delete(projectPhotos).where(eq(projectPhotos.id, id));
  await logAdminAction(req.dbUser!.email, 'Deleted photo', `Photo #${id}`);
  res.json({ success: true });
});

// Admin About Page Editor (EN + TE, drafts, publish, autosave, version history)
app.get('/api/admin/about', requireAdmin, async (req, res) => {
  const lang = req.query['lang'] === 'te' ? 'te' : 'en';
  const [page] = await db.select().from(aboutPages).where(eq(aboutPages.language, lang));
  const revisions = await db
    .select({
      id: aboutRevisions.id,
      language: aboutRevisions.language,
      title: aboutRevisions.title,
      savedBy: aboutRevisions.savedBy,
      createdAt: aboutRevisions.createdAt,
    })
    .from(aboutRevisions)
    .where(eq(aboutRevisions.language, lang))
    .orderBy(desc(aboutRevisions.createdAt))
    .limit(25);
  res.json({ page: page || null, revisions });
});

const aboutSaveSchema = z.object({
  language: z.enum(['en', 'te']),
  title: z.string().trim().min(2).max(160),
  contentHtml: z.string().max(150_000),
  faqJson: z
    .array(
      z.object({
        id: z.string(),
        question: z.string().max(300),
        answer: z.string().max(2000),
      })
    )
    .default([]),
  seoTitle: z.string().trim().max(160).default(''),
  seoDescription: z.string().trim().max(320).default(''),
  shareImage: z.string().trim().max(500).default(''),
});

app.post('/api/admin/about/draft', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = aboutSaveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid About draft content.' });
      return;
    }
    const cleanHtml = sanitizeRichHtml(parsed.data.contentHtml);
    const [existing] = await db.select().from(aboutPages).where(eq(aboutPages.language, parsed.data.language));

    if (existing) {
      const [updated] = await db
        .update(aboutPages)
        .set({
          draftTitle: parsed.data.title,
          draftContentHtml: cleanHtml,
          draftFaqJson: parsed.data.faqJson,
          seoTitle: parsed.data.seoTitle,
          seoDescription: parsed.data.seoDescription,
          shareImage: parsed.data.shareImage,
          updatedBy: req.dbUser!.email,
          updatedAt: new Date(),
        })
        .where(eq(aboutPages.language, parsed.data.language))
        .returning();
      res.json({ page: updated, savedAt: new Date().toISOString() });
    } else {
      const [created] = await db
        .insert(aboutPages)
        .values({
          language: parsed.data.language,
          status: 'draft',
          title: parsed.data.title,
          contentHtml: '',
          draftTitle: parsed.data.title,
          draftContentHtml: cleanHtml,
          faqJson: [],
          draftFaqJson: parsed.data.faqJson,
          seoTitle: parsed.data.seoTitle,
          seoDescription: parsed.data.seoDescription,
          shareImage: parsed.data.shareImage,
          updatedBy: req.dbUser!.email,
        })
        .returning();
      res.json({ page: created, savedAt: new Date().toISOString() });
    }
  } catch (err) {
    console.error('Save draft error:', err);
    res.status(500).json({ error: 'Failed to save draft.' });
  }
});

app.post('/api/admin/about/publish', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const parsed = aboutSaveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid About page content.' });
      return;
    }
    const cleanHtml = sanitizeRichHtml(parsed.data.contentHtml);
    const now = new Date();
    const [saved] = await db
      .insert(aboutPages)
      .values({
        language: parsed.data.language,
        status: 'published',
        title: parsed.data.title,
        contentHtml: cleanHtml,
        draftTitle: parsed.data.title,
        draftContentHtml: cleanHtml,
        faqJson: parsed.data.faqJson,
        draftFaqJson: parsed.data.faqJson,
        seoTitle: parsed.data.seoTitle,
        seoDescription: parsed.data.seoDescription,
        shareImage: parsed.data.shareImage,
        updatedBy: req.dbUser!.email,
        publishedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: aboutPages.language,
        set: {
          status: 'published',
          title: parsed.data.title,
          contentHtml: cleanHtml,
          draftTitle: parsed.data.title,
          draftContentHtml: cleanHtml,
          faqJson: parsed.data.faqJson,
          draftFaqJson: parsed.data.faqJson,
          seoTitle: parsed.data.seoTitle,
          seoDescription: parsed.data.seoDescription,
          shareImage: parsed.data.shareImage,
          updatedBy: req.dbUser!.email,
          publishedAt: now,
          updatedAt: now,
        },
      })
      .returning();

    await db.insert(aboutRevisions).values({
      language: parsed.data.language,
      title: parsed.data.title,
      contentHtml: cleanHtml,
      faqJson: parsed.data.faqJson,
      seoTitle: parsed.data.seoTitle,
      seoDescription: parsed.data.seoDescription,
      savedBy: req.dbUser!.email,
    });

    await logAdminAction(
      req.dbUser!.email,
      `Published About (${parsed.data.language.toUpperCase()})`,
      parsed.data.title
    );

    res.json({ page: saved, publishedAt: now.toISOString() });
  } catch (err) {
    console.error('Publish About error:', err);
    res.status(500).json({ error: 'Failed to publish About page.' });
  }
});

app.post('/api/admin/about/restore/:revId', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const revId = Number(req.params['revId']);
    const [rev] = await db.select().from(aboutRevisions).where(eq(aboutRevisions.id, revId));
    if (!rev) {
      res.status(404).json({ error: 'Revision not found.' });
      return;
    }
    const now = new Date();
    const [restored] = await db
      .update(aboutPages)
      .set({
        title: rev.title,
        contentHtml: rev.contentHtml,
        draftTitle: rev.title,
        draftContentHtml: rev.contentHtml,
        faqJson: rev.faqJson,
        draftFaqJson: rev.faqJson,
        seoTitle: rev.seoTitle,
        seoDescription: rev.seoDescription,
        updatedBy: req.dbUser!.email,
        publishedAt: now,
        updatedAt: now,
      })
      .where(eq(aboutPages.language, rev.language))
      .returning();

    await logAdminAction(req.dbUser!.email, 'Restored About version', `Revision #${revId} (${rev.language})`);
    res.json({ page: restored });
  } catch (err) {
    console.error('Restore revision error:', err);
    res.status(500).json({ error: 'Could not restore revision.' });
  }
});

// Admin Funds & Donations
app.get('/api/admin/funds', requireAdmin, async (_req, res) => {
  const [fundRows, donationRows] = await Promise.all([
    db.select().from(funds).orderBy(funds.id),
    db.select().from(donations).orderBy(desc(donations.createdAt)).limit(100),
  ]);
  res.json({ funds: fundRows, donations: donationRows });
});

app.post('/api/admin/funds', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(3).max(120),
      titleTe: z.string().trim().max(150).default(''),
      description: z.string().trim().min(5).max(500),
      category: z.string().trim().min(2).max(50),
      goalInr: z.number().int().min(1000).max(50_000_000),
      active: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete fund fields.' });
      return;
    }
    const slug = `${slugify(parsed.data.title)}-${Date.now().toString().slice(-4)}`;
    const [created] = await db.insert(funds).values({ ...parsed.data, slug, raisedInr: 0 }).returning();
    await logAdminAction(req.dbUser!.email, 'Created fund', created!.title);
    res.status(201).json({ fund: created });
  } catch (err) {
    console.error('Create fund error:', err);
    res.status(500).json({ error: 'Could not create fund.' });
  }
});

app.put('/api/admin/funds/:id', requireAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  const schema = z.object({
    title: z.string().trim().min(3).max(120).optional(),
    goalInr: z.number().int().min(1000).max(50_000_000).optional(),
    active: z.boolean().optional(),
    description: z.string().trim().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid fund update.' });
    return;
  }
  const [updated] = await db.update(funds).set(parsed.data).where(eq(funds.id, id)).returning();
  await logAdminAction(req.dbUser!.email, 'Updated fund', updated?.title || `#${id}`);
  res.json({ fund: updated });
});

app.post('/api/admin/donations/offline', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      fundId: z.number().int().positive(),
      donorName: z.string().trim().min(2).max(80),
      donorEmail: z.string().trim().email().default('offline@punarchakra.org'),
      amountInr: z.number().int().min(1).max(10_000_000),
      showOnWall: z.boolean().default(false),
      note: z.string().trim().max(120).default('Offline cash donation'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter valid offline donation details.' });
      return;
    }
    const receiptNumber = `PC-CASH-${Date.now().toString().slice(-6)}`;
    const [created] = await db
      .insert(donations)
      .values({
        fundId: parsed.data.fundId,
        donorName: smartCapitalize(parsed.data.donorName),
        donorEmail: parsed.data.donorEmail,
        amountInr: parsed.data.amountInr,
        frequency: 'one_time',
        paymentMethod: 'offline_cash',
        paymentRef: parsed.data.note,
        showOnWall: parsed.data.showOnWall,
        status: 'recorded_offline',
        receiptNumber,
      })
      .returning();

    await syncFundRaisedTotals();
    clearPublicCache();

    await logAdminAction(req.dbUser!.email, 'Recorded offline donation', `₹${parsed.data.amountInr} from ${parsed.data.donorName}`);
    res.status(201).json({ donation: created });
  } catch (err) {
    console.error('Offline donation error:', err);
    res.status(500).json({ error: 'Could not record offline donation.' });
  }
});

// Verify real bank/UPI credit before adding to total raised & public Supporter Wall
app.post('/api/admin/donations/:id/verify', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid donation ID.' });
      return;
    }
    const [updated] = await db
      .update(donations)
      .set({ status: 'paid' })
      .where(eq(donations.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Donation not found.' });
      return;
    }
    await syncFundRaisedTotals();
    clearPublicCache();
    await logAdminAction(
      req.dbUser!.email,
      'Verified real donation',
      `₹${updated.amountInr} from ${updated.donorName} (${updated.paymentRef})`
    );
    res.json({ success: true, donation: updated });
  } catch (err) {
    console.error('Verify donation error:', err);
    res.status(500).json({ error: 'Could not verify donation.' });
  }
});

// Delete fake/rejected/unverified donation & recalculate totals
app.delete('/api/admin/donations/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid donation ID.' });
      return;
    }
    const [deleted] = await db.delete(donations).where(eq(donations.id, id)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Donation not found.' });
      return;
    }
    await syncFundRaisedTotals();
    clearPublicCache();
    await logAdminAction(
      req.dbUser!.email,
      'Deleted donation',
      `₹${deleted.amountInr} from ${deleted.donorName} (${deleted.receiptNumber})`
    );
    res.json({ success: true });
  } catch (err) {
    console.error('Delete donation error:', err);
    res.status(500).json({ error: 'Could not delete donation.' });
  }
});

// Manual recalculation of verified fund totals
app.post('/api/admin/funds/recalculate', requireAdmin, async (req: AuthRequest, res) => {
  try {
    await syncFundRaisedTotals();
    clearPublicCache();
    await logAdminAction(req.dbUser!.email, 'Recalculated fund totals', 'Synced strictly from verified paid & offline donations');
    res.json({ success: true });
  } catch (err) {
    console.error('Recalculate funds error:', err);
    res.status(500).json({ error: 'Could not recalculate fund totals.' });
  }
});

app.get('/api/admin/donations/export.csv', requireAdmin, async (_req, res) => {
  const rows = await db.select().from(donations).orderBy(desc(donations.createdAt));
  const header = ['Receipt', 'Donor', 'Email', 'Phone', 'Amount INR', 'Frequency', 'Method', 'Reference/UTR', 'Status', 'Date'].join(',');
  const lines = rows.map((r) =>
    [
      sanitizeCsvCell(r.receiptNumber),
      sanitizeCsvCell(r.donorName),
      sanitizeCsvCell(r.donorEmail),
      sanitizeCsvCell(r.donorPhone),
      sanitizeCsvCell(r.amountInr),
      sanitizeCsvCell(r.frequency),
      sanitizeCsvCell(r.paymentMethod),
      sanitizeCsvCell(r.paymentRef),
      sanitizeCsvCell(r.status),
      sanitizeCsvCell(r.createdAt?.toISOString().slice(0, 10)),
    ].join(',')
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="punarchakra-donations.csv"');
  res.send([header, ...lines].join('\n'));
});

// Admin Contact Messages
app.get('/api/admin/messages', requireAdmin, async (_req, res) => {
  const rows = await db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt));
  res.json({ messages: rows });
});

app.patch('/api/admin/messages/:id/read', requireAdmin, async (req, res) => {
  const id = Number(req.params['id']);
  await db.update(contactMessages).set({ isRead: true }).where(eq(contactMessages.id, id));
  res.json({ success: true });
});

// Admin Prices Override
app.patch('/api/admin/prices/:id', requireAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  const schema = z.object({
    pricePerKgMin: z.number().int().min(0).max(500),
    pricePerKgMax: z.number().int().min(0).max(500),
    city: z.string().trim().min(2).max(100).optional(),
    sourceName: z.string().trim().min(2).max(150).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid price update.' });
    return;
  }
  const [updated] = await db
    .update(plasticPrices)
    .set({
      ...parsed.data,
      isOverride: true,
      sourceName: parsed.data.sourceName || 'Admin Manual Update',
      updatedAt: new Date(),
    })
    .where(eq(plasticPrices.id, id))
    .returning();
  await logAdminAction(req.dbUser!.email, 'Updated plastic price', `${updated?.grade || id}`);
  res.json({ price: updated });
});

// Admin Daily Web-Grounded Plastic Scrap Price Sync (Gemini + Google Search)
app.post('/api/admin/prices/sync-web', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const result = await refreshScrapPricesFromWeb();
    clearPublicCache();
    await logAdminAction(
      req.dbUser!.email,
      'Synced live plastic prices from web',
      `Updated ${result.updatedCount} grade(s) via ${result.modelUsed}`
    );
    res.json({ success: true, ...result });
  } catch (err) {
    console.error('Web price sync error:', err);
    const msg = err instanceof Error ? err.message : 'Could not sync live web prices right now.';
    res.status(502).json({ error: msg });
  }
});

// Safe non-blocking daily auto-sync check (at most once every 24h when GEMINI_API_KEY is configured)
let dailyPriceCheckRunning = false;
async function maybeAutoRefreshDailyPrices() {
  if (dailyPriceCheckRunning || !process.env['GEMINI_API_KEY']) return;
  dailyPriceCheckRunning = true;
  try {
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.settingKey, 'price_sync_meta'));
    const last = String(rows[0]?.valueJson?.['lastSyncedAt'] || '');
    const lastMs = last ? new Date(last).getTime() : 0;
    const oneDayMs = 24 * 60 * 60 * 1000;
    if (!lastMs || Date.now() - lastMs > oneDayMs) {
      await refreshScrapPricesFromWeb();
      clearPublicCache();
    }
  } catch (err) {
    console.warn('Daily auto price sync skipped:', err instanceof Error ? err.message : err);
  } finally {
    dailyPriceCheckRunning = false;
  }
}

// Admin Knowledge Base Sources (for AI Guide RAG)
app.get('/api/admin/knowledge', requireAdmin, async (_req, res) => {
  const rows = await db.select().from(knowledgeSources).orderBy(desc(knowledgeSources.createdAt));
  res.json({ sources: rows });
});

app.post('/api/admin/knowledge', requireAdmin, async (req: AuthRequest, res) => {
  const schema = z.object({
    title: z.string().trim().min(3).max(160),
    organization: z.string().trim().min(2).max(100),
    url: z.string().trim().url(),
    category: z.string().trim().min(2).max(60),
    excerpt: z.string().trim().min(5).max(300),
    content: z.string().trim().min(20).max(8000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all knowledge source fields with a valid URL.' });
    return;
  }
  const [created] = await db.insert(knowledgeSources).values(parsed.data).returning();
  await logAdminAction(req.dbUser!.email, 'Added AI source', created!.title);
  res.status(201).json({ source: created });
});

app.delete('/api/admin/knowledge/:id', requireAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  await db.delete(knowledgeSources).where(eq(knowledgeSources.id, id));
  await logAdminAction(req.dbUser!.email, 'Removed AI source', `#${id}`);
  res.json({ success: true });
});

// Admin Settings
app.get('/api/admin/settings', requireAdmin, async (_req, res) => {
  const rows = await db.select().from(siteSettings);
  const map: Record<string, Record<string, unknown>> = {};
  for (const r of rows) map[r.settingKey] = r.valueJson;
  res.json({ settings: map });
});

const generalSettingsSchema = z.object({
  contactEmail: z.string().trim().max(120).optional(),
  contactPhone: z.string().trim().max(40).optional(),
  adminWhatsappNumber: z.string().trim().max(40).optional(),
  fundContactPhone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
  whatsappGroupUrl: z.string().trim().max(400).optional(),
  whatsappNumber: z.string().trim().max(400).optional(),
  upiId: z.string().trim().max(120).optional(),
  upiPayeeName: z.string().trim().max(120).optional(),
  bankDetailsNote: z.string().trim().max(600).optional(),
  enableTaxReceipts80G: z.boolean().optional(),
});

app.put('/api/admin/settings/:key', requireAdmin, async (req: AuthRequest, res) => {
  const key = req.params['key'] || '';
  if (!['general', 'hero'].includes(key)) {
    res.status(400).json({ error: 'Invalid settings key.' });
    return;
  }

  let valueJson: Record<string, unknown> =
    typeof req.body === 'object' && req.body !== null ? { ...(req.body as Record<string, unknown>) } : {};

  if (key === 'general') {
    const parsed = generalSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please check your settings values.' });
      return;
    }
    const cleanEmail = (parsed.data.contactEmail || '').trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid contact Gmail / email address.' });
      return;
    }
    const rawUpi = (parsed.data.upiId || '').trim();
    if (rawUpi && !normalizeUpiId(rawUpi)) {
      res.status(400).json({ error: 'Please enter a valid UPI ID (for example: name@okaxis or number@ybl).' });
      return;
    }
    valueJson = {
      ...valueJson,
      ...parsed.data,
      contactEmail: cleanEmail,
      upiId: rawUpi,
    };
  }

  await db
    .insert(siteSettings)
    .values({ settingKey: key, valueJson, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: siteSettings.settingKey,
      set: { valueJson, updatedAt: new Date() },
    });
  clearPublicCache();
  await logAdminAction(req.dbUser!.email, 'Updated settings', key);
  res.json({ success: true, settings: valueJson });
});

// =====================================================================
// AUTO ERROR FINDER & AUTO-HEAL DIAGNOSTICS (Admin only)
// =====================================================================
async function runSystemDiagnostics() {
  const start = Date.now();
  let dbHealthy = false;
  let dbLatencyMs = 0;
  const issues: string[] = [];

  try {
    await db.select({ id: statistics.id }).from(statistics).limit(1);
    dbHealthy = true;
    dbLatencyMs = Date.now() - start;
  } catch (err) {
    issues.push(`Database check failed: ${err instanceof Error ? err.message : 'unknown error'}`);
  }

  const expectedMetrics = [
    'punarchakra_collected_kg',
    'punarchakra_projects',
    'punarchakra_volunteers',
    'punarchakra_teams',
    'punarchakra_cities',
  ];

  let missingStats: string[] = [];
  let badProjects = 0;
  let driftDetected = false;
  let missingWhatsappCount = 0;

  if (dbHealthy) {
    const [statRows, projRows, teamTotals] = await Promise.all([
      db.select().from(statistics).where(eq(statistics.scope, 'punarchakra')),
      db.select().from(projects),
      db
        .select({
          teamCount: sql<number>`count(*)::int`,
          memberSum: sql<number>`coalesce(sum(${teams.memberCount}), 0)::int`,
        })
        .from(teams)
        .where(eq(teams.status, 'approved')),
    ]);

    const presentKeys = new Set(statRows.map((s) => s.metricKey));
    missingStats = expectedMetrics.filter((k) => !presentKeys.has(k));
    if (missingStats.length > 0) {
      issues.push(`Missing statistic rows: ${missingStats.join(', ')}`);
    }

    const realKg = projRows.reduce((acc, p) => acc + Math.max(0, p.collectedKg || 0), 0);
    const kgRow = statRows.find((s) => s.metricKey === 'punarchakra_collected_kg');
    const projRow = statRows.find((s) => s.metricKey === 'punarchakra_projects');
    const teamRow = statRows.find((s) => s.metricKey === 'punarchakra_teams');
    const volRow = statRows.find((s) => s.metricKey === 'punarchakra_volunteers');

    if (
      (kgRow && Number(kgRow.valueNumeric) !== realKg) ||
      (projRow && Number(projRow.valueNumeric) !== projRows.length) ||
      (teamRow && Number(teamRow.valueNumeric) !== (teamTotals[0]?.teamCount ?? 0)) ||
      (volRow && Number(volRow.valueNumeric) !== (teamTotals[0]?.memberSum ?? 0))
    ) {
      driftDetected = true;
      issues.push('Live statistics counter drift detected.');
    }

    for (const p of projRows) {
      if ((p.collectedKg ?? 0) < 0 || (p.goalKg ?? 0) < 10) badProjects += 1;
      if (!p.whatsappLink || !p.whatsappLink.trim()) missingWhatsappCount += 1;
    }
    if (badProjects > 0) issues.push(`${badProjects} project(s) have invalid kg values.`);
    if (missingWhatsappCount > 0) issues.push(`${missingWhatsappCount} project(s) missing WhatsApp link.`);
  }

  const mem = process.memoryUsage();
  return {
    healthy: issues.length === 0 && recentErrors.length === 0,
    dbHealthy,
    dbLatencyMs,
    geminiConfigured: Boolean(process.env['GEMINI_API_KEY']),
    whatsappWebhookConfigured: Boolean(process.env['WHATSAPP_WEBHOOK_URL']),
    cacheEntries: publicCache.size,
    rateLimitBuckets: rateBuckets.size,
    uptimeSec: Math.round(process.uptime()),
    memoryMb: Math.round(mem.rss / 1024 / 1024),
    issues,
    driftDetected,
    missingStats,
    recentErrors,
    checkedAt: new Date().toISOString(),
  };
}

app.get('/api/admin/diagnostics', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const report = await runSystemDiagnostics();
    res.json(report);
  } catch (err) {
    console.error('Diagnostics error:', err);
    res.status(500).json({ error: 'Unable to run system diagnostics.' });
  }
});

app.post('/api/admin/diagnostics/heal', requireAdmin, async (req: AuthRequest, res) => {
  const fixesApplied: string[] = [];
  try {
    // 1. Ensure all required punarchakra statistics rows exist
    const defaults = [
      { metricKey: 'punarchakra_collected_kg', label: 'Plastic recovered by us', labelTe: 'మేము సేకరించిన ప్లాస్టిక్', unit: 'kg', displayValue: '0 kg', sourceName: 'Punarchakra Weighing Ledger', sourceUrl: '#projects' },
      { metricKey: 'punarchakra_projects', label: 'Projects completed & active', labelTe: 'పూర్తయిన & జరుగుతున్న ప్రాజెక్టులు', unit: 'projects', displayValue: '0', sourceName: 'Punarchakra Field Registry', sourceUrl: '#projects' },
      { metricKey: 'punarchakra_volunteers', label: 'Active volunteers', labelTe: 'వాలంటీర్లు', unit: 'people', displayValue: '0', sourceName: 'Punarchakra Team Forms', sourceUrl: '#join' },
      { metricKey: 'punarchakra_teams', label: 'Volunteer teams', labelTe: 'వాలంటీర్ బృందాలు', unit: 'teams', displayValue: '0', sourceName: 'Punarchakra Team Forms', sourceUrl: '#join' },
      { metricKey: 'punarchakra_cities', label: 'Cities & towns reached', labelTe: 'నగరాలు & పట్టణాలు', unit: 'cities', displayValue: '0', sourceName: 'Punarchakra Field Registry', sourceUrl: '#projects' },
    ];
    for (const d of defaults) {
      const existing = await db.select({ id: statistics.id }).from(statistics).where(eq(statistics.metricKey, d.metricKey)).limit(1);
      if (existing.length === 0) {
        await db.insert(statistics).values({
          ...d,
          valueNumeric: '0',
          scope: 'punarchakra',
          dataYear: String(new Date().getFullYear()),
        });
        fixesApplied.push(`Restored missing metric row: ${d.metricKey}`);
      }
    }

    // 2. Fix negative collected_kg, invalid goal_kg, or missing WhatsApp group links on projects
    const projRows = await db.select().from(projects);
    for (const p of projRows) {
      const patch: Record<string, unknown> = {};
      if ((p.collectedKg ?? 0) < 0) patch['collectedKg'] = 0;
      if ((p.goalKg ?? 0) < 10) patch['goalKg'] = 500;
      if (!p.whatsappLink || !p.whatsappLink.trim()) patch['whatsappLink'] = DEFAULT_WHATSAPP_GROUP_URL;
      if (Object.keys(patch).length > 0) {
        await db.update(projects).set(patch).where(eq(projects.id, p.id));
        fixesApplied.push(`Repaired project fields on "${p.title}"`);
      }
    }

    // 3. Re-sync live Punarchakra statistics & verified fund totals from actual DB rows
    await syncLivePunarchakraStats();
    await syncFundRaisedTotals();
    fixesApplied.push('Re-synced live counts from projects, teams & verified donations.');

    // 4. Clean expired rate limit buckets & reset stale read cache
    cleanupRateBuckets();
    clearPublicCache();
    fixesApplied.push('Cleared stale response cache & expired rate-limit entries.');

    // 5. Clear resolved error log buffer
    if (recentErrors.length > 0) {
      const cleared = recentErrors.length;
      recentErrors.length = 0;
      fixesApplied.push(`Acknowledged and cleared ${cleared} captured error report(s).`);
    }

    await logAdminAction(req.dbUser!.email, 'Auto-heal completed', fixesApplied.join(' | ').slice(0, 240));
    const report = await runSystemDiagnostics();
    res.json({ success: true, fixesApplied, report });
  } catch (err) {
    console.error('Auto-heal error:', err);
    res.status(500).json({ error: 'Auto-repair encountered an unexpected issue.' });
  }
});

// Refresh statistics timestamp (live zero-based ledger sync)
app.post('/api/admin/stats/refresh', requireAdmin, async (req: AuthRequest, res) => {
  await syncLivePunarchakraStats();
  clearPublicCache();
  await logAdminAction(req.dbUser!.email, 'Refreshed statistics', 'Synced Punarchakra live counts from database');
  res.json({ success: true, refreshedAt: new Date().toISOString() });
});

// Global API 404 handler
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Error handler (logs safely & records in auto-error-finder buffer)
app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  console.error('Server error:', err);
  recordCapturedError('server', 'express_error', err.message || 'Server error', req.path);
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
});

async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';
  const port = Number(process.env['PORT']) || 3000;

  // Always serve static media from /images and legacy /src/assets/images paths
  const publicImagesDir = path.resolve(__dirname, 'public', 'images');
  if (fs.existsSync(publicImagesDir)) {
    app.use('/images', express.static(publicImagesDir));
    app.use('/src/assets/images', express.static(publicImagesDir));
  }

  if (!isProd) {
    const enableHmr = process.env['ENABLE_HMR'] === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: enableHmr,
        ws: enableHmr ? undefined : false,
      },
      appType: 'spa',
    });
    if (!enableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const idx = url.indexOf('#');
  const hash = idx >= 0 ? url.slice(idx) : '';
  const base = idx >= 0 ? url.slice(0, idx) : url;
  const sep = base.includes('?') ? '&' : '?';
  return base + sep + queryToInject + hash;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(500).send('Build output missing. Run npm run build first.');
      }
    });
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Punarchakra server listening on http://0.0.0.0:${port}`);
    // Trigger one non-blocking daily price check after boot (and once every 24h while running)
    setTimeout(() => void maybeAutoRefreshDailyPrices(), 15_000);
    setInterval(() => void maybeAutoRefreshDailyPrices(), 24 * 60 * 60 * 1000).unref();
  });
  // Tuning for 100+ concurrent keep-alive connections
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

startServer().catch((err) => {
  console.error('Failed to start Punarchakra server:', err);
  process.exit(1);
});
