import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../lib/api';
import { Badge, ErrorText, PageLoader } from '../../components/ui';
import { formatDateTime } from '../../lib/format';
import { QrCode } from './QrCode';
import { Icon } from '../../components/brand/Icon';
import { LockedCard } from './FeatureGate';

interface Overview { event: { id: string; title: string; slug: string; date: string }; stats: { confirmed: number; arrived: number; total: number }; recent: { id: string; fullName: string; checkedInAt: string; groupName: string | null }[]; groups: { id: string; name: string; token: string; maxSeats: number }[] }
interface Lookup { group: { id: string; name: string; maxSeats: number }; guests: { id: string; fullName: string; rsvpStatus: string; checkedInAt: string | null; isChild: boolean }[] }

/** Escáner con la cámara: lee frames en un canvas y decodifica con jsQR. */
function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<{ code: string; at: number } | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    (async () => {
      try {
        const { default: jsQR } = await import('jsqr');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        const v = videoRef.current!;
        v.srcObject = stream;
        await v.play();
        const tick = () => {
          if (stopped) return;
          if (v.readyState === v.HAVE_ENOUGH_DATA && ctx) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const res = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
            const now = Date.now();
            if (res?.data && (!last.current || last.current.code !== res.data || now - last.current.at > 4000)) {
              last.current = { code: res.data, at: now };
              navigator.vibrate?.(80);
              onCode(res.data);
            }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setError('No pudimos acceder a la cámara. Revisa los permisos o ingresa el código manualmente.');
      }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [onCode]);
  return (
    <div className="relative overflow-hidden rounded-2xl bg-black">
      <video ref={videoRef} className="aspect-square w-full object-cover" playsInline muted />
      <div className="pointer-events-none absolute inset-10 rounded-2xl border-4 border-white/70" />
      {error && <p className="absolute inset-x-0 bottom-0 bg-black/70 p-3 text-center text-sm text-white">{error}</p>}
    </div>
  );
}

export default function Checkin() {
  const { eventId = '' } = useParams();
  const qc = useQueryClient();
  const base = `/api/app/events/${eventId}/checkin`;
  const ov = useQuery({ queryKey: ['checkin', eventId], queryFn: () => api.get<Overview>(base), refetchInterval: 10_000, retry: false });
  const [tab, setTab] = useState<'scan' | 'qrs'>('scan');
  const [camera, setCamera] = useState(false);
  const [code, setCode] = useState('');
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<Lookup | null>(null);
  const [lookupErr, setLookupErr] = useState<unknown>(null);
  const lookup = useCallback(async (c: string) => {
    setLookupErr(null);
    try { setFound(await api.post<Lookup>(`${base}/lookup`, { code: c })); } catch (e) { setFound(null); setLookupErr(e); }
  }, [base]);
  const results = useQuery({ queryKey: ['checkin-search', eventId, search], queryFn: () => api.get<{ guests: { id: string; fullName: string; groupName: string | null; rsvpStatus: string; checkedInAt: string | null }[] }>(`${base}/search?q=${encodeURIComponent(search)}`), enabled: search.trim().length >= 2 });
  const mark = useMutation({
    mutationFn: (p: { guestIds: string[]; arrived: boolean }) => api.post(`${base}/mark`, p),
    onSuccess: (_r, p) => {
      qc.invalidateQueries({ queryKey: ['checkin', eventId] });
      qc.invalidateQueries({ queryKey: ['checkin-search', eventId] });
      if (found) setFound({ ...found, guests: found.guests.map((g) => (p.guestIds.includes(g.id) ? { ...g, checkedInAt: p.arrived ? new Date().toISOString() : null } : g)) });
    },
  });

  if (ov.isLoading) return <PageLoader />;
  if (ov.error instanceof ApiError && ov.error.status === 402) return <div className="p-6"><LockedCard title="Check-in con QR" eventId={eventId} /></div>;
  if (!ov.data) return <div className="p-6"><ErrorText error={ov.error} /></div>;
  const s = ov.data.stats;
  const origin = location.origin;
  return (
    <div className="min-h-screen bg-cream">
      <header className="no-print sticky top-0 z-10 flex items-center justify-between bg-ink px-4 py-3 text-white">
        <Link to={`/app/e/${eventId}`} className="text-sm opacity-80">← Panel</Link>
        <div className="truncate px-2 text-sm font-semibold">{ov.data.event.title}</div>
        <div className="text-sm font-semibold" data-testid="arrivals">{s.arrived}/{s.confirmed}</div>
      </header>
      <div className="no-print mx-auto flex max-w-lg gap-2 px-4 pt-4">
        <button className={tab === 'scan' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setTab('scan')}>Escanear</button>
        <button className={tab === 'qrs' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setTab('qrs')}>QRs por grupo</button>
      </div>
      {tab === 'scan' ? (
        <main className="mx-auto max-w-lg space-y-4 p-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-3xl bg-lime p-4 text-brand-700"><div className="font-display text-4xl font-extrabold">{s.arrived}</div><div className="text-xs font-semibold">Llegaron</div></div>
            <div className="rounded-3xl bg-white p-4"><div className="font-display text-4xl font-extrabold text-brand-700">{Math.max(0, s.confirmed - s.arrived)}</div><div className="text-xs text-muted">Por llegar</div></div>
            <div className="rounded-3xl bg-brand-700 p-4 text-white"><div className="font-display text-4xl font-extrabold text-lime">{s.confirmed}</div><div className="text-xs text-muted">Confirmados</div></div>
          </div>
          {camera ? <Scanner onCode={lookup} /> : <button className="btn-primary w-full py-5 text-lg" onClick={() => setCamera(true)}><Icon name="camera" /> Abrir cámara</button>}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) lookup(code.trim()); }}>
            <input className="input" placeholder="Código o link de la invitación" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Código de invitación" />
            <button className="btn-secondary">Buscar</button>
          </form>
          <ErrorText error={lookupErr} />
          {found && (
            <section className="rounded-2xl bg-white p-4 shadow" aria-live="polite" data-testid="checkin-group">
              <div className="mb-2 flex items-center justify-between"><h2 className="font-display text-2xl font-extrabold text-brand-700">{found.group.name}</h2><span className="text-sm text-muted">{found.guests.filter((g) => g.checkedInAt).length}/{found.guests.length}</span></div>
              <ul className="divide-y divide-brand-700/5">
                {found.guests.map((g) => (
                  <li key={g.id} className="flex items-center justify-between py-2">
                    <span>{g.fullName} {g.rsvpStatus !== 'yes' && <Badge tone="amber">{g.rsvpStatus === 'no' ? 'Dijo que no' : 'Sin confirmar'}</Badge>}</span>
                    <button className={g.checkedInAt ? 'btn-secondary btn-sm' : 'btn-lime btn-sm'} onClick={() => mark.mutate({ guestIds: [g.id], arrived: !g.checkedInAt })}>{g.checkedInAt ? 'Deshacer' : 'Llegó'}</button>
                  </li>
                ))}
              </ul>
              {found.guests.some((g) => !g.checkedInAt) && (
                <button className="btn-lime mt-3 w-full py-3.5" onClick={() => mark.mutate({ guestIds: found.guests.filter((g) => !g.checkedInAt).map((g) => g.id), arrived: true })}>Marcar llegada de todo el grupo</button>
              )}
            </section>
          )}
          <div className="rounded-2xl bg-white p-4">
            <input className="input" placeholder="Buscar invitado por nombre…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar invitado por nombre" />
            <ul className="mt-2 divide-y divide-brand-700/5">
              {results.data?.guests.map((g) => (
                <li key={g.id} className="flex items-center justify-between py-2 text-sm">
                  <span>{g.fullName}<span className="block text-xs text-muted">{g.groupName}</span></span>
                  <button className={g.checkedInAt ? 'btn-secondary btn-sm' : 'btn-lime btn-sm'} onClick={() => mark.mutate({ guestIds: [g.id], arrived: !g.checkedInAt })}>{g.checkedInAt ? 'Deshacer' : 'Llegó'}</button>
                </li>
              ))}
            </ul>
          </div>
          {ov.data.recent.length > 0 && (
            <div className="rounded-2xl bg-white p-4">
              <h2 className="mb-2 font-display text-lg font-extrabold text-brand-700">Últimas llegadas</h2>
              <ul className="space-y-1 text-sm">{ov.data.recent.map((r) => <li key={r.id} className="flex justify-between"><span>{r.fullName}</span><span className="text-xs text-muted">{formatDateTime(r.checkedInAt)}</span></li>)}</ul>
            </div>
          )}
        </main>
      ) : (
        <main className="mx-auto max-w-5xl p-4">
          <div className="no-print mb-3 flex justify-end"><button className="btn-primary" onClick={() => window.print()}>Imprimir QRs</button></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {ov.data.groups.map((g) => (
              <div key={g.id} className="flex break-inside-avoid flex-col items-center rounded-xl bg-white p-3 text-center">
                <QrCode value={`${origin}/i/${ov.data!.event.slug}?g=${g.token}`} label={g.name} size={140} />
                <div className="mt-2 text-sm font-semibold">{g.name}</div>
                <div className="text-xs text-muted">{g.maxSeats} {g.maxSeats === 1 ? 'persona' : 'personas'}</div>
              </div>
            ))}
          </div>
        </main>
      )}
    </div>
  );
}
