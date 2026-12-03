// ============================================================
// history-window.js — "지난 메시지 보기" 창을 열고, 그 창과 신호를 주고받는 부분
// ============================================================

const { BrowserWindow, ipcMain, dialog, screen } = require('electron');
const path = require('path');

const WIDTH = 360;
const HEIGHT = 560;

// store      : history-store.js 의 저장소
// onViewed   : 사용자가 창을 보고 있을 때 불러요 ("전부 읽음" 처리)
// onCleared  : 기록을 지운 뒤에 불러요
function createHistoryWindow({ store, onViewed, onCleared }) {
  let win = null;
  let asking = false; // "지울까요?" 를 묻는 중인지

  const alive = () => !!win && !win.isDestroyed();
  // 이 창에서 온 신호인지 확인해요.
  const fromThisWindow = (event) => alive() && event.sender === win.webContents;
  // 창이 화면에 떠 있는지 (최소화한 상태는 "안 보는 중"이에요)
  const isViewing = () => alive() && win.isVisible() && !win.isMinimized();

  function open() {
    if (alive()) { // 이미 열려 있으면 앞으로 가져와요
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      onViewed();
      return;
    }
    const area = screen.getPrimaryDisplay().workArea;
    const height = Math.min(HEIGHT, area.height);
    win = new BrowserWindow({
      width: WIDTH,
      height,
      minWidth: 300,
      minHeight: 320,
      title: '하이밤비 - 지난 메시지',
      show: false,
      fullscreenable: false,
      autoHideMenuBar: true,
      backgroundColor: '#fff7fa',
      webPreferences: {
        preload: path.join(__dirname, 'history-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.removeMenu(); // 위쪽의 File/Edit 메뉴는 필요 없어요
    // 이 창은 다른 곳으로 이동하거나 새 창을 열 수 없어요.
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.once('ready-to-show', () => {
      if (!alive()) return;
      win.show();
      onViewed();
    });
    win.on('focus', () => onViewed()); // 최소화했다가 다시 볼 때도 읽음 처리
    win.on('closed', () => { win = null; });
    win.loadFile(path.join(__dirname, 'renderer', 'history.html'));
  }

  // 새 메시지가 생기면 열려 있는 창에 알려줘요.
  function push(message) {
    if (alive()) win.webContents.send('history-new', message);
  }

  // 화면이 "기록 주세요" 할 때 (cursor 가 없으면 최신 100개)
  ipcMain.handle('history-page', (event, cursor) => {
    if (!fromThisWindow(event)) return { items: [], cursor: null };
    const valid = cursor && typeof cursor.month === 'string' && Number.isInteger(cursor.index) && cursor.index >= 0;
    return store.page(valid ? { month: cursor.month, index: cursor.index } : null);
  });

  // 화면이 "이 날짜 기록 주세요" 할 때. 날짜 모양("2026-12-04")이 아니면 무시해요(null).
  ipcMain.handle('history-date', (event, date) => {
    if (!fromThisWindow(event) || typeof date !== 'string') return null;
    return store.pageForDate(date); // 모양과 실제로 있는 날짜인지는 저장소가 확인해요
  });

  // "기록 지우기" 버튼: 한 번 물어보고 지워요.
  ipcMain.handle('history-clear', async (event) => {
    if (!fromThisWindow(event) || asking) return { cleared: false };
    asking = true;
    try {
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        title: '기록 지우기',
        message: '모든 기록을 지울까요? 되돌릴 수 없어요',
        buttons: ['지우기', '취소'],
        defaultId: 1, // Enter 를 눌러도 "취소"
        cancelId: 1,  // Esc 도 "취소"
        noLink: true,
      });
      if (response !== 0) return { cleared: false };
      const ok = store.clear();
      onCleared();
      return { cleared: true, ok };
    } finally {
      asking = false;
    }
  });

  return { open, push, isViewing };
}

module.exports = { createHistoryWindow };
