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
    <div className="flex min-h-screen items-center justify-center bg-stone-100 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <span className="font-semibold">Pago seguro</span>
          <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">MODO DEMO · sin cobro real</span>
        </div>
        {!i ? <ErrorText error={q.error ?? new Error('Pago no encontrado')} /> : (
          <>
            <p className="text-sm text-stone-500">{i.description}</p>
            <p className="my-4 text-4xl font-semibold" data-testid="checkout-amount">{formatCLP(i.amountClp)}</p>
            {status === 'pending' ? (
              <div className="space-y-2">
                <div className="rounded-lg border border-stone-200 p-3 text-sm text-stone-500">Tarjeta de prueba •••• 4242</div>
                <button className="btn w-full bg-emerald-600 py-3 text-white hover:bg-emerald-700" disabled={busy} onClick={() => complete(true)}>Aprobar pago</button>
                <button className="btn-secondary w-full" disabled={busy} onClick={() => complete(false)}>Rechazar</button>
              </div>
            ) : (
              <div className="space-y-3 text-center" role="status">
                <div className="text-4xl">{status === 'paid' ? '✅' : '❌'}</div>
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
