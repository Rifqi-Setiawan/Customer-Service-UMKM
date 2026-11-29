import { z } from 'zod';

/** Bentuk error yang sama untuk semua service, supaya klien cukup menangani satu format. */
export const errorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
  }),
});

export type ErrorBody = z.infer<typeof errorBodySchema>;
