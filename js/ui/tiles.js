// Square game tile artwork, shared by the home carousel, library and search.

import { h, escapeHtml, hashHue } from '../util.js';
import { icon } from '../icons.js';
import { artUrl, state } from '../state.js';
import { t } from '../i18n.js';
import { fillPicture, picturesSupported } from './pictures.js';

// Watch visible artwork only; detached/offscreen tiles must not keep retrying.
const imageLoaders = new WeakMap();
const artworkObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) imageLoaders.get(entry.target)?.visible(entry.isIntersecting);
}, { rootMargin: '200px' });

function img(src, cls) {
  // Attach handlers before assigning src, including for cached local artwork.
  const el = h('img', { class: cls, alt: '', decoding: 'async', loading: 'lazy' });
  let visible = false;
  let failed = false;
  let finished = false;
  let retries = 0;
  let timer;
  const clear = () => { clearTimeout(timer); timer = null; };
  const updateBroken = () => {
    const art = el.closest('.tile-art');
    if (art) art.classList.toggle('broken', [...art.querySelectorAll('img')].some((image) => image.dataset.artFailed === 'true'));
  };
  const stop = () => {
    clear();
    finished = true;
    artworkObserver.unobserve(el);
    imageLoaders.delete(el);
  };
  const schedule = () => {
    clear();
    if (!visible || finished) return;
    // Give an in-flight request time to finish; back off after explicit errors.
    timer = setTimeout(retry, failed ? 500 * (2 ** retries) : 12000);
  };
  const retry = () => {
    timer = null;
    if (!el.isConnected) { stop(); return; }
    if (!visible || finished) return;
    if (el.complete && el.naturalWidth > 0) { loaded(); return; }
    if (retries >= 3) {
      el.dataset.artFailed = 'true';
      updateBroken();
      stop();
      return;
    }
    retries++;
    failed = false;
    const url = new URL(src, document.baseURI);
    // Keep artVersion and bypass a cached failed response for this attempt.
    url.searchParams.set('artRetry', String(retries));
    el.loading = 'eager';
    el.src = url.href;
    schedule();
  };
  const loaded = () => {
    if (!el.naturalWidth) return;
    delete el.dataset.artFailed;
    updateBroken();
    stop();
  };
  el.addEventListener('load', loaded);
  el.addEventListener('error', () => {
    if (finished) return;
    failed = true;
    el.dataset.artFailed = 'true';
    updateBroken();
    schedule();
  });
  imageLoaders.set(el, {
    visible(value) {
      if (!el.isConnected) { stop(); return; }
      visible = value;
      if (value && el.complete && el.naturalWidth > 0) loaded();
      else if (value) schedule();
      else clear();
    },
  });
  el.src = src;
  artworkObserver.observe(el);
  return el;
}

/*
 * Tile art as a canvas filled from a worker (ui/pictures.js), scaled to the
 * tile: a hero is 3840 × 1240 and a logo 1280 × 720, and as <img> Chromium
 * decoded each at full size (~17 MB a tile) and parked their data on disk when
 * unused. Scrolling the library through 59 games then waited on that, up to
 * 1.2 s at a time (debug mode). `margin`: art shown scaled up (focus, the
 * composite's zoom) keeps its sharpness. Without workers, the <img> above.
 */
function art(src, cls, { fit = 'cover', margin = 1.1 } = {}) {
  if (!picturesSupported()) return img(src, cls);
  const c = h('canvas', { class: cls });
  fillPicture(c, src, { lazy: true, fit, margin, fallback: () => c.parentNode && c.replaceWith(img(src, cls)) });
  return c;
}

export function placeholder(game) {
  const hue = hashHue(game.name);
  const iconUrl = artUrl(game, 'icon');
  return h(
    'div',
    {
      class: 'tile-art placeholder',
      style: { background: `linear-gradient(140deg, hsl(${hue} 55% 36%), hsl(${(hue + 50) % 360} 60% 16%))` },
    },
    iconUrl ? img(iconUrl, 'ph-icon') : null,
    h('div', { class: 'ph-name', html: escapeHtml(game.name) })
  );
}

/** Build the artwork element for a game tile according to the tile style. */
export function tileArt(game, style = state.settings.tileStyle || 'auto') {
  const grid = artUrl(game, 'grid');
  const hero = artUrl(game, 'hero');
  const logo = artUrl(game, 'logo');
  const capsule = artUrl(game, 'capsule');
  const banner = artUrl(game, 'banner');

  const composite = () =>
    hero && logo ? h('div', { class: 'tile-art composite' }, art(hero, 'ta-bg', { margin: 1.27 }), h('div', { class: 'ta-shade' }), art(logo, 'ta-logo', { fit: 'contain' })) : null;
  const cover = (src, pos = 'center') => (src ? h('div', { class: `tile-art cover pos-${pos}` }, art(src, 'ta-img')) : null);

  const orders = {
    auto: [() => (grid ? cover(grid) : null), composite, () => cover(capsule, 'top'), () => cover(banner), () => cover(hero)],
    hero: [composite, () => cover(capsule, 'top'), () => cover(banner), () => (grid ? cover(grid) : null)],
    capsule: [() => cover(capsule, 'top'), composite, () => cover(banner)],
    banner: [() => cover(banner), composite, () => cover(capsule, 'top')],
    grid: [() => (grid ? cover(grid) : null), composite, () => cover(capsule, 'top'), () => cover(banner)],
  };
  for (const make of orders[style] || orders.auto) {
    const el = make();
    if (el) return el;
  }
  return placeholder(game);
}

/* PlayStation Store tile icon: blue shopping bag with the PS mark, on a dark tile (PS5 home). */
const PS_STORE_BAG = `<svg class="ps-store-bag" viewBox="0 0 64 64" aria-hidden="true">
  <defs><linearGradient id="psStoreBagG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1fa0ff"/><stop offset="1" stop-color="#0060df"/></linearGradient></defs>
  <path d="M23 20v-4a9 9 0 0 1 18 0v4" fill="none" stroke="#e8461b" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M13.5 20h37a2 2 0 0 1 2 1.9l1.9 31.6a3.8 3.8 0 0 1-3.8 4H12.4a3.8 3.8 0 0 1-3.8-4L11.5 21.9a2 2 0 0 1 2-1.9z" fill="url(#psStoreBagG)"/>
  <g transform="translate(20.5 27) scale(0.5)" fill="#fff">
    <path d="M17.2 0v34.6l7.8 2.5V8.1c0-1.4.6-2.3 1.6-2 1.3.4 1.5 1.6 1.5 3v11.6c4.9 2.4 8.7 0 8.7-6.3 0-6.5-2.2-9.4-8.8-11.7C25.4 1.9 20.6.4 17.2 0z"/>
    <path d="M26.5 32.1l12.6-4.5c1.4-.5 1.6-1.2.5-1.6-1.2-.4-3.2-.3-4.7.2l-8.4 3v-4.7l.5-.2s2.4-.9 5.9-1.3c3.4-.4 7.6 0 10.9 1.3 3.7 1.2 4.1 2.9 3.2 4.1-.9 1.2-3.2 2-3.2 2l-17.3 6.2v-4.5z"/>
    <path d="M2.7 31.7c-3.8-1.1-4.4-3.3-2.7-4.6 1.6-1.2 4.3-2.1 4.3-2.1l11.2-4v4.5l-8.1 2.9c-1.4.5-1.6 1.2-.5 1.6 1.2.4 3.3.3 4.7-.2l3.9-1.4v4.1l-.8.1c-3.9.6-8 .4-12-.9z"/>
  </g>
</svg>`;

export function specialArt(kind) {
  if (kind === 'library') {
    return h('div', { class: 'tile-art special library-art', html: icon('psLibrary') });
  }
  if (kind === 'explore') {
    return h('div', { class: 'tile-art special explore-art', html: icon('explore') });
  }
  if (kind === 'store') {
    return h('div', { class: 'tile-art special store-art', html: PS_STORE_BAG });
  }
  if (kind === 'media') {
    return h('div', { class: 'tile-art special media-art', html: icon('music') });
  }
  if (kind === 'add') {
    return h('div', { class: 'tile-art special add-art', html: icon('plus') });
  }
  return h('div', { class: 'tile-art special' });
}
