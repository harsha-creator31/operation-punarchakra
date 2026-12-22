// Smart form helpers & client-side utilities

const COMMON_EMAIL_TYPOS: Record<string, string> = {
  'gmail.con': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'yahoo.con': 'yahoo.com',
  'yaho.com': 'yahoo.com',
  'hotmail.con': 'hotmail.com',
  'outlook.con': 'outlook.com',
  'icloud.con': 'icloud.com',
};

export function suggestEmailFix(email: string): string | null {
  const trimmed = email.trim().toLowerCase();
  const parts = trimmed.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const fixedDomain = COMMON_EMAIL_TYPOS[parts[1]];
  if (!fixedDomain) return null;
  return `${parts[0]}@${fixedDomain}`;
}

export function formatPhoneIN(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 10) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return input.trim();
}

export function formatCurrencyINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function extractHeadingsFromHtml(html: string): Array<{ id: string; text: string; level: number }> {
  if (typeof window === 'undefined') return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nodes = Array.from(doc.querySelectorAll('h2, h3'));
  return nodes.map((el, idx) => ({
    id: el.id || `section-${idx}`,
    text: el.textContent?.trim() || '',
    level: el.tagName === 'H3' ? 3 : 2,
  }));
}

/**
 * Re-encode uploaded image via Canvas to resize (max 1400px), compress as JPEG/WebP,
 * and strip EXIF / GPS location metadata strictly on-device before upload.
 */
export async function compressAndStripImage(
  file: File,
  maxWidth = 1400,
  quality = 0.82
): Promise<string> {
  const mime = (file.type || '').toLowerCase();
  const hasImageExt = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(file.name || '');
  if (mime && !mime.startsWith('image/') && !hasImageExt) {
    throw new Error('Please choose an image file (JPEG, PNG, WebP, etc.).');
  }
  if (!mime && !hasImageExt) {
    throw new Error('Please choose a valid photo file.');
  }
  if (file.size === 0) {
    throw new Error('The selected file appears empty. Please pick another photo.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Photo must be smaller than 15 MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => {
        if (/heic|heif/i.test(mime) || /\.(heic|heif)$/i.test(file.name || '')) {
          reject(
            new Error(
              'HEIC photos are not supported directly by this browser. Please switch your camera/gallery format to JPEG or PNG, or take a screenshot of the image.'
            )
          );
          return;
        }
        reject(new Error('Could not decode this image file. Please try a JPEG, PNG, or WebP photo.'));
      };
      img.onload = () => {
        try {
          const scale = Math.min(1, maxWidth / Math.max(1, img.width));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas is unavailable in this browser.'));
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          // Exporting canvas strips all EXIF / GPS metadata automatically
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          reject(new Error('Could not process this photo. Please try a smaller JPEG or PNG image.'));
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const DEFAULT_CONTACT_PHONE = '+91 76010 18477';
export const DEFAULT_ADMIN_WHATSAPP = '+91 76010 18477';
export const DEFAULT_WHATSAPP_GROUP_URL =
  'https://chat.whatsapp.com/BRuLtfVpKUuFEugI2rwdz0?s=qt&p=a&iam=2';

export function normalizeWhatsAppDigits(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppDirectUrl(phone: string, text: string): string {
  const digits = normalizeWhatsAppDigits(phone) || normalizeWhatsAppDigits(DEFAULT_ADMIN_WHATSAPP);
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function buildWhatsAppUrl(numberOrUrl: string, text: string): string {
  const trimmed = (numberOrUrl || '').trim();
  if (/^https?:\/\/chat\.whatsapp\.com\//i.test(trimmed)) {
    return trimmed;
  }
  if (!trimmed || trimmed === '919000000000' || trimmed === '+91 90000 00000') {
    return DEFAULT_WHATSAPP_GROUP_URL;
  }
  const clean = normalizeWhatsAppDigits(trimmed);
  return clean
    ? `https://wa.me/${clean}?text=${encodeURIComponent(text)}`
    : DEFAULT_WHATSAPP_GROUP_URL;
}
