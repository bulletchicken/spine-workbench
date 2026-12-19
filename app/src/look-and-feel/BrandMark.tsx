interface BrandMarkProps {
  className?: string | undefined;
}

/** Four levels, with the middle pair offset in opposite directions. */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg className={className === undefined ? 'brand-mark' : `brand-mark ${className}`} viewBox="0 0 110 110" aria-hidden="true" focusable="false">
      <rect x="22" y="11" width="62" height="16" rx="8" />
      <rect x="36" y="35" width="62" height="16" rx="8" />
      <rect x="12" y="59" width="62" height="16" rx="8" />
      <rect x="26" y="83" width="62" height="16" rx="8" />
    </svg>
  );
}
