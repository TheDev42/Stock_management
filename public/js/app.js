import { $, api, html, mount, icon, store, errorBox } from './util.js';
import stockView from './views/stock.js';
import makeView from './views/make.js';
import addView from './views/add.js';
import ordersView from './views/orders.js';

const PAGES = {
  '/stock': ['Stock', 'stock', stockView],
  '/make': ['Make', 'make', makeView],
  '/add': ['Add stock', 'add', addView],
  '/orders': ['Orders', 'orders', ordersView],
};

let current = null;
let navToken = 0;

async function route() {
  const token = ++navToken;
  const path = location.hash.slice(1) || '/stock';
  current?.destroy?.();
  current = null;
  const view = $('#view');
  for (const a of $('#nav').querySelectorAll('a')) {
    if (a.getAttribute('href') === '#' + path) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (!Object.hasOwn(PAGES, path)) {
    mount(view, html`<div class="empty">Page not found. <a href="#/stock">Go to stock</a></div>`);
    return;
  }
  window.scrollTo(0, 0);
  try {
    const instance = await PAGES[path][2]({ el: view, isActive: () => token === navToken });
    if (token !== navToken) instance?.destroy?.();
    else current = instance;
  } catch (err) {
    if (token === navToken) mount(view, errorBox(err));
  }
}

function initTheme() {
  const apply = (t) => { document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark'; };
  // Dark is the default look; the button flips to light and remembers the choice.
  apply(store.get('theme', 'dark'));
  $('#theme-btn').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    store.set('theme', next);
    apply(next);
  });
}

// Phone layout: the sidebar collapses to a top bar and this button slides the menu in and out.
function initMenu() {
  const sidebar = $('#sidebar');
  const btn = $('#menu-btn');
  const backdrop = $('#nav-backdrop');
  const setOpen = (open) => {
    sidebar.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    backdrop.hidden = !open;
  };
  btn.addEventListener('click', () => setOpen(!sidebar.classList.contains('open')));
  backdrop.addEventListener('click', () => setOpen(false));
  $('#nav').addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  window.addEventListener('hashchange', () => setOpen(false));
}

async function boot() {
  initTheme();
  initMenu();
  mount($('#nav'), html`<div class="nav-section"><div class="nav-section-title">Stock</div>
    ${Object.entries(PAGES).map(([path, [label, ic]]) => html`<a href="#${path}">${icon(ic)}<span class="label">${label}</span></a>`)}</div>`);
  window.addEventListener('hashchange', route);
  route();
  try {
    const { name } = await api.get('/api/meta');
    const [first, ...rest] = name.split(' ');
    mount($('#brand-name'), html`${first}${rest.length ? html` <span>${rest.join(' ')}</span>` : ''}`);
    document.title = name;
  } catch { /* keep the default name */ }
}

boot();
