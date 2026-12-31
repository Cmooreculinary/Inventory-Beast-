import { handleApi } from '../../server/api.ts';
import type { Env } from '../../server/env.ts';

export const onRequest = ({ request, env }: { request: Request; env: Env }) => handleApi(request, env);
