/**
 * Swipe horizontally to open or close the sidebar on touch screens.
 *
 * - Phones and small tablets (mobile menu): swipe right to open the menu, swipe left to close it.
 * - Wide touch screens (desktop layout): swipe left to collapse the docs sidebar, swipe right to expand it.
 *
 * Swipes that start inside something that scrolls sideways (code blocks, wide tables, diagrams)
 * are ignored, so they keep scrolling as before.
 */
import ExecutionEnvironment from '@docusaurus/ExecutionEnvironment';

const MIN_DISTANCE = 70; // px the finger must travel sideways
const MAX_TIME = 600; // ms; slower drags are treated as reading, not swiping
const DIRECTION_RATIO = 1.8; // sideways movement must clearly dominate vertical movement

let start = null;

function scrollsSideways(el) {
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 2) {
      const overflowX = getComputedStyle(node).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') return true;
    }
  }
  return false;
}

function click(selector) {
  const el = document.querySelector(selector);
  if (el) el.click();
  return Boolean(el);
}

function onTouchStart(e) {
  if (e.touches.length !== 1) {
    start = null;
    return;
  }
  const t = e.touches[0];
  start = {x: t.clientX, y: t.clientY, time: Date.now(), target: e.target};
}

function onTouchEnd(e) {
  if (!start || e.changedTouches.length !== 1) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - start.x;
  const dy = t.clientY - start.y;
  const elapsed = Date.now() - start.time;
  const target = start.target;
  start = null;

  if (Math.abs(dx) < MIN_DISTANCE || elapsed > MAX_TIME) return;
  if (Math.abs(dx) < Math.abs(dy) * DIRECTION_RATIO) return;

  const mobileMenuOpen = document.documentElement.querySelector('.navbar-sidebar--show');

  // Inside the open mobile menu the sidebar list itself may scroll sideways; still allow closing.
  if (!mobileMenuOpen && target instanceof Element && scrollsSideways(target)) return;

  const swipeRight = dx > 0;
  const toggle = document.querySelector('.navbar__toggle');
  const mobileLayout = toggle && toggle.offsetParent !== null; // the hamburger is visible

  if (mobileLayout) {
    if (swipeRight && !mobileMenuOpen) {
      toggle.click();
    } else if (!swipeRight && mobileMenuOpen) {
      click('.navbar-sidebar__backdrop') || click('.navbar-sidebar__close');
    }
    return;
  }

  // Desktop layout on a touch screen: collapse or expand the docs sidebar.
  if (swipeRight) {
    click('[role="button"][aria-label="Expand sidebar"]');
  } else {
    click('button[aria-label="Collapse sidebar"]');
  }
}

if (ExecutionEnvironment.canUseDOM) {
  document.addEventListener('touchstart', onTouchStart, {passive: true});
  document.addEventListener('touchend', onTouchEnd, {passive: true});
  document.addEventListener('touchcancel', () => {
    start = null;
  }, {passive: true});
}
