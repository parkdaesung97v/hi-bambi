// ============================================================
// main.js — 프로그램의 "본체" (Electron 메인 프로세스)
// 트레이 아이콘, 캐릭터 창, 단축키, 메시지 처리를 모두 여기서 관리해요.
// ============================================================

const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { createNetwork } = require('./network'); // 서버와 주고받는 부분
const { createConfigStore, cleanName } = require('./config-store'); // 설정 파일 읽고 저장하기
const { createHistoryStore } = require('./history-store');   // 지난 메시지 기록 저장하고 읽기
const { createHistoryWindow } = require('./history-window'); // "지난 메시지 보기" 창

// ---------- 1. 설정 파일(config.json) 읽기 ----------
// 설정은 내 계정의 데이터 폴더(윈도우: %APPDATA%\DesktopBuddy)에 있어요. npm start 로 켜도 같아요.
// (시험할 때만 DESKTOP_BUDDY_CONFIG 환경변수로 다른 설정 파일을 쓸 수 있어요.)
const CONFIG_PATH = process.env.DESKTOP_BUDDY_CONFIG || path.join(app.getPath('userData'), 'config.json');
// 처음 켤 때 서버 주소 등을 가져올 "기본값 파일"
//  - 설치된 프로그램: 설치 파일을 만들 때 같이 넣은 default-config.json
//  - npm start: 이 프로젝트 폴더의 config.json
const SEED_PATH = app.isPackaged
  ? path.join(process.resourcesPath, 'default-config.json')
  : path.join(__dirname, 'config.json');
const configStore = createConfigStore({ configPath: CONFIG_PATH, seedPath: SEED_PATH });
const config = configStore.load();
// 지난 메시지 기록은 설정 파일과 같은 폴더(보통 app.getPath('userData'))에 둬요.
const DATA_DIR = path.dirname(CONFIG_PATH);
const historyStore = createHistoryStore({
  dir: path.join(DATA_DIR, 'history'),
  readStatePath: path.join(DATA_DIR, 'read-state.json'),
});

// ---------- 2. 상태 변수들 ----------
const WIN_WIDTH = 440;            // 캐릭터 창 크기 (말풍선 + 캐릭터가 들어갈 만큼)
const WIN_HEIGHT = 230;
const CLOSE_AFTER_SEND_MS = 3000; // 메시지를 보낸 뒤 캐릭터가 사라지기까지의 시간 (3초)

let tray = null;
let win = null;
let isQuitting = false;
let dnd = false;                  // 방해 금지 상태 (true면 캐릭터를 안 띄움)
const queue = [];                 // 아직 못 보여준 받은 메시지들 [{ sender, content }]
let state = 'idle';               // 'idle'(숨김) | 'input'(입력창) | 'sent'(보낸 직후) | 'message'(받은 메시지) | 'name'(이름 묻는 중)
let hideTimer = null;
let network = null;               // 서버와의 연결 (network.js)
let netStatus = 'off';            // 'off'(혼자 모드) | 'connecting'(연결 중) | 'connected'(연결됨) | 'rejected'(비밀번호 틀림)
let lastReadAt = historyStore.getLastReadAt();            // 마지막으로 읽은 시간
let unreadCount = historyStore.countUnread(lastReadAt);   // 안 읽은 메시지 수
let lastMessageTime = lastReadAt; // 가장 최근에 기록한 메시지의 시간
let shownMessage = null;          // 지금 말풍선에 보이는 받은 메시지
let historyWindow = null;         // "지난 메시지 보기" 창

// ---------- 3. 캐릭터 이미지 경로 ----------
const CHARACTER_DIR = path.join(__dirname, 'assets', 'character');

// 이미지 주소를 돌려줘요. talk.png가 없으면 idle.png를 대신 써요.
// 뒤에 ?t=시간 을 붙이는 건, 파일을 바꿔 끼웠을 때 바로 새 그림이 보이게 하려는 거예요.
function getImageUrls() {
  const idlePath = path.join(CHARACTER_DIR, 'idle.png');
  const talkPath = path.join(CHARACTER_DIR, 'talk.png');
  const stamp = Date.now();
  const idleUrl = pathToFileURL(idlePath).href + '?t=' + stamp;
  const talkUrl = fs.existsSync(talkPath) ? pathToFileURL(talkPath).href + '?t=' + stamp : idleUrl;
  return { idle: idleUrl, talk: talkUrl };
}

// ---------- 4. 캐릭터 창 만들기 ----------
let rendererReady = null; // 화면 파일이 다 불러와졌는지 기다리는 약속(Promise)

function createCharacterWindow() {
  // 화면 오른쪽 아래 (작업 표시줄 위) 에 처음 위치시켜요.
  const area = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    width: WIN_WIDTH,
    height: WIN_HEIGHT,
    x: area.x + area.width - WIN_WIDTH - 20,
    y: area.y + area.height - WIN_HEIGHT - 10,
    frame: false,          // 테두리 없음
    transparent: true,     // 배경 투명
    alwaysOnTop: true,     // 항상 다른 창 위에
    skipTaskbar: true,     // 작업 표시줄에 안 보이게
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    show: false,           // 처음엔 숨겨둠
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      autoplayPolicy: 'no-user-gesture-required', // 클릭 없이도 알림음이 나게 해요
      backgroundThrottling: false,                // 창이 숨겨져 있어도 화면 코드가 멈추지 않게 해요
    },
  });
  setClickThrough(true); // 처음엔 투명한 부분 전체를 클릭이 통과하게 해둬요 (아래 설명 참고)
  win.setAlwaysOnTop(true, 'screen-saver'); // 전체화면 프로그램 위에도 뜨게

  // 창을 "닫기"로 닫아버리면 프로그램이 꼬이니까, 닫는 대신 숨겨요.
  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hideCharacter();
    }
  });

  rendererReady = win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

// 클릭 통과 켜기/끄기.
//  - on=true  : 창 전체가 "유령"처럼 돼서 클릭이 뒤에 있는 프로그램으로 지나가요.
//               (forward:true 라서 마우스가 움직이는 건 화면 코드가 계속 알 수 있어요)
//  - on=false : 평소처럼 클릭을 받아요. 마우스가 캐릭터/말풍선/입력창 위에 있을 때만 이렇게 해요.
function setClickThrough(on) {
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(on, { forward: true });
}

// 화면(renderer)에 신호를 보내요.
async function sendToRenderer(channel, payload) {
  await rendererReady;
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// ---------- 5. 캐릭터 보이기 / 숨기기 ----------
function clearHideTimer() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function hideCharacter() {
  clearHideTimer();
  state = 'idle';
  shownMessage = null;
  sendToRenderer('reset');
  setClickThrough(true);
  if (win && !win.isDestroyed()) win.hide();
  updateTrayTooltip();
  // 숨긴 뒤 잠깐 있다가, 쌓인 메시지가 있으면 다음 걸 보여줘요.
  setTimeout(processQueue, 500);
}

// 글자를 쳐야 하는 창을 보여줄 때: 창에 포커스를 줘요.
function showForTyping() {
  setClickThrough(true);
  win.show();
  win.focus();
  win.webContents.focus();
}

// 내가 말하기: 캐릭터를 부르고 입력창을 열어요. (단축키 / 트레이 메뉴)
async function summonCharacter() {
  if (!config.myName) return askName(); // 이름을 아직 모르면 이름부터 물어봐요
  clearHideTimer();
  state = 'input';
  await sendToRenderer('show-input', { images: getImageUrls(), myName: config.myName });
  showForTyping();
}

// 이름 묻기: 처음 켰을 때, 그리고 트레이의 "내 이름 바꾸기"
async function askName() {
  clearHideTimer();
  state = 'name';
  await sendToRenderer('show-name', { images: getImageUrls(), currentName: config.myName });
  showForTyping();
}

// 받은 메시지 하나를 말풍선으로 보여줘요.
async function showMessage(message) {
  const { sender, content } = message;
  clearHideTimer();
  state = 'message';
  shownMessage = message;
  // sound: 알림음을 낼지 여부. (이 함수는 방해 금지가 아닐 때만 불리니까 방해 금지 중엔 소리가 안 나요)
  await sendToRenderer('show-message', { sender, content, images: getImageUrls(), sound: config.sound });
  setClickThrough(true);
  win.showInactive(); // 지금 하던 작업을 방해하지 않게 포커스는 안 가져가요.
  hideTimer = setTimeout(hideCharacter, config.bubbleSeconds * 1000);
}

// 쌓인 메시지를 하나 꺼내서 보여줘요. (방해 금지 중이거나 이미 뭔가 떠 있으면 기다려요)
function processQueue() {
  if (dnd || state !== 'idle' || queue.length === 0) return;
  showMessage(queue.shift());
  updateTrayTooltip();
}

// ---------- 지난 메시지 기록과 "안 읽음" ----------
// 메시지 하나를 기록하고, 열려 있는 "지난 메시지" 창에도 알려줘요.
function recordMessage(sender, content, mine) {
  // 같은 순간(1000분의 1초)에 온 메시지도 구별되게, 시간이 항상 조금씩 커지게 해요.
  lastMessageTime = Math.max(Date.now(), lastMessageTime + 1);
  const message = { time: lastMessageTime, sender, content, mine };
  const saved = historyStore.add(message);
  if (saved && !mine) unreadCount++;
  if (historyWindow) {
    historyWindow.push(message);
    if (historyWindow.isViewing()) markAllRead(); // 창을 보고 있으면 바로 읽은 거예요
  }
  updateTrayIcon();
  updateTrayTooltip();
  return message;
}

// time 까지의 메시지를 읽은 것으로 해요.
function markReadUntil(time) {
  if (time <= lastReadAt) return;
  lastReadAt = time;
  historyStore.setLastReadAt(lastReadAt);
  unreadCount = historyStore.countUnread(lastReadAt);
  updateTrayIcon();
  updateTrayTooltip();
}

function markAllRead() {
  markReadUntil(Math.max(Date.now(), lastMessageTime));
}

// "기록 지우기"를 한 뒤
function afterHistoryCleared() {
  markAllRead();
  unreadCount = historyStore.countUnread(lastReadAt);
  updateTrayIcon();
  updateTrayTooltip();
}

// ---------- 6. ★ 메시지 받기 — 다음 단계에서 서버가 이 함수만 부르면 돼요 ★ ----------
function receiveMessage(senderName, content) {
  console.log(`[받음] ${senderName}: ${content}`);
  // 받은 순간 바로 기록해요. (방해 금지 중에 쌓아두는 메시지도 기록에는 남아요)
  queue.push(recordMessage(senderName, content, false));
  updateTrayTooltip();
  processQueue(); // 방해 금지 중이면 아무것도 안 하고 queue에 쌓여 있어요.
}

// ---------- 7. 화면(renderer)에서 오는 신호 처리 ----------
// 연결이 안 되어서 못 보냈을 때 말풍선에 보여줄 글
const NOT_SENT_TEXT = {
  connecting: '아직 연결 중이라 못 보냈어',
  rejected: '방 비밀번호가 안 맞아서 못 보냈어',
  off: '서버 주소가 없어서 못 보냈어',
};

// 화면이 "이 글 보내줘" 하면 서버로 보내고, 결과({ ok, text })를 화면에 알려줘요.
ipcMain.handle('send-message', (_event, text) => {
  const clean = String(text || '').trim().slice(0, 200); // 서버도 200자까지만 받아요
  if (!clean) return { ok: false, text: '' };

  const result = network ? network.send(clean) : { ok: false, reason: 'off' };
  if (!result.ok) {
    // 못 보냈으면 숨기지 않아요. 화면이 이유를 말풍선으로 보여주고, 입력한 글도 그대로 남겨둬요.
    console.log(`[보냄 실패] ${result.reason}`);
    return { ok: false, text: NOT_SENT_TEXT[result.reason] || NOT_SENT_TEXT.connecting };
  }

  console.log(`[보냄] ${config.myName}: ${clean}`);
  recordMessage(config.myName, clean, true); // 보내는 데 성공한 것만 기록해요
  clearHideTimer();
  state = 'sent';
  hideTimer = setTimeout(hideCharacter, CLOSE_AFTER_SEND_MS); // 3초 뒤 사라짐
  return { ok: true };
});

// 마우스가 캐릭터/말풍선/입력창 위에 있으면 클릭을 받고, 투명한 곳에 있으면 클릭을 통과시켜요.
ipcMain.on('set-interactive', (_event, interactive) => setClickThrough(!interactive));

// 캐릭터 끌어서 옮기기: 화면에서 마우스 좌표를 보내주면 창을 그만큼 옮겨요.
// (기본 창 끌기 기능은 마우스 움직임을 숨겨서 클릭 통과와 같이 쓸 수 없어서 직접 만들었어요)
let dragStart = null;
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
ipcMain.on('drag-start', (_event, p) => {
  if (!win || !p || !isNum(p.x) || !isNum(p.y)) return;
  const [wx, wy] = win.getPosition();
  dragStart = { mx: p.x, my: p.y, wx, wy };
});
ipcMain.on('drag-move', (_event, p) => {
  if (!dragStart || !win || !p || !isNum(p.x) || !isNum(p.y)) return;
  win.setBounds({
    x: Math.round(dragStart.wx + p.x - dragStart.mx),
    y: Math.round(dragStart.wy + p.y - dragStart.my),
    width: WIN_WIDTH,   // 크기를 같이 적어줘야 화면 배율이 다른 모니터에서 크기가 안 변해요
    height: WIN_HEIGHT,
  });
});
ipcMain.on('drag-end', () => { dragStart = null; });

// 이름 입력창에서 Enter: 저장하고, 그 이름으로 서버에 (다시) 연결해요.
ipcMain.handle('save-name', (_event, raw) => {
  const name = cleanName(raw);
  if (!name) return { ok: false, text: '이름을 한 글자 이상 써줘' };

  const changed = name !== config.myName;
  config.myName = name;
  const saved = configStore.save({ myName: name });
  // 서버에는 접속할 때만 이름을 알려주니까, 이름이 바뀌면 다시 연결해야 해요.
  if (changed) connectNetwork();

  clearHideTimer();
  state = 'sent';
  hideTimer = setTimeout(hideCharacter, CLOSE_AFTER_SEND_MS);
  return {
    ok: true,
    name,
    text: saved ? `반가워, ${name}!` : '이름을 파일에 저장하지 못했어. 다시 켜면 또 물어볼게',
  };
});

ipcMain.on('cancel-input', () => hideCharacter());   // Esc
ipcMain.on('dismiss-bubble', () => {                 // 말풍선 클릭
  // 받은 메시지를 직접 클릭해서 닫았으면 그 메시지까지 읽은 거예요. (저절로 사라지면 안 읽음 그대로)
  if (state === 'message' && shownMessage) markReadUntil(shownMessage.time);
  hideCharacter();
});

// ---------- 8. 트레이 (작업 표시줄 오른쪽 아래 아이콘) ----------
// 파일 없이 코드로 분홍 동그라미 16x16 아이콘을 그려요.
// hasUnread 가 true 면 오른쪽 위에 빨간 점(흰 테두리)을 붙여요.
function createTrayIcon(hasUnread = false) {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - c, y - c);
      const i = (y * size + x) * 4;
      if (dist <= 7.2) {
        const edge = dist > 6 ? 0.8 : 1; // 가장자리는 살짝 진하게
        buf[i] = Math.round(0xc4 * edge); // B (순서가 B,G,R,A 예요)
        buf[i + 1] = Math.round(0x9e * edge); // G
        buf[i + 2] = Math.round(0xff * edge); // R
        buf[i + 3] = 255; // 불투명
      }
      if (hasUnread) {
        const dot = Math.hypot(x - 11.5, y - 3.5); // 빨간 점의 가운데
        if (dot <= 4.6) {
          const red = dot <= 3.4;
          buf[i] = red ? 0x30 : 0xff;     // B
          buf[i + 1] = red ? 0x30 : 0xff; // G
          buf[i + 2] = red ? 0xe8 : 0xff; // R
          buf[i + 3] = 255;
        }
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

// 트레이 아이콘에 마우스를 올리면 보이는 글 (서버 연결 상태 포함)
const NET_STATUS_TEXT = {
  off: '서버 없음 (혼자 모드)',
  connecting: '연결 중...',
  connected: '연결됨',
  rejected: '방 비밀번호가 안 맞아요',
};

function buildTooltip() {
  let tip = `데스크톱 버디 - ${config.myName ? NET_STATUS_TEXT[netStatus] : '이름을 알려줘 (아직 연결 전)'}`;
  if (dnd) tip += ' / 방해 금지 중';
  if (queue.length > 0) tip += ` / 쌓인 메시지 ${queue.length}개`;
  if (unreadCount > 0) tip += ` / 안 읽은 메시지 ${unreadCount}개`;
  return tip;
}

function updateTrayTooltip() {
  if (!tray) return;
  tray.setToolTip(buildTooltip());
}

// 안 읽은 메시지가 있고 없고가 바뀔 때만 아이콘을 새로 그려요.
let trayHasDot = false;
function updateTrayIcon() {
  if (!tray || trayHasDot === unreadCount > 0) return;
  trayHasDot = unreadCount > 0;
  tray.setImage(createTrayIcon(trayHasDot));
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: '캐릭터 부르기', click: () => summonCharacter() },
    { label: '테스트 메시지 받기', click: () => receiveMessage('테스트', '안녕! 잘 되나 확인 중') },
    { label: dnd ? '방해 금지 끄기' : '방해 금지 켜기', click: () => toggleDnd() },
    { label: '지난 메시지 보기', click: () => historyWindow.open() },
    { type: 'separator' },
    { label: '내 이름 바꾸기', click: () => askName() },
    {
      label: app.isPackaged ? '컴퓨터 켤 때 자동 실행' : '컴퓨터 켤 때 자동 실행 (설치한 프로그램에서만)',
      type: 'checkbox',
      checked: config.autoStart,
      enabled: app.isPackaged,
      click: (item) => setAutoStart(item.checked),
    },
    { type: 'separator' },
    { label: '종료', click: () => app.quit() },
  ]);
}

function toggleDnd() {
  dnd = !dnd;
  console.log(`[방해 금지] ${dnd ? '켜짐' : '꺼짐'}`);
  tray.setContextMenu(buildTrayMenu()); // 메뉴 글자("켜기/끄기")를 새로 만들어요.
  updateTrayTooltip();
  if (!dnd) processQueue(); // 꺼지면 쌓인 메시지를 하나씩 보여줘요.
}

function createTray() {
  trayHasDot = unreadCount > 0;
  tray = new Tray(createTrayIcon(trayHasDot));
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', () => summonCharacter()); // 왼쪽 클릭으로도 캐릭터를 부를 수 있어요.
  updateTrayTooltip();
}

// ---------- 9. 컴퓨터 켤 때 자동 실행 ----------
// 설치된 프로그램일 때만 윈도우에 등록해요. (npm start 로 개발할 때는 아무것도 안 해요)
function setAutoStart(on) {
  config.autoStart = !!on;
  configStore.save({ autoStart: config.autoStart });
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: config.autoStart, enabled: config.autoStart });
  if (tray) tray.setContextMenu(buildTrayMenu()); // 체크 표시를 새로 그려요
  console.log(`[자동 실행] ${config.autoStart ? '켜짐' : '꺼짐'}`);
}

// 프로그램이 켜질 때: 설정과 윈도우의 등록 상태를 맞춰요.
// (이미 등록돼 있으면 다시 쓰지 않아요. 작업 관리자에서 "사용 안 함"으로 바꾼 것을 덮어쓰지 않으려고요)
function applyAutoStartAtLaunch() {
  if (!app.isPackaged) return;
  const registered = app.getLoginItemSettings().openAtLogin;
  if (config.autoStart !== registered) app.setLoginItemSettings({ openAtLogin: config.autoStart });
}

// ---------- 10. 서버 연결 ----------
// 서버에서 메시지가 오면 receiveMessage 를 불러요.
// (방해 금지, 줄 세우기, 소리, 폴짝 뛰기는 모두 receiveMessage 안에서 처리돼요)
function connectNetwork() {
  if (network) network.stop(); // 예전 연결(예전 이름)은 닫아요
  network = null;
  netStatus = 'off';
  if (!config.myName) {        // 이름이 없는 동안에는 서버에 연결하지 않아요
    updateTrayTooltip();
    return;
  }
  network = createNetwork({
    serverUrl: config.serverUrl,
    roomKey: config.roomKey,
    name: config.myName,
    configPath: CONFIG_PATH,
    onMessage: (from, text) => receiveMessage(from, text),
    onStatusChange: (status) => {
      netStatus = status;
      console.log(`[연결 상태] ${NET_STATUS_TEXT[status]}`);
      updateTrayTooltip();
    },
  });
  network.start();
  updateTrayTooltip();
}

// ---------- 11. 프로그램 시작 ----------
// 윈도우가 이 프로그램을 알아보는 이름표 (설치 파일의 appId 와 같게 해요)
app.setAppUserModelId('com.desktopbuddy.app');

// 두 번 실행 막기: 이미 실행 중이면 새로 켜진 쪽은 바로 끝내요.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => summonCharacter()); // 또 실행하면 캐릭터를 불러줘요.

  app.whenReady().then(() => {
    createCharacterWindow();
    historyWindow = createHistoryWindow({ store: historyStore, onViewed: markAllRead, onCleared: afterHistoryCleared });
    createTray();

    applyAutoStartAtLaunch();
    connectNetwork();                 // 이름이 있으면 서버에 연결해요
    if (!config.myName) askName();    // 이름이 없으면 먼저 물어봐요

    // 전역 단축키 (다른 프로그램을 쓰는 중에도 동작해요)
    const ok = globalShortcut.register(config.hotkey, () => summonCharacter());
    if (!ok) console.warn(`[단축키] ${config.hotkey} 등록 실패 (다른 프로그램이 이미 쓰는 중일 수 있어요)`);
    else console.log(`[단축키] ${config.hotkey} 등록됨`);
  });

  // 창이 없어져도 트레이에 계속 남아 있어야 하니까, 아무것도 안 해요.
  app.on('window-all-closed', () => {});
  app.on('before-quit', () => { isQuitting = true; });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    if (network) network.stop(); // 서버 연결을 닫아요.
    if (tray) tray.destroy(); // 종료할 때 트레이 아이콘이 "유령"처럼 남지 않게 지워요.
  });
}

// 다음 단계에서 서버 코드가 불러다 쓸 수 있게 내보내요.
module.exports = { receiveMessage, summonCharacter, toggleDnd, buildTooltip, buildTrayMenu, createTrayIcon };
