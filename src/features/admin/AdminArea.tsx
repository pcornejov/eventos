import { Route, Routes } from 'react-router-dom';
import { Shell } from '../../app/layouts/Shell';
import { EmptyState } from '../../components/ui';

export default function AdminArea() {
  return (
    <Shell title="Admin" nav={[{ to: '/admin', label: 'Resumen', icon: '📊', end: true }]}>
      <Routes>
        <Route index element={<EmptyState title="Backoffice" />} />
      </Routes>
    </Shell>
  );
}
