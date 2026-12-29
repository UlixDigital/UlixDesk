/**
 * Closing the task detail returns to the page that opened it (the board or
 * /my-desk). A deep link has no such page, so it falls back to the board.
 */
let openedInApp = false;

export function markTaskOpened() {
  openedInApp = true;
}

export function takeTaskOpened() {
  const opened = openedInApp;
  openedInApp = false;
  return opened;
}
