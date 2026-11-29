import { icon } from './icons.js';

let open;
let sequence = 0;
let invalidPending = false;
const enhanced = new WeakMap();

function node(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function labelFor(input) {
  return input.getAttribute('aria-label') ||
    [...(input.labels?.[0]?.childNodes || [])].filter(child => child.nodeType === 3)
      .map(child => child.textContent).join('').trim();
}

function positionPopup() {
  if (!open) return;
  const { trigger, panel } = open;
  if (!trigger.isConnected) return closeControls();
  const rect = trigger.getBoundingClientRect();
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft || 0;
  const top = viewport?.offsetTop || 0;
  const width = viewport?.width || document.documentElement.clientWidth;
  const height = viewport?.height || window.innerHeight;
  const edge = 10;
  const gap = 5;
  if (rect.bottom < top || rect.top > top + height) return closeControls();
  const menuWidth = Math.min(width - 2 * edge, Math.max(rect.width, panel.classList.contains('control-calendar') ? 296 : 188));
  panel.style.width = menuWidth + 'px';
  panel.style.maxHeight = '';
  const desired = Math.min(panel.scrollHeight + 2, 364);
  const below = Math.max(0, top + height - rect.bottom - edge - gap);
  const above = Math.max(0, rect.top - top - edge - gap);
  const flip = below < desired && above > below;
  const size = Math.min(desired, flip ? above : below);
  panel.style.maxHeight = size + 'px';
  panel.style.left = Math.max(left + edge, Math.min(rect.left, left + width - menuWidth - edge)) + 'px';
  panel.style.top = (flip ? rect.top - size - gap : rect.bottom + gap) + 'px';
}

export function closeControls(restoreFocus = false) {
  if (!open) return;
  const { trigger, panel } = open;
  open = undefined;
  panel.remove();
  trigger.setAttribute('aria-expanded', 'false');
  trigger.removeAttribute('aria-activedescendant');
  if (restoreFocus) trigger.focus({ preventScroll: true });
}

function show(trigger, panel) {
  closeControls();
  open = { trigger, panel };
  (trigger.closest('dialog[open]') || document.body).append(panel);
  trigger.setAttribute('aria-expanded', 'true');
  positionPopup();
}

document.addEventListener('pointerdown', event => {
  if (open && !open.trigger.contains(event.target) && !open.panel.contains(event.target)) closeControls();
}, true);
document.addEventListener('focusin', event => {
  if (open && !open.trigger.contains(event.target) && !open.panel.contains(event.target)) closeControls();
});
document.addEventListener('keydown', event => {
  if (open && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeControls(true);
  }
}, true);
window.addEventListener('resize', positionPopup);
window.addEventListener('scroll', event => {
  if (open && !open.panel.contains(event.target)) positionPopup();
}, true);
window.visualViewport?.addEventListener('resize', positionPopup);
window.visualViewport?.addEventListener('scroll', positionPopup);

function triggerFor(input, role, glyph) {
  const trigger = node('span', 'control-trigger');
  const text = node('span', 'control-value');
  trigger.id = 'control-trigger-' + ++sequence;
  trigger.setAttribute('role', role);
  trigger.setAttribute('aria-label', labelFor(input));
  trigger.setAttribute('aria-controls', trigger.id + '-popup');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.tabIndex = 0;
  if (input.required) trigger.setAttribute('aria-required', 'true');
  const wrapper = node('span', 'control-wrap');
  if (input.id === 'brief-select') wrapper.classList.add('control-benchmark');
  input.before(wrapper);
  trigger.append(text);
  trigger.insertAdjacentHTML('beforeend', icon(glyph));
  wrapper.append(input, trigger);
  input.hidden = true;
  enhanced.set(input, trigger);
  function syncDisabled() {
    trigger.tabIndex = input.disabled ? -1 : 0;
    trigger.setAttribute('aria-disabled', String(input.disabled));
    if (input.disabled && open?.trigger === trigger) closeControls();
  }
  syncDisabled();
  new MutationObserver(syncDisabled).observe(input, { attributes: true, attributeFilter: ['disabled'] });
  return { trigger, text };
}

function setValue(input, value) {
  if (input.value === value) return;
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function enhanceSelect(input) {
  const { trigger, text } = triggerFor(input, 'combobox', 'chevron-down');
  trigger.setAttribute('aria-haspopup', 'listbox');
  const panel = node('div', 'control-popup control-list');
  panel.id = trigger.id + '-popup';
  panel.setAttribute('role', 'listbox');
  panel.setAttribute('aria-label', labelFor(input));
  let options, rows, active, search = '', searchTime = 0;

  const sync = () => { text.textContent = input.selectedOptions[0]?.label || ''; };
  sync();
  input.addEventListener('change', sync);

  function highlight(index) {
    if (index < 0) return;
    rows[active]?.classList.remove('is-active');
    active = index;
    const row = rows[active];
    row.classList.add('is-active');
    trigger.setAttribute('aria-activedescendant', row.id);
    const rowRect = row.getBoundingClientRect();
    const menuRect = panel.getBoundingClientRect();
    if (rowRect.bottom > menuRect.bottom) panel.scrollTop += rowRect.bottom - menuRect.bottom + 4;
    if (rowRect.top < menuRect.top) panel.scrollTop -= menuRect.top - rowRect.top + 4;
  }

  function select(index) {
    if (options[index]?.disabled) return;
    const option = options[index];
    if (!option) return;
    closeControls(true);
    setValue(input, option.value);
  }

  function reveal() {
    options = [...input.options].filter(option => !option.hidden && !option.closest('optgroup[hidden]'));
    rows = options.map((option, index) => {
      const row = node('div', 'control-option');
      row.id = panel.id + '-' + index;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.selected));
      row.setAttribute('aria-disabled', String(option.disabled || option.parentElement.disabled));
      row.append(node('span', '', option.label));
      row.insertAdjacentHTML('beforeend', icon('check'));
      row.addEventListener('click', () => {
        if (row.getAttribute('aria-disabled') !== 'true') select(index);
      });
      return row;
    });
    panel.replaceChildren(...rows);
    if (!rows.length) return;
    active = -1;
    show(trigger, panel);
    highlight(rows.findIndex(row => row.getAttribute('aria-selected') === 'true' && row.getAttribute('aria-disabled') === 'false'));
  }

  trigger.addEventListener('click', () => {
    if (input.disabled) return;
    trigger.focus({ preventScroll: true });
    if (open?.trigger === trigger) closeControls();
    else reveal();
  });

  trigger.addEventListener('keydown', event => {
    if (input.disabled || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    const printable = key.length === 1 && key !== ' ';
    if (!printable && !['Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    const wasOpen = open?.trigger === trigger;
    if (!wasOpen) reveal();
    if (open?.trigger !== trigger) return;
    const enabled = rows.map((row, index) => row.getAttribute('aria-disabled') === 'false' ? index : -1).filter(index => index >= 0);
    if (key === ' ' || key === 'Enter') {
      if (wasOpen) select(active);
    } else if (key === 'Home' || key === 'End') {
      highlight(key === 'Home' ? enabled[0] ?? -1 : enabled.at(-1) ?? -1);
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      const direction = key === 'ArrowDown' ? 1 : -1;
      const index = enabled.indexOf(active);
      if (wasOpen || index < 0) highlight(enabled[index < 0 && direction < 0 ? enabled.length - 1 :
        Math.max(0, Math.min(enabled.length - 1, index + direction))] ?? -1);
    } else {
      const now = Date.now();
      const letter = key.toLowerCase();
      search = now - searchTime > 650 || search === letter ? letter : search + letter;
      searchTime = now;
      const start = enabled.indexOf(active) + (search.length === 1 ? 1 : 0);
      const ordered = [...enabled.slice(start), ...enabled.slice(0, start)];
      highlight(ordered.find(index => options[index].label.trim().toLowerCase().startsWith(search)) ?? -1);
    }
  });
}

function controlButton(label, glyph, action) {
  const button = node('button', 'calendar-button', glyph ? undefined : label);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  if (glyph) button.innerHTML = icon(glyph);
  button.addEventListener('click', action);
  return button;
}

const toDate = date => [String(date.getFullYear()).padStart(4, '0'),
  String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const dayLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' });
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

function enhanceDate(input) {
  const { trigger, text } = triggerFor(input, 'button', 'calendar');
  trigger.setAttribute('aria-haspopup', 'dialog');
  const panel = node('div', 'control-popup control-calendar');
  panel.id = trigger.id + '-popup';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', labelFor(input));
  let current;
  const sync = () => {
    text.textContent = input.value ? dayLabel.format(new Date(input.value + 'T12:00:00')) : 'Select a date';
    trigger.setAttribute('aria-label', labelFor(input) + ', ' + text.textContent);
  };
  sync();
  input.addEventListener('change', sync);

  function pick(value) {
    closeControls(true);
    setValue(input, value);
  }

  function draw(focusDate) {
    const year = current.getFullYear(), month = current.getMonth();
    const first = new Date(year, month, 1);
    const last = new Date(year, month + 1, 0).getDate();
    const changeMonth = delta => {
      current = new Date(year, month + delta, 1);
      draw(true);
    };
    const heading = node('div', 'calendar-heading');
    const title = node('strong', '', monthLabel.format(first));
    title.setAttribute('aria-live', 'polite');
    heading.append(controlButton('Previous month', 'chevron-left', () => changeMonth(-1)), title,
      controlButton('Next month', 'chevron-right', () => changeMonth(1)));
    const grid = node('div', 'calendar-grid');
    for (let index = 0; index < 7; index++) grid.append(node('span', 'calendar-weekday', weekday.format(new Date(2024, 0, 7 + index))));
    for (let index = 0; index < first.getDay(); index++) grid.append(node('span', ''));
    let selected;
    for (let day = 1; day <= last; day++) {
      const date = new Date(year, month, day);
      const value = toDate(date);
      const button = controlButton(dayLabel.format(date), '', () => pick(value));
      button.textContent = String(day);
      button.tabIndex = day === current.getDate() ? 0 : -1;
      button.setAttribute('aria-pressed', String(value === input.value));
      if (value === toDate(new Date())) button.setAttribute('aria-current', 'date');
      if (button.tabIndex === 0) selected = button;
      button.addEventListener('keydown', event => {
        const shift = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
        if (!shift) return;
        event.preventDefault();
        current = new Date(year, month, day + shift);
        draw(true);
      });
      grid.append(button);
    }
    const actions = node('div', 'calendar-actions');
    actions.append(controlButton('Clear', '', () => pick('')), controlButton('Today', '', () => pick(toDate(new Date()))));
    panel.replaceChildren(heading, grid, actions);
    positionPopup();
    if (focusDate) selected?.focus({ preventScroll: true });
  }
  function toggle() {
    if (input.disabled) return;
    if (open?.trigger === trigger) return closeControls(true);
    current = input.value ? new Date(input.value + 'T12:00:00') : new Date();
    show(trigger, panel);
    draw(true);
  }
  trigger.addEventListener('click', toggle);
  trigger.addEventListener('keydown', event => {
    if ([' ', 'Enter', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      toggle();
    }
  });
}

function enhanceSearch(input) {
  const wrap = node('span', 'control-search');
  const clear = controlButton('Clear search', 'close', () => {
    input.value = '';
    input.focus();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  clear.className = 'control-clear';
  input.before(wrap);
  wrap.append(input, clear);
  const sync = () => {
    clear.hidden = !input.value;
    clear.disabled = input.disabled;
  };
  input.addEventListener('input', sync);
  new MutationObserver(sync).observe(input, { attributes: true, attributeFilter: ['disabled'] });
  sync();
}

document.addEventListener('invalid', event => {
  const input = event.target;
  if (!input.closest('#content, #quick-dialog')) return;
  event.preventDefault();
  const control = enhanced.get(input) || input;
  let message = input.closest('.field')?.querySelector('.control-error');
  if (!message) {
    message = node('span', 'control-error');
    message.id = 'control-error-' + ++sequence;
    message.setAttribute('role', 'alert');
    const anchor = input.closest('.field') || control.closest('.control-wrap') || control;
    if (anchor.matches('.field')) anchor.append(message);
    else anchor.after(message);
    control.setAttribute('aria-describedby', [control.getAttribute('aria-describedby'), message.id].filter(Boolean).join(' '));
    const clear = () => {
      if (!input.validity.valid) return;
      control.removeAttribute('aria-invalid');
      const ids = control.getAttribute('aria-describedby')?.split(' ').filter(id => id !== message.id);
      if (ids?.length) control.setAttribute('aria-describedby', ids.join(' '));
      else control.removeAttribute('aria-describedby');
      message.remove();
      input.removeEventListener('input', clear);
      input.removeEventListener('change', clear);
    };
    input.addEventListener('input', clear);
    input.addEventListener('change', clear);
  }
  message.textContent = input.validationMessage;
  control.setAttribute('aria-invalid', 'true');
  if (!invalidPending) {
    invalidPending = true;
    control.focus();
    queueMicrotask(() => { invalidPending = false; });
  }
}, true);

export function enhanceControls(root) {
  root.querySelectorAll('select:not([multiple]):not([hidden])').forEach(enhanceSelect);
  root.querySelectorAll('input[type=date]:not([hidden])').forEach(enhanceDate);
  root.querySelectorAll('input[type=search]').forEach(input => {
    if (!input.closest('.control-search')) enhanceSearch(input);
  });
}
