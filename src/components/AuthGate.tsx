import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Mail,
  Lock,
  User,
  Building2,
  KeyRound,
  ArrowRight,
  MessageSquareHeart,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type {
  AuthBootstrapStatus,
  EmailDeliveryMode,
  Organization,
  UserProfile,
  UserRole,
} from '../types/rag';

type AuthMode = 'login' | 'signup' | 'verify' | 'admin_setup';

interface AuthGateProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
  onContinueAsGuest: () => void;
}

const REQUESTABLE_ROLES: { value: UserRole; desc: string }[] = [
  { value: 'Clinician', desc: 'Clinical SOPs & Pharmacy protocols' },
  { value: 'HR', desc: 'Confidential HR & Governance policies' },
  { value: 'Intern', desc: 'General clinical orientation SOPs' },
  { value: 'Admin', desc: 'Full workspace & role approval controls' },
];

export const AuthGate: React.FC<AuthGateProps> = ({
  onAuthenticated,
  onContinueAsGuest,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [bootstrap, setBootstrap] = useState<AuthBootstrapStatus | null>(null);
  const [organizations, setOrganizations] = useState<Organization[]>([
    {
      id: 'org_mercy',
      name: 'Mercy General Health',
      sector: 'Hospital Network',
      description: '',
    },
    {
      id: 'org_vertex',
      name: 'Vertex BioLabs',
      sector: 'Clinical Research',
      description: '',
    },
  ]);

  // Shared form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgId, setOrgId] = useState('org_mercy');
  const [requestedRole, setRequestedRole] = useState<UserRole>('Clinician');

  // Verification code state
  const [verifyEmail, setVerifyEmail] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<EmailDeliveryMode>('preview');
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [deliveryNote, setDeliveryNote] = useState<string | null>(null);

  // Feedback state
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.bootstrap) setBootstrap(data.bootstrap);
        if (Array.isArray(data.organizations) && data.organizations.length > 0) {
          setOrganizations(data.organizations);
        }
      })
      .catch(() => {
        // ignore transient startup errors
      });
    return () => {
      active = false;
    };
  }, []);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await resp.json();

      if (!resp.ok) {
        throw new Error(data.error || 'Sign in failed.');
      }

      if (data.status === 'authenticated' && data.token && data.user) {
        onAuthenticated(data.token, data.user);
        return;
      }

      if (data.status === 'user_not_found') {
        setMode('signup');
        setNotice(
          `No account found for ${data.email}. Create your account below and we will send a 6-digit verification code to your email.`
        );
        return;
      }

      if (data.status === 'verification_required') {
        const nextMode: EmailDeliveryMode =
          data.deliveryMode === 'brevo' || data.deliveryMode === 'resend'
            ? data.deliveryMode
            : 'preview';
        setVerifyEmail(data.email || email);
        setDeliveryMode(nextMode);
        setPreviewCode(data.previewCode ?? null);
        setDeliveryNote(data.deliveryNote ?? null);
        setVerifyCode('');
        setMode('verify');
        setNotice(
          'Your account email is not verified yet. Enter the 6-digit verification code sent to your address.'
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const resp = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          password,
          orgId,
          requestedRole,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not create account.');
      }

      const nextMode: EmailDeliveryMode =
        data.deliveryMode === 'brevo' || data.deliveryMode === 'resend'
          ? data.deliveryMode
          : 'preview';
      setVerifyEmail(data.email || email);
      setDeliveryMode(nextMode);
      setPreviewCode(data.previewCode ?? null);
      setDeliveryNote(data.deliveryNote ?? null);
      setVerifyCode('');
      setMode('verify');
      setNotice(
        nextMode === 'brevo' || nextMode === 'resend'
          ? `We sent a 6-digit verification code to ${data.email}. Enter it below to verify your email and continue.`
          : `Verification code generated for ${data.email}. Enter the 6-digit code below to complete verification.`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign up failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const resp = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: verifyEmail,
          code: verifyCode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Verification code invalid.');
      }

      if (data.token && data.user) {
        onAuthenticated(data.token, data.user);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Code verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendCode = async () => {
    if (!verifyEmail || resending) return;
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      const resp = await fetch('/api/auth/resend-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: verifyEmail }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not resend code.');
      }
      const nextMode: EmailDeliveryMode =
        data.deliveryMode === 'brevo' || data.deliveryMode === 'resend'
          ? data.deliveryMode
          : 'preview';
      setDeliveryMode(nextMode);
      setPreviewCode(data.previewCode ?? null);
      setDeliveryNote(data.deliveryNote ?? null);
      setNotice('A fresh 6-digit verification code has been issued.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to resend code.');
    } finally {
      setResending(false);
    }
  };

  const handleBootstrapAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const resp = await fetch('/api/auth/bootstrap-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          password,
          orgId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Admin initialization failed.');
      }
      if (data.token && data.user) {
        onAuthenticated(data.token, data.user);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const showFirstRunAdminBanner = bootstrap && !bootstrap.adminConfigured;

  return (
    <div className="min-h-screen w-full bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="h-14 px-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            DocuGuard
          </span>
          <span className="text-slate-300 hidden sm:inline">·</span>
          <span className="text-xs text-slate-500 hidden sm:inline">
            Multi-Tenant RBAC Knowledge Workspace
          </span>
        </div>

        <button
          type="button"
          onClick={onContinueAsGuest}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <MessageSquareHeart className="w-3.5 h-3.5 text-blue-700" />
          <span>Chat as Guest</span>
        </button>
      </header>

      {/* Main Centered Split Gateway */}
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Access Model & Guest Option */}
          <div className="lg:col-span-5 space-y-6 pt-2">
            <div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-slate-900 leading-tight">
                Verified access to clinical & enterprise protocols
              </h1>
              <p className="text-sm text-slate-600 mt-3 leading-relaxed">
                Sign in with your organization account or create a new profile. Every new staff member verifies their email address first and receives document-level RBAC access once an Administrator approves their role.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="text-xs font-semibold text-slate-900">
                How role verification works
              </div>
              <ol className="space-y-3 text-xs text-slate-600">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-[11px] font-semibold text-blue-700 mt-0.5">
                    01
                  </span>
                  <span>
                    <strong className="text-slate-900 font-medium">Sign up & select your role</strong> — choose your organization and requested staff role (Clinician, HR, Intern, or Admin).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-[11px] font-semibold text-blue-700 mt-0.5">
                    02
                  </span>
                  <span>
                    <strong className="text-slate-900 font-medium">Verify your email code</strong> — enter the 6-digit verification code sent to your inbox to enter your home workspace.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono text-[11px] font-semibold text-blue-700 mt-0.5">
                    03
                  </span>
                  <span>
                    <strong className="text-slate-900 font-medium">Admin confirms your role</strong> — organization SOP access stays locked until an Admin approves your role. Everyday & health Q&A works immediately.
                  </span>
                </li>
              </ol>
            </div>

            {/* Guest Health & Everyday Chat Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <MessageSquareHeart className="w-4 h-4 text-blue-700 shrink-0" />
                <span>Have a normal question or health symptom?</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                You can chat immediately as a Guest without creating an account—for example, asking about fever, bloating, nausea, or general medical questions. Guest chat never accesses internal organization documents.
              </p>
              <button
                type="button"
                onClick={onContinueAsGuest}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:border-slate-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Continue as Guest (General & Health Chat)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right Column: Auth Card */}
          <div className="lg:col-span-7">
            {/* First-Run Admin Setup Prompt (only when no admin exists yet) */}
            {showFirstRunAdminBanner && mode !== 'admin_setup' && (
              <div className="mb-4 p-4 bg-white border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <ShieldAlert className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                  <div className="text-xs">
                    <div className="font-semibold text-slate-900">
                      First-run Administrator setup required
                    </div>
                    <p className="text-slate-600 mt-0.5">
                      No Administrator has been initialized yet. Set up the first Admin account to review and approve staff roles.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('admin_setup')}
                  className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Initialize Admin
                </button>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              {/* Mode Switcher Tabs (Sign In / Sign Up) */}
              {mode !== 'verify' && (
                <div className="px-6 pt-5 pb-4 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        mode === 'login'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        mode === 'signup'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Create Account
                    </button>
                    {showFirstRunAdminBanner && (
                      <button
                        type="button"
                        onClick={() => switchMode('admin_setup')}
                        className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          mode === 'admin_setup'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Admin Setup
                      </button>
                    )}
                  </div>

                  <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
                    RBAC · Verified Email
                  </span>
                </div>
              )}

              <div className="p-6 space-y-5">
                {error && (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                {notice && (
                  <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 flex items-start gap-2.5 text-xs text-blue-900">
                    <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                    <span>{notice}</span>
                  </div>
                )}

                {/* LOGIN FORM */}
                {mode === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Sign in to DocuGuard
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Enter your email and password. New users will be directed to sign up automatically.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="login-email"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="login-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@hospital.org"
                          className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="login-password"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="login-password"
                          type="password"
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-4 h-4" />
                      )}
                      <span>{submitting ? 'Checking credentials...' : 'Verify & Sign In'}</span>
                    </button>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                      <span>New to DocuGuard?</span>
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="font-medium text-blue-700 hover:text-blue-900 cursor-pointer"
                      >
                        Create an account
                      </button>
                    </div>
                  </form>
                )}

                {/* SIGN UP FORM */}
                {mode === 'signup' && (
                  <form onSubmit={handleSignup} className="space-y-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Create your staff account
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        We will send a 6-digit verification code to confirm your email address.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="signup-name"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Full Name
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="signup-name"
                            type="text"
                            required
                            autoComplete="name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Dr. Sarah Chen"
                            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="signup-email"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Email Address
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="signup-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="sarah.chen@hospital.org"
                            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="signup-password"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Password (min 8 characters)
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            id="signup-password"
                            type="password"
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Create a strong password"
                            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="signup-org"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Organization
                        </label>
                        <div className="relative">
                          <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <select
                            id="signup-org"
                            value={orgId}
                            onChange={(e) => setOrgId(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            {organizations.map((org) => (
                              <option key={org.id} value={org.id}>
                                {org.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Role Selection (Requires Admin Approval) */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-medium text-slate-700">
                          Select Requested Role
                        </label>
                        <span className="text-[11px] text-amber-700 font-medium">
                          Requires Admin confirmation
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {REQUESTABLE_ROLES.map((r) => {
                          const selected = requestedRole === r.value;
                          return (
                            <button
                              key={r.value}
                              type="button"
                              onClick={() => setRequestedRole(r.value)}
                              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
                              }`}
                            >
                              <div className="text-xs font-semibold">{r.value}</div>
                              <div
                                className={`text-[11px] mt-0.5 ${
                                  selected ? 'text-slate-300' : 'text-slate-500'
                                }`}
                              >
                                {r.desc}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1.5">
                        Your selected role stays pending until an Administrator reviews and approves it. You can still view your profile and use General & Health Chat while awaiting approval.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Mail className="w-4 h-4" />
                      )}
                      <span>
                        {submitting
                          ? 'Sending verification code...'
                          : 'Sign Up & Send Verification Code'}
                      </span>
                    </button>
                  </form>
                )}

                {/* 6-DIGIT EMAIL VERIFICATION CODE STEP */}
                {mode === 'verify' && (
                  <form onSubmit={handleVerifyCode} className="space-y-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Verify your email address
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Enter the 6-digit verification code sent to{' '}
                        <strong className="text-slate-900 font-medium">{verifyEmail}</strong>.
                        Once verified, you will be redirected straight to your Home workspace.
                      </p>
                    </div>

                    {deliveryMode === 'preview' && previewCode && (
                      <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                        <div className="text-[11px] font-medium text-slate-600">
                          {deliveryNote ||
                            'Preview Email Delivery (verify a custom domain in Resend for arbitrary recipients)'}
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs text-slate-700">
                            Verification code for <span className="font-mono">{verifyEmail}</span>:
                          </span>
                          <span className="font-mono text-lg font-bold tracking-widest text-blue-700 tabular-nums select-all">
                            {previewCode}
                          </span>
                        </div>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="verify-code"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        6-Digit Verification Code
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="verify-code"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]{6}"
                          maxLength={6}
                          required
                          value={verifyCode}
                          onChange={(e) =>
                            setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="Enter 6-digit code"
                          className="w-full pl-9 pr-3.5 py-2.5 text-base font-mono tracking-widest tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || verifyCode.length !== 6}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>
                        {submitting ? 'Verifying code...' : 'Verify Code & Go to Home'}
                      </span>
                    </button>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={handleResendCode}
                        disabled={resending}
                        className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                        <span>{resending ? 'Resending...' : 'Resend code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        Back to Sign In
                      </button>
                    </div>
                  </form>
                )}

                {/* FIRST-RUN ADMIN SETUP FORM */}
                {mode === 'admin_setup' && (
                  <form onSubmit={handleBootstrapAdmin} className="space-y-4">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Initialize First Administrator
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        One-time setup to claim the workspace Admin account. This form locks immediately once the Administrator is created.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="admin-name"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Admin Full Name
                        </label>
                        <input
                          id="admin-name"
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Workspace Administrator"
                          className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="admin-org"
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Primary Organization
                        </label>
                        <select
                          id="admin-org"
                          value={orgId}
                          onChange={(e) => setOrgId(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                        >
                          {organizations.map((org) => (
                            <option key={org.id} value={org.id}>
                              {org.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="admin-email"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Admin Email Address
                      </label>
                      <input
                        id="admin-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@hospital.org"
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-password"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Admin Password (min 8 characters)
                      </label>
                      <input
                        id="admin-password"
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Set a secure administrator password"
                        className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-4 h-4" />
                      )}
                      <span>
                        {submitting
                          ? 'Creating Administrator...'
                          : 'Claim Administrator Account & Enter Workspace'}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
