/* Teducas Builder — efectos del sitio público: animaciones de entrada y contadores */
(function () {
  'use strict';
  if (document.body && document.body.classList.contains('tb-editing')) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function count(el) {
    var target = Number(el.getAttribute('data-tb-count')) || 0;
    if (reduce || target === 0) return;
    var start = null, dur = 1400;
    function step(t) {
      if (!start) start = t;
      var p = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * e).toLocaleString('es-ES');
      if (p < 1) requestAnimationFrame(step);
    }
    el.textContent = '0';
    requestAnimationFrame(step);
  }
  function init() {
    var els = document.querySelectorAll('.tb-anim, [data-tb-count]');
    if (!('IntersectionObserver' in window)) { els.forEach(function (el) { el.classList.add('tb-in'); }); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        if (el.hasAttribute('data-tb-count')) count(el); else el.classList.add('tb-in');
        io.unobserve(el);
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    els.forEach(function (el) { io.observe(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
