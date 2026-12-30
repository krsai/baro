// A browser click can follow a text drag, even across cells in the same row.
// Only consume that gesture. Keyboard activation and ordinary double clicks
// must still work when the browser selects a word or a previous range exists.
let press = null;
window.addEventListener('pointerdown', event => {
  press = event.isPrimary && event.button === 0
    ? {x: event.clientX, y: event.clientY, selecting: false}
    : null;
}, true);
window.addEventListener('pointercancel', () => { press = null; }, true);
document.addEventListener('selectstart', () => {
  if (press) press.selecting = true;
}, true);

function hasSelectedText(target) {
  const selection = window.getSelection();
  return selection?.rangeCount && !selection.isCollapsed &&
    selection.getRangeAt(0).intersectsNode(target) && selection.toString().length > 0;
}

window.addEventListener('click', event => {
  const start = press;
  press = null;
  if (!start?.selecting || !event.detail ||
      (start.x === event.clientX && start.y === event.clientY) ||
      !hasSelectedText(event.target)) return;
  event.preventDefault();
  event.stopPropagation();
}, true);

window.addEventListener('contextmenu', event => {
  if (hasSelectedText(event.target)) event.stopPropagation();
  else event.preventDefault();
}, true);
