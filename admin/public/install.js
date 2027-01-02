(() => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isSecureContext || (!ios && !/Android/i.test(navigator.userAgent))) return;
  const key = 'pc.install.after';
  let promptEvent, opened = false, dialog, install;
  const standalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  function pause(days) {
    try { localStorage.setItem(key, String(Date.now() + days * 86400000)); } catch {}
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    promptEvent = event;
    if (install) install.textContent = 'Installer';
  });
  window.addEventListener('appinstalled', () => {
    pause(365);
    dialog?.close();
  });

  window.offerProConnect = () => {
    if (opened || standalone()) return;
    try { if (Number(localStorage.getItem(key)) > Date.now()) return; } catch {}
    opened = true;
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        dialog{box-sizing:border-box;width:min(360px,92vw);padding:26px 22px 18px;
          background:#15181e;color:#fff;border:1px solid #51432c;border-radius:24px;
          font:15px/1.55 system-ui,sans-serif;text-align:center;box-shadow:0 24px 80px #0008}
        dialog::backdrop{background:#050609b8;backdrop-filter:blur(4px)}
        img{border-radius:18px;display:block;margin:auto}
        h2{font-size:21px;line-height:1.25;margin:18px 0 8px}
        p{margin:0 0 20px;color:#c9cdd6}
        button{width:100%;border:none;border-radius:14px;padding:13px;background:none;
          color:#ddd;font:inherit;cursor:pointer}
        #install{background:linear-gradient(110deg,#ffe0a0,#ffb849);color:#1a1105;font-weight:700}
        button:focus-visible{outline:2px solid white;outline-offset:2px}
      </style>
      <dialog aria-labelledby="title" aria-describedby="description">
        <img src="/pc-192.png" alt="" width="72" height="72">
        <h2 id="title">Installer ProConnect+ ?</h2>
        <p id="description" aria-live="polite">Accédez à votre espace en un geste depuis l’écran d’accueil de votre téléphone.</p>
        <button id="install" type="button">Comment installer ?</button>
        <button id="later" type="button">Plus tard</button>
      </dialog>`;
    dialog = root.querySelector('dialog');
    install = root.querySelector('#install');
    const later = root.querySelector('#later');
    if (promptEvent) install.textContent = 'Installer';
    dialog.oncancel = () => pause(7);
    dialog.onclose = () => host.remove();
    later.onclick = () => { pause(7); dialog.close(); };
    install.onclick = async () => {
      if (promptEvent) {
        const event = promptEvent;
        promptEvent = null;
        try {
          await event.prompt();
          const choice = await event.userChoice;
          pause(choice.outcome === 'accepted' ? 365 : 7);
          dialog.close();
          return;
        } catch { /* Le navigateur peut exiger une installation manuelle. */ }
      }
      root.querySelector('p').textContent = ios
        ? 'Dans Safari, touchez Partager, puis « Sur l’écran d’accueil ». Activez « Ouvrir comme app web » si proposé et touchez Ajouter.'
        : 'Dans Chrome, ouvrez le menu ⋮, puis « Ajouter à l’écran d’accueil » et confirmez l’installation.';
      install.hidden = true;
      later.textContent = 'Compris';
      later.focus();
    };
    dialog.showModal();
  };
})();
