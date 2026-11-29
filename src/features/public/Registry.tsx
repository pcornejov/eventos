import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { ErrorText, Field, Modal, PageLoader } from '../../components/ui';
import { formatCLP, formatDate } from '../../lib/format';

interface Item { id: string; title: string; description: string | null; type: 'item' | 'fund'; targetClp: number; minContributionClp: number | null; raised: number; remaining: number; completed: boolean; imageUrl: string | null; contributions: number }
interface Data { event: { title: string; date: string; slug: string; primaryColor: string | null; coverUrl: string | null }; items: Item[]; feeBps: number; minContributionClp: number }

export default function Registry() {
  const { slug = '' } = useParams();
  const [sp] = useSearchParams();
  const q = useQuery({ queryKey: ['registry', slug], queryFn: () => api.get<Data>(`/api/public/registry/${slug}`) });
  const [gift, setGift] = useState<Item | null>(null);
  if (q.isLoading) return <PageLoader />;
  if (!q.data) return <div className="p-10 text-center"><h1 className="font-display text-2xl">Lista de regalos no encontrada</h1></div>;
  const { event, items, minContributionClp } = q.data;
  const primary = event.primaryColor ?? '#9f1239';
  return (
    <div className="min-h-screen bg-stone-50">
      <header className="px-4 py-10 text-center text-white" style={{ background: `linear-gradient(135deg, ${primary}, #1c1917)` }}>
        <p className="text-sm uppercase tracking-widest opacity-80">Lista de regalos</p>
        <h1 className="mt-2 font-display text-4xl">{event.title}</h1>
        <p className="mt-1 opacity-80">{formatDate(event.date)}</p>
        <a href={`/i/${event.slug}`} className="mt-3 inline-block text-sm underline">Ver invitación</a>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8">
        {sp.get('gracias') && <p className="mb-6 rounded-xl bg-emerald-50 p-4 text-center text-emerald-800" role="status">¡Gracias por tu aporte! 💝</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((i) => (
            <article key={i.id} className="card flex flex-col">
              {i.imageUrl && <img src={i.imageUrl} alt="" className="mb-3 h-40 w-full rounded-lg object-cover" loading="lazy" />}
              <h2 className="font-semibold">{i.title}</h2>
              {i.description && <p className="mt-1 text-sm text-stone-500">{i.description}</p>}
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-100"><div className="h-full" style={{ width: `${Math.min(100, (i.raised / i.targetClp) * 100)}%`, background: primary }} /></div>
              <p className="mt-1 text-sm text-stone-600">{i.type === 'fund' ? `${formatCLP(i.raised)} reunidos de ${formatCLP(i.targetClp)}` : i.completed ? '¡Completado! Gracias 💕' : `Faltan ${formatCLP(i.remaining)}`}</p>
              <button className="mt-auto rounded-full py-2 text-sm font-semibold text-white disabled:opacity-40" style={{ background: primary, marginTop: '1rem' }} disabled={i.completed} onClick={() => setGift(i)}>
                {i.completed ? 'Completado' : 'Regalar'}
              </button>
            </article>
          ))}
        </div>
      </main>
      {gift && <ContributeModal slug={slug} gift={gift} min={Math.max(minContributionClp, gift.minContributionClp ?? 0)} onClose={() => setGift(null)} />}
    </div>
  );
}

function ContributeModal({ slug, gift, min, onClose }: { slug: string; gift: Item; min: number; onClose: () => void }) {
  const [f, setF] = useState({ contributorName: '', message: '', amountClp: gift.type === 'item' ? gift.remaining : Math.max(min, 20000) });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title={`Regalar: ${gift.title}`} footer={<><button className="btn-secondary" onClick={onClose}>Cancelar</button><button className="btn-primary" form="contrib" disabled={busy}>Ir a pagar</button></>}>
      <form id="contrib" className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const r = await api.post<{ checkoutUrl: string }>(`/api/public/registry/${slug}/contribute`, { giftItemId: gift.id, ...f });
          location.href = r.checkoutUrl;
        } catch (er) { setErr(er); setBusy(false); }
      }}>
        <Field label="Tu nombre"><input className="input" required value={f.contributorName} onChange={(e) => setF({ ...f, contributorName: e.target.value })} /></Field>
        <Field label="Monto (CLP)" hint={`Mínimo ${formatCLP(min)}${gift.type === 'item' ? ` · máximo ${formatCLP(gift.remaining)}` : ''}`}>
          <input className="input" inputMode="numeric" required value={f.amountClp ? f.amountClp.toLocaleString('es-CL') : ''} onChange={(e) => setF({ ...f, amountClp: Number(e.target.value.replace(/\D/g, '') || 0) })} />
        </Field>
        <Field label="Mensaje (opcional)"><textarea className="input" rows={3} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
        <ErrorText error={err} />
      </form>
    </Modal>
  );
}
