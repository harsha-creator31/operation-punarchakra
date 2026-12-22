import React, { useEffect, useMemo, useState } from 'react';
import { Share2, ChevronDown, Check } from 'lucide-react';
import type { Lang } from '../lib/i18n';
import type { AboutPageData } from '../types';
import { extractHeadingsFromHtml, formatDateShort } from '../lib/utils';

export const AboutPage: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [page, setPage] = useState<AboutPageData | null>(null);
  const [fellBack, setFellBack] = useState(false);
  const [openFaq, setOpenFaq] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`/api/about?lang=${lang}`)
      .then((r) => r.json())
      .then((d) => {
        setPage(d.page || null);
        setFellBack(Boolean(d.fellBackToEnglish));
        if (d.page?.title) {
          document.title = d.page.seoTitle || `${d.page.title} – Punarchakra`;
        }
      })
      .catch(() => undefined);
  }, [lang]);

  const toc = useMemo(() => (page ? extractHeadingsFromHtml(page.contentHtml) : []), [page]);

  const handleShare = async () => {
    const shareData = { title: page?.title || 'About Punarchakra', url: window.location.href };
    if (navigator.share) {
      await navigator.share(shareData).catch(() => undefined);
    } else {
      await navigator.clipboard.writeText(window.location.href).catch(() => undefined);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  if (!page) {
    return <div className="max-w-5xl mx-auto px-4 py-20 text-sm text-[#71717A]">Loading story…</div>;
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
        {/* Main article */}
        <article className="lg:col-span-8">
          {fellBack && (
            <div className="mb-6 p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">
              Telugu version is being updated — displaying the English version below.
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-3xl sm:text-5xl font-bold text-[#141414]">{page.title}</h1>
              <p className="mt-2 text-xs text-[#71717A]">
                Last updated {formatDateShort(page.publishedAt || page.updatedAt)}
              </p>
            </div>
            <button
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E5E7EB] hover:border-[#D62828] text-sm font-medium text-[#141414] cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-[#D62828]" /> : <Share2 className="w-4 h-4" />}
              {copied ? 'Link copied' : 'Share'}
            </button>
          </div>

          <div
            className="about-prose mt-8"
            // Content is sanitized server-side via sanitize-html before storage and publish
            dangerouslySetInnerHTML={{ __html: page.contentHtml }}
          />

          {/* Expandable FAQ Block */}
          {page.faqJson && page.faqJson.length > 0 && (
            <section id="faq" className="mt-14 pt-8 border-t border-[#E5E7EB]">
              <h2 className="text-2xl font-bold text-[#141414] mb-6">
                {lang === 'te' ? 'తరచుగా అడిగే ప్రశ్నలు' : 'Frequently Asked Questions'}
              </h2>
              <div className="space-y-3">
                {page.faqJson.map((item) => {
                  const isOpen = openFaq === item.id;
                  return (
                    <div key={item.id} className="border border-[#E5E7EB] rounded-2xl bg-white overflow-hidden">
                      <button
                        onClick={() => setOpenFaq(isOpen ? null : item.id)}
                        className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 font-semibold text-[#141414] cursor-pointer"
                        aria-expanded={isOpen}
                      >
                        <span>{item.question}</span>
                        <ChevronDown
                          className={`w-4 h-4 text-[#D62828] shrink-0 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-5 pb-5 text-sm text-[#52525B] leading-relaxed">
                          {item.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </article>

        {/* Auto-generated Side Table of Contents */}
        <aside className="lg:col-span-4 hidden lg:block">
          <div className="sticky top-24 p-6 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB]">
            <div className="text-xs font-semibold text-[#141414] mb-3">On this page</div>
            <nav className="space-y-2 text-sm">
              {toc.map((h) => (
                <a
                  key={h.id}
                  href={`#${h.id}`}
                  className={`block text-[#52525B] hover:text-[#D62828] transition-colors ${
                    h.level === 3 ? 'pl-4 text-xs' : ''
                  }`}
                >
                  {h.text}
                </a>
              ))}
              {page.faqJson && page.faqJson.length > 0 && (
                <a href="#faq" className="block text-[#52525B] hover:text-[#D62828] transition-colors">
                  Frequently Asked Questions
                </a>
              )}
            </nav>
          </div>
        </aside>
      </div>
    </div>
  );
};
