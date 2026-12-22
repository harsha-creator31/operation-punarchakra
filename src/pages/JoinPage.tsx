import React, { useEffect, useState } from 'react';
import {
  Plus,
  Trash2,
  CheckCircle2,
  MessageCircle,
  Camera,
  Copy,
  AlertTriangle,
  ShieldCheck,
  Send,
  Check,
} from 'lucide-react';
import type { Lang } from '../lib/i18n';
import type { ProjectItem } from '../types';
import {
  formatPhoneIN,
  suggestEmailFix,
  DEFAULT_ADMIN_WHATSAPP,
  DEFAULT_WHATSAPP_GROUP_URL,
  buildWhatsAppDirectUrl,
} from '../lib/utils';
import {
  ageGroupFromNumber,
  getAgePrecaution,
  type AgeGroupCode,
} from '../lib/safety';
import { resilientFetch } from '../lib/autoHeal';

interface MemberDraft {
  name: string;
  phone: string;
  age: string;
  ageGroup: AgeGroupCode;
  role: string;
}

export const JoinPage: React.FC<{
  lang: Lang;
  projects: ProjectItem[];
  preselectProjectId?: number;
  navigate: (to: string) => void;
  onDataChange?: () => void;
}> = ({ lang, projects, preselectProjectId, navigate, onDataChange }) => {
  const [projectId, setProjectId] = useState<number>(preselectProjectId || projects[0]?.id || 0);
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [existingTeams, setExistingTeams] = useState<
    Array<{ id: number; teamName: string; memberCount: number }>
  >([]);
  const [existingTeamId, setExistingTeamId] = useState<number>(0);

  const [teamName, setTeamName] = useState('');
  const [leaderName, setLeaderName] = useState('');
  const [leaderPhone, setLeaderPhone] = useState('');
  const [leaderEmail, setLeaderEmail] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState<string | null>(null);
  const [members, setMembers] = useState<MemberDraft[]>([
    { name: '', phone: '', age: '', ageGroup: '18_25', role: 'Volunteer' },
  ]);
  const [safetyAcknowledged, setSafetyAcknowledged] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    message: string;
    teamName: string;
    whatsappLink: string;
    whatsappMessage: string;
    whatsappShareUrl: string;
    adminWhatsappNumber: string;
    uploadPath: string;
  } | null>(null);

  useEffect(() => {
    if (!projectId && projects[0]) setProjectId(projects[0].id);
  }, [projects, projectId]);

  useEffect(() => {
    if (!projectId) return;
    resilientFetch(`/api/projects/${projectId}`)
      .then((r) => r.json())
      .then((d) => {
        const list = d.teams || [];
        setExistingTeams(list);
        if (list[0]) setExistingTeamId(list[0].id);
      })
      .catch(() => undefined);
  }, [projectId]);

  const handleAgeNumberChange = (idx: number, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '').slice(0, 3);
    const num = Number(clean);
    setMembers((prev) =>
      prev.map((m, i) => {
        if (i !== idx) return m;
        const nextGroup = clean && num >= 1 && num <= 110 ? ageGroupFromNumber(num) : m.ageGroup;
        return { ...m, age: clean, ageGroup: nextGroup };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!projectId) {
      setError('Please choose a project.');
      return;
    }

    setSubmitting(true);
    try {
      const validMembers = members
        .filter((m) => m.name.trim().length > 0)
        .map((m) => {
          const parsedAge = m.age.trim() ? Number(m.age) : undefined;
          const safeAge =
            typeof parsedAge === 'number' && parsedAge >= 1 && parsedAge <= 110
              ? Math.round(parsedAge)
              : undefined;
          return {
            name: m.name.trim(),
            phone: formatPhoneIN(m.phone),
            age: safeAge,
            ageGroup: safeAge ? ageGroupFromNumber(safeAge) : m.ageGroup,
            role: m.role.trim() || undefined,
          };
        });

      const res = await resilientFetch(`/api/projects/${projectId}/teams`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          existingTeamId: mode === 'join' ? existingTeamId : undefined,
          teamName: mode === 'create' ? teamName.trim() : undefined,
          leaderName: leaderName.trim(),
          leaderPhone: formatPhoneIN(leaderPhone),
          leaderEmail: leaderEmail.trim(),
          memberCount: Math.max(1, validMembers.length || 1),
          parentConsent: safetyAcknowledged,
          members: validMembers,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not register team.');

      const waMsg = data.whatsappMessage || '';
      if (waMsg && navigator.clipboard) {
        navigator.clipboard.writeText(waMsg).catch(() => undefined);
      }

      const targetAdminWa = String(data.adminWhatsappNumber || DEFAULT_ADMIN_WHATSAPP).trim();
      setConfirmation({
        message: data.message,
        teamName: data.team.teamName,
        whatsappLink: data.whatsappLink || DEFAULT_WHATSAPP_GROUP_URL,
        whatsappMessage: waMsg,
        whatsappShareUrl:
          data.whatsappShareUrl || buildWhatsAppDirectUrl(targetAdminWa, waMsg),
        adminWhatsappNumber: targetAdminWa,
        uploadPath: data.uploadPath,
      });
      onDataChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    const fullUploadUrl = `${window.location.origin}${confirmation.uploadPath}`;
    const copyTeamMessage = async () => {
      try {
        await navigator.clipboard.writeText(confirmation.whatsappMessage);
        setCopiedMsg(true);
        window.setTimeout(() => setCopiedMsg(false), 2500);
      } catch {
        // clipboard fallback ignored
      }
    };

    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div className="p-8 rounded-2xl bg-white border border-[#E5E7EB] shadow-sm">
          <div className="text-center">
            <CheckCircle2 className="w-12 h-12 text-[#D62828] mx-auto" />
            <h1 className="text-2xl sm:text-3xl font-bold text-[#141414] mt-4">
              {confirmation.message}
            </h1>
            <p className="mt-2 text-sm text-[#52525B]">
              The admin has been notified automatically in the Punarchakra dashboard. Share your team details directly on WhatsApp below.
            </p>
          </div>

          <div className="mt-6 space-y-3">
            {/* Primary 1-click WhatsApp Direct Share with pre-filled team details */}
            <a
              href={confirmation.whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 px-5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white font-semibold flex items-center justify-center gap-2 transition-colors text-center"
            >
              <Send className="w-4 h-4 shrink-0" />
              <span>Send team details to WhatsApp ({confirmation.adminWhatsappNumber})</span>
            </a>

            {/* Copy + Open WhatsApp Group directly */}
            <a
              href={confirmation.whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                if (confirmation.whatsappMessage && navigator.clipboard) {
                  navigator.clipboard.writeText(confirmation.whatsappMessage).catch(() => undefined);
                }
              }}
              className="w-full py-3.5 px-5 rounded-xl bg-white hover:bg-[#FDECEC] text-[#D62828] border border-[#D62828] font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <MessageCircle className="w-4 h-4" /> Copy details & open WhatsApp group
            </a>

            {/* Formatted preview */}
            <div className="p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-[#141414]">
                  Ready-to-paste WhatsApp team message
                </span>
                <button
                  type="button"
                  onClick={copyTeamMessage}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#D62828] hover:underline cursor-pointer"
                >
                  {copiedMsg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedMsg ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-[#374151] leading-relaxed max-h-52 overflow-y-auto bg-white p-3 rounded-lg border border-[#E5E7EB]">
                {confirmation.whatsappMessage}
              </pre>
            </div>

            <div className="p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]">
              <div className="text-xs font-semibold text-[#141414] mb-1">
                Private photo upload link for your team
              </div>
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={fullUploadUrl}
                  className="flex-1 text-xs bg-white px-3 py-2 rounded-lg border border-[#E5E7EB] text-[#52525B]"
                />
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(fullUploadUrl)}
                  className="p-2 rounded-lg border border-[#E5E7EB] bg-white hover:border-[#D62828] cursor-pointer"
                  aria-label="Copy upload link"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => navigate(confirmation.uploadPath)}
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#D62828] hover:underline cursor-pointer"
              >
                <Camera className="w-4 h-4" /> Open photo upload page now
              </button>
            </div>
          </div>

          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => navigate('/projects')}
              className="text-sm text-[#52525B] hover:text-[#141414] underline cursor-pointer"
            >
              Back to Projects
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <h1 className="text-3xl sm:text-4xl font-bold text-[#141414]">
        {lang === 'te' ? 'ప్రాజెక్టులో చేరండి' : 'Join a Project'}
      </h1>
      <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
      <p className="mt-4 text-base text-[#52525B]">
        Open to everyone — no account or age restriction. Create a new team or join an existing team; we’ll show helpful safety precautions based on each volunteer’s age and connect your team details straight to WhatsApp.
      </p>

      {projects.length === 0 ? (
        <div className="mt-8 p-10 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] text-center">
          <h2 className="text-xl font-semibold text-[#141414]">No open projects yet</h2>
          <p className="mt-2 text-sm text-[#52525B] max-w-md mx-auto">
            Punarchakra is starting fresh from zero. Once the admin creates the first project, anyone can open it here and enter volunteer team names.
          </p>
          <button
            type="button"
            onClick={() => navigate('/projects')}
            className="mt-5 px-5 py-2.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] text-white text-sm font-semibold cursor-pointer"
          >
            Go to Projects
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="mt-8 p-6 sm:p-8 rounded-2xl bg-white border border-[#E5E7EB] shadow-sm space-y-6"
        >
          <div>
            <label className="block text-sm font-semibold text-[#141414] mb-1.5">
              Choose project
            </label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(Number(e.target.value))}
              className="w-full px-4 py-3 rounded-xl border border-[#E5E7EB] bg-white text-sm"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} — {p.location} ({p.status})
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]">
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`px-4 py-2 text-sm font-medium rounded-lg cursor-pointer ${
                mode === 'create' ? 'bg-white text-[#D62828] shadow-sm' : 'text-[#52525B]'
              }`}
            >
              Create a team
            </button>
            <button
              type="button"
              onClick={() => setMode('join')}
              className={`px-4 py-2 text-sm font-medium rounded-lg cursor-pointer ${
                mode === 'join' ? 'bg-white text-[#D62828] shadow-sm' : 'text-[#52525B]'
              }`}
            >
              Join existing team
            </button>
          </div>

          {mode === 'create' ? (
            <div>
              <label className="block text-sm font-semibold text-[#141414] mb-1.5">Team name</label>
              <input
                required
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="e.g., Banjara Green Neighbors"
                className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label className="block text-sm font-semibold text-[#141414] mb-1.5">
                Select existing team
              </label>
              {existingTeams.length === 0 ? (
                <p className="text-sm text-[#71717A]">
                  No teams yet for this project. Create the first one above.
                </p>
              ) : (
                <select
                  value={existingTeamId}
                  onChange={(e) => setExistingTeamId(Number(e.target.value))}
                  className="w-full px-4 py-3 rounded-xl border border-[#E5E7EB] bg-white text-sm"
                >
                  {existingTeams.map((tm) => (
                    <option key={tm.id} value={tm.id}>
                      {tm.teamName} ({tm.memberCount} members)
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-[#141414] mb-1.5">
                {mode === 'create' ? 'Team leader name' : 'Your name'}
              </label>
              <input
                required
                value={leaderName}
                onChange={(e) => setLeaderName(e.target.value)}
                placeholder="Full name"
                className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#141414] mb-1.5">
                Phone / WhatsApp
              </label>
              <input
                required
                value={leaderPhone}
                onChange={(e) => setLeaderPhone(e.target.value)}
                onBlur={() => setLeaderPhone((v) => formatPhoneIN(v))}
                placeholder="+91 98480 00000"
                className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#141414] mb-1.5">Email</label>
            <input
              required
              type="email"
              value={leaderEmail}
              onChange={(e) => {
                setLeaderEmail(e.target.value);
                setEmailSuggestion(suggestEmailFix(e.target.value));
              }}
              placeholder="name@gmail.com"
              className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
            />
            {emailSuggestion && (
              <button
                type="button"
                onClick={() => {
                  setLeaderEmail(emailSuggestion);
                  setEmailSuggestion(null);
                }}
                className="mt-1.5 text-xs text-[#D62828] hover:underline cursor-pointer"
              >
                Did you mean {emailSuggestion}?
              </button>
            )}
          </div>

          {/* Members — Open to all ages with live safety precautions */}
          <div className="pt-2 border-t border-[#E5E7EB]">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#141414]">
                  Members joining ({members.length})
                </h2>
                <p className="text-xs text-[#71717A]">
                  Any age is welcome. Enter an age to view personalized safety tips.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setMembers((prev) => [
                    ...prev,
                    { name: '', phone: '', age: '', ageGroup: '18_25', role: '' },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#D62828] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add member
              </button>
            </div>
            <div className="space-y-4">
              {members.map((m, idx) => {
                const parsedAge = m.age.trim() ? Number(m.age) : undefined;
                const precaution = getAgePrecaution(m.ageGroup, parsedAge);
                const isWarn = precaution.level === 'warning';
                const isCaution = precaution.level === 'caution';
                return (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        placeholder="Member name"
                        value={m.name}
                        onChange={(e) =>
                          setMembers((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                          )
                        }
                        className="sm:col-span-4 px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white text-sm"
                      />
                      <input
                        placeholder="Phone (optional)"
                        value={m.phone}
                        onChange={(e) =>
                          setMembers((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, phone: e.target.value } : x))
                          )
                        }
                        className="sm:col-span-3 px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white text-sm"
                      />
                      <input
                        type="number"
                        min={1}
                        max={110}
                        placeholder="Age"
                        value={m.age}
                        onChange={(e) => handleAgeNumberChange(idx, e.target.value)}
                        className="sm:col-span-2 px-3 py-2 rounded-lg border border-[#E5E7EB] bg-white text-sm"
                        aria-label="Member age"
                      />
                      <select
                        value={m.ageGroup}
                        onChange={(e) =>
                          setMembers((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, ageGroup: e.target.value as AgeGroupCode }
                                : x
                            )
                          )
                        }
                        className="sm:col-span-2 px-2 py-2 rounded-lg border border-[#E5E7EB] bg-white text-xs"
                        aria-label="Age group"
                      >
                        <option value="under_18">Under 18</option>
                        <option value="18_25">18–25</option>
                        <option value="26_40">26–40</option>
                        <option value="41_60">41–60</option>
                        <option value="60_plus">60+</option>
                      </select>
                      <div className="sm:col-span-1 flex items-center justify-end">
                        {members.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setMembers((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 text-[#71717A] hover:text-[#D62828] cursor-pointer"
                            aria-label="Remove member"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dynamic Age Precaution & Warning Card */}
                    <div
                      className={`p-3 rounded-lg border text-xs leading-relaxed ${
                        isWarn
                          ? 'bg-[#FDECEC] border-[#F5B7B7] text-[#7F1D1D]'
                          : isCaution
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-white border-[#E5E7EB] text-[#374151]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold mb-1">
                        {isWarn || isCaution ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#D62828]" />
                        )}
                        <span>{lang === 'te' ? precaution.titleTe : precaution.title}</span>
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {(lang === 'te' ? precaution.tipsTe : precaution.tips).map((tip, ti) => (
                          <li key={ti}>{tip}</li>
                        ))}
                      </ul>
                      <div className="mt-1.5 text-[11px] opacity-85">
                        <strong>Recommended role:</strong> {precaution.recommendedRole}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] text-xs text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={safetyAcknowledged}
              onChange={(e) => setSafetyAcknowledged(e.target.checked)}
              className="mt-0.5 accent-[#D62828]"
            />
            <span>
              I have read the age-based safety precautions above (optional confirmation — everyone of all ages is welcome to join).
            </span>
          </label>

          {error && (
            <div className="p-3.5 rounded-xl bg-[#FDECEC] text-sm text-[#B01E1E]">{error}</div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white font-semibold cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            {submitting
              ? 'Registering & preparing WhatsApp details…'
              : mode === 'create'
              ? 'Register team & connect to WhatsApp'
              : 'Join team & connect to WhatsApp'}
          </button>
        </form>
      )}
    </div>
  );
};
