# 펫무브 업무 스킬

## 업무 분류와 공통 기준

업무는 **앱·웹·홈페이지 개발/관리**, **콘텐츠**, **펫무브워크 실무**의 세 영역으로 분류한다. [업무 운영 구조](docs/work-management/README.md)를 읽고 해당 영역의 지침과 필요한 스킬만 적용한다. 펫무브 홈페이지 제작·디자인·기능·운영 관리는 개발 영역에 포함한다. 실제 고객 케이스의 검사·신고·서류 처리는 실무 영역이며, 그 기능 자체의 개발·오류 수정은 개발 영역이다.

**검사·신고의 공식 상태는 펫무브워크의 실제 저장값을 유일한 기준으로 한다.** 별도 작업표·채팅·Drive 이력에 독립적인 검사/수입/수출 상태를 만들어 운영하지 않는다. 보조 기록은 남은 할 일·자료/기관 회신 대기 사유·기한·실행 근거·재개 위치를 설명한다. 실행 전 현재 상태를 직접 읽고, 위임된 범위의 변경 후에는 저장 결과를 재조회한다. 외부 처리 결과와 펫무브워크 저장 상태가 다르면 불일치와 미반영 사유를 보고하고, 보조 기록만 완료로 바꾸어 덮지 않는다. 구체적인 케이스 실행과 상태 반영은 [실무 지침](docs/work-management/operations.md)을 따른다. 이 구조화는 기존 제출·발송·데이터 변경 권한을 확대하지 않는다.

## 업무별 스킬

이 저장소의 펫무브 업무 지침은 `.agents/skills/`에서 관리한다. 관련 업무를 요청받으면 해당 `SKILL.md`와 필요한 참조 문서를 읽는다.

실무 개별 업무와 담당 채팅은 아래 네 가지로 나눈다. 권한·공식 상태·보고 기준은 공통 [실무 지침](docs/work-management/operations.md)을 공유한다.

| 담당 | 범위·진입 문서 | 기본 스킬 |
| --- | --- | --- |
| 1. 검사 | 검사 의뢰·기관 진행·결과 확인·결과 안내·검사비. [검사](docs/work-management/inspection.md) | `.agents/skills/petmove-inspection-check/SKILL.md` |
| 2. 일본 수입신고 | 일본 수입·수출·변경신청·검역소 회신·Form AC. [일본](docs/work-management/japan.md) | `.agents/skills/petmove-japan-naccs/SKILL.md` |
| 3. 서류 및 기타 | 자료 보관·정보 입력·일반 서류·내원 안내·기타 실무. [서류](docs/work-management/documents.md) | `.agents/skills/petmove-documents/SKILL.md` |
| 4. 필리핀 수입허가증 | 필리핀 SPSIC 신청 요건·신청·승인 확인. [필리핀](docs/work-management/philippines.md) | `.agents/skills/petmove-philippines-import/SKILL.md` |

정기 점검도 각 담당이 `petmove-daily-review`의 `inspection`·`japan`·`documents`·`philippines` 범위로 자기 담당 전체를 대조한다. 기존 세 예약은 업무 PC에서 월·화·수·금·토 10:30, 필리핀은 목·일을 포함해 매일 10:30에 시작한다. 이전 통합 예약은 중지하며 명시적 수동 전체 점검에는 `--scope all`을 사용한다. 담당 분리 자체는 신청·발송·결제 권한을 만들지 않으며, 실제 실행은 공통 실무 지침에 명시된 담당별 상시 위임과 사용자 개별 지시를 따른다.

- 고객 문의를 네이버 블로그 초안으로 작성: `.agents/skills/petmove-naver-post/SKILL.md`
- 내원 동물 사진으로 인스타그램 콘텐츠 작성·Meta 임시저장/지정 게시: `.agents/skills/petmove-instagram/SKILL.md`
- 정기 실무 점검·세 탭 전체 확인·보고 누락 검증: `.agents/skills/petmove-daily-review/SKILL.md`
- 일반 서류 준비·출력·내원 안내·기타 실무: `.agents/skills/petmove-documents/SKILL.md`
- 카카오톡에서 블로그용 문의를 선별해 로컬 텍스트로 저장: `.agents/skills/petmove-kakao-inquiries/SKILL.md`
- 카카오톡 수신 서류 대조·다운로드·보관 및 요청한 칩·접종·항체검사 정보 입력: `.agents/skills/petmove-kakao-documents/SKILL.md`
- 검사결과 확인·기존 카카오 고객 채팅방 안내문/결과지 발송·재확인: `.agents/skills/petmove-kakao-results/SKILL.md`
- 일본 NACCS 수입 사전신고·수입검사·수출검역·신고 수정: `.agents/skills/petmove-japan-naccs/SKILL.md`
- 필리핀 SPSIC 수입허가증 신청·승인 확인: `.agents/skills/petmove-philippines-import/SKILL.md`
- 검사기관 신청 대조·검사 신청: `.agents/skills/petmove-inspection-check/SKILL.md`
- 캔자스 KSVDL 검사비 결제: `.agents/skills/petmove-ksvdl-payment/SKILL.md`

같은 이름의 개인 스킬이 있으면 이 저장소의 버전을 사용한다. 펫무브 업무 스킬 수정도 저장소 버전에 반영하여 Git으로 공유한다. 확인·초안 요청을 신청 제출 권한으로 해석하지 말고 각 스킬의 업무 범위를 따른다.

정기 실무 점검은 `scripts/daily-review.mjs`의 `--scope <담당>`으로 담당 전체 대상 대조·필수 보고 검증을 통과해야 완료다(실제 명령은 담당별 검증 절차 참조). 서류 담당은 Work 서류 탭을 바탕으로 내원 7일 전부터 당일까지 준비 미완료를 매일 경고·보고하고 출국 2주 전 미예약 안내를 관리한다. 각 담당의 경고·중단된 지시가 빠지면 완료하지 않는다. 공통 권한과 보고 기준은 `docs/work-management/operations.md` 한 곳에서 관리하고, 스킬·인계 문서에 날짜별 예외를 덧붙여 중복 규칙을 만들지 않는다.

검사 조회는 저장소 루트에서 `node scripts/inspection-lookup.mjs <동물이름>`으로 실행한다. 체크아웃 위치를 `C:\dev\petmove`로 고정하지 않는다. 이 스크립트의 데이터베이스 조회는 읽기 전용으로 유지한다.

펫무브 업무의 고객·동물·여행·검사·신고 내역과 상태는 브라우저 화면 대신 구성된 데이터베이스·조회 스크립트·연결 도구로 직접 조회하는 것을 기본으로 한다. 조회는 읽기 전용으로 수행하고, Git의 코드나 예시 데이터를 실제 운영 기록으로 취급하지 않는다. 직접 조회 경로가 없거나 실패하면 그 사유를 알리고 필요한 범위에서 브라우저로 확인한다. 외부 기관 신청, 화면 조작, 저장 결과의 화면 확인 등에는 해당 스킬에 따라 브라우저를 사용한다. 조회 지시는 데이터 변경이나 신청 제출 권한을 포함하지 않는다.

다른 PC에서는 저장소를 pull한 뒤 이 저장소를 Codex 프로젝트로 연다. 스킬이 표시되지 않으면 Codex를 재시작한다. Node.js와 프로젝트 의존성, Chrome 연결 및 기관 로그인은 각 PC에서 준비한다. 검사 조회용 환경변수는 기존 스크립트가 읽는 `.env.local` 또는 프로세스 환경변수로 별도 설정한다. 비밀키, 로그인 정보, 고객 첨부파일은 스킬에 넣거나 Git에 추가하지 않는다.
