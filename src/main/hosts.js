// Windows of the single-window app. A host is one BaseWindow with:
// - the shell: the column of open documents (renderer/shell.*), above the shown view and below the
//   top bar; with nothing shown it is as big as the window and draws the top bar too;
// - workspaces, one per project open in the window (key: its root) and one for the documents
//   outside any project (key ''). A workspace has its documents (slots, in the column's order) and
//   a page: the project view (project.html), or the home page for ''. It shows either the page
//   (mode 'project') or its active document (mode 'edit');
// - the views of the documents that are loaded (a slot may be asleep: no view), and of the pages:
//   as big as the window, their own bar is the top bar and their content leaves room on the right
//   for the column (--rail, set from navState in main.js);
// - an overlay (the project selector) above everything while it is open.
// The host only places and shows views; main.js keeps what the documents are.
import { BaseWindow, WebContentsView } from 'electron';

export const TOP = 44;            // height of the shell's top bar
export const RAIL = 264;          // width of the column of open documents
export const RAIL_COLLAPSED = 56; // the column with icons only
export const railWidth = (collapsed) => (collapsed ? RAIL_COLLAPSED : RAIL);

export class Host {
  constructor({ title, shellHtml, shellPreload, isMac, icon, background, bounds, railCollapsed = false, onFocus, onClose, onClosed, onResize }) {
    this.workspaces = new Map();   // key -> { key, slots: [sid], used: [sid], active, mode, lastUsed }
    this.current = null;           // key of the workspace shown
    this.views = new Map();        // sid -> WebContentsView of a loaded document
    this.pages = new Map();        // key -> WebContentsView of the workspace's page
    this.overlay = null;
    this.railCollapsed = railCollapsed;
    this.win = new BaseWindow({
      width: 1320, height: 860, minWidth: 820, minHeight: 420, show: false, title,
      ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 15 } } : { icon }),
      backgroundColor: background, ...(bounds || {}),
    });
    this.shell = new WebContentsView({ webPreferences: { preload: shellPreload, sandbox: true, contextIsolation: true } });
    this.shell.setBackgroundColor(background);
    this.shell.webContents.on('will-navigate', (e) => e.preventDefault());
    this.shell.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.win.contentView.addChildView(this.shell);
    this.shellReady = false;
    this.pending = null;
    this.shell.webContents.once('did-finish-load', () => { this.shellReady = true; if (this.pending) this.send(this.pending); });
    this.shell.webContents.loadFile(shellHtml);
    this.win.on('resize', () => { this.layout(); onResize?.(this); });
    this.win.on('move', () => onResize?.(this));
    this.win.on('focus', () => { this.focusShown(); onFocus(this); });
    this.win.on('close', (e) => onClose(this, e));
    this.win.on('closed', () => { this.closed = true; onClosed(this); });
    this.layout();
  }

  isDestroyed() { return !!this.closed || this.win.isDestroyed(); }

  // ---- workspaces
  workspace(key, create = true) {
    let w = this.workspaces.get(key);
    if (!w && create) {
      w = { key, slots: [], used: [], active: null, mode: 'project', lastUsed: Date.now() };
      this.workspaces.set(key, w);
    }
    return w || null;
  }

  /** Takes a workspace out; its page view is returned for main.js to close. */
  dropWorkspace(key) {
    const page = this.pages.get(key) || null;
    if (page) { this.pages.delete(key); if (!this.win.isDestroyed()) this.win.contentView.removeChildView(page); }
    this.workspaces.delete(key);
    if (this.current === key) this.current = null;
    return page;
  }

  /** The workspaces from the most recently shown. */
  byUse() { return [...this.workspaces.values()].sort((a, b) => b.lastUsed - a.lastUsed); }

  // ---- documents
  addSlot(key, sid, index) {
    const w = this.workspace(key);
    if (w.slots.includes(sid)) return;
    if (index === undefined) w.slots.push(sid); else w.slots.splice(index, 0, sid);
  }

  /** Takes a document out of its workspace (closed, or moved away); returns the workspace's key. */
  removeSlot(sid) {
    this.detach(sid);
    for (const w of this.workspaces.values()) {
      if (!w.slots.includes(sid)) continue;
      w.slots = w.slots.filter((x) => x !== sid);
      w.used = w.used.filter((x) => x !== sid);
      if (w.active === sid) w.active = w.used[w.used.length - 1] ?? w.slots[0] ?? null;
      if (!w.slots.length) w.mode = 'project';
      return w.key;
    }
    return null;
  }

  keyOf(sid) {
    for (const w of this.workspaces.values()) if (w.slots.includes(sid)) return w.key;
    return null;
  }

  move(sid, toIndex) {
    const w = this.workspace(this.keyOf(sid), false);
    if (!w) return;
    const rest = w.slots.filter((x) => x !== sid);
    rest.splice(Math.max(0, Math.min(rest.length, toIndex)), 0, sid);
    w.slots = rest;
  }

  /** The document shown before the current one in the workspace shown (⌃Tab). */
  previous() {
    const w = this.workspace(this.current, false);
    return w && w.used.length > 1 ? w.used[w.used.length - 2] : null;
  }

  // ---- views
  attach(sid, view) {
    this.views.set(sid, view);
    view.setVisible(false);
    this.win.contentView.addChildView(view);
    this.stack();
    this.layout();
  }

  detach(sid) {
    const view = this.views.get(sid);
    if (!view) return null;
    this.views.delete(sid);
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(view);
    return view;
  }

  setPage(key, view) {
    this.pages.set(key, view);
    view.setVisible(false);
    this.win.contentView.addChildView(view);
    this.stack();
    this.layout();
  }

  /** Shows a document (its view must be attached) or, with sid null, the page of the workspace. */
  show(key, sid = null) {
    const w = this.workspace(key);
    this.current = key;
    w.lastUsed = Date.now();
    if (sid !== null && w.slots.includes(sid)) {
      w.active = sid;
      w.used = [...w.used.filter((x) => x !== sid), sid];
      w.mode = 'edit';
    } else w.mode = 'project';
    this.apply();
  }

  /** What is shown: the page, or the active document's view. */
  shownView() {
    const w = this.workspace(this.current, false);
    if (!w) return null;
    return w.mode === 'edit' ? this.views.get(w.active) || null : this.pages.get(w.key) || null;
  }

  apply() {
    if (this.isDestroyed()) return;
    const shown = this.shownView();
    for (const v of [...this.views.values(), ...this.pages.values()]) v.setVisible(v === shown);
    this.layout();
    if (this.win.isFocused()) this.focusShown();
  }

  focusShown() {
    const v = this.overlay || this.shownView();
    if (v && !v.webContents.isDestroyed()) v.webContents.focus();
  }

  setRailCollapsed(on) { this.railCollapsed = !!on; this.layout(); }

  // ---- the overlay (project selector)
  openOverlay(view) {
    this.closeOverlay();
    this.overlay = view;
    this.win.contentView.addChildView(view);   // last child: above the others
    this.layout();
    view.webContents.focus();
  }

  closeOverlay() {
    const v = this.overlay;
    if (!v) return null;
    this.overlay = null;
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(v);
    this.focusShown();
    return v;
  }

  /** The shell above the views (it holds the column), the overlay above everything: re-adding a child puts it on top. */
  stack() {
    if (this.win.isDestroyed()) return;
    this.win.contentView.addChildView(this.shell);
    if (this.overlay) this.win.contentView.addChildView(this.overlay);
  }

  layout() {
    if (this.win.isDestroyed()) return;
    const { width, height } = this.win.getContentBounds();
    const rail = railWidth(this.railCollapsed);
    // the shown view takes the whole window: its own bar is the top bar, after the project and the
    // mode it draws (renderer/topnav.js), and reaches the right edge; below it the shell shows the
    // column over the room the view leaves (shell.css hides the shell's own bar at that size)
    const area = { x: 0, y: 0, width, height };
    for (const v of [...this.views.values(), ...this.pages.values()]) v.setBounds(area);
    this.shell.setBounds(this.shownView()
      ? { x: Math.max(0, width - rail), y: TOP, width: Math.min(rail, width), height: Math.max(0, height - TOP) }
      : area);
    if (this.overlay) this.overlay.setBounds(area);
  }

  /** What the shell shows: sent now, or when the shell has loaded. */
  send(state) {
    if (this.isDestroyed()) return;
    if (!this.shellReady) { this.pending = state; return; }
    this.pending = null;
    this.shell.webContents.send('shell:state', state);
  }
}
