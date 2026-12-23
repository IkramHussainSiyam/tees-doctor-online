/**
 * Medicine options for an assessment (product, strength, pack, price).
 * Shared by the treatment page cards, the assessment and the checkout, so a
 * price is only ever read from the assessment file.
 */
import type { AssessmentData } from "./schema";

export type ProductOption = NonNullable<
  AssessmentData["order"]["options"]
>[number];

/** "Regaine Foam 5%, 1 month (1 can)" */
export const optionName = (o: ProductOption) =>
  `${o.product} ${o.strength}, ${o.pack}`;

export const hasOptions = (order: AssessmentData["order"]) =>
  (order.options?.length ?? 0) > 0;

export const findOption = (
  order: AssessmentData["order"],
  id?: string | null,
) => (id ? order.options?.find((o) => o.id === id) : undefined);

/** Name and price to charge: the chosen option, or the single product. */
export function orderLine(
  order: AssessmentData["order"],
  optionId?: string | null,
) {
  const option = findOption(order, optionId);
  if (option)
    return {
      optionId: option.id,
      name: optionName(option),
      pricePence: option.pricePence,
    };
  if (hasOptions(order)) return null; // an option must be chosen
  return {
    optionId: null,
    name: order.productName,
    pricePence: order.pricePence,
  };
}

/** The lowest price, for "from £x". */
export const fromPrice = (order: AssessmentData["order"]) =>
  hasOptions(order)
    ? Math.min(...order.options!.map((o) => o.pricePence))
    : order.pricePence;
