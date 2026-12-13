const { test } = require('node:test');
const assert = require('node:assert/strict');
const { instant, dueReminders } = require('./scheduler.cjs');
test('Moscow reminders are independent of server timezone and support seven days', () => {
  assert.equal(new Date(instant('2027-03-04', '09:00', 'Europe/Moscow')).toISOString(), '2027-03-04T06:00:00.000Z');
  const event = {id:'cup', date:'2027-03-04', timeZone:'Europe/Moscow', allDay:true, reminders:[10080,1440,0]};
  assert.equal(dueReminders([event], new Date('2027-02-25T06:00:25Z')).length, 1);
  assert.equal(dueReminders([event], new Date('2027-03-03T06:00:25Z'))[0].minutes, 1440);
  assert.equal(dueReminders([event], new Date('2027-03-04T06:00:25Z'))[0].minutes, 0);
  assert.equal(dueReminders([event], new Date('2027-03-04T06:11:00Z')).length, 0);
});
test('repeating events and DST use device timezone', () => {
  const event = {id:'weekly',date:'2027-03-01',repeat:'weekly',startTime:'09:00',reminders:[0]};
  assert.equal(dueReminders([event],new Date('2027-03-08T14:00:05Z'),'America/New_York').length,1);
  assert.equal(dueReminders([event],new Date('2027-03-15T13:00:05Z'),'America/New_York').length,1);
  assert.equal(dueReminders([event],new Date('2027-03-16T13:00:05Z'),'America/New_York').length,0);
});
