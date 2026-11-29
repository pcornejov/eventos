import { z } from 'zod';

// Montos CLP siempre enteros no negativos.
export const clp = z.number().int().nonnegative();
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}(T.*)?$/, 'Fecha inválida');

export const roleSchema = z.enum(['organizer', 'provider', 'admin']);
export type Role = z.infer<typeof roleSchema>;

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email inválido'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(200),
  name: z.string().trim().min(2, 'Ingresa tu nombre').max(120),
  role: z.enum(['organizer', 'provider']).default('organizer'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email inválido'),
  password: z.string().min(1, 'Ingresa tu contraseña'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  impersonatorId?: string | null;
}

export interface ApiErrorBody {
  error: string;
  code?: string;
  message?: string;
  limit?: number;
  current?: number;
  issues?: unknown;
}
