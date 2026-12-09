import React, { useState } from 'react';
import { X, Mail, Lock, User as UserIcon, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose }) => {
  const {
    firebaseUser,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendResetPassword,
    resendVerification,
    refreshUserState
  } = useAuth();
  const { notify } = useToast();

  const [showEmailForm, setShowEmailForm] = useState(false);
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const formatFirebaseAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is optional and currently disabled in Firebase Console. Click Continue with Google above for instant access.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
      return 'Invalid email or password. Double-check your credentials or reset your password.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'An account already exists with this email address. Please sign in instead.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Google sign-in popup was closed before completion.';
    }
    return msg;
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      await signInWithGoogle();
      notify('Signed in with Google', 'success');
      onClose();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email.trim(), password);
        notify('Welcome back to Meridian', 'success');
        onClose();
      } else if (mode === 'register') {
        await registerWithEmail(email.trim(), password, displayName.trim());
        setInfoMsg('Account created. A verification email has been sent to your inbox — please verify your email to place orders or apply as a seller.');
      } else {
        await sendResetPassword(email.trim());
        setInfoMsg('Password reset instructions sent if an account exists for that email.');
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-stone-200 rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-xl relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-stone-400 hover:text-stone-800 hover:bg-stone-100 cursor-pointer"
          aria-label="Close sign in dialog"
        >
          <X className="w-5 h-5" />
        </button>

        {firebaseUser && !firebaseUser.emailVerified ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-amber-700 font-semibold text-sm">
              <AlertCircle className="w-5 h-5" />
              Verify Your Email Address
            </div>
            <p className="text-sm text-stone-600 leading-relaxed">
              You are signed in as <span className="font-medium text-stone-900">{firebaseUser.email}</span>, but your email is not yet verified. Marketplace checkout, reviews, and seller applications require verified email ownership.
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={async () => {
                  await resendVerification();
                  notify('Verification link sent', 'success');
                }}
                className="w-full py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 cursor-pointer"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                onClick={async () => {
                  await refreshUserState();
                  notify('Account status refreshed', 'info');
                  onClose();
                }}
                className="w-full py-2.5 rounded-lg border border-stone-200 text-stone-800 text-sm font-medium hover:bg-stone-50 cursor-pointer"
              >
                I Have Verified My Email
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">
                Meridian Marketplace Account
              </p>
              <h2 className="font-serif-display text-2xl font-semibold text-stone-900 mt-1">
                {mode === 'login' && 'Sign in to continue'}
                {mode === 'register' && 'Create your account'}
                {mode === 'reset' && 'Reset your password'}
              </h2>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading}
              className="w-full py-2.5 px-4 border border-stone-300 rounded-lg bg-white hover:bg-stone-50 text-stone-900 text-sm font-medium flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
              </svg>
              Continue with Google
            </button>

            {!showEmailForm ? (
              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={() => setShowEmailForm(true)}
                  className="text-xs text-stone-500 hover:text-stone-900 underline cursor-pointer"
                >
                  Use Email & Password instead (Optional)
                </button>
              </div>
            ) : (
              <>
                <div className="my-5 flex items-center gap-3 text-xs text-stone-400">
                  <div className="h-px bg-stone-200 flex-1" />
                  <span>EMAIL & PASSWORD (OPTIONAL)</span>
                  <div className="h-px bg-stone-200 flex-1" />
                </div>

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  {mode === 'register' && (
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Full Name</label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                        <input
                          type="text"
                          required
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Adaeze Okafor"
                          className="w-full pl-9 pr-3 py-2 border border-stone-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-stone-900"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Email Address</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="w-full pl-9 pr-3 py-2 border border-stone-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-stone-900"
                      />
                    </div>
                  </div>

                  {mode !== 'reset' && (
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Password</label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full pl-9 pr-3 py-2 border border-stone-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-stone-900"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {loading
                      ? 'Please wait...'
                      : mode === 'login'
                      ? 'Sign In'
                      : mode === 'register'
                      ? 'Create Account'
                      : 'Send Reset Link'}
                  </button>
                </form>

                <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs text-stone-600">
                  {mode === 'login' ? (
                    <>
                      <button type="button" onClick={() => setMode('register')} className="hover:text-stone-900 underline cursor-pointer">
                        Create account
                      </button>
                      <button type="button" onClick={() => setMode('reset')} className="hover:text-stone-900 underline cursor-pointer">
                        Forgot password?
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => setMode('login')} className="hover:text-stone-900 underline cursor-pointer">
                      Back to sign in
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
