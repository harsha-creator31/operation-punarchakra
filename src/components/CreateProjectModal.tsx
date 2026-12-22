import React, { useRef, useState } from 'react';
import { X, Sparkles, Download, Upload, MapPin, Users, Check } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { IMAGE_CREDITS, IMAGES } from '../lib/images';
import { compressAndStripImage, DEFAULT_WHATSAPP_GROUP_URL, formatDateShort } from '../lib/utils';
import type { ProjectItem } from '../types';

const PLASTIC_OPTIONS = ['PET', 'HDPE', 'LDPE', 'PP', 'PVC', 'PS', 'Other'];

interface CreateProjectModalProps {
  onClose: () => void;
  onCreated: (project: ProjectItem) => void;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = text.split(/\s+/);
  let line = '';
  let currentY = y;
  let linesDrawn = 0;

  for (let n = 0; n < words.length; n++) {
    const testLine = line ? `${line} ${words[n]}` : words[n]!;
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && line) {
      linesDrawn += 1;
      if (linesDrawn >= maxLines) {
        ctx.fillText(`${line}…`, x, currentY);
        return currentY + lineHeight;
      }
      ctx.fillText(line, x, currentY);
      line = words[n]!;
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

export const CreateProjectModal: React.FC<CreateProjectModalProps> = ({ onClose, onCreated }) => {
  const [title, setTitle] = useState('');
  const [titleTe, setTitleTe] = useState('');
  const [location, setLocation] = useState('Hyderabad, Telangana');
  const [eventDate, setEventDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [goalKg, setGoalKg] = useState(500);
  const [status, setStatus] = useState<'upcoming' | 'ongoing' | 'done'>('upcoming');
  const [notes, setNotes] = useState('');
  const [summary, setSummary] = useState('');
  const [summaryTe, setSummaryTe] = useState('');
  const [description, setDescription] = useState('');
  const [descriptionTe, setDescriptionTe] = useState('');
  const [plasticTypes, setPlasticTypes] = useState<string[]>(['PET', 'HDPE', 'LDPE']);
  const [coverImage, setCoverImage] = useState<string>(IMAGES.hero);
  const [whatsappLink, setWhatsappLink] = useState(DEFAULT_WHATSAPP_GROUP_URL);
  const [posterTagline, setPosterTagline] = useState('Starts at 0 kg · Join with your team');

  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [downloadingPoster, setDownloadingPoster] = useState(false);
  const [error, setError] = useState('');
  const [aiReady, setAiReady] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const togglePlastic = (pl: string) => {
    setPlasticTypes((prev) =>
      prev.includes(pl) ? prev.filter((item) => item !== pl) : [...prev, pl]
    );
  };

  const handleGenerateWithAi = async () => {
    setError('');
    if (title.trim().length < 2 || location.trim().length < 2) {
      setError('Enter the project name and city first so AI can draft your card and match a photo.');
      return;
    }
    setGenerating(true);
    try {
      const res = await authFetch('/api/admin/projects/ai-draft', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          location: location.trim(),
          eventDate,
          goalKg: Math.max(10, Number(goalKg) || 500),
          notes: notes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate project draft.');
      const d = data.draft;
      if (d) {
        setSummary(d.summary || '');
        setSummaryTe(d.summaryTe || '');
        setTitleTe(d.titleTe || '');
        setDescription(d.description || '');
        setDescriptionTe(d.descriptionTe || '');
        if (Array.isArray(d.recommendedPlastics) && d.recommendedPlastics.length > 0) {
          setPlasticTypes(d.recommendedPlastics);
        }
        if (d.suggestedCoverImage) setCoverImage(d.suggestedCoverImage);
        if (d.posterTagline) setPosterTagline(d.posterTagline);
        setAiReady(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to auto-generate details.');
    } finally {
      setGenerating(false);
    }
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressAndStripImage(file, 1400, 0.85);
      setCoverImage(dataUrl);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid image file.');
    }
  };

  const handleDownloadPoster = async () => {
    setError('');
    if (!title.trim()) {
      setError('Enter a project name before downloading the poster.');
      return;
    }
    setDownloadingPoster(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 675;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported.');

      // Background white card base
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Load cover photo
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not load cover photo for poster.'));
        img.src = coverImage;
      });

      // Draw photo covering top/left/full frame
      const ratio = Math.max(canvas.width / img.width, canvas.height / img.height);
      const drawW = img.width * ratio;
      const drawH = img.height * ratio;
      ctx.drawImage(img, (canvas.width - drawW) / 2, (canvas.height - drawH) / 2, drawW, drawH);

      // High-contrast editorial gradient scrim
      const grad = ctx.createLinearGradient(0, 0, canvas.width, 0);
      grad.addColorStop(0, 'rgba(17, 17, 17, 0.90)');
      grad.addColorStop(0.62, 'rgba(17, 17, 17, 0.65)');
      grad.addColorStop(1, 'rgba(17, 17, 17, 0.25)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Left red accent bar
      ctx.fillStyle = '#D62828';
      ctx.fillRect(64, 68, 8, 538);

      // Brand header
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 26px Poppins, Arial, sans-serif';
      ctx.fillText('PUNARCHAKRA', 96, 108);
      ctx.fillStyle = '#E5E7EB';
      ctx.font = '500 18px Inter, Arial, sans-serif';
      ctx.fillText('Give plastic a second life', 96, 138);

      // Status & date line
      ctx.fillStyle = '#FF6B6B';
      ctx.font = 'bold 22px Inter, Arial, sans-serif';
      ctx.fillText(`${status.toUpperCase()}  ·  ${formatDateShort(eventDate)}`, 96, 210);

      // Title
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 54px Poppins, Arial, sans-serif';
      const afterTitleY = wrapCanvasText(ctx, title.trim(), 96, 276, 780, 64, 2);

      // Summary
      ctx.fillStyle = '#F3F4F6';
      ctx.font = '400 24px Inter, Arial, sans-serif';
      const displaySummary =
        summary.trim() ||
        `Community plastic cleanup and sorting drive in ${location.trim() || 'your city'}.`;
      wrapCanvasText(ctx, displaySummary, 96, afterTitleY + 18, 760, 34, 2);

      // Footer metrics strip
      ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.beginPath();
      ctx.roundRect(96, 488, 660, 106, 18);
      ctx.fill();

      ctx.fillStyle = '#141414';
      ctx.font = 'bold 22px Inter, Arial, sans-serif';
      ctx.fillText(location.trim() || 'Location TBA', 124, 530);
      ctx.fillStyle = '#52525B';
      ctx.font = '500 18px Inter, Arial, sans-serif';
      ctx.fillText(`0 kg collected  ·  Goal ${Number(goalKg).toLocaleString('en-IN')} kg`, 124, 562);

      // Red CTA chip inside poster
      ctx.fillStyle = '#D62828';
      ctx.beginPath();
      ctx.roundRect(560, 514, 172, 54, 12);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 20px Inter, Arial, sans-serif';
      ctx.fillText('Join Drive →', 586, 548);

      // Bottom tagline
      ctx.fillStyle = '#E5E7EB';
      ctx.font = '500 17px Inter, Arial, sans-serif';
      ctx.fillText(posterTagline, 790, 564);

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-poster.png`;
      a.click();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build poster image.');
    } finally {
      setDownloadingPoster(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (title.trim().length < 3 || location.trim().length < 2) {
      setError('Please enter a project name and location.');
      return;
    }

    const finalSummary =
      summary.trim() ||
      `Community plastic cleanup and sorting drive in ${location.trim()} aiming to recover ${Number(goalKg).toLocaleString('en-IN')} kg.`;
    const finalDescription =
      description.trim() ||
      `${title.trim()} brings local volunteers together in ${location.trim()} on ${eventDate}. Starting from 0 kg, every item collected will be sorted, weighed openly, and sent to certified recyclers. ${notes.trim()}`;

    setPublishing(true);
    try {
      const res = await authFetch('/api/admin/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          titleTe: titleTe.trim(),
          summary: finalSummary,
          summaryTe: summaryTe.trim(),
          description: finalDescription,
          descriptionTe: descriptionTe.trim(),
          location: location.trim(),
          eventDate,
          status,
          plasticTypes: plasticTypes.length > 0 ? plasticTypes : ['PET'],
          goalKg: Math.max(10, Number(goalKg) || 500),
          collectedKg: 0,
          coverImage,
          whatsappLink: whatsappLink.trim() || DEFAULT_WHATSAPP_GROUP_URL,
          teamLimit: 25,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not publish project.');
      onCreated(data.project);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish project.');
    } finally {
      setPublishing(false);
    }
  };

  const previewSummary =
    summary.trim() ||
    `Community plastic cleanup and sorting drive in ${location.trim() || 'your city'} aiming to recover ${Number(goalKg || 0).toLocaleString('en-IN')} kg.`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white rounded-2xl shadow-xl border border-[#E5E7EB] overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[#141414]">Create New Project</h2>
            <p className="text-xs text-[#71717A]">
              Starts at 0 kg collected and 0 teams. Anyone can join after publishing.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl text-[#52525B] hover:bg-[#F7F7F8] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handlePublish} className="overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: Form Inputs */}
          <div className="lg:col-span-7 space-y-4">
            {error && (
              <div className="p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">{error}</div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#52525B] mb-1">Project Name *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Hussain Sagar Cleanup Drive"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">City / Location *</label>
                <input
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Hyderabad, Telangana"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Event Date *</label>
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Goal (kg) *</label>
                <input
                  type="number"
                  min={10}
                  required
                  value={goalKg}
                  onChange={(e) => setGoalKg(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'upcoming' | 'ongoing' | 'done')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm bg-white focus:border-[#D62828] focus:outline-none"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="ongoing">Ongoing</option>
                  <option value="done">Done</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1">
                Quick Notes (optional — helps AI write better details & pick the right photo)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Sunday 6 AM near Tank Bund steps, focus on plastic bottles and milk pouches…"
                className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
              />
              <button
                type="button"
                disabled={generating}
                onClick={handleGenerateWithAi}
                className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FDECEC] hover:bg-[#FAD6D6] text-[#B01E1E] text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {generating ? 'Generating details & matching photo…' : 'Auto-fill details & match photo with AI'}
              </button>
              {aiReady && (
                <span className="ml-3 inline-flex items-center gap-1 text-xs text-[#15803D]">
                  <Check className="w-3.5 h-3.5" /> AI draft ready (EN + TE)
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1">Short Card Summary</label>
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Two-line summary displayed on the project card."
                className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1">Full Project Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain where volunteers meet, what plastic you collect, and safety gear provided."
                className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1.5">Focus Plastic Types</label>
              <div className="flex flex-wrap gap-2">
                {PLASTIC_OPTIONS.map((pl) => {
                  const active = plasticTypes.includes(pl);
                  return (
                    <button
                      key={pl}
                      type="button"
                      onClick={() => togglePlastic(pl)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                        active
                          ? 'bg-[#D62828] text-white border-[#D62828]'
                          : 'bg-white text-[#52525B] border-[#E5E7EB] hover:border-[#D62828]'
                      }`}
                    >
                      {pl}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#52525B]">Cover Photo / Poster Background</label>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#D62828] hover:underline cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" /> Upload own photo
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadCover}
                />
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {IMAGE_CREDITS.map((img) => (
                  <button
                    key={img.src}
                    type="button"
                    onClick={() => setCoverImage(img.src)}
                    className={`h-14 rounded-lg overflow-hidden border-2 cursor-pointer ${
                      coverImage === img.src ? 'border-[#D62828]' : 'border-transparent'
                    }`}
                    title={img.title}
                  >
                    <img src={img.src} alt={img.title} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1">WhatsApp Group Link</label>
              <input
                value={whatsappLink}
                onChange={(e) => setWhatsappLink(e.target.value)}
                placeholder={DEFAULT_WHATSAPP_GROUP_URL}
                className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] text-sm focus:border-[#D62828] focus:outline-none"
              />
            </div>
          </div>

          {/* Right: Live Screenshot-Style Card Preview + Poster Download */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="text-xs font-semibold text-[#52525B] uppercase tracking-wider">
              Live Card Preview
            </div>

            <div className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden shadow-sm flex flex-col">
              <div className="h-48 overflow-hidden bg-[#F7F7F8]">
                <img
                  src={coverImage}
                  alt={title || 'Project preview'}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col">
                <div className="flex items-center gap-2 text-xs text-[#71717A]">
                  <span className="capitalize font-semibold text-[#D62828]">{status}</span>
                  <span>·</span>
                  <span>{formatDateShort(eventDate)}</span>
                </div>
                <h3 className="text-lg font-semibold text-[#141414] mt-2">
                  {title.trim() || 'Your Project Title'}
                </h3>
                <p className="text-sm text-[#52525B] mt-2 line-clamp-2 flex-1">
                  {previewSummary}
                </p>
                <div className="mt-4 flex items-center gap-4 text-xs text-[#52525B]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#D62828]" /> {location.trim() || 'City, State'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> 0 teams
                  </span>
                </div>
                <div className="mt-4 pt-4 border-t border-[#F1F1F2]">
                  <div className="flex justify-between text-xs text-[#52525B] mb-1.5 tabular-nums">
                    <span>0 kg collected</span>
                    <span>Goal {Number(goalKg || 0).toLocaleString('en-IN')} kg</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F1F1F2] overflow-hidden">
                    <div className="h-full bg-[#D62828]" style={{ width: '0%' }} />
                  </div>
                  <div className="mt-4 flex items-center gap-3">
                    <span className="flex-1 py-2 text-center text-sm font-semibold rounded-xl border border-[#E5E7EB] text-[#141414]">
                      Details
                    </span>
                    <span className="flex-1 py-2 text-center text-sm font-semibold rounded-xl bg-[#D62828] text-white">
                      Join
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={downloadingPoster}
              onClick={handleDownloadPoster}
              className="w-full py-2.5 rounded-xl bg-white hover:bg-[#FDECEC] border border-[#D62828] text-[#D62828] text-sm font-semibold cursor-pointer inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {downloadingPoster ? 'Preparing Poster…' : 'Download Shareable Poster (PNG)'}
            </button>

            <div className="mt-auto pt-2 space-y-2">
              <button
                type="submit"
                disabled={publishing}
                className="w-full py-3 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                {publishing ? 'Publishing…' : 'Publish Project'}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl border border-[#E5E7EB] text-sm text-[#52525B] cursor-pointer hover:bg-[#F7F7F8]"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
