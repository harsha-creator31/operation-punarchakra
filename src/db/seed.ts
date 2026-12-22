import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aboutPages,
  aboutRevisions,
  funds,
  knowledgeSources,
  plasticPrices,
  plasticTypes,
  projects,
  siteSettings,
  statistics,
} from './schema.ts';
import { IMAGES, RESIN_IMAGES_BY_CODE } from '../lib/images.ts';
import { DEFAULT_WHATSAPP_GROUP_URL } from '../lib/utils.ts';

export async function ensurePlasticResinImages() {
  try {
    const entries = Object.entries(RESIN_IMAGES_BY_CODE);
    for (const [codeStr, imageUrl] of entries) {
      const code = Number(codeStr);
      await db
        .update(plasticTypes)
        .set({ imageUrl })
        .where(eq(plasticTypes.resinCode, code));
    }
  } catch (err) {
    console.error('Failed to sync plastic resin images:', err);
  }
}

export async function ensureStarterProjectsIfEmpty() {
  try {
    const [marker] = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.settingKey, 'starter_projects_seeded'))
      .limit(1);
    if (marker) return;

    const existing = await db.select({ id: projects.id }).from(projects).limit(1);
    if (existing.length > 0) {
      await db
        .insert(siteSettings)
        .values({ settingKey: 'starter_projects_seeded', valueJson: { done: true } })
        .onConflictDoNothing();
      return;
    }

    await db
      .insert(projects)
      .values([
        {
          slug: 'musi-riverbank-cleanup-drive',
          title: 'Musi Riverbank Cleanup Drive',
          titleTe: 'మూసీ నదీతీర శుభ్రత కార్యక్రమం',
          summary: 'Weekend community cleanup clearing PET bottles, thin plastic bags, and dry packaging along the riverbank.',
          summaryTe: 'నదీతీరం వెంట PET సీసాలు మరియు ప్లాస్టిక్ వ్యర్థాలను సేకరించే వారాంతపు డ్రైవ్.',
          description:
            'Join fellow volunteers along the Musi riverbank to collect, sort, and weigh dry recyclable plastic. Bring closed shoes and a reusable water bottle — gloves and woven sacks are provided on site. All recovered plastic is sorted into clean streams and sent directly to local recyclers.',
          descriptionTe:
            'మూసీ నదీతీరం వెంట ప్లాస్టిక్ వ్యర్థాలను సేకరించి, వేరు చేసి, తూకం వేసే కార్యక్రమంలో చేరండి. చేతి తొడుగులు మరియు సంచులు అక్కడ అందజేస్తాము.',
          location: 'Hyderabad, Telangana',
          eventDate: '2026-12-28',
          status: 'ongoing',
          plasticTypes: ['PET', 'LDPE', 'PP'],
          goalKg: 1000,
          collectedKg: 0,
          coverImage: IMAGES.hero,
          whatsappLink: DEFAULT_WHATSAPP_GROUP_URL,
          teamLimit: 25,
        },
        {
          slug: 'coastal-dry-plastic-sorting-drive',
          title: 'Coastal Dry Plastic Sorting Drive',
          titleTe: 'తీరప్రాంత పొడి ప్లాస్టిక్ వేరు డ్రైవ్',
          summary: 'Beachside volunteer drive sorting recovered bottles, caps, and film before sending them to authorized recyclers.',
          summaryTe: 'బీచ్ వద్ద సేకరించిన సీసాలు మరియు ప్లాస్టిక్ కవర్లను వేరు చేసే వాలంటీర్ కార్యక్రమం.',
          description:
            'Open to all age groups (volunteers under 18 participate with parent/guardian consent). Teams walk mapped shoreline stretches, keep wet and dry waste separate, and log photos directly into the project gallery.',
          descriptionTe:
            'అన్ని వయసుల వారికి అవకాశం ఉంది. సముద్ర తీరంలో ప్లాస్టిక్ వ్యర్థాలను వేరు చేసి రీసైక్లర్లకు పంపిస్తాము.',
          location: 'Visakhapatnam, Andhra Pradesh',
          eventDate: '2027-01-05',
          status: 'upcoming',
          plasticTypes: ['PET', 'HDPE', 'LDPE'],
          goalKg: 800,
          collectedKg: 0,
          coverImage: IMAGES.beachDrive,
          whatsappLink: DEFAULT_WHATSAPP_GROUP_URL,
          teamLimit: 20,
        },
        {
          slug: 'neighbourhood-collection-baling-hub',
          title: 'Neighbourhood Collection & Baling Hub',
          titleTe: 'స్థానిక ప్లాస్టిక్ సేకరణ & బేలింగ్ కేంద్రం',
          summary: 'Door-to-door dry plastic drop-off and sorting hub turning clean household PET and HDPE into recycled bales.',
          summaryTe: 'ఇళ్ల నుండి శుభ్రమైన PET మరియు HDPE ప్లాస్టిక్‌ను సేకరించి రీసైక్లింగ్ చేసే కేంద్రం.',
          description:
            'Residents, colleges, and shopkeepers drop rinsed dry plastic at our neighbourhood collection point every weekend. Volunteer teams weigh each batch, tag resin types, and record progress transparently on Punarchakra.',
          descriptionTe:
            'నివాసితులు మరియు విద్యార్థులు శుభ్రమైన పొడి ప్లాస్టిక్‌ను మా కేంద్రంలో అందించవచ్చు. బృందాలు ప్రతి బ్యాచ్‌ను తూకం వేసి నమోదు చేస్తాయి.',
          location: 'Warangal, Telangana',
          eventDate: '2026-12-30',
          status: 'ongoing',
          plasticTypes: ['PET', 'HDPE', 'PP'],
          goalKg: 500,
          collectedKg: 0,
          coverImage: IMAGES.sortedBales,
          whatsappLink: DEFAULT_WHATSAPP_GROUP_URL,
          teamLimit: 15,
        },
      ])
      .onConflictDoNothing();

    await db
      .insert(siteSettings)
      .values({ settingKey: 'starter_projects_seeded', valueJson: { done: true } })
      .onConflictDoNothing();
    console.log('Seeded 3 starter Punarchakra projects.');
  } catch (err) {
    console.error('Failed to ensure starter projects:', err);
  }
}

let seededOnce = false;

export async function seedDatabaseIfEmpty() {
  if (seededOnce) return;
  try {
    const existingPlastics = await db.select({ id: plasticTypes.id }).from(plasticTypes).limit(1);
    if (existingPlastics.length > 0) {
      seededOnce = true;
      return;
    }

    console.log('Seeding Punarchakra database with initial verified data...');

    // 1. 7 Plastic Resin Codes
    await db.insert(plasticTypes).values([
      {
        resinCode: 1,
        shortName: 'PET',
        fullName: 'Polyethylene Terephthalate',
        fullNameTe: 'పాలీఇథిలీన్ టెరెఫ్తాలేట్ (PET)',
        imageUrl: IMAGES.resinPET,
        usedFor: 'Water bottles, cold drink bottles, clear food jars, cooking oil bottles.',
        usedForTe: 'నీటి సీసాలు, శీతల పానీయ సీసాలు, వంట నూనె సీసాలు మరియు స్పష్టమైన ఫుడ్ జార్లు.',
        harmLevel: 'Low',
        harmNote: 'Safe for one-time use. Reusing in heat or sunlight can slowly release antimony and trace chemicals.',
        harmNoteTe: 'ఒక్కసారి వాడటానికి సురక్షితం. ఎండలో లేదా వేడిలో మళ్లీ మళ్లీ వాడటం మంచిది కాదు.',
        recyclable: 'Yes',
        howToRecycle: 'Empty, rinse lightly, crush flat, remove the label if possible, and put the cap back on separately or into dry waste.',
        howToRecycleTe: 'ఖాళీ చేసి, కడిగి, నొక్కి, పొడి చెత్తలో లేదా మా సేకరణ కేంద్రంలో ఇవ్వండి.',
        madeInto: 'Polyester yarn, T-shirts, backpacks, carpets, strapping tape, and new food-grade bottles (rPET).',
        madeIntoTe: 'పాలిస్టర్ దారం, టీ-షర్టులు, బ్యాక్‌ప్యాక్‌లు, కార్పెట్‌లు మరియు కొత్త rPET సీసాలు.',
        processStepsJson: ['Collect', 'Sort by color', 'Wash & remove labels', 'Shred into flakes', 'Melt', 'Extrude pellets', 'Spin fiber / new bottles'],
      },
      {
        resinCode: 2,
        shortName: 'HDPE',
        fullName: 'High-Density Polyethylene',
        fullNameTe: 'హై-డెన్సిటీ పాలీఇథిలీన్ (HDPE)',
        imageUrl: IMAGES.resinHDPE,
        usedFor: 'Milk jugs, shampoo bottles, detergent cans, water tanks, sturdy grocery bags.',
        usedForTe: 'పాల డబ్బాలు, షాంపూ సీసాలు, డిటర్జెంట్ క్యాన్‌లు, పైపులు.',
        harmLevel: 'Low',
        harmNote: 'One of the safest plastics. Very low chemical leaching and strong durability.',
        harmNoteTe: 'అత్యంత సురక్షితమైన ప్లాస్టిక్‌లలో ఒకటి. రసాయన లీకేజీ చాలా తక్కువ.',
        recyclable: 'Yes',
        howToRecycle: 'Rinse soap or milk residue completely, dry it, and hand over to your local kabadiwala or dry waste center.',
        howToRecycleTe: 'పూర్తిగా కడిగి ఆరబెట్టి కబాడీవాలా లేదా పొడి చెత్త సేకరణకు ఇవ్వండి.',
        madeInto: 'Buckets, outdoor benches, drainage pipes, crates, recycling bins, and plastic lumber.',
        madeIntoTe: 'బకెట్లు, బెంచీలు, డ్రైనేజీ పైపులు, క్రేట్లు మరియు రీసైక్లింగ్ డబ్బాలు.',
        processStepsJson: ['Collect', 'Sort natural vs colored', 'Hot wash', 'Shred', 'Melt & filter', 'Form pellets', 'Mold crates & pipes'],
      },
      {
        resinCode: 3,
        shortName: 'PVC',
        fullName: 'Polyvinyl Chloride',
        fullNameTe: 'పాలీవినైల్ క్లోరైడ్ (PVC)',
        imageUrl: IMAGES.resinPVC,
        usedFor: 'Plumbing pipes, wire cables, window frames, blister packs, raincoats.',
        usedForTe: 'ప్లంబింగ్ పైపులు, ఎలక్ట్రికల్ కేబుల్స్, కిటికీ ఫ్రేములు, రైన్ కోట్లు.',
        harmLevel: 'Very High',
        harmNote: 'Releases toxic dioxins when burned and often contains phthalates or heavy metal stabilizers. Never burn PVC.',
        harmNoteTe: 'కాల్చినప్పుడు విషపూరిత వాయువులు విడుదలవుతాయి. దీన్ని ఎప్పుడూ కాల్చకూడదు.',
        recyclable: 'Rarely',
        howToRecycle: 'Do not mix with normal household dry plastic. Drop construction pipes with specialized industrial recyclers only.',
        howToRecycleTe: 'సాధారణ ప్లాస్టిక్‌తో కలపకండి. ప్రత్యేక పారిశ్రామిక రీసైక్లర్లకు మాత్రమే ఇవ్వండి.',
        madeInto: 'Floor tiles, road cones, garden hoses, and heavy cable sheathing (in dedicated plants).',
        madeIntoTe: 'ఫ్లోర్ టైల్స్, రోడ్డు కోన్లు, గార్డెన్ పైపులు.',
        processStepsJson: ['Isolate from stream', 'Remove metal fittings', 'Mechanical grind', 'Stabilize', 'Melt carefully', 'Compound pellets', 'Industrial pipe'],
      },
      {
        resinCode: 4,
        shortName: 'LDPE',
        fullName: 'Low-Density Polyethylene',
        fullNameTe: 'లో-డెన్సిటీ పాలీఇథిలీన్ (LDPE)',
        imageUrl: IMAGES.resinLDPE,
        usedFor: 'Squeeze bottles, bread bags, bubble wrap, shrink film, milk pouches.',
        usedForTe: 'పాల ప్యాకెట్లు, బ్రెడ్ కవర్లు, బబుల్ ర్యాప్, ష్రింక్ ఫిల్మ్.',
        harmLevel: 'Moderate',
        harmNote: 'Safe for short food contact, but thin films easily blow into drains, choke cattle, and clog waterways.',
        harmNoteTe: 'పల్చని కవర్లు సులభంగా డ్రైనేజీలు మరియు నదులను అడ్డుకుంటాయి.',
        recyclable: 'Limited',
        howToRecycle: 'Keep milk pouches clean, dry, and bundled together — never throw wet, food-stained film in the bin.',
        howToRecycleTe: 'పాల ప్యాకెట్లను కడిగి ఆరబెట్టి ఒకచోట కట్టి ఇవ్వండి.',
        madeInto: 'Garbage liners, floor mats, courier mailers, compost bins, and composite boards.',
        madeIntoTe: 'చెత్త సంచులు, ఫ్లోర్ మ్యాట్లు, కొరియర్ కవర్లు, కంపోస్ట్ డబ్బాలు.',
        processStepsJson: ['Collect clean film', 'Dry & sort', 'Wash silt away', 'Agglomerate', 'Melt & degas', 'Pelletize', 'Extrude film & liners'],
      },
      {
        resinCode: 5,
        shortName: 'PP',
        fullName: 'Polypropylene',
        fullNameTe: 'పాలీప్రొపిలీన్ (PP)',
        imageUrl: IMAGES.resinPP,
        usedFor: 'Bottle caps, curd tubs, hot food containers, medicine bottles, woven sacks.',
        usedForTe: 'సీసా మూతలు, పెరుగు డబ్బాలు, వేడి ఆహార బాక్సులు, మందుల సీసాలు.',
        harmLevel: 'Low',
        harmNote: 'Heat-resistant and food-safe. Widely accepted for reuse and recycling across India.',
        harmNoteTe: 'వేడిని తట్టుకునే సురక్షితమైన ప్లాస్టిక్. భారతదేశంలో విస్తృతంగా రీసైకిల్ అవుతుంది.',
        recyclable: 'Yes',
        howToRecycle: 'Scrape food oil clean, wash with warm water, and keep bottle caps in a dry bag so they do not get lost in sorting.',
        howToRecycleTe: 'నూనె లేకుండా కడిగి, సీసా మూతలను ప్రత్యేక పొడి సంచిలో సేకరించండి.',
        madeInto: 'Car battery cases, brooms, bicycle racks, flower pots, pallets, and storage bins.',
        madeIntoTe: 'బ్యాటరీ కేసులు, చీపుర్లు, పూల కుండీలు, స్టోరేజీ డబ్బాలు.',
        processStepsJson: ['Collect', 'Separate rigid & caps', 'Wash oil/food', 'Shred', 'Melt', 'Homogenize pellets', 'Injection mold'],
      },
      {
        resinCode: 6,
        shortName: 'PS',
        fullName: 'Polystyrene',
        fullNameTe: 'పాలీస్టైరీన్ / థర్మాకోల్ (PS)',
        imageUrl: IMAGES.resinPS,
        usedFor: 'Thermocol packaging, disposable foam cups, takeaway trays, CD cases.',
        usedForTe: 'థర్మాకోల్ ప్యాకేజింగ్, డిస్పోజబుల్ ఫోమ్ కప్పులు, ప్లేట్లు.',
        harmLevel: 'High',
        harmNote: 'Breaks into tiny windblown beads (microplastics). Can leach styrene into very hot liquids and is almost never recycled.',
        harmNoteTe: 'చిన్న మైక్రోప్లాస్టిక్ ముక్కలుగా విడిపోతుంది. వేడి ద్రవాలలో స్టైరీన్ కలిసే ప్రమాదం ఉంది.',
        recyclable: 'Rarely',
        howToRecycle: 'Best avoided completely. If you receive thermocol in electronics boxes, check with specialty EPS densifiers.',
        howToRecycleTe: 'వీలైనంతవరకు దీని వాడకాన్ని పూర్తిగా తగ్గించండి.',
        madeInto: 'Picture frames, decorative crown molding, insulation boards (rarely, via compaction).',
        madeIntoTe: 'ఫోటో ఫ్రేమ్‌లు, ఇన్సులేషన్ బోర్డులు.',
        processStepsJson: ['Keep dry & clean', 'Remove tape', 'Densify / compact', 'Transport to EPS hub', 'Shred', 'Thermal extrude', 'Mold trims'],
      },
      {
        resinCode: 7,
        shortName: 'Other',
        fullName: 'Multi-layer & Mixed Plastics',
        fullNameTe: 'ఇతర & మల్టీ-లేయర్ ప్లాస్టిక్‌లు (Other)',
        imageUrl: IMAGES.riverPlastic,
        usedFor: 'Chips packets, biscuit wrappers, laminated pouches, nylon, polycarbonate, bioplastics.',
        usedForTe: 'చిప్స్ ప్యాకెట్లు, బిస్కెట్ కవర్లు, లామినేటెడ్ పౌచ్‌లు, నైలాన్.',
        harmLevel: 'High',
        harmNote: 'Multi-layer plastic (MLP) fuses aluminum foil and different resins, making it extremely hard to separate and major river litter.',
        harmNoteTe: 'అల్యూమినియం మరియు పలు పొరలతో కూడి ఉండటంతో రీసైకిల్ చేయడం చాలా కష్టం.',
        recyclable: 'Rarely',
        howToRecycle: 'Keep clean and dry for co-processing in cement kilns, road construction, or eco-brick projects.',
        howToRecycleTe: 'పొడిగా ఉంచి సిమెంట్ కిల్న్ కో-ప్రాసెసింగ్ లేదా రోడ్డు నిర్మాణానికి పంపాలి.',
        madeInto: 'Plastic-bitumen roads, compressed roofing sheets, benches, or cement kiln fuel.',
        madeIntoTe: 'ప్లాస్టిక్ రోడ్లు, రూఫింగ్ షీట్లు, బెంచీలు.',
        processStepsJson: ['Collect dry MLP', 'Strip food crumbs', 'Bale cleanly', 'Shred', 'Co-process / heat-press', 'Mix with bitumen', 'Road / sheet'],
      },
    ]).onConflictDoNothing();

    // 2. Punarchakra starts from zero — projects, teams, photos, and donations are added live by admin & volunteers.

    // 3. Fund Categories (starting at ₹0 raised)
    await db.insert(funds).values([
      {
        slug: 'river-beach-cleanups',
        title: 'River & Beach Clean-ups',
        titleTe: 'నదీ & తీర శుద్ధి కార్యక్రమాలు',
        description: 'Covers woven collection sacks, cut-resistant gloves, weighing scales, drinking water, and direct transport to certified recyclers.',
        descriptionTe: 'గ్లౌజులు, సంచులు, తాగునీరు మరియు రీసైక్లింగ్ రవాణా ఖర్చుల కోసం.',
        category: 'Clean-ups',
        goalInr: 250000,
        raisedInr: 0,
        active: true,
      },
      {
        slug: 'community-sorting-bins',
        title: 'Community Sorting Bins',
        titleTe: 'పొడి చెత్త వర్గీకరణ డబ్బాలు',
        description: 'Color-coded three-stream dry plastic stations for public parks, bus stops, schools, and resident welfare associations.',
        descriptionTe: 'పార్కులు, పాఠశాలలు మరియు కాలనీలలో వర్గీకరణ డబ్బాల ఏర్పాటు కోసం.',
        category: 'Infrastructure',
        goalInr: 180000,
        raisedInr: 0,
        active: true,
      },
      {
        slug: 'school-awareness-camps',
        title: 'School Awareness Camps',
        titleTe: 'పాఠశాల అవగాహన శిబిరాలు',
        description: 'Telugu and English sorting posters, live resin-code kits, and practical recycling sessions for public school students.',
        descriptionTe: 'తెలుగు మరియు ఇంగ్లీష్‌లో అవగాహన పోస్టర్లు మరియు వర్క్‌షాప్ కిట్ల కోసం.',
        category: 'Education',
        goalInr: 120000,
        raisedInr: 0,
        active: true,
      },
      {
        slug: 'general-circular-fund',
        title: 'General Punarchakra Fund',
        titleTe: 'సాధారణ పునర్చక్ర నిధి',
        description: 'Flexible support for urgent local waste pick-ups, volunteer safety gear, and keeping our open education tools free.',
        descriptionTe: 'అత్యవసర శుద్ధి పనులు మరియు ఉచిత అవగాహన వేదిక నిర్వహణ కోసం.',
        category: 'General',
        goalInr: 300000,
        raisedInr: 0,
        active: true,
      },
    ]).onConflictDoNothing();

    // 4. Statistics (Punarchakra starts at 0 + real verified India + Global stats)
    await db.insert(statistics).values([
      {
        metricKey: 'punarchakra_collected_kg',
        label: 'Plastic recovered by us',
        labelTe: 'మేము సేకరించిన ప్లాస్టిక్',
        valueNumeric: '0',
        unit: 'kg',
        displayValue: '0 kg',
        scope: 'punarchakra',
        sourceName: 'Punarchakra Weighing Ledger',
        sourceUrl: '#projects',
        dataYear: '2026',
      },
      {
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
        metricKey: 'punarchakra_teams',
        label: 'Volunteer teams',
        labelTe: 'వాలంటీర్ బృందాలు',
        valueNumeric: '0',
        unit: 'teams',
        displayValue: '0',
        scope: 'punarchakra',
        sourceName: 'Punarchakra Team Forms',
        sourceUrl: '#join',
        dataYear: '2026',
      },
      {
        metricKey: 'punarchakra_cities',
        label: 'Cities & towns reached',
        labelTe: 'నగరాలు & పట్టణాలు',
        valueNumeric: '0',
        unit: 'cities',
        displayValue: '0',
        scope: 'punarchakra',
        sourceName: 'Punarchakra Field Registry',
        sourceUrl: '#projects',
        dataYear: '2026',
      },
      {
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
      {
        metricKey: 'global_recycled_share',
        label: 'Global plastic actually recycled',
        labelTe: 'ప్రపంచ రీసైక్లింగ్ శాతం',
        valueNumeric: '9',
        unit: '%',
        displayValue: '9%',
        scope: 'global',
        sourceName: 'OECD Global Plastics Outlook',
        sourceUrl: 'https://www.oecd.org/en/topics/plastics.html',
        dataYear: '2024',
      },
      {
        metricKey: 'global_ocean_leakage_mt',
        label: 'Plastic leaking to oceans yearly',
        labelTe: 'సముద్రాలలోకి చేరే ప్లాస్టిక్',
        valueNumeric: '11',
        unit: 'million tonnes',
        displayValue: '11M t',
        scope: 'global',
        sourceName: 'UN Environment Programme (UNEP)',
        sourceUrl: 'https://www.unep.org/plastic-pollution',
        dataYear: '2024',
      },
    ]).onConflictDoNothing();

    // 6. Plastic Scrap Prices (reference Indian market ranges — editable in Admin)
    await db.insert(plasticPrices).values([
      {
        resinCode: 'PET',
        grade: 'Clear PET Bottle (rinsed)',
        pricePerKgMin: 26,
        pricePerKgMax: 34,
        city: 'Hyderabad / National Avg',
        sourceName: 'Punarchakra Regional Market Survey (Manual Reference)',
        sourceUrl: '',
        isOverride: false,
        trendJson: [
          { month: 'Jul', price: 27 },
          { month: 'Aug', price: 28 },
          { month: 'Sep', price: 29 },
          { month: 'Oct', price: 31 },
          { month: 'Nov', price: 30 },
          { month: 'Dec', price: 30 },
        ],
      },
      {
        resinCode: 'PET',
        grade: 'Colored / Green PET Bottle',
        pricePerKgMin: 16,
        pricePerKgMax: 22,
        city: 'Hyderabad / National Avg',
        sourceName: 'Punarchakra Regional Market Survey (Manual Reference)',
        sourceUrl: '',
        isOverride: false,
        trendJson: [
          { month: 'Jul', price: 17 },
          { month: 'Aug', price: 18 },
          { month: 'Sep', price: 18 },
          { month: 'Oct', price: 19 },
          { month: 'Nov', price: 19 },
          { month: 'Dec', price: 19 },
        ],
      },
      {
        resinCode: 'HDPE',
        grade: 'HDPE Natural / Blow Mold',
        pricePerKgMin: 42,
        pricePerKgMax: 54,
        city: 'Vijayawada / South India Avg',
        sourceName: 'Punarchakra Regional Market Survey (Manual Reference)',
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
        resinCode: 'LDPE',
        grade: 'Clean Milk Pouch / LDPE Film',
        pricePerKgMin: 18,
        pricePerKgMax: 26,
        city: 'Hyderabad / National Avg',
        sourceName: 'Punarchakra Regional Market Survey (Manual Reference)',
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
        resinCode: 'PP',
        grade: 'PP Rigid / Bottle Caps & Tubs',
        pricePerKgMin: 32,
        pricePerKgMax: 42,
        city: 'Visakhapatnam / National Avg',
        sourceName: 'Punarchakra Regional Market Survey (Manual Reference)',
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
      {
        resinCode: 'Bale',
        grade: 'Pressed Mixed Dry Plastic Bale',
        pricePerKgMin: 12,
        pricePerKgMax: 18,
        city: 'Hyderabad / Industrial Gate',
        sourceName: 'Punarchakra Regional Market Survey (Manual Reference)',
        sourceUrl: '',
        isOverride: false,
        trendJson: [
          { month: 'Jul', price: 13 },
          { month: 'Aug', price: 14 },
          { month: 'Sep', price: 14 },
          { month: 'Oct', price: 15 },
          { month: 'Nov', price: 15 },
          { month: 'Dec', price: 15 },
        ],
      },
    ]);

    // 7. Starter About Pages (English + Telugu)
    const starterAboutEn = `
<h2 id="who-we-are">Who we are</h2>
<p><strong>Punarchakra</strong> means <em>again</em> (Punar) and <em>cycle</em> (Chakra). We are a citizen-led social service platform working to ensure everyday plastic stays in a useful loop instead of entering rivers, drains, and dump yards.</p>
<p>We connect neighborhoods, students, local waste pickers, and certified recyclers around simple, transparent action: collect dry plastic, sort it properly, measure every kilogram, and share every update openly.</p>

<h2 id="why-we-started">Why we started</h2>
<p>Across Indian cities, most plastic waste fails not because people do not care, but because dry plastic gets mixed with wet kitchen waste. Once soiled, clean bottles and milk pouches lose value and end up buried or burned.</p>
<p>We started Punarchakra to give every household, school, and volunteer group clear plain-language guidance and an easy way to organize weekend collection drives.</p>

<h2 id="mission-vision">Our mission and vision</h2>
<ul>
  <li><strong>Mission:</strong> Divert recyclable plastic from streets and waterways through source segregation, community teams, and fair recycler partnerships.</li>
  <li><strong>Vision:</strong> Clean rivers, dignified recycling livelihoods, and zero open plastic burning across every town we serve.</li>
</ul>

<h2 id="how-website-works">How the website works</h2>
<ul>
  <li><strong>Visitors:</strong> Learn the 7 plastic resin codes, view national and global plastic statistics, look up approximate scrap prices, and scan any item with our AI guide.</li>
  <li><strong>Volunteers & Teams:</strong> Browse upcoming drives on Projects and join or create a team in two minutes—no login or password required.</li>
  <li><strong>Supporters:</strong> Back specific cleanup drives, sorting bins, or school workshops on the Funds page and receive a clear receipt.</li>
</ul>

<h2 id="how-project-runs">How a project runs, step by step</h2>
<ol>
  <li>A local need is identified along a riverfront, beach, market, or school cluster.</li>
  <li>The Punarchakra admin publishes the project with its date, location pin, target kilograms, and WhatsApp group link.</li>
  <li>Volunteers form teams or join an existing team using a simple online form.</li>
  <li>On drive day, teams collect, weigh, and separate plastic into clean categories on site.</li>
  <li>Teams upload photos and brief updates via their private link; approved photos appear publicly after moderation.</li>
  <li>Final weights are handed to a certified recycler and logged on the public project progress bar.</li>
</ol>

<h2 id="how-donations-used">How we use donations</h2>
<p>Every rupee is allocated directly to visible field work: durable gloves and woven sacks (30%), sorting bins and weighing tools (25%), recycler transport and baling support (25%), and Telugu/English school education kits (20%). We never run intrusive ads or sell donor data.</p>

<h2 id="team-partners">Our team and partners</h2>
<p>Punarchakra operates with volunteer city coordinators, resident welfare associations, student green clubs, informal waste pickers (kabadiwalas), and authorized plastic recycling units across Telangana and Andhra Pradesh.</p>

<h2 id="rules-safety">Our rules and safety</h2>
<ul>
  <li>Always wear gloves and closed footwear during cleanups.</li>
  <li>Never collect sharp medical waste, broken glass, or chemical drums.</li>
  <li>Volunteers under 18 participate only with recorded parent or guardian consent.</li>
  <li>Never burn plastic waste—even small heaps release hazardous fumes.</li>
</ul>

<h2 id="contact-faq">Contact and reach us</h2>
<p>Have a neighborhood cleanup idea, school request, or recycler partnership? Use the <a href="/contact">Contact page</a> or message our WhatsApp helpdesk directly. We reply within 24 hours.</p>
`.trim();

    const starterAboutTe = `
<h2 id="who-we-are">మేము ఎవరు</h2>
<p><strong>పునర్చక్ర</strong> అంటే <em>మళ్లీ</em> (పునర్) మరియు <em>చక్రం</em> (చక్ర). ప్లాస్టిక్ భూమిలోకి, నదులలోకి కాకుండా మళ్లీ ఉపయోగకరమైన చక్రంలోకి చేరేలా పనిచేసే సామాజిక సేవా వేదిక.</p>

<h2 id="why-we-started">మేము ఎందుకు ప్రారంభించాము</h2>
<p>పొడి ప్లాస్టిక్ తడి చెత్తతో కలవడం వల్లే చాలా వరకు రీసైకిల్ కావడం లేదు. ప్రతి ఇంటికి, పాఠశాలకు మరియు వాలంటీర్ బృందానికి సులభమైన మార్గదర్శకం అందించడం కోసం పునర్చక్రను ప్రారంభించాము.</p>

<h2 id="how-project-runs">ప్రాజెక్టు ఎలా నడుస్తుంది</h2>
<ol>
  <li>స్థానికంగా అవసరమైన ప్రదేశాన్ని గుర్తిస్తాము.</li>
  <li>అడ్మిన్ ప్రాజెక్టు తేదీ, ప్రదేశం మరియు వాట్సాప్ గ్రూప్ లింక్‌ను ప్రచురిస్తారు.</li>
  <li>వాలంటీర్లు ఎటువంటి లాగిన్ లేకుండా ఫారమ్ ద్వారా బృందంగా చేరుతారు.</li>
  <li>సేకరించిన ప్లాస్టిక్‌ను తూకం వేసి రీసైక్లర్లకు పంపి, వివరాలను వెబ్‌సైట్‌లో నమోదు చేస్తాము.</li>
</ol>

<h2 id="rules-safety">మా నియమాలు మరియు భద్రత</h2>
<ul>
  <li>శుద్ధి సమయంలో తప్పనిసరిగా గ్లౌజులు మరియు షూలు ధరించాలి.</li>
  <li>18 ఏళ్ల లోపు విద్యార్థులు తల్లిదండ్రుల అనుమతితో మాత్రమే పాల్గొనాలి.</li>
  <li>ప్లాస్టిక్‌ను ఎప్పుడూ కాల్చకూడదు.</li>
</ul>
`.trim();

    const starterFaqsEn = [
      {
        id: 'faq-1',
        question: 'Do I need to create an account to volunteer?',
        answer: 'No. Visitors and volunteer team members never need accounts or passwords. Simply choose a project and fill out the team form.',
      },
      {
        id: 'faq-2',
        question: 'How do teams post photos from a cleanup?',
        answer: 'After submitting the Join form, your team leader receives a private upload link. Uploaded photos strip location metadata automatically and appear after a quick admin review.',
      },
      {
        id: 'faq-3',
        question: 'Are scrap plastic prices fixed across India?',
        answer: 'No. Prices vary by city, cleanliness, color, and moisture. Our lookup table shares honest regional reference ranges with clear last-updated dates.',
      },
      {
        id: 'faq-4',
        question: 'Can minors under 18 join cleanup drives?',
        answer: 'Yes, alongside an adult team leader or school coordinator, with parent or guardian consent checked on the team form.',
      },
    ];

    const starterFaqsTe = [
      {
        id: 'faq-te-1',
        question: 'వాలంటీర్‌గా చేరడానికి ఖాతా అవసరమా?',
        answer: 'అవసరం లేదు. మీరు లాగిన్ లేకుండానే ప్రాజెక్టు ఎంచుకుని ఫారమ్ నింపవచ్చు.',
      },
      {
        id: 'faq-te-2',
        question: 'రీసైకిల్ ప్లాస్టిక్ ధరలు అన్ని నగరాల్లో ఒకేలా ఉంటాయా?',
        answer: 'ఉండవు. నగరం, శుభ్రత మరియు రంగును బట్టి ధరలు మారుతుంటాయి.',
      },
    ];

    await db.insert(aboutPages).values([
      {
        language: 'en',
        status: 'published',
        title: 'About Punarchakra',
        contentHtml: starterAboutEn,
        draftTitle: 'About Punarchakra',
        draftContentHtml: starterAboutEn,
        faqJson: starterFaqsEn,
        draftFaqJson: starterFaqsEn,
        seoTitle: 'About Punarchakra – How We Fight Plastic Waste',
        seoDescription: 'Learn who Punarchakra is, how our community plastic cleanup projects work, safety guidelines, and how donations are used.',
        shareImage: IMAGES.hero,
        updatedBy: 'Punarchakra Editorial Team',
      },
      {
        language: 'te',
        status: 'published',
        title: 'పునర్చక్ర గురించి',
        contentHtml: starterAboutTe,
        draftTitle: 'పునర్చక్ర గురించి',
        draftContentHtml: starterAboutTe,
        faqJson: starterFaqsTe,
        draftFaqJson: starterFaqsTe,
        seoTitle: 'పునర్చక్ర గురించి – ప్లాస్టిక్ వ్యర్థాలపై మా పోరాటం',
        seoDescription: 'పునర్చక్ర ఎలా పనిచేస్తుంది, వాలంటీర్ బృందాలు ఎలా చేరవచ్చు మరియు విరాళాలను ఎలా ఉపయోగిస్తామో తెలుసుకోండి.',
        shareImage: IMAGES.hero,
        updatedBy: 'Punarchakra Editorial Team',
      },
    ]);

    await db.insert(aboutRevisions).values([
      {
        language: 'en',
        title: 'About Punarchakra',
        contentHtml: starterAboutEn,
        faqJson: starterFaqsEn,
        seoTitle: 'About Punarchakra – How We Fight Plastic Waste',
        seoDescription: 'Learn who Punarchakra is and how our community plastic cleanup projects work.',
        savedBy: 'Initial Starter Template',
      },
    ]);

    // 8. Trusted Knowledge Sources for AI Guide RAG
    await db.insert(knowledgeSources).values([
      {
        title: 'Global Plastics Outlook: Policy Scenarios to 2060',
        organization: 'OECD',
        url: 'https://www.oecd.org/en/topics/plastics.html',
        category: 'Global Data',
        excerpt: 'Only about 9% of global plastic waste is successfully recycled, while nearly 50% ends up in landfills and 22% is mismanaged.',
        content: 'According to the OECD Global Plastics Outlook, global plastic production exceeds 460 million tonnes per year. Only 9% is actually recycled after accounting for sorting and processing losses. About 19% is incinerated, nearly 50% goes to sanitary landfill, and 22% evades waste management systems, leaking into open dumps, rivers, and oceans.',
      },
      {
        title: 'Annual Report on Implementation of Plastic Waste Management Rules',
        organization: 'Central Pollution Control Board (CPCB India)',
        url: 'https://cpcb.nic.in/',
        category: 'India Regulation',
        excerpt: 'India generates roughly 4.13 million tonnes of plastic waste annually under CPCB reporting, with extended producer responsibility (EPR) driving recycling.',
        content: 'CPCB India oversees the Plastic Waste Management Rules, including the ban on selected single-use plastic items since July 2022 and Extended Producer Responsibility (EPR) obligations for producers, importers, and brand owners. Segregation of dry plastic waste at source is the highest-impact action households can take to keep PET, HDPE, and PP clean for India’s informal and formal recycling sectors.',
      },
      {
        title: 'Turning off the Tap: How the world can end plastic pollution',
        organization: 'UN Environment Programme (UNEP)',
        url: 'https://www.unep.org/plastic-pollution',
        category: 'Research',
        excerpt: 'Approximately 11 million metric tons of plastic enter aquatic ecosystems every year unless circular economy redesign is accelerated.',
        content: 'UNEP reports that around 11 million tonnes of plastic enter rivers, lakes, and oceans annually. Combining source reduction, reuse models, and improved dry-waste sorting can cut plastic pollution by up to 80% by 2040 while creating safer livelihoods in sorting and recycling.',
      },
      {
        title: 'Plastic Pollution Data Explorer',
        organization: 'Our World in Data',
        url: 'https://ourworldindata.org/plastic-pollution',
        category: 'Global Data',
        excerpt: 'Rivers act as major conduits transporting mismanaged land-based plastic waste into coastal waters during heavy rain.',
        content: 'Our World in Data synthesizes peer-reviewed research showing that mismanaged waste near waterways and urban drains dominates ocean plastic inputs, particularly in regions lacking universal door-to-door segregated collection. Most floating river litter consists of thin films, snack wrappers, and beverage bottles.',
      },
      {
        title: 'Plastic Resin Identification Codes (1–7) Preparation Guide',
        organization: 'Ministry of Environment, Forest and Climate Change (MoEFCC)',
        url: 'https://moef.gov.in/',
        category: 'Sorting Guide',
        excerpt: 'Always empty, rinse food oil, dry, and separate clean rigid plastics (PET 1, HDPE 2, PP 5) from wet waste and PVC (3).',
        content: 'To make plastic recyclable in India: 1) Empty and rinse food/milk residue so recyclers do not reject whole bags. 2) Dry briefly to prevent mold. 3) Keep PET (1), HDPE (2), and PP (5) ready for kabadiwalas or dry-waste collection centers. 4) Never burn PVC (3) or multi-layer wrappers (7), as burning releases toxic dioxins and fine particulate air pollution.',
      },
    ]);

    // 9. Site Settings
    await db.insert(siteSettings).values([
      {
        settingKey: 'general',
        valueJson: {
          orgName: 'Punarchakra',
          contactEmail: 'hello@punarchakra.org',
          contactPhone: '+91 76010 18477',
          adminWhatsappNumber: '+91 76010 18477',
          fundContactPhone: '+91 76010 18477',
          whatsappNumber: 'https://chat.whatsapp.com/BRuLtfVpKUuFEugI2rwdz0?s=qt&p=a&iam=2',
          whatsappGroupUrl: 'https://chat.whatsapp.com/BRuLtfVpKUuFEugI2rwdz0?s=qt&p=a&iam=2',
          address: 'Banjara Hills, Hyderabad, Telangana 500034, India',
          socialInstagram: 'https://instagram.com',
          socialYouTube: 'https://youtube.com',
          socialX: 'https://x.com',
          enableTaxReceipts80G: false,
          razorpayConfigured: Boolean(process.env['RAZORPAY_KEY_ID']),
        },
      },
      {
        settingKey: 'hero',
        valueJson: {
          headlineEn: 'Give plastic a second life',
          headlineTe: 'ప్లాస్టిక్‌కు రెండో జీవితం ఇద్దాం',
          subtitleEn: 'Punarchakra connects neighborhoods, volunteers, and recyclers so everyday plastic goes round again — never into rivers or dump yards.',
          subtitleTe: 'ప్లాస్టిక్ నదులలోకి, భూమిలోకి కాకుండా మళ్లీ ఉపయోగకరమైన చక్రంలోకి చేరేలా పౌరులను, వాలంటీర్లను మరియు రీసైక్లర్లను కలుపుతాము.',
        },
      },
    ]).onConflictDoNothing();

    seededOnce = true;
    console.log('Punarchakra seed completed cleanly.');
  } catch (error) {
    console.error('Database seed warning:', error);
  }
}
