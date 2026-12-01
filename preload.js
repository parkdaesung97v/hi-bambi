// ============================================================
// preload.js — 화면(HTML)과 본체(main.js) 사이의 "안전한 다리"
// 화면에서는 아래 window.buddy 로만 본체와 이야기할 수 있어요.
// ============================================================

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('buddy', {
  // 본체 → 화면: 입력창 열기 / 받은 메시지 보여주기 / 초기화
  onShowInput: (callback) => ipcRenderer.on('show-input', (_e, data) => callback(data)),
  onShowMessage: (callback) => ipcRenderer.on('show-message', (_e, data) => callback(data)),
  onReset: (callback) => ipcRenderer.on('reset', () => callback()),

  // 화면 → 본체: 메시지 보내기 / 입력 취소(Esc) / 말풍선 클릭
  sendMessage: (text) => ipcRenderer.send('send-message', text),
  cancelInput: () => ipcRenderer.send('cancel-input'),
  dismissBubble: () => ipcRenderer.send('dismiss-bubble'),
});
