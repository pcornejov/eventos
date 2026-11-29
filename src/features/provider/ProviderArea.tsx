import { Route, Routes } from 'react-router-dom';
import { Shell } from '../../app/layouts/Shell';
import { EmptyState } from '../../components/ui';

export default function ProviderArea() {
  return (
    <Shell title="Proveedor" nav={[{ to: '/proveedor', label: 'Resumen', icon: '🏠', end: true }]}>
      <Routes>
        <Route index element={<EmptyState title="Panel del proveedor" />} />
      </Routes>
    </Shell>
  );
}
