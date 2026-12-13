const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parsePage, labelledDates, discoverLinks, toEvents } = require('./monitor.cjs');
const now = new Date('2026-12-13T06:00Z');
const source = { name: 'Changellenge', url: 'https://changellenge.com/championships/cup-it-2027/', discover: true };
function html(title, content, metadata = '') { return `<html><head><meta name="description" content="Кейс-чемпионат для карьерного старта.">${metadata}</head><body><main><h1>${title}</h1><p>${content}</p><p>${'Работа над реальными задачами работодателей. '.repeat(5)}</p></main></body></html>`; }
test('only explicit future dates become calendar events; previous seasons stay in the past', () => {
  const opportunity = parsePage(html('Cup IT 2027', 'Регистрация до 4 марта 2027 года. Студенты колледжей могут участвовать.'), source, now);
  assert.equal(opportunity.dates[0].date, '2027-03-04');
  assert.match(opportunity.eligibility, /упомянуты/);
  assert.equal(toEvents(opportunity)[0].timeZone, 'Europe/Moscow');
  assert.equal(parsePage(html('Cup IT 2026', 'Регистрация до 4 марта 2026 года.'), source, now), null);
  const undated = parsePage(html('Cup IT 2027', 'Регистрация до 4 марта. Ожидается весной.'), source, now);
  assert.equal(toEvents(undated).length, 0);
});
test('invalid dates, relative dates and historical years are not guessed', () => {
  assert.equal(labelledDates('Регистрация до 31 февраля 2027').length, 0);
  assert.equal(labelledDates('Дедлайн завтра').length, 0);
  assert.equal(labelledDates('Регистрация открывается 4 марта 2027').length, 0);
  assert.equal(labelledDates('Регистрация с 4 по 20 марта 2027').length, 0);
  assert.equal(labelledDates('Регистрация до 04.03.2027')[0].date, '2027-03-04');
});
test('structured event date works; source HTML cannot introduce external crawl endpoints', () => {
  const page = html('Cup IT 2027', 'Программа чемпионата.', '<script type="application/ld+json">{"@type":"Event","name":"Cup IT 2027","startDate":"2027-04-01T10:00:00+03:00"}</script>');
  assert.equal(parsePage(page, source, now).dates[0].date, '2027-04-01');
  const links = discoverLinks('<a href="https://evil.example/championships/hack/">Hack</a><a href="/championships/cup-it-2027/">Cup IT</a>', source);
  assert.equal(links.length, 1);
  assert.equal(new URL(links[0].url).hostname, 'changellenge.com');
});
