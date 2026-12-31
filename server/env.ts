export interface Env {
  AI: {
    run(model: string, input: Record<string, unknown>): Promise<any>;
    toMarkdown(file: { name: string; blob: Blob }): Promise<any>;
  };
  DB: { prepare(sql: string): { bind(...values: unknown[]): { first<T = any>(): Promise<T | null>; run(): Promise<unknown> } } };
  ACCESS_CODE?: string;
}

/** A problem worth telling the person about, in words they can act on. */
export class Problem extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Adds to a counter unless that would pass its limit. One statement, so two requests can't both take the last of it. */
export async function take(env: Env, bucket: string, amount: number, limit: number, lifetimeMs: number): Promise<boolean> {
  if (amount > limit) return false;
  const row = await env.DB.prepare(
    'INSERT INTO counters (bucket, n, expires_at) VALUES (?1, ?2, ?3) ON CONFLICT(bucket) DO UPDATE SET n = n + ?2 WHERE n + ?2 <= ?4 RETURNING n'
  ).bind(bucket, amount, Date.now() + lifetimeMs, limit).first();
  return row !== null;
}
