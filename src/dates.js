const nzDate = new Intl.DateTimeFormat('en-NZ', {
  timeZone: 'Pacific/Auckland', year: 'numeric', month: 'numeric', day: 'numeric',
});
const shortMonth = new Intl.DateTimeFormat('en-NZ', { month: 'short', timeZone: 'UTC' });
const msPerDay = 86_400_000;

export function nzDateParts(date = new Date()) {
  const parts = nzDate.formatToParts(date);
  return Object.fromEntries(parts.filter(({ type }) => type !== 'literal')
    .map(({ type, value }) => [type, Number(value)]));
}

export function dateKey(year, month, day) {
  return [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function birthdayDay(year, month, day) {
  return Math.min(day, daysInMonth(year, month));
}

function nextBirthday(month, day, today) {
  const current = nzDateParts(today);
  const currentDay = Date.UTC(current.year, current.month - 1, current.day);
  let year = current.year;
  let birthday = Date.UTC(year, month - 1, birthdayDay(year, month, day));
  if (birthday < currentDay) {
    year += 1;
    birthday = Date.UTC(year, month - 1, birthdayDay(year, month, day));
  }
  return { year, days: (birthday - currentDay) / msPerDay };
}

export function daysUntilBirthday(month, day, today = new Date()) {
  return nextBirthday(month, day, today).days;
}

export function daysUntilChristmas(today = new Date()) {
  return daysUntilBirthday(12, 25, today);
}

export function turningAge(birthYear, month, day, today = new Date()) {
  return birthYear == null || birthYear === '' ? null : nextBirthday(month, day, today).year - birthYear;
}

// Month numbers are 1–12. Include adjoining dates to fill the first and last weeks.
export function buildMonthGrid(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const cellCount = Math.ceil((offset + daysInMonth(year, month)) / 7) * 7;
  return Array.from({ length: cellCount }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1, index - offset + 1));
    return {
      year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(),
      inMonth: date.getUTCMonth() + 1 === month,
    };
  });
}

export function formatBirthday(month, day) {
  return `${day} ${shortMonth.format(Date.UTC(2000, month - 1, 1))}`;
}
