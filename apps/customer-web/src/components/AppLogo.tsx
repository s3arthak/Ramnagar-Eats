import { type CSSProperties } from "react";

export type AppLogoSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_PX: Record<AppLogoSize, number> = {
  xs: 32,
  sm: 40,
  md: 48,
  lg: 72,
  xl: 120,
};

const RADIUS: Record<AppLogoSize, string> = {
  xs: "10px",
  sm: "12px",
  md: "14px",
  lg: "18px",
  xl: "24px",
};

export interface AppLogoProps {
  size?: AppLogoSize;
  showWordmark?: boolean;
  className?: string;
  priority?: boolean;
  alt?: string;
}

export function AppLogo({
  size = "md",
  showWordmark = false,
  className,
  priority = false,
  alt = "Ramnagar Eats",
}: AppLogoProps) {
  const px = SIZE_PX[size];
  const imgStyle: CSSProperties = {
    width: px,
    height: px,
    borderRadius: RADIUS[size],
    objectFit: "cover",
    flexShrink: 0,
    boxShadow: "0 4px 14px rgba(255, 61, 0, 0.25)",
    display: "block",
  };
  return (
    <span
      className={className}
      style={{ display: "inline-flex", alignItems: "center", gap: 8, flexShrink: 0 }}
    >
      <img
        src="/logo.png?v=2"
        alt={alt}
        width={px}
        height={px}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        style={imgStyle}
      />
      {showWordmark && (
        <span
          style={{
            fontWeight: 800,
            letterSpacing: "0.3px",
            color: "inherit",
            fontSize: size === "xs" || size === "sm" ? 14 : 16,
            whiteSpace: "nowrap",
          }}
          className="app-logo-wordmark"
        >
          Ramnagar <b>Eats</b>
        </span>
      )}
    </span>
  );
}

export default AppLogo;
