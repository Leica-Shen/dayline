import { TRAINS, TIME_PRESETS } from '../core/config.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function fmtKm(meters) {
  if (!Number.isFinite(meters)) return '—';
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.max(0, Math.round(meters))} m`;
}

function timeLabel(id) {
  return TIME_PRESETS[id]?.clock || '';
}

export class UI {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.layerStack = [];
    this.focusHistory = new Map();
    this.radioTimer = null;
    this.selectedTrainId = localStorage.getItem('dayline.train') || 'cr400af';
    this.selectedTimeId = localStorage.getItem('dayline.time') || 'dusk';
    this.homeReady = false;
    this.journalEntries = [];
    this.selectedJournalId = null;
    this.started = false;
    this.touchThrottle = false;
    this.touchBrake = false;
    this.hintTimer = null;
    this.cachedHud = {};
    this.init();
  }

  init() {
    this.home = $('#home-screen');
    this.hud = $('#hud');
    this.loader = $('#loader');
    this.radio = $('#radio-toast');
    this.pauseOverlay = $('#pause-overlay');
    this.trainName = $('#home-train-name');
    this.homeClock = $('#home-clock');
    this.giftInput = $('#gift-input');
    this.giftForm = $('#gift-form');
    this.giftFeedback = $('#gift-feedback');
    this.giftSuccess = $('#gift-success');
    this.letterCount = $('#hud-letter-count');
    this.journeyTransition = $('#journey-transition');
    this.cinemaBars = $('#cinema-bars');
    this.viewCut = $('#view-cut');
    this.btnCamera = $('#btn-camera');
    this.cameraMode = 'chase';
    this.cutTimer = null;

    this.bindGlobal();
    this.bindHome();
    this.bindDrawers();
    this.bindHud();
    this.bindPause();
    this.bindGift();
    this.bindTouch();
    this.renderTrainList();
    this.setSelectedTrain(this.selectedTrainId, false);
    this.setActiveTime(this.selectedTimeId);
    this.updateSoundButton();
    this.watchViewport();
  }

  bindGlobal() {
    document.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => this.closeLayer(el.dataset.close));
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && this.layerStack.length) this.trapFocus(e);
    });
    window.addEventListener('resize', () => {
      if (this.layerStack.includes('map-overlay')) {
        this.callbacks.onMapResize?.();
      }
    });
  }

  bindHome() {
    $('#btn-begin').addEventListener('click', () => this.callbacks.onStart?.());
    $$('[data-action]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const action = el.dataset.action;
        if (action === 'open-trains') this.openLayer('train-panel');
        else if (action === 'open-gift') this.openGift();
        else if (action === 'open-about') this.openLayer('about-panel');
        else if (action === 'home-logo') window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
    $$('[data-time]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.dataset.time;
        if (!id) return;
        this.setActiveTime(id);
        this.callbacks.onTimeChange?.(id);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !this.started && !this.layerStack.length && !this.isTextInputFocused()) {
        if (this.homeReady) this.callbacks.onStart?.();
      }
    });
  }

  bindDrawers() {
    $('#btn-train-apply').addEventListener('click', () => {
      localStorage.setItem('dayline.train', this.selectedTrainId);
      this.closeLayer('train-panel');
      this.callbacks.onTrainApplied?.(this.selectedTrainId);
    });
    $('#btn-pause-about').addEventListener('click', () => this.openLayer('about-panel'));
  }

  bindHud() {
    $('#btn-letters').addEventListener('click', () => {
      this.callbacks.onOpenLetters?.();
    });
    $('#btn-sound').addEventListener('click', () => {
      this.callbacks.onToggleSound?.();
    });
    $('#btn-pause').addEventListener('click', () => this.callbacks.onPause?.());
    this.btnCamera?.addEventListener('click', () => this.callbacks.onCameraCycle?.());
    $$('.view-chip').forEach((chip) => {
      chip.addEventListener('click', () => this.callbacks.onCameraSelect?.(chip.dataset.camera));
    });
    $('#radio-close').addEventListener('click', () => this.hideRadio());
    $('#btn-resume-top').addEventListener('click', () => this.resumeFromPause());
    $('#btn-resume').addEventListener('click', () => this.resumeFromPause());
    $('#minimap-open').addEventListener('click', () => {
      this.callbacks.onMapOpen?.();
    });
    $$('[data-lane]').forEach((button) => {
      if (button.closest('.switch-panel') || button.closest('.touch-controls')) {
        button.addEventListener('click', () => {
          this.callbacks.onLaneSelect?.(Number(button.dataset.lane));
        });
      }
    });
    $('#btn-pause-gift').addEventListener('click', () => this.openGift());
    $('#btn-restart').addEventListener('click', () => {
      this.closeLayer('pause-overlay');
      this.callbacks.onRestart?.();
    });
  }

  bindPause() {
    this.pauseOverlay.setAttribute('aria-hidden', 'true');
  }

  bindGift() {
    this.giftForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = this.giftInput.value.trim();
      if (!code) {
        this.giftFeedback.textContent = '还差一个数字。';
        return;
      }
      this.callbacks.onGiftSubmit?.(code);
    });
    this.giftInput.addEventListener('input', () => {
      this.giftInput.value = this.giftInput.value.replace(/[^\d]/g, '');
      this.giftFeedback.textContent = '';
    });
  }

  bindTouch() {
    const throttle = $('[data-touch="throttle"]');
    const brake = $('[data-touch="brake"]');
    const bind = (el, type) => {
      if (!el) return;
      const down = (e) => {
        e.preventDefault();
        el.classList.add('is-down');
        if (type === 'throttle') this.touchThrottle = true;
        else this.touchBrake = true;
        this.callbacks.onTouchStateChange?.();
      };
      const up = (e) => {
        if (e) e.preventDefault();
        el.classList.remove('is-down');
        if (type === 'throttle') this.touchThrottle = false;
        else this.touchBrake = false;
        this.callbacks.onTouchStateChange?.();
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'touch') up(e);
      });
    };
    bind(throttle, 'throttle');
    bind(brake, 'brake');
  }

  watchViewport() {
    const media = window.matchMedia('(pointer: coarse)');
    this.coarsePointer = media.matches;
  }

  renderTrainList() {
    const list = $('#train-list');
    list.innerHTML = '';
    TRAINS.forEach((train, i) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'train-card';
      card.dataset.train = train.id;
      card.setAttribute('role', 'option');
      card.setAttribute('aria-selected', train.id === this.selectedTrainId ? 'true' : 'false');
      card.style.setProperty('--accent', train.accent);
      card.innerHTML = `
        <span class="train-card__index">0${i + 1}</span>
        <span class="train-card__main">
          <span class="train-card__country"><i style="background:${train.accent}"></i>${train.countryEn} · ${train.country}</span>
          <h3>${train.nameZh}<span>${train.serial}</span></h3>
          <p class="train-card__blurb">${train.blurb}</p>
          <span class="train-card__stripe"><span style="width:66%;background:${train.body}"></span><span style="width:22%;background:${train.accent}"></span><span style="width:12%;background:${train.accentSecondary}"></span></span>
        </span>
        <span class="train-card__spec"><strong>${train.maxSpeed}<small>km/h</small></strong>${train.spec.replace(' · ', '<br />')}</span>
      `;
      card.addEventListener('click', () => {
        if (card.classList.contains('is-selected')) return;
        this.setSelectedTrain(train.id, true);
      });
      list.appendChild(card);
    });
  }

  setSelectedTrain(id, notify = false) {
    if (!TRAINS.some((t) => t.id === id)) id = 'cr400af';
    this.selectedTrainId = id;
    localStorage.setItem('dayline.train', id);
    const train = TRAINS.find((t) => t.id === id);
    $$('.train-card').forEach((card) => {
      const active = card.dataset.train === id;
      card.classList.toggle('is-selected', active);
      card.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (this.trainName && train) this.trainName.textContent = `${train.nameZh} · ${train.serial}`;
    if (notify) this.callbacks.onTrainSelect?.(id);
  }

  setActiveTime(id) {
    if (!TIME_PRESETS[id]) id = 'dusk';
    this.selectedTimeId = id;
    localStorage.setItem('dayline.time', id);
    $$('[data-time]').forEach((el) => {
      const active = el.dataset.time === id;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (this.homeClock) this.homeClock.textContent = timeLabel(id);
  }

  setSoundMuted(muted) {
    const btn = $('#btn-sound');
    btn.classList.toggle('is-muted', muted);
    btn.setAttribute('aria-pressed', muted ? 'false' : 'true');
  }

  updateSoundButton() {
    this.setSoundMuted(localStorage.getItem('dayline.muted') === '1');
  }

  updateSelectedTrainDetails(train) {
    if (this.trainName && train) this.trainName.textContent = `${train.nameZh} · ${train.serial}`;
    $('#hud-train-serial').textContent = `${train.serial} · 01`;
    this.setSelectedTrain(train.id, false);
  }

  setHomeReady() {
    this.homeReady = true;
    this.home.classList.add('is-ready');
  }

  bindPauseButton() {
    if (!this.pauseOverlay || this.pauseOverlay.dataset.bound === '1') return;
    this.pauseOverlay.dataset.bound = '1';
  }

  showHome() {
    this.home.classList.remove('is-hidden');
    this.home.setAttribute('aria-hidden', 'false');
    document.body.classList.remove('is-playing');
  }

  hideHome() {
    this.home.classList.add('is-hidden');
    this.home.setAttribute('aria-hidden', 'true');
    document.body.classList.add('is-playing');
  }

  showHud() {
    this.hud.classList.remove('is-hidden');
    this.hud.classList.add('is-live');
    this.hud.setAttribute('aria-hidden', 'false');
    this.scheduleHintFade();
  }

  hideHud() {
    this.hud.classList.remove('is-live');
    this.hud.classList.add('is-hidden');
    this.hud.setAttribute('aria-hidden', 'true');
  }

  scheduleHintFade() {
    clearTimeout(this.hintTimer);
    const strip = $('#controls-strip');
    if (!strip) return;
    strip.classList.remove('is-hidden');
    this.hintTimer = setTimeout(() => strip.classList.add('is-hidden'), 16000);
  }

  beginJourney(train, from, to) {
    this.started = true;
    this.hideHome();
    this.showHud();
    if (this.journeyTransition) {
      if (from) $('#journey-transition .journey-transition__inner strong').innerHTML = `${from} <span>→</span> ${to || '下一站'}`;
      this.journeyTransition.classList.add('is-visible');
      setTimeout(() => this.journeyTransition.classList.add('is-leaving'), 1500);
      setTimeout(() => {
        this.journeyTransition.classList.remove('is-visible', 'is-leaving');
      }, 2450);
    }
    this.callbacks.onJourneyBegan?.();
  }

  setCameraMode(id, modes = []) {
    this.cameraMode = id;
    const immersive = id && id !== 'chase';
    this.hud.classList.toggle('is-immersive', !!immersive);
    this.hud.classList.toggle('is-cinema', id === 'cinema');
    this.hud.classList.toggle('is-cab', id === 'cab');
    this.hud.classList.toggle('is-passenger', id === 'passenger');
    this.hud.classList.toggle('is-free', id === 'free');
    document.body.dataset.camera = id || 'chase';
    this.cinemaBars?.classList.toggle('is-visible', id === 'cinema' && this.started);
    this.cinemaBars?.setAttribute('aria-hidden', id === 'cinema' ? 'false' : 'true');
    $$('.view-chip').forEach((chip) => {
      const active = chip.dataset.camera === id;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const mode = modes.find((m) => m.id === id);
    if (this.btnCamera) {
      this.btnCamera.setAttribute('aria-label', `切换视角，当前${mode?.name || id}`);
      this.btnCamera.title = `切换视角 · ${mode?.name || id}（C）`;
    }
  }

  flashCameraCut() {
    if (!this.viewCut || prefersReducedMotion) return;
    clearTimeout(this.cutTimer);
    this.viewCut.classList.remove('is-active');
    // Force the animation to restart on rapid camera changes.
    void this.viewCut.offsetWidth;
    this.viewCut.classList.add('is-active');
    this.cutTimer = setTimeout(() => this.viewCut.classList.remove('is-active'), 420);
  }

  updateHud(data) {
    if (!data) return;
    const c = this.cachedHud;
    if (c.speed !== data.speedText) {
      $('#hud-speed').textContent = data.speedText;
      c.speed = data.speedText;
    }
    const limit = $('#hud-speed-limit');
    if (c.limit !== data.limitText) {
      limit.textContent = data.limitText;
      limit.classList.toggle('is-unlimited', !!data.unlimited);
      c.limit = data.limitText;
    }
    limit.classList.toggle('is-warning', !!data.atLimit && !data.unlimited);
    $('#hud-traction').style.width = `${Math.round(data.throttlePct)}%`;
    $('#hud-brake').style.width = `${Math.round(data.brakePct)}%`;
    $('#hud-traction-num').textContent = Math.round(data.throttlePct);
    $('#hud-brake-num').textContent = Math.round(data.brakePct);
    $('#hud-status').textContent = data.status;
    $('#hud-force-meta').textContent = data.forceMeta;
    $('#hud-region-zh').textContent = data.regionName;
    $('#hud-region-en').textContent = data.regionEn;
    $('#hud-clock').textContent = data.clock;
    $('#hud-train-serial').textContent = data.trainSerial;
    $('#hud-next-name').textContent = data.nextName;
    $('#hud-next-en').textContent = data.nextEn;
    $('#hud-next-code').textContent = data.nextCode;
    $('#hud-next-distance').textContent = fmtKm(data.nextDistance);
    const mobileNext = $('#mobile-next-name');
    if (mobileNext) {
      mobileNext.textContent = data.nextName;
      $('#mobile-next-distance').textContent = fmtKm(data.nextDistance);
    }
    $('#hud-progress-fill').style.width = `${Math.max(0, Math.min(100, data.progressPct))}%`;
    $('#hud-progress-start').textContent = data.prevName;
    $('#hud-progress-end').textContent = data.nextName;
    $('#hud-switch-distance').textContent = data.switchDistanceText;
    $('#hud-switch-hint').textContent = data.switchHint;
    $('#minimap-place').textContent = data.regionName;
    $('#minimap-scale').textContent = data.mapScale || '2 km';
    $('#pause-clock').textContent = data.clock;
    $$('.lane').forEach((el, i) => {
      el.classList.toggle('is-active', i === data.laneCurrent);
      el.classList.toggle('is-pending', i === data.lanePending && i !== data.laneCurrent);
      el.setAttribute('aria-pressed', i === data.laneCurrent ? 'true' : 'false');
    });
    this.cachedHud = { ...c, ...data.essentialCache };
  }

  setJournal(entries, unreadCount) {
    this.journalEntries = entries;
    const letterTotal = entries.filter((e) => e.type === 'letter').length;
    this.letterCount.textContent = String(letterTotal);
    this.letterCount.classList.toggle('is-empty', letterTotal === 0);
    this.letterCount.title = unreadCount > 0 ? `${unreadCount} 封未读` : '所有来信已读';
    this.letterCount.setAttribute('aria-label', unreadCount > 0 ? `${unreadCount} 封未读来信` : '所有来信已读');
  }

  openLetters() {
    if (!this.layerStack.includes('letters-panel')) this.openLayer('letters-panel');
  }

  renderJournal(entries, selectedId) {
    this.journalEntries = entries;
    const list = $('#letter-list');
    const read = $('#letter-read');
    list.innerHTML = '';
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'letters-list__empty';
      empty.textContent = '列车刚刚出发。第一封信还在前方的站台上。';
      list.appendChild(empty);
      read.innerHTML = `<div class="letter-read__empty"><span class="letter-read__stamp">DL</span><p>还没有收到来信。<br />让列车再往前一点。</p></div>`;
      return;
    }
    const sorted = [...entries].sort((a, b) => b.order - a.order);
    sorted.forEach((entry) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `letter-item${entry.unread ? ' is-unread' : ''}${entry.id === selectedId ? ' is-selected' : ''}`;
      btn.dataset.letterId = entry.id;
      const meta = document.createElement('span');
      meta.className = 'letter-item__meta';
      meta.innerHTML = `<span>${entry.tag}</span><i></i><span>${entry.station || entry.meta || ''}</span>`;
      const title = document.createElement('strong');
      title.textContent = entry.title;
      btn.append(meta, title);
      btn.addEventListener('click', () => {
        this.callbacks.onSelectJournal?.(entry.id);
      });
      list.appendChild(btn);
    });
    const selected = sorted.find((e) => e.id === selectedId) || sorted[0];
    if (selected) this.renderLetter(selected);
    else read.innerHTML = '';
  }

  renderLetter(entry) {
    const read = $('#letter-read');
    if (!entry) {
      read.innerHTML = '';
      return;
    }
    read.innerHTML = '';
    const article = document.createElement('article');
    article.className = 'letter-article';
    const meta = document.createElement('div');
    meta.className = 'letter-meta';
    meta.innerHTML = `<span>${entry.tag}</span><i></i><span>${entry.station || entry.meta || '沿线'}</span><i></i><span>${entry.timeLabel || timeLabel(this.selectedTimeId)}</span>`;
    const title = document.createElement('h3');
    title.textContent = entry.title;
    article.append(meta, title);
    if (entry.excerpt) {
      const ex = document.createElement('p');
      ex.className = 'letter-excerpt';
      ex.textContent = entry.excerpt;
      article.appendChild(ex);
    }
    const body = Array.isArray(entry.body) ? entry.body : entry.text ? [entry.text] : [];
    body.forEach((p) => {
      const el = document.createElement('p');
      el.textContent = p;
      article.appendChild(el);
    });
    if (entry.sign) {
      const sign = document.createElement('p');
      sign.className = 'letter-sign';
      sign.innerHTML = `<strong>${entry.sign}</strong>${entry.signMeta || ''}`;
      article.appendChild(sign);
    } else {
      const sign = document.createElement('p');
      sign.className = 'letter-sign';
      sign.innerHTML = `<strong>DAYLINE · 沿线手记</strong>写于列车经过 ${entry.station || '风景'} 的时候`;
      article.appendChild(sign);
    }
    read.appendChild(article);
  }

  selectJournal(id) {
    this.selectedJournalId = id;
    this.callbacks.onSelectJournal?.(id);
  }

  updateJournalSelection(id) {
    this.selectedJournalId = id;
    $$('.letter-item').forEach((el) => el.classList.toggle('is-selected', el.dataset.letterId === id));
    const entry = this.journalEntries.find((e) => e.id === id);
    if (entry) this.renderLetter(entry);
  }

  showRadio(entry) {
    if (!this.radio) return;
    clearTimeout(this.radioTimer);
    $('#radio-tag').textContent = entry.tag || '沿线';
    $('#radio-meta').textContent = entry.meta || '';
    $('#radio-title').textContent = entry.title || '';
    $('#radio-text').textContent = entry.text || entry.excerpt || '';
    this.radio.classList.add('is-visible');
    this.radioTimer = setTimeout(() => this.radio.classList.remove('is-visible'), entry.duration || 9000);
  }

  hideRadio() {
    clearTimeout(this.radioTimer);
    this.radio?.classList.remove('is-visible');
  }

  setPauseStats(stats) {
    $('#pause-distance').textContent = stats.distance;
    $('#pause-max-speed').textContent = stats.maxSpeed;
    $('#pause-letters').textContent = stats.letters;
    $('#pause-clock').textContent = stats.clock;
  }

  openPause(stats) {
    this.setPauseStats(stats);
    this.openLayer('pause-overlay');
  }

  closePause() {
    this.closeLayer('pause-overlay');
  }

  resumeFromPause() {
    this.closeLayer('pause-overlay');
    this.callbacks.onResume?.();
  }

  openGift() {
    this.giftForm.reset();
    this.giftFeedback.textContent = '';
    this.giftSuccess.hidden = true;
    this.giftForm.hidden = false;
    this.openLayer('gift-dialog');
    setTimeout(() => this.giftInput?.focus(), 160);
  }

  giftError(message, shake = true) {
    this.giftFeedback.textContent = message || '这不是那张票。';
    const panel = $('.gift-panel');
    if (shake) {
      panel.classList.remove('is-shaking');
      void panel.offsetWidth;
      panel.classList.add('is-shaking');
    }
  }

  giftSuccessView() {
    this.giftForm.hidden = true;
    this.giftSuccess.hidden = false;
    this.giftFeedback.textContent = '';
    this.callbacks.onGiftUnlocked?.();
  }

  showToast(text, icon = '·') {
    const stack = $('#toast-stack');
    if (!stack) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<i></i><span></span>`;
    toast.querySelector('span').textContent = text;
    stack.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
    while (stack.children.length > 3) stack.firstElementChild.remove();
  }

  playUnlockFlash() {
    const flash = $('#unlock-flash');
    if (!flash) return;
    flash.classList.remove('is-playing');
    void flash.offsetWidth;
    flash.classList.add('is-playing');
    setTimeout(() => flash.classList.remove('is-playing'), 2600);
  }

  openLayer(id) {
    const el = document.getElementById(id);
    if (!el) return;
    this.focusHistory.set(id, document.activeElement);
    if (!this.layerStack.includes(id)) this.layerStack.push(id);
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
      const focusable = el.querySelector('input:not([type="hidden"]), button, [href], [tabindex]:not([tabindex="-1"])');
      if (focusable && !focusable.closest('[aria-hidden="true"]')) {
        try { focusable.focus({ preventScroll: true }); } catch (_) {}
      }
    });
    this.callbacks.onLayerOpen?.(id);
  }

  closeLayer(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('is-open');
    el.setAttribute('aria-hidden', 'true');
    this.layerStack = this.layerStack.filter((item) => item !== id);
    if (id === 'gift-dialog') {
      this.giftFeedback.textContent = '';
      this.giftForm.hidden = false;
      this.giftSuccess.hidden = true;
    }
    const previous = this.focusHistory.get(id);
    if (previous && typeof previous.focus === 'function') {
      setTimeout(() => previous.focus({ preventScroll: true }), 0);
    }
    this.focusHistory.delete(id);
    this.callbacks.onLayerClose?.(id);
    if (id === 'letters-panel') this.callbacks.onLettersClosed?.();
  }

  closeTopLayer() {
    const id = this.layerStack[this.layerStack.length - 1];
    if (!id) return false;
    this.closeLayer(id);
    return true;
  }

  isOverlayOpen() {
    return this.layerStack.length > 0;
  }

  trapFocus(e) {
    const id = this.layerStack[this.layerStack.length - 1];
    const el = document.getElementById(id);
    if (!el) return;
    const focusable = [...el.querySelectorAll('button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  isTextInputFocused() {
    const el = document.activeElement;
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  setLoaderProgress(percent, status) {
    const pct = Math.max(0, Math.min(100, Math.round(percent)));
    const bar = $('#loader-bar');
    if (bar) bar.style.width = `${pct}%`;
    const pctEl = $('#loading-percent');
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (status) $('#loading-status').textContent = status;
  }

  hideLoader() {
    this.loader.classList.add('is-done');
    this.home.classList.add('is-ready');
    this.setHomeReady();
    this.showHome();
    setTimeout(() => this.loader.remove(), 1600);
  }

  updateMiniLabels(place, scale) {
    $('#minimap-place').textContent = place;
    $('#minimap-scale').textContent = scale;
  }

  getTouchInput() {
    return { forward: this.touchThrottle, back: this.touchBrake };
  }

  setTimeFromClock(clock) {
    this.homeClock.textContent = clock;
    const el = $('#hud-clock');
    if (el) el.textContent = clock;
  }
}
