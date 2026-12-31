import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { DAILY_NEURONS } from './ai.ts';
import { checkInvoice, handleApi } from './api.ts';
import { gate } from './gate.ts';
import { convertExactly } from './units.ts';

const CODE = 'tomato-ladle-42';
const reply = (content: unknown, extra = {}) => ({
  choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) }, finish_reason: 'stop', ...extra }],
  usage: { prompt_tokens: 100, completion_tokens: 100, neurons: 4 },
});

function setup(answer: (model: string, input: any) => any = () => reply('ok')) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const calls: Array<{ model: string; input: any }> = [];
  const env: any = {
    ACCESS_CODE: CODE,
    AI: {
      run: async (model: string, input: any) => { calls.push({ model, input }); return answer(model, input); },
      toMarkdown: async ({ blob }: { blob: Blob }) => ({ format: 'markdown', data: await blob.text() }),
    },
    DB: { prepare: (q: string) => ({ bind: (...v: any[]) => ({
      first: async () => sql.prepare(q).get(...v) ?? null,
      run: async () => sql.prepare(q).run(...v),
    }) }) },
  };
  const used = () => (sql.prepare("SELECT n FROM counters WHERE bucket LIKE 'neurons:%'").get() as any)?.n ?? 0;
  const post = async (path: string, body: unknown) => {
    const res = await handleApi(new Request(`https://beast.test${path}`, { method: 'POST', body: JSON.stringify(body) }), env);
    return { status: res.status, body: await res.json() as any };
  };
  return { env, sql, calls, used, post };
}
const enter = (env: any, code: string) => gate(new Request('https://beast.test/api/access', { method: 'POST', body: new URLSearchParams({ code }) }), env);

test('without the code, both the page and the AI are closed', async () => {
  const { env } = setup();
  assert.equal((await gate(new Request('https://beast.test/'), env))!.status, 401);
  assert.equal((await gate(new Request('https://beast.test/api/chat', { method: 'POST' }), env))!.status, 401);
  assert.equal((await gate(new Request('https://beast.test/', { headers: { cookie: `beast_access=${'a'.repeat(64)}` } }), env))!.status, 401);
});

test('the right code opens the app, in any letter case, and its cookie is private', async () => {
  const { env } = setup();
  assert.equal((await enter(env, 'nope'))!.status, 401);
  const ok = (await enter(env, ` ${CODE.toUpperCase()} `))!;
  assert.equal(ok.status, 303);
  const set = ok.headers.get('set-cookie')!;
  assert.match(set, /HttpOnly; Secure; SameSite=Lax/);
  assert.ok(!set.includes(CODE));
  assert.equal(await gate(new Request('https://beast.test/', { headers: { cookie: set.split(';')[0] } }), env), null);
});

test('guessing stops after 10 tries, and a missing or short code keeps the app closed', async () => {
  const { env } = setup();
  for (let i = 0; i < 10; i++) assert.equal((await enter(env, 'wrong'))!.status, 401);
  assert.equal((await enter(env, CODE))!.status, 429);
  for (const code of [undefined, 'short']) assert.equal((await gate(new Request('https://beast.test/'), { ...env, ACCESS_CODE: code }))!.status, 503);
});

test('a typed list comes back as items, and only what was really used is counted', async () => {
  const items = [{ name: 'Roma tomatoes', quantity: '2', unit: 'case', price: 30, distributor: '', supplier: '', previousStock: '' }];
  const { post, used } = setup(() => reply({ items }));
  assert.deepEqual(await post('/api/inventory/parse', { mode: 'text', text: '2 cases roma', location: 'Atlanta' }), { status: 200, body: { items } });
  assert.ok(Math.abs(used() - 4) < 0.001);
});

test('a list too long for one answer is refused instead of losing items', async () => {
  const { post } = setup(() => reply('{"items":[{"name":"Rom', { finish_reason: 'length' }));
  const res = await post('/api/inventory/parse', { mode: 'text', text: 'a very long list' });
  assert.equal(res.status, 422);
  assert.match(res.body.error, /split it/);
});

test('photos go to the AI as pictures, and invoices from files as text', async () => {
  const { post, calls } = setup(() => reply({ distributorName: 'Acme', items: [] }));
  await post('/api/inventory/parse', { mode: 'image', fileData: 'aGk=', mimeType: 'image/jpeg' });
  assert.equal(calls[0].input.messages[1].content[0].image_url.url, 'data:image/jpeg;base64,aGk=');
  const res = await post('/api/inventory/parse', { mode: 'invoice', fileData: Buffer.from('Flour 2 bag 19.50').toString('base64'), mimeType: 'text/csv' });
  assert.equal(res.body.distributorName, 'Acme');
  assert.match(calls[1].input.messages[1].content, /Flour 2 bag 19\.50/);
  assert.equal((await post('/api/inventory/parse', { mode: 'image', fileData: 'aGk=', mimeType: 'video/mp4' })).status, 400);
});

test('invoice lines that do not add up are pointed out', () => {
  const line = (name: string, quantity: string, price: number, lineTotal: number) => ({ name, quantity, unit: 'case', price, lineTotal });
  const good = checkInvoice([line('Roma', '4', 27.85, 111.4), line('Lemons', '1', 41.75, 0)]);
  assert.equal(good.warning, null);
  assert.ok(!('lineTotal' in good.items[0]));
  assert.match(checkInvoice([line('Roma', '4', 27.85, 111.4), line('Onion', '', 0.62, 31), line('Romaine', '3', 34.5, 69)]).warning!, /add up: Onion, Romaine\./);
});

test('a quantity stuck to the name is split off only when the total proves it', () => {
  const stuck = (lineTotal: number) => checkInvoice([{ name: 'Yellow Onion Jumbo 50 lb', quantity: '', unit: '', price: 0.62, lineTotal }]);
  assert.deepEqual(stuck(31), { items: [{ name: 'Yellow Onion Jumbo', quantity: '50', unit: 'lb', price: 0.62 }], warning: null });
  assert.equal(stuck(62).items[0].name, 'Yellow Onion Jumbo 50 lb');
  assert.match(stuck(62).warning!, /Yellow Onion/);
});

test('the AI stops at the daily limit, and a failed call costs nothing', async () => {
  const { post, sql, calls, used } = setup(() => { throw new Error('boom'); });
  assert.equal((await post('/api/chat', { messages: [{ sender: 'user', text: 'hi' }] })).status, 502);
  assert.equal(used(), 0);
  sql.exec(`UPDATE counters SET n = ${DAILY_NEURONS - 1}`);
  const res = await post('/api/chat', { messages: [{ sender: 'user', text: 'hi' }] });
  assert.equal(res.status, 429);
  assert.match(res.body.error, /tomorrow/);
  assert.equal(calls.length, 1);
});

test('everyday conversions are exact and use no AI', async () => {
  const { post, calls } = setup(() => reply('N/A'));
  assert.deepEqual((await post('/api/inventory/unit-convert', { itemName: 'Chicken', quantity: '40', fromUnit: 'lb', toUnit: 'kg' })).body, { quantity: '18.1437' });
  assert.equal(calls.length, 0);
  assert.equal(convertExactly('1', 'gal', 'cups'), '16');
  assert.equal(convertExactly('1,200', 'oz', 'lbs'), '75');
  assert.equal(convertExactly('2', 'gallon', 'fl oz'), '256');
  assert.equal(convertExactly('5', 'dozen', 'each'), '60');
  assert.equal(convertExactly('1', 'gal', 'lb'), null);
  assert.equal((await post('/api/inventory/unit-convert', { itemName: 'Chicken', quantity: '2', fromUnit: 'case', toUnit: 'lb' })).status, 400);
});

test('the report does its own sums and never loses an item', async () => {
  const { post } = setup(() => reply({ groups: [{ name: 'Meat', numbers: [1, 1, 9] }], advice: ['Use the milk first.'] }));
  const { body } = await post('/api/inventory/analyze', { items: [
    { name: 'Chicken', quantity: '40', unit: 'lb', price: 9, cost: 2.89, parLevel: '50' },
    { name: 'Milk', quantity: '3', unit: 'gal', price: 5, cost: 4.1, parLevel: '' },
  ] });
  assert.match(body.text, /2 items, worth \$127\.90/);
  assert.match(body.text, /- Meat: \$115\.60 \(1\)/);
  assert.match(body.text, /- Other: \$12\.30 \(1\)/);
  assert.match(body.text, /BELOW PAR\n- Chicken: 40 lb, par 50/);
});

test('smart search only returns items that exist', async () => {
  const { post } = setup(() => reply({ matches: [{ number: 2, score: 90 }, { number: 7, score: 80 }, { number: 2, score: 10 }] }));
  const { body } = await post('/api/search/match', { queryText: 'dairy', items: [{ id: 'a', name: 'Rice' }, { id: 'b', name: 'Milk' }] });
  assert.deepEqual(body.matches, [{ id: 'b', score: 0.9 }]);
});

test('unknown addresses and unreadable requests get a plain answer', async () => {
  const { env, post } = setup();
  assert.equal((await post('/api/creative/video', {})).status, 404);
  assert.equal((await handleApi(new Request('https://beast.test/api/chat', { method: 'POST', body: '{' }), env)).status, 400);
});
