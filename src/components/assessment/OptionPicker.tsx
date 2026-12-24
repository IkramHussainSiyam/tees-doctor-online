/**
 * Three linked dropdowns: product (brand or form), strength and pack. Each
 * dropdown only offers combinations that exist, and the price follows the
 * choice. Used on the treatment page cards and in the assessment order step.
 *
 * The price shown here is for display: the server always reads it again
 * from the assessment file.
 */
import Button from "$/components/ui/button/button";
import type { ProductOption } from "$/lib/assessment/options";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useId, useMemo, useState } from "react";
import "./option-picker.css";

const unique = (values: string[]) => [...new Set(values)];
export const formatPence = (pence: number) => `£${(pence / 100).toFixed(2)}`;

/** Remembered between the treatment page and the assessment. */
export const optionStorageKey = (assessmentId: string) =>
  `option:${assessmentId}`;

type Props = {
  options: ProductOption[];
  defaultId?: string | null;
  onChange?: (option: ProductOption) => void;
  /** Adds a hidden form field with the chosen option's id. */
  name?: string;
  /** Labels for the dropdowns, shown to screen readers. */
  labelPrefix?: string;
};

export function useOptionPicker(
  options: ProductOption[],
  defaultId?: string | null,
) {
  const initial = options.find((o) => o.id === defaultId) ?? options[0]!;
  const [product, setProduct] = useState(initial.product);
  const [strength, setStrength] = useState(initial.strength);
  const [pack, setPack] = useState(initial.pack);

  const products = useMemo(
    () => unique(options.map((o) => o.product)),
    [options],
  );
  const strengths = unique(
    options.filter((o) => o.product === product).map((o) => o.strength),
  );
  const packs = unique(
    options
      .filter((o) => o.product === product && o.strength === strength)
      .map((o) => o.pack),
  );
  const selected =
    options.find(
      (o) =>
        o.product === product && o.strength === strength && o.pack === pack,
    ) ?? options[0]!;

  /** Keep the other choices where possible, otherwise the first that fits. */
  const choose = (next: {
    product?: string;
    strength?: string;
    pack?: string;
  }) => {
    const p = next.product ?? product;
    const forProduct = options.filter((o) => o.product === p);
    const s = forProduct.some((o) => o.strength === (next.strength ?? strength))
      ? (next.strength ?? strength)
      : forProduct[0]!.strength;
    const forStrength = forProduct.filter((o) => o.strength === s);
    const k = forStrength.some((o) => o.pack === (next.pack ?? pack))
      ? (next.pack ?? pack)
      : forStrength[0]!.pack;
    setProduct(p);
    setStrength(s);
    setPack(k);
    return options.find(
      (o) => o.product === p && o.strength === s && o.pack === k,
    )!;
  };

  return {
    product,
    strength,
    pack,
    products,
    strengths,
    packs,
    selected,
    choose,
  };
}

export default function OptionPicker({
  options,
  defaultId,
  onChange,
  name,
  labelPrefix = "",
}: Props) {
  const picker = useOptionPicker(options, defaultId);
  const id = useId();

  const change = (next: Parameters<typeof picker.choose>[0]) => {
    const option = picker.choose(next);
    onChange?.(option);
  };

  return (
    <div className="option-picker">
      {name && <input type="hidden" name={name} value={picker.selected.id} />}
      <Select
        id={`${id}-product`}
        label={`${labelPrefix}Product`}
        value={picker.product}
        values={picker.products}
        onChange={(product) => change({ product })}
        wide
      />
      <Select
        id={`${id}-strength`}
        label={`${labelPrefix}Strength`}
        value={picker.strength}
        values={picker.strengths}
        onChange={(strength) => change({ strength })}
      />
      <Select
        id={`${id}-pack`}
        label={`${labelPrefix}Pack size`}
        value={picker.pack}
        values={picker.packs}
        onChange={(pack) => change({ pack })}
      />
    </div>
  );
}

function Select({
  id,
  label,
  value,
  values,
  onChange,
  wide,
}: {
  id: string;
  label: string;
  value: string;
  values: string[];
  onChange: (value: string) => void;
  wide?: boolean;
}) {
  return (
    <div className="option-picker-select" data-wide={wide ? "" : undefined}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {values.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" />
    </div>
  );
}

/**
 * The treatment page version: dropdowns, the price and a "Get Started" link
 * that opens the assessment with the choice.
 */
export function OptionPickerCard({
  options,
  assessmentHref,
  assessmentId,
  buttonText = "Get Started",
}: {
  options: ProductOption[];
  assessmentHref: string;
  assessmentId: string;
  buttonText?: string;
}) {
  const [selected, setSelected] = useState(options[0]!);
  const href = `${assessmentHref}?option=${encodeURIComponent(selected.id)}`;

  return (
    <div className="option-picker-card">
      <OptionPicker options={options} onChange={setSelected} />
      <div className="option-picker-footer">
        <Button
          variant="link"
          href={href}
          onClick={() => {
            try {
              sessionStorage.setItem(
                optionStorageKey(assessmentId),
                selected.id,
              );
            } catch {
              // Private browsing: the link still carries the choice.
            }
          }}
        >
          {buttonText}
          <Button.Icon>
            <ArrowRight className="button-icon | icon" />
          </Button.Icon>
        </Button>
        <p className="flex-x-nowrap gap-col-1 align-items-end">
          <span className="text-color-accent">from</span>
          <span className="option-picker-price" aria-live="polite">
            {formatPence(selected.pricePence)}
          </span>
        </p>
      </div>
    </div>
  );
}
