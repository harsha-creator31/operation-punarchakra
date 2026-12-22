import React, { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import type { PlasticType } from '../types';
import type { Lang } from '../lib/i18n';
import { RESIN_IMAGES_BY_CODE, normalizeImageUrl } from '../lib/images';

/** Clean studio visual for #7 Other (Multi-layer wrappers & mixed films) */
const MultiLayerStudioGraphic: React.FC<{ className?: string }> = ({ className = 'w-full h-full' }) => (
  <div className={`${className} bg-[#F8F8F9] flex items-center justify-center p-4`}>
    <svg viewBox="0 0 280 200" className="w-full h-full max-w-[240px]" aria-hidden="true">
      <rect x="26" y="42" width="76" height="116" rx="8" fill="#E4E4E7" stroke="#D4D4D8" strokeWidth="1.5" />
      <rect x="26" y="42" width="76" height="16" rx="3" fill="#D4D4D8" />
      <rect x="26" y="142" width="76" height="16" rx="3" fill="#D4D4D8" />
      <line x1="36" y1="84" x2="92" y2="84" stroke="#A1A1AA" strokeWidth="2" strokeLinecap="round" />
      <line x1="44" y1="98" x2="84" y2="98" stroke="#A1A1AA" strokeWidth="2" strokeLinecap="round" />

      <rect x="102" y="28" width="84" height="132" rx="10" fill="#FFFFFF" stroke="#D62828" strokeWidth="1.5" />
      <path d="M102 44 L186 44" stroke="#D62828" strokeWidth="1.5" strokeDasharray="4 3" />
      <path d="M102 144 L186 144" stroke="#D62828" strokeWidth="1.5" strokeDasharray="4 3" />
      <rect x="116" y="62" width="56" height="10" rx="4" fill="#FDECEC" />
      <rect x="116" y="82" width="56" height="10" rx="4" fill="#E5E7EB" />
      <rect x="116" y="102" width="56" height="10" rx="4" fill="#D4D4D8" />
      <text x="144" y="132" textAnchor="middle" fill="#52525B" fontSize="10" fontWeight="600">
        MLP / Foil
      </text>

      <rect x="186" y="54" width="68" height="102" rx="8" fill="#F4F4F5" stroke="#D4D4D8" strokeWidth="1.5" />
      <path d="M196 86 Q220 74 244 86" fill="none" stroke="#A1A1AA" strokeWidth="2" strokeLinecap="round" />
      <path d="M196 106 Q220 94 244 106" fill="none" stroke="#A1A1AA" strokeWidth="2" strokeLinecap="round" />
      <path d="M196 126 Q220 114 244 126" fill="none" stroke="#A1A1AA" strokeWidth="2" strokeLinecap="round" />
    </svg>
  </div>
);

export const ResinVisual: React.FC<{
  resinCode: number;
  shortName: string;
  imageUrl?: string;
  className?: string;
}> = ({ resinCode, shortName, imageUrl, className = 'w-full h-full object-cover' }) => {
  const [failed, setFailed] = useState(false);
  const src = RESIN_IMAGES_BY_CODE[resinCode] || normalizeImageUrl(imageUrl) || '';

  if (resinCode === 7 || failed || !src) {
    return <MultiLayerStudioGraphic className={className} />;
  }

  return (
    <img
      src={src}
      alt={`Studio reference items for plastic code ${resinCode} (${shortName})`}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const ResinGrid: React.FC<{ plastics: PlasticType[]; lang: Lang }> = ({ plastics, lang }) => {
  const [selected, setSelected] = useState<PlasticType | null>(null);

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {plastics.map((p) => {
          const isHighHarm = p.harmLevel === 'High' || p.harmLevel === 'Very High';
          return (
            <button
              key={p.resinCode}
              onClick={() => setSelected(p)}
              className="group text-left bg-white border border-[#E5E7EB] hover:border-[#D62828] rounded-2xl overflow-hidden transition-all shadow-sm hover:shadow-md flex flex-col cursor-pointer"
            >
              <div className="relative h-44 overflow-hidden bg-[#F8F8F9]">
                <ResinVisual
                  resinCode={p.resinCode}
                  shortName={p.shortName}
                  imageUrl={p.imageUrl}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute top-3 left-3 w-10 h-10 rounded-xl bg-white/95 border border-[#E5E7EB] flex items-center justify-center shadow-sm">
                  <span className="text-base font-bold text-[#D62828] tabular-nums">
                    {p.resinCode}
                  </span>
                </div>
              </div>
              <div className="p-5 flex-1 flex flex-col">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#141414]">{p.shortName}</h3>
                  <span
                    className={`text-xs font-medium ${
                      p.recyclable === 'Yes' ? 'text-[#141414]' : 'text-[#D62828]'
                    }`}
                  >
                    {p.recyclable === 'Yes'
                      ? lang === 'te'
                        ? 'రీసైకిల్ అవుతుంది'
                        : 'Recyclable'
                      : p.recyclable === 'Limited'
                      ? lang === 'te'
                        ? 'పరిమితం'
                        : 'Limited'
                      : lang === 'te'
                      ? 'అరుదుగా'
                      : 'Rarely recycled'}
                  </span>
                </div>
                <p className="text-xs text-[#71717A] mt-0.5 line-clamp-1">
                  {lang === 'te' && p.fullNameTe ? p.fullNameTe : p.fullName}
                </p>
                <p className="text-sm text-[#52525B] mt-3 line-clamp-2 flex-1">
                  {lang === 'te' && p.usedForTe ? p.usedForTe : p.usedFor}
                </p>
                <div className="mt-4 pt-3 border-t border-[#F1F1F2] flex items-center justify-between text-xs">
                  <span className={isHighHarm ? 'text-[#D62828] font-medium' : 'text-[#52525B]'}>
                    Harm: {p.harmLevel}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[#D62828] font-semibold">
                    Steps <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Detail modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelected(null)}
              aria-label="Close modal"
              className="absolute top-5 right-5 p-2 rounded-lg border border-[#E5E7EB] text-[#52525B] hover:text-[#141414] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-4 pr-10">
              <div className="w-14 h-14 rounded-2xl bg-[#FDECEC] text-[#D62828] font-bold text-2xl flex items-center justify-center tabular-nums shrink-0">
                {selected.resinCode}
              </div>
              <div>
                <h3 className="text-2xl font-bold text-[#141414]">{selected.shortName}</h3>
                <p className="text-sm text-[#52525B]">
                  {lang === 'te' && selected.fullNameTe ? selected.fullNameTe : selected.fullName}
                </p>
              </div>
            </div>

            <div className="w-full h-56 rounded-xl mt-5 border border-[#E5E7EB] overflow-hidden bg-[#F8F8F9]">
              <ResinVisual
                resinCode={selected.resinCode}
                shortName={selected.shortName}
                imageUrl={selected.imageUrl}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="mt-6 space-y-4 text-sm leading-relaxed text-[#374151]">
              <div>
                <div className="font-semibold text-[#141414]">Common uses</div>
                <p className="mt-1">{lang === 'te' && selected.usedForTe ? selected.usedForTe : selected.usedFor}</p>
              </div>
              <div>
                <div className="font-semibold text-[#141414]">
                  Health & environment note ·{' '}
                  <span className="text-[#D62828]">{selected.harmLevel} harm</span>
                </div>
                <p className="mt-1">{lang === 'te' && selected.harmNoteTe ? selected.harmNoteTe : selected.harmNote}</p>
              </div>
              <div>
                <div className="font-semibold text-[#141414]">
                  Recyclable: {selected.recyclable}
                </div>
                <p className="mt-1">
                  {lang === 'te' && selected.howToRecycleTe ? selected.howToRecycleTe : selected.howToRecycle}
                </p>
              </div>
              <div>
                <div className="font-semibold text-[#141414]">What it becomes</div>
                <p className="mt-1">{lang === 'te' && selected.madeIntoTe ? selected.madeIntoTe : selected.madeInto}</p>
              </div>
              <div className="pt-2">
                <div className="font-semibold text-[#141414] mb-3">Recycling process steps</div>
                <div className="flex flex-wrap items-center gap-2">
                  {(selected.processStepsJson || []).map((step, i) => (
                    <React.Fragment key={step}>
                      <span className="text-xs font-medium px-3 py-1.5 rounded-lg bg-[#F7F7F8] border border-[#E5E7EB] text-[#141414]">
                        {i + 1}. {step}
                      </span>
                      {i < selected.processStepsJson.length - 1 && (
                        <ChevronRight className="w-3.5 h-3.5 text-[#D62828]" />
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
