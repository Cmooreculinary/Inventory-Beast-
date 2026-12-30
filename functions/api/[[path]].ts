export interface Env {
  API_ORIGIN?: string;
}

export async function onRequest(context: { request: Request; env: Env }): Promise<Response> {
  const origin = context.env.API_ORIGIN?.trim().replace(/\/+$/, '');
  if (!origin) {
    return new Response(
      JSON.stringify({ error: 'API_ORIGIN is not configured in Cloudflare Pages environment variables.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const incomingUrl = new URL(context.request.url);
  let targetBase: URL;
  try {
    targetBase = new URL(origin);
    if (targetBase.protocol !== 'https:' && targetBase.protocol !== 'http:') {
      throw new Error('Invalid scheme');
    }
  } catch {
    return new Response(
      JSON.stringify({ error: 'API_ORIGIN must be a valid http(s) URL.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const targetUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, targetBase);
  const headers = new Headers(context.request.headers);
  headers.set('host', targetBase.host);

  const method = context.request.method.toUpperCase();
  const init: RequestInit = {
    method,
    headers,
    redirect: 'manual',
    ...(method !== 'GET' && method !== 'HEAD' ? { body: context.request.body } : {}),
  };

  return fetch(targetUrl.toString(), init);
}
