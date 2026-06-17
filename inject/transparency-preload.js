// 摸鱼阅读 - WebView Transparency Preload
// 借鉴墨鱼阅读的透明实现策略：CSS 变量重置 + 通配符覆盖 + MutationObserver + 路由拦截
(function() {
  'use strict';

  const STYLE_ID = '__moyu_transparent_style__';
  const CRITICAL_SELECTORS = [
    'html', 'body', '#app', '#root', '#__next', '#__nuxt', 'main'
  ];
  
  let enabled = false;
  let mutationObserver = null;
  let themeObserver = null;
  let debounceTimer = null;
  let lastUrl = location.href;

  // ===== Transparency CSS =====
  // Layer 1: CSS Variables Reset (targets sites using custom properties for theming)
  // Layer 2: Critical element background removal
  // Layer 3: Universal wildcard for remaining elements
  // Layer 4: ::before/::after pseudo-element coverage
  // Layer 5: Scrollbar removal
  // Layer 6: Image/media hiding
  const TRANSPARENCY_CSS = [
    ':root,:root[dark],.force-light,.force-dark,html,body{',
    '--bg:transparent!important;--bg0:transparent!important;',
    '--bg0-lighter:transparent!important;--bg1:transparent!important;',
    '--bg2:transparent!important;--background:transparent!important;',
    '--background-color:transparent!important;--color-background:transparent!important;',
    '--elevation-low-background:transparent!important;',
    '--elevation-high-background:transparent!important;',
    '--elevation-note-background:transparent!important;',
    '--color-information-background:transparent!important;',
    '}',
    'html,body,#app,#root,#__next,#__nuxt,',
    '[id*="app"],[id*="root"],[class*="app"],',
    'main,nav,header,footer,section,article,aside,',
    'div[class*="container"],div[class*="wrapper"],',
    'div[class*="layout"],div[class*="page"],',
    'div[class*="background"],div[class*="bg"],',
    'html::before,html::after,body::before,body::after,',
    '#app::before,#app::after,#root::before,#root::after',
    '{background-color:transparent!important;background-image:none!important;background:transparent!important;}',
    '*{background-color:transparent!important;background-image:none!important;}',
    '::-webkit-scrollbar,::-webkit-scrollbar-track,::-webkit-scrollbar-thumb{display:none!important;}',
    'img,video,canvas,svg,iframe,[class*="cover"],[class*="avatar"],',
    '[class*="poster"],[class*="thumbnail"],[class*="banner"],',
    '[class*="image"],[class*="icon"]{opacity:0!important;visibility:hidden!important;}'
  ].join('');

  // ===== Style Element Management =====
  function ensureStyleElement() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = TRANSPARENCY_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function removeStyleElement() {
    var el = document.getElementById(STYLE_ID);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  // ===== Element-Level Transparency =====
  function applyTransparencyToCriticalElements() {
    for (var i = 0; i < CRITICAL_SELECTORS.length; i++) {
      try {
        var el = document.querySelector(CRITICAL_SELECTORS[i]);
        if (el) {
          el.style.setProperty('background-color', 'transparent', 'important');
          el.style.setProperty('background-image', 'none', 'important');
          el.style.setProperty('background', 'transparent', 'important');
        }
      } catch(e) {}
    }
  }

  // ===== MutationObserver =====
  function startMutationObserver() {
    stopMutationObserver();
    mutationObserver = new MutationObserver(function(mutations) {
      if (!enabled) return;
      var needsReapply = false;
      
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        // Attribute changes on critical elements
        if (m.type === 'attributes' && (m.attributeName === 'style' || m.attributeName === 'class')) {
          for (var j = 0; j < CRITICAL_SELECTORS.length; j++) {
            if (m.target.matches && m.target.matches(CRITICAL_SELECTORS[j])) {
              needsReapply = true; break;
            }
          }
          if (needsReapply) break;
        }
        // New elements added to DOM
        if (m.type === 'childList' && m.addedNodes.length > 0) {
          needsReapply = true; break;
        }
      }
      
      if (needsReapply) {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(function() {
          applyTransparencyToCriticalElements();
          debounceTimer = null;
        }, 80);
      }
    });

    mutationObserver.observe(document.documentElement, {
      attributes: true, childList: true, subtree: true,
      attributeFilter: ['style', 'class']
    });
  }

  function stopMutationObserver() {
    if (mutationObserver) { mutationObserver.disconnect(); mutationObserver = null; }
    if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
  }

  // ===== Theme Observer =====
  function startThemeObserver() {
    stopThemeObserver();
    themeObserver = new MutationObserver(function(mutations) {
      if (!enabled) return;
      for (var i = 0; i < mutations.length; i++) {
        var name = mutations[i].attributeName;
        if (name === 'class' || name === 'dark' || name === 'theme' || name === 'data-theme' || name === 'style') {
          setTimeout(function() { applyTransparencyToCriticalElements(); }, 50);
          break;
        }
      }
    });
    themeObserver.observe(document.documentElement, {
      attributes: true, attributeFilter: ['class', 'dark', 'theme', 'data-theme', 'style']
    });
  }

  function stopThemeObserver() {
    if (themeObserver) { themeObserver.disconnect(); themeObserver = null; }
  }

  // ===== SPA Route Change Detection =====
  function startRouteDetection() {
    var check = function() {
      var current = location.href;
      if (current !== lastUrl) {
        lastUrl = current;
        setTimeout(function() {
          if (enabled) applyTransparencyToCriticalElements();
        }, 300);
      }
    };

    window.addEventListener('popstate', check);

    var origPush = history.pushState;
    var origReplace = history.replaceState;
    history.pushState = function() {
      origPush.apply(this, arguments);
      check();
    };
    history.replaceState = function() {
      origReplace.apply(this, arguments);
      check();
    };
  }

  // ===== Main Apply/Remove =====
  function applyTransparency() {
    if (enabled) return;
    enabled = true;

    ensureStyleElement();

    function doApply() {
      if (!enabled) return;
      applyTransparencyToCriticalElements();
      startMutationObserver();
      startThemeObserver();
    }

    if (document.body) {
      doApply();
    } else {
      var obs = new MutationObserver(function() {
        if (document.body) {
          obs.disconnect();
          doApply();
        }
      });
      obs.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  function removeTransparency() {
    enabled = false;
    stopMutationObserver();
    stopThemeObserver();
    removeStyleElement();
    // Reset inline styles on critical elements
    for (var i = 0; i < CRITICAL_SELECTORS.length; i++) {
      try {
        var el = document.querySelector(CRITICAL_SELECTORS[i]);
        if (el) {
          el.style.removeProperty('background-color');
          el.style.removeProperty('background-image');
          el.style.removeProperty('background');
        }
      } catch(e) {}
    }
  }

  // ===== Expose API for parent renderer =====
  window.__moyuToggleTransparency = function(enable) {
    if (enable) applyTransparency();
    else removeTransparency();
  };

  window.__moyuSetTextOpacity = function(opacity) {
    var id = '__moyu_text_opacity__';
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = 'p,span,h1,h2,h3,h4,div,li,a{opacity:' + opacity + '!important;}';
  };

  // ===== Initialize =====
  startRouteDetection();

  // Reapply on user interaction to handle dynamically added content
  document.addEventListener('click', function() {
    if (enabled) applyTransparencyToCriticalElements();
  }, { passive: true });

  document.addEventListener('scroll', function() {
    if (enabled) applyTransparencyToCriticalElements();
  }, { passive: true });
})();
