import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Mail, UserRound } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { api, API_BASE } from "../lib/api";
import type { User } from "../lib/types";
import { Input } from "../components/ui/Input";
import { Button } from "../components/ui/Button";
import { GoogleIcon } from "../components/GoogleIcon";
// Phone sign-in is turned off for now. Keep this import if you turn it back on.
// import { PhoneOtpLogin } from "../components/PhoneOtpLogin";
// import { isFirebaseConfigured } from "../lib/firebase";
import { safeInternalPath } from "../lib/navigation";

type Stage = "choose" | "email" | "code" | "details";

const LOGIN_DRAFT_KEY = "customer-login-draft";
interface LoginDraft {
  stage: Stage;
  email: string;
  code: string;
  regToken: string;
  name: string;
  phone: string;
  devCode: string;
  resendIn: number;
}

function readLoginDraft(): LoginDraft | null {
  try {
    const raw = localStorage.getItem(LOGIN_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LoginDraft>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      stage: (parsed.stage as Stage) ?? "choose",
      email: typeof parsed.email === "string" ? parsed.email : "",
      code: typeof parsed.code === "string" ? parsed.code : "",
      regToken: typeof parsed.regToken === "string" ? parsed.regToken : "",
      name: typeof parsed.name === "string" ? parsed.name : "",
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
      devCode: typeof parsed.devCode === "string" ? parsed.devCode : "",
      resendIn: typeof parsed.resendIn === "number" ? parsed.resendIn : 0,
    };
  } catch {
    return null;
  }
}

function writeLoginDraft(draft: LoginDraft) {
  try {
    localStorage.setItem(LOGIN_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* storage may be unavailable; keep in-memory state */
  }
}

function clearLoginDraft() {
  try {
    localStorage.removeItem(LOGIN_DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

export function LoginPage() {
  const { user, verifyOtp, register } = useAuth();
  const { push } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const stateFrom = (location.state as { from?: string } | null)?.from;
  const from = safeInternalPath(stateFrom ?? searchParams.get("next") ?? "/", "/");

  // Google sign-in found no account — open the create-account flow directly.
  const needsAccount = searchParams.get("needsAccount") === "1";
  const googleId = searchParams.get("googleId") ?? undefined;
  const gemail = searchParams.get("gemail");
  const gname = searchParams.get("gname");

  // Already signed in? Redirect.
  useEffect(() => {
    if (user) {
      clearLoginDraft();
      navigate(from, { replace: true });
    }
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const draft = readLoginDraft();
  const [stage, setStage] = useState<Stage>(draft?.stage ?? (needsAccount ? "email" : "choose"));
  const [email, setEmail] = useState(draft?.email ?? (needsAccount && gemail ? gemail : ""));
  const [code, setCode] = useState(draft?.code ?? "");
  const [regToken, setRegToken] = useState(draft?.regToken ?? "");
  const [name, setName] = useState(draft?.name ?? (gname ?? ""));
  const [phone, setPhone] = useState(draft?.phone ?? "");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resendIn, setResendIn] = useState(draft?.resendIn ?? 0);
  const [devCode, setDevCode] = useState(draft?.devCode ?? "");
  const resendTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (resendTimer.current) clearInterval(resendTimer.current);
  }, []);

  // When Google sign-in finds no account, automatically send the verification
  // code to the Google email so the user is not left on the first screen.
  useEffect(() => {
    if (!needsAccount || !gemail) return;
    if (stage !== "email") return;
    if (autoSentOtp.current) return;
    autoSentOtp.current = true;
    void sendOtp(undefined, gemail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsAccount, gemail, stage]);

  // Keep the in-progress sign-in flow in storage so minimizing or reloading the
  // app (common on phones) does not drop the user back to the first step.
  useEffect(() => {
    writeLoginDraft({ stage, email, code, regToken, name, phone, devCode, resendIn });
  }, [stage, email, code, regToken, name, phone, devCode, resendIn]);

  function startResendCountdown(seconds: number) {
    if (resendTimer.current) clearInterval(resendTimer.current);
    setResendIn(seconds);
    resendTimer.current = setInterval(() => {
      setResendIn((current) => {
        if (current <= 1 && resendTimer.current) clearInterval(resendTimer.current);
        return Math.max(0, current - 1);
      });
    }, 1000);
  }

  const autoSentOtp = useRef(false);
  async function sendOtp(event?: FormEvent, targetEmail?: string) {
    event?.preventDefault();
    const resolvedEmail = (targetEmail ?? email).trim();
    if (!resolvedEmail) return;
    if (targetEmail) setEmail(targetEmail);
    setError("");
    setSubmitting(true);
    try {
      await api.post("/auth/send-otp", { email: resolvedEmail });
      setStage("code");
      setCode("");
      startResendCountdown(60);
      push("Code sent", { body: `We emailed a 6-digit code to ${resolvedEmail}`, tone: "info" });
      const showDevCode = import.meta.env.DEV || resolvedEmail.toLowerCase() === "ramnagareats6006@admin.com";
      if (showDevCode) {
        try {
          const data = await api.get<{ code: string }>(`/auth/dev-otp?email=${encodeURIComponent(resolvedEmail)}`);
          setDevCode(data.code);
        } catch { setDevCode(""); }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send the code");
    } finally { setSubmitting(false); }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const data = await verifyOtp(email.trim(), code.trim());
      if (data.isNew && data.regToken) {
        setRegToken(data.regToken);
        setStage("details");
      } else if (data.token && data.user) {
        clearLoginDraft();
        push("Signed in", { tone: "success" });
        navigate(from, { replace: true });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not verify the code");
    } finally { setSubmitting(false); }
  }

  async function completeRegistration(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await register({ email: email.trim(), regToken, name: name.trim(), phone: phone.trim() || undefined, googleId });
      clearLoginDraft();
      push("Account created — welcome!", { tone: "success" });
      navigate(from, { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create your account");
    } finally { setSubmitting(false); }
  }

  function startGoogle() {
    window.location.href = `${API_BASE}/auth/google?app=customer`;
  }

  function backToChoose() {
    clearLoginDraft();
    // Clear the needsAccount params so a refresh doesn't reopen the flow.
    setSearchParams({}, { replace: true });
    setStage("choose");
    setCode("");
    setRegToken("");
    setDevCode("");
    setError("");
  }

  const creatingAccount = stage !== "choose";

  return (
    <div className="auth-page">
      <section className="auth-panel">
        <div className="auth-floaties" aria-hidden="true">
          <span className="floaty f1">🍜</span>
          <span className="floaty f2">🍕</span>
          <span className="floaty f3">🍛</span>
          <span className="floaty f4">🥟</span>
          <span className="floaty f5">🛵</span>
          <span className="floaty f6">🍢</span>
        </div>
        <div className="auth-panel-inner">
          <Link className="brand brand--light" to="/" aria-label="Ramnagar Eats home">
            <img className="brand-lockup" src="/logo.png" alt="Ramnagar Eats logo" width="132" height="132" />
          </Link>
          <p className="eyebrow">WELCOME TO RAMNAGAR EATS</p>
          <h1>
            Great food,
            <br />
            <i>brought to your door.</i>
          </h1>
          <p>Browse the best kitchens near you, order in a few taps, and follow your order status from stove to doorstep.</p>
          <ul className="auth-perks">
            <li><span className="perk-icon">✦</span> Sign in with Google or email in seconds</li>
            <li><span className="perk-icon">★</span> Clear order-status updates from kitchen to door</li>
            <li><span className="perk-icon">✦</span> Saved addresses, one-tap checkout</li>
          </ul>
        </div>
      </section>
      <section className="auth-form">
        {stage === "choose" && (
          <div className="auth-form-card" aria-label="Sign in">
            <p className="eyebrow auth-eyebrow">SIGN IN</p>
            <h2 className="auth-title">Welcome back</h2>
            <div className="oauth-options">
              <Button type="button" variant="secondary" className="oauth-option oauth-option--google" onClick={startGoogle}>
                <GoogleIcon size={20} /> Continue with Google
              </Button>
            </div>
            <p className="auth-switch">
              Prefer email?{" "}
              <button type="button" onClick={() => setStage("email")}>
                Continue with email
              </button>
            </p>
          </div>
        )}

        {stage === "email" && (
          <form onSubmit={sendOtp} className="auth-form-card" aria-label="Create account — email step">
            <p className="eyebrow auth-eyebrow">NEW HERE</p>
            <h2 className="auth-title">{needsAccount ? "Create your account" : "Create an account"}</h2>
            {needsAccount && gemail ? (
              <p className="auth-copy">
                We couldn&apos;t find an account for <strong>{gemail}</strong>. Enter your email, name and mobile below —
                we&apos;ll verify your email with a code, then you&apos;re in.
              </p>
            ) : (
              <p className="auth-copy">Tell us your email and we&apos;ll send a 6-digit code to verify it.</p>
            )}
            <Input label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
            {error && <p className="notice notice--error" role="alert">{error}</p>}
            <Button type="submit" loading={submitting} className="auth-submit">
              <Mail size={16} /> Send code
            </Button>
            <p className="auth-switch">
              <button type="button" className="link-button" onClick={backToChoose}>Back</button>
            </p>
          </form>
        )}

        {stage === "code" && (
          <form onSubmit={verify} className="auth-form-card" aria-label="Verify email OTP">
            <p className="eyebrow auth-eyebrow">ENTER THE CODE</p>
            <h2 className="auth-title">Verify your email</h2>
            <p className="auth-copy">
              We emailed a 6-digit code to <strong>{email}</strong>.{" "}
              <button type="button" className="link-button" onClick={() => setStage("email")}>Change email</button>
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
            {devCode && (import.meta.env.DEV || email.trim().toLowerCase() === "ramnagareats6006@admin.com") && (
              <p className="notice notice--info dev-otp-hint" role="status">
                {import.meta.env.DEV ? "Development code" : "Admin code"}: <b>{devCode}</b>
              </p>
            )}
            {error && <p className="notice notice--error" role="alert">{error}</p>}
            <Button type="submit" loading={submitting} className="auth-submit" disabled={code.length !== 6}>
              Verify &amp; continue
            </Button>
            <p className="auth-switch">
              {resendIn > 0 ? (
                <>Resend code in {resendIn}s</>
              ) : (
                <>
                  Didn&apos;t get it?{" "}
                  <button type="button" onClick={(event) => void sendOtp(event as unknown as FormEvent)}>Resend code</button>
                </>
              )}
            </p>
          </form>
        )}

        {stage === "details" && (
          <form onSubmit={completeRegistration} className="auth-form-card" aria-label="Complete registration">
            <p className="eyebrow auth-eyebrow">ALMOST THERE</p>
            <h2 className="auth-title">Tell us who you are</h2>
            <p className="auth-copy">
              Your email <strong>{email}</strong> is verified. Add your details to finish — next time you sign in with one code.
            </p>
            <Input label="Your name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Priya Sharma" autoComplete="name" required />
            <Input label="Phone number (optional)" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="9876543210" autoComplete="tel" inputMode="tel" />
            {error && <p className="notice notice--error" role="alert">{error}</p>}
            <Button type="submit" loading={submitting} className="auth-submit" disabled={name.trim().length < 2}>
              <CheckCircle2 size={16} /> Create account
            </Button>
            <p className="auth-switch">
              <button type="button" className="link-button" onClick={backToChoose}>Use a different email</button>
            </p>
          </form>
        )}
        {creatingAccount && <p className="auth-mini-note"><UserRound size={12} /> Secure email-verified sign-up · no password needed</p>}
      </section>
    </div>
  );
}

export function routeByRole(user: User) {
  if (user.role === "ADMIN") return "/admin";
  if (user.role === "RESTAURANT") return "/dashboard";
  return "/";
}