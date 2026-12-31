/* Patient and hospital/doctor portal interface helpers: loading state, list search, phone labels, menu position.
   Holds no platform data; the page controllers own the data and actions. */
const PortalUI = {
  start() {
    const line = document.createElement('div');
    line.className = 'portal-sync';
    line.setAttribute('aria-hidden', 'true');
    document.body.append(line);
    document.querySelectorAll('.data-table').forEach((table) => this.labelCells(table));
    document.querySelectorAll('tbody[data-search]').forEach((body) => this.addSearch(body));
    this.showActiveMenuItem();
  },

  // On phones the menu scrolls sideways, so bring the current page into view.
  showActiveMenuItem() {
    const menu = document.querySelector('.sidebar-nav');
    const active = menu?.querySelector('.is-active');
    if (active && menu.scrollWidth > menu.clientWidth) {
      menu.scrollLeft = active.offsetLeft - menu.offsetLeft - (menu.clientWidth - active.offsetWidth) / 2;
    }
  },

  // While cloud data loads, saved content stays visible but cannot be edited: saving it could overwrite newer data.
  // Dialogs stay usable, because a doctor's first sign-in opens one straight away.
  setSyncing(syncing) {
    document.body.classList.toggle('is-syncing', syncing);
    document.querySelectorAll('.main-workspace > :not(dialog)').forEach((part) => { part.inert = syncing; });
  },

  ready() { document.body.classList.add('is-ready'); },

  // Column names shown beside each value on phones.
  labelCells(table) {
    const names = [...table.querySelectorAll('thead th')].map((cell) => cell.textContent.trim());
    const body = table.tBodies[0];
    if (!body) return;
    const label = () => [...body.rows].forEach((row) => {
      if (row.cells.length === names.length) [...row.cells].forEach((cell, index) => { cell.dataset.label = names[index]; });
    });
    label();
    new MutationObserver(label).observe(body, { childList: true });
  },

  // Search box and status filters, shown once a list is long enough to need them.
  addSearch(body) {
    const tools = document.createElement('div');
    tools.className = 'portal-tools';
    tools.innerHTML = `
      <label class="portal-search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
        <input type="search" />
      </label>
      <div class="portal-chips" role="group" aria-label="Filter by status"></div>
      <span class="portal-count" role="status"></span>`;
    const input = tools.querySelector('input');
    const chips = tools.querySelector('.portal-chips');
    const count = tools.querySelector('.portal-count');
    input.placeholder = body.dataset.search;
    input.setAttribute('aria-label', body.dataset.search);
    const none = document.createElement('p');
    none.className = 'portal-no-match';
    none.textContent = 'Nothing matches. Try another word or filter.';
    const list = body.closest('.table-responsive');
    list.before(tools);
    list.after(none);

    let wanted = '';
    let known = '';
    const statusOf = (row) => row.querySelector('.badge')?.textContent.trim().replace(/\s+/g, ' ') || '';
    const apply = () => {
      const rows = [...body.rows].filter((row) => row.cells.length > 1);
      const statuses = [...new Set(rows.map(statusOf).filter(Boolean))];
      if (!statuses.includes(wanted)) wanted = '';
      const key = JSON.stringify([statuses, wanted]);
      if (key !== known) {
        const focused = chips.contains(document.activeElement);
        known = key;
        chips.replaceChildren(...(statuses.length > 1 ? ['', ...statuses] : []).map((status) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.textContent = status ? status.charAt(0) + status.slice(1).toLowerCase() : 'All';
          chip.setAttribute('aria-pressed', String(status === wanted));
          chip.addEventListener('click', () => { wanted = status; apply(); });
          return chip;
        }));
        if (focused) chips.querySelector('[aria-pressed="true"]')?.focus();
      }
      const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;
      rows.forEach((row) => {
        // Menus and buttons in the row are not searched.
        const text = [...row.cells].filter((cell) => !cell.querySelector('button, select'))
          .map((cell) => cell.textContent).join(' ').toLowerCase();
        row.hidden = !(words.every((word) => text.includes(word)) && (!wanted || statusOf(row) === wanted));
        if (!row.hidden) shown += 1;
      });
      tools.hidden = rows.length < 4 && !input.value && !wanted;
      none.hidden = !rows.length || shown > 0;
      count.textContent = `${shown} of ${rows.length}`;
    };
    input.addEventListener('input', apply);
    new MutationObserver(apply).observe(body, { childList: true });
    apply();
  }
};
