// Экспорт iCalendar с переносом напоминаний и экранированием текста (RFC 5545).
((root) => {
  "use strict";
  const escapeText = (value) => String(value).replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,");

  function fold(line) {
    const encoder = new TextEncoder();
    let result = "", size = 0;
    for (const char of line) {
      const length = encoder.encode(char).length;
      if (size + length > 75) { result += "\r\n "; size = 1; }
      result += char;
      size += length;
    }
    return result;
  }

  function build(events, now = new Date()) {
    const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Pulse Calendar//RU", "CALSCALE:GREGORIAN"];
    events.forEach((event) => {
      const date = event.date.replace(/-/g, "");
      lines.push("BEGIN:VEVENT", `UID:${escapeText(event.id)}@pulse.local`, `DTSTAMP:${stamp}`);
      if (event.allDay) {
        const next = new Date(`${event.date}T12:00:00Z`);
        next.setUTCDate(next.getUTCDate() + 1);
        lines.push(`DTSTART;VALUE=DATE:${date}`, `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`);
      } else {
        lines.push(`DTSTART:${date}T${(event.startTime || "09:00").replace(":", "")}00`);
        lines.push(`DTEND:${date}T${(event.endTime || "10:00").replace(":", "")}00`);
      }
      const frequency = { daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY" }[event.repeat];
      if (frequency) lines.push(`RRULE:FREQ=${frequency}`);
      lines.push(`SUMMARY:${escapeText(event.title)}`);
      if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
      if (event.location) lines.push(`LOCATION:${escapeText(event.location)}`);
      (event.reminders || []).forEach((minutes) => {
        if (!Number.isFinite(minutes) || minutes < 0) return;
        // В приложении напоминания для событий на весь день привязаны к 09:00.
        const offset = (event.allDay ? 540 : 0) - minutes;
        lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapeText(event.title)}`,
          `TRIGGER:${offset < 0 ? "-" : ""}PT${Math.abs(offset)}M`, "END:VALARM");
      });
      lines.push("END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    return lines.map(fold).join("\r\n") + "\r\n";
  }
  root.PulseICS = { build };
})(typeof window === "undefined" ? globalThis : window);
