import React from 'react';
import {
  ShieldAlert,
  Lock,
  ArrowLeft,
  LogOut,
  Key,
  ShoppingBag,
  User,
  Database,
  ArrowRight,
} from 'lucide-react';
import { PageView } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface AccessDeniedPageProps {
  onNavigate: (page: PageView) => void;
  reason?: string | null;
}

export const AccessDeniedPage: React.FC<AccessDeniedPageProps> = ({ onNavigate, reason }) => {
  const { user, isAuthenticated, logout } = useAuth();
  const { showToast } = useToast();

  const handleSignOut = async () => {
    try {
      await logout();
      showToast('Successfully signed out of session.', 'info');
      onNavigate('admin-login');
    } catch (err: any) {
      showToast(err.message || 'Error signing out', 'error');
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 text-slate-700 selection:bg-rose-600 selection:text-white relative">
      {/* Background radial glow */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[700px] h-[450px] bg-gradient-to-tr from-rose-600/10 via-slate-100/40 to-emerald-50/60 blur-3xl pointer-events-none rounded-full" />

      <div className="sm:mx-auto sm:w-full sm:max-w-lg relative z-10">
        {/* Brand & Security Header */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-rose-50 border-2 border-rose-200 text-rose-600 shadow-xl">
            <ShieldAlert className="w-9 h-9" />
          </div>

          <div>
            <div className="flex items-center justify-center gap-2">
              <span className="text-2xl font-black text-slate-900 tracking-tight">
                Shop<span className="text-[#0b5c37]">cart</span>
              </span>
              <span className="text-xs uppercase font-mono font-bold tracking-wider px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                Unauthorized Access
              </span>
            </div>
            <h1 className="text-2xl font-black text-slate-900 mt-1">Unauthorized Access</h1>
            <p className="text-xs text-slate-600 mt-1 max-w-md mx-auto">
              Administrator clearance required. Your credentials do not grant access to the back-office merchant console.
            </p>
          </div>
        </div>

        {/* Security Audit Card */}
        <div className="mt-6 bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
          {/* Security Status Box */}
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-rose-700 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-rose-600" />
                <span>Verification State</span>
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-bold border border-rose-200 uppercase">
                Permission Rejected
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-1 border-t border-rose-200">
              <div>
                <span className="text-[11px] text-slate-600 block">Current Account:</span>
                <span className="font-semibold text-slate-900 truncate block mt-0.5">
                  {user?.email || 'Unauthenticated Guest'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-slate-600 block">Account Role:</span>
                <span className="font-mono font-bold text-rose-600 block mt-0.5">
                  {user?.role ? user.role.toUpperCase() : 'NONE'}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
              {reason
                ? reason
                : user?.role === 'customer'
                  ? 'This account is registered with standard customer access. Only authorized Shopcart administrators can access order fulfillment, pricing, and store management.'
                  : user?.role === 'admin'
                    ? 'Your administrator session could not be verified or has expired. Please sign in again to continue.'
                    : 'No active administrative session was found. Please sign in with authorized administrator credentials.'}
            </p>
          </div>

          {/* Access Security Notice */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-2 text-slate-900 font-semibold">
              <Database className="w-4 h-4 text-[#0b5c37] shrink-0" />
              <span>Strict Account Isolation</span>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Administrative permissions are verified server-side on every request to keep customer accounts and store records protected.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-2">
            {user?.role === 'admin' && isAuthenticated ? (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="w-full py-3 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Key className="w-4 h-4" />
                <span>Verify Session &amp; Open Admin Console</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('admin-login')}
                className="w-full py-3 bg-[#0b5c37] hover:bg-[#08482b] text-white font-bold text-xs rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>Sign In with Administrator Account</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}

            {isAuthenticated && (
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer border border-slate-200"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-600" />
                <span>Sign Out of Current Account</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="py-2.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1.5 border border-slate-200 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#0b5c37]" />
                <span>Store Homepage</span>
              </button>

              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => onNavigate('account')}
                  className="py-2.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1.5 border border-slate-200 cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-[#0b5c37]" />
                  <span>My Account</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="py-2.5 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-slate-900 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1.5 border border-slate-200 cursor-pointer"
                >
                  <User className="w-3.5 h-3.5 text-[#0b5c37]" />
                  <span>Customer Login</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
