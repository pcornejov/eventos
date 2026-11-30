import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { Shell, type NavItem } from '../../app/layouts/Shell';
import { Badge, ErrorText, PageLoader } from '../../components/ui';
import { EventCtx, useEventDetail } from './EventContext';

const Summary = lazy(() => import('./sections/Summary'));
const Guests = lazy(() => import('./sections/Guests'));
const Invitation = lazy(() => import('./sections/Invitation'));
const Send = lazy(() => import('./sections/Send'));
const Rsvp = lazy(() => import('./sections/Rsvp'));
const Gifts = lazy(() => import('./sections/Gifts'));
const Budget = lazy(() => import('./sections/Budget'));
const Tables = lazy(() => import('./sections/Tables'));
const Checklist = lazy(() => import('./sections/Checklist'));
const Providers = lazy(() => import('./sections/Providers'));
const Members = lazy(() => import('./sections/Members'));
const Plan = lazy(() => import('./sections/Plan'));
const Settings = lazy(() => import('./sections/Settings'));

function Inner() {
  const { data, error, isLoading } = useEventDetail();
  if (isLoading) return <PageLoader />;
  if (error || !data) return <div className="p-6"><ErrorText error={error ?? new Error('Evento no encontrado')} /></div>;
  const base = `/app/e/${data.event.id}`;
  const nav: NavItem[] = [
    { to: '/app', label: 'Mis eventos', icon: 'back', end: true },
    { to: base, label: 'Resumen', icon: 'chart', end: true },
    { to: `${base}/invitados`, label: 'Invitados', icon: 'users' },
    { to: `${base}/invitacion`, label: 'Invitación', icon: 'mail' },
    { to: `${base}/envio`, label: 'Envío', icon: 'send' },
    { to: `${base}/confirmaciones`, label: 'Confirmaciones', icon: 'check' },
    { to: `${base}/regalos`, label: 'Regalos', icon: 'gift' },
    { to: `${base}/presupuesto`, label: 'Presupuesto', icon: 'money' },
    { to: `${base}/mesas`, label: 'Mesas', icon: 'table' },
    { to: `${base}/checklist`, label: 'Checklist', icon: 'list' },
    { to: `${base}/proveedores`, label: 'Proveedores', icon: 'handshake' },
    { to: `${base}/colaboradores`, label: 'Colaboradores', icon: 'team' },
    { to: `/checkin/${data.event.id}`, label: 'Check-in QR', icon: 'qr' },
    { to: `${base}/plan`, label: 'Plan', icon: 'star' },
    { to: `${base}/ajustes`, label: 'Ajustes', icon: 'settings' },
  ];
  const code = data.entitlements.plan.code;
  return (
    <Shell title={data.event.title} nav={nav} header={<Badge tone={code === 'free' ? 'stone' : 'green'}>{data.entitlements.plan.name}</Badge>}>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route index element={<Summary />} />
          <Route path="invitados" element={<Guests />} />
          <Route path="invitacion" element={<Invitation />} />
          <Route path="envio" element={<Send />} />
          <Route path="confirmaciones" element={<Rsvp />} />
          <Route path="regalos" element={<Gifts />} />
          <Route path="presupuesto" element={<Budget />} />
          <Route path="mesas" element={<Tables />} />
          <Route path="checklist" element={<Checklist />} />
          <Route path="proveedores" element={<Providers />} />
          <Route path="colaboradores" element={<Members />} />
          <Route path="plan" element={<Plan />} />
          <Route path="ajustes" element={<Settings />} />
          <Route path="*" element={<Navigate to={base} replace />} />
        </Routes>
      </Suspense>
    </Shell>
  );
}

export default function EventArea() {
  const { eventId = '' } = useParams();
  return (
    <EventCtx.Provider value={{ eventId }}>
      <Inner />
    </EventCtx.Provider>
  );
}
