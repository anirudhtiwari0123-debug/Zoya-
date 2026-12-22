import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserPlus,
} from "lucide-react";
import {
  claimOwnerAccount,
  fetchAuthStatus,
  loginWithEmail,
  registerGuestAccount,
  requestGoogleLoginStart,
  requestMobileOtp,
  type AuthStatusResponse,
  type SafeAuthUser,
} from "../services/authClient";

type AuthMode = "home" | "login" | "register" | "mobile" | "forgot" | "owner_claim";

interface LoginScreenProps {
  onAuthenticated: (user: SafeAuthUser, token: string) => void;
}

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const [mode, setMode] = useState<AuthMode>("home");
  const [status, setStatus] = useState<AuthStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Shared form fields
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let active = true;
    fetchAuthStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {
        if (active) {
          setStatus({
            ownerConfigured: true,
            canClaimOwner: false,
            googleConfigured: false,
            phoneOtpConfigured: false,
            sessionTtlHours: 24,
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const resetFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const switchMode = (next: AuthMode) => {
    resetFeedback();
    setPassword("");
    setConfirmPassword("");
    setMode(next);
  };

  const handleGoogleClick = async () => {
    resetFeedback();
    setLoading(true);
    try {
      await requestGoogleLoginStart();
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : "Google Sign-In अभी सर्वर पर सेट नहीं है। कृपया Email और ZOYA Password से Login करें।",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleMobileSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetFeedback();
    const digits = phone.replace(/\D/g, "");
    if (digits.length !== 10) {
      setError("कृपया 10 अंकों का सही भारतीय मोबाइल नंबर दर्ज करें।");
      return;
    }
    setLoading(true);
    try {
      await requestMobileOtp(`+91${digits}`);
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : "Mobile SMS OTP सेवा अभी सेट नहीं है। असली OTP भेजने के लिए SMS प्रदाता कॉन्फ़िगरेशन आवश्यक है।",
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetFeedback();
    if (!email.trim() || !password) {
      setError("कृपया Email और Password दोनों दर्ज करें।");
      return;
    }
    setLoading(true);
    try {
      const res = await loginWithEmail(email.trim(), password);
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login विफल रहा।");
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetFeedback();
    if (displayName.trim().length < 2) {
      setError("कृपया अपना नाम लिखें (कम से कम 2 अक्षर)।");
      return;
    }
    if (!email.trim().includes("@")) {
      setError("कृपया सही Email पता दर्ज करें।");
      return;
    }
    if (password.length < 8) {
      setError("पासवर्ड कम से कम 8 अक्षरों का होना चाहिए।");
      return;
    }
    if (password !== confirmPassword) {
      setError("दोनों पासवर्ड एक जैसे नहीं हैं। कृपया दोबारा जांचें।");
      return;
    }
    setLoading(true);
    try {
      const res = await registerGuestAccount({
        displayName: displayName.trim(),
        email: email.trim(),
        password,
      });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "नया अकाउंट बनाने में दिक्कत आई।");
    } finally {
      setLoading(false);
    }
  };

  const handleOwnerClaimSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetFeedback();
    if (!email.trim().includes("@")) {
      setError("कृपया अपना Owner Email पता दर्ज करें।");
      return;
    }
    if (password.length < 8) {
      setError("Owner पासवर्ड कम से कम 8 अक्षरों का मजबूत पासवर्ड रखें।");
      return;
    }
    if (password !== confirmPassword) {
      setError("दोनों पासवर्ड एक जैसे नहीं हैं।");
      return;
    }
    setLoading(true);
    try {
      const res = await claimOwnerAccount({
        displayName: displayName.trim() || "Chhotu Tiwari",
        email: email.trim(),
        password,
      });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Owner अकाउंट सेट नहीं हो सका।");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-[#060913] text-slate-100 flex items-center justify-center p-4 sm:p-6">
      {/* Subtle futuristic ambient glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-24 h-80 w-80 rounded-full bg-cyan-500/15 blur-[100px]" />
        <div className="absolute top-1/3 -right-24 h-96 w-96 rounded-full bg-violet-600/15 blur-[120px]" />
        <div className="absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-fuchsia-500/10 blur-[110px]" />
      </div>

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-white/10 bg-[#0d1222]/85 p-5 sm:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="relative mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 via-indigo-500 to-fuchsia-500 p-[2px] shadow-[0_0_32px_rgba(56,189,248,0.35)]">
            <div className="flex h-full w-full items-center justify-center rounded-[14px] bg-[#0b1020]">
              <Sparkles className="h-7 w-7 text-cyan-300" />
            </div>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight bg-gradient-to-r from-cyan-200 via-white to-violet-200 bg-clip-text text-transparent">
            ZOYA AI
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-300">
            राधे राधे · सुरक्षित निजी AI अकाउंट में लॉगिन करें
          </p>
          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            हर यूज़र की मेमोरी और डेटा पूरी तरह अलग सुरक्षित
          </div>
        </div>

        {/* One-time Owner claim alert when Owner isn't configured yet */}
        {status?.canClaimOwner && mode !== "owner_claim" && (
          <button
            type="button"
            onClick={() => switchMode("owner_claim")}
            className="mb-4 w-full flex items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-left text-xs sm:text-sm text-amber-100 hover:bg-amber-500/20 transition"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Crown className="h-4 w-4 text-amber-300 shrink-0" />
              <span className="truncate font-medium">पहली बार सेटअप: Owner अकाउंट सुरक्षित करें</span>
            </span>
            <span className="text-[11px] text-amber-300 shrink-0">सेट करें →</span>
          </button>
        )}

        {/* Feedback banners */}
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs sm:text-sm text-rose-100"
          >
            <AlertCircle className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-sky-400/35 bg-sky-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-sky-100 leading-relaxed">
            <AlertCircle className="h-4 w-4 text-sky-300 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* ---------- HOME: Requested 5 Buttons ---------- */}
        {mode === "home" && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleClick}
              disabled={loading}
              className="w-full min-h-[48px] flex items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-white text-slate-900 font-semibold text-sm hover:bg-slate-100 transition disabled:opacity-60 px-4"
            >
              <Mail className="h-4 w-4 text-rose-500 shrink-0" />
              <span>Continue with Google</span>
            </button>

            <button
              type="button"
              onClick={() => switchMode("mobile")}
              disabled={loading}
              className="w-full min-h-[48px] flex items-center justify-center gap-2.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 text-cyan-100 font-semibold text-sm hover:bg-cyan-500/20 transition disabled:opacity-60 px-4"
            >
              <Smartphone className="h-4 w-4 text-cyan-300 shrink-0" />
              <span>Continue with Mobile Number (+91)</span>
            </button>

            <div className="flex items-center gap-3 py-1">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[11px] text-slate-400">या ZOYA Password से</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <button
              type="button"
              onClick={() => switchMode("register")}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-fuchsia-500 text-white font-semibold text-sm shadow-lg shadow-indigo-500/25 hover:brightness-110 transition px-4"
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              <span>Create Account</span>
            </button>

            <button
              type="button"
              onClick={() => switchMode("login")}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 text-slate-100 font-medium text-sm hover:bg-white/10 transition px-4"
            >
              <LogIn className="h-4 w-4 text-slate-300 shrink-0" />
              <span>Login</span>
            </button>

            <button
              type="button"
              onClick={() => switchMode("forgot")}
              className="w-full py-2 text-xs text-slate-400 hover:text-cyan-300 transition flex items-center justify-center gap-1.5"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Forgot Password</span>
            </button>
          </div>
        )}

        {/* ---------- LOGIN FORM ---------- */}
        {mode === "login" && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="text-center mb-2">
              <h2 className="text-base font-semibold text-white">अकाउंट में Login करें</h2>
              <p className="text-xs text-slate-400 mt-0.5">अपना Email और ZOYA Password दर्ज करें</p>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1.5 block">Email पता</span>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1.5 block">ZOYA Password</span>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="कम से कम 8 अक्षर"
                  className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 pl-10 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="पासवर्ड दिखाएँ या छुपाएँ"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-500 text-white font-semibold text-sm hover:brightness-110 transition disabled:opacity-60"
            >
              {loading ? "जाँचा जा रहा है..." : "Login करें"}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button type="button" onClick={() => switchMode("home")} className="text-slate-400 hover:text-white">
                ← वापस जाएँ
              </button>
              <button type="button" onClick={() => switchMode("forgot")} className="text-cyan-300 hover:underline">
                Forgot Password?
              </button>
            </div>
          </form>
        )}

        {/* ---------- CREATE ACCOUNT (ALWAYS GUEST ROLE) ---------- */}
        {mode === "register" && (
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
            <div className="text-center mb-1">
              <h2 className="text-base font-semibold text-white">नया निजी अकाउंट बनाएँ</h2>
              <p className="text-xs text-slate-400 mt-0.5">आपको अपनी बिल्कुल अलग खाली मेमोरी मिलेगी</p>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1 block">आपका पूरा नाम</span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="जैसे: राहुल शर्मा"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1 block">Email पता</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1 block">नया ZOYA Password बनाएँ</span>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="कम से कम 8 अक्षर"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1 block">Password दोबारा लिखें</span>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm Password"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              सुरक्षा नियम: यहाँ Gmail का पासवर्ड कभी न डालें — अपना अलग ZOYA Password बनाएँ।
            </p>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-fuchsia-500 text-white font-semibold text-sm hover:brightness-110 transition disabled:opacity-60"
            >
              {loading ? "अकाउंट बन रहा है..." : "अकाउंट बनाएँ"}
            </button>

            <div className="flex items-center justify-between text-xs pt-1">
              <button type="button" onClick={() => switchMode("home")} className="text-slate-400 hover:text-white">
                ← वापस जाएँ
              </button>
              <button type="button" onClick={() => switchMode("login")} className="text-cyan-300 hover:underline">
                पहले से अकाउंट है? Login
              </button>
            </div>
          </form>
        )}

        {/* ---------- MOBILE OTP (+91) — HONEST PROVIDER CHECK ---------- */}
        {mode === "mobile" && (
          <form onSubmit={handleMobileSubmit} className="space-y-4">
            <div className="text-center mb-1">
              <h2 className="text-base font-semibold text-white">Mobile Number Login (+91)</h2>
              <p className="text-xs text-slate-400 mt-0.5">असली SMS OTP सत्यापन (कोई नकली OTP नहीं)</p>
            </div>

            {!status?.phoneOtpConfigured && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100 leading-relaxed">
                अभी सर्वर पर SMS OTP प्रदाता सेट नहीं है। असली OTP भेजने के लिए{" "}
                <span className="font-mono text-amber-200">TWILIO_ACCOUNT_SID</span> और{" "}
                <span className="font-mono text-amber-200">TWILIO_AUTH_TOKEN</span> Secrets में जोड़ें।
                तब तक आप Email और Password से Login कर सकते हैं।
              </div>
            )}

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1.5 block">मोबाइल नंबर</span>
              <div className="flex items-center gap-2">
                <span className="min-h-[44px] flex items-center rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-medium text-cyan-200">
                  +91
                </span>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  placeholder="98XXXXXXXX"
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] rounded-xl border border-cyan-400/40 bg-cyan-500/20 text-cyan-100 font-semibold text-sm hover:bg-cyan-500/30 transition disabled:opacity-60"
            >
              {loading ? "जाँचा जा रहा है..." : "OTP भेजें"}
            </button>

            <button
              type="button"
              onClick={() => switchMode("home")}
              className="w-full text-center text-xs text-slate-400 hover:text-white pt-1"
            >
              ← वापस जाएँ
            </button>
          </form>
        )}

        {/* ---------- FORGOT PASSWORD — HONEST INFO ---------- */}
        {mode === "forgot" && (
          <div className="space-y-4">
            <div className="text-center">
              <h2 className="text-base font-semibold text-white">पासवर्ड रीसेट (Forgot Password)</h2>
              <p className="text-xs text-slate-400 mt-1">सुरक्षित सत्यापन जानकारी</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5 text-xs sm:text-sm text-slate-300 leading-relaxed space-y-2">
              <p>
                असली पासवर्ड रीसेट लिंक या OTP भेजने के लिए ईमेल/SMS सेवा कॉन्फ़िगर होना आवश्यक है। ZOYA AI कोई नकली रीसेट या बिना सत्यापन पासवर्ड बदलाव नहीं करता।
              </p>
              <p className="text-slate-400 text-xs">
                • यदि आप लॉगिन हैं, तो प्रोफ़ाइल पैनल से सुरक्षित रूप से अपना ZOYA Password बदल सकते हैं।<br />
                • Owner अकाउंट का पासवर्ड सर्वर Secrets (<span className="font-mono">OWNER_PASSWORD</span>) से कभी भी अपडेट किया जा सकता है।
              </p>
            </div>
            <button
              type="button"
              onClick={() => switchMode("login")}
              className="w-full min-h-[44px] rounded-xl bg-white/10 text-white text-sm font-medium hover:bg-white/15 transition"
            >
              Login स्क्रीन पर लौटें
            </button>
          </div>
        )}

        {/* ---------- ONE-TIME FIRST-RUN OWNER CLAIM ---------- */}
        {mode === "owner_claim" && (
          <form onSubmit={handleOwnerClaimSubmit} className="space-y-3.5">
            <div className="text-center mb-1">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-[11px] text-amber-200 mb-2">
                <Crown className="h-3.5 w-3.5" />
                One-Time Owner Setup
              </div>
              <h2 className="text-base font-semibold text-white">Owner अकाउंट सुरक्षित करें</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                एक बार सेट होने के बाद यह विकल्प हमेशा के लिए लॉक हो जाएगा।
              </p>
              <div className="mt-2.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100/90 text-left leading-relaxed">
                {status?.ownerEmailLocked
                  ? "सुरक्षा लॉक सक्रिय: केवल निर्धारित OWNER_EMAIL ही Owner अकाउंट सेट कर सकता है।"
                  : "पब्लिक URL साझा करने से पहले Secrets में OWNER_EMAIL, OWNER_PASSWORD (और वैकल्पिक OWNER_UID) सेट करके इसे पक्का लॉक करना सबसे सुरक्षित है।"}
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1 block">Owner नाम</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Chhotu Tiwari"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1 block">Owner Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your-email@gmail.com"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1 block">नया Owner ZOYA Password</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="कम से कम 8 मजबूत अक्षर"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-300 mb-1 block">Password दोबारा लिखें</span>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm Owner Password"
                className="w-full min-h-[44px] rounded-xl border border-white/15 bg-white/5 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-bold text-sm hover:brightness-110 transition disabled:opacity-60"
            >
              {loading ? "सुरक्षित किया जा रहा है..." : "Owner अकाउंट लॉक करें"}
            </button>

            <button
              type="button"
              onClick={() => switchMode("home")}
              className="w-full text-center text-xs text-slate-400 hover:text-white pt-1"
            >
              ← वापस जाएँ
            </button>
          </form>
        )}

        {/* Security footer */}
        <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-center gap-2 text-[11px] text-slate-400 text-center">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span>आपका Gmail पासवर्ड कभी नहीं माँगा या देखा जाता।</span>
        </div>
      </div>
    </div>
  );
}
