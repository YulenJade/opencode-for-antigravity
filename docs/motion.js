/* motion.js — GSAP 3 + ScrollTrigger optical-glass motion for the landing page.
   Loaded after gsap + ScrollTrigger and before the page's inline script.
   Guarded: does nothing when GSAP is missing or the user prefers reduced motion. */
(function () {
  'use strict';

  var enabled =
    window.gsap &&
    window.ScrollTrigger &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Tell the page's inline initMotion() that motion is handled here, so the
     hero entrance and card reveals are not animated twice. */
  window.__ocMotionExternal = !!enabled;
  if (!enabled) return;

  var gsap = window.gsap;
  var ScrollTrigger = window.ScrollTrigger;
  gsap.registerPlugin(ScrollTrigger);

  function boot() {
    var hero = document.querySelector('.hero');
    var prism = document.getElementById('prism');

    /* ── Hero staggered entrance ─────────────────────────────────────────── */
    var heroItems = gsap.utils.toArray('.hero [data-enter]').filter(function (el) {
      return el !== prism;
    });

    if (heroItems.length) {
      gsap.from(heroItems, {
        opacity: 0,
        y: 24,
        duration: 0.9,
        ease: 'power3.out',
        stagger: 0.085,
        delay: 0.05,
        clearProps: 'opacity,transform'
      });
    }

    /* ── Hero visual: fade in, then scroll parallax + pointer tilt ───────── */
    if (prism) {
      gsap.from(prism, {
        opacity: 0,
        duration: 1,
        ease: 'power2.out',
        delay: 0.15
      });

      gsap.to(prism, {
        y: -26,
        scale: 1.015,
        ease: 'none',
        scrollTrigger: {
          trigger: hero || prism,
          start: 'top top',
          end: 'bottom top',
          scrub: 0.6
        }
      });

      if (hero && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        var tiltX = gsap.quickTo(prism, 'rotationX', { duration: 0.5, ease: 'power2.out' });
        var tiltY = gsap.quickTo(prism, 'rotationY', { duration: 0.5, ease: 'power2.out' });

        gsap.set(prism, { transformPerspective: 900, transformOrigin: '50% 50%' });

        hero.addEventListener('pointermove', function (e) {
          var r = hero.getBoundingClientRect();
          var px = (e.clientX - r.left) / r.width - 0.5;
          var py = (e.clientY - r.top) / r.height - 0.5;
          tiltY(px * 9);
          tiltX(py * -7);
        });

        hero.addEventListener('pointerleave', function () {
          tiltX(0);
          tiltY(0);
        });
      }
    }

    /* ── Card reveals on scroll ──────────────────────────────────────────── */
    gsap.utils.toArray('[data-reveal]').forEach(function (el) {
      if (el.closest('[data-stagger]')) return;
      gsap.from(el, {
        opacity: 0,
        y: 26,
        duration: 0.85,
        ease: 'power3.out',
        scrollTrigger: { trigger: el, start: 'top 90%', once: true }
      });
    });

    gsap.utils.toArray('[data-stagger]').forEach(function (grid) {
      var items = grid.querySelectorAll('[data-reveal]');
      if (!items.length) return;
      gsap.from(items, {
        opacity: 0,
        y: 24,
        duration: 0.8,
        ease: 'power3.out',
        stagger: 0.075,
        scrollTrigger: { trigger: grid, start: 'top 86%', once: true }
      });
    });

    window.addEventListener('load', function () {
      ScrollTrigger.refresh();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
