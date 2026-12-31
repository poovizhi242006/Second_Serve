/* ==========================================================================
   SecondServe Login & Registration Page Controller (Firebase Google + RBAC)
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const isLoginPage = Boolean(document.getElementById('loginForm'));
  const authErrorBox = document.getElementById('authErrorBox');
  const showAuthError = (message) => {
    if (authErrorBox) {
      authErrorBox.textContent = message;
      authErrorBox.hidden = false;
      return;
    }
    if (typeof UI !== 'undefined') UI.showToast(message, 'error');
    else alert(message);
  };
  if (typeof MockBackend !== 'undefined') {
    MockBackend.init();
  }
  // Start the server while the person is still typing, and explain a long wait instead of failing.
  if (typeof Auth !== 'undefined') Auth.wakeServer();
  const explainLongWait = () => {
    const timer = setTimeout(() => showAuthError('The server is starting up. This can take up to two minutes. Keep this page open and we will sign you in.'), 5000);
    return () => clearTimeout(timer);
  };

  // 1. Google. The login page works out the account; the register page has already chosen "patient".
  const googleBtn = document.getElementById('googleRealLoginBtn');
  const newPatientModal = document.getElementById('googleRoleModal');
  const showNewPatientModal = (open) => {
    newPatientModal.style.display = open ? 'flex' : 'none';
    newPatientModal.setAttribute('aria-hidden', String(!open));
    if (open) document.getElementById('confirmGoogleRoleBtn').focus();
  };

  if (googleBtn) {
    googleBtn.addEventListener('click', async () => {
      if (authErrorBox) authErrorBox.hidden = true;
      googleBtn.disabled = true;
      const originalHtml = googleBtn.innerHTML;
      googleBtn.textContent = 'Connecting to Google...';

      let res;
      if (isLoginPage) {
        res = await Auth.signInWithGoogle();
      } else {
        res = await Auth.loginWithFirebaseGoogle(null, '', 'CUSTOMER');
        if (res.needsRole) res = await Auth.loginWithFirebaseGoogle('CUSTOMER', '', 'CUSTOMER');
      }

      googleBtn.disabled = false;
      googleBtn.innerHTML = originalHtml;

      if (res.needsRole) {
        document.getElementById('googleWelcomeEmail').textContent =
          `We found no account for ${res.profile.email}. Create a patient account with it?`;
        showNewPatientModal(true);
        return;
      }
      if (!res.ok) {
        showAuthError(res.message);
        return;
      }
      window.location.href = res.redirectUrl;
    });
  }

  if (newPatientModal) {
    const confirmBtn = document.getElementById('confirmGoogleRoleBtn');
    const cancel = () => {
      showNewPatientModal(false);
      FirebaseBridge.auth.signOut().catch(() => {});
      googleBtn.focus();
    };
    document.getElementById('cancelGoogleBtn').addEventListener('click', cancel);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && newPatientModal.style.display === 'flex') cancel();
    });
    confirmBtn.addEventListener('click', async () => {
      confirmBtn.disabled = true;
      const res = await Auth.loginWithFirebaseGoogle('CUSTOMER', '', 'CUSTOMER');
      if (res.ok) {
        window.location.href = res.redirectUrl;
        return;
      }
      confirmBtn.disabled = false;
      showNewPatientModal(false);
      showAuthError(res.message || 'The account could not be created.');
    });
  }

  // 2. Show / Hide Password Toggle
  const toggleBtn = document.getElementById('togglePasswordBtn');
  const passInput = document.getElementById('loginPassword');
  if (toggleBtn && passInput) {
    toggleBtn.addEventListener('click', () => {
      const isHidden = passInput.type === 'password';
      passInput.type = isHidden ? 'text' : 'password';
      toggleBtn.textContent = isHidden ? 'Hide' : 'Show';
    });
  }

  const forgotLink = document.getElementById('forgotPassLink');
  if (forgotLink) {
    forgotLink.addEventListener('click', async (event) => {
      event.preventDefault();
      const email = document.getElementById('loginEmail')?.value.trim() || '';
      if (!email.includes('@')) {
        showAuthError('Enter your email address first, then choose “Forgot password?” again.');
        return;
      }
      if (typeof FirebaseBridge === 'undefined' || !FirebaseBridge.init() || !FirebaseBridge.auth) {
        showAuthError('Password reset is not available right now. Please try again later.');
        return;
      }
      try {
        await FirebaseBridge.auth.sendPasswordResetEmail(email);
      } catch (error) {
        if (error.code !== 'auth/user-not-found') {
          showAuthError(error.message || 'The reset email could not be sent.');
          return;
        }
      }
      // Staff passwords live on the secure server, which has no reset email.
      showAuthError(`If the password for ${email} can be reset by email, a link is on its way. If nothing arrives, contact your administrator.`);
    });
  }

  // 3. Login Form Handler
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    const loginSubmitButton = document.getElementById('loginSubmitBtn');
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = loginSubmitButton;
      const email = document.getElementById('loginEmail')?.value || '';
      const password = document.getElementById('loginPassword')?.value || '';
      const defaultButtonText = submitBtn?.textContent || 'Sign In to Portal →';
      if (authErrorBox) authErrorBox.hidden = true;

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing in...';
      }

      try {
        const stopExplaining = explainLongWait();
        const res = await Auth.signIn(email, password).finally(stopExplaining);
        if (authErrorBox) authErrorBox.hidden = true;
        if (!res.ok) {
          showAuthError(res.message || 'Sign in failed. Please check your details and try again.');
          return;
        }

        if (typeof UI !== 'undefined') UI.showToast(`Welcome back, ${res.user.fullName}!`);
        window.location.href = res.redirectUrl;
      } catch (error) {
        showAuthError(error.message || 'Sign in failed. Please try again.');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = defaultButtonText;
        }
      }
    });
  }

  // 4. Registration Form & Role Switcher
  const registerForm = document.getElementById('registerForm');
  if (registerForm) {
    const roleInput = document.getElementById('registerRole');
    const roleButtons = document.querySelectorAll('[data-select-role]');
    const businessNameGroup = document.getElementById('businessNameGroup');
    const businessNameInput = document.getElementById('registerBusinessName');
    const errorBox = document.getElementById('authErrorBox');
    const submitBtn = registerForm.querySelector('button[type="submit"]');

    registerForm.setAttribute('novalidate', 'true');

    const urlRole = new URLSearchParams(window.location.search).get('role');
    let selectedRole = urlRole === 'CUSTOMER' || urlRole === 'BUSINESS'
      ? urlRole
      : (roleInput?.value || 'BUSINESS');
    let isSubmitting = false;
    const roleSelector = registerForm.querySelector('.role-selector');
    if (roleSelector && urlRole) roleSelector.hidden = true;

    function showRegError(msg) {
      if (errorBox) {
        errorBox.textContent = msg;
        errorBox.style.display = 'block';
      } else {
        alert(msg);
      }
    }

    function syncRoleUI() {
      if (roleInput) roleInput.value = selectedRole;
      roleButtons.forEach((btn) => {
        btn.classList.toggle('is-active', btn.dataset.selectRole === selectedRole);
      });
      if (businessNameGroup) {
        businessNameGroup.style.display = selectedRole === 'BUSINESS' ? 'block' : 'none';
      }
      const businessNameField = document.getElementById('registerBusinessName');
      if (businessNameField) businessNameField.required = selectedRole === 'BUSINESS';
      const googleBlock = document.getElementById('registerGoogle');
      if (googleBlock) googleBlock.hidden = selectedRole === 'BUSINESS';
    }

    roleButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedRole = btn.dataset.selectRole;
        if (errorBox) errorBox.style.display = 'none';
        syncRoleUI();
      });
    });
    syncRoleUI();

    async function handleRegister(e) {
      if (e) e.preventDefault();
      if (isSubmitting) return;
      if (errorBox) errorBox.style.display = 'none';

      const fullName = document.getElementById('registerName')?.value.trim() || '';
      const businessName = businessNameInput ? businessNameInput.value.trim() : '';
      const email = document.getElementById('registerEmail')?.value.trim() || '';
      const password = document.getElementById('registerPassword')?.value || '';

      if (!fullName) return showRegError('Please enter your Full Name.');
      if (selectedRole === 'BUSINESS' && !businessName) {
        return showRegError('Please enter your Studio / Clinic Name.');
      }
      if (!email || !email.includes('@')) return showRegError('Please enter a valid Email Address.');
      if (password.length < 8) return showRegError('Password must be at least 8 characters.');

      isSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Creating Account & Syncing...';
      }

      const res = await Auth.register({
        role: selectedRole,
        fullName,
        businessName,
        email,
        password,
        phone: ''
      }).catch((error) => ({
        ok: false,
        message: error.message || 'The account could not be created. Please try again.'
      }));

      if (!res.ok) {
        isSubmitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Create Account & Enter Portal →';
        }
        return showRegError(res.message);
      }

      if (typeof UI !== 'undefined') UI.showToast('Account created! Redirecting to your portal...');
      window.location.href = res.redirectUrl;
    }

    registerForm.addEventListener('submit', handleRegister);
    if (submitBtn) submitBtn.addEventListener('click', handleRegister);
  }
});