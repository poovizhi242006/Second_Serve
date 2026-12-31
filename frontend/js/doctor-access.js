/* Doctor invitation links. Without an invitation there is nothing to do here, so go to the login page. */
document.addEventListener('DOMContentLoaded', () => {
  const invitationToken = new URLSearchParams(window.location.search).get('invite');
  if (!invitationToken) {
    window.location.replace('login.html');
    return;
  }
  const activationForm = document.getElementById('doctorActivationForm');
  const message = document.getElementById('doctorAccessMessage');
  function showMessage(text) {
    message.textContent = text;
    message.hidden = false;
  }

  activationForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.hidden = true;
    const password = document.getElementById('doctorActivationPassword').value;
    const confirmation = document.getElementById('doctorActivationConfirmPassword').value;
    if (password !== confirmation) {
      showMessage('The passwords do not match.');
      return;
    }
    const submit = document.getElementById('doctorActivationSubmit');
    submit.disabled = true;
    submit.textContent = 'Activating account...';
    try {
      const backendAuth = await BackendApi.request('/auth/doctor/activate', {
        method: 'POST',
        token: false,
        body: { invitationToken, password }
      });
      const result = Auth.startBackendSession(backendAuth);
      window.location.href = result.redirectUrl;
    } catch (error) {
      submit.disabled = false;
      submit.textContent = 'Activate doctor account';
      showMessage(error.message);
    }
  });
});
