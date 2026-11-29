import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DndContext } from '@dnd-kit/core';
import { GuestAssignRow, type PlanGuest, type PlanTable } from '../../src/features/organizer/tables/GuestAssignRow';
import { seatingWarnings } from '../../shared/seating';

const tables: PlanTable[] = [
  { id: 't1', name: 'Mesa 1', shape: 'round', capacity: 2, x: 0, y: 0, rotation: 0 },
  { id: 't2', name: 'Mesa 2', shape: 'rect', capacity: 8, x: 0, y: 0, rotation: 0 },
];
const guest: PlanGuest = { id: 'g1', fullName: 'Ana Rojas', tableId: null, groupName: 'Familia Rojas', isChild: false, diet: 'Vegana' };

function setup(occupancy: Record<string, number>, g = guest) {
  const onAssign = vi.fn();
  render(<DndContext><ul><GuestAssignRow guest={g} tables={tables} occupancy={occupancy} onAssign={onAssign} /></ul></DndContext>);
  return onAssign;
}

describe('GuestAssignRow', () => {
  it('asigna el invitado a la mesa elegida', async () => {
    const onAssign = setup({ t1: 0, t2: 3 });
    await userEvent.selectOptions(screen.getByLabelText('Mesa de Ana Rojas'), 't2');
    expect(onAssign).toHaveBeenCalledWith('g1', 't2');
  });

  it('deshabilita mesas completas y muestra la ocupación', () => {
    setup({ t1: 2, t2: 3 });
    const full = screen.getByRole('option', { name: /Mesa 1 \(2\/2\) · completa/ }) as HTMLOptionElement;
    expect(full.disabled).toBe(true);
    expect((screen.getByRole('option', { name: 'Mesa 2 (3/8)' }) as HTMLOptionElement).disabled).toBe(false);
  });

  it('la mesa actual no aparece bloqueada aunque esté completa, y se puede quitar', async () => {
    const onAssign = setup({ t1: 2 }, { ...guest, tableId: 't1' });
    expect((screen.getByRole('option', { name: 'Mesa 1 (2/2)' }) as HTMLOptionElement).disabled).toBe(false);
    await userEvent.selectOptions(screen.getByLabelText('Mesa de Ana Rojas'), '');
    expect(onAssign).toHaveBeenCalledWith('g1', null);
  });

  it('expone un handle de arrastre accesible', () => {
    setup({});
    expect(screen.getByRole('button', { name: 'Arrastrar a Ana Rojas' })).toBeInTheDocument();
    expect(screen.getByText('Familia Rojas · Vegana')).toBeInTheDocument();
  });
});

describe('seatingWarnings', () => {
  it('detecta reglas incumplidas', () => {
    const gs = [
      { id: 'a', fullName: 'A', tableId: 't1' }, { id: 'b', fullName: 'B', tableId: 't2' },
      { id: 'c', fullName: 'C', tableId: 't1' }, { id: 'd', fullName: 'D', tableId: 't1' }, { id: 'e', fullName: 'E', tableId: null },
    ];
    const w = seatingWarnings(gs, tables, [
      { id: 'r1', guestAId: 'a', guestBId: 'b', rule: 'together' },
      { id: 'r2', guestAId: 'c', guestBId: 'd', rule: 'apart' },
      { id: 'r3', guestAId: 'a', guestBId: 'e', rule: 'together' },
    ]);
    expect(w.map((x) => x.ruleId)).toEqual(['r1', 'r2']);
  });
});
