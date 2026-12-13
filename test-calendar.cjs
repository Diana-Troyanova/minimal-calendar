const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');
const storage = new Map();
const context = vm.createContext({
  window: {}, TextEncoder,
  document: { getElementById: () => null, querySelectorAll: () => [] },
  localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
});
for (const file of ['career-events.js', 'calendar-ics.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), context);
}
vm.runInContext(source.replace(/  \/\/ ==================== Старт ====================[\s\S]*$/, `
  globalThis.api = { state, loadState, checkReminders,
    setHandler(fn) { fireReminder = fn; } };
})();`), context);
const { api, window } = context;
api.loadState();
assert.equal(api.state.events.length, 14);
assert.equal(new Set(api.state.events.map(e => e.id)).size, 14);
api.state.events[0].title = 'Изменено пользователем';
api.state.events.splice(1, 1);
api.state.events.push({id: 'personal', title: 'Моя запись'});
storage.set('pulse_calendar_events_v1', JSON.stringify(api.state.events));
api.loadState();
assert.equal(api.state.events.length, 14);
assert.equal(api.state.events[0].title, 'Изменено пользователем');
assert.equal(api.state.events.some(e => e.id === 'career-2027-cup-russia'), false);
assert.equal(api.state.events.at(-1).title, 'Моя запись');
api.loadState();
assert.equal(api.state.events.length, 14, 'Reload must not add duplicates or restore deleted events');

const ics = window.PulseICS.build(window.CAREER_EVENTS, new Date('2026-12-13T06:00:00Z'));
assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 14);
assert.equal((ics.match(/BEGIN:VALARM/g) || []).length, 28);
assert(ics.includes('TRIGGER:-PT1440M'));
assert(ics.includes('TRIGGER:PT0M'));
for (const line of ics.split('\r\n')) assert(Buffer.byteLength(line) <= 75);
const special = window.PulseICS.build([{
  id: 'special', date: '2027-01-31', allDay: true, repeat: 'weekly',
  title: 'Текст, точка; путь\\папка', description: 'Строка 1\nСтрока 2', reminders: [1440, 0],
}]);
assert(special.includes('SUMMARY:Текст\\, точка\\; путь\\\\папка'));
assert(special.includes('DESCRIPTION:Строка 1\\nСтрока 2'));
assert(special.includes('DTEND;VALUE=DATE:20270201'));
assert(special.includes('RRULE:FREQ=WEEKLY'));
assert(special.includes('TRIGGER:-PT900M'));

// Test real reminder scheduling around the current date and deduplication.
const now = new Date();
const target = new Date(now.getTime() + 86400000);
target.setSeconds(0, 0);
const pad = n => String(n).padStart(2, '0');
api.state.events = [{ id: 'alarm', date: `${target.getFullYear()}-${pad(target.getMonth()+1)}-${pad(target.getDate())}`,
  allDay: false, startTime: `${pad(target.getHours())}:${pad(target.getMinutes())}`, reminders: [1440], repeat: 'none' }];
let fired = 0;
api.setHandler(() => fired++);
api.checkReminders();
api.checkReminders();
assert.equal(fired, 1, 'One-day reminder must fire only once');
console.log('Passed: event migration, preservation of edits/deletions, ICS alarms/escaping/folding, reminder timing and deduplication.');
