# Inspection provider procedures

## Provider mapping

- `APQA SEOUL`, `APQA EU`, and `APQA HQ`: 농림축산검역본부 eminwon at `https://eminwon.qia.go.kr`. The provider list does not distinguish SEOUL, EU, and HQ; the verification procedure is identical.
- `KRSL`: 코미팜 광견병항체검사 at `https://krsl.komipharm.co.kr/main.asp`.
- `KSVDL` and `KSVDL-R`: KSVDL FAVN PDF application.

## APQA / eminwon

2026-10-28 최신 자동 선택 지시: 로잔동물의료센터의 하와이 광견병 항체검사는 APQA 국가별 규칙에서 제외하고 **나머지 국가 기본값 KRSL**로 분류한다. 실제 조직 설정에 반영·재조회했다. 기존 개별 검사 기록에 저장된 기관은 이 자동 선택 설정 변경만으로 수정하지 않는다. 아래 APQA 결과지 인정에 관한 사용자 설명은 자동 선택 기관을 APQA로 되돌리는 지시가 아니다.

2026-10-28 사용자 확인: 하와이행도 APQA 검사결과지로 진행한다. 이 사용자의 신청 업무에서는 Work에 지정된 APQA를 유지하고, 하와이 웹페이지의 검사기관 열거에 APQA가 없다는 이유만으로 부적합으로 단정하거나 해외 검사실로 변경을 요구하지 않는다. 이는 사용자가 확인한 업무 기준이며 공식 사이트의 인정 목록이 갱신되었다는 뜻은 아니다. 상대국은 실제 화면의 **하와이** 항목을 찾아 선택한다. 미국·다른 국가로 대체하거나 readonly 국가 코드/영문명을 주입하지 않는다. 검색에 없으면 정상 기관/국가 선택 경로와 계정 설정을 확인하고, 끝내 선택할 수 없으면 실제 화면의 제약을 보고한다.

Open eminwon in the user's Chrome and enter through the **광견병 항체검사** menu at `https://eminwon.qia.go.kr/eminwon/rabies`. Do not use the general 검역본부 민원신청시스템. Use the saved ID and password by clicking the login button only. Open **광견병 항체검사 신청** and locate the corresponding application. Compare its displayed application information with PETMOVE Work. Remain read-only and do not submit, alter, cancel, or pay for anything.

## VBDDL / 뉴질랜드 IHS 2026

Work의 현재 `뉴질랜드`가 신규정이며 `뉴질랜드(구)`는 과거 여행 보존용이다. 새 검사의뢰는 공식 NCSU August 2026 양식을 사용한다. 신규정 개의 기본 의뢰는 Babesia gibsoni 항체(8352015, ELISA)와 Babesia PCR(8353005), Leishmania 항체(8352021, IFA), SNAP4Dx Plus(8354001, 심장사상충 항원) 네 항목이다. 혈청과 EDTA 전혈을 준비하고 실제 기관별 채혈일을 사용한다. 채혈일이 없으면 내원일이나 다른 기관 날짜로 대체하지 않는다. 검사의뢰 선택은 결과 음성·건강상태 확인이 아니다.

중성화 여부와 렙토스피라 경로를 확인한 뒤 의뢰서를 묶는다. 중성화견+독시사이클린 경로는 VBDDL만, 미중성화견은 브루셀라, MAT 경로는 Canicola MAT의 APQA HQ 의뢰서를 추가한다. 경로가 없으면 자동 선택하지 않는다. 실제 검사기관·회차·일정 저장값은 양식 수정만으로 변경하지 않는다.

공식 근거: [NCSU 검사 안내](https://cvm.ncsu.edu/vbddl-diagnostic-testing-guide/), [MPI IHS 2026](https://www.mpi.govt.nz/dmsdocument/71909/direct). 시료 종류·검사법·인정 조건은 의뢰 시 최신 원문을 대조한다. 중성화 증명서와 독시사이클린 처방/실제 투약 증빙은 검사결과와 구분한다.

## KRSL / Komipharm

1. Open the KRSL site in the user's Chrome and click the login button using the browser-saved credentials.
2. Go to 마이페이지, then **저장된 리스트** at `/common/receipt/list.asp`. This is the pending list for new applications not yet received or paid. Do not use **검사내역**, which contains historical completed inspections.
3. Search using the animal's English name, such as `MONG`.
4. Open the row's right-side **수정** button. The receipt-number view at `receipt/view.asp` omits the blood collection date and is not sufficient for verification.
5. Read the full input form, including 채혈일/혈액채취일, and compare it with PETMOVE Work.
6. Do not click any save, update/submit, delete, payment, or formal-receipt button. Leave the form unchanged.

## KSVDL / KSVDL-R

현재 Work의 보호자·동물·칩·검사 회차를 기준으로 **네이버메일의 기존 KSVDL 신청 메일과 결제 후 발급 메일**을 확인한다. 발급 메일에 첨부된 FAVN Submission PDF 원본을 내려받아 전체 페이지의 보호자·동물·칩·채혈일·종/품종·성별·나이·접종 이력·목적지·병원 정보를 대조한다. 사용자가 해당 원본을 이미 제공했다면 그 파일을 사용할 수 있으며, 네이버메일에서 확보할 수 있는 원본을 다시 첨부해 달라고 요구하지 않는다.

신청 시작 알림, 신청 저장 메일, 결제 확인, 발급 PDF는 구분한다. 메일의 수정·결제 상태 링크는 기존 신청 확인에 사용할 수 있으나 **수정 화면의 빈 표시만으로 발급 PDF의 누락을 단정하지 않는다.** 확인 요청에는 원본 수정·재제출·추가 결제를 하지 않는다. 기존 신청의 발급 원본을 끝내 확보하지 못했을 때만 확인 제한과 필요한 자료를 보고한다. Work에서 대체 신청서를 새로 생성하거나 무관한 Gmail/Notion을 탐색하지 않는다.

메일은 대상 소유주·신청번호로 찾고, 첨부 PDF의 동물·칩·채혈일로 현재 회차를 확정한다. 병원 고객번호, 신청 메일 번호, PDF의 RequestNo는 서로 다른 번호일 수 있으므로 같은 값이라고 가정하지 않는다. 양식에 없는 공동보호자·생년월일·제품/로트 칸을 누락으로 판정하거나 원본에 임의 추가하지 않는다. 실제 항목의 일치·차이와 확인하지 못한 범위를 구분해 보고한다.

검사비 결제 요청에는 현재 청구 근거와 승인 범위로 별도 [KSVDL 결제 스킬](../../petmove-ksvdl-payment/SKILL.md)을 적용한다.
