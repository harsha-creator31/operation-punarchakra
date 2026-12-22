import { normalizeImageUrl, openPgPoolIfConfigured, sendJson } from './_utils.js';

const DEFAULT_CONTACT_PHONE = '+91 76010 18477';
const DEFAULT_WHATSAPP_GROUP_URL = 'https://chat.whatsapp.com/BRuLtfVpKUuFEugI2rwdz0?s=qt&p=a&iam=2';

const STANDALONE_PLASTICS = [
  {
    id: 1,
    resinCode: 1,
    shortName: 'PET',
    fullName: 'Polyethylene Terephthalate',
    fullNameTe: 'పాలీఇథిలీన్ టెరెఫ్తాలేట్ (PET)',
    imageUrl: '/images/plastic_pet_bottles_1797912021497.jpg',
    usedFor: 'Water bottles, cold drink bottles, clear food jars, cooking oil bottles.',
    usedForTe: 'నీటి సీసాలు, శీతల పానీయ సీసాలు, వంట నూనె సీసాలు మరియు స్పష్టమైన ఫుడ్ జార్లు.',
    harmLevel: 'Low',
    harmNote: 'Safe for one-time use. Reusing in heat or sunlight can slowly release trace chemicals.',
    harmNoteTe: 'ఒక్కసారి వాడటానికి సురక్షితం. ఎండలో లేదా వేడిలో మళ్లీ మళ్లీ వాడటం మంచిది కాదు.',
    recyclable: 'Yes',
    howToRecycle: 'Empty, rinse lightly, crush flat, and hand over clean bottles to your kabadiwala or dry waste bin.',
    howToRecycleTe: 'ఖాళీ చేసి, కడిగి, నొక్కి, పొడి చెత్తలో లేదా మా సేకరణ కేంద్రంలో ఇవ్వండి.',
    madeInto: 'Polyester yarn, T-shirts, backpacks, carpets, strapping tape, and rPET bottles.',
    madeIntoTe: 'పాలిస్టర్ దారం, టీ-షర్టులు, బ్యాక్‌ప్యాక్‌లు, కార్పెట్‌లు మరియు కొత్త rPET సీసాలు.',
    processStepsJson: ['Collect', 'Sort by color', 'Wash', 'Shred into flakes', 'Melt', 'Extrude pellets', 'Spin fiber'],
  },
  {
    id: 2,
    resinCode: 2,
    shortName: 'HDPE',
    fullName: 'High-Density Polyethylene',
    fullNameTe: 'హై-డెన్సిటీ పాలీఇథిలీన్ (HDPE)',
    imageUrl: '/images/plastic_hdpe_containers_1797912021662.jpg',
    usedFor: 'Milk jugs, shampoo bottles, detergent cans, water tanks, sturdy grocery bags.',
    usedForTe: 'పాల డబ్బాలు, షాంపూ సీసాలు, డిటర్జెంట్ క్యాన్‌లు, పైపులు.',
    harmLevel: 'Low',
    harmNote: 'One of the safest plastics. Very low chemical leaching and strong durability.',
    harmNoteTe: 'అత్యంత సురక్షితమైన ప్లాస్టిక్‌లలో ఒకటి. రసాయన లీకేజీ చాలా తక్కువ.',
    recyclable: 'Yes',
    howToRecycle: 'Rinse soap or milk residue completely, dry it, and send to your dry waste center.',
    howToRecycleTe: 'పూర్తిగా కడిగి ఆరబెట్టి కబాడీవాలా లేదా పొడి చెత్త సేకరణకు ఇవ్వండి.',
    madeInto: 'Buckets, outdoor benches, drainage pipes, crates, and recycling bins.',
    madeIntoTe: 'బకెట్లు, బెంచీలు, డ్రైనేజీ పైపులు, క్రేట్లు మరియు రీసైక్లింగ్ డబ్బాలు.',
    processStepsJson: ['Collect', 'Sort', 'Hot wash', 'Shred', 'Melt & filter', 'Form pellets', 'Mold pipes'],
  },
  {
    id: 3,
    resinCode: 3,
    shortName: 'PVC',
    fullName: 'Polyvinyl Chloride',
    fullNameTe: 'పాలీవినైల్ క్లోరైడ్ (PVC)',
    imageUrl: '/images/plastic_pvc_pipes_1797912019782.jpg',
    usedFor: 'Plumbing pipes, wire cables, window frames, blister packs, raincoats.',
    usedForTe: 'ప్లంబింగ్ పైపులు, ఎలక్ట్రికల్ కేబుల్స్, కిటికీ ఫ్రేములు, రైన్ కోట్లు.',
    harmLevel: 'Very High',
    harmNote: 'Releases toxic dioxins when burned. Never burn PVC.',
    harmNoteTe: 'కాల్చినప్పుడు విషపూరిత వాయువులు విడుదలవుతాయి. దీన్ని ఎప్పుడూ కాల్చకూడదు.',
    recyclable: 'Rarely',
    howToRecycle: 'Keep separate from household plastic; send pipes to industrial recyclers only.',
    howToRecycleTe: 'సాధారణ ప్లాస్టిక్‌తో కలపకండి. ప్రత్యేక పారిశ్రామిక రీసైక్లర్లకు మాత్రమే ఇవ్వండి.',
    madeInto: 'Floor tiles, road cones, garden hoses, and cable sheathing.',
    madeIntoTe: 'ఫ్లోర్ టైల్స్, రోడ్డు కోన్లు, గార్డెన్ పైపులు.',
    processStepsJson: ['Isolate', 'Remove metal', 'Grind', 'Stabilize', 'Melt', 'Compound pellets', 'Pipe'],
  },
  {
    id: 4,
    resinCode: 4,
    shortName: 'LDPE',
    fullName: 'Low-Density Polyethylene',
    fullNameTe: 'లో-డెన్సిటీ పాలీఇథిలీన్ (LDPE)',
    imageUrl: '/images/plastic_ldpe_film_1797912021586.jpg',
    usedFor: 'Squeeze bottles, bread bags, bubble wrap, shrink film, milk pouches.',
    usedForTe: 'పాల ప్యాకెట్లు, బ్రెడ్ కవర్లు, బబుల్ ర్యాప్, ష్రింక్ ఫిల్మ్.',
    harmLevel: 'Moderate',
    harmNote: 'Thin films easily blow into drains and clog waterways.',
    harmNoteTe: 'పల్చని కవర్లు సులభంగా డ్రైనేజీలు మరియు నదులను అడ్డుకుంటాయి.',
    recyclable: 'Limited',
    howToRecycle: 'Keep milk pouches clean, dry, and bundled together.',
    howToRecycleTe: 'పాల ప్యాకెట్లను కడిగి ఆరబెట్టి ఒకచోట కట్టి ఇవ్వండి.',
    madeInto: 'Garbage liners, floor mats, courier mailers, and compost bins.',
    madeIntoTe: 'చెత్త సంచులు, ఫ్లోర్ మ్యాట్లు, కొరియర్ కవర్లు, కంపోస్ట్ డబ్బాలు.',
    processStepsJson: ['Collect film', 'Dry & sort', 'Wash', 'Agglomerate', 'Melt', 'Pelletize', 'Extrude film'],
  },
  {
    id: 5,
    resinCode: 5,
    shortName: 'PP',
    fullName: 'Polypropylene',
    fullNameTe: 'పాలీప్రొపిలీన్ (PP)',
    imageUrl: '/images/plastic_pp_caps_tubs_1797912021491.jpg',
    usedFor: 'Bottle caps, curd tubs, hot food containers, medicine bottles, woven sacks.',
    usedForTe: 'సీసా మూతలు, పెరుగు డబ్బాలు, వేడి ఆహార బాక్సులు, మందుల సీసాలు.',
    harmLevel: 'Low',
    harmNote: 'Heat-resistant and food-safe. Widely accepted for recycling across India.',
    harmNoteTe: 'వేడిని తట్టుకునే సురక్షితమైన ప్లాస్టిక్. భారతదేశంలో విస్తృతంగా రీసైకిల్ అవుతుంది.',
    recyclable: 'Yes',
    howToRecycle: 'Wash food oil clean and keep bottle caps in a dry bag.',
    howToRecycleTe: 'నూనె లేకుండా కడిగి, సీసా మూతలను ప్రత్యేక పొడి సంచిలో సేకరించండి.',
    madeInto: 'Car battery cases, brooms, flower pots, pallets, and storage bins.',
    madeIntoTe: 'బ్యాటరీ కేసులు, చీపుర్లు, పూల కుండీలు, స్టోరేజీ డబ్బాలు.',
    processStepsJson: ['Collect', 'Separate caps', 'Wash oil', 'Shred', 'Melt', 'Pellets', 'Injection mold'],
  },
  {
    id: 6,
    resinCode: 6,
    shortName: 'PS',
    fullName: 'Polystyrene',
    fullNameTe: 'పాలీస్టైరీన్ / థర్మాకోల్ (PS)',
    imageUrl: '/images/plastic_ps_foam_1797912023070.jpg',
    usedFor: 'Thermocol packaging, disposable foam cups, takeaway trays.',
    usedForTe: 'థర్మాకోల్ ప్యాకేజింగ్, డిస్పోజబుల్ ఫోమ్ కప్పులు, ప్లేట్లు.',
    harmLevel: 'High',
    harmNote: 'Breaks into windblown microplastics and is almost never recycled.',
    harmNoteTe: 'చిన్న మైక్రోప్లాస్టిక్ ముక్కలుగా విడిపోతుంది.',
    recyclable: 'Rarely',
    howToRecycle: 'Avoid single-use foam; check specialty EPS densifiers for packaging blocks.',
    howToRecycleTe: 'వీలైనంతవరకు దీని వాడకాన్ని పూర్తిగా తగ్గించండి.',
    madeInto: 'Picture frames and insulation boards (rarely, via compaction).',
    madeIntoTe: 'ఫోటో ఫ్రేమ్‌లు, ఇన్సులేషన్ బోర్డులు.',
    processStepsJson: ['Keep dry', 'Remove tape', 'Densify', 'Transport', 'Shred', 'Extrude', 'Mold trims'],
  },
  {
    id: 7,
    resinCode: 7,
    shortName: 'Other',
    fullName: 'Multi-layer & Mixed Plastics',
    fullNameTe: 'ఇతర & మల్టీ-లేయర్ ప్లాస్టిక్‌లు (Other)',
    imageUrl: '/images/problem_river_plastic_1797908897481.jpg',
    usedFor: 'Chips packets, biscuit wrappers, laminated pouches, nylon, polycarbonate.',
    usedForTe: 'చిప్స్ ప్యాకెట్లు, బిస్కెట్ కవర్లు, లామినేటెడ్ పౌచ్‌లు, నైలాన్.',
    harmLevel: 'High',
    harmNote: 'Multi-layer plastic (MLP) is extremely hard to separate and major river litter.',
    harmNoteTe: 'అల్యూమినియం మరియు పలు పొరలతో కూడి ఉండటంతో రీసైకిల్ చేయడం చాలా కష్టం.',
    recyclable: 'Rarely',
    howToRecycle: 'Keep clean and dry for cement kiln co-processing or plastic-bitumen roads.',
    howToRecycleTe: 'పొడిగా ఉంచి సిమెంట్ కిల్న్ కో-ప్రాసెసింగ్ లేదా రోడ్డు నిర్మాణానికి పంపాలి.',
    madeInto: 'Plastic-bitumen roads, compressed roofing sheets, benches.',
    madeIntoTe: 'ప్లాస్టిక్ రోడ్లు, రూఫింగ్ షీట్లు, బెంచీలు.',
    processStepsJson: ['Collect dry MLP', 'Strip crumbs', 'Bale cleanly', 'Shred', 'Co-process', 'Bitumen mix', 'Road'],
  },
];

const STANDALONE_STATS = [
  {
    id: 1,
    metricKey: 'punarchakra_collected_kg',
    label: 'Plastic collected by Punarchakra',
    labelTe: 'పునర్చక్ర సేకరించిన ప్లాస్టిక్',
    valueNumeric: '0',
    unit: 'kg',
    displayValue: '0 kg',
    scope: 'punarchakra',
    sourceName: 'Punarchakra Weighing Ledger',
    sourceUrl: '#projects',
    dataYear: '2026',
  },
  {
    id: 2,
    metricKey: 'punarchakra_projects',
    label: 'Projects completed & active',
    labelTe: 'పూర్తయిన & జరుగుతున్న ప్రాజెక్టులు',
    valueNumeric: '0',
    unit: 'projects',
    displayValue: '0',
    scope: 'punarchakra',
    sourceName: 'Punarchakra Field Registry',
    sourceUrl: '#projects',
    dataYear: '2026',
  },
  {
    id: 3,
    metricKey: 'punarchakra_volunteers',
    label: 'Active volunteers',
    labelTe: 'వాలంటీర్లు',
    valueNumeric: '0',
    unit: 'people',
    displayValue: '0',
    scope: 'punarchakra',
    sourceName: 'Punarchakra Team Forms',
    sourceUrl: '#join',
    dataYear: '2026',
  },
  {
    id: 4,
    metricKey: 'india_annual_plastic_mt',
    label: 'India annual plastic waste',
    labelTe: 'భారతదేశ వార్షిక ప్లాస్టిక్ వ్యర్థాలు',
    valueNumeric: '4.13',
    unit: 'million tonnes',
    displayValue: '4.13M t',
    scope: 'india',
    sourceName: 'CPCB India Annual Report',
    sourceUrl: 'https://cpcb.nic.in/',
    dataYear: '2023–24',
  },
  {
    id: 5,
    metricKey: 'india_recycling_share',
    label: 'India estimated recycling rate',
    labelTe: 'భారతదేశ రీసైక్లింగ్ శాతం',
    valueNumeric: '30',
    unit: '%',
    displayValue: '~30%',
    scope: 'india',
    sourceName: 'CPCB / OECD Plastics Outlook',
    sourceUrl: 'https://www.oecd.org/en/topics/plastics.html',
    dataYear: '2024',
  },
  {
    id: 6,
    metricKey: 'global_annual_production_mt',
    label: 'Global plastic produced yearly',
    labelTe: 'ప్రపంచ వార్షిక ప్లాస్టిక్ ఉత్పత్తి',
    valueNumeric: '460',
    unit: 'million tonnes',
    displayValue: '460M t',
    scope: 'global',
    sourceName: 'OECD / Our World in Data',
    sourceUrl: 'https://ourworldindata.org/plastic-pollution',
    dataYear: '2024',
  },
];

const STANDALONE_PRICES = [
  {
    id: 1,
    resinCode: 'PET',
    grade: 'Clear PET Bottles (Washed / Pressed)',
    pricePerKgMin: 18,
    pricePerKgMax: 28,
    city: 'Hyderabad / South India Avg',
    sourceName: 'Punarchakra Reference Guide',
    sourceUrl: '',
    isOverride: false,
    trendJson: [
      { month: 'Jul', price: 17 },
      { month: 'Aug', price: 18 },
      { month: 'Sep', price: 19 },
      { month: 'Oct', price: 20 },
      { month: 'Nov', price: 21 },
      { month: 'Dec', price: 22 },
    ],
  },
  {
    id: 2,
    resinCode: 'HDPE',
    grade: 'HDPE Natural / Blow Mold',
    pricePerKgMin: 42,
    pricePerKgMax: 54,
    city: 'Vijayawada / South India Avg',
    sourceName: 'Punarchakra Reference Guide',
    sourceUrl: '',
    isOverride: false,
    trendJson: [
      { month: 'Jul', price: 44 },
      { month: 'Aug', price: 45 },
      { month: 'Sep', price: 47 },
      { month: 'Oct', price: 49 },
      { month: 'Nov', price: 48 },
      { month: 'Dec', price: 48 },
    ],
  },
  {
    id: 3,
    resinCode: 'LDPE',
    grade: 'Clean Milk Pouch / LDPE Film',
    pricePerKgMin: 18,
    pricePerKgMax: 26,
    city: 'Hyderabad / National Avg',
    sourceName: 'Punarchakra Reference Guide',
    sourceUrl: '',
    isOverride: false,
    trendJson: [
      { month: 'Jul', price: 19 },
      { month: 'Aug', price: 20 },
      { month: 'Sep', price: 21 },
      { month: 'Oct', price: 22 },
      { month: 'Nov', price: 22 },
      { month: 'Dec', price: 22 },
    ],
  },
  {
    id: 4,
    resinCode: 'PP',
    grade: 'PP Rigid / Bottle Caps & Tubs',
    pricePerKgMin: 32,
    pricePerKgMax: 42,
    city: 'Visakhapatnam / National Avg',
    sourceName: 'Punarchakra Reference Guide',
    sourceUrl: '',
    isOverride: false,
    trendJson: [
      { month: 'Jul', price: 34 },
      { month: 'Aug', price: 35 },
      { month: 'Sep', price: 36 },
      { month: 'Oct', price: 37 },
      { month: 'Nov', price: 38 },
      { month: 'Dec', price: 37 },
    ],
  },
];

function buildStandalone(lang) {
  return {
    settings: {
      general: {
        orgName: 'Punarchakra',
        contactEmail: 'hello@punarchakra.org',
        contactPhone: DEFAULT_CONTACT_PHONE,
        adminWhatsappNumber: DEFAULT_CONTACT_PHONE,
        fundContactPhone: DEFAULT_CONTACT_PHONE,
        whatsappGroupUrl: DEFAULT_WHATSAPP_GROUP_URL,
        address: 'Banjara Hills, Hyderabad, Telangana 500034, India',
      },
      hero: {
        headlineEn: 'Give plastic a second life',
        headlineTe: 'ప్లాస్టిక్‌కు రెండో జీవితం ఇద్దాం',
        subtitleEn:
          'Punarchakra connects neighborhoods, volunteers, and recyclers so everyday plastic goes round again — never into rivers or dump yards.',
        subtitleTe:
          'ప్లాస్టిక్ నదులలోకి, భూమిలోకి కాకుండా మళ్లీ ఉపయోగకరమైన చక్రంలోకి చేరేలా పౌరులను, వాలంటీర్లను మరియు రీసైక్లర్లను కలుపుతాము.',
      },
    },
    statistics: STANDALONE_STATS,
    liveTeamAdditions: { teamCount: 0, memberSum: 0 },
    plastics: STANDALONE_PLASTICS,
    projects: [],
    gallery: [],
    aboutPreview:
      lang === 'te'
        ? {
            title: 'పునర్చక్ర గురించి',
            excerpt:
              'పునర్చక్ర అంటే మళ్లీ (పునర్) మరియు చక్రం (చక్ర). ప్లాస్టిక్ భూమిలోకి, నదులలోకి కాకుండా మళ్లీ ఉపయోగకరమైన చక్రంలోకి చేరేలా పనిచేసే సామాజిక సేవా వేదిక.',
          }
        : {
            title: 'About Punarchakra',
            excerpt:
              'Punarchakra means again (Punar) and cycle (Chakra). We are a citizen-led social service platform working to keep everyday plastic in a useful loop instead of rivers and dump yards.',
          },
    prices: STANDALONE_PRICES,
    _standalone: true,
    _geminiConfigured: Boolean((process.env.GEMINI_API_KEY || '').trim()),
  };
}

export default async function handler(req, res) {
  const reqUrl = new URL(req.url || '/api/bootstrap', 'https://punarchakra.local');
  const lang = reqUrl.searchParams.get('lang') === 'te' ? 'te' : 'en';

  const pool = await openPgPoolIfConfigured().catch(() => null);
  if (pool) {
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

      const settingsMap = {};
      for (const r of settingsRes.rows) {
        if (r.setting_key === 'admin_auth' || r.setting_key === 'admin_fellows') continue;
        settingsMap[r.setting_key] = r.value_json;
      }

      const tcMap = new Map();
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
        plastics: plasticsRes.rows.map((p) => ({
          id: p.id,
          resinCode: p.resin_code,
          shortName: p.short_name,
          fullName: p.full_name,
          fullNameTe: p.full_name_te,
          imageUrl: normalizeImageUrl(p.image_url),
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
        })),
        projects: projectsRes.rows.map((p) => ({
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
          coverImage: normalizeImageUrl(p.cover_image),
          whatsappLink: p.whatsapp_link,
          plasticTypes: p.plastic_types || [],
          teamCount: tcMap.get(Number(p.id))?.count ?? 0,
          volunteerCount: tcMap.get(Number(p.id))?.members ?? 0,
        })),
        gallery: photosRes.rows.map((g) => ({
          id: g.id,
          projectId: g.project_id,
          teamId: g.team_id,
          imageData: normalizeImageUrl(g.image_data),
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
        })),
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
        _source: 'postgres',
      });
      return;
    } catch (err) {
      console.error('Vercel /api/bootstrap DB query failed:', err?.message || err);
    } finally {
      await pool.end().catch(() => undefined);
    }
  }

  sendJson(res, 200, buildStandalone(lang));
}
