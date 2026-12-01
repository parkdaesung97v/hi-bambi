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

// ----- 화면 비우기 -----
function resetView() {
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
window.buddy.onShowMessage(({ sender, content, images }) => {
  resetView();
  setCharacterImage(images.talk, images.idle); // 말할 때 그림(talk.png)으로 바꿔요.
  // textContent를 쓰면 내용에 <태그>가 있어도 그냥 글자로만 보여서 안전해요.
  bubbleName.textContent = sender;
  bubbleText.textContent = content;
  bubble.classList.remove('hidden');
});

window.buddy.onReset(resetView);

// ----- 입력창 키 처리 -----
textInput.addEventListener('keydown', (e) => {
  // 한글은 "조합 중"일 때 Enter를 누르면 마지막 글자가 두 번 보내지는 문제가 생겨요.
  // 그래서 조합 중(isComposing)일 때는 Enter/Esc를 무시해요.
  if (e.isComposing || e.keyCode === 229) return;

  if (e.key === 'Enter') {
    e.preventDefault();
    if (inputLocked) return;
    const text = textInput.value.trim();
    if (!text) return;
    inputLocked = true;
    window.buddy.sendMessage(text);
    // 입력창을 내 말풍선으로 바꿔서 "보냈어요"를 보여줘요. (3초 뒤 본체가 캐릭터를 숨겨요)
    inputBox.classList.add('hidden');
    bubbleName.textContent = myName;
    bubbleText.textContent = text;
    bubble.classList.remove('hidden');
  } else if (e.key === 'Escape') {
    e.preventDefault();
    window.buddy.cancelInput();
  }
});

// ----- 말풍선을 클릭하면 사라져요 -----
bubble.addEventListener('click', () => window.buddy.dismissBubble());
