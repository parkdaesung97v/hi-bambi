// ============================================================
// network.js — 서버(우체국)와 연결해서 메시지를 주고받는 부분
//
// 하는 일
//  - 프로그램이 켜지면 서버에 연결하고, 방 비밀번호와 내 이름, "몇 번까지 갖고 있는지(lastId)"를 알려줘요.
//  - 서버는 그 뒤의 밀린 메시지를 먼저 보내주고, 다 보내면 알려줘요.
//  - 연결되어 있는 동안 5분마다 "나 여기 있어" 신호(ping)를 보내요.
//    (연결이 몰래 끊긴 것을 알아채기 위해서예요. Cloudflare 서버는 이 신호에 자동으로 답해요)
//  - 연결이 끊기면 알아서 다시 연결해요. 5초 → 10초 → 20초 → 40초 → 최대 1분 간격으로요.
//  - 서버에서 메시지가 오면 onMessage(메시지) 를 불러줘요. 메시지 = { id, time, sender, content }
//  - 내가 보낸 메시지는 서버의 "잘 저장됐어" 답장을 받아야 보낸 것으로 쳐요.
// ============================================================

const KEEPALIVE_MS = 5 * 60 * 1000;           // 5분마다 "나 여기 있어"
const PONG_WAIT_MS = 30 * 1000;               // ping 을 보내고 30초 안에 답이 없으면 연결이 죽었다고 봐요
const HANDSHAKE_WAIT_MS = 45 * 1000;          // 연결을 시작하고 45초 안에 입장하지 못하면 다시 시도해요
const RETRY_DELAYS_MS = [5000, 10000, 20000, 40000, 60000]; // 다시 연결하기 전에 기다리는 시간 (마지막 값을 계속 써요)
const ACK_WAIT_MS = 10 * 1000;                // 보낸 뒤 10초 안에 "잘 저장됐어"가 안 오면 연결이 이상한 거예요

const CLOSE_BAD_KEY = 4001;                   // 서버가 "비밀번호 틀림"이라고 끊을 때의 번호

// 연결 상태: 'off'(서버 주소가 없음) | 'connecting'(연결 중) | 'connected'(연결됨) | 'rejected'(비밀번호가 틀려서 거절됨)
// (keepaliveMs 부터 retryDelaysMs 까지 네 개는 시험할 때 시간을 줄이려고 만든 선택 항목이에요. 평소에는 위의 기본값을 써요.)
// 서버가 보낸 메시지의 모양을 확인하고 정리해요. 이상하면 null.
function readMessage(m) {
  if (!m || !Number.isSafeInteger(m.id) || m.id <= 0 || !Number.isFinite(m.time) || Number.isNaN(new Date(m.time).getTime())) return null;
  if (typeof m.sender !== 'string' || typeof m.content !== 'string') return null;
  const cut = (s, n) => Array.from(s).slice(0, n).join(''); // 혹시 모르니 여기서도 길이를 잘라요
  return { id: m.id, time: m.time, sender: cut(m.sender, 20), content: cut(m.content, 200) };
}

// 아래 네 함수는 main.js 가 알려줘요. 저장에 실패하면 false 를 돌려줘야 해요.
//  getLastId()      : 내가 가진 가장 큰 메시지 번호
//  onBacklog(목록)  : 밀린 메시지 묶음이 왔을 때
//  onBacklogDone()  : 밀린 메시지를 다 받았을 때
//  onMessage(메시지): 새 메시지가 왔을 때
//  onSaved(메시지)  : 내가 보낸 메시지가 서버에 저장됐을 때
function createNetwork({
  serverUrl, roomKey, name, onMessage, onStatusChange,
  getLastId = () => 0, onBacklog = () => true, onBacklogDone = () => {}, onSaved = () => true,
  ackWaitMs = ACK_WAIT_MS,
  configPath = '설정 파일(%APPDATA%\\DesktopBuddy\\config.json)', // 안내 문구에 보여줄 설정 파일 위치
  keepaliveMs = KEEPALIVE_MS, pongWaitMs = PONG_WAIT_MS, handshakeWaitMs = HANDSHAKE_WAIT_MS, retryDelaysMs = RETRY_DELAYS_MS,
}) {
  let ws = null;
  let status = 'off';
  let stopped = false;
  let attempt = 0; // 연속으로 실패한 횟수 (다시 연결하기 전에 얼마나 기다릴지 정할 때 써요)
  let retryTimer = null;
  let keepaliveTimer = null;
  let pongTimer = null;
  let handshakeTimer = null;
  const waiting = new Map(); // "잘 저장됐어"를 기다리는 중인 것들 (임시 번호 → 마무리 함수)
  let nextCid = 0;
  const cidPrefix = Math.random().toString(36).slice(2, 8);

  // 기다리던 보내기를 모두 "못 보냄"으로 끝내요.
  function failWaiting(reason) {
    for (const finish of [...waiting.values()]) finish({ ok: false, reason });
  }

  function setStatus(next) {
    if (status === next) return;
    status = next;
    onStatusChange(next);
  }

  function clearTimers() {
    clearTimeout(retryTimer);
    clearInterval(keepaliveTimer);
    clearTimeout(pongTimer);
    clearTimeout(handshakeTimer);
    retryTimer = keepaliveTimer = pongTimer = handshakeTimer = null;
  }

  // 비밀번호가 틀리면 계속 다시 시도해도 소용없어요. 설정 파일을 고치고 다시 켜야 해요.
  function giveUpBadKey() {
    console.warn(`[연결] 방 비밀번호가 맞지 않아요. ${configPath} 의 roomKey 를 확인해 주세요.`);
    stopped = true;
    clearTimers();
    dropSocket();
    setStatus('rejected');
  }

  // 지금 연결을 조용히 버려요 (이 연결에서 오는 소식은 더 이상 안 들어요)
  function dropSocket() {
    const old = ws;
    ws = null;
    clearInterval(keepaliveTimer);
    clearTimeout(pongTimer);
    clearTimeout(handshakeTimer);
    if (old) {
      old.onopen = old.onmessage = old.onclose = old.onerror = null;
      try { old.close(); } catch { /* 이미 닫혀 있으면 무시 */ }
    }
    failWaiting('connecting');
  }

  function scheduleReconnect() {
    if (stopped) return;
    setStatus('connecting');
    const delay = retryDelaysMs[Math.min(attempt, retryDelaysMs.length - 1)];
    attempt++;
    console.log(`[연결] ${delay / 1000}초 뒤에 다시 연결해 볼게요`);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, delay);
  }

  function connect() {
    if (stopped) return;
    setStatus('connecting');
    dropSocket();

    let sock;
    try {
      sock = new WebSocket(serverUrl);
    } catch (err) {
      console.warn('[연결] 연결을 시작하지 못했어요:', err.message);
      return scheduleReconnect();
    }
    ws = sock;

    // 서버가 잠들어 있으면 깨어나는 데 1분쯤 걸려요. 너무 오래 걸리면 포기하고 다시 시도해요.
    handshakeTimer = setTimeout(() => {
      if (ws === sock && status !== 'connected') {
        console.log('[연결] 서버가 대답하지 않아서 다시 시도해요');
        dropSocket();
        scheduleReconnect();
      }
    }, handshakeWaitMs);

    sock.onopen = () => {
      if (ws !== sock) return;
      sock.send(JSON.stringify({ type: 'join', roomKey, name, lastId: getLastId() }));
    };

    sock.onmessage = (event) => {
      if (ws !== sock) return;
      let msg;
      try { msg = JSON.parse(String(event.data)); } catch { return; }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'joined') {
        clearTimeout(handshakeTimer);
        attempt = 0; // 연결에 성공했으니 기다리는 시간을 처음(5초)으로 되돌려요
        setStatus('connected');
        console.log('[연결] 서버에 연결됐어요');
        startKeepalive(sock);
      } else if (msg.type === 'rejected') {
        // 서버가 끊기 전에 이유를 알려줘요. (Render 를 거치면 끊을 때의 번호가 안 와서 이 메시지로 알아요)
        if (msg.reason === 'bad key') return giveUpBadKey();
        console.log('[연결] 서버가 지금은 받아주지 않아요');
        dropSocket();
        scheduleReconnect();
      } else if (msg.type === 'pong') {
        clearTimeout(pongTimer); // 서버가 살아 있어요
        pongTimer = null;
      } else if (msg.type === 'msg') {
        const message = readMessage(msg);
        if (message && onMessage(message) === false) retryLater();
      } else if (msg.type === 'backlog' && Array.isArray(msg.messages)) {
        if (onBacklog(msg.messages.map(readMessage).filter(Boolean)) === false) retryLater();
      } else if (msg.type === 'backlog-done') {
        onBacklogDone();
      } else if (msg.type === 'ack') {
        // "잘 저장됐어": 서버가 정한 번호와 시간으로 기록해요.
        const message = readMessage(msg);
        if (!message) return;
        const saved = onSaved(message);
        waiting.get(msg.cid)?.({ ok: true });
        if (saved === false) retryLater();
      } else if (msg.type === 'not-saved') {
        waiting.get(msg.cid)?.({ ok: false, reason: msg.reason === 'too fast' ? 'tooFast' : 'refused' });
      }
    };

    sock.onclose = (event) => {
      if (ws !== sock) return;
      dropSocket();
      if (event.code === CLOSE_BAD_KEY) return giveUpBadKey();
      console.log('[연결] 연결이 끊어졌어요');
      scheduleReconnect();
    };

    sock.onerror = () => { /* 오류가 나면 곧바로 onclose 가 불려서 거기서 다시 연결해요 */ };
  }

  // 받은 것을 내 컴퓨터에 저장하지 못했을 때: 연결을 끊고 다시 들어가요.
  // (lastId 가 그대로라서 서버가 같은 메시지를 다시 보내줘요. 그래서 중간이 빠지지 않아요)
  function retryLater() {
    console.warn('[연결] 메시지를 저장하지 못해서 다시 받아올게요');
    dropSocket();
    scheduleReconnect();
  }

  // 5분마다 "나 여기 있어" 신호를 보내요. 서버의 "pong" 답이 안 오면 연결이 죽은 거라 다시 연결해요.
  function startKeepalive(sock) {
    clearInterval(keepaliveTimer);
    keepaliveTimer = setInterval(() => {
      if (ws !== sock || status !== 'connected') return;
      try {
        sock.send(JSON.stringify({ type: 'ping' }));
      } catch {
        dropSocket();
        return scheduleReconnect();
      }
      clearTimeout(pongTimer);
      pongTimer = setTimeout(() => {
        if (ws !== sock) return;
        console.log('[연결] 서버가 대답하지 않아서 다시 연결해요');
        dropSocket();
        scheduleReconnect();
      }, pongWaitMs);
    }, keepaliveMs);
  }

  // 메시지 보내기. 서버가 "잘 저장됐어"라고 답해야 성공이에요.
  // 결과를 나중에 알려주는 약속(Promise)을 돌려줘요: { ok: true } 또는 { ok: false, reason }
  function send(text) {
    if (status !== 'connected' || !ws || ws.readyState !== 1) {
      return Promise.resolve({ ok: false, reason: status === 'connected' ? 'connecting' : status });
    }
    const sock = ws;
    const cid = `${cidPrefix}-${++nextCid}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        waiting.get(cid)?.({ ok: false, reason: 'noAnswer' });
        if (ws === sock) { dropSocket(); scheduleReconnect(); } // 답이 없는 연결은 버리고 다시 연결해요
      }, ackWaitMs);
      waiting.set(cid, (result) => {
        clearTimeout(timer);
        waiting.delete(cid);
        resolve(result);
      });
      try {
        sock.send(JSON.stringify({ type: 'msg', text, cid }));
      } catch {
        waiting.get(cid)?.({ ok: false, reason: 'connecting' });
      }
    });
  }

  function start() {
    // 서버 주소가 없거나 이상하면 연결하지 않고 "혼자 모드"로 둬요.
    let valid = false;
    try {
      const u = new URL(serverUrl);
      valid = (u.protocol === 'ws:' || u.protocol === 'wss:') && typeof roomKey === 'string' && roomKey.length > 0;
    } catch { /* 주소가 이상함 */ }
    if (!valid) {
      console.log(`[연결] ${configPath} 에 serverUrl(ws:// 또는 wss://)과 roomKey 가 없어서 서버에 연결하지 않아요`);
      return setStatus('off');
    }
    stopped = false;
    connect();
  }

  function stop() {
    stopped = true;
    clearTimers();
    dropSocket();
  }

  return { start, stop, send, getStatus: () => status };
}

module.exports = { createNetwork };
