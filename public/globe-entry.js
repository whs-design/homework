// Opening the source HTML from Explorer cannot load ES modules under file://.
if (location.protocol === 'file:') {
  location.replace(new URL('../球形图谱演示.html', location.href));
} else {
  import('./globe.js').catch(() => {
    const status = document.getElementById('status');
    status.hidden = false;
    status.textContent = '图谱加载失败。可刷新页面，或打开项目目录里的“球形图谱演示.html”。';
  });
}
