import { useEffect, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { isIosDevice, isStandaloneApp } from "../lib/install";
import "../landing.css";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function LandingPage() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => isStandaloneApp() || localStorage.getItem("re-app-installed") === "1");
  const [showSteps, setShowSteps] = useState(isIosDevice());
  const [installing, setInstalling] = useState(false);
  const isAndroid = typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);

  useEffect(() => {
    if (installed) return;
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
      setShowSteps(false);
    };
    const onInstalled = () => {
      localStorage.setItem("re-app-installed", "1");
      setInstalled(true);
      setPromptEvent(null);
      setShowSteps(false);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [installed]);

  async function install() {
    if (!promptEvent) {
      setShowSteps(true);
      document.getElementById("install-steps")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        localStorage.setItem("re-app-installed", "1");
        setPromptEvent(null);
        setInstalled(true);
      } else {
        setPromptEvent(null);
      }
    } catch {
      setPromptEvent(null);
    } finally {
      setInstalling(false);
    }
  }

  if (installed) {
    return (
      <main className="landing-page landing-page--installed" aria-labelledby="landing-title">
        <div className="landing-orb landing-orb--one" aria-hidden="true" />
        <div className="landing-orb landing-orb--two" aria-hidden="true" />
        <section className="landing-card landing-card--open" aria-label="Open app">
          <img className="landing-logo" src="/logo.png?v=2" alt="Ramnagar Eats" width="72" height="72" style={{borderRadius:"50%",objectFit:"cover"}} />
          <button type="button" className="landing-install-btn" onClick={() => { window.location.href = "/?open=1"; }}>
            <ExternalLink size={18} /> Open app
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="landing-page" aria-labelledby="landing-title">
      <div className="landing-orb landing-orb--one" aria-hidden="true" />
      <div className="landing-orb landing-orb--two" aria-hidden="true" />
      <div className="landing-orb landing-orb--three" aria-hidden="true" />

      <section className="landing-hero">
        <div className="landing-copy">
          <div className="landing-brand">
            <img className="landing-logo" src="/logo.png?v=2" alt="" width="44" height="44" style={{borderRadius:"50%",objectFit:"cover"}} />
            <span>Ramnagar <b>Eats</b></span>
          </div>
          <h1 id="landing-title">
            Order food at your doorstep.
          </h1>
          <div className="landing-actions">
            <button type="button" className="landing-install-btn" onClick={() => void install()} disabled={installing}>
              <Download size={18} /> {installing ? "Installing…" : promptEvent ? "Install app" : "How to install"}
            </button>
            <button type="button" className="landing-steps-btn" onClick={() => setShowSteps((value) => !value)}>
              {showSteps ? "Hide steps" : "Install steps"}
            </button>
          </div>
          {installing && (
            <div className="landing-progress" aria-label="Installing">
              <div className="landing-progress-bar" />
              <span>Installing… please wait</span>
            </div>
          )}
        </div>

        <div className="landing-phone" aria-hidden="true">
          <div className="landing-phone-frame">
            <div className="landing-phone-notch" />
            <div className="landing-phone-screen">
              <div className="landing-phone-top">
                <img src="/logo.png?v=2" alt="" width="34" height="34" style={{borderRadius:"50%",objectFit:"cover"}} />
                <span>Ramnagar Eats</span>
              </div>
              <div className="landing-phone-search">Search restaurants or dishes</div>
              <div className="landing-phone-card">
                <div className="landing-phone-card-row">
                  <span className="landing-phone-thumb">🍕</span>
                  <div>
                    <strong>Pizza Hub</strong>
                    <small>4.5 ★ · 25 min</small>
                  </div>
                  <button type="button">Add</button>
                </div>
              </div>
              <div className="landing-phone-card">
                <div className="landing-phone-card-row">
                  <span className="landing-phone-thumb">🍛</span>
                  <div>
                    <strong>Biryani House</strong>
                    <small>4.7 ★ · 30 min</small>
                  </div>
                  <button type="button">Add</button>
                </div>
              </div>
              <div className="landing-phone-nav">
                <span>🏠</span><span>🔍</span><span>🛒</span><span>📦</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {showSteps && (
        <section id="install-steps" className="landing-steps">
          <h2>Install in 3 quick steps</h2>
          {isIosDevice() ? (
            <ol>
              <li>Tap the Share button in Safari.</li>
              <li>Choose <b>Add to Home Screen</b>.</li>
              <li>Tap <b>Add</b>.</li>
              <li>Open <b>Ramnagar Eats</b> from your home screen.</li>
            </ol>
          ) : isAndroid ? (
            <ol>
              <li>Tap the menu (three dots) in Chrome.</li>
              <li>Choose <b>Install app</b> or <b>Add to Home Screen</b>.</li>
              <li>Tap <b>Install</b>.</li>
              <li>Open <b>Ramnagar Eats</b> from your home screen or app list.</li>
            </ol>
          ) : promptEvent ? (
            <ol>
              <li>Tap <b>Install app</b> above.</li>
              <li>Confirm with your browser.</li>
              <li>Open <b>Ramnagar Eats</b> from your home screen or app list.</li>
            </ol>
          ) : (
            <ol>
              <li>Click the install icon in the address bar.</li>
              <li>Click <b>Install</b>.</li>
              <li>Open <b>Ramnagar Eats</b> from your apps or Start menu.</li>
            </ol>
          )}
        </section>
      )}
    </main>
  );
}
