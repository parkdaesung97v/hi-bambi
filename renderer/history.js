// ============================================================
// history.js — "지난 메시지" 창 안에서 일어나는 일
// ★ 남이 보낸 글은 반드시 textContent 로만 넣어요. (innerHTML 을 쓰면 안 돼요)
// ============================================================

const scrollBox = document.getElementById('scroll');
const list = document.getElementById('list');
const empty = document.getElementById('empty');
const moreButton = document.getElementById('moreButton');
const clearButton = document.getElementById('clearButton');
const notice = document.getElementById('notice');

let messages = [];     // 지금 화면에 있는 메시지 (최신이 앞)
let cursor = null;     // 더 옛날 기록이 있으면 "어디부터 이어서 볼지"
let ready = false;     // 첫 100개를 다 받았는지
let waiting = [];      // 첫 100개를 받는 동안 새로 온 메시지

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// 날짜 구분선 글자: "──── 12월 4일 (목) ────" (올해가 아니면 연도도 붙여요)
function dayLabel(time) {
  const d = new Date(time);
  const year = d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()}년 `;
  return `──── ${year}${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]}) ────`;
}

// 시간 글자: "오후 3:05"
function timeLabel(time) {
  const d = new Date(time);
  const half = d.getHours() < 12 ? '오전' : '오후';
  return `${half} ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function makeElement(tag, className, text) {
  const el = document.createElement(tag);
  el.className = className;
  if (text !== undefined) el.textContent = text; // 글자로만 넣어요
  return el;
}

function messageElement(m) {
  const box = makeElement('div', m.mine ? 'message mine' : 'message');
  const meta = makeElement('div', 'meta');
  meta.append(makeElement('span', 'sender', m.sender), makeElement('span', 'time', timeLabel(m.time)));
  box.append(meta, makeElement('div', 'content', m.content));
  return box;
}

// 목록 전체를 다시 그려요. 날짜가 바뀌는 곳마다 구분선을 넣어요.
function render() {
  const parts = [];
  let lastDay = '';
  for (const m of messages) {
    const day = dayLabel(m.time);
    if (day !== lastDay) {
      parts.push(makeElement('div', 'day', day));
      lastDay = day;
    }
    parts.push(messageElement(m));
  }
  list.replaceChildren(...parts);
  empty.classList.toggle('hidden', messages.length > 0);
  moreButton.classList.toggle('hidden', !cursor);
}

// 새 메시지를 맨 위에 추가해요. 아래쪽 옛 기록을 읽는 중이면 보던 자리를 그대로 둬요.
function addNewest(m) {
  const wasAtTop = scrollBox.scrollTop < 5;
  const before = scrollBox.scrollHeight;
  messages.unshift(m);
  render();
  if (!wasAtTop) scrollBox.scrollTop += scrollBox.scrollHeight - before;
}

const sameMessage = (a, b) => a.time === b.time && a.mine === b.mine && a.sender === b.sender && a.content === b.content;

window.buddyHistory.onNew((m) => {
  if (ready) addNewest(m);
  else waiting.push(m);
});

// 처음 100개 불러오기
async function loadFirst() {
  ready = false;
  try {
    const result = await window.buddyHistory.loadPage(null);
    messages = result.items;
    cursor = result.cursor;
  } catch (err) {
    console.warn(err);
    notice.textContent = '기록을 불러오지 못했어요';
  }
  ready = true;
  render();
  for (const m of waiting) if (!messages.some((x) => sameMessage(x, m))) addNewest(m);
  waiting = [];
}

moreButton.addEventListener('click', async () => {
  if (!cursor) return;
  moreButton.disabled = true;
  try {
    const result = await window.buddyHistory.loadPage(cursor);
    messages = messages.concat(result.items);
    cursor = result.cursor;
    render();
  } catch (err) {
    console.warn(err);
    notice.textContent = '더 불러오지 못했어요';
  }
  moreButton.disabled = false;
});

clearButton.addEventListener('click', async () => {
  clearButton.disabled = true;
  notice.textContent = '';
  try {
    const result = await window.buddyHistory.clearAll();
    if (result.cleared) {
      await loadFirst(); // 지운 뒤의 상태를 다시 읽어와요
      if (!result.ok) notice.textContent = '일부 파일을 지우지 못했어요';
    }
  } catch (err) {
    console.warn(err);
    notice.textContent = '지우지 못했어요';
  }
  clearButton.disabled = false;
});

loadFirst();
