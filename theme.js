// Hell / Dunkel / wie Gerät – pro Gerät gespeichert
const KEY = 'planer.theme';
const storage = () => (sessionStorage.getItem('planer.mode') === 'shared' ? sessionStorage : localStorage);

export const getTheme = () => storage().getItem(KEY) || 'system';

export function setTheme(v) {
  storage().setItem(KEY, v);
  applyTheme();
}

const mq = matchMedia('(prefers-color-scheme: dark)');

export function applyTheme() {
  const t = getTheme();
  const dark = t === 'dark' || (t === 'system' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#16171A' : '#FBFBFA');
}

mq.addEventListener('change', applyTheme);

export function toggleTheme() {
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
}
