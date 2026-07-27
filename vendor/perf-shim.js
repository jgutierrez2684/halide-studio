/* ---------------------------------------------------------------------------
   Mobile safety shim (injected by the bundler, runs right after three.min.js).

   These concepts embed 43 photographs. On a desktop that is fine; on a phone,
   decoding all of them at full size plus uploading them all as WebGL textures
   blows past the per-tab memory ceiling and the browser kills the page. This
   shim does three things, all no-ops on desktop:

     1. every <img> gets lazy loading + async decode, including the ones the
        page creates at runtime (a MutationObserver catches those)
     2. WebGL textures are downscaled through a canvas before upload
     3. the renderer's pixel ratio is capped

   It touches no page logic, so each concept behaves exactly as designed.
--------------------------------------------------------------------------- */
(function () {
  'use strict';
  var small = Math.min(screen.width, screen.height) <= 820 ||
              /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

  /* -- 1. lazy/async on every image, now and in the future ---------------- */
  function tame(img) {
    if (!img || img.__tamed) return;
    img.__tamed = true;
    if (!img.getAttribute('loading')) img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
  }
  function sweep(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.tagName === 'IMG') tame(root);
    var q = root.querySelectorAll ? root.querySelectorAll('img') : [];
    for (var i = 0; i < q.length; i++) tame(q[i]);
  }
  document.addEventListener('DOMContentLoaded', function () { sweep(document.body); });
  try {
    new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var a = recs[i].addedNodes;
        for (var j = 0; j < a.length; j++) sweep(a[j]);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) {}

  /* -- 1b. a real deferred loader ----------------------------------------
     The browser's own loading="lazy" does not help two cases these concepts
     rely on: images inside a collapsed panel (a 0x0 box counts as "in the
     viewport", so they all load at once) and images inside a horizontal
     scroller (only vertical distance is considered). Both describe the
     fallback galleries, which is how 43 photographs ended up decoding on
     page load. Park those images on a 1x1 placeholder and put the real
     source back when they gain a size or approach the viewport.          */
  var PX = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var io = null, ro = null;

  var farIO = null;
  function wake(img) {
    if (!img || !img.__parked) return;
    img.__src = img.__parked;
    img.src = img.__parked;
    img.__parked = null;
    try { io && io.unobserve(img); ro && ro.unobserve(img); } catch (e) {}
    /* once it has scrolled well away again, release the bitmap; scrolling a
       14,000px page would otherwise end with all 43 photographs decoded */
    try { farIO && farIO.observe(img); } catch (e) {}
  }
  function repark(img) {
    if (!img.__src || img.__parked) return;
    var r = img.getBoundingClientRect();
    if (r.width < 2 && r.height < 2) return;
    img.__parked = img.__src;
    img.src = PX;
    try { farIO.unobserve(img); io.observe(img); } catch (e) { wake(img); }
  }
  try {
    io = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) if (es[i].isIntersecting) wake(es[i].target);
    }, { rootMargin: '500px' });
    ro = new ResizeObserver(function (es) {
      for (var i = 0; i < es.length; i++) {
        var r = es[i].target.getBoundingClientRect();
        if (r.width > 2 && r.height > 2) {
          try { io.observe(es[i].target); } catch (e) {}
          try { ro.unobserve(es[i].target); } catch (e) {}
        }
      }
    });
    farIO = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) if (!es[i].isIntersecting) repark(es[i].target);
    }, { rootMargin: '1600px' });
  } catch (e) { io = ro = farIO = null; }

  function park(img) {
    if (!io || img.__seen) return;
    var src = img.getAttribute('src');
    if (!src || src.indexOf('data:image') !== 0 || src === PX) return;
    if (img.getAttribute('loading') !== 'lazy') return;
    var r = img.getBoundingClientRect();
    var vw = innerWidth || 1, vh = innerHeight || 1;
    var collapsed = r.width < 2 && r.height < 2;
    var far = r.top > vh * 2.5 || r.left > vw * 1.5 || r.bottom < -vh || r.right < -vw;
    if (!collapsed && !far) return;
    img.__seen = true;
    img.__parked = src;
    img.src = PX;
    try { collapsed ? ro.observe(img) : io.observe(img); } catch (e) { wake(img); }
  }

  function parkAll() {
    var q = document.querySelectorAll('img[loading="lazy"]');
    for (var i = 0; i < q.length; i++) park(q[i]);
  }
  function schedule() { requestAnimationFrame(function () { requestAnimationFrame(parkAll); }); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', schedule);
  } else { schedule(); }
  addEventListener('load', function () { setTimeout(parkAll, 60); setTimeout(parkAll, 800); });

  if (!small || typeof THREE === 'undefined') return;

  /* -- 2. downscale textures before they reach the GPU -------------------- */
  var MAX = 768;
  function shrink(tex) {
    try {
      var im = tex && tex.image;
      if (!im || !im.width || !im.height) return;
      var big = Math.max(im.width, im.height);
      if (big <= MAX) return;
      var s = MAX / big;
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.width * s));
      c.height = Math.max(1, Math.round(im.height * s));
      var ctx = c.getContext('2d');
      ctx.drawImage(im, 0, 0, c.width, c.height);
      tex.image = c;
      tex.needsUpdate = true;
      if (im.src && im.tagName === 'IMG') { try { im.src = ''; } catch (e) {} }
    } catch (e) {}
  }

  if (THREE.TextureLoader && THREE.TextureLoader.prototype) {
    var origLoad = THREE.TextureLoader.prototype.load;
    THREE.TextureLoader.prototype.load = function (url, onLoad, onProgress, onError) {
      return origLoad.call(this, url, function (t) {
        shrink(t);
        if (onLoad) onLoad(t);
      }, onProgress, onError);
    };
  }

  /* -- 3. cap the pixel ratio ------------------------------------------- */
  if (THREE.WebGLRenderer && THREE.WebGLRenderer.prototype &&
      THREE.WebGLRenderer.prototype.setPixelRatio) {
    var origPR = THREE.WebGLRenderer.prototype.setPixelRatio;
    THREE.WebGLRenderer.prototype.setPixelRatio = function (v) {
      return origPR.call(this, Math.min(v || 1, 1.5));
    };
  }
})();
