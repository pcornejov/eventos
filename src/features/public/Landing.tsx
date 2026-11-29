import { Link } from 'react-router-dom';
import { useAuth, homeForRole } from '../../lib/auth';

export function PublicHeader() {
  const { user } = useAuth();
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
      <Link to="/" className="font-display text-xl text-brand-700">eventos-pro</Link>
      <nav className="flex items-center gap-1 text-sm sm:gap-2">
        <Link to="/proveedores" className="btn-ghost">Proveedores</Link>
        {user ? (
          <Link to={homeForRole(user.role)} className="btn-primary">Ir a mi panel</Link>
        ) : (
          <>
            <Link to="/login" className="btn-ghost">Entrar</Link>
            <Link to="/registro" className="btn-primary">Crear cuenta</Link>
          </>
        )}
      </nav>
    </header>
  );
}

const FEATURES = [
  ['💌', 'Invitaciones que se ven bien en WhatsApp', 'Plantillas editables, link personal por familia y confirmación sin crear cuenta.'],
  ['✅', 'Confirmaciones en tiempo real', 'Funnel, preguntas personalizadas, recordatorios a pendientes con un clic y exportes.'],
  ['💰', 'Presupuesto con abonos', 'Estimado vs. real, cuotas con vencimiento y alertas de pagos próximos.'],
  ['🪑', 'Mesas drag & drop', 'Arrastra a tus confirmados, define quién va junto o separado y exporta a PDF.'],
  ['🎁', 'Lista de regalos', 'Ítems y fondos (luna de miel, casa) con aportes en línea y vista de neto.'],
  ['📷', 'Check-in con QR', 'Cada grupo tiene su QR: escanea en la entrada y ve las llegadas en vivo.'],
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50 via-stone-50 to-stone-50">
      <PublicHeader />
      <section className="mx-auto max-w-4xl px-4 py-14 text-center sm:py-20">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-brand-700">Matrimonios · cumpleaños · bautizos · corporativos</p>
        <h1 className="mt-4 font-display text-4xl leading-tight text-stone-900 sm:text-6xl">Organiza tu evento como un pro</h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-stone-600">Invitaciones, confirmaciones, regalos, presupuesto y mesas conectados en un solo panel. Y una red curada de proveedores con descuentos exclusivos.</p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link to="/registro" className="btn-primary px-6 py-3 text-base">Crear mi evento gratis</Link>
          <Link to="/i/camila-y-diego" className="btn-secondary px-6 py-3 text-base">Ver invitación de ejemplo</Link>
        </div>
        <p className="mt-3 text-xs text-stone-500">Gratis hasta 20 invitados. Sin tarjeta.</p>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(([icon, title, desc]) => (
          <div key={title} className="card">
            <div className="text-2xl" aria-hidden>{icon}</div>
            <h2 className="mt-2 font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-stone-600">{desc}</p>
          </div>
        ))}
      </section>
      <section className="mx-auto max-w-6xl px-4 pb-20">
        <div className="grid gap-6 rounded-3xl bg-stone-900 p-8 text-white sm:grid-cols-2 sm:p-12">
          <div>
            <h2 className="font-display text-3xl">Proveedores con convenio</h2>
            <p className="mt-3 text-stone-300">No es un marketplace abierto: trabajamos directo con cada proveedor y negociamos descuentos exclusivos para ti.</p>
            <Link to="/proveedores" className="btn mt-6 bg-white text-stone-900 hover:bg-stone-200">Explorar la red</Link>
          </div>
          <div>
            <h2 className="font-display text-3xl">¿Eres wedding planner?</h2>
            <p className="mt-3 text-stone-300">Con el plan Planner gestionas varios eventos, usas tu marca en las invitaciones y sumas a tus clientes como colaboradores.</p>
            <Link to="/registro" className="btn mt-6 bg-brand-600 text-white hover:bg-brand-700">Empezar como planner</Link>
          </div>
        </div>
      </section>
      <footer className="border-t border-stone-200 py-8 text-center text-xs text-stone-500">eventos-pro · Demo · Los pagos son simulados</footer>
    </div>
  );
}
