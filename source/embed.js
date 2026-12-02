  function start() {
    const body = document.body;
    if (!body || body.querySelector(':scope > [data-water-renderer]')) return;
    if (getComputedStyle(body).isolation !== 'isolate') body.style.isolation = 'isolate';
    mount(body, { background: true, quality });
  }
  const quality = document.currentScript?.dataset.waterQuality === 'low' ? 'low' : 'auto';
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
