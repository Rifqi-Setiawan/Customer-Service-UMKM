import { z } from 'zod';

export const healthReportSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.string(),
  version: z.string(),
  checks: z.record(z.string(), z.enum(['up', 'down'])),
});

export type HealthReport = z.infer<typeof healthReportSchema>;
