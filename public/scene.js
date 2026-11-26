const modes = {
  files: {
    label: 'Files', caption: 'Direct device connection', icon: 'file',
    action: 'Send files', route: '/direct', actionIcon: 'upload',
    description: 'Send a file straight to another device on the same Wi-Fi. Keep both pages open.',
  },
  clipboard: {
    label: 'Clipboard', caption: 'Shared password-protected pads', icon: 'clipboard',
    action: 'Share text', route: '/clipboard', actionIcon: 'clipboard',
    description: 'Create a shared text pad. Reopen it with a password to read, edit, and save.',
  },
  qr: {
    label: 'QR Studio', caption: 'Create on this device', icon: 'qr',
    action: 'Make a QR code', route: '/qr', actionIcon: 'qr',
    description: 'Make a downloadable QR for a link, a message, or guest Wi-Fi. It stays in this browser.',
  },
};

const initial = {
  send: 'Waiting for files',
  receive: 'Waiting for a link',
  clipboard: 'Waiting for text',
  demo: 'Ready to demonstrate',
};
const scenes = new Map();

function initHandoffs() {
  const template = document.getElementById('handoff-template');
  for (const panel of document.querySelectorAll('[data-handoff]')) {
    const page = panel.dataset.handoff;
    panel.append(template.content.cloneNode(true));
    const progress = panel.querySelector('[data-handoff-progress]');
    progress.setAttribute('aria-label', page === 'send' || page === 'clipboard' ? 'Uploaded chunks' : 'Verified chunks');
    const ticks = Array.from({ length: 12 }, () => document.createElement('i'));
    for (const tick of ticks) tick.setAttribute('aria-hidden', 'true');
    progress.append(...ticks);
    const origin = panel.querySelector('.handoff-node use');
    if (page === 'clipboard') origin.setAttribute('href', '#i-clipboard');
    if (page === 'receive') origin.setAttribute('href', '#i-link');
    scenes.set(page, {
      panel, progress, ticks,
      label: panel.querySelector('[data-handoff-status]'),
      count: panel.querySelector('[data-handoff-count]'),
    });
    showHandoff(page);
  }
}

export function showHandoff(page, state = 'idle', status = initial[page], done = 0, total = 0) {
  const scene = scenes.get(page);
  if (!scene) return;
  const { panel, progress, label, count, ticks } = scene;
  const current = Math.max(0, Math.min(total, done));
  panel.dataset.state = state;
  if (label.textContent !== status) label.textContent = status;
  progress.hidden = total === 0;
  count.textContent = total ? current + ' / ' + total : '';
  if (total) {
    progress.setAttribute('aria-valuemin', '0');
    progress.setAttribute('aria-valuemax', String(total));
    progress.setAttribute('aria-valuenow', String(current));
  }
  const filled = total ? Math.round(ticks.length * current / total) : 0;
  ticks.forEach((tick, i) => tick.classList.toggle('is-filled', i < filled));
}

function initJourney(portal, motion) {
  const desk = portal.querySelector('.mail-desk');
  const slider = document.getElementById('journey-position');
  const caption = document.getElementById('journey-caption');
  const play = document.getElementById('journey-play');
  const labels = {
    files: ['Choose files', 'Transfer in chunks', 'Ready to download'],
    clipboard: ['Write a note', 'Encrypt and share', 'Open and copy'],
    qr: ['Enter details', 'Generate code', 'Ready to scan'],
  };
  let frame = 0;

  function render(value) {
    const t = value / 100;
    const label = labels[portal.dataset.mode][value < 30 ? 0 : value < 85 ? 1 : 2];
    slider.value = String(Math.round(value));
    caption.textContent = label;
    slider.setAttribute('aria-valuetext', label + ', ' + slider.value + '%');
    desk.style.setProperty('--letter-x', (10 + t * 76) + '%');
    desk.style.setProperty('--letter-y', (49 - Math.sin(Math.PI * t) * 34 - t * 22) + '%');
    desk.style.setProperty('--letter-angle', (-20 + t * 38) + 'deg');
    desk.style.setProperty('--voyage', String(t));
    desk.toggleAttribute('data-arrived', value >= 100);
  }
  function stop() {
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    play.setAttribute('aria-label', 'Play journey preview');
    play.querySelector('use').setAttribute('href', '#i-play');
  }
  function reset() {
    stop();
    render(0);
  }
  play.addEventListener('click', () => {
    if (frame) return stop();
    const initial = Number(slider.value) === 100 ? 0 : Number(slider.value);
    const start = performance.now();
    play.setAttribute('aria-label', 'Pause journey preview');
    play.querySelector('use').setAttribute('href', '#i-pause');
    function tick(now) {
      const value = Math.min(100, initial + (now - start) / 55);
      render(value);
      if (value < 100) frame = window.requestAnimationFrame(tick);
      else stop();
    }
    frame = window.requestAnimationFrame(tick);
  });
  slider.addEventListener('input', () => { stop(); render(Number(slider.value)); });
  desk.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || motion.matches) return;
    const box = desk.getBoundingClientRect();
    desk.style.setProperty('--look-x', String((event.clientX - box.left) / box.width - 0.5));
    desk.style.setProperty('--look-y', String((event.clientY - box.top) / box.height - 0.5));
  });
  desk.addEventListener('pointerleave', () => {
    desk.style.removeProperty('--look-x');
    desk.style.removeProperty('--look-y');
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  return { reset, stop };
}

function initPortal() {
  const portal = document.getElementById('portal-hero');
  const group = document.getElementById('portal-modes');
  const choices = [...group.querySelectorAll('[data-mode]')];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const signal = document.getElementById('portal-signal');
  const primary = document.getElementById('portal-primary');
  const dock = document.getElementById('dock-action');
  const journey = initJourney(portal, motion);
  const steps = {
    files: ['Choose a file and password.', 'Select Start sending.', 'Enter the password on Receive.'],
    clipboard: ['Paste a note, link, or snippet.', 'Choose a password and create a shared pad.', 'Reopen the link to read, edit, and save changes.'],
    qr: ['Choose text, a link, or Wi-Fi.', 'Enter the details and generate your code.', 'Scan the code or download it as an image.'],
  };
  const back = document.getElementById('postcard-back');
  const flip = portal.querySelector('.turn-card');
  flip.addEventListener('click', () => {
    journey.stop();
    portal.querySelector('.journey-controls').hidden = back.hidden;
    back.hidden = !back.hidden;
    flip.setAttribute('aria-expanded', String(!back.hidden));
    flip.textContent = back.hidden ? 'Flip postcard ↻' : 'Show illustration ↻';
  });
  let reveal;

  function choose(mode) {
    const detail = modes[mode];
    if (!detail || portal.dataset.mode === mode) return;
    portal.dataset.mode = mode;
    journey.reset();
    portal.querySelector('.flying-letter use').setAttribute('href', '#i-' + detail.icon);
    document.getElementById('postcard-steps').replaceChildren(...steps[mode].map(line => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    }));
    choices.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    document.getElementById('portal-description').textContent = detail.description;
    signal.querySelector('strong').textContent = detail.label;
    signal.querySelector('small').textContent = detail.caption;
    signal.querySelector('use').setAttribute('href', '#i-' + detail.icon);
    portal.querySelector('[data-stage-icon]').setAttribute('href', '#i-' + detail.icon);
    primary.querySelector('span').textContent = detail.action;
    primary.querySelector('use').setAttribute('href', '#i-' + detail.actionIcon);
    primary.href = dock.href = detail.route;
    document.getElementById('dock-tool').textContent = detail.label;
    document.getElementById('dock-detail').textContent = detail.caption;
    dock.textContent = detail.action;
    if (!motion.matches) {
      reveal?.cancel();
      reveal = signal.animate?.(
        [{ transform: 'translateY(8px) scale(.975)', opacity: '.7' }, { transform: 'translateY(0) scale(1)', opacity: '1' }],
        { duration: 260, easing: 'ease-out' },
      );
      reveal?.finished.catch(() => {});
    }
  }
  choices.forEach(button => button.addEventListener('click', () => choose(button.dataset.mode)));
  group.addEventListener('keydown', event => {
    const active = choices.indexOf(event.target);
    if (active < 0) return;
    let next;
    if (event.key === 'ArrowRight') next = (active + 1) % choices.length;
    else if (event.key === 'ArrowLeft') next = (active + choices.length - 1) % choices.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = choices.length - 1;
    else return;
    event.preventDefault();
    choices[next].focus();
    choose(choices[next].dataset.mode);
  });

  let visible = true;
  let pending = false;
  const layers = { near: .17, far: .045, art: .075 };
  function updateDepth() {
    pending = false;
    const y = !motion.matches && visible ? Math.min(300, Math.max(0, -portal.getBoundingClientRect().top)) : 0;
    for (const [layer, speed] of Object.entries(layers)) portal.style.setProperty('--scene-' + layer, -y * speed + 'px');
  }
  function schedule() {
    if (!pending && visible && !motion.matches) {
      pending = true;
      window.requestAnimationFrame(updateDepth);
    }
  }
  if (typeof window.IntersectionObserver === 'function') {
    const observer = new window.IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!visible) journey.stop();
      portal.toggleAttribute('data-paused', !visible);
      updateDepth();
    });
    observer.observe(portal);
  }
  window.addEventListener('scroll', schedule, { passive: true });
  motion.addEventListener('change', () => {
    if (motion.matches) reveal?.cancel();
    updateDepth();
  });
}

const postage = document.getElementById('postage-template');
for (const icon of document.querySelectorAll('.page-banner .banner-icon')) {
  const scene = postage.content.cloneNode(true);
  const symbol = icon.querySelector('use').getAttribute('href');
  scene.querySelector('.postal-flight use').setAttribute('href', symbol);
  icon.replaceWith(scene);
}

initHandoffs();
initPortal();
