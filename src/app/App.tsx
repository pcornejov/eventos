import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { PageLoader } from '../components/ui';
import { RequireRole } from './guards';
import { UpgradeModalHost } from '../features/organizer/UpgradeModal';

const Landing = lazy(() => import('../features/public/Landing'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const OrganizerArea = lazy(() => import('../features/organizer/OrganizerArea'));
const ProviderArea = lazy(() => import('../features/provider/ProviderArea'));
const AdminArea = lazy(() => import('../features/admin/AdminArea'));
const NotFound = lazy(() => import('./pages/NotFound'));
const InvitationPage = lazy(() => import('../features/public/InvitationPage'));
const Registry = lazy(() => import('../features/public/Registry'));
const Checkout = lazy(() => import('../features/public/Checkout'));
const Directory = lazy(() => import('../features/public/Directory'));
const ProviderProfile = lazy(() => import('../features/public/ProviderProfile'));
const Checkin = lazy(() => import('../features/organizer/Checkin'));

export function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <UpgradeModalHost />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/registro" element={<Register />} />
        <Route path="/i/:slug" element={<InvitationPage />} />
        <Route path="/r/:slug" element={<Registry />} />
        <Route path="/checkout/:ref" element={<Checkout />} />
        <Route path="/proveedores" element={<Directory />} />
        <Route path="/proveedores/:slug" element={<ProviderProfile />} />
        <Route path="/checkin/:eventId" element={<RequireRole roles={['organizer', 'admin']}><Checkin /></RequireRole>} />
        <Route path="/app/*" element={<RequireRole roles={['organizer', 'admin']}><OrganizerArea /></RequireRole>} />
        <Route path="/proveedor/*" element={<RequireRole roles={['provider']}><ProviderArea /></RequireRole>} />
        <Route path="/admin/*" element={<RequireRole roles={['admin']}><AdminArea /></RequireRole>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
