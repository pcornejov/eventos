import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Shell } from '../../app/layouts/Shell';
import { PageLoader } from '../../components/ui';

const EventsList = lazy(() => import('./EventsList'));
const NewEvent = lazy(() => import('./NewEvent'));
const EventArea = lazy(() => import('./EventArea'));

export default function OrganizerArea() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route index element={<Shell title="Mis eventos" nav={[{ to: '/app', label: 'Mis eventos', icon: 'calendar', end: true }, { to: '/app/nuevo', label: 'Nuevo evento', icon: 'plus' }, { to: '/proveedores', label: 'Proveedores', icon: 'handshake' }]}><EventsList /></Shell>} />
        <Route path="nuevo" element={<Shell title="Nuevo evento" nav={[{ to: '/app', label: 'Mis eventos', icon: 'calendar', end: true }, { to: '/app/nuevo', label: 'Nuevo evento', icon: 'plus' }]}><NewEvent /></Shell>} />
        <Route path="e/:eventId/*" element={<EventArea />} />
      </Routes>
    </Suspense>
  );
}
