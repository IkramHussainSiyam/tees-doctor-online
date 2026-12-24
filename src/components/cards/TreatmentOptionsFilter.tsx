/**
 * Filter buttons for a treatment page's medicine cards ("All", "Tablet
 * Treatment", "Topical Treatment"...). The cards are rendered by Astro inside
 * the element `targetId`; this hides the ones whose `data-category` doesn't
 * match. Kept in the page only (no URL change), so it never reloads.
 */
import HStack from "$/components/structure/h-stack/h-stack";
import Badge from "$/components/ui/badge/badge";
import { useEffect, useState } from "react";

type Props = { categories: string[]; targetId: string };

export default function TreatmentOptionsFilter({
  categories,
  targetId,
}: Props) {
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    document
      .getElementById(targetId)
      ?.querySelectorAll<HTMLElement>("[data-category]")
      .forEach((card) => {
        card.hidden = active !== null && card.dataset.category !== active;
      });
  }, [active, targetId]);

  return (
    <HStack
      variant="button-wrap"
      className="treatment-options-filter"
      role="group"
      aria-label="Filter treatments"
    >
      {[null, ...categories].map((category) => {
        const isActive = category === active;
        return (
          <Badge
            key={category ?? "all"}
            tag="button"
            type="button"
            variant="secondary"
            data-state={isActive ? "active" : undefined}
            aria-pressed={isActive}
            aria-controls={targetId}
            onClick={() => setActive(category)}
          >
            {category ?? "All"}
          </Badge>
        );
      })}
    </HStack>
  );
}
