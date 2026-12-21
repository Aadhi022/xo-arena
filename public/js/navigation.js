/* =========================================================
   XO ARENA — NAVIGATION, MODALS & TOASTS (js/navigation.js)
   ========================================================= */

const UI = (() => {
  let currentScreen = 'landing';
  let confirmCallback = null;

  const mainHeader = document.getElementById('main-header');
  const appMain = document.getElementById('app-main');
  const mobileDrawer = document.getElementById('mobile-drawer');
  const mobileMenuBtn = document.getElementById('btn-mobile-menu');

  function navigateTo(screenId) {
    const target = document.getElementById(`screen-${screenId}`);
    if (!target) return;

    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    target.classList.add('active');
    currentScreen = screenId;

    // Hide main site header on active game screen for distraction-free focus
    const isGame = screenId === 'game';
    mainHeader.classList.toggle('hidden', isGame);
    appMain.classList.toggle('game-active', isGame);

    // Sync active nav buttons
    document.querySelectorAll('[data-nav]').forEach((btn) => {
      if (btn.classList.contains('nav-link') || btn.classList.contains('mobile-nav-link')) {
        btn.classList.toggle('active', btn.dataset.nav === screenId);
      }
    });

    closeMobileMenu();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toggleMobileMenu() {
    const isOpen = mobileDrawer.classList.toggle('open');
    mobileDrawer.setAttribute('aria-hidden', String(!isOpen));
    mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
  }

  function closeMobileMenu() {
    mobileDrawer.classList.remove('open');
    mobileDrawer.setAttribute('aria-hidden', 'true');
    if (mobileMenuBtn) mobileMenuBtn.setAttribute('aria-expanded', 'false');
  }

  function toast(message, type = 'info', duration = 3000) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'opacity 200ms, transform 200ms';
      setTimeout(() => el.remove(), 220);
    }, duration);
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  }

  function confirm({ title, message, okLabel = 'Confirm', onConfirm }) {
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('btn-confirm-ok').textContent = okLabel;
    confirmCallback = onConfirm;
    openModal('modal-confirm');
  }

  async function copyText(text, successMsg = 'Copied to clipboard!') {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = text;
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        tmp.remove();
      }
      toast(successMsg, 'success');
      SoundFX.click();
    } catch {
      toast('Could not copy automatically. Please copy manually.', 'error');
    }
  }

  function init() {
    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        SoundFX.click();
        navigateTo(el.dataset.nav);
      });
    });

    if (mobileMenuBtn) {
      mobileMenuBtn.addEventListener('click', toggleMobileMenu);
    }

    // Modal close buttons & backdrop clicks
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    document.getElementById('btn-confirm-cancel').addEventListener('click', () => {
      confirmCallback = null;
      closeModal('modal-confirm');
    });

    document.getElementById('btn-confirm-ok').addEventListener('click', () => {
      const cb = confirmCallback;
      confirmCallback = null;
      closeModal('modal-confirm');
      if (cb) cb();
    });
  }

  return {
    init,
    navigateTo,
    getCurrentScreen: () => currentScreen,
    toast,
    openModal,
    closeModal,
    confirm,
    copyText,
    closeMobileMenu,
  };
})();
