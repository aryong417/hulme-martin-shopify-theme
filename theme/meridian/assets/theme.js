/**
 * MERIDIAN 0.1 — Vanilla JavaScript foundation.
 * The section markup arrives in phases 2–7; data-meridian-* attributes are
 * the public integration contract. No external libraries or global intervals.
 */
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rootPath = () => document.body?.dataset.meridianRoot || '/';
  const resourcePath = (relative) => `${rootPath().replace(/\/$/, '/')}${relative.replace(/^\//, '')}`;
  const commerceMode = () => document.body?.dataset.meridianCommerceMode || 'both';
  const strings = (() => {
    try { return JSON.parse(document.getElementById('MeridianStrings')?.textContent || '{}'); }
    catch { return {}; }
  })();

  class MeridianTheme {
    constructor() {
      this.searchTimer = null;
      this.searchAbort = null;
      this.lastSearchTrigger = null;
      this.lastDrawerTrigger = null;
      this.scrollFrame = 0;
      this.revealObserver = null;
      this.observedAnimations = new WeakSet();
      this.dropdownBound = new WeakSet();
      this.initialized = false;
    }

    init() {
      if (!this.initialized) {
        this.initialized = true;
        document.documentElement.classList.remove('m-no-js');
        document.documentElement.classList.add('m-js');
        document.addEventListener('click', this.onClick.bind(this));
        document.addEventListener('input', this.onInput.bind(this));
        document.addEventListener('submit', this.onSubmit.bind(this));
        document.addEventListener('change', this.onChange.bind(this));
        document.addEventListener('keydown', this.onKeyDown.bind(this));
        document.addEventListener('cancel', this.onCancel.bind(this), true);
        document.addEventListener('shopify:section:load', (event) => this.refresh(event.target));
        document.addEventListener('shopify:block:select', (event) => { this.revealSelected(event.target); this.heroBlockSelected(event.target); });
        document.addEventListener('shopify:section:unload', (event) => this.clearHeroTimers(event.target));
        window.addEventListener('scroll', () => this.queueScroll(), { passive: true });
        window.addEventListener('resize', () => this.queueScroll(), { passive: true });
        document.addEventListener('visibilitychange', () => {
          $$('[data-meridian-hero]').forEach(hero => {
            if (document.hidden) this.clearHeroTimer(hero); else this.scheduleHeroSlide(hero);
          });
        });
      }
      this.refresh(document);
    }

    refresh(scope = document) {
      this.observeAnimations(scope);
      this.initDropdowns(scope);
      this.initHeroSlides(scope);
      this.initMarquees(scope);
      if (this.getDialog('cart')) this.fetchCart().then(cart => this.renderCart(cart)).catch(() => {});
      this.queueScroll();
      // Future sections are initialized through delegated handlers, so
      // editing/reloading one Shopify section never duplicates listeners.
    }

    onClick(event) {
      const slideButton = event.target.closest('[data-meridian-hero-prev],[data-meridian-hero-next],[data-meridian-hero-dot]');
      if (slideButton) { event.preventDefault(); this.heroControl(slideButton); return; }
      const openSearch = event.target.closest('[data-meridian-search-open]');
      if (openSearch) { event.preventDefault(); this.openSearch(openSearch); return; }
      const closeSearch = event.target.closest('[data-meridian-search-close]');
      if (closeSearch) { event.preventDefault(); this.closeDialog('search'); return; }
      const menuToggle = event.target.closest('[data-meridian-drawer-toggle]');
      if (menuToggle) { event.preventDefault(); this.toggleDrawer(menuToggle); return; }
      const menuClose = event.target.closest('[data-meridian-drawer-close]');
      if (menuClose) { event.preventDefault(); this.closeDialog('mobile'); return; }
      const cartToggle = event.target.closest('[data-meridian-cart-trigger]');
      if (cartToggle) { event.preventDefault(); this.openCart(cartToggle); return; }
      const cartClose = event.target.closest('[data-meridian-cart-close]');
      if (cartClose) { event.preventDefault(); this.closeDialog('cart'); return; }
      const suggestion = event.target.closest('[data-meridian-search-all]');
      if (suggestion) { event.preventDefault(); this.submitSearch(); return; }
      const galleryThumb = event.target.closest('[data-meridian-product-thumb]');
      if (galleryThumb) { event.preventDefault(); this.changeGallery(galleryThumb); return; }
      const plusMinus = event.target.closest('[data-meridian-cart-step]');
      if (plusMinus) {
        event.preventDefault();
        const key = plusMinus.dataset.lineKey;
        const quantity = Number(plusMinus.dataset.quantity);
        if (key && Number.isInteger(quantity) && quantity >= 0) this.changeItem(key, quantity).catch(console.error);
        return;
      }
      // Clicking outside an expanded desktop dropdown closes it.
      if (!event.target.closest('[data-meridian-dropdown]')) {
        $$('[data-meridian-dropdown][open]').forEach((el) => { el.open = false; });
      }
      // Native <dialog> backdrops are clickable where target is the dialog itself.
      const dialog = event.target.closest('dialog[data-meridian-dialog]');
      if (dialog && event.target === dialog) this.closeDialog(dialog.dataset.meridianDialog);
    }

    onInput(event) {
      if (!event.target.matches('[data-meridian-search-input]')) return;
      const query = event.target.value.trim();
      window.clearTimeout(this.searchTimer);
      this.searchAbort?.abort();
      if (!query) { this.clearSuggestions(); return; }
      this.searchTimer = window.setTimeout(() => this.fetchSuggestions(query), 200);
    }

    onKeyDown(event) {
      if (event.key === 'Enter' && event.target.matches('[data-meridian-search-input]')) {
        event.preventDefault();
        this.submitSearch();
      }
      if (event.key === 'Escape') {
        const dropdown = document.activeElement?.closest('[data-meridian-dropdown]');
        if (dropdown?.open) { dropdown.open = false; dropdown.querySelector('summary')?.focus(); event.preventDefault(); return; }
        for (const name of ['search', 'mobile', 'cart']) {
          const dialog = $(`dialog[data-meridian-dialog="${name}"]`);
          if (dialog?.open) { event.preventDefault(); this.closeDialog(name); return; }
        }
      }
    }

    onCancel(event) {
      if (!event.target.matches('dialog[data-meridian-dialog]')) return;
      // Native Escape will close the dialog. Keep trigger states synchronized.
      const dialog = event.target;
      window.queueMicrotask(() => this.afterDialogClose(dialog));
    }

    onChange(event) {
      const variantSelect = event.target.closest('[data-meridian-variant-picker]');
      if (variantSelect) { this.updateVariant(variantSelect); return; }
      const sort = event.target.closest('[data-meridian-sort]');
      if (sort) { sort.form?.requestSubmit(); return; }
      const quantity = event.target.closest('[data-meridian-cart-quantity]');
      if (quantity) {
        const key = quantity.dataset.lineKey;
        const value = Number(quantity.value);
        if (key && Number.isInteger(value) && value >= 0) this.changeItem(key, value).catch(console.error);
      }
    }

    async onSubmit(event) {
      const searchForm = event.target.closest('[data-meridian-search-form]');
      if (searchForm) { event.preventDefault(); this.submitSearch(); return; }
      const addForm = event.target.closest('[data-meridian-product-form], .m-product-form');
      if (addForm && (addForm.closest('[data-meridian-product-root]')?.dataset.commerceMode || commerceMode()) !== 'quote') {
        event.preventDefault();
        const submit = $('[type="submit"]', addForm);
        if (submit) submit.disabled = true;
        try { await this.addItem(new FormData(addForm), addForm.closest('[data-meridian-product-root]')?.dataset.commerceMode || commerceMode()); }
        catch (error) {
          const local = $('[data-meridian-form-error]', addForm);
          if (local) { local.textContent = error.message; local.hidden = false; }
          this.dispatchError(error);
        }
        finally { if (submit) submit.disabled = false; }
      }
      const noteForm = event.target.closest('[data-meridian-cart-note-form]');
      if (noteForm) {
        event.preventDefault();
        this.updateCart({ note: $('[name="note"]', noteForm)?.value || '' }).catch((error) => this.dispatchError(error));
      }
    }

    initDropdowns(scope) {
      const nodes = [
        ...(scope.matches?.('[data-meridian-dropdown]') ? [scope] : []),
        ...$$('[data-meridian-dropdown]', scope)
      ];
      nodes.forEach((node) => {
        if (this.dropdownBound.has(node)) return;
        this.dropdownBound.add(node);
        let closeTimer;
        // CSS handles the visual transition; JavaScript handles hover intent.
        node.addEventListener('pointerenter', (event) => {
          if (event.pointerType !== 'mouse' || !window.matchMedia('(min-width: 990px)').matches) return;
          window.clearTimeout(closeTimer);
          $$('[data-meridian-dropdown][open]').forEach((other) => { if (other !== node) other.open = false; });
          node.open = true;
        });
        node.addEventListener('pointerleave', (event) => {
          if (event.pointerType !== 'mouse') return;
          window.clearTimeout(closeTimer);
          closeTimer = window.setTimeout(() => { if (!node.contains(document.activeElement)) node.open = false; }, 150);
        });
        node.addEventListener('focusout', () => {
          window.setTimeout(() => { if (!node.contains(document.activeElement) && !node.matches(':hover')) node.open = false; }, 170);
        });
        node.querySelector('summary')?.addEventListener('click', () => {
          window.clearTimeout(closeTimer);
          $$('[data-meridian-dropdown][open]').forEach((other) => { if (other !== node) other.open = false; });
        });
      });
    }

    queueScroll() {
      if (this.scrollFrame) return;
      this.scrollFrame = window.requestAnimationFrame(() => {
        this.scrollFrame = 0;
        this.updateScrollState();
      });
    }

    updateScrollState() {
      const header = $('[data-meridian-header]');
      if (header) {
        const announcement = $('[data-meridian-announcement]');
        const threshold = announcement ? announcement.getBoundingClientRect().height : 0;
        const scrolled = window.scrollY > Math.max(4, threshold - 2);
        const sticky = header.dataset.meridianSticky !== 'false';
        header.classList.toggle('is-scrolled', sticky && scrolled);
        header.dataset.scrollState = sticky && scrolled ? 'scrolled' : 'rest';
        document.documentElement.style.setProperty('--m-header-rendered-height', `${Math.round(header.getBoundingClientRect().height)}px`);
      }
      const progress = $('[data-meridian-scroll-progress]');
      if (progress) {
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        progress.style.transform = `scaleX(${Math.min(1, Math.max(0, window.scrollY / max))})`;
      }
    }

    revealSelected(element) {
      if (element?.classList?.contains('m-animate')) element.classList.add('is-inview');
      $$('.m-animate', element).forEach((node) => node.classList.add('is-inview'));
    }

    observeAnimations(scope) {
      const nodes = [...(scope.matches?.('.m-animate') ? [scope] : []), ...$$('.m-animate', scope)];
      const disabled = document.documentElement.dataset.meridianMotion !== 'true' || prefersReducedMotion() || document.documentElement.dataset.meridianEditor === 'true';
      if (disabled || !('IntersectionObserver' in window)) {
        nodes.forEach((node) => node.classList.add('is-inview'));
        return;
      }
      if (!this.revealObserver) {
        const threshold = Math.min(1, Math.max(0, Number(document.body?.dataset.meridianAnimationThreshold || 10) / 100));
        this.revealObserver = new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            const node = entry.target;
            const once = node.dataset.animationOnce !== 'false' && document.body.dataset.meridianAnimationOnce !== 'false';
            if (entry.isIntersecting) {
              node.classList.add('is-inview');
              if (once) this.revealObserver.unobserve(node);
            } else if (!once) node.classList.remove('is-inview');
          });
        }, { threshold });
      }
      nodes.forEach((node) => {
        if (node.dataset.animationTrigger === 'load' || node.dataset.mAnimation === 'none') {
          node.classList.add('is-inview');
        } else if (!this.observedAnimations.has(node)) {
          this.observedAnimations.add(node);
          this.revealObserver.observe(node);
        }
      });
    }

    getDialog(name) { return $(`dialog[data-meridian-dialog="${name}"]`); }
    showDialog(dialog) {
      if (!dialog) return false;
      if (dialog.showModal) { if (!dialog.open) dialog.showModal(); }
      else { dialog.hidden = false; dialog.setAttribute('open', ''); dialog.setAttribute('aria-modal', 'true'); }
      document.body.classList.add('m-has-modal');
      return true;
    }
    closeDialog(name) {
      const dialog = this.getDialog(name);
      if (!dialog) return;
      if (dialog.close && dialog.open) dialog.close();
      else { dialog.removeAttribute('open'); dialog.hidden = true; }
      this.afterDialogClose(dialog);
    }
    afterDialogClose(dialog) {
      if (!$$('dialog[data-meridian-dialog][open]').length) document.body.classList.remove('m-has-modal');
      if (dialog.dataset.meridianDialog === 'search') {
        this.searchAbort?.abort();
        window.clearTimeout(this.searchTimer);
        this.lastSearchTrigger?.focus();
      }
      if (dialog.dataset.meridianDialog === 'mobile') this.lastDrawerTrigger?.focus();
      $$('[aria-controls]', document).forEach((trigger) => {
        if (trigger.getAttribute('aria-controls') === dialog.id) trigger.setAttribute('aria-expanded', 'false');
      });
    }

    openSearch(trigger) {
      const dialog = this.getDialog('search');
      this.lastSearchTrigger = trigger;
      if (!this.showDialog(dialog)) return;
      if (dialog.id) trigger.setAttribute('aria-controls', dialog.id);
      trigger.setAttribute('aria-expanded', 'true');
      $('[data-meridian-search-input]', dialog)?.focus();
    }
    toggleDrawer(trigger) {
      const dialog = this.getDialog('mobile');
      if (!dialog) return;
      if (dialog.open) { this.closeDialog('mobile'); return; }
      this.lastDrawerTrigger = trigger;
      this.showDialog(dialog);
      if (dialog.id) trigger.setAttribute('aria-controls', dialog.id);
      trigger.setAttribute('aria-expanded', 'true');
      $('[data-meridian-drawer-close], a, button', dialog)?.focus();
    }
    submitSearch() {
      const query = $('[data-meridian-search-input]')?.value.trim();
      if (query) window.location.assign(`${resourcePath('search')}?q=${encodeURIComponent(query)}`);
    }
    clearSuggestions() {
      const target = $('[data-meridian-search-suggestions]');
      if (target) { target.replaceChildren(); target.hidden = true; }
      const input = $('[data-meridian-search-input]');
      if (input) input.setAttribute('aria-expanded', 'false');
    }
    async fetchSuggestions(query) {
      this.searchAbort?.abort();
      this.searchAbort = new AbortController();
      const results = $('[data-meridian-search-suggestions]');
      if (!results) return;
      const limit = Math.max(2, Math.min(10, Number(results.dataset.limit || 6)));
      const params = new URLSearchParams({ q: query, 'resources[type]': 'product,page,article,collection', 'resources[limit]': String(limit) });
      try {
        const res = await fetch(`${resourcePath('search/suggest.json')}?${params}`, { signal: this.searchAbort.signal, headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`Search request failed (${res.status})`);
        if ($('[data-meridian-search-input]')?.value.trim() !== query) return;
        const json = await res.json();
        this.renderSuggestions(json.resources?.results || {}, query, results);
      } catch (error) {
        if (error.name !== 'AbortError') {
          this.clearSuggestions();
          document.dispatchEvent(new CustomEvent('meridian:search-error', { detail: { error } }));
        }
      }
    }
    renderSuggestions(results, query, target) {
      target.replaceChildren();
      const entries = [
        ...((results.products || []).map((r) => ({ ...r, kind: strings.product || 'Product', kindKey: 'product' }))),
        ...((results.collections || []).map((r) => ({ ...r, kind: strings.collection || 'Collection', kindKey: 'collection' }))),
        ...((results.pages || []).map((r) => ({ ...r, kind: strings.page || 'Page', kindKey: 'page' }))),
        ...((results.articles || []).map((r) => ({ ...r, kind: strings.article || 'Article', kindKey: 'article' })))
      ];
      entries.forEach((item) => {
        const path = typeof item.url === 'string' ? item.url : '';
        if (!path) return;
        const url = new URL(path, window.location.origin);
        if (url.origin !== window.location.origin) return;
        const a = document.createElement('a');
        a.href = url.href;
        a.className = 'm-search-suggestion';
        const type = document.createElement('small'); type.textContent = item.kind;
        const title = document.createElement('span'); title.className = 'm-suggest-title'; title.textContent = item.title || '';
        const candidateImage = typeof item.image === 'string' ? item.image : (typeof item.featured_image?.url === 'string' ? item.featured_image.url : '');
        if (candidateImage) {
          const imageUrl = new URL(candidateImage, location.origin);
          if (['http:', 'https:'].includes(imageUrl.protocol)) {
            const img = document.createElement('img');
            img.src = imageUrl.href; img.width = 44; img.height = 44; img.loading = 'lazy';
            img.alt = ''; a.append(img);
          }
        }
        a.append(type, title);
        // Predictive search price is returned as a string formatted with the
        // shop currency. Never guess a conversion from integer cents here.
        if (item.kindKey === 'product' && commerceMode() !== 'quote' && item.price != null) {
          const price = document.createElement('span'); price.className = 'm-suggest-price';
          price.textContent = String(item.price);
          a.append(price);
        }
        target.append(a);
      });
      if (!target.children.length) {
        const empty = document.createElement('div');
        empty.className = 'm-search-suggestion--empty';
        empty.textContent = strings.no_suggestions || 'No suggestions found';
        target.append(empty);
      }
      const all = document.createElement('button');
      all.type = 'button'; all.className = 'm-search-suggestion m-search-suggestion--all';
      all.dataset.meridianSearchAll = '';
      all.textContent = (strings.search_for || 'Search for “__QUERY__”').replace('__QUERY__', query) + ' →';
      target.append(all);
      target.hidden = false;
      $('[data-meridian-search-input]')?.setAttribute('aria-expanded', 'true');
    }


    initHeroSlides(scope = document) {
      const heroes = $$('[data-meridian-hero]', scope);
      if (scope.matches?.('[data-meridian-hero]')) heroes.unshift(scope);
      heroes.forEach(hero => {
        const slides = $$('[data-meridian-slide]', hero).filter(slide => slide.closest('[data-meridian-hero]') === hero);
        if (!slides.length) return;
        this.clearHeroTimer(hero);
        const previous = slides.findIndex(slide => slide.classList.contains('is-active'));
        this.setHeroSlide(hero, previous >= 0 ? previous : 0, false);
        const controls = $('[data-meridian-hero-controls]', hero);
        if (controls) controls.hidden = !(hero.dataset.meridianSlideshow === 'true' && slides.length > 1 && hero.dataset.meridianSlideControls === 'true');
        const dots = $('[data-meridian-hero-dots]', hero);
        if (dots) {
          dots.replaceChildren();
          if (hero.dataset.meridianSlideshow === 'true' && slides.length > 1) {
            slides.forEach((slide, i) => {
              const btn = document.createElement('button');
              btn.type = 'button'; btn.className = 'm-hero__dot';
              btn.dataset.meridianHeroDot = String(i);
              btn.setAttribute('aria-label', (hero.dataset.slideLabel || "Go to slide __NUMBER__").replace("__NUMBER__", String(i + 1)));
              btn.setAttribute('aria-current', i === (previous >= 0 ? previous : 0) ? 'true' : 'false');
              dots.append(btn);
            });
          }
        }
        this.scheduleHeroSlide(hero);
      });
    }
    clearHeroTimer(hero) {
      if (hero._meridianSlideTimer) clearTimeout(hero._meridianSlideTimer);
      hero._meridianSlideTimer = null;
    }
    clearHeroTimers(root = document) {
      if (root.matches?.('[data-meridian-hero]')) this.clearHeroTimer(root);
      $$('[data-meridian-hero]', root).forEach(hero => this.clearHeroTimer(hero));
    }
    scheduleHeroSlide(hero) {
      this.clearHeroTimer(hero);
      if (hero.dataset.meridianSlideshow !== 'true' || hero.dataset.meridianAutoplay !== 'true' ||
          prefersReducedMotion() || document.documentElement.dataset.meridianEditor === 'true' || document.hidden) return;
      const delay = Math.max(3000, Number(hero.dataset.meridianSlideDelay) || 7000);
      hero._meridianSlideTimer = setTimeout(() => {
        const slides = $$('[data-meridian-slide]', hero);
        if (slides.length < 2 || !hero.isConnected) return;
        const current = slides.findIndex(el => el.classList.contains('is-active'));
        this.setHeroSlide(hero, (current + 1) % slides.length, true);
      }, delay);
    }
    setHeroSlide(hero, requestedIndex, reschedule = true) {
      const slides = $$('[data-meridian-slide]', hero);
      if (!slides.length) return;
      const index = (requestedIndex + slides.length) % slides.length;
      slides.forEach((slide, i) => {
        const active = i === index;
        slide.classList.toggle('is-active', active);
        slide.setAttribute('aria-hidden', String(!active));
        if ('inert' in slide) slide.inert = !active;
        $$('video', slide).forEach(video => {
          if (!active || prefersReducedMotion()) video.pause();
          else if (hero.dataset.meridianSlideshow === 'true' && video.autoplay) video.play().catch(() => {});
        });
      });
      $$('[data-meridian-hero-dot]', hero).forEach((dot, i) => dot.setAttribute('aria-current', String(i === index)));
      if (reschedule) this.scheduleHeroSlide(hero);
    }
    heroControl(button) {
      const hero = button.closest('[data-meridian-hero]');
      if (!hero) return;
      const slides = $$('[data-meridian-slide]', hero);
      if (!slides.length) return;
      const current = slides.findIndex(slide => slide.classList.contains('is-active'));
      const next = button.hasAttribute('data-meridian-hero-dot') ? Number(button.dataset.meridianHeroDot) :
        current + (button.hasAttribute('data-meridian-hero-prev') ? -1 : 1);
      this.setHeroSlide(hero, next, true);
    }
    heroBlockSelected(block) {
      const hero = block.closest('[data-meridian-hero]');
      const slide = block.closest('[data-meridian-slide]');
      if (hero && slide) {
        this.clearHeroTimer(hero);
        this.setHeroSlide(hero, $$('[data-meridian-slide]', hero).indexOf(slide), false);
      }
    }
    initMarquees(scope = document) {
      const marquees = $$('[data-meridian-marquee]', scope);
      if (scope.matches?.('[data-meridian-marquee]')) marquees.unshift(scope);
      marquees.forEach(marquee => {
        const track = $('[data-meridian-marquee-track]', marquee);
        const original = $('[data-meridian-marquee-segment]', marquee);
        if (!track || !original) return;
        $$('[data-meridian-marquee-clone]', track).forEach(el => el.remove());
        const clone = original.cloneNode(true);
        clone.removeAttribute('data-meridian-marquee-segment');
        clone.setAttribute('data-meridian-marquee-clone', '');
        clone.setAttribute('aria-hidden', 'true');
        clone.setAttribute('inert', '');
        $$('*', clone).forEach(el => {
          el.removeAttribute('id');
          Array.from(el.attributes).forEach(attr => {
            if (attr.name.startsWith('data-shopify')) el.removeAttribute(attr.name);
          });
        });
        track.append(clone);
        marquee.dataset.ready = 'true';
      });
    }

    money(cents) {
      const currency = document.body.dataset.meridianCurrency || 'GBP';
      try { return new Intl.NumberFormat(document.documentElement.lang || 'en-GB', { style: 'currency', currency }).format(Number(cents || 0) / 100); }
      catch { return `${(Number(cents || 0) / 100).toFixed(2)} ${currency}`; }
    }
    changeGallery(button) {
      const root = button.closest('[data-meridian-product-root]');
      const image = $('[data-meridian-gallery-current] img', root);
      if (!root || !image || !button.dataset.url) return;
      image.src = button.dataset.url;
      image.srcset = '';
      image.alt = button.dataset.alt || '';
      $$('[data-meridian-product-thumb]', root).forEach(b => {
        const chosen = b === button; b.classList.toggle('is-active', chosen); b.setAttribute('aria-pressed', String(chosen));
      });
    }
    updateVariant(select) {
      const root = select.closest('[data-meridian-product-root]');
      if (!root) return;
      let variants = [];
      try { variants = JSON.parse($('[data-meridian-product-variants]', root)?.textContent || '[]'); } catch { return; }
      const variant = variants.find(v => String(v.id) === select.value);
      if (!variant) return;
      const price = $('[data-meridian-product-price]', root);
      const compare = $('[data-meridian-product-compare]', root);
      const sku = $('[data-meridian-product-sku]', root);
      const stock = $('[data-meridian-product-stock]', root);
      const button = $('[data-meridian-add-button]', root);
      const buttonLabel = $('[data-meridian-add-label]', root);
      if (price) price.textContent = this.money(variant.price);
      if (compare) { compare.hidden = !(variant.compare_at_price > variant.price); compare.textContent = this.money(variant.compare_at_price); }
      if (sku) sku.textContent = variant.sku || '';
      const unit = $('[data-meridian-product-unit]', root);
      if (unit) unit.textContent = variant.unit_price && variant.unit_price_measurement ? `${this.money(variant.unit_price)} / ${variant.unit_price_measurement.reference_unit || ''}` : '';
      if (variant.featured_image?.src) {
        const main = $('[data-meridian-gallery-current] img', root);
        if (main) { main.src = variant.featured_image.src; main.srcset = ''; main.alt = variant.featured_image.alt || ''; }
      }
      if (stock) stock.textContent = variant.available ? (strings.in_stock || 'In stock') : (strings.sold_out || 'Sold out');
      if (button) button.disabled = !variant.available;
      if (buttonLabel) buttonLabel.textContent = variant.available ? (strings.add_to_cart || 'Add to cart') : (strings.sold_out || 'Sold out');
      const quote = $('[data-meridian-quote-link]', root);
      if (quote) { const u = new URL(quote.href, window.location.href); u.searchParams.set('variant', variant.id); quote.href = u.href; }
      const nextUrl = new URL(window.location.href); nextUrl.searchParams.set('variant', variant.id);
      window.history.replaceState({ ...window.history.state }, '', nextUrl.href);
    }
    async cartRequest(endpoint, options = {}) {
      const response = await fetch(resourcePath(endpoint), {
        credentials: 'same-origin',
        headers: { Accept: 'application/json', ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) },
        ...options
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.description || error.message || `Cart request failed (${response.status})`);
      }
      return response.json();
    }
    fetchCart() { return this.cartRequest('cart.js'); }
    async addItem(formData, mode = commerceMode()) {
      if (mode === 'quote') throw new Error(strings.cart_disabled || 'Cart is disabled in quote-only mode.');
      await this.cartRequest('cart/add.js', { method: 'POST', body: formData });
      return this.cartChanged();
    }
    async changeItem(key, quantity) {
      await this.cartRequest('cart/change.js', { method: 'POST', body: JSON.stringify({ id: key, quantity }) });
      return this.cartChanged();
    }
    async updateCart(updates) {
      await this.cartRequest('cart/update.js', { method: 'POST', body: JSON.stringify(updates) });
      return this.cartChanged();
    }
    async cartChanged() {
      const cart = await this.fetchCart();
      document.dispatchEvent(new CustomEvent('meridian:cart-updated', { detail: { cart } }));
      $$('[data-meridian-cart-count]').forEach((node) => { node.textContent = String(cart.item_count); });
      this.renderCart(cart);
      if (document.body.dataset.meridianCartMode !== 'page') this.openCart(null, cart);
      return cart;
    }
    async openCart(trigger, cartData) {
      if (document.body.dataset.meridianCartMode === 'page') { window.location.assign(resourcePath('cart')); return; }
      const dialog = this.getDialog('cart');
      if (!dialog) { if (trigger) window.location.assign(resourcePath('cart')); return; }
      this.showDialog(dialog);
      if (trigger && dialog.id) trigger.setAttribute('aria-controls', dialog.id);
      try { this.renderCart(cartData || await this.fetchCart()); }
      catch (error) { this.dispatchError(error); }
    }
    renderCart(cart) {
      const root = $('[data-meridian-cart-items]');
      if (!cart) return;
      $$('[data-meridian-cart-count]').forEach(node => { node.textContent = String(cart.item_count); node.hidden = cart.item_count < 1; });
      if (!root) return;
      root.replaceChildren();
      if (!cart.items?.length) {
        const empty = document.createElement('p'); empty.className = 'm-cart-drawer__empty'; empty.textContent = strings.cart_empty || 'Your cart is empty'; root.append(empty);
      }
      for (const item of cart.items || []) {
        const row = document.createElement('article'); row.className = 'm-cart-line';
        const imageLink = document.createElement('a'); imageLink.href = item.url || resourcePath('cart'); imageLink.className = 'm-cart-line__image';
        if (item.image) { const img = document.createElement('img'); img.src = item.image; img.alt = ''; img.loading = 'lazy'; img.width = 104; img.height = 104; imageLink.append(img); }
        const content = document.createElement('div'); content.className = 'm-cart-line__info';
        const title = document.createElement('a'); title.className = 'm-cart-line__title'; title.href = item.url || resourcePath('cart'); title.textContent = item.product_title || item.title;
        content.append(title);
        if (item.variant_title && item.variant_title !== 'Default Title') { const variant = document.createElement('small'); variant.textContent = item.variant_title; content.append(variant); }
        const price = document.createElement('strong'); price.className = 'm-cart-line__price'; price.textContent = this.money(item.final_line_price); content.append(price);
        const tools = document.createElement('div'); tools.className = 'm-cart-line__tools';
        const dec = document.createElement('button'); dec.type = 'button'; dec.dataset.meridianCartStep = ''; dec.dataset.lineKey = item.key; dec.dataset.quantity = String(Math.max(0, item.quantity - 1)); dec.textContent = '−'; dec.setAttribute('aria-label', 'Decrease quantity');
        const number = document.createElement('input'); number.type = 'number'; number.min = '0'; number.step = '1'; number.value = String(item.quantity); number.dataset.meridianCartQuantity = ''; number.dataset.lineKey = item.key; number.setAttribute('aria-label', strings.cart_line_quantity?.replace('__COUNT__', item.quantity) || 'Quantity');
        const inc = document.createElement('button'); inc.type = 'button'; inc.dataset.meridianCartStep = ''; inc.dataset.lineKey = item.key; inc.dataset.quantity = String(item.quantity + 1); inc.textContent = '+'; inc.setAttribute('aria-label', 'Increase quantity');
        const remove = document.createElement('button'); remove.type = 'button'; remove.dataset.meridianCartStep = ''; remove.dataset.lineKey = item.key; remove.dataset.quantity = '0'; remove.className = 'm-cart-line__remove'; remove.textContent = strings.remove || 'Remove';
        tools.append(dec, number, inc, remove); content.append(tools); row.append(imageLink, content); root.append(row);
      }
      const subtotal = $('[data-meridian-cart-subtotal]');
      if (subtotal) subtotal.textContent = this.money(cart.total_price);
      const note = $('[data-meridian-cart-note]');
      if (note && document.activeElement !== note) note.value = cart.note || '';
      const checkout = $('[data-meridian-checkout]'); if (checkout) checkout.disabled = !cart.item_count;
      const shipping = $('[data-meridian-free-shipping]');
      if (shipping) {
        const amount = Math.max(0, Number(shipping.dataset.threshold || 0) - cart.total_price);
        shipping.textContent = amount === 0 ? (strings.free_shipping_done || 'Free shipping qualified') : (strings.free_shipping_remaining || 'Spend __AMOUNT__ for free shipping').replace('__AMOUNT__', this.money(amount));
      }
      const error = $('[data-meridian-cart-error]'); if (error) error.hidden = true;
    }
    dispatchError(error) {
      document.dispatchEvent(new CustomEvent('meridian:cart-error', { detail: { error } }));
      const errorDisplay = $('[data-meridian-cart-error]');
      if (errorDisplay) { errorDisplay.textContent = error.message; errorDisplay.hidden = false; }
    }
  }

  const theme = new MeridianTheme();
  window.MeridianTheme = theme;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => theme.init(), { once: true });
  else theme.init();
})();

/* MERIDIAN Phase 7: standalone gift-card printing, classic customer address actions. */
document.addEventListener('click', (event) => {
  const printButton = event.target.closest('[data-meridian-print]');
  if (printButton) { window.print(); return; }
  const deleteButton = event.target.closest('[data-meridian-address-delete]');
  if (deleteButton && !window.confirm(deleteButton.dataset.meridianDeleteConfirm || '')) event.preventDefault();
});
document.addEventListener('DOMContentLoaded', () => {
  const machine = document.getElementById('QuoteMachine');
  if (machine && !machine.value) {
    const preselected = new URLSearchParams(window.location.search).get('product');
    if (preselected) machine.value = preselected.replaceAll('-', ' ').slice(0, 120);
  }
  document.querySelectorAll('select[name="address[country]"]').forEach(country => {
    const expected = country.dataset.default;
    if (expected) {
      for (const option of country.options) {
        if (option.value === expected || option.text === expected) { option.selected = true; break; }
      }
    }
    const province = country.closest('form')?.querySelector('[data-meridian-province-select]');
    if (!province) return;
    const sync = () => {
      const prev = province.dataset.default || province.value;
      let values = [];
      try { values = JSON.parse(country.selectedOptions[0]?.dataset.provinces || '[]'); } catch (_) { values = []; }
      province.replaceChildren();
      const placeholder = new Option('—', ''); province.add(placeholder);
      for (const [code, name] of values) province.add(new Option(name, name));
      province.disabled = values.length === 0;
      for (const option of province.options) {
        if (option.value === prev || option.text === prev) { province.value = option.value; break; }
      }
    };
    country.addEventListener('change', () => { province.dataset.default = '';sync(); });
    sync();
  });
});
