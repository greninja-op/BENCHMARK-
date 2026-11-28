const root = document.scrollingElement;
const thumb = document.createElement('div');
thumb.className = 'page-scroll-thumb';
thumb.setAttribute('aria-hidden', 'true');
document.body.append(thumb);
document.documentElement.classList.add('page-scroll-enhanced');

const edge = 5;
const idleDelay = 650;
let timer;
let pendingFrame = 0;
let drag;

function geometry() {
  const viewport = root.clientHeight;
  const range = root.scrollHeight - viewport;
  const track = Math.max(0, viewport - 2 * edge);
  const height = Math.min(track, Math.max(32, track * viewport / root.scrollHeight));
  return { range, height, travel: track - height };
}

function updateThumb() {
  pendingFrame = 0;
  const { range, height, travel } = geometry();
  thumb.hidden = range <= 0 || travel <= 0;
  if (thumb.hidden) return;
  const ratio = Math.min(1, Math.max(0, root.scrollTop / range));
  thumb.style.height = height + 'px';
  thumb.style.transform = 'translateY(' + (edge + ratio * travel) + 'px)';
}

function scheduleUpdate() {
  if (!pendingFrame) pendingFrame = requestAnimationFrame(updateThumb);
}

function fadeWhenIdle() {
  clearTimeout(timer);
  if (!drag) timer = setTimeout(() => thumb.classList.remove('is-visible'), idleDelay);
}

window.addEventListener('scroll', () => {
  thumb.classList.add('is-visible');
  scheduleUpdate();
  fadeWhenIdle();
}, { passive: true });
window.addEventListener('resize', scheduleUpdate, { passive: true });
if ('ResizeObserver' in window) new ResizeObserver(scheduleUpdate).observe(document.body);
updateThumb();

thumb.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  const { range, travel } = geometry();
  if (range <= 0 || travel <= 0) return;
  drag = { id: event.pointerId, y: event.clientY, start: root.scrollTop, scale: range / travel };
  thumb.setPointerCapture(event.pointerId);
  clearTimeout(timer);
});
thumb.addEventListener('pointermove', event => {
  if (event.pointerId === drag?.id) {
    root.scrollTop = drag.start + (event.clientY - drag.y) * drag.scale;
  }
});
thumb.addEventListener('lostpointercapture', event => {
  if (event.pointerId !== drag?.id) return;
  drag = undefined;
  fadeWhenIdle();
});
