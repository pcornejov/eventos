import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import { Badge, ErrorText, Field, PageHeader, SkeletonRows } from '../../../components/ui';
import { useEventId, usePlan } from '../EventContext';
import { FeatureGate } from '../FeatureGate';
import { useAuth } from '../../../lib/auth';

interface Data { members: { userId: string; email: string; name: string; role: 'owner' | 'collaborator' | 'viewer' }[]; invites: { id: string; email: string; role: string }[]; myRole: string }
const ROLE_LABELS = { owner: 'Dueño/a', collaborator: 'Puede editar', viewer: 'Solo lectura' } as const;

export default function Members() {
  return (
    <FeatureGate feature="feature_collaborators" description="Invita a tu pareja, familia o wedding planner a organizar contigo, con permisos de edición o solo lectura.">
      <MembersInner />
    </FeatureGate>
  );
}

function MembersInner() {
  const eventId = useEventId();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { canWrite } = usePlan();
  const base = `/api/app/events/${eventId}/members`;
  const q = useQuery({ queryKey: ['members', eventId], queryFn: () => api.get<Data>(base) });
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'collaborator' | 'viewer'>('collaborator');
  const [notice, setNotice] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['members', eventId] });
  const invite = useMutation({
    mutationFn: () => api.post<{ status: string }>(base, { email, role }),
    onSuccess: (r) => { setNotice(r.status === 'added' ? `${email} ya tiene acceso.` : `Invitación guardada: cuando ${email} cree su cuenta tendrá acceso automáticamente.`); setEmail(''); refresh(); },
  });
  const update = useMutation({ mutationFn: ({ userId, role }: { userId: string; role: string }) => api.patch(`${base}/${userId}`, { role }), onSuccess: refresh });
  const remove = useMutation({ mutationFn: (userId: string) => api.del(`${base}/${userId}`), onSuccess: refresh });
  const cancelInvite = useMutation({ mutationFn: (id: string) => api.del(`${base}/invites/${id}`), onSuccess: refresh });
  const isOwner = q.data?.myRole === 'owner';
  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Colaboradores" subtitle="Organiza en equipo: cada persona entra con su propia cuenta." />
      {isOwner && canWrite && (
        <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); invite.mutate(); }}>
          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <Field label="Email"><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="pareja@correo.cl" /></Field>
            <Field label="Permiso"><select className="input" value={role} onChange={(e) => setRole(e.target.value as 'collaborator' | 'viewer')}><option value="collaborator">Puede editar</option><option value="viewer">Solo lectura</option></select></Field>
          </div>
          {notice && <p className="text-sm text-emerald-700" role="status">{notice}</p>}
          <ErrorText error={invite.error} />
          <div className="flex justify-end"><button className="btn-primary" disabled={invite.isPending}>Invitar</button></div>
        </form>
      )}
      {q.isLoading ? <SkeletonRows rows={3} /> : (
        <ul className="card divide-y divide-stone-100 p-0">
          {q.data?.members.map((m) => (
            <li key={m.userId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div><div className="font-medium">{m.name} {m.userId === user?.id && <span className="text-xs text-stone-500">(tú)</span>}</div><div className="text-xs text-stone-500">{m.email}</div></div>
              {m.role === 'owner' || !isOwner ? <Badge tone={m.role === 'owner' ? 'brand' : 'stone'}>{ROLE_LABELS[m.role]}</Badge> : (
                <div className="flex gap-2">
                  <select className="input w-36 py-1" value={m.role} onChange={(e) => update.mutate({ userId: m.userId, role: e.target.value })} aria-label={`Permiso de ${m.email}`}><option value="collaborator">Puede editar</option><option value="viewer">Solo lectura</option></select>
                  <button className="btn-ghost btn-sm" onClick={() => remove.mutate(m.userId)}>Quitar</button>
                </div>
              )}
            </li>
          ))}
          {q.data?.invites.map((i) => (
            <li key={i.id} className="flex items-center justify-between px-4 py-3">
              <div><div className="font-medium">{i.email}</div><div className="text-xs text-stone-500">Invitación pendiente · {i.role === 'viewer' ? 'Solo lectura' : 'Puede editar'}</div></div>
              {isOwner && <button className="btn-ghost btn-sm" onClick={() => cancelInvite.mutate(i.id)}>Cancelar</button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
