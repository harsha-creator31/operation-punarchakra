import React, { useEffect, useState, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Search,
  MapPin,
  Calendar,
  MessageCircle,
  ArrowLeft,
  Users,
  Plus,
  Lock,
  Trash2,
  Camera,
  CheckCircle2,
  X,
} from 'lucide-react';
import type { Lang } from '../lib/i18n';
import type { ProjectItem, ProjectPhoto } from '../types';
import { auth, authFetch, getAdminSession, subscribeAdminSession } from '../lib/firebase';
import { buildWhatsAppUrl, compressAndStripImage, formatDateShort } from '../lib/utils';
import { CreateProjectModal } from '../components/CreateProjectModal';

function useAdminStatus() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');

  useEffect(() => {
    let active = true;
    const checkAdmin = async () => {
      const mem = getAdminSession();
      if (!mem.token && !auth.currentUser) {
        if (active) {
          setIsAdmin(false);
          setAdminEmail('');
        }
        return;
      }
      try {
        const res = await authFetch('/api/admin/me');
        if (res.ok) {
          const d = await res.json();
          if (active && d.user?.role === 'admin') {
            setIsAdmin(true);
            setAdminEmail(d.user.email || '');
            return;
          }
        }
      } catch {
        // ignore
      }
      if (active) {
        setIsAdmin(false);
        setAdminEmail('');
      }
    };

    const unsubMem = subscribeAdminSession(() => void checkAdmin());
    const unsubFb = onAuthStateChanged(auth, () => void checkAdmin());
    void checkAdmin();

    return () => {
      active = false;
      unsubMem();
      unsubFb();
    };
  }, []);

  return { isAdmin, adminEmail };
}

export const ProjectsPage: React.FC<{
  lang: Lang;
  navigate: (to: string) => void;
  whatsappNumber?: string;
  onDataChange?: () => void;
}> = ({ lang, navigate, whatsappNumber = '', onDataChange }) => {
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [status, setStatus] = useState('');
  const [plastic, setPlastic] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  const { isAdmin, adminEmail } = useAdminStatus();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ProjectItem | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteModalError, setDeleteModalError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (plastic) params.set('plastic', plastic);
    if (search.trim()) params.set('q', search.trim());

    fetch(`/api/projects?${params.toString()}`, { signal: controller.signal })
      .then((r) => r.json())
      .then((d) => setProjects(d.projects || []))
      .catch(() => undefined)
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [status, plastic, search, reloadTick]);

  const handleCreated = () => {
    setShowCreateModal(false);
    setReloadTick((t) => t + 1);
    onDataChange?.();
  };

  const handleDeleteProject = async () => {
    if (!confirmDelete) return;
    if (!deletePassword.trim()) {
      setDeleteModalError('Please enter your admin password to remove this project.');
      return;
    }
    setDeleting(true);
    setActionError('');
    setDeleteModalError('');
    try {
      const res = await authFetch(`/api/admin/projects/${confirmDelete.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ adminPassword: deletePassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteModalError(data.error || 'Incorrect admin password.');
        return;
      }
      setConfirmDelete(null);
      setDeletePassword('');
      setDeleteModalError('');
      setReloadTick((t) => t + 1);
      onDataChange?.();
    } catch (err) {
      setDeleteModalError(err instanceof Error ? err.message : 'Could not remove project.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-3xl sm:text-4xl font-bold text-[#141414]">
            {lang === 'te' ? 'మా ప్రాజెక్టులు' : 'Community Projects'}
          </h1>
          <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
          <p className="mt-4 text-base text-[#52525B]">
            {lang === 'te'
              ? 'రాబోయే లేదా జరుగుతున్న ప్లాస్టిక్ శుద్ధి కార్యక్రమాలను చూసి మీ బృందంతో చేరండి.'
              : 'Browse cleanup drives and sorting hubs. Anyone can join a project and share photos; only authorized admins can create or remove projects.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin ? (
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              Create New Project
            </button>
          ) : (
            <button
              onClick={() => navigate('/admin')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#E5E7EB] hover:border-[#D62828] text-xs font-medium text-[#52525B] hover:text-[#141414] cursor-pointer transition-colors"
            >
              <Lock className="w-3.5 h-3.5 text-[#D62828]" />
              Admin login
            </button>
          )}
        </div>
      </div>

      {isAdmin && (
        <div className="mt-4 text-xs text-[#52525B]">
          Signed in as admin fellow ({adminEmail}) · You can create new projects, manage teams, or remove projects.
        </div>
      )}

      {actionError && (
        <div className="mt-4 p-3 rounded-xl bg-[#FDECEC] text-sm text-[#B01E1E]">{actionError}</div>
      )}

      {/* Filters */}
      <div className="mt-8 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by project name or city…"
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-[#E5E7EB] focus:border-[#D62828] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {['', 'upcoming', 'ongoing', 'done'].map((st) => (
            <button
              key={st || 'all'}
              onClick={() => setStatus(st)}
              className={`px-4 py-2 text-sm font-medium rounded-xl border cursor-pointer transition-colors ${
                status === st
                  ? 'bg-[#D62828] text-white border-[#D62828]'
                  : 'bg-white text-[#52525B] border-[#E5E7EB] hover:border-[#D62828]'
              }`}
            >
              {st ? st[0]!.toUpperCase() + st.slice(1) : 'All'}
            </button>
          ))}
          <select
            value={plastic}
            onChange={(e) => setPlastic(e.target.value)}
            aria-label="Filter by plastic type"
            className="px-3.5 py-2 text-sm rounded-xl border border-[#E5E7EB] bg-white text-[#141414]"
          >
            <option value="">All plastics</option>
            {['PET', 'HDPE', 'LDPE', 'PP', 'Other'].map((pl) => (
              <option key={pl} value={pl}>
                {pl}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="mt-12 text-sm text-[#71717A]">Loading projects…</div>
      ) : projects.length === 0 ? (
        <div className="mt-12 p-10 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] text-center">
          <h2 className="text-xl font-semibold text-[#141414]">
            {status || plastic || search.trim()
              ? 'No matching projects found'
              : 'Starting fresh from zero'}
          </h2>
          <p className="mt-2 text-sm text-[#52525B] max-w-lg mx-auto">
            {status || plastic || search.trim()
              ? 'Try clearing your search or status filter to view all drives.'
              : 'Punarchakra has not launched its first cleanup drive yet. Once an authorized admin publishes a project, anyone can click Join and upload project photos.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {isAdmin ? (
              <button
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-sm font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Create First Project
              </button>
            ) : (
              <button
                onClick={() => navigate('/admin')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-sm font-semibold cursor-pointer"
              >
                <Lock className="w-4 h-4" /> Admin Login
              </button>
            )}
            <a
              href={buildWhatsAppUrl(
                whatsappNumber,
                'Hello Punarchakra! Please notify me when the first cleanup project opens.'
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
        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {projects.map((p) => {
            const pct = Math.min(100, Math.round((p.collectedKg / Math.max(1, p.goalKg)) * 100));
            const teamCount = p.teamCount ?? 0;
            return (
              <div
                key={p.id}
                className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden shadow-sm flex flex-col relative"
              >
                <button
                  onClick={() => navigate(`/projects/${p.slug}`)}
                  className="h-48 overflow-hidden cursor-pointer block w-full text-left bg-[#F7F7F8]"
                >
                  <img
                    src={p.coverImage}
                    alt={p.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                  />
                </button>
                {isAdmin && (
                  <button
                    onClick={() => setConfirmDelete(p)}
                    title="Remove project (Admin only)"
                    aria-label={`Remove ${p.title}`}
                    className="absolute top-3 right-3 p-2 rounded-xl bg-white/95 hover:bg-[#FDECEC] text-[#D62828] border border-[#E5E7EB] shadow-sm cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <div className="p-6 flex-1 flex flex-col">
                  <div className="flex items-center gap-2 text-xs text-[#71717A]">
                    <span className="capitalize font-semibold text-[#D62828]">{p.status}</span>
                    <span>·</span>
                    <span>{formatDateShort(p.eventDate)}</span>
                  </div>
                  <button onClick={() => navigate(`/projects/${p.slug}`)} className="text-left cursor-pointer">
                    <h2 className="text-lg font-semibold text-[#141414] mt-2 hover:text-[#D62828] transition-colors">
                      {lang === 'te' && p.titleTe ? p.titleTe : p.title}
                    </h2>
                  </button>
                  <p className="text-sm text-[#52525B] mt-2 line-clamp-2 flex-1">
                    {lang === 'te' && p.summaryTe ? p.summaryTe : p.summary}
                  </p>
                  <div className="mt-4 flex items-center gap-4 text-xs text-[#52525B]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#D62828]" /> {p.location}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {teamCount} {teamCount === 1 ? 'team' : 'teams'}
                    </span>
                  </div>
                  <div className="mt-4 pt-4 border-t border-[#F1F1F2]">
                    <div className="flex justify-between text-xs text-[#52525B] mb-1.5 tabular-nums">
                      <span>{p.collectedKg.toLocaleString('en-IN')} kg collected</span>
                      <span>Goal {p.goalKg.toLocaleString('en-IN')} kg</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F1F1F2] overflow-hidden">
                      <div className="h-full bg-[#D62828]" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-4 flex items-center gap-3">
                      <button
                        onClick={() => navigate(`/projects/${p.slug}`)}
                        className="flex-1 py-2 text-sm font-semibold rounded-xl border border-[#E5E7EB] hover:border-[#D62828] text-[#141414] cursor-pointer"
                      >
                        Details
                      </button>
                      <button
                        onClick={() => navigate(`/join?project=${p.id}`)}
                        className="flex-1 py-2 text-sm font-semibold rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white cursor-pointer"
                      >
                        Join
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showCreateModal && (
        <CreateProjectModal
          onClose={() => setShowCreateModal(false)}
          onCreated={handleCreated}
        />
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => {
            setConfirmDelete(null);
            setDeletePassword('');
            setDeleteModalError('');
          }}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-lg font-bold text-[#141414]">Remove project?</h3>
              <button
                onClick={() => {
                  setConfirmDelete(null);
                  setDeletePassword('');
                  setDeleteModalError('');
                }}
                aria-label="Close"
                className="p-1 text-[#71717A] hover:text-[#141414] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="mt-2 text-sm text-[#52525B]">
              This will permanently remove <strong>{confirmDelete.title}</strong> along with its registered teams and uploaded photos.
            </p>
            <div className="mt-4 space-y-1.5">
              <label className="block text-xs font-semibold text-[#141414]">
                Enter Admin Password to confirm
              </label>
              <input
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => {
                  setDeletePassword(e.target.value);
                  setDeleteModalError('');
                }}
                placeholder="Enter your admin password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#D62828] focus:outline-none text-sm"
              />
            </div>
            {deleteModalError && (
              <div className="mt-3 p-2.5 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">
                {deleteModalError}
              </div>
            )}
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                onClick={() => {
                  setConfirmDelete(null);
                  setDeletePassword('');
                  setDeleteModalError('');
                }}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] text-sm font-medium text-[#141414] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteProject}
                disabled={deleting || !deletePassword.trim()}
                className="px-4 py-2 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-sm font-semibold text-white cursor-pointer"
              >
                {deleting ? 'Removing…' : 'Remove project'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ProjectDetailPage: React.FC<{
  slug: string;
  lang: Lang;
  navigate: (to: string) => void;
  onDataChange?: () => void;
}> = ({ slug, lang, navigate, onDataChange }) => {
  const { isAdmin, adminEmail } = useAdminStatus();
  const [data, setData] = useState<{
    project: ProjectItem;
    teams: Array<{ id: number; teamName: string; leaderName: string; memberCount: number }>;
    photos: ProjectPhoto[];
    updates: Array<{ id: number; authorName: string; content: string; createdAt: string }>;
  } | null>(null);
  const [error, setError] = useState('');
  const [confirmProjectDelete, setConfirmProjectDelete] = useState(false);
  const [detailDeletePassword, setDetailDeletePassword] = useState('');
  const [detailDeleteError, setDetailDeleteError] = useState('');
  const [detailDeleting, setDetailDeleting] = useState(false);

  // Direct Photo Upload state (for Admin, Team Leaders, and Group Members)
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [uploaderName, setUploaderName] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState<number | ''>('');
  const [plasticTag, setPlasticTag] = useState('');
  const [updateNote, setUpdateNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState('');
  const [uploadErr, setUploadErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const loadDetail = () => {
    fetch(`/api/projects/${encodeURIComponent(slug)}`)
      .then((r) => {
        if (!r.ok) throw new Error('Project not found.');
        return r.json();
      })
      .then(setData)
      .catch((e) => setError(e.message));
  };

  useEffect(() => {
    loadDetail();
  }, [slug]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadErr('');
    try {
      const clean = await compressAndStripImage(file, 1280, 0.82);
      setUploadPreview(clean);
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Invalid photo.');
    }
  };

  const handlePhotoUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !uploadPreview) {
      setUploadErr('Please select a photo first.');
      return;
    }
    setUploading(true);
    setUploadErr('');
    setUploadMsg('');
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const res = await (isAdmin
        ? authFetch(`/api/projects/${data.project.id}/photos`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              imageData: uploadPreview,
              caption: caption.trim(),
              uploaderName: uploaderName.trim() || `Admin (${adminEmail.split('@')[0]})`,
              teamId: selectedTeamId ? Number(selectedTeamId) : undefined,
              plasticTag: plasticTag || undefined,
              updateNote: updateNote.trim() || undefined,
            }),
          })
        : fetch(`/api/projects/${data.project.id}/photos`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              imageData: uploadPreview,
              caption: caption.trim(),
              uploaderName: uploaderName.trim() || undefined,
              teamId: selectedTeamId ? Number(selectedTeamId) : undefined,
              plasticTag: plasticTag || undefined,
              updateNote: updateNote.trim() || undefined,
            }),
          }));
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Upload failed.');
      setUploadMsg('Photo shared! It is now visible here and on the Home gallery.');
      setUploadPreview(null);
      setCaption('');
      setPlasticTag('');
      setUpdateNote('');
      loadDetail();
      onDataChange?.();
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePhoto = async (photoId: number) => {
    const res = await authFetch(`/api/admin/photos/${photoId}`, { method: 'DELETE' });
    if (res.ok) {
      loadDetail();
      onDataChange?.();
    }
  };

  const handleDeleteTeam = async (teamId: number) => {
    const res = await authFetch(`/api/admin/teams/${teamId}`, { method: 'DELETE' });
    if (res.ok) {
      loadDetail();
      onDataChange?.();
    }
  };

  const handleDeleteProject = async () => {
    if (!data) return;
    if (!detailDeletePassword.trim()) {
      setDetailDeleteError('Please enter your admin password to remove this project.');
      return;
    }
    setDetailDeleting(true);
    setDetailDeleteError('');
    try {
      const res = await authFetch(`/api/admin/projects/${data.project.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ adminPassword: detailDeletePassword }),
      });
      const resJson = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDetailDeleteError(resJson.error || 'Incorrect admin password.');
        return;
      }
      setDetailDeletePassword('');
      onDataChange?.();
      navigate('/projects');
    } finally {
      setDetailDeleting(false);
    }
  };

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 text-center">
        <p className="text-[#D62828] font-medium">{error}</p>
        <button onClick={() => navigate('/projects')} className="mt-4 text-sm underline cursor-pointer">
          Back to projects
        </button>
      </div>
    );
  }
  if (!data) {
    return <div className="max-w-5xl mx-auto px-4 py-20 text-sm text-[#71717A]">Loading project…</div>;
  }

  const { project, teams, photos, updates } = data;
  const pct = Math.min(100, Math.round((project.collectedKg / Math.max(1, project.goalKg)) * 100));

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <button
          onClick={() => navigate('/projects')}
          className="inline-flex items-center gap-1.5 text-sm text-[#52525B] hover:text-[#D62828] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> All projects
        </button>
        {isAdmin && (
          <button
            onClick={() => setConfirmProjectDelete(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#FDECEC] text-[#D62828] hover:bg-[#FDECEC] text-xs font-semibold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Remove project
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7">
          <img
            src={project.coverImage}
            alt={project.title}
            referrerPolicy="no-referrer"
            className="w-full h-80 sm:h-96 object-cover rounded-2xl border border-[#E5E7EB]"
          />
          <div className="mt-8">
            <h2 className="text-xl font-semibold text-[#141414]">About this project</h2>
            <p className="mt-3 text-base text-[#374151] leading-relaxed">
              {lang === 'te' && project.descriptionTe ? project.descriptionTe : project.description}
            </p>
          </div>

          {/* Photo gallery + Upload for Admin, Team Leaders & Group Members */}
          <div className="mt-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-[#141414]">
                  Project photos ({photos.length})
                </h2>
                <p className="text-xs text-[#71717A] mt-0.5">
                  Shared by admin, team leaders, and group members — displayed live with details until deleted.
                </p>
              </div>
              <button
                onClick={() => setShowUploadForm((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-xs font-semibold cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                {showUploadForm ? 'Close upload' : 'Share photo'}
              </button>
            </div>

            {showUploadForm && (
              <form
                onSubmit={handlePhotoUpload}
                className="mt-4 p-5 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-4"
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full py-5 border-2 border-dashed border-[#D4D4D8] hover:border-[#D62828] rounded-xl bg-white text-center cursor-pointer transition-colors"
                >
                  <Camera className="w-6 h-6 text-[#D62828] mx-auto" />
                  <div className="mt-1 text-sm font-medium text-[#141414]">
                    {uploadPreview ? 'Photo selected (tap to change)' : 'Tap to upload a project photo'}
                  </div>
                  <div className="text-xs text-[#71717A]">GPS metadata is automatically stripped on your device</div>
                </button>
                {uploadPreview && (
                  <img
                    src={uploadPreview}
                    alt="Upload preview"
                    className="max-h-56 rounded-xl border border-[#E5E7EB] object-cover"
                  />
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">
                      Your name / role {isAdmin ? '(Admin)' : '(Leader or member)'}
                    </label>
                    <input
                      value={uploaderName}
                      onChange={(e) => setUploaderName(e.target.value)}
                      placeholder={isAdmin ? 'Punarchakra Admin' : 'e.g., Ravi (Team Leader)'}
                      className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">Group / Team (optional)</label>
                    <select
                      value={selectedTeamId}
                      onChange={(e) => setSelectedTeamId(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-sm"
                    >
                      <option value="">General / Admin photo</option>
                      {teams.map((tm) => (
                        <option key={tm.id} value={tm.id}>
                          {tm.teamName} (Lead: {tm.leaderName})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-[#52525B] mb-1">Photo caption</label>
                    <input
                      required
                      value={caption}
                      onChange={(e) => setCaption(e.target.value)}
                      placeholder="e.g., Collected 25 kg PET bottles near east ghat"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">Plastic type</label>
                    <select
                      value={plasticTag}
                      onChange={(e) => setPlasticTag(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-sm"
                    >
                      <option value="">Any / Mixed</option>
                      {['PET', 'HDPE', 'PVC', 'LDPE', 'PP', 'PS', 'Other'].map((pl) => (
                        <option key={pl} value={pl}>
                          {pl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Short note (optional)</label>
                  <input
                    value={updateNote}
                    onChange={(e) => setUpdateNote(e.target.value)}
                    placeholder="Share a quick progress update with volunteers"
                    className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-white text-sm"
                  />
                </div>
                {uploadErr && <div className="text-xs text-[#B01E1E]">{uploadErr}</div>}
                {uploadMsg && (
                  <div className="flex items-center gap-2 text-xs text-[#141414]">
                    <CheckCircle2 className="w-4 h-4 text-[#D62828]" /> {uploadMsg}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                >
                  {uploading ? 'Publishing…' : 'Publish photo now'}
                </button>
              </form>
            )}

            {photos.length === 0 ? (
              <p className="mt-4 text-sm text-[#71717A]">
                No photos uploaded yet. Admin, team leaders, or group members can share the first field photo above.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {photos.map((ph) => (
                  <figure key={ph.id} className="rounded-xl overflow-hidden border border-[#E5E7EB] bg-white relative">
                    <img
                      src={ph.imageData}
                      alt={ph.altText || ph.caption}
                      className="w-full h-52 object-cover"
                    />
                    {isAdmin && (
                      <button
                        onClick={() => handleDeletePhoto(ph.id)}
                        title="Delete photo"
                        aria-label="Delete photo"
                        className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-white/95 text-[#D62828] border border-[#E5E7EB] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <figcaption className="p-3 space-y-1">
                      <div className="text-sm font-medium text-[#141414]">{ph.caption}</div>
                      <div className="text-xs text-[#71717A]">
                        {ph.photographer} · {formatDateShort(ph.createdAt)}
                      </div>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </div>

          {/* Updates */}
          <div className="mt-10">
            <h2 className="text-xl font-semibold text-[#141414]">Field updates</h2>
            {updates.length === 0 ? (
              <p className="mt-3 text-sm text-[#71717A]">No field updates posted yet.</p>
            ) : (
              <div className="mt-4 space-y-3">
                {updates.map((u) => (
                  <div key={u.id} className="p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]">
                    <div className="text-xs text-[#71717A]">
                      {u.authorName} · {formatDateShort(u.createdAt)}
                    </div>
                    <p className="mt-1 text-sm text-[#141414]">{u.content}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Action sidebar */}
        <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
          <div className="p-6 rounded-2xl bg-white border border-[#E5E7EB] shadow-sm">
            <div className="text-xs font-semibold text-[#D62828] capitalize">{project.status}</div>
            <h1 className="text-2xl font-bold text-[#141414] mt-1">
              {lang === 'te' && project.titleTe ? project.titleTe : project.title}
            </h1>
            <div className="mt-4 space-y-2 text-sm text-[#52525B]">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#D62828]" /> {project.location}
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#D62828]" /> {formatDateShort(project.eventDate)}
              </div>
              <div className="text-xs text-[#71717A]">
                Plastic focus: {(project.plasticTypes || []).join(' · ')}
              </div>
            </div>

            <div className="mt-6">
              <div className="flex justify-between text-sm font-medium text-[#141414] tabular-nums">
                <span>{project.collectedKg.toLocaleString('en-IN')} kg</span>
                <span className="text-[#52525B]">Goal {project.goalKg.toLocaleString('en-IN')} kg</span>
              </div>
              <div className="mt-2 h-2.5 rounded-full bg-[#F1F1F2] overflow-hidden">
                <div className="h-full bg-[#D62828] rounded-full" style={{ width: `${pct}%` }} />
              </div>
              <div className="text-xs text-[#71717A] mt-1.5 tabular-nums">{pct}% complete</div>
            </div>

            <div className="mt-6 space-y-3">
              <button
                onClick={() => navigate(`/join?project=${project.id}`)}
                className="w-full py-3 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white font-semibold cursor-pointer"
              >
                Join this project
              </button>
              <button
                onClick={() => navigate(`/funds?project=${project.id}`)}
                className="w-full py-3 rounded-xl bg-white hover:bg-[#FDECEC] text-[#D62828] border border-[#D62828] font-semibold cursor-pointer"
              >
                Support this project
              </button>
              {project.whatsappLink && (
                <a
                  href={project.whatsappLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 rounded-xl border border-[#E5E7EB] hover:border-[#D62828] text-[#141414] font-medium text-sm inline-flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4 text-[#D62828]" />
                  Open WhatsApp group
                </a>
              )}
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB]">
            <h3 className="font-semibold text-[#141414]">
              Registered teams ({teams.length} / {project.teamLimit})
            </h3>
            {teams.length === 0 ? (
              <p className="text-sm text-[#71717A] mt-2">Be the first team to join this drive.</p>
            ) : (
              <ul className="mt-3 space-y-2.5 text-sm">
                {teams.map((tm) => (
                  <li key={tm.id} className="flex justify-between items-center py-2 border-b border-[#E5E7EB] last:border-0 gap-2">
                    <div>
                      <div className="font-medium text-[#141414]">{tm.teamName}</div>
                      <div className="text-xs text-[#71717A]">Leader: {tm.leaderName}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[#52525B] tabular-nums">
                        {tm.memberCount} {tm.memberCount === 1 ? 'member' : 'members'}
                      </span>
                      {isAdmin && (
                        <button
                          onClick={() => handleDeleteTeam(tm.id)}
                          title="Delete team"
                          aria-label={`Delete team ${tm.teamName}`}
                          className="p-1 text-[#D62828] hover:bg-[#FDECEC] rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {confirmProjectDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => {
            setConfirmProjectDelete(false);
            setDetailDeletePassword('');
            setDetailDeleteError('');
          }}
        >
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-[#141414]">Remove this project?</h3>
            <p className="mt-2 text-sm text-[#52525B]">
              This permanently removes <strong>{project.title}</strong>, its team records, and its photos.
            </p>
            <div className="mt-4 space-y-1.5">
              <label className="block text-xs font-semibold text-[#141414]">
                Enter Admin Password to confirm
              </label>
              <input
                type="password"
                autoComplete="current-password"
                value={detailDeletePassword}
                onChange={(e) => {
                  setDetailDeletePassword(e.target.value);
                  setDetailDeleteError('');
                }}
                placeholder="Enter your admin password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] focus:border-[#D62828] focus:outline-none text-sm"
              />
            </div>
            {detailDeleteError && (
              <div className="mt-3 p-2.5 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">
                {detailDeleteError}
              </div>
            )}
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => {
                  setConfirmProjectDelete(false);
                  setDetailDeletePassword('');
                  setDetailDeleteError('');
                }}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteProject}
                disabled={detailDeleting || !detailDeletePassword.trim()}
                className="px-4 py-2 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
              >
                {detailDeleting ? 'Removing…' : 'Remove project'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
