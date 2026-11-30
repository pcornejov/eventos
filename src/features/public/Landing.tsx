import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth, homeForRole } from '../../lib/auth';
import { Logo } from '../../components/brand/Logo';
import { Icon } from '../../components/brand/Icon';

/** Barra pública en forma de píldora. `dark` = sobre fondo morado. */
export function PublicHeader({ dark = false }: { dark?: boolean }) {
  const { user } = useAuth();
  const link = `rounded-full px-3 py-2 text-sm font-semibold transition ${dark ? 'text-white/90 hover:bg-white/10' : 'text-brand-700 hover:bg-brand-700/5'}`;
  return (
    <header className="px-4 pt-4 sm:px-6">
      <div className={`mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-full py-2 pl-4 pr-2 ${dark ? 'bg-white/10' : 'bg-white'}`}>
        <Logo tone={dark ? 'light' : 'dark'} />
        <nav className="hidden items-center gap-1 md:flex" aria-label="Secciones">
          <a className={link} href="/#herramientas">Herramientas</a>
          <a className={link} href="/#matrimonios">Matrimonios</a>
          <Link className={link} to="/proveedores">Beneficios</Link>
        </nav>
        <div className="flex items-center gap-1">
          {user ? (
            <Link to={homeForRole(user.role)} className="btn-lime">Ir a mi panel</Link>
          ) : (
            <>
              <Link to="/login" className={`hidden sm:inline-flex ${link}`}>Entrar</Link>
              <Link to="/registro" className={dark ? 'btn-lime' : 'btn-primary'}>Crear evento gratis</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function Chip({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`absolute flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-bold shadow-[0_14px_30px_rgba(0,0,0,0.25)] ${className}`}>{children}</div>;
}

function HeroPhone() {
  return (
    <div className="relative mx-auto w-full max-w-[420px] py-6" aria-hidden="true">
      <div className="mx-auto h-[560px] w-[280px] rotate-[-3deg] rounded-[44px] bg-ink p-3 shadow-[0_40px_80px_rgba(0,0,0,0.45)]">
        <div className="flex h-full flex-col overflow-hidden rounded-[34px] bg-pink">
          <div className="flex h-[230px] items-end bg-brand-700 p-5" style={{ backgroundImage: 'radial-gradient(circle at 25% 28%, #e4f72a 0 17%, transparent 18%), radial-gradient(circle at 80% 62%, #ff6b9a 0 13%, transparent 14%)' }}>
            <p className="font-display-tight text-[42px] text-white">SOFI<br />CUMPLE 30</p>
          </div>
          <div className="flex flex-col gap-2 p-5 text-brand-700">
            <p className="text-sm font-bold">Sábado 14 de marzo · 21:00</p>
            <p className="text-xs text-muted">Terraza Bellavista, Providencia</p>
            <div className="mt-2 flex gap-1.5">
              <span className="rounded-full bg-brand-700 px-3.5 py-2 text-xs font-bold text-lime">Voy</span>
              <span className="rounded-full bg-white px-3.5 py-2 text-xs font-semibold">Quizás</span>
              <span className="rounded-full bg-white px-3.5 py-2 text-xs font-semibold">No puedo</span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <div className="flex">{['bg-lime', 'bg-coral', 'bg-violet'].map((c, i) => <span key={c} className={`h-7 w-7 rounded-full border-2 border-pink ${c} ${i ? '-ml-2' : ''}`} />)}</div>
              <span className="text-xs font-semibold">18 van · 4 quizás</span>
            </div>
          </div>
        </div>
      </div>
      <Chip className="left-0 top-10 bg-white text-ink"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-lime text-brand-700"><Icon name="check" size={12} strokeWidth={3} /></span>Camila confirmó +1</Chip>
      <Chip className="right-0 top-64 bg-lime text-brand-700">Mesa 4 completa</Chip>
      <Chip className="bottom-12 left-2 bg-pink text-brand-700">Abono a la banquetería pagado</Chip>
    </div>
  );
}

const TOOLS: { title: string; desc: string; icon: string; cls: string; sub: string; iconCls: string }[] = [
  { title: 'Invitaciones', desc: 'Una miniweb con tu estilo, cuenta regresiva y mapa, lista para WhatsApp.', icon: 'mail', cls: 'bg-brand-700 text-white', sub: 'text-brand-100', iconCls: 'text-lime' },
  { title: 'Confirmaciones', desc: 'Quién va, con cuántos y qué come. Sin crear cuenta.', icon: 'users', cls: 'bg-lime text-brand-700', sub: 'text-brand-700', iconCls: 'text-brand-700' },
  { title: 'Presupuesto', desc: 'Estimado vs. real, abonos con vencimiento y alertas de pago.', icon: 'money', cls: 'bg-pink text-brand-700', sub: 'text-brand-700', iconCls: 'text-brand-700' },
  { title: 'Mesas', desc: 'Arrastra a tus confirmados y define quién va junto o separado.', icon: 'table', cls: 'bg-white text-brand-700', sub: 'text-muted', iconCls: 'text-brand-700' },
  { title: 'Check-in con QR', desc: 'Cada familia tiene su QR: escanea en la entrada y ve las llegadas.', icon: 'qr', cls: 'bg-coral text-ink', sub: 'text-ink', iconCls: 'text-ink' },
  { title: 'Checklist y equipo', desc: 'Tareas con fechas desde el día del evento y acceso para tu planner.', icon: 'check', cls: 'bg-ink text-white', sub: 'text-brand-100', iconCls: 'text-lime' },
];

const POSTERS: { kind: string; title: ReactNode; cls: string; rot: string; serif?: boolean }[] = [
  { kind: 'MATRIMONIO', title: <>Camila<br />&amp; Diego</>, cls: 'bg-cream text-brand-700', rot: '-rotate-3', serif: true },
  { kind: 'CUMPLEAÑOS', title: <>SOFI<br />30</>, cls: 'bg-lime text-brand-700', rot: 'rotate-2' },
  { kind: 'BAUTIZO', title: <>EL BAUTIZO<br />DE LUCAS</>, cls: 'bg-pink text-brand-700', rot: '-rotate-2' },
  { kind: 'CORPORATIVO', title: <>FIESTA<br />FIN DE AÑO</>, cls: 'bg-coral text-ink', rot: 'rotate-3' },
  { kind: 'DESPEDIDA', title: <>ÚLTIMA<br />SOLTERA</>, cls: 'bg-white text-brand-700', rot: '-rotate-2' },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-cream">
      {/* HERO */}
      <section className="overflow-hidden bg-brand-700 pb-20 text-white">
        <PublicHeader dark />
        <div className="mx-auto mt-12 flex max-w-6xl flex-col items-center gap-10 px-4 sm:px-6 lg:mt-16 lg:flex-row">
          <div className="min-w-0 flex-[1.3]">
            <p className="eyebrow">PLANEA · INVITA · COMPARTE · CELEBRA · RECUERDA</p>
            <h1 className="font-display-tight mt-6 text-[64px] text-lime sm:text-[96px] lg:text-[112px]">LA PREVIA<br />EMPIEZA<br /><span className="text-white">AQUÍ.</span></h1>
            <p className="mt-7 max-w-xl text-lg leading-relaxed text-brand-100 sm:text-xl">Del cumpleaños al matrimonio del año: invita, confirma, ordena el presupuesto y arma las mesas. Un link y todos están dentro.</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link to="/registro" className="btn-lime px-7 py-4 text-base">Crear mi evento</Link>
              <Link to="/i/camila-y-diego" className="btn border-2 border-white/30 px-7 py-4 text-base text-white hover:border-white/60">Ver una invitación</Link>
            </div>
            <p className="mt-4 text-sm text-brand-200">Gratis hasta 20 invitados · Sin descargar nada</p>
          </div>
          <div className="w-full min-w-0 flex-1"><HeroPhone /></div>
        </div>
      </section>

      {/* MANIFIESTO */}
      <section className="px-4 py-20 sm:px-6 sm:py-28">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-12 lg:flex-row">
          <div className="min-w-0 flex-1">
            <h2 className="font-display-tight text-5xl text-brand-700 sm:text-6xl">Tú pones las ganas. Nosotros, el orden.</h2>
            <p className="mt-6 text-lg leading-relaxed text-muted">Party Pass no es solo para quien organiza: cada invitado confirma, ve los detalles y llega con su QR desde el mismo link. Menos mensajes perdidos, más celebración.</p>
          </div>
          <div className="flex w-full min-w-0 flex-1 flex-col gap-3 rounded-[32px] bg-white p-6 sm:p-8">
            {[['¿Al final cuántos van?', 'start'], ['¿La tía Carmen era sin gluten?', 'end'], ['Manden la dirección de nuevo porfa', 'start'], ['¿Ya le pagamos a la banquetería??', 'end'], ['¿Quién falta por confirmar?', 'start']].map(([t, side]) => (
              <span key={t} className={`max-w-[85%] bg-brand-50 px-4 py-3 text-base text-ink ${side === 'start' ? 'self-start rounded-[18px_18px_18px_4px]' : 'self-end rounded-[18px_18px_4px_18px]'}`}>{t}</span>
            ))}
            <span className="mt-3 self-center rounded-full bg-brand-700 px-6 py-3.5 text-center font-display text-lg font-extrabold text-lime">Con Party Pass: un link y listo.</span>
          </div>
        </div>
      </section>

      {/* 3 PASOS */}
      <section className="px-4 pb-20 sm:px-6 sm:pb-28">
        <div className="mx-auto max-w-6xl">
          <h2 className="font-display-tight mb-12 text-5xl text-brand-700 sm:text-6xl">Lista en 3 pasos.</h2>
          <div className="grid gap-8 md:grid-cols-3 md:gap-5">
            <div className="flex flex-col gap-4">
              <div className="relative flex h-72 items-center justify-center overflow-hidden rounded-[28px] bg-lime" aria-hidden="true">
                <div className="flex h-56 w-44 -rotate-6 flex-col justify-end rounded-2xl bg-brand-700 p-4 shadow-[0_20px_40px_rgba(59,13,85,0.3)]"><p className="font-display-tight text-3xl text-pink">ASADO<br />DEL 18</p></div>
                <span className="absolute right-6 top-8 rounded-2xl bg-white px-3.5 py-2.5 text-xs font-bold text-brand-700 shadow-lg">Tipografía · Color · Foto</span>
              </div>
              <h3 className="font-display text-2xl font-extrabold text-brand-700">1. Elige qué celebras</h3>
              <p className="leading-relaxed text-muted">Matrimonio, cumpleaños, bautizo o corporativo: eliges plantilla y armas tu invitación en minutos.</p>
            </div>
            <div className="flex flex-col gap-4">
              <div className="flex h-72 flex-col justify-center gap-2.5 overflow-hidden rounded-[28px] bg-pink p-7" aria-hidden="true">
                <div className="flex justify-between rounded-2xl bg-white px-4 py-3.5 text-sm"><strong className="text-brand-700">Familia Rojas</strong><span className="rounded-full bg-lime px-2.5 text-xs font-bold leading-5 text-brand-700">Van 3</span></div>
                <div className="flex translate-x-4 justify-between rounded-2xl bg-white px-4 py-3.5 text-sm"><strong className="text-brand-700">Tía Carmen</strong><span className="text-xs font-semibold text-muted">Sin gluten</span></div>
                <div className="flex justify-between rounded-2xl bg-brand-700 px-4 py-3.5 text-sm text-white"><strong>Primos Soto</strong><span className="text-xs font-bold text-lime">Pendiente</span></div>
              </div>
              <h3 className="font-display text-2xl font-extrabold text-brand-700">2. Comparte un link</h3>
              <p className="leading-relaxed text-muted">Por WhatsApp, un link por familia. Cada invitado confirma, suma acompañantes y avisa qué come, sin descargar nada.</p>
            </div>
            <div className="flex flex-col gap-4">
              <div className="relative grid h-72 grid-cols-3 content-center gap-2 overflow-hidden rounded-[28px] bg-brand-700 p-7" aria-hidden="true">
                {['bg-lime', 'bg-coral', 'bg-pink', 'bg-violet', 'bg-cream', 'bg-lime'].map((c, i) => <span key={i} className={`aspect-square rounded-xl ${c}`} />)}
                <span className="absolute bottom-6 right-6 rounded-2xl bg-white px-3.5 py-2.5 text-xs font-bold text-brand-700">83 llegaron</span>
              </div>
              <h3 className="font-display text-2xl font-extrabold text-brand-700">3. Celebra</h3>
              <p className="leading-relaxed text-muted">El día del evento, check-in con QR en la entrada. Antes, mesas, presupuesto y checklist bajo control.</p>
            </div>
          </div>
        </div>
      </section>

      {/* HERRAMIENTAS */}
      <section id="herramientas" className="scroll-mt-6 px-4 pb-20 sm:px-6 sm:pb-28">
        <div className="mx-auto max-w-6xl">
          <h2 className="font-display-tight text-center text-5xl text-brand-700 sm:text-7xl">UN EVENTO.<br />TODAS LAS HERRAMIENTAS.</h2>
          <p className="mx-auto mb-14 mt-5 max-w-xl text-center text-lg text-muted">Todo conectado: lo que confirma un invitado llega a tus mesas, tu presupuesto y tu check-in.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TOOLS.map((t) => (
              <div key={t.title} className={`flex min-h-56 flex-col justify-between rounded-[28px] p-7 ${t.cls}`}>
                <Icon name={t.icon} size={36} className={t.iconCls} />
                <div>
                  <h3 className="font-display text-3xl font-extrabold tracking-tight">{t.title}</h3>
                  <p className={`mt-2 leading-relaxed ${t.sub}`}>{t.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CELEBRACIONES */}
      <section className="overflow-hidden bg-brand-700 px-4 py-20 sm:px-6 sm:py-28">
        <div className="mx-auto max-w-6xl">
          <h2 className="font-display-tight text-6xl text-lime sm:text-8xl">MIL RAZONES<br /><span className="text-white">PARA JUNTARSE.</span></h2>
          <p className="mb-14 mt-5 text-lg text-brand-100">Matrimonios, cumpleaños, bautizos, eventos de empresa y todo lo que haya que celebrar.</p>
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
            {POSTERS.map((p) => (
              <div key={p.kind} className={`flex aspect-[3/4] flex-col justify-between rounded-3xl p-5 transition hover:rotate-0 ${p.cls} ${p.rot}`}>
                <span className="text-[11px] font-bold tracking-widest">{p.kind}</span>
                <p className={p.serif ? 'font-serif text-3xl italic leading-tight' : 'font-display-tight text-3xl'}>{p.title}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* WEDDING PASS */}
      <section id="matrimonios" className="scroll-mt-6 px-4 py-20 sm:px-6 sm:py-28">
        <div className="mx-auto flex max-w-6xl flex-col gap-10 rounded-[40px] bg-pink p-8 sm:p-14 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold tracking-wider text-muted">PRODUCTO ESTRELLA</p>
            <h2 className="font-display-tight mt-3 text-6xl text-brand-700 sm:text-7xl">Wedding Pass</h2>
            <p className="mt-5 text-lg leading-relaxed text-brand-700">Desde el sí hasta la fiesta: invitados por familia, mesas, presupuesto con abonos, checklist y acceso para tu wedding planner.</p>
            <Link to="/registro" className="btn mt-7 bg-brand-700 px-7 py-4 text-base text-lime hover:bg-brand-800">Organizar mi matrimonio</Link>
          </div>
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
            <div className="rounded-3xl bg-white p-5"><p className="text-sm text-muted">Confirmados</p><p className="font-display text-5xl font-extrabold text-brand-700">83/120</p></div>
            <div className="rounded-3xl bg-brand-700 p-5"><p className="text-sm text-brand-100">Faltan</p><p className="font-display text-5xl font-extrabold text-lime">119 días</p></div>
            <div className="rounded-3xl bg-lime p-5"><p className="text-sm text-brand-700">Presupuesto usado</p><p className="font-display text-5xl font-extrabold text-brand-700">76%</p></div>
            <div className="rounded-3xl bg-white p-5"><p className="text-sm text-muted">Mesas listas</p><p className="font-display text-5xl font-extrabold text-brand-700">9/11</p></div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="bg-lime px-4 py-20 text-center sm:py-28">
        <h2 className="font-display-tight text-6xl text-brand-700 sm:text-8xl">¿QUÉ VAMOS<br />A CELEBRAR?</h2>
        <Link to="/registro" className="btn mt-9 bg-brand-700 px-8 py-4 text-lg text-lime hover:bg-brand-800">Crear evento gratis</Link>
        <p className="mt-4 text-sm text-brand-700">Toma menos de un minuto.</p>
      </section>

      <footer className="bg-ink px-4 py-10 text-center text-sm text-brand-200">
        <p className="font-display text-lg font-extrabold text-lime">Party Pass</p>
        <p className="mt-1">El epicentro de cada celebración · Demo: los pagos son simulados</p>
      </footer>
    </div>
  );
}
