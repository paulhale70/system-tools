import { z } from 'zod';
import type { Handlers, Reply } from '@shared/api';
import { requestSchemas, type Method } from '@shared/schemas';

const isMethod = (name: unknown): name is Method =>
  typeof name === 'string' && Object.hasOwn(requestSchemas, name);

/** Validates one request, runs its handler, and always answers: a failure becomes a message, never a crash. */
export async function answer(handlers: Handlers, method: unknown, input: unknown): Promise<Reply<unknown>> {
  if (!isMethod(method)) return { ok: false, error: 'Unknown request.' };
  const parsed = requestSchemas[method].safeParse(input);
  if (!parsed.success) return { ok: false, error: describe(parsed.error) };
  try {
    const handler = handlers[method] as (input: unknown) => unknown;
    return { ok: true, data: (await handler(parsed.data)) ?? null };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Something went wrong.' };
  }
}

function describe(error: z.ZodError): string {
  const issue = error.issues[0];
  const where = issue?.path.join('.');
  return issue ? `${where ? `${where}: ` : ''}${issue.message}` : 'Invalid input.';
}
