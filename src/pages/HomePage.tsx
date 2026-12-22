import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, MessageCircle, X, ChevronRight, MoveHorizontal, Camera } from 'lucide-react';
import { COPY, type Lang } from '../lib/i18n';
import { IMAGES } from '../lib/images';
import { buildWhatsAppUrl, formatDateShort } from '../lib/utils';
import type { PlasticType, ProjectItem, ProjectPhoto, StatItem } from '../types';
import { ResinGrid } from '../components/ResinSection';
import { AiGuideBox } from '../components/AiGuideWidget';

interface HomePageProps {
  lang: Lang;
  navigate: (to: string) => void;
  heroOverride?: { headlineEn?: string; headlineTe?: string; subtitleEn?: string; subtitleTe?: string };
  whatsappNumber?: string;
  statistics: StatItem[];
  liveTeamAdditions: { teamCount: number; memberSum: number };
  plastics: PlasticType[];
  projects: ProjectItem[];
  gallery: ProjectPhoto[];
  aboutPreview: { title: string; excerpt: string; updatedAt?: string } | null;
}

const AnimatedCounter: React.FC<{ value: string }> = ({ value }) => {
  const match = /^([^\d]*)([\d,]+(?:\.\d+)?)(.*)$/.exec(value);
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (!match) {
      setShown(value);
      return;
    }
    const prefix = match[1] || '';
    const numStr = (match[2] || '0').replace(/,/g, '');
    const suffix = match[3] || '';
    const target = Number(numStr);
    const hasDecimal = numStr.includes('.');
    if (Number.isNaN(target) || target === 0) {
      setShown(value);
      return;
    }
    let frame = 0;
    const totalFrames = 26;
    const timer = window.setInterval(() => {
      frame += 1;
      const ratio = 1 - Math.pow(1 - frame / totalFrames, 3);
      const current = target * ratio;
      const formatted = hasDecimal
        ? current.toFixed(2)
        : Math.round(current).toLocaleString('en-IN');
      setShown(`${prefix}${formatted}${suffix}`);
      if (frame >= totalFrames) {
        setShown(value);
        window.clearInterval(timer);
      }
    }, 24);
    return () => window.clearInterval(timer);
  }, [value]);

  return <span className="tabular-nums">{shown}</span>;
};

const PLASTIC_SHOWCASE_FALLBACK = [
  {
    src: IMAGES.resinPET,
    title: 'Clear PET bottles (#1)',
    caption: 'Rinse, crush flat, and keep separate for high-value recycling.',
  },
  {
    src: IMAGES.resinHDPE,
    title: 'HDPE jugs & containers (#2)',
    caption: 'Milk jugs, shampoo, and detergent bottles are widely recycled.',
  },
  {
    src: IMAGES.sortedBales,
    title: 'Clean sorted bales',
    caption: 'Keeping dry plastic away from wet waste unlocks real circular value.',
  },
  {
    src: IMAGES.pelletsProcess,
    title: 'Recycled resin pellets',
    caption: 'Washed plastic returns as raw material for useful everyday goods.',
  },
  {
    src: IMAGES.beachDrive,
    title: 'Community collection drives',
    caption: 'Teams sort bottles, films, and caps together by resin code.',
  },
];

export const HomePage: React.FC<HomePageProps> = ({
  lang,
  navigate,
  heroOverride,
  whatsappNumber,
  statistics,
  plastics,
  projects,
  gallery,
  aboutPreview,
}) => {
  const t = COPY[lang] || COPY.en;
  const [sliderPos, setSliderPos] = useState(52);
  const [lightbox, setLightbox] = useState<ProjectPhoto | null>(null);

  const safeStats = Array.isArray(statistics) ? statistics : [];
  const safeGallery = Array.isArray(gallery) ? gallery : [];

  const headline =
    lang === 'te'
      ? heroOverride?.headlineTe || t.hero?.headline || COPY.en.hero.headline
      : heroOverride?.headlineEn || t.hero?.headline || COPY.en.hero.headline;
  const subtext =
    lang === 'te'
      ? heroOverride?.subtitleTe || t.hero?.subtext || COPY.en.hero.subtext
      : heroOverride?.subtitleEn || t.hero?.subtext || COPY.en.hero.subtext;

  const punarchakraStats = safeStats.filter((s) => s?.scope === 'punarchakra');
  const externalStats = safeStats.filter((s) => s?.scope === 'india' || s?.scope === 'global');

  const hasSharedPhotos = safeGallery.length > 0;

  return (
    <div className="bg-white">
      {/* a. HERO */}
      <section className="relative min-h-[540px] lg:min-h-[600px] flex items-center overflow-hidden">
        <img
          src={IMAGES.hero}
          alt="Punarchakra volunteers collecting plastic bottles along a riverfront at sunrise"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/25"
          aria-hidden="true"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 w-full">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="max-w-2xl"
          >
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold text-white leading-[1.08] tracking-tight text-balance">
              {headline}
            </h1>
            <p className="mt-5 text-base sm:text-lg text-white/90 leading-relaxed max-w-xl">
              {subtext}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                onClick={() => navigate('/join')}
                className="px-6 py-3.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white font-semibold text-base transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.hero.ctaJoin}
              </button>
              <button
                onClick={() => navigate('/funds')}
                className="px-6 py-3.5 rounded-xl bg-white hover:bg-[#FDECEC] text-[#D62828] border border-[#D62828] font-semibold text-base transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.hero.ctaSupport}
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Quiet quick-tool strip */}
      <div className="border-b border-[#E5E7EB] bg-[#F7F7F8]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[#52525B]">
            <button
              onClick={() => navigate('/scan')}
              className="inline-flex items-center gap-1.5 font-medium text-[#141414] hover:text-[#D62828] cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4 text-[#D62828]" />
              {t.actions.scanItem}
            </button>
            <button
              onClick={() => navigate('/prices')}
              className="hover:text-[#D62828] font-medium cursor-pointer whitespace-nowrap"
            >
              {t.actions.checkPrices}
            </button>
            <button
              onClick={() => navigate('/stats')}
              className="hover:text-[#D62828] font-medium cursor-pointer whitespace-nowrap"
            >
              {t.actions.viewStats}
            </button>
          </div>
          <span className="text-xs text-[#71717A]">{t.meaning}</span>
        </div>
      </div>

      {/* b. THE PLASTIC PROBLEM + Before/After Slider */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl sm:text-4xl font-bold text-[#141414] text-balance">
            {t.sections.problemTitle}
          </h2>
          <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
          <p className="mt-4 text-base text-[#52525B] leading-relaxed">{t.sections.problemSub}</p>
        </div>

        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 flex flex-col">
            <div className="relative h-80 sm:h-96 rounded-2xl overflow-hidden border border-[#E5E7EB] select-none">
              <img
                src={IMAGES.sortedBales}
                alt="After sorting: clean PET and HDPE bales inside a recycling facility"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                <img
                  src={IMAGES.riverPlastic}
                  alt="Before cleanup: plastic bottles and wrappers along a riverbank"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div
                className="absolute inset-y-0 w-0.5 bg-white shadow"
                style={{ left: `${sliderPos}%` }}
                aria-hidden="true"
              >
                <div className="w-9 h-9 -ml-[17px] top-1/2 -translate-y-1/2 relative rounded-full bg-[#D62828] text-white flex items-center justify-center shadow-md">
                  <MoveHorizontal className="w-4 h-4" />
                </div>
              </div>
              <span className="absolute top-3 left-3 text-xs font-semibold text-white bg-black/65 px-2.5 py-1 rounded-lg">
                Uncollected waste
              </span>
              <span className="absolute top-3 right-3 text-xs font-semibold text-white bg-[#D62828] px-2.5 py-1 rounded-lg">
                Sorted & recycled
              </span>
              <input
                type="range"
                min={8}
                max={92}
                value={sliderPos}
                onChange={(e) => setSliderPos(Number(e.target.value))}
                aria-label="Compare uncollected river plastic and sorted recycling bales"
                className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
              />
            </div>
            <p className="mt-2.5 text-xs text-[#71717A]">
              Drag across the photo to compare riverfront plastic leakage with clean, baled recyclables.
            </p>
          </div>

          <div className="lg:col-span-5 grid grid-rows-2 gap-6">
            <figure className="relative rounded-2xl overflow-hidden border border-[#E5E7EB] min-h-[170px]">
              <img
                src={IMAGES.landfillYard}
                alt="Municipal waste transfer yard with mixed plastic piles"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <figcaption className="absolute bottom-4 left-4 right-4 text-white">
                <div className="text-xl font-bold tabular-nums">9% recycled globally</div>
                <div className="text-xs text-white/85 mt-0.5">
                  Mixed wet waste ruins clean plastic before sorting begins · OECD 2024
                </div>
              </figcaption>
            </figure>
            <figure className="relative rounded-2xl overflow-hidden border border-[#E5E7EB] min-h-[170px]">
              <img
                src={IMAGES.beachDrive}
                alt="Volunteers sorting coastal plastic waste into crates"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <figcaption className="absolute bottom-4 left-4 right-4 text-white">
                <div className="text-xl font-bold tabular-nums">4.13M tonnes yearly</div>
                <div className="text-xs text-white/85 mt-0.5">
                  Plastic waste reported across India every year · CPCB
                </div>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      {/* c. KNOW YOUR PLASTIC (7 Resin Codes with matching studio photos) */}
      <section className="bg-[#F7F7F8] border-y border-[#E5E7EB] py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="text-3xl sm:text-4xl font-bold text-[#141414] text-balance">
                {t.sections.knowPlasticTitle}
              </h2>
              <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
              <p className="mt-4 text-base text-[#52525B]">{t.sections.knowPlasticSub}</p>
            </div>
            <button
              onClick={() => navigate('/scan')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#D62828] text-[#D62828] text-sm font-semibold hover:bg-[#FDECEC] cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              <Camera className="w-4 h-4" />
              {t.actions.scanItem}
            </button>
          </div>

          <div className="mt-10">
            <ResinGrid plastics={plastics} lang={lang} />
          </div>
        </div>
      </section>

      {/* d. LIVE NUMBERS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl sm:text-4xl font-bold text-[#141414] text-balance">
              {t.sections.liveNumbersTitle}
            </h2>
            <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
            <p className="mt-4 text-base text-[#52525B]">{t.sections.liveNumbersSub}</p>
          </div>
          <button
            onClick={() => navigate('/stats')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D62828] hover:underline cursor-pointer whitespace-nowrap"
          >
            {t.actions.viewStats} <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-10 grid grid-cols-2 md:grid-cols-5 gap-5">
          {punarchakraStats.map((s) => (
            <div key={s.metricKey} className="bg-white border border-[#E5E7EB] rounded-2xl p-6">
              <div className="text-3xl font-bold text-[#D62828]">
                <AnimatedCounter value={s.displayValue} />
              </div>
              <div className="mt-2 text-sm font-medium text-[#141414]">
                {lang === 'te' && s.labelTe ? s.labelTe : s.label}
              </div>
              <div className="mt-1 text-xs text-[#71717A]">{s.dataYear}</div>
            </div>
          ))}
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {externalStats.map((s) => (
            <div key={s.metricKey} className="p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]">
              <div className="text-xl font-bold text-[#141414] tabular-nums">{s.displayValue}</div>
              <div className="text-xs text-[#52525B] mt-1">
                {lang === 'te' && s.labelTe ? s.labelTe : s.label}
              </div>
              <a
                href={s.sourceUrl || '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1.5 block text-xs text-[#D62828] hover:underline"
              >
                {s.sourceName} · {s.dataYear}
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* e. OUR PROJECTS */}
      <section className="bg-[#F7F7F8] border-y border-[#E5E7EB] py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl sm:text-4xl font-bold text-[#141414] text-balance">
                {t.sections.projectsTitle}
              </h2>
              <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
              <p className="mt-4 text-base text-[#52525B]">{t.sections.projectsSub}</p>
            </div>
            <button
              onClick={() => navigate('/projects')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D62828] hover:underline cursor-pointer whitespace-nowrap"
            >
              {t.actions.viewAllProjects} <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="mt-10 p-10 rounded-2xl bg-white border border-[#E5E7EB] text-center">
              <h3 className="text-lg font-semibold text-[#141414]">First project coming soon</h3>
              <p className="mt-2 text-sm text-[#52525B] max-w-lg mx-auto">
                Punarchakra is starting fresh from zero. Once an authorized admin publishes a drive, it appears here for anyone to join and share field photos.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => navigate('/projects')}
                  className="px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-sm font-semibold cursor-pointer"
                >
                  Open Projects
                </button>
                <a
                  href={buildWhatsAppUrl(
                    whatsappNumber || '',
                    'Hello Punarchakra! Please share updates on your first cleanup drive.'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#D62828] text-sm font-semibold text-[#141414]"
                >
                  <MessageCircle className="w-4 h-4 text-[#D62828]" /> Join WhatsApp Group
                </a>
              </div>
            </div>
          ) : (
            <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {projects.slice(0, 4).map((p) => {
                const pct = Math.min(100, Math.round((p.collectedKg / Math.max(1, p.goalKg)) * 100));
                return (
                  <button
                    key={p.id}
                    onClick={() => navigate(`/projects/${p.slug}`)}
                    className="group text-left bg-white border border-[#E5E7EB] hover:border-[#D62828] rounded-2xl overflow-hidden shadow-sm transition-all flex flex-col cursor-pointer"
                  >
                    <div className="h-44 overflow-hidden bg-[#F7F7F8]">
                      <img
                        src={p.coverImage}
                        alt={p.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <div className="text-xs text-[#71717A] flex items-center gap-1.5">
                        <span className="capitalize font-medium text-[#D62828]">{p.status}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateShort(p.eventDate)}</span>
                      </div>
                      <h3 className="text-base font-semibold text-[#141414] mt-2 line-clamp-2">
                        {lang === 'te' && p.titleTe ? p.titleTe : p.title}
                      </h3>
                      <p className="text-xs text-[#52525B] mt-1">{p.location}</p>
                      <div className="mt-auto pt-4">
                        <div className="flex justify-between text-xs text-[#52525B] mb-1.5 tabular-nums">
                          <span>{p.collectedKg.toLocaleString('en-IN')} kg</span>
                          <span>Goal {p.goalKg.toLocaleString('en-IN')} kg</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#F1F1F2] overflow-hidden">
                          <div className="h-full bg-[#D62828] rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* f. LIVE GALLERY (Auto-shows admin & team shared photos with details; clean plastic reference photos until uploaded) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-3xl sm:text-4xl font-bold text-[#141414] text-balance">
              {hasSharedPhotos ? 'Community & Field Gallery' : t.sections.galleryTitle}
            </h2>
            <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
            <p className="mt-4 text-base text-[#52525B]">
              {hasSharedPhotos
                ? 'Photos shared directly by our admin fellows, team leaders, and volunteer groups with project details.'
                : 'Reference photos of plastics and sorting — as soon as teams or admins share project photos, they automatically appear right here with details.'}
            </p>
          </div>
          {hasSharedPhotos && (
            <button
              onClick={() => navigate('/projects')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D62828] hover:underline cursor-pointer whitespace-nowrap"
            >
              View projects <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {hasSharedPhotos ? (
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {gallery.slice(0, 9).map((photo) => (
              <figure
                key={photo.id}
                onClick={() => setLightbox(photo)}
                className="group rounded-2xl overflow-hidden border border-[#E5E7EB] hover:border-[#D62828] bg-white shadow-sm cursor-pointer transition-colors"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#F7F7F8]">
                  <img
                    src={photo.imageData}
                    alt={photo.altText || photo.caption}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <figcaption className="p-4 space-y-1">
                  <div className="text-sm font-semibold text-[#141414] line-clamp-2">
                    {photo.caption}
                  </div>
                  <div className="text-xs text-[#52525B]">
                    {photo.photographer}
                    {photo.projectTitle ? ` · ${photo.projectTitle}` : ''}
                  </div>
                  <div className="text-xs text-[#71717A]">
                    {photo.createdAt ? formatDateShort(photo.createdAt) : photo.license}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {PLASTIC_SHOWCASE_FALLBACK.map((item) => (
              <figure
                key={item.src}
                className="rounded-2xl overflow-hidden border border-[#E5E7EB] bg-white"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#F8F8F9]">
                  <img
                    src={item.src}
                    alt={item.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <figcaption className="p-3.5">
                  <div className="text-sm font-semibold text-[#141414]">{item.title}</div>
                  <div className="text-xs text-[#71717A] mt-0.5 line-clamp-2">{item.caption}</div>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      {/* g. ABOUT US (SHORT) */}
      <section className="bg-[#F7F7F8] border-y border-[#E5E7EB] py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7">
            <h2 className="text-3xl sm:text-4xl font-bold text-[#141414]">
              {aboutPreview?.title || t.sections.aboutTitle}
            </h2>
            <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
            <p className="mt-5 text-base sm:text-lg text-[#374151] leading-relaxed max-w-2xl">
              {aboutPreview?.excerpt ||
                'Punarchakra connects neighborhoods, students, waste pickers, and certified recyclers so plastic stays in a clean circular loop instead of reaching rivers or dump yards.'}
            </p>
            <button
              onClick={() => navigate('/about')}
              className="mt-6 inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white border border-[#D62828] text-[#D62828] font-semibold text-sm hover:bg-[#FDECEC] cursor-pointer"
            >
              {t.sections.aboutBtn} <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="lg:col-span-5">
            <img
              src={IMAGES.pelletsProcess}
              alt="Clean recycled plastic resin pellets held in cupped hands"
              loading="lazy"
              referrerPolicy="no-referrer"
              className="w-full h-72 object-cover rounded-2xl border border-[#E5E7EB]"
            />
          </div>
        </div>
      </section>

      {/* h. ASK OUR AI GUIDE */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="text-center mb-8">
          <h2 className="text-3xl sm:text-4xl font-bold text-[#141414]">{t.sections.aiTitle}</h2>
          <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3 mx-auto" />
          <p className="mt-4 text-base text-[#52525B]">{t.sections.aiSub}</p>
        </div>
        <AiGuideBox lang={lang} navigate={navigate} compact />
      </section>

      {/* i. JOIN US / SUPPORT US / WHATSAPP */}
      <section className="bg-[#F7F7F8] border-t border-[#E5E7EB] py-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-[#141414]">
            {t.sections.finalCtaTitle}
          </h2>
          <p className="mt-4 text-base text-[#52525B] max-w-xl mx-auto">{t.sections.finalCtaSub}</p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={() => navigate('/join')}
              className="px-6 py-3.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white font-semibold cursor-pointer"
            >
              {t.hero.ctaJoin}
            </button>
            <button
              onClick={() => navigate('/funds')}
              className="px-6 py-3.5 rounded-xl bg-white hover:bg-[#FDECEC] text-[#D62828] border border-[#D62828] font-semibold cursor-pointer"
            >
              {t.hero.ctaSupport}
            </button>
            <a
              href={buildWhatsAppUrl(
                whatsappNumber || '',
                'Hello Punarchakra! I would like to join or support your next drive.'
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white border border-[#E5E7EB] hover:border-[#D62828] text-[#141414] font-semibold"
            >
              <MessageCircle className="w-4 h-4 text-[#D62828]" />
              {t.actions.whatsappHelp}
            </a>
          </div>
        </div>
      </section>

      {/* Lightbox Modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div className="max-w-4xl w-full bg-white rounded-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="relative bg-black">
              <img
                src={lightbox.imageData}
                alt={lightbox.altText || lightbox.caption}
                className="w-full max-h-[70vh] object-contain mx-auto"
              />
              <button
                onClick={() => setLightbox(null)}
                aria-label="Close photo"
                className="absolute top-3 right-3 p-2 rounded-full bg-white/90 text-[#141414] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[#141414]">{lightbox.caption}</p>
                {lightbox.projectTitle && (
                  <p className="text-xs text-[#D62828] mt-0.5">{lightbox.projectTitle}</p>
                )}
              </div>
              <span className="text-xs text-[#71717A] shrink-0">
                {lightbox.photographer} · {lightbox.createdAt ? formatDateShort(lightbox.createdAt) : lightbox.license}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
