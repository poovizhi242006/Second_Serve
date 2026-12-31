/* ==========================================================================
   SecondServe Platform Admin Portal Controller
   Handles Macro Platform Telemetry, Business Verification, User Moderation,
   Recovered Slot Audit Trail, and Complaint Resolution.
   ========================================================================== */

let bookingTrendChart = null;
let bookingTrendRange = AdminPrefs.value.trendMonths;

document.addEventListener('DOMContentLoaded', async () => {
  const user = Auth.requireRole('ADMIN');
  if (!user) return;
  hydrateAdminHeader();

  const page = document.body.dataset.page;
  AdminUI.start();
  const accountLoaded = AdminAccount.load();

  // Show the data saved in this browser at once, then replace it with the latest cloud copy.
  let db = MockBackend.init();
  const savedCopy = JSON.stringify(db);
  if ((db.businesses || []).length || (db.users || []).length > 1) {
    renderAdminData(page, db);
    AdminUI.ready();
  }
  AdminUI.setSyncing(true);
  try {
    db = await MockBackend.syncNow();
  } finally {
    AdminUI.setSyncing(false);
  }
  if (!Auth.requireRole('ADMIN')) return;

  const renderPage = (latestDb) => {
    db = latestDb;
    renderAdminData(page, db);
    if (page === 'admin-doctors') loadAdminDoctorAccounts();
  };
  if (page === 'admin-doctors' || !document.body.classList.contains('is-ready') || JSON.stringify(db) !== savedCopy) {
    renderPage(db);
  }
  AdminUI.ready();
  // Saved preferences and notices arrive from the server; draw again only once they are known.
  accountLoaded.then(() => {
    if (!bookingTrendChart) bookingTrendRange = AdminPrefs.value.trendMonths;
    if (AdminAccount.state === 'ready' || page === 'admin-profile') renderAdminData(page, db);
  });
  if (page === 'admin-businesses') {
    await loadDoctorVerificationQueue();
    window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadDoctorVerificationQueue({ notifyError: false });
      }
    }, 15000);
  }

  window.addEventListener('storage', (event) => {
    if (event.key !== APP_CONFIG.STORAGE_KEYS.DB_STATE || !event.newValue) return;
    try {
      renderPage(JSON.parse(event.newValue));
    } catch (error) {
      console.warn('Updated admin portal data could not be read:', error);
      UI.showToast('Could not refresh platform data. Reload the admin portal to try again.', 'error');
    }
  });
  window.addEventListener('secondserve:db-updated', (event) => {
    renderPage(event.detail || MockBackend.init());
  });
  if (page === 'admin-subscriptions') await migrateExistingSubscriptionsToBackend(db);
});

function renderAdminData(page, db) {
  if (page === 'admin-dashboard') renderAdminDashboard(db);
  if (page === 'admin-businesses') renderAdminBusinesses(db);
  if (page === 'admin-users') renderAdminUsers(db);
  if (page === 'admin-reports') renderAdminReports(db);
  if (page === 'admin-subscriptions') renderAdminSubscriptions(db);
  if (page === 'admin-profile') AdminAccountPage.render(db);
  AdminAccount.showBadge(db);
}

async function migrateExistingSubscriptionsToBackend(db) {
  const businesses = db.businesses.filter((business) =>
    business.subscriptionStatus === 'ACTIVE' || business.subscriptionStatus === 'REVOKED'
  );
  const failures = [];
  for (const business of businesses) {
    const owner = db.users.find((user) =>
      user.id === business.ownerUserId || user.id === business.ownerId
    );
    if (!owner) {
      failures.push(`${business.name}: owner account missing`);
      continue;
    }
    try {
      await BackendApi.request('/admin/subscriptions', {
        method: 'PUT',
        body: {
          businessEmail: owner.email,
          plan: business.subscriptionPlan || 'STARTER',
          active: business.subscriptionStatus === 'ACTIVE'
        }
      });
    } catch (error) {
      failures.push(`${business.name}: ${error.message}`);
    }
  }
  if (failures.length) {
    // Shown to developers only: older hospitals may have no account on this server.
    console.info('Hospital subscriptions not on the server:', failures);
  }
}

function hydrateAdminHeader() {
  const logoutBtn = document.getElementById('logoutBtn');
  const resetDemoBtn = document.getElementById('resetDemoStateBtn');

  AdminAccount.showIdentity();
  if (logoutBtn) logoutBtn.addEventListener('click', () => Auth.logout());

  if (resetDemoBtn) {
    resetDemoBtn.addEventListener('click', async () => {
      if (!window.confirm('Reset business, customer, appointment, feedback, support, expense, and payment demo data? The administrator account will be kept.')) return;
      resetDemoBtn.disabled = true;
      const state = await MockBackend.resetToCleanDatabase();
      AdminAccount.log('PLATFORM_RESET');
      UI.showToast('Platform demo data reset. Admin account retained.');
      if (document.body.dataset.page === 'admin-dashboard') renderAdminDashboard(state);
      const word = document.getElementById('resetConfirmWord');
      if (word) word.value = '';
    });
  }
}

function renderAdminSubscriptions(db) {
    const body = document.getElementById('adminSubscriptionBody');
    if (!body) return;

    const businesses = db.businesses.filter((business) => !business.deleted);
    const subscribed = businesses.filter((business) =>
      business.subscriptionStatus === 'ACTIVE'
    );
    const growthCount = businesses.filter((business) =>
      business.subscriptionStatus === 'ACTIVE' && business.subscriptionPlan === 'PRO'
    ).length;
    const enterpriseCount = businesses.filter((business) =>
      business.subscriptionStatus === 'ACTIVE' && business.subscriptionPlan === 'ENTERPRISE'
    ).length;

    document.getElementById('subscriptionActiveCount').textContent = subscribed.length;
    document.getElementById('subscriptionGrowthCount').textContent = growthCount;
    document.getElementById('subscriptionEnterpriseCount').textContent = enterpriseCount;

    body.innerHTML = businesses.length
      ? businesses.map((business) => {
          const plan = ['PRO', 'ENTERPRISE', 'STARTER'].includes(business.subscriptionPlan)
            ? business.subscriptionPlan
            : 'STARTER';
          const seatLimit = plan === 'ENTERPRISE'
            ? 'Unlimited'
            : plan === 'PRO'
              ? '10'
              : '1';
          const isActive = business.subscriptionStatus === 'ACTIVE';
          const planName = plan === 'PRO'
            ? 'Hospital Growth'
            : plan === 'ENTERPRISE'
              ? 'Hospital Enterprise'
              : 'Hospital Starter';

          return `
            <tr>
              <td><strong>${UI.escapeHtml(business.name)}</strong><small class="hospital-team-email">${UI.escapeHtml(business.category || 'Hospital')}</small></td>
              <td>${planName}</td>
              <td>${seatLimit} doctor${seatLimit === '1' ? '' : 's'}</td>
              <td><span class="badge ${isActive ? 'badge-lime' : 'badge-neutral'}">${isActive ? 'ACTIVE' : 'NOT ASSIGNED'}</span></td>
              <td>
                <select class="form-control" aria-label="Subscription plan for ${UI.escapeHtml(business.name)}" data-subscription-plan="${business.id}">
                  <option value="STARTER" ${plan === 'STARTER' ? 'selected' : ''}>Hospital Starter</option>
                  <option value="PRO" ${plan === 'PRO' ? 'selected' : ''}>Hospital Growth</option>
                  <option value="ENTERPRISE" ${plan === 'ENTERPRISE' ? 'selected' : ''}>Hospital Enterprise</option>
                </select>
                <button type="button" class="btn btn-lime btn-sm" data-subscription-save="${business.id}" style="margin-top:8px;">Assign &amp; Activate</button>
                ${isActive ? `<button type="button" class="btn btn-outline btn-sm" data-subscription-revoke="${business.id}" style="margin-left:6px;">Revoke</button>` : ''}
                <div class="subscription-row-message" data-subscription-message="${business.id}" role="status" aria-live="polite" hidden></div>
              </td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="5" class="empty-state">No hospitals are registered yet.</td></tr>';

    body.querySelectorAll('[data-subscription-save]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = Number(button.dataset.subscriptionSave);
        const select = body.querySelector(`[data-subscription-plan="${id}"]`);
        const business = db.businesses.find((item) => item.id === id);
        if (!business || !select) return;
        const plan = select.value;
        const owner = db.users.find((user) =>
          user.id === business.ownerUserId || user.id === business.ownerId
        );
        if (!owner) {
          setSubscriptionRowMessage(body, id, 'The hospital owner account is missing; subscription access was not changed.');
          return;
        }
        setSubscriptionRowMessage(body, id, '');
        button.disabled = true;
        try {
          await BackendApi.request('/admin/subscriptions', {
            method: 'PUT',
            body: { businessEmail: owner.email, plan, active: true }
          });
        } catch (error) {
          button.disabled = false;
          const message = error.message === 'Hospital account not found.'
            ? 'Secure hospital account not found. Ask the hospital owner to sign in to the Business Portal once with the registered email, then retry.'
            : `Subscription activation failed: ${error.message}`;
          setSubscriptionRowMessage(body, id, message);
          return;
        }
        business.subscriptionPlan = plan;
        business.subscriptionStatus = 'ACTIVE';
        business.subscriptionAssignedAt = new Date().toISOString();
        business.subscriptionDoctorSeats = plan === 'ENTERPRISE' ? -1 : plan === 'PRO' ? 10 : 1;
        MockBackend.save(db);
        UI.showToast(`${business.name} subscribed to ${plan === 'PRO' ? 'Hospital Growth' : plan === 'ENTERPRISE' ? 'Hospital Enterprise' : 'Hospital Starter'}.`);
        renderAdminSubscriptions(MockBackend.init());
      });
    });

    body.querySelectorAll('[data-subscription-revoke]').forEach((button) => {
      button.addEventListener('click', async () => {
        const id = Number(button.dataset.subscriptionRevoke);
        const business = db.businesses.find((item) => item.id === id);
        if (!business) return;
        if (!window.confirm(`Revoke the subscription for ${business.name}? Their doctor access will be suspended.`)) return;
        const owner = db.users.find((user) =>
          user.id === business.ownerUserId || user.id === business.ownerId
        );
        if (!owner) {
          setSubscriptionRowMessage(body, id, 'The hospital owner account is missing; subscription access was not changed.');
          return;
        }
        setSubscriptionRowMessage(body, id, '');
        button.disabled = true;
        try {
          await BackendApi.request('/admin/subscriptions', {
            method: 'PUT',
            body: {
              businessEmail: owner.email,
              plan: business.subscriptionPlan || 'STARTER',
              active: false
            }
          });
        } catch (error) {
          button.disabled = false;
          setSubscriptionRowMessage(body, id, `Subscription revocation failed: ${error.message}`);
          return;
        }
        business.subscriptionStatus = 'REVOKED';
        business.subscriptionDoctorSeats = 0;
        business.subscriptionRevokedAt = new Date().toISOString();
        MockBackend.save(db);
        UI.showToast(`Subscription revoked for ${business.name}.`);
        renderAdminSubscriptions(MockBackend.init());
      });
    });
}

function setSubscriptionRowMessage(container, businessId, message) {
  const status = container.querySelector(`[data-subscription-message="${businessId}"]`);
  if (!status) {
    if (message) UI.showToast(message, 'error');
    return;
  }
  status.textContent = message;
  status.hidden = !message;
}

/* ==========================================================================
   1. PLATFORM OVERVIEW + MACRO CHART.JS ANALYTICS
   ========================================================================== */
function renderAdminDashboard(db) {
  const totalBusinesses = db.businesses.filter((business) => !business.deleted).length;
  const totalCustomers = db.users.filter((u) => u.role === 'CUSTOMER').length;
  const confirmedBookings = db.bookings.filter((booking) => booking.status === 'CONFIRMED').length;
  const refundCount = db.bookings.filter((booking) =>
    booking.payment && booking.payment.refundStatus === 'REQUESTED'
  ).length;
  const incomeRecords = getPlatformIncomeRecords(db);

  AdminUI.setNumber('kpiTotalBusinesses', totalBusinesses);
  AdminUI.setNumber('kpiTotalCustomers', totalCustomers);
  AdminUI.setNumber('kpiConfirmedBookings', confirmedBookings);
  renderOverview(db, { totalBusinesses, totalCustomers, confirmedBookings });
  renderBookingTrend(db);
  renderBookingShare(db);

  AdminUI.renderAttention([
    { total: db.businesses.filter((business) => !business.verified && !business.deleted).length, label: 'clinics to verify', one: 'clinic to verify', href: 'businesses.html' },
    { total: refundCount, label: 'refund requests', one: 'refund request', href: 'reports.html#payments' },
    { total: (db.complaints || []).filter((item) => item.status === 'OPEN').length, label: 'open disputes', one: 'open dispute', href: 'reports.html#disputes' },
    { total: (db.supportTickets || []).filter((item) => item.status !== 'RESOLVED').length, label: 'support requests', one: 'support request', href: 'reports.html#support' }
  ]);

  // Pending Business Verifications Queue
  const pendingBody = document.getElementById('adminPendingBizBody');
  if (pendingBody) {
    const pendingList = db.businesses.filter((b) => !b.verified && !b.deleted);
    pendingBody.innerHTML = pendingList.length
      ? pendingList
          .map(
            (b) => `
          <tr>
            <td><strong>${UI.escapeHtml(b.name)}</strong></td>
            <td>${UI.escapeHtml(b.category)}</td>
            <td class="mono-num">${UI.escapeHtml(b.licenseNumber)}</td>
            <td><span class="badge badge-coral">PENDING REVIEW</span></td>
            <td>
              <button type="button" class="btn btn-lime btn-sm" data-quick-verify="${b.id}">
                Approve &amp; Verify
              </button>
            </td>
          </tr>
        `
          )
          .join('')
      : '<tr><td colspan="5" class="empty-state">All registered businesses are currently verified.</td></tr>';

    pendingBody.querySelectorAll('[data-quick-verify]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.quickVerify);
        const biz = db.businesses.find((b) => b.id === id);
        if (biz) {
          biz.verified = true;
          biz.status = 'VERIFIED';
          MockBackend.save(db);
          UI.showToast(`${biz.name} is now a Verified Provider.`);
          renderAdminDashboard(db);
        }
      });
    });
  }

  renderSectorMix(db);
  renderAdminActivity(db, incomeRecords);
}

function adminMoment(value) {
  return Number.isNaN(Date.parse(value || '')) ? value || '—' : AdminPrefs.dateTime(value);
}

function formatAdminCurrency(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(Number(amount) || 0);
}

function getPlatformIncomeRecords(db) {
  const records = [];
  const seen = new Set();
  const addRecord = (payment, businessId, businessName, fallbackDate) => {
    if (!payment || payment.status !== 'CUSTOMER_CONFIRMED') return;
    const amount = Number(payment.amount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const receiptId = payment.receiptId || `SUB-${businessId}-${payment.confirmedAt || fallbackDate || amount}`;
    if (seen.has(receiptId)) return;
    seen.add(receiptId);
    records.push({
      receiptId,
      businessId,
      businessName: businessName || 'Provider',
      amount,
      date: payment.confirmedAt || payment.paidAt || fallbackDate || new Date().toISOString()
    });
  };

  (db.subscriptionPayments || []).forEach((payment) => {
    const business = db.businesses.find((item) => item.id === payment.businessId);
    addRecord(payment, payment.businessId, payment.businessName || business?.name, payment.planUpdatedAt);
  });
  db.businesses.forEach((business) => {
    addRecord(
      business.subscriptionPayment,
      business.id,
      business.name,
      business.planUpdatedAt
    );
  });
  return records;
}

function renderSectorMix(db) {
  const list = document.getElementById('sectorList');
  if (!list) return;
  const sectors = {};
  db.businesses.filter((business) => !business.deleted).forEach((business) => {
    const name = business.category || 'Not specified';
    sectors[name] = (sectors[name] || 0) + 1;
  });
  const rows = Object.entries(sectors).sort((first, second) => second[1] - first[1]);
  const total = rows.reduce((sum, [, count]) => sum + count, 0);
  list.innerHTML = rows.map(([name, count]) => `
    <li><span>${UI.escapeHtml(name)}</span><b>${count}</b><div class="recovery-bar" aria-hidden="true"><i style="width:${(count / total) * 100}%"></i></div></li>
  `).join('') || '<li class="admin-activity-empty">Hospitals will appear here once they register.</li>';
}

function renderOverview(db, totals) {
  if (!document.getElementById('welcomeTitle')) return;
  const setText = (id, text) => { document.getElementById(id).textContent = text; };
  const now = new Date();
  const hour = AdminPrefs.hour(now);
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  setText('welcomeDate', AdminPrefs.date(now, { weekday: 'long', day: 'numeric', month: 'long' }));
  setText('welcomeTitle', `Good ${part}, SecondServe`);

  const hospitals = db.businesses.filter((business) => !business.deleted);
  const verified = hospitals.filter((business) => business.verified).length;
  const patients = new Set(db.users.filter((user) => user.role === 'CUSTOMER').map((user) => user.id));
  const booked = new Set(db.bookings.filter((booking) => patients.has(booking.customerId)).map((booking) => booking.customerId)).size;
  const recovery = getRecoveryTotals(db);
  AdminUI.setNumber('kpiRecoveredCard', recovery.recovered);
  [
    ['hospitals', verified, hospitals.length, verified === hospitals.length ? 'All are verified' : `${verified} verified · ${hospitals.length - verified} to check`],
    ['patients', booked, patients.size, booked === patients.size ? 'Everyone has booked' : `${booked} have booked · ${patients.size - booked} not yet`],
    ['bookings', totals.confirmedBookings, db.bookings.length, `Out of ${db.bookings.length} in total`],
    ['recovered', recovery.recovered, recovery.freed, `Out of ${recovery.freed} freed slots`]
  ].forEach(([name, some, all, note]) => {
    const percent = all ? Math.round((some / all) * 100) : 0;
    setText(`${name}Note`, all ? note : 'Nothing here yet');
    setText(`${name}RingText`, `${percent}%`);
    const ring = document.getElementById(`${name}Ring`);
    ring.style.visibility = percent ? 'visible' : 'hidden';
    setTimeout(() => { ring.style.strokeDashoffset = 100 - percent; }, 60);
  });
}

function renderBookingTrend(db) {
  const canvas = document.getElementById('bookingTrendChart');
  if (!canvas) return;
  document.querySelectorAll('[data-trend-range]').forEach((button) => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.trendRange) === bookingTrendRange));
    if (button.dataset.bound) return;
    button.dataset.bound = 'true';
    button.addEventListener('click', () => {
      bookingTrendRange = Number(button.dataset.trendRange);
      renderBookingTrend(MockBackend.init());
    });
  });

  const now = new Date();
  const monthIndex = (date) => date.getFullYear() * 12 + date.getMonth();
  const current = monthIndex(now);
  // Bookings without a usable date cannot be placed in a month.
  const booked = db.bookings.map((booking) => monthIndex(new Date(booking.createdAt || '')))
    .filter((month) => month <= current);
  const first = booked.reduce((earliest, month) => Math.min(earliest, month), current);
  const length = bookingTrendRange || Math.max(6, current - first + 1);
  const months = Array.from({ length }, (_, index) => current - length + 1 + index);
  const values = months.map((month) => booked.filter((item) => item === month).length);
  const nameOf = (month, options) => new Date(Math.floor(month / 12), month % 12, 1).toLocaleDateString('en-GB', options);
  const total = values.reduce((sum, value) => sum + value, 0);
  const thisMonth = values[length - 1];
  const change = thisMonth - booked.filter((item) => item === current - 1).length;
  const best = Math.max(...values);
  const before = nameOf(current - 1, { month: 'short' });
  const setText = (id, text) => { document.getElementById(id).textContent = text; };
  setText('trendMonth', thisMonth);
  setText('trendMonthNote', change ? `${change > 0 ? '+' : '−'}${Math.abs(change)} compared with ${before}` : `Same as ${before}`);
  setText('trendTotal', total);
  setText('trendTotalNote', `${length} months`);
  setText('trendAverage', (total / length).toFixed(1).replace('.0', ''));
  setText('trendBusiest', best ? nameOf(months[values.lastIndexOf(best)], { month: 'short' }) : '–');
  setText('trendBusiestNote', best ? `${best} ${best === 1 ? 'booking' : 'bookings'}` : 'No bookings yet');
  canvas.setAttribute('aria-label', `Appointments booked each month: ${months.map((month, i) => `${nameOf(month, { month: 'short', year: 'numeric' })} ${values[i]}`).join(', ')}`);

  if (typeof Chart === 'undefined') return;
  const labels = months.map((month, index) => nameOf(month, index === 0 || month % 12 === 0 ? { month: 'short', year: '2-digit' } : { month: 'short' }));
  if (bookingTrendChart) {
    bookingTrendChart.data.labels = labels;
    bookingTrendChart.data.datasets[0].data = values;
    bookingTrendChart.update();
    return;
  }
  const shade = (stops, vertical) => ({ chart: { ctx, chartArea: area } }) => {
    if (!area) return stops[0];
    const fill = vertical ? ctx.createLinearGradient(0, area.top, 0, area.bottom) : ctx.createLinearGradient(area.left, 0, area.right, 0);
    stops.forEach((stop, index) => fill.addColorStop(index / (stops.length - 1), stop));
    return fill;
  };
  bookingTrendChart = new Chart(canvas, {
    type: 'line',
    data: { labels, datasets: [{
      data: values, cubicInterpolationMode: 'monotone', fill: true, borderWidth: 3,
      borderColor: shade(['#8F2243', '#C2315C', '#F07598']),
      backgroundColor: shade(['rgba(232,81,123,.26)', 'rgba(232,81,123,0)'], true),
      pointRadius: 4.5, pointHoverRadius: 7, pointBackgroundColor: '#fff', pointBorderColor: '#C2315C', pointBorderWidth: 2.5
    }] },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { displayColors: false, backgroundColor: '#1E1118', padding: 11, cornerRadius: 10,
        callbacks: { label: ({ parsed }) => `${parsed.y} ${parsed.y === 1 ? 'booking' : 'bookings'}` } } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: () => (AdminPrefs.isDark() ? '#D9BFC9' : '#5C434E'), maxRotation: 0, autoSkipPadding: 14 } },
        y: { beginAtZero: true, suggestedMax: 5, border: { display: false, dash: [4, 5] }, grid: { color: 'rgba(184,51,90,.14)' }, ticks: { color: () => (AdminPrefs.isDark() ? '#D9BFC9' : '#5C434E'), precision: 0, maxTicksLimit: 6 } }
      }
    }
  });
}

window.addEventListener('secondserve:theme', () => bookingTrendChart?.update());

function renderBookingShare(db) {
  const list = document.getElementById('shareList');
  if (!list) return;
  const total = db.bookings.length;
  const waiting = (id) => db.waitlist.filter((entry) => entry.businessId === id && ['WAITING', 'OFFERED'].includes(entry.status)).length;
  const rows = db.businesses
    .map((business) => ({ name: business.name, waiting: waiting(business.id), count: db.bookings.filter((booking) => booking.businessId === business.id).length, deleted: business.deleted }))
    .filter((row) => row.count || !row.deleted)
    .sort((one, two) => two.count - one.count);
  const shown = rows.slice(0, 4);
  // Smaller hospitals, and bookings whose hospital no longer exists, are grouped together.
  const rest = total - shown.reduce((sum, row) => sum + row.count, 0);
  if (rest > 0) shown.push({ name: 'Others', count: rest, waiting: 0 });
  const colours = ['#A3264E', '#F07598', '#7A5AA6', '#C77D2E', '#A78F9A'];
  document.getElementById('shareTotal').textContent = total;
  let start = 0;
  document.getElementById('shareRing').innerHTML = '<circle class="share-bed" cx="60" cy="60" r="48"/>' + shown.map((row, index) => {
    const size = total ? (row.count / total) * 100 : 0;
    const gap = size < 100 ? 0.8 : 0;
    const arc = size ? `<circle cx="60" cy="60" r="48" pathLength="100" stroke="${colours[index]}" stroke-dasharray="${Math.max(0.4, size - gap)} 100" stroke-dashoffset="${-start}"><title>${UI.escapeHtml(row.name)}: ${row.count}</title></circle>` : '';
    start += size;
    return arc;
  }).join('');
  list.innerHTML = shown.map((row, index) => `
    <li><i style="background:${colours[index]}"></i><span title="${UI.escapeHtml(row.name)}">${UI.escapeHtml(row.name)}${row.waiting ? `<small>${row.waiting} waiting</small>` : ''}</span><b>${row.count}</b><em>${total ? Math.round((row.count / total) * 100) : 0}%</em></li>
  `).join('') || '<li><span>Hospitals will appear here once they register.</span></li>';
}

// Counts slots, not offers: a slot offered to three patients is still one slot.
function getRecoveryTotals(db) {
  const freed = db.slots.filter((slot) => slot.wasCancelled || ['RECOVERING', 'RECOVERED'].includes(slot.status));
  return { freed: freed.length, recovered: freed.filter((slot) => slot.status === 'RECOVERED').length };
}

const ADMIN_ACTIVITY_ICONS = {
  booked: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/>',
  recovered: '<path d="m5 12 5 5L20 7"/>',
  cancelled: '<path d="M6 6l12 12M18 6 6 18"/>',
  offer: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  money: '<path d="M6 4h12M6 9h12M6 4c8 0 8 9 0 9l8 7"/>',
  joined: '<path d="M4 21V6l8-3 8 3v15M9 21v-5h6v5"/>'
};

function renderAdminActivity(db, incomeRecords) {
  const container = document.getElementById('adminActivityFeed');
  if (!container) return;
  const activities = [];
  const add = (kind, title, detail, date) => {
    const time = new Date(date || '').getTime();
    // Records without a usable time cannot be placed in the list.
    if (!Number.isNaN(time)) activities.push({ kind, title, detail, time, hasClock: String(date).includes('T') });
  };
  const describe = (record) => [
    db.users.find((item) => item.id === record.customerId)?.fullName || 'Patient',
    db.services.find((item) => item.id === record.serviceId)?.name || 'Appointment',
    db.businesses.find((item) => item.id === record.businessId)?.name || 'Provider'
  ].join(' · ');

  db.bookings.forEach((booking) => {
    add(booking.recovered ? 'recovered' : 'booked',
      booking.recovered ? 'Slot recovered' : 'Appointment booked', describe(booking), booking.createdAt);
    if (booking.status === 'CANCELLED') add('cancelled', 'Appointment cancelled', describe(booking), booking.cancelledAt);
    if (booking.payment && booking.payment.refundStatus === 'REQUESTED') {
      add('money', 'Refund requested',
        `${formatAdminCurrency(booking.payment.refundAmount || booking.payment.amount)} · ${describe(booking)}`,
        booking.payment.refundRequestedAt || booking.updatedAt);
    }
  });
  db.offers.forEach((offer) => add('offer', 'Priority offer sent', describe(offer), offer.createdAt));
  incomeRecords.forEach((record) => add('money', 'Subscription payment reported',
    `${record.businessName} · ${formatAdminCurrency(record.amount)} · ${record.receiptId}`, record.date));
  db.businesses.forEach((business) => add('joined', 'Hospital joined',
    `${business.name} · ${business.category || 'Provider'}`, business.createdAt));

  activities.sort((first, second) => second.time - first.time);
  const today = AdminPrefs.dayKey(new Date());
  const isToday = (item) => AdminPrefs.dayKey(item.time) === today;
  const countToday = (kind) => activities.filter((item) => item.kind === kind && isToday(item)).length;
  document.getElementById('adminToday').innerHTML = activities.some(isToday)
    ? `<span>Today:</span><span><b>${countToday('booked')}</b> booked</span><span><b>${countToday('cancelled')}</b> cancelled</span><span><b>${countToday('recovered')}</b> recovered</span>`
    : '<span>Nothing has happened yet today.</span>';

  let day = '';
  container.innerHTML = activities.slice(0, 7).map((item) => {
    const date = new Date(item.time);
    const label = isToday(item) ? 'Today' : AdminPrefs.date(date, { weekday: 'long', day: 'numeric', month: 'short' });
    const heading = label === day ? '' : `<p class="admin-day">${label}</p>`;
    day = label;
    const clock = item.hasClock ? AdminPrefs.time(date) : '';
    return `${heading}<article class="admin-activity-item" data-kind="${item.kind}"><span class="admin-activity-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ADMIN_ACTIVITY_ICONS[item.kind]}</svg></span><div><strong>${item.title}</strong><p>${UI.escapeHtml(item.detail)}</p></div><time>${clock}</time></article>`;
  }).join('') || '<div class="admin-activity-empty">Bookings and recovered slots will appear here.</div>';
}

/* ==========================================================================
   2. BUSINESS VERIFICATION & ACCOUNT MANAGEMENT
   ========================================================================== */
let doctorVerificationQueueLoading = false;
// Shared by every queue refresh: the dialog buttons are bound once but rows are rebuilt each time.
let selectedDoctor = null;

async function loadDoctorVerificationQueue({ notifyError = true } = {}) {
  const body = document.getElementById('adminDoctorVerificationBody');
  if (!body || doctorVerificationQueueLoading) return;
  doctorVerificationQueueLoading = true;
  const dialog = document.getElementById('doctorVerificationDialog');

  function closeDoctorDialog() {
    if (dialog && dialog.open) dialog.close();
    selectedDoctor = null;
  }

  function showDoctorDialog(doctor) {
    selectedDoctor = doctor;
    document.getElementById('doctorReviewName').textContent = doctor.fullName || 'Not provided';
    document.getElementById('doctorReviewEmail').textContent = doctor.email || 'Not provided';
    document.getElementById('doctorReviewHospital').textContent = doctor.hospitalName || 'Hospital';
    document.getElementById('doctorReviewDepartment').textContent = doctor.department || 'Not specified';
    document.getElementById('doctorReviewPhone').textContent = doctor.phone || 'Not provided';
    document.getElementById('doctorReviewLicense').textContent = doctor.licenseNumber || 'Not provided';
    document.getElementById('doctorReviewCreated').textContent = doctor.createdAt
      ? AdminPrefs.dateTime(doctor.createdAt)
      : 'Not available';
    document.getElementById('doctorReviewNextStep').textContent =
      doctor.status === 'PENDING_APPROVAL'
        ? 'This doctor has already activated their account. Approving will enable hospital access.'
        : 'Approving this profile lets the doctor use the shared invitation link to finish account activation.';
    dialog.showModal();
  }

  if (dialog && !dialog.dataset.bound) {
    dialog.dataset.bound = 'true';
    dialog.querySelector('[data-close-doctor-review]').addEventListener('click', closeDoctorDialog);
    dialog.querySelectorAll('[data-review-doctor]').forEach((button) => {
      button.addEventListener('click', async () => {
        if (!selectedDoctor) return;
        const action = button.dataset.reviewDoctor;
        const actionButtons = dialog.querySelectorAll('[data-review-doctor]');
        actionButtons.forEach((item) => { item.disabled = true; });
        try {
          await BackendApi.request(
            `/admin/doctor-verifications/${encodeURIComponent(selectedDoctor.invitationId)}/${action}`,
            { method: 'POST' }
          );
          const approvedBeforeActivation = action === 'approve' && selectedDoctor.status !== 'PENDING_APPROVAL';
          closeDoctorDialog();
          UI.showToast(action === 'approve'
            ? approvedBeforeActivation
              ? 'Doctor profile approved. They can now activate using the hospital invitation link.'
              : 'Doctor profile approved and hospital access activated.'
            : 'Doctor profile rejected.');
          await loadDoctorVerificationQueue();
        } catch (error) {
          UI.showToast(`Could not ${action} doctor profile: ${error.message}`, 'error');
        } finally {
          actionButtons.forEach((item) => { item.disabled = false; });
        }
      });
    });
  }

  try {
    const pending = await BackendApi.request('/admin/doctor-verifications');
    body.innerHTML = pending.length
      ? pending.map((doctor) => `
        <tr>
          <td><strong>${UI.escapeHtml(doctor.fullName)}</strong><small class="hospital-team-email">${UI.escapeHtml(doctor.email)}</small></td>
          <td>${UI.escapeHtml(doctor.hospitalName || 'Hospital')}</td>
          <td>${UI.escapeHtml(doctor.department || 'Not specified')}</td>
          <td><span class="badge badge-coral">${doctor.status === 'PENDING_APPROVAL' ? 'ACCOUNT · AWAITING APPROVAL' : 'PROFILE · AWAITING REVIEW'}</span></td>
          <td><button type="button" class="btn btn-outline btn-sm" data-view-doctor="${UI.escapeHtml(doctor.invitationId)}">View profile</button></td>
        </tr>
      `).join('')
      : '<tr><td colspan="5" class="empty-state">No doctor profiles are waiting for review.</td></tr>';

    body.querySelectorAll('[data-view-doctor]').forEach((button) => {
      button.addEventListener('click', () => {
        const doctor = pending.find((item) => String(item.invitationId) === button.dataset.viewDoctor);
        if (doctor) showDoctorDialog(doctor);
      });
    });
  } catch (error) {
    body.innerHTML = '<tr><td colspan="5" class="empty-state">Doctor verification requests could not be loaded.</td></tr>';
    if (notifyError) UI.showToast(`Could not load doctor verification requests: ${error.message}`, 'error');
  } finally {
    doctorVerificationQueueLoading = false;
  }
}

function renderAdminBusinesses(db) {
  const tbody = document.getElementById('adminBusinessesBody');
  if (!tbody) return;

  const visibleBusinesses = db.businesses.filter((business) => !business.deleted);
  tbody.innerHTML = visibleBusinesses.length
    ? visibleBusinesses.map(
      (b) => `
      <tr>
        <td>
          <strong>${UI.escapeHtml(b.name)}</strong>
          <div style="font-size:12px;color:var(--color-text-secondary);">
            ${b.address ? `<div>Address: ${UI.escapeHtml(b.address)}</div>` : ''}
            ${b.city ? `<div>City: ${UI.escapeHtml(b.city)}</div>` : ''}
            ${b.upiId ? `<div>Patient payment UPI: ${UI.escapeHtml(b.upiId)}</div>` : ''}
          </div>
        </td>
        <td>${UI.escapeHtml(b.category)}</td>
        <td class="mono-num">${UI.escapeHtml(b.licenseNumber)}</td>
        <td>
          <span class="badge ${b.verified ? 'badge-lime' : 'badge-coral'}">
            ${b.verified ? 'VERIFIED' : 'PENDING'}
          </span>
        </td>
        <td>
          ${
            !b.verified
              ? `<div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="btn btn-lime btn-sm" data-verify-biz="${b.id}">Verify Business</button><button type="button" class="btn btn-coral btn-sm" data-delete-pending-biz="${b.id}">Delete Pending</button></div>`
              : `<button type="button" class="btn btn-outline btn-sm" data-revoke-biz="${b.id}">Revoke Verification</button>`
          }
        </td>
      </tr>
    `
    )
    .join('')
    : '<tr><td colspan="5" class="empty-state">No business listings are awaiting review.</td></tr>';

  tbody.querySelectorAll('[data-verify-biz]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const biz = db.businesses.find((b) => b.id === Number(btn.dataset.verifyBiz));
      if (biz) {
        biz.verified = true;
        biz.status = 'VERIFIED';
        MockBackend.save(db);
        AdminAccount.log('BUSINESS_VERIFIED', biz.name);
        UI.showToast(`${biz.name} verified.`);
        renderAdminBusinesses(db);
      }
    });
  });

  tbody.querySelectorAll('[data-delete-pending-biz]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const latestDb = MockBackend.init();
      const businessId = Number(btn.dataset.deletePendingBiz);
      const business = latestDb.businesses.find(
        (item) => item.id === businessId && !item.verified && !item.deleted
      );
      if (!business) {
        UI.showToast('This pending listing is no longer available.', 'error');
        renderAdminBusinesses(latestDb);
        return;
      }
      if (!window.confirm(
        `Remove ${business.name} from verification and the customer directory? Existing booking history will be preserved.`
      )) return;

      business.deleted = true;
      business.status = 'REMOVED';
      MockBackend.save(latestDb);
      AdminAccount.log('BUSINESS_REMOVED', business.name);
      UI.showToast(`${business.name} was removed from the provider directory.`);
      renderAdminBusinesses(latestDb);
    });
  });

  tbody.querySelectorAll('[data-revoke-biz]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.revokeBiz);
      const name = db.businesses.find((b) => b.id === id)?.name;
      if (!name || !await UI.confirmDialog({
        title: 'Remove verification?',
        message: `${name} will go back to pending review.`,
        confirmText: 'Remove verification',
        cancelText: 'Keep verified',
        tone: 'danger',
        eyebrowText: 'SECONDSERVE · CLINIC VERIFICATION',
        noteText: 'You can verify this clinic again at any time.'
      })) return;
      const latestDb = MockBackend.init();
      const biz = latestDb.businesses.find((b) => b.id === id);
      if (biz) {
        biz.verified = false;
        biz.status = 'PENDING';
        MockBackend.save(latestDb);
        AdminAccount.log('BUSINESS_UNVERIFIED', biz.name);
        UI.showToast(`${biz.name} set to pending review.`, 'error');
        renderAdminBusinesses(latestDb);
      }
    });
  });
}

/* ==========================================================================
   3. PLATFORM-OWNED DOCTOR ACCOUNTS
   ========================================================================== */
let adminDoctorAccountsLoading = false;
let pendingDoctorDeleteId = null;

function isAdminSessionError(error) {
  return error.status === 401 || error.status === 403;
}

let siteHospitals = [];

function verifiedSiteHospitals(db) {
  return db.businesses
    .filter((business) => business.verified && business.status === 'VERIFIED' && !business.deleted)
    .map((business) => {
      const owner = db.users.find((user) => user.role === 'BUSINESS' &&
        (user.id === business.ownerUserId || user.id === business.ownerId || user.businessId === business.id));
      if (!owner?.email || owner.status === 'SUSPENDED') return null;
      return {
        email: owner.email.trim().toLowerCase(),
        businessName: business.name || owner.fullName || owner.email,
        fullName: owner.fullName || '',
        phone: owner.phone || '',
        category: business.category || '',
        city: business.city || '',
        licenseNumber: business.licenseNumber || ''
      };
    })
    .filter(Boolean);
}

async function loadAdminDoctorAccounts() {
  const body = document.getElementById('adminDoctorAccountsBody');
  const form = document.getElementById('doctorAccountForm');
  const recoveryForm = document.getElementById('adminSessionRecoveryForm');
  const businessSelect = document.getElementById('doctorAccountBusinessId');
  const businessHint = document.getElementById('doctorAccountHospitalHint');
  if (!body || !form || !recoveryForm || !businessSelect || adminDoctorAccountsLoading) return;
  adminDoctorAccountsLoading = true;
  const adminUser = Auth.getCurrentUser('ADMIN');
  const createButton = document.getElementById('doctorAccountSubmit');

  function showSessionRecovery(message = '') {
    recoveryForm.hidden = false;
    createButton.disabled = true;
    body.innerHTML = `<tr><td colspan="6" class="empty-state">${UI.escapeHtml(message || 'Reconnect your secure admin session to view doctor accounts.')}</td></tr>`;
  }

  async function loadHospitalOptions() {
    businessSelect.disabled = true;
    businessSelect.innerHTML = '<option value="">Loading hospitals...</option>';
    try {
      const connected = await BackendApi.request('/admin/doctor-verifications/hospitals');
      // Verified hospitals that have not signed in to the server yet are connected when one is chosen.
      const known = new Set(connected.map((hospital) => String(hospital.email || '').toLowerCase()));
      siteHospitals = verifiedSiteHospitals(await MockBackend.syncNow()).filter((hospital) => !known.has(hospital.email));
      const hospitals = [...connected, ...siteHospitals.map((hospital, index) => ({ ...hospital, id: `site-${index}` }))]
        .sort((a, b) => String(a.businessName).localeCompare(String(b.businessName)));
      businessSelect.innerHTML = hospitals.length
        ? '<option value="">Select a hospital</option>' + hospitals.map((hospital) => `
            <option value="${UI.escapeHtml(String(hospital.id))}">${UI.escapeHtml(hospital.businessName || hospital.email)} — ${UI.escapeHtml(hospital.email)}</option>
          `).join('')
        : '<option value="">No eligible hospitals available</option>';
      businessSelect.disabled = hospitals.length === 0;
      createButton.disabled = hospitals.length === 0 || !Auth.getBackendToken('ADMIN');
      if (businessHint) {
        businessHint.textContent = hospitals.length
          ? 'Choose the hospital that should manage this doctor and their appointments.'
          : 'There are no verified hospitals yet. Verify a hospital first, then create its doctors here.';
      }
    } catch (error) {
      businessSelect.innerHTML = '<option value="">Hospital list unavailable</option>';
      businessSelect.disabled = true;
      createButton.disabled = true;
      if (businessHint) businessHint.textContent = `Hospitals could not be loaded: ${error.message}`;
      if (isAdminSessionError(error)) {
        showSessionRecovery('Reconnect your secure admin access to load hospitals.');
      } else {
        UI.showToast(`Could not load hospitals: ${error.message}`, 'error');
      }
    }
  }

  if (!Auth.getBackendToken('ADMIN')) showSessionRecovery();
  else await loadHospitalOptions();

  async function renderDoctorAccounts() {
    if (!Auth.getBackendToken('ADMIN')) {
      showSessionRecovery();
      return;
    }
    try {
      const accounts = await BackendApi.request('/admin/doctor-verifications/accounts');
      body.innerHTML = accounts.length
        ? accounts.map((doctor) => `
          <tr>
            <td><strong>${UI.escapeHtml(doctor.fullName)}</strong></td>
            <td>${UI.escapeHtml(doctor.email)}</td>
            <td>${UI.escapeHtml(doctor.department || 'Not assigned')}</td>
            <td>${UI.escapeHtml(doctor.businessName || 'Not assigned')}</td>
            <td>
              <span class="badge ${doctor.active ? 'badge-lime' : 'badge-neutral'}">${doctor.active ? 'ACTIVE' : 'REMOVED'}</span>
              ${doctor.active && doctor.forcePasswordChange ? '<span class="badge badge-coral" style="margin-left:6px">PASSWORD CHANGE PENDING</span>' : ''}
            </td>
            <td>
              <div class="admin-doctor-actions">
              ${doctor.active
                ? `<button type="button" class="btn btn-coral btn-sm" data-remove-doctor="${doctor.id}">Remove access</button>`
                : ''}
              <button type="button" class="btn btn-coral btn-sm admin-doctor-delete" data-delete-doctor="${doctor.id}">Delete</button>
              </div>
            </td>
          </tr>
        `).join('')
        : '<tr><td colspan="6" class="empty-state">No doctor accounts have been created yet.</td></tr>';

      body.querySelectorAll('[data-remove-doctor]').forEach((button) => {
        button.addEventListener('click', async () => {
          const doctorId = Number(button.dataset.removeDoctor);
          const doctor = accounts.find((item) => item.id === doctorId);
          if (!doctor) return;
          const confirmed = await UI.confirmDialog({
            title: 'Remove Doctor Portal access?',
            message: `Revoke sign-in access for ${doctor.fullName} (${doctor.email})? The account will remain listed as removed.`,
            confirmText: 'Remove access',
            cancelText: 'Keep access',
            tone: 'danger',
            eyebrowText: 'SECONDSERVE · DOCTOR ACCESS',
            noteText: 'The account will remain listed as removed, and its appointment history will be kept.'
          });
          if (!confirmed) return;
          button.disabled = true;
          try {
            await BackendApi.request(`/admin/doctor-verifications/accounts/${doctorId}`, { method: 'DELETE' });
            UI.showToast('Doctor account removed.');
            await renderDoctorAccounts();
          } catch (error) {
            button.disabled = false;
            UI.showToast(`Could not remove doctor account: ${error.message}`, 'error');
          }
        });
      });

      body.querySelectorAll('[data-delete-doctor]').forEach((button) => {
        button.addEventListener('click', async () => {
          const doctorId = Number(button.dataset.deleteDoctor);
          const doctor = accounts.find((item) => item.id === doctorId);
          if (!doctor) return;
          const confirmed = await UI.confirmDialog({
            title: 'Permanently delete doctor account?',
            message: `Delete ${doctor.fullName} (${doctor.email}) and remove this email from the authorized doctor list? This cannot be undone.`,
            confirmText: 'Delete account',
            cancelText: 'Keep account',
            tone: 'danger',
            eyebrowText: 'SECONDSERVE · DOCTOR ACCESS',
            noteText: 'Accounts with linked appointment or invitation history cannot be deleted. Use Remove access to prevent sign-in while preserving that history.'
          });
          if (!confirmed) return;
          await permanentlyDeleteDoctor(doctorId, button);
        });
      });
    } catch (error) {
      const message = isAdminSessionError(error)
        ? 'Your secure admin session is missing or expired. Sign out, sign in again, and retry. If it persists, deploy the latest backend.'
        : error.status === 404
          ? 'The doctor-account API is not available on the server yet. Deploy the latest backend and retry.'
        : `Doctor accounts could not be loaded: ${error.message}`;
      if (isAdminSessionError(error)) {
        showSessionRecovery(message);
      } else {
        body.innerHTML = `<tr><td colspan="6" class="empty-state">${UI.escapeHtml(message)}</td></tr>`;
      }
      UI.showToast(message, 'error');
    }
  }

  async function permanentlyDeleteDoctor(doctorId, button = null, afterReconnect = false) {
    if (button) {
      button.disabled = true;
      button.textContent = 'Deleting...';
    }
    try {
      await BackendApi.request(`/admin/doctor-verifications/accounts/${doctorId}/permanent`, { method: 'DELETE' });
      pendingDoctorDeleteId = null;
      UI.showToast('Doctor account permanently deleted.');
      await renderDoctorAccounts();
    } catch (error) {
      if (button) {
        button.disabled = false;
        button.textContent = 'Delete';
      }
      if (isAdminSessionError(error) && !afterReconnect) {
        pendingDoctorDeleteId = doctorId;
        showSessionRecovery('Reconnect your secure admin access to finish deleting this doctor account.');
        UI.showToast('Reconnect admin access to complete the pending deletion.', 'error');
        return;
      }
      const message = isAdminSessionError(error)
        ? 'Admin access was renewed, but the configured server still rejects permanent deletion. Deploy the latest backend and retry.'
        : error.status === 404
          ? 'Permanent deletion is not available on the configured backend yet. Deploy the latest backend and retry.'
          : `Could not delete doctor account: ${error.message}`;
      UI.showToast(message, 'error');
    }
  }

  if (!recoveryForm.dataset.bound) {
    recoveryForm.dataset.bound = 'true';
    recoveryForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const passwordInput = document.getElementById('adminSessionPassword');
      const message = document.getElementById('adminSessionRecoveryMessage');
      const submit = document.getElementById('adminSessionRecoverySubmit');
      message.hidden = true;
      submit.disabled = true;
      submit.textContent = 'Verifying admin access...';
      try {
        const password = passwordInput.value;
        const backendAuth = await BackendApi.login(adminUser.email, password);
        if (backendAuth.role !== 'ADMIN' ||
            backendAuth.email.toLowerCase() !== adminUser.email.toLowerCase()) {
          throw new Error('The secure account does not match this platform administrator.');
        }
        Auth.saveSession({ ...adminUser, backendUserId: backendAuth.userId }, backendAuth.token);
        passwordInput.value = '';
        recoveryForm.hidden = true;
        await loadHospitalOptions();
        const doctorIdToDelete = pendingDoctorDeleteId;
        pendingDoctorDeleteId = null;
        await renderDoctorAccounts();
        if (doctorIdToDelete !== null) {
          await permanentlyDeleteDoctor(doctorIdToDelete, null, true);
        }
      } catch (error) {
        message.textContent = error.status === 401
          ? 'This password is not correct. Use the password you sign in with.'
          : error.message;
        message.hidden = false;
      } finally {
        submit.disabled = false;
        submit.textContent = 'Reconnect admin access';
      }
    });
  }

  if (!form.dataset.bound) {
    form.dataset.bound = 'true';
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = document.getElementById('doctorAccountSubmit');
      submit.disabled = true;
      submit.textContent = 'Creating account...';
      try {
        let businessId = Number(businessSelect.value);
        if (businessSelect.value.startsWith('site-')) {
          const hospital = siteHospitals[Number(businessSelect.value.slice(5))];
          businessId = (await BackendApi.request('/admin/doctor-verifications/hospitals', { method: 'POST', body: hospital })).id;
        }
        await BackendApi.request('/admin/doctor-verifications/accounts', {
          method: 'POST',
          body: {
            fullName: document.getElementById('doctorAccountName').value.trim(),
            email: document.getElementById('doctorAccountEmail').value.trim().toLowerCase(),
            department: document.getElementById('doctorAccountDepartment').value.trim(),
            businessId,
            temporaryPassword: document.getElementById('doctorAccountPassword').value
          }
        });
        form.reset();
        UI.showToast('Doctor account created. Share the temporary password securely.');
        await loadHospitalOptions();
        await renderDoctorAccounts();
      } catch (error) {
        const message = isAdminSessionError(error)
          ? 'Your secure admin session is missing or expired. Sign out, sign in again, and retry. If it persists, deploy the latest backend.'
          : error.status === 404
            ? 'The doctor-account API is not available on the server yet. Deploy the latest backend and retry.'
          : `Could not create doctor account: ${error.message}`;
        if (isAdminSessionError(error)) showSessionRecovery(message);
        UI.showToast(message, 'error');
      } finally {
        submit.disabled = businessSelect.disabled || !Auth.getBackendToken('ADMIN');
        submit.textContent = 'Create doctor account';
      }
    });
  }

  await renderDoctorAccounts();
  adminDoctorAccountsLoading = false;
}

/* ==========================================================================
   4. CUSTOMER DIRECTORY & MODERATION
   ========================================================================== */
function renderAdminUsers(db) {
  const tbody = document.getElementById('adminUsersBody');
  if (!tbody) return;

  const customers = db.users.filter((u) => u.role === 'CUSTOMER');
  if (!customers.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No customers have registered yet.</td></tr>';
    return;
  }
  tbody.innerHTML = customers
    .map((c) => {
      const bookingCount = db.bookings.filter((b) => b.customerId === c.id).length;
      return `
        <tr>
          <td><strong>${UI.escapeHtml(c.fullName)}</strong></td>
          <td>${UI.escapeHtml(c.email)}</td>
          <td class="mono-num">${UI.escapeHtml(c.phone || '—')}</td>
          <td class="mono-num">${bookingCount}</td>
          <td>
            <span class="badge ${c.status === 'ACTIVE' ? 'badge-lime' : 'badge-coral'}">
              ${c.status}
            </span>
          </td>
          <td>
            <button type="button" class="btn btn-outline btn-sm" data-toggle-user="${c.id}">
              ${c.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
            </button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-toggle-user]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.toggleUser);
      const current = db.users.find((u) => u.id === id);
      if (!current) return;
      if (current.status === 'ACTIVE' && !await UI.confirmDialog({
        title: 'Suspend this customer?',
        message: `${current.fullName} will not be able to sign in or book.`,
        confirmText: 'Suspend',
        cancelText: 'Keep active',
        tone: 'danger',
        eyebrowText: 'SECONDSERVE · CUSTOMER ACCESS',
        noteText: 'Their bookings are kept, and you can reactivate the account at any time.'
      })) return;
      const latestDb = MockBackend.init();
      const target = latestDb.users.find((u) => u.id === id);
      if (target) {
        target.status = current.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
        MockBackend.save(latestDb);
        AdminAccount.log(target.status === 'ACTIVE' ? 'CUSTOMER_RESTORED' : 'CUSTOMER_SUSPENDED', target.fullName);
        UI.showToast(`User ${target.fullName} is now ${target.status}.`);
        renderAdminUsers(latestDb);
      }
    });
  });
}

/* ==========================================================================
   4. RECOVERED SLOTS AUDIT TRAIL & COMPLAINT RESOLUTION
   ========================================================================== */
function renderAdminReports(db) {
  const auditBody = document.getElementById('adminAuditSlotsBody');
  const complaintsBody = document.getElementById('adminComplaintsBody');
  const paymentsBody = document.getElementById('adminPaymentsBody');
  const supportBody = document.getElementById('adminSupportTicketsBody');

  AdminUI.setTabCount('disputes', (db.complaints || []).filter((item) => item.status === 'OPEN').length);
  AdminUI.setTabCount('payments', db.bookings.filter((item) => item.payment).length);
  AdminUI.setTabCount('support', (db.supportTickets || []).filter((item) => item.status !== 'RESOLVED').length);
  AdminUI.setTabCount('ledger', db.slots.length);

  if (supportBody) {
    const tickets = (db.supportTickets || []).slice().sort((first, second) =>
      new Date(second.createdAt) - new Date(first.createdAt)
    );
    supportBody.innerHTML = tickets.length
      ? tickets.map((ticket) => `
          <tr>
            <td><strong>${UI.escapeHtml(ticket.businessName || 'Hospital')}</strong><small>${UI.escapeHtml(ticket.contactEmail || '')}</small></td>
            <td>${UI.escapeHtml(ticket.category || 'OTHER')}</td>
            <td><strong>${UI.escapeHtml(ticket.subject)}</strong><small>${UI.escapeHtml(ticket.message)}</small></td>
            <td><span class="badge ${ticket.status === 'RESOLVED' ? 'badge-lime' : ticket.status === 'IN_PROGRESS' ? 'badge-coral' : 'badge-neutral'}">${UI.escapeHtml(ticket.status || 'RECEIVED')}</span></td>
            <td>
              ${ticket.status === 'RESOLVED'
                ? '<span style="color:var(--color-text-muted);font-size:12px;">Closed</span>'
                : `<button type="button" class="btn btn-outline btn-sm" data-support-status="${UI.escapeHtml(ticket.id)}" data-next-status="${ticket.status === 'IN_PROGRESS' ? 'RESOLVED' : 'IN_PROGRESS'}">${ticket.status === 'IN_PROGRESS' ? 'Resolve' : 'Start review'}</button>`}
            </td>
          </tr>
        `).join('')
      : '<tr><td colspan="5" class="empty-state">No hospital support requests have been submitted.</td></tr>';

    supportBody.querySelectorAll('[data-support-status]').forEach((button) => {
      button.addEventListener('click', async () => {
        const ticket = (db.supportTickets || []).find((item) =>
          String(item.id) === button.dataset.supportStatus
        );
        if (!ticket) {
          UI.showToast('This support request is no longer available.', 'error');
          return;
        }
        ticket.status = button.dataset.nextStatus;
        ticket.updatedAt = new Date().toISOString();
        AdminAccount.log('SUPPORT_UPDATED', ticket.businessName || 'Hospital');
        const cloudConfigured = FirebaseBridge.init();
        const cloudSaved = await MockBackend.save(db);
        const successMessage = ticket.status === 'RESOLVED'
          ? 'Support request resolved.'
          : 'Support request moved to review.';
        if (!cloudConfigured) {
          UI.showToast(`${successMessage} The update is saved in this browser only.`, 'error');
        } else if (!cloudSaved) {
          UI.showToast(`${successMessage} The update could not sync across devices.`, 'error');
        } else {
          UI.showToast(successMessage);
        }
        renderAdminReports(db);
      });
    });
  }

  if (paymentsBody) {
    const bookingsWithPayments = db.bookings.filter((booking) => booking.payment);
    paymentsBody.innerHTML = bookingsWithPayments.length
      ? bookingsWithPayments.slice().reverse().map((booking) => {
          const customer = db.users.find((item) => item.id === booking.customerId);
          const business = db.businesses.find((item) => item.id === booking.businessId);
          const service = db.services.find((item) => item.id === booking.serviceId);
          const payment = booking.payment;
          const refundPending = payment.refundStatus === 'REQUESTED';
          const status = refundPending
            ? 'REFUND REQUESTED'
            : payment.verified ? 'VERIFIED' : 'CUSTOMER-REPORTED';
          const statusClass = refundPending ? 'badge-coral' : payment.verified ? 'badge-lime' : 'badge-neutral';
          return `
            <tr>
              <td class="mono-num">#${UI.escapeHtml(booking.id)} · ${UI.escapeHtml(payment.receiptId || 'UPI')}</td>
              <td>${UI.escapeHtml(customer?.fullName || 'Customer')}</td>
              <td><strong>${UI.escapeHtml(business?.name || 'Provider')}</strong><div style="font-size:12px;color:var(--color-text-secondary);">${UI.escapeHtml(service?.name || 'Appointment')}</div></td>
              <td class="mono-num">${formatAdminCurrency(payment.amount)}</td>
              <td><span class="badge ${statusClass}">${status}</span>${refundPending ? `<div style="font-size:11px;color:var(--color-text-secondary);margin-top:4px;">Refund requested: ${formatAdminCurrency(payment.refundAmount || payment.amount)}</div>` : ''}</td>
              <td class="mono-num">${UI.escapeHtml(adminMoment(payment.refundRequestedAt || payment.customerConfirmedAt))}</td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="6" class="empty-state">No patient payments or refunds recorded yet.</td></tr>';
  }

  if (auditBody) {
    auditBody.innerHTML = db.slots
      .map((s) => {
        const biz = db.businesses.find((b) => b.id === s.businessId);
        const srv = db.services.find((x) => x.id === s.serviceId);
        return `
          <tr>
            <td class="mono-num">#${s.id}</td>
            <td><strong>${UI.escapeHtml(biz?.name || 'Business')}</strong></td>
            <td>${UI.escapeHtml(srv?.name || 'Service')}</td>
            <td class="mono-num">${AdminPrefs.calendarDay(s.slotDate)} · ${s.startTime}</td>
            <td><span class="badge ${s.status === 'RECOVERED' ? 'badge-lime' : 'badge-neutral'}">${s.status}</span></td>
          </tr>
        `;
      })
      .join('') || '<tr><td colspan="5" class="empty-state">No appointment slots have been created yet.</td></tr>';
  }

  if (complaintsBody) {
    complaintsBody.innerHTML = db.complaints
      .map(
        (c) => `
        <tr>
          <td><strong>${UI.escapeHtml(c.reporterName)}</strong></td>
          <td>${UI.escapeHtml(c.targetName)}</td>
          <td>${UI.escapeHtml(c.subject)}</td>
          <td><span class="badge ${c.status === 'RESOLVED' ? 'badge-lime' : 'badge-coral'}">${c.status}</span></td>
          <td>
            ${
              c.status === 'OPEN'
                ? `<button type="button" class="btn btn-primary btn-sm" data-resolve-complaint="${c.id}">Mark Resolved</button>`
                : '<span style="color:var(--color-text-muted);font-size:12px;">Closed</span>'
            }
          </td>
        </tr>
      `
      )
      .join('') || '<tr><td colspan="5" class="empty-state">No disputes have been reported.</td></tr>';

    complaintsBody.querySelectorAll('[data-resolve-complaint]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const comp = db.complaints.find((c) => c.id === Number(btn.dataset.resolveComplaint));
        if (comp) {
          comp.status = 'RESOLVED';
          MockBackend.save(db);
          AdminAccount.log('DISPUTE_RESOLVED', comp.reporterName);
          UI.showToast('Complaint marked as resolved.');
          renderAdminReports(db);
        }
      });
    });
  }
}
