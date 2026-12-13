function dateInZone(date, timeZone) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
function instant(iso, time, zone) {
  const [year, month, day] = iso.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const intended = Date.UTC(year, month - 1, day, hour, minute);
  let value = intended;
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(value)).map(p => [p.type, p.value]));
    const represented = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    value += intended - represented;
  }
  return value;
}
function occurs(event, iso) {
  if (iso < event.date) return false;
  if (!event.repeat || event.repeat === 'none') return event.date === iso;
  if (event.repeat === 'daily') return true;
  if (event.repeat === 'weekly') return new Date(`${iso}T12:00Z`).getUTCDay() === new Date(`${event.date}T12:00Z`).getUTCDay();
  return event.repeat === 'monthly' && iso.slice(8) === event.date.slice(8);
}
function dueReminders(events, now, zone = 'Europe/Moscow') {
  const due = [];
  for (const event of events) {
    const timeZone = event.timeZone || zone;
    const today = dateInZone(now, timeZone);
    for (const minutes of event.reminders || []) {
      // Check the date containing the target instant, including seven-day reminders.
      const iso = dateInZone(new Date(now.getTime() + minutes * 60000), timeZone);
      const previous = dateInZone(new Date(now.getTime() + minutes * 60000 - 10 * 60000), timeZone);
      for (const date of new Set([iso, previous, today])) {
        if (!occurs(event, date)) continue;
        const start = instant(date, event.allDay ? '09:00' : event.startTime || '09:00', timeZone);
        const lag = now.getTime() - (start - minutes * 60000);
        if (lag < 0 || lag > 10 * 60000) continue;
        due.push({ event, minutes, key: `${event.id}:${date}:${event.startTime}:${minutes}`, date });
      }
    }
  }
  return due;
}
module.exports = { instant, occurs, dueReminders };
