// ============================================================
// renderer.js — 화면 안에서 일어나는 일 (캐릭터 그림 바꾸기, 말풍선, 입력창)
// ============================================================

const characterBox = document.getElementById('character');
const charImg = document.getElementById('charImg');
const bubble = document.getElementById('bubble');
const bubbleName = document.getElementById('bubbleName');
const bubbleText = document.getElementById('bubbleText');
const inputBox = document.getElementById('inputBox');
const textInput = document.getElementById('textInput');

let myName = '나';
let inputLocked = false; // 보낸 뒤에는 입력창을 잠가요
let screenNumber = 0;    // 화면을 새로 그릴 때마다 커져요 (늦게 온 "보내기" 결과를 버리려고)
let fallbackUrl = null;  // 그림이 안 불러와질 때 대신 쓸 주소 (idle.png)

// ----- 캐릭터 그림 바꾸기 -----
// 그림 파일을 못 읽으면 idle.png로, 그것도 안 되면 분홍 동그라미로 대신해요.
function setCharacterImage(url, fallback) {
  fallbackUrl = fallback;
  characterBox.classList.remove('noimg');
  charImg.src = url;
}

charImg.addEventListener('error', () => {
  if (fallbackUrl && charImg.src !== fallbackUrl) {
    const next = fallbackUrl;
    fallbackUrl = null;
    charImg.src = next;
  } else {
    characterBox.classList.add('noimg');
  }
});

// ----- 알림음 (파일 없이 Web Audio 로 짧고 부드러운 "띠링" 소리를 직접 만들어요) -----
let audioCtx = null;

function playChime() {
  try {
    if (!audioCtx) audioCtx = new AudioContext();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t0 = audioCtx.currentTime + 0.02;
    // 두 음(높은 미 → 더 높은 시)을 차례로 내요. 사인파라서 소리가 부드러워요.
    [[880, 0], [1318.5, 0.13]].forEach(([freq, delay]) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = t0 + delay;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02); // 살살 커지고
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45); // 천천히 사라져요
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(start);
      osc.stop(start + 0.5);
    });
  } catch (err) {
    console.warn('알림음을 못 냈어요:', err);
  }
}

// ----- 마우스가 어디 있는지에 따라 "클릭을 받을지, 통과시킬지" 정하기 -----
// 캐릭터·말풍선·입력창 위에서는 클릭을 받고, 그 밖의 투명한 곳에서는 클릭이 뒤로 통과해요.
let overInteractive = false;
let dragging = false;

function setOver(value) {
  if (value === overInteractive) return;
  overInteractive = value;
  window.buddy.setInteractive(value);
}

document.addEventListener('mousemove', (e) => {
  if (dragging) return; // 끄는 중에는 계속 클릭을 받아야 해요
  setOver(!!(e.target.closest && e.target.closest('#character, #bubble, #inputBox')));
});
document.documentElement.addEventListener('mouseleave', () => {
  if (!dragging) setOver(false);
});

// ----- 캐릭터 끌어서 옮기기 -----
characterBox.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  characterBox.setPointerCapture(e.pointerId); // 마우스가 창 밖으로 나가도 계속 따라와요
  characterBox.style.cursor = 'grabbing';
  window.buddy.dragStart(e.screenX, e.screenY);
});
characterBox.addEventListener('pointermove', (e) => {
  if (dragging) window.buddy.dragMove(e.screenX, e.screenY);
});
function endDrag() {
  if (!dragging) return;
  dragging = false;
  characterBox.style.cursor = '';
  window.buddy.dragEnd();
}
characterBox.addEventListener('pointerup', endDrag);
characterBox.addEventListener('pointercancel', endDrag);

// ----- 반갑게 "폴짝폴짝" 뛰기 (메시지를 받았을 때만) -----
// 본체(main.js)는 화면에 신호를 보낸 "다음에" 창을 보여줘요.
// 그래서 신호를 받자마자 뛰면 앞부분이 창이 보이기 전에 지나가 버려요.
// 그래서 아주 잠깐(0.15초) 기다렸다가, 창이 보인 뒤에 뛰기 시작해요.
const HOP_START_DELAY_MS = 150;
let hopTimer = null;

function startHop() {
  stopHop();
  hopTimer = setTimeout(() => {
    hopTimer = null;
    // 클래스를 뗐다가 다시 붙여야 같은 메시지가 연달아 와도 매번 처음부터 다시 뛰어요.
    charImg.classList.remove('hop');
    void charImg.offsetWidth; // (브라우저에게 "지금 한번 계산해"라고 시키는 줄이에요. 지우면 안 돼요)
    charImg.classList.add('hop');
  }, HOP_START_DELAY_MS);
}

function stopHop() {
  if (hopTimer) {
    clearTimeout(hopTimer);
    hopTimer = null;
  }
  charImg.classList.remove('hop'); // 떼면 원래 둥둥 움직임으로 돌아가요
}

// 뛰기가 끝나면 클래스를 떼서 둥둥(float)으로 돌아가요.
charImg.addEventListener('animationend', (e) => {
  if (e.animationName === 'hop') charImg.classList.remove('hop');
});

// ----- 입력창은 두 가지로 써요: 메시지 쓰기 / 이름 쓰기 -----
let askingName = false;
const MESSAGE_INPUT = { placeholder: 'Enter 보내기 / Esc 취소', maxLength: 200 };
const NAME_INPUT = { placeholder: '이름 (20자까지) / Enter 저장', maxLength: 20 };

function setInputMode(mode) {
  textInput.placeholder = mode.placeholder;
  textInput.maxLength = mode.maxLength;
}

// ----- 화면 비우기 -----
function resetView() {
  screenNumber++;
  askingName = false;
  setInputMode(MESSAGE_INPUT);
  overInteractive = false; // 본체도 숨길 때/보일 때 "클릭 통과" 상태로 되돌려요
  stopHop();               // 숨길 때나 새로 보여줄 때는 뛰던 것도 멈춰요
  endDrag();
  bubble.classList.add('hidden');
  inputBox.classList.add('hidden');
  textInput.value = '';
  textInput.disabled = false;
  inputLocked = false;
}

// ----- 본체가 "입력창 열어!" 라고 했을 때 -----
window.buddy.onShowInput(({ images, myName: name }) => {
  resetView();
  myName = name || '나';
  setCharacterImage(images.idle, images.idle);
  inputBox.classList.remove('hidden');
  textInput.focus();
});

// ----- 본체가 "메시지 왔어!" 라고 했을 때 -----
window.buddy.onShowMessage(({ sender, content, images, sound }) => {
  resetView();
  if (sound) playChime(); // config.json 의 sound 가 true 일 때만 소리를 내요
  setCharacterImage(images.talk, images.idle); // 말할 때 그림(talk.png)으로 바꿔요.
  // textContent를 쓰면 내용에 <태그>가 있어도 그냥 글자로만 보여서 안전해요.
  bubbleName.textContent = sender;
  bubbleText.textContent = content;
  bubble.classList.remove('hidden');
  startHop(); // 반갑게 폴짝폴짝! (내가 말할 때(입력창)는 뛰지 않아요)
});

// ----- 본체가 "이름 물어봐!" 라고 했을 때 -----
window.buddy.onShowName(({ images, currentName }) => {
  resetView();
  askingName = true;
  setInputMode(NAME_INPUT);
  setCharacterImage(images.talk, images.idle);
  bubbleName.textContent = currentName ? '이름 바꾸기' : '처음 만났네!';
  bubbleText.textContent = currentName ? '새 이름을 알려줘 (Esc 취소)' : '이름을 알려줘';
  bubble.classList.remove('hidden');
  inputBox.classList.remove('hidden');
  textInput.value = currentName || '';
  textInput.focus();
  textInput.select(); // 바로 새 이름을 치면 예전 이름이 지워져요
});

// 이름 칸에서 Enter 를 눌렀을 때
function submitName() {
  const name = textInput.value.trim();
  if (!name) return;
  inputLocked = true;
  window.buddy.saveName(name).then((result) => {
    if (result && result.ok) {
      askingName = false;
      myName = result.name;
      inputBox.classList.add('hidden');
      bubbleName.textContent = result.name;
    } else {
      inputLocked = false;
    }
    bubbleText.textContent = (result && result.text) || '저장하지 못했어. 다시 해줘';
    bubble.classList.remove('hidden');
  });
}

window.buddy.onReset(resetView);

// ----- 입력창 키 처리 -----
textInput.addEventListener('keydown', (e) => {
  // 한글은 "조합 중"일 때 Enter를 누르면 마지막 글자가 두 번 보내지는 문제가 생겨요.
  // 그래서 조합 중(isComposing)일 때는 Enter/Esc를 무시해요.
  if (e.isComposing || e.keyCode === 229) return;

  if (e.key === 'Enter') {
    e.preventDefault();
    if (inputLocked) return;
    if (askingName) return submitName();
    const text = textInput.value.trim();
    if (!text) return;
    inputLocked = true; // 답이 올 때까지 또 보내지 못하게 잠가요
    // 본체가 서버로 보내고 결과를 알려줘요: { ok: true } 또는 { ok: false, text: 못 보낸 이유 }
    const sentFrom = screenNumber;
    window.buddy.sendMessage(text).then((result) => {
      if (sentFrom !== screenNumber) return; // 그 사이에 화면이 바뀌었어요
      if (result && result.ok) {
        // 입력창을 내 말풍선으로 바꿔서 "보냈어요"를 보여줘요. (3초 뒤 본체가 캐릭터를 숨겨요)
        inputBox.classList.add('hidden');
        bubbleName.textContent = myName;
        bubbleText.textContent = text;
        bubble.classList.remove('hidden');
      } else {
        // 못 보냈어요. 몰래 사라지지 않게 이유를 말풍선으로 보여주고,
        // 입력한 글은 그대로 남겨둬요. (연결되면 Enter 를 다시 누르면 돼요)
        inputLocked = false;
        bubbleName.textContent = '못 보냈어요';
        bubbleText.textContent = (result && result.text) || '아직 연결 중이라 못 보냈어';
        bubble.classList.remove('hidden');
        textInput.focus();
      }
    });
  } else if (e.key === 'Escape') {
    e.preventDefault();
    window.buddy.cancelInput();
  }
});

// ----- 말풍선을 클릭하면 사라져요 -----
bubble.addEventListener('click', () => {
  if (askingName) return textInput.focus(); // 이름을 묻는 말풍선은 클릭해도 안 사라져요
  // 입력창이 열려 있는 채로 "못 보냈어요" 말풍선이 떠 있을 때는, 말풍선만 닫고 입력은 계속하게 해요.
  if (!inputBox.classList.contains('hidden')) {
    bubble.classList.add('hidden');
    textInput.focus();
    return;
  }
  window.buddy.dismissBubble();
});

// 다시 글을 쓰기 시작하면 "못 보냈어요" 말풍선은 치워요.
textInput.addEventListener('input', () => {
  if (!askingName && !inputBox.classList.contains('hidden')) bubble.classList.add('hidden');
});
