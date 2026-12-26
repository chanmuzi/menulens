/** order 네임스페이스 문구(한국어): 주문서 시트·OrderBar·QtyStepper·order.ts. 키는 ja/order.ts 와 같아야 한다 */
export const order = {
  /** 하단 바 */
  barTitle: (n: number) => `주문서 · ${n}개`,
  orderPhrase: '주문 문구',
  /** 시트 */
  title: '주문서',
  countSuffix: (n: number) => `${n}개`,
  clear: '비우기',
  photoN: (n: number) => `사진 ${n}`,
  total: '합계',
  excludeNoPrice: '(가격 미표기 제외)',
  showStaff: '직원에게 보여주세요',
  /** 직원에게 보여줄 문구(사진 원문) 복사. 원문 언어를 받는다 */
  copyPhrase: (src: 'ja' | 'ko'): string => (src === 'ja' ? '일본어 복사' : '한국어 복사'),
  showBig: '크게 보여주기',
  bigAria: '직원에게 보여주기',
  backFromBig: '돌아가기',
  /** 주문 문구의 뜻 줄: 목록 구분 부호와 맺음말. 원문 맺음말은 orderText.ts 의 JA_TAIL·KO_TAIL */
  frames: { sep: ',', tail: '부탁해요.' },
  /** 주문했어요 · 주문한 것(차수별 기록) */
  ordered: '주문했어요',
  orderedAria: '지금 담은 것을 주문한 것에 남기고 주문서 비우기',
  cartTitle: '이번에 담은 것',
  cartEmpty: '비었어요. 추가로 담으면 여기에 모여요.',
  history: '주문한 것',
  historyAll: '합친 것',
  roundN: (n: number) => `${n}차`,
  roundHead: (n: number, time: string) => `${n}차 · ${time}`,
  historyTotal: (count: number, sum: string) => `${count}개 · ${sum}`,
  historyView: '주문한 것 보기',
  addAgain: (label: string) => `${label} 다시 담기`,
  removeRound: '이 주문 지우기',
  removeRoundTitle: (n: number) => `${n}차 주문을 지울까요?`,
  removeRoundBody: '주문한 것에서만 빠져요. 이번에 담은 것은 그대로예요.',
  removeRoundConfirm: '지우기',
  barHistory: (n: number) => `주문한 것 · ${n}개`,
  ateBadge: (n: number) => `먹음 ×${n}`,
  /** 상세 시트의 한 개 주문 문구 뜻 */
  oneOrder: (tr: string) => `「${tr} 하나 주세요」`,
  /** 수량 스테퍼 aria */
  qtyGroup: (label: string) => `${label} 수량`,
  minusOne: (label: string) => `${label} 하나 빼기`,
  add: (label: string) => `${label} 담기`,
  plusOne: (label: string) => `${label} 하나 더`,
};
