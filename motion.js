/* ============================================================
   DHAKSHAN A — MOTION & INTERACTION ENGINE
   Step 6: Staggered Reveal Animations
   Step 7: Scroll-Linked Motion (added next)
   Step 8: Micro-Interactions (added next)
   ============================================================ */

(function () {
  'use strict';

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ----------------------------------------------------------
     STEP 6 — STAGGERED REVEAL
     Cascades child elements with calibrated delays as each
     section or group enters the viewport.
     ---------------------------------------------------------- */
  function initStaggeredReveals() {
    // Auto-tag repeating content groups for cascading entrance
    const groupSelectors = [
      '.section-header',
      '.hero-text',
      '.skill-meters',
      '.git-log-body',
      '.edb-list',
      '.net-ssh-body',
      '.net-node-list'
    ];

    const childMap = {
      '.section-header': '.section-label, .section-title, .section-subtitle',
      '.hero-text': '.reveal-item',
      '.skill-meters': '.sm-row, .sm-stat-row',
      '.git-log-body': '.git-commit, .gc-tag-row',
      '.edb-list': '.edb-row',
      '.net-ssh-body': '.ssh-card',
      '.net-node-list': '.nnl-row'
    };

    const revealImmediately = (el) => el.classList.add('is-revealed');

    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const target = entry.target;
        const items = target.querySelectorAll('[data-reveal]');
        items.forEach((item, idx) => {
          item.style.setProperty('--reveal-delay', `${Math.min(idx * 65, 520)}ms`);
          item.classList.add('is-revealed');
        });
        target.classList.add('is-revealed');
        io.unobserve(target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' });

    groupSelectors.forEach((sel) => {
      document.querySelectorAll(sel).forEach((group) => {
        const kids = group.querySelectorAll(childMap[sel]);
        kids.forEach((kid, idx) => {
          kid.setAttribute('data-reveal', '');
          kid.style.setProperty('--reveal-delay', `${Math.min(idx * 65, 520)}ms`);
          if (prefersReduced) revealImmediately(kid);
        });
        if (!prefersReduced) {
          io.observe(group);
        }
      });
    });

    // Trigger hero reveals shortly after boot screen begins clearing
    const heroGroup = document.querySelector('.hero-text');
    if (heroGroup) {
      const fireHero = () => {
        heroGroup.querySelectorAll('.reveal-item').forEach((el, idx) => {
          el.style.setProperty('--reveal-delay', `${idx * 85}ms`);
          el.classList.add('is-revealed');
        });
      };
      // Wait for boot screen fade or max 2.2s fallback
      const boot = document.getElementById('boot-screen');
      if (boot && !boot.classList.contains('hidden')) {
        const bootObs = new MutationObserver(() => {
          if (boot.classList.contains('hidden')) {
            setTimeout(fireHero, 180);
            bootObs.disconnect();
          }
        });
        bootObs.observe(boot, { attributes: true, attributeFilter: ['class'] });
        setTimeout(fireHero, 2400);
      } else {
        setTimeout(fireHero, 120);
      }
    }

    // Observe dynamically fetched GitHub repo rows
    const repoList = document.getElementById('repo-list');
    if (repoList && !prefersReduced) {
      const repoObs = new MutationObserver(() => {
        const rows = repoList.querySelectorAll('.repo-row:not([data-reveal])');
        rows.forEach((row, idx) => {
          row.setAttribute('data-reveal', '');
          row.style.setProperty('--reveal-delay', `${Math.min(idx * 45, 450)}ms`);
          requestAnimationFrame(() => row.classList.add('is-revealed'));
        });
      });
      repoObs.observe(repoList, { childList: true });
    }
  }

  /* ----------------------------------------------------------
     STEP 7 — SCROLL-LINKED MOTION
     Continuous rAF-throttled scroll progress, parallax depth,
     and header surface transitions.
     ---------------------------------------------------------- */
  function initScrollLinkedMotion() {
    const progressBar = document.getElementById('scroll-progress-bar');
    const header = document.querySelector('header');
    const heroText = document.querySelector('.hero-text');
    const parallaxEls = document.querySelectorAll('[data-parallax]');
    const sectionHeaders = document.querySelectorAll('.section:not(.hero-section) .section-header');

    let ticking = false;

    const update = () => {
      ticking = false;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const maxScroll = Math.max(
        document.documentElement.scrollHeight - window.innerHeight,
        1
      );
      const progress = Math.min(Math.max(scrollY / maxScroll, 0), 1);

      if (progressBar) {
        progressBar.style.transform = `scaleX(${progress.toFixed(4)})`;
      }

      if (header) {
        header.classList.toggle('is-scrolled', scrollY > 48);
      }

      if (prefersReduced) return;

      // Subtle hero text lift & fade on scroll out
      if (heroText) {
        const vh = Math.max(window.innerHeight, 1);
        const ratio = Math.min(scrollY / vh, 1);
        heroText.style.transform = `translate3d(0, ${(ratio * -42).toFixed(1)}px, 0)`;
        heroText.style.opacity = String(Math.max(1 - ratio * 0.9, 0));
      }

      // Data-attribute parallax elements
      parallaxEls.forEach((el) => {
        const speed = parseFloat(el.getAttribute('data-parallax')) || 0.1;
        const y = scrollY * speed;
        el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
      });

      // Subtle vertical float on section headers relative to viewport center
      const vh = Math.max(window.innerHeight, 1);
      sectionHeaders.forEach((sh) => {
        const rect = sh.getBoundingClientRect();
        const centerOffset = (rect.top + rect.height / 2 - vh / 2) / vh;
        const shift = Math.max(Math.min(centerOffset * 20, 18), -18);
        sh.style.setProperty('--header-shift', `${shift.toFixed(1)}px`);
      });
    };

    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });

    window.addEventListener('resize', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });

    update();
  }

  /* ----------------------------------------------------------
     STEP 8 — MICRO-INTERACTIONS
     - Pointer-tracked radial spotlight across glass surfaces
     - Press/keyboard shortcut 'G' to toggle 12-col grid overlay
     ---------------------------------------------------------- */
  function initMicroInteractions() {
    // Spotlight tracking on cards & terminal panels
    const spotlightTargets = document.querySelectorAll(
      '.sysmon, .git-terminal, .repo-terminal, .edb-terminal, .net-console, .ssh-card, .hacker-fact'
    );

    if (!prefersReduced) {
      spotlightTargets.forEach((el) => {
        el.addEventListener('pointermove', (e) => {
          const rect = el.getBoundingClientRect();
          el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
          el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
        }, { passive: true });

        el.addEventListener('pointerleave', () => {
          el.style.setProperty('--spot-x', '-999px');
          el.style.setProperty('--spot-y', '-999px');
        }, { passive: true });
      });
    }

    // Toggle 12-column grid guide with 'G' key (ignoring inputs)
    const gridOverlay = document.getElementById('grid-overlay');
    if (gridOverlay) {
      document.addEventListener('keydown', (e) => {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === 'g' || e.key === 'G') {
          gridOverlay.classList.toggle('active');
          showToast(gridOverlay.classList.contains('active') ? '12-Column Grid: ON (Press G)' : '12-Column Grid: OFF');
        }
      });
    }

    // Copy email toast feedback on SSH email card
    const emailCard = document.getElementById('ssh-email');
    if (emailCard) {
      emailCard.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText('dhakshan0819@gmail.com')
            .then(() => showToast('Copied dhakshan0819@gmail.com'))
            .catch(() => {});
        }
      });
    }

    // Subtle magnetic hover on floating glass metric cards
    if (!prefersReduced) {
      document.querySelectorAll('.glass-float-card').forEach((card) => {
        card.addEventListener('pointermove', (e) => {
          const r = card.getBoundingClientRect();
          const dx = (e.clientX - r.left - r.width / 2) * 0.14;
          const dy = (e.clientY - r.top - r.height / 2) * 0.14;
          card.style.marginLeft = `${dx.toFixed(1)}px`;
          card.style.marginTop = `${dy.toFixed(1)}px`;
        }, { passive: true });
        card.addEventListener('pointerleave', () => {
          card.style.marginLeft = '';
          card.style.marginTop = '';
        }, { passive: true });
      });
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    const toast = document.getElementById('ui-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 2200);
  }

  /* ----------------------------------------------------------
     GLIDING ACTIVE NAV PILL + FLOATING SECTION HUD
     ---------------------------------------------------------- */
  function initNavPillAndHUD() {
    const navLinksWrap = document.querySelector('.nav-links');
    const pill = document.getElementById('nav-active-pill');
    const hudIdx = document.getElementById('section-hud-index');
    const hudLbl = document.getElementById('section-hud-label');
    const sections = Array.from(document.querySelectorAll('.section'));

    const sectionMeta = {
      home: ['00', 'HOME'],
      about: ['01', 'ABOUT'],
      experience: ['02', 'EXPERIENCE'],
      projects: ['03', 'PROJECTS'],
      writeups: ['04', 'WRITEUPS'],
      contact: ['05', 'CONTACT']
    };

    const movePill = () => {
      if (!navLinksWrap || !pill || window.innerWidth <= 768) return;
      const active = navLinksWrap.querySelector('.nav-link.active');
      if (!active) return;
      const wrapRect = navLinksWrap.getBoundingClientRect();
      const linkRect = active.getBoundingClientRect();
      pill.style.width = `${linkRect.width}px`;
      pill.style.transform = `translateX(${linkRect.left - wrapRect.left}px)`;
      pill.style.opacity = '1';
    };

    const updateHUD = (id) => {
      const meta = sectionMeta[id];
      if (!meta) return;
      if (hudIdx) hudIdx.textContent = meta[0];
      if (hudLbl) hudLbl.textContent = meta[1];
    };

    // Watch class changes on nav links driven by existing scrollspy
    if (navLinksWrap) {
      const mo = new MutationObserver(() => {
        movePill();
        const active = navLinksWrap.querySelector('.nav-link.active');
        if (active) {
          const id = (active.getAttribute('href') || '').replace('#', '');
          updateHUD(id);
        }
      });
      navLinksWrap.querySelectorAll('.nav-link').forEach((link) => {
        mo.observe(link, { attributes: true, attributeFilter: ['class'] });
        link.addEventListener('click', () => {
          setTimeout(movePill, 30);
          updateHUD((link.getAttribute('href') || '').replace('#', ''));
        });
      });
    }

    // Fallback HUD update on scroll
    if (sections.length) {
      const secIO = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) updateHUD(entry.target.id);
        });
      }, { rootMargin: '-40% 0px -50% 0px' });
      sections.forEach((s) => secIO.observe(s));
    }

    window.addEventListener('resize', movePill, { passive: true });
    setTimeout(movePill, 250);
  }

  function init() {
    initStaggeredReveals();
    initScrollLinkedMotion();
    initMicroInteractions();
    initNavPillAndHUD();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
