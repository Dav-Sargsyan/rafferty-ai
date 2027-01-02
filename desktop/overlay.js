const q = new URLSearchParams(location.search);
if (q.get('lang')) { document.documentElement.lang = q.get('lang'); document.querySelector('span').textContent = q.get('text'); document.getElementById('s').textContent = q.get('stop'); }
document.getElementById('s').onclick = () => window.desktop.stop();
