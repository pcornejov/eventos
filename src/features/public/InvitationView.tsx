import { useEffect, useState, type ReactNode } from 'react';
import type { InvitationContent } from '@shared/schemas';

export interface PublicInvitationData {
  event: { title: string; type: string; date: string; slug: string; venueName: string | null; venueAddress: string | null; lat: number | null; lng: number | null; coverUrl: string | null };
  invitation: InvitationContent;
  template: { name: string; config: Record<string, string> } | null;
  giftsEnabled: boolean;
  group: { name: string; token: string; maxSeats: number; guests: { id: string; fullName: string; rsvpStatus: string; isChild: boolean }[] } | null;
  groupTokenInvalid: boolean;
  questions: { id: string; label: string; type: 'text' | 'select' | 'bool'; options: string[] }[];
}

const TZ = 'America/Santiago';

function useCountdown(iso: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const ms = Math.max(0, new Date(iso).getTime() - now);
  return { days: Math.floor(ms / 86400_000), hours: Math.floor((ms % 86400_000) / 3600_000), minutes: Math.floor((ms % 3600_000) / 60_000), done: ms === 0 };
}

/** Render de la invitación; se usa en la página pública y en la vista previa del editor. */
export function InvitationView({ data, children, preview }: { data: PublicInvitationData; children?: ReactNode; preview?: boolean }) {
  const cfg = data.template?.config ?? {};
  const inv = data.invitation;
  const primary = inv.primaryColor || cfg.primaryColor || '#3b0d55';
  const accent = inv.accentColor || cfg.accentColor || '#e4f72a';
  const bg = cfg.background || '#fbf1e7';
  const dark = cfg.layout === 'night';
  const serif = (cfg.font ?? 'sans') === 'serif';
  const cd = useCountdown(data.event.date);
  const date = new Date(data.event.date);
  const mapsUrl = data.event.lat && data.event.lng
    ? `https://www.google.com/maps/search/?api=1&query=${data.event.lat},${data.event.lng}`
    : data.event.venueAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.event.venueAddress)}` : null;
  const headline = inv.headline || data.event.title;
  // Plantillas sans = invitación tipo póster; serif = elegante (matrimonio clásico).
  const poster = !serif;
  return (
    <div style={{ background: bg, color: dark ? '#f5f5f4' : '#1c1917' }} className="min-h-full font-sans">
      {poster ? (
        <header
          className="relative overflow-hidden px-5 pb-16 pt-10 text-white sm:px-10 sm:pb-24 sm:pt-16"
          style={{
            background: data.event.coverUrl
              ? `linear-gradient(180deg, rgba(0,0,0,0.15), ${primary}ee), url(${data.event.coverUrl}) center/cover`
              : `radial-gradient(circle at 92% 8%, ${accent} 0 14%, transparent 14.5%), radial-gradient(circle at 76% 30%, #ff6b9a 0 6%, transparent 6.5%), radial-gradient(circle at 96% 96%, #f1b8ec 0 9%, transparent 9.5%), ${primary}`,
          }}
        >
          <div className="mx-auto max-w-2xl">
            <span className="inline-block rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold backdrop-blur">{inv.hosts || 'Te invitan'}</span>
            <h1 className="font-display-tight mt-24 text-[56px] uppercase sm:mt-32 sm:text-[88px]" style={{ textShadow: '0 2px 24px rgba(0,0,0,0.12)' }}>{headline}</h1>
            <p className="mt-5 text-lg font-semibold first-letter:uppercase">{new Intl.DateTimeFormat('es-CL', { timeZone: TZ, dateStyle: 'full' }).format(date)} · {new Intl.DateTimeFormat('es-CL', { timeZone: TZ, timeStyle: 'short' }).format(date)} hrs</p>
          {!cd.done && (
            <div className={`mt-6 flex gap-3 ${poster ? '' : 'justify-center'}`} aria-label="Cuenta regresiva">
              {[[cd.days, 'días'], [cd.hours, 'horas'], [cd.minutes, 'min']].map(([n, l]) => (
                <div key={l as string} className="w-20 rounded-2xl py-3 text-center" style={{ background: poster ? 'rgba(255,255,255,0.14)' : accent, color: poster ? '#ffffff' : dark ? '#1c1917' : primary }}>
                  <div className="font-display text-3xl font-extrabold">{String(n).padStart(2, '0')}</div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider">{l}</div>
                </div>
              ))}
            </div>
          )}
          </div>
        </header>
      ) : (
        <header className="relative overflow-hidden">
          {data.event.coverUrl ? (
            <img src={data.event.coverUrl} alt="" className="h-64 w-full object-cover sm:h-96" width={1200} height={600} fetchPriority="high" />
          ) : (
            <div className="h-40 w-full sm:h-56" style={{ background: `linear-gradient(135deg, ${accent}, ${primary})` }} />
          )}
        </header>
      )}
      <main className={`relative z-10 mx-auto max-w-2xl px-4 pb-16 ${poster ? '-mt-8' : '-mt-16'}`}>
        {poster ? (
          inv.message && <section className="rounded-3xl bg-white p-6 text-lg leading-relaxed text-ink shadow-xl sm:p-8"><p className="whitespace-pre-line">{inv.message}</p></section>
        ) : (
        <section className="rounded-3xl p-6 text-center shadow-xl sm:p-10" style={{ background: dark ? '#1e1b4b' : '#ffffff' }}>
          {inv.hosts && <p className="text-sm uppercase tracking-[0.2em] opacity-70">{inv.hosts}</p>}
          <h1 className="mt-3 font-serif text-4xl sm:text-5xl" style={{ color: primary }}>{headline}</h1>
          <p className="mt-4 text-lg first-letter:uppercase">{new Intl.DateTimeFormat('es-CL', { timeZone: TZ, dateStyle: 'full' }).format(date)}</p>
          <p className="opacity-80">{new Intl.DateTimeFormat('es-CL', { timeZone: TZ, timeStyle: 'short' }).format(date)} hrs</p>
          {!cd.done && (
            <div className={`mt-6 flex gap-3 ${poster ? '' : 'justify-center'}`} aria-label="Cuenta regresiva">
              {[[cd.days, 'días'], [cd.hours, 'horas'], [cd.minutes, 'min']].map(([n, l]) => (
                <div key={l as string} className="w-20 rounded-2xl py-3 text-center" style={{ background: poster ? 'rgba(255,255,255,0.14)' : accent, color: poster ? '#ffffff' : dark ? '#1c1917' : primary }}>
                  <div className="font-display text-3xl font-extrabold">{String(n).padStart(2, '0')}</div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider">{l}</div>
                </div>
              ))}
            </div>
          )}
          {inv.message && <p className="mx-auto mt-6 max-w-prose whitespace-pre-line leading-relaxed opacity-90">{inv.message}</p>}
        </section>
        )}

        <section className="mt-6 grid gap-4 sm:grid-cols-2">
          {(data.event.venueName || data.event.venueAddress) && (
            <div className="rounded-3xl p-5" style={{ background: dark ? '#1e1b4b' : '#ffffff' }}>
              <h2 className="text-sm font-semibold uppercase tracking-wide opacity-70">Dónde</h2>
              <p className="mt-1 text-lg font-medium">{data.event.venueName}</p>
              <p className="text-sm opacity-80">{data.event.venueAddress}</p>
              {inv.showMap !== false && mapsUrl && <a className="mt-3 inline-block text-sm font-medium underline" style={{ color: primary }} href={mapsUrl} target="_blank" rel="noreferrer">Cómo llegar ↗</a>}
            </div>
          )}
          {inv.dressCode && (
            <div className="rounded-3xl p-5" style={{ background: dark ? '#1e1b4b' : '#ffffff' }}>
              <h2 className="text-sm font-semibold uppercase tracking-wide opacity-70">Código de vestimenta</h2>
              <p className="mt-1 text-lg font-medium">{inv.dressCode}</p>
            </div>
          )}
        </section>

        {inv.itinerary && inv.itinerary.length > 0 && (
          <section className="mt-6 rounded-2xl p-5" style={{ background: dark ? '#1e1b4b' : '#ffffff' }}>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide opacity-70">Itinerario</h2>
            <ol className="space-y-2">
              {inv.itinerary.map((it, i) => (
                <li key={i} className="flex gap-4"><span className="w-14 font-semibold" style={{ color: primary }}>{it.time}</span><span>{it.title}</span></li>
              ))}
            </ol>
          </section>
        )}

        {inv.musicUrl && !preview && (
          <p className="mt-6 text-center text-sm"><a className="underline" href={inv.musicUrl} target="_blank" rel="noreferrer" style={{ color: primary }}>🎵 Escucha nuestra canción</a></p>
        )}

        {children}

        {data.giftsEnabled && (
          <p className="mt-8 text-center">
            <a href={`/r/${data.event.slug}`} className="inline-block rounded-full px-7 py-3.5 font-bold text-white" style={{ background: primary }}>Ver lista de regalos</a>
          </p>
        )}
        <footer className="mt-12 text-center text-xs opacity-70">{inv.brandName ? `Organizado por ${inv.brandName}` : <>Invitación creada con <a href="/" className="font-semibold underline">Party Pass</a></>}</footer>
      </main>
    </div>
  );
}
