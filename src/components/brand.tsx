import Image from "next/image";

// The owner's logos (made by scripts/make-brand-assets.py). The files are already sized for phones,
// so they are served as they are (no image optimizer).
const WIDE = { src: "/brand/logo-horizontal.webp", width: 362, height: 120 };
const STACKED = { src: "/brand/logo-stacked.webp", width: 520, height: 446 };

/** Wide logo: app header, receipts, statements. `height` in CSS px. */
export function LogoWide({ height = 40, className }: { height?: number; className?: string }) {
  return (
    <Image
      src={WIDE.src}
      alt="LOFROST"
      width={Math.round((WIDE.width * height) / WIDE.height)}
      height={height}
      unoptimized
      priority
      className={className}
    />
  );
}

/** Stacked logo for the login screen. `width` in CSS px. */
export function LogoStacked({ width = 240, className }: { width?: number; className?: string }) {
  return (
    <Image
      src={STACKED.src}
      alt="LOFROST"
      width={width}
      height={Math.round((STACKED.height * width) / STACKED.width)}
      unoptimized
      priority
      className={className}
    />
  );
}
