import type { Env } from '../server/env.ts';
import { gate } from '../server/gate.ts';

export const onRequest = async ({ request, env, next }: { request: Request; env: Env; next: () => Promise<Response> }) =>
  (await gate(request, env)) ?? next();
