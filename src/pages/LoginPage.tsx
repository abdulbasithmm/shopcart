import React, { useState, useEffect } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  ShoppingBag,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { PageView } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { GoogleSignInButton } from '../components/common/GoogleSignInButton';
import { peekPendingCheckoutIntent } from '../utils/checkoutRedirect';

interface LoginPageProps {
  onNavigate: (page: PageView) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onNavigate }) => {
  const {
    login,
    signInWithGoogle,
    forgotPassword,
    resendVerificationEmail,
    oauthError,
    clearOauthError,
    isAuthenticated,
  } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [googleInlineError, setGoogleInlineError] = useState<string | null>(null);

  // Unconfirmed email warning state
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);

  // Forgot password quick state
  const [isForgotPasswordMode, setIsForgotPasswordMode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);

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

  const handleGoogleSignIn = async () => {
    setGoogleInlineError(null);
    setUnconfirmedEmail(null);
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
      // On success, browser navigates to Google OAuth consent screen
    } catch (err: any) {
      const message = err?.message || 'Google sign-in failed. Please try again.';
      setGoogleInlineError(message);
      showToast(message, 'error');
      setIsGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnconfirmedEmail(null);
    setGoogleInlineError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !password.trim()) {
      showToast('Please enter your email and password', 'error');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login(cleanEmail, password);
      if (res.success) {
        showToast(
          hasPendingCheckout
            ? 'Signed in! Returning you to WhatsApp checkout.'
            : 'Welcome back to Shopcart!',
          'success'
        );
        onNavigate(hasPendingCheckout ? 'checkout' : 'account');
      } else if (res.needsEmailVerification) {
        setUnconfirmedEmail(cleanEmail);
        showToast('Your email is not confirmed yet. Please check your inbox.', 'warning');
      } else {
        showToast(res.message || 'Login failed. Please check your credentials.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Login failed. Please check your credentials.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unconfirmedEmail) return;
    setIsResending(true);
    try {
      const res = await resendVerificationEmail(unconfirmedEmail);
      if (res.success) {
        setResendSuccess(true);
        showToast('Verification email resent! Check your inbox.', 'success');
      } else {
        showToast(res.message || 'Failed to resend verification', 'error');
      }
    } finally {
      setIsResending(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanResetEmail = resetEmail.trim();
    if (!cleanResetEmail) {
      showToast('Please enter your registered email address', 'error');
      return;
    }

    setIsSendingReset(true);
    try {
      const res = await forgotPassword(cleanResetEmail);
      if (res.success) {
        setResetEmailSent(true);
        showToast('Password recovery instructions sent!', 'success');
      } else {
        showToast(res.message || 'Failed to send recovery email', 'error');
      }
    } finally {
      setIsSendingReset(false);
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
            {isForgotPasswordMode ? 'Reset Your Password' : t.common.signIn}
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed px-1">
            {isForgotPasswordMode
              ? 'Enter your registered email address and we will send a password recovery link.'
              : hasPendingCheckout
                ? 'Sign in with Google or your email to auto-fill your details and continue to checkout.'
                : 'Access your saved delivery addresses, wishlist, and faster WhatsApp checkout.'}
          </p>
        </div>

        {/* Pending Checkout Context Banner */}
        {hasPendingCheckout && !isForgotPasswordMode && (
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-xs flex items-start gap-2.5 text-slate-600">
            <ShoppingBag className="w-4 h-4 text-[#0b5c37] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-slate-900">Sign in to complete your order</p>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                {pendingCheckout?.buyNowItem
                  ? `You will return straight to checkout for "${pendingCheckout.buyNowItem.product.name}".`
                  : 'You will return straight to your checkout page with your details auto-filled.'}
              </p>
            </div>
          </div>
        )}

        {/* Google OAuth Error / Cancellation Alert */}
        {googleInlineError && (
          <div
            role="alert"
            className="p-3.5 bg-rose-50 rounded-xl border border-rose-300 text-xs flex items-start gap-2.5 text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold text-slate-900">Google Sign-In Notice</p>
              <p className="text-[11px] text-rose-700 leading-relaxed">{googleInlineError}</p>
            </div>
          </div>
        )}

        {/* Unconfirmed Email Alert */}
        {unconfirmedEmail && (
          <div className="p-4 bg-amber-50 rounded-xl border border-amber-300 text-xs space-y-2.5">
            <div className="flex items-start gap-2.5 text-amber-900">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-slate-900">Email Verification Required</p>
                <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                  We sent a confirmation link to{' '}
                  <span className="font-semibold text-slate-900 break-all">{unconfirmedEmail}</span>.
                  Please verify your address before signing in.
                </p>
              </div>
            </div>
            {resendSuccess ? (
              <div className="flex items-center gap-1.5 text-[#0b5c37] font-semibold text-[11px] bg-emerald-50 border border-emerald-200 p-2 rounded-lg">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Verification email resent! Please check your inbox or spam folder.</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={isResending}
                className="w-full min-h-[40px] py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 text-xs cursor-pointer"
              >
                {isResending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Resending Link...</span>
                  </>
                ) : (
                  <span>Resend Verification Email</span>
                )}
              </button>
            )}
          </div>
        )}

        {/* Forgot Password Flow */}
        {isForgotPasswordMode ? (
          <div className="space-y-4">
            {resetEmailSent ? (
              <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 text-center space-y-3">
                <div className="w-10 h-10 bg-emerald-50 border border-emerald-300 rounded-full flex items-center justify-center text-[#0b5c37] mx-auto">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Recovery Link Sent</h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Check your inbox at <strong className="text-slate-900 break-all">{resetEmail}</strong> for a link to reset your password.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotPasswordMode(false);
                    setResetEmailSent(false);
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Back to Sign In
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Registered Email Address
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      required
                      inputMode="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      placeholder="you@example.com"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      className="w-full min-h-[44px] py-2.5 pl-10 pr-3 text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0b5c37]"
                    />
                    <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsForgotPasswordMode(false)}
                    className="flex-1 min-h-[44px] py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-900 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSendingReset}
                    className="flex-1 min-h-[44px] py-2.5 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {isSendingReset ? (
                      <span>Sending Link...</span>
                    ) : (
                      <>
                        <span>Send Reset Link</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Primary Google Sign-In CTA */}
            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              isLoading={isGoogleLoading}
              disabled={isLoading}
            />

            {/* Divider */}
            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink-0 mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                or sign in with email
              </span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            {/* Email & Password Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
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
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-600">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email);
                      setIsForgotPasswordMode(true);
                    }}
                    className="text-xs text-slate-600 hover:text-slate-900 hover:underline font-medium cursor-pointer py-0.5"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="••••••••"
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
              </div>

              <div className="flex items-center pt-0.5">
                <label className="flex items-center gap-2.5 text-xs text-slate-600 cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-200 bg-slate-50 accent-[#0b5c37] cursor-pointer"
                  />
                  <span>Remember this session</span>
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
                    <span>{t.common.signIn}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        )}

        {/* Register footer link */}
        <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-600">
          {t.nav.newCustomer}{' '}
          <button
            onClick={() => onNavigate('register')}
            className="text-slate-900 font-bold hover:underline ml-1 cursor-pointer py-1 inline-block"
          >
            {t.common.createAccount}
          </button>
        </div>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 text-center">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0b5c37] shrink-0" />
          <span>Protected by encrypted Supabase authentication</span>
        </div>
      </div>
    </div>
  );
};
