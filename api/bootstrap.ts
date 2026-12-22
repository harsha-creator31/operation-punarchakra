import type { ServerResponse } from 'node:http';
import { createFallbackBootstrap } from '../src/lib/fallbackBootstrap.ts';
import { normalizeImageUrl } from '../src/lib/images.ts';
import { sendJson, type VercelRequest } from './_utils.ts';

function normalizeRowImages<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = { ...row };
  if (typeof out['imageUrl'] === 'string') out['imageUrl'] = normalizeImageUrl(out['imageUrl']);
  if (typeof out['coverImage'] === 'string') out['coverImage'] = normalizeImageUrl(out['coverImage']);
  if (typeof out['imageData'] === 'string') out['imageData'] = normalizeImageUrl(out['imageData']);
  return out as T;
}

export default async function handler(req: VercelRequest, res: ServerResponse) {
  const reqUrl = new URL(req.url || '/api/bootstrap', 'https://punarchakra.local');
  const lang = reqUrl.searchParams.get('lang') === 'te' ? 'te' : 'en';

  const dbUrl = process.env['DATABASE_URL']?.trim();
  const sqlHost = process.env['SQL_HOST']?.trim();
  const sqlDb = process.env['SQL_DB_NAME']?.trim();
  const hasDb = Boolean(dbUrl || (sqlHost && sqlDb));

  if (hasDb) {
    try {
      const { Pool } = await import('pg');
      const pool = dbUrl
        ? new Pool({
            connectionString: dbUrl,
            ssl: dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
            max: 2,
          })
        : new Pool({
            host: sqlHost,
            port: Number(process.env['SQL_PORT']) || 5432,
            user: process.env['SQL_USER'],
            password: process.env['SQL_PASSWORD'],
            database: sqlDb,
            ssl: process.env['SQL_SSL'] === 'false' ? false : { rejectUnauthorized: false },
            max: 2,
          });

      try {
        const [settingsRes, statsRes, plasticsRes, projectsRes, photosRes, fundsRes, aboutRes, pricesRes, teamAggRes] =
          await Promise.all([
            pool.query('SELECT setting_key, value_json FROM site_settings'),
            pool.query('SELECT * FROM statistics ORDER BY id'),
            pool.query('SELECT * FROM plastic_types ORDER BY resin_code'),
            pool.query('SELECT * FROM projects ORDER BY event_date DESC LIMIT 6'),
            pool.query(
              `SELECT pp.*, p.title AS project_title, p.slug AS project_slug, t.team_name
               FROM project_photos pp
               LEFT JOIN projects p ON pp.project_id = p.id
               LEFT JOIN teams t ON pp.team_id = t.id
               WHERE pp.status = 'approved'
               ORDER BY pp.created_at DESC
               LIMIT 12`
            ),
            pool.query('SELECT * FROM funds WHERE active = true ORDER BY id'),
            pool.query('SELECT * FROM about_pages WHERE language = $1 LIMIT 1', [lang]),
            pool.query('SELECT * FROM plastic_prices ORDER BY id'),
            pool.query(
              `SELECT project_id, count(*)::int AS count, coalesce(sum(member_count), 0)::int AS members
               FROM teams
               WHERE status = 'approved'
               GROUP BY project_id`
            ),
          ]);

        const settingsMap: Record<string, Record<string, unknown>> = {};
        for (const r of settingsRes.rows) {
          if (r.setting_key === 'admin_auth' || r.setting_key === 'admin_fellows') continue;
          settingsMap[r.setting_key] = r.value_json;
        }

        const tcMap = new Map<number, { count: number; members: number }>();
        let teamCount = 0;
        let memberSum = 0;
        for (const tc of teamAggRes.rows) {
          const c = Number(tc.count) || 0;
          const m = Number(tc.members) || 0;
          tcMap.set(Number(tc.project_id), { count: c, members: m });
          teamCount += c;
          memberSum += m;
        }

        const about = aboutRes.rows[0];
        sendJson(res, 200, {
          settings: settingsMap,
          statistics: statsRes.rows.map((s) => ({
            id: s.id,
            metricKey: s.metric_key,
            label: s.label,
            labelTe: s.label_te,
            valueNumeric: s.value_numeric,
            unit: s.unit,
            displayValue: s.display_value,
            scope: s.scope,
            sourceName: s.source_name,
            sourceUrl: s.source_url,
            dataYear: s.data_year,
          })),
          liveTeamAdditions: { teamCount, memberSum },
          plastics: plasticsRes.rows.map((p) =>
            normalizeRowImages({
              id: p.id,
              resinCode: p.resin_code,
              shortName: p.short_name,
              fullName: p.full_name,
              fullNameTe: p.full_name_te,
              imageUrl: p.image_url,
              usedFor: p.used_for,
              usedForTe: p.used_for_te,
              harmLevel: p.harm_level,
              harmNote: p.harm_note,
              harmNoteTe: p.harm_note_te,
              recyclable: p.recyclable,
              howToRecycle: p.how_to_recycle,
              howToRecycleTe: p.how_to_recycle_te,
              madeInto: p.made_into,
              madeIntoTe: p.made_into_te,
              processStepsJson: p.process_steps_json || [],
            })
          ),
          projects: projectsRes.rows.map((p) =>
            normalizeRowImages({
              id: p.id,
              slug: p.slug,
              title: p.title,
              titleTe: p.title_te,
              summary: p.summary,
              summaryTe: p.summary_te,
              description: p.description,
              descriptionTe: p.description_te,
              location: p.location,
              eventDate: p.event_date,
              status: p.status,
              goalKg: p.goal_kg,
              collectedKg: p.collected_kg,
              coverImage: p.cover_image,
              whatsappLink: p.whatsapp_link,
              plasticTypes: p.plastic_types || [],
              teamCount: tcMap.get(Number(p.id))?.count ?? 0,
              volunteerCount: tcMap.get(Number(p.id))?.members ?? 0,
            })
          ),
          gallery: photosRes.rows.map((g) =>
            normalizeRowImages({
              id: g.id,
              projectId: g.project_id,
              teamId: g.team_id,
              imageData: g.image_data,
              caption: g.caption,
              altText: g.alt_text,
              photographer: g.photographer,
              license: g.license,
              status: g.status,
              isCover: g.is_cover,
              createdAt: g.created_at,
              projectTitle: g.project_title,
              projectSlug: g.project_slug,
              teamName: g.team_name,
            })
          ),
          funds: fundsRes.rows.map((f) => ({
            id: f.id,
            title: f.title,
            category: f.category,
            description: f.description,
            goalInr: f.goal_inr,
            raisedInr: f.raised_inr,
            active: f.active,
          })),
          aboutPreview: about
            ? {
                title: about.title,
                excerpt: String(about.content_html || '')
                  .replace(/<[^>]+>/g, ' ')
                  .replace(/\s+/g, ' ')
                  .trim()
                  .slice(0, 320),
                updatedAt: about.published_at || about.updated_at,
              }
            : null,
          prices: pricesRes.rows.map((pr) => ({
            id: pr.id,
            resinCode: pr.resin_code,
            grade: pr.grade,
            pricePerKgMin: pr.price_per_kg_min,
            pricePerKgMax: pr.price_per_kg_max,
            city: pr.city,
            sourceName: pr.source_name,
            sourceUrl: pr.source_url,
            isOverride: pr.is_override,
            trendJson: pr.trend_json || [],
            updatedAt: pr.updated_at,
          })),
          _isFallback: false,
          _source: 'postgres',
        });
        return;
      } finally {
        await pool.end().catch(() => undefined);
      }
    } catch (err) {
      console.error('Vercel /api/bootstrap DB read failed, returning clean standalone guide:', err);
    }
  }

  // Standalone Vercel mode (no PostgreSQL credentials attached yet):
  // Return HTTP 200 with verified guide & zero fake projects/donations.
  const payload = createFallbackBootstrap(lang);
  sendJson(res, 200, {
    ...payload,
    _isFallback: false,
    _standalone: true,
    _dbConfigured: hasDb,
    _geminiConfigured: Boolean(process.env['GEMINI_API_KEY']?.trim()),
  });
}
