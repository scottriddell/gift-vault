import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthGrid, daysUntilBirthday, daysUntilChristmas, formatBirthday, nzDateParts, turningAge,
} from '../src/dates.js';
import { computeSpendSummary, formatCurrency, normalizeUrl, validateBackupPayload } from '../src/model.js';

const at = date => new Date(`${date}T12:00:00+12:00`);

test('birthdays count today, tomorrow, and across a year boundary', () => {
  assert.equal(daysUntilBirthday(3, 14, at('2026-03-14')), 0);
  assert.equal(daysUntilBirthday(3, 14, at('2026-03-13')), 1);
  assert.equal(daysUntilBirthday(1, 1, at('2026-12-31')), 1);
  assert.equal(daysUntilBirthday(3, 14, at('2026-03-15')), 364);
  assert.equal(formatBirthday(3, 14), '14 Mar');
});

test('29 February birthdays observe 28 February in non-leap years', () => {
  assert.equal(daysUntilBirthday(2, 29, at('2027-02-28')), 0);
  assert.equal(daysUntilBirthday(2, 29, at('2027-03-01')), 365);
  assert.equal(daysUntilBirthday(2, 29, at('2028-02-28')), 1);
  assert.equal(daysUntilBirthday(2, 29, at('2028-02-29')), 0);
  assert.equal(daysUntilBirthday(2, 29, at('2100-02-28')), 0);
});

test('Christmas counts before, on, and after 25 December', () => {
  assert.equal(daysUntilChristmas(at('2026-12-24')), 1);
  assert.equal(daysUntilChristmas(at('2026-12-25')), 0);
  assert.equal(daysUntilChristmas(at('2026-12-26')), 364);
  assert.equal(daysUntilChristmas(at('2027-12-26')), 365);
});

test('calendar dates follow New Zealand midnight and national daylight saving', () => {
  assert.deepEqual(nzDateParts(new Date('2026-12-24T10:59:59Z')), { day: 24, month: 12, year: 2026 });
  assert.equal(daysUntilChristmas(new Date('2026-12-24T11:00:00Z')), 0);
  assert.equal(daysUntilBirthday(6, 15, new Date('2026-06-14T11:59:59Z')), 1);
  assert.equal(daysUntilBirthday(6, 15, new Date('2026-06-14T12:00:00Z')), 0);
  assert.equal(daysUntilBirthday(9, 29, at('2026-09-26')), 3);
});

test('turning age refers to the next birthday, including today', () => {
  assert.equal(turningAge(null, 3, 14, at('2026-03-14')), null);
  assert.equal(turningAge('', 3, 14, at('2026-03-14')), null);
  assert.equal(turningAge(2016, 3, 14, at('2026-03-13')), 10);
  assert.equal(turningAge(2016, 3, 14, at('2026-03-14')), 10);
  assert.equal(turningAge(2016, 3, 14, at('2026-03-15')), 11);
  assert.equal(turningAge(2000, 2, 29, at('2027-02-28')), 27);
});

test('month grid runs Monday to Sunday, including adjacent dates if needed', () => {
  const august = buildMonthGrid(2026, 8);
  assert.equal(august.length, 42);
  assert.deepEqual(august[0], { year: 2026, month: 7, day: 27, inMonth: false });
  assert.deepEqual(august.at(-1), { year: 2026, month: 9, day: 6, inMonth: false });
  assert.equal(august.filter(cell => cell.inMonth).length, 31);
  assert.equal(buildMonthGrid(2027, 2).length, 28);
  assert.equal(buildMonthGrid(2028, 2).filter(cell => cell.inMonth).length, 29);
  assert.deepEqual(buildMonthGrid(2027, 1)[0], { year: 2026, month: 12, day: 28, inMonth: false });
});

test('URL normalization accepts web URLs and rejects unsafe or malformed choices', () => {
  assert.equal(normalizeUrl(' example.co.nz/gifts?q=book '), 'https://example.co.nz/gifts?q=book');
  assert.equal(normalizeUrl('HTTP://example.co.nz'), 'http://example.co.nz/');
  assert.equal(normalizeUrl('//example.co.nz'), 'https://example.co.nz/');
  assert.equal(normalizeUrl('example.co.nz:8080'), 'https://example.co.nz:8080/');
  assert.equal(normalizeUrl('example.co.nz/my gift'), 'https://example.co.nz/my%20gift');
  for (const bad of [
    '', null, 'JaVaScRiPt:alert(1)', 'javascript:123', 'java\tscript:alert(1)', 'data:text/html,hello',
    'ftp://example.co.nz', 'file:///example', 'https://', 'https:///example.co.nz',
    'https://bad host', 'https://user:pass@example.co.nz', '/relative',
  ]) assert.equal(normalizeUrl(bad), '', String(bad));
});

test('spend uses only bought and given items with valid numeric prices', () => {
  const people = [{ id: 'a' }, { id: 'b' }];
  const gift = (personId, occasion, status, price) => ({ personId, occasion, status, price });
  const gifts = [
    gift('a', 'birthday', 'bought', 39.95),
    gift('a', 'christmas', 'given', 10.05),
    gift('a', 'christmas', 'idea', 100),
    gift('b', 'birthday', 'given', 0),
    gift('b', 'christmas', 'bought', '14'),
    gift('b', 'birthday', 'bought', -1),
    gift('b', 'christmas', 'bought', Infinity),
    gift(null, 'unallocated', 'bought', 0.1),
    gift(null, 'unallocated', 'given', 0.2),
    gift(null, 'unallocated', 'idea', 30),
    gift(null, 'unallocated', 'bought', NaN),
  ];
  assert.deepEqual(computeSpendSummary(gifts, people), {
    totalSpent: 50.3, christmasSpent: 10.05, birthdaySpent: 39.95, stashSpent: 0.3,
    byPerson: {
      a: { total: 50, birthday: 39.95, christmas: 10.05, ideaCount: 1, boughtCount: 2 },
      b: { total: 0, birthday: 0, christmas: 0, ideaCount: 0, boughtCount: 4 },
    },
    christmasCounts: { ideas: 1, bought: 3 },
    stashCounts: { ideas: 1, bought: 3 },
  });
});

test('NZD formatting keeps integer prices compact and displays up to two decimal places', () => {
  assert.equal(formatCurrency(45), '$45');
  assert.equal(formatCurrency(39.95), '$39.95');
  assert.equal(formatCurrency(39.9), '$39.90');
  assert.equal(formatCurrency(1234), '$1,234');
  assert.equal(formatCurrency(0), '$0');
});

const person = { id: 'a', name: 'Aroha', month: 2, day: 29 };
const gift = { id: 'g', title: 'Book', personId: 'a', occasion: 'birthday', status: 'bought', price: 15.25 };
const backup = { version: 1, exportedAt: '2026-12-04T10:00:00+13:00', people: [person], gifts: [gift] };

test('backup validation accepts empty backups, assigned gifts, and stash gifts', () => {
  assert.deepEqual(validateBackupPayload({ ...backup, people: [], gifts: [] }), { ok: true, people: [], gifts: [] });
  const photo = 'data:image/jpeg;base64,AA==';
  const stash = { ...gift, id: 's', personId: null, occasion: 'unallocated', link: 'example.co.nz', photo };
  assert.deepEqual(validateBackupPayload({ ...backup, gifts: [gift, stash] }), {
    ok: true,
    people: [{ ...person, group: '', birthYear: null, notes: '' }],
    gifts: [
      { ...gift, notes: '', link: '', photo: '' },
      { ...stash, notes: '', link: 'https://example.co.nz/' },
    ],
  });
});

test('backup validation rejects malformed, invalid, duplicate, and orphaned data', () => {
  for (const payload of [
    null, [], { ...backup, version: 2 }, { ...backup, exportedAt: 'soon' },
    { ...backup, exportedAt: '123' }, { ...backup, gifts: {} },
    { ...backup, people: [person, person] }, { ...backup, people: [{ ...person, name: ' ' }] },
    { ...backup, people: [{ ...person, day: 30 }] }, { ...backup, people: [{ ...person, group: 'Unknown' }] },
    { ...backup, gifts: [gift, gift] }, { ...backup, gifts: [{ ...gift, personId: 'missing' }] },
    { ...backup, gifts: [{ ...gift, personId: null }] }, { ...backup, gifts: [{ ...gift, occasion: 'unallocated' }] },
    { ...backup, gifts: [{ ...gift, price: '15.25' }] }, { ...backup, gifts: [{ ...gift, status: 'ready' }] },
    { ...backup, gifts: [{ ...gift, link: 'javascript:alert(1)' }] },
    { ...backup, gifts: [{ ...gift, photo: 'data:image/svg+xml;base64,AA==' }] },
  ]) {
    const result = validateBackupPayload(payload);
    assert.equal(result.ok, false, JSON.stringify(payload));
    assert.equal(typeof result.error, 'string');
  }
});
