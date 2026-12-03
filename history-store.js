// ============================================================
// history-store.js — "지난 메시지" 기록을 내 컴퓨터에 저장하고 읽는 부분
//
//  - 기록은 history 폴더에 "한 달에 파일 하나"씩 저장해요. (예: 2026-12.json)
//  - 파일 안에는 메시지가 오래된 것부터 차례로 들어 있어요.
//      { "time": 시간(숫자), "sender": 보낸 사람, "content": 내용, "mine": 내가 보냈으면 true }
//  - "마지막으로 읽은 시간"은 read-state.json 에 따로 저장해요. (config.json 은 건드리지 않아요)
//  - 어떤 일이 실패해도 프로그램이 꺼지지 않게, 오류는 여기서 붙잡고 알려주기만 해요.
// ============================================================

const fs = require('fs');
const path = require('path');
const { readText, writeJson } = require('./config-store');

const MONTH_FILE = /^\d{4}-\d{2}\.json$/;
// "기록 지우기" 때 지우는 파일: 달 파일, 쓰다 만 임시 파일, 망가져서 이름을 바꿔 둔 파일
const HISTORY_FILE = /^\d{4}-\d{2}\.json(\.tmp|\.broken-\d+)?$/;
const PAGE_SIZE = 100;

// 시간(숫자) → "2026-12" (내 컴퓨터 시간 기준)
function monthKey(time) {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

// 시간(숫자) → "2026-12-04" (내 컴퓨터 시간 기준)
function dateKey(time) {
  return `${monthKey(time)}-${String(new Date(time).getDate()).padStart(2, '0')}`;
}

// "2026-12-04" → 그날 0시(start)와 다음 날 0시(end). 날짜 모양이 이상하면 null.
function dayRange(date) {
  const match = typeof date === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (year < 1970) return null;
  const start = new Date(year, month - 1, day);
  if (dateKey(start.getTime()) !== date) return null; // 2월 30일처럼 없는 날짜
  return { start: start.getTime(), end: new Date(year, month - 1, day + 1).getTime() };
}

// 메시지 모양이 맞는 것만 화면에 보여줘요.
function isMessage(m) {
  return !!m && typeof m === 'object' && Number.isFinite(m.time) && !Number.isNaN(new Date(m.time).getTime())
    && typeof m.sender === 'string' && typeof m.content === 'string' && typeof m.mine === 'boolean';
}

function createHistoryStore({ dir, readStatePath }) {
  const fileOf = (month) => path.join(dir, `${month}.json`);

  // 저장된 달 목록 (최신 달이 앞)
  function listMonths() {
    try {
      return fs.readdirSync(dir).filter((f) => MONTH_FILE.test(f)).map((f) => f.slice(0, 7)).sort().reverse();
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn('[기록] 폴더를 읽지 못했어요:', err.message);
      return [];
    }
  }

  // 한 달 파일 읽기.
  //  - 파일이 없으면 빈 목록
  //  - 내용이 망가졌으면 이름을 바꿔서 남겨두고 빈 목록 (새로 시작)
  //  - 잠깐 못 읽는 것(다른 프로그램이 잡고 있는 경우 등)이면 null → 이때는 덮어쓰면 안 돼요
  function readMonth(month) {
    const file = fileOf(month);
    let text;
    try {
      text = readText(file);
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      console.warn(`[기록] ${file} 를 지금은 읽지 못해요:`, err.message);
      return null;
    }
    try {
      const list = JSON.parse(text);
      if (!Array.isArray(list)) throw new Error('기록 파일의 모양이 이상해요');
      return list;
    } catch (err) {
      const backup = `${file}.broken-${Date.now()}`;
      try {
        fs.renameSync(file, backup);
        console.warn(`[기록] 망가진 파일을 ${backup} 로 남기고 새로 시작해요:`, err.message);
        return [];
      } catch (renameErr) {
        console.warn('[기록] 망가진 파일의 이름을 바꾸지 못했어요:', renameErr.message);
        return null;
      }
    }
  }

  // 메시지 하나를 그 달 파일 끝에 붙여요. 성공하면 true.
  function add(message) {
    try {
      const month = monthKey(message.time);
      const list = readMonth(month);
      if (!list) return false;
      list.push(message);
      writeJson(fileOf(month), list); // 임시 파일에 다 쓴 다음 이름을 바꿔요
      return true;
    } catch (err) {
      console.warn('[기록] 저장하지 못했어요:', err.message);
      return false;
    }
  }

  // 최신 것부터 limit 개를 돌려줘요.
  // cursor 는 "어디까지 보여줬는지" 표시예요. 처음에는 null, 다음부터는 받은 cursor 를 그대로 넣어요.
  // (달 이름 + 그 달에서의 위치로 기억해서, 그 사이에 새 메시지가 와도 겹치거나 빠지지 않아요)
  function page(cursor = null, limit = PAGE_SIZE) {
    const items = [];
    const months = listMonths().filter((m) => !cursor || m <= cursor.month);
    for (let i = 0; i < months.length; i++) {
      const month = months[i];
      const list = readMonth(month) || [];
      let index = cursor && cursor.month === month ? Math.min(cursor.index, list.length) : list.length;
      while (index > 0 && items.length < limit) {
        index--;
        if (isMessage(list[index])) items.push(list[index]);
      }
      if (items.length >= limit) {
        const more = index > 0 || i < months.length - 1;
        return { items, cursor: more ? { month, index } : null };
      }
    }
    return { items, cursor: null };
  }

  // ----- 날짜 골라 보기 -----
  // "그날 끝부분" 위치를 page() 의 cursor 모양으로 만들어요. 그날 기록이 없으면 null.
  function cursorForDay(range) {
    const month = monthKey(range.start);
    const list = readMonth(month) || [];
    for (let i = list.length - 1; i >= 0; i--) {
      if (isMessage(list[i]) && list[i].time >= range.start && list[i].time < range.end) {
        return { month, index: i + 1 };
      }
    }
    return null;
  }

  // 그날과 가장 가까운, 기록이 있는 날짜를 찾아요. 기록이 하나도 없으면 null.
  function nearestDate(range) {
    const target = monthKey(range.start);
    const months = listMonths(); // 최신 달이 앞
    const times = (month) => (readMonth(month) || []).filter(isMessage).map((m) => m.time);

    let before = null; // 그날보다 앞에 있는 것 중 가장 늦은 시간
    for (const month of months.filter((m) => m <= target)) {
      const found = times(month).filter((t) => t < range.start);
      if (found.length) { before = found.reduce((a, b) => Math.max(a, b)); break; }
    }
    let after = null;  // 그날보다 뒤에 있는 것 중 가장 이른 시간
    for (const month of months.filter((m) => m >= target).reverse()) {
      const found = times(month).filter((t) => t >= range.end);
      if (found.length) { after = found.reduce((a, b) => Math.min(a, b)); break; }
    }

    if (before === null && after === null) return null;
    if (before === null) return dateKey(after);
    if (after === null) return dateKey(before);
    // 며칠 떨어졌는지 비교해요. 똑같이 가까우면 앞(옛날) 날짜를 알려줘요.
    const daysFrom = (t) => Math.abs(Math.round((dayRange(dateKey(t)).start - range.start) / 86400000));
    return dateKey(daysFrom(before) <= daysFrom(after) ? before : after);
  }

  // 날짜를 골랐을 때.
  //  - 기록이 있으면 { found: true, items, cursor }  (그날의 마지막 메시지가 맨 앞)
  //  - 없으면        { found: false, nearest: "2026-12-03" 또는 null }
  //  - 날짜 모양이 이상하면 null
  function pageForDate(date, limit = PAGE_SIZE) {
    const range = dayRange(date);
    if (!range) return null;
    const cursor = cursorForDay(range);
    if (!cursor) return { found: false, nearest: nearestDate(range) };
    return { found: true, ...page(cursor, limit) };
  }

  // ----- 안 읽은 메시지 -----
  function getLastReadAt() {
    try {
      const value = JSON.parse(readText(readStatePath)).lastReadAt;
      return Number.isFinite(value) ? value : 0;
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn('[기록] 읽은 시간을 읽지 못했어요:', err.message);
      return 0;
    }
  }

  function setLastReadAt(time) {
    try {
      writeJson(readStatePath, { lastReadAt: time });
      return true;
    } catch (err) {
      console.warn('[기록] 읽은 시간을 저장하지 못했어요:', err.message);
      return false;
    }
  }

  // lastReadAt 보다 뒤에 "받은" 메시지 수 (내가 보낸 건 빼요)
  function countUnread(lastReadAt) {
    const oldest = lastReadAt > 0 ? monthKey(lastReadAt) : '';
    let count = 0;
    for (const month of listMonths()) {
      if (month < oldest) break; // 이보다 옛날 달은 볼 필요가 없어요
      for (const m of readMonth(month) || []) {
        if (isMessage(m) && !m.mine && m.time > lastReadAt) count++;
      }
    }
    return count;
  }

  // 기록 전부 지우기. history 폴더 안의 "기록 파일"만 지워요. 모두 지웠으면 true.
  function clear() {
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch (err) {
      return err.code === 'ENOENT';
    }
    let ok = true;
    for (const name of names.filter((n) => HISTORY_FILE.test(n))) {
      try {
        fs.unlinkSync(path.join(dir, name));
      } catch (err) {
        ok = false;
        console.warn(`[기록] ${name} 를 지우지 못했어요:`, err.message);
      }
    }
    return ok;
  }

  return { add, page, pageForDate, clear, countUnread, getLastReadAt, setLastReadAt };
}

module.exports = { createHistoryStore, monthKey, PAGE_SIZE };
