(() => {
  const modes = ['standalone', 'fullscreen', 'minimal-ui'].map(m => matchMedia('(display-mode: '+m+')'));
  let pending, installed = false, busy = false;
  const hidden = () => installed || navigator.standalone || modes.some(m => m.matches) || location.protocol === 'file:';
  const refresh = () => {
    document.documentElement.classList.toggle('can-install', !hidden());
    if (hidden()) document.getElementById('install-help')?.close();
  };
  modes.forEach(m => m.addEventListener?.('change', refresh));
  window.addEventListener('pageshow', refresh);
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    pending = event;
    refresh();
    const retry = document.getElementById('install-retry');
    if (retry) retry.hidden = false;
  });
  window.addEventListener('appinstalled', () => {
    pending = null;
    installed = true;
    refresh();
  });
  function help(){
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(navigator.userAgent);
    const steps = apple ? [
      'Відкрийте цей сайт у Safari.',
      'Натисніть «Поділитися» й виберіть «Додати на початковий екран».',
      'Якщо є перемикач «Відкрити як вебпрограму», увімкніть його. Натисніть «Додати».'
    ] : android ? [
      'Відкрийте сайт у Chrome поза месенджером.',
      'Натисніть ⋮ та виберіть «Додати на головний екран» або «Установити додаток».',
      'Виберіть встановлення та підтвердьте дію.'
    ] : [
      'Відкрийте цю сторінку в Chrome або Edge.',
      'Натисніть значок встановлення в адресному рядку або знайдіть встановлення застосунку в меню браузера.',
      'На телефоні відкрийте цю сторінку в Chrome для Android або Safari для iPhone.'
    ];
    const dialog = document.getElementById('install-help');
    dialog.querySelector('ol').replaceChildren(...steps.map(text => {
      const li = document.createElement('li');
      li.textContent = text;
      return li;
    }));
    document.getElementById('install-retry').hidden = !pending;
    dialog.showModal();
  }
  async function install(){
    if (busy || hidden()) return;
    if (!pending) return help();
    const request = pending;
    pending = null;
    busy = true;
    document.getElementById('install-help').close();
    try {
      await request.prompt();
      await request.userChoice;
    } catch { if (!hidden()) help(); }
    finally { busy = false; }
  }
  document.addEventListener('click', e => {
    if (e.target.closest('[data-install]')) install();
  });
  refresh();
})();