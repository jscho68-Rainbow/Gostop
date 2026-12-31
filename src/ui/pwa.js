// 설치·오프라인 실행용 서비스 워커 등록. 지원하지 않거나 실패해도 게임은 그대로 동작한다.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
