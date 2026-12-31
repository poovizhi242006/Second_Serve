/* Admin portal interface helpers: list search, filters, tabs, number animation and menu position.
   Holds no platform data; admin-dashboard.js owns the data and actions. */
const AdminUI = {
  start() {
    const line = document.createElement('div');
    line.className = 'admin-sync';
    line.setAttribute('aria-hidden', 'true');
    document.body.append(line);
    const menu = document.querySelector('.sidebar-nav');
    const active = menu?.querySelector('.is-active');
    if (menu && active && menu.scrollWidth > menu.clientWidth) {
      menu.scrollLeft = active.offsetLeft - (menu.clientWidth - active.offsetWidth) / 2;
    }
    this.bindMenu();
    document.querySelectorAll('.data-table').forEach((table) => this.labelCells(table));
    document.querySelectorAll('[data-filter-for]').forEach((tools) => this.bindFilter(tools));
    this.bindTabs();
    this.bindReset();
  },

  bindMenu() {
    const button = document.getElementById('menuToggle');
    if (!button) return;
    const { body } = document;
    const bar = document.querySelector('.sidebar');
    const word = button.querySelector('.menu-word');
    let closing = 0;
    const isOpen = () => button.getAttribute('aria-expanded') === 'true';
    const setOpen = (open) => {
      if (open === isOpen()) return;
      clearTimeout(closing);
      if (open && !body.classList.contains('menu-open')) body.style.setProperty('--menu-bar', `${bar.offsetHeight}px`);
      button.setAttribute('aria-expanded', String(open));
      word.textContent = open ? 'Close' : 'Menu';
      body.classList.toggle('menu-closing', !open);
      if (open) body.classList.add('menu-open');
      else closing = setTimeout(() => body.classList.remove('menu-open', 'menu-closing'), 200);
    };
    button.addEventListener('click', () => setOpen(!isOpen()));
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !isOpen()) return;
      setOpen(false);
      button.focus();
    });
    // A tap on the page behind, a chosen page, or moving on with the keyboard closes it.
    document.addEventListener('click', (event) => {
      if (isOpen() && (!bar.contains(event.target) || event.target.closest('a'))) setOpen(false);
    });
    bar.addEventListener('focusout', (event) => {
      if (event.relatedTarget && !bar.contains(event.relatedTarget)) setOpen(false);
    });
    window.matchMedia('(max-width: 700px)').addEventListener('change', () => setOpen(false));
  },

  // While cloud data loads, saved rows stay visible but cannot be edited: saving them could overwrite newer data.
  setSyncing(syncing) {
    document.body.classList.toggle('is-syncing', syncing);
    const main = document.querySelector('.main-workspace');
    if (main) main.inert = syncing;
  },

  ready() { document.body.classList.add('is-ready'); },

  // Column names shown beside each value on phones.
  labelCells(table) {
    const names = [...table.querySelectorAll('thead th')].map((cell) => cell.textContent.trim());
    const body = table.tBodies[0];
    const label = () => [...body.rows].forEach((row) => {
      if (row.cells.length === names.length) [...row.cells].forEach((cell, index) => { cell.dataset.label = names[index]; });
    });
    label();
    new MutationObserver(label).observe(body, { childList: true });
  },

  bindFilter(tools) {
    const body = document.getElementById(tools.dataset.filterFor);
    if (!body) return;
    const input = tools.querySelector('input');
    const chips = [...tools.querySelectorAll('[data-chip]')];
    const count = tools.querySelector('.admin-count');
    const none = document.createElement('p');
    none.className = 'admin-no-match';
    none.textContent = 'Nothing matches. Try another word or filter.';
    none.hidden = true;
    body.closest('.table-responsive').after(none);
    const apply = () => {
      const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const wanted = chips.find((chip) => chip.getAttribute('aria-pressed') === 'true')?.dataset.chip || '';
      const rows = [...body.rows].filter((row) => !row.querySelector('.empty-state'));
      let shown = 0;
      rows.forEach((row) => {
        // Menus and buttons in the row are not searched.
        const text = [...row.cells].filter((cell) => !cell.querySelector('button, select'))
          .map((cell) => cell.textContent).join(' ').toLowerCase();
        const status = row.querySelector('.badge')?.textContent.trim() || '';
        const match = words.every((word) => text.includes(word)) && (!wanted || status === wanted);
        row.hidden = !match;
        if (match) shown += 1;
      });
      none.hidden = !rows.length || shown > 0;
      if (count) count.textContent = rows.length ? `${shown} of ${rows.length}` : '';
    };
    input.addEventListener('input', apply);
    chips.forEach((chip) => chip.addEventListener('click', () => {
      chips.forEach((item) => item.setAttribute('aria-pressed', String(item === chip)));
      apply();
    }));
    new MutationObserver(apply).observe(body, { childList: true });
    apply();
  },

  bindTabs() {
    const tabs = [...document.querySelectorAll('.admin-tabs [role="tab"]')];
    if (!tabs.length) return;
    const open = (tab, focus = false) => {
      tabs.forEach((item) => {
        const selected = item === tab;
        item.setAttribute('aria-selected', String(selected));
        item.tabIndex = selected ? 0 : -1;
        document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
      });
      if (focus) tab.focus();
    };
    const fromAddress = () => tabs.find((tab) => `#${tab.dataset.tab}` === window.location.hash);
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => {
        open(tab);
        window.history.replaceState(null, '', `#${tab.dataset.tab}`);
      });
      tab.addEventListener('keydown', (event) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        open(tabs[(index + step + tabs.length) % tabs.length], true);
      });
    });
    window.addEventListener('hashchange', () => { if (fromAddress()) open(fromAddress()); });
    open(fromAddress() || tabs[0]);
  },

  setTabCount(name, total) {
    const badge = document.querySelector(`[data-tab="${name}"] b`);
    if (badge) badge.textContent = total;
  },

  bindReset() {
    const word = document.getElementById('resetConfirmWord');
    const button = document.getElementById('resetDemoStateBtn');
    if (!word || !button) return;
    word.addEventListener('input', () => { button.disabled = word.value.trim() !== 'RESET'; });
  },

  // Counts up the first time only; later updates change the number directly.
  setNumber(id, value, format = String) {
    const element = document.getElementById(id);
    if (!element) return;
    const still = !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const first = !element.dataset.counted;
    element.dataset.counted = 'true';
    element.dataset.value = value;
    if (still || !first || !value) { element.textContent = format(value); return; }
    const begin = performance.now();
    const step = (now) => {
      if (element.dataset.value !== String(value)) return;
      const part = Math.min(1, Math.max(0, (now - begin) / 700));
      element.textContent = format(Math.round(value * (1 - (1 - part) ** 3)));
      if (part < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    // Animation frames pause in a background tab, so make sure the real number is shown.
    setTimeout(() => { if (element.dataset.value === String(value)) element.textContent = format(value); }, 800);
  },

  renderAttention(items) {
    const box = document.getElementById('adminAttention');
    if (!box) return;
    const open = items.filter((item) => item.total > 0);
    box.innerHTML = `<strong>Needs your attention${open.length ? `<b>${open.length}</b>` : ''}</strong>` + (open.length
      ? open.map((item) => `<a href="${item.href}"><b>${item.total}</b> ${item.total === 1 ? item.one : item.label}<i aria-hidden="true">→</i></a>`).join('')
      : '<p>Nothing is waiting for you right now.</p>');
  }
};
