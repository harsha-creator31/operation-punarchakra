import React, { useState } from 'react';
import { CheckCircle2, Mail, Phone, MapPin, MessageCircle } from 'lucide-react';
import { buildWhatsAppUrl, suggestEmailFix } from '../lib/utils';

export const ContactPage: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const orgEmail = String(settings?.['contactEmail'] || 'hello@punarchakra.org');
  const rawOrgPhone = String(settings?.['contactPhone'] || '').trim();
  const orgPhone = !rawOrgPhone || rawOrgPhone === '+91 90000 00000' ? '+91 76010 18477' : rawOrgPhone;
  const orgAddress = String(settings?.['address'] || 'Banjara Hills, Hyderabad, Telangana 500034, India');
  const whatsappNumber = String(settings?.['whatsappGroupUrl'] || settings?.['whatsappNumber'] || '');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, subject, message }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send message.');
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <h1 className="text-3xl sm:text-4xl font-bold text-[#141414]">Contact Punarchakra</h1>
      <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
      <p className="mt-4 text-base text-[#52525B] max-w-xl">
        Suggest a cleanup site, request a school workshop, or partner as a recycler.
      </p>

      <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7">
          {sent ? (
            <div className="p-8 rounded-2xl bg-white border border-[#D62828] text-center">
              <CheckCircle2 className="w-11 h-11 text-[#D62828] mx-auto" />
              <h2 className="text-2xl font-bold text-[#141414] mt-3">Message sent</h2>
              <p className="text-sm text-[#52525B] mt-2">Our team reads every message and replies within 24 hours.</p>
            </div>
          ) : (
            <form onSubmit={submit} className="p-6 sm:p-8 rounded-2xl bg-white border border-[#E5E7EB] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  className="px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
              </div>
              <div>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setEmailHint(suggestEmailFix(e.target.value));
                  }}
                  placeholder="Email address"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
                {emailHint && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(emailHint);
                      setEmailHint(null);
                    }}
                    className="mt-1 text-xs text-[#D62828] hover:underline cursor-pointer"
                  >
                    Did you mean {emailHint}?
                  </button>
                )}
              </div>
              <input
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Subject (e.g., School workshop in Warangal)"
                className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
              />
              <textarea
                required
                rows={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell us how we can help…"
                className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
              />
              {error && <div className="p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">{error}</div>}
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-3 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white font-semibold cursor-pointer"
              >
                {loading ? 'Sending…' : 'Send message'}
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="p-6 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-4 text-sm text-[#374151]">
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-[#D62828] mt-0.5" />
              <a href={`mailto:${orgEmail}`} className="hover:text-[#D62828] transition-colors break-all">{orgEmail}</a>
            </div>
            <div className="flex items-start gap-3">
              <Phone className="w-4 h-4 text-[#D62828] mt-0.5" />
              <a href={`tel:${orgPhone.replace(/[^\d+]/g, '')}`} className="hover:text-[#D62828] transition-colors">{orgPhone}</a>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#D62828] mt-0.5" />
              <span>{orgAddress}</span>
            </div>
            <a
              href={buildWhatsAppUrl(whatsappNumber, 'Hello Punarchakra!')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D62828] text-white text-sm font-semibold"
            >
              <MessageCircle className="w-4 h-4" /> Chat on WhatsApp
            </a>
          </div>
          <div className="rounded-2xl overflow-hidden border border-[#E5E7EB] bg-[#F7F7F8] h-56 flex flex-col items-center justify-center p-6 text-center">
            <MapPin className="w-8 h-8 text-[#D62828]" />
            <div className="mt-2 font-semibold text-[#141414]">Hyderabad Hub</div>
            <div className="text-xs text-[#52525B] mt-1">{orgAddress}</div>
            <a
              href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(orgAddress)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 text-xs font-semibold text-[#D62828] hover:underline"
            >
              Open map directions
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export const PrivacyPage: React.FC<{ settings?: Record<string, unknown> }> = ({ settings }) => {
  const contactEmail = String(settings?.['contactEmail'] || '').trim() || 'hello@punarchakra.org';
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 about-prose">
      <h1 className="text-3xl sm:text-4xl font-bold text-[#141414]">Privacy Policy</h1>
      <p className="mt-4">Punarchakra collects only the minimum information needed to organize cleanup teams, moderate project photos, and issue donation receipts.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Team form details: name, phone, email, and member age group solely for coordinating drives.</li>
        <li>Uploaded photos: location metadata (EXIF/GPS) is stripped on your device before upload.</li>
        <li>Scan to Check photos: analyzed once by AI and never stored.</li>
        <li>Donor wall: optional, showing only your display name and amount if you opt in.</li>
      </ul>
      <h2>Minors under 18</h2>
      <p>Volunteers under 18 require recorded parent or guardian consent before participating in field drives.</p>
      <h2>Request data deletion</h2>
      <p>Email {contactEmail} or message our WhatsApp helpdesk to request removal of your team or contact details at any time.</p>
    </div>
  );
};

export const TermsPage: React.FC = () => (
  <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 about-prose">
    <h1 className="text-3xl sm:text-4xl font-bold text-[#141414]">Terms of Use</h1>
    <p className="mt-4">By participating in Punarchakra projects or using this platform, you agree to follow safe community cleanup guidelines.</p>
    <h2>Safety & conduct</h2>
    <ul>
      <li>Wear gloves and closed footwear at all field drives.</li>
      <li>Never collect medical waste, broken glass, or chemical containers.</li>
      <li>Never burn plastic waste.</li>
    </ul>
    <h2>Scrap prices & AI answers</h2>
    <p>Recycled scrap prices are regional estimates that vary by city and quality. AI guide answers cite verified sources and do not constitute medical or legal advice.</p>
  </div>
);
