// 작업 패널(panel.html)은 크롬 오른쪽 사이드 패널로 연다: 툴바의 확장 아이콘을 누르거나, 상품 수정 화면 왼쪽 아래 버튼을 눌렀을 때.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg && msg.type === 'open-panel' && sender.tab) {
    chrome.sidePanel.open({ tabId: sender.tab.id }).catch(() => {});
  }
});
