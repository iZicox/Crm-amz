import { zValidator } from '@hono/zod-validator';
import type { ValidationTargets } from 'hono';
import { z } from 'zod';

/** Validador de Hono que responde 400 con un mensaje por campo, en español. */
export function validate<Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const fields: Record<string, string> = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || '_';
        fields[key] ??= issue.message;
      }
      return c.json({ error: 'Revisa los campos marcados.', fields }, 400);
    }
  });
}

export const idParam = validate('param', z.object({ id: z.coerce.number().int().positive() }));
