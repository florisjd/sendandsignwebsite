(function () {
  var data = window.SENDANDSIGN_DOCS;
  if (!data) return;

  var pageBySlug = {};
  data.pages.forEach(function (p) { pageBySlug[p.slug] = p; });

  var sidebarEl = document.getElementById('sidebar-nav');
  var articleEl = document.getElementById('article-content');
  var metaEl = document.getElementById('article-meta');
  var tocEl = document.getElementById('toc-links');
  var feedbackEl = document.getElementById('feedback-box');
  var searchBackdrop = document.getElementById('search-backdrop');
  var searchInput = document.getElementById('search-input');
  var searchResults = document.getElementById('search-results');
  var mobileBtn = document.getElementById('mobile-menu-btn');

  // Page bodies (html, markdown, headings) live in /docs/content/<file>.json and load on demand;
  // data.pages only carries metadata. Files are versioned (?v=) so they can be cached for a year.
  function loadContent(page) {
    if (page._c) return Promise.resolve(page._c);
    if (page._p) return page._p;
    page._p = fetch('/docs/content/' + page.file + '?v=' + page.v)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (c) { page._c = c; return c; })
      .catch(function (err) { page._p = null; throw err; });
    return page._p;
  }

  var searchData = null;
  var searchPromise = null;
  function loadSearch() {
    if (searchData) return Promise.resolve(searchData);
    if (!searchPromise) {
      searchPromise = fetch('/docs/content/' + data.searchFile + '?v=' + data.searchV)
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (d) { searchData = d; return d; })
        .catch(function (err) { searchPromise = null; throw err; });
    }
    return searchPromise;
  }

  var useHistory = window.location.protocol === 'http:' || window.location.protocol === 'https:';
  var currentSlug = '/docs';
  var activeRole = 'all';

  function normalizeSlug(raw) {
    if (!raw) return '/docs';
    var clean = raw.replace(/\/+$/, '');
    if (!clean || clean === '/docs/index.html') return '/docs';
    return pageBySlug[clean] ? clean : '/docs';
  }

  function getRouteFromLocation() {
    var h = window.location.hash || '';
    if (h.indexOf('#/docs') === 0) {
      var parts = h.slice(1).split('#');
      return { slug: normalizeSlug(parts[0]), anchor: parts[1] || '' };
    }
    var p = (window.location.pathname || '').replace(/\/+$/, '');
    if (p.indexOf('/docs') === 0) {
      return { slug: normalizeSlug(p), anchor: h.length > 1 ? h.slice(1) : '' };
    }
    return { slug: '/docs', anchor: '' };
  }

  function makeHref(slug, anchor) {
    if (useHistory) {
      return slug + (anchor ? '#' + anchor : '');
    }
    return '#' + slug + (anchor ? '#' + anchor : '');
  }

  function navigateTo(slug, anchor, push) {
    var targetSlug = normalizeSlug(slug);
    if (useHistory && push !== false) {
      var nextUrl = targetSlug + (anchor ? '#' + anchor : '');
      if (window.location.pathname + window.location.hash !== nextUrl) {
        window.history.pushState({ slug: targetSlug, anchor: anchor || '' }, '', nextUrl);
      }
    } else if (!useHistory && push !== false) {
      window.location.hash = '#' + targetSlug + (anchor ? '#' + anchor : '');
      return;
    }
    renderPage(targetSlug, anchor);
    sidebarEl.classList.remove('open');
  }

  function updateHeadMeta(page) {
    document.title = page.title + ' — Send and Sign Docs';
    var canon = document.querySelector('link[rel="canonical"]');
    if (canon) canon.setAttribute('href', 'https://sendandsign.com.au' + page.slug);
    var desc = document.querySelector('meta[name="description"]');
    if (desc && page.description) desc.setAttribute('content', page.description);
  }

  function renderSidebar() {
    var html = '';
    data.sections.forEach(function (sec) {
      html += '<div class="nav-group"><div class="nav-group-title">' + escapeHtml(sec.title) + '</div><ul class="nav-list">';
      sec.items.forEach(function (item) {
        if (activeRole !== 'all' && item.slug !== '/docs' && item.audience.indexOf(activeRole) === -1) {
          return;
        }
        var cls = item.slug === currentSlug ? 'nav-link active' : 'nav-link';
        html += '<li><a class="' + cls + '" href="' + makeHref(item.slug) + '" data-doc-slug="' + escapeHtml(item.slug) + '">' + escapeHtml(item.title) + '</a></li>';
      });
      html += '</ul></div>';
    });
    sidebarEl.innerHTML = html;
  }

  function renderPage(slug, anchorId) {
    var page = pageBySlug[slug] || pageBySlug['/docs'];
    currentSlug = page.slug;
    updateHeadMeta(page);
    renderSidebar();

    if (page._c) {
      paintPage(page, anchorId);
      return;
    }
    articleEl.innerHTML = '<p class="search-hit-sub" role="status">Loading…</p>';
    tocEl.innerHTML = '';
    feedbackEl.innerHTML = '';
    loadContent(page).then(function () {
      if (currentSlug === page.slug) paintPage(page, anchorId);
    }).catch(function () {
      if (currentSlug !== page.slug) return;
      articleEl.innerHTML = '<p>This page could not be loaded. Check your connection and <a href="' + makeHref(page.slug) + '" data-doc-slug="' + escapeHtml(page.slug) + '">try again</a>.</p>';
    });
  }

  function paintPage(page, anchorId) {
    var c = page._c;
    var roleChips = page.slug === '/docs'
      ? '<div class="role-filter-bar" role="group" aria-label="Filter navigation by role">' +
          ['all', 'admin', 'sender', 'signer', 'security'].map(function (r) {
            var labels = { all: 'All roles', admin: 'M365 Admins', sender: 'Senders', signer: 'External Signers', security: 'Security & Legal' };
            var cls = activeRole === r ? 'role-chip active' : 'role-chip';
            return '<button type="button" class="' + cls + '" data-role="' + r + '">' + labels[r] + '</button>';
          }).join('') +
        '</div>'
      : '';

    metaEl.innerHTML =
      '<div class="meta-pills">' +
        '<span class="pill">' + escapeHtml(page.sectionTitle) + '</span>' +
        '<span class="pill">' + escapeHtml(page.diataxis) + '</span>' +
        '<span class="pill pill-sage">.sppkg v' + escapeHtml(page.sppkgVersion) + '</span>' +
        '<span class="pill">Verified ' + escapeHtml(page.lastVerified) + '</span>' +
      '</div>' +
      '<div class="meta-pills">' +
        '<button type="button" class="util-btn" id="copy-md-btn">Copy Markdown</button>' +
        (page.printable ? '<button type="button" class="util-btn" id="print-btn">Print IT Sheet</button>' : '') +
      '</div>';

    articleEl.innerHTML = roleChips + c.html;

    if (c.headings && c.headings.length > 0) {
      tocEl.innerHTML = c.headings.map(function (h) {
        var cls = h.level === 3 ? 'toc-l3' : '';
        return '<li class="' + cls + '"><a href="' + makeHref(page.slug, h.id) + '" data-doc-slug="' + escapeHtml(page.slug) + '" data-anchor="' + escapeHtml(h.id) + '">' + escapeHtml(h.text) + '</a></li>';
      }).join('');
    } else {
      tocEl.innerHTML = '<li><span class="search-hit-sub">Top of page</span></li>';
    }

    feedbackEl.innerHTML =
      '<span><strong>Was this page helpful?</strong></span>' +
      '<div class="meta-pills">' +
        '<button type="button" class="util-btn" data-vote="yes">Yes, helpful</button>' +
        '<button type="button" class="util-btn" data-vote="no">Needs improvement</button>' +
      '</div>';

    wireArticleEvents(page);

    if (anchorId) {
      var target = document.getElementById(anchorId);
      if (target) target.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.scrollTo(0, 0);
    }
  }

  function wireArticleEvents(page) {
    var copyMd = document.getElementById('copy-md-btn');
    if (copyMd) {
      copyMd.addEventListener('click', function () {
        copyText(page._c.markdown, copyMd, 'Copied');
      });
    }
    var printBtn = document.getElementById('print-btn');
    if (printBtn) {
      printBtn.addEventListener('click', function () { window.print(); });
    }
    articleEl.querySelectorAll('[data-copy-code]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var code = btn.closest('.code-block').querySelector('code').textContent;
        copyText(code, btn, 'Copied');
      });
    });
    articleEl.querySelectorAll('[data-role]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeRole = btn.getAttribute('data-role');
        renderPage(currentSlug);
      });
    });
    feedbackEl.querySelectorAll('[data-vote]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        feedbackEl.innerHTML = '<span>Thanks for the feedback on <code>' + escapeHtml(page.slug) + '</code>.</span>';
      });
    });
  }

  function copyText(text, btn, doneLabel) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        var orig = btn.textContent;
        btn.textContent = doneLabel;
        setTimeout(function () { btn.textContent = orig; }, 1500);
      });
    }
  }

  function openSearch() {
    searchBackdrop.classList.add('open');
    searchInput.value = '';
    runSearch('');
    searchInput.focus();
  }

  function closeSearch() {
    searchBackdrop.classList.remove('open');
  }

  function runSearch(q) {
    if (!searchData) {
      searchResults.innerHTML = '<div class="search-hit"><div class="search-hit-sub">Loading search…</div></div>';
      loadSearch().then(function () { runSearch(searchInput.value); }).catch(function () {
        searchResults.innerHTML = '<div class="search-hit"><div class="search-hit-sub">Search could not be loaded. Check your connection and try again.</div></div>';
      });
      return;
    }
    var needle = (q || '').trim().toLowerCase();
    var hits = searchData.filter(function (item) {
      if (!needle) return true;
      return (
        item.title.toLowerCase().indexOf(needle) !== -1 ||
        item.description.toLowerCase().indexOf(needle) !== -1 ||
        item.headings.join(' ').toLowerCase().indexOf(needle) !== -1 ||
        item.excerpt.toLowerCase().indexOf(needle) !== -1
      );
    }).slice(0, 12);

    if (hits.length === 0) {
      searchResults.innerHTML = '<div class="search-hit"><div class="search-hit-sub">No matching documentation pages. Try "AADSTS65001", "Jakarta", "Passkey", or "Teams".</div></div>';
      return;
    }

    searchResults.innerHTML = hits.map(function (h) {
      return '<a class="search-hit" href="' + makeHref(h.slug) + '" data-doc-slug="' + escapeHtml(h.slug) + '"><strong>' + escapeHtml(h.title) + '</strong><div class="search-hit-sub">' + escapeHtml(h.sectionTitle) + ' · ' + escapeHtml(h.description) + '</div></a>';
    }).join('');

    searchResults.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () { closeSearch(); });
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Intercept internal /docs and #/docs links for instant SPA navigation
  document.addEventListener('click', function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    var link = e.target.closest ? e.target.closest('a') : null;
    if (!link) return;
    var href = link.getAttribute('href') || '';
    if (link.hasAttribute('data-doc-slug')) {
      e.preventDefault();
      navigateTo(link.getAttribute('data-doc-slug'), link.getAttribute('data-anchor') || '', true);
      return;
    }
    if (href.indexOf('#/docs') === 0) {
      e.preventDefault();
      var parts = href.slice(1).split('#');
      navigateTo(parts[0], parts[1] || '', true);
      return;
    }
    if (href === '/docs' || (href.indexOf('/docs/') === 0 && !/\.(txt|xml|json|svg|png|jpe?g|webp|pdf|css|js)$/i.test(href))) {
      e.preventDefault();
      var split = href.split('#');
      navigateTo(split[0], split[1] || '', true);
    }
  });

  // Warm the cache when someone is about to open a page
  function prefetch(e) {
    var link = e.target.closest ? e.target.closest('a[data-doc-slug]') : null;
    var page = link && pageBySlug[link.getAttribute('data-doc-slug')];
    if (page) loadContent(page).catch(function () {});
  }
  document.addEventListener('mouseover', prefetch);
  document.addEventListener('touchstart', prefetch, { passive: true });

  document.getElementById('search-trigger').addEventListener('click', openSearch);
  searchBackdrop.addEventListener('click', function (e) { if (e.target === searchBackdrop) closeSearch(); });
  searchInput.addEventListener('input', function () { runSearch(searchInput.value); });

  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openSearch();
    } else if (e.key === 'Escape' && searchBackdrop.classList.contains('open')) {
      closeSearch();
    }
  });

  if (mobileBtn) {
    mobileBtn.addEventListener('click', function () {
      sidebarEl.classList.toggle('open');
    });
  }

  window.addEventListener('popstate', function () {
    var route = getRouteFromLocation();
    renderPage(route.slug, route.anchor);
    sidebarEl.classList.remove('open');
  });

  window.addEventListener('hashchange', function () {
    var rawHash = window.location.hash || '';
    if (rawHash.indexOf('#/docs') === 0) {
      var parts = rawHash.slice(1).split('#');
      renderPage(normalizeSlug(parts[0]), parts[1]);
      sidebarEl.classList.remove('open');
    } else if (rawHash.length > 1) {
      var el = document.getElementById(rawHash.slice(1));
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  });

  var initial = getRouteFromLocation();
  renderPage(initial.slug, initial.anchor);
})();
