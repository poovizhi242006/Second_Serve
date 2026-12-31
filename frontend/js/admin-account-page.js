/* Administrator account and security center (portals/admin/profile.html).
   Every value shown here comes from the server or the platform records; nothing is made up. */
const AdminAccountPage = {
  db: null,
  bound: false,
  // Lists that load page by page from the activity history.
  lists: {
    recent: { box: 'recentList', limit: 4, empty: 'Your sign-ins and changes will appear here.' },
    logins: { box: 'loginHistory', more: 'loginMore', category: 'SIGN_IN', empty: 'No sign-ins recorded yet.' },
    security: { box: 'securityEvents', more: 'securityMore', category: 'SECURITY', empty: 'No security changes yet.' },
    activity: { box: 'activityList', more: 'activityMore', days: true, empty: 'Nothing recorded yet. Your actions will appear here.' }
  },

  ICONS: {
    SIGN_IN: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5M15 12H3"/>',
    SECURITY: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    PROFILE: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    SETTINGS: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    ADMIN: '<path d="m9 11 3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
    device: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>'
  },

  el: (id) => document.getElementById(id),
  icon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${this.ICONS[name]}</svg>`;
  },
  text(id, value) { this.el(id).textContent = value; },
  admin() {
    return this.db.users.find((user) => user.id === this.db.adminUserId && user.role === 'ADMIN') || Auth.getCurrentUser('ADMIN');
  },
  ago(date) {
    const minutes = Math.round((Date.now() - Date.parse(date)) / 60000);
    if (minutes < 2) return 'Active now';
    if (minutes < 60) return `Active ${minutes} minutes ago`;
    return `Last active ${AdminPrefs.dateTime(date)}`;
  },

  /* ---------- Drawing ---------- */

  render(db) {
    this.db = db;
    if (!this.bound) this.bind();
    const admin = this.admin();
    const session = Auth.getCurrentUser('ADMIN');
    // The name may have been changed in another browser.
    if (session && (session.fullName !== admin.fullName || session.phone !== admin.phone)) {
      Auth.updateCurrentUser({ ...session, fullName: admin.fullName, phone: admin.phone || '' });
    }
    AdminAccount.showIdentity();
    this.renderHeader(admin);
    this.renderDetails(admin);
    this.renderAccount(admin);
    this.renderNotices();
  },

  renderHeader(admin) {
    const { data } = AdminAccount;
    this.text('profileHeading', admin.fullName);
    this.text('profileEmailLine', admin.email);
    AdminAccount.paintAvatar(this.el('profileAvatar'), admin.fullName);
    AdminAccount.paintAvatar(this.el('photoPreview'), admin.fullName, this.newPhoto || undefined);
    const created = Number.isNaN(Date.parse(admin.createdAt || '')) ? '' : AdminPrefs.date(admin.createdAt);
    this.passLine('profileSince', created);
    this.passLine('profileStatus', data && (data.active ? 'Active' : 'Not active'));
    this.passLine('profileUpdated', data?.updatedAt && AdminPrefs.date(data.updatedAt));
    this.text('tile-personal', admin.phone || 'Add a phone');
  },

  // A line of the pass is shown only when its value is known.
  passLine(id, value) {
    this.text(id, value || '');
    this.el(id).parentElement.hidden = !value;
  },

  renderDetails(admin) {
    // Keep what is being typed when new platform data arrives.
    if (this.el('adminProfileForm').dataset.edited) return;
    this.el('profileName').value = admin.fullName || '';
    this.el('profilePhone').value = admin.phone || '';
  },

  renderAccount(admin) {
    const { data, state } = AdminAccount;
    const ready = state === 'ready';
    const notice = this.el('accountNotice');
    notice.hidden = !['outdated', 'offline'].includes(state);
    if (!notice.hidden) {
      notice.textContent = state === 'outdated'
        ? 'The live server has not been updated yet. You can change your name and phone now. Password, picture, sessions, preferences and history start working after the update.'
        : 'The secure server is not answering. Check your internet connection and reload this page.';
    }
    document.querySelectorAll('[data-needs-server]').forEach((area) => { area.inert = !ready; area.classList.toggle('is-off', !ready); });
    this.el('photoRemove').hidden = !data?.photo || Boolean(this.newPhoto);
    this.text('infoEmail', admin.email);
    this.text('infoCreated', Number.isNaN(Date.parse(admin.createdAt || '')) ? 'Not recorded' : AdminPrefs.date(admin.createdAt));
    if (!ready) {
      if (state !== 'loading') ['glancePassword', 'glanceSessions', 'glanceLogin', 'glanceNotices'].forEach((id) => this.text(id, 'Not available yet'));
      return;
    }

    const updated = data.updatedAt ? AdminPrefs.dateTime(data.updatedAt) : 'No changes yet';
    const password = data.passwordChangedAt ? `Changed ${AdminPrefs.date(data.passwordChangedAt)}` : 'Not changed on this page yet';
    this.text('infoStatus', data.active ? 'Active' : 'Not active');
    this.text('accessStatus', data.active ? 'Active' : 'Not active');
    this.text('infoUpdated', updated);
    this.text('passwordAge', password);
    this.text('glancePassword', password);
    this.text('glanceSessions', data.sessions.length === 1 ? 'Only this device' : `${data.sessions.length} devices`);
    this.text('tile-security', data.sessions.length === 1 ? '1 device' : `${data.sessions.length} devices`);
    this.text('tile-preferences', { LIGHT: 'Light theme', DARK: 'Dark theme', SYSTEM: 'Device theme' }[AdminPrefs.value.theme]);
    this.renderSessions(data.sessions);
    this.renderPreferences();
    this.renderSwitches();
    if (!this.listsLoaded) {
      this.listsLoaded = true;
      Object.keys(this.lists).forEach((name) => this.loadList(name));
    }
  },

  renderSessions(sessions) {
    this.el('sessionList').innerHTML = sessions.map((session) => `
      <li>
        <span class="account-icon">${this.icon(/iPhone|Android|iPad/.test(session.device) ? 'phone' : 'device')}</span>
        <div><strong>${UI.escapeHtml(session.browser)} on ${UI.escapeHtml(session.device)}${session.current ? '<b class="account-tag">This device</b>' : ''}</strong>
        <small>${session.current ? 'Active now' : this.ago(session.lastSeenAt)} · Signed in ${AdminPrefs.dateTime(session.createdAt)}</small></div>
        ${session.current ? '' : `<button type="button" class="btn btn-outline btn-sm" data-end-session="${UI.escapeHtml(session.id)}">Sign out</button>`}
      </li>`).join('');
    this.el('endOthers').hidden = sessions.length < 2;
  },

  renderNotices() {
    const all = AdminAccount.state === 'ready' ? AdminAccount.notices(this.db) : [];
    const item = (notice) => `
      <li><a href="${notice.href}"><i aria-hidden="true"></i><span><strong>${UI.escapeHtml(notice.title)}</strong><small>${UI.escapeHtml(notice.detail || '')}</small></span><time>${AdminPrefs.dateTime(notice.time)}</time></a></li>`;
    this.el('noticeList').innerHTML = all.slice(0, 20).map(item).join('')
      || '<li class="account-empty">You have seen everything. New activity will appear here.</li>';
    this.text('noticeCount', all.length > 20 ? `Showing the newest 20 of ${all.length}` : `${all.length} new`);
    this.el('noticesRead').hidden = !all.length;
    if (AdminAccount.state === 'ready') {
      this.text('glanceNotices', all.length ? `${all.length} new` : 'Nothing new');
      this.text('tile-notifications', all.length ? `${all.length} new` : 'Nothing new');
    }
    AdminAccount.showBadge(this.db);
  },

  renderPreferences() {
    const form = this.el('preferencesForm');
    if (form.dataset.edited) return;
    const saved = AdminPrefs.value;
    const zones = this.el('prefZone');
    if (zones.options.length === 1) {
      const names = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
      if (saved.timeZone && !names.includes(saved.timeZone)) names.push(saved.timeZone);
      names.forEach((name) => zones.add(new Option(name.replace(/_/g, ' '), name)));
    }
    form.elements.theme.value = saved.theme;
    zones.value = saved.timeZone;
    this.el('prefDate').value = saved.dateFormat;
    this.el('prefStart').value = saved.startPage;
    this.el('prefTrend').value = String(saved.trendMonths);
  },

  renderSwitches() {
    document.querySelectorAll('[data-notice-type]').forEach((input) => {
      input.checked = AdminPrefs.value.notifications?.[input.dataset.noticeType] !== false;
    });
  },

  /* ---------- History lists ---------- */

  async loadList(name, page = 0) {
    const list = this.lists[name];
    const box = this.el(list.box);
    const more = list.more ? this.el(list.more) : {};
    const request = (list.request || 0) + 1;
    list.request = request;
    const query = new URLSearchParams({ page });
    if (list.category) query.set('category', list.category);
    let filtered = false;
    if (name === 'activity') {
      const day = (id, end) => {
        const value = this.el(id).value;
        // The end date is included, so it runs to the start of the next day.
        return value ? new Date(new Date(`${value}T00:00:00`).getTime() + (end ? 86400000 : 0)).toISOString() : '';
      };
      Object.entries({ category: this.el('activityCategory').value, from: day('activityFrom'), to: day('activityTo', true), text: this.el('activitySearch').value.trim() })
        .forEach(([key, value]) => { if (value) { query.set(key, value); filtered = true; } });
    }
    more.disabled = true;
    box.setAttribute('aria-busy', 'true');
    try {
      const result = await BackendApi.request(`/admin/account/events?${query}`);
      if (request !== list.request) return;
      if (!page) { box.innerHTML = ''; list.day = ''; }
      box.insertAdjacentHTML('beforeend', result.events.slice(0, list.limit).map((event) => this.eventRow(event, list)).join('')
        || (page ? '' : `<li class="account-empty">${filtered ? 'Nothing matches. Try other filters.' : list.empty}</li>`));
      list.page = page;
      more.hidden = !result.more;
      if (name === 'recent' && result.events.length) this.text('tile-activity', AdminPrefs.dayKey(result.events[0].createdAt) === AdminPrefs.dayKey(new Date()) ? 'Last today' : `Last ${AdminPrefs.date(result.events[0].createdAt)}`);
      if (name === 'logins' && !page) {
        const last = result.events.filter((event) => event.type === 'SIGNED_IN')[1];
        this.text('glanceLogin', last ? AdminPrefs.dateTime(last.createdAt) : 'This is your first recorded sign-in');
      }
    } catch (error) {
      if (request !== list.request) return;
      if (!page) box.innerHTML = '<li class="account-empty">This list could not be loaded. Reload the page to try again.</li>';
      else UI.showToast(`Could not load more: ${error.message}`, 'error');
    } finally {
      if (request === list.request) {
        more.disabled = false;
        box.removeAttribute('aria-busy');
      }
    }
  },

  eventRow(event, list) {
    const key = AdminPrefs.dayKey(event.createdAt);
    let heading = '';
    if (list.days && key !== list.day) {
      list.day = key;
      heading = `<li class="account-day">${key === AdminPrefs.dayKey(new Date()) ? 'Today' : AdminPrefs.date(event.createdAt, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</li>`;
    }
    return `${heading}<li class="${event.success ? '' : 'is-failed'}">
      <span class="account-icon">${this.icon(event.category)}</span>
      <div><strong>${UI.escapeHtml(event.description)}</strong><small>${UI.escapeHtml(event.browser)} on ${UI.escapeHtml(event.device)}</small></div>
      <time>${list.days ? AdminPrefs.time(event.createdAt) : AdminPrefs.dateTime(event.createdAt)}</time></li>`;
  },

  // Reads the account again after a change and redraws everything that depends on it.
  async refresh() {
    await AdminAccount.load();
    this.render(this.db);
    Object.keys(this.lists).forEach((name) => this.loadList(name));
  },

  /* ---------- Actions ---------- */

  // Runs a save with the button busy, and always says how it ended.
  async run(button, action, failure) {
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Saving…';
    try {
      await action();
      return true;
    } catch (error) {
      if (error.status === 401) Auth.endAdminSession();
      else UI.showToast(`${failure} ${error.message}`, 'error');
      return false;
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  },

  confirm: (title, message, confirmText, noteText) => UI.confirmDialog({
    title, message, confirmText, cancelText: 'Cancel', tone: 'danger', eyebrowText: 'SECONDSERVE · YOUR ACCOUNT', noteText
  }),

  bind() {
    this.bound = true;
    this.bindDetails();
    this.bindPhoto();
    this.bindPassword();
    this.bindSessions();
    this.bindPreferences();
    this.bindNotices();
    this.bindHistory();
    document.querySelectorAll('[data-open-tab]').forEach((link) => link.addEventListener('click', (event) => {
      event.preventDefault();
      const tab = document.querySelector(`[data-tab="${link.dataset.openTab}"]`);
      tab.click();
      tab.scrollIntoView({ block: 'nearest', inline: 'center' });
      if (link.id === 'editProfile') this.el('profileName').focus();
    }));
    this.el('downloadAccount').addEventListener('click', (event) => this.download(event.currentTarget));
    this.el('accountSignOut').addEventListener('click', () => Auth.logout());
  },

  bindDetails() {
    const form = this.el('adminProfileForm');
    form.addEventListener('input', () => { form.dataset.edited = 'true'; });
    form.addEventListener('reset', (event) => {
      event.preventDefault();
      delete form.dataset.edited;
      this.renderDetails(this.admin());
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const fullName = this.el('profileName').value.trim().replace(/\s+/g, ' ');
      const phone = this.el('profilePhone').value.trim();
      if (!fullName) {
        UI.showToast('Enter your name.', 'error');
        return;
      }
      let inCloud = false;
      const saved = await this.run(this.el('profileSave'), async () => {
        if (AdminAccount.state === 'ready') await BackendApi.request('/admin/account/profile', { method: 'PUT', body: { fullName, phone } });
        // Saving writes the whole platform record, so start from the newest copy.
        const latest = await MockBackend.syncNow();
        const account = latest.users.find((user) => user.id === latest.adminUserId && user.role === 'ADMIN');
        if (!account) throw new Error('Your admin account was not found. Sign out and sign in again.');
        account.fullName = fullName;
        account.phone = phone;
        inCloud = await MockBackend.save(latest);
        this.db = latest;
        Auth.updateCurrentUser({ ...Auth.getCurrentUser('ADMIN'), fullName, phone });
      }, 'Your details were not saved.');
      if (!saved) return;
      delete form.dataset.edited;
      this.render(this.db);
      if (inCloud) UI.showToast('Your details are saved.');
      else UI.showToast('Saved in this browser only. Check your internet connection, then save again.', 'error');
      if (AdminAccount.state === 'ready') await this.refresh();
    });
  },

  bindPhoto() {
    const input = this.el('photoInput');
    const showChoice = () => {
      const choosing = Boolean(this.newPhoto);
      ['photoSave', 'photoCancel'].forEach((id) => { this.el(id).hidden = !choosing; });
      this.el('photoChoose').hidden = choosing;
      this.renderHeader(this.admin());
      this.el('photoRemove').hidden = choosing || !AdminAccount.data?.photo;
    };
    this.el('photoChoose').addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      try {
        this.newPhoto = await this.squarePicture(file);
        showChoice();
        this.el('photoSave').focus();
      } catch (error) {
        UI.showToast(error.message, 'error');
      }
    });
    this.el('photoCancel').addEventListener('click', () => {
      this.newPhoto = null;
      showChoice();
    });
    this.el('photoSave').addEventListener('click', async (event) => {
      if (!await this.run(event.currentTarget, () => BackendApi.request('/admin/account/photo', { method: 'PUT', body: { image: this.newPhoto } }), 'Your picture was not saved.')) return;
      this.newPhoto = null;
      await this.refresh();
      showChoice();
      UI.showToast('Your picture is saved.');
    });
    this.el('photoRemove').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      if (!await this.confirm('Remove your picture?', 'Your initials will be shown instead.', 'Remove picture', 'You can add a picture again at any time.')) return;
      if (!await this.run(button, () => BackendApi.request('/admin/account/photo', { method: 'DELETE' }), 'Your picture was not removed.')) return;
      await this.refresh();
      showChoice();
      UI.showToast('Your picture is removed.');
    });
  },

  // Crops the middle square and makes it small, so large phone photos upload quickly.
  async squarePicture(file) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG or WebP picture.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Choose a picture smaller than 10 MB.');
    let picture;
    try {
      picture = await createImageBitmap(file);
    } catch {
      throw new Error('This picture could not be read. Choose another one.');
    }
    const side = Math.min(picture.width, picture.height);
    if (side < 80) throw new Error('This picture is too small. Choose one of at least 80 × 80.');
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 320;
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, 320, 320);
    pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, 320, 320);
    return canvas.toDataURL('image/jpeg', 0.88);
  },

  bindPassword() {
    const form = this.el('passwordForm');
    const [current, next, again] = ['passwordCurrent', 'passwordNew', 'passwordAgain'].map((id) => this.el(id));
    const rules = {
      length: (value) => value.length >= 8,
      upper: (value) => /\p{Lu}/u.test(value),
      lower: (value) => /\p{Ll}/u.test(value),
      number: (value) => /\p{Nd}/u.test(value),
      special: (value) => /[^\p{L}\p{Nd}]/u.test(value)
    };
    const say = (id, message) => {
      this.text(id, message);
      const field = this.el(id).closest('.form-group').querySelector('input');
      if (message) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
    };
    const check = () => {
      const { value } = next;
      let met = 0;
      Object.entries(rules).forEach(([name, test]) => {
        const passed = test(value);
        met += passed;
        document.querySelector(`[data-rule="${name}"]`).classList.toggle('is-met', passed);
      });
      // Length matters most: all five rules with 12 or more characters is strong.
      const level = !value ? 0 : met < 5 ? (met < 3 ? 1 : 2) : value.length >= 12 ? 4 : 3;
      this.el('passwordMeter').dataset.level = level;
      this.text('passwordStrength', ['', 'Weak', 'Not strong enough yet', 'Good', 'Strong'][level]);
      say('passwordAgainError', again.value && again.value !== value ? 'The two new passwords are different.' : '');
      return met === 5;
    };
    form.addEventListener('input', (event) => {
      this.el('passwordDone').hidden = true;
      if (event.target === current) say('passwordCurrentError', '');
      else { say('passwordNewError', ''); check(); }
    });
    form.querySelectorAll('[data-show]').forEach((button) => button.addEventListener('click', () => {
      const field = this.el(button.dataset.show);
      const show = field.type === 'password';
      field.type = show ? 'text' : 'password';
      button.textContent = show ? 'Hide' : 'Show';
      button.setAttribute('aria-pressed', String(show));
    }));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const strong = check();
      say('passwordCurrentError', current.value ? '' : 'Enter your current password.');
      say('passwordNewError', strong ? '' : 'The new password does not meet every rule below.');
      if (strong && current.value === next.value) say('passwordNewError', 'Choose a password you are not using now.');
      if (again.value !== next.value) say('passwordAgainError', 'The two new passwords are different.');
      const wrong = form.querySelector('[aria-invalid]');
      if (wrong) {
        wrong.focus();
        return;
      }
      const button = this.el('passwordSave');
      button.disabled = true;
      button.textContent = 'Saving…';
      try {
        await BackendApi.request('/admin/account/password', { method: 'PUT', body: { currentPassword: current.value, newPassword: next.value } });
        form.reset();
        form.querySelectorAll('[data-show][aria-pressed="true"]').forEach((item) => item.click());
        check();
        const done = this.el('passwordDone');
        done.hidden = false;
        done.focus();
        await this.refresh();
      } catch (error) {
        if (error.status === 401) Auth.endAdminSession();
        else if (/current password/i.test(error.message) || error.status === 429) { say('passwordCurrentError', error.message); current.focus(); }
        else { say('passwordNewError', error.message); next.focus(); }
      } finally {
        button.disabled = false;
        button.textContent = 'Save new password';
      }
    });
  },

  bindSessions() {
    this.el('sessionList').addEventListener('click', async (event) => {
      const button = event.target.closest('[data-end-session]');
      if (!button) return;
      const name = button.closest('li').querySelector('strong').textContent;
      if (!await this.confirm('Sign out this device?', `${name} will need your password to open the admin portal again.`, 'Sign out device', 'If you do not know this device, change your password too.')) return;
      if (!await this.run(button, () => BackendApi.request(`/admin/account/sessions/${encodeURIComponent(button.dataset.endSession)}`, { method: 'DELETE' }), 'The device was not signed out.')) return;
      await this.refresh();
      UI.showToast('The device is signed out.');
    });
    this.el('endOthers').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      if (!await this.confirm('Sign out all other devices?', 'Only this device will stay signed in.', 'Sign out others', 'The other devices will need your password again.')) return;
      if (!await this.run(button, () => BackendApi.request('/admin/account/sessions/end-others', { method: 'POST' }), 'The other devices were not signed out.')) return;
      await this.refresh();
      UI.showToast('All other devices are signed out.');
    });
  },

  async savePreferences(changes) {
    const { theme, language, timeZone, dateFormat, startPage, trendMonths, notifications, notificationsSeenAt } = AdminPrefs.value;
    const saved = await BackendApi.request('/admin/account/preferences', {
      method: 'PUT',
      body: { theme, language, timeZone, dateFormat, startPage, trendMonths, notifications, notificationsSeenAt, ...changes }
    });
    AdminPrefs.use(saved);
  },

  bindPreferences() {
    const form = this.el('preferencesForm');
    form.addEventListener('change', () => {
      form.dataset.edited = 'true';
      // The theme is shown at once so it can be judged before saving.
      AdminPrefs.showTheme(form.elements.theme.value);
    });
    form.addEventListener('reset', (event) => {
      event.preventDefault();
      delete form.dataset.edited;
      this.renderPreferences();
      AdminPrefs.showTheme();
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!await this.run(this.el('preferencesSave'), () => this.savePreferences({
        theme: form.elements.theme.value,
        timeZone: this.el('prefZone').value,
        dateFormat: this.el('prefDate').value,
        startPage: this.el('prefStart').value,
        trendMonths: Number(this.el('prefTrend').value)
      }), 'Your preferences were not saved.')) return;
      delete form.dataset.edited;
      await this.refresh();
      UI.showToast('Your preferences are saved.');
    });
  },

  bindNotices() {
    document.querySelectorAll('[data-notice-type]').forEach((input) => input.addEventListener('change', async () => {
      const wanted = input.checked;
      input.disabled = true;
      try {
        await this.savePreferences({ notifications: { ...AdminPrefs.value.notifications, [input.dataset.noticeType]: wanted } });
        UI.showToast(`${AdminAccount.NOTICE_TYPES[input.dataset.noticeType]}: ${wanted ? 'on' : 'off'}.`);
        this.renderNotices();
        this.loadList('activity');
      } catch (error) {
        input.checked = !wanted;
        UI.showToast(`This setting was not saved. ${error.message}`, 'error');
      } finally {
        input.disabled = false;
      }
    }));
    this.el('noticesRead').addEventListener('click', async (event) => {
      if (await this.run(event.currentTarget, () => this.savePreferences({ notificationsSeenAt: new Date().toISOString() }), 'The notifications were not marked as read.')) this.renderNotices();
    });
  },

  bindHistory() {
    Object.entries(this.lists).filter(([, list]) => list.more).forEach(([name, list]) => {
      this.el(list.more).addEventListener('click', () => this.loadList(name, (list.page || 0) + 1));
    });
    const form = this.el('activityFilters');
    let typing = 0;
    form.addEventListener('submit', (event) => event.preventDefault());
    form.addEventListener('input', () => {
      clearTimeout(typing);
      typing = setTimeout(() => this.loadList('activity'), 300);
    });
    form.addEventListener('reset', () => setTimeout(() => this.loadList('activity')));
  },

  async download(button) {
    let events = [];
    const ready = await this.run(button, async () => {
      for (let page = 0, more = true; more && page < 25; page += 1) {
        const result = await BackendApi.request(`/admin/account/events?page=${page}`);
        events = events.concat(result.events);
        more = result.more;
      }
    }, 'Your information could not be prepared.');
    if (!ready) return;
    const admin = this.admin();
    const { email, active, updatedAt, passwordChangedAt, preferences, sessions, photo } = AdminAccount.data;
    const content = {
      preparedAt: new Date().toISOString(),
      profile: { fullName: admin.fullName, email, phone: admin.phone || '', role: 'Platform administrator', active, createdAt: admin.createdAt || null, updatedAt, passwordChangedAt, picture: photo },
      preferences,
      sessions: sessions.map(({ id, ...session }) => session),
      activity: events.map(({ id, ...event }) => event)
    };
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' }));
    link.download = `secondserve-admin-account-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    UI.showToast('Your account information is downloaded.');
  }
};
