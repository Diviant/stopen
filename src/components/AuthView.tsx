import { useState, type FormEvent } from "react";
import { Clapperboard, Globe, KeyRound, Mail, UserPlus } from "lucide-react";
import {
  loginWithEmail,
  registerWithEmail,
  resetPassword,
  signInWithGoogle,
} from "../lib/firebase.ts";
import { TRANSLATIONS, type UiLang } from "../lib/i18n.ts";
import { PWAInstallButton } from "./PWAControls.tsx";

type AuthMode = "login" | "register" | "reset";

interface AuthViewProps {
  lang: UiLang;
  onChangeLang: (next: UiLang) => void;
}

function mapFirebaseAuthError(err: unknown, lang: UiLang): string {
  const code =
    err && typeof err === "object" && "code" in err && typeof (err as { code: unknown }).code === "string"
      ? (err as { code: string }).code
      : "";

  const t = TRANSLATIONS[lang].auth;
  switch (code) {
    case "auth/operation-not-allowed":
      return t.emailMethodDisabled;
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return lang === "ru" ? "Неверный e-mail или пароль." : "Invalid email or password.";
    case "auth/email-already-in-use":
      return lang === "ru" ? "Этот e-mail уже зарегистрирован." : "This email is already registered.";
    case "auth/weak-password":
      return t.passwordTooShort;
    case "auth/invalid-email":
      return lang === "ru" ? "Укажите корректный адрес e-mail." : "Please enter a valid email address.";
    case "auth/too-many-requests":
      return lang === "ru" ? "Слишком много попыток. Попробуйте позже." : "Too many attempts. Please try again later.";
    case "auth/popup-closed-by-user":
      return lang === "ru" ? "Окно входа Google было закрыто." : "Google sign-in popup was closed.";
    case "auth/popup-blocked":
      return lang === "ru" ? "Браузер заблокировал всплывающее окно Google." : "Google sign-in popup was blocked by browser.";
    default:
      return err instanceof Error ? err.message : String(err);
  }
}

export function AuthView({ lang, onChangeLang }: AuthViewProps) {
  const t = TRANSLATIONS[lang];
  const a = t.auth;

  const [mode, setMode] = useState<AuthMode>("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err, lang));
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (mode === "reset") {
      if (!email.trim()) return;
      setSubmitting(true);
      try {
        await resetPassword(email);
        setInfoMsg(a.resetSent);
      } catch (err) {
        setErrorMsg(mapFirebaseAuthError(err, lang));
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg(a.passwordTooShort);
      return;
    }

    if (mode === "register" && password !== confirmPassword) {
      setErrorMsg(a.passwordMismatch);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        await loginWithEmail(email, password);
      } else {
        await registerWithEmail(email, password, displayName);
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err, lang));
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#04070A] text-[#E6F8FF] flex flex-col justify-between p-4 sm:p-6 pt-safe pb-safe relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(30,126,160,0.12),_transparent_58%)]"
      />

      {/* Top Language & Install Bar */}
      <div className="relative z-10 max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0B2A3D] border border-[#1E7EA0]/60 flex items-center justify-center text-[#A9E4F7]">
            <Clapperboard className="w-4 h-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-[#E6F8FF]">{t.brand}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton lang={lang} variant="compact" />
          <div className="flex items-center gap-2">
            <Globe className="w-3.5 h-3.5 text-slate-500 hidden sm:block" />
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#080F16] border border-[#0B2A3D]">
              <button
                type="button"
                onClick={() => onChangeLang("ru")}
                className={`px-2.5 min-h-[34px] py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  lang === "ru" ? "bg-[#4DB6D6] text-[#04070A]" : "text-slate-400 hover:text-[#A9E4F7]"
                }`}
              >
                Русский
              </button>
              <button
                type="button"
                onClick={() => onChangeLang("en")}
                className={`px-2.5 min-h-[34px] py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  lang === "en" ? "bg-[#4DB6D6] text-[#04070A]" : "text-slate-400 hover:text-[#A9E4F7]"
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Auth Card */}
      <main className="relative z-10 w-full max-w-md mx-auto my-8">
        <div className="rounded-2xl border border-[#0B2A3D] bg-[#080F16] p-6 sm:p-7 shadow-[0_24px_60px_rgba(4,7,10,0.85)] space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold tracking-tight text-[#E6F8FF]">{t.brand}</h1>
            <p className="text-xs text-slate-400 leading-relaxed">{a.subtitle}</p>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#05090E] border border-[#0B2A3D]">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === "login" ? "bg-[#0B2A3D] text-[#E6F8FF]" : "text-slate-400 hover:text-[#A9E4F7]"
              }`}
            >
              {a.tabLogin}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === "register" ? "bg-[#0B2A3D] text-[#E6F8FF]" : "text-slate-400 hover:text-[#A9E4F7]"
              }`}
            >
              {a.tabRegister}
            </button>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-lg border border-rose-800/80 bg-rose-950/50 text-rose-200 text-xs leading-relaxed">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="px-3.5 py-2.5 rounded-lg border border-[#1E7EA0] bg-[#0B2A3D]/60 text-[#E6F8FF] text-xs leading-relaxed">
              {infoMsg}
            </div>
          )}

          {mode !== "reset" && (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={handleGoogleLogin}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-[#104E6F]/70 bg-[#05090E] hover:bg-[#0B2A3D]/70 text-[#E6F8FF] text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 5.04c1.69 0 3.21.58 4.41 1.72l3.31-3.31C17.71 1.58 15.09.5 12 .5 7.36.5 3.36 3.16 1.41 7.03l3.87 3c.92-2.76 3.5-4.99 6.72-4.99z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.85-.08-1.68-.22-2.47H12v4.68h6.44c-.28 1.49-1.12 2.75-2.39 3.6l3.73 2.89c2.18-2.01 3.71-4.98 3.71-8.7z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.03A6.96 6.96 0 0 1 4.92 12c0-.7.13-1.38.36-2.03l-3.87-3A11.49 11.49 0 0 0 .5 12c0 1.86.44 3.61 1.21 5.17l3.57-3.14z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23.5c3.09 0 5.68-1.02 7.57-2.77l-3.73-2.89c-1.03.69-2.35 1.1-3.84 1.1-3.22 0-5.8-2.23-6.72-4.99l-3.57 3.14C3.36 20.84 7.36 23.5 12 23.5z"
                  />
                </svg>
                <span>{a.googleBtn}</span>
              </button>

              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <div className="h-px bg-[#0B2A3D] flex-1" />
                <span>{a.orDivider}</span>
                <div className="h-px bg-[#0B2A3D] flex-1" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-300">{a.displayNameLabel}</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={a.displayNamePlaceholder}
                  className="w-full px-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-300">{a.emailLabel}</label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={a.emailPlaceholder}
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                />
              </div>
            </div>

            {mode !== "reset" && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-300">{a.passwordLabel}</label>
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>
              </div>
            )}

            {mode === "register" && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-300">{a.confirmPasswordLabel}</label>
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#05090E] border border-[#0B2A3D] text-xs text-[#E6F8FF] focus:outline-none focus:border-[#4DB6D6]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#4DB6D6] hover:bg-[#A9E4F7] text-[#04070A] text-xs font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 shadow-[0_0_16px_rgba(77,182,214,0.16)]"
            >
              {mode === "register" && <UserPlus className="w-3.5 h-3.5" />}
              <span>
                {mode === "login" ? a.loginBtn : mode === "register" ? a.registerBtn : a.resetBtn}
              </span>
            </button>
          </form>

          <div className="flex items-center justify-between text-[11px] pt-1">
            {mode === "login" ? (
              <button
                type="button"
                onClick={() => {
                  setMode("reset");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="text-slate-400 hover:text-[#A9E4F7] transition-colors"
              >
                {a.forgotLink}
              </button>
            ) : mode === "reset" ? (
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="text-slate-400 hover:text-[#A9E4F7] transition-colors"
              >
                {a.backToLogin}
              </button>
            ) : (
              <span />
            )}
          </div>
        </div>
      </main>

      <footer className="relative z-10 text-center text-[11px] text-slate-600">
        {t.brand} · STORY → CHARACTERS → SCENES → AUDIO → MP4
      </footer>
    </div>
  );
}
