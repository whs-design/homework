if (window.parent !== window) {
  let lastHeight = 0;
  const resize = new ResizeObserver(() => {
    const height = Math.ceil(document.body.getBoundingClientRect().height);
    if (lastHeight !== height) {
      lastHeight = height;
      window.parent.postMessage({ type: 'scholarspace:graph-height', height }, location.origin);
    }
  });
  resize.observe(document.body);
}
