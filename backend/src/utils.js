import crypto from 'node:crypto';

export function safeEqualHex(a, b) {
  const aa = Buffer.from(String(a || ''), 'hex');
  const bb = Buffer.from(String(b || ''), 'hex');
  return aa.length === bb.length && aa.length > 0 && crypto.timingSafeEqual(aa, bb);
}

export function makeOrderNumber() {
  return `PR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function calculatePrice(settings, pageCount, config) {
  const copies = Math.max(1, Math.min(100, Number(settings.copies || 1)));
  const rate = settings.color_mode === 'color' ? config.colorRate : config.bwRate;
  // MVP estimate: page count x copies. Duplex and N-up pricing require shop policy.
  return pageCount * copies * rate;
}

export function parsePageRange(value, pageCount) {
  if (value === 'all' || value == null || value === '') return 'all';
  const parts = String(value).split(',');
  const pages = new Set();
  for (const part of parts) {
    const trimmed = part.trim();
    const match = trimmed.match(/^(\d+)(?:-(\d+))?$/);
    if (!match) throw new Error('Invalid page range. Use e.g. 1-5,8,10-12.');
    const start = Number(match[1]);
    const end = Number(match[2] || match[1]);
    if (start < 1 || end < start || end > pageCount) throw new Error('Page range is outside this document.');
    for (let p = start; p <= end; p++) pages.add(p);
  }
  if (!pages.size) throw new Error('No pages selected.');
  return [...pages].sort((a, b) => a - b).join(',');
}
