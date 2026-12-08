if (location.protocol === 'file:') {
  location.replace(new URL('../长征图书封面比较.html', location.href));
} else {
  import('./cover-study.js').catch(() => {
    document.getElementById('status').textContent = '载入失败，可刷新页面或打开项目根目录的“长征图书封面比较.html”。';
  });
}
