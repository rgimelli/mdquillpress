// Windows of the single-window app: a host is one BaseWindow holding the shell (top bar and the
// column of open documents) and one view per open document, of which one is shown. One host per
// project, and one for the documents outside any project (key '').
import { BaseWindow, WebContentsView } from 'electron';

export const TOP = 44;     // height of the shell's top bar
export const RAIL = 264;   // width of the column of open documents

export class Host {
  /**
   * @param {object} o
   * @param {string} o.key project root, or '' for the documents outside any project
   * @param {string} o.shellHtml, o.shellPreload files of the shell page
   * @param {(host: Host) => void} o.onFocus, o.onClosed, o.onActivate
   * @param {(host: Host, e: Electron.Event) => void} o.onClose the window is asked to close
   */
  constructor({ key, title, shellHtml, shellPreload, isMac, icon, background, position, onFocus, onClose, onClosed, onActivate }) {
    this.key = key;
    this.views = new Map();   // webContents id -> WebContentsView
    this.order = [];          // ids in the column's order
    this.used = [];           // ids, the most recently shown last
    this.active = null;
    this.onActivate = onActivate;
    this.win = new BaseWindow({
      width: 1280, height: 860, minWidth: 820, minHeight: 420, show: false, title,
      ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 15 } } : { icon }),
      backgroundColor: background, ...(position || {}),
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
    this.win.on('resize', () => this.layout());
    this.win.on('focus', () => { this.focusActive(); onFocus(this); });
    this.win.on('close', (e) => onClose(this, e));
    this.win.on('closed', () => { this.closed = true; onClosed(this); });
    this.layout();
  }

  isDestroyed() { return this.closed || this.win.isDestroyed(); }

  /** Adds a document view, hidden until activated. */
  add(id, view) {
    this.views.set(id, view);
    this.order.push(id);
    view.setVisible(false);
    this.win.contentView.addChildView(view);
    this.layout();
  }

  /** Takes a view out (closed, or moved to another host); shows the last used of the others. */
  remove(id) {
    const view = this.views.get(id);
    if (!view) return null;
    this.views.delete(id);
    this.order = this.order.filter((x) => x !== id);
    this.used = this.used.filter((x) => x !== id);
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(view);
    if (this.active === id) {
      this.active = null;
      const next = this.used[this.used.length - 1] ?? this.order[0];
      if (next !== undefined) this.activate(next);
    }
    return view;
  }

  activate(id) {
    if (!this.views.has(id)) return;
    this.active = id;
    this.used = [...this.used.filter((x) => x !== id), id];
    for (const [vid, v] of this.views) v.setVisible(vid === id);
    this.layout();
    if (this.win.isFocused()) this.focusActive();
    this.onActivate(this);
  }

  /** The document shown before the current one (⌃Tab). */
  previous() { return this.used.length > 1 ? this.used[this.used.length - 2] : null; }

  move(id, toIndex) {
    if (!this.views.has(id)) return;
    const rest = this.order.filter((x) => x !== id);
    rest.splice(Math.max(0, Math.min(rest.length, toIndex)), 0, id);
    this.order = rest;
  }

  focusActive() {
    const v = this.views.get(this.active);
    if (v && !v.webContents.isDestroyed()) v.webContents.focus();
  }

  layout() {
    if (this.win.isDestroyed()) return;
    const { width, height } = this.win.getContentBounds();
    this.shell.setBounds({ x: 0, y: 0, width, height });
    const bounds = { x: 0, y: TOP, width: Math.max(0, width - RAIL), height: Math.max(0, height - TOP) };
    for (const v of this.views.values()) v.setBounds(bounds);
  }

  /** What the shell shows: sent now, or when the shell has loaded. */
  send(state) {
    if (this.isDestroyed()) return;
    if (!this.shellReady) { this.pending = state; return; }
    this.pending = null;
    this.shell.webContents.send('shell:state', state);
  }
}
