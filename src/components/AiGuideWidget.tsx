import React, { useState, useRef } from 'react';
import { Send, Mic, ImagePlus, ThumbsUp, ThumbsDown, ExternalLink, X } from 'lucide-react';
import type { Lang } from '../lib/i18n';
import { compressAndStripImage } from '../lib/utils';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: Array<{ title: string; organization: string; url: string }>;
  toolsUsed?: string[];
  questionRef?: string;
  voted?: boolean;
  previewImage?: string;
}

export const AiGuideBox: React.FC<{
  lang: Lang;
  navigate: (to: string) => void;
  compact?: boolean;
}> = ({ lang, navigate, compact = false }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text:
        lang === 'te'
          ? 'నమస్కారం! నేను పునర్చక్ర లైవ్ డేటాబేస్‌కు కనెక్ట్ అయ్యాను. మా గ్రూప్ వివరాలు, ప్రాజెక్టులు, లైవ్ గణాంకాలు, ప్లాస్టిక్ ధరలు, 7 రెసిన్ కోడ్‌లు లేదా నిధుల గురించి నన్ను అడగండి.'
          : 'Hello! I am connected to Punarchakra’s live tools. Ask me about our group details, live statistics, projects, scrap prices, the 7 plastic codes, funds, or how to join.',
    },
  ]);
  const [input, setInput] = useState('');
  const [imageData, setImageData] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const suggestions =
    lang === 'te'
      ? ['PET సీసా ఎలా రీసైకిల్ చేయాలి?', 'పునర్చక్ర ప్రాజెక్టులో ఎలా చేరాలి?', 'ప్రపంచంలో ఎంత ప్లాస్టిక్ రీసైకిల్ అవుతుంది?']
      : [
          'How do I prepare a PET bottle?',
          'How much global plastic is recycled?',
          'How do I join a cleanup team?',
        ];

  const handleVoice = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError('Voice input is not supported in this browser.');
      return;
    }
    const rec = new SpeechRec() as {
      lang: string;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      start: () => void;
    };
    rec.lang = lang === 'te' ? 'te-IN' : 'en-IN';
    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript || '';
      if (text) setInput(text);
    };
    rec.start();
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressAndStripImage(file, 960, 0.8);
      setImageData(dataUrl);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid photo.');
    }
  };

  const sendQuestion = async (overrideText?: string) => {
    const q = (overrideText ?? input).trim();
    if (!q && !imageData) return;
    const questionText = q || 'What plastic item is this and how should I recycle it?';

    setError('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: questionText,
      previewImage: imageData || undefined,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    const currentImg = imageData;
    setImageData(null);
    setLoading(true);

    try {
      const res = await fetch('/api/ai/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: questionText,
          language: lang,
          imageDataUrl: currentImg || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not reach AI guide.');

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: data.answer,
          citations: data.citations || [],
          toolsUsed: data.toolsUsed || [],
          questionRef: questionText,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  const sendFeedback = async (msg: ChatMessage, helpful: boolean) => {
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, voted: true } : m)));
    try {
      await fetch('/api/ai/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: msg.questionRef || '',
          answerSnippet: msg.text.slice(0, 300),
          helpful,
          language: lang,
        }),
      });
    } catch {
      // silent feedback failure
    }
  };

  return (
    <div className="bg-white border border-[#E5E7EB] rounded-2xl shadow-sm overflow-hidden flex flex-col">
      {/* Message thread */}
      <div
        className={`p-5 sm:p-6 space-y-4 overflow-y-auto ${compact ? 'h-80' : 'h-96'}`}
        aria-live="polite"
      >
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#D62828] text-white'
                  : 'bg-[#F7F7F8] text-[#141414] border border-[#E5E7EB]'
              }`}
            >
              {m.previewImage && (
                <img
                  src={m.previewImage}
                  alt="Uploaded plastic item"
                  className="w-40 h-28 object-cover rounded-lg mb-2"
                />
              )}
              <p className="whitespace-pre-wrap">{m.text}</p>

              {m.toolsUsed && m.toolsUsed.length > 0 && (
                <div className="mt-2.5 text-[11px] text-[#71717A]">
                  Checked: {m.toolsUsed.join(' · ')}
                </div>
              )}

              {m.citations && m.citations.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-[#E5E7EB] space-y-1">
                  <div className="text-[11px] font-semibold text-[#52525B]">Sources</div>
                  {m.citations.map((c, idx) =>
                    c.url.startsWith('/') ? (
                      <button
                        key={idx}
                        onClick={() => navigate(c.url)}
                        className="block text-left text-xs text-[#D62828] hover:underline cursor-pointer"
                      >
                        {c.title} · {c.organization}
                      </button>
                    ) : (
                      <a
                        key={idx}
                        href={c.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 mr-3 text-xs text-[#D62828] hover:underline"
                      >
                        {c.organization} <ExternalLink className="w-3 h-3" />
                      </a>
                    )
                  )}
                </div>
              )}

              {m.role === 'assistant' && m.id !== 'welcome' && (
                <div className="mt-2.5 flex items-center gap-2 text-xs text-[#71717A]">
                  {m.voted ? (
                    <span>Thanks for your feedback.</span>
                  ) : (
                    <>
                      <span>Helpful?</span>
                      <button
                        onClick={() => sendFeedback(m, true)}
                        className="p-1 hover:text-[#141414] cursor-pointer"
                        aria-label="Helpful"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => sendFeedback(m, false)}
                        className="p-1 hover:text-[#D62828] cursor-pointer"
                        aria-label="Not helpful"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="text-sm text-[#71717A]">Searching verified sources…</div>
        )}
      </div>

      {/* Quick suggestions */}
      <div className="px-5 pb-3 flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <button
            key={s}
            onClick={() => sendQuestion(s)}
            className="text-xs px-3 py-1.5 rounded-lg border border-[#E5E7EB] text-[#52525B] hover:border-[#D62828] hover:text-[#D62828] transition-colors cursor-pointer"
          >
            {s}
          </button>
        ))}
      </div>

      {error && (
        <div className="mx-5 mb-2 px-3 py-2 text-xs text-[#B01E1E] bg-[#FDECEC] rounded-lg">
          {error}
        </div>
      )}

      {imageData && (
        <div className="mx-5 mb-2 flex items-center gap-3 p-2 rounded-lg bg-[#F7F7F8] border border-[#E5E7EB]">
          <img src={imageData} alt="Ready to attach" className="w-12 h-12 rounded object-cover" />
          <span className="text-xs text-[#52525B] flex-1">Photo attached (location data stripped)</span>
          <button onClick={() => setImageData(null)} className="text-[#52525B] hover:text-[#141414]" aria-label="Remove image">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion();
        }}
        className="p-3 sm:p-4 border-t border-[#E5E7EB] flex items-center gap-2 bg-white"
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleImagePick}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="p-2.5 rounded-xl border border-[#E5E7EB] text-[#52525B] hover:text-[#D62828] hover:border-[#D62828] cursor-pointer"
          aria-label="Attach photo"
        >
          <ImagePlus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleVoice}
          className="p-2.5 rounded-xl border border-[#E5E7EB] text-[#52525B] hover:text-[#D62828] hover:border-[#D62828] cursor-pointer"
          aria-label="Voice input"
        >
          <Mic className="w-4 h-4" />
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            lang === 'te'
              ? 'ప్లాస్టిక్ లేదా ప్రాజెక్టు గురించి అడగండి…'
              : 'Ask about plastic, recycling, or Punarchakra…'
          }
          className="flex-1 min-w-0 px-3.5 py-2.5 text-sm rounded-xl border border-[#E5E7EB] focus:border-[#D62828] focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{lang === 'te' ? 'పంపు' : 'Ask'}</span>
        </button>
      </form>
    </div>
  );
};
