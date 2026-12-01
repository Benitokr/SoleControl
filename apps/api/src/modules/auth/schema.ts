import { z } from 'zod';

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
  portal: z.enum(['superadmin', 'management', 'sales', 'inventory', 'accounts']).optional(),
});

export const RegisterSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  phone: z
    .string()
    .trim()
    .refine(
      (v) => !/[a-zA-Z]/.test(v) && v.replace(/\D/g, '').length >= 10 && v.replace(/\D/g, '').length <= 15,
      'Phone number must contain 10–15 digits and no letters'
    ),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const RegisterAdminSchema = RegisterSchema.extend({
  authorizerEmail: z.string().trim().toLowerCase().email('Enter authorizing Super Admin email').optional(),
  authorizerPassword: z.string().min(1, 'Authorizing Super Admin password is required').optional(),
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
});

export const RefreshSchema = z.object({
  sessionId: z.string().optional(),
});
