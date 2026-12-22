import { GoogleGenAI } from '@google/genai';
import { eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aboutPages,
  funds,
  knowledgeSources,
  plasticPrices,
  plasticTypes,
  projects,
  siteSettings,
  statistics,
  teams,
} from '../db/schema.ts';
import { IMAGES } from './images.ts';

let cachedAi: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env['GEMINI_API_KEY'];
  if (!key) return null;
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

export interface CitationSource {
  title: string;
  organization: string;
  url: string;
}

export interface RagResult {
  answer: string;
  citations: CitationSource[];
  toolsUsed: string[];
  modelUsed: string;
  confident: boolean;
}

export interface ScanResult {
  item: string;
  resinCode: string;
  resinNumber: number | null;
  plasticShortName: string;
  verdict: 'Recyclable' | 'Not easily recyclable' | 'Check locally';
  confidence: 'High' | 'Medium' | 'Low';
  preparation: string;
  whereItGoes: string;
  localNote: string;
  askForBetterPhoto: boolean;
  modelUsed?: string;
}

export interface DeepPlasticInfo {
  overview: string;
  healthSafety: string;
  recyclingSteps: string[];
  scrapValueIndia: string;
  alternatives: string[];
  disposalTips: string;
  localNote: string;
  modelUsed: string;
}

export interface GeneratedProjectDraft {
  summary: string;
  summaryTe: string;
  titleTe: string;
  description: string;
  descriptionTe: string;
  recommendedPlastics: string[];
  suggestedCoverImage: string;
  posterTagline: string;
}

// =====================================================================
// Tool Declarations (Function Calling for live Punarchakra database)
// =====================================================================
const PUNARCHAKRA_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_group_overview',
    description:
      'Fetch complete live overview of the Punarchakra group: mission, About page text, WhatsApp group link, contact email/phone, total projects, total teams, total volunteers, total plastic collected (kg), and total funds raised.',
    parameters: {
      type: 'object',
      properties: {
        language: { type: 'string', description: '"en" or "te"' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_projects',
    description:
      'List live Punarchakra cleanup projects, optionally filtered by status (upcoming, ongoing, done) or city.',
    parameters: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'Optional: upcoming, ongoing, or done' },
        city: { type: 'string', description: 'Optional city or location filter' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_plastic_statistics',
    description:
      'Fetch live Punarchakra collected numbers plus verified India (CPCB) and Global (OECD/UNEP) plastic waste statistics.',
    parameters: {
      type: 'object',
      properties: {
        scope: { type: 'string', description: 'Optional: punarchakra, india, global, or all' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_scrap_prices',
    description:
      'Look up reference recycled plastic scrap prices per kg in India (PET, HDPE, LDPE, PP, Bale).',
    parameters: {
      type: 'object',
      properties: {
        plasticType: { type: 'string', description: 'Optional resin code or grade keyword like PET, HDPE, PP' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_plastic_guide',
    description:
      'Get details on the 7 plastic resin codes (1 PET through 7 Other), including uses, harm level, recyclability, preparation, and recycling steps.',
    parameters: {
      type: 'object',
      properties: {
        resinCode: { type: 'string', description: 'Optional code number (1-7) or short name (PET, HDPE, PVC, LDPE, PP, PS, Other)' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_funds_overview',
    description: 'Fetch active Punarchakra donation fund categories, goals in INR, and amounts raised.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'search_trusted_sources',
    description:
      'Search Punarchakra verified research knowledge base (OECD, CPCB India, UNEP, Our World in Data, MoEFCC).',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keywords to search' },
      },
      required: ['query'],
    },
  },
];

const TOOL_LABELS: Record<string, string> = {
  get_group_overview: 'Group Overview',
  get_projects: 'Live Projects',
  get_plastic_statistics: 'Statistics',
  get_scrap_prices: 'Scrap Prices',
  get_plastic_guide: 'Resin Guide',
  get_funds_overview: 'Funds Ledger',
  search_trusted_sources: 'Trusted Research',
  google_search: 'Web Search',
};

async function executePunarchakraTool(
  name: string,
  args: Record<string, unknown>,
  citations: CitationSource[]
): Promise<unknown> {
  const pushCite = (cite: CitationSource) => {
    if (!citations.some((c) => c.url === cite.url && c.title === cite.title)) {
      citations.push(cite);
    }
  };

  if (name === 'get_group_overview') {
    const lang = args['language'] === 'te' ? 'te' : 'en';
    const [aboutRows, settingsRows, projAgg, teamAgg, fundAgg] = await Promise.all([
      db.select().from(aboutPages).where(eq(aboutPages.language, lang)),
      db.select().from(siteSettings).where(eq(siteSettings.settingKey, 'general')),
      db
        .select({
          projectCount: sql<number>`count(*)::int`,
          totalCollectedKg: sql<number>`coalesce(sum(${projects.collectedKg}), 0)::int`,
          cities: sql<number>`count(distinct lower(${projects.location}))::int`,
        })
        .from(projects),
      db
        .select({
          teamCount: sql<number>`count(*)::int`,
          volunteerCount: sql<number>`coalesce(sum(${teams.memberCount}), 0)::int`,
        })
        .from(teams)
        .where(eq(teams.status, 'approved')),
      db
        .select({
          totalRaisedInr: sql<number>`coalesce(sum(${funds.raisedInr}), 0)::int`,
        })
        .from(funds),
    ]);

    const about =
      aboutRows[0] ||
      (await db.select().from(aboutPages).where(eq(aboutPages.language, 'en')))[0];
    const general = settingsRows[0]?.valueJson || {};

    pushCite({ title: about?.title || 'About Punarchakra', organization: 'Punarchakra', url: '/about' });
    return {
      name: 'Punarchakra',
      meaning: 'Punar (again) + Chakra (cycle): keeping plastic in a useful loop instead of rivers or dump yards.',
      contactEmail: general['contactEmail'] || 'hello@punarchakra.org',
      contactPhone:
        !general['contactPhone'] || general['contactPhone'] === '+91 90000 00000'
          ? '+91 76010 18477'
          : general['contactPhone'],
      whatsappGroupUrl:
        general['whatsappGroupUrl'] ||
        general['whatsappNumber'] ||
        'https://chat.whatsapp.com/BRuLtfVpKUuFEugI2rwdz0?s=qt&p=a&iam=2',
      liveTotals: {
        projects: projAgg[0]?.projectCount ?? 0,
        cities: projAgg[0]?.cities ?? 0,
        collectedKg: projAgg[0]?.totalCollectedKg ?? 0,
        teams: teamAgg[0]?.teamCount ?? 0,
        volunteers: teamAgg[0]?.volunteerCount ?? 0,
        fundsRaisedInr: fundAgg[0]?.totalRaisedInr ?? 0,
      },
      aboutSummary: about
        ? about.contentHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 2200)
        : '',
    };
  }

  if (name === 'get_projects') {
    const all = await db.select().from(projects);
    const statusFilter = typeof args['status'] === 'string' ? args['status'].toLowerCase() : '';
    const cityFilter = typeof args['city'] === 'string' ? args['city'].toLowerCase() : '';
    const teamCounts = await db
      .select({
        projectId: teams.projectId,
        count: sql<number>`count(*)::int`,
        members: sql<number>`coalesce(sum(${teams.memberCount}), 0)::int`,
      })
      .from(teams)
      .where(eq(teams.status, 'approved'))
      .groupBy(teams.projectId);
    const map = new Map<number, { count: number; members: number }>();
    for (const tc of teamCounts) map.set(tc.projectId, { count: tc.count, members: tc.members });

    const filtered = all.filter((p) => {
      if (statusFilter && p.status.toLowerCase() !== statusFilter) return false;
      if (cityFilter && !p.location.toLowerCase().includes(cityFilter)) return false;
      return true;
    });

    pushCite({ title: 'Live Punarchakra Projects', organization: 'Punarchakra', url: '/projects' });
    return {
      totalProjects: filtered.length,
      note: filtered.length === 0 ? 'No projects have been created yet. Starting from zero.' : undefined,
      projects: filtered.map((p) => ({
        title: p.title,
        location: p.location,
        date: p.eventDate,
        status: p.status,
        collectedKg: p.collectedKg,
        goalKg: p.goalKg,
        teams: map.get(p.id)?.count ?? 0,
        volunteers: map.get(p.id)?.members ?? 0,
        plastics: p.plasticTypes,
        joinUrl: `/join?project=${p.id}`,
        whatsappLink: p.whatsappLink,
      })),
    };
  }

  if (name === 'get_plastic_statistics') {
    const scope = typeof args['scope'] === 'string' ? args['scope'].toLowerCase() : 'all';
    const [statRows, projAgg, teamAgg] = await Promise.all([
      db.select().from(statistics),
      db
        .select({
          projectCount: sql<number>`count(*)::int`,
          collectedKg: sql<number>`coalesce(sum(${projects.collectedKg}), 0)::int`,
          cities: sql<number>`count(distinct lower(${projects.location}))::int`,
        })
        .from(projects),
      db
        .select({
          teamCount: sql<number>`count(*)::int`,
          volunteerCount: sql<number>`coalesce(sum(${teams.memberCount}), 0)::int`,
        })
        .from(teams)
        .where(eq(teams.status, 'approved')),
    ]);

    const liveMetrics = statRows
      .filter((s) => scope === 'all' || s.scope === scope)
      .map((s) => {
        if (s.metricKey === 'punarchakra_collected_kg') {
          return { ...s, displayValue: `${(projAgg[0]?.collectedKg ?? 0).toLocaleString('en-IN')} kg` };
        }
        if (s.metricKey === 'punarchakra_projects') {
          return { ...s, displayValue: String(projAgg[0]?.projectCount ?? 0) };
        }
        if (s.metricKey === 'punarchakra_teams') {
          return { ...s, displayValue: String(teamAgg[0]?.teamCount ?? 0) };
        }
        if (s.metricKey === 'punarchakra_volunteers') {
          return { ...s, displayValue: String(teamAgg[0]?.volunteerCount ?? 0) };
        }
        if (s.metricKey === 'punarchakra_cities') {
          return { ...s, displayValue: String(projAgg[0]?.cities ?? 0) };
        }
        if (s.sourceUrl?.startsWith('http')) {
          pushCite({ title: s.label, organization: s.sourceName, url: s.sourceUrl });
        }
        return s;
      });

    pushCite({ title: 'Punarchakra Statistics', organization: 'Punarchakra', url: '/stats' });
    return liveMetrics.map((m) => ({
      label: m.label,
      value: m.displayValue,
      scope: m.scope,
      source: m.sourceName,
      year: m.dataYear,
    }));
  }

  if (name === 'get_scrap_prices') {
    const q = typeof args['plasticType'] === 'string' ? args['plasticType'].toLowerCase().trim() : '';
    const rows = await db.select().from(plasticPrices);
    const filtered = q
      ? rows.filter(
          (r) =>
            r.resinCode.toLowerCase().includes(q) || r.grade.toLowerCase().includes(q)
        )
      : rows;
    pushCite({ title: 'Scrap Plastic Price Reference', organization: 'Punarchakra', url: '/prices' });
    return {
      disclaimer: 'Prices are approximate Indian regional references and vary by city, color, and cleanliness.',
      prices: filtered.map((r) => ({
        resinCode: r.resinCode,
        grade: r.grade,
        rangeInrPerKg: `₹${r.pricePerKgMin}–₹${r.pricePerKgMax}`,
        city: r.city,
        source: r.sourceName,
      })),
    };
  }

  if (name === 'get_plastic_guide') {
    const q = typeof args['resinCode'] === 'string' ? args['resinCode'].toLowerCase().trim() : '';
    const rows = await db.select().from(plasticTypes);
    const filtered = q
      ? rows.filter(
          (r) =>
            String(r.resinCode) === q ||
            r.shortName.toLowerCase().includes(q) ||
            r.fullName.toLowerCase().includes(q)
        )
      : rows;
    pushCite({ title: '7 Plastic Resin Codes Guide', organization: 'Punarchakra', url: '/plastic' });
    return filtered.map((r) => ({
      code: r.resinCode,
      shortName: r.shortName,
      fullName: r.fullName,
      usedFor: r.usedFor,
      harmLevel: r.harmLevel,
      recyclable: r.recyclable,
      howToRecycle: r.howToRecycle,
      madeInto: r.madeInto,
      steps: r.processStepsJson,
    }));
  }

  if (name === 'get_funds_overview') {
    const rows = await db.select().from(funds).where(eq(funds.active, true));
    pushCite({ title: 'Funds & Transparency', organization: 'Punarchakra', url: '/funds' });
    return {
      allocation: '30% gloves/sacks, 25% sorting bins, 25% transport/baling, 20% school education kits.',
      funds: rows.map((f) => ({
        title: f.title,
        category: f.category,
        raisedInr: f.raisedInr,
        goalInr: f.goalInr,
      })),
    };
  }

  if (name === 'search_trusted_sources') {
    const q = String(args['query'] || '').trim();
    const rows = q
      ? await db
          .select()
          .from(knowledgeSources)
          .where(
            or(
              ilike(knowledgeSources.title, `%${q}%`),
              ilike(knowledgeSources.organization, `%${q}%`),
              ilike(knowledgeSources.content, `%${q}%`)
            )
          )
          .limit(4)
      : await db.select().from(knowledgeSources).limit(4);

    for (const r of rows) {
      pushCite({ title: r.title, organization: r.organization, url: r.url });
    }
    return rows.map((r) => ({
      title: r.title,
      organization: r.organization,
      url: r.url,
      details: r.content,
    }));
  }

  return { error: `Unknown tool: ${name}` };
}

export async function askAiGateway(options: {
  question: string;
  language: 'en' | 'te';
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<RagResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('AI Guide is temporarily unavailable because GEMINI_API_KEY is not configured.');
  }

  const langInstruction =
    options.language === 'te'
      ? 'Reply clearly in simple Telugu (తెలుగు).'
      : 'Reply clearly in simple, plain English.';

  const systemInstruction = `You are the Punarchakra AI Guide, connected directly to live Punarchakra database tools and trusted research sources (OECD, CPCB India, UNEP, Our World in Data, MoEFCC).
Rules:
1. ${langInstruction}
2. ALWAYS call the appropriate tools (get_group_overview, get_projects, get_plastic_statistics, get_scrap_prices, get_plastic_guide, get_funds_overview, search_trusted_sources) to get real, live numbers and details before answering.
3. Punarchakra is just starting out — if live collected kg, teams, volunteers, or projects are 0, state honestly that Punarchakra is starting from zero and invite them to join or create a team once the admin posts a drive. Never invent fake totals!
4. Keep answers friendly, clear, and concise (short paragraphs or bullet points).
5. Stay on topic (plastic, recycling, waste segregation, environment, Punarchakra). No medical or legal advice.`;

  const input:
    | string
    | Array<{ type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }> =
    options.imageBase64 && options.imageMimeType
      ? [
          {
            type: 'image',
            mime_type: options.imageMimeType,
            data: options.imageBase64,
          },
          {
            type: 'text',
            text: options.question || 'What type of plastic is this and how should I recycle it?',
          },
        ]
      : options.question;

  const citations: CitationSource[] = [];
  const toolsUsed = new Set<string>();

  try {
    // Turn 1: Custom live DB function calling tools
    const turn1 = await ai.interactions.create({
      model: 'gemini-helium',
      input,
      system_instruction: systemInstruction,
      tools: PUNARCHAKRA_TOOLS,
      store: false,
    });

    const calls = (turn1.steps ?? []).filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> =>
        step.type === 'function_call'
    );

    if (calls.length > 0) {
      const resultSteps = await Promise.all(
        calls.map(async (call) => {
          toolsUsed.add(TOOL_LABELS[call.name] || call.name);
          const args =
            call.arguments && typeof call.arguments === 'object'
              ? (call.arguments as Record<string, unknown>)
              : {};
          const output = await executePunarchakraTool(call.name, args, citations);
          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(output),
          };
        })
      );

      // Turn 2: stateless replay with full prior steps + tool results
      const priorUserBlock = Array.isArray(input)
        ? { type: 'user_input' as const, content: input }
        : { type: 'user_input' as const, content: [{ type: 'text' as const, text: input }] };

      const turn2 = await ai.interactions.create({
        model: 'gemini-helium',
        input: [priorUserBlock, ...(turn1.steps ?? []), ...resultSteps],
        system_instruction: systemInstruction,
        tools: PUNARCHAKRA_TOOLS,
        store: false,
      });

      const finalText = turn2.output_text?.trim();
      if (finalText) {
        return {
          answer: finalText,
          citations,
          toolsUsed: Array.from(toolsUsed),
          modelUsed: 'gemini-helium (with live tools)',
          confident: true,
        };
      }
    }

    const directText = turn1.output_text?.trim();
    if (directText) {
      return {
        answer: directText,
        citations,
        toolsUsed: Array.from(toolsUsed),
        modelUsed: 'gemini-helium',
        confident: true,
      };
    }

    throw new Error('AI returned an empty answer.');
  } catch (err) {
    console.error('AI Gateway with tools failed, falling back:', err);
    // Graceful fallback without tools
    const fallbackOverview = await executePunarchakraTool('get_group_overview', { language: options.language }, citations);
    const fallbackStats = await executePunarchakraTool('get_plastic_statistics', { scope: 'all' }, citations);
    toolsUsed.add('Group Overview');
    toolsUsed.add('Statistics');

    const fb = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: options.question,
      system_instruction: `${systemInstruction}\nLive Group Data: ${JSON.stringify(fallbackOverview)}\nLive Statistics: ${JSON.stringify(fallbackStats)}`,
      store: false,
    });

    const fbText = fb.output_text?.trim();
    if (!fbText) {
      throw new Error('AI service is temporarily busy. Please try again.');
    }
    return {
      answer: fbText,
      citations,
      toolsUsed: Array.from(toolsUsed),
      modelUsed: 'gemini-3.5-flash-lite',
      confident: true,
    };
  }
}

export async function draftProjectWithAi(options: {
  title: string;
  location: string;
  eventDate: string;
  goalKg: number;
  notes?: string;
}): Promise<GeneratedProjectDraft> {
  // Deterministic photo match from verified documentary assets
  const hay = `${options.title} ${options.notes || ''}`.toLowerCase();
  let suggestedCoverImage: string = IMAGES.hero;
  if (/beach|coast|sea|ocean|shore/.test(hay)) suggestedCoverImage = IMAGES.beachDrive;
  else if (/bale|hub|sort|center|centre|ward|shed|collect/.test(hay)) suggestedCoverImage = IMAGES.sortedBales;
  else if (/school|student|pellet|workshop|college|class|kids/.test(hay)) suggestedCoverImage = IMAGES.pelletsProcess;
  else if (/landfill|dump|yard|drain|street|road/.test(hay)) suggestedCoverImage = IMAGES.landfillYard;
  else if (/river|lake|canal|water|musi|ghat/.test(hay)) suggestedCoverImage = IMAGES.hero;

  const fallback: GeneratedProjectDraft = {
    summary: `Community plastic cleanup and sorting drive in ${options.location} aiming to recover ${options.goalKg.toLocaleString('en-IN')} kg.`,
    summaryTe: `${options.location} లో ${options.goalKg.toLocaleString('en-IN')} కిలోల ప్లాస్టిక్ సేకరణ కోసం సామాజిక శుద్ధి కార్యక్రమం.`,
    titleTe: options.title,
    description: `${options.title} brings together local volunteers in ${options.location} on ${options.eventDate}. Starting from 0 kg, every bottle and wrapper collected will be sorted, weighed openly, and routed to certified recyclers. ${options.notes ? options.notes.trim() : 'Gloves and woven sacks are provided on site.'}`,
    descriptionTe: `${options.location} లో ${options.eventDate} నాడు వాలంటీర్లందరూ కలిసి ప్లాస్టిక్‌ను సేకరించి, వర్గీకరించి, రీసైక్లింగ్ కేంద్రాలకు పంపుతారు.`,
    recommendedPlastics: ['PET', 'HDPE', 'LDPE'],
    suggestedCoverImage,
    posterTagline: `Target: ${options.goalKg.toLocaleString('en-IN')} kg · Starts at 0 kg`,
  };

  const ai = getGeminiClient();
  if (!ai) return fallback;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Write crisp, simple social-service project copy for a new Punarchakra cleanup drive:
Title: ${options.title}
Location: ${options.location}
Date: ${options.eventDate}
Goal: ${options.goalKg} kg
Extra details from admin: ${options.notes || 'None'}
Note: We are starting from 0 kg collected.`,
      system_instruction:
        'Generate clean, simple English and Telugu copy for a community plastic cleanup project poster and card. Keep summary under 120 characters.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            summaryTe: { type: 'string' },
            titleTe: { type: 'string' },
            description: { type: 'string' },
            descriptionTe: { type: 'string' },
            recommendedPlastics: { type: 'array', items: { type: 'string' } },
            posterTagline: { type: 'string' },
          },
          required: ['summary', 'summaryTe', 'titleTe', 'description', 'descriptionTe', 'recommendedPlastics', 'posterTagline'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Omit<GeneratedProjectDraft, 'suggestedCoverImage'>;
    return {
      ...parsed,
      recommendedPlastics:
        Array.isArray(parsed.recommendedPlastics) && parsed.recommendedPlastics.length > 0
          ? parsed.recommendedPlastics.slice(0, 4)
          : fallback.recommendedPlastics,
      suggestedCoverImage,
    };
  } catch (err) {
    console.error('AI project draft failed, using smart template:', err);
    return fallback;
  }
}

function parseLooseJson<T>(raw: string): T {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const unwrap = (val: unknown): T => {
    if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'object' && val[0] !== null) {
      return val[0] as T;
    }
    return val as T;
  };
  try {
    return unwrap(JSON.parse(unfenced));
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return unwrap(JSON.parse(unfenced.slice(start, end + 1)));
    }
    throw new Error('AI response was not valid JSON.');
  }
}

function inferResinMeta(resinCodeRaw: string): { resinNumber: number | null; plasticShortName: string } {
  const text = (resinCodeRaw || '').toUpperCase();
  if (/\b1\b/.test(text) || /\bPETE?\b/.test(text)) return { resinNumber: 1, plasticShortName: 'PET' };
  if (/\b2\b/.test(text) || /\bHDPE\b/.test(text)) return { resinNumber: 2, plasticShortName: 'HDPE' };
  if (/\b3\b/.test(text) || /\bPVC\b/.test(text)) return { resinNumber: 3, plasticShortName: 'PVC' };
  if (/\b4\b/.test(text) || /\bLDPE\b/.test(text)) return { resinNumber: 4, plasticShortName: 'LDPE' };
  if (/\b5\b/.test(text) || /\bPP\b/.test(text) || text.includes('POLYPROPYLENE')) return { resinNumber: 5, plasticShortName: 'PP' };
  if (/\b6\b/.test(text) || /\bPS\b/.test(text) || text.includes('POLYSTYRENE') || text.includes('THERMOCOL')) return { resinNumber: 6, plasticShortName: 'PS' };
  if (/\b7\b/.test(text) || text.includes('OTHER') || text.includes('MLP') || text.includes('MULTI')) return { resinNumber: 7, plasticShortName: 'Other' };
  return { resinNumber: null, plasticShortName: 'Unclear' };
}

function normalizeScanResult(raw: Partial<ScanResult>): ScanResult {
  const resinCode = String(raw.resinCode || 'Unclear').trim();
  const meta = inferResinMeta(`${resinCode} ${raw.plasticShortName || ''} ${raw.item || ''}`);
  const verdict: ScanResult['verdict'] =
    raw.verdict === 'Recyclable' || raw.verdict === 'Not easily recyclable' || raw.verdict === 'Check locally'
      ? raw.verdict
      : meta.resinNumber === 1 || meta.resinNumber === 2 || meta.resinNumber === 5
      ? 'Recyclable'
      : meta.resinNumber === 3 || meta.resinNumber === 6 || meta.resinNumber === 7
      ? 'Not easily recyclable'
      : 'Check locally';
  const confidence: ScanResult['confidence'] =
    raw.confidence === 'High' || raw.confidence === 'Medium' || raw.confidence === 'Low'
      ? raw.confidence
      : 'Medium';

  return {
    item: String(raw.item || 'Plastic item').trim(),
    resinCode:
      meta.resinNumber !== null && resinCode === 'Unclear'
        ? `${meta.resinNumber} - ${meta.plasticShortName}`
        : resinCode,
    resinNumber: meta.resinNumber,
    plasticShortName: meta.plasticShortName,
    verdict,
    confidence,
    preparation: String(
      raw.preparation || 'Empty completely, rinse out liquid or food residue, dry well, and store separately from wet kitchen waste.'
    ).trim(),
    whereItGoes: String(
      raw.whereItGoes || 'Hand clean dry plastic to your local kabadiwala, Punarchakra collection point, or municipal dry waste bin.'
    ).trim(),
    localNote: String(
      raw.localNote || 'Accepted plastics can vary slightly by city and ward recycling facility.'
    ).trim(),
    askForBetterPhoto: Boolean(raw.askForBetterPhoto ?? confidence === 'Low'),
  };
}

export async function scanPlasticImage(options: {
  imageBase64: string;
  imageMimeType: string;
  language: 'en' | 'te';
}): Promise<ScanResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Scan to Check requires GEMINI_API_KEY to be configured in Settings > Secrets.');
  }

  const cleanMime = options.imageMimeType === 'image/jpg' ? 'image/jpeg' : options.imageMimeType;
  const cleanBase64 = options.imageBase64.replace(/\s+/g, '');

  const langNote =
    options.language === 'te'
      ? 'Write item, preparation, whereItGoes, and localNote in simple Telugu (తెలుగు). Keep resinCode, verdict, and confidence in exact English strings requested.'
      : 'Write all explanations in simple, everyday English with zero jargon.';

  const systemInstruction =
    'You are an accurate plastic sorting vision assistant for Punarchakra in India. Look at the photo carefully: clear water/soda bottles are typically "1 - PET"; opaque milk jugs, shampoo or detergent bottles are "2 - HDPE"; plumbing pipes or cable sheathing are "3 - PVC"; thin bags, milk pouches, squeeze bottles, and bubble wrap are "4 - LDPE"; bottle caps, curd tubs, food containers are "5 - PP"; thermocol/foam cups/trays are "6 - PS"; chips/biscuit wrappers and laminated pouches are "7 - Other". Never claim certainty if the photo is blurry or not plastic. Always return a single valid JSON object with keys: item, resinCode, verdict, confidence, preparation, whereItGoes, localNote, askForBetterPhoto.';

  const promptText = `Identify the plastic item in this photo, its resin code ("1 - PET", "2 - HDPE", "3 - PVC", "4 - LDPE", "5 - PP", "6 - PS", "7 - Other", or "Unclear"), recyclability verdict ("Recyclable", "Not easily recyclable", or "Check locally"), confidence ("High", "Medium", or "Low"), preparation steps, where to drop it in India, and a short local note. ${langNote}`;

  const schema = {
    type: 'object' as const,
    properties: {
      item: { type: 'string' as const, description: 'Short name of the identified item.' },
      resinCode: { type: 'string' as const, description: 'One of: "1 - PET", "2 - HDPE", "3 - PVC", "4 - LDPE", "5 - PP", "6 - PS", "7 - Other", or "Unclear".' },
      verdict: {
        type: 'string' as const,
        enum: ['Recyclable', 'Not easily recyclable', 'Check locally'],
      },
      confidence: {
        type: 'string' as const,
        enum: ['High', 'Medium', 'Low'],
      },
      preparation: { type: 'string' as const, description: 'Simple steps: empty, rinse, remove cap/label, dry.' },
      whereItGoes: { type: 'string' as const, description: 'Kabadiwala, Punarchakra collection point, municipal dry waste, or special drop.' },
      localNote: { type: 'string' as const, description: 'Brief note that local recycling rules can differ by city.' },
      askForBetterPhoto: { type: 'boolean' as const, description: 'True if photo is unclear or not plastic.' },
    },
    required: [
      'item',
      'resinCode',
      'verdict',
      'confidence',
      'preparation',
      'whereItGoes',
      'localNote',
      'askForBetterPhoto',
    ],
  };

  const modelsToTry: Array<{ model: string; useSchema: boolean; label: string }> = [
    { model: 'gemini-3.5-flash-lite', useSchema: false, label: 'gemini-3.5-flash-lite' },
    { model: 'gemini-helium', useSchema: true, label: 'gemini-helium' },
    { model: 'gemini-4-neon', useSchema: false, label: 'gemini-4-neon' },
  ];

  let lastErr: unknown = null;
  for (const attempt of modelsToTry) {
    try {
      const interaction = await ai.interactions.create({
        model: attempt.model,
        input: [
          {
            type: 'image',
            mime_type: cleanMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        system_instruction: systemInstruction,
        ...(attempt.useSchema
          ? {
              response_format: {
                type: 'text' as const,
                mime_type: 'application/json' as const,
                schema,
              },
            }
          : {}),
        store: false,
      });

      const raw = interaction.output_text?.trim() || '';
      if (!raw) {
        lastErr = new Error('Empty AI analysis response.');
        continue;
      }

      const parsed = parseLooseJson<Partial<ScanResult>>(raw);
      return {
        ...normalizeScanResult(parsed),
        modelUsed: attempt.label,
      };
    } catch (err) {
      console.error(`scanPlasticImage attempt (${attempt.model}, schema=${attempt.useSchema}) failed:`, err);
      lastErr = err;
    }
  }

  const msg = lastErr instanceof Error ? lastErr.message : 'Unable to scan photo right now.';
  if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
    throw new Error('The AI service key appears invalid. Please verify GEMINI_API_KEY in Settings > Secrets.');
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    throw new Error('The AI scanner is busy right now (rate limit reached). Please wait a few seconds and try again.');
  }
  throw new Error('Could not identify the plastic from this photo. Please try a clearer, brighter photo showing the whole bottle, container, or triangle code.');
}

export async function getDeepPlasticInfo(options: {
  item: string;
  resinCode: string;
  resinNumber?: number | null;
  plasticShortName?: string;
  imageBase64?: string;
  imageMimeType?: string;
  language: 'en' | 'te';
}): Promise<DeepPlasticInfo> {
  // Fetch live matching guide + scrap price context from Postgres so AI is grounded
  const [guideRows, priceRows] = await Promise.all([
    db.select().from(plasticTypes),
    db.select().from(plasticPrices),
  ]);

  const codeNeedle = (options.plasticShortName || options.resinCode || '').toUpperCase();
  const matchedGuide = guideRows.find(
    (g) =>
      (options.resinNumber && g.resinCode === options.resinNumber) ||
      (codeNeedle && codeNeedle.includes(g.shortName.toUpperCase()))
  );
  const matchedPrices = priceRows.filter((p) => {
    const pCode = p.resinCode.toUpperCase();
    return (
      (matchedGuide && pCode.includes(matchedGuide.shortName.toUpperCase())) ||
      (codeNeedle && codeNeedle.includes(pCode))
    );
  });

  const scrapSummary =
    matchedPrices.length > 0
      ? matchedPrices
          .map((p) => `${p.grade} (${p.city}): ₹${p.pricePerKgMin}–₹${p.pricePerKgMax}/kg`)
          .join('; ')
      : 'Check local kabadiwala / Punarchakra Scrap Prices tab for regional rates.';

  const ai = getGeminiClient();
  const fallback: DeepPlasticInfo = {
    overview: matchedGuide
      ? `${matchedGuide.fullName} (#${matchedGuide.resinCode} ${matchedGuide.shortName}) is commonly used for ${matchedGuide.usedFor}.`
      : `${options.item} (${options.resinCode}) should be checked carefully by resin symbol before mixing into dry recycling.`,
    healthSafety: matchedGuide
      ? `Harm level: ${matchedGuide.harmLevel}. Avoid heating or burning any plastic container; never store hot food in single-use bottles.`
      : 'Do not microwave or burn unknown plastics. Store food and drinking water in steel or glass whenever possible.',
    recyclingSteps: matchedGuide?.howToRecycle
      ? [matchedGuide.howToRecycle, 'Keep completely dry and separate from wet kitchen waste.', 'Bundle clean pieces together before handing to a kabadiwala or Punarchakra drop point.']
      : [
          'Empty all liquid or food residue thoroughly.',
          'Rinse briefly and air-dry completely so mold does not spoil dry waste.',
          'Hand over to your local kabadiwala, municipal dry waste collection, or Punarchakra sorting hub.',
        ],
    scrapValueIndia: scrapSummary,
    alternatives: [
      'Reusable stainless-steel or glass bottles and tiffins',
      'Cloth/jute carry bags instead of single-use pouches',
      'Refill packs or bulk dry-goods containers at home',
    ],
    disposalTips: matchedGuide?.madeInto
      ? `When properly sorted and recycled, this plastic can be remade into: ${matchedGuide.madeInto}.`
      : 'Keep clean rigid plastics separate from flexible wrappers and never mix with medical waste.',
    localNote: 'Local scrap rates and accepted plastic grades differ slightly across cities and wards in India.',
    modelUsed: 'Punarchakra Resin Database',
  };

  if (!ai) return fallback;

  const langNote =
    options.language === 'te'
      ? 'Write all text fields in simple, natural Telugu (తెలుగు). Keep INR rupee numbers clearly readable.'
      : 'Write all text fields in clear, practical, everyday English.';

  const promptText = `Give deeper, accurate, practical information about this scanned plastic item for a citizen in India:
- Scanned Item: ${options.item}
- Resin Code: ${options.resinCode}
- Database Guide Match: ${matchedGuide ? JSON.stringify({ code: matchedGuide.resinCode, shortName: matchedGuide.shortName, fullName: matchedGuide.fullName, usedFor: matchedGuide.usedFor, harmLevel: matchedGuide.harmLevel, recyclable: matchedGuide.recyclable, madeInto: matchedGuide.madeInto }) : 'None'}
- Live India Scrap Price Reference: ${scrapSummary}
${langNote}
Return a single valid JSON object with keys: overview, healthSafety, recyclingSteps (array of 3-5 short steps), scrapValueIndia, alternatives (array of 3 practical swaps), disposalTips, localNote.`;

  const detailSchema = {
    type: 'object' as const,
    properties: {
      overview: { type: 'string' as const },
      healthSafety: { type: 'string' as const },
      recyclingSteps: { type: 'array' as const, items: { type: 'string' as const } },
      scrapValueIndia: { type: 'string' as const },
      alternatives: { type: 'array' as const, items: { type: 'string' as const } },
      disposalTips: { type: 'string' as const },
      localNote: { type: 'string' as const },
    },
    required: [
      'overview',
      'healthSafety',
      'recyclingSteps',
      'scrapValueIndia',
      'alternatives',
      'disposalTips',
      'localNote',
    ],
  };

  const hasImage = Boolean(options.imageBase64 && options.imageMimeType);
  const cleanMime = options.imageMimeType === 'image/jpg' ? 'image/jpeg' : options.imageMimeType || 'image/jpeg';
  const cleanBase64 = options.imageBase64 ? options.imageBase64.replace(/\s+/g, '') : '';

  const userInput:
    | string
    | Array<{ type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }> = hasImage
    ? [
        { type: 'image', mime_type: cleanMime, data: cleanBase64 },
        { type: 'text', text: promptText },
      ]
    : promptText;

  const modelsToTry: Array<{ model: string; useSchema: boolean }> = [
    { model: 'gemini-3.5-flash-lite', useSchema: false },
    { model: 'gemini-helium', useSchema: true },
  ];

  for (const attempt of modelsToTry) {
    try {
      const interaction = await ai.interactions.create({
        model: attempt.model,
        input: userInput,
        system_instruction:
          'You are Punarchakra’s senior materials & recycling guide in India. Cross-check the scanned item and resin facts accurately (be careful not to confuse PET #1, HDPE #2, PVC #3, LDPE #4, PP #5, PS #6, and multi-layer Other #7). Never invent fake recycling guarantees.',
        ...(attempt.useSchema
          ? {
              response_format: {
                type: 'text' as const,
                mime_type: 'application/json' as const,
                schema: detailSchema,
              },
            }
          : {}),
        store: false,
      });

      const raw = interaction.output_text?.trim() || '';
      if (!raw) continue;
      const parsed = parseLooseJson<Partial<DeepPlasticInfo>>(raw);
      return {
        overview: String(parsed.overview || fallback.overview).trim(),
        healthSafety: String(parsed.healthSafety || fallback.healthSafety).trim(),
        recyclingSteps:
          Array.isArray(parsed.recyclingSteps) && parsed.recyclingSteps.length > 0
            ? parsed.recyclingSteps.map((s) => String(s).trim()).filter(Boolean)
            : fallback.recyclingSteps,
        scrapValueIndia: String(parsed.scrapValueIndia || fallback.scrapValueIndia).trim(),
        alternatives:
          Array.isArray(parsed.alternatives) && parsed.alternatives.length > 0
            ? parsed.alternatives.map((s) => String(s).trim()).filter(Boolean)
            : fallback.alternatives,
        disposalTips: String(parsed.disposalTips || fallback.disposalTips).trim(),
        localNote: String(parsed.localNote || fallback.localNote).trim(),
        modelUsed: attempt.model,
      };
    } catch (err) {
      console.error(`getDeepPlasticInfo attempt (${attempt.model}) failed:`, err);
    }
  }

  return fallback;
}

export interface WebPriceSyncResult {
  updatedCount: number;
  skippedOverrides: number;
  sources: Array<{ title: string; url: string }>;
  syncedAt: string;
  modelUsed: string;
  message: string;
}

/**
 * Daily web-grounded Indian scrap plastic price updater.
 * Connects to live public websites (IndiaMART, RecycleInMe, PlasticNews, CPCB, etc.)
 * via Gemini `google_search` grounding using strictly server-side `process.env.GEMINI_API_KEY`.
 */
export async function refreshScrapPricesFromWeb(): Promise<WebPriceSyncResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is missing on the server. Add your Gemini API key in Environment Variables / Secrets to enable live daily web price updates.'
    );
  }

  const existingPrices = await db.select().from(plasticPrices);
  if (existingPrices.length === 0) {
    return {
      updatedCount: 0,
      skippedOverrides: 0,
      sources: [],
      syncedAt: new Date().toISOString(),
      modelUsed: 'gemini-helium',
      message: 'No plastic price grades found to update.',
    };
  }

  const gradeList = existingPrices
    .filter((p) => !p.isOverride)
    .map((p) => `- ID ${p.id}: ${p.resinCode} | ${p.grade} | Region: ${p.city} | Current: ₹${p.pricePerKgMin}–₹${p.pricePerKgMax}/kg`)
    .join('\n');

  if (!gradeList) {
    return {
      updatedCount: 0,
      skippedOverrides: existingPrices.length,
      sources: [],
      syncedAt: new Date().toISOString(),
      modelUsed: 'gemini-helium',
      message: 'All price rows have manual admin overrides enabled.',
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const prompt = `Search live Indian recycling/scrap websites (such as IndiaMART, RecycleInMe, PlasticNews, TradeIndia, or regional scrap price reports) for current approximate recycled plastic scrap prices in India as of ${today}.
Estimate realistic current INR per kg ranges (min and max integers) for each grade below:
${gradeList}

Return ONLY a valid JSON object matching this shape:
{
  "updates": [
    {
      "id": <number>,
      "pricePerKgMin": <integer>,
      "pricePerKgMax": <integer>,
      "sourceName": "<short website/source name>",
      "sourceUrl": "<https://...>"
    }
  ],
  "summaryNote": "<1 short sentence summarizing market direction>"
}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'You are Punarchakra’s Indian recycled plastic market analyst. Use Google Search to check current real scrap plastic rates in INR/kg across Indian trade websites. Keep prices realistic (between ₹5 and ₹120/kg) and never invent fake URLs.',
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const raw = interaction.output_text?.trim() || '';
  if (!raw) {
    throw new Error('AI web search returned an empty response. Please try again.');
  }

  const parsed = parseLooseJson<{
    updates?: Array<{
      id?: number;
      pricePerKgMin?: number;
      pricePerKgMax?: number;
      sourceName?: string;
      sourceUrl?: string;
    }>;
    summaryNote?: string;
  }>(raw);

  const monthLabel = new Date().toLocaleDateString('en-IN', { month: 'short' });
  const sourcesMap = new Map<string, string>();
  let updatedCount = 0;

  for (const u of parsed.updates || []) {
    const id = Number(u.id);
    const min = Math.round(Number(u.pricePerKgMin));
    const max = Math.round(Number(u.pricePerKgMax));
    if (!Number.isInteger(id) || min < 4 || max < min || max > 200) continue;

    const current = existingPrices.find((p) => p.id === id && !p.isOverride);
    if (!current) continue;

    const mid = Math.round((min + max) / 2);
    const existingTrend = Array.isArray(current.trendJson) ? [...current.trendJson] : [];
    const lastEntry = existingTrend[existingTrend.length - 1];
    if (lastEntry && lastEntry.month === monthLabel) {
      existingTrend[existingTrend.length - 1] = { month: monthLabel, price: mid };
    } else {
      existingTrend.push({ month: monthLabel, price: mid });
      while (existingTrend.length > 6) existingTrend.shift();
    }

    const srcName = String(u.sourceName || 'Web Market Reference (AI Search)').trim().slice(0, 80);
    const srcUrl = /^https?:\/\//i.test(String(u.sourceUrl || '')) ? String(u.sourceUrl).trim() : '';
    if (srcUrl) sourcesMap.set(srcUrl, srcName);

    await db
      .update(plasticPrices)
      .set({
        pricePerKgMin: min,
        pricePerKgMax: max,
        sourceName: srcName,
        sourceUrl: srcUrl,
        trendJson: existingTrend,
        updatedAt: new Date(),
      })
      .where(eq(plasticPrices.id, id));
    updatedCount += 1;
  }

  const syncedAt = new Date().toISOString();
  const sources = Array.from(sourcesMap.entries()).map(([url, title]) => ({ title, url }));

  await db
    .insert(siteSettings)
    .values({
      settingKey: 'price_sync_meta',
      valueJson: {
        lastSyncedAt: syncedAt,
        updatedCount,
        sources,
        summaryNote: String(parsed.summaryNote || '').trim(),
      },
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: siteSettings.settingKey,
      set: {
        valueJson: {
          lastSyncedAt: syncedAt,
          updatedCount,
          sources,
          summaryNote: String(parsed.summaryNote || '').trim(),
        },
        updatedAt: new Date(),
      },
    });

  return {
    updatedCount,
    skippedOverrides: existingPrices.filter((p) => p.isOverride).length,
    sources,
    syncedAt,
    modelUsed: 'gemini-helium (Google Search)',
    message:
      parsed.summaryNote?.trim() ||
      `Updated ${updatedCount} recycled plastic price grade(s) from live web sources.`,
  };
}
