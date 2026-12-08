const dark = matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const theme = localStorage.getItem('scholarspace:theme');
  document.documentElement.dataset.theme =
    theme === 'light' || theme === 'dark' ? theme : dark.matches ? 'dark' : 'light';
}

applyTheme();
dark.addEventListener('change', applyTheme);
window.addEventListener('storage', (event) => {
  if (event.key === 'scholarspace:theme' || event.key === null) applyTheme();
});
