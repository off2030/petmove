# User's Chrome on Windows

**Philippine SPSIC work uses browser-only control.** Follow the [Philippine control boundary](../../../../docs/work-management/operations.md#필리핀-담당-상시-업무); the Windows Computer Use fallback below does not apply to that work. Missing browser tools are a connection blocker, not permission to control the whole desktop.

Use an existing authenticated Chrome session for inspection-provider checks. Browser inventory and Windows app inventory are separate: `cua_repl` may list only the in-app browser and MCP Apps, or return `Browser is not available: chrome`, while the desktop Chrome remains accessible.

Prefer the Chrome extension connection and the returned `profileName: 펫무브`. A Chrome profile choice is not a provider login and does not require a password. Do not launch a new generic Chrome/profile-picker window when the required authenticated profile is already connected. If the extension is not connected, explain the missing connection and ask for `@Chrome` rather than repeatedly trying the same failing Windows capture.

After binding Chrome, name the session before claiming/opening tabs. `tabs.list()` only lists agent-owned tabs: an empty result does not mean the user's tabs are absent. Inspect `user.openTabs()`, choose the observed task-relevant tab and use `user.claimTab(...)`; use `tabs.get(...)` only for tabs the session already owns. Preserve an existing filled draft instead of navigating or reloading it.

Changing extension file access can restart its connection. If the selected browser is explicitly unavailable, read the browser troubleshooting documentation and refresh inventory. Rebind the actual returned browser and reclaim the draft. Do not hardcode IDs or reselect a browser merely for an empty tab list.

When the user mentions `@Chrome`, select that browser with `cua.getBrowser({id:'chrome'})` and follow its returned documentation. This route was verified on 2026-10-02 after the user explicitly mentioned Chrome: the extension browser became available, and both KRSL and eminwon logins succeeded by clicking the login button with saved credentials. Reuse the selected browser binding; do not hardcode its numeric ID. If no agent tabs exist, create tabs in that browser or inspect its user-owned tabs. Prefer this working browser route over Windows automation.

Windows Computer Use may stop with `could not determine the current browser URL ... to enforce policy` even when it can list a Chrome window. Window discovery alone does not prove page access. Obey that stop and explain the blocker; do not repeatedly retry the same blocked window capture or describe Chrome itself as unavailable. A user-provided `@Chrome` connection is the verified browser route for this situation.

When browser access does not expose Chrome:

1. Read the available `computer-use:computer-use` skill and its `docs/guidance.md`, `docs/api.md`, and `docs/confirmations.md`. Follow their current interaction and recovery rules.
2. Discover `mcp__node_repl__js` from the available tool metadata if deferred. In its persistent JavaScript session initialize the bundled runtime:

   ```js
   if (!globalThis.sky) {
     const { sky } = await import('@oai/sky');
     globalThis.sky = sky;
   }
   ```

3. Call `sky.list_apps()` and select the Google Chrome app and task-relevant window from the returned objects. Never hardcode window IDs. If Chrome has no open window, launch the returned app ID and refresh the inventory.
4. Use `sky.get_window_state` to inspect the selected Chrome window, then use the documented `sky` UI methods to navigate and read provider pages. Preserve the existing profile and saved login session. Keep forms unchanged for verification; for an explicitly authorized application, follow `application.md`.
5. Do not report Chrome as unavailable merely because browser inventory omitted it. Report a blocker only after the available Windows route and its documented recovery have failed, or a human-only login step blocks progress. State the actual error or human action needed.

This route was verified on 2026-10-02: `@oai/sky` imported successfully and `sky.list_apps()` returned a running Google Chrome window titled `펫무브워크 - Chrome`, despite Chrome being unavailable through `cua_repl` browser access. This verifies window discovery; provider login and application checks still require reading their pages.

## 입력·첨부·다운로드 확인

FedEx에서 DOM 입력값만 바뀌고 저장 후 이전 값으로 돌아오면 같은 채우기를 반복하지 않는다. 현재 화면을 읽고 지원되는 실제 키 입력·붙여넣기로 입력한 뒤 화면의 추가/업데이트 버튼을 누른다. 저장 화면을 다시 열어 품목 설명·선택값이 유지되는지 확인하며 공용 템플릿 업데이트 선택은 별도 지시가 없으면 해제한다.

파일 업로드는 문서화된 file chooser를 먼저 사용한다. 보이는 업로드 버튼의 DOM 클릭이 선택창을 열지 않으면 새 화면을 확인하고 같은 버튼의 접근성 요소 또는 현재 스크린샷 좌표로 실제 클릭을 시도한다. 숨은 파일 입력을 강제로 보이게 하거나 페이지 스크립트로 파일을 주입하지 않는다. 실제 권한 오류가 있으면 도구 지침에 따라 해당 권한 문제만 안내하고, 첨부 후 파일명과 올바른 첨부 구역을 확인한다.

다운로드 이벤트 대기 시간 초과만으로 파일 생성 실패를 단정하지 않는다. 현재 페이지와 실제 다운로드 폴더에서 방금 생성된 대상 파일을 확인한다. 이미 받은 파일이면 대상·생성 시각·내용을 대조해 사용하고 같은 생성·다운로드 동작을 반복하지 않는다. 기관·메일 링크는 실제 관찰한 주소를 사용하며 다른 호스트나 쿼리를 추측해 순회하지 않는다.

## 주소 검색 팝업 입력이 멈출 때

KRSL의 `Kakao Postcode Service`와 APQA의 주소 검색 팝업에 적용한다. 사용자는 검사 신청 중 주소 검색 팝업을 **항상 일반 Chrome 창으로 옮겨 진행**하도록 상시 지시했다. 해당 주소 검색 탭의 일반 창 이동과 전면 전환은 별도 확인 없이 수행한다. 다른 탭의 이동·정리까지 허용한 지시로 확대하지 않는다.

본문은 정상인데 주소 검색 팝업만 DOM 조회가 되고 클릭·키 입력·화면 캡처가 시간 초과되면, 같은 입력을 반복하거나 전체 Chrome 연결 실패로 보고하지 않는다. 읽기 전용 우편번호 속성을 변경하거나 주소 검색 결과를 임의 주입하지 않는다.

1. 현재 팝업과 원래 수정 화면의 실제 탭 ID·창 ID를 확인한다. 기존 수정 화면과 작성값을 보존한다.
2. 현재 브라우저 관리 기능 문서를 읽고, 위 상시 지시를 해당 주소 검색 탭 이동의 명시적 사용자 요청으로 적용한다. 같은 이동 허용을 매번 다시 묻지 않는다.
3. 검증된 방법은 기존 주소 검색 탭을 `management.windows.create({tabId: 실제_팝업_ID})`로 **새 일반 창으로 이동**하고 그 창을 전면으로 가져오는 것이다. 기존 탭을 이동하므로 주소 검색의 원래 입력 화면 연결을 유지한다. 당시 `tabs.update({active:true})`는 지원되지 않았고, 원래 창 전면 전환·단축키·연결 핸들 초기화만으로는 해결되지 않았다. 미지원 API를 반복하거나 Windows URL 정책 중단을 우회하지 않는다.
4. 이동 후 정상 주소 검색에서 우편번호와 도로명을 대조해 선택한다. 팝업이 닫힌 직후에는 원래 화면 값 반영이 조금 늦을 수 있으므로, 우편번호가 실제 채워졌는지 재조회한 뒤 저장한다. 첫 조회가 공란이라는 이유로 주소 선택을 반복하지 않는다.
5. 수정 저장 후 해당 접수번호의 수정 화면을 다시 열어 우편번호를 확인한다. 기존 한글·영문 주소, 동/호, 소유주·동물·백신 정보 등 다른 값이 달라지지 않았는지 대조한다. 이 경로는 네 건에서 실제 저장·재조회로 확인했다.

일반 창으로 이동한 팝업은 주소 선택 후 자동으로 닫혔다. 사용자가 원하면 창·탭 배치는 원래 위치로 되돌릴 수 있음을 알린다. 이 복구 절차는 신청·결제·추가 데이터 변경 권한을 확대하지 않는다.
