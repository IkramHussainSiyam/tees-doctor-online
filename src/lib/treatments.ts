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

/** "Skin, Hair & Nails" -> "skin-hair-nails", "Men's Health" -> "mens-health" */
export function categorySlug(category: string) {
  return category
    .toLowerCase()
    .replace(/['’&]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Build a /treatments URL, leaving out empty params. */
export function treatmentsUrl({ category, q }: { category?: string; q?: string }) {
  const params = new URLSearchParams();
  if (category) params.set("category", categorySlug(category));
  if (q?.trim()) params.set("q", q.trim());
  const query = params.toString();
  return query ? `/treatments?${query}` : "/treatments";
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
