import React, { useEffect, useState } from 'react';
import { Menu, X, Download, MessageCircle, Globe, WifiOff, Settings } from 'lucide-react';
import { COPY, type Lang } from '../lib/i18n';
import { IMAGE_CREDITS } from '../lib/images';
import { buildWhatsAppUrl } from '../lib/utils';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';
import { getAdminSession, subscribeAdminSession } from '../lib/firebase';

interface HeaderProps {
  lang: Lang;
  onToggleLang: () => void;
  path: string;
  navigate: (to: string) => void;
}

export const Header: React.FC<HeaderProps> = ({ lang, onToggleLang, path, navigate }) => {
  const t = COPY[lang];
  const [menuOpen, setMenuOpen] = useState(false);

  // Strict 3-zone Top Bar Contract: [Brand] — [5 single-line links] — [1 primary action]
  const navLinks = [
    { label: t.nav.home, to: '/' },
    { label: t.nav.projects, to: '/projects' },
    { label: t.nav.plastic, to: '/plastic' },
    { label: t.nav.funds, to: '/funds' },
    { label: t.nav.about, to: '/about' },
  ];

  const handleNav = (to: string) => {
    setMenuOpen(false);
    navigate(to);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#E5E7EB]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          onClick={() => handleNav('/')}
          className="text-xl font-bold tracking-tight text-[#141414] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 192 192"
            aria-hidden="true"
            className="shrink-0"
          >
            <circle
              cx="96"
              cy="96"
              r="60"
              fill="none"
              stroke="#D62828"
              strokeWidth="18"
              strokeLinecap="round"
              strokeDasharray="96 30"
            />
          </svg>
          {t.brand}
        </button>

        {/* Zone 2: Clean Typography Nav Links */}
        <nav className="hidden md:flex items-center gap-6" aria-label="Main navigation">
          {navLinks.map((item) => {
            const active =
              item.to === '/' ? path === '/' : path === item.to || path.startsWith(item.to + '/');
            return (
              <button
                key={item.to}
                onClick={() => handleNav(item.to)}
                className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 cursor-pointer transition-colors border-b-2 ${
                  active
                    ? 'text-[#D62828] border-[#D62828]'
                    : 'text-[#52525B] border-transparent hover:text-[#141414] hover:border-[#E5E7EB]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Settings Symbol (Admin Portal) + 1 Primary Action + Mobile Menu Trigger */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={() => handleNav('/admin')}
            aria-label="Admin Portal & Settings"
            title="Admin Portal & Settings"
            className="hidden sm:inline-flex items-center justify-center w-10 h-10 text-[#52525B] hover:text-[#D62828] border border-[#E5E7EB] hover:border-[#D62828] rounded-xl transition-colors shrink-0 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleNav('/join')}
            className="hidden sm:inline-flex items-center justify-center px-5 py-2 text-sm font-semibold text-white bg-[#D62828] hover:bg-[#B01E1E] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.nav.join}
          </button>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#E5E7EB] text-[#141414]"
            aria-label="Toggle menu"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="md:hidden border-t border-[#E5E7EB] bg-white px-4 py-4 space-y-2">
          {navLinks.map((item) => (
            <button
              key={item.to}
              onClick={() => handleNav(item.to)}
              className={`block w-full text-left px-3 py-2.5 rounded-lg text-base font-medium ${
                path === item.to ? 'text-[#D62828] bg-[#FDECEC]' : 'text-[#141414] hover:bg-[#F7F7F8]'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            onClick={() => handleNav('/join')}
            className="block w-full text-center px-4 py-3 mt-2 rounded-xl text-base font-semibold text-white bg-[#D62828]"
          >
            {t.hero.ctaJoin}
          </button>
          <button
            onClick={() => handleNav('/admin')}
            className="flex items-center justify-center gap-2 w-full px-3 py-2.5 rounded-lg text-sm font-semibold text-[#D62828] border border-[#D62828]/40 bg-[#FDECEC]/40"
          >
            <Settings className="w-4 h-4" />
            Admin Portal & Settings
          </button>
          <button
            onClick={() => {
              onToggleLang();
              setMenuOpen(false);
            }}
            className="flex items-center gap-2 w-full px-3 py-2.5 rounded-lg text-sm font-medium text-[#52525B] border border-[#E5E7EB]"
          >
            <Globe className="w-4 h-4" />
            {lang === 'en' ? 'Switch to తెలుగు' : 'Switch to English'}
          </button>
        </div>
      )}
    </header>
  );
};

interface FooterProps {
  lang: Lang;
  onToggleLang: () => void;
  navigate: (to: string) => void;
  settings?: Record<string, unknown>;
}

export const Footer: React.FC<FooterProps> = ({ lang, onToggleLang, navigate, settings }) => {
  const t = COPY[lang];
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showCredits, setShowCredits] = useState(false);
  const [showIOS, setShowIOS] = useState(false);
  const [isAdmin, setIsAdmin] = useState(() => Boolean(getAdminSession().token));

  useEffect(() => {
    return subscribeAdminSession(() => {
      setIsAdmin(Boolean(getAdminSession().token));
    });
  }, []);

  const email = String(settings?.['contactEmail'] || '').trim() || 'hello@punarchakra.org';
  const rawPhone = String(settings?.['contactPhone'] || '').trim();
  const phone = !rawPhone || rawPhone === '+91 90000 00000' ? '+91 76010 18477' : rawPhone;
  const whatsappNumber = String(settings?.['whatsappGroupUrl'] || settings?.['whatsappNumber'] || '');

  return (
    <footer className="bg-white border-t border-[#E5E7EB] mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 md:grid-cols-12 gap-10">
        <div className="md:col-span-4 space-y-4">
          <div className="text-xl font-bold text-[#141414]" style={{ fontFamily: 'var(--font-display)' }}>
            {t.brand}
          </div>
          <p className="text-sm text-[#52525B] leading-relaxed max-w-xs">{t.footer.tagline}</p>
          <p className="text-xs text-[#71717A]">{t.meaning}</p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#E5E7EB] text-[#141414] hover:border-[#D62828] hover:text-[#D62828] transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              {lang === 'en' ? 'తెలుగు' : 'English'}
            </button>
            {!isInstalled && (isInstallable || isIOS) && (
              <button
                onClick={() => (isInstallable ? install() : setShowIOS(true))}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#D62828] text-[#D62828] hover:bg-[#FDECEC] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t.actions.installApp}
              </button>
            )}
          </div>
        </div>

        <div className="md:col-span-3 space-y-2.5 text-sm">
          <div className="font-semibold text-[#141414] mb-3">Explore</div>
          {[
            { label: t.nav.projects, to: '/projects' },
            { label: t.nav.plastic, to: '/plastic' },
            { label: t.actions.scanItem, to: '/scan' },
            { label: t.actions.checkPrices, to: '/prices' },
            { label: t.actions.viewStats, to: '/stats' },
          ].map((l) => (
            <button
              key={l.to}
              onClick={() => navigate(l.to)}
              className="block text-[#52525B] hover:text-[#D62828] transition-colors cursor-pointer"
            >
              {l.label}
            </button>
          ))}
        </div>

        <div className="md:col-span-2 space-y-2.5 text-sm">
          <div className="font-semibold text-[#141414] mb-3">Organisation</div>
          {[
            { label: t.nav.about, to: '/about' },
            { label: t.nav.funds, to: '/funds' },
            { label: t.nav.join, to: '/join' },
            { label: t.actions.contactUs, to: '/contact' },
            { label: t.footer.admin, to: '/admin' },
          ].map((l) => (
            <button
              key={l.to}
              onClick={() => navigate(l.to)}
              className="block text-[#52525B] hover:text-[#D62828] transition-colors cursor-pointer"
            >
              {l.label}
            </button>
          ))}
        </div>

        <div className="md:col-span-3 space-y-2.5 text-sm text-[#52525B]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="font-semibold text-[#141414]">Contact</div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('/admin?tab=settings')}
                className="text-xs font-medium text-[#D62828] hover:underline cursor-pointer"
              >
                Edit
              </button>
            )}
          </div>
          <a href={`mailto:${email}`} className="block hover:text-[#D62828] transition-colors break-all">
            {email}
          </a>
          <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="block hover:text-[#D62828] transition-colors">
            {phone}
          </a>
          <a
            href={buildWhatsAppUrl(whatsappNumber, 'Hello Punarchakra team, I would like to learn more about volunteering.')}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[#D62828] font-medium hover:underline pt-1"
          >
            <MessageCircle className="w-4 h-4" />
            {t.actions.whatsappHelp}
          </a>
        </div>
      </div>

      <div className="border-t border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#71717A]">
          <div>© {new Date().getFullYear()} Punarchakra. All rights reserved.</div>
          <div className="flex items-center gap-5">
            <button onClick={() => navigate('/privacy')} className="hover:text-[#141414] cursor-pointer">
              {t.footer.privacy}
            </button>
            <button onClick={() => navigate('/terms')} className="hover:text-[#141414] cursor-pointer">
              {t.footer.terms}
            </button>
            <button onClick={() => setShowCredits((v) => !v)} className="hover:text-[#141414] cursor-pointer">
              {t.footer.credits}
            </button>
          </div>
        </div>
        {showCredits && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
            <div className="p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-[#52525B]">
              {IMAGE_CREDITS.map((c) => (
                <div key={c.src}>
                  <div className="font-medium text-[#141414]">{c.title}</div>
                  <div>
                    {c.photographer} · {c.license}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {showIOS && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-[#141414]">Install on iPhone or iPad</h3>
            <p className="mt-2 text-sm text-[#52525B] leading-relaxed">
              Tap the <strong>Share</strong> button in Safari, then scroll down and choose{' '}
              <strong>Add to Home Screen</strong>.
            </p>
            <button
              onClick={() => setShowIOS(false)}
              className="mt-5 w-full rounded-xl bg-[#D62828] py-2.5 text-sm font-semibold text-white"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </footer>
  );
};

export const FloatingWhatsApp: React.FC<{ whatsappNumber?: string }> = ({ whatsappNumber }) => {
  const url = buildWhatsAppUrl(
    whatsappNumber || '',
    'Hello Punarchakra! I have a question about plastic recycling or joining a project.'
  );
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Join Punarchakra WhatsApp group"
      className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-[#D62828] hover:bg-[#B01E1E] text-white shadow-lg transition-transform hover:scale-105 text-sm font-semibold"
    >
      <MessageCircle className="w-4 h-4" />
      <span className="hidden sm:inline">WhatsApp Group</span>
    </a>
  );
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-5 left-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#141414] text-white text-xs font-medium shadow-lg">
      <WifiOff className="w-4 h-4 text-[#F87171]" />
      You are offline — showing saved pages.
    </div>
  );
};
