/** The SuaraPlan mark: four bars like a page edge, the tallest one in the accent. It inherits the text colour. */
export function BrandMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2" y="8" width="3.5" height="9" rx="1.75" fill="currentColor" opacity=".45" />
      <rect x="7.5" y="5" width="3.5" height="15" rx="1.75" fill="currentColor" opacity=".7" />
      <rect x="13" y="2" width="3.5" height="20" rx="1.75" fill="var(--accent)" />
      <rect x="18.5" y="7" width="3.5" height="11" rx="1.75" fill="currentColor" opacity=".7" />
    </svg>
  );
}
