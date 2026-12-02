// ============================================================
// preload.js — 화면(HTML)과 본체(main.js) 사이의 "안전한 다리"
// 화면에서는 아래 window.buddy 로만 본체와 이야기할 수 있어요.
// ============================================================

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('buddy', {
  // 본체 → 화면: 입력창 열기 / 받은 메시지 보여주기 / 초기화
  onShowInput: (callback) => ipcRenderer.on('show-input', (_e, data) => callback(data)),
  onShowMessage: (callback) => ipcRenderer.on('show-message', (_e, data) => callback(data)),
  onShowName: (callback) => ipcRenderer.on('show-name', (_e, data) => callback(data)),
  // 이름 저장하기. 결과({ ok, name, text })를 돌려받아요.
  saveName: (name) => ipcRenderer.invoke('save-name', name),
  onReset: (callback) => ipcRenderer.on('reset', () => callback()),

  // 화면 → 본체: 메시지 보내기 / 입력 취소(Esc) / 말풍선 클릭
  // 결과({ ok, text })를 돌려받아요. ok 가 false 면 text 가 "못 보낸 이유"예요.
  sendMessage: (text) => ipcRenderer.invoke('send-message', text),
  cancelInput: () => ipcRenderer.send('cancel-input'),
  dismissBubble: () => ipcRenderer.send('dismiss-bubble'),

  // 화면 → 본체: 마우스가 캐릭터/말풍선/입력창 위에 있는지 (클릭 통과 전환용)
  setInteractive: (interactive) => ipcRenderer.send('set-interactive', !!interactive),

  // 화면 → 본체: 캐릭터를 끌어서 옮길 때 마우스 위치 (화면 전체 기준 좌표)
  dragStart: (x, y) => ipcRenderer.send('drag-start', { x, y }),
  dragMove: (x, y) => ipcRenderer.send('drag-move', { x, y }),
  dragEnd: () => ipcRenderer.send('drag-end'),
});
