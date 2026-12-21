import { useState } from 'react';
import { ArrowRight, Headset, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';

function getErrorMessage(error) {
  if (error.code === 'EMAIL_IN_USE') return 'An account with this email already exists. Try signing in instead.';
  if (error.code === 'INVALID_CREDENTIALS') return 'The email or password you entered is incorrect.';
  if (error.code === 'ACCOUNT_INACTIVE') return 'This account is inactive. Contact your FlowDesk administrator.';
  const fieldMessages = error.details && typeof error.details === 'object'
    ? Object.values(error.details).flat().filter((message) => typeof message === 'string')
    : [];
  if (fieldMessages.length) return fieldMessages.join(' ');
  return error.message || 'Something went wrong. Please try again.';
}

export function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const destination = location.state?.from;
  const safePath = destination?.pathname?.startsWith('/') && !destination.pathname.startsWith('//');
  const returnTo = safePath ? `${destination.pathname}${destination.search || ''}${destination.hash || ''}` : '/dashboard';

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const name = form.name.trim();
    const email = form.email.trim();
    if (isRegister && name.length < 2) return setError('Enter your name using at least 2 characters.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('Enter a valid email address.');
    if (form.password.length < (isRegister ? 8 : 1)) return setError(isRegister ? 'Password must be at least 8 characters.' : 'Enter your password.');

    setIsSubmitting(true);
    setError('');
    try {
      const credentials = { email, password: form.password };
      if (isRegister) await register({ ...credentials, name });
      else await login(credentials);
      navigate(returnTo, { replace: true });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:grid sm:place-items-center sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <Link to="/login" className="mx-auto mb-8 flex w-fit items-center gap-3 text-slate-900">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-700 text-white"><Headset className="h-6 w-6" /></span>
          <span><span className="block text-lg font-bold tracking-tight">FlowDesk</span><span className="block text-xs text-slate-500">IT Service Desk</span></span>
        </Link>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-6">
            <p className="text-sm font-semibold text-indigo-700">Welcome to FlowDesk</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950">{isRegister ? 'Create your account' : 'Sign in to your account'}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">{isRegister ? 'Create an employee account to access your IT support workspace.' : 'Use your work account to continue to your support workspace.'}</p>
          </div>

          {error && <Alert variant="error" title="Unable to continue" className="mb-5">{error}</Alert>}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {isRegister && <FormField label="Full name" name="name" type="text" value={form.name} onChange={updateField} autoComplete="name" icon={UserRound} required />}
            <FormField label="Work email" name="email" type="email" value={form.email} onChange={updateField} autoComplete="email" icon={Mail} required />
            <FormField label="Password" name="password" type="password" value={form.password} onChange={updateField} autoComplete={isRegister ? 'new-password' : 'current-password'} icon={LockKeyhole} required minLength={isRegister ? 8 : undefined} />
            <button type="submit" disabled={isSubmitting} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-wait disabled:opacity-60">
              {isSubmitting ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
              {!isSubmitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            {isRegister ? 'Already have an account?' : 'New to FlowDesk?'}{' '}
            <Link className="font-semibold text-indigo-700 hover:text-indigo-900" to={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}</Link>
          </p>
          {isRegister && <p className="mt-4 text-center text-xs leading-5 text-slate-500">Public registration creates an employee account. Support and admin roles are assigned by an administrator.</p>}
        </section>
        <p className="mt-6 text-center text-xs text-slate-500">Secure access to your organization’s IT support</p>
      </div>
    </main>
  );
}

function FormField({ label, icon, ...inputProps }) {
  const FieldIcon = icon;
  return (
    <div>
      <label htmlFor={inputProps.name} className="mb-1.5 block text-sm font-medium text-slate-800">{label}</label>
      <div className="relative">
        <FieldIcon aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input {...inputProps} id={inputProps.name} className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-950 outline-none placeholder:text-slate-400 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50" />
      </div>
    </div>
  );
}
