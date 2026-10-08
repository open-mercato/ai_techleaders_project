import { signInCookieHeader } from '<worktree>/tests/integration/agent-browser';
import pg from '<worktree>/node_modules/pg/lib/index.js';
const base = 'http://127.0.0.1:3917';
const csrf = { 'content-type': 'application/json', 'x-devmentor-request': '1' };
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const out: string[] = [];
function check(name: string, ok: boolean, detail: unknown = '') { out.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${ok ? '' : JSON.stringify(detail)}`); }
async function call(method: string, path: string, cookie: string, body?: unknown) {
  const r = await fetch(base + path, { method, redirect: 'manual', headers: { ...(method === 'GET' ? {} : csrf), cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json: any = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, location: r.headers.get('location') };
}
(async () => {
  await db.connect();
  for (let i = 0; i < 60; i++) { try { await fetch(base + '/api/health'); break; } catch { await new Promise(r => setTimeout(r, 1000)); } }
  const op = await signInCookieHeader(base, 'mock-operator');
  const mentor = await signInCookieHeader(base, 'mock-mentor');
  let r = await call('GET', '/api/operator/invitation-batches', op);
  check('empty overview', r.status === 200 && r.json.data.batches.length === 0 && r.json.data.stop.stopped === false, r.json);
  r = await call('GET', '/admin/invitations', op);
  check('operator page renders', r.status === 200 && r.text.includes('Invitations'), r.status);
  r = await call('POST', '/api/operator/invitation-batches', op);
  check('open batch 1', r.status === 200 && r.json.data.number === 1, r.json);
  const b1 = r.json.data.id;
  r = await call('POST', '/api/operator/invitations', op, { batchId: b1, email: 'Smoke@DevMentor.Test', stackTags: ['React'] });
  check('create invitation', r.status === 200 && r.json.data.emailSent === true && /\/invitation\//.test(r.json.data.link) && r.json.data.email === 'smoke@devmentor.test', r.json);
  r = await call('POST', '/api/operator/invitations', op, { batchId: b1, email: 'smoke@devmentor.test', stackTags: ['React'] });
  check('duplicate pending -> 409', r.status === 409, r.json);
  r = await call('POST', '/api/operator/invitations', op, { batchId: b1, email: 'mock-mentor@devmentor.test', stackTags: ['React'] });
  check('already a mentor -> 409', r.status === 409 && /already a mentor/.test(r.json.error.message), r.json);
  r = await call('POST', '/api/operator/invitations', op, { batchId: b1, email: 'nope', stackTags: [] });
  check('invalid body -> 422 with fieldErrors', r.status === 422 && r.json.error.fieldErrors?.email && r.json.error.fieldErrors?.stackTags, r.json);
  r = await call('POST', '/api/operator/invitations', op, { email: 'x@devmentor.test', stackTags: ['React'] });
  check('missing batchId -> 422', r.status === 422, r.json);
  r = await call('GET', '/api/operator/invitations?batch=' + b1, op);
  check('report', r.status === 200 && r.json.data.rows.length === 1 && r.json.data.rows[0].state === 'pending' && r.json.data.counts.sent === 1 && !r.text.includes('token'), r.json);
  r = await call('GET', '/api/operator/invitations', op);
  check('report without batch -> 400', r.status === 400, r.json);
  r = await call('GET', '/api/operator/invitations?batch=40000000-0000-4000-8000-000000000009', op);
  check('report unknown batch -> 404', r.status === 404, r.json);
  r = await call('POST', '/api/operator/invitations', op, { batchId: '40000000-0000-4000-8000-000000000009', email: 'y@devmentor.test', stackTags: ['React'] });
  check('create in unknown batch -> 404', r.status === 404, r.json);
  // CSRF: a mutation without the header is refused
  const noCsrf = await fetch(base + '/api/operator/invitation-batches', { method: 'POST', headers: { cookie: op } });
  check('mutation without CSRF header -> 403', noCsrf.status === 403, noCsrf.status);
  // Non-operator
  r = await call('GET', '/api/operator/invitation-batches', mentor); check('mentor GET batches -> 403', r.status === 403, r.status);
  r = await call('POST', '/api/operator/invitation-batches', mentor); check('mentor POST batches -> 403', r.status === 403, r.status);
  r = await call('GET', '/api/operator/invitations?batch=' + b1, mentor); check('mentor GET report -> 403', r.status === 403, r.status);
  r = await call('POST', '/api/operator/invitations', mentor, { batchId: b1, email: 'z@devmentor.test', stackTags: ['React'] }); check('mentor POST invitation -> 403', r.status === 403, r.status);
  r = await call('GET', '/admin/invitations', mentor); check('mentor page redirected', r.status >= 300 && r.status < 400 && !String(r.location).includes('/admin/invitations'), { s: r.status, l: r.location });
  r = await call('GET', '/api/operator/invitation-batches', ''); check('anonymous -> 401', r.status === 401, r.status);
  // Fill to 20 (with revokes keeping seats), refuse the 21st
  for (let i = 2; i <= 20; i++) await call('POST', '/api/operator/invitations', op, { batchId: b1, email: `fill-${i}@devmentor.test`, stackTags: ['Python'] });
  await db.query("update invitations set revoked_at = now() where email in ('fill-2@devmentor.test','fill-3@devmentor.test')");
  r = await call('POST', '/api/operator/invitations', op, { batchId: b1, email: 'twenty-one@devmentor.test', stackTags: ['Python'] });
  check('21st refused, revoked rows keep seats', r.status === 409 && r.json.error.message === 'This batch is full; open a new batch.', r.json);
  r = await call('GET', '/api/operator/invitation-batches', op);
  check('count line 20 sent', r.json.data.batches[0].counts.sent === 20 && r.json.data.stop.stopped === false && r.json.data.stop.batchNumber === 1, r.json.data);
  r = await call('POST', '/api/operator/invitation-batches', op);
  check('open batch 2', r.status === 200 && r.json.data.number === 2, r.json);
  const b2 = r.json.data.id;
  // Decide batch 1 with zero publishers: every unrevoked row expires.
  await db.query("update invitations set expires_at = now() - interval '1 day' where batch_id = $1", [b1]);
  r = await call('GET', '/api/operator/invitation-batches', op);
  check('D18 stop engaged', r.json.data.stop.stopped === true && r.json.data.stop.publishers === 0, r.json.data.stop);
  r = await call('POST', '/api/operator/invitations', op, { batchId: b2, email: 'blocked@devmentor.test', stackTags: ['React'] });
  check('create refused while stopped', r.status === 409 && /Invitations are stopped/.test(r.json.error.message), r.json);
  r = await call('POST', '/api/operator/invitation-batches', op);
  check('open refused while stopped', r.status === 409, r.json);
  r = await call('GET', '/admin/invitations', op);
  check('page still renders while stopped', r.status === 200, r.status);
  await db.query("update invitation_batches set resumed_at = now() where id = $1", [b1]);
  r = await call('GET', '/api/operator/invitation-batches', op);
  check('resumedAt lifts stop', r.json.data.stop.stopped === false, r.json.data.stop);
  r = await call('POST', '/api/operator/invitations', op, { batchId: b2, email: 'after-resume@devmentor.test', stackTags: ['React'] });
  check('create works after resume', r.status === 200, r.json);
  // script create refused
  console.log(out.join('\n'));
  await db.query('delete from invitations'); await db.query('delete from invitation_batches');
  await db.end();
  if (out.some(l => l.startsWith('FAIL'))) process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
