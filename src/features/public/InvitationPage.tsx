import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { InvitationView, type PublicInvitationData } from './InvitationView';
import { PageLoader } from '../../components/ui';

function readEmbedded(slug: string): PublicInvitationData | undefined {
  try {
    const el = document.getElementById('__INVITE__');
    if (!el?.textContent) return undefined;
    const d = JSON.parse(el.textContent) as PublicInvitationData;
    return d.event.slug === slug ? d : undefined;
  } catch {
    return undefined;
  }
}

export default function InvitationPage() {
  const { slug = '' } = useParams();
  const [sp] = useSearchParams();
  const token = sp.get('g');
  const q = useQuery({
    queryKey: ['invitation', slug, token],
    queryFn: () => api.get<PublicInvitationData>(`/api/public/invitations/${slug}${token ? `?g=${encodeURIComponent(token)}` : ''}`),
    initialData: () => readEmbedded(slug),
    staleTime: 30_000,
  });
  if (q.isLoading) return <PageLoader />;
  if (q.error || !q.data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-6 text-center">
        
        <h1 className="mt-2 font-display text-2xl">{q.error instanceof ApiError && q.error.status === 404 ? 'Invitación no encontrada' : 'No pudimos cargar la invitación'}</h1>
      </div>
    );
  }
  return (
    <InvitationView data={q.data}>
      {q.data.group ? <RsvpForm data={q.data} onDone={() => q.refetch()} /> : q.data.groupTokenInvalid ? (
        <p className="mt-6 rounded-xl bg-amber-50 p-4 text-center text-sm text-amber-800">Este link de confirmación no es válido. Pídele a los anfitriones tu link personal.</p>
      ) : null}
    </InvitationView>
  );
}

function RsvpForm({ data, onDone }: { data: PublicInvitationData; onDone: () => void }) {
  const g = data.group!;
  const primary = data.invitation.primaryColor || data.template?.config.primaryColor || '#9f1239';
  const [status, setStatus] = useState<Record<string, 'yes' | 'no' | 'maybe'>>(() =>
    Object.fromEntries(g.guests.map((x) => [x.id, (x.rsvpStatus === 'pending' ? 'yes' : x.rsvpStatus) as 'yes' | 'no' | 'maybe'])),
  );
  const [companions, setCompanions] = useState<{ fullName: string; isChild: boolean }[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(g.guests.some((x) => x.rsvpStatus !== 'pending'));
  const freeSeats = g.maxSeats - g.guests.length - companions.length;
  const yesCount = Object.values(status).filter((s) => s === 'yes').length + companions.length;

  if (done) {
    return (
      <section className="mt-6 rounded-3xl bg-white p-6 text-center text-ink shadow-xl" aria-live="polite">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl text-white" style={{ background: primary }} aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M5 12l5 5L20 7" /></svg></div>
        <h2 className="mt-3 font-display text-2xl font-extrabold" data-testid="rsvp-done">¡Gracias, {g.name}!</h2>
        <p className="mt-1 text-sm text-stone-600">Tu respuesta quedó registrada.</p>
        <ul className="mt-3 text-sm">{g.guests.map((x) => <li key={x.id}>{x.fullName}: {x.rsvpStatus === 'yes' ? 'asiste ✅' : x.rsvpStatus === 'no' ? 'no asiste' : x.rsvpStatus === 'maybe' ? 'tal vez' : 'pendiente'}</li>)}</ul>
        <button className="mt-4 text-sm underline" style={{ color: primary }} onClick={() => setDone(false)}>Cambiar mi respuesta</button>
      </section>
    );
  }

  return (
    <section className="mt-6 rounded-3xl bg-white p-6 text-ink shadow-xl sm:p-8" aria-labelledby="rsvp-title">
      <h2 id="rsvp-title" className="font-display text-3xl font-extrabold tracking-tight">Confirma tu asistencia</h2>
      <p className="text-sm text-stone-600">Invitación para <strong>{g.name}</strong> · {g.maxSeats} {g.maxSeats === 1 ? 'cupo' : 'cupos'}</p>
      <form
        className="mt-4 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setSending(true);
          setError(null);
          try {
            await api.post(`/api/public/rsvp/${g.token}`, {
              attendees: Object.entries(status).map(([guestId, s]) => ({ guestId, status: s })),
              companions: companions.filter((c) => c.fullName.trim()),
              answers: Object.entries(answers).filter(([, v]) => v !== '').map(([questionId, answer]) => ({ questionId, answer })),
            });
            onDone();
            setDone(true);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'No pudimos guardar tu respuesta');
          } finally {
            setSending(false);
          }
        }}
      >
        {g.guests.map((x) => (
          <fieldset key={x.id} className="rounded-2xl border-2 border-black/5 p-4">
            <legend className="px-1 font-medium">{x.fullName}</legend>
            <div className="flex flex-wrap gap-2">
              {([['yes', 'Asistiré'], ['no', 'No podré'], ['maybe', 'Tal vez']] as const).map(([v, l]) => (
                <label key={v} className={`cursor-pointer rounded-full border-2 px-4 py-2 text-sm font-semibold ${status[x.id] === v ? 'text-white' : 'border-black/10'}`} style={status[x.id] === v ? { background: primary, borderColor: primary } : undefined}>
                  <input type="radio" className="sr-only" name={`s-${x.id}`} value={v} checked={status[x.id] === v} onChange={() => setStatus({ ...status, [x.id]: v })} />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        {companions.map((c, i) => (
          <div key={i} className="flex gap-2">
            <input className="input" placeholder="Nombre del acompañante" value={c.fullName} onChange={(e) => setCompanions(companions.map((x, j) => (j === i ? { ...x, fullName: e.target.value } : x)))} aria-label={`Acompañante ${i + 1}`} />
            <button type="button" className="btn-ghost" onClick={() => setCompanions(companions.filter((_, j) => j !== i))} aria-label="Quitar">✕</button>
          </div>
        ))}
        {freeSeats > 0 && (
          <button type="button" className="text-sm font-medium underline" style={{ color: primary }} onClick={() => setCompanions([...companions, { fullName: '', isChild: false }])}>
            + Agregar acompañante ({freeSeats} {freeSeats === 1 ? 'cupo disponible' : 'cupos disponibles'})
          </button>
        )}
        {data.questions.map((qq) => (
          <label key={qq.id} className="block">
            <span className="label">{qq.label}</span>
            {qq.type === 'bool' ? (
              <select className="input" value={answers[qq.id] ?? ''} onChange={(e) => setAnswers({ ...answers, [qq.id]: e.target.value })}>
                <option value="">—</option><option value="Sí">Sí</option><option value="No">No</option>
              </select>
            ) : qq.type === 'select' ? (
              <select className="input" value={answers[qq.id] ?? ''} onChange={(e) => setAnswers({ ...answers, [qq.id]: e.target.value })}>
                <option value="">—</option>{qq.options.map((o) => <option key={o}>{o}</option>)}
              </select>
            ) : (
              <input className="input" value={answers[qq.id] ?? ''} onChange={(e) => setAnswers({ ...answers, [qq.id]: e.target.value })} />
            )}
          </label>
        ))}
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="w-full rounded-full py-4 text-base font-bold text-white disabled:opacity-50" style={{ background: primary }} disabled={sending}>
          {sending ? 'Enviando…' : `Enviar respuesta (${yesCount} ${yesCount === 1 ? 'asiste' : 'asisten'})`}
        </button>
      </form>
    </section>
  );
}
