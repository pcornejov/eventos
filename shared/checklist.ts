import type { EventType } from './schemas';

/** Plantilla de checklist: `days` = días ANTES del evento (0 = el mismo día, negativo = después). */
export interface ChecklistTemplateItem { title: string; days: number; category: string }

const wedding: ChecklistTemplateItem[] = [
  { title: 'Definir presupuesto general', days: 365, category: 'Planificación' },
  { title: 'Armar lista preliminar de invitados', days: 330, category: 'Invitados' },
  { title: 'Reservar lugar de la celebración', days: 300, category: 'Proveedores' },
  { title: 'Reservar fecha en el Registro Civil / iglesia', days: 280, category: 'Trámites' },
  { title: 'Contratar banquetería', days: 270, category: 'Proveedores' },
  { title: 'Contratar fotografía y video', days: 240, category: 'Proveedores' },
  { title: 'Contratar música / DJ', days: 210, category: 'Proveedores' },
  { title: 'Elegir vestido y traje', days: 180, category: 'Vestuario' },
  { title: 'Crear lista de regalos', days: 150, category: 'Regalos' },
  { title: 'Enviar invitaciones', days: 90, category: 'Invitados' },
  { title: 'Degustación del menú', days: 75, category: 'Proveedores' },
  { title: 'Recordatorio a invitados pendientes', days: 45, category: 'Invitados' },
  { title: 'Cerrar lista de confirmados', days: 30, category: 'Invitados' },
  { title: 'Armar plano de mesas', days: 21, category: 'Invitados' },
  { title: 'Pagar saldos a proveedores', days: 14, category: 'Presupuesto' },
  { title: 'Prueba final de vestuario', days: 10, category: 'Vestuario' },
  { title: 'Confirmar horarios con proveedores', days: 7, category: 'Proveedores' },
  { title: 'Preparar check-in de invitados', days: 2, category: 'Día del evento' },
  { title: '¡Disfrutar!', days: 0, category: 'Día del evento' },
  { title: 'Enviar agradecimientos', days: -14, category: 'Después' },
];

const birthday: ChecklistTemplateItem[] = [
  { title: 'Definir presupuesto', days: 60, category: 'Planificación' },
  { title: 'Lista de invitados', days: 50, category: 'Invitados' },
  { title: 'Reservar lugar', days: 45, category: 'Proveedores' },
  { title: 'Contratar comida y bebidas', days: 30, category: 'Proveedores' },
  { title: 'Enviar invitaciones', days: 21, category: 'Invitados' },
  { title: 'Torta y decoración', days: 10, category: 'Proveedores' },
  { title: 'Recordatorio a pendientes', days: 7, category: 'Invitados' },
  { title: 'Playlist', days: 3, category: 'Música' },
  { title: '¡Celebrar!', days: 0, category: 'Día del evento' },
];

const baptism: ChecklistTemplateItem[] = [
  { title: 'Reservar parroquia y fecha', days: 90, category: 'Trámites' },
  { title: 'Elegir padrinos', days: 80, category: 'Planificación' },
  { title: 'Charla prebautismal', days: 45, category: 'Trámites' },
  { title: 'Reservar lugar del almuerzo', days: 40, category: 'Proveedores' },
  { title: 'Enviar invitaciones', days: 30, category: 'Invitados' },
  { title: 'Ropa del bautizo', days: 20, category: 'Vestuario' },
  { title: 'Recuerdos para invitados', days: 10, category: 'Detalles' },
  { title: 'Día del bautizo', days: 0, category: 'Día del evento' },
];

const corporate: ChecklistTemplateItem[] = [
  { title: 'Objetivos y presupuesto aprobados', days: 90, category: 'Planificación' },
  { title: 'Reservar venue', days: 75, category: 'Proveedores' },
  { title: 'Catering y audiovisual', days: 60, category: 'Proveedores' },
  { title: 'Invitaciones y registro', days: 45, category: 'Invitados' },
  { title: 'Agenda y expositores confirmados', days: 30, category: 'Contenido' },
  { title: 'Material gráfico y merchandising', days: 15, category: 'Marca' },
  { title: 'Ensayo técnico', days: 2, category: 'Día del evento' },
  { title: 'Evento', days: 0, category: 'Día del evento' },
  { title: 'Encuesta de satisfacción', days: -3, category: 'Después' },
];

export const CHECKLIST_TEMPLATES: Record<EventType, ChecklistTemplateItem[]> = {
  wedding,
  birthday,
  baptism,
  corporate,
  other: birthday,
};

export function dueDateFor(eventDateIso: string, daysBefore: number): string {
  const d = new Date(eventDateIso);
  d.setUTCDate(d.getUTCDate() - daysBefore);
  return d.toISOString();
}
