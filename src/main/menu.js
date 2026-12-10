// Application menu. Editor commands are forwarded to the focused document window.
import { Menu } from 'electron';
import path from 'node:path';
import { LANGUAGES } from '../shared/i18n.js';

export function buildMenu({ t, isMac, recent, recentProjects = [], settings, templates, windows = [], actions }) {
  const send = (cmd, arg) => () => actions.send(cmd, arg);
  const item = (label, accelerator, click, extra = {}) => ({ label, accelerator, click, ...extra });

  const recentMenu = [
    ...recent.map((p) => ({ label: path.basename(p), sublabel: p, toolTip: p, click: () => actions.openRecent(p) })),
    ...(recent.length ? [{ type: 'separator' }] : []),
    { label: t('menu.clearRecent'), enabled: recent.length > 0, click: actions.clearRecent },
  ];
  const recentProjectsMenu = [
    ...recentProjects.map((p) => ({ label: path.basename(p), sublabel: p, toolTip: p, click: () => actions.openProject(p) })),
    ...(recentProjects.length ? [{ type: 'separator' }] : []),
    { label: t('menu.clearRecent'), enabled: recentProjects.length > 0, click: actions.clearRecentProjects },
  ];

  const template = [
    ...(isMac ? [{
      role: 'appMenu',
      label: 'mdQuillPress',
      submenu: [
        item(t('menu.about'), undefined, actions.about),
        { type: 'separator' },
        item(t('menu.settings'), 'Cmd+,', send('settings')),
        { type: 'separator' },
        { role: 'services', label: t('menu.services') }, { type: 'separator' },
        { role: 'hide', label: t('menu.hide') }, { role: 'hideOthers', label: t('menu.hideOthers') },
        { role: 'unhide', label: t('menu.unhide') }, { type: 'separator' },
        { role: 'quit', label: t('menu.quit') },
      ],
    }] : []),
    {
      label: t('menu.file'),
      submenu: [
        item(t('menu.new'), 'CmdOrCtrl+N', actions.newDoc),
        item(t('menu.newFromTemplate'), 'Shift+CmdOrCtrl+N', actions.newFromTemplate),
        item(t('menu.open'), 'CmdOrCtrl+O', actions.open),
        { label: t('menu.openRecent'), submenu: recentMenu },
        { label: t('menu.samples'), submenu: [item(t('menu.sampleGuide'), undefined, actions.guide)] },
        { type: 'separator' },
        item(t('menu.save'), 'CmdOrCtrl+S', send('save')),
        item(t('menu.saveAs'), 'Shift+CmdOrCtrl+S', send('saveAs')),
        item(t('menu.saveAsTemplate'), undefined, actions.saveAsTemplate),
        { type: 'separator' },
        item(t('menu.exportPdf'), 'CmdOrCtrl+E', send('exportPdf')),
        item(t('menu.printPreview'), 'CmdOrCtrl+P', send('pdfPreview')),
        { type: 'separator' },
        item(t('menu.rename'), undefined, send('rename')),
        item(t('menu.move'), undefined, send('move')),
        item(t('menu.revealFile'), undefined, send('reveal')),
        { type: 'separator' },
        ...(isMac ? [] : [item(t('menu.settings'), 'Ctrl+,', send('settings')), { type: 'separator' }]),
        item(t('menu.closeDoc'), 'CmdOrCtrl+W', actions.closeDoc),
        item(t('menu.close'), 'Shift+CmdOrCtrl+W', actions.closeWindow),
        ...(isMac ? [] : [{ role: 'quit', label: t('menu.quit') }]),
      ],
    },
    {
      label: t('menu.project'),
      submenu: [
        item(t('menu.chooseProject'), 'CmdOrCtrl+J', actions.chooseProject),
        item(t('menu.toggleMode'), 'Shift+CmdOrCtrl+H', actions.toggleMode),
        item(t('menu.projectsHome'), undefined, actions.home),
        item(t('menu.closeProject'), undefined, actions.closeProject),
        { type: 'separator' },
        item(t('menu.newProject'), undefined, actions.newProject),
        item(t('menu.openProject'), 'Alt+Shift+CmdOrCtrl+O', () => actions.openProject()),
        { label: t('menu.recentProjects'), submenu: recentProjectsMenu },
        item(t('menu.cloneProject'), undefined, actions.cloneProject),
        { type: 'separator' },
        item(t('menu.sampleProject'), undefined, actions.exampleProject),
      ],
    },
    {
      label: t('menu.edit'),
      submenu: [
        { role: 'undo', label: t('menu.undo') }, { role: 'redo', label: t('menu.redo') }, { type: 'separator' },
        { role: 'cut', label: t('menu.cut') }, { role: 'copy', label: t('menu.copy') }, { role: 'paste', label: t('menu.paste') },
        { role: 'selectAll', label: t('menu.selectAll') },
        { type: 'separator' },
        item(t('menu.find'), 'CmdOrCtrl+F', send('find')),
        item(t('menu.replace'), isMac ? 'Alt+Cmd+F' : 'Ctrl+H', send('replace')),
      ],
    },
    {
      label: t('menu.format'),
      submenu: [
        item(t('menu.bold'), 'CmdOrCtrl+B', send('bold')),
        item(t('menu.italic'), 'CmdOrCtrl+I', send('italic')),
        item(t('menu.strike'), 'Shift+CmdOrCtrl+X', send('strike')),
        item(t('menu.code'), 'CmdOrCtrl+`', send('code')),
        item(t('menu.link'), 'CmdOrCtrl+K', send('link')),
        item(t('menu.image'), 'Shift+CmdOrCtrl+I', send('image')),
        { type: 'separator' },
        {
          label: t('menu.heading'),
          submenu: [
            item(t('menu.paragraph'), 'CmdOrCtrl+0', send('heading', 0)),
            ...[1, 2, 3, 4, 5, 6].map((n) => item(t('menu.headingN', { n }), `CmdOrCtrl+${n}`, send('heading', n))),
          ],
        },
        item(t('menu.bullet'), 'Shift+CmdOrCtrl+8', send('bullet')),
        item(t('menu.numbered'), 'Shift+CmdOrCtrl+7', send('numbered')),
        item(t('menu.task'), 'Shift+CmdOrCtrl+9', send('task')),
        item(t('menu.quote'), 'Shift+CmdOrCtrl+.', send('quote')),
        item(t('menu.codeBlock'), 'Alt+CmdOrCtrl+C', send('codeBlock')),
        { type: 'separator' },
        item(t('menu.table'), 'Alt+CmdOrCtrl+T', send('table')),
        item(t('menu.formatTable'), 'Shift+Alt+CmdOrCtrl+T', send('formatTable')),
        item(t('menu.hr'), undefined, send('hr')),
        item(t('menu.pageBreak'), 'CmdOrCtrl+Enter', send('pageBreak')),
        item(t('menu.frontMatter'), 'Alt+CmdOrCtrl+P', send('frontMatter')),
      ],
    },
    {
      label: t('menu.view'),
      submenu: [
        item(t('menu.source'), 'CmdOrCtrl+Alt+1', send('view', 'source'), { type: 'radio', checked: settings.viewMode === 'source' }),
        item(t('menu.split'), 'CmdOrCtrl+Alt+2', send('view', 'split'), { type: 'radio', checked: settings.viewMode === 'split' }),
        item(t('menu.preview'), 'CmdOrCtrl+Alt+3', send('view', 'preview'), { type: 'radio', checked: settings.viewMode === 'preview' }),
        { type: 'separator' },
        item(t('menu.outline'), 'Shift+CmdOrCtrl+O', () => actions.setSetting({ outline: !settings.outline }), { type: 'checkbox', checked: settings.outline }),
        item(t('menu.syncScroll'), undefined, () => actions.setSetting({ syncScroll: !settings.syncScroll }), { type: 'checkbox', checked: settings.syncScroll }),
        item(t('menu.wrap'), 'Alt+Z', () => actions.setSetting({ wrap: !settings.wrap }), { type: 'checkbox', checked: settings.wrap }),
        { type: 'separator' },
        {
          label: t('menu.language'),
          submenu: [['auto', t('set.auto')], ...LANGUAGES].map(([code, name]) => ({
            label: name, type: 'radio', checked: (settings.language || 'auto') === code,
            click: () => actions.setSetting({ language: code }),
          })),
        },
        { type: 'separator' },
        // zoom of the pane in use (editor text or preview), not of the whole page: the page's layout
        // must keep matching the window's (the column of open documents); ⌘0 is Paragraph
        item(t('menu.resetZoom'), undefined, send('zoom', 0)),
        item(t('menu.zoomIn'), 'CmdOrCtrl+Plus', send('zoom', 1)),
        item(t('menu.zoomOut'), 'CmdOrCtrl+-', send('zoom', -1)),
        item(t('menu.zoomIn'), 'CmdOrCtrl+=', send('zoom', 1), { visible: false, acceleratorWorksWhenHidden: true }),
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('menu.fullscreen') },
        { role: 'toggleDevTools', label: t('menu.devtools') },
      ],
    },
    {
      label: t('menu.templates'),
      submenu: [
        item(t('menu.choosePrintTemplate'), undefined, send('choosePrintTemplate')),
        item(t('menu.newFromTemplate'), undefined, actions.newFromTemplate),
        item(t('menu.saveAsTemplate'), undefined, actions.saveAsTemplate),
        { type: 'separator' },
        item(t('menu.manageTemplates'), undefined, actions.manageTemplates),
        item(t('menu.openTemplatesFolder'), undefined, actions.openTemplatesFolder),
      ],
    },
    {
      label: t('menu.window'), role: 'windowMenu',
      submenu: [
        { role: 'minimize', label: t('menu.minimize') }, { role: 'zoom', label: t('menu.zoom') },
        { type: 'separator' },
        item(t('menu.previousDoc'), 'Ctrl+Tab', actions.previousDoc),
        // ⌘1–6 are the headings and ⌥⌘1–3 the views: the documents take ⌃1–9 (Alt+1–9 elsewhere)
        ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => item(t('menu.showDoc', { n }), `${isMac ? 'Ctrl' : 'Alt'}+${n}`, () => actions.showDoc(n))),
        item(t('menu.toggleRail'), 'Shift+CmdOrCtrl+D', actions.toggleRail, { type: 'checkbox', checked: !!settings.railCollapsed }),
        { type: 'separator' },
        item(t('menu.newWindow'), 'Alt+CmdOrCtrl+N', actions.newWindow),
        item(t('menu.docInNewWindow'), undefined, actions.docInNewWindow),
        // F7: the projects open in each window
        ...windows.flatMap(({ host, workspaces }, i) => [
          { type: 'separator' },
          ...(windows.length > 1 ? [{ label: t('menu.windowN', { n: i + 1 }), enabled: false }] : []),
          ...workspaces.map((w) => ({ label: w.name, type: 'checkbox', checked: w.current, click: () => actions.showWorkspace(host, w.key) })),
        ]),
        ...(isMac ? [{ type: 'separator' }, { role: 'front', label: t('menu.front') }] : []),
      ],
    },
    {
      role: 'help',
      label: t('menu.help'),
      submenu: [
        item(t('menu.userGuide'), 'F1', () => actions.help()),
        item(t('menu.markdownGuide'), undefined, actions.guide),
        item(t('menu.licenses'), undefined, actions.licenses),
        item(t('menu.website'), undefined, actions.website),
        { type: 'separator' },
        item(t('menu.version'), undefined, actions.about),
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}
