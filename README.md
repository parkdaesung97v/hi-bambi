# 하이밤비
메시지가 오면 화면 위에 캐릭터가 나타나 알려주는 윈도우용 데스크톱 메신저입니다.

## 만든 이유
친구들이 같이 게임하자고 카톡을 보내도, 유튜브를 전체 화면으로 보거나 창을 여러 개 띄워 두면 알림을 못 보고 지나쳐서 같이 못 하는 일이 많았습니다. 다른 일을 하고 있어도 메시지를 알아차릴 수 있도록 화면 위에 캐릭터가 나타나는 메신저를 만들었습니다.

## 실제 사용
여자친구와 둘이 설치해서 사용하고 있습니다. 현재 버전은 0.5.0입니다.

## 사용하면서 고친 것
- 지난 메시지 보기: 말풍선을 놓쳤을 때 다시 확인할 수 있도록 추가했습니다. 실제 사용자의 요청으로 만든 기능입니다.
- 놓친 메시지 다시 받기: 처음 사용한 Render 무료 서버에서는 서버가 중단되면 메시지 기록이 남지 않아, 프로그램이 꺼져 있는 동안 온 메시지를 나중에 받을 수 없었습니다. 서버를 Cloudflare Workers와 Durable Objects로 옮기고, 메시지를 저장한 뒤 프로그램을 다시 켤 때 받지 못한 메시지를 가져오도록 수정했습니다.
- 연결 오류 표시: 방 비밀번호가 틀렸을 때도 "연결 중"으로만 표시되던 문제를 고쳐, 서버에서 알려주는 연결 거절 이유를 화면에 표시하도록 했습니다.

## 사용 기술
Electron, JavaScript, WebSocket, Cloudflare Workers, Durable Objects, electron-builder

## 개발 방식
AI 도구인 Claude Code를 활용해 만들었습니다. 저는 만들 기능과 동작 조건을 정하고, 코드는 AI가 작성하도록 했습니다. 이후 직접 설치해 사용하면서 문제를 확인하고 수정할 부분을 요청했습니다.
캐릭터 그림은 저작권 문제로 저장소에 포함하지 않았습니다.

## 화면
![메시지를 받았을 때](docs/images/message-bubble.png)

예시 화면 (임시 캐릭터 그림)

![지난 메시지 보기 창](docs/images/message-history.png)

예시 화면 (임시 캐릭터 그림)

## 주요 기능

- 말 걸고 받기 (캐릭터와 말풍선, 알림음, 폴짝 뛰기)
- **밀린 메시지 받기**: 꺼져 있는 동안 온 말은 다음에 켤 때 받아요. 1개면 그 말이 말풍선으로, 2개 이상이면 "자리 비운 사이에 메시지 N개 왔어"가 한 번 떠요.
- **지난 메시지 보기**: 트레이 메뉴에서 열어요. 최신 것이 맨 위이고, 100개씩 "이전 기록 더 보기"로 이어 봐요.
- **날짜 고르기**: 지난 메시지 창 위에서 날짜를 골라 봐요. 그날 기록이 없으면 가장 가까운 날짜를 알려줘요. "최신으로"를 누르면 돌아와요.
- 안 읽은 메시지 표시: 트레이 아이콘에 빨간 점, 마우스를 올리면 개수
- 방해 금지, 이름 바꾸기, 컴퓨터 켤 때 자동 실행

## 개발자용 안내

### 처음 받아서 실행할 때

저장소에는 설정 파일과 캐릭터 그림이 없어요. PowerShell에서 차례로 실행해요. (서버는 따로 필요해요. 서버 코드 저장소는 비공개예요.)

```powershell
npm install
```

```powershell
Copy-Item config.example.json config.json
```

```powershell
npm run make-images
```

`config.json` 의 `serverUrl` 과 `roomKey` 를 내 서버 값으로 바꾼 뒤 `npm start` 로 켜요.
`npm run make-images` 는 임시 분홍 그림을 만들어요. 이미 내 그림이 있으면 덮어쓰니 실행하지 마세요.

### 개발용으로 실행하기

1. [Node.js](https://nodejs.org) 를 설치해요. (이미 있으면 건너뛰기)
2. 프로젝트 폴더에서 PowerShell을 열고 처음 한 번만:

   ```powershell
   npm install
   ```

3. 설치한 하이밤비를 트레이에서 "종료"한 뒤 실행해요. (둘은 같은 설정 폴더를 써요)

   ```powershell
   npm start
   ```

### 서버

- 지금 서버는 **Cloudflare Workers + Durable Objects** (무료 플랜)예요. 서버 코드는 비공개 저장소에 있어요.
- 서버는 메시지에 번호와 시간을 붙여 **저장해요.** 암호화한 비밀 대화는 아니에요.
- 방 비밀번호는 Cloudflare 의 secret `ROOM_KEY` 에 있어요. 코드와 GitHub 에는 넣지 않아요.
- 예전 Render 서버 주소가 설정에 남아 있으면, 새 설치 파일로 덮어 설치했을 때 새 주소로 자동으로 바뀌어요.

### 설치해서 쓰기

설치 파일(`DesktopBuddy-Setup-0.5.0.exe`)을 실행하면 돼요. 쓰는 방법은 [docs/친구용-설치안내.md](docs/친구용-설치안내.md) 를 보세요.

### 설치 파일 만들기

```powershell
npm run dist
```

`dist` 폴더에 `DesktopBuddy-Setup-버전.exe` 가 생겨요. (지난 설치 파일들은 `dist\release-버전` 폴더에 모아 뒀어요)
프로젝트의 `config.json` 에 있는 서버 주소와 방 비밀번호가 **설치 파일 안에 들어가니**, 믿는 사람에게만 직접 주세요.
`dist` 폴더는 git 에 올리지 않아요.

### 설정 파일과 기록이 있는 곳

모두 **`%APPDATA%\DesktopBuddy`** 폴더에 있어요. (`npm start` 도 같아요)

| 파일 | 내용 |
|---|---|
| `config.json` | 설정 |
| `history\2026-12.json` 처럼 | 지난 메시지 기록 (한 달에 파일 하나) |
| `read-state.json` | 어디까지 읽었는지 |
| `sync-state.json` | 서버에서 처음 전부 받기를 했는지 |

#### config.json

처음 켤 때 자동으로 만들어져요. 고쳐서 저장한 뒤 프로그램을 껐다가 다시 켜세요.
(프로젝트 폴더의 `config.json` 은 처음 만들 때 가져갈 기본값이에요. 이름은 가져가지 않아요.)

```json
{
  "myName": "",
  "hotkey": "Ctrl+Alt+B",
  "bubbleSeconds": 5,
  "sound": true,
  "serverUrl": "wss://...",
  "roomKey": "...",
  "autoStart": true
}
```

- `myName` : 내 이름 (비어 있으면 켤 때 물어봐요. 트레이의 "내 이름 바꾸기"로도 바꿔요)
- `serverUrl`, `roomKey` : 서버 주소와 방 비밀번호
- `autoStart` : 컴퓨터 켤 때 자동 실행 (설치한 프로그램에서만)
- `hotkey` : 캐릭터를 부르는 단축키 (예: `Ctrl+Shift+M`)
- `bubbleSeconds` : 받은 메시지 말풍선이 떠 있는 시간(초)
- `sound` : 알림음. `true` 면 켜짐, `false` 면 꺼짐 (방해 금지 중에는 항상 소리가 안 나요)

**이름 주의:** "내가 보낸 말"은 이름으로 구별해요. 사람마다 다른 이름을 쓰고, 컴퓨터를 바꾸면 전에 쓰던 이름을 똑같이 쓰세요.

### 캐릭터 그림 바꾸기

`assets/character/` 폴더 안의 파일을 **같은 이름으로** 덮어써요.

- `idle.png` : 평소 모습 (꼭 필요해요)
- `talk.png` : 말할 때 모습 (없으면 `idle.png` 를 대신 써요)

배경이 투명한 정사각형 PNG(예: 256×256)가 가장 잘 맞아요. `npm start` 로 켠 경우에는 다음 메시지부터 새 그림이 적용되고, 설치한 프로그램에는 설치 파일을 다시 만들어 설치해야 반영돼요.

`npm run make-images` 는 임시 분홍 그림을 만들면서 **지금 그림을 덮어써요.** 진짜 그림이 있으면 실행하지 마세요.

### 파일 설명

| 파일 | 역할 |
|---|---|
| `main.js` | 프로그램 본체. 트레이, 캐릭터 창, 단축키, 메시지 처리 |
| `network.js` | 서버 연결, 보내기, 밀린 메시지 받기, 다시 연결 |
| `config-store.js` | 설정 파일 읽고 저장하기 |
| `history-store.js` | 지난 메시지 기록 저장하고 읽기 |
| `history-window.js`, `history-preload.js` | "지난 메시지 보기" 창 |
| `preload.js` | 캐릭터 화면과 본체 사이의 안전한 연결 통로 |
| `renderer/index.html`, `style.css`, `renderer.js` | 캐릭터 창 화면 |
| `renderer/history.html`, `history.css`, `history.js` | 지난 메시지 창 화면 |
| `tools/make-build-files.js` | 설치 파일에 넣을 아이콘과 기본 설정 만들기 |
| `tools/make-placeholder-images.js` | 임시 캐릭터 그림 만들기 |
| `build/installer.nsh` | 제거할 때 자동 실행 등록도 지우기 |
| `docs/` | 안내문과 검사 결과 |
