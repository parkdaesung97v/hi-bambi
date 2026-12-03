// ============================================================
// history-preload.js — "지난 메시지" 창과 본체 사이의 "안전한 다리"
// 화면에서는 아래 window.buddyHistory 로만 본체와 이야기할 수 있어요.
// ============================================================

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('buddyHistory', {
  // 기록 받아오기. cursor 가 없으면 최신 100개. 결과: { items, cursor }
  loadPage: (cursor) => ipcRenderer.invoke('history-page', cursor || null),
  // 날짜("2026-12-04")를 골라 보기. 결과: { found, items, cursor } 또는 { found: false, nearest }
  loadDate: (date) => ipcRenderer.invoke('history-date', date),
  // 기록 지우기 (본체가 한 번 물어봐요). 결과: { cleared, ok }
  clearAll: () => ipcRenderer.invoke('history-clear'),
  // 창이 열려 있는 동안 새 메시지가 생기면 알려줘요.
  onNew: (callback) => ipcRenderer.on('history-new', (_e, message) => callback(message)),
});
