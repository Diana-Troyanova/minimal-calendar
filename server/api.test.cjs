const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
process.env.DATA_DIR = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pulse-test-'));
const { server, subscriptionValid } = require('./index.cjs');
test('subscription endpoints cannot target arbitrary servers', () => {
  assert.equal(subscriptionValid({endpoint:'https://127.0.0.1/',keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}}),false);
  assert.equal(subscriptionValid({endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}}),true);
});
test('device state is authenticated, origin-restricted and revocable; public feed has no private data', async t => {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { Origin:'https://diana-troyanova.github.io', Authorization:`Bearer ${'a'.repeat(64)}`, 'Content-Type':'application/json' };
  const body = JSON.stringify({subscription:{endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'A'.repeat(87),auth:'A'.repeat(22)}},timeZone:'Europe/Moscow',events:[{id:'private',title:'Личное событие',date:'2027-03-04',reminders:[0]}]});
  assert.equal((await fetch(`${base}/api/device`,{method:'PUT',headers,body})).status,200);
  assert.equal((await fetch(`${base}/api/device`,{method:'PUT',headers:{...headers,Origin:'https://evil.example'},body})).status,403);
  assert.equal((await fetch(`${base}/api/device`,{method:'DELETE',headers:{Origin:headers.Origin}})).status,401);
  assert(!JSON.stringify(await (await fetch(`${base}/api/feed`)).json()).includes('Личное событие'));
  assert.equal((await fetch(`${base}/api/device`,{method:'DELETE',headers})).status,200);
});
