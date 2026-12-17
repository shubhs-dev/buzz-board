// Light or dark: each laptop keeps its own choice. index.html sets the saved theme before the page paints.

export const themeLabel = () => (document.documentElement.dataset.theme === 'light' ? 'Dark mode' : 'Light mode');

export function initThemeToggle() {
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-theme-btn]')) return;
    const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    try {
      localStorage.setItem('buzz-board-theme', t);
    } catch {}
    document.querySelectorAll('[data-theme-btn]').forEach((b) => (b.textContent = themeLabel()));
  });
}
