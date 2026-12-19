export type PostSlug = string & { readonly __brand: "PostSlug" };
export type TagSlug = string & { readonly __brand: "TagSlug" };

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WORDS_PER_MINUTE = 220;

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const LONG_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

export function isPostSlug(value: string): value is PostSlug {
  return SLUG_PATTERN.test(value);
}

export function isTagSlug(value: string): value is TagSlug {
  return SLUG_PATTERN.test(value);
}

export function slugifySegment(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function toPostSlug(raw: string): PostSlug {
  const normalized = slugifySegment(raw.replace(/\.mdx?$/i, ""));
  if (!isPostSlug(normalized)) {
    throw new Error(`Invalid post slug derived from "${raw}"`);
  }
  return normalized;
}

export function toTagSlug(raw: string): TagSlug | undefined {
  const normalized = slugifySegment(raw);
  return isTagSlug(normalized) ? normalized : undefined;
}

export function formatShortDate(date: Date): string {
  return SHORT_DATE_FORMATTER.format(date);
}

export function formatLongDate(date: Date): string {
  return LONG_DATE_FORMATTER.format(date);
}

export function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isSameCalendarDay(a: Date, b: Date): boolean {
  return formatIsoDate(a) === formatIsoDate(b);
}

export function extractHostname(urlString: string): string {
  try {
    return new URL(urlString).hostname.replace(/^www\./, "");
  } catch {
    return urlString;
  }
}

export function estimateReadingTimeMinutes(markdownBody: string): number {
  const withoutCodeFences = markdownBody.replace(/```[\s\S]*?```/g, (block) => {
    const codeWords = block
      .replace(/^```.*$/gm, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    return " word".repeat(Math.ceil(codeWords * 0.65));
  });

  const plainText = withoutCodeFences
    .replace(/^\s*(?:import|export)\s+.*$/gm, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/`[^`]*`/g, " word ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_~|-]+/g, " ")
    .trim();

  const words = plainText ? plainText.split(/\s+/).length : 0;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}
