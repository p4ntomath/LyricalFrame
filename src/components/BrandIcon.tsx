import type { WatermarkBrand } from "../utils/exportCard";

interface BrandIconProps {
  brand: WatermarkBrand;
  size?: number;
}

export function BrandIcon({ brand, size = 18 }: BrandIconProps) {
  if (brand === "none") return null;

  if (brand === "spotify") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10.5" fill="currentColor" />
        <path
          d="M7.2 9.4C10.5 8.4 14.3 8.6 17.2 10.3"
          stroke="rgba(0,0,0,0.45)"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="M8.1 12.6C10.8 11.8 13.8 12 16.2 13.4"
          stroke="rgba(0,0,0,0.45)"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M9 15.6C11.1 15 13.4 15.2 15.2 16.2"
          stroke="rgba(0,0,0,0.45)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.8" />
      {brand === "ytm" && (
        <circle cx="12" cy="12" r="6.3" stroke="currentColor" strokeWidth="1.2" />
      )}
      <path d="M10.2 8.7L15.8 12L10.2 15.3V8.7Z" fill="currentColor" />
    </svg>
  );
}
