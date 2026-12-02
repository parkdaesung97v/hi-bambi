; 설치 파일(NSIS)에 덧붙이는 설정이에요. electron-builder 가 build 폴더에서 자동으로 읽어요.
; 프로그램을 제거할 때, 프로그램이 등록해 둔 "컴퓨터 켤 때 자동 실행"도 같이 지워요.
; (새 버전으로 덮어 설치할 때는 지우지 않아요)
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.desktopbuddy.app"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "com.desktopbuddy.app"
  ${endIf}
!macroend
