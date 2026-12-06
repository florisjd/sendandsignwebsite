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

  var currentSlug = '/docs';
  var activeRole = 'all';

  function getSlugFromHash() {
    var h = window.location.hash || '';
    if (!h || h === '#' || h === '#/') return '/docs';
    if (h.indexOf('#/docs') === 0) {
      return h.slice(1).split('#')[0];
    }
    return currentSlug;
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
        html += '<li><a class="' + cls + '" href="#' + item.slug + '">' + escapeHtml(item.title) + '</a></li>';
      });
      html += '</ul></div>';
    });
    sidebarEl.innerHTML = html;
  }

  function renderPage(slug, anchorId) {
    var page = pageBySlug[slug] || pageBySlug['/docs'];
    currentSlug = page.slug;
    document.title = page.title + ' — Send & Sign Docs';
    renderSidebar();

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

    articleEl.innerHTML = roleChips + page.html;

    if (page.headings && page.headings.length > 0) {
      tocEl.innerHTML = page.headings.map(function (h) {
        var cls = h.level === 3 ? 'toc-l3' : '';
        return '<li class="' + cls + '"><a href="#' + page.slug + '#' + h.id + '" data-anchor="' + h.id + '">' + escapeHtml(h.text) + '</a></li>';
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
        copyText(page.markdown, copyMd, 'Copied');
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
    var needle = (q || '').trim().toLowerCase();
    var hits = data.searchIndex.filter(function (item) {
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
      return '<a class="search-hit" href="#' + h.slug + '"><strong>' + escapeHtml(h.title) + '</strong><div class="search-hit-sub">' + escapeHtml(h.sectionTitle) + ' · ' + escapeHtml(h.description) + '</div></a>';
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

  window.addEventListener('hashchange', function () {
    var rawHash = window.location.hash || '';
    if (rawHash.indexOf('#/docs') === 0) {
      var parts = rawHash.slice(1).split('#');
      renderPage(parts[0], parts[1]);
      sidebarEl.classList.remove('open');
    } else if (rawHash.length > 1) {
      var el = document.getElementById(rawHash.slice(1));
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }
  });

  renderPage(getSlugFromHash());
})();
