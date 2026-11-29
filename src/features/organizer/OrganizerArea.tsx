import { Route, Routes } from 'react-router-dom';
import { Shell } from '../../app/layouts/Shell';
import { EmptyState } from '../../components/ui';

export default function OrganizerArea() {
  return (
    <Shell title="Mis eventos" nav={[{ to: '/app', label: 'Mis eventos', icon: '🗓️', end: true }]}>
      <Routes>
        <Route index element={<EmptyState title="Aún no tienes eventos" />} />
      </Routes>
    </Shell>
  );
}
