'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const inv = (c, ...a) => ipcRenderer.invoke(c, ...a);
contextBridge.exposeInMainWorld('dugout', {
  list: () => inv('lib:list'),
  play: id => inv('game:play', id),
  favorite: id => inv('game:favorite', id),
  check: id => inv('game:check', id),
  update: id => inv('game:update', id),
  openFolder: id => inv('game:folder', id),
  resetSaves: id => inv('game:reset-saves', id),
  addGame: () => inv('game:add'),
  removeGame: id => inv('game:remove', id),
  setSettings: p => inv('settings:set', p),
  openData: () => inv('app:open-data'),
  win: a => inv('win:action', a),
  onGameState: f => ipcRenderer.on('game:state', (_e, p) => f(p)),
  onMaximize: f => ipcRenderer.on('win:max', (_e, v) => f(v))
});
