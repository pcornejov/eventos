import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { PageLoader } from '../../components/ui';
import { formatCLP } from '../../lib/format';
import { AgreementBox, QuoteModal, type Agreement, type Provider } from '../providers/shared';
import { PublicHeader } from './Landing';
import { useMyEvents } from './Directory';

export default function ProviderProfile() {
  const { slug = '' } = useParams();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['provider', slug], queryFn: () => api.get<{ provider: Provider; agreements: Agreement[] }>(`/api/public/providers/${slug}`) });
  const evs = useMyEvents(user?.role === 'organizer');
  const [quote, setQuote] = useState(false);
  const [sent, setSent] = useState(false);
  if (q.isLoading) return <PageLoader />;
  if (!q.data) return <div className="p-10 text-center"><h1 className="font-display text-2xl">Proveedor no encontrado</h1><Link className="btn-primary mt-4" to="/proveedores">Ver directorio</Link></div>;
  const { provider: p, agreements } = q.data;
  return (
    <div className="min-h-screen bg-cream">
      <PublicHeader />
      <main className="mx-auto max-w-4xl px-4 pb-16 pt-10 sm:px-6">
        <Link to="/proveedores" className="text-sm text-brand-700">← Volver al directorio</Link>
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-3xl bg-lime font-display text-3xl font-extrabold text-brand-700">{p.logoUrl ? <img src={p.logoUrl} alt="" className="h-full w-full object-cover" /> : p.name[0]}</div>
            <div>
              <h1 className="font-display-tight text-5xl text-brand-700">{p.name}</h1>
              <p className="text-muted">{p.category} · {p.commune ? `${p.commune}, ` : ''}{p.region}</p>
            </div>
          </div>
          {user?.role === 'organizer' ? <button className="btn-primary" onClick={() => setQuote(true)} disabled={!evs.data?.events.length}>Solicitar cotización</button>
            : !user && <Link className="btn-primary" to={`/login?next=/proveedores/${p.slug}`}>Inicia sesión para cotizar</Link>}
        </div>
        {sent && <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800" role="status">¡Solicitud enviada!</p>}
        <div className="mt-6 space-y-3">{agreements.map((a) => <AgreementBox key={a.id} a={a} />)}</div>
        {p.description && <p className="mt-6 whitespace-pre-line leading-relaxed text-brand-700">{p.description}</p>}
        {p.priceFromClp ? <p className="mt-3 font-medium">Precios desde {formatCLP(p.priceFromClp)}</p> : null}
        {p.gallery.length > 0 && (
          <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">{p.gallery.map((g) => <img key={g} src={g} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" loading="lazy" />)}</div>
        )}
      </main>
      {quote && <QuoteModal provider={{ ...p, agreement: agreements[0] ?? null }} events={evs.data?.events} onClose={() => setQuote(false)} onSent={() => { setQuote(false); setSent(true); }} />}
    </div>
  );
}
