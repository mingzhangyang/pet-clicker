(function () {
  try {
    var theme = localStorage.getItem('pet-clicker-theme');
    if (theme !== 'light' && theme !== 'dark') return;
    document.documentElement.dataset.theme = theme;
    var color = theme === 'light' ? '#fff8ee' : '#211e32';
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i += 1) {
      metas[i].removeAttribute('media');
      metas[i].setAttribute('content', color);
    }
  } catch (_) {
    // Ignore restricted storage environments.
  }
})();
