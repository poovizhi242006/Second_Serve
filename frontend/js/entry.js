/* App opening: show the logo once per tab, then go to sign in (or the portal already in use).
   Add ?replay to the address to see the logo again. */
(() => {
  const PORTALS = {
    CUSTOMER: 'portals/customer/dashboard.html',
    BUSINESS: 'portals/business/hospital-dashboard.html',
    DOCTOR: 'portals/business/hospital-dashboard.html',
    ADMIN: 'portals/admin/dashboard.html'
  };
  const read = (store, key) => { try { return store.getItem(key); } catch { return null; } };

  // Only this tab's active portal counts; the portal page still runs its own sign-in check.
  const role = read(sessionStorage, 'secondserve_active_role');
  const signedIn = PORTALS[role] && read(localStorage, `secondserve_session_${role}`);
  if (role === 'ADMIN') {
    // The administrator can choose the first page in their preferences.
    const page = /"startPage":"(businesses|doctors|users|subscriptions|reports)"/.exec(read(localStorage, 'secondserve_admin_prefs') || '')?.[1];
    if (page) PORTALS.ADMIN = `portals/admin/${page}.html`;
  }
  const leave = () => location.replace(signedIn ? PORTALS[role] : 'login.html');

  const replay = new URLSearchParams(location.search).has('replay');
  if (!replay && read(sessionStorage, 'secondserve_opened')) { leave(); return; }
  try { sessionStorage.setItem('secondserve_opened', '1'); } catch { /* private mode: the logo simply plays again */ }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(leave, reduced ? 800 : 2100);
  document.addEventListener('click', leave, { once: true });
})();
