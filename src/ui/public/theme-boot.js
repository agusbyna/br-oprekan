// Runs before the stylesheet and app so the saved theme is applied on first paint.
// Kept as an external script because the daemon's CSP forbids inline scripts.
(function () {
  try {
    var saved = localStorage.getItem("bansos_theme");
    var mode = saved === "light" ? "light" : "dark";
    var root = document.documentElement;
    root.style.colorScheme = mode;
    root.dataset.theme = mode;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", mode === "light" ? "#ffffff" : "#090a0f");
  } catch (e) {}
})();
