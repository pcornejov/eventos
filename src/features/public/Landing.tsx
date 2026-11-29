import { Link } from 'react-router-dom';

export default function Landing() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <span className="font-display text-xl text-brand-700">eventos-pro</span>
        <nav className="flex items-center gap-2 text-sm">
          <Link to="/login" className="btn-ghost">Entrar</Link>
          <Link to="/registro" className="btn-primary">Crear cuenta</Link>
        </nav>
      </header>
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-display text-4xl text-stone-900 sm:text-5xl">Organiza tu evento como un pro</h1>
        <p className="mt-4 text-stone-600">Invitaciones, confirmaciones, regalos, presupuesto y mesas en un solo lugar.</p>
      </section>
    </div>
  );
}
