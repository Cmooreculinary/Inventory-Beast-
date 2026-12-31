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

const stock = (count: number, last = 'Saffron') => Array.from({ length: count }, (_, n) => (n === count - 1
  ? { name: last, quantity: '1', unit: 'each', price: 1000, cost: 1000, parLevel: '' }
  : { name: `Item ${n + 1}`, quantity: '1', unit: 'each', price: 1, cost: 1, parLevel: '' }));
const named = (count: number, last = `Item ${count}`) => Array.from({ length: count }, (_, n) => ({ id: `i${n}`, name: n === count - 1 ? last : `Item ${n + 1}` }));
const spices = () => reply({ groups: [{ name: 'Spices', numbers: [1] }], advice: [] });
const numbered = (prompt: string) => (prompt.match(/^\d+\. /gm) ?? []).length;

test('the report counts every item on a long list', async () => {
  const { post, calls } = setup(spices);
  const { body } = await post('/api/inventory/analyze', { items: stock(350) });
  assert.match(body.text, /350 items, worth \$1349\.00 at cost/);
  assert.match(body.text, /- Spices: \$1000\.00 \(1\)/);
  assert.match(body.text, /- Other: \$349\.00 \(349\)/);
  assert.match(body.text, /MOST VALUABLE\n- Saffron: 1 each, \$1000\.00/);
  assert.ok(body.text.split('\n').includes('The AI sorted the 300 most valuable items into groups. The other 50 are under Other.'));
  const prompt = calls[0].input.messages[1].content;
  assert.equal(numbered(prompt), 300);
  assert.ok(prompt.includes('1. Saffron:'));
  assert.ok(prompt.includes('Whole list: $1349.00'));
});

test('a list of exactly 300 is shown to the AI in its own order, with no note', async () => {
  const { post, calls } = setup(spices);
  const { body } = await post('/api/inventory/analyze', { items: stock(300) });
  assert.ok(calls[0].input.messages[1].content.includes('300. Saffron:'));
  assert.ok(!body.text.includes('The AI sorted'));
  assert.match(body.text, /300 items, worth \$1299\.00 at cost/);
});

test('with 301 items the note says one item, in good English', async () => {
  const { post } = setup(spices);
  const { body } = await post('/api/inventory/analyze', { items: stock(301) });
  assert.ok(body.text.split('\n').includes('The AI sorted the 300 most valuable items into groups. The other 1 is under Other.'));
  assert.match(body.text, /301 items, worth \$1300\.00 at cost/);
});

test("left-over items join the AI's own Other group", async () => {
  const { post } = setup(() => reply({ groups: [{ name: 'Dry Goods', numbers: [1, 4] }, { name: 'OTHER', numbers: [2] }], advice: [] }));
  const { body } = await post('/api/inventory/analyze', { items: [
    { name: 'Salt', quantity: '1', unit: 'box', cost: 2 },
    { name: 'Twine', quantity: '1', unit: 'roll', cost: 3 },
    { name: 'Foil', quantity: '2', unit: 'roll', cost: 4 },
    { name: 'Rice', quantity: '1', unit: 'bag', cost: 10 },
  ] });
  assert.equal(body.text.match(/^- other: /gim)?.length, 1);
  assert.ok(body.text.split('\n').includes('- OTHER: $11.00 (2)'));
  assert.ok(body.text.split('\n').includes('- Dry Goods: $12.00 (2)'));
});

test('the report lists the five most valuable items, best first', async () => {
  const { post } = setup(() => reply({ groups: [], advice: [] }));
  const { body } = await post('/api/inventory/analyze', { items: ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name, n) => ({ name, quantity: '1', unit: 'each', cost: n + 1 })) });
  assert.deepEqual(body.text.split('\n\n').find((s: string) => s.startsWith('MOST VALUABLE')),
    'MOST VALUABLE\n- G: 1 each, $7.00\n- F: 1 each, $6.00\n- E: 1 each, $5.00\n- D: 1 each, $4.00\n- C: 1 each, $3.00');
});

test("the report's sums are exact with awkward decimals", async () => {
  const { post } = setup(() => reply({ groups: [{ name: 'All', numbers: [1, 2, 3] }], advice: [] }));
  const { body } = await post('/api/inventory/analyze', { items: [
    { name: 'A', quantity: '3', unit: 'lb', cost: 2.675 },
    { name: 'B', quantity: '3', unit: 'lb', cost: 0.1 },
    { name: 'C', quantity: '1', unit: 'lb', cost: 1.005 },
  ] });
  assert.match(body.text, /3 items, worth \$9\.34 at cost/);
  assert.match(body.text, /- All: \$9\.34 \(3\)/);
  assert.match(body.text, /- A: 3 lb, \$8\.03/);
});

test('a report on too many items is refused, not cut', async () => {
  const { post, calls } = setup(spices);
  const res = await post('/api/inventory/analyze', { items: stock(1001) });
  assert.equal(res.status, 422);
  assert.match(res.body.error, /up to 1000 items/);
  assert.match(res.body.error, /1001/);
  assert.equal(calls.length, 0);
  const most = await post('/api/inventory/analyze', { items: stock(1000) });
  assert.equal(most.status, 200);
  assert.match(most.body.text, /1000 items, worth \$1999\.00 at cost/);
});

test('smart search looks at every item, in parts', async () => {
  const { post, calls } = setup((_, input) => {
    const found = input.messages[1].content.match(/^(\d+)\. Saffron threads$/m);
    return reply({ matches: [found ? { number: Number(found[1]), score: 90 } : { number: 1, score: 20 }] });
  });
  const { body } = await post('/api/search/match', { queryText: 'saffron', items: named(400, 'Saffron threads') });
  assert.equal(calls.length, 3);
  assert.deepEqual(body.matches[0], { id: 'i399', score: 0.9 });
  assert.deepEqual(body.matches, [...body.matches].sort((a: any, b: any) => b.score - a.score));
  for (const call of calls) assert.ok(numbered(call.input.messages[1].content) <= 150);
  assert.ok(body.matches.length <= 12);
});

test('a list of 150 is one search question, and 151 is two', async () => {
  for (const [count, asked] of [[150, 1], [151, 2]]) {
    const { post, calls } = setup(() => reply({ matches: [] }));
    await post('/api/search/match', { queryText: 'rice', items: named(count) });
    assert.equal(calls.length, asked);
  }
});

test('smart search on too many items is refused, not cut', async () => {
  const { post, calls } = setup(() => reply({ matches: [] }));
  const res = await post('/api/search/match', { queryText: 'rice', items: named(1001) });
  assert.equal(res.status, 422);
  assert.match(res.body.error, /up to 1000 items/);
  assert.match(res.body.error, /1001/);
  assert.equal(calls.length, 0);
});

test('smart search gives at most 12 matches across all parts', async () => {
  const { post } = setup(() => reply({ matches: Array.from({ length: 12 }, (_, n) => ({ number: n + 1, score: 99 - n })) }));
  const { body } = await post('/api/search/match', { queryText: 'rice', items: named(300) });
  assert.equal(body.matches.length, 12);
  assert.ok(body.matches.every((m: any) => m.score >= 0.88));
  assert.deepEqual(body.matches, [...body.matches].sort((a: any, b: any) => b.score - a.score));
});

test("a search that fails part-way settles the day's count before it answers", async () => {
  const { post, used } = setup(async (_, input) => {
    if (/^1\. Item 1$/m.test(input.messages[1].content)) throw new Error('boom');
    await new Promise((r) => setTimeout(r, 40));
    return reply({ matches: [{ number: 1, score: 50 }] });
  });
  const res = await post('/api/search/match', { queryText: 'rice', items: named(300) });
  assert.equal(res.status, 502);
  assert.ok(Math.abs(used() - 4) < 0.001);
});

test('no more than 5 search questions are in flight at once', async () => {
  let flying = 0, most = 0;
  const { post, calls } = setup(async () => {
    most = Math.max(most, ++flying);
    await new Promise((r) => setTimeout(r, 15));
    flying--;
    return reply({ matches: [] });
  });
  await post('/api/search/match', { queryText: 'rice', items: named(1000) });
  assert.equal(calls.length, 7);
  assert.equal(most, 5);
});

test('when a batch fails, the later parts are not asked', async () => {
  const { post, calls } = setup(() => { throw new Error('boom'); });
  const res = await post('/api/search/match', { queryText: 'rice', items: named(1000) });
  assert.equal(res.status, 502);
  assert.equal(calls.length, 5);
});

test('smart search ignores numbers that are not in the part, repeats and empty entries', async () => {
  const { post } = setup(() => reply({ matches: [null, { number: 5, score: 80 }, { number: 5, score: 10 }, { number: 999, score: 99 }, { number: 0, score: 99 }] }));
  const res = await post('/api/search/match', { queryText: 'rice', items: named(151) });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.matches, [{ id: 'i4', score: 0.8 }]);
});

test('a photo goes with every part of a search', async () => {
  const { post, calls } = setup(() => reply({ matches: [] }));
  await post('/api/search/match', { queryText: '', items: named(300), fileData: 'aGk=', mimeType: 'image/jpeg' });
  assert.equal(calls.length, 2);
  for (const call of calls) {
    const [photo, question] = call.input.messages[1].content;
    assert.equal(photo.image_url.url, 'data:image/jpeg;base64,aGk=');
    assert.ok(question.text.includes('Looking for: what is in the picture'));
    assert.equal(numbered(question.text), 150);
  }
});

test('a sound clip is turned into words once, then every part is searched with them', async () => {
  const { post, calls } = setup((model) => (model.includes('whisper') ? { text: 'two cases of roma', transcription_info: { duration: 6 } } : reply({ matches: [] })));
  await post('/api/search/match', { queryText: '', items: named(300), fileData: 'aGk=', mimeType: 'audio/webm' });
  assert.equal(calls.filter((c) => c.model.includes('whisper')).length, 1);
  const asked = calls.filter((c) => !c.model.includes('whisper'));
  assert.equal(asked.length, 2);
  for (const call of asked) assert.ok(call.input.messages[1].content.includes('Looking for: two cases of roma'));
});

test('invoice lines that are not data do not stop the import', async () => {
  const roma = { name: 'Roma', quantity: '4', unit: 'case', price: 27.85, lineTotal: 111.4 };
  const { lineTotal, ...kept } = roma;
  assert.deepEqual(checkInvoice([null, 'Roma 4 case', roma]), { items: [null, 'Roma 4 case', kept], warning: null });
  const { post } = setup(() => reply({ distributorName: 'Acme', items: [null, roma] }));
  const res = await post('/api/inventory/parse', { mode: 'invoice', fileData: Buffer.from('Roma 4 case 27.85 111.40').toString('base64'), mimeType: 'text/csv' });
  assert.equal(res.status, 200);
  assert.equal(res.body.items.length, 2);
});
