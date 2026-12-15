// 상품 등록/수정(goods_input.php) 화면 왼쪽 아래에 버튼을 띄운다.
// 다른 TNC 확장 버튼(파랑 18px, 노랑 96px, 썸네일 174px) 바로 위 칸(bottom:252px)에 놓는다.
(() => {
  if (window.__tncAutoLauncher) return;
  window.__tncAutoLauncher = true;

  const style = document.createElement('style');
  style.textContent = `
  #tnc-auto-fab{position:fixed;left:18px;bottom:252px;width:64px;height:64px;margin:0;padding:0;border:0;border-radius:16px;background:#062b1c;box-shadow:0 0 0 2px #2ecc71,0 8px 22px rgba(46,204,113,.55);z-index:2147483000;cursor:pointer;transition:transform .15s,box-shadow .15s}
  #tnc-auto-fab:hover{transform:scale(1.08);box-shadow:0 0 0 2px #7be3a6,0 10px 26px rgba(46,204,113,.8)}
  #tnc-auto-fab img{width:100%;height:100%;display:block;border-radius:16px;pointer-events:none}
  #tnc-auto-fab span{position:absolute;left:0;right:0;bottom:-18px;font:bold 11px sans-serif;color:#1e8449;text-align:center}`;
  document.head.append(style);

  const btn = document.createElement('button');
  btn.id = 'tnc-auto-fab';
  btn.type = 'button';
  btn.title = 'TNC 자동상품등록 열기 (오른쪽 패널)';
  const img = document.createElement('img');
  img.src = chrome.runtime.getURL('icons/fab.png');
  img.alt = '자동상품등록';
  const tag = document.createElement('span');
  tag.textContent = '자동등록';
  btn.append(img, tag);
  btn.addEventListener('click', () => {
    try {
      chrome.runtime.sendMessage({ type: 'open-panel' });
    } catch (e) {
      alert('확장 프로그램이 새로 고쳐졌습니다. 이 페이지를 새로고침한 뒤 다시 눌러 주세요.');
    }
  });
  document.body.append(btn);
})();
