import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ErrorText, PageLoader } from '../../components/ui';
import { formatCLP } from '../../lib/format';

interface Intent { ref: string; kind: string; amountClp: number; description: string; returnUrl: string; status: string }

/** Pasarela simulada (PaymentProvider mock): aprobar o rechazar el pago. */
export default function Checkout() {
  const { ref = '' } = useParams();
  const q = useQuery({ queryKey: ['intent', ref], queryFn: () => api.get<{ intent: Intent }>(`/api/payments/mock/${ref}`) });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [result, setResult] = useState<{ status: string; returnUrl: string } | null>(null);
  if (q.isLoading) return <PageLoader />;
  const i = q.data?.intent;
  const complete = async (approve: boolean) => {
    setBusy(true);
    try {
      setResult(await api.post<{ status: string; returnUrl: string }>(`/api/payments/mock/${ref}/complete`, { approve }));
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const status = result?.status ?? i?.status;
  return (
    <div className="flex min-h-screen items-center justify-center bg-brand-700 p-4" style={{ backgroundImage: 'radial-gradient(circle at 12% 18%, #e4f72a 0 7%, transparent 7.5%), radial-gradient(circle at 88% 82%, #ff6b9a 0 9%, transparent 9.5%)' }}>
      <div className="w-full max-w-md rounded-[32px] bg-white p-7 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <span className="font-display text-lg font-extrabold text-brand-700">Pago seguro</span>
          <span className="badge bg-lime text-brand-700">MODO DEMO · sin cobro real</span>
        </div>
        {!i ? <ErrorText error={q.error ?? new Error('Pago no encontrado')} /> : (
          <>
            <p className="text-sm text-muted">{i.description}</p>
            <p className="font-display-tight my-5 text-6xl text-brand-700" data-testid="checkout-amount">{formatCLP(i.amountClp)}</p>
            {status === 'pending' ? (
              <div className="space-y-2">
                <div className="rounded-lg border border-brand-700/10 p-3 text-sm text-muted">Tarjeta de prueba •••• 4242</div>
                <button className="btn-lime w-full py-3.5 text-base" disabled={busy} onClick={() => complete(true)}>Aprobar pago</button>
                <button className="btn-secondary w-full" disabled={busy} onClick={() => complete(false)}>Rechazar</button>
              </div>
            ) : (
              <div className="space-y-3 text-center" role="status">
                <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ${status === 'paid' ? 'bg-lime text-brand-700' : 'bg-red-100 text-red-700'}`} aria-hidden><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">{status === 'paid' ? <path d="M5 12l5 5L20 7" /> : <path d="M18 6L6 18M6 6l12 12" />}</svg></div>
                <p className="font-medium" data-testid="checkout-result">{status === 'paid' ? 'Pago aprobado' : 'Pago rechazado'}</p>
                <a className="btn-primary w-full" href={result?.returnUrl ?? i.returnUrl}>Volver</a>
              </div>
            )}
            <ErrorText error={err} />
          </>
        )}
      </div>
    </div>
  );
}
