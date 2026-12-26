import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
} from "firebase/auth";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useConfig } from "../lib/config";
import { describeFirebaseError, localPhoneDigits, normalizePhoneInput } from "../lib/firebase-auth";
import { getFirebaseAuth, isFirebaseConfigured } from "../lib/firebase";
import { Button } from "./ui/Button";
import { ApiError } from "../lib/api";

const RESEND_SECONDS = 60;

interface Props {
  onSuccess: () => void;
  /** Extra fallback sign-in options rendered inside the same card. */
  children?: ReactNode;
}

export function PhoneOtpLogin({ onSuccess, children }: Props) {
  const { signInWithFirebase } = useAuth();
  const { phoneCountryCode } = useConfig();
  const [stage, setStage] = useState<"phone" | "code">("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneE164, setPhoneE164] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const verifierRef = useRef<RecaptchaVerifier | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const auth = getFirebaseAuth();
  const countryCode = phoneCountryCode || "91";
  const digits = localPhoneDigits(phoneInput, countryCode);

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current);
      verifierRef.current?.clear();
      verifierRef.current = null;
    },
    [],
  );

  function startResendTimer() {
    if (timerRef.current) clearInterval(timerRef.current);
    setResendIn(RESEND_SECONDS);
    timerRef.current = setInterval(() => {
      setResendIn((current) => {
        if (current <= 1 && timerRef.current) clearInterval(timerRef.current);
        return Math.max(0, current - 1);
      });
    }, 1000);
  }

  function resetVerifier() {
    verifierRef.current?.clear();
    verifierRef.current = null;
  }

  async function requestCode(rawPhone: string) {
    if (busy) return;
    setError("");
    if (!auth || !isFirebaseConfigured) {
      setError("Phone sign-in is not configured yet. Use Google or email below.");
      return;
    }
    let e164: string;
    try {
      e164 = normalizePhoneInput(rawPhone, countryCode);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Enter a valid mobile number.");
      return;
    }
    setBusy(true);
    try {
      if (!verifierRef.current) {
        verifierRef.current = new RecaptchaVerifier(auth, "phone-recaptcha", { size: "invisible" });
      }
      const result = await signInWithPhoneNumber(auth, e164, verifierRef.current);
      setConfirmation(result);
      setPhoneE164(e164);
      setCode("");
      setStage("code");
      startResendTimer();
    } catch (caught) {
      resetVerifier();
      setError(describeFirebaseError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    if (digits.length !== 10) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    await requestCode(String(digits));
  }

  async function resendCode() {
    if (resendIn > 0 || busy) return;
    await requestCode(phoneE164 || `+${countryCode}${digits}`);
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    if (busy || !confirmation || code.length !== 6) return;
    setError("");
    setBusy(true);

    let credential;
    try {
      // Wait for Firebase to confirm the OTP before touching app auth state.
      credential = await confirmation.confirm(code);
    } catch (caught) {
      setError(describeFirebaseError(caught));
      setBusy(false);
      return;
    }

    try {
      const idToken = await credential.user.getIdToken();
      await signInWithFirebase(idToken);
      onSuccess();
      setBusy(false);
    } catch (caught) {
      // Firebase already has a session, but the backend rejected the identity.
      // Clear it so the app never looks signed in without an app session.
      if (auth) await signOut(auth).catch(() => undefined);
      setConfirmation(null);
      setStage("phone");
      setCode("");
      if (timerRef.current) clearInterval(timerRef.current);
      setResendIn(0);
      const message =
        caught instanceof ApiError || caught instanceof Error
          ? caught.message
          : "Could not complete sign-in. Please try again.";
      setError(message);
      setBusy(false);
    }
  }

  function changeNumber() {
    setStage("phone");
    setCode("");
    setError("");
    setConfirmation(null);
    if (timerRef.current) clearInterval(timerRef.current);
    setResendIn(0);
    resetVerifier();
  }

  const configured = isFirebaseConfigured;

  return (
    <div className="auth-form-card" aria-label="Phone sign-in">
      {!configured && (
        <p className="notice notice--info" role="status">
          Phone sign-in is not configured on this site yet. Use Google or email below.
        </p>
      )}

      {stage === "phone" && (
        <form onSubmit={(event) => void sendCode(event)} aria-label="Sign in with phone">
          <p className="eyebrow auth-eyebrow">WELCOME</p>
          <h2 className="auth-title">Sign in with your mobile</h2>
          <p className="auth-copy">We&apos;ll send a one-time code by SMS. No password needed.</p>
          <label className="phone-field" htmlFor="phone-login-input">
            <span>Mobile number</span>
            <div className="phone-input-wrap">
              <span className="phone-prefix" aria-hidden="true">
                +{countryCode}
              </span>
              <input
                id="phone-login-input"
                type="tel"
                value={digits}
                onChange={(event) => setPhoneInput(event.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="98765 43210"
                inputMode="numeric"
                autoComplete="tel-national"
                disabled={!configured || busy}
                required
              />
            </div>
          </label>
          {error && (
            <p className="notice notice--error" role="alert">
              {error}
            </p>
          )}
          <Button
            type="submit"
            loading={busy}
            className="auth-submit"
            disabled={!configured || digits.length !== 10}
          >
            Send code
          </Button>
          {children && <div className="phone-fallback">{children}</div>}
        </form>
      )}

      {stage === "code" && (
        <form onSubmit={(event) => void verifyCode(event)} aria-label="Enter phone verification code">
          <p className="eyebrow auth-eyebrow">ENTER THE CODE</p>
          <h2 className="auth-title">Verify your mobile</h2>
          <p className="auth-copy">
            We sent a 6-digit code to <strong>+{countryCode} {phoneE164.replace(`+${countryCode}`, "")}</strong>.{" "}
            <button type="button" className="link-button" onClick={changeNumber}>
              Change number
            </button>
          </p>
          <label className="otp-field">
            <span>6-digit code</span>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="······"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
            />
          </label>
          {error && (
            <p className="notice notice--error" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" loading={busy} className="auth-submit" disabled={code.length !== 6}>
            Verify &amp; continue
          </Button>
          <p className="auth-switch">
            {resendIn > 0 ? (
              <>Resend code in {resendIn}s</>
            ) : (
              <>
                Didn&apos;t get it?{" "}
                <button type="button" onClick={() => void resendCode()} disabled={busy}>
                  Resend code
                </button>
              </>
            )}
          </p>
          <p className="auth-mini-note">
            <ShieldCheck size={12} /> Verified by Firebase Phone Auth · codes are never stored
          </p>
        </form>
      )}

      <div id="phone-recaptcha" aria-hidden="true" />
    </div>
  );
}
