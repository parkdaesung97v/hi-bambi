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
const dateInput = document.getElementById('dateInput');
const latestButton = document.getElementById('latestButton');
const newButton = document.getElementById('newButton');
const noDay = document.getElementById('noDay');
const nearestLine = document.getElementById('nearestLine');
const nearestButton = document.getElementById('nearestButton');

let messages = [];     // 지금 화면에 있는 메시지 (최신이 앞)
let cursor = null;     // 더 옛날 기록이 있으면 "어디부터 이어서 볼지"
let ready = false;     // 지금 화면의 기록을 다 받았는지
let waiting = [];      // 최신 화면을 받는 동안 새로 온 메시지
let pickedDate = null; // 고른 날짜("2026-12-04"). null 이면 "최신 화면"
let nearest = null;    // 고른 날짜에 기록이 없을 때, 가장 가까운 날짜
let viewNumber = 0;    // 화면을 바꿀 때마다 1씩 커져요 (늦게 도착한 예전 답은 버리려고)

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

// 날짜 글자 "2026-12-04" → "12월 4일 (금)" (올해가 아니면 연도도 붙여요)
function dateText(date) {
  const [y, m, d] = date.split('-').map(Number);
  const year = y === new Date().getFullYear() ? '' : `${y}년 `;
  return `${year}${m}월 ${d}일 (${WEEKDAYS[new Date(y, m - 1, d).getDay()]})`;
}

// 오늘 날짜 "2026-12-04" (내 컴퓨터 시간 기준)
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 오늘보다 뒤의 날짜는 못 고르게 해요. (창을 켜둔 채 자정이 지날 수 있어서 가끔 다시 불러요)
function updateMaxDate() {
  dateInput.max = today();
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
  empty.classList.toggle('hidden', messages.length > 0 || pickedDate !== null || !ready);
  noDay.classList.toggle('hidden', !(pickedDate !== null && ready && messages.length === 0));
  nearestLine.classList.toggle('hidden', !nearest);
  nearestButton.textContent = nearest ? dateText(nearest) : '';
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
  updateMaxDate();
  // 날짜를 골라 보는 중이면 끼워 넣지 않고, 위에 알려주기만 해요.
  if (pickedDate !== null) newButton.classList.remove('hidden');
  else if (ready) addNewest(m);
  else waiting.push(m);
});

// 화면을 새로 시작해요. date 가 null 이면 최신 화면, 아니면 그 날짜부터 보여줘요.
async function showView(date) {
  const mine = ++viewNumber;
  pickedDate = date;
  ready = false;
  waiting = [];
  messages = [];
  cursor = null;
  nearest = null;
  notice.textContent = '';
  newButton.classList.add('hidden');
  moreButton.disabled = false;
  render();

  let result = null;
  try {
    result = date === null ? await window.buddyHistory.loadPage(null) : await window.buddyHistory.loadDate(date);
  } catch (err) {
    console.warn(err);
  }
  if (mine !== viewNumber) return; // 그 사이에 다른 화면으로 바꿨어요

  if (!result) {
    notice.textContent = '기록을 불러오지 못했어요';
  } else if (result.found === false) {
    nearest = result.nearest;
  } else {
    messages = result.items;
    cursor = result.cursor;
  }
  ready = true;
  render();
  scrollBox.scrollTop = 0; // 맨 위부터 보여줘요
  for (const m of waiting) if (!messages.some((x) => sameMessage(x, m))) addNewest(m);
  waiting = [];
}

// "최신으로": 처음 열었을 때처럼 보여주고 날짜 칸을 비워요.
function showLatest() {
  dateInput.value = '';
  updateMaxDate();
  return showView(null);
}

function pickDate(date) {
  dateInput.value = date;
  return showView(date);
}

dateInput.addEventListener('change', () => {
  const date = dateInput.value;
  updateMaxDate();
  // 비어 있거나 연도를 아직 치는 중이면(예: 0002년) 아무것도 안 해요.
  if (!date || date < '2000-01-01') return;
  // 달력에서는 못 고르지만, 숫자로 직접 치면 미래 날짜가 들어올 수 있어요.
  if (date > today()) {
    notice.textContent = '오늘보다 뒤의 날짜는 볼 수 없어요';
    return;
  }
  showView(date);
});
dateInput.addEventListener('focus', updateMaxDate);
window.addEventListener('focus', updateMaxDate);
latestButton.addEventListener('click', showLatest);
newButton.addEventListener('click', showLatest);
nearestButton.addEventListener('click', () => {
  if (nearest) pickDate(nearest);
});

moreButton.addEventListener('click', async () => {
  if (!cursor) return;
  const mine = viewNumber;
  moreButton.disabled = true;
  try {
    const result = await window.buddyHistory.loadPage(cursor);
    if (mine !== viewNumber) return; // 그 사이에 다른 화면으로 바꿨어요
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
      await showLatest(); // 최신 화면으로 돌아가서 지운 뒤의 상태를 다시 읽어와요
      if (!result.ok) notice.textContent = '일부 파일을 지우지 못했어요';
    }
  } catch (err) {
    console.warn(err);
    notice.textContent = '지우지 못했어요';
  }
  clearButton.disabled = false;
});

showLatest();
