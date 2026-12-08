import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiClientError, apiRequest } from '../lib/api';
import { Button, Card, CardContent, Input, Label } from '../components/ui/Primitives';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [showForgot, setShowForgot] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Enter your institutional email or faculty ID and password.');
      return;
    }

    setSubmitting(true);
    try {
      const signedIn = await login(identifier.trim(), password);
      navigate(signedIn.role === 'ADMIN' ? '/admin' : '/', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMessage(null);
    if (!forgotIdentifier.trim()) return;
    setForgotBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { identifier: forgotIdentifier.trim() },
      });
      setForgotMessage(res.message);
    } catch {
      setForgotMessage('Unable to submit password reset request right now.');
    } finally {
      setForgotBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col justify-center py-12 px-4 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        {/* SASTRA Text Wordmark Only */}
        <div className="text-center mb-6">
          <div className="inline-block rounded-md bg-navy-900 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-white">
            SASTRA Deemed University
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            Faculty Academic Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Authorized Faculty &amp; Administration Portal
          </p>
        </div>

        <Card className="border-slate-200 shadow-sm">
          <CardContent className="p-6">
            {!showForgot ? (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div>
                  <Label htmlFor="login-identifier">Institutional Email or Faculty ID</Label>
                  <Input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="e.g. ananya.cse@sastra.example.edu or SASTRA-FAC-101"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <Label htmlFor="login-password" className="mb-0">
                      Password
                    </Label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowForgot(true);
                        setForgotIdentifier(identifier);
                        setForgotMessage(null);
                      }}
                      className="text-xs font-medium text-navy-700 hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-800"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
                  >
                    <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{error}</span>
                  </div>
                )}

                <Button type="submit" className="w-full" size="lg" disabled={submitting}>
                  <Lock className="h-4 w-4" />
                  <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
                </Button>
              </form>
            ) : (
              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Request Password Reset
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Enter your institutional email or Faculty ID. Your request will be
                    logged for administrator-assisted reset.
                  </p>
                </div>

                <div>
                  <Label htmlFor="forgot-identifier">Email or Faculty ID</Label>
                  <Input
                    id="forgot-identifier"
                    type="text"
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(e.target.value)}
                    required
                  />
                </div>

                {forgotMessage && (
                  <div
                    role="status"
                    className="rounded-md border border-navy-200 bg-navy-50 px-3 py-2.5 text-xs text-navy-900"
                  >
                    {forgotMessage}
                  </div>
                )}

                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => setShowForgot(false)}
                  >
                    Back to Sign In
                  </Button>
                  <Button type="submit" className="flex-1" disabled={forgotBusy}>
                    {forgotBusy ? 'Submitting...' : 'Submit Request'}
                  </Button>
                </div>
              </form>
            )}

            <div className="mt-5 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
              Accounts are provisioned strictly by SASTRA Administration. No public
              self-registration or student login is available.
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
