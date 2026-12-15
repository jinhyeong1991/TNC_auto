# 개발 메모 (다음 단계용)

## 관리자 goods_input.php (devadmin.tncrental.co.kr) — 2026-11-03 확인
- 폼 `document.modifyForm`. 가전종합 분류 `goods_all_cate1`(CA0001 정수기, CA0003 주방가전 …) / `goods_all_cate2`(냉장고 CA0022 …)
- 단독몰: 라디오 `goods_one_brand`(sk/lg/coway/cuckoo/cesco/wells) + `goods_<brand>_cate1/2` (LG: CA0115 주방가전 > CA0265 냉장고)
- 필터 값 칸(텍스트): `goods_filter`, `goods_filter2`(가전종합 1·2차), `goods_filter_one`, `goods_filter_one2`(단독몰 1·2차)
- 필터 선택지 = 팝업 HTML을 fetch 해서 읽음
  - 가전종합: `goods_filter.php?goods=<코드>&depth=<1|2>&all1=<cate1>&all2=<cate2>`
  - 단독몰: `goods_filter_one.php?goods=<코드>&depth=<1|2>&one1=<brand cate1>&one2=<brand cate2>`
  - `#ncp_tbl tr` 마다 th=그룹(브랜드/용량/타입/월렌탈료…), `input[name='goods_filter[]']` value 예 `*LG전자*`
  - 팝업 저장 = 체크한 value 를 ", " 로 이어 앞에 공백 하나 붙여 해당 칸에 넣음 (" *LG전자*, *601~900L*")
  - 예) 주방가전>냉장고 2차: 브랜드 / 용량(~100L,101~300L,301~600L,601~900L,901L~) / 타입. 단독몰 LG 냉장고 1·2차: 월렌탈료(1~2만원 … 10만원 이상)
- 모델명 `goods_modelname`, 렌탈사 `goods_rental`(RN000006)/`goods_rental_name`(LG전자), 브랜드 select `goods_brand`(1002), 스펙 `spec_03`~`spec_37`

## LG전자 추가안내정보 양식 (다른 브랜드는 형식이 다름)
```
총 케어솔루션 요금 3,592,800원 (6년약정기준/12개월 방문 기준)
- 대표요금제 기준이며 요금제에 따라 케어솔루션 총비용이 다를 수 있음
- 6년동안 무상 A/S(계약기간 내)
- 초기 구입비용 0원(60개월 분할납부)

※총 계약기간 동안 상품의 소유권은 'LG전자'에게 있습니다.
※분실료 기준 : 상품판매가-{(상품판매가÷60개월)×사용개월수},
파손의 경우 분실료의 50%
※의무 사용기간 내에 해지 시 위약금 등 비용이 발생할 수 있으며
의무 사용기간이 경과하였더라도, 계약기간 이내에 해지할 경우
철거료 등 부대비용이 일부 발생할 수 있습니다.
※제휴카드의 전월 실적에 따라 월 케어솔루션 요금이 청구할인됩니다.
```
- 총요금 = 72개월 요금 × 72 (TNC LG전자 렌탈료 검수 확장과 같은 규칙), 방문주기는 상품명 끝 괄호와 맞춤.

## LG 상세페이지
- 오픈마켓 콘텐츠 배포 게시판 https://www.lge.co.kr/lgekor/lgeit/main.do (로그인 필요 — 사용자가 직접 로그인, 확장은 로그인된 쿠키 사용. 비밀번호를 코드에 넣지 않음)
