import sanitizeHtml from 'sanitize-html';

const ALLOWED_TAGS = [
  'h2', 'h3', 'h4', 'p', 'br', 'hr',
  'strong', 'b', 'em', 'i', 'u', 's',
  'ul', 'ol', 'li',
  'blockquote',
  'a', 'img', 'figure', 'figcaption',
  'iframe',
  'div', 'span',
];

export function sanitizeRichHtml(dirty: string): string {
  return sanitizeHtml(dirty || '', {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'class', 'data-btn'],
      img: ['src', 'alt', 'class', 'loading', 'referrerpolicy'],
      iframe: ['src', 'title', 'allow', 'allowfullscreen', 'class', 'frameborder', 'loading'],
      h2: ['id'],
      h3: ['id'],
      h4: ['id'],
      div: ['class'],
      span: ['class'],
      figure: ['class'],
      figcaption: ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedIframeHostnames: ['www.youtube.com', 'youtube.com', 'www.youtube-nocookie.com'],
    transformTags: {
      a: (tagName, attribs) => {
        const href = attribs['href'] || '#';
        const isSafe = /^(https?:|mailto:|\/|#)/i.test(href.trim());
        const isExternal = /^https?:/i.test(href.trim());
        return {
          tagName,
          attribs: {
            ...attribs,
            href: isSafe ? href.trim() : '#',
            ...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
          },
        };
      },
      img: (tagName, attribs) => {
        const src = attribs['src'] || '';
        const isSafe = /^(https?:|\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i.test(src.trim());
        return {
          tagName,
          attribs: {
            ...attribs,
            src: isSafe ? src.trim() : '',
            loading: 'lazy',
            referrerpolicy: 'no-referrer',
            alt: attribs['alt'] || 'Punarchakra visual',
          },
        };
      },
    },
  });
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/"/g, '""');
  const needsPrefix = /^[=+\-@\t\r]/.test(str);
  return `"${needsPrefix ? "'" : ''}${str}"`;
}
