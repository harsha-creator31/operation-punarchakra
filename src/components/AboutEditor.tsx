import React, { useEffect, useState, useRef } from 'react';
import {
  Save,
  Send,
  Eye,
  Edit3,
  History,
  Plus,
  Trash2,
  Bold,
  Italic,
  List,
  ListOrdered,
  Quote,
  Link as LinkIcon,
  Image as ImageIcon,
  Minus,
  Youtube,
  MousePointerClick,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatDateShort } from '../lib/utils';
import type { FaqItem } from '../types';

const SECTION_TEMPLATES = [
  {
    label: 'Who we are',
    html: `\n<h2 id="who-we-are">Who we are</h2>\n<p>Write a short, warm introduction to Punarchakra and what your local teams do.</p>\n`,
  },
  {
    label: 'Why we started',
    html: `\n<h2 id="why-we-started">Why we started</h2>\n<p>Explain the plastic challenge you saw in your city and why action matters now.</p>\n`,
  },
  {
    label: 'Our mission and vision',
    html: `\n<h2 id="mission-vision">Our mission and vision</h2>\n<ul><li><strong>Mission:</strong> Keep recyclable plastic in use and out of rivers.</li><li><strong>Vision:</strong> Clean waterways and dignified recycling livelihoods.</li></ul>\n`,
  },
  {
    label: 'How the website works',
    html: `\n<h2 id="how-website-works">How the website works</h2>\n<ul><li><strong>Visitors:</strong> Explore 7 resin codes, stats, prices, and our AI guide.</li><li><strong>Volunteers:</strong> Join or form a team with no login required.</li></ul>\n`,
  },
  {
    label: 'How a project runs',
    html: `\n<h2 id="how-project-runs">How a project runs, step by step</h2>\n<ol><li>Identify a site</li><li>Publish project & WhatsApp link</li><li>Teams join online</li><li>Collect, sort & weigh</li><li>Upload photos for review</li><li>Record final recycled weight</li></ol>\n`,
  },
  {
    label: 'How we use donations',
    html: `\n<h2 id="how-donations-used">How we use donations</h2>\n<p>Share exactly how every rupee supports cleanups, sorting bins, transport, and awareness camps.</p>\n`,
  },
  {
    label: 'Our team and partners',
    html: `\n<h2 id="team-partners">Our team and partners</h2>\n<p>List your volunteer coordinators, school partners, and certified recyclers.</p>\n`,
  },
  {
    label: 'Our rules and safety',
    html: `\n<h2 id="rules-safety">Our rules and safety</h2>\n<ul><li>Always wear gloves and closed footwear.</li><li>Volunteers under 18 require parent consent.</li><li>Never burn plastic.</li></ul>\n`,
  },
];

export const AboutEditor: React.FC = () => {
  const [lang, setLang] = useState<'en' | 'te'>('en');
  const [title, setTitle] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [shareImage, setShareImage] = useState('');
  const [revisions, setRevisions] = useState<
    Array<{ id: number; title: string; savedBy: string; createdAt: string }>
  >([]);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [showHistory, setShowHistory] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const loadLang = async (target: 'en' | 'te') => {
    setLoaded(false);
    setStatusMsg('');
    try {
      const res = await authFetch(`/api/admin/about?lang=${target}`);
      const d = await res.json();
      const page = d.page;
      setTitle(page?.draftTitle || page?.title || (target === 'te' ? 'పునర్చక్ర గురించి' : 'About Punarchakra'));
      setContentHtml(page?.draftContentHtml || page?.contentHtml || '');
      setFaqs(page?.draftFaqJson || page?.faqJson || []);
      setSeoTitle(page?.seoTitle || '');
      setSeoDescription(page?.seoDescription || '');
      setShareImage(page?.shareImage || '');
      setRevisions(d.revisions || []);
      setLoaded(true);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not load About content.');
    }
  };

  useEffect(() => {
    loadLang(lang);
  }, [lang]);

  // Autosave draft every 30s if loaded
  useEffect(() => {
    if (!loaded || !title.trim()) return;
    const timer = window.setTimeout(() => {
      authFetch('/api/admin/about/draft', {
        method: 'POST',
        body: JSON.stringify({ language: lang, title, contentHtml, faqJson: faqs, seoTitle, seoDescription, shareImage }),
      })
        .then((r) => (r.ok ? setStatusMsg(`Draft autosaved at ${new Date().toLocaleTimeString()}`) : null))
        .catch(() => undefined);
    }, 30000);
    return () => window.clearTimeout(timer);
  }, [loaded, lang, title, contentHtml, faqs, seoTitle, seoDescription, shareImage]);

  const insertSnippet = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setContentHtml((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = contentHtml.slice(0, start) + snippet + contentHtml.slice(end);
    setContentHtml(next);
  };

  const wrapSelection = (before: string, after: string, fallback: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = contentHtml.slice(start, end) || fallback;
    setContentHtml(contentHtml.slice(0, start) + before + selected + after + contentHtml.slice(end));
  };

  const saveDraft = async () => {
    setBusy(true);
    try {
      const res = await authFetch('/api/admin/about/draft', {
        method: 'POST',
        body: JSON.stringify({ language: lang, title, contentHtml, faqJson: faqs, seoTitle, seoDescription, shareImage }),
      });
      if (!res.ok) throw new Error('Failed to save draft.');
      setStatusMsg('Draft saved.');
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    setBusy(true);
    try {
      const res = await authFetch('/api/admin/about/publish', {
        method: 'POST',
        body: JSON.stringify({ language: lang, title, contentHtml, faqJson: faqs, seoTitle, seoDescription, shareImage }),
      });
      if (!res.ok) throw new Error('Failed to publish.');
      setStatusMsg(`Published live (${lang.toUpperCase()})!`);
      loadLang(lang);
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Publish failed.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async (revId: number) => {
    const res = await authFetch(`/api/admin/about/restore/${revId}`, { method: 'POST' });
    if (res.ok) {
      setStatusMsg(`Restored revision #${revId}.`);
      setShowHistory(false);
      loadLang(lang);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]">
          {(['en', 'te'] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              className={`px-4 py-1.5 text-sm font-medium rounded-lg cursor-pointer ${
                lang === l ? 'bg-white text-[#D62828] shadow-sm' : 'text-[#52525B]'
              }`}
            >
              {l === 'en' ? 'English' : 'Telugu (తెలుగు)'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setMode(mode === 'edit' ? 'preview' : 'edit')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[#E5E7EB] hover:border-[#D62828] cursor-pointer"
          >
            {mode === 'edit' ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
            {mode === 'edit' ? 'Live preview' : 'Back to editor'}
          </button>
          <button
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border border-[#E5E7EB] hover:border-[#D62828] cursor-pointer"
          >
            <History className="w-3.5 h-3.5" /> History ({revisions.length})
          </button>
          <button
            disabled={busy}
            onClick={saveDraft}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#D62828] text-[#D62828] hover:bg-[#FDECEC] cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" /> Save draft
          </button>
          <button
            disabled={busy}
            onClick={publish}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" /> Publish
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="px-4 py-2 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] text-xs text-[#52525B]">
          {statusMsg}
        </div>
      )}

      {showHistory && (
        <div className="p-4 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-2">
          <div className="text-xs font-semibold text-[#141414]">Published Version History</div>
          {revisions.length === 0 ? (
            <p className="text-xs text-[#71717A]">No prior revisions yet.</p>
          ) : (
            revisions.map((rev) => (
              <div key={rev.id} className="flex items-center justify-between text-xs py-2 border-b border-[#E5E7EB] last:border-0">
                <div>
                  <span className="font-medium text-[#141414]">{rev.title}</span>
                  <span className="text-[#71717A]"> · {rev.savedBy} · {formatDateShort(rev.createdAt)}</span>
                </div>
                <button
                  onClick={() => restore(rev.id)}
                  className="text-[#D62828] font-semibold hover:underline cursor-pointer"
                >
                  Restore
                </button>
              </div>
            ))
          )}
        </div>
      )}

      <div className="space-y-4 bg-white p-6 rounded-2xl border border-[#E5E7EB]">
        <div>
          <label className="block text-xs font-semibold text-[#52525B] mb-1">Page Title</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-lg font-semibold"
          />
        </div>

        {/* Ready-made section templates */}
        <div>
          <div className="text-xs font-semibold text-[#52525B] mb-2">Drop in a ready-made section template</div>
          <div className="flex flex-wrap gap-1.5">
            {SECTION_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => insertSnippet(tpl.html)}
                className="px-2.5 py-1 text-xs rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] hover:border-[#D62828] hover:text-[#D62828] cursor-pointer"
              >
                + {tpl.label}
              </button>
            ))}
          </div>
        </div>

        {mode === 'edit' ? (
          <div>
            {/* Formatting toolbar */}
            <div className="flex flex-wrap gap-1 p-2 rounded-t-xl bg-[#F7F7F8] border border-b-0 border-[#E5E7EB]">
              <button type="button" onClick={() => wrapSelection('<h2 id="section">', '</h2>', 'Section heading')} className="px-2 py-1 text-xs font-bold rounded hover:bg-white cursor-pointer">H2</button>
              <button type="button" onClick={() => wrapSelection('<h3 id="sub">', '</h3>', 'Subheading')} className="px-2 py-1 text-xs font-bold rounded hover:bg-white cursor-pointer">H3</button>
              <button type="button" onClick={() => wrapSelection('<strong>', '</strong>', 'bold text')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="Bold"><Bold className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => wrapSelection('<em>', '</em>', 'italic text')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="Italic"><Italic className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => insertSnippet('\n<ul>\n  <li>Item one</li>\n  <li>Item two</li>\n</ul>\n')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="Bullets"><List className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => insertSnippet('\n<ol>\n  <li>Step one</li>\n  <li>Step two</li>\n</ol>\n')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="Numbered"><ListOrdered className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => wrapSelection('<blockquote>', '</blockquote>', 'Short inspiring quote')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="Quote"><Quote className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => insertSnippet('<a href="/join">Link label</a>')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="Link"><LinkIcon className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => insertSnippet('<a href="/join" data-btn="true">Join a project</a>')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="Button"><MousePointerClick className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => insertSnippet('\n<figure><img src="https://..." alt="Photo description" /><figcaption>Photo caption</figcaption></figure>\n')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="Image with caption"><ImageIcon className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => insertSnippet('\n<iframe src="https://www.youtube-nocookie.com/embed/VIDEO_ID" title="Video" allowfullscreen></iframe>\n')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="YouTube embed"><Youtube className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => insertSnippet('\n<hr />\n')} className="p-1.5 rounded hover:bg-white cursor-pointer" title="Divider"><Minus className="w-3.5 h-3.5" /></button>
            </div>
            <textarea
              ref={textareaRef}
              rows={15}
              value={contentHtml}
              onChange={(e) => setContentHtml(e.target.value)}
              className="w-full p-4 rounded-b-xl border border-[#E5E7EB] font-mono text-xs leading-relaxed focus:border-[#D62828] focus:outline-none"
            />
            <p className="text-[11px] text-[#71717A] mt-1">
              Content is automatically sanitized for safety (no scripts) before saving and publishing.
            </p>
          </div>
        ) : (
          <div className="p-6 rounded-xl border border-[#E5E7EB] bg-white">
            <h1 className="text-3xl font-bold text-[#141414]">{title}</h1>
            <div
              className="about-prose mt-4"
              dangerouslySetInnerHTML={{
                __html: contentHtml
                  .replace(/<script[\s\S]*?<\/script>/gi, '')
                  .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
                  .replace(/javascript:/gi, '#'),
              }}
            />
          </div>
        )}
      </div>

      {/* FAQ Editor */}
      <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-[#141414]">FAQ Block</h3>
          <button
            type="button"
            onClick={() =>
              setFaqs((prev) => [...prev, { id: `faq-${Date.now()}`, question: '', answer: '' }])
            }
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#D62828] hover:underline cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add question
          </button>
        </div>
        {faqs.map((f, idx) => (
          <div key={f.id} className="p-4 rounded-xl bg-[#F7F7F8] space-y-2 relative">
            <input
              placeholder="Question"
              value={f.question}
              onChange={(e) =>
                setFaqs((prev) => prev.map((x, i) => (i === idx ? { ...x, question: e.target.value } : x)))
              }
              className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white text-sm font-medium pr-10"
            />
            <textarea
              rows={2}
              placeholder="Answer"
              value={f.answer}
              onChange={(e) =>
                setFaqs((prev) => prev.map((x, i) => (i === idx ? { ...x, answer: e.target.value } : x)))
              }
              className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white text-sm"
            />
            <button
              type="button"
              onClick={() => setFaqs((prev) => prev.filter((_, i) => i !== idx))}
              className="absolute top-4 right-4 text-[#71717A] hover:text-[#D62828] cursor-pointer"
              aria-label="Delete FAQ"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* SEO fields */}
      <div className="bg-white p-6 rounded-2xl border border-[#E5E7EB] grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-[#52525B] mb-1">SEO Title</label>
          <input
            value={seoTitle}
            onChange={(e) => setSeoTitle(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#52525B] mb-1">Share Image URL</label>
          <input
            value={shareImage}
            onChange={(e) => setShareImage(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-[#52525B] mb-1">SEO Description</label>
          <input
            value={seoDescription}
            onChange={(e) => setSeoDescription(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm"
          />
        </div>
      </div>
    </div>
  );
};
