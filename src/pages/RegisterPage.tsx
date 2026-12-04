import React, { useState, useEffect } from 'react';
import {
  Lock,
  Mail,
  User as UserIcon,
  Eye,
  EyeOff,
  ArrowRight,
  ShoppingBag,
  CheckCircle2,
  ShieldCheck,
  Inbox,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { PageView } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { GoogleSignInButton } from '../components/common/GoogleSignInButton';
import { peekPendingCheckoutIntent } from '../utils/checkoutRedirect';

interface RegisterPageProps {
  onNavigate: (page: PageView) => void;
}

export const RegisterPage: React.FC<RegisterPageProps> = ({ onNavigate }) => {
  const {
    register,
    signInWithGoogle,
    resendVerificationEmail,
    oauthError,
    clearOauthError,
    isAuthenticated,
  } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [googleInlineError, setGoogleInlineError] = useState<string | null>(null);

  // Email verification awaiting state
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [isResending, setIsResending] = useState(false);
  const [resendDone, setResendDone] = useState(false);

  const pendingCheckout = peekPendingCheckoutIntent();
  const hasPendingCheckout = Boolean(pendingCheckout);

  useEffect(() => {
    if (oauthError) {
      setGoogleInlineError(oauthError);
      clearOauthError();
    }
  }, [oauthError, clearOauthError]);

  useEffect(() => {
    if (isAuthenticated) {
      onNavigate(hasPendingCheckout ? 'checkout' : 'account');
    }
  }, [isAuthenticated, hasPendingCheckout, onNavigate]);

  // Password strength meter
  const getPasswordStrength = () => {
    if (!password) return { score: 0, text: '', color: 'bg-slate-200' };
    let score = 0;
    if (password.length >= 6) score++;
    if (password.length >= 10) score++;
    if (/[A-Z]/.test(password) && /[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;

    if (score <= 1) return { score: 1, text: 'Weak', color: 'bg-rose-500' };
    if (score === 2) return { score: 2, text: 'Medium', color: 'bg-amber-500' };
    return { score: 3, text: 'Strong', color: 'bg-emerald-500' };
  };

  const strength = getPasswordStrength();

  const handleGoogleSignIn = async () => {
    setGoogleInlineError(null);
    setIsGoogleLoading(true);
    try {
      const targetRedirect = hasPendingCheckout ? '/checkout' : '/';
      const res = await signInWithGoogle(targetRedirect);
      if (!res.success) {
        const message = res.message || 'Google sign-in could not be started. Please try again.';
        setGoogleInlineError(message);
        showToast(message, 'error');
        setIsGoogleLoading(false);
      }
    } catch (err: any) {
      const message = err?.message || 'Google sign-in failed. Please try again.';
      setGoogleInlineError(message);
      showToast(message, 'error');
      setIsGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGoogleInlineError(null);

    const cleanName = name.trim();
    const cleanEmail = email.trim();

    if (!cleanName || !cleanEmail || !password.trim()) {
      showToast('Please fill out all registration fields', 'error');
      return;
    }

    if (password.length < 6) {
      showToast('Password must be at least 6 characters long', 'error');
      return;
    }

    if (password !== confirmPassword) {
      showToast('Passwords do not match', 'error');
      return;
    }

    if (!agreeTerms) {
      showToast('Please accept the Terms of Service to continue', 'error');
      return;
    }

    setIsLoading(true);
    try {
      const res = await register(cleanName, cleanEmail, password);
      if (res.success) {
        if (res.needsConfirmation) {
          setRegisteredEmail(cleanEmail);
          setAwaitingVerification(true);
          showToast('Account created! Please verify your email.', 'info');
        } else {
          showToast(
            hasPendingCheckout
              ? `Account created! Returning you to checkout, ${cleanName.split(' ')[0]}.`
              : `Welcome to Shopcart, ${cleanName.split(' ')[0]}!`,
            'success'
          );
          onNavigate(hasPendingCheckout ? 'checkout' : 'account');
        }
      } else {
        showToast(res.message || 'Registration failed. Please try again.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Registration failed. Please try again.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (!registeredEmail) return;
    setIsResending(true);
    try {
      const res = await resendVerificationEmail(registeredEmail);
      if (res.success) {
        setResendDone(true);
        showToast('Confirmation email resent!', 'success');
      } else {
        showToast(res.message || 'Failed to resend confirmation email', 'error');
      }
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="min-h-[75vh] bg-slate-50 flex items-center justify-center px-3 sm:px-4 py-8 sm:py-14 w-full max-w-full overflow-x-hidden">
      <div className="w-full sm:max-w-md bg-white rounded-2xl p-5 sm:p-8 border border-slate-200 shadow-2xl space-y-5">
        {/* Brand header */}
        <div className="text-center space-y-2">
          <div
            onClick={() => onNavigate('home')}
            className="cursor-pointer inline-flex items-center gap-2 group mb-1"
          >
            <div className="w-10 h-10 rounded-xl bg-[#0b5c37] flex items-center justify-center text-white shadow-sm">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <span className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Shop<span className="text-[#0b5c37]">cart</span>
            </span>
          </div>

          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            {awaitingVerification ? 'Verify Your Email' : t.common.createAccount}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed px-1">
            {awaitingVerification
              ? 'One last step to activate your Shopcart account.'
              : hasPendingCheckout
                ? 'Create your Shopcart account or continue with Google to complete your checkout.'
                : 'Save your delivery addresses, wishlist items, and place WhatsApp orders faster.'}
          </p>
        </div>

        {googleInlineError && (
          <div
            role="alert"
            className="p-3.5 bg-rose-50 rounded-xl border border-rose-300 text-xs flex items-start gap-2.5 text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <p className="text-[11px] leading-relaxed">{googleInlineError}</p>
          </div>
        )}

        {/* Awaiting Email Verification Screen */}
        {awaitingVerification ? (
          <div className="space-y-4 text-center">
            <div className="w-16 h-16 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-center text-[#0b5c37] mx-auto">
              <Inbox className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-base font-bold text-slate-900">Confirmation Link Sent!</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                We sent a verification link to{' '}
                <strong className="text-slate-900 bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded break-all">
                  {registeredEmail}
                </strong>
                . Click the link inside to verify your email address.
              </p>
            </div>

            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-left text-xs text-slate-600 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <CheckCircle2 className="w-4 h-4 text-[#0b5c37] shrink-0" />
                <span>Next steps:</span>
              </div>
              <ul className="list-disc list-inside text-[11px] space-y-1 text-slate-600 pl-1">
                <li>Check your inbox and spam/junk folder</li>
                <li>Click <strong className="text-slate-900">&ldquo;Confirm your email&rdquo;</strong> in the message</li>
                <li>Return here to sign in with your credentials</li>
              </ul>
            </div>

            {resendDone ? (
              <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-[#0b5c37] text-xs font-semibold">
                New confirmation email dispatched to your inbox.
              </div>
            ) : (
              <button
                type="button"
                onClick={handleResend}
                disabled={isResending}
                className="w-full min-h-[42px] py-2 bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {isResending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Resending Link...</span>
                  </>
                ) : (
                  <span>Resend Confirmation Email</span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="w-full min-h-[46px] py-3 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Proceed to Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Primary Google Sign-Up / Sign-In CTA */}
            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              isLoading={isGoogleLoading}
              disabled={isLoading}
            />

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink-0 mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                or register with email
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            {/* Main Registration Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    placeholder="e.g. Aarav Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full min-h-[44px] py-2.5 pl-10 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0b5c37]"
                  />
                  <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full min-h-[44px] py-2.5 pl-10 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0b5c37]"
                  />
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="At least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full min-h-[44px] py-2.5 pl-10 pr-11 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0b5c37] font-mono"
                  />
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {password && (
                  <div className="mt-2 flex items-center justify-between">
                    <div className="flex gap-1 w-28">
                      <div className={`h-1.5 flex-1 rounded-full ${strength.score >= 1 ? strength.color : 'bg-slate-200'}`} />
                      <div className={`h-1.5 flex-1 rounded-full ${strength.score >= 2 ? strength.color : 'bg-slate-200'}`} />
                      <div className={`h-1.5 flex-1 rounded-full ${strength.score >= 3 ? strength.color : 'bg-slate-200'}`} />
                    </div>
                    <span className="text-[10px] font-semibold text-slate-600">{strength.text}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Repeat password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full min-h-[44px] py-2.5 pl-10 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0b5c37] font-mono"
                  />
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="flex items-start gap-2.5 pt-1">
                <input
                  type="checkbox"
                  id="terms"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded border-slate-200 bg-slate-50 accent-[#0b5c37] cursor-pointer"
                />
                <label htmlFor="terms" className="text-xs text-slate-600 leading-tight cursor-pointer py-0.5">
                  I agree to the <span className="text-slate-900 font-semibold underline">Terms of Service</span> and{' '}
                  <span className="text-slate-900 font-semibold underline">Privacy Policy</span>.
                </label>
              </div>

              <button
                type="submit"
                disabled={isLoading || isGoogleLoading}
                className="w-full min-h-[46px] py-3 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-900 font-bold text-sm rounded-xl border border-slate-200 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {isLoading ? (
                  <span>{t.common.loading}</span>
                ) : (
                  <>
                    <span>{t.common.createAccount}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        )}

        {/* Login footer link */}
        {!awaitingVerification && (
          <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-600">
            Already have an account?{' '}
            <button
              onClick={() => onNavigate('login')}
              className="text-slate-900 font-bold hover:underline ml-1 cursor-pointer py-1 inline-block"
            >
              {t.common.signIn}
            </button>
          </div>
        )}

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 text-center">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0b5c37] shrink-0" />
          <span>Protected by encrypted Supabase authentication</span>
        </div>
      </div>
    </div>
  );
};
