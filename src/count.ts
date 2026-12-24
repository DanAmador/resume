/**
 * Counts visits with GoatCounter: the page, the chapters that were read and the links that were clicked.
 * No cookies, and no script from anywhere else. privacy.html tells visitors about it, so keep the two in step.
 */

/** The site code chosen at goatcounter.com. */
const CODE = 'drevolan';
/** A chapter counts as read after this many milliseconds in the middle of the screen. */
const READ_AFTER = 1000;
const OPT_OUT = 'dont-count';

const isLive = location.hostname === 'drevolan.com';

export function isCounted(): boolean {
  try { return !localStorage.getItem(OPT_OUT); } catch { return true; } // storage can be blocked
}

export function setCounted(counted: boolean): void {
  if (counted) localStorage.removeItem(OPT_OUT);
  else localStorage.setItem(OPT_OUT, '1');
}

function send(path: string, extra: Record<string, string>): void {
  if (navigator.webdriver || !isCounted()) return;
  const query = new URLSearchParams({ p: path, s: `${screen.width},${screen.height},${devicePixelRatio}`, rnd: `${Math.random()}`, ...extra });
  if (import.meta.env.DEV) console.info('count', path);
  if (!isLive) return;
  // An ad blocker rejects this. Unhandled, that would show the "could not start" message.
  fetch(`https://${CODE}.goatcounter.com/count?${query}`, { mode: 'no-cors', credentials: 'omit', keepalive: true }).catch(() => {});
}

const countEvent = (name: string) => send(name, { e: 'true' });

export function countPage(): void {
  send(location.pathname.replace(/index\.html$/, ''), { t: document.title, r: document.referrer });
}

/** Once per chapter and visit to the page: `read-semantra`. Links: `open-semantra`. */
export function countChapters(): void {
  const timers = new Map<Element, number>();
  const middle = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      clearTimeout(timers.get(target));
      if (!isIntersecting) continue;
      timers.set(target, window.setTimeout(() => {
        middle.unobserve(target);
        countEvent(`read-${target.id}`);
      }, READ_AFTER));
    }
  }, { rootMargin: '-50% 0px' });
  for (const section of document.querySelectorAll('section:not(#top)')) middle.observe(section);

  const countLink = (event: MouseEvent) => {
    if (event.button > 1) return; // left or middle
    const link = (event.target as Element).closest('section a');
    if (link) countEvent(link.getAttribute('data-count') ?? `open-${link.closest('section')!.id}`);
  };
  addEventListener('click', countLink);
  addEventListener('auxclick', countLink);
}
