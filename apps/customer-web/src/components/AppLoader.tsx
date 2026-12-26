import { AppLogo } from "./AppLogo";

export type AppLoaderVariant = "fullscreen" | "inline";

export interface AppLoaderProps {
  variant?: AppLoaderVariant;
  text?: string;
  className?: string;
}

const STATUS_TEXTS = [
  "Fetching fresh menus...",
  "Placing your order...",
  "Tracking your delivery...",
];

export function AppLoader({ variant = "inline", text, className }: AppLoaderProps) {
  if (variant === "fullscreen") {
    return <FullscreenLoader text={text} className={className} />;
  }
  return <InlineLoader className={className} />;
}

function FullscreenLoader({ text, className }: { text?: string; className?: string }) {
  return (
    <>
      <style>{`
        @keyframes reLoaderHeart { 0%,100% { transform: scale(1); } 50% { transform: scale(1.08); } }
        @keyframes reLoaderOrbit { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        .re-loader-full { position: fixed; inset: 0; z-index: 9990; display: grid; place-items: center; gap: 16px; background: rgba(255,255,255,0.92); backdrop-filter: blur(4px); }
        .re-loader-full__stage { position: relative; display: grid; place-items: center; }
        .re-loader-full__ring { position: absolute; width: 110px; height: 110px; border-radius: 999px; border: 3px solid transparent; border-top-color: #FF3D00; border-right-color: #FF6A00; animation: reLoaderOrbit 0.9s linear infinite; }
        .re-loader-full__logo { animation: reLoaderHeart 1.4s ease-in-out infinite; }
        .re-loader-full__text { font-size: 14px; font-weight: 600; color: #B30000; letter-spacing: 0.3px; min-height: 20px; }
        @media (prefers-reduced-motion: reduce) { .re-loader-full__ring, .re-loader-full__logo { animation: none; } }
      `}</style>
      <div className={`re-loader-full ${className ?? ""}`} role="status" aria-live="polite">
        <div className="re-loader-full__stage">
          <div className="re-loader-full__ring" />
          <div className="re-loader-full__logo">
            <AppLogo size="lg" priority />
          </div>
        </div>
        <div className="re-loader-full__text">{text ?? STATUS_TEXTS[0]}</div>
      </div>
    </>
  );
}

function InlineLoader({ className }: { className?: string }) {
  return (
    <>
      <style>{`
        @keyframes reLoaderInlinePulse { 0%,100% { transform: scale(1); opacity: 0.85; } 50% { transform: scale(1.12); opacity: 1; } }
        .re-loader-inline { display: inline-flex; align-items: center; gap: 6px; }
        .re-loader-inline__ring { width: 22px; height: 22px; border-radius: 999px; border: 2px solid rgba(255,61,0,0.25); border-top-color: #FF3D00; animation: reLoaderInlinePulse 1s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .re-loader-inline__ring { animation: none; } }
      `}</style>
      <span className={`re-loader-inline ${className ?? ""}`} role="status" aria-live="polite">
        <AppLogo size="xs" priority />
        <span className="re-loader-inline__ring" />
      </span>
    </>
  );
}

export default AppLoader;
