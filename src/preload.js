const { contextBridge, ipcRenderer, webUtils } = require('electron');
const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch) => (cb) => { const f = (_e, d) => cb(d); ipcRenderer.on(ch, f); return () => ipcRenderer.off(ch, f); };
contextBridge.exposeInMainWorld('api', {
  info: inv('app:info'), save: inv('settings:save'), setTheme: inv('theme:set'), onTheme: on('theme:changed'),
  ready: inv('main:ready'), onCli: on('cli'), task: inv('quick:task'), close: inv('win:close'), height: inv('win:height'),
  regState: inv('reg:state'), regMenu: inv('reg:menu'), regMain: inv('reg:main'), regDefault: inv('reg:default'), regOpen: inv('reg:openSettings'),
  places: inv('fs:places'), ls: inv('fs:list'), stat: inv('fs:stat'), measure: inv('fs:measure'), trash: inv('fs:trash'), rename: inv('fs:rename'),
  suggest: inv('path:suggest'), pathInfo: inv('path:info'), join: inv('path:join'),
  pick: inv('dlg:files'), show: inv('sh:show'), openPath: inv('sh:open'), link: inv('sh:link'), copy: inv('clip'),
  open: inv('arc:open'), password: inv('arc:password'), recents: inv('arc:recents'), clearRecents: inv('arc:clearRecents'), plan: inv('arc:plan'), preview: inv('arc:preview'),
  packList: inv('pack:list'), packExe: inv('pack:exe'), packIcon: inv('pack:icon'),
  job: inv('job:run'), cancel: inv('job:cancel'), onProgress: on('job:progress'),
  updCheck: inv('update:check'), updDownload: inv('update:download'), updCancel: inv('update:cancel'), updInstall: inv('update:install'), updPage: inv('update:openPage'), onUpd: on('update:progress'),
  pathOf: (f) => webUtils.getPathForFile(f),
});
