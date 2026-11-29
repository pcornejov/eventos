import { useEffect, useState } from 'react';
import { onPlanLimit, type ApiError } from '../../lib/api';
import { Modal } from '../../components/ui';

export function UpgradeModalHost() {
  const [err, setErr] = useState<ApiError | null>(null);
  useEffect(() => onPlanLimit(setErr), []);
  return (
    <Modal open={!!err} onClose={() => setErr(null)} title="Llegaste al límite de tu plan" footer={<button className="btn-secondary" onClick={() => setErr(null)}>Cerrar</button>}>
      <p className="text-sm text-stone-600">{err?.message}</p>
    </Modal>
  );
}
