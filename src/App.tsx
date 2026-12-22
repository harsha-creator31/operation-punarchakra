import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { Header, Footer, FloatingWhatsApp, OfflineBanner } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { ProjectsPage, ProjectDetailPage } from './pages/ProjectsPage';
import { AboutPage } from './pages/AboutPage';
import { PlasticHubPage } from './pages/PlasticHubPage';
import { JoinPage } from './pages/JoinPage';
import { UploadPage } from './pages/UploadPage';
import { FundsPage } from './pages/FundsPage';
import { ContactPage, PrivacyPage, TermsPage } from './pages/ContactAndLegalPages';
import { AdminPage } from './pages/AdminPage';
import type { Lang } from './lib/i18n';
import type { PlasticType, PriceItem, ProjectItem, ProjectPhoto, StatItem } from './types';
import { createFallbackBootstrap, type SafeBootstrapPayload } from './lib/fallbackBootstrap';
import { normalizeImageUrl } from './lib/images';
import { resilientFetch } from './lib/autoHeal';

function isDebugMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      Boolean(import.meta.env?.DEV) ||
      window.location.search.includes('debug=1') ||
      window.localStorage.getItem('pc_debug') === '1'
    );
  } catch {
    return Boolean(import.meta.env?.DEV);
  }
}

function normalizeBootstrap(raw: unknown, lang: Lang): SafeBootstrapPayload {
  const fb = createFallbackBootstrap(lang);
  if (!raw || typeof raw !== 'object') return fb;
  const obj = raw as Record<string, unknown>;
  const settingsObj = (obj['settings'] && typeof obj['settings'] === 'object'
    ? obj['settings']
    : {}) as Record<string, unknown>;
  const general = (settingsObj['general'] && typeof settingsObj['general'] === 'object'
    ? settingsObj['general']
    : fb.settings.general) as Record<string, unknown>;
  const hero = (settingsObj['hero'] && typeof settingsObj['hero'] === 'object'
    ? settingsObj['hero']
    : fb.settings.hero) as SafeBootstrapPayload['settings']['hero'];

  const teamAddRaw = (obj['liveTeamAdditions'] && typeof obj['liveTeamAdditions'] === 'object'
    ? obj['liveTeamAdditions']
    : {}) as Record<string, unknown>;

  const plastics = Array.isArray(obj['plastics']) && obj['plastics'].length > 0
    ? (obj['plastics'] as PlasticType[]).map((p) => ({
        ...p,
        imageUrl: normalizeImageUrl(p?.imageUrl),
      }))
    : fb.plastics;
  const statistics = Array.isArray(obj['statistics']) && obj['statistics'].length > 0
    ? (obj['statistics'] as StatItem[])
    : fb.statistics;
  const prices = Array.isArray(obj['prices']) && obj['prices'].length > 0
    ? (obj['prices'] as PriceItem[])
    : fb.prices;
  const projects = Array.isArray(obj['projects'])
    ? (obj['projects'] as ProjectItem[]).map((p) => ({
        ...p,
        coverImage: normalizeImageUrl(p?.coverImage),
      }))
    : [];
  const gallery = Array.isArray(obj['gallery'])
    ? (obj['gallery'] as ProjectPhoto[]).map((g) => ({
        ...g,
        imageData: normalizeImageUrl(g?.imageData),
      }))
    : [];
  const aboutPreview =
    obj['aboutPreview'] && typeof obj['aboutPreview'] === 'object'
      ? (obj['aboutPreview'] as SafeBootstrapPayload['aboutPreview'])
      : fb.aboutPreview;

  return {
    settings: { general, hero },
    statistics,
    liveTeamAdditions: {
      teamCount: Number(teamAddRaw['teamCount']) || 0,
      memberSum: Number(teamAddRaw['memberSum']) || 0,
    },
    plastics,
    projects,
    gallery,
    aboutPreview,
    prices,
    _isFallback: Boolean(obj['_standalone']),
  };
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  digest: string;
  componentStack: string;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode; onRetry?: () => void },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; onRetry?: () => void }) {
    super(props);
    this.state = { hasError: false, message: '', digest: '', componentStack: '' };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    const digest = `PC-${Date.now().toString(36).toUpperCase()}`;
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error.',
      digest,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    const stack = info?.componentStack || '';
    const debug = isDebugMode();
    if (debug) {
      console.error('[Punarchakra ErrorBoundary]', {
        digest: this.state.digest,
        message: error?.message,
        error,
        componentStack: stack,
      });
    }
    this.setState({ componentStack: stack });
    try {
      fetch('/api/health/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'react_boundary',
          message: `[${this.state.digest}] ${error?.message || 'Render crash'}`.slice(0, 300),
          path: typeof window !== 'undefined' ? window.location.pathname : '/',
        }),
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      // silent
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '', digest: '', componentStack: '' });
    this.props.onRetry?.();
  };

  render() {
    if (this.state.hasError) {
      const showDetails = isDebugMode();
      return (
        <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-white">
          <AlertTriangle className="w-10 h-10 text-[#D62828] mb-3" />
          <h1 className="text-2xl font-bold text-[#141414]">Something went wrong</h1>
          <p className="text-sm text-[#52525B] mt-2 max-w-md">
            Tap Retry to clear stale data and reload live Punarchakra content.
          </p>
          {showDetails && (
            <div className="mt-4 w-full max-w-xl text-left p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] text-xs font-mono text-[#374151] overflow-auto max-h-56">
              <div><strong>Digest:</strong> {this.state.digest}</div>
              <div className="mt-1"><strong>Error:</strong> {this.state.message}</div>
              {this.state.componentStack && (
                <pre className="mt-2 whitespace-pre-wrap text-[11px] text-[#52525B]">
                  {this.state.componentStack}
                </pre>
              )}
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={this.handleRetry}
              className="px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white font-semibold text-sm cursor-pointer inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" /> Retry
            </button>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-xl border border-[#E5E7EB] hover:border-[#D62828] text-[#141414] font-medium text-sm cursor-pointer"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem('pc_lang') : null;
      return saved === 'te' ? 'te' : 'en';
    } catch {
      return 'en';
    }
  });
  const [fullPath, setFullPath] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'
  );
  const [boot, setBoot] = useState<SafeBootstrapPayload>(() => createFallbackBootstrap('en'));
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState('');
  const [bootErrorDismissed, setBootErrorDismissed] = useState(false);
  const activeFetchId = useRef(0);

  const pathname = fullPath.split('?')[0]?.split('#')[0] || '/';
  const qIdx = fullPath.indexOf('?');
  const searchParams = new URLSearchParams(qIdx >= 0 ? fullPath.slice(qIdx + 1).split('#')[0] : '');

  const navigate = (to: string) => {
    const [pathPart, hashPart] = to.split('#');
    const target = pathPart || '/';
    if (typeof window !== 'undefined' && target !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', to);
      setFullPath(target);
    }
    if (hashPart) {
      window.setTimeout(() => {
        document.getElementById(hashPart)?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    } else if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const onPop = () => setFullPath(window.location.pathname + window.location.search);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const toggleLang = () => {
    const next: Lang = lang === 'en' ? 'te' : 'en';
    setLang(next);
    try {
      window.localStorage.setItem('pc_lang', next);
    } catch {
      // ignore storage failure in private mode
    }
  };

  const loadBootstrap = useCallback(
    async (options?: { clearCache?: boolean }) => {
      const fetchId = ++activeFetchId.current;
      setBootLoading(true);
      setBootError('');
      setBootErrorDismissed(false);

      if (options?.clearCache && typeof window !== 'undefined' && 'caches' in window) {
        try {
          const names = await caches.keys();
          await Promise.all(names.map((n) => caches.delete(n)));
        } catch {
          // ignore
        }
      }

      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8500);

      try {
        const res = await resilientFetch(
          `/api/bootstrap?lang=${encodeURIComponent(lang)}&t=${Date.now()}`,
          { signal: controller.signal, cache: 'no-store' },
          1
        );
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok) {
          throw new Error(
            isDebugMode()
              ? `Live API returned HTTP ${res.status} on /api/bootstrap. Showing built-in guide data.`
              : 'Live data is temporarily unavailable. Showing saved Punarchakra guide.'
          );
        }
        if (!contentType.includes('application/json')) {
          throw new Error(
            isDebugMode()
              ? 'Server returned HTML instead of JSON for /api/bootstrap (backend route not mounted on host).'
              : 'Live server sync is unavailable on this host. Showing built-in Punarchakra guide.'
          );
        }
        const json = await res.json();
        if (fetchId !== activeFetchId.current) return;
        setBoot(normalizeBootstrap(json, lang));
        setBootError('');
      } catch (err) {
        if (fetchId !== activeFetchId.current) return;
        const msg =
          err instanceof Error
            ? err.name === 'AbortError'
              ? 'Connection timed out while loading live data. Showing built-in guide.'
              : err.message
            : 'Unable to reach live server. Showing built-in Punarchakra guide.';
        if (isDebugMode()) {
          console.warn('[Punarchakra bootstrap fallback]', msg, err);
        }
        setBoot((prev) => (prev && !prev._isFallback ? prev : createFallbackBootstrap(lang)));
        setBootError(msg);
      } finally {
        window.clearTimeout(timeout);
        if (fetchId === activeFetchId.current) setBootLoading(false);
      }
    },
    [lang]
  );

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const whatsappNumber = String(
    boot?.settings?.general?.['whatsappGroupUrl'] ||
      boot?.settings?.general?.['whatsappNumber'] ||
      ''
  );

  const handleGlobalRetry = () => {
    void loadBootstrap({ clearCache: true });
  };

  let content: React.ReactNode;
  if (pathname === '/admin' || pathname === '/admin-login') {
    const initialTab = searchParams.get('tab') || undefined;
    content = (
      <AdminPage
        onDataChange={() => void loadBootstrap()}
        navigate={navigate}
        initialTab={initialTab}
      />
    );
  } else if (pathname.startsWith('/upload/')) {
    content = <UploadPage token={pathname.replace('/upload/', '')} navigate={navigate} />;
  } else if (pathname.startsWith('/projects/')) {
    content = (
      <ProjectDetailPage
        slug={pathname.replace('/projects/', '')}
        lang={lang}
        navigate={navigate}
        onDataChange={() => void loadBootstrap()}
      />
    );
  } else if (pathname === '/projects') {
    content = (
      <ProjectsPage
        lang={lang}
        navigate={navigate}
        whatsappNumber={whatsappNumber}
        onDataChange={() => void loadBootstrap()}
      />
    );
  } else if (pathname === '/about') {
    content = <AboutPage lang={lang} />;
  } else if (pathname === '/plastic' || pathname === '/stats' || pathname === '/prices' || pathname === '/scan') {
    const tab =
      pathname === '/stats' ? 'stats' : pathname === '/prices' ? 'prices' : pathname === '/scan' ? 'scan' : 'guide';
    content = (
      <PlasticHubPage
        lang={lang}
        initialTab={tab}
        plastics={boot?.plastics || []}
        statistics={boot?.statistics || []}
        prices={boot?.prices || []}
        navigate={navigate}
      />
    );
  } else if (pathname === '/join') {
    const preselect = Number(searchParams.get('project')) || undefined;
    content = (
      <JoinPage
        lang={lang}
        projects={boot?.projects || []}
        preselectProjectId={preselect}
        navigate={navigate}
        onDataChange={() => void loadBootstrap()}
      />
    );
  } else if (pathname === '/funds') {
    content = <FundsPage lang={lang} navigate={navigate} />;
  } else if (pathname === '/contact') {
    content = <ContactPage settings={boot?.settings?.general} />;
  } else if (pathname === '/privacy') {
    content = <PrivacyPage settings={boot?.settings?.general} />;
  } else if (pathname === '/terms') {
    content = <TermsPage />;
  } else {
    content = (
      <HomePage
        lang={lang}
        navigate={navigate}
        heroOverride={boot?.settings?.hero}
        whatsappNumber={whatsappNumber}
        statistics={boot?.statistics || []}
        liveTeamAdditions={boot?.liveTeamAdditions || { teamCount: 0, memberSum: 0 }}
        plastics={boot?.plastics || []}
        projects={boot?.projects || []}
        gallery={boot?.gallery || []}
        aboutPreview={boot?.aboutPreview || null}
      />
    );
  }

  const isAdminRoute = pathname === '/admin' || pathname === '/admin-login';

  if (isAdminRoute) {
    return (
      <ErrorBoundary onRetry={handleGlobalRetry}>
        <div className="min-h-screen bg-[#F7F7F8] text-[#141414]">
          {content}
          <OfflineBanner />
        </div>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary onRetry={handleGlobalRetry}>
      <div className="min-h-screen flex flex-col bg-white text-[#141414]">
        <Header lang={lang} onToggleLang={toggleLang} path={pathname} navigate={navigate} />
        {bootError && !bootErrorDismissed && !bootLoading && (
          <div className="bg-[#FDECEC] border-b border-[#F5B7B7] px-4 py-2 text-xs text-[#7F1D1D]">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <span>{bootError}</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleGlobalRetry}
                  className="font-semibold underline cursor-pointer inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Retry sync
                </button>
                <button
                  type="button"
                  onClick={() => setBootErrorDismissed(true)}
                  className="opacity-75 hover:opacity-100 cursor-pointer"
                  aria-label="Dismiss notice"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}
        <main className="flex-1">{content}</main>
        <Footer lang={lang} onToggleLang={toggleLang} navigate={navigate} settings={boot?.settings?.general} />
        <FloatingWhatsApp whatsappNumber={whatsappNumber} />
        <OfflineBanner />
      </div>
    </ErrorBoundary>
  );
}
