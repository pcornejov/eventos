import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registerSchema } from '@shared/schemas';
import { homeForRole, useAuth } from '../../lib/auth';
import { ErrorText, Field } from '../../components/ui';
import { AuthCard } from './Login';

export default function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'organizer' as 'organizer' | 'provider' });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <AuthCard title="Crea tu cuenta">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const parsed = registerSchema.safeParse(form);
          if (!parsed.success) return setError(new Error(parsed.error.issues[0]?.message));
          setBusy(true);
          setError(null);
          try {
            const u = await register(parsed.data);
            nav(homeForRole(u.role), { replace: true });
          } catch (err) {
            setError(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Nombre"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Contraseña" hint="Mínimo 8 caracteres"><input className="input" type="password" autoComplete="new-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field label="Soy">
          <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as 'organizer' | 'provider' })}>
            <option value="organizer">Organizador/a de un evento o wedding planner</option>
            <option value="provider">Proveedor</option>
          </select>
        </Field>
        <ErrorText error={error} />
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creando…' : 'Crear cuenta'}</button>
        <p className="text-center text-sm text-stone-500">¿Ya tienes cuenta? <Link className="text-brand-700 underline" to="/login">Inicia sesión</Link></p>
      </form>
    </AuthCard>
  );
}
