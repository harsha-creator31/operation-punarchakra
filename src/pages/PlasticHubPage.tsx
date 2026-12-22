import React, { useEffect, useState, useRef } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  LineChart,
  Line,
  CartesianGrid,
} from 'recharts';
import { Camera, Upload, ExternalLink, AlertCircle, CheckCircle2, RefreshCw, Sparkles, ShieldAlert, Recycle, IndianRupee, Leaf } from 'lucide-react';
import type { Lang } from '../lib/i18n';
import type { PlasticType, PriceItem, StatItem } from '../types';
import { ResinGrid, ResinVisual } from '../components/ResinSection';
import { compressAndStripImage, formatDateShort } from '../lib/utils';

type Tab = 'guide' | 'stats' | 'prices' | 'scan';

interface ScanResultData {
  item: string;
  resinCode: string;
  resinNumber?: number | null;
  plasticShortName?: string;
  verdict: string;
  confidence: string;
  preparation: string;
  whereItGoes: string;
  localNote: string;
  askForBetterPhoto: boolean;
  modelUsed?: string;
}

interface DeepPlasticInfoData {
  overview: string;
  healthSafety: string;
  recyclingSteps: string[];
  scrapValueIndia: string;
  alternatives: string[];
  disposalTips: string;
  localNote: string;
  modelUsed: string;
}

export const PlasticHubPage: React.FC<{
  lang: Lang;
  initialTab: Tab;
  plastics: PlasticType[];
  statistics: StatItem[];
  prices: PriceItem[];
  navigate: (to: string) => void;
}> = ({ lang, initialTab, plastics, statistics, prices, navigate }) => {
  const [tab, setTab] = useState<Tab>(initialTab);
  useEffect(() => setTab(initialTab), [initialTab]);

  // Price Lookup state
  const [priceFilter, setPriceFilter] = useState('');
  const [selectedPrice, setSelectedPrice] = useState<PriceItem | null>(prices[0] || null);

  useEffect(() => {
    if (!selectedPrice && prices.length > 0) setSelectedPrice(prices[0]!);
  }, [prices, selectedPrice]);

  // Scan to Check state
  const [scanPreview, setScanPreview] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanResult, setScanResult] = useState<ScanResultData | null>(null);
  const [deepInfo, setDeepInfo] = useState<DeepPlasticInfoData | null>(null);
  const [loadingDeepInfo, setLoadingDeepInfo] = useState(false);
  const [deepError, setDeepError] = useState('');
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const runScan = async (dataUrl: string) => {
    setScanError('');
    setScanResult(null);
    setDeepInfo(null);
    setDeepError('');
    setScanning(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 35_000);
    try {
      const res = await fetch('/api/ai/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: dataUrl, language: lang }),
        signal: controller.signal,
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        throw new Error(
          'AI scan endpoint returned an unexpected response. Please try again in a moment.'
        );
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not scan photo right now.');
      if (!data.result) throw new Error('Could not read plastic details. Please try again.');
      setScanResult(data.result);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setScanError('The scan took too long on this connection. Please try again with a clearer, well-lit photo.');
      } else {
        setScanError(err instanceof Error ? err.message : 'Unable to scan right now.');
      }
    } finally {
      window.clearTimeout(timer);
      setScanning(false);
    }
  };

  const fetchDeepAiDetails = async () => {
    if (!scanResult) return;
    setLoadingDeepInfo(true);
    setDeepError('');
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 28_000);
    try {
      const res = await fetch('/api/ai/scan/details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item: scanResult.item,
          resinCode: scanResult.resinCode,
          resinNumber: scanResult.resinNumber ?? null,
          plasticShortName: scanResult.plasticShortName,
          language: lang,
        }),
        signal: controller.signal,
      });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        throw new Error('Deep AI endpoint is temporarily unavailable.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not load extra AI information.');
      if (!data.details) throw new Error('No extra details returned. Please try again.');
      setDeepInfo(data.details);
    } catch (err) {
      // Fallback gracefully to the built-in 7-resin guide & prices so the user still gets real info
      const match = scanResult.resinNumber
        ? plastics.find((p) => p.resinCode === scanResult.resinNumber)
        : plastics.find((p) =>
            (scanResult.plasticShortName || scanResult.resinCode || '')
              .toUpperCase()
              .includes(p.shortName.toUpperCase())
          );
      const priceMatch = prices.filter((p) =>
        match ? p.resinCode.toUpperCase().includes(match.shortName.toUpperCase()) : false
      );
      if (match) {
        setDeepInfo({
          overview: `${match.fullName} (#${match.resinCode} ${match.shortName}) — commonly used for ${lang === 'te' && match.usedForTe ? match.usedForTe : match.usedFor}`,
          healthSafety: `Harm level: ${match.harmLevel}. ${lang === 'te' && match.harmNoteTe ? match.harmNoteTe : match.harmNote}`,
          recyclingSteps: [
            lang === 'te' && match.howToRecycleTe ? match.howToRecycleTe : match.howToRecycle,
            ...(match.processStepsJson || []).slice(0, 3),
          ],
          scrapValueIndia:
            priceMatch.length > 0
              ? priceMatch.map((p) => `${p.grade} (${p.city}): ₹${p.pricePerKgMin}–₹${p.pricePerKgMax}/kg`).join('; ')
              : 'Check the Scrap Prices tab for current regional INR/kg rates.',
          alternatives: [
            'Reusable stainless-steel or glass containers',
            'Cloth or jute bags instead of single-use pouches',
            'Refill packs to cut down disposable packaging',
          ],
          disposalTips: `When recycled cleanly, it becomes: ${lang === 'te' && match.madeIntoTe ? match.madeIntoTe : match.madeInto}`,
          localNote: 'Shown from the built-in Punarchakra Resin Guide while live AI was busy.',
          modelUsed: 'Punarchakra Resin Guide',
        });
      } else {
        setDeepError(
          err instanceof Error && err.name === 'AbortError'
            ? 'Loading extra AI info timed out. Please tap retry.'
            : err instanceof Error
            ? err.message
            : 'Unable to load extra AI info right now.'
        );
      }
    } finally {
      window.clearTimeout(timer);
      setLoadingDeepInfo(false);
    }
  };

  const handleScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError('');
    setScanResult(null);
    setDeepInfo(null);
    setDeepError('');
    try {
      // Compact resize (768px, 0.72 JPEG) keeps mobile/PWA upload fast & under serverless limits
      const dataUrl = await compressAndStripImage(file, 768, 0.72);
      setScanPreview(dataUrl);
      await runScan(dataUrl);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to read this photo.');
    }
  };

  const matchedPlastic = scanResult?.resinNumber
    ? plastics.find((p) => p.resinCode === scanResult.resinNumber)
    : null;

  const countryRecycleData = [
    { name: 'Global avg', rate: 9 },
    { name: 'India (est.)', rate: 30 },
    { name: 'Germany', rate: 67 },
    { name: 'Japan', rate: 45 },
    { name: 'USA', rate: 9 },
  ];

  const fateData = [
    { name: 'Landfill', share: 50 },
    { name: 'Mismanaged', share: 22 },
    { name: 'Incinerated', share: 19 },
    { name: 'Recycled', share: 9 },
  ];

  const filteredPrices = prices.filter((p) => {
    const q = priceFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      p.resinCode.toLowerCase().includes(q) ||
      p.grade.toLowerCase().includes(q) ||
      p.city.toLowerCase().includes(q)
    );
  });

  const tabs: Array<{ id: Tab; label: string; route: string }> = [
    { id: 'guide', label: '7 Plastic Codes', route: '/plastic' },
    { id: 'stats', label: 'Statistics', route: '/stats' },
    { id: 'prices', label: 'Scrap Prices', route: '/prices' },
    { id: 'scan', label: 'Scan to Check', route: '/scan' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="max-w-2xl">
        <h1 className="text-3xl sm:text-4xl font-bold text-[#141414]">Plastic Knowledge Hub</h1>
        <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
        <p className="mt-4 text-base text-[#52525B]">
          Understand the 7 resin codes with matching photos, explore verified statistics, look up scrap prices, or scan an item with AI.
        </p>
      </div>

      {/* Tab selector */}
      <div className="mt-8 inline-flex flex-wrap gap-1 p-1 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            onClick={() => {
              setTab(tb.id);
              navigate(tb.route);
            }}
            className={`px-4 py-2 text-sm font-medium rounded-lg cursor-pointer transition-colors whitespace-nowrap ${
              tab === tb.id ? 'bg-white text-[#D62828] shadow-sm' : 'text-[#52525B] hover:text-[#141414]'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {/* TAB 1: 7 Resin Codes */}
      {tab === 'guide' && (
        <div className="mt-10">
          <ResinGrid plastics={plastics} lang={lang} />
        </div>
      )}

      {/* TAB 2: Statistics & Charts */}
      {tab === 'stats' && (
        <div className="mt-10 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB]">
              <h2 className="text-lg font-semibold text-[#141414]">Global plastic waste fate (%)</h2>
              <p className="text-xs text-[#71717A] mt-1">Source: OECD Global Plastics Outlook · 2024</p>
              <div className="h-64 mt-5">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={fateData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F1F2" />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#52525B' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#52525B' }} unit="%" />
                    <Tooltip />
                    <Bar dataKey="share" fill="#D62828" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB]">
              <h2 className="text-lg font-semibold text-[#141414]">Recycling rate comparison (%)</h2>
              <p className="text-xs text-[#71717A] mt-1">Reference estimates · OECD / CPCB India / Our World in Data</p>
              <div className="h-64 mt-5">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={countryRecycleData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#F1F1F2" />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#52525B' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#52525B' }} unit="%" />
                    <Tooltip />
                    <Bar dataKey="rate" fill="#141414" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {statistics.map((s) => (
              <div key={s.metricKey} className="p-5 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB]">
                <div className="text-xs text-[#71717A] capitalize">{s.scope}</div>
                <div className="text-3xl font-bold text-[#D62828] mt-1 tabular-nums">{s.displayValue}</div>
                <div className="text-sm font-medium text-[#141414] mt-1">
                  {lang === 'te' && s.labelTe ? s.labelTe : s.label}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-[#52525B]">
                  <span>{s.sourceName}</span>
                  {s.sourceUrl?.startsWith('http') && (
                    <a
                      href={s.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#D62828] hover:underline"
                    >
                      {s.dataYear} <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Recycled Scrap Price Lookup */}
      {tab === 'prices' && (
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <input
              type="text"
              value={priceFilter}
              onChange={(e) => setPriceFilter(e.target.value)}
              placeholder="Filter by PET, HDPE, PP, milk pouch, bale…"
              className="w-full px-4 py-2.5 text-sm rounded-xl border border-[#E5E7EB] focus:border-[#D62828] focus:outline-none"
            />
            <div className="overflow-x-auto border border-[#E5E7EB] rounded-2xl">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F7F7F8] text-xs text-[#52525B]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Plastic</th>
                    <th className="px-4 py-3 font-semibold">Grade</th>
                    <th className="px-4 py-3 font-semibold text-right">₹ / kg</th>
                    <th className="px-4 py-3 font-semibold">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F1F2]">
                  {filteredPrices.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedPrice(p)}
                      className={`cursor-pointer transition-colors ${
                        selectedPrice?.id === p.id ? 'bg-[#FDECEC]/60' : 'hover:bg-[#F7F7F8]'
                      }`}
                    >
                      <td className="px-4 py-3 font-semibold text-[#D62828]">{p.resinCode}</td>
                      <td className="px-4 py-3 text-[#141414]">{p.grade}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#141414]">
                        ₹{p.pricePerKgMin}–₹{p.pricePerKgMax}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#71717A] whitespace-nowrap">
                        {formatDateShort(p.updatedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-[#71717A]">
              Approximate reference rates only. Actual scrap prices vary by city, cleanliness, moisture, color, and bale weight.
            </p>
          </div>

          <div className="lg:col-span-5">
            {selectedPrice && (
              <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB]">
                <div className="text-xs font-semibold text-[#D62828]">{selectedPrice.resinCode}</div>
                <h2 className="text-xl font-bold text-[#141414] mt-1">{selectedPrice.grade}</h2>
                <div className="mt-3 text-3xl font-bold text-[#141414] tabular-nums">
                  ₹{selectedPrice.pricePerKgMin}–₹{selectedPrice.pricePerKgMax}{' '}
                  <span className="text-sm font-normal text-[#52525B]">/ kg</span>
                </div>
                <div className="text-xs text-[#71717A] mt-2">
                  {selectedPrice.city} · {selectedPrice.sourceName}
                  {selectedPrice.isOverride ? ' (Admin override)' : ''}
                </div>

                {selectedPrice.trendJson && selectedPrice.trendJson.length > 0 && (
                  <div className="h-48 mt-6">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={selectedPrice.trendJson}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#F1F1F2" />
                        <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#52525B' }} />
                        <YAxis tick={{ fontSize: 12, fill: '#52525B' }} unit="₹" width={40} />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="price"
                          stroke="#D62828"
                          strokeWidth={2.5}
                          dot={{ r: 3, fill: '#D62828' }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Scan to Check (Vision AI) */}
      {tab === 'scan' && (
        <div className="mt-10 max-w-3xl">
          <div className="p-6 sm:p-8 rounded-2xl bg-white border border-[#E5E7EB]">
            <h2 className="text-2xl font-bold text-[#141414]">Scan a plastic item</h2>
            <p className="mt-2 text-sm text-[#52525B]">
              Take or upload a photo of a bottle, container, pipe, cap, or wrapper. We identify the plastic name, resin code, recyclability, and exact preparation steps. Your photo is analyzed once and never saved.
            </p>

            {/* Camera input */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleScanFile}
              className="hidden"
            />
            {/* Gallery/File upload input (no capture attr so desktop/mobile opens file picker cleanly) */}
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/*"
              onChange={handleScanFile}
              className="hidden"
            />

            <div className="mt-6 flex flex-wrap gap-3">
              <button
                onClick={() => cameraInputRef.current?.click()}
                disabled={scanning}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white font-semibold cursor-pointer"
              >
                <Camera className="w-4 h-4" /> Take photo
              </button>
              <button
                onClick={() => uploadInputRef.current?.click()}
                disabled={scanning}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-[#E5E7EB] hover:border-[#D62828] disabled:opacity-60 text-[#141414] font-medium cursor-pointer"
              >
                <Upload className="w-4 h-4" /> Upload image
              </button>
            </div>

            {scanPreview && (
              <div className="mt-6 flex flex-wrap items-start gap-4">
                <img
                  src={scanPreview}
                  alt="Item uploaded for scanning"
                  className="max-h-72 rounded-xl border border-[#E5E7EB] object-contain bg-[#F7F7F8]"
                />
                {matchedPlastic && (
                  <div className="w-44 rounded-xl border border-[#E5E7EB] overflow-hidden bg-[#F8F8F9]">
                    <div className="h-28 overflow-hidden">
                      <ResinVisual
                        resinCode={matchedPlastic.resinCode}
                        shortName={matchedPlastic.shortName}
                        imageUrl={matchedPlastic.imageUrl}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-2.5 text-xs">
                      <div className="font-semibold text-[#D62828]">
                        Code #{matchedPlastic.resinCode} · {matchedPlastic.shortName}
                      </div>
                      <div className="text-[#52525B] line-clamp-1">{matchedPlastic.fullName}</div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {scanning && (
              <p className="mt-5 text-sm text-[#52525B]">
                Analyzing the plastic type, resin code, and recycling instructions…
              </p>
            )}

            {scanError && (
              <div className="mt-5 p-4 rounded-xl bg-[#FDECEC] text-sm text-[#B01E1E] space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{scanError}</span>
                </div>
                {scanPreview && (
                  <button
                    onClick={() => void runScan(scanPreview)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold underline cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Try scanning again
                  </button>
                )}
              </div>
            )}

            {scanResult && (
              <div className="mt-6 p-6 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-lg font-bold text-[#141414]">{scanResult.item}</div>
                    <div className="text-xs font-medium text-[#D62828]">
                      Plastic type: {scanResult.resinCode}
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E5E7EB] text-sm font-semibold text-[#D62828]">
                    <CheckCircle2 className="w-4 h-4" />
                    {scanResult.verdict}
                  </div>
                </div>
                <div className="text-xs text-[#71717A]">
                  Confidence: {scanResult.confidence}
                  {scanResult.modelUsed ? ` · Model: ${scanResult.modelUsed}` : ''}
                  {scanResult.askForBetterPhoto ? ' · Tip: A brighter photo showing the triangle number helps accuracy.' : ''}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="p-4 rounded-xl bg-white border border-[#E5E7EB]">
                    <div className="font-semibold text-[#141414]">How to prepare</div>
                    <p className="mt-1 text-[#52525B]">{scanResult.preparation}</p>
                  </div>
                  <div className="p-4 rounded-xl bg-white border border-[#E5E7EB]">
                    <div className="font-semibold text-[#141414]">Where it goes</div>
                    <p className="mt-1 text-[#52525B]">{scanResult.whereItGoes}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-[#71717A]">{scanResult.localNote}</p>
                  <div className="flex flex-wrap items-center gap-3">
                    {matchedPlastic && (
                      <button
                        onClick={() => {
                          setTab('guide');
                          navigate('/plastic');
                        }}
                        className="text-xs font-semibold text-[#141414] hover:text-[#D62828] hover:underline cursor-pointer"
                      >
                        Open {matchedPlastic.shortName} Guide →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void fetchDeepAiDetails()}
                      disabled={loadingDeepInfo}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {loadingDeepInfo
                        ? 'Checking with AI…'
                        : deepInfo
                        ? 'Refresh AI deep analysis'
                        : 'Get more details with AI'}
                    </button>
                  </div>
                </div>

                {deepError && (
                  <div className="p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">
                    {deepError}
                  </div>
                )}

                {deepInfo && (
                  <div className="mt-2 p-5 rounded-2xl bg-white border border-[#D62828]/30 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#141414]">
                        <Sparkles className="w-4 h-4 text-[#D62828]" />
                        Full AI Plastic Guide
                      </div>
                      <span className="text-[11px] text-[#71717A]">
                        Verified via {deepInfo.modelUsed}
                      </span>
                    </div>
                    <p className="text-sm text-[#374151] leading-relaxed">{deepInfo.overview}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-1">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-[#141414]">
                          <ShieldAlert className="w-3.5 h-3.5 text-[#D62828]" />
                          Health & Heat Safety
                        </div>
                        <p className="text-[#52525B] leading-relaxed">{deepInfo.healthSafety}</p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-1">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-[#141414]">
                          <IndianRupee className="w-3.5 h-3.5 text-[#D62828]" />
                          Estimated Scrap Value (India)
                        </div>
                        <p className="text-[#52525B] leading-relaxed">{deepInfo.scrapValueIndia}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-1.5">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-[#141414]">
                          <Recycle className="w-3.5 h-3.5 text-[#D62828]" />
                          Step-by-Step Recycling
                        </div>
                        <ol className="list-decimal pl-4 space-y-1 text-[#52525B]">
                          {deepInfo.recyclingSteps.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                      </div>
                      <div className="p-3.5 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-1.5">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-[#141414]">
                          <Leaf className="w-3.5 h-3.5 text-[#D62828]" />
                          Better Eco Alternatives
                        </div>
                        <ul className="list-disc pl-4 space-y-1 text-[#52525B]">
                          {deepInfo.alternatives.map((alt, i) => (
                            <li key={i}>{alt}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="text-xs text-[#52525B] leading-relaxed border-t border-[#F1F1F2] pt-3">
                      <strong className="text-[#141414]">After recycling / disposal:</strong> {deepInfo.disposalTips}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
