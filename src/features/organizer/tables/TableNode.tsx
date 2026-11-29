import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { PlanGuest, PlanTable } from './GuestAssignRow';

export function TableNode({ table, seated, selected, onSelect, warnIds }: { table: PlanTable; seated: PlanGuest[]; selected: boolean; onSelect: () => void; warnIds: Set<string> }) {
  const drag = useDraggable({ id: `table:${table.id}`, data: { type: 'table', tableId: table.id } });
  const drop = useDroppable({ id: `drop:${table.id}`, data: { tableId: table.id } });
  const size = table.shape === 'round' ? Math.max(110, 70 + table.capacity * 8) : 0;
  const w = table.shape === 'rect' ? Math.max(160, table.capacity * 24) : size;
  const h = table.shape === 'rect' ? 96 : size;
  const full = seated.length >= table.capacity;
  const t = drag.transform;
  return (
    <div
      ref={(el) => { drag.setNodeRef(el); drop.setNodeRef(el); }}
      className="absolute select-none"
      style={{ left: table.x, top: table.y, width: w, height: h, transform: t ? `translate3d(${t.x}px, ${t.y}px, 0)` : undefined, zIndex: drag.isDragging ? 40 : selected ? 20 : 10 }}
      data-testid={`table-${table.name}`}
    >
      <div
        aria-label={`${table.name}: ${seated.length} de ${table.capacity}`}
        onClick={onSelect}
        onKeyDown={(e) => e.key === 'Enter' && onSelect()}
        {...drag.listeners}
        {...drag.attributes}
        className={`flex h-full w-full cursor-move flex-col items-center justify-center border-2 p-2 text-center shadow-sm transition ${table.shape === 'round' ? 'rounded-full' : 'rounded-xl'} ${drop.isOver ? (full ? 'border-red-500 bg-red-50' : 'border-emerald-500 bg-emerald-50') : selected ? 'border-brand-600 bg-brand-50' : 'border-stone-300 bg-white'}`}
        style={{ transform: `rotate(${table.rotation}deg)` }}
      >
        <div className="text-xs font-semibold">{table.name}</div>
        <div className={`text-xs ${full ? 'text-red-700' : 'text-stone-500'}`}>{seated.length}/{table.capacity}</div>
        <div className="mt-1 flex max-w-full flex-wrap justify-center gap-0.5" style={{ transform: `rotate(${-table.rotation}deg)` }}>
          {seated.slice(0, 12).map((g) => (
            <span key={g.id} title={g.fullName} className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-semibold ${warnIds.has(g.id) ? 'bg-amber-200 text-amber-900' : 'bg-stone-200 text-stone-700'}`}>
              {g.fullName.split(' ').map((p) => p[0]).slice(0, 2).join('')}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
