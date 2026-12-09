// Real-Time Clock & Timezone Utility for Shopcart AI
// Guarantees every AI request receives an authoritative, dynamically generated
// current local date/time grounded in the user's IANA timezone (defaulting to Asia/Kolkata).

export const DEFAULT_SHOPCART_TIMEZONE = 'Asia/Kolkata';

const SAFE_IANA_TZ_REGEX = /^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+){0,2}$/;

export interface RealTimeClockContext {
  isoTimestamp: string;
  clientTimestampReceived: string | null;
  timeZone: string;
  usedDefaultFallback: boolean;
  timeZoneLongName: string;
  timeZoneOffsetLabel: string;
  year: number;
  month: number;
  day: number;
  hour24: number;
  hour12: number;
  minute: number;
  ampm: 'AM' | 'PM';
  formattedTime12: string;
  formattedTime24: string;
  formattedDateEn: string;
  formattedDateMl: string;
  weekdayEn: string;
  dayPeriodEn: 'midnight' | 'early morning' | 'morning' | 'afternoon' | 'evening' | 'night';
  dayPeriodMl: 'അർദ്ധരാത്രി' | 'പുലർച്ചെ' | 'രാവിലെ' | 'ഉച്ചയ്ക്ക്' | 'വൈകുന്നേരം' | 'രാത്രി';
  isNight: boolean;
  systemPromptBlock: string;
}

/**
 * Safely validates a client-provided IANA timezone string.
 * Falls back to Asia/Kolkata if missing, malformed, or unsupported by Intl.
 */
export function resolveSafeTimeZone(rawTimeZone: unknown): {
  timeZone: string;
  usedDefaultFallback: boolean;
} {
  if (typeof rawTimeZone !== 'string') {
    return { timeZone: DEFAULT_SHOPCART_TIMEZONE, usedDefaultFallback: true };
  }

  const candidate = rawTimeZone.trim();
  if (!candidate || candidate.length > 80 || !SAFE_IANA_TZ_REGEX.test(candidate)) {
    return { timeZone: DEFAULT_SHOPCART_TIMEZONE, usedDefaultFallback: true };
  }

  try {
    const resolved = new Intl.DateTimeFormat('en-US', { timeZone: candidate }).resolvedOptions()
      .timeZone;
    if (resolved) {
      const normalized = resolved === 'Asia/Calcutta' ? 'Asia/Kolkata' : resolved;
      return { timeZone: normalized, usedDefaultFallback: false };
    }
  } catch {
    // Unsupported or invalid IANA timezone name
  }

  return { timeZone: DEFAULT_SHOPCART_TIMEZONE, usedDefaultFallback: true };
}

/**
 * Validates an optional client ISO timestamp without allowing stale or spoofed clock reuse.
 */
export function sanitizeClientTimestamp(rawTimestamp: unknown): string | null {
  if (typeof rawTimestamp !== 'string') return null;
  const trimmed = rawTimestamp.trim();
  if (!trimmed || trimmed.length > 64) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function getDayPeriodEn(
  hour24: number,
  minute: number
): 'midnight' | 'early morning' | 'morning' | 'afternoon' | 'evening' | 'night' {
  if (hour24 === 0 && minute <= 15) return 'midnight';
  if (hour24 >= 0 && hour24 < 5) return 'night';
  if (hour24 === 5) return 'early morning';
  if (hour24 >= 6 && hour24 < 12) return 'morning';
  if (hour24 >= 12 && hour24 < 17) return 'afternoon';
  if (hour24 >= 17 && hour24 < 20) return 'evening';
  return 'night';
}

export function getDayPeriodMl(
  hour24: number,
  minute: number
): 'അർദ്ധരാത്രി' | 'പുലർച്ചെ' | 'രാവിലെ' | 'ഉച്ചയ്ക്ക്' | 'വൈകുന്നേരം' | 'രാത്രി' {
  if (hour24 === 0 && minute <= 15) return 'അർദ്ധരാത്രി';
  if (hour24 >= 0 && hour24 < 4) return 'രാത്രി';
  if (hour24 >= 4 && hour24 < 6) return 'പുലർച്ചെ';
  if (hour24 >= 6 && hour24 < 12) return 'രാവിലെ';
  if (hour24 >= 12 && hour24 < 16) return 'ഉച്ചയ്ക്ക്';
  if (hour24 >= 16 && hour24 < 19) return 'വൈകുന്നേരം';
  return 'രാത്രി';
}

/**
 * Formats an authoritative real-time clock snapshot for the given timezone and instant.
 * Always defaults `now` to the fresh current server clock `new Date()` so stale timestamps are never reused.
 */
export function buildRealTimeClockContext(options?: {
  timeZone?: unknown;
  clientTimestamp?: unknown;
  now?: Date;
}): RealTimeClockContext {
  const { timeZone, usedDefaultFallback } = resolveSafeTimeZone(options?.timeZone);
  const clientTimestampReceived = sanitizeClientTimestamp(options?.clientTimestamp);
  const now = options?.now instanceof Date && !Number.isNaN(options.now.getTime())
    ? options.now
    : new Date();

  const partsFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  });

  const partsMap: Record<string, string> = {};
  for (const part of partsFormatter.formatToParts(now)) {
    if (part.type !== 'literal') {
      partsMap[part.type] = part.value;
    }
  }

  const year = Number(partsMap.year) || now.getUTCFullYear();
  const month = Number(partsMap.month) || now.getUTCMonth() + 1;
  const day = Number(partsMap.day) || now.getUTCDate();
  const rawHour24 = Number(partsMap.hour);
  const hour24 = Number.isFinite(rawHour24) ? rawHour24 % 24 : 0;
  const minute = Number.isFinite(Number(partsMap.minute)) ? Number(partsMap.minute) : 0;

  const ampm: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const paddedMin = String(minute).padStart(2, '0');
  const paddedHour24 = String(hour24).padStart(2, '0');

  const formattedTime12 = `${hour12}:${paddedMin} ${ampm}`;
  const formattedTime24 = `${paddedHour24}:${paddedMin}`;

  const formattedDateEn = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(now);

  const weekdayEn = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
  }).format(now);

  let formattedDateMl = formattedDateEn;
  try {
    formattedDateMl = new Intl.DateTimeFormat('ml-IN', {
      timeZone,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(now);
  } catch {
    formattedDateMl = formattedDateEn;
  }

  let timeZoneLongName = timeZone;
  let timeZoneOffsetLabel = '';
  try {
    const tzLongParts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'long',
    }).formatToParts(now);
    timeZoneLongName =
      tzLongParts.find((p) => p.type === 'timeZoneName')?.value || timeZone;
  } catch {
    timeZoneLongName = timeZone;
  }

  try {
    const tzOffsetParts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(now);
    timeZoneOffsetLabel =
      tzOffsetParts.find((p) => p.type === 'timeZoneName')?.value || '';
  } catch {
    timeZoneOffsetLabel = '';
  }

  const dayPeriodEn = getDayPeriodEn(hour24, minute);
  const dayPeriodMl = getDayPeriodMl(hour24, minute);
  const isNight = hour24 >= 19 || hour24 < 5;

  const malayalamTimeExpression = `${dayPeriodMl} ${hour12}:${paddedMin} (${formattedTime12})`;
  const tzDisplay = timeZoneOffsetLabel
    ? `${timeZone} (${timeZoneLongName}, ${timeZoneOffsetLabel})`
    : `${timeZone} (${timeZoneLongName})`;

  const systemPromptBlock = [
    'AUTHORITATIVE REAL-TIME CLOCK (COMPUTED LIVE AT THIS EXACT REQUEST MOMENT):',
    `- Current Local Time (User Timezone): ${formattedTime12} (${formattedTime24} in 24-hour format)`,
    `- Current Local Date (English): ${formattedDateEn}`,
    `- Current Local Date (Malayalam): ${formattedDateMl}`,
    `- User Timezone: ${tzDisplay}${usedDefaultFallback ? ' [default Shopcart IST fallback used because browser timezone was unavailable]' : ''}`,
    `- Current Time of Day: ${dayPeriodEn} (AM/PM: ${ampm}; isNight: ${isNight ? 'yes' : 'no'}; Malayalam natural time phrase: ${malayalamTimeExpression})`,
    `- UTC ISO Reference: ${now.toISOString()}`,
    'STRICT REAL-TIME CLOCK RULES (MANDATORY):',
    '1. Whenever the user asks for the current time, today\'s date, weekday, or whether it is morning/afternoon/evening/night, you MUST report ONLY the exact Current Local Time and Current Local Date shown above.',
    '2. NEVER guess, estimate, round, or invent any hour or minute. NEVER read an old time from earlier chat messages as the current time.',
    '3. NEVER confuse UTC with the user\'s local timezone (especially Asia/Kolkata IST, UTC+05:30).',
    '4. Always distinguish AM and PM accurately (e.g., 7:46 PM is evening/night, NEVER afternoon/ഉച്ചയ്ക്ക്; 12:00 AM is midnight, 12:00 PM is noon).',
    '5. When the user asks in Malayalam, reply naturally in Malayalam using the exact minutes and accurate Malayalam period (ഉദാ: രാവിലെ / ഉച്ചയ്ക്ക് / വൈകുന്നേരം / രാത്രി / പുലർച്ചെ / അർദ്ധരാത്രി) matching the Current Local Time above.',
  ].join('\n');

  return {
    isoTimestamp: now.toISOString(),
    clientTimestampReceived,
    timeZone,
    usedDefaultFallback,
    timeZoneLongName,
    timeZoneOffsetLabel,
    year,
    month,
    day,
    hour24,
    hour12,
    minute,
    ampm,
    formattedTime12,
    formattedTime24,
    formattedDateEn,
    formattedDateMl,
    weekdayEn,
    dayPeriodEn,
    dayPeriodMl,
    isNight,
    systemPromptBlock,
  };
}

/**
 * Detects whether a user message is asking about the current time, current date, or time of day
 * (in English, Malayalam, or Manglish).
 */
export function isCurrentTimeOrDateQuery(message: string): boolean {
  const text = String(message || '').trim();
  if (!text) return false;
  const lower = text.toLowerCase();

  const enMatch =
    /\b(what(?:'s| is)?\s+(?:the\s+)?(?:current\s+)?time|current\s+time|time\s+(?:is\s+it|now|right\s+now)|tell\s+me\s+the\s+time|what(?:'s| is)?\s+today(?:'s)?\s+date|today(?:'s)?\s+date|what\s+date\s+is\s+(?:it|today)|what\s+day\s+is\s+(?:it|today)|is\s+it\s+(?:morning|afternoon|evening|night|midnight|daytime))\b/i.test(
      lower
    );

  const mlMatch =
    /(ഇപ്പോൾ\s*സമയം|സമയം\s*എത്ര|ഇന്നത്തെ\s*തീയതി|തീയതി\s*എന്താണ്|ഇന്ന്\s*ഏത്\s*ദിവസമാണ്|ഇപ്പോൾ\s*(?:രാവിലെ|ഉച്ച|വൈകുന്നേരം|രാത്രി|അർദ്ധരാത്രി)|രാത്രിയാണോ|രാവിലെയാണോ|ഉച്ചയാണോ|വൈകുന്നേരമാണോ)/i.test(
      text
    );

  const manglishMatch =
    /\b(ippo(?:l|zh)?\s*samayam|samayam\s*ethra|innathe\s*date|innathe\s*theeyathi|ippo\s*rathri\s*aano|ippo\s*ravile\s*aano)\b/i.test(
      lower
    );

  return enMatch || mlMatch || manglishMatch;
}

/**
 * Deterministic fallback response for pure time/date questions if all live LLM providers are unavailable.
 */
export function buildFallbackTimeReply(
  message: string,
  clock: RealTimeClockContext,
  isMalayalam: boolean
): string {
  const lower = message.toLowerCase();
  const asksDate =
    /\b(date|day\s+is\s+(?:it|today))\b/i.test(lower) ||
    /(തീയതി|ദിവസം)/i.test(message);
  const asksPeriod =
    /\b(morning|afternoon|evening|night|midnight)\b/i.test(lower) ||
    /(രാവിലെ|ഉച്ച|വൈകുന്നേരം|രാത്രി|അർദ്ധരാത്രി)/i.test(message);

  if (isMalayalam) {
    if (asksDate && !/(സമയം)/i.test(message)) {
      return `ഇന്നത്തെ തീയതി **${clock.formattedDateMl}** ആണ് (${clock.timeZone}).`;
    }
    if (asksPeriod) {
      return `ഇപ്പോൾ **${clock.dayPeriodMl}** ആണ് — കൃത്യമായ സമയം **${clock.dayPeriodMl} ${clock.hour12}:${String(
        clock.minute
      ).padStart(2, '0')}** (${clock.formattedTime12}, ${clock.timeZone}).`;
    }
    return `ഇപ്പോൾ സമയം **${clock.dayPeriodMl} ${clock.hour12}:${String(clock.minute).padStart(
      2,
      '0'
    )}** (${clock.formattedTime12}) ആണ് — ${clock.formattedDateMl} (${clock.timeZone}).`;
  }

  if (asksDate && !/\btime\b/i.test(lower)) {
    return `Today's date is **${clock.formattedDateEn}** (${clock.timeZone}).`;
  }
  if (asksPeriod) {
    return `It is currently **${clock.dayPeriodEn}** — the exact time is **${clock.formattedTime12}** (${clock.timeZone}).`;
  }
  return `The current time is **${clock.formattedTime12}** on **${clock.formattedDateEn}** (${clock.timeZone}).`;
}
