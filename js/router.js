export const ROUTES = [
  '/',
  '/login',
  '/transactions',
  '/accounts',
  '/allocation',
  '/portfolio',
  '/budget',
  '/tools',
  '/settings'
];

export function getCurrentRoute() {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const path = raw.split('?')[0] || '/';
  return ROUTES.includes(path) ? path : '/';
}

export function navigate(path) {
  const target = path.startsWith('/') ? `#${path}` : `#/${path}`;
  if (window.location.hash !== target) {
    window.location.hash = target;
  } else {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
}

export function startRouter(onRouteChange) {
  const handle = () => onRouteChange(getCurrentRoute());
  window.addEventListener('hashchange', handle);
  handle();
  return () => window.removeEventListener('hashchange', handle);
}
