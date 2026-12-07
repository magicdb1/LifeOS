export const SCROLL_ID = 'app-scroll';

export function scrollToTop() {
  document.getElementById(SCROLL_ID)?.scrollTo({ top: 0, behavior: 'smooth' });
}
