const form = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const message = document.getElementById('login-message');
const registerMessage = document.getElementById('register-message');
const title = document.getElementById('login-title');
const description = document.getElementById('login-description');

function setMode(mode) {
  const registering = mode === 'register';

  form.hidden = registering;
  registerForm.hidden = !registering;
  document.getElementById('login-switch').hidden = registering;
  document.getElementById('register-switch').hidden = !registering;
  title.textContent = registering ? 'Create your account' : 'Welcome back';
  description.textContent = registering
    ? 'Create an account to access the student records dashboard.'
    : 'Sign in to access the Student Academic Record and Performance Management System.';
  message.textContent = '';
  registerMessage.textContent = '';
  message.className = 'login-message';
  registerMessage.className = 'login-message';
}

async function checkSession() {
  const response = await fetch('/api/session');

  if (!response.ok) {
    throw new Error('Unable to verify your sign-in. Please refresh the page.');
  }

  const data = await response.json();

  if (data.authenticated) {
    window.location.replace('/index.html');
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  message.textContent = '';
  message.className = 'login-message';

  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;

  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: document.getElementById('username').value,
        password: document.getElementById('password').value
      })
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Sign-in failed.');
    }

    window.location.replace('/index.html');
  } catch (error) {
    message.textContent = error.message || 'Unable to reach the server.';
    message.classList.add('error');
    button.disabled = false;
  }
});

document.getElementById('show-register').addEventListener('click', () => {
  setMode('register');
});

document.getElementById('show-login').addEventListener('click', () => {
  setMode('login');
});

registerForm.addEventListener('submit', async event => {
  event.preventDefault();
  registerMessage.textContent = '';
  registerMessage.className = 'login-message';

  const submitButton = registerForm.querySelector('button[type="submit"]');
  const username = document.getElementById('new-username').value;
  const password = document.getElementById('new-password').value;
  const confirmPassword = document.getElementById('confirm-password').value;

  if (password !== confirmPassword) {
    registerMessage.textContent = 'Passwords do not match.';
    registerMessage.classList.add('error');
    return;
  }

  submitButton.disabled = true;

  try {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Unable to create account.');
    }

    registerForm.reset();
    document.getElementById('username').value = username.trim().toLowerCase();
    setMode('login');
    message.textContent = data.message || 'Account created. You can now sign in.';
    message.classList.add('success');
    document.getElementById('password').focus();
  } catch (error) {
    registerMessage.textContent = error.message || 'Unable to reach the server.';
    registerMessage.classList.add('error');
  } finally {
    submitButton.disabled = false;
  }
});

checkSession().catch(error => {
  message.textContent = error.message;
  message.classList.add('error');
});
