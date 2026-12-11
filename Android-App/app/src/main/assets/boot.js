'use strict';
(() => {
  const startup = document.getElementById('startup');
  const retry = document.getElementById('startup-retry');
  function recoverStartup() {
    if (!startup || startup.hidden || !retry) return;
    retry.hidden = false;
    retry.onclick = () => location.reload();
  }
  // A stalled deferred script can prevent the auth restoration timer from starting.
  const deadline = setTimeout(recoverStartup, 16000);
  window.addEventListener('DOMContentLoaded', () => {
    clearTimeout(deadline);
    if (!document.documentElement.dataset.authState) recoverStartup();
  }, {once:true});
  function show(event) {
    if (event.target instanceof Element) {
      if (event.target.matches('script[data-required]')) {
        startup.dataset.failed = 'true';
        recoverStartup();
      }
      return;
    }
    const shell = document.querySelector('#shell');
    const screen = document.querySelector('#screen');
    const visible = shell && !shell.hidden;
    if (visible && screen && !screen.firstElementChild) {
      const recovery = document.createElement('section');
      recovery.className = 'recovery';
      const title = document.createElement('h1');
      title.textContent = 'Kiro could not load this screen';
      const button = document.createElement('button');
      button.textContent = 'Reload Kiro';
      button.addEventListener('click', () => location.reload());
      recovery.append(title, button);
      screen.append(recovery);
    } else if (!visible) {
      const note = document.querySelector('#auth-error');
      if (note && !note.textContent) note.textContent = 'Kiro could not load sign-in. Reopen the app or check for an update.';
    }
  }
  window.addEventListener('error', show, true);
  window.addEventListener('unhandledrejection', show);
})();
