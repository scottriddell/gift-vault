import { daysInMonth } from './dates.js';

export const groups = ['Family', 'Friends', 'Kids', 'Other'];
export const occasions = ['birthday', 'christmas'];
export const statuses = ['idea', 'bought', 'given'];

export function normalizeUrl(raw) {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value || /[\u0000-\u001f\u007f\\]/u.test(value)) return '';
  const scheme = /^[a-z][a-z\d+.-]*:/i.test(value);
  const hostAndPort = /^(?:localhost|[\w-]+(?:\.[\w-]+)+):\d+(?:[/?#]|$)/iu.test(value);
  const candidate = scheme && !hostAndPort ? value : `https://${value.replace(/^\/\//, '')}`;
  if (!/^https?:\/\/[^/]/i.test(candidate)) return '';
  try {
    const url = new URL(candidate);
    return url.username || url.password ? '' : url.href;
  } catch {
    return '';
  }
}

export function safePhoto(raw) {
  return typeof raw === 'string' && /^data:image\/(?:jpeg|png|webp);base64,[a-z\d+/]+={0,2}$/i.test(raw)
    ? raw : '';
}

const isPrice = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isBought = status => status === 'bought' || status === 'given';
const counts = () => ({ ideas: 0, bought: 0 });
const newPersonSummary = () => ({ total: 0, birthday: 0, christmas: 0, ideaCount: 0, boughtCount: 0 });

export function computeSpendSummary(gifts, people) {
  const byPerson = Object.fromEntries(people.map(({ id }) => [id, newPersonSummary()]));
  const summary = {
    totalSpent: 0, christmasSpent: 0, birthdaySpent: 0, stashSpent: 0,
    byPerson, christmasCounts: counts(), stashCounts: counts(),
  };
  for (const gift of gifts) {
    const bought = isBought(gift.status);
    const spent = bought && isPrice(gift.price) ? Math.round(gift.price * 100) : 0;
    summary.totalSpent += spent;
    const person = Object.hasOwn(byPerson, gift.personId) ? byPerson[gift.personId] : null;
    if (person) {
      if (bought) person.boughtCount++;
      if (gift.status === 'idea') person.ideaCount++;
      person.total += spent;
      if (occasions.includes(gift.occasion)) person[gift.occasion] += spent;
    }
    const bucket = gift.occasion === 'christmas' ? summary.christmasCounts
      : gift.occasion === 'unallocated' ? summary.stashCounts : null;
    if (bucket) {
      if (bought) bucket.bought++;
      if (gift.status === 'idea') bucket.ideas++;
    }
    if (gift.occasion === 'christmas') summary.christmasSpent += spent;
    if (gift.occasion === 'birthday') summary.birthdaySpent += spent;
    if (gift.occasion === 'unallocated') summary.stashSpent += spent;
  }
  for (const key of ['totalSpent', 'christmasSpent', 'birthdaySpent', 'stashSpent']) summary[key] /= 100;
  for (const person of Object.values(byPerson)) {
    for (const key of ['total', 'birthday', 'christmas']) person[key] /= 100;
  }
  return summary;
}

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonblank = value => typeof value === 'string' && value.trim() !== '';
const optionalText = value => value == null || typeof value === 'string';
const invalid = error => ({ ok: false, error });

export function validateBackupPayload(payload) {
  if (!record(payload) || payload.version !== 1) return invalid('This is not a GiftVault v1 backup.');
  if (typeof payload.exportedAt !== 'string'
      || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(payload.exportedAt)
      || !Number.isFinite(Date.parse(payload.exportedAt))
      || !Array.isArray(payload.people) || !Array.isArray(payload.gifts)) {
    return invalid('The backup is missing its export date, people, or gifts.');
  }
  const people = [];
  const gifts = [];
  const personIds = new Set();
  const giftIds = new Set();
  for (const person of payload.people) {
    if (!record(person) || !nonblank(person.id) || personIds.has(person.id) || !nonblank(person.name)
        || !Number.isInteger(person.month) || person.month < 1 || person.month > 12
        || !Number.isInteger(person.day) || person.day < 1 || person.day > daysInMonth(2000, person.month)
        || (person.birthYear != null && (!Number.isInteger(person.birthYear)
          || person.birthYear < 1 || person.birthYear > 9999))
        || (person.group != null && person.group !== '' && !groups.includes(person.group))
        || !optionalText(person.notes)) {
      return invalid('The backup contains an invalid or duplicate person.');
    }
    const { id, name, month, day, birthYear = null, group = '', notes = '' } = person;
    people.push({ id, name, month, day, birthYear, group: group ?? '', notes: notes ?? '' });
    personIds.add(id);
  }
  for (const gift of payload.gifts) {
    if (!record(gift) || !nonblank(gift.id) || giftIds.has(gift.id) || !nonblank(gift.title)
        || !statuses.includes(gift.status) || (gift.price != null && !isPrice(gift.price))
        || !optionalText(gift.link) || !optionalText(gift.photo) || !optionalText(gift.notes)) {
      return invalid('The backup contains an invalid or duplicate gift.');
    }
    const assigned = personIds.has(gift.personId) && occasions.includes(gift.occasion);
    const inStash = gift.personId === null && gift.occasion === 'unallocated';
    if (!assigned && !inStash) return invalid('A gift has an invalid recipient or occasion.');
    const { id, title, personId, occasion, status, price = null, notes = '' } = gift;
    const link = normalizeUrl(gift.link);
    const photo = safePhoto(gift.photo);
    if ((gift.link && !link) || (gift.photo && !photo)) return invalid('A gift has an invalid link or photo.');
    gifts.push({ id, title, personId, occasion, status, price, notes: notes ?? '', link, photo });
    giftIds.add(id);
  }
  return { ok: true, people, gifts };
}

const currency = new Intl.NumberFormat('en-NZ', {
  style: 'currency', currency: 'NZD', minimumFractionDigits: 2, maximumFractionDigits: 2,
  trailingZeroDisplay: 'stripIfInteger',
});

export function formatCurrency(amount) {
  return currency.format(amount);
}
