import { useEffect, useState } from "react";
import { Bell, Clock, Download, Leaf, Share, Smartphone, Star } from "lucide-react";
import { isIosDevice, isStandaloneApp } from "../lib/install";
import "../landing.css";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function LandingPage() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandaloneApp());
  const [showSteps, setShowSteps] = useState(isIosDevice());
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (installed) return;
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
      setShowSteps(false);
    };
    const onInstalled = () => {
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
        <section className="landing-card">
          <img className="landing-logo" src="/logo-mark.svg" alt="Ramnagar Eats" width="72" height="72" />
          <h1 id="landing-title">App is ready</h1>
          <p>Open it from your home screen to start ordering.</p>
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
            <img className="landing-logo" src="/logo-mark.svg" alt="" width="44" height="44" />
            <span>Ramnagar <b>Eats</b></span>
          </div>
          <h1 id="landing-title">
            Order food you love
            <span> in minutes.</span>
          </h1>
          <p className="landing-subtitle">
            From local kitchens in Ramnagar. Fast delivery, live tracking, great offers.
          </p>
          <div className="landing-features">
            <span><Clock size={15} /> Fast delivery</span>
            <span><Leaf size={15} /> Local kitchens</span>
            <span><Bell size={15} /> Offers</span>
            <span><Star size={15} /> Top rated</span>
          </div>
          <div className="landing-actions">
            <button type="button" className="landing-install-btn" onClick={() => void install()} disabled={installing}>
              <Download size={18} /> {installing ? "Installing…" : promptEvent ? "Install app" : "How to install"}
            </button>
            <button type="button" className="landing-steps-btn" onClick={() => setShowSteps((value) => !value)}>
              {showSteps ? "Hide steps" : "Install steps"}
            </button>
          </div>
          <p className="landing-note">
            Install to order. Ordering happens in the app.
          </p>
        </div>

        <div className="landing-phone" aria-hidden="true">
          <div className="landing-phone-frame">
            <div className="landing-phone-notch" />
            <div className="landing-phone-screen">
              <div className="landing-phone-top">
                <img src="/logo-mark.svg" alt="" width="34" height="34" />
                <span>Ramnagar Eats</span>
              </div>
              <div className="landing-phone-card">
                <strong>Hot food near you</strong>
                <small>Ready in 25 min</small>
              </div>
              <div className="landing-phone-card landing-phone-card--accent">
                <strong>Live tracking</strong>
                <small>Track every step</small>
              </div>
              <div className="landing-phone-chip">
                <Smartphone size={14} /> Add to Home Screen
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
              <li><Share size={16} /> Tap the Share button in Safari.</li>
              <li>Choose <b>Add to Home Screen</b>.</li>
              <li>Open <b>Ramnagar Eats</b> from your home screen.</li>
            </ol>
          ) : promptEvent ? (
            <ol>
              <li>Tap <b>Install app</b> above.</li>
              <li>Confirm with your browser.</li>
              <li>Open <b>Ramnagar Eats</b> from your home screen or app list.</li>
            </ol>
          ) : (
            <ol>
              <li>Open your browser menu.</li>
              <li>Choose <b>Install app</b> or <b>Add to Home Screen</b>.</li>
              <li>Open <b>Ramnagar Eats</b> from your home screen or app list.</li>
            </ol>
          )}
        </section>
      )}
    </main>
  );
}
