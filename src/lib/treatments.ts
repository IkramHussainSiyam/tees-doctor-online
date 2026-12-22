/**
 * Treatment listing filters, shared by the /treatments page, its filter bar
 * and the category badge on each treatment card.
 *
 * URL: /treatments?category=<slug>&q=<search>
 */
import type { CollectionEntry } from "astro:content";

/** Filter badges, in display order. Must match the `category` in treatment frontmatter. */
export const TREATMENT_CATEGORIES = [
  "Weight Management",
  "Men's Health",
  "Women's Health",
  "Sexual Health",
  "Skin, Hair & Nails",
  "Travel Health",
  "Everyday Health",
] as const;

export type TreatmentCategory = (typeof TREATMENT_CATEGORIES)[number];

/** One-line summary of each category, for the home page category cards. */
export const TREATMENT_CATEGORY_DESCRIPTIONS: Record<
  TreatmentCategory,
  string
> = {
  "Weight Management": "Clinician-led support for long-term weight management.",
  "Men's Health": "Discreet treatment for common men's health concerns.",
  "Women's Health": "Private care for everyday women's health needs.",
  "Sexual Health": "Confidential treatment for sexual health conditions.",
  "Skin, Hair & Nails": "Treatments for common skin, hair and nail conditions.",
  "Travel Health": "Stay well before and during your trip abroad.",
  "Everyday Health": "Quick relief for common, everyday conditions.",
};

/** "Skin, Hair & Nails" -> "skin-hair-nails", "Men's Health" -> "mens-health" */
export function categorySlug(category: string) {
  return category
    .toLowerCase()
    .replace(/['’&]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Build a /treatments URL, leaving out empty params. */
export function treatmentsUrl({
  category,
  q,
}: {
  category?: string;
  q?: string;
}) {
  const params = new URLSearchParams();
  if (category) params.set("category", categorySlug(category));
  if (q?.trim()) params.set("q", q.trim());
  const query = params.toString();
  return query ? `/treatments?${query}` : "/treatments";
}

/**
 * The same URL without an empty search or an unknown category, so a cleared
 * search never leaves `?q=` behind. Returns null when the URL is already clean.
 * Other params (such as utm_*) are kept.
 */
export function cleanTreatmentsUrl(url: URL) {
  const params = new URLSearchParams(url.search);
  let changed = false;

  if (params.has("q") && !params.get("q")?.trim()) {
    params.delete("q");
    changed = true;
  }
  const slug = params.get("category");
  if (
    params.has("category") &&
    !TREATMENT_CATEGORIES.some((c) => categorySlug(c) === slug)
  ) {
    params.delete("category");
    changed = true;
  }
  if (!changed) return null;

  const query = params.toString();
  return query ? `${url.pathname}?${query}` : url.pathname;
}

/** Read the filters from a request URL. Unknown categories are ignored. */
export function readTreatmentFilters(url: URL) {
  const slug = url.searchParams.get("category") ?? "";
  const category = TREATMENT_CATEGORIES.find((c) => categorySlug(c) === slug);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  return { category, q };
}

type Treatment = CollectionEntry<"treatments">;

/** Every word of the search must appear in the treatment's title, description or about text. */
export function filterTreatments(
  treatments: Treatment[],
  { category, q }: { category?: string; q?: string },
) {
  const words = (q ?? "").toLowerCase().split(/\s+/).filter(Boolean);

  return treatments.filter(({ data }) => {
    if (category && categorySlug(data.category) !== categorySlug(category)) {
      return false;
    }
    if (words.length === 0) return true;

    const haystack = [data.title, data.description, data.about.description]
      .join(" ")
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
