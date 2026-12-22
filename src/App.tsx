import React, { useEffect, useState } from 'react';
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

interface BootstrapPayload {
  settings: {
    general?: Record<string, unknown>;
    hero?: { headlineEn?: string; headlineTe?: string; subtitleEn?: string; subtitleTe?: string };
  };
  statistics: StatItem[];
  liveTeamAdditions: { teamCount: number; memberSum: number };
  plastics: PlasticType[];
  projects: ProjectItem[];
  gallery: ProjectPhoto[];
  aboutPreview: { title: string; excerpt: string; updatedAt?: string } | null;
  prices: PriceItem[];
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-white">
          <h1 className="text-2xl font-bold text-[#141414]">Something went wrong</h1>
          <p className="text-sm text-[#52525B] mt-2">
            Please refresh the page to continue using Punarchakra.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 px-5 py-2.5 rounded-xl bg-[#D62828] text-white font-semibold cursor-pointer"
          >
            Reload page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('pc_lang') : null;
    return saved === 'te' ? 'te' : 'en';
  });
  const [fullPath, setFullPath] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/'
  );
  const [boot, setBoot] = useState<BootstrapPayload | null>(null);
  const [bootError, setBootError] = useState('');

  const pathname = fullPath.split('?')[0]?.split('#')[0] || '/';
  const qIdx = fullPath.indexOf('?');
  const searchParams = new URLSearchParams(qIdx >= 0 ? fullPath.slice(qIdx + 1).split('#')[0] : '');

  const navigate = (to: string) => {
    const [pathPart, hashPart] = to.split('#');
    const target = pathPart || '/';
    if (target !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', to);
      setFullPath(target);
    }
    if (hashPart) {
      window.setTimeout(() => {
        document.getElementById(hashPart)?.scrollIntoView({ behavior: 'smooth' });
      }, 150);
    } else {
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
    window.localStorage.setItem('pc_lang', next);
  };

  const loadBootstrap = () => {
    setBootError('');
    import('./lib/autoHeal').then(({ resilientFetch }) =>
      resilientFetch(`/api/bootstrap?lang=${lang}`, undefined, 2)
        .then((r) => {
          if (!r.ok) throw new Error('Unable to load Punarchakra right now.');
          return r.json();
        })
        .then(setBoot)
        .catch((e) => setBootError(e.message))
    );
  };

  useEffect(() => {
    loadBootstrap();
  }, [lang]);

  const whatsappNumber = String(
    boot?.settings?.general?.['whatsappGroupUrl'] ||
      boot?.settings?.general?.['whatsappNumber'] ||
      ''
  );

  let content: React.ReactNode;
  if (pathname === '/admin' || pathname === '/admin-login') {
    const initialTab = searchParams.get('tab') || undefined;
    content = <AdminPage onDataChange={loadBootstrap} navigate={navigate} initialTab={initialTab} />;
  } else if (pathname.startsWith('/upload/')) {
    content = <UploadPage token={pathname.replace('/upload/', '')} navigate={navigate} />;
  } else if (pathname.startsWith('/projects/')) {
    content = <ProjectDetailPage slug={pathname.replace('/projects/', '')} lang={lang} navigate={navigate} onDataChange={loadBootstrap} />;
  } else if (pathname === '/projects') {
    content = <ProjectsPage lang={lang} navigate={navigate} whatsappNumber={whatsappNumber} onDataChange={loadBootstrap} />;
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
    content = <JoinPage lang={lang} projects={boot?.projects || []} preselectProjectId={preselect} navigate={navigate} onDataChange={loadBootstrap} />;
  } else if (pathname === '/funds') {
    content = <FundsPage lang={lang} navigate={navigate} />;
  } else if (pathname === '/contact') {
    content = <ContactPage settings={boot?.settings?.general} />;
  } else if (pathname === '/privacy') {
    content = <PrivacyPage settings={boot?.settings?.general} />;
  } else if (pathname === '/terms') {
    content = <TermsPage />;
  } else if (bootError && !boot) {
    content = (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <p className="text-[#D62828] font-medium">{bootError}</p>
        <button
          onClick={loadBootstrap}
          className="mt-4 px-5 py-2.5 rounded-xl bg-[#D62828] text-white text-sm font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  } else if (!boot) {
    content = (
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-[#71717A]">
        Loading Punarchakra…
      </div>
    );
  } else {
    content = (
      <HomePage
        lang={lang}
        navigate={navigate}
        heroOverride={boot.settings.hero}
        whatsappNumber={whatsappNumber}
        statistics={boot.statistics}
        liveTeamAdditions={boot.liveTeamAdditions}
        plastics={boot.plastics}
        projects={boot.projects}
        gallery={boot.gallery}
        aboutPreview={boot.aboutPreview}
      />
    );
  }

  const isAdminRoute = pathname === '/admin' || pathname === '/admin-login';

  if (isAdminRoute) {
    return (
      <ErrorBoundary>
        <div className="min-h-screen bg-[#F7F7F8] text-[#141414]">
          {content}
          <OfflineBanner />
        </div>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen flex flex-col bg-white text-[#141414]">
        <Header lang={lang} onToggleLang={toggleLang} path={pathname} navigate={navigate} />
        <main className="flex-1">{content}</main>
        <Footer lang={lang} onToggleLang={toggleLang} navigate={navigate} settings={boot?.settings?.general} />
        <FloatingWhatsApp whatsappNumber={whatsappNumber} />
        <OfflineBanner />
      </div>
    </ErrorBoundary>
  );
}
