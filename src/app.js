import {
  birthdayDay, buildMonthGrid, dateKey, daysInMonth, daysUntilBirthday, daysUntilChristmas,
  formatBirthday, nzDateParts, turningAge,
} from './dates.js';
import {
  computeSpendSummary, formatCurrency, groups, normalizeUrl, safePhoto, validateBackupPayload,
} from './model.js';
import * as db from './db.js';
import { compressPhoto } from './photos.js';

const $ = selector => document.querySelector(selector);
const main = $('#main');
const personForm = $('#person-form');
const giftForm = $('#gift-form');
const assignForm = $('#assign-form');
const backupForm = $('#backup-form');
const confirmForm = $('#confirm-form');
const personDialog = $('#person-dialog');
const giftDialog = $('#gift-dialog');
const assignDialog = $('#assign-dialog');
const backupDialog = $('#backup-dialog');
const confirmDialog = $('#confirm-dialog');
const lightbox = $('#lightbox');
const names = { birthday: 'Birthday', christmas: 'Christmas', unallocated: 'Stash',
  idea: 'Idea', bought: 'Bought', given: 'Given' };
const monthFormat = new Intl.DateTimeFormat('en-NZ', { month: 'long', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en-NZ', {
  weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC',
});
const backupTimeFormat = new Intl.DateTimeFormat('en-NZ', {
  timeZone: 'Pacific/Auckland', hourCycle: 'h23', hour: '2-digit',
  minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset',
});

let people = [];
let gifts = [];
let spend;
let ready = false;
let query = '';
let occasion = 'birthday';
let selectedDate = nzDateParts();
let personIdBeingEdited;
let giftIdBeingEdited;
let giftIdBeingAssigned;
let photo = '';
let photoRequest = 0;
let photoLoading = false;
let confirmAction;
let noticeTimer;

function element(tag, className, ...children) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  for (const child of children) {
    if (child != null && child !== false) result.append(child);
  }
  return result;
}

function button(label, action, style = '') {
  const result = element('button', `button ${style}`.trim(), label);
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

function badge(text, tone = '') {
  return element('span', `badge ${tone}`.trim(), text);
}

function countText(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function countBadges({ ideas, bought }) {
  return element('div', 'badges', badge(countText(ideas, 'idea'), 'idea'), badge(`${bought} bought`, 'bought'));
}

function daysLabel(days) {
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`;
}

function field(form, name) {
  return form.elements.namedItem(name);
}

function heading(title, actions, description) {
  return element('div', 'page-heading',
    element('div', '', element('h1', '', title), description && element('p', 'muted', description)),
    actions && element('div', 'heading-actions', ...actions));
}

function empty(title, description, action) {
  return element('div', 'empty-state', element('h3', '', title), element('p', 'muted', description), action);
}

function personUrl(id) {
  return `#people/${encodeURIComponent(id)}`;
}

function getRoute() {
  const [tab, encodedId] = location.hash.slice(1).split('/');
  if (tab === 'people' && encodedId) {
    try {
      return { tab, personId: decodeURIComponent(encodedId) };
    } catch {
      return { tab };
    }
  }
  return { tab: ['calendar', 'people', 'stash'].includes(tab) ? tab : 'upcoming' };
}

function recipientLink(person, ...children) {
  const link = element('a', '', ...children);
  link.href = personUrl(person.id);
  return link;
}

function notify(text) {
  const notice = $('#notice');
  notice.textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 4500);
}

async function reload() {
  [people, gifts] = await Promise.all([db.getAll('people'), db.getAll('gifts')]);
  people.sort((a, b) => a.name.localeCompare(b.name, 'en-NZ'));
  spend = computeSpendSummary(gifts, people);
}

function birthdayLine(person, today) {
  const age = turningAge(person.birthYear, person.month, person.day, today);
  const birthday = formatBirthday(person.month, person.day);
  return age === null ? birthday : `${birthday} · Turning ${age}`;
}

function renderUpcoming() {
  const today = new Date();
  const days = daysUntilChristmas(today);
  const number = element('span', 'hero-number', days === 0 ? 'Today!' : String(days));
  const { ideas, bought } = spend.christmasCounts;
  const hero = element('section', 'christmas-hero',
    element('div', 'hero-content',
      element('h2', '', 'Christmas countdown'),
      element('div', 'hero-count', number,
        element('span', 'hero-unit', days === 0 ? 'Merry Christmas' : `${days === 1 ? 'day' : 'days'} to go`)),
      element('dl', 'hero-stats',
        heroStat('Bought', String(bought)), heroStat('Ideas', String(ideas)),
        heroStat('Total spent', formatCurrency(spend.christmasSpent), 'hero-spend'))),
    element('div', 'hero-art', element('i', 'gift-shape gift-shape-large'), element('i', 'gift-shape gift-shape-small'),
      element('span', 'sparkle sparkle-one', '✧'), element('span', 'sparkle sparkle-two', '✦'),
      element('span', 'sparkle sparkle-three', '✧')));
  hero.querySelector('.hero-art').setAttribute('aria-hidden', 'true');
  const rows = people.map(person => ({
    person, days: daysUntilBirthday(person.month, person.day, today),
  })).sort((a, b) => a.days - b.days).map(({ person, days }) => {
    const list = gifts.filter(gift => gift.personId === person.id && gift.occasion === 'birthday');
    const ideas = list.filter(gift => gift.status === 'idea').length;
    const row = recipientLink(person, avatar(person),
      element('div', 'row-text', element('strong', '', person.name), element('span', 'muted', birthdayLine(person, today))),
      countBadges({ ideas, bought: list.length - ideas }), badge(daysLabel(days), `countdown${days <= 14 ? ' birthday' : ''}`));
    row.className = 'person-row birthday-row';
    return row;
  });
  main.append(heading('Upcoming', [
    button('+ Add person', () => openPerson()),
    button('+ Add gift', () => openGift(), 'primary'),
  ]), hero,
  element('section', 'section',
    element('div', 'section-heading', element('h2', '', 'Upcoming birthdays')),
    rows.length ? element('div', 'row-list birthday-list', ...rows)
      : empty('No birthdays yet', 'Add a person to see their birthday countdown and start a gift list.',
        button('+ Add your first person', () => openPerson()))));
}

function heroStat(label, value, className) {
  return element('div', className, element('dt', '', label), element('dd', '', value));
}

function eventsOn({ year, month, day }) {
  return {
    birthdays: people.filter(person => person.month === month && birthdayDay(year, month, person.day) === day),
    christmas: month === 12 && day === 25,
  };
}

function moveMonth(offset) {
  const date = new Date(Date.UTC(selectedDate.year, selectedDate.month - 1 + offset, 1));
  selectedDate = { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: 1 };
  render();
  main.querySelector(offset < 0 ? '[data-prev]' : '[data-next]').focus();
}

function renderCalendar() {
  const { year, month, day } = selectedDate;
  const today = nzDateParts();
  const todayKey = dateKey(today.year, today.month, today.day);
  const currentKey = dateKey(year, month, day);
  const previous = button('‹', () => moveMonth(-1), 'icon-button');
  previous.setAttribute('aria-label', 'Previous month');
  previous.dataset.prev = '';
  const next = button('›', () => moveMonth(1), 'icon-button');
  next.setAttribute('aria-label', 'Next month');
  next.dataset.next = '';
  const goToday = button('Today', () => {
    selectedDate = nzDateParts();
    render();
    main.querySelector('[data-today]').focus();
  });
  goToday.dataset.today = '';
  const cells = buildMonthGrid(year, month).map(cell => {
    const key = dateKey(cell.year, cell.month, cell.day);
    const { birthdays, christmas } = eventsOn(cell);
    const dayButton = button(String(cell.day), () => {
      selectedDate = cell;
      render();
      main.querySelector('[aria-pressed="true"]').focus();
    }, ['day-button', !cell.inMonth && 'outside', birthdays.length && 'birthday-day', christmas && 'christmas-day']
      .filter(Boolean).join(' '));
    const label = dayFormat.format(Date.UTC(cell.year, cell.month - 1, cell.day));
    dayButton.setAttribute('aria-pressed', String(key === currentKey));
    if (key === todayKey) dayButton.setAttribute('aria-current', 'date');
    dayButton.setAttribute('aria-label', [label, birthdays.length && countText(birthdays.length, 'birthday'), christmas && 'Christmas']
      .filter(Boolean).join(', '));
    const markers = element('span', 'markers');
    markers.setAttribute('aria-hidden', 'true');
    if (birthdays.length) markers.append(element('i', 'birthday-dot'));
    if (christmas) markers.append(element('i', 'christmas-dot'));
    dayButton.append(markers);
    return dayButton;
  });
  const grid = element('div', 'calendar-grid',
    ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(name => element('span', 'weekday', name)),
    ...cells);
  const events = eventsOn(selectedDate);
  const eventRows = events.birthdays.map(person => {
    const link = recipientLink(person, avatar(person),
      element('strong', 'row-text', person.name), badge('Birthday', 'birthday'));
    link.className = 'person-row';
    return link;
  });
  if (events.christmas) {
    const icon = element('span', 'avatar christmas-avatar', '✦');
    icon.setAttribute('aria-hidden', 'true');
    const link = element('a', 'person-row', icon, element('strong', 'row-text', 'Christmas Day'),
      badge('View countdown', 'bought'));
    link.href = '#upcoming';
    eventRows.push(link);
  }
  main.append(heading('Calendar'),
    element('section', 'calendar-card',
      element('div', 'section-heading',
        element('h2', '', `${monthFormat.format(Date.UTC(year, month - 1, 1))} ${year}`),
        element('div', 'calendar-actions', previous, next, goToday)),
      grid, element('div', 'calendar-legend', badge('Birthday', 'birthday'), badge('Christmas', 'christmas'))),
    element('section', 'section card selected-day', element('h2', '', dayFormat.format(Date.UTC(year, month - 1, day))),
      eventRows.length ? element('div', 'row-list', ...eventRows) : element('p', 'muted', 'No events on this date.')));
}

function avatar(person) {
  const initials = person.name.trim().split(/\s+/u).slice(0, 2).map(word => [...word][0]).join('').toLocaleUpperCase('en-NZ');
  const icon = element('span', 'avatar', initials);
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function renderPeople() {
  const search = element('input', 'search');
  search.type = 'search';
  search.placeholder = 'Search names or groups';
  search.setAttribute('aria-label', 'Search people');
  search.value = query;
  const list = element('div', 'row-list');
  function renderList() {
    const term = query.trim().toLocaleLowerCase('en-NZ');
    const matches = people.filter(person => [person.name, person.group]
      .some(value => value?.toLocaleLowerCase('en-NZ').includes(term)));
    const rows = matches.map(person => {
      const row = recipientLink(person, avatar(person), element('div', 'row-text',
        element('strong', '', person.name),
        element('span', 'muted', formatBirthday(person.month, person.day))),
      person.group && badge(person.group), element('span', 'chevron', '›'));
      row.className = 'person-row';
      return row;
    });
    list.replaceChildren(...(rows.length ? rows : [people.length
      ? empty('No matching people', 'Try another name or group.')
      : empty('No people yet', 'Add someone to start planning their gifts.', button('+ Add person', () => openPerson()))]));
  }
  search.addEventListener('input', () => {
    query = search.value;
    renderList();
  });
  renderList();
  main.append(heading('People', [button('+ Add person', () => openPerson(), 'primary')]), search, list);
}

function renderPerson(person) {
  const totals = spend.byPerson[person.id];
  const back = element('a', 'text-link back-link', '‹ All people');
  back.href = '#people';
  const toggle = element('div', 'segmented');
  toggle.setAttribute('aria-label', 'Gift occasion');
  for (const option of ['birthday', 'christmas']) {
    const tab = button(names[option], () => {
      occasion = option;
      render();
      main.querySelector('.segmented [aria-pressed="true"]').focus();
    });
    tab.setAttribute('aria-pressed', String(option === occasion));
    toggle.append(tab);
  }
  const list = gifts.filter(gift => gift.personId === person.id && gift.occasion === occasion);
  main.append(back, heading(person.name, [button('Edit person', () => openPerson(person))]),
    element('section', 'person-profile card',
      element('div', 'profile-info', avatar(person), element('div', 'row-text',
        element('strong', '', birthdayLine(person, new Date())), person.group && badge(person.group))),
      person.notes && element('p', 'notes', person.notes),
      element('div', 'totals',
        element('div', '', element('strong', '', formatCurrency(totals.total)), element('span', '', 'Total spent')),
        element('div', '', element('strong', '', formatCurrency(totals.birthday)), element('span', '', 'Birthday')),
        element('div', '', element('strong', '', formatCurrency(totals.christmas)), element('span', '', 'Christmas')))),
    element('section', 'section',
      element('div', 'section-heading', toggle,
        button('+ Add gift', () => openGift({ personId: person.id, occasion }), 'primary')),
      giftList(list, `No ${names[occasion].toLowerCase()} gifts yet`, 'Save an idea or a gift you’ve already bought.')),
    button('Delete person', () => confirmDeletion(person, 'person'), 'quiet-danger'));
}

function renderStash() {
  const list = gifts.filter(gift => gift.personId === null && gift.occasion === 'unallocated');
  main.append(heading('Stash', [button('+ Add gift', () => openGift(), 'primary')],
    'Ideas and gifts you haven’t assigned to anyone yet.'),
  element('section', 'stash-summary',
    element('div', '', element('strong', '', countText(list.length, 'gift')), countBadges(spend.stashCounts)),
    element('div', '', element('strong', '', formatCurrency(spend.stashSpent)), element('span', '', 'Total spent'))),
  giftList(list, 'Your stash is empty', 'Save a gift here until you know who it’s for.'));
}

function giftList(list, emptyTitle, emptyDescription) {
  if (!list.length) return empty(emptyTitle, emptyDescription);
  const order = { idea: 0, bought: 1, given: 2 };
  const sorted = [...list].sort((a, b) => order[a.status] - order[b.status] || a.title.localeCompare(b.title, 'en-NZ'));
  return element('div', 'gift-grid', ...sorted.map(giftCard));
}

function giftCard(gift) {
  const image = safePhoto(gift.photo);
  const url = normalizeUrl(gift.link);
  const actions = [button('Edit', () => openGift(gift), 'gift-edit'),
    button('Delete', () => confirmDeletion(gift, 'gift'), 'quiet-danger')];
  if (gift.status === 'bought' && gift.price == null) {
    actions.unshift(button('Add price', () => openGift(gift, 'price'), 'soft-primary gift-edit'));
  }
  if (gift.status === 'idea') actions.unshift(button('Mark bought', event => markGiftBought(gift.id, event.currentTarget), 'mark-bought'));
  if (gift.personId === null) actions.unshift(button('Assign to person', () => openAssign(gift), 'soft-primary'));
  const photoButton = image && button('', () => {
    const fullImage = lightbox.querySelector('img');
    fullImage.src = image;
    fullImage.alt = gift.title;
    lightbox.showModal();
  }, 'gift-photo');
  if (photoButton) {
    photoButton.setAttribute('aria-label', `View photo for ${gift.title}`);
    const thumbnail = element('img');
    thumbnail.src = image;
    thumbnail.alt = '';
    thumbnail.loading = 'lazy';
    photoButton.append(thumbnail);
  }
  const link = url && element('a', 'text-link gift-link', '↗ ', new URL(url).hostname.replace(/^www\./i, ''));
  if (link) {
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  const card = element('article', 'gift-card card',
    element('div', 'gift-body',
      element('div', 'gift-top', photoButton,
        element('div', 'row-text', element('h3', '', gift.title),
          element('div', 'badges', badge(names[gift.status], gift.status),
            gift.price != null && element('strong', 'gift-price', formatCurrency(gift.price))))),
      gift.notes && element('p', 'notes', gift.notes), link),
    element('div', 'gift-actions', ...actions));
  card.dataset.giftId = gift.id;
  return card;
}

async function markGiftBought(id, control) {
  control.disabled = true;
  try {
    const previousGift = await db.markGiftBought(id);
    await reload();
    const restoreFocus = control.isConnected;
    render();
    if (restoreFocus) main.querySelector(`[data-gift-id="${CSS.escape(id)}"] .gift-edit`)?.focus();
    if (previousGift?.status === 'idea') notify('Gift marked as bought');
  } catch {
    notify('Could not mark gift as bought. Try again.');
  } finally {
    control.disabled = false;
  }
}

function render() {
  if (!ready) return;
  const { tab, personId } = getRoute();
  document.querySelectorAll('.site-nav a').forEach(link => {
    if (link.hash === `#${tab}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  main.replaceChildren();
  if (tab === 'calendar') renderCalendar();
  else if (tab === 'stash') renderStash();
  else if (tab === 'people') {
    const person = people.find(candidate => candidate.id === personId);
    if (person) renderPerson(person);
    else renderPeople();
  } else renderUpcoming();
}

function showError(form, message = '') {
  const error = form.querySelector('.form-error');
  error.textContent = message;
  error.hidden = !message;
}

function handleSubmit(form, action) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (form.dataset.busy) return;
    showError(form);
    const submit = form.querySelector('[type="submit"]');
    form.dataset.busy = 'true';
    submit.disabled = true;
    try {
      await action();
    } catch (error) {
      showError(form, error.message || 'Something went wrong. Try again.');
    } finally {
      delete form.dataset.busy;
      submit.disabled = false;
    }
  });
}

document.querySelectorAll('dialog').forEach(dialog => {
  dialog.addEventListener('cancel', event => {
    if (dialog.querySelector('form[data-busy]')) event.preventDefault();
  });
  dialog.querySelectorAll('[data-close]').forEach(control => {
    control.addEventListener('click', () => {
      if (!dialog.querySelector('form[data-busy]')) dialog.close();
    });
  });
});

function option(label, value) {
  const result = element('option', '', label);
  result.value = value;
  return result;
}

const personMonth = field(personForm, 'month');
const personDay = field(personForm, 'day');
personMonth.append(...Array.from({ length: 12 }, (_, index) =>
  option(monthFormat.format(Date.UTC(2000, index, 1)), index + 1)));
field(personForm, 'group').append(...groups.map(group => option(group, group)));

function updateDayOptions(preferred = Number(personDay.value)) {
  const count = daysInMonth(2000, Number(personMonth.value));
  personDay.replaceChildren(...Array.from({ length: count }, (_, index) => option(String(index + 1), index + 1)));
  personDay.value = Math.min(preferred || 1, count);
}
personMonth.addEventListener('change', () => updateDayOptions());

function openPerson(person = {}) {
  personForm.reset();
  showError(personForm);
  personIdBeingEdited = person.id;
  $('#person-form-title').textContent = person.id ? 'Edit person' : 'Add person';
  const today = nzDateParts();
  field(personForm, 'name').value = person.name ?? '';
  personMonth.value = person.month ?? today.month;
  updateDayOptions(person.day ?? today.day);
  field(personForm, 'birthYear').value = person.birthYear ?? '';
  field(personForm, 'birthYear').max = today.year;
  field(personForm, 'group').value = person.group ?? '';
  field(personForm, 'notes').value = person.notes ?? '';
  personDialog.showModal();
  field(personForm, 'name').focus();
}

handleSubmit(personForm, async () => {
  const data = new FormData(personForm);
  const name = data.get('name').trim();
  if (!name) throw new Error('Enter a name.');
  const id = personIdBeingEdited ?? crypto.randomUUID();
  await db.put('people', {
    id, name, month: Number(data.get('month')), day: Number(data.get('day')),
    birthYear: data.get('birthYear') ? Number(data.get('birthYear')) : null,
    group: data.get('group'), notes: data.get('notes').trim(),
  });
  await reload();
  personDialog.close();
  if (location.hash === personUrl(id)) render();
  else location.hash = personUrl(id);
  notify(personIdBeingEdited ? 'Person updated' : 'Person added');
});

function recipientOptions(form, allowStash) {
  const first = allowStash ? option('Stash', '') : option('Choose a person', '');
  if (!allowStash) first.disabled = true;
  field(form, 'personId').replaceChildren(first, ...people.map(person => option(person.name, person.id)));
}

const giftRecipient = field(giftForm, 'personId');
const giftOccasion = field(giftForm, 'occasion');
const giftStatus = field(giftForm, 'status');
const giftPhoto = field(giftForm, 'photo');
const giftLink = field(giftForm, 'link');

function updateOccasion() {
  const inStash = !giftRecipient.value;
  giftOccasion.disabled = inStash;
  giftOccasion.options[0].disabled = !inStash;
  if (inStash) giftOccasion.value = 'unallocated';
  else if (giftOccasion.value === 'unallocated') giftOccasion.value = 'birthday';
}

function updatePrice() {
  giftForm.querySelector('.price-field').classList.toggle('highlight', giftStatus.value !== 'idea');
}

function updatePhoto() {
  const preview = $('#photo-preview');
  preview.hidden = !photo;
  const image = preview.querySelector('img');
  if (photo) image.src = photo;
  else image.removeAttribute('src');
}

function updateLink() {
  const preview = $('#link-preview');
  const url = normalizeUrl(giftLink.value);
  preview.hidden = !url;
  if (url) preview.href = url;
  else preview.removeAttribute('href');
}

giftRecipient.addEventListener('change', updateOccasion);
giftStatus.addEventListener('change', updatePrice);
giftLink.addEventListener('input', updateLink);
giftPhoto.addEventListener('change', async () => {
  const file = giftPhoto.files[0];
  if (!file) return;
  const request = ++photoRequest;
  photoLoading = true;
  showError(giftForm);
  try {
    const compressed = await compressPhoto(file);
    if (request === photoRequest && giftDialog.open) {
      if (!safePhoto(compressed)) throw new Error('This photo could not be processed.');
      photo = compressed;
      updatePhoto();
    }
  } catch {
    if (request === photoRequest && giftDialog.open) showError(giftForm, 'This photo could not be opened. Choose another image.');
  } finally {
    if (request === photoRequest) {
      photoLoading = false;
      giftPhoto.value = '';
    }
  }
});
$('#remove-photo').addEventListener('click', () => {
  photoRequest++;
  photoLoading = false;
  giftPhoto.value = '';
  photo = '';
  updatePhoto();
});

function openGift(gift = {}, focusField = 'title') {
  giftForm.reset();
  showError(giftForm);
  giftIdBeingEdited = gift.id;
  photoRequest++;
  photoLoading = false;
  photo = safePhoto(gift.photo);
  recipientOptions(giftForm, true);
  $('#gift-form-title').textContent = gift.id ? 'Edit gift' : 'Add gift';
  field(giftForm, 'title').value = gift.title ?? '';
  giftRecipient.value = gift.personId ?? '';
  giftOccasion.value = gift.occasion ?? 'unallocated';
  giftStatus.value = gift.status ?? 'idea';
  field(giftForm, 'price').value = gift.price ?? '';
  giftLink.value = gift.link ?? '';
  field(giftForm, 'notes').value = gift.notes ?? '';
  updateOccasion();
  updatePrice();
  updatePhoto();
  updateLink();
  giftDialog.showModal();
  field(giftForm, focusField).focus();
}

handleSubmit(giftForm, async () => {
  if (photoLoading) throw new Error('Wait for the photo preview before saving.');
  const data = new FormData(giftForm);
  const title = data.get('title').trim();
  const link = normalizeUrl(data.get('link'));
  if (!title) throw new Error('Enter a gift title.');
  if (data.get('link').trim() && !link) throw new Error('Enter a valid website link.');
  const personId = giftRecipient.value || null;
  await db.put('gifts', {
    id: giftIdBeingEdited ?? crypto.randomUUID(), title, personId,
    occasion: personId ? giftOccasion.value : 'unallocated', status: giftStatus.value,
    price: data.get('price') === '' ? null : Number(data.get('price')),
    notes: data.get('notes').trim(), link, photo,
  });
  await reload();
  giftDialog.close();
  render();
  notify(giftIdBeingEdited ? 'Gift updated' : 'Gift added');
});

function openAssign(gift) {
  if (!people.length) {
    openPerson();
    notify('Add a person before assigning a gift.');
    return;
  }
  assignForm.reset();
  showError(assignForm);
  recipientOptions(assignForm, false);
  $('#assign-gift-name').textContent = gift.title;
  giftIdBeingAssigned = gift.id;
  assignDialog.showModal();
  field(assignForm, 'personId').focus();
}

handleSubmit(assignForm, async () => {
  const gift = gifts.find(candidate => candidate.id === giftIdBeingAssigned);
  if (!gift || gift.personId !== null) throw new Error('This gift is no longer in your stash.');
  const data = new FormData(assignForm);
  await db.put('gifts', { ...gift, personId: data.get('personId'), occasion: data.get('occasion') });
  await reload();
  assignDialog.close();
  render();
  const person = people.find(candidate => candidate.id === data.get('personId'));
  notify(`Gift assigned to ${person.name}`);
});

function confirm(title, copy, label, action) {
  $('#confirm-title').textContent = title;
  $('#confirm-copy').textContent = copy;
  $('#confirm-action').textContent = label;
  showError(confirmForm);
  confirmAction = action;
  confirmDialog.showModal();
}

handleSubmit(confirmForm, async () => {
  await confirmAction();
  confirmDialog.close();
});

function confirmDeletion(record, type) {
  const isPerson = type === 'person';
  const copy = isPerson ? `Remove ${record.name}? Their gifts will move to your stash.`
    : `Remove “${record.title}” from GiftVault?`;
  confirm(`Delete ${type}`, copy, `Delete ${type}`, async () => {
    if (isPerson) await db.removePerson(record.id);
    else await db.delete('gifts', record.id);
    await reload();
    if (isPerson) location.hash = '#people';
    else render();
    notify(isPerson ? 'Person deleted' : 'Gift deleted');
  });
}

$('#open-backup').addEventListener('click', () => {
  backupForm.reset();
  showError(backupForm);
  backupDialog.showModal();
});

$('#export-backup').addEventListener('click', async () => {
  try {
    await reload();
    render();
    const now = new Date();
    const { year, month, day } = nzDateParts(now);
    const dayKey = dateKey(year, month, day);
    const parts = Object.fromEntries(backupTimeFormat.formatToParts(now).map(({ type, value }) => [type, value]));
    const exportedAt = `${dayKey}T${parts.hour}:${parts.minute}:${parts.second}${parts.timeZoneName.slice(3)}`;
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt, people, gifts }, null, 2)],
      { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = element('a');
    link.href = url;
    link.download = `giftvault-backup-${dayKey}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  } catch {
    showError(backupForm, 'The backup could not be created. Try again.');
  }
});

handleSubmit(backupForm, async () => {
  const file = field(backupForm, 'backup').files[0];
  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    throw new Error('This file could not be read as JSON.');
  }
  const result = validateBackupPayload(payload);
  if (!result.ok) throw new Error(result.error);
  const count = countText(result.people.length, 'person', 'people');
  const giftCount = countText(result.gifts.length, 'gift');
  confirm('Restore backup?', `Replace this device’s GiftVault data with ${count} and ${giftCount} from the backup?`,
    'Restore backup', async () => {
      await db.clearAndRestore(result.people, result.gifts);
      await reload();
      backupDialog.close();
      render();
      notify('Backup restored');
    });
});

lightbox.addEventListener('click', event => {
  if (event.target === lightbox) lightbox.close();
});
lightbox.addEventListener('close', () => lightbox.querySelector('img').removeAttribute('src'));

window.addEventListener('hashchange', () => {
  occasion = 'birthday';
  render();
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

try {
  await reload();
  ready = true;
  render();
} catch {
  main.replaceChildren(heading('GiftVault could not open', null,
    'Check that this browser allows local storage, then reload the page.'));
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url))
    .catch(error => console.warn('GiftVault offline setup failed.', error));
}
