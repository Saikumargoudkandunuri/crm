// Formatting & normalization helpers — IST everywhere, Indian INR grouping

const IST_TIMEZONE = 'Asia/Kolkata';

export function formatIST(iso: string | Date, includeYear = false): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  const day = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    timeZone: IST_TIMEZONE,
  }).format(date);
  const month = new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    timeZone: IST_TIMEZONE,
  }).format(date);
  const year = includeYear
    ? ` ${new Intl.DateTimeFormat('en-IN', { year: 'numeric', timeZone: IST_TIMEZONE }).format(date)}`
    : '';
  const time = new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: IST_TIMEZONE,
  })
    .format(date)
    .toUpperCase();
  return `${day} ${month}${year}, ${time}`;
}

export function formatISTDateOnly(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: IST_TIMEZONE,
  }).format(date);
}

export function getISTParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
  };
}

/** Build a UTC Date representing a specific IST calendar date/time */
export function buildISTDate(year: number, month: number, day: number, hour: number, minute: number): Date {
  // IST is fixed UTC+05:30 (330 minutes)
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0) - 330 * 60 * 1000;
  return new Date(utcMs);
}

export function formatINRFromPaise(paise: number, showSign = false): string {
  const isNeg = paise < 0;
  const rupees = Math.round(Math.abs(paise) / 100);
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(rupees);
  const prefix = isNeg ? '-' : showSign && rupees > 0 ? '+' : '';
  return `${prefix}Rs ${formatted}`;
}

export function rupeesToPaise(rupees: number | string): number {
  const cleaned = typeof rupees === 'string' ? rupees.replace(/[,\sRs₹]/g, '') : String(rupees);
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function paiseToRupeesInput(paise: number): string {
  return String(Math.round(paise / 100));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  let last10 = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    last10 = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    last10 = digits.slice(1);
  } else if (digits.length > 10) {
    last10 = digits.slice(-10);
  }
  if (last10.length !== 10) return raw.trim();
  return `+91 ${last10.slice(0, 5)} ${last10.slice(5)}`;
}

export function extractPhoneDigits10(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function isValidIndianPhone(raw: string): boolean {
  const d = extractPhoneDigits10(raw);
  return /^[6-9]\d{9}$/.test(d);
}

export function getFirstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function relativeMinutesLabel(iso: string, now: Date = new Date()): string {
  const diffMin = Math.round((new Date(iso).getTime() - now.getTime()) / 60000);
  if (Math.abs(diffMin) < 1) return 'Just now';
  if (diffMin < 0) {
    const abs = Math.abs(diffMin);
    if (abs < 60) return `${abs}m ago`;
    const h = Math.floor(abs / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  }
  if (diffMin < 60) return `In ${diffMin}m`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `In ${h}h`;
  return `In ${Math.floor(h / 24)}d`;
}

export function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

/** Quick-pick IST date presets required by Rule 2 */
export function getQuickPickFollowUpDates(now: Date = new Date()): { label: string; iso: string }[] {
  const p = getISTParts(now);
  const today6pm = buildISTDate(p.year, p.month, p.day, 18, 0);
  const effectiveToday6pm = today6pm.getTime() > now.getTime() + 15 * 60000
    ? today6pm
    : buildISTDate(p.year, p.month, p.day + 1, 18, 0);
  const tomorrow1030 = buildISTDate(p.year, p.month, p.day + 1, 10, 30);
  const in2Days1030 = buildISTDate(p.year, p.month, p.day + 2, 10, 30);
  return [
    { label: today6pm.getTime() > now.getTime() + 15 * 60000 ? 'Today 6 PM' : 'Tomorrow 6 PM', iso: effectiveToday6pm.toISOString() },
    { label: 'Tomorrow 10:30', iso: tomorrow1030.toISOString() },
    { label: 'In 2 days', iso: in2Days1030.toISOString() },
  ];
}
