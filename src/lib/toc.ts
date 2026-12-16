export interface RawHeading {
  readonly depth: number;
  readonly slug: string;
  readonly text: string;
}

export interface TocItem {
  readonly slug: string;
  readonly text: string;
  readonly level: 0 | 1 | 2;
}

export type TocResult =
  | { readonly kind: "hidden" }
  | { readonly kind: "visible"; readonly items: readonly [TocItem, ...TocItem[]] };

const MIN_TOC_HEADINGS = 3;

function clampLevel(offset: number): 0 | 1 | 2 {
  if (offset <= 0) return 0;
  if (offset === 1) return 1;
  return 2;
}

export function buildToc(headings: readonly RawHeading[]): TocResult {
  const eligible = headings.filter((heading) => heading.depth >= 2 && heading.depth <= 4);
  if (eligible.length < MIN_TOC_HEADINGS) {
    return { kind: "hidden" };
  }

  const minDepth = Math.min(...eligible.map((heading) => heading.depth));
  const items: TocItem[] = eligible.map((heading) => ({
    slug: heading.slug,
    text: heading.text,
    level: clampLevel(heading.depth - minDepth),
  }));

  const [first, ...rest] = items;
  if (!first) {
    return { kind: "hidden" };
  }

  return {
    kind: "visible",
    items: [first, ...rest],
  };
}
