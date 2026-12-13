const cheerio = require('cheerio');
const { createHash } = require('node:crypto');
const hash = value => createHash('sha256').update(value).digest('hex').slice(0, 20);
const clean = value => String(value || '').replace(/\s+/g, ' ').trim();
const SOURCES = [
  { name: 'Changellenge', url: 'https://changellenge.com/championships/', discover: true },
  { name: 'Т-Старт', url: 'https://education.tbank.ru/start/' },
  { name: 'Альфа-Будущее', url: 'https://alfabank.ru/alfafuture/ichoosealfa/vacancies/' },
  { name: 'Стажировки Яндекса', url: 'https://yandex.ru/yaintern/' },
  { name: 'Стажировки VK', url: 'https://internship.vk.company/' },
  { name: 'Kaspersky SafeBoard', url: 'https://safeboard.kaspersky.ru/' },
  { name: 'Positive Technologies · PT Start', url: 'https://pt-start.ru/' },
  { name: 'CyberCamp', url: 'https://cybercamp.ru/' },
];
const months = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];

function isoDate(year, month, day) {
  const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : null;
}

function labelledDates(text) {
  const result = [];
  // Only dates explicitly accompanied by a year and a label: never roll last year's deadlines forward.
  const pattern = /(регистраци[яию]\s+(?:до|закрывается|закончится)\s*[:—-]?\s*|(?:при[её]м\s+заявок|подать\s+заявку)\s+до\s*|дедлайн\s*[:—-]?\s*|финал\s*(?:состоится|пройд[её]т)?\s*[:—-]?\s*)(\d{1,2})\s+(январ\S*|феврал\S*|март\S*|апрел\S*|ма[йя]|июн\S*|июл\S*|август\S*|сентябр\S*|октябр\S*|ноябр\S*|декабр\S*)\s+(20\d{2})/gi;
  for (const match of text.matchAll(pattern)) {
    // Ranges such as "с 1 по 20" must not be interpreted as a deadline on the first day.
    if (/\bс\s*$/i.test(match[1]) || /с\s*$/i.test(match[1])) continue;
    const month = months.findIndex(m => match[3].toLowerCase().startsWith(m)) + 1;
    const date = isoDate(Number(match[4]), month, Number(match[2]));
    if (date) result.push({ date, kind: /финал/i.test(match[1]) ? 'Финал' : 'Регистрация', evidence: clean(match[0]) });
  }
  const numeric = /(дедлайн|регистрация\s+до|при[её]м\s+заявок\s+до)\s*[:—-]?\s*(\d{2})\.(\d{2})\.(20\d{2})/gi;
  for (const m of text.matchAll(numeric)) {
    const date = isoDate(+m[4], +m[3], +m[2]);
    if (date) result.push({ date, kind: 'Регистрация', evidence: clean(m[0]) });
  }
  return result;
}

function parsePage(html, source, now = new Date()) {
  const $ = cheerio.load(html);
  const structured = [];
  $('script[type="application/ld+json"]').each((_, node) => {
    try { structured.push(JSON.parse($(node).text())); } catch { /* Invalid metadata is not evidence. */ }
  });
  $('script,style,noscript,nav,header,footer').remove();
  const root = $('main').length ? $('main') : $('body');
  const text = clean(root.text());
  if (text.length < 150 || /^(you need to enable javascript|access denied|just a moment)/i.test(text)) {
    throw new Error('Страница не содержит доступного текста: нужен другой официальный источник');
  }
  const title = clean(root.find('h1').first().text() || $('meta[property="og:title"]').attr('content') || source.name).slice(0, 180);
  const today = now.toISOString().slice(0, 10);
  const dates = labelledDates(text);
  function walk(value) {
    if (!value || typeof value !== 'object') return;
    if ((Array.isArray(value['@type']) ? value['@type'] : [value['@type']]).some(t => /Event$/.test(t || '')) && value.startDate) {
      // Metadata from an unrelated child event is not used as the page's main date.
      if (value.name && !title.toLowerCase().includes(clean(value.name).toLowerCase()) && !clean(value.name).toLowerCase().includes(title.toLowerCase())) return;
      const m = String(value.startDate).match(/^(20\d{2})-(\d{2})-(\d{2})(?:T|$)/);
      const date = m && isoDate(+m[1], +m[2], +m[3]);
      if (date) dates.push({ date, kind: 'Мероприятие', evidence: `startDate: ${value.startDate}` });
    }
    for (const child of Object.values(value)) {
      if (Array.isArray(child)) child.forEach(walk);
      else if (child && typeof child === 'object') walk(child);
    }
  }
  structured.forEach(walk);
  const upcoming = dates.filter(d => d.date >= today && d.date <= `${now.getUTCFullYear() + 1}-12-31`);
  const pageYear = (title.match(/20\d{2}/) || [])[0];
  if (pageYear && Number(pageYear) < now.getUTCFullYear()) return null;
  if (source.discover && dates.length && !upcoming.length) return null;
  if (source.discover && !upcoming.length && (!pageYear || Number(pageYear) <= now.getUTCFullYear())) return null;
  if (source.discover && /регистрация\s+(завершена|закрыта)|мероприятие\s+завершено/i.test(text) && !upcoming.length) return null;
  const summary = clean($('meta[name="description"]').attr('content') || root.find('h1').first().next('p').text()).slice(0, 600);
  const eligibility = /студент\S*\s+(?:вузов\s+и\s+)?колледж|студент\S*\s+СПО|средне\S*\s+профессиональн/i.test(text)
    ? 'На странице упомянуты студенты колледжей / СПО; применимость к конкретному набору уточняется по регламенту.'
    : 'Допуск СПО и возрастные требования не подтверждены.';
  const opportunity = {
    id: `opportunity-${hash(source.url)}`, title: source.discover ? title : source.name,
    url: source.url, organizer: source.name, summary, eligibility,
    dates: [...new Map(upcoming.map(d => [`${d.kind}-${d.date}`, d])).values()],
  };
  // Track program/direction headings and local intake status, rather than unstable page chrome.
  opportunity.signals = [...new Set(root.find('h2,h3,h4').map((_, node) => {
    const heading = clean($(node).text());
    const nearby = clean($(node).parent().text());
    if (!heading || heading.length > 100) return null;
    const status = nearby.match(/набор\s+(?:открыт|закрыт)|регистрация\s+(?:открыта|закрыта)/i)?.[0];
    return status ? `${heading}: ${status}` : heading;
  }).get().filter(Boolean))].slice(0, 25);
  opportunity.fingerprint = hash(JSON.stringify(opportunity));
  return opportunity;
}

function discoverLinks(html, source) {
  if (!source.discover) return [];
  const $ = cheerio.load(html);
  const links = new Map();
  $('a[href]').each((_, el) => {
    try {
      const url = new URL($(el).attr('href'), source.url);
      const title = clean($(el).text());
      if (url.hostname !== 'changellenge.com' || !/^\/championships\/[^/]+\/$/.test(url.pathname) || /archive/.test(url.pathname)) return;
      if (!/cup|кубок|хакатон|чемпионат|hack/i.test(`${url.pathname} ${title}`)) return;
      url.search = ''; url.hash = '';
      links.set(url.href, { name: title.slice(0, 100) || 'Changellenge', url: url.href, discover: true });
    } catch { /* Ignore malformed links. */ }
  });
  return [...links.values()].slice(0, 25);
}

async function getHtml(url, fetcher = fetch) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(20000), redirect: 'manual', headers: { 'User-Agent': 'PulseCalendar/2.0 (+https://diana-troyanova.github.io/minimal-calendar/)' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const length = Number(response.headers.get('content-length'));
  if (length > 4_000_000) throw new Error('Страница слишком большая');
  const reader = response.body.getReader(); let total = 0; const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 4_000_000) { await reader.cancel(); throw new Error('Страница слишком большая'); }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function scanSources(now = new Date(), fetcher = fetch) {
  const opportunities = [], checks = [];
  for (const source of SOURCES) {
    try {
      const html = await getHtml(source.url, fetcher);
      if (source.discover) {
        const links = discoverLinks(html, source);
        if (!links.length) throw new Error('Не найдены карточки мероприятий');
        for (const link of links) {
          try {
            const item = parsePage(await getHtml(link.url, fetcher), link, now);
            if (item) opportunities.push(item);
            checks.push({ name: link.name, url: link.url, ok: true });
          } catch (error) { checks.push({ name: link.name, url: link.url, ok: false, error: error.message }); }
        }
      } else {
        const item = parsePage(html, source, now);
        if (item) opportunities.push(item);
      }
      checks.push({ name: source.name, url: source.url, ok: true });
    } catch (error) { checks.push({ name: source.name, url: source.url, ok: false, error: error.message }); }
  }
  return { opportunities, checks, checkedAt: now.toISOString() };
}

function toEvents(opportunity) {
  return opportunity.dates.map(date => ({
    id: `auto-${hash(`${opportunity.id}-${date.kind}-${date.date}`)}`,
    title: `${opportunity.title} · ${date.kind}`, date: date.date,
    allDay: true, startTime: '09:00', endTime: '09:30', timeZone: 'Europe/Moscow',
    category: 'career', repeat: 'none', reminders: [10080, 1440, 0],
    location: 'Формат и город — по регламенту',
    description: `${opportunity.summary}\n\n${opportunity.eligibility}\n\nДата из официального источника: ${date.evidence}\nВремя суток не указано: напоминания в 09:00 по Москве.\nПризы, стажировки и условия участия — в регламенте организатора.\n${opportunity.url}`,
    managed: true, sourceUrl: opportunity.url,
  }));
}
module.exports = { SOURCES, parsePage, labelledDates, discoverLinks, scanSources, toEvents, hash };
