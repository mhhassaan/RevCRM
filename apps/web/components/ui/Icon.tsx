import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";

interface Props {
  icon: IconDefinition;
  /** Equal-width icons so labels line up (sidebar navigation). */
  fixedWidth?: boolean;
  spin?: boolean;
  className?: string;
}

/**
 * Thin wrapper around Font Awesome (Free, individual imports; see /.font-awesome.md).
 * Decorative by default (aria-hidden): every icon sits next to a text label or inside a button
 * that has an aria-label. Size and colour come from the surrounding text classes.
 */
export function Icon({ icon, fixedWidth, spin, className }: Props) {
  return <FontAwesomeIcon icon={icon} fixedWidth={fixedWidth} spin={spin} className={className} aria-hidden />;
}
