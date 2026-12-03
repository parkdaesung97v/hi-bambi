// ============================================================
// config-store.js — 설정 파일(config.json)을 읽고 저장하는 부분
//
// 설치 파일로 묶은 프로그램은 자기 폴더 안의 파일을 고칠 수 없어요.
// 그래서 설정은 "내 계정의 데이터 폴더"에 저장해요. (윈도우: %APPDATA%\DesktopBuddy\config.json)
// 처음 켤 때 그 파일이 없으면, 프로그램에 같이 들어 있는 "기본값 파일"에서
// 서버 주소 같은 것만 가져와서 새로 만들어요. (이름은 가져오지 않아요)
// ============================================================

const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  myName: '',            // 비어 있으면 처음 켤 때 이름을 물어봐요
  hotkey: 'Ctrl+Alt+B',
  bubbleSeconds: 5,
  sound: true,
  serverUrl: '',
  roomKey: '',
  autoStart: true,       // 컴퓨터 켤 때 자동 실행
};

// 기본값 파일에서 가져와도 되는 항목들 (myName 은 일부러 뺐어요)
const SEED_KEYS = ['serverUrl', 'roomKey', 'hotkey', 'bubbleSeconds', 'sound'];

const NAME_MAX = 20;

// 이제는 쓰지 않는 예전(Render) 서버 주소. 덮어서 설치한 사람의 설정에 이 주소가 남아 있으면
// 기본값 파일의 새 주소로 바꿔줘요. (직접 다른 주소를 적은 경우는 건드리지 않아요)
const OLD_SERVER_URLS = ['wss://desktop-buddy-server-bib2.onrender.com'];
const isOldServer = (url) => typeof url === 'string' && OLD_SERVER_URLS.includes(url.trim().replace(/\/+$/, ''));

// 이름 정리: 앞뒤 빈칸을 없애고 20자까지만 (이모지도 1글자로 세요)
function cleanName(raw) {
  const oneLine = String(raw || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return Array.from(oneLine).slice(0, NAME_MAX).join('').trim();
}

// 파일 내용을 글자로 읽어요.
function readText(file) {
  // 메모장으로 저장하면 맨 앞에 보이지 않는 글자(BOM)가 붙을 수 있어서 제거해요.
  return fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
}

function readJson(file) {
  const data = JSON.parse(readText(file));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('설정 파일의 모양이 이상해요');
  return data;
}

function pickSeed(seedPath) {
  try {
    const source = readJson(seedPath);
    const picked = {};
    for (const key of SEED_KEYS) if (source[key] !== undefined) picked[key] = source[key];
    return picked;
  } catch (err) {
    console.warn('[설정] 기본값 파일을 읽지 못했어요:', err.message);
    return {};
  }
}

// 이상한 값은 기본값으로 바로잡아요.
function normalize(cfg) {
  if (typeof cfg.bubbleSeconds !== 'number' || cfg.bubbleSeconds <= 0) cfg.bubbleSeconds = DEFAULT_CONFIG.bubbleSeconds;
  cfg.sound = cfg.sound !== false;         // false 일 때만 꺼요 (오타가 나도 "켜짐")
  cfg.autoStart = cfg.autoStart !== false; // 위와 같아요
  cfg.myName = cleanName(cfg.myName);
  return cfg;
}

// 파일을 반쯤 쓰다가 컴퓨터가 꺼져도 망가지지 않게, 임시 파일에 다 쓴 다음 이름을 바꿔요.
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.tmp';
  fs.writeFileSync(temp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(temp, file);
}

function createConfigStore({ configPath, seedPath }) {
  const fresh = () => ({ ...DEFAULT_CONFIG, ...pickSeed(seedPath) });

  // 설정을 읽어요. 파일이 없으면 새로 만들어요.
  function load() {
    if (!fs.existsSync(configPath)) {
      const cfg = normalize(fresh());
      try {
        writeJson(configPath, cfg);
        console.log('[설정] 설정 파일을 새로 만들었어요:', configPath);
      } catch (err) {
        console.warn('[설정] 설정 파일을 만들지 못했어요:', err.message);
      }
      return cfg;
    }
    try {
      const cfg = normalize({ ...DEFAULT_CONFIG, ...readJson(configPath) });
      if (isOldServer(cfg.serverUrl)) {
        const next = pickSeed(seedPath).serverUrl;
        if (next && !isOldServer(next)) {
          cfg.serverUrl = next;
          if (save({ serverUrl: next })) console.log('[설정] 서버 주소를 새 주소로 바꿨어요');
        }
      }
      return cfg;
    } catch (err) {
      // 파일이 망가졌으면 건드리지 않고, 이번에는 기본값으로 켜요.
      console.warn(`[설정] ${configPath} 를 읽지 못해서 기본값을 써요:`, err.message);
      return normalize(fresh());
    }
  }

  // 바뀐 항목만 저장해요. (켜져 있는 동안 메모장으로 고친 다른 항목은 그대로 둬요)
  // 성공하면 true, 실패하면 false 를 돌려줘요.
  function save(changes) {
    try {
      let current;
      try {
        current = readJson(configPath);
      } catch {
        // 망가진 파일은 .bak 이라는 이름으로 남겨두고 새로 써요.
        if (fs.existsSync(configPath)) fs.copyFileSync(configPath, configPath + '.bak');
        current = fresh();
      }
      writeJson(configPath, { ...current, ...changes });
      return true;
    } catch (err) {
      console.warn('[설정] 저장하지 못했어요:', err.message);
      return false;
    }
  }

  return { load, save };
}

module.exports = { createConfigStore, cleanName, readText, writeJson, DEFAULT_CONFIG, SEED_KEYS, NAME_MAX };
