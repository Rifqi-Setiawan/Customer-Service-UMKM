import type { z } from 'zod';

/** Hanya menyimpan NAMA variabel. Nilainya bisa berupa rahasia, jadi tidak boleh ikut. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';

  constructor(readonly variables: string[]) {
    super(`Invalid or missing environment variables: ${variables.join(', ')}`);
  }
}

export function loadConfig<S extends z.ZodType>(
  schema: S,
  env: Record<string, string | undefined>,
): z.infer<S> {
  const result = schema.safeParse(env);
  if (result.success) return result.data;

  const names = result.error.issues.map((issue) => String(issue.path[0] ?? '(root)'));
  throw new ConfigError([...new Set(names)]);
}
