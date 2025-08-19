import { Preferences } from '@capacitor/preferences';
import { LocalNotifications } from '@capacitor/local-notifications';

type Rem = { text: string; time: string; notifId?: number };

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const KEY = 'reminders:v1';

// Storage
async function loadReminders(): Promise<Rem[]> {
  const { value } = await Preferences.get({ key: KEY });
  return value ? (JSON.parse(value) as Rem[]) : [];
}
async function saveReminders(items: Rem[]) {
  await Preferences.set({ key: KEY, value: JSON.stringify(items) });
}

// Berechtigungen Local Notifications (neuere Plugins liefern { display: 'granted' | 'denied' })
async function ensureNotifPerm(): Promise<boolean> {
  try {
    const perm = await LocalNotifications.requestPermissions();
    // Einige Versionen liefern 'display', ältere 'granted' oder 'status'. Wir prüfen robust:
    const anyPerm = perm as any;
    if (anyPerm?.display) return anyPerm.display === 'granted';
    if (typeof anyPerm?.granted === 'boolean') return anyPerm.granted;
    if (anyPerm?.status) return anyPerm.status === 'granted';
    return false;
  } catch {
    return false;
  }
}

// ID-Helfer, damit IDs stabil bleiben (nicht nur Index)
function newNotifId() {
  return Math.floor(Date.now() % 1_000_000_000) + Math.floor(Math.random() * 10_000);
}

// Notification planen
async function scheduleNotification(rem: Rem): Promise<number | undefined> {
  const when = new Date(rem.time);
  if (isNaN(when.getTime()) || when.getTime() <= Date.now()) return undefined;

  const ok = await ensureNotifPerm();
  if (!ok) {
    console.warn('Benachrichtigungen nicht erlaubt.');
    return undefined;
  }

  const id = rem.notifId ?? newNotifId();

  await LocalNotifications.schedule({
    notifications: [
      {
        id,
        title: 'Erinnerung',
        body: rem.text || 'Erinnerung',
        schedule: { at: when },
      },
    ],
  });

  return id;
}

// Notification ggf. neu planen nach Edit
async function rescheduleIfNeeded(rem: Rem) {
  // (Optional: vorhandene ID beibehalten)
  rem.notifId = await scheduleNotification(rem);
}

// UI rendern
function renderReminders(items: Rem[]) {
  const list = $('#list');
  list.innerHTML = '';

  if (items.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'Keine Erinnerungen';
    list.appendChild(p);
    return;
  }

  items.forEach((item, idx) => {
    const li = document.createElement('li');

    const row = document.createElement('div');
    row.className = 'row';

    const textInput = document.createElement('input');
    textInput.type = 'text';
    textInput.value = item.text;
    textInput.disabled = true;

    const timeInput = document.createElement('input');
    timeInput.type = 'datetime-local';
    timeInput.value = item.time;
    timeInput.disabled = true;

    row.appendChild(textInput);
    row.appendChild(timeInput);

    const actions = document.createElement('div');
    actions.className = 'actions';

    const editBtn = document.createElement('button');
    editBtn.className = 'edit';
    editBtn.textContent = 'Bearbeiten';

    const delBtn = document.createElement('button');
    delBtn.className = 'delete';
    delBtn.textContent = 'Löschen';

    let editing = false;
    editBtn.onclick = async () => {
      if (!editing) {
        editing = true;
        textInput.disabled = false;
        timeInput.disabled = false;
        editBtn.textContent = 'Speichern';
        editBtn.className = 'save';
        textInput.focus();
      } else {
        // speichern
        editing = false;
        textInput.disabled = true;
        timeInput.disabled = true;
        editBtn.textContent = 'Bearbeiten';
        editBtn.className = 'edit';

        const next = await loadReminders();
        if (!next[idx]) return;
        next[idx].text = textInput.value.trim();
        next[idx].time = timeInput.value;

        // neu planen
        await rescheduleIfNeeded(next[idx]);
        await saveReminders(next);
        renderReminders(next);
      }
    };

    delBtn.onclick = async () => {
      const next = await loadReminders();
      next.splice(idx, 1);
      await saveReminders(next);
      renderReminders(next);
    };

    actions.appendChild(editBtn);
    actions.appendChild(delBtn);

    li.appendChild(row);
    li.appendChild(actions);
    list.appendChild(li);
  });
}

// Formular-Submit
async function addReminder(e: Event) {
  e.preventDefault();
  const textEl = $('#reminderText') as HTMLTextAreaElement;
  const timeEl = $('#reminderTime') as HTMLInputElement;

  const text = textEl.value.trim();
  const time = timeEl.value;

  if (!text || !time) return;

  const item: Rem = { text, time };

  const items = await loadReminders();
  // Notification planen (ID merken)
  item.notifId = await scheduleNotification(item);
  items.push(item);

  await saveReminders(items);
  renderReminders(items);

  textEl.value = '';
  timeEl.value = '';
}

async function main() {
  const items = await loadReminders();
  renderReminders(items);

  ($('#reminderForm') as HTMLFormElement).addEventListener('submit', addReminder);
}

window.addEventListener('DOMContentLoaded', () => {
  main().catch(console.error);
});