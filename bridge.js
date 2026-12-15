// 페이지(MAIN world)에서 실행: 스마트에디터(oEditors)는 페이지 안에만 있어서 admin.js 가 직접 못 만진다.
// admin.js 가 보낸 메시지를 받아 에디터에 HTML을 넣고 결과를 돌려준다. (TNC 상품등록 도우미 bridge.js 와 같은 방식, 채널만 다름)
(() => {
  if (window.__tncAutoBridge) return;
  window.__tncAutoBridge = true;

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.channel !== 'tnc-auto') return;
    const { id, type, html, replace, editorId } = ev.data;
    const reply = (ok, error) => window.postMessage({ channel: 'tnc-auto-reply', id, ok, error }, '*');
    if (type !== 'editor-insert') return;
    try {
      if (typeof oEditors === 'undefined' || !oEditors.getById) throw new Error('에디터(oEditors)를 찾지 못했습니다.');
      const ed = oEditors.getById[editorId || 'ir1'];
      if (!ed) throw new Error('에디터 ' + (editorId || 'ir1') + ' 가 아직 준비되지 않았습니다.');
      if (replace) ed.exec('SET_IR', ['']);
      ed.exec('PASTE_HTML', [html]);
      reply(true);
    } catch (e) {
      reply(false, String(e && e.message || e));
    }
  });
})();
