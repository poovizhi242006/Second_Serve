/* Admin display preferences: theme, dates, time zone and start page.
   Loaded in <head> so the theme is set before anything is drawn. The server keeps the saved copy. */
const AdminPrefs = (() => {
  const KEY = 'secondserve_admin_prefs';
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  let value = { theme: 'LIGHT', language: 'en', timeZone: '', dateFormat: 'LONG', startPage: 'dashboard', trendMonths: 6, notifications: {}, notificationsSeenAt: '' };
  try {
    value = { ...value, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch { /* no usable copy in this browser: the defaults apply until the server answers */ }

  const zone = () => (value.timeZone ? { timeZone: value.timeZone } : {});
  const parts = (date, options) => Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', ...options })
      .formatToParts(date).map((part) => [part.type, part.value]));
  const format = (date, long, options) => {
    if (value.dateFormat === 'LONG') return date.toLocaleDateString('en-GB', { ...long, ...options });
    const { day, month, year } = parts(date, options);
    const text = value.dateFormat.replace('DD', day).replace('MM', month).replace('YYYY', year);
    return long.weekday ? `${date.toLocaleDateString('en-GB', { weekday: long.weekday, ...options })}, ${text}` : text;
  };
  const showTheme = (theme = value.theme) => {
    const dark = theme === 'DARK' || (theme === 'SYSTEM' && systemDark.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    window.dispatchEvent(new Event('secondserve:theme'));
  };
  systemDark.addEventListener('change', () => showTheme());
  showTheme();

  return {
    get value() { return value; },
    showTheme,
    isDark: () => document.documentElement.dataset.theme === 'dark',
    use(saved) {
      value = { ...value, ...saved };
      localStorage.setItem(KEY, JSON.stringify(value));
      showTheme();
    },
    date: (date, long = { day: 'numeric', month: 'short', year: 'numeric' }) => format(new Date(date), long, zone()),
    time: (date) => new Date(date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...zone() }),
    dateTime(date) { return `${this.date(date)}, ${this.time(date)}`; },
    // An appointment day such as "2026-12-31" is the hospital's own day, so no time zone is applied.
    calendarDay(day) {
      const date = new Date(`${day}T12:00:00Z`);
      return Number.isNaN(date.getTime()) ? String(day ?? '')
        : format(date, { day: 'numeric', month: 'short', year: 'numeric' }, { timeZone: 'UTC' });
    },
    dayKey(date) { const { day, month, year } = parts(new Date(date), zone()); return `${year}-${month}-${day}`; },
    hour: (date) => Number(new Date(date).toLocaleTimeString('en-GB', { hour: '2-digit', ...zone() }).slice(0, 2))
  };
})();
