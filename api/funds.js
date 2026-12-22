import { openPgPoolIfConfigured, sendJson } from './_utils.js';

const DEFAULT_PHONE = '+91 76010 18477';

const STANDALONE_FUNDS = [
  {
    id: 1,
    title: 'Cleanup Gloves & Sacks',
    category: 'Supplies',
    description: 'Reusable cotton-nitrile gloves, woven collection sacks, and weighing scales for community drives.',
    goalInr: 50000,
    raisedInr: 0,
    active: true,
  },
  {
    id: 2,
    title: 'Neighborhood Sorting Bins',
    category: 'Infrastructure',
    description: 'Color-coded dry-plastic sorting stations for apartments, campuses, and parks.',
    goalInr: 75000,
    raisedInr: 0,
    active: true,
  },
  {
    id: 3,
    title: 'Transport & School Awareness',
    category: 'Education',
    description: 'Moving sorted plastic to certified recyclers and running bilingual school workshops.',
    goalInr: 60000,
    raisedInr: 0,
    active: true,
  },
];

export default async function handler(_req, res) {
  const pool = await openPgPoolIfConfigured().catch(() => null);
  if (pool) {
    try {
      const [fundsRes, settingsRes] = await Promise.all([
        pool.query('SELECT * FROM funds WHERE active = true ORDER BY id'),
        pool.query("SELECT setting_key, value_json FROM site_settings WHERE setting_key IN ('general', 'payments')"),
      ]);
      const settings = {};
      for (const r of settingsRes.rows) settings[r.setting_key] = r.value_json || {};
      const gen = settings.general || {};
      const pay = settings.payments || {};
      sendJson(res, 200, {
        funds: fundsRes.rows.map((f) => ({
          id: f.id,
          title: f.title,
          category: f.category,
          description: f.description,
          goalInr: f.goal_inr,
          raisedInr: f.raised_inr,
          active: f.active,
        })),
        donorWall: [],
        enableTaxReceipts80G: Boolean(pay.enableTaxReceipts80G),
        razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
        upiConfigured: Boolean(pay.upiId),
        upiId: pay.upiId || '',
        upiPayeeName: pay.upiPayeeName || 'Punarchakra',
        bankDetailsNote: pay.bankDetailsNote || '',
        contactEmail: gen.contactEmail || 'hello@punarchakra.org',
        contactPhone: gen.contactPhone || DEFAULT_PHONE,
        fundContactPhone: gen.fundContactPhone || gen.contactPhone || DEFAULT_PHONE,
      });
      return;
    } catch (err) {
      console.error('Vercel /api/funds DB query failed:', err?.message || err);
    } finally {
      await pool.end().catch(() => undefined);
    }
  }

  sendJson(res, 200, {
    funds: STANDALONE_FUNDS,
    donorWall: [],
    enableTaxReceipts80G: false,
    razorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    upiConfigured: false,
    upiId: '',
    upiPayeeName: 'Punarchakra',
    bankDetailsNote: '',
    contactEmail: 'hello@punarchakra.org',
    contactPhone: DEFAULT_PHONE,
    fundContactPhone: DEFAULT_PHONE,
    _standalone: true,
  });
}
