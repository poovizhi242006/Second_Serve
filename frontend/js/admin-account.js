/* The signed-in administrator's account, shared by every admin page:
   name and picture in the menu, saved preferences, notices and the activity log. */
const AdminAccount = {
  data: null,
  // loading, ready, outdated (the server has no account service yet) or offline
  state: 'loading',
  securityNotices: [],
  PHOTO_KEY: 'secondserve_admin_photo',

  async load() {
    try {
      const account = await BackendApi.request('/admin/account');
      if (!account?.email) {
        this.state = 'outdated';
        return;
      }
      this.data = account;
      this.state = 'ready';
      AdminPrefs.use(account.preferences);
      this.keepPhoto(account.photo);
      await this.loadSecurityNotices();
    } catch (error) {
      if (error.status === 401) {
        Auth.endAdminSession();
        return;
      }
      this.state = error.status === 404 ? 'outdated' : 'offline';
    }
  },

  keepPhoto(photo) {
    if (photo) localStorage.setItem(this.PHOTO_KEY, photo);
    else localStorage.removeItem(this.PHOTO_KEY);
    this.showIdentity();
  },

  initials(name) {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return 'AD';
    return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : words[0].slice(0, 2)).toUpperCase();
  },

  paintAvatar(element, name, photo = localStorage.getItem(this.PHOTO_KEY)) {
    if (!element) return;
    element.textContent = photo ? '' : this.initials(name);
    if (!photo) return;
    const picture = document.createElement('img');
    picture.src = photo;
    picture.alt = '';
    element.append(picture);
  },

  showIdentity() {
    const name = Auth.getCurrentUser('ADMIN')?.fullName || 'Administrator';
    document.getElementById('adminUserName').textContent = name;
    this.paintAvatar(document.getElementById('adminAvatar'), name);
  },

  // Admin changes that are saved by the website itself are reported to the server's activity history.
  log(action, subject = '') {
    BackendApi.request('/admin/account/activity', { method: 'POST', body: { action, subject: String(subject).slice(0, 120) } })
      .catch((error) => console.warn('This change was not added to the activity history:', error.message));
  },

  /* ---------- Notices ---------- */

  NOTICE_TYPES: {
    providers: 'New providers',
    customers: 'New customers',
    bookings: 'Appointments',
    cancellations: 'Cancellations',
    recoveries: 'Slot recovery',
    alerts: 'Platform alerts',
    security: 'Security'
  },

  seenAt() {
    const saved = Date.parse(AdminPrefs.value.notificationsSeenAt || '');
    // Before the first "mark as read", only the last week counts as new.
    return Number.isNaN(saved) ? Date.now() - 7 * 86400000 : saved;
  },

  async loadSecurityNotices() {
    const from = encodeURIComponent(new Date(this.seenAt()).toISOString());
    const [security, failed] = await Promise.all([
      BackendApi.request(`/admin/account/events?category=SECURITY&from=${from}`),
      BackendApi.request(`/admin/account/events?category=SIGN_IN&text=failed&from=${from}`)
    ]);
    // Things the administrator chose to do, such as signing out a device, are not news to them.
    const news = security.events.filter((event) => event.type !== 'SESSION_ENDED');
    this.securityNotices = [...news, ...failed.events].map((event) => ({
      type: 'security', title: event.description, detail: `${event.browser} on ${event.device}`, time: Date.parse(event.createdAt), href: 'profile.html#security'
    }));
  },

  notices(db) {
    const since = this.seenAt();
    const chosen = AdminPrefs.value.notifications || {};
    const found = [];
    const add = (type, title, detail, date, href) => {
      const time = Date.parse(date || '');
      if (chosen[type] !== false && time > since) found.push({ type, title, detail, time, href });
    };
    const nameOf = (list, id, other) => list.find((item) => item.id === id)?.[list === db.users ? 'fullName' : 'name'] || other;
    const describe = (booking) => `${nameOf(db.users, booking.customerId, 'Patient')} · ${nameOf(db.businesses, booking.businessId, 'Provider')}`;
    db.businesses.filter((item) => !item.deleted)
      .forEach((item) => add('providers', 'New provider', item.name, item.createdAt, 'businesses.html'));
    db.users.filter((item) => item.role === 'CUSTOMER')
      .forEach((item) => add('customers', 'New customer', item.fullName, item.createdAt, 'users.html'));
    db.bookings.forEach((booking) => {
      if (booking.recovered) add('recoveries', 'Slot recovered', describe(booking), booking.createdAt, 'reports.html#ledger');
      else add('bookings', 'Appointment booked', describe(booking), booking.createdAt, 'dashboard.html');
      if (booking.status === 'CANCELLED') add('cancellations', 'Appointment cancelled', describe(booking), booking.cancelledAt, 'reports.html#ledger');
      if (booking.payment?.refundStatus === 'REQUESTED') add('alerts', 'Refund requested', describe(booking), booking.payment.refundRequestedAt, 'reports.html#payments');
    });
    (db.complaints || []).filter((item) => item.status === 'OPEN')
      .forEach((item) => add('alerts', 'Dispute reported', item.subject, item.createdAt, 'reports.html#disputes'));
    (db.supportTickets || []).filter((item) => item.status !== 'RESOLVED')
      .forEach((item) => add('alerts', 'Support request', `${item.businessName || 'Hospital'} · ${item.subject}`, item.createdAt, 'reports.html#support'));
    return [...found, ...this.securityNotices.filter((item) => item.time > since)].sort((one, two) => two.time - one.time);
  },

  // Without the account service a notice could never be marked as read, so no number is shown.
  showBadge(db) {
    const link = document.querySelector('#adminMenu a[href="profile.html"]');
    if (!link) return;
    const total = this.state === 'ready' ? this.notices(db).length : 0;
    let badge = link.querySelector('.menu-count');
    if (!badge && total) {
      badge = document.createElement('b');
      badge.className = 'menu-count';
      link.append(badge);
    }
    if (!badge) return;
    badge.hidden = !total;
    badge.textContent = total > 99 ? '99+' : total;
    badge.setAttribute('aria-label', `${total} new ${total === 1 ? 'notification' : 'notifications'}`);
  }
};
