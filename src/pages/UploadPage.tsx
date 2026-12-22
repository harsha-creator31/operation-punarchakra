import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2 } from 'lucide-react';
import { compressAndStripImage } from '../lib/utils';

export const UploadPage: React.FC<{ token: string; navigate: (to: string) => void }> = ({
  token,
  navigate,
}) => {
  const [info, setInfo] = useState<{
    team: { teamName: string; leaderName: string; autoApprovePhotos: boolean };
    project: { title: string; slug: string; location: string } | null;
    photos: Array<{ id: number; caption: string; status: string }>;
  } | null>(null);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [updateNote, setUpdateNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState('');

  useEffect(() => {
    fetch(`/api/upload/${encodeURIComponent(token)}`)
      .then((r) => {
        if (!r.ok) throw new Error('This private upload link is invalid or expired.');
        return r.json();
      })
      .then(setInfo)
      .catch((e) => setError(e.message));
  }, [token]);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const clean = await compressAndStripImage(file, 1280, 0.82);
      setPreview(clean);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid photo.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview) {
      setError('Please select a photo first.');
      return;
    }
    setSubmitting(true);
    setError('');
    setResultMsg('');
    try {
      const res = await fetch(`/api/upload/${encodeURIComponent(token)}/photo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageData: preview, caption, updateNote }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      setResultMsg(data.message);
      setPreview(null);
      setCaption('');
      setUpdateNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (error && !info) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <p className="text-[#D62828] font-medium">{error}</p>
        <button onClick={() => navigate('/projects')} className="mt-4 text-sm underline cursor-pointer">
          Browse projects
        </button>
      </div>
    );
  }
  if (!info) {
    return <div className="max-w-xl mx-auto px-4 py-20 text-sm text-[#71717A]">Loading team link…</div>;
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-14">
      <div className="text-xs font-semibold text-[#D62828]">Private team upload link</div>
      <h1 className="text-3xl font-bold text-[#141414] mt-1">{info.team.teamName}</h1>
      {info.project && (
        <p className="text-sm text-[#52525B] mt-1">
          {info.project.title} · {info.project.location}
        </p>
      )}
      <p className="text-xs text-[#71717A] mt-3">
        Photos are automatically resized and stripped of GPS location metadata on your device before uploading.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 p-6 rounded-2xl bg-white border border-[#E5E7EB] space-y-5">
        <label className="block border-2 border-dashed border-[#E5E7EB] hover:border-[#D62828] rounded-2xl p-6 text-center cursor-pointer transition-colors">
          <input type="file" accept="image/*" onChange={onFile} className="hidden" />
          <Camera className="w-8 h-8 text-[#D62828] mx-auto" />
          <div className="mt-2 text-sm font-medium text-[#141414]">
            {preview ? 'Photo selected (tap to replace)' : 'Tap to choose a photo from your device'}
          </div>
          <div className="text-xs text-[#71717A] mt-1">Any phone or camera photo</div>
        </label>

        {preview && (
          <img src={preview} alt="Preview before upload" className="w-full max-h-72 object-cover rounded-xl border border-[#E5E7EB]" />
        )}

        <div>
          <label className="block text-sm font-semibold text-[#141414] mb-1">Photo caption</label>
          <input
            required
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="e.g., Sorted 80 kg of PET bottles along the east gate"
            className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-[#141414] mb-1">
            Short project update (optional)
          </label>
          <textarea
            rows={3}
            value={updateNote}
            onChange={(e) => setUpdateNote(e.target.value)}
            placeholder="Share a quick note on turnout, weight collected, or help needed."
            className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
          />
        </div>

        {error && <div className="p-3 rounded-xl bg-[#FDECEC] text-sm text-[#B01E1E]">{error}</div>}
        {resultMsg && (
          <div className="p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] flex items-center gap-2 text-sm text-[#141414]">
            <CheckCircle2 className="w-4 h-4 text-[#D62828]" />
            <span>{resultMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white font-semibold cursor-pointer"
        >
          {submitting ? 'Uploading…' : 'Submit photo'}
        </button>
      </form>
    </div>
  );
};
