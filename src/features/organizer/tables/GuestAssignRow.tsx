import { useDraggable } from '@dnd-kit/core';

export interface PlanGuest { id: string; fullName: string; tableId: string | null; groupName: string | null; isChild: boolean; diet: string | null }
export interface PlanTable { id: string; name: string; shape: 'round' | 'rect'; capacity: number; x: number; y: number; rotation: number }

/**
 * Fila de invitado asignable: se puede arrastrar a una mesa o, de forma
 * accesible (teclado / móvil), elegir la mesa en el selector.
 */
export function GuestAssignRow({ guest, tables, occupancy, onAssign, warn }: {
  guest: PlanGuest;
  tables: PlanTable[];
  occupancy: Record<string, number>;
  onAssign: (guestId: string, tableId: string | null) => void;
  warn?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `guest:${guest.id}`, data: { type: 'guest', guestId: guest.id } });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 50 } : undefined;
  return (
    <li ref={setNodeRef} style={style} className={`flex items-center gap-2 rounded-2xl border-2 bg-white px-2.5 py-2 text-sm shadow-sm ${isDragging ? 'opacity-70 ring-2 ring-lime' : ''} ${warn ? 'border-coral' : 'border-brand-700/10'}`} data-testid={`guest-row-${guest.id}`}>
      <button type="button" className="cursor-grab touch-none text-brand-700/50" aria-label={`Arrastrar a ${guest.fullName}`} {...listeners} {...attributes}>⠿</button>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{guest.fullName}{guest.isChild ? ' (niño/a)' : ''}</div>
        {(guest.groupName || guest.diet) && <div className="truncate text-xs text-muted">{[guest.groupName, guest.diet].filter(Boolean).join(' · ')}</div>}
      </div>
      <select
        className="w-28 rounded border border-brand-700/10 bg-white px-1 py-0.5 text-xs"
        aria-label={`Mesa de ${guest.fullName}`}
        value={guest.tableId ?? ''}
        onChange={(e) => onAssign(guest.id, e.target.value || null)}
      >
        <option value="">Sin mesa</option>
        {tables.map((t) => {
          const used = occupancy[t.id] ?? 0;
          const full = used >= t.capacity && guest.tableId !== t.id;
          return <option key={t.id} value={t.id} disabled={full}>{t.name} ({used}/{t.capacity}){full ? ' · completa' : ''}</option>;
        })}
      </select>
    </li>
  );
}
