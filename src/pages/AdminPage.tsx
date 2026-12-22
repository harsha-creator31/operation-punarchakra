import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  LogOut,
  Download,
  Check,
  X,
  Trash2,
  RefreshCw,
  Plus,
  Activity,
  MessageCircle,
  Send,
  Wrench,
  LayoutDashboard,
  FolderKanban,
  Users,
  Images,
  HeartHandshake,
  FileText,
  Database,
  Inbox,
  ShieldCheck,
  Settings,
  ArrowLeft,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Copy,
} from 'lucide-react';
import { auth, authFetch, getAdminSession, logOut, subscribeAdminSession } from '../lib/firebase';
import { DEFAULT_WHATSAPP_GROUP_URL, buildWhatsAppUrl, formatCurrencyINR, formatDateShort } from '../lib/utils';
import { AboutEditor } from '../components/AboutEditor';
import { AdminLoginCard } from '../components/AdminLoginCard';
import { CreateProjectModal } from '../components/CreateProjectModal';
import type { FundItem, PriceItem, ProjectItem } from '../types';

type AdminTab = 'dashboard' | 'projects' | 'teams' | 'photos' | 'funds' | 'about' | 'data' | 'messages' | 'fellows' | 'health' | 'settings';

interface TeamMemberDetail {
  name: string;
  phone?: string;
  age?: number;
  ageGroup?: string;
  role?: string;
}

interface AdminTeamRow {
  id: number;
  teamName: string;
  projectTitle: string;
  leaderName: string;
  leaderPhone: string;
  leaderEmail: string;
  memberCount: number;
  membersJson?: TeamMemberDetail[];
  parentConsent?: boolean;
  autoApprovePhotos: boolean;
  status: string;
  uploadToken: string;
  createdAt?: string;
}

interface DiagnosticsReport {
  healthy: boolean;
  dbHealthy: boolean;
  dbLatencyMs: number;
  geminiConfigured: boolean;
  whatsappWebhookConfigured: boolean;
  cacheEntries: number;
  rateLimitBuckets: number;
  uptimeSec: number;
  memoryMb: number;
  issues: string[];
  recentErrors: Array<{ id: string; source: string; kind: string; message: string; path: string; at: string }>;
  checkedAt: string;
}

const VALID_ADMIN_TABS: AdminTab[] = ['dashboard', 'projects', 'teams', 'photos', 'funds', 'about', 'data', 'messages', 'fellows', 'health', 'settings'];

export const AdminPage: React.FC<{ onDataChange?: () => void; navigate?: (to: string) => void; initialTab?: string }> = ({ onDataChange, navigate, initialTab }) => {
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [isPrimaryAdmin, setIsPrimaryAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [tab, setTab] = useState<AdminTab>(() =>
    initialTab && VALID_ADMIN_TABS.includes(initialTab as AdminTab) ? (initialTab as AdminTab) : 'dashboard'
  );
  const [showCreateModal, setShowCreateModal] = useState(false);

  const [counts, setCounts] = useState<Record<string, number>>({});
  const [logs, setLogs] = useState<Array<{ id: number; adminEmail: string; action: string; details: string; createdAt: string }>>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [teams, setTeams] = useState<AdminTeamRow[]>([]);
  const [expandedTeamId, setExpandedTeamId] = useState<number | null>(null);
  const [teamSearch, setTeamSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'project' | 'team'; id: number; name: string } | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deletingItem, setDeletingItem] = useState(false);
  const [syncingPrices, setSyncingPrices] = useState(false);
  const [priceSyncNote, setPriceSyncNote] = useState('');
  const [photos, setPhotos] = useState<Array<{ id: number; projectTitle: string; imageData: string; caption: string; photographer: string; status: string; isCover: boolean }>>([]);
  const [funds, setFunds] = useState<FundItem[]>([]);
  const [donations, setDonations] = useState<Array<{ id: number; receiptNumber: string; donorName: string; donorEmail?: string; donorPhone?: string; amountInr: number; paymentMethod: string; paymentRef?: string; status: string; createdAt?: string }>>([]);
  const [messages, setMessages] = useState<Array<{ id: number; name: string; email: string; subject: string; message: string; isRead: boolean; createdAt: string }>>([]);
  const [prices, setPrices] = useState<PriceItem[]>([]);
  const [sources, setSources] = useState<Array<{ id: number; title: string; organization: string; url: string; category: string }>>([]);
  const [generalSettings, setGeneralSettings] = useState<Record<string, unknown>>({});
  const [heroSettings, setHeroSettings] = useState<Record<string, unknown>>({});
  const [settingsError, setSettingsError] = useState('');

  const [newFund, setNewFund] = useState({ title: '', category: 'Clean-ups', goalInr: 100000, description: '' });
  const [offlineDon, setOfflineDon] = useState({ fundId: 0, donorName: '', amountInr: 1000, showOnWall: false });
  const [newSource, setNewSource] = useState({ title: '', organization: '', url: 'https://', category: 'Research', excerpt: '', content: '' });
  const [diag, setDiag] = useState<DiagnosticsReport | null>(null);
  const [fellows, setFellows] = useState<Array<{ email: string; name: string; isPrimary: boolean; hasPassword: boolean; addedAt: string }>>([]);
  const [maxAdmins, setMaxAdmins] = useState(3);
  const [newFellow, setNewFellow] = useState({ name: '', email: '', password: '' });
  const [fellowError, setFellowError] = useState('');
  const [healing, setHealing] = useState(false);
  const [healLog, setHealLog] = useState<string[]>([]);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (initialTab && VALID_ADMIN_TABS.includes(initialTab as AdminTab)) {
      setTab(initialTab as AdminTab);
    }
  }, [initialTab]);

  useEffect(() => {
    let active = true;
    const verifySession = async () => {
      const mem = getAdminSession();
      if (!mem.token && !auth.currentUser) {
        if (active) {
          setAdminEmail(null);
          setAuthReady(true);
        }
        return;
      }
      try {
        const meRes = await authFetch('/api/admin/me');
        if (!meRes.ok) {
          const d = await meRes.json().catch(() => ({}));
          if (active) {
            setAdminEmail(null);
            setAuthError(d.error || 'Access denied.');
          }
        } else {
          const d = await meRes.json();
          if (active) {
            setAuthError('');
            setAdminEmail(d.user?.email || mem.email || auth.currentUser?.email || '');
            setIsPrimaryAdmin(Boolean(d.user?.isPrimary));
            void refreshAll();
          }
        }
      } catch (err) {
        if (active) {
          setAdminEmail(null);
          setAuthError(err instanceof Error ? err.message : 'Unable to verify admin session.');
        }
      } finally {
        if (active) setAuthReady(true);
      }
    };

    const unsubMem = subscribeAdminSession(() => {
      void verifySession();
    });
    const unsubFb = onAuthStateChanged(auth, () => {
      void verifySession();
    });
    void verifySession();

    return () => {
      active = false;
      unsubMem();
      unsubFb();
    };
  }, []);

  const refreshAll = async () => {
    try {
      const [dRes, pRes, tRes, phRes, fRes, mRes, prRes, kRes, sRes, diagRes, fellowsRes] = await Promise.all([
        authFetch('/api/admin/dashboard'),
        authFetch('/api/admin/projects'),
        authFetch('/api/admin/teams'),
        authFetch('/api/admin/photos'),
        authFetch('/api/admin/funds'),
        authFetch('/api/admin/messages'),
        fetch('/api/prices'),
        authFetch('/api/admin/knowledge'),
        authFetch('/api/admin/settings'),
        authFetch('/api/admin/diagnostics'),
        authFetch('/api/admin/fellows'),
      ]);
      if (dRes.ok) {
        const d = await dRes.json();
        setCounts(d.counts || {});
        setLogs(d.activityLogs || []);
      }
      if (pRes.ok) setProjects((await pRes.json()).projects || []);
      if (tRes.ok) setTeams((await tRes.json()).teams || []);
      if (phRes.ok) setPhotos((await phRes.json()).photos || []);
      if (fRes.ok) {
        const fd = await fRes.json();
        setFunds(fd.funds || []);
        setDonations(fd.donations || []);
        if (fd.funds?.[0] && !offlineDon.fundId) {
          setOfflineDon((prev) => ({ ...prev, fundId: fd.funds[0].id }));
        }
      }
      if (mRes.ok) setMessages((await mRes.json()).messages || []);
      if (prRes.ok) setPrices((await prRes.json()).prices || []);
      if (kRes.ok) setSources((await kRes.json()).sources || []);
      if (sRes.ok) {
        const sData = await sRes.json();
        const g = (sData.settings?.general || {}) as Record<string, unknown>;
        const normalizePhone = (v: unknown) => {
          const s = String(v || '').trim();
          return !s || s === '+91 90000 00000' ? '+91 76010 18477' : s;
        };
        setGeneralSettings({
          ...g,
          contactPhone: normalizePhone(g['contactPhone']),
          adminWhatsappNumber: normalizePhone(g['adminWhatsappNumber'] || g['contactPhone']),
          fundContactPhone: normalizePhone(g['fundContactPhone'] || g['contactPhone']),
        });
        setHeroSettings(sData.settings?.hero || {});
      }
      if (diagRes.ok) setDiag(await diagRes.json());
      if (fellowsRes.ok) {
        const fl = await fellowsRes.json();
        setFellows(fl.fellows || []);
        if (fl.maxAdmins) setMaxAdmins(Number(fl.maxAdmins));
      }
    } catch {
      // silent
    }
  };

  const downloadCsv = async (url: string, filename: string) => {
    const res = await authFetch(url);
    if (!res.ok) return;
    const blob = await res.blob();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const showToast = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 3500);
  };

  if (!authReady) {
    return <div className="max-w-xl mx-auto px-4 py-20 text-sm text-[#71717A]">Checking admin session…</div>;
  }

  if (!adminEmail || authError) {
    return (
      <div className="min-h-screen bg-white flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            {navigate && (
              <button
                onClick={() => navigate('/')}
                className="inline-flex items-center gap-1.5 text-sm text-[#52525B] hover:text-[#D62828] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" /> Back to Punarchakra
              </button>
            )}

            <div className="flex items-center gap-3">
              <svg width="28" height="28" viewBox="0 0 192 192" aria-hidden="true" className="shrink-0">
                <circle cx="96" cy="96" r="60" fill="none" stroke="#D62828" strokeWidth="18" strokeLinecap="round" strokeDasharray="96 30" />
              </svg>
              <div>
                <h1 className="text-3xl sm:text-4xl font-bold text-[#141414]">Admin Portal</h1>
              </div>
            </div>
            <div className="w-12 h-1 bg-[#D62828] rounded-full" />

            <p className="text-base text-[#52525B] leading-relaxed">
              One dedicated page for admin login, entering your real Gmail, phone number & UPI details, creating or deleting projects, and managing everything on Punarchakra.
            </p>

            <div className="space-y-3 pt-1 text-sm text-[#374151]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#D62828] mt-0.5 shrink-0" />
                <span>Create, edit status, and delete cleanup projects</span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#D62828] mt-0.5 shrink-0" />
                <span>View all teams, full volunteer member lists, and uploaded photos</span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#D62828] mt-0.5 shrink-0" />
                <span>Update Gmail, phone, UPI ID, verify real funds, and manage 3 admin accounts</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-3">
            <AdminLoginCard externalError={authError} />
            {auth.currentUser && (
              <button
                onClick={() => logOut()}
                className="w-full py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#52525B] hover:border-[#D62828] cursor-pointer"
              >
                Sign out ({auth.currentUser.email})
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'projects', label: 'Projects', icon: <FolderKanban className="w-4 h-4" />, badge: projects.length || undefined },
    { id: 'teams', label: 'Teams & Volunteers', icon: <Users className="w-4 h-4" />, badge: teams.length || undefined },
    { id: 'photos', label: 'Photos', icon: <Images className="w-4 h-4" />, badge: counts['pendingPhotos'] || undefined },
    { id: 'funds', label: 'Funds & Donations', icon: <HeartHandshake className="w-4 h-4" />, badge: counts['pendingDonations'] || undefined },
    { id: 'about', label: 'About Editor', icon: <FileText className="w-4 h-4" /> },
    { id: 'data', label: 'Prices & AI Guide', icon: <Database className="w-4 h-4" /> },
    { id: 'messages', label: 'Inbox', icon: <Inbox className="w-4 h-4" />, badge: counts['unreadMessages'] || undefined },
    { id: 'fellows', label: `Admins (${fellows.length}/${maxAdmins})`, icon: <ShieldCheck className="w-4 h-4" /> },
    { id: 'health', label: 'Health & Auto-Heal', icon: <Activity className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const activeNav = navItems.find((i) => i.id === tab);

  const filteredTeams = teams.filter((tm) => {
    const q = teamSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      tm.teamName.toLowerCase().includes(q) ||
      (tm.projectTitle || '').toLowerCase().includes(q) ||
      tm.leaderName.toLowerCase().includes(q) ||
      tm.leaderPhone.toLowerCase().includes(q) ||
      tm.leaderEmail.toLowerCase().includes(q)
    );
  });

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    const target = confirmDelete;
    setDeleteError('');
    if (target.kind === 'project') {
      if (!deletePassword.trim()) {
        setDeleteError('Please enter your admin password to remove this project.');
        return;
      }
      setDeletingItem(true);
      try {
        const res = await authFetch(`/api/admin/projects/${target.id}`, {
          method: 'DELETE',
          body: JSON.stringify({ adminPassword: deletePassword }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setDeleteError(data.error || 'Incorrect password or unable to delete project.');
          return;
        }
        setConfirmDelete(null);
        setDeletePassword('');
        setDeleteError('');
        showToast(`Deleted project "${target.name}".`);
        refreshAll();
        onDataChange?.();
      } finally {
        setDeletingItem(false);
      }
    } else {
      setDeletingItem(true);
      try {
        const res = await authFetch(`/api/admin/teams/${target.id}`, { method: 'DELETE' });
        if (res.ok) {
          setConfirmDelete(null);
          showToast(`Removed team "${target.name}".`);
          if (expandedTeamId === target.id) setExpandedTeamId(null);
          refreshAll();
          onDataChange?.();
        }
      } finally {
        setDeletingItem(false);
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F7F7F8]">
      {/* Dedicated Separate Admin Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border-r border-[#E5E7EB] shrink-0 lg:sticky lg:top-0 lg:h-screen">
        <div className="px-5 py-5 border-b border-[#E5E7EB]">
          <div className="flex items-center gap-2.5">
            <svg width="24" height="24" viewBox="0 0 192 192" aria-hidden="true" className="shrink-0">
              <circle cx="96" cy="96" r="60" fill="none" stroke="#D62828" strokeWidth="18" strokeLinecap="round" strokeDasharray="96 30" />
            </svg>
            <div className="min-w-0">
              <div className="text-base font-bold text-[#141414] leading-tight">Punarchakra</div>
              <div className="text-[10px] font-bold tracking-wider uppercase text-[#D62828]">Admin Panel</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#D62828] text-white'
                    : 'text-[#52525B] hover:bg-[#F7F7F8] hover:text-[#141414]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-white/20 text-white' : 'bg-[#FDECEC] text-[#D62828]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#E5E7EB] space-y-2">
          <div className="px-2.5 py-1.5 text-[11px] text-[#71717A] truncate" title={adminEmail}>
            {adminEmail}
          </div>
          {navigate && (
            <button
              onClick={() => navigate('/')}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#E5E7EB] hover:border-[#D62828] text-xs font-semibold text-[#141414] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> View Public Site
            </button>
          )}
          <button
            onClick={() => logOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#E5E7EB] hover:border-[#D62828] hover:text-[#D62828] text-xs font-semibold text-[#52525B] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden inline-flex items-center px-2 py-0.5 rounded-md bg-[#FDECEC] text-[#D62828] text-[10px] font-bold uppercase tracking-wider shrink-0">
              Admin
            </span>
            <h1 className="text-lg sm:text-xl font-bold text-[#141414] truncate">
              {activeNav?.label || 'Admin Panel'}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => {
                setTab('projects');
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">New Project</span>
            </button>
            {navigate && (
              <button
                onClick={() => navigate('/')}
                className="lg:hidden inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs font-medium text-[#141414] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Site
              </button>
            )}
            <button
              onClick={() => logOut()}
              className="lg:hidden inline-flex items-center justify-center p-2 rounded-xl border border-[#E5E7EB] text-[#52525B] cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile scrollable nav tabs */}
        <div className="lg:hidden bg-white border-b border-[#E5E7EB] px-4 py-2 overflow-x-auto">
          <div className="flex gap-1.5 min-w-max">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap ${
                  tab === item.id ? 'bg-[#D62828] text-white' : 'bg-[#F7F7F8] text-[#52525B]'
                }`}
              >
                {item.label}
                {item.badge !== undefined && item.badge > 0 ? ` (${item.badge})` : ''}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full">
          {notice && (
            <div className="mb-5 px-4 py-2.5 rounded-xl bg-[#FDECEC] border border-[#F5B7B7] text-sm text-[#B01E1E]">
              {notice}
            </div>
          )}

          <div>
        {/* DASHBOARD */}
        {tab === 'dashboard' && (
          <div className="space-y-8">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {[
                { label: 'Projects', val: counts['projects'] ?? 0 },
                { label: 'Teams', val: counts['teams'] ?? 0 },
                { label: 'Volunteers', val: counts['volunteers'] ?? 0 },
                { label: 'Funds Raised', val: formatCurrencyINR(counts['fundsRaisedInr'] ?? 0) },
                { label: 'Pending Photos', val: counts['pendingPhotos'] ?? 0 },
                { label: 'Unread Messages', val: counts['unreadMessages'] ?? 0 },
              ].map((c) => (
                <div key={c.label} className="p-5 rounded-2xl bg-white border border-[#E5E7EB]">
                  <div className="text-xs text-[#71717A]">{c.label}</div>
                  <div className="text-2xl font-bold text-[#D62828] mt-1 tabular-nums">{c.val}</div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Create Project', onClick: () => { setTab('projects'); setShowCreateModal(true); } },
                { label: 'Check Teams & Members', onClick: () => setTab('teams') },
                { label: 'Verify Real Payments', onClick: () => setTab('funds') },
                { label: 'Edit Gmail, Phone & UPI', onClick: () => setTab('settings') },
              ].map((qa) => (
                <button
                  key={qa.label}
                  onClick={qa.onClick}
                  className="p-4 rounded-2xl bg-white border border-[#E5E7EB] hover:border-[#D62828] text-left text-sm font-semibold text-[#141414] hover:text-[#D62828] transition-colors cursor-pointer"
                >
                  {qa.label}
                </button>
              ))}
            </div>

            <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB]">
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-semibold text-[#141414]">Recent Activity</h2>
                <button
                  onClick={async () => {
                    await authFetch('/api/admin/stats/refresh', { method: 'POST' });
                    showToast('Statistics synced and timestamp updated.');
                    refreshAll();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D62828] cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh stats
                </button>
              </div>
              <div className="space-y-2 text-xs">
                {logs.length === 0 ? (
                  <p className="text-[#71717A]">No admin actions recorded yet.</p>
                ) : (
                  logs.map((l) => (
                    <div key={l.id} className="flex flex-wrap justify-between gap-2 py-2 border-b border-[#E5E7EB] last:border-0">
                      <span>
                        <strong className="text-[#141414]">{l.action}:</strong> {l.details}
                      </span>
                      <span className="text-[#71717A]">{formatDateShort(l.createdAt)}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ABOUT EDITOR */}
        {tab === 'about' && <AboutEditor />}

        {/* PROJECTS */}
        {tab === 'projects' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#141414]">Projects ({projects.length})</h2>
                <p className="text-xs text-[#71717A]">
                  Create a project with AI-drafted copy, matched documentary photo, and downloadable PNG poster.
                </p>
              </div>
              <button
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-sm font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Create New Project
              </button>
            </div>

            {projects.length === 0 ? (
              <div className="p-10 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] text-center text-sm text-[#52525B]">
                No projects yet. Click &ldquo;Create New Project&rdquo; above to launch your first drive starting at 0 kg.
              </div>
            ) : (
              <div className="space-y-3">
                {projects.map((p) => (
                  <div key={p.id} className="p-4 rounded-2xl bg-white border border-[#E5E7EB] flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <img src={p.coverImage} alt={p.title} className="w-16 h-12 rounded-lg object-cover shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold text-[#141414] truncate">{p.title}</div>
                        <div className="text-xs text-[#71717A]">
                          {p.location} · {p.status} · {p.collectedKg.toLocaleString('en-IN')}/{p.goalKg.toLocaleString('en-IN')} kg
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {navigate && (
                        <button
                          onClick={() => navigate(`/projects/${p.slug}`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E7EB] hover:border-[#D62828] text-[#52525B] cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> View
                        </button>
                      )}
                      <select
                        value={p.status}
                        onChange={async (e) => {
                          await authFetch(`/api/admin/projects/${p.id}`, {
                            method: 'PUT',
                            body: JSON.stringify({ status: e.target.value }),
                          });
                          showToast(`Updated "${p.title}" status to ${e.target.value}.`);
                          refreshAll();
                          onDataChange?.();
                        }}
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E7EB] bg-white cursor-pointer"
                      >
                        <option value="upcoming">Upcoming</option>
                        <option value="ongoing">Ongoing</option>
                        <option value="done">Done</option>
                      </select>
                      <button
                        onClick={() => setConfirmDelete({ kind: 'project', id: p.id, name: p.title })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E7EB] text-[#52525B] hover:border-[#D62828] hover:text-[#D62828] cursor-pointer"
                        aria-label={`Delete project ${p.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TEAMS & VOLUNTEERS */}
        {tab === 'teams' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="search"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder="Search by team, project, leader, phone, or email…"
                className="w-full sm:w-80 px-4 py-2 rounded-xl border border-[#E5E7EB] bg-white text-sm"
              />
              <button
                onClick={() => downloadCsv('/api/admin/teams/export.csv', 'punarchakra-teams.csv')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#D62828] text-[#D62828] bg-white text-sm font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4" /> Export CSV
              </button>
            </div>

            {filteredTeams.length === 0 ? (
              <div className="p-10 rounded-2xl bg-white border border-[#E5E7EB] text-center text-sm text-[#52525B]">
                No registered volunteer teams match your search yet.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTeams.map((tm) => {
                  const isOpen = expandedTeamId === tm.id;
                  const members = Array.isArray(tm.membersJson) ? tm.membersJson : [];
                  return (
                    <div key={tm.id} className="rounded-2xl bg-white border border-[#E5E7EB] overflow-hidden">
                      <div className="p-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#141414]">{tm.teamName}</span>
                            <span className="text-xs font-medium text-[#D62828] capitalize">· {tm.status}</span>
                          </div>
                          <div className="text-xs text-[#52525B] mt-0.5">
                            {tm.projectTitle || 'General'} · Leader: {tm.leaderName} ({tm.leaderPhone}) · {tm.memberCount} member(s)
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            onClick={() => setExpandedTeamId(isOpen ? null : tm.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E5E7EB] hover:border-[#D62828] text-xs font-semibold text-[#141414] cursor-pointer"
                          >
                            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            {isOpen ? 'Hide details' : 'Full details'}
                          </button>
                          <button
                            onClick={() => setConfirmDelete({ kind: 'team', id: tm.id, name: tm.teamName })}
                            aria-label={`Delete team ${tm.teamName}`}
                            className="p-1.5 rounded-lg border border-[#E5E7EB] text-[#71717A] hover:border-[#D62828] hover:text-[#D62828] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="px-4 pb-5 pt-3 border-t border-[#E5E7EB] bg-[#F7F7F8]/60 space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                            <div className="p-3 rounded-xl bg-white border border-[#E5E7EB]">
                              <div className="text-[#71717A]">Leader Contact</div>
                              <div className="font-semibold text-[#141414] mt-0.5">{tm.leaderName}</div>
                              <div className="text-[#374151] mt-0.5">{tm.leaderPhone}</div>
                              <div className="text-[#374151] break-all">{tm.leaderEmail}</div>
                            </div>
                            <div className="p-3 rounded-xl bg-white border border-[#E5E7EB]">
                              <div className="text-[#71717A]">Project & Registration</div>
                              <div className="font-semibold text-[#141414] mt-0.5">{tm.projectTitle || '—'}</div>
                              <div className="text-[#374151] mt-0.5">
                                Joined: {tm.createdAt ? formatDateShort(tm.createdAt) : '—'}
                              </div>
                              <div className="text-[#374151]">
                                Guardian Consent: {tm.parentConsent ? 'Recorded' : 'Not required / No'}
                              </div>
                            </div>
                            <div className="p-3 rounded-xl bg-white border border-[#E5E7EB] space-y-2">
                              <div className="text-[#71717A]">Quick Controls</div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  onClick={async () => {
                                    await authFetch(`/api/admin/teams/${tm.id}`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ autoApprovePhotos: !tm.autoApprovePhotos }),
                                    });
                                    refreshAll();
                                  }}
                                  className={`text-xs px-2.5 py-1 rounded-lg border cursor-pointer ${
                                    tm.autoApprovePhotos ? 'border-[#D62828] text-[#D62828] bg-[#FDECEC]' : 'border-[#E5E7EB] text-[#52525B]'
                                  }`}
                                >
                                  Auto-approve photos: {tm.autoApprovePhotos ? 'On' : 'Off'}
                                </button>
                                <button
                                  onClick={async () => {
                                    const nextStatus = tm.status === 'approved' ? 'pending' : 'approved';
                                    await authFetch(`/api/admin/teams/${tm.id}`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ status: nextStatus }),
                                    });
                                    refreshAll();
                                  }}
                                  className="text-xs px-2.5 py-1 rounded-lg border border-[#E5E7EB] hover:border-[#D62828] cursor-pointer"
                                >
                                  Mark {tm.status === 'approved' ? 'pending' : 'approved'}
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-2 pt-1">
                                <a
                                  href={buildWhatsAppUrl(tm.leaderPhone, `Hello ${tm.leaderName}, this is Punarchakra Admin regarding team "${tm.teamName}".`)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#D62828] hover:underline"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Leader
                                </a>
                                <button
                                  onClick={() => {
                                    const link = `${window.location.origin}/upload/${tm.uploadToken}`;
                                    navigator.clipboard?.writeText(link).then(() => showToast('Copied team photo upload link!'));
                                  }}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#52525B] hover:text-[#141414] cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5" /> Copy upload link
                                </button>
                              </div>
                            </div>
                          </div>

                          <div>
                            <div className="text-xs font-semibold text-[#141414] mb-2">
                              All Team Members ({members.length})
                            </div>
                            {members.length === 0 ? (
                              <p className="text-xs text-[#71717A]">No individual member details listed.</p>
                            ) : (
                              <div className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white">
                                <table className="w-full text-left text-xs">
                                  <thead className="bg-[#F7F7F8] text-[#52525B]">
                                    <tr>
                                      <th className="px-3 py-2">#</th>
                                      <th className="px-3 py-2">Name</th>
                                      <th className="px-3 py-2">Phone</th>
                                      <th className="px-3 py-2">Age / Group</th>
                                      <th className="px-3 py-2">Role</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-[#F1F1F2]">
                                    {members.map((m, idx) => (
                                      <tr key={idx}>
                                        <td className="px-3 py-2 tabular-nums text-[#71717A]">{idx + 1}</td>
                                        <td className="px-3 py-2 font-medium text-[#141414]">{m.name}</td>
                                        <td className="px-3 py-2">{m.phone || '—'}</td>
                                        <td className="px-3 py-2">
                                          {m.age ? `${m.age} yrs` : ''}{m.age && m.ageGroup ? ' · ' : ''}{m.ageGroup?.replace('_', ' ') || ''}
                                        </td>
                                        <td className="px-3 py-2 capitalize">{m.role || 'Volunteer'}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* PHOTOS MODERATION */}
        {tab === 'photos' && (
          <div className="space-y-4">
            {photos.length === 0 ? (
              <div className="p-10 rounded-2xl bg-white border border-[#E5E7EB] text-center text-sm text-[#52525B]">
                No photos uploaded yet. Photos shared by admins, team leaders, or volunteers appear here.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {photos.map((ph) => (
                  <div key={ph.id} className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden flex flex-col">
                    <img src={ph.imageData} alt={ph.caption} className="h-44 w-full object-cover" />
                    <div className="p-4 flex-1 flex flex-col">
                      <div className="text-xs font-semibold text-[#D62828] capitalize">{ph.status}{ph.isCover ? ' · Cover' : ''}</div>
                      <p className="text-sm text-[#141414] mt-1 flex-1">{ph.caption}</p>
                      <p className="text-xs text-[#71717A] mt-1">{ph.projectTitle} · {ph.photographer}</p>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          onClick={async () => {
                            await authFetch(`/api/admin/photos/${ph.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) });
                            refreshAll();
                            onDataChange?.();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg bg-[#D62828] text-white cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          onClick={async () => {
                            await authFetch(`/api/admin/photos/${ph.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'rejected' }) });
                            refreshAll();
                            onDataChange?.();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E7EB] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                        <button
                          onClick={async () => {
                            await authFetch(`/api/admin/photos/${ph.id}`, { method: 'PATCH', body: JSON.stringify({ setAsCover: true }) });
                            refreshAll();
                            onDataChange?.();
                          }}
                          className="px-2.5 py-1.5 text-xs rounded-lg border border-[#E5E7EB] hover:border-[#D62828] cursor-pointer"
                        >
                          Set cover
                        </button>
                        <button
                          onClick={async () => {
                            await authFetch(`/api/admin/photos/${ph.id}`, { method: 'DELETE' });
                            showToast('Photo deleted.');
                            refreshAll();
                            onDataChange?.();
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs rounded-lg border border-[#E5E7EB] text-[#71717A] hover:border-[#D62828] hover:text-[#D62828] cursor-pointer"
                          aria-label="Delete photo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* FUNDS & DONATIONS */}
        {tab === 'funds' && (
          <div className="space-y-8">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB] space-y-3">
                <h2 className="font-semibold text-[#141414]">Create Fund Category</h2>
                <input placeholder="Fund title" value={newFund.title} onChange={(e) => setNewFund({ ...newFund, title: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm" />
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder="Category" value={newFund.category} onChange={(e) => setNewFund({ ...newFund, category: e.target.value })} className="px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm" />
                  <input type="number" placeholder="Goal INR" value={newFund.goalInr} onChange={(e) => setNewFund({ ...newFund, goalInr: Number(e.target.value) })} className="px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm" />
                </div>
                <textarea rows={2} placeholder="Short description" value={newFund.description} onChange={(e) => setNewFund({ ...newFund, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm" />
                <button
                  onClick={async () => {
                    const res = await authFetch('/api/admin/funds', { method: 'POST', body: JSON.stringify(newFund) });
                    if (res.ok) {
                      setNewFund({ title: '', category: 'Clean-ups', goalInr: 100000, description: '' });
                      showToast('Fund created!');
                      refreshAll();
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D62828] text-white text-sm font-semibold cursor-pointer"
                >
                  Add fund
                </button>
              </div>

              <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB] space-y-3">
                <h2 className="font-semibold text-[#141414]">Record Offline / Cash Donation</h2>
                <select value={offlineDon.fundId} onChange={(e) => setOfflineDon({ ...offlineDon, fundId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm bg-white">
                  {funds.map((f) => (
                    <option key={f.id} value={f.id}>{f.title}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder="Donor name" value={offlineDon.donorName} onChange={(e) => setOfflineDon({ ...offlineDon, donorName: e.target.value })} className="px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm" />
                  <input type="number" placeholder="Amount INR" value={offlineDon.amountInr} onChange={(e) => setOfflineDon({ ...offlineDon, amountInr: Number(e.target.value) })} className="px-3 py-2 rounded-xl border border-[#E5E7EB] text-sm" />
                </div>
                <label className="flex items-center gap-2 text-xs text-[#52525B]">
                  <input type="checkbox" checked={offlineDon.showOnWall} onChange={(e) => setOfflineDon({ ...offlineDon, showOnWall: e.target.checked })} className="accent-[#D62828]" />
                  Show name on public donor wall
                </label>
                <button
                  onClick={async () => {
                    const res = await authFetch('/api/admin/donations/offline', { method: 'POST', body: JSON.stringify(offlineDon) });
                    if (res.ok) {
                      setOfflineDon({ ...offlineDon, donorName: '', amountInr: 1000 });
                      showToast('Offline donation recorded!');
                      refreshAll();
                    }
                  }}
                  className="px-4 py-2 rounded-xl border border-[#D62828] text-[#D62828] text-sm font-semibold cursor-pointer"
                >
                  Record donation
                </button>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div>
                  <h2 className="font-semibold text-[#141414]">Donations & Real Payment Verification ({donations.length})</h2>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Only verified paid & offline cash entries count toward public totals and appear on the Supporter Wall.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={async () => {
                      const res = await authFetch('/api/admin/funds/recalculate', { method: 'POST' });
                      if (res.ok) {
                        showToast('Verified fund totals recalculated.');
                        refreshAll();
                        onDataChange?.();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#52525B] hover:text-[#141414] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Sync Totals
                  </button>
                  <button onClick={() => downloadCsv('/api/admin/donations/export.csv', 'punarchakra-donations.csv')} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D62828] cursor-pointer">
                    <Download className="w-3.5 h-3.5" /> Export CSV
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto border border-[#E5E7EB] rounded-2xl bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#F7F7F8] text-xs text-[#52525B]">
                    <tr>
                      <th className="px-4 py-3">Receipt</th>
                      <th className="px-4 py-3">Donor</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Method / Ref</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F1F2]">
                    {donations.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-xs text-[#71717A]">
                          No donations recorded yet.
                        </td>
                      </tr>
                    ) : (
                      donations.map((d) => {
                        const isVerified = d.status === 'paid' || d.status === 'recorded_offline';
                        const isLegacyFake = d.status === 'completed' && String(d.paymentRef || '').startsWith('PLEDGE-');
                        const statusLabel =
                          d.status === 'paid'
                            ? 'Verified Paid'
                            : d.status === 'recorded_offline'
                            ? 'Offline Cash'
                            : d.status === 'pending_verification'
                            ? 'Pending Verification'
                            : isLegacyFake
                            ? 'Unverified Test Pledge'
                            : d.status.replace('_', ' ');
                        return (
                          <tr key={d.id} className={d.status === 'pending_verification' ? 'bg-[#FDECEC]/30' : ''}>
                            <td className="px-4 py-3 font-mono text-xs">{d.receiptNumber}</td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-[#141414]">{d.donorName}</div>
                              {d.donorEmail && <div className="text-[11px] text-[#71717A]">{d.donorEmail}</div>}
                            </td>
                            <td className="px-4 py-3 font-semibold tabular-nums">{formatCurrencyINR(d.amountInr)}</td>
                            <td className="px-4 py-3 text-xs">
                              <div className="uppercase font-medium text-[#141414]">{d.paymentMethod}</div>
                              {d.paymentRef && <div className="font-mono text-[11px] text-[#52525B]">{d.paymentRef}</div>}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <span
                                className={`font-semibold ${
                                  isVerified
                                    ? 'text-[#141414]'
                                    : d.status === 'pending_verification'
                                    ? 'text-[#D62828]'
                                    : 'text-[#71717A]'
                                }`}
                              >
                                {statusLabel}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                {!isVerified && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const res = await authFetch(`/api/admin/donations/${d.id}/verify`, { method: 'POST' });
                                      if (res.ok) {
                                        showToast(`Verified ${formatCurrencyINR(d.amountInr)} from ${d.donorName}.`);
                                        refreshAll();
                                        onDataChange?.();
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D62828] text-white text-xs font-semibold hover:bg-[#B01E1E] cursor-pointer"
                                    title="Confirm only after seeing the real credit in your bank/UPI app"
                                  >
                                    <Check className="w-3.5 h-3.5" /> Verify
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await authFetch(`/api/admin/donations/${d.id}`, { method: 'DELETE' });
                                    if (res.ok) {
                                      showToast(`Removed entry for ${d.donorName}. Totals synced.`);
                                      refreshAll();
                                      onDataChange?.();
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5E7EB] text-[#52525B] hover:border-[#D62828] hover:text-[#D62828] text-xs cursor-pointer"
                                  title="Delete fake/unverified entry"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* PRICES & AI KNOWLEDGE SOURCES */}
        {tab === 'data' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-[#141414]">Recycled Plastic Price Overrides</h2>
                <button
                  type="button"
                  disabled={syncingPrices}
                  onClick={async () => {
                    setSyncingPrices(true);
                    setPriceSyncNote('');
                    try {
                      const res = await authFetch('/api/admin/prices/sync-web', { method: 'POST' });
                      const data = await res.json().catch(() => ({}));
                      if (!res.ok) {
                        setPriceSyncNote(data.error || 'Could not sync live web prices right now.');
                        return;
                      }
                      setPriceSyncNote(data.message || `Updated ${data.updatedCount || 0} grade(s) from web sources.`);
                      showToast(`Synced ${data.updatedCount || 0} price grade(s) from web.`);
                      refreshAll();
                      onDataChange?.();
                    } finally {
                      setSyncingPrices(false);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingPrices ? 'animate-spin' : ''}`} />
                  {syncingPrices ? 'Updating from web…' : 'Sync live web prices (AI)'}
                </button>
              </div>
              {priceSyncNote && (
                <div className="p-3 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] text-xs text-[#374151]">
                  {priceSyncNote}
                </div>
              )}
              {prices.map((p) => (
                <div key={p.id} className="p-4 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-between gap-3 text-sm">
                  <div>
                    <div className="font-medium text-[#141414]">{p.resinCode} · {p.grade}</div>
                    <div className="text-xs text-[#71717A]">Current: ₹{p.pricePerKgMin}–₹{p.pricePerKgMax}/kg</div>
                  </div>
                  <button
                    onClick={async () => {
                      await authFetch(`/api/admin/prices/${p.id}`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                          pricePerKgMin: p.pricePerKgMin + 1,
                          pricePerKgMax: p.pricePerKgMax + 1,
                          sourceName: 'Admin Manual Update',
                        }),
                      });
                      showToast(`Updated ${p.grade} (+₹1/kg)`);
                      refreshAll();
                    }}
                    className="px-3 py-1.5 text-xs rounded-lg border border-[#E5E7EB] hover:border-[#D62828] cursor-pointer"
                  >
                    +₹1/kg
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-4">
              <h2 className="font-semibold text-[#141414]">Trusted AI Guide Knowledge Sources</h2>
              <div className="p-5 rounded-2xl bg-white border border-[#E5E7EB] space-y-2.5">
                <input placeholder="Report or article title" value={newSource.title} onChange={(e) => setNewSource({ ...newSource, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] text-sm" />
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder="Organization (e.g. CPCB)" value={newSource.organization} onChange={(e) => setNewSource({ ...newSource, organization: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E7EB] text-sm" />
                  <input placeholder="Category" value={newSource.category} onChange={(e) => setNewSource({ ...newSource, category: e.target.value })} className="px-3 py-2 rounded-lg border border-[#E5E7EB] text-sm" />
                </div>
                <input placeholder="Source URL (https://...)" value={newSource.url} onChange={(e) => setNewSource({ ...newSource, url: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] text-sm" />
                <input placeholder="Short excerpt" value={newSource.excerpt} onChange={(e) => setNewSource({ ...newSource, excerpt: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] text-sm" />
                <textarea rows={2} placeholder="Key facts for AI retrieval" value={newSource.content} onChange={(e) => setNewSource({ ...newSource, content: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-[#E5E7EB] text-sm" />
                <button
                  onClick={async () => {
                    const res = await authFetch('/api/admin/knowledge', { method: 'POST', body: JSON.stringify(newSource) });
                    if (res.ok) {
                      setNewSource({ title: '', organization: '', url: 'https://', category: 'Research', excerpt: '', content: '' });
                      showToast('Trusted source added to AI Guide!');
                      refreshAll();
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#D62828] text-white text-xs font-semibold cursor-pointer"
                >
                  Add source
                </button>
              </div>
              {sources.map((s) => (
                <div key={s.id} className="p-3.5 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-[#141414] truncate">{s.title}</div>
                    <div className="text-[#71717A]">{s.organization} · {s.category}</div>
                  </div>
                  <button
                    onClick={async () => {
                      await authFetch(`/api/admin/knowledge/${s.id}`, { method: 'DELETE' });
                      refreshAll();
                    }}
                    className="text-[#71717A] hover:text-[#D62828] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MESSAGES & TEAM NOTIFICATIONS */}
        {tab === 'messages' && (
          <div className="space-y-3">
            {messages.length === 0 ? (
              <p className="text-sm text-[#71717A]">No team notifications or contact messages yet.</p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="p-5 rounded-2xl bg-white border border-[#E5E7EB] flex flex-col gap-3">
                  <div className="flex flex-wrap justify-between items-start gap-2">
                    <div>
                      <div className="text-sm font-semibold text-[#141414]">
                        {m.subject} {!m.isRead && <span className="text-[#D62828] text-xs">· New</span>}
                      </div>
                      <div className="text-xs text-[#71717A] mt-0.5">{m.name} ({m.email}) · {formatDateShort(m.createdAt)}</div>
                    </div>
                    {!m.isRead && (
                      <button
                        onClick={async () => {
                          await authFetch(`/api/admin/messages/${m.id}/read`, { method: 'PATCH' });
                          refreshAll();
                        }}
                        className="px-3 py-1.5 text-xs rounded-lg border border-[#E5E7EB] hover:border-[#D62828] cursor-pointer shrink-0"
                      >
                        Mark read
                      </button>
                    )}
                  </div>
                  <p className="text-sm text-[#374151] whitespace-pre-wrap leading-relaxed bg-[#F7F7F8] p-3.5 rounded-xl border border-[#E5E7EB]">
                    {m.message}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(m.message)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-xs font-semibold"
                    >
                      <Send className="w-3.5 h-3.5" /> Forward to WhatsApp
                    </a>
                    <a
                      href={String(generalSettings['whatsappGroupUrl'] || DEFAULT_WHATSAPP_GROUP_URL)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => navigator.clipboard?.writeText(m.message).catch(() => undefined)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E7EB] hover:border-[#D62828] text-[#141414] text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-[#D62828]" /> Copy & open group
                    </a>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* HEALTH & AUTO-HEAL */}
        {tab === 'health' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 p-6 rounded-2xl bg-white border border-[#E5E7EB]">
              <div className="flex items-start gap-3">
                <Activity className="w-6 h-6 text-[#D62828] mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-lg font-semibold text-[#141414]">
                    {diag?.healthy ? 'All systems healthy' : 'Issues detected — ready to auto-repair'}
                  </h2>
                  <p className="text-xs text-[#52525B] mt-0.5">
                    Automatic error finder scans database health, live counter drift, project links, cache, and captured runtime errors.
                  </p>
                </div>
              </div>
              <button
                disabled={healing}
                onClick={async () => {
                  setHealing(true);
                  try {
                    const res = await authFetch('/api/admin/diagnostics/heal', { method: 'POST' });
                    const d = await res.json();
                    if (res.ok) {
                      setHealLog(d.fixesApplied || []);
                      setDiag(d.report || null);
                      showToast('Auto-scan and repair complete!');
                      refreshAll();
                      onDataChange?.();
                    }
                  } finally {
                    setHealing(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                <Wrench className="w-4 h-4" />
                {healing ? 'Scanning & Fixing…' : 'Scan & Auto-Repair Now'}
              </button>
            </div>

            {healLog.length > 0 && (
              <div className="p-4 rounded-xl bg-[#FDECEC]/60 border border-[#F5B7B7] text-xs text-[#7F1D1D] space-y-1">
                <div className="font-semibold">Actions completed automatically:</div>
                {healLog.map((item, i) => (
                  <div key={i}>• {item}</div>
                ))}
              </div>
            )}

            {diag && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Database', value: diag.dbHealthy ? `OK (${diag.dbLatencyMs} ms)` : 'Error' },
                  { label: 'Server Memory', value: `${diag.memoryMb} MB` },
                  { label: 'Cached Responses', value: String(diag.cacheEntries) },
                  { label: 'Uptime', value: `${Math.floor(diag.uptimeSec / 60)}m ${diag.uptimeSec % 60}s` },
                  { label: 'AI Key Active', value: diag.geminiConfigured ? 'Yes' : 'Missing' },
                  { label: 'WhatsApp Webhook', value: diag.whatsappWebhookConfigured ? 'Active' : 'Manual link' },
                  { label: 'Active Rate Buckets', value: String(diag.rateLimitBuckets) },
                  { label: 'Open Errors', value: String(diag.recentErrors.length) },
                ].map((stat) => (
                  <div key={stat.label} className="p-4 rounded-2xl bg-white border border-[#E5E7EB]">
                    <div className="text-xs text-[#71717A]">{stat.label}</div>
                    <div className="text-lg font-bold text-[#141414] mt-1 tabular-nums">{stat.value}</div>
                  </div>
                ))}
              </div>
            )}

            {diag && diag.issues.length > 0 && (
              <div className="p-5 rounded-2xl bg-white border border-[#F5B7B7]">
                <h3 className="text-sm font-semibold text-[#B01E1E]">Detected issues</h3>
                <ul className="mt-2 space-y-1 text-xs text-[#7F1D1D] list-disc pl-4">
                  {diag.issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="p-5 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB]">
              <h3 className="text-sm font-semibold text-[#141414] mb-2">
                Auto-Captured Error Log ({diag?.recentErrors.length ?? 0})
              </h3>
              {!diag || diag.recentErrors.length === 0 ? (
                <p className="text-xs text-[#52525B]">Zero runtime errors captured.</p>
              ) : (
                <div className="space-y-2">
                  {diag.recentErrors.map((e) => (
                    <div key={e.id} className="p-3 rounded-xl bg-white border border-[#E5E7EB] text-xs">
                      <div className="font-semibold text-[#D62828] uppercase">{e.source} · {e.kind}</div>
                      <div className="text-[#141414] mt-0.5">{e.message}</div>
                      <div className="text-[#71717A] mt-0.5">{e.path} · {formatDateShort(e.at)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ADMINS (STRICTLY 3 FELLOWS) */}
        {tab === 'fellows' && (
          <div className="max-w-2xl space-y-6">
            <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB]">
              <h2 className="text-lg font-semibold text-[#141414]">
                Authorized Admin Fellows ({fellows.length} / {maxAdmins})
              </h2>
              <p className="text-xs text-[#52525B] mt-1">
                Punarchakra strictly permits only {maxAdmins} admin accounts to create projects, delete projects, or manage data. All fellows sign in via the separate <strong>/admin</strong> portal page (Settings icon in the header).
              </p>

              <div className="mt-5 space-y-3">
                {fellows.map((f, idx) => (
                  <div
                    key={f.email}
                    className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#141414]">
                        {idx + 1}. {f.name} {f.isPrimary ? '· Lead Admin' : ''}
                      </div>
                      <div className="text-xs text-[#52525B]">{f.email}</div>
                      <div className="text-[11px] text-[#71717A] mt-0.5">
                        {f.hasPassword ? 'Password active (or Google Sign-In)' : 'Google Sign-In only until password is set'}
                      </div>
                    </div>
                    {isPrimaryAdmin && !f.isPrimary && (
                      <button
                        onClick={async () => {
                          const res = await authFetch(`/api/admin/fellows/${encodeURIComponent(f.email)}`, {
                            method: 'DELETE',
                          });
                          if (res.ok) {
                            showToast(`Removed admin fellow ${f.email}.`);
                            refreshAll();
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#F5B7B7] text-xs font-medium text-[#D62828] hover:bg-[#FDECEC] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {isPrimaryAdmin && (
              <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB] space-y-4">
                <h3 className="font-semibold text-[#141414]">
                  {fellows.length >= maxAdmins
                    ? `All ${maxAdmins} admin slots are full (remove one to replace)`
                    : `Add Admin Fellow (${maxAdmins - fellows.length} slot${maxAdmins - fellows.length === 1 ? '' : 's'} left)`}
                </h3>
                {fellowError && (
                  <div className="p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">{fellowError}</div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    placeholder="Fellow full name"
                    value={newFellow.name}
                    onChange={(e) => setNewFellow({ ...newFellow, name: e.target.value })}
                    className="px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                  />
                  <input
                    type="email"
                    placeholder="Fellow Gmail address"
                    value={newFellow.email}
                    onChange={(e) => setNewFellow({ ...newFellow, email: e.target.value })}
                    className="px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                  />
                </div>
                <input
                  type="password"
                  placeholder="Initial password (8+ characters)"
                  value={newFellow.password}
                  onChange={(e) => setNewFellow({ ...newFellow, password: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
                <button
                  onClick={async () => {
                    setFellowError('');
                    const res = await authFetch('/api/admin/fellows', {
                      method: 'POST',
                      body: JSON.stringify(newFellow),
                    });
                    const d = await res.json().catch(() => ({}));
                    if (!res.ok) {
                      setFellowError(d.error || 'Could not save admin fellow.');
                      return;
                    }
                    setNewFellow({ name: '', email: '', password: '' });
                    showToast('Admin fellow saved.');
                    refreshAll();
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-sm font-semibold cursor-pointer"
                >
                  Save Admin Fellow
                </button>
              </div>
            )}
          </div>
        )}

        {/* SETTINGS */}
        {tab === 'settings' && (
          <div className="max-w-2xl space-y-6">
            <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB] space-y-4">
              <div>
                <h2 className="font-semibold text-[#141414]">Organisation & Contact Settings</h2>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Shown live in the website footer, Contact page, and Privacy Policy.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Contact Gmail / Email</label>
                <input
                  type="email"
                  placeholder="yourname@gmail.com"
                  value={String(generalSettings['contactEmail'] || '')}
                  onChange={(e) => setGeneralSettings({ ...generalSettings, contactEmail: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Admin / Contact Phone Number</label>
                <input
                  type="tel"
                  placeholder="+91 76010 18477"
                  value={String(generalSettings['contactPhone'] || '+91 76010 18477')}
                  onChange={(e) => setGeneralSettings({ ...generalSettings, contactPhone: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
                <p className="text-[11px] text-[#71717A]">Displayed in the footer and Contact page.</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Admin WhatsApp Number (receives team registrations)</label>
                <input
                  type="tel"
                  placeholder="+91 76010 18477"
                  value={String(generalSettings['adminWhatsappNumber'] || generalSettings['contactPhone'] || '+91 76010 18477')}
                  onChange={(e) => setGeneralSettings({ ...generalSettings, adminWhatsappNumber: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
                <p className="text-[11px] text-[#71717A]">When a volunteer creates or joins a team, the pre-filled WhatsApp summary goes straight to this number.</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Fund Support Contact Phone Number</label>
                <input
                  type="tel"
                  placeholder="+91 76010 18477"
                  value={String(generalSettings['fundContactPhone'] || generalSettings['contactPhone'] || '+91 76010 18477')}
                  onChange={(e) => setGeneralSettings({ ...generalSettings, fundContactPhone: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
                <p className="text-[11px] text-[#71717A]">Shown live on the Funds page for donors needing payment help.</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Hub Address / City</label>
                <input
                  placeholder="City, State, India"
                  value={String(generalSettings['address'] || '')}
                  onChange={(e) => setGeneralSettings({ ...generalSettings, address: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">WhatsApp Group Invite Link</label>
                <input
                  placeholder="https://chat.whatsapp.com/..."
                  value={String(generalSettings['whatsappGroupUrl'] || generalSettings['whatsappNumber'] || '')}
                  onChange={(e) =>
                    setGeneralSettings({
                      ...generalSettings,
                      whatsappNumber: e.target.value,
                      whatsappGroupUrl: e.target.value,
                    })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB] space-y-4">
              <div>
                <h2 className="font-semibold text-[#141414]">Real Fund Receiving Settings (UPI)</h2>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Enter your real UPI ID to receive genuine transfers directly in GPay, PhonePe, Paytm, or BHIM. Every donor submits their UTR reference and waits in the Funds tab until you verify real credit in your bank app.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#374151]">Real UPI ID</label>
                  <input
                    placeholder="yourname@okaxis or number@ybl"
                    value={String(generalSettings['upiId'] || '')}
                    onChange={(e) => setGeneralSettings({ ...generalSettings, upiId: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#374151]">UPI Payee / Account Name</label>
                  <input
                    placeholder="Punarchakra"
                    value={String(generalSettings['upiPayeeName'] || '')}
                    onChange={(e) => setGeneralSettings({ ...generalSettings, upiPayeeName: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Optional Bank Transfer Instructions</label>
                <textarea
                  rows={2}
                  placeholder="Optional note shown under the UPI QR code (e.g., Bank name / account instructions)"
                  value={String(generalSettings['bankDetailsNote'] || '')}
                  onChange={(e) => setGeneralSettings({ ...generalSettings, bankDetailsNote: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-[#374151] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(generalSettings['enableTaxReceipts80G'])}
                  onChange={(e) => setGeneralSettings({ ...generalSettings, enableTaxReceipts80G: e.target.checked })}
                  className="accent-[#D62828]"
                />
                Enable optional PAN / 80G tax-receipt fields on Funds page
              </label>

              {settingsError && (
                <div className="p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">{settingsError}</div>
              )}

              <button
                onClick={async () => {
                  setSettingsError('');
                  const res = await authFetch('/api/admin/settings/general', {
                    method: 'PUT',
                    body: JSON.stringify(generalSettings),
                  });
                  const data = await res.json().catch(() => ({}));
                  if (!res.ok) {
                    setSettingsError(data.error || 'Could not save settings.');
                    return;
                  }
                  showToast('Settings saved and updated live across the site.');
                  onDataChange?.();
                }}
                className="px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-sm font-semibold cursor-pointer"
              >
                Save settings
              </button>
            </div>

            <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB] space-y-4">
              <div>
                <h2 className="font-semibold text-[#141414]">Home Page Hero Text (EN / TE)</h2>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Control the main headline and subtitle displayed at the top of the home page.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#374151]">Headline (English)</label>
                  <input
                    value={String(heroSettings['headlineEn'] || '')}
                    onChange={(e) => setHeroSettings({ ...heroSettings, headlineEn: e.target.value })}
                    placeholder="Give plastic a second life"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#374151]">Headline (Telugu)</label>
                  <input
                    value={String(heroSettings['headlineTe'] || '')}
                    onChange={(e) => setHeroSettings({ ...heroSettings, headlineTe: e.target.value })}
                    placeholder="ప్లాస్టిక్‌కు రెండో జీవితం ఇద్దాం"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Subtitle (English)</label>
                <textarea
                  rows={2}
                  value={String(heroSettings['subtitleEn'] || '')}
                  onChange={(e) => setHeroSettings({ ...heroSettings, subtitleEn: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#374151]">Subtitle (Telugu)</label>
                <textarea
                  rows={2}
                  value={String(heroSettings['subtitleTe'] || '')}
                  onChange={(e) => setHeroSettings({ ...heroSettings, subtitleTe: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
              </div>
              <button
                onClick={async () => {
                  const res = await authFetch('/api/admin/settings/hero', {
                    method: 'PUT',
                    body: JSON.stringify(heroSettings),
                  });
                  if (res.ok) {
                    showToast('Home hero text updated live.');
                    onDataChange?.();
                  } else {
                    showToast('Could not update hero text.');
                  }
                }}
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#FDECEC] text-[#D62828] border border-[#D62828] text-sm font-semibold cursor-pointer"
              >
                Save hero text
              </button>
            </div>
          </div>
        )}
          </div>
        </div>
      </div>

      {/* Global Create Project Modal (accessible from header + Quick Actions + Projects tab) */}
      {showCreateModal && (
        <CreateProjectModal
          onClose={() => setShowCreateModal(false)}
          onCreated={() => {
            setShowCreateModal(false);
            showToast('Project published!');
            refreshAll();
            onDataChange?.();
          }}
        />
      )}

      {/* In-app Password-Protected Delete Confirmation Modal (no window.confirm) */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => {
            setConfirmDelete(null);
            setDeletePassword('');
            setDeleteError('');
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-[#E5E7EB] p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-[#141414]">
              Delete {confirmDelete.kind === 'project' ? 'project' : 'team'}?
            </h3>
            <p className="text-sm text-[#52525B]">
              Are you sure you want to permanently remove <strong>{confirmDelete.name}</strong>
              {confirmDelete.kind === 'project' ? ' and its linked teams/photos' : ''}? This cannot be undone.
            </p>
            {confirmDelete.kind === 'project' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#141414]">
                  Enter Admin Password to confirm removal
                </label>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    setDeleteError('');
                  }}
                  placeholder="Enter your admin password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#D62828] focus:outline-none text-sm"
                />
              </div>
            )}
            {deleteError && (
              <div className="p-2.5 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">
                {deleteError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  setConfirmDelete(null);
                  setDeletePassword('');
                  setDeleteError('');
                }}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] text-sm font-medium text-[#52525B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={deletingItem || (confirmDelete.kind === 'project' && !deletePassword.trim())}
                className="px-4 py-2 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {deletingItem ? 'Removing…' : 'Yes, delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
