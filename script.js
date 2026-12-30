document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.fade-in-load').forEach((el, i) => {
    setTimeout(() => el.classList.add('visible'), 150 + i * 120);
  });

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });

  document.querySelectorAll('.gallery .fade-in, .stills .fade-in, .about.fade-in').forEach((el) => observer.observe(el));

  document.querySelectorAll('.video-facade').forEach((el) => {
    el.addEventListener('click', () => {
      if (!el.classList.contains('video-facade')) return;
      const src = el.dataset.src;
      const thumb = el.querySelector('.v-thumb');
      const video = document.createElement('video');
      if (thumb) video.poster = thumb.src;
      video.controls = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      const source = document.createElement('source');
      source.src = src;
      source.type = 'video/mp4';
      video.appendChild(source);
      el.innerHTML = '';
      el.appendChild(video);
      el.classList.remove('video-facade');
      video.play().catch(() => {});
    }, { once: true });
  });

  const navLinks = document.querySelectorAll('.site-nav nav a[href^="#"]');
  if (navLinks.length) {
    const sections = Array.from(navLinks)
      .map((link) => document.querySelector(link.getAttribute('href')))
      .filter(Boolean);

    const setActive = (id) => {
      navLinks.forEach((link) => {
        link.classList.toggle('active', link.getAttribute('href') === `#${id}`);
      });
    };

    const spyObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) setActive(entry.target.id);
      });
    }, { rootMargin: '0px 0px -70% 0px', threshold: 0 });

    sections.forEach((section) => spyObserver.observe(section));
  }

  const siteNav = document.querySelector('.site-nav');
  const hero = document.querySelector('.hero');
  if (siteNav && hero) {
    const navScrollObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        siteNav.classList.toggle('solid', !entry.isIntersecting);
      });
    }, { rootMargin: `-${siteNav.offsetHeight}px 0px 0px 0px`, threshold: 0 });
    navScrollObserver.observe(hero);
  }

  const portraitVideoObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) {
        const vid = entry.target.querySelector('video');
        if (vid && !vid.paused) vid.pause();
      }
    });
  }, { threshold: 0 });

  document.querySelectorAll('.gallery-item.portrait').forEach((el) => portraitVideoObserver.observe(el));

  const stills = Array.from(document.querySelectorAll('.still'));

  const filterButtons = Array.from(document.querySelectorAll('.still-filters button'));
  const applyFilter = (key) => {
    stills.forEach((img) => {
      img.hidden = Boolean(key) && img.dataset.cat !== key;
      // A category can have its own photo order
      img.style.order = key ? img.dataset.catPos || '' : '';
    });
    document.querySelector('.stills-grid').classList.toggle('filtered', Boolean(key));
    filterButtons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.filter === key)));
  };
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.filter;
      applyFilter(key);
      // Keep the category in the address, so a link to it can be shared
      history.replaceState(null, '', key ? `#${key}` : location.pathname);
    });
  });
  const linkedFilter = location.hash.slice(1);
  if (linkedFilter && filterButtons.some((btn) => btn.dataset.filter === linkedFilter)) applyFilter(linkedFilter);

  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  if (lightbox && lightboxImg) {
    let current = null;

    const neighbor = (step) => {
      const shown = stills.filter((img) => !img.hidden).sort((a, b) => a.style.order - b.style.order);
      return shown[(shown.indexOf(current) + step + shown.length) % shown.length];
    };

    const show = (img) => {
      current = img;
      lightboxImg.src = img.src;
      [1, -1].forEach((step) => { new Image().src = neighbor(step).src; });
    };

    stills.forEach((img) => {
      img.addEventListener('click', () => {
        show(img);
        lightbox.classList.add('open');
      });
    });

    const closeLightbox = () => {
      lightbox.classList.remove('open');
      lightboxImg.removeAttribute('src');
      current = null;
    };

    lightbox.addEventListener('click', (e) => {
      if (e.target.closest('.lightbox-prev')) show(neighbor(-1));
      else if (e.target.closest('.lightbox-next')) show(neighbor(1));
      else if (e.target === lightbox || e.target.closest('.lightbox-close')) closeLightbox();
    });

    document.addEventListener('keydown', (e) => {
      if (!current) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') show(neighbor(-1));
      if (e.key === 'ArrowRight') show(neighbor(1));
    });

    let touchStart = null;
    lightbox.addEventListener('touchstart', (e) => {
      // Two fingers means zooming, not swiping
      touchStart = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    lightbox.addEventListener('touchend', (e) => {
      if (!touchStart || !current) return;
      const dx = e.changedTouches[0].clientX - touchStart.x;
      const dy = e.changedTouches[0].clientY - touchStart.y;
      touchStart = null;
      const zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
      if (!zoomed && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) show(neighbor(dx < 0 ? 1 : -1));
    });
  }
});
