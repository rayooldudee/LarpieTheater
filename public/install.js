const button = document.getElementById('install-app');
let installPrompt;

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  button.hidden = false;
});

window.addEventListener('appinstalled', () => {
  installPrompt = undefined;
  button.hidden = true;
});

button.addEventListener('click', async () => {
  const prompt = installPrompt;
  installPrompt = undefined;
  button.hidden = true;
  document.getElementById('site-menu').open = false;
  if (prompt) await prompt.prompt().catch(() => {});
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
