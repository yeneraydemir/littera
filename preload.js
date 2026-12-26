'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getData: () => ipcRenderer.invoke('store:get'),
  setData: (d) => ipcRenderer.invoke('store:set', d),
  patchData: (ops) => ipcRenderer.invoke('store:patch', ops),
  replaceData: (d) => ipcRenderer.invoke('store:replace', d),
  yedek2Durum: () => ipcRenderer.invoke('yedek2:durum'),
  yedek2Simdi: () => ipcRenderer.invoke('yedek2:simdi'),
  yedek2Sec: () => ipcRenderer.invoke('yedek2:sec'),
  yedek2Ac: () => ipcRenderer.invoke('yedek2:ac'),
  girisUygula: () => ipcRenderer.invoke('giris:uygula'),
  flush: () => ipcRenderer.invoke('store:flush'),
  dataPath: () => ipcRenderer.invoke('store:path'),

  checkPrice: (id) => ipcRenderer.invoke('price:check', id),
  checkAllPrices: () => ipcRenderer.invoke('price:checkAll'),
  probeUrl: (url) => ipcRenderer.invoke('price:probe', url),
  solveCheck: (url) => ipcRenderer.invoke('price:solve', url),
  debugPrice: (id) => ipcRenderer.invoke('price:debug', id),

  fetchRates: () => ipcRenderer.invoke('rates:fetch'),

  localBackups: () => ipcRenderer.invoke('backup:local'),
  restoreLocal: (ad) => ipcRenderer.invoke('backup:restoreLocal', ad),
  openDataFolder: () => ipcRenderer.invoke('sys:openData'),
  openBackupFolder: () => ipcRenderer.invoke('sys:openBackups'),
  sysInfo: () => ipcRenderer.invoke('sys:info'),
  relaunch: () => ipcRenderer.invoke('sys:relaunch'),

  openExternal: (url) => ipcRenderer.invoke('sys:open', url),
  notify: (title, body) => ipcRenderer.invoke('sys:notify', { title, body }),
  confirm: (opts) => ipcRenderer.invoke('confirm', opts),
  hizliKapat: () => ipcRenderer.invoke('hizli:kapat'),
  hizliAc: () => ipcRenderer.invoke('hizli:ac'),
  pdfKaydet: (ad) => ipcRenderer.invoke('sys:pdf', ad),

  exportBackup: (content, suggested) => ipcRenderer.invoke('backup:export', { content, suggested }),
  yedekBul: () => ipcRenderer.invoke('backup:bul'),
  yedekOku: (id) => ipcRenderer.invoke('backup:oku', id),
  importBackup: () => ipcRenderer.invoke('backup:import'),

  guncelleDurum: () => ipcRenderer.invoke('guncelle:durum'),
  guncelleDenetle: () => ipcRenderer.invoke('guncelle:denetle'),
  guncelleKur: () => ipcRenderer.invoke('guncelle:kur'),
  onGuncelleme: (cb) => ipcRenderer.on('guncelleme', (_e, g) => cb(g)),

  onDataChanged: (cb) => ipcRenderer.on('data:changed', (_e, d) => cb(d)),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, action) => cb(action))
});
