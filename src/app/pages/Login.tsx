import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { homeForRole, useAuth } from '../../lib/auth';
import { ErrorText, Field } from '../../components/ui';
import { Logo } from '../../components/brand/Logo';

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <div className="relative flex flex-col justify-between overflow-hidden bg-brand-700 px-6 py-8 text-white lg:w-[45%] lg:px-12 lg:py-12">
        <Logo tone="light" />
        <h2 className="font-display-tight my-10 hidden text-7xl text-lime lg:block">LA PREVIA<br />EMPIEZA<br /><span className="text-white">AQUÍ.</span></h2>
        <p className="hidden max-w-sm text-brand-100 lg:block">Invitaciones, confirmaciones, presupuesto, mesas y check-in para tu evento, en un solo link.</p>
        <span className="pointer-events-none absolute -right-16 top-24 hidden h-56 w-56 rounded-full bg-lime/90 lg:block" aria-hidden="true" />
        <span className="pointer-events-none absolute -bottom-10 right-24 hidden h-32 w-32 rounded-full bg-coral lg:block" aria-hidden="true" />
      </div>
      <div className="flex flex-1 items-center justify-center bg-cream px-4 py-10">
        <div className="w-full max-w-sm">
          <h1 className="font-display-tight mb-6 text-4xl text-brand-700">{title}</h1>
          <div className="card">{children}</div>
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <AuthCard title="Inicia sesión">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const u = await login({ email, password });
            nav(sp.get('next') ?? homeForRole(u.role), { replace: true });
          } catch (err) {
            setError(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Email"><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Contraseña"><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <ErrorText error={error} />
        <button className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        <p className="text-center text-sm text-stone-500">¿No tienes cuenta? <Link className="text-brand-700 underline" to="/registro">Créala gratis</Link></p>
      </form>
    </AuthCard>
  );
}
