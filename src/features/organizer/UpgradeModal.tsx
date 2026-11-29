import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { onPlanLimit, type ApiError } from '../../lib/api';
import { Modal } from '../../components/ui';

/** Modal de upgrade único: se abre ante cualquier 402 PLAN_LIMIT del servidor. */
export function UpgradeModalHost() {
  const [err, setErr] = useState<ApiError | null>(null);
  const loc = useLocation();
  useEffect(() => onPlanLimit(setErr), []);
  const eventId = /\/app\/e\/([^/]+)/.exec(loc.pathname)?.[1];
  const isEvents = err?.body.key === 'max_events';
  return (
    <Modal top open={!!err} onClose={() => setErr(null)} title="Llegaste al límite de tu plan" footer={<>
      <button className="btn-secondary" onClick={() => setErr(null)}>Ahora no</button>
      {eventId && !isEvents && <Link className="btn-primary" to={`/app/e/${eventId}/plan`} onClick={() => setErr(null)}>Mejorar a Pro</Link>}
    </>}>
      <div className="space-y-2 text-sm text-stone-600" data-testid="upgrade-modal">
        <p>{err?.message}</p>
        {err?.body.limit !== undefined && err.body.limit > 0 && <p>Uso actual: <strong>{err.body.current}</strong> de <strong>{err.body.limit}</strong>.</p>}
        {isEvents && <p>Archiva un evento o suscríbete a <strong>Planner</strong> para gestionar varios eventos a la vez.</p>}
        {!isEvents && <p>Con <strong>Pro</strong> tienes invitados ilimitados, mesas, lista de regalos, abonos, recordatorios, check-in con QR y más.</p>}
      </div>
    </Modal>
  );
}
