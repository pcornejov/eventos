import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { EmptyState, SkeletonRows } from '../../components/ui';
import { Filters, ProviderCard, QuoteModal, useDirectory, type Provider } from '../providers/shared';
import { PublicHeader } from './Landing';

export function useMyEvents(enabled: boolean) {
  return useQuery({ queryKey: ['events'], queryFn: () => api.get<{ events: { id: string; title: string }[] }>('/api/app/events'), enabled });
}

export default function Directory() {
  const { user } = useAuth();
  const [f, setF] = useState({ category: '', region: '', q: '' });
  const q = useDirectory(f);
  const isOrganizer = user?.role === 'organizer';
  const evs = useMyEvents(isOrganizer);
  const [quote, setQuote] = useState<Provider | null>(null);
  const [sent, setSent] = useState(false);
  return (
    <div className="min-h-screen">
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pb-16">
        <h1 className="font-display text-3xl sm:text-4xl">Red de proveedores con convenio</h1>
        <p className="mb-6 mt-2 max-w-2xl text-stone-600">Proveedores curados con descuentos exclusivos para quienes organizan con eventos-pro.</p>
        {sent && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">¡Solicitud enviada! El proveedor te contactará pronto.</p>}
        <Filters value={f} onChange={setF} facets={q.data?.facets} />
        {q.isLoading ? <SkeletonRows /> : q.data?.providers.length === 0 ? <EmptyState icon="🔎" title="Sin resultados" description="Prueba con otra categoría o región." /> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {q.data?.providers.map((p) => (
              <ProviderCard key={p.id} p={p} href={`/proveedores/${p.slug}`} actions={<>
                <Link className="btn-secondary btn-sm" to={`/proveedores/${p.slug}`}>Ver perfil</Link>
                {isOrganizer ? <button className="btn-primary btn-sm" onClick={() => setQuote(p)} disabled={!evs.data?.events.length}>Solicitar cotización</button>
                  : !user && <Link className="btn-primary btn-sm" to={`/login?next=/proveedores/${p.slug}`}>Solicitar cotización</Link>}
              </>} />
            ))}
          </div>
        )}
      </main>
      {quote && <QuoteModal provider={quote} events={evs.data?.events} onClose={() => setQuote(null)} onSent={() => { setQuote(null); setSent(true); }} />}
    </div>
  );
}
