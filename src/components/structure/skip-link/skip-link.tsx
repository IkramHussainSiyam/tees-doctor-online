import "./skip-link.css";

interface Props {
  /** Set to `false` to omit the component. */
  hidden?: boolean;
  /** Target ID, without `#`. */
  target?: string;
  /** Link text. */
  label?: string;
}

export default function SkipLink({
  hidden = false,
  target = "main",
  label = "Skip to main content",
}: Props) {
  if (hidden) {
    return;
  }

  return (
    <a href={`#${target}`} className="skip-link">
      {label}
    </a>
  );
}
