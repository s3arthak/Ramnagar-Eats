import { useEffect, useState } from "react";
import { AppLogo } from "./AppLogo";

const SPLASH_KEY = "re-splash-shown";

export function AppSplashScreen() {
  const [visible, setVisible] = useState(() => {
    try {
      return sessionStorage.getItem(SPLASH_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const total = reduce ? 400 : 1500;
    const exitAt = reduce ? 0 : 1200;

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, exitAt);
    const hideTimer = window.setTimeout(() => {
      setVisible(false);
      try {
        sessionStorage.setItem(SPLASH_KEY, "1");
      } catch {
        /* ignore */
      }
    }, total);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(hideTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <>
      <style>{`
        @keyframes reSplashPop {
          0% { transform: scale(0.65); opacity: 0; }
          60% { transform: scale(1.08); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes reSplashRing {
          0% { transform: scale(0.85); opacity: 0.7; }
          100% { transform: scale(1.5); opacity: 0; }
        }
        @keyframes reSplashShine {
          0% { transform: translateX(-120%) skewX(-20deg); opacity: 0; }
          30% { opacity: 0.6; }
          100% { transform: translateX(120%) skewX(-20deg); opacity: 0; }
        }
        @keyframes reSplashTag {
          0% { transform: translateY(10px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
        .re-splash {
          position: fixed; inset: 0; z-index: 9999;
          display: grid; place-items: center; gap: 18px;
          background: radial-gradient(circle at 50% 40%, #FF6A00, #FF3D00 55%, #B30000 100%);
          color: #fff; font-family: Poppins, Nunito, 'Segoe UI', system-ui, sans-serif;
          transition: opacity 0.3s ease, transform 0.3s ease;
        }
        .re-splash--exit { opacity: 0; transform: scale(1.06); }
        .re-splash__ring {
          position: absolute; width: 170px; height: 170px; border-radius: 999px;
          border: 3px solid rgba(255,255,255,0.35);
          animation: reSplashRing 1.2s ease-out infinite;
        }
        .re-splash__logo-wrap { position: relative; animation: reSplashPop 0.7s cubic-bezier(0.34,1.56,0.64,1) both; }
        .re-splash__shine {
          position: absolute; inset: 0; overflow: hidden; border-radius: 24px; pointer-events: none;
        }
        .re-splash__shine::after {
          content: ""; position: absolute; top: 0; bottom: 0; width: 40%;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.5), transparent);
          animation: reSplashShine 1.1s ease-out 0.4s both;
        }
        .re-splash__tag {
          font-size: 18px; font-weight: 800; letter-spacing: 3px; opacity: 0.95;
          animation: reSplashTag 0.5s ease-out 0.7s both;
        }
        @media (prefers-reduced-motion: reduce) {
          .re-splash, .re-splash__logo-wrap, .re-splash__ring, .re-splash__shine::after, .re-splash__tag { animation: none !important; transition: none !important; }
        }
      `}</style>
      <div
        className={`re-splash ${exiting ? "re-splash--exit" : ""}`}
        aria-hidden="true"
      >
        <div className="re-splash__ring" />
        <div className="re-splash__logo-wrap">
          <AppLogo size="xl" priority />
          <div className="re-splash__shine" />
        </div>
        <div className="re-splash__tag">RAMNAGAR EATS</div>
      </div>
    </>
  );
}

export default AppSplashScreen;
