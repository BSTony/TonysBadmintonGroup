/**
 * Author: Tony Hsieh
 * Date: 2026-11-02
 * Version: 1.2.66
 */
let globalLobbyUsers = [];

function isPersonalLobbyGid(gid) {
  if (!gid || gid === 'default' || gid === 'all') return true;
  const s = String(gid);
  if (s.indexOf('U_GUEST') === 0 || s.indexOf('P_') === 0 || s.indexOf('U_LOCAL') === 0) return true;
  return s.charAt(0) === 'U';
}

function getGamesApiGid(gid) {
  return isPersonalLobbyGid(gid) ? 'default' : gid;
}

function isLiffLoggedInSafe() {
  try {
    return typeof liff !== 'undefined' && typeof liff.isLoggedIn === 'function' && !!liff.isLoggedIn();
  } catch (e) {
    return false;
  }
}

async function loadLobbyUsers() {
  const uid = (typeof getActionRequestUid === 'function' && getActionRequestUid())
    || (typeof getAdminRequestUid === 'function' && getAdminRequestUid())
    || (currentUser && currentUser.userId)
    || '';
  if (!uid) return;
  try {
    const fetchGid = globalIsSuperAdmin ? 'all' : getGamesApiGid(currentGroupId);
    const res = await fetch('/api/users/' + encodeURIComponent(fetchGid) + '?uid=' + encodeURIComponent(uid));
    const data = await res.json();
    if (res.ok && data.success) {
      globalLobbyUsers = data.users || [];
    }
  } catch(e) {
    console.error('Failed to load lobby users:', e);
  }
}

function getAutocompleteNamePool() {
  const byKey = {};
  (globalLobbyUsers || []).forEach(u => {
    if (!u || !u.displayName) return;
    byKey[u.displayName] = {
      displayName: u.displayName,
      userId: u.userId || '',
      pictureUrl: u.pictureUrl || ''
    };
  });
  (gamesList || []).forEach(g => {
    (g.sections || []).forEach(sec => {
      (sec.list || []).forEach(n => {
        if (!n || n === '__ANON__' || byKey[n]) return;
        byKey[n] = { displayName: n, userId: '', pictureUrl: '' };
      });
    });
  });
  return Object.values(byKey);
}

function positionAutocompleteDropdown(inputElement, dropdown) {
  const rect = inputElement.getBoundingClientRect();
  const width = Math.max(rect.width, 220);
  const maxH = 220;
  let top = rect.bottom + 4;
  if (top + Math.min(maxH, 160) > window.innerHeight && rect.top > maxH) {
    top = Math.max(8, rect.top - maxH - 4);
  }
  dropdown.style.position = 'fixed';
  dropdown.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
  dropdown.style.top = top + 'px';
  dropdown.style.width = width + 'px';
  dropdown.style.maxHeight = maxH + 'px';
  dropdown.style.zIndex = '30000';
}

function avatarImgHtml(pictureUrl) {
  if (pictureUrl && /^https:\/\//i.test(pictureUrl)) {
    return `<img referrerpolicy="no-referrer" alt="" src="${escapeHTML(pictureUrl)}" style="width: 24px; height: 24px; border-radius: 50%; object-fit: cover; margin-right: 8px;">`;
  }
  return `<div style="width: 24px; height: 24px; border-radius: 50%; background-color: #eee; margin-right: 8px; display: inline-block;"></div>`;
}

function disableBrowserCredentialSave(inputElement) {
  if (!inputElement) return;
  inputElement.setAttribute('autocomplete', 'off');
  inputElement.setAttribute('autocorrect', 'off');
  inputElement.setAttribute('autocapitalize', 'none');
  inputElement.setAttribute('spellcheck', 'false');
  inputElement.setAttribute('data-lpignore', 'true');
  inputElement.setAttribute('data-1p-ignore', 'true');
  inputElement.setAttribute('data-bwignore', 'true');
  inputElement.setAttribute('data-form-type', 'other');
  if (!inputElement.getAttribute('name') && inputElement.id) {
    inputElement.setAttribute('name', inputElement.id);
  }
}

function credentialSaveBlockAttrs(nameValue) {
  return `autocomplete="off" name="${nameValue}" autocorrect="off" autocapitalize="none" spellcheck="false" data-lpignore="true" data-1p-ignore="true" data-form-type="other"`;
}

function setupAutocomplete(inputElement, avatarImg) {
  disableBrowserCredentialSave(inputElement);
  
  let dropdown = document.createElement('div');
  dropdown.className = 'autocomplete-dropdown';
  dropdown.style.display = 'none';
  if (inputElement.id && inputElement.id.indexOf('name-input-') === 0) {
    dropdown.dataset.lobbyAc = '1';
  }
  document.body.appendChild(dropdown);
  dropdown.addEventListener('mousedown', (e) => e.preventDefault());

  let hideTimer = null;
  const clearHideTimer = () => {
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  };

  const hideDropdown = () => {
    dropdown.style.display = 'none';
  };

  const pickUser = (user) => {
    inputElement.value = user.displayName;
    if (user.userId) inputElement.dataset.uuid = user.userId;
    else delete inputElement.dataset.uuid;
    if (avatarImg) {
      avatarImg.src = user.pictureUrl || 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    }
    hideDropdown();
  };

  const renderUserItem = (user) => {
    const item = document.createElement('div');
    item.className = 'autocomplete-item';
    item.style.padding = '8px 10px';
    item.style.cursor = 'pointer';
    item.style.borderBottom = '1px solid #eee';
    item.style.fontSize = '14px';
    item.innerHTML = `<div style="display: flex; align-items: center;">${avatarImgHtml(user.pictureUrl)}<span>${escapeHTML(user.displayName)}</span></div>`;
    item.addEventListener('mousedown', (e) => {
      e.preventDefault();
      pickUser(user);
    });
    item.addEventListener('mouseenter', () => { item.style.background = '#f5f5f5'; });
    item.addEventListener('mouseleave', () => { item.style.background = ''; });
    dropdown.appendChild(item);
  };

  const showMatches = () => {
    const pool = getAutocompleteNamePool();
    const val = inputElement.value.trim().toLowerCase();
    dropdown.innerHTML = '';

    const matches = val
      ? pool.filter(u => u.displayName && u.displayName.toLowerCase().includes(val))
      : pool;

    if (matches.length === 0) {
      if (!val) {
        hideDropdown();
        return;
      }
      const item = document.createElement('div');
      item.style.padding = '8px 12px';
      item.style.fontSize = '13px';
      item.style.cursor = 'pointer';
      const cleanVal = escapeHTML(inputElement.value.trim());
      item.innerHTML = `
        <div style="color: #03c75a; font-weight: bold; display: flex; align-items: center; gap: 4px;">
          <span>✓</span> 自訂暱稱「${cleanVal}」
        </div>
        <div style="color: #888; font-size: 11px; margin-top: 2px;">
          點擊左側 <b>[+1]</b> 即可為他報名
        </div>
      `;
      item.addEventListener('mousedown', (e) => {
        e.preventDefault();
        hideDropdown();
      });
      dropdown.appendChild(item);
    } else {
      matches.slice(0, 80).forEach(renderUserItem);
    }

    positionAutocompleteDropdown(inputElement, dropdown);
    dropdown.style.display = 'block';
  };

  if (inputElement.parentNode && !inputElement.parentNode.classList.contains('autocomplete-wrap')) {
    const wrapper = document.createElement('div');
    wrapper.className = 'autocomplete-wrap';
    wrapper.style.position = 'relative';
    wrapper.style.display = 'block';
    wrapper.style.flex = '2 1 120px';
    wrapper.style.minWidth = '100px';
    wrapper.style.width = 'auto';
    wrapper.style.maxWidth = '100%';
    inputElement.parentNode.insertBefore(wrapper, inputElement);
    wrapper.appendChild(inputElement);
  }
  inputElement.style.flex = '1';
  inputElement.style.width = '100%';

  inputElement.addEventListener('input', () => {
    delete inputElement.dataset.uuid;
    showMatches();
  });

  inputElement.addEventListener('focus', async () => {
    clearHideTimer();
    if (!globalLobbyUsers.length) {
      await loadLobbyUsers();
    }
    showMatches();
  });

  inputElement.addEventListener('click', () => {
    clearHideTimer();
    showMatches();
  });

  inputElement.addEventListener('blur', () => {
    clearHideTimer();
    hideTimer = setTimeout(hideDropdown, 180);
  });

  const onWinChange = () => {
    if (dropdown.style.display === 'block') positionAutocompleteDropdown(inputElement, dropdown);
  };
  window.addEventListener('scroll', onWinChange, true);
  window.addEventListener('resize', onWinChange);
}

const imageCache = {};

function getTransparentImage(src, callback) {
  if (imageCache[src]) {
    callback(imageCache[src]);
    return;
  }
  const img = new Image();
  img.crossOrigin = 'Anonymous';
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 230 && data[i+1] > 230 && data[i+2] > 230) {
        data[i+3] = 0;
      }
    }
    ctx.putImageData(imageData, 0, 0);
    imageCache[src] = canvas.toDataURL('image/png');
    callback(imageCache[src]);
  };
  img.src = src;
}

function showFloatingEmoji(e, emoji) {
  if (!e) return;
  
  // Inject keyframes for wiggling animation if not already present
  if (!document.getElementById('floating-anim-style')) {
    const style = document.createElement('style');
    style.id = 'floating-anim-style';
    style.innerHTML = `
      @keyframes danceWiggle {
        0% { transform: rotate(-15deg) translateY(0); }
        25% { transform: rotate(15deg) translateY(-10px); }
        50% { transform: rotate(-15deg) translateY(0); }
        75% { transform: rotate(15deg) translateY(-10px); }
        100% { transform: rotate(-15deg) translateY(0); }
      }
      @keyframes cryShake {
        0% { transform: translateX(0); }
        25% { transform: translateX(-3px) translateY(2px); }
        50% { transform: translateX(3px) translateY(-2px); }
        75% { transform: translateX(-3px) translateY(2px); }
        100% { transform: translateX(0); }
      }
      @keyframes popNote {
        0% { transform: translate(0, 0) scale(0); opacity: 0; }
        20% { transform: translate(var(--dx), var(--dy)) scale(1.5); opacity: 1; }
        80% { transform: translate(calc(var(--dx) * 1.5), calc(var(--dy) * 2)) scale(1); opacity: 1; }
        100% { transform: translate(calc(var(--dx) * 2), calc(var(--dy) * 3)) scale(0); opacity: 0; }
      }
    `;
    document.head.appendChild(style);
  }
  
  const isImage = emoji.endsWith('.png') || emoji.endsWith('.jpg') || emoji.endsWith('.gif');
  
  const createWrapper = (elContent) => {
    const wrapper = document.createElement('div');
    wrapper.style.position = 'fixed';
    wrapper.style.left = (e.clientX - (isImage ? 35 : 20)) + 'px';
    wrapper.style.top = (e.clientY - (isImage ? 35 : 25)) + 'px';
    wrapper.style.pointerEvents = 'none';
    wrapper.style.zIndex = '9999';
    if (!isImage) {
      wrapper.style.filter = 'drop-shadow(0px 4px 6px rgba(0,0,0,0.3))';
    }
    wrapper.style.transform = 'translateY(0) scale(0.3)';
    wrapper.style.opacity = '1';
    // Increased duration to 2s
    wrapper.style.transition = 'transform 2s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 2s ease-in-out';
    
    wrapper.appendChild(elContent);
    document.body.appendChild(wrapper);
    
    void wrapper.offsetHeight;
    
    const randomX = (Math.random() * 60 - 30);
    wrapper.style.transform = `translate(${randomX}px, -200px) scale(1.5)`;
    wrapper.style.opacity = '0';
    
    setTimeout(() => wrapper.remove(), 2000);
    return wrapper;
  };

  if (isImage) {
    getTransparentImage(emoji, (transparentSrc) => {
      const el = document.createElement('img');
      el.src = transparentSrc;
      el.style.width = '70px';
      el.style.height = 'auto';
      // Removed mixBlendMode because background is now truly transparent
      
      const isDance = emoji.includes('dance.png');
      const isCry = emoji.includes('cry.png');
      
      if (isDance) {
        el.style.animation = 'danceWiggle 0.6s ease-in-out infinite';
      } else if (isCry) {
        el.style.animation = 'cryShake 0.3s ease-in-out infinite';
      }
      
      const wrapper = createWrapper(el);
      
      // Spawn independent music notes or tears
      const symbols = isDance ? ['🎵', '🎶', '✨'] : ['💧', '💦', '💧'];
      for (let i = 0; i < 3; i++) {
        const sym = document.createElement('div');
        sym.innerText = symbols[i];
        sym.style.position = 'absolute';
        sym.style.fontSize = '24px';
        sym.style.left = '20px';
        sym.style.top = '20px';
        sym.style.opacity = '0';
        
        // Random trajectory
        const dx = (Math.random() - 0.5) * 80 + 'px';
        const dy = (Math.random() * -60 - 20) + 'px';
        sym.style.setProperty('--dx', dx);
        sym.style.setProperty('--dy', dy);
        
        sym.style.animation = `popNote 1.5s ease-out ${Math.random() * 0.3}s forwards`;
        wrapper.appendChild(sym);
      }
    });
  } else {
    const el = document.createElement('div');
    el.innerText = emoji;
    el.style.fontSize = '40px';
    createWrapper(el);
  }
}

// === 全域狀態 ===
let currentUser = null;
let currentGroupId = null;
let currentDetailGame = null;
let gamesList = [];
let globalIsAdmin = false;
let globalIsSuperAdmin = false;
let globalAiAnalysisPublic = false;
let lastKnownSuperAdminUid = '';
let easterEggEnabled = false;
let easterEggActiveGame = 'piggy_run';
let christmasEventOn = document.documentElement.classList.contains('christmas');
let evilSantaDown = false;
let myEvilKills = 0;
let myEvilPrize = null;
let myBossCleared = false;
let myBossDismissed = false;
let bossHp = 50;
let evilWaveCount = 0;
try { evilWaveCount = Number(sessionStorage.getItem('xmEvilWaves') || 0) || 0; } catch (e) {}
let piggyClicks = 0;
let piggyRunning = false;
let piggyBaseSpeed = 3;
let globalManagedGroups = [];
let globalLobbyTitle = '羽球接龍大廳';
let currentGameDetailId = null;
let lastGamesJson = '';
let activeMinusOneDodge = null;
let currentSimulatedRole = sessionStorage.getItem('simulatedRole') || 'superAdmin';
let lastSystemLogKey = '';
let lastSystemLogAt = 0;

function getClientSource() {
  if (isLiffInClient()) {
    return '手機 LINE App';
  }
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod|Android/i.test(ua)) {
    return '手機外部瀏覽器';
  }
  return '電腦瀏覽器';
}

function getLogProducerInfo(preferredName = '') {
  let displayName = '';
  let userId = '';

  // 1. 優先取 currentUser
  if (typeof currentUser !== 'undefined' && currentUser) {
    if (currentUser.displayName && (typeof isPlaceholderDisplayName !== 'function' || !isPlaceholderDisplayName(currentUser.displayName))) {
      displayName = currentUser.displayName;
    }
    if (currentUser.userId) {
      userId = currentUser.userId;
    }
  }

  // 2. 次選 LocalStorage 快取資料
  if (!displayName || !userId) {
    try {
      const raw = localStorage.getItem('gb_cached_user_profile');
      if (raw) {
        const p = JSON.parse(raw);
        if (!displayName && p && p.displayName && (typeof isPlaceholderDisplayName !== 'function' || !isPlaceholderDisplayName(p.displayName))) {
          displayName = p.displayName;
        }
        if (!userId && p && p.userId) {
          userId = p.userId;
        }
      }
    } catch (e) {}
  }

  // 3. 次選輸入框填寫的名字 (例如使用者手動輸入名字)
  if (!displayName && preferredName && preferredName.trim()) {
    displayName = preferredName.trim() + ' (輸入框)';
  }

  // 4. 團購 Header 姓名 / 聯絡方式
  if (!displayName) {
    const nameEl = document.getElementById('gb-header-name');
    if (nameEl && nameEl.value.trim()) {
      displayName = nameEl.value.trim();
    }
  }

  const source = getClientSource();
  if (!displayName) displayName = '訪客';
  if (!userId) {
    userId = (typeof getOrCreateGuestUid === 'function') ? getOrCreateGuestUid() : '無UID';
  }

  return {
    displayName,
    userId,
    source,
    producerText: `${displayName} (UID: ${userId}, 來源: ${source})`
  };
}

function reportSystemLog(title, errorMsg, extra) {
  try {
    const msg = String(errorMsg || '未知錯誤');
    if (/以訪客模式顯示大廳|已略過重複登入跳轉|尚未拿到 LINE UID，快速重試|載入團購資料失敗|請先填寫姓名與電話|團購已關閉/.test(msg)) return;
    const key = String(title || '') + '|' + msg;
    const now = Date.now();
    if (key === lastSystemLogKey && now - lastSystemLogAt < 60000) return;
    lastSystemLogKey = key;
    lastSystemLogAt = now;
    
    const prodInfo = getLogProducerInfo();

    fetch('/api/systemLogs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: title || '前端操作',
        operator: prodInfo.displayName,
        producer: prodInfo.producerText,
        uid: prodInfo.userId,
        source: prodInfo.source,
        errorMsg: msg,
        context: extra || undefined
      })
    }).catch(() => {});
  } catch (e) {}
}

function getEffectiveRole() {
  if (!globalIsSuperAdmin) {
    return {
      isAdmin: globalIsAdmin,
      isSuperAdmin: false
    };
  }
  const role = currentSimulatedRole || 'superAdmin';
  if (role === 'user') {
    return { isAdmin: false, isSuperAdmin: false };
  } else if (role === 'groupAdmin') {
    return { isAdmin: true, isSuperAdmin: false };
  } else {
    return { isAdmin: true, isSuperAdmin: true };
  }
}

function handleRoleSwitch(role) {
  currentSimulatedRole = role;
  sessionStorage.setItem('simulatedRole', role);
  if (currentGameDetailId && typeof detailView !== 'undefined' && detailView && !detailView.classList.contains('hidden')) {
    renderDetail(currentGameDetailId, true);
  } else {
    renderLobby();
  }
  if (typeof fetchGroupBuyData === 'function') fetchGroupBuyData();
}
window.handleRoleSwitch = handleRoleSwitch;

function handleUserLoginClick() {
  try {
    localStorage.removeItem('gb_liff_skip_login');
  } catch(e) {}
  if (typeof liff !== 'undefined' && typeof liff.login === 'function') {
    liff.login({ redirectUri: window.location.href });
  } else {
    let liffId = (window.__INITIAL_CONFIG__ && window.__INITIAL_CONFIG__.liffId) || '';
    if (liffId) {
      window.location.href = `https://liff.line.me/${liffId}`;
    } else {
      alert('正在載入登入模組，請稍候再試...');
    }
  }
}
window.handleUserLoginClick = handleUserLoginClick;

// DOM 元素
const appDiv = document.getElementById('app');
const statusMsg = document.getElementById('status-msg');

function revealApp() {
  if (appDiv) appDiv.className = '';
  if (statusMsg) statusMsg.style.display = 'none';
}

const PINNED_ADMIN_VIEW_IDS = [
  'stats-view',
  'system-logs-view',
  'party-admin-view',
  'easter-egg-settings-view',
  'template-admin-view',
  'create-game-view',
  'edit-game-view'
];

function isPinnedAdminView() {
  return PINNED_ADMIN_VIEW_IDS.some(id => {
    const el = document.getElementById(id);
    return el && !el.classList.contains('hidden');
  });
}

function lobbyHasDraftInput() {
  const root = (lobbyView && !lobbyView.classList.contains('hidden')) ? lobbyView : null;
  if (!root) return false;
  return Array.from(root.querySelectorAll('.name-input, input[id^="level-input-"]')).some(el => el && String(el.value || '').trim());
}

function showAppView(el, opts = {}) {
  if (!el) return;
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  el.classList.remove('hidden');
  el.style.opacity = '1';
  el.style.transform = 'none';
  el.style.webkitTransform = 'none';
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  revealApp();
  if (opts.scroll !== false) {
    try { window.scrollTo(0, 0); } catch (e) {}
  }
}

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms))
  ]);
}

async function fetchJson(url, options, timeoutMs, timeoutMsg) {
  const res = await withTimeout(fetch(url, options), timeoutMs || 15000, timeoutMsg || '連線逾時');
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error(res.ok ? '伺服器回傳格式錯誤' : `伺服器錯誤 (${res.status})`);
    }
  }
  if (!res.ok) {
    throw new Error((data && (data.error || data.message)) || `伺服器錯誤 (${res.status})`);
  }
  return data;
}

const LIFF_OAUTH_PARAMS = ['code', 'state', 'liffClientId', 'liffRedirectChannelId', 'friendship_status_changed', 'liff.state', 'liff_done'];

function isIosDevice() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isLiffInClient() {
  try {
    return typeof liff !== 'undefined' && typeof liff.isInClient === 'function' && !!liff.isInClient();
  } catch (e) {
    return false;
  }
}

function getCleanAppUrl() {
  const url = new URL(window.location.origin + window.location.pathname);
  const src = new URLSearchParams(window.location.search);
  ['buy', 'gid', 'gameId'].forEach(key => {
    const val = src.get(key);
    if (val) url.searchParams.set(key, val);
  });
  return url.toString();
}

function hasLiffOauthCallback() {
  const src = new URLSearchParams(window.location.search);
  return !!(src.get('code') || src.get('liff.state') || src.get('liff_done'));
}

function stripLiffOauthParams() {
  try {
    const url = new URL(window.location.href);
    let dirty = false;
    LIFF_OAUTH_PARAMS.forEach(key => {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        dirty = true;
      }
    });
    if (dirty) {
      history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    }
  } catch (e) {}
}

function shouldSkipLiffLogin(buyFromUrl, cameFromLogin) {
  if (cameFromLogin) return true;
  if (buyFromUrl) return true;
  if (isLiffInClient()) return true;
  if (isIosDevice()) return true;
  try {
    if (localStorage.getItem('gb_liff_skip_login') === '1') return true;
  } catch (e) {}
  return false;
}

function startLiffLogin() {
  const url = new URL(getCleanAppUrl());
  url.searchParams.set('liff_done', '1');
  const cleanUri = url.toString();
  try {
    if (localStorage.getItem('gb_liff_skip_login') === '1') {
      return false;
    }
    localStorage.setItem('gb_liff_skip_login', '1');
  } catch (e) {}
  liff.login({ redirectUri: cleanUri });
  return true;
}

async function settleLiffIdentity() {
  try {
    if (typeof liff.isLoggedIn === 'function' && liff.isLoggedIn()) return true;
    if (readLiffUserId()) return true;
  } catch (e) {}
  await new Promise(resolve => setTimeout(resolve, 60));
  try {
    return (typeof liff.isLoggedIn === 'function' && liff.isLoggedIn()) || !!readLiffUserId();
  } catch (e) {
    return !!readLiffUserId();
  }
}

function isPlaceholderDisplayName(name) {
  const n = String(name || '').trim();
  return !n || n === '一般訪客' || n.indexOf('一般訪客') === 0 || n === '未登入' || n === 'LINE 使用者' || n === '未命名';
}

function isWeakVisitUid(uid) {
  if (!uid) return true;
  return uid === 'U_LOCAL_TEST' || uid.indexOf('U_GUEST_') === 0 || uid.indexOf('U_LOCAL') === 0 || uid.indexOf('P_') === 0;
}

function readLiffUserId() {
  try {
    if (typeof liff === 'undefined') return '';
    const ctx = typeof liff.getContext === 'function' ? liff.getContext() : null;
    if (ctx && ctx.userId) return ctx.userId;
    const token = typeof liff.getDecodedIDToken === 'function' ? liff.getDecodedIDToken() : null;
    if (token && token.sub) return token.sub;
  } catch (e) {}
  return '';
}

async function ensureLiffReady(liffId) {
  try {
    await withTimeout(liff.init({ liffId: liffId }), 10000, 'LIFF 初始化逾時');
  } catch (e) {
    const already = (liff && liff.id === liffId) || /already been initialized/i.test(String(e && e.message || e));
    if (!already) throw e;
  }
}

async function resolveLineProfile() {
  const uidFromCtx = readLiffUserId();
  let cached = null;
  try {
    const raw = localStorage.getItem('gb_cached_user_profile');
    if (raw) cached = JSON.parse(raw);
  } catch (e) {}

  let profile = null;
  try {
    profile = await withTimeout(liff.getProfile(), 4000, '無法取得 LINE 資料');
  } catch (e) {
    if (!uidFromCtx && !cached) throw e;
    profile = cached;
    reportSystemLog('LIFF', 'getProfile 失敗，改用已授權/快取的 UID', { message: e && e.message ? e.message : String(e), uid: uidFromCtx || (cached && cached.userId) });
  }
  const userId = (profile && profile.userId) || uidFromCtx || (cached && cached.userId);
  if (!userId) throw new Error('無法取得 LINE UID');
  let displayName = (profile && profile.displayName) || (cached && cached.displayName) || '';
  if (isPlaceholderDisplayName(displayName)) {
    try {
      const token = typeof liff.getDecodedIDToken === 'function' ? liff.getDecodedIDToken() : null;
      if (token && token.name) displayName = token.name;
    } catch (e) {}
  }
  if (isPlaceholderDisplayName(displayName)) {
    const nameEl = document.getElementById('gb-header-name');
    if (nameEl && nameEl.value.trim()) displayName = nameEl.value.trim();
  }
  if (isPlaceholderDisplayName(displayName)) displayName = '';
  const resolved = {
    userId: userId,
    displayName: displayName,
    pictureUrl: (profile && profile.pictureUrl) || (cached && cached.pictureUrl) || ''
  };
  try {
    localStorage.setItem('gb_cached_user_profile', JSON.stringify(resolved));
  } catch (e) {}
  return resolved;
}

async function finishLiffBoot(testParams, buyFromUrl) {
  if (typeof initLottery === 'function' && currentUser && currentUser.userId) initLottery(currentUser.userId);
  
  if (buyFromUrl) {
    if (typeof hydrateGbBuyerFields === 'function') await hydrateGbBuyerFields();
    if (typeof fetchGroupBuyData === 'function') await fetchGroupBuyData({ forceDetail: true });
    if (typeof restoreMyGroupBuyCart === 'function') restoreMyGroupBuyCart();
    if (typeof renderItemsGrid === 'function') renderItemsGrid();
    if (typeof updateCartBar === 'function') updateCartBar();
    if (typeof saveCartToBackend === 'function' && currentCart && Object.keys(currentCart).length > 0 && currentGroupBuyData && currentGroupBuyData.active) {
      saveCartToBackend({ silent: true });
    }
  } else {
    // 羽球接龍大廳：只背景載入團購列表（橫幅），關閉中的團購不要同步購物車或寫 LOG
    setTimeout(async () => {
      try {
        if (typeof fetchGroupBuyData === 'function') await fetchGroupBuyData();
      } catch (e) { console.error('Background gb sync failed', e); }
    }, 20);
  }

  const gidFromUrl = testParams.get('gid');
  let context = null;
  try {
    context = (typeof liff !== 'undefined' && typeof liff.getContext === 'function') ? liff.getContext() : null;
  } catch (e) {}

  if (gidFromUrl) {
    currentGroupId = gidFromUrl;
  } else if (context && (context.type === 'group' || context.type === 'room')) {
    currentGroupId = context.groupId || context.roomId;
  } else if (currentUser && currentUser.userId && !currentUser.userId.startsWith('G_') && !currentUser.userId.startsWith('P_')) {
    currentGroupId = currentUser.userId;
  } else {
    currentGroupId = 'default';
  }

  if (currentGroupId && currentUser && !isWeakVisitUid(currentUser.userId)) {
    fetch('/api/lobby_visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        userId: currentUser.userId,
        displayName: currentUser.displayName || '',
        pictureUrl: currentUser.pictureUrl || ''
      })
    }).catch(e => console.error('Failed to log visit', e));
  }

  await enterAppAfterIdentity(buyFromUrl);
}
const lobbyView = document.getElementById('lobby-view');
const detailView = document.getElementById('detail-view');
const gamesContainer = document.getElementById('games-container');
const noGamesMsg = document.getElementById('no-games-msg');

const btnBack = document.getElementById('btn-back');
const detailTitle = document.getElementById('detail-title');
const detailCount = document.getElementById('detail-count');
const detailList = document.getElementById('detail-list');

const statsView = document.getElementById('stats-view');
const btnLobbyStats = document.getElementById('btn-lobby-stats');
const btnSystemLogs = document.getElementById('btn-system-logs');
const systemLogsView = document.getElementById('system-logs-view');
const btnPartyAdmin = document.getElementById('btn-party-admin');
const partyAdminView = document.getElementById('party-admin-view');
const btnBackParty = document.getElementById('btn-back-party');
const btnBackLogs = document.getElementById('btn-back-logs');
const systemLogsContainer = document.getElementById('system-logs-container');
const btnBackStats = document.getElementById('btn-back-stats');
const statsGroupsContainer = document.getElementById('stats-groups-container');

// Easter Egg DOM
const btnEasterEgg = document.getElementById('btn-easter-egg');
const easterEggSettingsView = document.getElementById('easter-egg-settings-view');
const btnBackEasterEgg = document.getElementById('btn-back-easter-egg');
const btnSaveEasterEgg = document.getElementById('btn-save-easter-egg');
const btnClearWinners = document.getElementById('btn-clear-winners');
const eeEnabledCheckbox = document.getElementById('ee-enabled');
const eeMessageInput = document.getElementById('ee-message');
const eeQuotaInput = document.getElementById('ee-quota');
const eeWinnersCount = document.getElementById('ee-winners-count');
const eeWinnersList = document.getElementById('ee-winners-list');
const piggyIcon = document.querySelector('.header-icon');
const confettiContainer = document.getElementById('confetti-container');
const easterEggModal = document.getElementById('easter-egg-modal');
const easterEggMsg = document.getElementById('easter-egg-msg');
const eeActiveGameSelect = document.getElementById('ee-active-game');
const eeChristmasCheckbox = document.getElementById('ee-christmas');
const eeEvilHit = document.getElementById('ee-evil-hit');
const eeTeaStock = document.getElementById('ee-tea-stock');
const eeGripStock = document.getElementById('ee-grip-stock');
const bhContainer = document.getElementById('bh-container');
const bhTimer = document.getElementById('bh-timer');
const bhEntities = document.getElementById('bh-entities');
const bhGameoverModal = document.getElementById('bh-gameover-modal');
const bhFinalTime = document.getElementById('bh-final-time');
const bhLeaderboardList = document.getElementById('bh-leaderboard-list');
const btnBhRestart = document.getElementById('btn-bh-restart');
const btnBhClose = document.getElementById('btn-bh-close');

// --- Unified Room Admin DOM ---
const roomGameType = document.getElementById('room-game-type');
const btnOpenRoom = document.getElementById('btn-open-room');
// unifiedRoomOverlay, btnCloseRoom, btnJoinRoom, lotteryCanvasContainer, roomPoolDisplayList
// are already declared in lottery.js (loaded first)
const btnToggleAdminPanel = document.getElementById('btn-toggle-admin-panel');
const roomAdminPanel = document.getElementById('room-admin-panel');
const roomAdminHeader = document.getElementById('room-admin-header');
const btnMinimizeAdminPanel = document.getElementById('btn-minimize-admin-panel');
const adminLotteryControls = document.getElementById('admin-lottery-controls');
const adminSurvivalControls = document.getElementById('admin-survival-controls');
const adminPinballControls = document.getElementById('admin-pinball-controls');
var pinballContainer = pinballContainer || document.getElementById('pinball-container');

const partyWinType = document.getElementById('party-win-type');
const partyWinValue = document.getElementById('party-win-value');
const partyAdminStatus = document.getElementById('party-admin-status');
const partyJoinContainer = document.getElementById('party-join-container');
const btnJoinParty = document.getElementById('btn-join-party');

// --- Lottery Admin DOM ---
const btnImportLobbyUsers = document.getElementById('btn-import-lobby-users');
const lotteryManualName = document.getElementById('lottery-manual-name');
const btnAddManualName = document.getElementById('btn-add-manual-name');
const lotteryPoolCount = document.getElementById('lottery-pool-count');
const lotteryPoolList = document.getElementById('lottery-pool-list');
const btnResetLottery = document.getElementById('btn-reset-lottery');
const lotteryDrawCount = document.getElementById('lottery-draw-count');
const lotteryAssigneeSelect = document.getElementById('lottery-assignee-select');
const btnAssignDraw = document.getElementById('btn-assign-draw');

let lotteryAdminPool = [];

let currentPartyStatus = 'idle';
let partyLobbyNames = [];

function updateAdminLobbyStatus() {
  if (!partyAdminStatus) return;
  const namesStr = partyLobbyNames.length > 0 ? partyLobbyNames.join(', ') : '無';
  partyAdminStatus.innerHTML = `狀態: ${currentPartyStatus} (人數: ${partyLobbyNames.length})<br><span style="font-size: 13px; color: #555; font-weight: normal;">已加入: ${namesStr}</span>`;
}

let socket = null;
let partyOthers = {};
let currentGlobalRoomState = null;
let hasEnteredParty = false;
const partyActiveBanner = document.getElementById('party-active-banner');
const btnEnterParty = document.getElementById('btn-enter-party');

if (btnEnterParty) {
  btnEnterParty.addEventListener('click', () => {
    hasEnteredParty = true;
    updateUnifiedRoomUI();
  });
}

function updateUnifiedRoomUI() {
  if (!currentGlobalRoomState) return;
  if (currentGlobalRoomState.status === 'open') {
    if (partyActiveBanner) partyActiveBanner.classList.remove('hidden');
    
    if (hasEnteredParty) {
      if (partyActiveBanner) partyActiveBanner.classList.add('hidden');
      unifiedRoomOverlay.classList.remove('hidden');
      if (globalIsSuperAdmin) {
        btnToggleAdminPanel.classList.remove('hidden');
        roomAdminPanel.classList.remove('hidden');
      } else {
        btnToggleAdminPanel.classList.add('hidden');
        roomAdminPanel.classList.add('hidden');
      }
      
      if (currentGlobalRoomState.activeGame === 'lottery') {
        lotteryCanvasContainer.classList.remove('hidden');
        bhContainer.classList.add('hidden'); // HIDE bh-container so it doesn't cover lottery
        const bhScore = document.getElementById('bh-score');
        if (bhScore) bhScore.classList.add('hidden');
        const bhWaitText = document.getElementById('bh-waiting-text');
        if (bhWaitText) bhWaitText.classList.add('hidden');
        adminLotteryControls.classList.remove('hidden');
        adminSurvivalControls.classList.add('hidden');
        if (adminPinballControls) adminPinballControls.classList.add('hidden');
        if (pinballContainer) pinballContainer.classList.add('hidden');
      } else if (currentGlobalRoomState.activeGame === 'survival') {
        // Restore overlay styles
        unifiedRoomOverlay.style.background = 'rgba(0,0,0,0.9)';
        unifiedRoomOverlay.style.pointerEvents = 'auto';
        
        lotteryCanvasContainer.classList.add('hidden');
        bhContainer.classList.remove('hidden');
        bhContainer.style.pointerEvents = 'auto';
        const bhScore = document.getElementById('bh-score');
        if (bhScore) bhScore.classList.remove('hidden');
        const bhWaitText = document.getElementById('bh-waiting-text');
        if (bhWaitText && !bhIsPlaying) bhWaitText.classList.remove('hidden');
        adminLotteryControls.classList.add('hidden');
        adminSurvivalControls.classList.remove('hidden');
        if (adminPinballControls) adminPinballControls.classList.add('hidden');
        if (pinballContainer) pinballContainer.classList.add('hidden');
      } else if (currentGlobalRoomState.activeGame === 'pinball') {
        lotteryCanvasContainer.classList.add('hidden');
        bhContainer.classList.add('hidden');
        if (pinballContainer) pinballContainer.classList.remove('hidden');
        adminLotteryControls.classList.add('hidden');
        adminSurvivalControls.classList.add('hidden');
        if (adminPinballControls) adminPinballControls.classList.remove('hidden');
        
        // Keep overlay blocking so users cannot click background UI, but can click pinball canvas
        unifiedRoomOverlay.style.background = 'rgba(0,0,0,0.9)';
        unifiedRoomOverlay.style.pointerEvents = 'auto';
        
        // Ensure child panels remain clickable
        document.getElementById('room-admin-panel').style.pointerEvents = 'auto';
        const topButtons = document.querySelector('#unified-room-overlay > div:first-child');
        if (topButtons) topButtons.style.pointerEvents = 'auto';
        const pPanel = document.getElementById('room-participants-panel');
        if (pPanel) pPanel.style.pointerEvents = 'auto';
        
        // Ensure pinball canvas catches clicks
        if (pinballContainer) pinballContainer.style.pointerEvents = 'auto';
      }
    } else {
      unifiedRoomOverlay.classList.add('hidden');
    }
  } else {
    hasEnteredParty = false;
    if (partyActiveBanner) partyActiveBanner.classList.add('hidden');
    unifiedRoomOverlay.classList.add('hidden');
    bhContainer.classList.add('hidden');
    if (typeof bhGameoverModal !== 'undefined' && bhGameoverModal) {
      bhGameoverModal.classList.add('hidden');
    }
    lotteryCanvasContainer.classList.add('hidden');
    if (pinballContainer) pinballContainer.classList.add('hidden');
    if (bhGameoverModal) bhGameoverModal.classList.add('hidden');
    if (bhEntities) bhEntities.innerHTML = '';
    bhIsPlaying = false;
  }
}

function initSocket() {
  if (socket) return;
  socket = io();
  
  if (typeof bindLotteryAdminSocket === 'function') {
    bindLotteryAdminSocket(socket);
  }
  if (typeof bindLotterySocket === 'function') {
    bindLotterySocket(socket);
  }
  if (typeof bindPinballSocket === 'function') {
    bindPinballSocket(socket);
  }
  
  socket.on('group_buy_state_updated', (res) => {
    fetchGroupBuyData();
  });
  
  socket.on('global_room_state', (state) => {
    window.globalRoomState = state;
    currentGlobalRoomState = state;
    updateUnifiedRoomUI();
  });
  
  socket.on('party_state', (state) => {
    currentPartyStatus = state.status;
    partyLobbyNames = state.players ? Object.values(state.players).map(p => p.name) : [];
    
    const adminPlayBtn = document.getElementById('btn-bh-admin-play');
    
    if (state.status === 'lobby') {
      if (adminPlayBtn) adminPlayBtn.classList.remove('hidden');
      const hasJoined = state.players && socket && state.players[socket.id];
      if (currentGlobalRoomState && !hasJoined) {
        btnJoinRoom.classList.remove('hidden');
      } else {
        btnJoinRoom.classList.add('hidden');
      }
      
      const waitingText = document.getElementById('bh-waiting-text');
      if (waitingText) {
        if (hasJoined) {
          waitingText.classList.remove('hidden');
          if (typeof globalIsSuperAdmin !== 'undefined' && globalIsSuperAdmin) {
            waitingText.innerText = '請從右側控制面板開始遊戲';
          } else {
            waitingText.innerText = '等待管理者開始遊戲...';
          }
        } else {
          waitingText.classList.add('hidden');
        }
      }
    } else if (state.status === 'playing') {
      if (adminPlayBtn) adminPlayBtn.classList.add('hidden');
      btnJoinRoom.classList.add('hidden');
      const waitingText = document.getElementById('bh-waiting-text');
      if (waitingText) waitingText.classList.add('hidden');
    } else {
      if (adminPlayBtn) adminPlayBtn.classList.add('hidden');
      btnJoinRoom.classList.add('hidden');
    }
    
    // Update right-side participants list for survival
    if (currentGlobalRoomState && currentGlobalRoomState.activeGame === 'survival') {
      roomPoolDisplayList.innerHTML = '';
      if (state.players) {
        Object.values(state.players).forEach(p => {
          const li = document.createElement('li');
          li.innerText = p.name;
          if (!p.alive) li.style.textDecoration = 'line-through';
          roomPoolDisplayList.appendChild(li);
        });
      }
    }
    
    // Render existing players if we are in the lobby or playing
    if (state.status === 'lobby' || state.status === 'playing') {
      if (state.players) {
        Object.values(state.players).forEach(p => {
          if (p.id !== socket.id) {
            createOtherPlayer(p);
          }
        });
      }
    }
  });
  
  socket.on('player_joined', (p) => {
    if (!partyLobbyNames.includes(p.name)) {
      partyLobbyNames.push(p.name);
      updateAdminLobbyStatus();
    }
    createOtherPlayer(p);
  });
  
  socket.on('player_left', (p) => {
    partyLobbyNames = partyLobbyNames.filter(n => n !== p.name);
    updateAdminLobbyStatus();
    if (partyOthers[p.id]) {
      partyOthers[p.id].remove();
      delete partyOthers[p.id];
    }
  });
  
  socket.on('player_moved', (data) => {
    if (partyOthers[data.id]) {
      partyOthers[data.id].style.left = (data.x * window.innerWidth) + 'px';
      partyOthers[data.id].style.top = (data.y * window.innerHeight) + 'px';
    }
  });
  
  socket.on('player_died', (data) => {
    if (partyOthers[data.id]) {
      const iconEl = partyOthers[data.id].querySelector('.bh-icon');
      if (iconEl) iconEl.innerText = '🤕';
    }
    if (data.id === socket.id && bhPlayer) {
      const iconEl = bhPlayer.querySelector('.bh-icon');
      if (iconEl) iconEl.innerText = '🤕';
    }
  });
  
  socket.on('party_play', (data) => {
    bhIsPlaying = true;
    bhStartTime = performance.now(); // Ignore data.startTime to align with requestAnimationFrame's timestamp
    if (partyJoinContainer) partyJoinContainer.classList.add('hidden');
    if (btnJoinRoom) btnJoinRoom.classList.add('hidden');
    if (roomAdminPanel) roomAdminPanel.classList.add('hidden');
    if (bhGameoverModal) bhGameoverModal.classList.add('hidden');
    if (bhContainer) bhContainer.classList.remove('hidden');
    
    const waitingText = document.getElementById('bh-waiting-text');
    if (waitingText) waitingText.classList.add('hidden');
    
    // Auto-minimize participant panel to prevent covering the screen
    const pPanel = document.getElementById('room-participants-panel');
    if (pPanel) {
      pPanel.classList.add('hidden');
    }
    
    // Clear old entities
    bhBullets.forEach(b => b.el.remove());
    bhBullets = [];
    bhWalls.forEach(w => w.el.remove());
    bhWalls = [];
    bhItems.forEach(i => i.el.remove());
    bhItems = [];
    
    // Reset players
    if (bhPlayer) {
      const iconEl = bhPlayer.querySelector('.bh-icon');
      if (iconEl) iconEl.innerText = selectedCharacterIcon;
      bhPlayer.classList.remove('bh-invincible');
      updateLives(3);
    }
    Object.values(partyOthers).forEach(el => {
      const iconEl = el.querySelector('.bh-icon');
      if (iconEl && el._originalIcon) iconEl.innerText = el._originalIcon;
      el.classList.remove('bh-invincible');
    });
    
    // 自動縮小名單不要影響畫面
    if (typeof btnToggleParticipants !== 'undefined' && btnToggleParticipants) {
      if (typeof isPanelMinimized !== 'undefined' && !isPanelMinimized) {
        btnToggleParticipants.click();
      }
    }
    
    requestAnimationFrame(bhPartyLoop);
  });
  
  socket.on('spawn_bullet', (b) => {
    if (bhIsPlaying) spawnServerBullet(b);
  });
  
  socket.on('spawn_wall', (w) => {
    if (bhIsPlaying) spawnServerWall(w);
  });
  
  socket.on('spawn_item', (item) => {
    if (bhIsPlaying) spawnServerItem(item);
  });
  
  socket.on('player_damaged', (data) => {
    if (partyOthers[data.id]) {
      // visual feedback?
    }
    if (data.id === socket.id && bhPlayer) {
      updateLives(data.lives);
      bhPlayer.classList.add('bh-invincible'); // reuse rainbow or just blink
      setTimeout(() => bhPlayer.classList.remove('bh-invincible'), 2000);
    }
  });
  
  socket.on('player_healed', (data) => {
    removeItem(data.itemId);
    if (data.id === socket.id) updateLives(data.lives);
  });
  
  socket.on('player_invincible', (data) => {
    removeItem(data.itemId);
    if (partyOthers[data.id]) partyOthers[data.id].classList.add('bh-invincible');
    if (data.id === socket.id && bhPlayer) {
      bhPlayer.classList.add('bh-invincible');
      setTimeout(() => bhPlayer.classList.remove('bh-invincible'), 5000);
    }
  });
  
  socket.on('wall_destroyed', (data) => {
    removeWall(data.wallId);
  });
  
  socket.on('party_ended', (data) => {
    bhIsPlaying = false;
    bhGameoverModal.classList.remove('hidden');
    document.getElementById('bh-gameover-title').innerText = '派對結束！';
    bhFinalTime.innerText = data.elapsed.toFixed(2);
    renderBhLeaderboard(data.leaderboard);
    
    const isWinner = data.winners.some(w => w.uid === currentUser.userId);
    if (isWinner && bhPlayer) bhPlayer.innerHTML = '👑';
    
    // 超管顯示「再來一場 / 結束比賽」雙按鈕，一般玩家顯示等待文字
    const bhSuperadminActions = document.getElementById('bh-superadmin-actions');
    const waitingText = document.getElementById('bh-waiting-admin-text');
    if (typeof globalIsSuperAdmin !== 'undefined' && globalIsSuperAdmin) {
      if (bhSuperadminActions) bhSuperadminActions.classList.remove('hidden');
      if (waitingText) waitingText.classList.add('hidden');
      if (btnBhRestart) {
        btnBhRestart.innerText = '關閉房間(一般視窗)';
        btnBhRestart.classList.add('hidden'); // We use superadmin actions instead
      }
    } else {
      if (bhSuperadminActions) bhSuperadminActions.classList.add('hidden');
      if (waitingText) waitingText.classList.remove('hidden');
      if (btnBhRestart) {
        btnBhRestart.classList.add('hidden');
      }
    }
  });
}

function createOtherPlayer(p) {
  if (partyOthers[p.id] || p.id === (socket ? socket.id : '')) return;
  const el = document.createElement('div');
  el.className = 'bh-player';
  el.style.opacity = '0.5'; // Ghost appearance for others
  el.innerHTML = `
    <div class="bh-icon">${p.alive ? (p.icon || '🐷') : '🤕'}</div>
    <div class="bh-player-name">${p.name}</div>
  `;
  el._originalIcon = p.icon || '🐷';
  el.style.left = (p.x * window.innerWidth) + 'px';
  el.style.top = (p.y * window.innerHeight) + 'px';
  bhEntities.appendChild(el);
  partyOthers[p.id] = el;
}

let selectedCharacterIcon = '🐷';

function joinPartyLobby() {
  initSocket();
  if (typeof btnJoinRoom !== 'undefined' && btnJoinRoom) {
    btnJoinRoom.classList.add('hidden');
  }
  bhContainer.classList.remove('hidden');
  bhGameoverModal.classList.add('hidden');
  bhEntities.innerHTML = '';
  partyOthers = {};
  bhBullets = [];
  bhWalls = [];
  bhItems = [];
  bhIsPlaying = false; // waiting for party_play
  
  if (globalIsSuperAdmin) {
    const adminControls = document.getElementById('bh-admin-controls');
    if (adminControls) adminControls.classList.remove('hidden');
    const modeContainer = document.getElementById('admin-mode-container');
    if (modeContainer) modeContainer.classList.remove('hidden');
  }
  
  bhPlayer = document.createElement('div');
  bhPlayer.className = 'bh-player';
  bhPlayer.innerHTML = `
    <div class="bh-icon">${selectedCharacterIcon}</div>
    <div class="bh-player-name">${currentUser.displayName}</div>
  `;
  
  const livesEl = document.createElement('div');
  livesEl.className = 'bh-lives';
  livesEl.id = 'bh-lives-display';
  livesEl.innerText = '❤️❤️❤️';
  bhPlayer.appendChild(livesEl);
  
  const initialX = window.innerWidth / 2 - 15;
  const initialY = window.innerHeight - 100;
  bhPlayer.style.left = initialX + 'px';
  bhPlayer.style.top = initialY + 'px';
  bhEntities.appendChild(bhPlayer);
  
  const pctX = initialX / window.innerWidth;
  const pctY = initialY / window.innerHeight;
  socket.emit('join_party', { uid: currentUser.userId, name: currentUser.displayName, icon: selectedCharacterIcon, x: pctX, y: pctY });
  
  // Request fresh state after a short delay to ensure we have all players
  setTimeout(() => {
    if (socket) socket.emit('request_party_state');
  }, 500);
  
  // Smooth movement system
  let targetX = initialX;
  let targetY = initialY;
  let currentX = initialX;
  let currentY = initialY;
  const MOVE_SPEED = 6; // pixels per frame
  let isDragging = false;
  let lastSentX = initialX;
  let lastSentY = initialY;
  
  const onPointerDown = (e) => { isDragging = true; setTarget(e); };
  const onPointerMove = (e) => { if (isDragging) setTarget(e); };
  const onPointerUp = (e) => { isDragging = false; };
  
  function setTarget(e) {
    const touch = e.touches ? e.touches[0] : e;
    targetX = Math.max(0, Math.min(window.innerWidth - 30, touch.clientX - 15));
    targetY = Math.max(0, Math.min(window.innerHeight - 30, touch.clientY - 15));
  }
  
  // Store movement update function on bhContainer so bhPartyLoop can call it
  bhContainer._updateMovement = function() {
    const dx = targetX - currentX;
    const dy = targetY - currentY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    
    if (dist < 1) return; // Already at target
    
    const step = Math.min(MOVE_SPEED, dist);
    let newX = currentX + (dx / dist) * step;
    let newY = currentY + (dy / dist) * step;
    newX = Math.max(0, Math.min(window.innerWidth - 30, newX));
    newY = Math.max(0, Math.min(window.innerHeight - 30, newY));
    
    // Wall collision
    const isInvincible = bhPlayer.classList.contains('bh-invincible');
    let hitWall = null;
    for (let w of bhWalls) {
      if (newX + 30 > w.left && newX < w.right && newY + 30 > w.top && newY < w.bottom) {
        hitWall = w;
        break;
      }
    }
    
    if (hitWall) {
      if (isInvincible) {
        socket.emit('destroy_wall', { wallId: hitWall.id });
      } else {
        return; // Blocked by wall
      }
    }
    
    currentX = newX;
    currentY = newY;
    bhPlayer.style.left = newX + 'px';
    bhPlayer.style.top = newY + 'px';
    
    // Only emit position if moved enough to reduce network traffic
    if (Math.abs(newX - lastSentX) > 2 || Math.abs(newY - lastSentY) > 2) {
      socket.emit('player_move', { x: newX / window.innerWidth, y: newY / window.innerHeight });
      lastSentX = newX;
      lastSentY = newY;
    }
  };
  
  bhContainer.addEventListener('pointerdown', onPointerDown);
  bhContainer.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  
  // Lobby movement loop (runs before game starts)
  function lobbyMoveLoop() {
    if (bhIsPlaying) return; // bhPartyLoop takes over
    if (bhContainer._updateMovement) bhContainer._updateMovement();
    requestAnimationFrame(lobbyMoveLoop);
  }
  requestAnimationFrame(lobbyMoveLoop);
  
  bhContainer._cleanupEvents = () => {
    bhContainer.removeEventListener('pointerdown', onPointerDown);
    bhContainer.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    bhContainer._updateMovement = null;
  };
}

function spawnServerBullet(b) {
  const el = document.createElement('div');
  el.className = 'bh-bullet';
  el.innerHTML = '🏸';
  
  const startX = b.startX * window.innerWidth;
  const targetX = b.targetX * window.innerWidth;
  const startY = b.startY * window.innerHeight;
  const targetY = b.targetY * window.innerHeight;
  
  const angle = Math.atan2(targetY - startY, targetX - startX);
  const speed = 4; // Constant base speed for sync
  
  const vx = Math.cos(angle) * speed;
  const vy = Math.sin(angle) * speed;
  
  bhEntities.appendChild(el);
  bhBullets.push({ el, x: startX, y: startY, vx, vy, speedMultiplier: b.speedMultiplier });
}

function spawnServerWall(w) {
  const el = document.createElement('div');
  el.className = 'bh-wall';
  const width = w.width * window.innerWidth;
  const height = w.height * window.innerHeight;
  const x = w.x * window.innerWidth;
  const y = w.y * window.innerHeight;
  
  el.style.width = width + 'px';
  el.style.height = height + 'px';
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  
  bhEntities.appendChild(el);
  bhWalls.push({ id: w.id, el, left: x, right: x + width, top: y, bottom: y + height });
}

function spawnServerItem(item) {
  const el = document.createElement('div');
  el.className = item.type === 'heart' ? 'bh-heart' : 'bh-star';
  el.innerHTML = item.type === 'heart' ? '❤️' : '⭐';
  const x = item.x * window.innerWidth;
  const y = item.y * window.innerHeight;
  
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  
  bhEntities.appendChild(el);
  bhItems.push({ id: item.id, type: item.type, el, x, y });
}

function removeWall(id) {
  const idx = bhWalls.findIndex(w => w.id === id);
  if (idx !== -1) {
    bhWalls[idx].el.remove();
    bhWalls.splice(idx, 1);
  }
}

function removeItem(id) {
  const idx = bhItems.findIndex(i => i.id === id);
  if (idx !== -1) {
    bhItems[idx].el.remove();
    bhItems.splice(idx, 1);
  }
}

function updateLives(lives) {
  const display = document.getElementById('bh-lives-display');
  if (display) {
    display.innerText = '❤️'.repeat(lives);
  }
}

function bhPartyLoop(timestamp) {
  if (!bhIsPlaying) return;
  
  // Update smooth player movement
  if (bhContainer._updateMovement) bhContainer._updateMovement();
  
  const elapsed = timestamp - bhStartTime; 
  bhTimer.innerText = (elapsed / 1000).toFixed(2);
  
  const pRect = bhPlayer.getBoundingClientRect();
  const px = pRect.left + pRect.width / 2;
  const py = pRect.top + pRect.height / 2;
  const playerHitbox = { left: pRect.left + 10, right: pRect.right - 10, top: pRect.top + 10, bottom: pRect.bottom - 10 };

  for (let i = bhBullets.length - 1; i >= 0; i--) {
    let b = bhBullets[i];
    
    b.y += b.vy * b.speedMultiplier;
    b.x += b.vx * b.speedMultiplier;
    
    b.el.style.transform = `translate(${b.x}px, ${b.y}px)`;
    
    if (b.y > window.innerHeight + 100 || b.y < -100 || b.x < -100 || b.x > window.innerWidth + 100) {
      b.el.remove();
      bhBullets.splice(i, 1);
      continue;
    }
    
    if (bhPlayer.innerHTML !== '🤕' &&
      b.x + 20 > playerHitbox.left && b.x + 10 < playerHitbox.right &&
      b.y + 20 > playerHitbox.top && b.y + 10 < playerHitbox.bottom
    ) {
      if (!bhPlayer.classList.contains('bh-invincible')) {
        socket.emit('player_hit');
        // Player visual updates are handled by server events now
      }
    }
  }
  
  // Item collisions
  for (let i = bhItems.length - 1; i >= 0; i--) {
    let item = bhItems[i];
    if (bhPlayer.innerHTML !== '🤕' &&
      item.x + 20 > playerHitbox.left && item.x + 10 < playerHitbox.right &&
      item.y + 20 > playerHitbox.top && item.y + 10 < playerHitbox.bottom
    ) {
      socket.emit('player_collect', { type: item.type, itemId: item.id });
      // Predictively remove from view
      item.el.remove();
      bhItems.splice(i, 1);
    }
  }
  requestAnimationFrame(bhPartyLoop);
}

if (btnJoinParty) {
  btnJoinParty.addEventListener('click', () => {
    const modal = document.getElementById('character-select-modal');
    const grid = document.getElementById('character-grid');
    const btnConfirm = document.getElementById('btn-confirm-character');
    const btnCancel = document.getElementById('btn-cancel-character');
    
    if (modal && grid) {
      grid.innerHTML = '';
      const chars = ['🐷', '🐶', '🐱', '🐰', '🦊', '🐻', '🐼', '🐯', '🦁', '🐸'];
      chars.forEach(c => {
        const btn = document.createElement('button');
        btn.className = 'char-btn';
        btn.innerText = c;
        btn.onclick = () => {
          document.querySelectorAll('.char-btn').forEach(b => b.classList.remove('selected'));
          btn.classList.add('selected');
          selectedCharacterIcon = c;
          btnConfirm.disabled = false;
        };
        grid.appendChild(btn);
      });
      
      btnConfirm.onclick = () => {
        modal.classList.add('hidden');
        joinPartyLobby();
        partyJoinContainer.classList.add('hidden');
      };
      
      btnCancel.onclick = () => {
        modal.classList.add('hidden');
      };
      
      modal.classList.remove('hidden');
    } else {
      // Fallback
      joinPartyLobby();
      partyJoinContainer.classList.add('hidden');
    }
  });
}


// --- Bullet Hell Game Logic ---
let bhStartTime = 0;
let bhPlayer = null;
let bhBullets = [];
let bhWalls = [];
let bhItems = [];
let bhIsPlaying = false;
let bhSpawnRate = 1000;
let bhLastSpawn = 0;

function startBulletHell() {
  bhContainer.classList.remove('hidden');
  bhGameoverModal.classList.add('hidden');
  bhEntities.innerHTML = '';
  bhBullets = [];
  bhWalls = [];
  bhItems = [];
  bhStartTime = performance.now();
  bhIsPlaying = true;
  bhSpawnRate = 1000;
  
  bhPlayer = document.createElement('div');
  bhPlayer.className = 'bh-player';
  bhPlayer.innerHTML = `
    <div class="bh-icon">🐷</div>
    <div class="bh-player-name">${currentUser.displayName}</div>
  `;
  
  const livesEl = document.createElement('div');
  livesEl.className = 'bh-lives';
  livesEl.id = 'bh-lives-display';
  livesEl.innerText = '❤️❤️❤️';
  bhPlayer.appendChild(livesEl);
  
  bhPlayer.style.left = (window.innerWidth / 2 - 15) + 'px';
  bhPlayer.style.top = (window.innerHeight - 100) + 'px';
  bhEntities.appendChild(bhPlayer);
  
  let isDragging = false;
  
  const onPointerDown = (e) => {
    isDragging = true;
    updatePlayerPos(e);
  };
  const onPointerMove = (e) => {
    if (!isDragging || !bhIsPlaying) return;
    updatePlayerPos(e);
  };
  const onPointerUp = (e) => {
    isDragging = false;
  };
  
  function updatePlayerPos(e) {
    const touch = e.touches ? e.touches[0] : e;
    let newX = touch.clientX - 15;
    let newY = touch.clientY - 15;
    newX = Math.max(0, Math.min(window.innerWidth - 30, newX));
    newY = Math.max(0, Math.min(window.innerHeight - 30, newY));
    
    // Wall collision
    const isInvincible = bhPlayer.classList.contains('bh-invincible');
    let hitWall = null;
    for (let w of bhWalls) {
      if (newX + 30 > w.left && newX < w.right && newY + 30 > w.top && newY < w.bottom) {
        hitWall = w;
        break;
      }
    }
    
    if (hitWall) {
      if (!isInvincible) {
        return; // Prevent movement
      }
    }
    
    bhPlayer.style.left = newX + 'px';
    bhPlayer.style.top = newY + 'px';
  }
  
  bhContainer.addEventListener('pointerdown', onPointerDown);
  bhContainer.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  
  bhContainer._cleanupEvents = () => {
    bhContainer.removeEventListener('pointerdown', onPointerDown);
    bhContainer.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
  };

  requestAnimationFrame(bhGameLoop);
}

function bhGameLoop(timestamp) {
  if (!bhIsPlaying) return;
  
  const elapsed = timestamp - bhStartTime;
  bhTimer.innerText = (elapsed / 1000).toFixed(2);
  
  bhSpawnRate = Math.max(200, 1000 - (elapsed / 1000) * 20);
  
  if (timestamp - bhLastSpawn > bhSpawnRate) {
    spawnBullet();
    bhLastSpawn = timestamp;
  }
  
  const pRect = bhPlayer.getBoundingClientRect();
  const playerHitbox = {
    left: pRect.left + 10,
    right: pRect.right - 10,
    top: pRect.top + 10,
    bottom: pRect.bottom - 10
  };

  let speedMultiplier = 1 + (elapsed / 1000) * 0.05;

  for (let i = bhBullets.length - 1; i >= 0; i--) {
    let b = bhBullets[i];
    b.y += b.vy * speedMultiplier;
    b.x += b.vx * speedMultiplier;
    
    b.el.style.transform = `translate(${b.x}px, ${b.y}px)`;
    
    if (b.y > window.innerHeight + 50 || b.x < -50 || b.x > window.innerWidth + 50) {
      b.el.remove();
      bhBullets.splice(i, 1);
      continue;
    }
    
    if (
      b.x + 20 > playerHitbox.left &&
      b.x + 10 < playerHitbox.right &&
      b.y + 20 > playerHitbox.top &&
      b.y + 10 < playerHitbox.bottom
    ) {
      endBulletHell(elapsed);
      return;
    }
  }
  
  requestAnimationFrame(bhGameLoop);
}

function spawnBullet() {
  const el = document.createElement('div');
  el.className = 'bh-bullet';
  el.innerHTML = '🏸';
  
  const startX = Math.random() * window.innerWidth;
  const startY = -30;
  
  const targetX = Math.random() * window.innerWidth;
  const targetY = window.innerHeight;
  
  const angle = Math.atan2(targetY - startY, targetX - startX);
  const speed = 3 + Math.random() * 2;
  
  const vx = Math.cos(angle) * speed;
  const vy = Math.sin(angle) * speed;
  
  bhEntities.appendChild(el);
  bhBullets.push({ el, x: startX, y: startY, vx, vy });
}

async function endBulletHell(elapsedMs) {
  bhIsPlaying = false;
  if (bhContainer._cleanupEvents) bhContainer._cleanupEvents();
  
  const iconEl = bhPlayer.querySelector('.bh-icon');
  if (iconEl) iconEl.innerText = '🤕';
  
  const survivalTime = parseFloat((elapsedMs / 1000).toFixed(2));
  bhFinalTime.innerText = survivalTime.toFixed(2);
  
  bhGameoverModal.classList.remove('hidden');
  if (btnBhRestart) {
    btnBhRestart.innerText = '再玩一次';
    btnBhRestart.disabled = false;
  }
  
  try {
    const res = await fetch('/api/easter_egg/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: currentUser.userId, name: currentUser.displayName, survivalTime })
    });
    const data = await res.json();
    if (data.success && data.leaderboard) {
      renderBhLeaderboard(data.leaderboard);
      
      if (data.leaderboard[0] && data.leaderboard[0].uid === currentUser.userId) {
        const winIconEl = bhPlayer.querySelector('.bh-icon');
        if (winIconEl) winIconEl.innerText = '👑';
      }
    }
  } catch(e) {}
}

function renderBhLeaderboard(list) {
  bhLeaderboardList.innerHTML = '';
  list.forEach((w, index) => {
    const li = document.createElement('li');
    li.style.padding = '4px 0';
    li.style.borderBottom = '1px solid #eee';
    let rank = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index+1}.`;
    li.innerHTML = `<strong>${rank}</strong> ${w.name} - <span style="color:#e91e63">${w.survivalTime}</span> 秒`;
    bhLeaderboardList.appendChild(li);
  });
}

if (btnBhRestart) {
  btnBhRestart.addEventListener('click', async () => {
    const isMultiplayerContext = (window.currentGlobalRoomState && window.currentGlobalRoomState.activeGame === 'survival') || (typeof hasEnteredParty !== 'undefined' && hasEnteredParty);
    if (isMultiplayerContext) {
      // 多人模式：一般玩家點「回到大廳」只是關閉 modal
      if (bhGameoverModal) bhGameoverModal.classList.add('hidden');
      const pPanel = document.getElementById('room-participants-panel');
      if (pPanel) {
        pPanel.classList.remove('hidden');
      }
      return;
    }
    startBulletHell();
  });
}

// 超管：Survival「再來一場」按鈕
const btnBhPlayAgain = document.getElementById('btn-bh-play-again');
if (btnBhPlayAgain) {
  btnBhPlayAgain.addEventListener('click', async () => {
    btnBhPlayAgain.disabled = true;
    try {
      // 重置大逃殺狀態但保留玩家
      await fetch('/api/admin/party/next-round', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId })
      });
      // 自動接著開始遊戲
      await fetch('/api/admin/party/play', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId })
      });
      if (bhGameoverModal) bhGameoverModal.classList.add('hidden');
      const bhSuperadminActions = document.getElementById('bh-superadmin-actions');
      if (bhSuperadminActions) bhSuperadminActions.classList.add('hidden');
    } catch(e) {
      console.error(e);
    } finally {
      btnBhPlayAgain.disabled = false;
    }
  });
}

// 超管：Survival「結束比賽」按鈕
const btnBhEndRoom = document.getElementById('btn-bh-end-room');
if (btnBhEndRoom) {
  btnBhEndRoom.addEventListener('click', async () => {
    btnBhEndRoom.disabled = true;
    try {
      await fetch('/api/admin/room/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId })
      });
      if (bhGameoverModal) bhGameoverModal.classList.add('hidden');
    } catch(e) {
      console.error(e);
      btnBhEndRoom.disabled = false;
    }
  });
}


let liffBootStarted = false;

async function enterAppAfterIdentity(buyFromUrl) {
  const createGameView = document.getElementById('create-game-view');
  if (createGameView) createGameView.classList.add('hidden');
  if (buyFromUrl) {
    if (btnBackGroupBuy) btnBackGroupBuy.style.display = 'none';
    if (typeof openGroupBuyPage === 'function') openGroupBuyPage(buyFromUrl, { reuse: true });
    await loadGamesLobby(true);
  } else {
    const hasData = gamesList && gamesList.length > 0;
    await loadGamesLobby(hasData);
  }
  if (typeof initSocket === 'function') initSocket();
}

// 初始化 LIFF（整頁只跑一次，避免手機第二次 liff.init 卡住）
async function initializeLiff() {
  if (liffBootStarted) return;
  liffBootStarted = true;

  const testParams = new URLSearchParams(window.location.search);
  const buyFromUrl = testParams.get('buy');
  let liffRedirecting = false;

  // 專屬團購先開頁，不要等 LIFF / 大廳 API
  if (buyFromUrl && typeof openGroupBuyPage === 'function') {
    if (btnBackGroupBuy) btnBackGroupBuy.style.display = 'none';
    openGroupBuyPage(buyFromUrl);
  }

  try {
    const testRole = testParams.get('testRole');
    const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    if (testRole || isLocalhost) {
      console.log('Running in Local Test Mode:', testRole || 'localhost');
      const testUidKey = 'gb_stable_test_uid_' + (testRole || 'localhost');
      let mockUid = localStorage.getItem(testUidKey);
      if (!mockUid) {
        mockUid = (testRole === 'user' ? 'U_TEST_PLAYER_' : testRole === 'admin' ? 'U_GROUP_ADMIN_TEST_ID_' : 'U_SUPER_ADMIN_TEST_ID_') + Math.random().toString(36).substr(2, 5);
        localStorage.setItem(testUidKey, mockUid);
      }
      let mockName = testParams.get('name') || '超級管理員 (Local Test)';
      
      if (testRole === 'user') {
        mockName = testParams.get('name') || 'Test Player';
      } else if (testRole === 'admin') {
        mockName = testParams.get('name') || 'Group Admin';
      }
      
      currentUser = { userId: mockUid, displayName: mockName };
      if (typeof hydrateGbBuyerFields === 'function') hydrateGbBuyerFields();
      if (typeof flushGbCartSave === 'function') flushGbCartSave();
      if (buyFromUrl && !testRole) {
        globalIsSuperAdmin = false;
        globalIsAdmin = false;
        currentUser.displayName = '本機測試';
      } else {
        globalIsSuperAdmin = (testRole !== 'user');
        globalIsAdmin = (testRole !== 'user');
      }

      if (typeof initLottery === 'function') {
        initLottery(currentUser.userId);
      }
      
      currentGroupId = testParams.get('gid') || (window.__INITIAL_DATA__ && window.__INITIAL_DATA__.gid) || 'default';
      const h3 = document.getElementById('group-id-display');
      if (h3) h3.innerText = '群組ID: ' + currentGroupId;
      
      await enterAppAfterIdentity(buyFromUrl);
      return;
    }

    let lastLiffErr = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        let liffId = (window.__INITIAL_CONFIG__ && window.__INITIAL_CONFIG__.liffId) || '';
        if (!liffId) {
          const configRes = await withTimeout(fetch(`/api/config?_t=${Date.now()}`), 6000, '無法取得系統設定');
          if (!configRes.ok) throw new Error('無法取得系統設定');
          const config = await configRes.json();
          liffId = config.liffId;
        }
        if (!liffId) throw new Error('系統未設定 LIFF ID');
        if (typeof liff === 'undefined') throw new Error('LIFF SDK 未載入');

        const cameFromLogin = hasLiffOauthCallback();
        await ensureLiffReady(liffId);
        await settleLiffIdentity();
        stripLiffOauthParams();

        const hasLineUser = (typeof liff.isLoggedIn === 'function' && liff.isLoggedIn()) || !!readLiffUserId();
        if (hasLineUser) {
          currentUser = await resolveLineProfile();
          try {
            const idToken = (typeof liff.getDecodedIDToken === 'function') ? liff.getDecodedIDToken() : null;
            const tokenPhone = idToken && (idToken.phone_number || idToken.phoneNumber);
            if (tokenPhone) currentUser.phoneNumber = tokenPhone;
          } catch (e) {}
        }
        await finishLiffBoot(testParams, buyFromUrl);
        return;
      } catch (err) {
        lastLiffErr = err;
        try {
          if (typeof liff !== 'undefined' && ((typeof liff.isLoggedIn === 'function' && liff.isLoggedIn()) || readLiffUserId())) {
            currentUser = await resolveLineProfile();
            await finishLiffBoot(testParams, buyFromUrl);
            return;
          }
        } catch (recoverErr) {
          lastLiffErr = recoverErr;
        }
        if (attempt < 2) {
          if (err && /略過 LINE 登入|避免重複 LINE/.test(String(err.message || err))) break;
          await new Promise(resolve => setTimeout(resolve, 150));
        }
      }
    }

    if (!(lastLiffErr && /略過 LINE 登入|避免重複 LINE/.test(String(lastLiffErr.message || lastLiffErr)))) {
      console.error('LIFF Init Error:', lastLiffErr);
      reportSystemLog('LIFF', '兩次皆無法取得 LINE UID', { message: lastLiffErr && lastLiffErr.message ? lastLiffErr.message : String(lastLiffErr || '') });
    }
    try {
      const headerNameEl = document.getElementById('gb-header-name');
      const headerName = headerNameEl && headerNameEl.value.trim() ? headerNameEl.value.trim() : '';
      const phone = (typeof getDeviceSavedPhone === 'function' && getDeviceSavedPhone()) || '';
      if (!currentUser) {
        currentUser = {
          userId: phone ? ('P_' + phone) : getOrCreateGuestUid(),
          displayName: headerName
        };
      }
      if (typeof hydrateGbBuyerFields === 'function') hydrateGbBuyerFields();
      if (typeof flushGbCartSave === 'function') flushGbCartSave();
      globalIsSuperAdmin = false;
      globalIsAdmin = false;
      if (!currentGroupId) currentGroupId = testParams.get('gid') || ((currentUser && currentUser.userId && !currentUser.userId.startsWith('G_') && !currentUser.userId.startsWith('P_')) ? currentUser.userId : 'default');
      await enterAppAfterIdentity(buyFromUrl);
    } catch (e) {
      console.error('Fallback boot error:', e);
      reportSystemLog('LIFF', '後援啟動也失敗', { message: e && e.message ? e.message : String(e) });
    }
  } catch (err) {
    console.error('LIFF Init Error:', err);
    reportSystemLog('LIFF', '啟動流程例外', { message: err && err.message ? err.message : String(err) });
  } finally {
    if (!liffRedirecting) revealApp();
  }
}

// 載入多場次大廳資料
async function loadGamesLobby(silent = false) {
  const urlParamsEarly = new URLSearchParams(window.location.search);
  const urlBuyEarly = urlParamsEarly.get('buy');
  try {
    // 專屬團購連結先開商場，避免卡在大廳載入畫面
    if (urlBuyEarly) {
      if (!silent && typeof openGroupBuyPage === 'function') {
        if (btnBackGroupBuy) btnBackGroupBuy.style.display = 'none';
        openGroupBuyPage(urlBuyEarly, { reuse: true });
      }
    } else if (!silent && (!gamesList || gamesList.length === 0)) {
      appDiv.className = 'loading';
      statusMsg.innerText = '載入中...';
      statusMsg.style.display = 'block';
    }
    
    const uid = (currentUser && currentUser.userId) ? currentUser.userId : '';
    const gid = getGamesApiGid(currentGroupId || 'default');

    let data = null;
    const earlyMeta = window.__EARLY_GAME_META__ || {};
    if (window.__EARLY_GAME_PROMISE__) {
      try {
        data = await withTimeout(window.__EARLY_GAME_PROMISE__, 6000, '場次資料載入逾時');
      } catch (e) {}
      window.__EARLY_GAME_PROMISE__ = null;
    }
    const earlyUid = earlyMeta.uid || '';
    const earlyGid = getGamesApiGid(earlyMeta.gid || 'default');
    if (!data || (uid && uid !== earlyUid) || gid !== earlyGid) {
      try {
        const res = await withTimeout(
          fetch(`/api/game/${gid}?uid=${encodeURIComponent(uid)}&_t=${Date.now()}`),
          8000,
          '場次資料載入逾時'
        );
        if (!res.ok) {
          if (res.status === 404) {
            if (!data) data = { games: [] };
          } else if (!data) {
            throw new Error('無法取得場次資料');
          }
        } else {
          data = await res.json();
        }
      } catch (e) {
        if (!data) throw e;
      }
    }
    if (!data) data = { games: [] };

    const incomingGames = Array.isArray(data.games) ? data.games : [];
    if (incomingGames.length === 0 && Array.isArray(gamesList) && gamesList.length > 0) {
      data = Object.assign({}, data, { games: gamesList });
    }

    const extras = [];
    const newGamesJson = JSON.stringify(data.games || []);
    const hasGamesChanged = (newGamesJson !== lastGamesJson);
    gamesList = data.games || [];
    lastGamesJson = newGamesJson;
    globalIsAdmin = !!data.isAdmin;
    globalIsSuperAdmin = !!data.isSuperAdmin;
    noteAiAnalysisPublic(!!data.aiAnalysisPublic);
    if (globalIsSuperAdmin && uid && !isWeakVisitUid(uid)) lastKnownSuperAdminUid = uid;
    globalManagedGroups = data.managedGroups || [];
    globalLobbyTitle = data.lobbyTitle || '羽球接龍大廳';
    globalLobbyDesc = data.lobbyDesc || '本週臨打名額有限，趕快搶位，跟著小豬一起快樂揮拍吧！';
    
    try {
      localStorage.setItem('cached_lobby_games_' + gid, JSON.stringify(data));
    } catch (e) {}

    if (globalLobbyUsers.length === 0) extras.push(loadLobbyUsers());
    extras.push((async () => {
      try {
        if (typeof fetchGroupBuyData === 'function') await fetchGroupBuyData();
      } catch (gbErr) { console.error('Fetch group buy error:', gbErr); }
    })());

    extras.push((async () => {
      try {
        const eeRes = await fetch(easterStatusUrl());
        if (eeRes.ok) {
          const eeData = await eeRes.json();
          applyEasterStatus(eeData);
        }
      } catch (e) {}
    })());

    const urlParams = new URLSearchParams(window.location.search);
    const urlGameId = urlParams.get('gameId');
    const urlBuy = urlParams.get('buy') || urlBuyEarly;
    
    if (urlBuy) {
      if (btnBackGroupBuy) btnBackGroupBuy.style.display = 'none';
      if (typeof renderGroupBuyUI === 'function' && currentGroupBuyData) {
        renderGroupBuyUI(currentGroupBuyData);
      }
      revealApp();
    } else if (isPinnedAdminView()) {
      revealApp();
    } else if (!silent && urlGameId && gamesList.some(g => g.gameId === urlGameId)) {
      renderDetail(urlGameId);
      revealApp();
    } else if (!currentGameDetailId) {
      const needRenderCards = hasGamesChanged || (gamesContainer && gamesContainer.children.length === 0);
      if (lobbyHasDraftInput() && gamesContainer && gamesContainer.children.length > 0) {
        revealApp();
      } else {
        renderLobby(needRenderCards);
        revealApp();
      }
    } else {
      renderDetail(currentGameDetailId);
      revealApp();
    }

    Promise.all(extras).then(() => {
      if (urlBuy) {
        if (typeof renderGroupBuyUI === 'function' && currentGroupBuyData) {
          renderGroupBuyUI(currentGroupBuyData);
        }
        return;
      }
      if (!currentGameDetailId && lobbyView && !lobbyView.classList.contains('hidden')) {
        if (typeof renderLobbyGroupBuyBanners === 'function') {
          renderLobbyGroupBuyBanners(allGroupBuysList || []);
        }
      }
    }).catch(() => {});
  } catch (err) {
    console.error(err);
    reportSystemLog('大廳', '載入大廳失敗', { message: err && err.message ? err.message : String(err) });
    if (urlBuyEarly && typeof openGroupBuyPage === 'function') {
      if (btnBackGroupBuy) btnBackGroupBuy.style.display = 'none';
      openGroupBuyPage(urlBuyEarly, { reuse: true });
      revealApp();
    } else {
      appDiv.className = '';
      statusMsg.innerText = err.message;
      statusMsg.style.display = 'block';
      if (gamesList && gamesList.length > 0) {
        try { renderLobby(); } catch (e) {}
        revealApp();
      }
    }
  }
}

// 判斷場次是否已過期 (根據日期與結束時間)
function isGameExpired(game) {
  return !!game.isManualEnded;
}

function formatShuttleUsage(game) {
  if (!game || game.shuttleCount === undefined || game.shuttleCount === null || game.shuttleCount === '') return '';
  const cnt = Number(game.shuttleCount);
  if (!Number.isFinite(cnt) || cnt < 0) return '';
  const type = String(game.shuttleType || '').trim();
  return type ? `${type} × ${cnt} 顆` : `${cnt} 顆`;
}

function scheduleRemainMs(game) {
  const sched = Number(game && game.scheduleTime);
  if (!Number.isFinite(sched) || sched <= 0) return 0;
  const remain = sched - Date.now();
  return remain > 0 ? remain : 0;
}

function formatScheduleWhen(ts) {
  const d = new Date(Number(ts));
  if (isNaN(d.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(d);
    const pick = (type) => {
      const part = parts.find(item => item.type === type);
      return part ? part.value : '';
    };
    const year = Number(pick('year'));
    const curYear = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric' }).format(new Date()));
    const prefix = (year && curYear && year !== curYear) ? `${year}/` : '';
    return `${prefix}${pick('month')}/${pick('day')} ${pick('hour')}:${pick('minute')}`;
  } catch (e) {
    return '';
  }
}

function formatRemainClock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) return `${hours}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}

function scheduleBannerHtml(game) {
  const remain = scheduleRemainMs(game);
  if (remain <= 0) return '';
  const when = formatScheduleWhen(game.scheduleTime);
  return `
    <div class="schedule-banner" data-schedule="${Number(game.scheduleTime)}">
      <div class="schedule-banner-kicker">預約開團</div>
      <div class="schedule-clock" data-role="clock">${formatRemainClock(remain)}</div>
      <div class="schedule-sub">時間到才能按 +1</div>
    </div>
  `;
}

function scheduleNoteHtml(game) {
  const remain = scheduleRemainMs(game);
  if (remain <= 0) return '';
  const when = formatScheduleWhen(game.scheduleTime);
  return `<div class="schedule-note" data-schedule-note="${Number(game.scheduleTime)}">預計 ${escapeHTML(when)} 可以開始報名</div>`;
}

function plusButtonHtml(game, onclick, hardDisabled) {
  const remain = scheduleRemainMs(game);
  if (remain > 0) {
    const sec = Math.ceil(remain / 1000);
    const counting = sec <= 60;
    const label = counting ? String(sec) : '待';
    const cls = counting ? (sec <= 5 ? ' is-counting is-final' : ' is-counting') : '';
    return `<button type="button" class="btn btn-primary btn-square schedule-plus${cls}" data-schedule="${Number(game.scheduleTime)}" data-hard-disabled="${hardDisabled ? '1' : '0'}" disabled onclick="${onclick}">${label}</button>`;
  }
  const disabled = hardDisabled ? 'disabled style="opacity:0.5"' : '';
  return `<button type="button" class="btn btn-primary btn-square" ${disabled} onclick="${onclick}">+1</button>`;
}

function ensureScheduleTicker() {
  if (window.__scheduleTicker) return;
  window.__scheduleTicker = setInterval(() => {
    const now = Date.now();
    document.querySelectorAll('.schedule-banner[data-schedule]').forEach((node) => {
      const remain = Number(node.getAttribute('data-schedule')) - now;
      const clock = node.querySelector('[data-role="clock"]');
      if (remain <= 0) {
        node.remove();
        return;
      }
      if (clock) clock.textContent = formatRemainClock(remain);
    });
    document.querySelectorAll('.schedule-note[data-schedule-note]').forEach((node) => {
      if (Number(node.getAttribute('data-schedule-note')) - now <= 0) node.remove();
    });
    document.querySelectorAll('.schedule-plus[data-schedule]').forEach((node) => {
      const remain = Number(node.getAttribute('data-schedule')) - now;
      if (remain <= 0) {
        node.disabled = node.getAttribute('data-hard-disabled') === '1';
        node.textContent = '+1';
        node.classList.remove('schedule-plus', 'is-counting', 'is-final');
        node.removeAttribute('data-schedule');
        if (node.getAttribute('data-hard-disabled') === '1') node.style.opacity = '0.5';
        const card = node.closest('.game-card');
        const badge = card && card.querySelector('.card-badges .badge');
        if (badge && badge.textContent.indexOf('預約') !== -1) {
          badge.textContent = '✓ 開放報名';
          badge.className = 'badge open';
          badge.removeAttribute('style');
        }
        return;
      }
      const sec = Math.ceil(remain / 1000);
      if (sec <= 60) {
        node.textContent = String(sec);
        node.classList.add('is-counting');
        node.classList.toggle('is-final', sec <= 5);
      } else {
        node.textContent = '待';
        node.classList.remove('is-counting', 'is-final');
      }
    });
  }, 250);
}



document.addEventListener('click', (e) => {
  if (activeMinusOneDodge) return;
  if (!e.target.closest('.btn-danger')) {
    document.querySelectorAll('.btn-danger').forEach(b => {
      if (b.dataset.dodged === 'true') {
        b.dataset.dodged = 'false';
        b.style.transition = 'transform 1s ease';
        b.style.transform = 'translate(0px, 0px)';
      }
    });
  }
});

// 渲染大廳畫面
function renderLobby(forceCards = true) {
  try {
    showAppView(lobbyView, { scroll: false });
    
    const { isAdmin: effIsAdmin, isSuperAdmin: effIsSuperAdmin } = getEffectiveRole();

    let roleSwitcherContainer = document.getElementById('super-admin-role-switcher');
    if (globalIsSuperAdmin) {
      if (!roleSwitcherContainer) {
        roleSwitcherContainer = document.createElement('div');
        roleSwitcherContainer.id = 'super-admin-role-switcher';
        lobbyView.insertBefore(roleSwitcherContainer, lobbyView.firstChild);
      }
      roleSwitcherContainer.style.display = 'block';
      roleSwitcherContainer.innerHTML = `
        <div style="margin: 10px 0 15px 0; padding: 10px 14px; background: #fff8e1; border: 1px solid #ffe082; border-radius: 10px; display: flex; align-items: center; justify-content: space-between; box-shadow: 0 2px 6px rgba(0,0,0,0.04);">
          <div style="font-size: 13px; font-weight: bold; color: #e65100; display: flex; align-items: center; gap: 6px;">
            <span>🎭 視角切換 (超管功能)</span>
          </div>
          <select onchange="handleRoleSwitch(this.value)" style="padding: 5px 10px; font-size: 12px; font-weight: bold; border-radius: 6px; border: 1px solid #ffb74d; background-color: #ffffff; color: #333; cursor: pointer;">
            <option value="superAdmin" ${currentSimulatedRole === 'superAdmin' ? 'selected' : ''}>👑 超級管理員</option>
            <option value="groupAdmin" ${currentSimulatedRole === 'groupAdmin' ? 'selected' : ''}>🛡️ 群組管理員</option>
            <option value="user" ${currentSimulatedRole === 'user' ? 'selected' : ''}>👤 一般使用者</option>
          </select>
        </div>
      `;
    } else if (roleSwitcherContainer) {
      roleSwitcherContainer.style.display = 'none';
    }
    
    document.getElementById('lobby-title-text').innerText = globalLobbyTitle || '羽球接龍大廳';
    const btnEditTitle = document.getElementById('btn-edit-title');
    if (effIsSuperAdmin && btnEditTitle) {
      btnEditTitle.classList.remove('hidden');
      btnEditTitle.onclick = handleEditLobbyTitle;
    } else if (btnEditTitle) {
      btnEditTitle.classList.add('hidden');
    }
    
    document.getElementById('lobby-desc-text').innerText = globalLobbyDesc || '本週臨打名額有限，趕快搶位，跟著小豬一起快樂揮拍吧！';
    const btnEditDesc = document.getElementById('btn-edit-desc');
    if (effIsSuperAdmin && btnEditDesc) {
      btnEditDesc.classList.remove('hidden');
      btnEditDesc.onclick = handleEditLobbyDesc;
    } else if (btnEditDesc) {
      btnEditDesc.classList.add('hidden');
    }

    if (effIsSuperAdmin && btnLobbyStats) {
      btnLobbyStats.classList.remove('hidden');
    } else if (btnLobbyStats) {
      btnLobbyStats.classList.add('hidden');
    }

    if (effIsSuperAdmin && btnSystemLogs) {
      btnSystemLogs.classList.remove('hidden');
    } else if (btnSystemLogs) {
      btnSystemLogs.classList.add('hidden');
    }

    if (effIsSuperAdmin && btnEasterEgg) {
      btnEasterEgg.classList.remove('hidden');
    } else if (btnEasterEgg) {
      btnEasterEgg.classList.add('hidden');
    }

    if (effIsSuperAdmin && btnPartyAdmin) {
      btnPartyAdmin.classList.remove('hidden');
    } else if (btnPartyAdmin) {
      btnPartyAdmin.classList.add('hidden');
    }

    updateAiAnalysisEntry(effIsSuperAdmin);

    const btnLineLogin = document.getElementById('btn-line-login');
    const userStatusBadge = document.getElementById('user-status-badge');
    const isLineLoggedIn = isLiffLoggedInSafe() || (currentUser && currentUser.userId && !isWeakVisitUid(currentUser.userId));

    if (btnLineLogin && userStatusBadge) {
      if (isLineLoggedIn) {
        btnLineLogin.classList.add('hidden');
        userStatusBadge.classList.remove('hidden');
        if (effIsSuperAdmin) {
          userStatusBadge.style.background = '#fff3e0';
          userStatusBadge.style.color = '#e65100';
          userStatusBadge.innerText = `👑 超級管理員 ${currentUser && currentUser.displayName ? `(${currentUser.displayName})` : ''}`;
        } else if (effIsAdmin) {
          userStatusBadge.style.background = '#e3f2fd';
          userStatusBadge.style.color = '#1565c0';
          userStatusBadge.innerText = `🛡️ 管理員 ${currentUser && currentUser.displayName ? `(${currentUser.displayName})` : ''}`;
        } else {
          userStatusBadge.style.background = '#e8f5e9';
          userStatusBadge.style.color = '#1b5e20';
          userStatusBadge.innerText = `👤 ${currentUser && currentUser.displayName ? currentUser.displayName : 'LINE 會員'}`;
        }
      } else {
        btnLineLogin.classList.remove('hidden');
        userStatusBadge.classList.remove('hidden');
        userStatusBadge.style.background = '#f1f5f9';
        userStatusBadge.style.color = '#64748b';
        userStatusBadge.innerText = '👤 訪客模式';
      }
    }

    const btnGbNav = document.getElementById('btn-group-buy-nav');
    
    if (typeof renderLobbyGroupBuyBanners === 'function' && typeof allGroupBuysList !== 'undefined') {
      renderLobbyGroupBuyBanners(allGroupBuysList);
    }
    
    if (btnGbNav) {
      let userHasAccessToAnyGb = false;
      if (typeof allGroupBuysList !== 'undefined' && Array.isArray(allGroupBuysList)) {
        const isUserAdmin = effIsAdmin || effIsSuperAdmin;
        const activeGroupBuys = allGroupBuysList.filter(gb => gb.active);
        if (isUserAdmin || activeGroupBuys.some(gb => !gb.hiddenFromLobby)) {
          userHasAccessToAnyGb = true;
        }
      } else {
        const isGbActive = currentGroupBuyData && currentGroupBuyData.active && !currentGroupBuyData.hiddenFromLobby;
        userHasAccessToAnyGb = isGbActive || effIsAdmin || effIsSuperAdmin;
      }

      if (userHasAccessToAnyGb) {
        btnGbNav.classList.remove('hidden');
      } else {
        btnGbNav.classList.add('hidden');
      }
    }
    
    // 群組管理員可以開團與編輯名單；團購管理與 AI 權限只給超級管理員
    const createContainer = document.getElementById('admin-create-game-container');
    if (createContainer) {
      createContainer.classList.toggle('hidden', !(effIsAdmin || effIsSuperAdmin));
      ['btn-admin-group-buy', 'ai-access-admin'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('hidden', !effIsSuperAdmin);
      });
    }
    const btnGroupAdminSettings = document.getElementById('btn-group-admin-settings');
    if (btnGroupAdminSettings) btnGroupAdminSettings.classList.toggle('hidden', !effIsSuperAdmin);
    
    // 🚀 如果不需強制重算卡片，且卡片已經在畫面上，直接保留現有 DOM，絕不閃爍二次載入！
    if (!forceCards && gamesContainer && gamesContainer.children.length > 0) {
      restoreMinusOneDodgeAfterRender();
      return;
    }

    gamesContainer.innerHTML = '';
    
    if (gamesList.length === 0) {
      noGamesMsg.classList.remove('hidden');
      restoreMinusOneDodgeAfterRender();
      return;
    }
    
    noGamesMsg.classList.add('hidden');
    
    const activeGames = [];
    const endedGames = [];
    
    gamesList.forEach(game => {
      if (isGameExpired(game)) endedGames.push(game);
      else activeGames.push(game);
    });

    const getGameTime = (g) => {
      if (g.isManualEnded && g.manualEndTime) return g.manualEndTime;
      const parts = parseGameDateParts(g);
      if (!parts) return g.startTime || 0;

      let hour = 23, minute = 59;
      if (g.time) {
         const tm = g.time.match(/([01]?[0-9]|2[0-3]):([0-5][0-9])/g);
         if (tm && tm.length > 0) {
            const tp = tm[tm.length - 1].split(':');
            hour = parseInt(tp[0], 10);
            minute = parseInt(tp[1], 10);
         }
      }
      return new Date(parts.year, parts.month - 1, parts.day, hour, minute).getTime();
    };

    activeGames.sort((a, b) => getGameTime(a) - getGameTime(b));

    
    const renderCard = (game) => {
      let count = 0;
      let limit = 0;
      let totalLimit = 0;
      let isMultiSection = game.sections && game.sections.length > 1;

      if (isMultiSection) {
          game.sections.forEach(s => {
              count += (s.list || []).length;
              limit += (s.limit || 0);
              totalLimit += (s.limit || 0) + (s.backupLimit || 0);
          });
      } else {
          const section = (game.sections && game.sections[0]) || { list: [], limit: 20 };
          count = section.list.length;
          limit = section.limit;
          totalLimit = limit + (section.backupLimit || 0);
      }
      
      let displayFee = formatFee(game.fee) || '未設定';
      if (isMultiSection) {
          const uniqueFees = Array.from(new Set(game.sections.map(s => s.fee ? s.fee.toString().trim() : '').filter(Boolean)));
          if (uniqueFees.length > 1) {
              const numericFees = uniqueFees.map(f => parseInt(f.replace(/[^\d]/g, ''), 10)).filter(n => !isNaN(n));
              if (numericFees.length === uniqueFees.length && numericFees.length > 0) {
                  const min = Math.min(...numericFees);
                  const max = Math.max(...numericFees);
                  displayFee = `${min}~${max}元`;
              } else {
                  displayFee = uniqueFees.map(f => formatFee(f)).join(' / ');
              }
          } else if (uniqueFees.length === 1) {
              displayFee = formatFee(uniqueFees[0]);
          }
      }
      
      const isExpired = isGameExpired(game);
      const isFull = count >= totalLimit;
      const isWaitlist = count >= limit && count < totalLimit;
      
      const isMeRegistered = game.myRegisteredNames && game.myRegisteredNames.length > 0;
      
      let badgeStyle = '';
      let badgeText = '';
      
      if (isExpired) {
         badgeStyle = 'background-color: #666; color: #FFF;';
         badgeText = '已結束';
      } else if (scheduleRemainMs(game) > 0) {
         badgeStyle = 'background-color: #E8F4FF; color: #0F4C81;';
         badgeText = '預約開團';
      } else if (isFull) {
         badgeStyle = 'background-color: #E0E0E0; color: #888888;';
         badgeText = '已額滿';
      } else if (isWaitlist) {
         badgeStyle = 'background-color: #FFF3E0; color: #E65100;';
         badgeText = '⚠ 候補中';
      } else {
         badgeText = '✓ 開放報名';
      }
      
      let customTagsHtml = '';
      if (game.tag) {
         const tagArr = game.tag.split(/[,、，]/).map(t => t.trim()).filter(Boolean);
         customTagsHtml = tagArr.map(t => `<div class="badge default">${escapeHTML(t)}</div>`).join('');
      }
      const shuttleUsageText = (effIsAdmin || effIsSuperAdmin) ? formatShuttleUsage(game) : '';
      const shuttleBadgeHtml = shuttleUsageText
        ? `<div class="badge default" style="background-color: #eef2ff; color: #3730a3;">🏸 ${escapeHTML(shuttleUsageText)}</div>`
        : '';
      
      const card = document.createElement('div');
      const progressPercent = limit > 0 ? Math.min(100, (count / limit) * 100) : 0;
      const progressColor = count > limit ? 'var(--danger-color)' : 'var(--primary-color)';
      
      card.className = 'game-card';
      if (isExpired) {
         card.style.opacity = '0.6';
         card.style.filter = 'grayscale(1)';
      }

      
      card.innerHTML = `
        ${scheduleBannerHtml(game)}
        <div class="card-badges" onclick="showDetail('${game.gameId}')" style="cursor: pointer; flex-wrap: wrap;">
          <div class="badge ${isFull || isExpired ? 'full' : 'open'}" style="${badgeStyle}">
            ${badgeText}
          </div>
          ${shuttleBadgeHtml}
          ${customTagsHtml}
          ${isMeRegistered ? '<div class="badge open" style="background-color: var(--primary-color); color: white;">已報名</div>' : ''}
        </div>
        
        <div class="card-title" onclick="showDetail('${game.gameId}')" style="cursor: pointer;">
          ${escapeHTML(game.title || '羽球接龍')}
        </div>
        
        <div class="info-grid" onclick="showDetail('${game.gameId}')" style="cursor: pointer;">
          <div class="info-item">
            <span class="info-icon">📅</span>
            <span>${escapeHTML(game.date || '未設定')}</span>
          </div>
          <div class="info-item">
            <span class="info-icon">⏰</span>
            <span>${escapeHTML(game.time || '未設定')}</span>
          </div>
          <div class="info-item">
            <span class="info-icon">📍</span>
            <span>${escapeHTML(game.location || '未設定')}</span>
          </div>
          <div class="info-item">
            <span class="info-icon">💰</span>
            <span>${escapeHTML(displayFee)}</span>
          </div>
        </div>
        
        ${game.note ? `<div class="game-note" onclick="showDetail('${game.gameId}')" style="cursor: pointer;">${escapeHTML(game.note)}</div>` : ''}
        
        ${(() => {
          if (!isMultiSection) {
            const section = (game.sections && game.sections[0]) || { list: [], limit: 20 };
            const limit = section.limit || 0;
            const count = (section.list || []).length;
            const progressPercent = limit > 0 ? Math.min(100, (count / limit) * 100) : 0;
            const progressColor = count > limit ? 'var(--danger-color)' : 'var(--primary-color)';
            return `
              <div class="progress-container" onclick="showDetail('${game.gameId}')" style="cursor: pointer;">
                <div class="progress-header">
                  <span>名額進度</span>
                  <span class="progress-value" style="color: ${count > limit ? 'var(--danger-color)' : 'var(--text-main)'}">${count} / ${limit} 人</span>
                </div>
                <div class="progress-bar-bg">
                  <div class="progress-bar-fill" style="width: ${progressPercent}%; background-color: ${progressColor};"></div>
                </div>
              </div>
            `;
          } else {
            return game.sections.map(sec => {
              const secLimit = sec.limit || 0;
              const secCount = (sec.list || []).length;
              const secProgressPercent = secLimit > 0 ? Math.min(100, (secCount / secLimit) * 100) : 0;
              const secProgressColor = secCount > secLimit ? 'var(--danger-color)' : '#007BFF'; // Using blue color for multi-sections as seen in the screenshot for active section, but let's stick to theme primary unless active. Actually, the screenshot showed a blue selected state maybe? I'll use primary color.
              return `
                <div class="progress-container" onclick="showDetail('${game.gameId}')" style="cursor: pointer; margin-bottom: 8px;">
                  <div class="progress-header">
                    <span>${escapeHTML(sec.title || '時段')}</span>
                    <span class="progress-value" style="color: ${secCount > secLimit ? 'var(--danger-color)' : 'var(--text-main)'}">${secCount} / ${secLimit} 人</span>
                  </div>
                  <div class="progress-bar-bg">
                    <div class="progress-bar-fill" style="width: ${secProgressPercent}%; background-color: ${secCount > secLimit ? 'var(--danger-color)' : 'var(--primary-color)'};"></div>
                  </div>
                </div>
              `;
            }).join('');
          }
        })()}
      `;
        
      let actionRowHtml = '';
        if (isMultiSection) {
            actionRowHtml = `
              <div class="action-row" style="margin-top: 10px;">
                  <button class="btn btn-primary" style="width: 100%; border-radius: 8px; padding: 12px; font-size: 16px; background-color: #03c75a; border: none; box-shadow: 0 2px 4px rgba(3,199,90,0.3);" onclick="showDetail('${game.gameId}')">
                     ${scheduleRemainMs(game) > 0 ? '⏳ 預約開團，點擊查看倒數' : '👉 此場次包含多時段，點擊進入報名'}
                  </button>
              </div>
            `;
        } else {
            actionRowHtml = `
              <div class="action-row" style="flex-wrap: wrap;">
                ${plusButtonHtml(game, `handleActionWithInput(event, '${game.gameId}', 'register')`, (isFull || isExpired) && !effIsSuperAdmin)}
                <button type="button" class="btn btn-danger btn-square" ${isExpired ? 'disabled style="opacity:0.5"' : ''} onclick="handleActionWithInput(event, '${game.gameId}', 'cancel')">-1</button>
                <input type="text" id="name-input-${game.gameId}" class="name-input" placeholder="請輸入暱稱" ${credentialSaveBlockAttrs('player_nickname_' + game.gameId)} ${isExpired ? 'disabled' : ''} style="flex: 2; min-width: 100px; font-weight: bold; color: #333;" />
                <input type="text" id="level-input-${game.gameId}" class="name-input" placeholder="備註" ${credentialSaveBlockAttrs('player_note_' + game.gameId)} ${isExpired ? 'disabled' : ''} style="flex: 1; min-width: 60px; margin-left: 8px; font-weight: bold;" />
              </div>
              <div id="error-msg-${game.gameId}" class="error-msg"></div>
            `;
        }
        
        card.innerHTML += actionRowHtml + scheduleNoteHtml(game);
      return card;
    };
    
    activeGames.forEach(game => {
      try {
        gamesContainer.appendChild(renderCard(game));
      } catch (e) {
        console.error('renderCard failed', game && game.gameId, e);
      }
    });
    
    if (globalIsAdmin && endedGames.length > 0) {
      const detailsEl = document.createElement('details');
      detailsEl.style.marginTop = '20px';
      detailsEl.style.padding = '10px';
      detailsEl.style.backgroundColor = '#f9f9f9';
      detailsEl.style.borderRadius = '8px';
      detailsEl.style.border = '1px solid #ddd';
      
      const summaryEl = document.createElement('summary');
      summaryEl.style.fontWeight = 'bold';
      summaryEl.style.cursor = 'pointer';
      summaryEl.style.color = '#666';
      summaryEl.innerText = `已結束的團 (${endedGames.length})`;
      
      const contentEl = document.createElement('div');
      contentEl.style.marginTop = '15px';
      
      endedGames.sort((a, b) => getGameTime(b) - getGameTime(a));
      
      endedGames.forEach(game => {
        try {
          contentEl.appendChild(renderCard(game));
        } catch (e) {
          console.error('renderCard failed', game && game.gameId, e);
        }
      });
      
      detailsEl.appendChild(summaryEl);
      detailsEl.appendChild(contentEl);
      gamesContainer.appendChild(detailsEl);
    }
  
  // 更新狀態文字 (原本是轉圈圈，現在因為 appDiv.className='' 所以圈圈消失，我們更新文字)
  const headerP = document.querySelector('.lobby-header p');
  if (headerP) headerP.innerText = '點選標題進入後，可查看、取消名單';
  const statusEl = document.getElementById('status-msg');
  if (statusEl) statusEl.style.display = 'none';

  // 替超級管理員的代報輸入框加上自動完成下拉選單功能
  if (effIsSuperAdmin) {
    document.querySelectorAll('.autocomplete-dropdown[data-lobby-ac]').forEach(el => el.remove());
    document.querySelectorAll('.name-input[id^="name-input-"]').forEach(input => {
      if (!input.id.includes('level-input') && !input.dataset.autocompleteSetup) {
        setupAutocomplete(input);
        input.dataset.autocompleteSetup = 'true';
      }
    });
  }
  if (typeof bindAllNameInputEnterHandlers === 'function') bindAllNameInputEnterHandlers();
  ensureScheduleTicker();
  } catch (err) {
    console.error('renderLobby failed', err);
    try { reportSystemLog('大廳', '渲染大廳失敗', { message: err && err.message ? err.message : String(err) }); } catch (e) {}
    if (lobbyView) {
      lobbyView.classList.remove('hidden');
      lobbyView.style.opacity = '1';
    }
    if (noGamesMsg && gamesContainer && gamesContainer.children.length === 0) {
      noGamesMsg.classList.remove('hidden');
    }
  } finally {
    restoreMinusOneDodgeAfterRender();
  }
}

async function handleEditLobbyTitle() {
  const newTitle = prompt('請輸入新的大廳標題：', globalLobbyTitle || '');
  if (newTitle === null) return;
  try {
    appDiv.className = 'loading';
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        uid: currentUser.userId,
        action: 'updateLobbyTitle',
        text: newTitle
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.lobbyTitle) {
        globalLobbyTitle = data.lobbyTitle;
        renderLobby();
      }
    } else {
      alert('修改失敗');
    }
  } catch(e) {
    alert('網路錯誤');
  } finally {
    appDiv.className = '';
  }
}

async function handleEditLobbyDesc() {
  const newDesc = prompt('請輸入新的大廳描述：', globalLobbyDesc || '');
  if (newDesc === null) return;
  try {
    appDiv.className = 'loading';
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        uid: currentUser.userId,
        action: 'updateLobbyDesc',
        text: newDesc
      })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.lobbyDesc !== undefined) {
        globalLobbyDesc = data.lobbyDesc;
        renderLobby();
      }
    } else {
      alert('修改失敗');
    }
  } catch (err) {
    alert('網路錯誤');
  } finally {
    appDiv.className = '';
  }
}

// 處理一般報名或取消
async function handleAction(gameId, action) {
  try {
    appDiv.className = 'loading';
    statusMsg.innerText = '處理中...';
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: gameId,
        uid: currentUser.userId,
        name: currentUser.displayName,
        operatorName: currentUser.displayName,
        action: action
      })
    });
    
    const result = await res.json();
    if (!res.ok) {
      alert(result.error || '發生錯誤');
      await loadGamesLobby();
      return;
    }
    
    // 成功後更新資料庫陣列並重新渲染
    const idx = gamesList.findIndex(g => g.gameId === gameId);
    if (idx !== -1) gamesList[idx] = result.game;
    
    await triggerLiffNotification(result.triggerBumpMsg);
    
    if (currentGameDetailId) {
      renderDetail(gameId, true);
    } else {
      renderLobby();
    }
  } catch (err) {
    console.error(err);
    alert('網路錯誤，請稍後再試');
    await loadGamesLobby();
  }
}

// 處理代報名
async function handleProxyRegister(gameId) {
  const input = document.getElementById(`proxy-name-${gameId}`);
  if (!input) return;
  const name = input.value.trim();
  if (!name) {
    alert('請輸入代報名名稱');
    return;
  }
  
  try {
    appDiv.className = 'loading';
    statusMsg.innerText = '代報名處理中...';
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: gameId,
        uid: currentUser.userId,
        name: name,
        operatorName: currentUser.displayName,
        action: 'register'
      })
    });
    
    const result = await res.json();
    if (!res.ok) {
      alert(result.error || '發生錯誤');
      await loadGamesLobby();
      return;
    }
    
    input.value = '';
    const idx = gamesList.findIndex(g => g.gameId === gameId);
    if (idx !== -1) gamesList[idx] = result.game;
    
    await triggerLiffNotification(result.triggerBumpMsg);
    
    renderLobby();
    
  } catch (err) {
    console.error(err);
    alert('網路錯誤，請稍後再試');
    await loadGamesLobby();
  }
}
// 切換至明細畫面
window.showDetail = function(gameId) {
  currentGameDetailId = gameId;
  renderDetail(gameId);
};

// 渲染明細畫面
function renderDetail(gameId, preserveScroll = false) {
  const game = gamesList.find(g => g.gameId === gameId);
  if (!game) return;
  try {
  
  appDiv.className = '';
  const statusMsgEl = document.getElementById('status-msg');
  if (statusMsgEl) statusMsgEl.style.display = 'none';
  lobbyView.classList.add('hidden');
  detailView.classList.remove('hidden');
  
  if (!preserveScroll) {
    window.scrollTo(0, 0);
  }
  
  const { isAdmin: effIsAdmin, isSuperAdmin: effIsSuperAdmin } = getEffectiveRole();

  const normalize = s => (s||'').replace(/\s+/g, '');
  const autoStr = normalize([game.date, game.time, game.location].filter(Boolean).join(''));
  const isAutoTitle = normalize(game.title) === autoStr || game.title === '羽球接龍';
  const showTitle = game.title && !isAutoTitle;
  detailTitle.innerText = showTitle ? game.title : '場次明細';
  if (!showTitle) detailTitle.style.display = 'none';
  else detailTitle.style.display = 'block';
  
  const btnCloseGame = document.getElementById('btn-close-game');
  const btnDeleteGame = document.getElementById('btn-delete-game');
  const btnEditGame = document.getElementById('btn-edit-game');
  const btnDuplicateGame = document.getElementById('btn-duplicate-game');
  const btnCopyList = document.getElementById('btn-copy-list');
  if (btnCopyList) {
    btnCopyList.classList.remove('hidden');
    btnCopyList.onclick = () => {
      const list = game.sections[0]?.list || [];
      const text = list.map(n => n === '__ANON__' ? '匿名球友' : n).join('\n');
      navigator.clipboard.writeText(text).then(() => {
        alert('名單已成功複製！\n\n' + text);
      }).catch(() => {
        prompt('請複製以下名單：', text);
      });
    };
  }

  if (btnDuplicateGame) {
    if (effIsSuperAdmin) {
      btnDuplicateGame.classList.remove('hidden');
      btnDuplicateGame.onclick = () => showCreateGameForm(game);
    } else {
      btnDuplicateGame.classList.add('hidden');
      btnDuplicateGame.onclick = null;
    }
  }

  if (effIsAdmin) {
    if (btnCloseGame) {
      btnCloseGame.classList.remove('hidden');
      if (game.isManualEnded) {
        btnCloseGame.innerText = '已結束';
        btnCloseGame.disabled = true;
        btnCloseGame.style.opacity = '0.5';
        btnCloseGame.style.cursor = 'not-allowed';
      } else {
        btnCloseGame.innerText = '結束';
        btnCloseGame.disabled = false;
        btnCloseGame.style.opacity = '1';
        btnCloseGame.style.cursor = 'pointer';
      }
    }
    if (btnDeleteGame) btnDeleteGame.classList.remove('hidden');
    if (btnEditGame) {
      btnEditGame.classList.remove('hidden');
      btnEditGame.onclick = () => showEditGameForm(gameId);
    }
  } else {
    if (btnCloseGame) btnCloseGame.classList.add('hidden');
    if (btnDeleteGame) btnDeleteGame.classList.add('hidden');
    if (btnEditGame) btnEditGame.classList.add('hidden');
  }
  
  if (!Array.isArray(game.sections) || game.sections.length === 0) {
    game.sections = [{ title: '正取', list: [], limit: 20, backupLimit: 0 }];
  }
  game.sections.forEach(sec => {
    if (!Array.isArray(sec.list)) sec.list = [];
    if (typeof sec.limit !== 'number' || sec.limit < 0) sec.limit = 20;
  });
  const section = game.sections[0] || { list: [], limit: 20 };
  const isRegistered = game.myRegisteredNames && game.myRegisteredNames.length > 0;
  
  let isMultiSection = game.sections && game.sections.length > 1;
  let totalListLen = 0;
  let totalLimit = 0;
  if (game.sections) {
      game.sections.forEach(s => {
          totalListLen += (s.list || []).length;
          totalLimit += (s.limit || 0);
      });
  }
  
  detailCount.innerText = `${isRegistered ? '(已報名) ' : ''}${isMultiSection ? totalListLen : section.list.length} / ${isMultiSection ? totalLimit : section.limit}`;
  const isExpired = isGameExpired(game);
  
  // NOTE: When multi-section, the +1 button should not be disabled strictly based on total isFull, 
  // because users could still +1 to a section that isn't full, or we just let them try and server rejects it.
  // We'll leave it enabled unless expired, and server will validate.
  const isFullSingle = !isMultiSection && section.list.length >= (section.limit + (section.backupLimit || 0));

  let actionRowHtml = '';
  if (isMultiSection) {
      actionRowHtml += '<div class="section-options" style="margin-top: 15px; margin-bottom: 10px;">';
      game.sections.forEach((sec, idx) => {
          const secIsFull = sec.list.length >= sec.limit;
          const progress = Math.min(100, Math.round((sec.list.length / sec.limit) * 100));
          
          actionRowHtml += `
            <label class="section-option ${secIsFull ? 'full' : ''}" style="display: block; border: 2px solid ${secIsFull ? '#ffebee' : '#e8f5e9'}; border-radius: 8px; padding: 10px; margin-bottom: 8px; cursor: pointer; position: relative; background: ${secIsFull ? '#fffafa' : '#fcfdfc'};">
                <input type="radio" name="sectionIdx-${game.gameId}-detail" value="${idx}" ${idx === 0 ? 'checked' : ''} style="position: absolute; right: 15px; top: 20px; transform: scale(1.5);">
                <div style="padding-right: 30px;">
                    <div style="display:flex; justify-content:space-between; font-weight:bold; font-size:16px; margin-bottom: 8px;">
                        <span style="color: #333;">${escapeHTML(sec.title)}</span>
                        ${sec.fee ? `<span style="color: var(--primary-color); font-size: 14px;">💰 ${escapeHTML(formatFee(sec.fee))}</span>` : ''}
                    </div>
                    <div style="background-color: #eee; height: 8px; border-radius: 4px; overflow: hidden; margin-bottom: 5px;">
                        <div style="background-color: ${secIsFull ? '#F44336' : '#4CAF50'}; height: 100%; width: ${progress}%;"></div>
                    </div>
                    <div style="text-align: right; font-size: 13px; color: ${secIsFull ? '#F44336' : '#666'};">
                        ${sec.list.length} / ${sec.limit} 人 ${secIsFull ? '(已滿額)' : ''}
                    </div>
                </div>
            </label>
          `;
      });
      actionRowHtml += '</div>';
  }

  actionRowHtml += `
    <div class="action-row" style="flex-wrap: wrap; margin-top: ${isMultiSection ? '5px' : '15px'}; margin-bottom: 10px;">
      ${plusButtonHtml(game, `handleActionWithInput(event, '${game.gameId}', 'register', '-detail')`, (isFullSingle || isExpired) && !effIsSuperAdmin)}
      <button type="button" class="btn btn-danger btn-square" ${isExpired ? 'disabled style="opacity:0.5"' : ''} onclick="handleActionWithInput(event, '${game.gameId}', 'cancel', '-detail')">-1</button>
      <input type="text" id="name-input-${game.gameId}-detail" class="name-input" placeholder="請輸入暱稱" ${credentialSaveBlockAttrs('player_nickname_' + game.gameId + '_detail')} ${isExpired ? 'disabled' : ''} style="flex: 2; min-width: 100px; font-weight: bold; color: #333;" />
      <input type="text" id="level-input-${game.gameId}-detail" class="name-input" placeholder="備註" ${credentialSaveBlockAttrs('player_note_' + game.gameId + '_detail')} ${isExpired ? 'disabled' : ''} style="flex: 1; min-width: 60px; margin-left: 8px; font-weight: bold;" />
    </div>
    <div id="error-msg-${game.gameId}-detail" class="error-msg"></div>
  `;
  
  detailList.innerHTML = scheduleBannerHtml(game) + actionRowHtml + scheduleNoteHtml(game);
  ensureScheduleTicker();
  
  if (effIsSuperAdmin) {
    let pushListBtn = document.getElementById('admin-push-list-btn');
    if (!pushListBtn) {
      pushListBtn = document.createElement('button');
      pushListBtn.id = 'admin-push-list-btn';
      pushListBtn.className = 'btn btn-primary';
      pushListBtn.style.marginTop = '10px';
      pushListBtn.style.marginBottom = '15px';
      pushListBtn.style.width = '100%';
      pushListBtn.style.backgroundColor = '#FF9800';
      pushListBtn.innerText = '📢 推播目前詳細名單';
      detailView.insertBefore(pushListBtn, detailList);
    }
    pushListBtn.onclick = () => handlePushList(gameId);
    pushListBtn.style.display = 'block';
  } else {
    const pushListBtn = document.getElementById('admin-push-list-btn');
    if (pushListBtn) pushListBtn.style.display = 'none';
  }
  
  const detailShuttleText = (effIsAdmin || effIsSuperAdmin) ? formatShuttleUsage(game) : '';
  const hasTags = game.date || game.time || game.location || game.fee || detailShuttleText;
  if (hasTags) {
     let tagsHtml = '<div class="info-tags" style="margin-top: 0;">';
     tagsHtml += '<div class="info-row">';
     if (game.date) tagsHtml += `<span class="info-tag">📅 ${escapeHTML(game.date)}</span>`;
     if (game.time) tagsHtml += `<span class="info-tag">⏰ ${escapeHTML(game.time)}</span>`;
     tagsHtml += '</div>';
     tagsHtml += '<div class="info-row" style="margin-top: 4px;">';
     if (game.location) tagsHtml += `<span class="info-tag">📍 ${escapeHTML(game.location)}</span>`;
     if (game.fee) tagsHtml += `<span class="info-tag">💰 ${escapeHTML(formatFee(game.fee))}</span>`;
     tagsHtml += '</div>';
     if (detailShuttleText) {
       tagsHtml += `<div class="info-row" style="margin-top: 4px;"><span class="info-tag" style="background-color:#eef2ff;color:#3730a3;">🏸 耗球：${escapeHTML(detailShuttleText)}</span></div>`;
     }
     tagsHtml += '</div>';
     detailList.innerHTML += tagsHtml;
  }
  if (game.tag) {
     const tagArr = game.tag.split(/[,、，]/).map(t => t.trim()).filter(Boolean);
     if (tagArr.length > 0) {
        let tagBadgesHtml = '<div class="card-badges" style="margin-top: 8px; margin-bottom: 8px; display: flex; flex-wrap: wrap; gap: 6px;">';
        tagBadgesHtml += tagArr.map(t => `<div class="badge default" style="background-color: #f1f5f9; color: #475569; font-size: 12px; font-weight: 600; padding: 4px 8px; border-radius: 6px; border: 1px solid #e2e8f0;">🏷️ ${escapeHTML(t)}</div>`).join('');
        tagBadgesHtml += '</div>';
        detailList.innerHTML += tagBadgesHtml;
     }
  }
  if (game.note) {
     detailList.innerHTML += `<div class="game-note">${escapeHTML(game.note)}</div>`;
  }
  

  
  let historyHtml = '<div class="history-section" style="margin-top: 15px; margin-bottom: 15px; padding: 10px; background-color: #fafafa; border-radius: 8px; border-left: 4px solid #90caf9;">';
  historyHtml += '<h4 style="margin: 0 0 8px 0; color: #333; font-size: 14px;">歷史紀錄</h4>';
  historyHtml += '<div style="font-size: 13px; color: #555;">';
  if (game.history && game.history.length > 0) {
    const top2 = game.history.slice(0, 2);
    const rest = game.history.slice(2);
    
    top2.forEach(h => {
       let displayText = '';
       if (h.action === '錯誤') {
         historyHtml += `<div style="margin-bottom: 4px; color: #F44336; font-size: 12px;">${escapeHTML(h.time)} <strong>[系統錯誤]</strong> ${escapeHTML(h.errorMsg || '')}</div>`;
         return;
       }
       if (h.operator && h.operator !== h.name) {
         displayText = `${escapeHTML(h.operator)} 幫 ${escapeHTML(h.name)}`;
       } else if (h.operator) {
         displayText = escapeHTML(h.operator);
       } else {
         displayText = escapeHTML(h.name);
       }
       historyHtml += `<div style="margin-bottom: 4px;">${escapeHTML(h.time)} <strong>${displayText}</strong> <span style="color: ${h.action === '+1' ? '#4CAF50' : '#F44336'}; font-weight: bold;">${escapeHTML(h.action)}</span></div>`;
    });
    
    if (rest.length > 0) {
       historyHtml += `<details style="margin-top: 8px;">
           <summary style="cursor: pointer; color: #1976d2; font-weight: bold; outline: none;">顯示更多 (${rest.length})</summary>
           <div style="max-height: 120px; overflow-y: auto; margin-top: 6px; padding-left: 8px; border-left: 2px solid #ddd;">`;
       rest.forEach(h => {
           let displayText = '';
           if (h.action === '錯誤') {
             historyHtml += `<div style="margin-bottom: 4px; color: #F44336; font-size: 12px;">${escapeHTML(h.time)} <strong>[系統錯誤]</strong> ${escapeHTML(h.errorMsg || '')}</div>`;
             return;
           }
           if (h.operator && h.operator !== h.name) {
             displayText = `${escapeHTML(h.operator)} 幫 ${escapeHTML(h.name)}`;
           } else if (h.operator) {
             displayText = escapeHTML(h.operator);
           } else {
             displayText = escapeHTML(h.name);
           }
           historyHtml += `<div style="margin-bottom: 4px;">${escapeHTML(h.time)} <strong>${displayText}</strong> <span style="color: ${h.action === '+1' ? '#4CAF50' : '#F44336'}; font-weight: bold;">${escapeHTML(h.action)}</span></div>`;
       });
       historyHtml += `</div></details>`;
    }
  } else {
    historyHtml += '<div style="color: #999; font-style: italic;">目前尚無歷史紀錄</div>';
  }
  historyHtml += '</div></div>';
  detailList.innerHTML += historyHtml;
  restoreMinusOneDodgeAfterRender();
  
  // 顯示所有區段 (含候補)
  game.sections.forEach((sec, sIdx) => {
    const secDiv = document.createElement('div');
    secDiv.className = 'list-section';
    secDiv.innerHTML = `<h3>${escapeHTML(sec.title)} (限額 ${sec.limit})</h3>`;
    
    for (let i = 0; i < sec.limit; i++) {
      if (i < sec.list.length) {
        const name = sec.list[i];
        const displayName = (name === '__ANON__') ? '***' : name;
        const isMe = (game.myRegisteredNames && game.myRegisteredNames.includes(name)) || (currentUser && (currentUser.displayName === name || currentUser.displayName === displayName));
        const rawLvl = (game.levelMap && game.levelMap[name]) ? game.levelMap[name] : '';
        const isUidLvl = /^U[a-zA-Z0-9]{32}$/.test(rawLvl);
        const levelStr = (rawLvl && !isUidLvl) ? `<span style="font-size: 12px; color: #888; margin-left: 8px;">(${escapeHTML(rawLvl)})</span>` : '';
        
        const canCancel = name !== '__ANON__';
        
        const isPaid = game.paidMap && game.paidMap[name];
        let paidHtml = '';
        if (canCancel) {
          if (effIsAdmin) {
            paidHtml = `<button type="button" class="paid-btn ${isPaid ? 'paid' : ''}" onclick="handleTogglePaid(${onclickStrArg(game.gameId)}, ${onclickStrArg(name)})">${isPaid ? '💰 已繳費' : '⬜ 未繳費'}</button>`;
          } else if (isPaid) {
            paidHtml = `<span class="paid-badge">💰 已繳費</span>`;
          }
        }

        const noteVal = (game.noteMap && game.noteMap[name]) ? game.noteMap[name] : '';
        const canEditNote = true;
        let noteHtml = '';
        if (canCancel) {
          if (canEditNote) {
            noteHtml = `<button type="button" class="note-btn ${noteVal ? 'has-note' : ''}" onclick="handleEditNote(${onclickStrArg(game.gameId)}, ${onclickStrArg(name)})">${noteVal ? escapeHTML(noteVal) : '📝 備註'}</button>`;
          } else if (noteVal) {
            noteHtml = `<span class="note-badge">${escapeHTML(noteVal)}</span>`;
          }
        }
        
        let moveHtml = '';
        if (effIsAdmin) {
          const canMoveUp = i > 0;
          const canMoveDown = i < sec.list.length - 1;
          moveHtml = `
            <div style="display:flex; flex-direction:column; margin-right: 5px; min-width: 20px;">
              <button class="btn-icon" style="padding:0; font-size: 12px; margin:0; line-height: 1; opacity: ${canMoveUp ? 1 : 0.2}" ${canMoveUp ? `onclick="handleReorder('${game.gameId}', ${i}, ${i-1}, ${sIdx})"` : 'disabled'}>🔼</button>
              <button class="btn-icon" style="padding:0; font-size: 12px; margin:0; line-height: 1; opacity: ${canMoveDown ? 1 : 0.2}" ${canMoveDown ? `onclick="handleReorder('${game.gameId}', ${i}, ${i+1}, ${sIdx})"` : 'disabled'}>🔽</button>
            </div>
          `;
        }
        
        secDiv.innerHTML += `
          <div class="list-item">
            ${moveHtml}
            <div class="list-num">${i + 1}.</div>
            <div class="list-name ${isMe ? 'me' : ''}">${escapeHTML(displayName)}${levelStr}</div>
            ${paidHtml}
            ${noteHtml}
            ${(canCancel && !isGameExpired(game)) ? `<button type="button" class="btn-icon" style="color:var(--danger-color); padding: 4px; margin: 0; font-size: 16px;" onclick="handleCancelByName(${onclickStrArg(game.gameId)}, ${onclickStrArg(name)})">❌</button>` : ''}
          </div>
        `;
      }
    }
    
    // 候補名單
    if (sec.list.length > sec.limit) {
      secDiv.innerHTML += `<h3 style="margin-top:20px; color:#ff9800">候補名單</h3>`;
      for (let i = sec.limit; i < sec.list.length; i++) {
        const name = sec.list[i];
        const displayName = (name === '__ANON__') ? '***' : name;
        const isMe = (game.myRegisteredNames && game.myRegisteredNames.includes(name)) || (currentUser && (currentUser.displayName === name || currentUser.displayName === displayName));
        const rawLvl = (game.levelMap && game.levelMap[name]) ? game.levelMap[name] : '';
        const isUidLvl = /^U[a-zA-Z0-9]{32}$/.test(rawLvl);
        const levelStr = (rawLvl && !isUidLvl) ? `<span style="font-size: 12px; color: #888; margin-left: 8px;">(${escapeHTML(rawLvl)})</span>` : '';
        
        const canCancel = name !== '__ANON__';
        
        const isPaid = game.paidMap && game.paidMap[name];
        let paidHtml = '';
        if (canCancel) {
          if (effIsAdmin) {
            paidHtml = `<button type="button" class="paid-btn ${isPaid ? 'paid' : ''}" onclick="handleTogglePaid(${onclickStrArg(game.gameId)}, ${onclickStrArg(name)})">${isPaid ? '💰 已繳費' : '⬜ 未繳費'}</button>`;
          } else if (isPaid) {
            paidHtml = `<span class="paid-badge">💰 已繳費</span>`;
          }
        }
        
        const noteVal = (game.noteMap && game.noteMap[name]) ? game.noteMap[name] : '';
        const canEditNote = true;
        let noteHtml = '';
        if (canCancel) {
          if (canEditNote) {
            noteHtml = `<button type="button" class="note-btn ${noteVal ? 'has-note' : ''}" onclick="handleEditNote(${onclickStrArg(game.gameId)}, ${onclickStrArg(name)})">${noteVal ? escapeHTML(noteVal) : '📝 備註'}</button>`;
          } else if (noteVal) {
            noteHtml = `<span class="note-badge">${escapeHTML(noteVal)}</span>`;
          }
        }

        let moveHtml = '';
        if (effIsAdmin) {
          const canMoveUp = i > 0;
          const canMoveDown = i < sec.list.length - 1;
          moveHtml = `
            <div style="display:flex; flex-direction:column; margin-right: 5px; min-width: 20px;">
              <button class="btn-icon" style="padding:0; font-size: 12px; margin:0; line-height: 1; opacity: ${canMoveUp ? 1 : 0.2}" ${canMoveUp ? `onclick="handleReorder('${game.gameId}', ${i}, ${i-1}, ${sIdx})"` : 'disabled'}>🔼</button>
              <button class="btn-icon" style="padding:0; font-size: 12px; margin:0; line-height: 1; opacity: ${canMoveDown ? 1 : 0.2}" ${canMoveDown ? `onclick="handleReorder('${game.gameId}', ${i}, ${i+1}, ${sIdx})"` : 'disabled'}>🔽</button>
            </div>
          `;
        }
        
        secDiv.innerHTML += `
          <div class="list-item" style="opacity: 0.8; background-color: #f9f9f9;">
            ${moveHtml}
            <div class="list-num" style="color: #666; font-size: 12px;">候 ${i - sec.limit + 1}.</div>
            <div class="list-name ${isMe ? 'me' : ''}" style="color: #666;">${escapeHTML(displayName)}${levelStr}</div>
            ${paidHtml}
            ${noteHtml}
            ${(canCancel && !isGameExpired(game)) ? `<button type="button" class="btn-icon" style="color:var(--danger-color); padding: 4px; margin: 0; font-size: 16px;" onclick="handleCancelByName(${onclickStrArg(game.gameId)}, ${onclickStrArg(name)})">❌</button>` : ''}
          </div>
        `;
      }
    }
    
    detailList.appendChild(secDiv);
  });

  // 替超級管理員代報的輸入框加上自動完成下拉選單功能 (在詳細頁)
  if (effIsSuperAdmin) {
    document.querySelectorAll('.autocomplete-dropdown[data-lobby-ac]').forEach(el => el.remove());
    document.querySelectorAll('.name-input[id^="name-input-"]').forEach(input => {
      if (!input.id.includes('level-input') && !input.dataset.autocompleteSetup) {
        setupAutocomplete(input);
        input.dataset.autocompleteSetup = 'true';
      }
    });
  }
  if (typeof bindAllNameInputEnterHandlers === 'function') bindAllNameInputEnterHandlers();
  } catch (err) {
    console.error('renderDetail failed', err);
    try { reportSystemLog('大廳', '渲染報名名單失敗', { message: err && err.message ? err.message : String(err) }); } catch (e) {}
    if (detailList) {
      detailList.innerHTML = '<div class="error-msg" style="display:block">名單顯示失敗，請回大廳重新進入。</div>';
    }
  } finally {
    restoreMinusOneDodgeAfterRender();
  }
}

// 返回大廳
btnBack.addEventListener('click', () => {
  currentGameDetailId = null;
  renderLobby();
});

const btnCloseGame = document.getElementById('btn-close-game');
const endGameModal = document.getElementById('end-game-modal');
const endGameSummary = document.getElementById('end-game-summary');
const endGameShuttleType = document.getElementById('end-game-shuttle-type');
const endGameShuttleCount = document.getElementById('end-game-shuttle-count');
const btnConfirmEndGame = document.getElementById('btn-confirm-end-game');
const btnCancelEndGame = document.getElementById('btn-cancel-end-game');
const btnCloseEndGameModal = document.getElementById('btn-close-end-game-modal');

function closeEndGameModal() {
  if (endGameModal) endGameModal.classList.add('hidden');
}

async function submitEndGame() {
  if (!currentGameDetailId) return;
  const shuttleType = endGameShuttleType ? endGameShuttleType.value.trim() : '';
  const rawCount = endGameShuttleCount ? endGameShuttleCount.value.trim() : '';
  let shuttleCount = null;
  if (rawCount !== '') {
    const parsed = Number(rawCount);
    if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
      alert('請輸入正確的耗球數（0 或正整數），或留空！');
      if (endGameShuttleCount) endGameShuttleCount.focus();
      return;
    }
    shuttleCount = parsed;
  }

  closeEndGameModal();
  try {
    appDiv.className = 'loading';
    const uid = (typeof getAdminRequestUid === 'function' && getAdminRequestUid())
      || (currentUser && currentUser.userId)
      || (typeof getSystemLogsUid === 'function' ? getSystemLogsUid() : '')
      || '';
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: currentGameDetailId,
        uid: uid,
        name: (currentUser && currentUser.displayName) || '',
        action: 'endGame',
        shuttleType: shuttleType,
        shuttleCount: shuttleCount
      })
    });
    const result = await readJsonResponse(res);
    if (!res.ok) {
      alert(result.error || '操作失敗');
    } else {
      const label = shuttleCount !== null
        ? `\n🏸 已紀錄耗球：${shuttleType || 'G2'} × ${shuttleCount} 顆`
        : '';
      alert(`場次已結束！${label}`);
      currentGameDetailId = null;
      await loadGamesLobby();
    }
  } catch (e) {
    alert((e && e.message) ? e.message : '網路錯誤');
  } finally {
    appDiv.className = '';
  }
}

if (btnCloseGame) {
  btnCloseGame.addEventListener('click', () => {
    if (!currentGameDetailId) return;
    const game = gamesList.find(g => g.gameId === currentGameDetailId);
    if (endGameModal) {
      if (endGameSummary) {
        endGameSummary.innerText = game
          ? `${game.date || ''} ${game.title || '羽球接龍'}`.trim()
          : '結束此場次';
      }
      if (endGameShuttleType) endGameShuttleType.value = (game && game.shuttleType) || 'G2';
      if (endGameShuttleCount) {
        endGameShuttleCount.value = (game && game.shuttleCount != null) ? String(game.shuttleCount) : '';
      }
      endGameModal.classList.remove('hidden');
      setTimeout(() => { if (endGameShuttleCount) endGameShuttleCount.focus(); }, 60);
    } else {
      if (confirm('確定要結束此場次嗎？\n結束後大廳會顯示為灰色並置底。')) {
        submitEndGame();
      }
    }
  });
}

if (btnConfirmEndGame) btnConfirmEndGame.addEventListener('click', submitEndGame);
if (btnCancelEndGame) btnCancelEndGame.addEventListener('click', closeEndGameModal);
if (btnCloseEndGameModal) btnCloseEndGameModal.addEventListener('click', closeEndGameModal);
if (endGameModal) {
  endGameModal.addEventListener('click', (e) => {
    if (e.target === endGameModal) closeEndGameModal();
  });
}
if (endGameShuttleCount) {
  endGameShuttleCount.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitEndGame();
    }
  });
}

const btnDeleteGame = document.getElementById('btn-delete-game');
if (btnDeleteGame) {
  btnDeleteGame.addEventListener('click', async () => {
    if (!currentGameDetailId) return;
    if (!confirm('確定要永久刪除此場次嗎？此操作無法還原！')) return;
    
    try {
      appDiv.className = 'loading';
      const res = await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gid: currentGroupId,
          gameId: currentGameDetailId,
          uid: currentUser.userId,
          name: currentUser.displayName,
          action: 'deleteGame'
        })
      });
      const result = await res.json();
      if (!res.ok) alert(result.error || '刪除失敗');
      else {
        alert('場次已刪除！');
        currentGameDetailId = null;
        await loadGamesLobby();
      }
    } catch (e) {
      alert('網路錯誤');
    } finally {
      appDiv.className = '';
    }
  });
}

// 格式化費用，若無「元」則補上
function formatFee(fee) {
  if (!fee || fee === '未設定' || fee === '未知' || fee === '無' || fee === '0') return fee || '';
  let str = fee.toString().trim();
  if (str && !str.endsWith('元')) {
    return str + '元';
  }
  return str;
}

// HTML 逃脫函數防 XSS
function escapeHTML(str) {
  if (str === undefined || str === null || str === '') return '';
  return String(str).replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

function onclickStrArg(value) {
  return `decodeURIComponent('${encodeURIComponent(String(value ?? ''))}')`;
}

function getActionRequestUid() {
  if (typeof getAdminRequestUid === 'function') {
    const adminUid = getAdminRequestUid();
    if (adminUid) return adminUid;
  }
  if (currentUser && currentUser.userId) return currentUser.userId;
  if (typeof getOrCreateGuestUid === 'function') return getOrCreateGuestUid();
  return '';
}

async function readJsonResponse(res) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(res.ok ? '伺服器回傳格式錯誤' : `伺服器錯誤 (${res.status})`);
  }
}

// 靜默重新整理資料 (不顯示 loading)
let refreshPending = false;

async function silentRefreshGames() {
  if (!currentUser) return;
  
  // 若使用者正在輸入，暫停更新以免打斷輸入
  const activeTag = document.activeElement ? document.activeElement.tagName : '';
  if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
    if (!refreshPending) {
      refreshPending = true;
      setTimeout(() => {
        refreshPending = false;
        silentRefreshGames();
      }, 1500); // 1.5 秒後重試
    }
    return;
  }
  
  try {
    const res = await fetch(`/api/game/${getGamesApiGid(currentGroupId)}?uid=${encodeURIComponent(currentUser.userId)}&_t=${Date.now()}`);
    if (res.ok) {
      const data = await res.json();
      const incoming = Array.isArray(data.games) ? data.games : [];
      if (incoming.length === 0 && gamesList.length > 0) {
        return;
      }
      const newGamesJson = JSON.stringify(incoming);
      
      if (newGamesJson !== lastGamesJson) {
        lastGamesJson = newGamesJson;
        gamesList = data.games || [];
        globalIsAdmin = !!data.isAdmin;
        globalManagedGroups = data.managedGroups || [];
        globalLobbyTitle = data.lobbyTitle || '羽球接龍大廳';
        globalLobbyDesc = data.lobbyDesc || '本週臨打名額有限，趕快搶位，跟著小豬一起快樂揮拍吧！';
        
        // 根據目前所在畫面重新渲染（分析 / LOG 等管理頁不要被大廳蓋掉）
        if (isPinnedAdminView()) {
          return;
        }
        if (lobbyHasDraftInput()) {
          return;
        }
        if (currentGameDetailId && !detailView.classList.contains('hidden')) {
          renderDetail(currentGameDetailId, true);
        } else if (lobbyView && !lobbyView.classList.contains('hidden')) {
          renderLobby();
        }
      }
    }
  } catch (err) {
    // 靜默失敗不提示
  }
}

// --- SSE 主動推播機制 ---
let eventSource = null;

function setupSSE() {
  const sseGid = getGamesApiGid(currentGroupId);
  if (!sseGid) return;
  if (eventSource) {
    eventSource.close();
  }
  
  eventSource = new EventSource(`/api/events/${sseGid}`);
  
  eventSource.onmessage = (e) => {
    if (e.data === 'refresh') {
      silentRefreshGames();
    }
  };
  
  eventSource.onerror = () => {
    // 發生錯誤或斷線時，關閉並在幾秒後嘗試重連
    eventSource.close();
    eventSource = null;
    setTimeout(setupSSE, 5000);
  };
}

// 啟動改到檔案末尾 DOMContentLoaded，確保團購函式已定義且只初始化一次

// 透過名稱取消報名
window.handleCancelByName = async function(gameId, name) {
  const game = gamesList.find(g => g.gameId === gameId);
  const gameTitle = game ? game.title : '未知場次';
  const prodInfo = getLogProducerInfo(name);

  if (!confirm(`確定要取消「${name}」的報名嗎？`)) {
    fetch('/api/systemLogs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: gameTitle,
        operator: prodInfo.displayName,
        producer: prodInfo.producerText,
        uid: prodInfo.userId,
        source: prodInfo.source,
        errorMsg: `名單取消 (第 1 次按 ❌ / 彈窗選擇放棄取消) | 對象: ${name} | 操作者UID: ${prodInfo.userId}`
      })
    }).catch(() => {});
    return;
  }

  fetch('/api/systemLogs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: gameTitle,
      operator: prodInfo.displayName,
      producer: prodInfo.producerText,
      uid: prodInfo.userId,
      source: prodInfo.source,
      errorMsg: `名單取消 (第 2 次確認 ❌) | 對象: ${name} | 操作者UID: ${prodInfo.userId}`
    })
  }).catch(() => {});

  try {
    appDiv.className = 'loading';
    statusMsg.innerText = '取消中...';
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: gameId,
        uid: prodInfo.userId,
        name: name,
        operatorName: prodInfo.displayName,
        producer: prodInfo.producerText,
        source: prodInfo.source,
        action: 'cancel'
      })
    });
    
    const result = await res.json();
    if (!res.ok) {
      alert(result.error || '發生錯誤');
      await loadGamesLobby();
      return;
    }
    
    const idx = gamesList.findIndex(g => g.gameId === gameId);
    if (idx !== -1) gamesList[idx] = result.game;
    
    await triggerLiffNotification(result.triggerBumpMsg);
    
    renderDetail(gameId, true);
    
  } catch (err) {
    console.error(err);
    alert('網路錯誤，請稍後再試');
    await loadGamesLobby();
  }
};

// --- Quokka 動畫邏輯 ---
function getButtonCenter(btn) {
  const rect = btn.getBoundingClientRect();
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2
  };
}

let currentPlusOneAnim = null;

function playPlusOneAnimation(btn) {
  if (currentPlusOneAnim) currentPlusOneAnim();
  
  btn.classList.add('glowing-prize');
  
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.pointerEvents = 'none';
  container.style.zIndex = '9999';
  
  const updatePosition = () => {
    container.style.left = '50%';
    container.style.top = '50%';
  };
  updatePosition();
  document.body.appendChild(container);
  
  const scrollListener = () => updatePosition();
  window.addEventListener('scroll', scrollListener, true);
  
  const quokka = document.createElement('img');
  getTransparentImage('images/quokka_dance.png', (src) => {
    quokka.src = src;
  });
  quokka.style.position = 'absolute';
  quokka.style.width = '240px';
  quokka.style.height = 'auto';
  quokka.style.marginTop = '-120px';
  quokka.style.marginLeft = '-120px';
  quokka.style.animation = 'quokkaJump 0.5s ease-in-out infinite alternate';
  container.appendChild(quokka);
  
  const cleanup = () => {
    btn.classList.remove('glowing-prize');
    container.remove();
    window.removeEventListener('scroll', scrollListener, true);
    document.removeEventListener('click', outsideClickListener, true);
    currentPlusOneAnim = null;
  };
  
  const outsideClickListener = (e) => {
    if (!btn.contains(e.target)) {
      cleanup();
    }
  };
  
  currentPlusOneAnim = cleanup;
  document.addEventListener('click', outsideClickListener, true);
  
  setTimeout(() => {
    if (currentPlusOneAnim === cleanup) cleanup();
  }, 3000);
}

function findCancelButton(gameId, suffix = '') {
  const input = document.getElementById(`name-input-${gameId}${suffix || ''}`);
  if (input) {
    const row = input.closest('.action-row');
    if (row) {
      const found = row.querySelector('button.btn-danger.btn-square');
      if (found) return found;
    }
  }
  return null;
}

function clearActiveMinusOneDodge() {
  if (!activeMinusOneDodge) return;
  const { btn, floatingQuokka } = activeMinusOneDodge;
  activeMinusOneDodge = null;
  if (floatingQuokka) {
    if (floatingQuokka._moveInterval) clearInterval(floatingQuokka._moveInterval);
    if (floatingQuokka.parentNode) floatingQuokka.remove();
  }
  if (btn) {
    btn.dataset.dodged = 'false';
    btn.style.visibility = 'visible';
    btn._floatingQuokka = null;
  }
}

function restoreMinusOneDodgeAfterRender() {
  if (!activeMinusOneDodge || activeMinusOneDodge.phase !== 'dodging') return;
  const { gameId, suffix, floatingQuokka } = activeMinusOneDodge;
  if (!floatingQuokka || !floatingQuokka.isConnected) {
    activeMinusOneDodge = null;
    return;
  }
  const newBtn = findCancelButton(gameId, suffix) || findCancelButton(gameId, '');
  if (!newBtn) return;
  newBtn.dataset.dodged = 'true';
  newBtn.style.visibility = 'hidden';
  newBtn._floatingQuokka = floatingQuokka;
  activeMinusOneDodge.btn = newBtn;
}

function playMinusOneDodgeAnimation(btn, gameId, suffix = '') {
  if (activeMinusOneDodge && activeMinusOneDodge.btn !== btn) {
    clearActiveMinusOneDodge();
  }

  btn.dataset.dodged = 'true';
  btn.style.visibility = 'hidden';
  
  const startPos = getButtonCenter(btn);
  
  const floatingQuokka = document.createElement('div');
  floatingQuokka.className = 'floating-quokka-carry';
  floatingQuokka.style.position = 'fixed';
  floatingQuokka.style.zIndex = '9999';
  floatingQuokka.style.cursor = 'pointer';
  floatingQuokka.style.transition = 'transform 2s ease-in-out';
  floatingQuokka.style.left = (startPos.x - 120) + 'px';
  floatingQuokka.style.top = (startPos.y - 120) + 'px';
  
  const img = document.createElement('img');
  getTransparentImage('images/quokka_carry_1.png', (src) => {
    img.src = src;
  });
  img.style.width = '240px';
  img.style.height = 'auto';
  img.style.pointerEvents = 'none'; // clicks go to the wrapper
  floatingQuokka.appendChild(img);
  
  document.body.appendChild(floatingQuokka);
  
  const moveRandomly = () => {
    const maxX = window.innerWidth - 240;
    const maxY = window.innerHeight - 240;
    const rx = Math.random() * maxX - (startPos.x - 120);
    const ry = Math.random() * maxY - (startPos.y - 120);
    floatingQuokka.style.transform = `translate(${rx}px, ${ry}px)`;
  };
  
  setTimeout(moveRandomly, 100);
  const moveInterval = setInterval(moveRandomly, 2000);
  
  floatingQuokka._moveInterval = moveInterval;
  floatingQuokka._img = img;
  floatingQuokka._startPos = startPos;

  activeMinusOneDodge = {
    phase: 'dodging',
    btn: btn,
    gameId: gameId,
    suffix: suffix || '',
    floatingQuokka: floatingQuokka
  };
  
  floatingQuokka.addEventListener('click', (e) => {
    e.stopPropagation();
    const targetBtn = (activeMinusOneDodge && activeMinusOneDodge.btn) || btn;
    if (!targetBtn) return;
    targetBtn._floatingQuokka = floatingQuokka;
    targetBtn.click();
  });
}

function playMinusOneCancelAnimation(btn) {
  if (activeMinusOneDodge) activeMinusOneDodge.phase = 'returning';
  btn.dataset.dodged = 'false';
  
  const floatingQuokka = btn._floatingQuokka || (activeMinusOneDodge && activeMinusOneDodge.floatingQuokka);
  if (!floatingQuokka) {
    btn.style.visibility = 'visible';
    if (activeMinusOneDodge) activeMinusOneDodge = null;
    return;
  }
  
  clearInterval(floatingQuokka._moveInterval);
  
  // 圖2
  getTransparentImage('images/quokka_carry_2.png', (src) => {
    floatingQuokka._img.src = src;
  });
  
  // 回歸原位
  floatingQuokka.style.transition = 'transform 1s ease-in-out';
  floatingQuokka.style.transform = 'translate(0px, 0px)';
  
  setTimeout(() => {
    // 按下去的動作
    floatingQuokka.style.transition = 'transform 0.2s';
    floatingQuokka.style.transform = 'translate(0px, 10px)';
    
    setTimeout(() => {
      floatingQuokka.style.transform = 'translate(0px, 0px)';
      
      // 顯示真正的按鈕
      const visibleBtn = (activeMinusOneDodge && activeMinusOneDodge.btn) || btn;
      if (visibleBtn) visibleBtn.style.visibility = 'visible';
      
      // 圖3 揮手哭泣
      getTransparentImage('images/quokka_cry.png', (src) => {
        floatingQuokka._img.src = src;
      });
      
      floatingQuokka.style.animation = 'quokkaLeave 4s forwards';
      
      setTimeout(() => {
        floatingQuokka.remove();
        if (activeMinusOneDodge && activeMinusOneDodge.floatingQuokka === floatingQuokka) {
          activeMinusOneDodge = null;
        }
      }, 4000);
      
    }, 200);
  }, 1000);
  
  btn._floatingQuokka = null;
}

// 發送 LIFF 通知
async function triggerLiffNotification(msg) {
  if (msg && isLiffInClient()) {
    try {
      await liff.sendMessages([{ type: 'text', text: msg + '\n\n[系統代發]' }]);
      console.log('自動發話成功');
    } catch (e) {
      console.error('liff.sendMessages 失敗:', e);
      fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gid: currentGroupId, uid: currentUser.userId, name: currentUser.displayName, operatorName: currentUser.displayName, action: 'logError', text: '代發失敗: ' + e.message
        })
      }).catch(console.error);
    }
  }
}

function bindAllNameInputEnterHandlers() {
  document.querySelectorAll('input[id^="name-input-"], input[id^="level-input-"]').forEach(el => {
    disableBrowserCredentialSave(el);
    if (el.dataset.enterBind === 'true') return;
    el.dataset.enterBind = 'true';
    const id = el.id || '';
    const suffix = id.endsWith('-detail') ? '-detail' : '';
    const gameId = id.replace(/^name-input-/, '').replace(/^level-input-/, '').replace(/-detail$/, '');
    if (!gameId) return;
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const row = el.closest('.action-row');
      const btn = row && row.querySelector('button.btn-primary.btn-square');
      if (btn && !btn.disabled) {
        handleActionWithInput({ currentTarget: btn, target: btn }, gameId, 'register', suffix);
      }
    });
  });
}

// 處理新的輸入框報名與防呆
async function handleActionWithInput(event, gameId, action, suffix = '') {
  const btn = event.currentTarget || event.target;
  
  let inputEl = document.getElementById(`name-input-${gameId}${suffix}`);
  let levelEl = document.getElementById(`level-input-${gameId}${suffix}`);
  let errorEl = document.getElementById(`error-msg-${gameId}${suffix}`);

  if (btn && btn.closest) {
    const row = btn.closest('.action-row');
    if (row) {
      const nearbyName = row.querySelector('input[id^="name-input-"]');
      const nearbyLevel = row.querySelector('input[id^="level-input-"]');
      if (nearbyName && (!inputEl || !String(inputEl.value || '').trim())) inputEl = nearbyName;
      if (nearbyLevel && !levelEl) levelEl = nearbyLevel;
      if (!errorEl) {
        const host = row.parentElement;
        errorEl = host && host.querySelector('.error-msg');
      }
    }
  }
  
  const inputVal = (inputEl && inputEl.value.trim()) ? inputEl.value.trim() : '';
  let prodInfo = { displayName: '訪客', userId: '', source: '電腦瀏覽器', producerText: '訪客' };
  try {
    prodInfo = getLogProducerInfo(inputVal);
  } catch (e) {
    console.error('getLogProducerInfo failed', e);
  }
  if (!prodInfo.userId && currentUser && currentUser.userId) prodInfo.userId = currentUser.userId;
  if (!prodInfo.userId) prodInfo.userId = (typeof getOrCreateGuestUid === 'function') ? getOrCreateGuestUid() : 'U_WEB';
  if (!prodInfo.displayName) prodInfo.displayName = (currentUser && currentUser.displayName) || inputVal || '訪客';

  let name = prodInfo.displayName;
  if (inputVal) {
    name = inputVal;
  }
  
  let level = '';
  if (levelEl && levelEl.value.trim()) {
    level = levelEl.value.trim();
  }

  const game = gamesList.find(g => g.gameId === gameId);
  if (action === 'register' && scheduleRemainMs(game) > 0) {
    if (errorEl) errorEl.innerText = '還沒到預約時間，時間到才能報名';
    return;
  }
  const gameTitle = game ? game.title : gameId;
  const operatorName = prodInfo.displayName;
  const operatorUid = prodInfo.userId;
  const producerText = prodInfo.producerText;
  const clientSource = prodInfo.source;
  
  if (action === 'cancel' && btn) {
    if (btn.dataset.dodged !== 'true') {
      // 第 1 次按 -1：立刻取消，同時播出袋鼠帶走按鈕
      fetch('/api/systemLogs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: gameTitle,
          operator: operatorName,
          producer: producerText,
          uid: operatorUid,
          source: clientSource,
          errorMsg: `點選 -1 (第 1 次按 / 立即取消) | 欲取消對象: ${name} | 操作者UID: ${operatorUid}`
        })
      }).catch(() => {});

      playMinusOneDodgeAnimation(btn, gameId, suffix);
    } else {
      // 第 2 次按袋鼠：只播放回歸/按下去/哭泣動畫，不再重複取消
      fetch('/api/systemLogs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: gameTitle,
          operator: operatorName,
          producer: producerText,
          uid: operatorUid,
          source: clientSource,
          errorMsg: `點選 -1 (第 2 次按 / 袋鼠確認動畫) | 欲取消對象: ${name} | 操作者UID: ${operatorUid}`
        })
      }).catch(() => {});

      playMinusOneCancelAnimation(btn);
      return;
    }
  } else if (action === 'register') {
    // Reset all dodged buttons when +1 is clicked
    clearActiveMinusOneDodge();
    document.querySelectorAll('button.btn-danger').forEach(b => {
      if (b.dataset.dodged === 'true') {
        b.dataset.dodged = 'false';
        b.style.visibility = 'visible';
        if (b._floatingQuokka) {
          clearInterval(b._floatingQuokka._moveInterval);
          b._floatingQuokka.remove();
          b._floatingQuokka = null;
        }
      }
    });

    // 電腦/非 LINE 環境，若沒有輸入名字則要求先輸入
    const isRealLineUser = currentUser && currentUser.userId && !isWeakVisitUid(currentUser.userId);
    if (!inputVal && !isRealLineUser) {
      if (inputEl) {
        inputEl.focus();
        inputEl.style.outline = '2px solid #e53935';
        setTimeout(() => { if (inputEl) inputEl.style.outline = ''; }, 2000);
      }
      if (errorEl) {
        errorEl.innerText = '請先在輸入框填入要報名的暱稱';
        errorEl.style.display = 'block';
      }
      return;
    }
  }
  
  if (errorEl) {
    errorEl.style.display = 'none';
    errorEl.innerText = '';
  }
  
  if (!game) {
    if (errorEl) {
      errorEl.innerText = '找不到此場次，請重新整理頁面';
      errorEl.style.display = 'block';
    }
    return;
  }
  
  // Find selected section
  let sectionIdx = 0;
  const radioGroup = document.querySelector(`input[name="sectionIdx-${gameId}${suffix}"]:checked`);
  if (radioGroup) {
      sectionIdx = parseInt(radioGroup.value, 10);
  } else {
      // If there's a multiple section layout but nothing is checked (should have default checked though)
      const anyRadio = document.querySelector(`input[name="sectionIdx-${gameId}${suffix}"]`);
      if (anyRadio) sectionIdx = parseInt(anyRadio.value, 10);
  }
  
  const section = game.sections[sectionIdx] || { list: [] };
  
  let existsAnywhere = false;
  game.sections.forEach(s => {
      if (s.list.includes(name)) existsAnywhere = true;
  });
  
  if (action === 'register' && existsAnywhere) {
    if (errorEl) {
      errorEl.innerText = `「${name}」已在名單中了（每人限報一次）`;
      errorEl.style.display = 'block';
    }
    return;
  }

  // 通過所有驗證，播放 +1 動畫
  if (action === 'register' && btn) {
    playPlusOneAnimation(btn);
  }
  
  if (action === 'cancel' && !existsAnywhere) {
    if (errorEl) {
      errorEl.innerText = '找不到此名稱';
      errorEl.style.display = 'block';
    }
    // 記錄名單找不到此人
    fetch('/api/systemLogs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: gameTitle,
        operator: operatorName,
        producer: producerText,
        uid: operatorUid,
        source: clientSource,
        errorMsg: `點選 -1 取消失敗 (名單中無此姓名: ${name}) | 操作者UID: ${operatorUid}`
      })
    }).catch(() => {});
    return;
  }
  
  // btn already declared at top of function — just use it
  const lockBtn = !(action === 'cancel' && activeMinusOneDodge && activeMinusOneDodge.phase === 'dodging');
  try {
    if (btn && lockBtn) {
      btn.disabled = true;
      btn.dataset.originalText = btn.innerText;
      btn.innerText = '...';
    }
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: gameId,
        uid: operatorUid,
        targetUid: (inputEl && inputEl.dataset.uuid) ? inputEl.dataset.uuid : '',
        name: name,
        operatorName: operatorName,
        producer: producerText,
        source: clientSource,
        level: level,
        action: action,
        sectionIdx: sectionIdx,
        clientSupportsLiffSendMessage: isLiffInClient()
      })
    });
    
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || '操作失敗');
    }

    await triggerLiffNotification(data.triggerBumpMsg);
    
    // +1/-1 完成後，清空暱稱與備註輸入框
    if (inputEl) {
      inputEl.value = '';
    }
    if (levelEl) {
      levelEl.value = '';
    }
    
    lastGamesJson = ''; // 清除快取，確保 loadGamesLobby 一定重新渲染名單
    await loadGamesLobby(false); // 強制重新渲染，確保畫面同步
  } catch (err) {
    console.error(err);
    if (action === 'cancel') {
      fetch('/api/systemLogs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: gameTitle,
          operator: operatorName,
          producer: producerText,
          uid: operatorUid,
          source: clientSource,
          errorMsg: `點選 -1 操作異常: ${err.message} | 欲取消姓名: ${name} | 操作者UID: ${operatorUid}`
        })
      }).catch(() => {});
    }
    if (errorEl) {
      errorEl.innerText = err.message;
      errorEl.style.display = 'block';
    } else {
      alert(err.message || '操作失敗');
    }
  } finally {
    if (btn && lockBtn) {
      btn.disabled = false;
      btn.innerText = btn.dataset.originalText || btn.innerText;
    }
    restoreMinusOneDodgeAfterRender();
  }
}

window.handleActionWithInput = handleActionWithInput;


async function handleTogglePaid(gameId, name) {
  const prodInfo = (typeof getLogProducerInfo === 'function') ? getLogProducerInfo(name) : { displayName: (currentUser && currentUser.displayName) || '管理員', userId: '', producerText: '', source: '' };
  const uid = getActionRequestUid() || prodInfo.userId || '';
  if (!uid) {
    alert('找不到登入身分，請重新整理後再標記繳費');
    return;
  }

  try {
    if (appDiv) appDiv.className = 'loading';
    if (statusMsg) {
      statusMsg.style.display = 'block';
      statusMsg.innerText = '更新中...';
    }
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: gameId,
        uid: uid,
        name: name,
        operatorName: prodInfo.displayName,
        producer: prodInfo.producerText,
        source: prodInfo.source,
        action: 'togglePaid',
        clientSupportsLiffSendMessage: isLiffInClient()
      })
    });
    
    const result = await readJsonResponse(res);
    if (!res.ok) {
      alert(result.error || '更新繳費狀態失敗');
      await loadGamesLobby();
      return;
    }
    
    const idx = gamesList.findIndex(g => g.gameId === gameId);
    if (idx !== -1 && result.game) gamesList[idx] = result.game;
    renderDetail(gameId, true);
    
  } catch (err) {
    console.error(err);
    const msg = (err && err.message) ? String(err.message) : '';
    const isNetwork = /failed to fetch|networkerror|load failed|network error/i.test(msg);
    alert(isNetwork || !msg ? '網路錯誤，請稍後再試' : `更新繳費狀態失敗：${msg}`);
    await loadGamesLobby();
  } finally {
    if (appDiv) appDiv.className = '';
    if (statusMsg) statusMsg.style.display = 'none';
  }
}

window.handleTogglePaid = handleTogglePaid;

async function handleEditNote(gameId, name) {
  try {
    const game = gamesList.find(g => g.gameId === gameId);
    const currentNote = (game && game.noteMap && game.noteMap[name]) ? game.noteMap[name] : '';
    const newNote = prompt(`請輸入『${name}』的備註：`, currentNote);
    if (newNote === null) return;
    
    appDiv.className = 'loading';
    if (statusMsg) {
      statusMsg.style.display = 'block';
      statusMsg.innerText = '更新備註中...';
    }
    
    const uid = getActionRequestUid();
    const operatorName = (currentUser && currentUser.displayName) || '';
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: gameId,
        uid: uid,
        name: name,
        operatorName: operatorName,
        action: 'updateNote',
        note: newNote.trim(),
        clientSupportsLiffSendMessage: isLiffInClient()
      })
    });
    
    const result = await readJsonResponse(res);
    if (!res.ok) {
      alert(result.error || '發生錯誤');
      await loadGamesLobby();
      return;
    }
    
    const idx = gamesList.findIndex(g => g.gameId === gameId);
    if (idx !== -1 && result.game) gamesList[idx] = result.game;
    renderDetail(gameId, true);
  } catch (err) {
    console.error(err);
    const msg = (err && err.message) ? String(err.message) : '';
    const isNetwork = /failed to fetch|networkerror|load failed|network error/i.test(msg);
    alert(isNetwork || !msg ? '網路錯誤，請稍後再試' : `更新備註失敗：${msg}`);
    await loadGamesLobby();
  } finally {
    if (appDiv) appDiv.className = '';
    if (statusMsg) statusMsg.style.display = 'none';
  }
}

window.handleEditNote = handleEditNote;



window.handleReorder = async function(gameId, fromIdx, toIdx, sectionIdx = 0) {
  try {
    appDiv.className = 'loading';
    statusMsg.style.display = 'block';
    statusMsg.innerText = '更新順序中...';
    
    const uid = getActionRequestUid();
    const operatorName = (currentUser && currentUser.displayName) || '';
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: gameId,
        uid: uid,
        name: operatorName || '管理員',
        operatorName: operatorName,
        action: 'reorder',
        fromIdx: fromIdx,
        toIdx: toIdx,
        sectionIdx: sectionIdx,
        clientSupportsLiffSendMessage: isLiffInClient()
      })
    });
    
    const result = await readJsonResponse(res);
    if (!res.ok) {
      alert(result.error || '發生錯誤');
      await loadGamesLobby();
      return;
    }
    
    const idx = gamesList.findIndex(g => g.gameId === gameId);
    if (idx !== -1) gamesList[idx] = result.game;
    renderDetail(gameId, true);
  } catch (err) {
    console.error(err);
    alert('網路錯誤，請稍後再試');
    await loadGamesLobby();
  } finally {
    appDiv.className = '';
    const statusMsgEl = document.getElementById('status-msg');
    if (statusMsgEl) statusMsgEl.style.display = 'none';
  }
};

window.handleCustomPush = async function() {
  const text = prompt('請輸入要推播的訊息內容：\n(系統會自動在文字下方附上大廳連結)');
  if (!text) return;
  
  const pushToAll = confirm('請問是否要「同時推播」到您所管理的所有群組？\n(若選取消，則只推播到當前群組)');
  
  try {
    appDiv.className = 'loading';
    if (statusMsg) {
      statusMsg.style.display = 'block';
      statusMsg.innerText = '推播發送中...';
    }
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: 'dummy',
        uid: currentUser.userId,
        name: currentUser.displayName,
        action: 'customPush',
        text: text,
        pushToAll: pushToAll
      })
    });
    
    const result = await res.json();
    if (!res.ok) {
      alert(result.error || '發送失敗');
    } else {
      alert(`推播成功！已發送至 ${result.count} 個群組。`);
    }
  } catch(e) {
    alert('網路錯誤');
  } finally {
    appDiv.className = '';
    const statusMsg = document.getElementById('status-msg');
    if (statusMsg) statusMsg.style.display = 'none';
  }
};

window.handlePushList = async function(gameId) {
  let groupsText = '';
  if (typeof globalManagedGroups !== 'undefined' && globalManagedGroups.length > 0) {
    groupsText = '\n\n可用的群組：\n' + globalManagedGroups.map(g => `${g.code} - ${g.groupName}`).join('\n');
  } else {
    const savedCg = JSON.parse(localStorage.getItem('savedTargetGroups') || '[]');
    if (savedCg.length > 0) {
      groupsText = '\n\n可用的群組：\n' + savedCg.map(g => `${g.code} - ${g.groupName}`).join('\n');
    }
  }

  const targetCode = prompt(`請輸入要推播名單的「目標群組代碼」：\n(若欲發送至您目前所在的群組，請直接留白並按確定)${groupsText}`);
  if (targetCode === null) return;
  
  if (!confirm('確定要推播「目前詳細名單」嗎？\n(這將會把所有人的名字送到聊天室中)')) return;
  
  try {
    appDiv.className = 'loading';
    const statusMsg = document.getElementById('status-msg');
    if (statusMsg) {
      statusMsg.style.display = 'block';
      statusMsg.innerText = '推播名單中...';
    }
    
    // 如果可以自動發話，且沒有指定特定群組代碼，直接代替使用者送出「推播提醒」指令
    if (!targetCode && isLiffInClient()) {
      try {
        await liff.sendMessages([{ type: 'text', text: `推播提醒\n\n[系統代發]` }]);
        alert('✅ 名單推播成功！已自動在聊天室呼叫機器人。');
        return;
      } catch (e) {
        console.error('自動發話失敗:', e);
        // Fallback to backend API
      }
    }
    
    // 透過後端推播 (指定群組代碼或無法自動發話)
    const reqBody = {
      gid: currentGroupId,
      gameId: gameId,
      uid: currentUser.userId,
      name: currentUser.displayName,
      action: 'pushList',
      clientSupportsLiffSendMessage: false
    };
    if (targetCode) reqBody.targetCode = targetCode.trim();
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reqBody)
    });
    
    const result = await res.json();
    if (!res.ok) {
      alert(result.error || '發送失敗');
      return;
    }
    
    if (result.partialError) {
      alert('機器人推播部分失敗: ' + result.errors.join(', '));
    } else {
      alert('✅ 名單推播指令已送出！請至您的私訊查看。');
    }
  } catch(e) {
    alert('網路錯誤');
  } finally {
    appDiv.className = '';
    const statusMsg = document.getElementById('status-msg');
    if (statusMsg) statusMsg.style.display = 'none';
  }
};

// ================= Target Groups UI Helpers =================
function createTargetGroupCheckbox(container, gid, code, groupName, isChecked) {
  if (container.querySelector(`input[value="${gid}"]`)) return;
  
  const lbl = document.createElement('label');
  lbl.style.display = 'flex';
  lbl.style.alignItems = 'center';
  lbl.style.gap = '8px';
  lbl.style.cursor = 'pointer';
  
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chk.name = 'targetGids';
  chk.value = gid;
  chk.checked = isChecked;
  
  const span = document.createElement('span');
  span.innerText = code === '目前群組' ? `${groupName} (目前群組)` : `${groupName} (${code})`;
  span.style.flex = '1';
  
  lbl.appendChild(chk);
  lbl.appendChild(span);
  
  const delBtn = document.createElement('span');
  delBtn.innerText = '❌';
  delBtn.style.cursor = 'pointer';
  delBtn.style.padding = '0 5px';
  delBtn.onclick = (e) => {
    e.preventDefault();
    lbl.remove();
    let saved = JSON.parse(localStorage.getItem('savedTargetGroups') || '[]');
    saved = saved.filter(g => g.gid !== gid);
    localStorage.setItem('savedTargetGroups', JSON.stringify(saved));
  };
  lbl.appendChild(delBtn);
  
  container.appendChild(lbl);
}

async function handleAddGroupCode(inputId, containerId) {
  const inputEl = document.getElementById(inputId);
  const code = inputEl.value.trim();
  if (!code) return alert('請輸入群組代號');
  
  appDiv.className = 'loading';
  try {
    const res = await fetch(`/api/group/code/${code}?_t=${Date.now()}`);
    const data = await res.json();
    appDiv.className = '';
    if (res.ok && data.success) {
      const container = document.getElementById(containerId);
      if (container.innerHTML.includes('<p>')) container.innerHTML = '';
      createTargetGroupCheckbox(container, data.gid, code, data.groupName, true);
      inputEl.value = '';
      
      let saved = JSON.parse(localStorage.getItem('savedTargetGroups') || '[]');
      if (!saved.some(g => g.gid === data.gid)) {
        saved.push({ gid: data.gid, code: code, groupName: data.groupName });
        localStorage.setItem('savedTargetGroups', JSON.stringify(saved));
      }
    } else {
      setTimeout(() => alert(data.error || '找不到該群組'), 10);
    }
  } catch(e) {
    appDiv.className = '';
    setTimeout(() => alert('網路錯誤'), 10);
  }
}

document.getElementById('btn-cg-add-group').onclick = () => handleAddGroupCode('cg-new-group-code', 'cg-target-gids-container');
if (document.getElementById('btn-eg-add-group')) {
  document.getElementById('btn-eg-add-group').onclick = () => handleAddGroupCode('eg-new-group-code', 'eg-target-gids-container');
}

// ================= Create Game UI & Templates =================
const createGameView = document.getElementById('create-game-view');
const cgTemplateSelect = document.getElementById('cg-template-select');

let currentGroupTemplates = {};
let currentTemplateMeta = { restricted: false, own: [] };

// === 預設名單動態 UI ===
function getCgListString() {
  const rows = document.querySelectorAll('#cg-initial-list-container .cg-list-row');
  let lines = [];
  rows.forEach(row => {
     if (row.dataset.isDivider === 'true') {
       lines.push('---SEPARATOR---');
       return;
     }
     const nameInput = row.querySelector('.cg-list-name');
     if (!nameInput) return;
     const n = nameInput.value.trim();
     const u = nameInput.dataset.uuid || '';
     const levelInput = row.querySelector('.cg-list-level');
     const l = levelInput ? levelInput.value.trim() : '';
     const paidInput = row.querySelector('.cg-list-paid');
     const p = !!(paidInput && paidInput.checked);
     if (!n) return;
     let line = n;
     if (u && n !== '__ANON__') line += `[${u}]`;
     if (l) line += `(${l})`;
     if (p) line += `(已繳費)`;
     lines.push(line);
  });
  return lines.join('\n');
}

function parseTemplateLine(line) {
    let isPaid = false;
    let name = line.trim();
    if (name.endsWith('$') || name.endsWith('＄') || name.endsWith('(已繳費)') || name.endsWith('（已繳費）')) {
        isPaid = true;
        name = name.replace(/[\$＄]$/, '').replace(/\(已繳費\)$/, '').replace(/（已繳費）$/, '').trim();
    }
    let uuid = '';
    const matchUuid = name.match(/\[(U[a-zA-Z0-9]+)\]/) || name.match(/[\(\[（](U[a-zA-Z0-9]{32})[\)\]）]/);
    if (matchUuid) {
        uuid = matchUuid[1].trim();
        name = name.replace(/\[U[a-zA-Z0-9]+\]/g, '').replace(/[\(\[（]U[a-zA-Z0-9]{32}[\)\]）]/g, '').trim();
    }

    let level = '';
    const matchLevel = name.match(/^(.*?)(?:[\(\[（](.*?)[\)\]）]|-(.*?))$/);
    if (matchLevel) {
        name = matchLevel[1].trim();
        level = (matchLevel[2] || matchLevel[3]).trim();
    }
    // Discard level if it matches UID format
    if (/^U[a-zA-Z0-9]{32}$/.test(level)) {
        if (!uuid) uuid = level;
        level = '';
    }
    return { name, level, isPaid, uuid };
}

function parseAndRenderCgList(text) {
  const container = document.getElementById('cg-initial-list-container');
  container.innerHTML = '';
  if (!text) return;
  const lines = text.split(/[\n、，,]+/).map(n => n.trim()).filter(Boolean);
  lines.forEach(line => {
    if (line === '---SEPARATOR---') {
      addCgListRow('---SEPARATOR---');
      return;
    }
    const parsed = parseTemplateLine(line);
    addCgListRow(parsed.name, parsed.level, parsed.isPaid, parsed.uuid);
  });
}

function addCgListRow(name = '', level = '', isPaid = false, uuid = '') {
  const container = document.getElementById('cg-initial-list-container');
  const row = document.createElement('div');
  row.className = 'cg-list-row';
  row.style.display = 'flex';
  row.style.gap = '5px';
  row.style.marginBottom = '5px';
  row.style.alignItems = 'center';

  if (name === '---SEPARATOR---') {
    row.dataset.isDivider = 'true';
    row.style.background = '#e2e8f0';
    row.style.padding = '8px';
    row.style.borderRadius = '5px';
    row.style.justifyContent = 'space-between';

    const label = document.createElement('span');
    label.innerText = '--- 以下為下一個時段 ---';
    label.style.fontWeight = 'bold';
    label.style.fontSize = '12px';
    label.style.color = '#475569';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-danger btn-cg-remove-row';
    delBtn.style.padding = '3px 6px';
    delBtn.style.fontSize = '12px';
    delBtn.style.margin = '0';
    delBtn.innerText = '刪除';
    delBtn.onclick = () => row.remove();

    row.appendChild(label);
    row.appendChild(delBtn);
    container.appendChild(row);
    return;
  }
  
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'cg-list-name';
  nameInput.placeholder = '姓名';
  nameInput.value = name;
  if (uuid) nameInput.dataset.uuid = uuid;
  nameInput.style.margin = '0';
  nameInput.style.minWidth = '0';
  
  const avatarImg = document.createElement('img');
  avatarImg.style.width = '24px';
  avatarImg.style.height = '24px';
  avatarImg.style.borderRadius = '50%';
  avatarImg.style.objectFit = 'cover';
  avatarImg.style.backgroundColor = '#eee';
  avatarImg.style.flexShrink = '0';
  avatarImg.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  if (uuid && typeof globalLobbyUsers !== 'undefined') {
    const matchUser = globalLobbyUsers.find(u => u.userId === uuid);
    if (matchUser && matchUser.pictureUrl) {
      avatarImg.src = matchUser.pictureUrl;
    }
  }
  
  const levelInput = document.createElement('input');
  levelInput.type = 'text';
  levelInput.className = 'cg-list-level';
  levelInput.placeholder = '備註(選填)';
  levelInput.value = level;
  levelInput.style.flex = '1';
  levelInput.style.margin = '0';
  levelInput.style.minWidth = '0';
  
  const paidLabel = document.createElement('label');
  paidLabel.style.display = 'flex';
  paidLabel.style.alignItems = 'center';
  paidLabel.style.gap = '3px';
  paidLabel.style.marginBottom = '0';
  paidLabel.style.fontSize = '12px';
  paidLabel.style.whiteSpace = 'nowrap';
  paidLabel.style.cursor = 'pointer';
  paidLabel.style.padding = '4px';
  
  const paidCheck = document.createElement('input');
  paidCheck.type = 'checkbox';
  paidCheck.className = 'cg-list-paid';
  paidCheck.checked = isPaid;
  paidCheck.style.margin = '0 3px 0 0';
  paidCheck.style.transform = 'scale(1.3)';
  
  paidLabel.appendChild(paidCheck);
  paidLabel.appendChild(document.createTextNode('繳費'));
  
  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'btn-danger btn-cg-remove-row';
  delBtn.style.padding = '5px 8px';
  delBtn.style.fontSize = '12px';
  delBtn.style.margin = '0';
  delBtn.innerText = '❌';
  delBtn.onclick = () => row.remove();
  
  row.appendChild(avatarImg);
  row.appendChild(nameInput);
  attachRosterNameInput(nameInput, avatarImg);
  row.appendChild(levelInput);
  row.appendChild(paidLabel);
  row.appendChild(delBtn);
  
  container.appendChild(row);
}

// 群組管理員輸入預設名單的姓名時不給下拉選單，避免看到其他群組的成員名字
function attachRosterNameInput(nameInput, avatarImg) {
  if (getEffectiveRole().isSuperAdmin) {
    setupAutocomplete(nameInput, avatarImg);
  } else {
    disableBrowserCredentialSave(nameInput);
  }
}

document.getElementById('btn-cg-add-row').onclick = () => addCgListRow();

function isPersonalTemplateGid(gid) {
  if (!gid || gid === 'default' || gid === 'all') return true;
  const s = String(gid);
  return s.charAt(0) === 'U' || s.indexOf('P_') === 0 || s.indexOf('U_GUEST') === 0;
}

function resolveRosterTemplateGid() {
  const checked = document.querySelector('#cg-target-gids-container input[name="targetGids"]:checked');
  if (checked && checked.value && !isPersonalTemplateGid(checked.value)) return checked.value;
  if (currentGroupId && !isPersonalTemplateGid(currentGroupId)) return currentGroupId;
  if (Array.isArray(globalManagedGroups)) {
    const real = globalManagedGroups.find(g => g && g.gid && !isPersonalTemplateGid(g.gid));
    if (real) return real.gid;
  }
  return (currentUser && currentUser.userId) || currentGroupId || '';
}

function alertRosterSaveError(err) {
  const msg = err && err.message ? String(err.message) : '';
  if (!msg || /failed to fetch|networkerror|load failed|network error/i.test(msg)) {
    alert('網路錯誤，無法儲存至伺服器');
  } else {
    alert(msg);
  }
}

async function loadTemplates() {
  try {
    const uid = (typeof getAdminRequestUid === 'function' && getAdminRequestUid())
      || (currentUser && currentUser.userId)
      || '';
    const gid = resolveRosterTemplateGid() || uid;
    if (!gid) {
      currentGroupTemplates = {};
    } else {
      const uidParam = uid ? `uid=${encodeURIComponent(uid)}&` : '';
      const res = await fetch(`/api/templates/${encodeURIComponent(gid)}?${uidParam}_t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        currentGroupTemplates = data.templates || {};
        currentTemplateMeta = { restricted: !!data.restricted, own: Array.isArray(data.own) ? data.own : [] };
      } else {
        currentGroupTemplates = {};
      }
    }
  } catch (e) {
    console.error('載入範本失敗:', e);
    currentGroupTemplates = {};
  }
  
  cgTemplateSelect.innerHTML = '<option value="">-- 選擇群組範本 --</option>';
  const taTemplateSelect = document.getElementById('ta-template-select');
  if (taTemplateSelect) taTemplateSelect.innerHTML = '<option value="">-- 新增範本 --</option>';

  for (const name in currentGroupTemplates) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.innerText = name;
    cgTemplateSelect.appendChild(opt);
    
    if (taTemplateSelect) {
      const opt2 = document.createElement('option');
      opt2.value = name;
      opt2.innerText = name;
      taTemplateSelect.appendChild(opt2);
    }
  }
}

document.getElementById('btn-save-template').onclick = async () => {
  const text = getCgListString();
  if (!text) return alert('名單不可為空！');
  const name = prompt('請輸入此範本的名稱 (例如：週二固定咖)：');
  if (!name) return;

  const uid = (typeof getAdminRequestUid === 'function' && getAdminRequestUid()) || '';
  if (!uid) return alert('請先用 LINE 登入後再儲存名單');
  const targetGid = resolveRosterTemplateGid() || uid;
  
  appDiv.className = 'loading';
  try {
    const res = await fetch(`/api/templates/${encodeURIComponent(targetGid)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: uid,
        action: 'save',
        name: name,
        content: text,
        targetGid: targetGid
      })
    });
    const data = await readJsonResponse(res);
    if (!res.ok || !data.success) {
      throw new Error(data.error || '儲存失敗');
    }
    try {
      await loadTemplates();
      await loadLobbyUsers();
      if (cgTemplateSelect) cgTemplateSelect.value = name;
    } catch (reloadErr) {
      console.error('名單已儲存，但重新載入失敗:', reloadErr);
    }
    alert('儲存成功且已同步至 Git！');
  } catch (e) {
    alertRosterSaveError(e);
  } finally {
    appDiv.className = '';
  }
};

document.getElementById('btn-delete-template').onclick = async () => {
  const name = cgTemplateSelect.value;
  if (!name) return alert('請先選擇一個範本！');
  if (!confirm(`確定要刪除範本「${name}」嗎？`)) return;

  const uid = (typeof getAdminRequestUid === 'function' && getAdminRequestUid()) || '';
  if (!uid) return alert('請先用 LINE 登入後再刪除名單');
  const targetGid = resolveRosterTemplateGid() || uid;
  
  appDiv.className = 'loading';
  try {
    const res = await fetch(`/api/templates/${encodeURIComponent(targetGid)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: uid,
        action: 'delete',
        name: name,
        targetGid: targetGid
      })
    });
    const data = await readJsonResponse(res);
    if (!res.ok || !data.success) throw new Error(data.error || '刪除失敗');
    await loadTemplates();
    parseAndRenderCgList('');
    alert('刪除成功且已同步至 Git！');
  } catch (e) {
    alertRosterSaveError(e);
  } finally {
    appDiv.className = '';
  }
};

cgTemplateSelect.onchange = () => {
  const name = cgTemplateSelect.value;
  if (!name) {
    parseAndRenderCgList('');
    return;
  }
  if (currentGroupTemplates[name]) {
    parseAndRenderCgList(currentGroupTemplates[name]);
  }
};

function parseGameDateParts(game) {
  if (!game) return null;
  const isoMatch = game.dateIso && String(game.dateIso).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    return {
      year: parseInt(isoMatch[1], 10),
      month: parseInt(isoMatch[2], 10),
      day: parseInt(isoMatch[3], 10)
    };
  }
  const dateStr = game.date ? String(game.date).trim() : '';
  if (!dateStr) return null;
  const matchFull = dateStr.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (matchFull) {
    return {
      year: parseInt(matchFull[1], 10),
      month: parseInt(matchFull[2], 10),
      day: parseInt(matchFull[3], 10)
    };
  }
  const matchShort = dateStr.match(/(\d{1,2})[-\/](\d{1,2})/);
  if (matchShort) {
    const month = parseInt(matchShort[1], 10);
    const day = parseInt(matchShort[2], 10);
    const refDate = game.startTime ? new Date(game.startTime) : new Date();
    let year = refDate.getFullYear();
    const refMonth = refDate.getMonth() + 1;
    if (refMonth >= 10 && month <= 3) year += 1;
    else if (refMonth <= 3 && month >= 10) year -= 1;
    return { year, month, day };
  }
  return null;
}

function formatLocalGameDate(dateStr) {
  if (!dateStr) return '';
  let d;
  const isoMatch = String(dateStr).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    d = new Date(parseInt(isoMatch[1], 10), parseInt(isoMatch[2], 10) - 1, parseInt(isoMatch[3], 10));
  } else {
    d = new Date(dateStr);
  }
  if (isNaN(d.getTime())) return dateStr;
  const days = ['日', '一', '二', '三', '四', '五', '六'];
  const year = d.getFullYear();
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const currentYear = new Date().getFullYear();
  if (year !== currentYear) {
    return `${year}/${month}/${day} (${days[d.getDay()]})`;
  }
  return `${month}/${day} (${days[d.getDay()]})`;
}

let createGameReturnTo = 'lobby';

function showCreateGameForm(sourceGame = null) {
  const effSuperAdmin = getEffectiveRole().isSuperAdmin;
  const src = (sourceGame && typeof sourceGame === 'object' && sourceGame.gameId && effSuperAdmin) ? sourceGame : null;
  createGameReturnTo = src ? 'detail' : 'lobby';

  lobbyView.classList.add('hidden');
  detailView.classList.add('hidden');
  createGameView.classList.remove('hidden');
  window.scrollTo(0, 0);

  const createTitleEl = document.getElementById('create-game-title');
  if (createTitleEl) createTitleEl.innerText = src ? '複製開場' : '建立新場次';

  // 初始化為明天的日期
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tzOffset = tomorrow.getTimezoneOffset() * 60000;
  const localTomorrow = new Date(tomorrow - tzOffset).toISOString().split('T')[0];

  let dateVal = localTomorrow;
  if (src) {
    const parsedDate = parseGameDateParts(src);
    if (parsedDate) {
      const y = String(parsedDate.year).padStart(4, '0');
      const m = String(parsedDate.month).padStart(2, '0');
      const d = String(parsedDate.day).padStart(2, '0');
      dateVal = `${y}-${m}-${d}`;
    }
  }

  let tStart = '18:00', tEnd = '20:00';
  if (src && src.time) {
    const parts = String(src.time).split('~');
    tStart = parts[0] ? parts[0].trim() : '';
    tEnd = parts[1] ? parts[1].trim() : '';
  }

  const srcSections = (src && Array.isArray(src.sections)) ? src.sections : [];
  const firstSec = srcSections[0] || {};

  document.getElementById('cg-new-group-code').value = '';
  document.getElementById('cg-title').value = src ? (src.title || '') : '';
  document.getElementById('cg-date').value = dateVal;
  document.getElementById('cg-time-start').value = tStart;
  document.getElementById('cg-time-end').value = tEnd;
  document.getElementById('cg-loc').value = src ? (src.location || '') : '';
  document.getElementById('cg-tag').value = src ? (src.tag || '') : '';
  document.getElementById('cg-limit').value = src ? (firstSec.limit || 20) : 20;
  document.getElementById('cg-backup').value = src ? (firstSec.backupLimit != null ? firstSec.backupLimit : 5) : 5;
  document.getElementById('cg-fee').value = src ? (src.fee || firstSec.fee || '') : '';
  document.getElementById('cg-note').value = src ? (src.note || '') : '';

  const fmtLocalDatetime = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    const offset = d.getTimezoneOffset() * 60000;
    return (new Date(d - offset)).toISOString().slice(0, 16);
  };
  document.getElementById('cg-publish').value = src ? fmtLocalDatetime(src.scheduleTime) : '';
  document.getElementById('cg-reminder').value = src ? fmtLocalDatetime(src.reminderTime) : '';
  syncPublishHint('cg-publish', ['cg-publish-hint', 'cg-publish-hint-bottom']);

  const hasSrcRoster = !!(src && srcSections.some(sec => Array.isArray(sec.list) && sec.list.length > 0));
  const advDetails = createGameView.querySelector('details.advanced-settings');
  if (advDetails) {
    advDetails.open = !!(src && (src.note || src.scheduleTime || src.reminderTime || hasSrcRoster));
  }

  // 多時段/分區設定
  const multiToggle = document.getElementById('cg-multi-section-toggle');
  if (src && srcSections.length > 1) {
    multiToggle.checked = true;
    document.getElementById('cg-single-section-block').classList.add('hidden');
    document.getElementById('cg-multi-section-block').classList.remove('hidden');
    cgSections = srcSections.map(s => ({
      title: s.title || '',
      limit: s.limit || 20,
      fee: s.fee || ''
    }));
    renderCgSections();
  } else {
    multiToggle.checked = false;
    document.getElementById('cg-single-section-block').classList.remove('hidden');
    document.getElementById('cg-multi-section-block').classList.add('hidden');
    cgSections = [];
    const cgSecList = document.getElementById('cg-sections-list');
    if (cgSecList) cgSecList.innerHTML = '';
  }

  // 填入目標群組選單
  const selectedTargetGids = src
    ? ((Array.isArray(src.targetGids) && src.targetGids.length > 0) ? src.targetGids : [src.gid].filter(Boolean))
    : [currentGroupId];

  const cgTargetGidsContainer = document.getElementById('cg-target-gids-container');
  cgTargetGidsContainer.innerHTML = '';
  if (globalManagedGroups.length > 0) {
    globalManagedGroups.forEach(g => {
      createTargetGroupCheckbox(cgTargetGidsContainer, g.gid, g.code, g.groupName, selectedTargetGids.includes(g.gid));
    });
  } else {
    cgTargetGidsContainer.innerHTML = '<p>無法取得您的管理群組</p>';
  }
  
  // 群組管理員只能選超管指定給他的群組，不帶入過去用過的其他群組
  const savedCg = effSuperAdmin ? JSON.parse(localStorage.getItem('savedTargetGroups') || '[]') : [];
  if (savedCg.length > 0 && cgTargetGidsContainer.innerHTML.includes('<p>')) {
    cgTargetGidsContainer.innerHTML = '';
  }
  savedCg.forEach(g => {
    if (!globalManagedGroups.some(mg => mg.gid === g.gid)) {
       createTargetGroupCheckbox(cgTargetGidsContainer, g.gid, g.code, g.groupName, selectedTargetGids.includes(g.gid));
    }
  });

  if (src) {
    selectedTargetGids.forEach(tgid => {
      if (tgid && !globalManagedGroups.some(g => g.gid === tgid) && !savedCg.some(g => g.gid === tgid)) {
        if (cgTargetGidsContainer.innerHTML.includes('<p>')) cgTargetGidsContainer.innerHTML = '';
        createTargetGroupCheckbox(cgTargetGidsContainer, tgid, '未知', '已選擇群組', true);
      }
    });
  }
  
  loadTemplates();
  parseAndRenderCgList('');
  if (hasSrcRoster) {
    const srcLevelMap = src.levelMap || {};
    const srcPaidMap = src.paidMap || {};
    const srcUidMap = src.uidMap || {};
    srcSections.forEach((sec, idx) => {
      if (idx > 0) addCgListRow('---SEPARATOR---');
      const secList = Array.isArray(sec.list) ? sec.list : [];
      secList.forEach(playerName => {
        const lvl = srcLevelMap[playerName] || '';
        const paid = !!srcPaidMap[playerName];
        const uid = playerName === '__ANON__' ? '' : (srcUidMap[playerName] || '');
        addCgListRow(playerName, lvl, paid, uid);
      });
    });
  } else {
    addCgListRow(); // Default one empty row
  }
  cgTemplateSelect.value = '';
}

document.getElementById('btn-cancel-create').onclick = () => {
  createGameView.classList.add('hidden');
  if (createGameReturnTo === 'detail' && currentGameDetailId) {
    detailView.classList.remove('hidden');
  } else {
    lobbyView.classList.remove('hidden');
  }
};

let cgSections = [];

function renderCgSections() {
  const container = document.getElementById('cg-sections-list');
  container.innerHTML = '';
  cgSections.forEach((sec, idx) => {
    const card = document.createElement('div');
    card.className = 'dynamic-section-card';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span style="font-weight:bold; color:var(--primary-color);">時段/分區 ${idx + 1}</span>
        ${cgSections.length > 1 ? `<button type="button" class="btn-icon" style="color:var(--danger-color);" onclick="removeCgSection(${idx})">❌</button>` : ''}
      </div>
      <div class="form-group">
        <label>名稱 (如: 8-10)</label>
        <input type="text" id="cg-sec-title-${idx}" value="${sec.title || ''}" placeholder="例如：8-10">
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>人數上限</label>
          <input type="number" id="cg-sec-limit-${idx}" value="${sec.limit || 20}" min="1">
        </div>
        <div class="form-group">
          <label>費用</label>
          <input type="text" id="cg-sec-fee-${idx}" value="${sec.fee || ''}" placeholder="例如：200">
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

window.removeCgSection = (idx) => {
  saveCgSectionsData();
  cgSections.splice(idx, 1);
  renderCgSections();
};

function saveCgSectionsData() {
  cgSections = cgSections.map((sec, idx) => {
    return {
      title: document.getElementById(`cg-sec-title-${idx}`)?.value || '',
      limit: document.getElementById(`cg-sec-limit-${idx}`)?.value || 20,
      fee: document.getElementById(`cg-sec-fee-${idx}`)?.value || ''
    };
  });
}

document.getElementById('cg-multi-section-toggle').addEventListener('change', (e) => {
  const isMulti = e.target.checked;
  if (isMulti) {
    document.getElementById('cg-single-section-block').classList.add('hidden');
    document.getElementById('cg-multi-section-block').classList.remove('hidden');
    if (cgSections.length === 0) {
      cgSections.push({ title: '8-10', limit: document.getElementById('cg-limit').value || 20, fee: document.getElementById('cg-fee').value || '' });
      cgSections.push({ title: '10-12', limit: document.getElementById('cg-limit').value || 20, fee: document.getElementById('cg-fee').value || '' });
    }
    renderCgSections();
  } else {
    document.getElementById('cg-single-section-block').classList.remove('hidden');
    document.getElementById('cg-multi-section-block').classList.add('hidden');
  }
});

document.getElementById('btn-cg-add-section').onclick = () => {
  saveCgSectionsData();
  cgSections.push({ title: '', limit: 20, fee: '' });
  renderCgSections();
};


document.getElementById('btn-submit-create').onclick = async () => {
  const rawDateStr = document.getElementById('cg-date').value;
  const dateStr = rawDateStr ? formatLocalGameDate(rawDateStr) : '';
  
  const tsStart = document.getElementById('cg-time-start').value;
  const tsEnd = document.getElementById('cg-time-end').value;
  const timeStr = (tsStart && tsEnd) ? `${tsStart}~${tsEnd}` : (tsStart || tsEnd || '');
  
  const locStr = document.getElementById('cg-loc').value.trim();
  const targetGids = Array.from(document.querySelectorAll('#cg-target-gids-container input[name="targetGids"]:checked')).map(el => el.value);
  
  if (!rawDateStr || !timeStr || !locStr || targetGids.length === 0) {
    alert('「目標群組」、「日期」、「時間」、「地點」為必填欄位！');
    return;
  }
  
  try {
    appDiv.className = 'loading';
    statusMsg.style.display = 'block';
    statusMsg.innerText = '場次建立中...';
    
    const res = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        targetGids: targetGids,
        gameId: 'dummy',
        uid: (typeof getAdminRequestUid === 'function' && getAdminRequestUid()) || (currentUser && currentUser.userId) || '',
        name: (currentUser && currentUser.displayName) || '',
        action: 'createGame',
        title: document.getElementById('cg-title').value.trim(),
        date: dateStr,
        dateIso: rawDateStr,
        time: timeStr,
        loc: locStr,
        fee: document.getElementById('cg-fee').value.trim(),
        tag: document.getElementById('cg-tag').value.trim(),
        limit: document.getElementById('cg-limit').value,
        backupLimit: document.getElementById('cg-backup').value,
        publish: document.getElementById('cg-publish').value,
        reminder: document.getElementById('cg-reminder').value,
        note: document.getElementById('cg-note').value.trim(),
        initialListStr: getCgListString(),
        sections: document.getElementById('cg-multi-section-toggle').checked ? (saveCgSectionsData(), cgSections) : null
      })
    });
    
    const result = await readJsonResponse(res);
    if (!res.ok) {
      alert(result.error || '建立失敗');
    } else {
      // 開團成功，自動推撥已關閉，請管理者在詳細頁手動按「推播名單」以節省 LINE 額度
      let alertMsg = '✅ 開團成功！';
      if (result.scheduledAt) {
        alertMsg = '✅ 已建立預約團！\n時間到才會開放 +1，並推播到群組。';
      } else if (result.pushErrors && result.pushErrors.length > 0) {
        alertMsg += '\n\n⚠️ 機器人推播失敗:\n' + result.pushErrors.join('\n');
      } else {
        alertMsg += '\n\n💡 如需通知群組，請進入場次詳細頁點「推播名單」。';
      }
      alert(alertMsg);
      
      createGameView.classList.add('hidden');
      await loadGamesLobby();
    }
  } catch(e) {
    alertRosterSaveError(e);
  } finally {
    appDiv.className = '';
    statusMsg.style.display = 'none';
  }
};

function formatPublishInputLabel(value) {
  const matched = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!matched) return '';
  const year = Number(matched[1]);
  const prefix = year !== new Date().getFullYear() ? `${year}/` : '';
  return `${prefix}${Number(matched[2])}/${Number(matched[3])} ${matched[4]}:${matched[5]}`;
}

function syncPublishHint(inputId, hintId) {
  const input = document.getElementById(inputId);
  const ids = Array.isArray(hintId) ? hintId : [hintId];
  const label = input ? formatPublishInputLabel(input.value) : '';
  ids.forEach((id) => {
    const hint = document.getElementById(id);
    if (!hint) return;
    if (!label) {
      hint.textContent = '';
      hint.classList.add('hidden');
    } else {
      hint.textContent = `預計 ${label} 可以開始報名`;
      hint.classList.remove('hidden');
    }
  });
}

function bindPublishHint(inputId, hintIds) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const sync = () => syncPublishHint(inputId, hintIds);
  input.addEventListener('input', sync);
  input.addEventListener('change', sync);
  sync();
}

bindPublishHint('cg-publish', ['cg-publish-hint', 'cg-publish-hint-bottom']);
bindPublishHint('eg-publish', 'eg-publish-hint');

// ================= Edit Game UI =================
const editGameView = document.getElementById('edit-game-view');

function showEditGameForm(gameId) {
  const game = gamesList.find(g => g.gameId === gameId);
  if (!game) return;
  
  detailView.classList.add('hidden');
  editGameView.classList.remove('hidden');
  
  document.getElementById('eg-gameId').value = gameId;
  document.getElementById('eg-title').value = game.title || '';
  
  const egTargetGidsContainer = document.getElementById('eg-target-gids-container');
  egTargetGidsContainer.innerHTML = '';
  const gameTargetGids = game.targetGids || [game.gid];
  
  if (globalManagedGroups.length > 0) {
    globalManagedGroups.forEach(g => {
      createTargetGroupCheckbox(egTargetGidsContainer, g.gid, g.code, g.groupName, gameTargetGids.includes(g.gid));
    });
  } else {
    egTargetGidsContainer.innerHTML = '<p>無法取得您的管理群組</p>';
  }
  
  const savedEg = JSON.parse(localStorage.getItem('savedTargetGroups') || '[]');
  if (savedEg.length > 0 && egTargetGidsContainer.innerHTML.includes('<p>')) {
    egTargetGidsContainer.innerHTML = '';
  }
  savedEg.forEach(g => {
    if (!globalManagedGroups.some(mg => mg.gid === g.gid)) {
       createTargetGroupCheckbox(egTargetGidsContainer, g.gid, g.code, g.groupName, gameTargetGids.includes(g.gid));
    }
  });
  
  // 處理目前沒有在管理群組與儲存名單中，但已存在於 game.targetGids 的群組
  gameTargetGids.forEach(tgid => {
    if (!globalManagedGroups.some(g => g.gid === tgid) && !savedEg.some(g => g.gid === tgid)) {
       createTargetGroupCheckbox(egTargetGidsContainer, tgid, '未知', '已選擇群組', true);
    }
  });
  
  let egDateVal = '';
  const parsedDate = parseGameDateParts(game);
  if (parsedDate) {
    const year = String(parsedDate.year).padStart(4, '0');
    const month = String(parsedDate.month).padStart(2, '0');
    const day = String(parsedDate.day).padStart(2, '0');
    egDateVal = `${year}-${month}-${day}`;
  } else if (game.date) {
    egDateVal = game.date;
  }
  document.getElementById('eg-date').value = egDateVal;
  
  let tStart = '', tEnd = '';
  if (game.time) {
    const parts = game.time.split('~');
    tStart = parts[0] ? parts[0].trim() : '';
    tEnd = parts[1] ? parts[1].trim() : '';
  }
  document.getElementById('eg-time-start').value = tStart;
  document.getElementById('eg-time-end').value = tEnd;
  
  document.getElementById('eg-loc').value = game.location || '';
  document.getElementById('eg-fee').value = game.fee || '';
  document.getElementById('eg-tag').value = game.tag || '';
  
  const section = (game.sections && game.sections[0]) || {};
  document.getElementById('eg-limit').value = section.limit || 20;
  document.getElementById('eg-backup').value = section.backupLimit || 0;
  document.getElementById('eg-fee').value = game.fee || section.fee || '';
  const btnEnd = document.getElementById('btn-eg-end');
  if (btnEnd) {
    if (game.isManualEnded) {
      btnEnd.innerText = '已結束';
      btnEnd.disabled = true;
      btnEnd.style.opacity = '0.5';
      btnEnd.style.cursor = 'not-allowed';
    } else {
      btnEnd.innerText = '結束場次';
      btnEnd.disabled = false;
      btnEnd.style.opacity = '1';
      btnEnd.style.cursor = 'pointer';
    }
  }
  document.getElementById('eg-note').value = game.note || '';
  const egShuttleTypeEl = document.getElementById('eg-shuttle-type');
  const egShuttleCountEl = document.getElementById('eg-shuttle-count');
  if (egShuttleTypeEl) egShuttleTypeEl.value = game.shuttleType || '';
  if (egShuttleCountEl) egShuttleCountEl.value = game.shuttleCount != null ? String(game.shuttleCount) : '';
  
  // 初始化多時段設定
  egSections = JSON.parse(JSON.stringify(game.sections || []));
  if (egSections.length > 1) {
    document.getElementById('eg-multi-section-toggle').checked = true;
    document.getElementById('eg-single-section-block').classList.add('hidden');
    document.getElementById('eg-multi-section-block').classList.remove('hidden');
  } else {
    document.getElementById('eg-multi-section-toggle').checked = false;
    document.getElementById('eg-single-section-block').classList.remove('hidden');
    document.getElementById('eg-multi-section-block').classList.add('hidden');
  }
  renderEgSections();
  
  // Format timestamps to datetime-local
  const fmt = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    const tzOffset = d.getTimezoneOffset() * 60000;
    const localISOTime = (new Date(d - tzOffset)).toISOString().slice(0, 16);
    return localISOTime;
  };
  document.getElementById('eg-publish').value = fmt(game.scheduleTime);
  document.getElementById('eg-reminder').value = fmt(game.reminderTime);
  syncPublishHint('eg-publish', 'eg-publish-hint');
}

let egSections = [];

function renderEgSections() {
  const container = document.getElementById('eg-sections-list');
  container.innerHTML = '';
  egSections.forEach((sec, idx) => {
    const card = document.createElement('div');
    card.className = 'dynamic-section-card';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span style="font-weight:bold; color:var(--primary-color);">時段/分區 ${idx + 1}</span>
        ${egSections.length > 1 ? `<button type="button" class="btn-icon" style="color:var(--danger-color);" onclick="removeEgSection(${idx})">❌</button>` : ''}
      </div>
      <div class="form-group">
        <label>名稱 (如: 8-10)</label>
        <input type="text" id="eg-sec-title-${idx}" value="${sec.title || ''}" placeholder="例如：8-10">
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>人數上限</label>
          <input type="number" id="eg-sec-limit-${idx}" value="${sec.limit || 20}" min="1">
        </div>
        <div class="form-group">
          <label>費用</label>
          <input type="text" id="eg-sec-fee-${idx}" value="${sec.fee || ''}" placeholder="例如：200">
        </div>
      </div>
    `;
    container.appendChild(card);
  });
}

window.removeEgSection = (idx) => {
  saveEgSectionsData();
  egSections.splice(idx, 1);
  renderEgSections();
};

function saveEgSectionsData() {
  egSections = egSections.map((sec, idx) => {
    return {
      ...sec, // 必須保留既有的名單(list)等屬性
      title: document.getElementById(`eg-sec-title-${idx}`)?.value || '',
      limit: document.getElementById(`eg-sec-limit-${idx}`)?.value || 20,
      fee: document.getElementById(`eg-sec-fee-${idx}`)?.value || ''
    };
  });
}

document.getElementById('eg-multi-section-toggle').addEventListener('change', (e) => {
  const isMulti = e.target.checked;
  if (isMulti) {
    document.getElementById('eg-single-section-block').classList.add('hidden');
    document.getElementById('eg-multi-section-block').classList.remove('hidden');
    if (egSections.length === 0) {
      egSections.push({ title: '8-10', limit: document.getElementById('eg-limit').value || 20, fee: document.getElementById('eg-fee').value || '' });
      egSections.push({ title: '10-12', limit: document.getElementById('eg-limit').value || 20, fee: document.getElementById('eg-fee').value || '' });
    }
    renderEgSections();
  } else {
    document.getElementById('eg-single-section-block').classList.remove('hidden');
    document.getElementById('eg-multi-section-block').classList.add('hidden');
  }
});

document.getElementById('btn-eg-add-section').onclick = () => {
  saveEgSectionsData();
  egSections.push({ title: '', limit: 20, fee: '', list: [] });
  renderEgSections();
};

document.getElementById('btn-cancel-edit').onclick = () => {
  editGameView.classList.add('hidden');
  detailView.classList.remove('hidden');
};

document.getElementById('btn-submit-edit').onclick = async () => {
  const gameId = document.getElementById('eg-gameId').value;
  const rawDateStr = document.getElementById('eg-date').value;
  const dateStr = rawDateStr ? formatLocalGameDate(rawDateStr) : '';
  
  const tsStart = document.getElementById('eg-time-start').value;
  const tsEnd = document.getElementById('eg-time-end').value;
  const timeStr = (tsStart && tsEnd) ? `${tsStart}~${tsEnd}` : (tsStart || tsEnd || '');
  
  const locStr = document.getElementById('eg-loc').value.trim();
  const targetGids = Array.from(document.querySelectorAll('#eg-target-gids-container input[name="targetGids"]:checked')).map(el => el.value);
  const uid = (typeof getAdminRequestUid === 'function' && getAdminRequestUid())
    || (currentUser && currentUser.userId)
    || (typeof getSystemLogsUid === 'function' ? getSystemLogsUid() : '')
    || '';
  
  if (!uid) {
    alert('請先用 LINE 登入後再儲存');
    return;
  }
  if (!rawDateStr || !timeStr || !locStr || targetGids.length === 0) {
    alert('「目標群組」、「日期」、「時間」、「地點」為必填欄位！');
    return;
  }
  
  try {
    appDiv.className = 'loading';
    statusMsg.style.display = 'block';
    statusMsg.innerText = '儲存變更中...';
    
    await fetchJson('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gid: currentGroupId,
        gameId: gameId,
        uid: uid,
        name: (currentUser && currentUser.displayName) || '',
        action: 'editGame',
        targetGids: targetGids,
        title: document.getElementById('eg-title').value.trim(),
        date: dateStr,
        dateIso: rawDateStr,
        time: timeStr,
        loc: locStr,
        fee: document.getElementById('eg-fee').value.trim(),
        tag: document.getElementById('eg-tag').value.trim(),
        limit: document.getElementById('eg-limit').value,
        backupLimit: document.getElementById('eg-backup').value,
        publish: document.getElementById('eg-publish').value,
        reminder: document.getElementById('eg-reminder').value,
        isManualEnded: !!(gamesList.find(g => g.gameId === gameId) || {}).isManualEnded,
        shuttleType: (document.getElementById('eg-shuttle-type')?.value || '').trim(),
        shuttleCount: (() => {
          const v = (document.getElementById('eg-shuttle-count')?.value || '').trim();
          return v === '' ? null : Number(v);
        })(),
        note: document.getElementById('eg-note').value.trim(),
        sections: document.getElementById('eg-multi-section-toggle').checked ? (saveEgSectionsData(), egSections) : null
      })
    }, 15000, '儲存逾時');
    
    alert('儲存成功！');
    editGameView.classList.add('hidden');
    try {
      await loadGamesLobby();
      if (currentGameDetailId === gameId) {
         renderDetail(gameId, true);
      }
    } catch (reloadErr) {
      console.error(reloadErr);
    }
  } catch(e) {
    alert(e && e.message ? e.message : '儲存失敗');
  } finally {
    appDiv.className = '';
    statusMsg.style.display = 'none';
  }
};


document.addEventListener('click', (e) => { if (activeMinusOneDodge) return; if (!e.target.closest('.btn-danger')) { document.querySelectorAll('.btn-danger').forEach(b => { if (b.dataset.dodged === 'true') { b.dataset.dodged = 'false'; b.style.transition = 'transform 1s ease'; b.style.transform = 'translate(0px, 0px)'; } }); } });

// 大廳分析邏輯
function fmtAiFilm(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  if (s < 60) return s + ' 秒';
  const m = Math.round(s / 60);
  if (m < 60) return m + ' 分';
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? h + ' 小時 ' + rest + ' 分' : h + ' 小時';
}

function buildAiUsageCard(data) {
  const card = document.createElement('div');
  card.className = 'game-card';
  card.style.marginBottom = '20px';
  card.style.border = '2px solid #0f172a';
  const users = Array.isArray(data.users) ? data.users : [];
  const rows = users.length ? users.map((u) => {
    const name = escapeHTML(u.name || '（沒有顯示名稱）');
    const avatar = (u.pictureUrl && /^https:\/\//i.test(u.pictureUrl))
      ? `<img referrerpolicy="no-referrer" alt="" src="${escapeHTML(u.pictureUrl)}" style="width:18px;height:18px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:6px;">`
      : '';
    const when = u.lastAt ? new Date(u.lastAt).toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '—';
    const device = u.device === 'phone' ? '手機' : '電腦';
    const gpu = escapeHTML(u.gpuClass || '無');
    const gpuTitle = escapeHTML(u.gpu || '');
    const film = u.videoSec || u.rangeSec || 0;
    return `<tr style="border-bottom:1px solid #eee;">
      <td style="padding:6px 8px; max-width:140px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${name}">${avatar}${name}</td>
      <td style="padding:6px 8px;">${u.uses || 0}</td>
      <td style="padding:6px 8px; color:#15803d;">${u.success || 0}</td>
      <td style="padding:6px 8px; color:#b91c1c;">${u.fail || 0}</td>
      <td style="padding:6px 8px;">${fmtAiFilm(film)}</td>
      <td style="padding:6px 8px;">${device}</td>
      <td style="padding:6px 8px;" title="${gpuTitle}">${gpu}</td>
      <td style="padding:6px 8px;">${when}</td>
    </tr>`;
  }).join('') : '<tr><td colspan="8" style="padding:12px; text-align:center; color:#888;">還沒有人用過 AI 影片分析</td></tr>';
  card.innerHTML = `
    <h3 style="margin:0 0 10px 0; color:#0f172a; text-align:center;">🎥 AI 影片分析</h3>
    <div class="detail-stats" style="margin-top:0; margin-bottom:10px;">
      <div class="stat-box" style="flex:1;"><span class="stat-label">使用次數</span><span class="stat-value">${data.starts || 0}</span></div>
      <div class="stat-box" style="flex:1;"><span class="stat-label">成功</span><span class="stat-value" style="color:#15803d;">${data.successCount || 0}</span></div>
      <div class="stat-box" style="flex:1;"><span class="stat-label">失敗</span><span class="stat-value" style="color:#b91c1c;">${data.failCount || 0}</span></div>
      <div class="stat-box" style="flex:1;"><span class="stat-label">影片長度</span><span class="stat-value">${fmtAiFilm(data.videoSec || data.rangeSec)}</span></div>
    </div>
    <div style="overflow-x:auto;">
      <table style="width:100%; border-collapse:collapse; font-size:12px;">
        <thead>
          <tr style="background:rgba(0,0,0,0.05); text-align:left;">
            <th style="padding:8px;">名稱</th>
            <th style="padding:8px;">次數</th>
            <th style="padding:8px;">成功</th>
            <th style="padding:8px;">失敗</th>
            <th style="padding:8px;">影片</th>
            <th style="padding:8px;">裝置</th>
            <th style="padding:8px;">顯卡</th>
            <th style="padding:8px;">最後使用</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p style="margin:8px 0 0; color:#64748b; font-size:12px;">只記錄使用狀況，不會上傳影片。影片長度是選取的影片本身。中途暫停不算成功或失敗。</p>
  `;
  return card;
}

// 大廳分析邏輯
if (btnLobbyStats) {
  btnLobbyStats.addEventListener('click', async () => {
    const { isSuperAdmin: effIsSuperAdmin } = (typeof getEffectiveRole === 'function') ? getEffectiveRole() : { isSuperAdmin: false };
    showAppView(statsView);
    if (statsGroupsContainer) {
      statsGroupsContainer.innerHTML = '<div style="text-align:center; padding:24px; color:#888;">讀取分析資料中...</div>';
    }
    
    try {
      const uid = (typeof getAdminRequestUid === 'function') ? getAdminRequestUid() : ((currentUser && currentUser.userId) || '');
      if (!uid) throw new Error('請先用 LINE 登入後再查看分析');
      const data = await fetchJson(`/api/admin/all_stats?uid=${encodeURIComponent(uid)}`, {}, 25000, '分析資料載入逾時');
      
      statsGroupsContainer.innerHTML = '';
      try {
        const ai = await fetchJson(`/api/admin/ai_usage?uid=${encodeURIComponent(uid)}`, {}, 20000, 'AI 使用紀錄載入逾時');
        statsGroupsContainer.appendChild(buildAiUsageCard(ai));
      } catch (aiErr) {
        const note = document.createElement('div');
        note.style.cssText = 'text-align:center; padding:8px; color:#c0392b;';
        note.textContent = aiErr && aiErr.message ? aiErr.message : 'AI 使用紀錄讀不到';
        statsGroupsContainer.appendChild(note);
      }
      
      if (data.allStats && data.allStats.length > 0) {
        let totalViews = data.totalViews || 0;
        let totalUniques = data.totalUniqueCount || 0;
        let totalTodayViews = data.todayViews || 0;
        let totalTodayUniques = data.todayUniqueCount || 0;
        
        const summaryCard = document.createElement('div');
        summaryCard.className = 'game-card';
        summaryCard.style.marginBottom = '20px';
        summaryCard.style.border = '2px solid #FF9800';
        summaryCard.innerHTML = `
          <h3 style="margin:0 0 10px 0; color:#FF9800; text-align:center;">🌟 所有群組總結</h3>
          <div class="detail-stats" style="margin-top:0; margin-bottom: 10px;">
            <div class="stat-box" style="flex:1;">
              <span class="stat-label">總觀看次數</span>
              <span class="stat-value">${totalViews}</span>
            </div>
            <div class="stat-box" style="flex:1;">
              <span class="stat-label">本日觀看次數</span>
              <span class="stat-value" style="color:#e74c3c;">${totalTodayViews}</span>
            </div>
          </div>
        `;
        
        if (data.allUsersStats && data.allUsersStats.length > 0) {
            const titleContainer = document.createElement('div');
            titleContainer.style.display = 'flex';
            titleContainer.style.justifyContent = 'space-between';
            titleContainer.style.alignItems = 'center';
            titleContainer.style.cursor = 'pointer';
            titleContainer.style.userSelect = 'none';
            titleContainer.style.padding = '18px 5px';
            titleContainer.style.margin = '10px -5px 0 -5px';
            titleContainer.style.borderTop = '1px solid #ffe0b2';
            titleContainer.style.borderRadius = '8px';

            const allUsersTitle = document.createElement('h4');
            allUsersTitle.style.margin = '0';
            allUsersTitle.style.fontSize = '14px';
            allUsersTitle.style.color = '#FF9800';
            allUsersTitle.innerText = '📊 目前所有人的點擊狀況';
            
            const toggleIcon = document.createElement('span');
            toggleIcon.innerText = '▼';
            toggleIcon.style.color = '#FF9800';
            toggleIcon.style.fontSize = '12px';
            toggleIcon.style.transition = 'transform 0.3s ease';

            titleContainer.appendChild(allUsersTitle);
            titleContainer.appendChild(toggleIcon);
            summaryCard.appendChild(titleContainer);

            const tableContainer = document.createElement('div');
            tableContainer.style.display = 'none';

            const table = document.createElement('table');
            table.style.width = '100%';
            table.style.borderCollapse = 'collapse';
            table.style.marginBottom = '15px';
            table.style.fontSize = '12px';
            
            table.innerHTML = `
              <thead>
                <tr style="background: rgba(0,0,0,0.05); text-align: left;">
                  <th style="padding: 16px 10px; border-bottom: 1px solid #ccc;">名稱</th>
                  <th id="sort-count" style="padding: 16px 10px; border-bottom: 1px solid #ccc; cursor: pointer; user-select: none;" title="點擊以排序">總點擊 ▼</th>
                  <th id="sort-time" style="padding: 16px 10px; border-bottom: 1px solid #ccc; cursor: pointer; user-select: none;" title="點擊以排序">最後點擊</th>
                </tr>
              </thead>
              <tbody>
              </tbody>
            `;
            tableContainer.appendChild(table);

            let currentSort = 'lastVisit';
            let sortDesc = true;
            let usersTableBuilt = false;

            const renderTbody = () => {
              const tbody = table.querySelector('tbody');
              const sortedData = [...data.allUsersStats].sort((a, b) => {
                if (currentSort === 'count') {
                  return sortDesc ? b.count - a.count : a.count - b.count;
                } else if (currentSort === 'lastVisit') {
                  const timeA = new Date(a.lastVisit).getTime();
                  const timeB = new Date(b.lastVisit).getTime();
                  return sortDesc ? timeB - timeA : timeA - timeB;
                }
                return 0;
              });

              const todayStr = new Date().toLocaleDateString('zh-TW');

              tbody.innerHTML = sortedData.map(u => {
                  const visitDate = new Date(u.lastVisit);
                  const isToday = visitDate.toLocaleDateString('zh-TW') === todayStr;
                  const bgStyle = isToday ? 'background: #fff8e1;' : '';
                  const safeName = escapeHTML(u.displayName || '未知');
                  const avatar = (u.pictureUrl && /^https:\/\//i.test(u.pictureUrl))
                    ? `<img referrerpolicy="no-referrer" alt="" src="${escapeHTML(u.pictureUrl)}" style="width:18px;height:18px;border-radius:50%;object-fit:cover;vertical-align:middle;margin-right:6px;flex-shrink:0;">`
                    : `<span style="display:inline-flex;width:18px;height:18px;border-radius:50%;background:#ccc;align-items:center;justify-content:center;font-size:10px;margin-right:6px;flex-shrink:0;">👤</span>`;
                  
                  return `
                  <tr style="border-bottom: 1px solid #eee; ${bgStyle}">
                    <td style="padding: 5px; max-width: 140px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${safeName}"><span style="display:inline-flex;align-items:center;">${avatar}${safeName}</span></td>
                    <td style="padding: 5px;">${u.count}</td>
                    <td style="padding: 5px;">${visitDate.toLocaleString('zh-TW', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })}</td>
                  </tr>
                  `;
              }).join('');
              
              table.querySelector('#sort-count').innerText = currentSort === 'count' ? (sortDesc ? '總點擊 ▼' : '總點擊 ▲') : '總點擊';
              table.querySelector('#sort-time').innerText = currentSort === 'lastVisit' ? (sortDesc ? '最後點擊 ▼' : '最後點擊 ▲') : '最後點擊';
            };

            table.querySelector('#sort-count').onclick = () => {
              if (currentSort === 'count') sortDesc = !sortDesc;
              else { currentSort = 'count'; sortDesc = true; }
              renderTbody();
            };

            table.querySelector('#sort-time').onclick = () => {
              if (currentSort === 'lastVisit') sortDesc = !sortDesc;
              else { currentSort = 'lastVisit'; sortDesc = true; }
              renderTbody();
            };
            summaryCard.appendChild(tableContainer);

            titleContainer.onclick = () => {
              if (tableContainer.style.display === 'none') {
                if (!usersTableBuilt) {
                  renderTbody();
                  usersTableBuilt = true;
                }
                tableContainer.style.display = 'block';
                toggleIcon.style.transform = 'rotate(180deg)';
              } else {
                tableContainer.style.display = 'none';
                toggleIcon.style.transform = 'rotate(0deg)';
              }
            };
        }
        statsGroupsContainer.appendChild(summaryCard);

        data.allStats.forEach(stat => {
          const card = document.createElement('div');
          card.className = 'game-card'; // Reuse game-card style
          card.style.marginBottom = '15px';
          if (stat.isGroupBuy) {
            card.style.border = '2px solid #10b981';
            card.style.background = '#f0fdf4';
          }
          
          // Card Header
          const header = document.createElement('div');
          header.style.borderBottom = '1px solid #eee';
          header.style.paddingBottom = '10px';
          header.style.marginBottom = '10px';
          header.style.display = 'flex';
          header.style.justifyContent = 'space-between';
          header.style.alignItems = 'center';
          
          const title = document.createElement('h3');
          title.style.margin = '0';
          title.style.color = stat.isGroupBuy ? '#047857' : '#2c3e50';
          title.innerText = stat.isGroupBuy ? (stat.groupName || '🛒 團購訪客') : (stat.groupName || stat.gid);
          
          header.appendChild(title);

          if (effIsSuperAdmin) {
            const delBtn = document.createElement('button');
            delBtn.className = 'btn btn-danger btn-square';
            delBtn.style.padding = '4px 8px';
            delBtn.style.fontSize = '12px';
            delBtn.innerText = '刪除資料';
            delBtn.onclick = async () => {
              if (confirm('確定要刪除這個群組的點擊紀錄嗎？此動作無法復原。')) {
                try {
                  const delRes = await fetch(`/api/admin/lobby_stats/${stat.gid}/delete`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ uid: currentUser.userId })
                  });
                  if (delRes.ok) {
                    alert('刪除成功');
                    btnLobbyStats.click(); // Reload stats
                  } else {
                    alert('刪除失敗');
                  }
                } catch(e) {
                  alert('刪除發生錯誤');
                }
              }
            };
            header.appendChild(delBtn);
          }

          card.appendChild(header);
          
          // Stats Row
          const statsRow = document.createElement('div');
          statsRow.className = 'detail-stats';
          statsRow.style.marginTop = '0';
          statsRow.style.marginBottom = '10px';
          
          const viewsBox = document.createElement('div');
          viewsBox.className = 'stat-box';
          viewsBox.style.flex = '1';
          viewsBox.innerHTML = `<span class="stat-label">總觀看次數</span><span class="stat-value">${stat.viewCount}</span>`;
          
          const uniqueBox = document.createElement('div');
          uniqueBox.className = 'stat-box';
          uniqueBox.style.flex = '1';
          uniqueBox.innerHTML = `<span class="stat-label">不重複觀看</span><span class="stat-value">${stat.uniqueCount}</span>`;
          
          statsRow.appendChild(viewsBox);
          statsRow.appendChild(uniqueBox);
          card.appendChild(statsRow);
          
          // Daily Stats Table
          if (stat.dailyStats && stat.dailyStats.length > 0) {
            const titleContainer = document.createElement('div');
            titleContainer.style.display = 'flex';
            titleContainer.style.justifyContent = 'space-between';
            titleContainer.style.alignItems = 'center';
            titleContainer.style.cursor = 'pointer';
            titleContainer.style.userSelect = 'none';
            titleContainer.style.padding = '18px 5px';
            titleContainer.style.margin = '10px -5px 0 -5px';
            titleContainer.style.borderRadius = '8px';

            const dailyTitle = document.createElement('h4');
            dailyTitle.style.margin = '0';
            dailyTitle.style.fontSize = '14px';
            dailyTitle.style.color = '#34495e';
            dailyTitle.innerText = '📅 每日來客狀況';
            
            const toggleIcon = document.createElement('span');
            toggleIcon.innerText = '▼';
            toggleIcon.style.color = '#34495e';
            toggleIcon.style.fontSize = '12px';
            toggleIcon.style.transition = 'transform 0.3s ease';

            titleContainer.appendChild(dailyTitle);
            titleContainer.appendChild(toggleIcon);
            card.appendChild(titleContainer);

            const tableContainer = document.createElement('div');
            tableContainer.style.display = 'none';

            const table = document.createElement('table');
            table.style.width = '100%';
            table.style.borderCollapse = 'collapse';
            table.style.marginBottom = '15px';
            table.style.fontSize = '12px';
            
            table.innerHTML = `
              <thead>
                <tr style="background: rgba(0,0,0,0.05); text-align: left;">
                  <th style="padding: 5px; border-bottom: 1px solid #ccc;">日期</th>
                  <th style="padding: 5px; border-bottom: 1px solid #ccc;">總觀看</th>
                  <th style="padding: 5px; border-bottom: 1px solid #ccc;">不重複人數</th>
                </tr>
              </thead>
              <tbody>
                ${stat.dailyStats.map(d => `
                  <tr style="border-bottom: 1px solid #eee;">
                    <td style="padding: 5px;">${d.date}</td>
                    <td style="padding: 5px;">${d.viewCount}</td>
                    <td style="padding: 5px;">${d.uniqueCount}</td>
                  </tr>
                `).join('')}
              </tbody>
            `;
            tableContainer.appendChild(table);
            card.appendChild(tableContainer);

            titleContainer.onclick = () => {
              if (tableContainer.style.display === 'none') {
                tableContainer.style.display = 'block';
                toggleIcon.style.transform = 'rotate(180deg)';
              } else {
                tableContainer.style.display = 'none';
                toggleIcon.style.transform = 'rotate(0deg)';
              }
            };
          }
          
          // Toggle Logs Button
          const toggleLogsBtn = document.createElement('button');
          toggleLogsBtn.className = 'btn-secondary';
          toggleLogsBtn.style.width = '100%';
          toggleLogsBtn.style.fontSize = '12px';
          toggleLogsBtn.style.padding = '6px';
          toggleLogsBtn.innerText = '展開訪客紀錄 ▼';
          
          // Logs Container
          const logsContainer = document.createElement('div');
          logsContainer.style.display = 'none';
          logsContainer.style.marginTop = '10px';
          logsContainer.style.maxHeight = '200px';
          logsContainer.style.overflowY = 'auto';
          logsContainer.style.borderTop = '1px solid #eee';
          logsContainer.style.paddingTop = '10px';
          
          if (stat.recentVisits && stat.recentVisits.length > 0) {
            const fallbackAvatarEl = () => {
              const fallbackImg = document.createElement('div');
              fallbackImg.style.width = '20px';
              fallbackImg.style.height = '20px';
              fallbackImg.style.borderRadius = '50%';
              fallbackImg.style.background = '#ccc';
              fallbackImg.style.marginRight = '8px';
              fallbackImg.style.flexShrink = '0';
              fallbackImg.style.display = 'flex';
              fallbackImg.style.alignItems = 'center';
              fallbackImg.style.justifyContent = 'center';
              fallbackImg.style.fontSize = '10px';
              fallbackImg.style.color = '#fff';
              fallbackImg.innerText = '👤';
              return fallbackImg;
            };
            stat.recentVisits.forEach(log => {
              const d = new Date(log.time);
              const timeStr = `${d.getMonth()+1}/${d.getDate()} ${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
              
              const item = document.createElement('div');
              item.style.display = 'flex';
              item.style.alignItems = 'center';
              item.style.padding = '6px 0';
              item.style.borderBottom = '1px solid #f9f9f9';
              
              const timeDiv = document.createElement('div');
              timeDiv.style.color = '#888';
              timeDiv.style.fontSize = '11px';
              timeDiv.style.marginRight = '10px';
              timeDiv.style.width = '65px';
              timeDiv.innerText = timeStr;
              item.appendChild(timeDiv);

              if (log.pictureUrl && /^https:\/\//i.test(log.pictureUrl)) {
                const img = document.createElement('img');
                img.alt = '';
                img.referrerPolicy = 'no-referrer';
                img.style.width = '20px';
                img.style.height = '20px';
                img.style.borderRadius = '50%';
                img.style.objectFit = 'cover';
                img.style.marginRight = '8px';
                img.style.flexShrink = '0';
                img.onerror = () => {
                  img.replaceWith(fallbackAvatarEl());
                };
                img.src = log.pictureUrl;
                item.appendChild(img);
              } else {
                item.appendChild(fallbackAvatarEl());
              }
              
              const nameDiv = document.createElement('div');
              nameDiv.style.fontWeight = '500';
              nameDiv.style.fontSize = '13px';
              nameDiv.innerText = log.displayName || '未知使用者';
              item.appendChild(nameDiv);
              
              logsContainer.appendChild(item);
            });
          } else {
            logsContainer.innerHTML = '<div style="color:#999; text-align:center; padding:10px; font-size:12px;">尚無紀錄</div>';
          }
          
          toggleLogsBtn.onclick = () => {
            if (logsContainer.style.display === 'none') {
              logsContainer.style.display = 'block';
              toggleLogsBtn.innerText = '收合訪客紀錄 ▲';
            } else {
              logsContainer.style.display = 'none';
              toggleLogsBtn.innerText = '展開訪客紀錄 ▼';
            }
          };
          
          card.appendChild(toggleLogsBtn);
          card.appendChild(logsContainer);
          statsGroupsContainer.appendChild(card);
        });
      } else {
        const empty = document.createElement('div');
        empty.style.cssText = 'text-align:center; padding:20px; color:#888;';
        empty.textContent = '目前沒有任何群組的分析資料。';
        statsGroupsContainer.appendChild(empty);
      }
      
      showAppView(statsView);
    } catch (e) {
      if (statsGroupsContainer) {
        statsGroupsContainer.innerHTML = `<div style="text-align:center; padding:24px; color:#c0392b;">${escapeHTML(e && e.message ? e.message : '無法取得分析資料')}</div>`;
      } else {
        alert(e.message);
      }
    } finally {
      revealApp();
    }
  });
}

if (btnBackStats) {
  btnBackStats.addEventListener('click', () => {
    showAppView(lobbyView);
  });
}

if (btnPartyAdmin) {
  btnPartyAdmin.addEventListener('click', () => {
    showAppView(partyAdminView);
    initSocket();
  });
}

if (btnBackParty) {
  btnBackParty.addEventListener('click', () => {
    partyAdminView.classList.add('hidden');
    renderLobby();
  });
}

if (btnSystemLogs) {
  btnSystemLogs.addEventListener('click', async () => {
    showAppView(systemLogsView);
    await loadSystemLogsView();
  });
}

function getSystemLogsUid() {
  if (typeof currentUser !== 'undefined' && currentUser && currentUser.userId) return currentUser.userId;
  try {
    const u = JSON.parse(localStorage.getItem('gb_cached_user_profile') || 'null');
    return (u && u.userId) ? u.userId : '';
  } catch (e) {
    return '';
  }
}

function getAdminRequestUid() {
  const candidates = [];
  if (typeof currentUser !== 'undefined' && currentUser && currentUser.userId) candidates.push(currentUser.userId);
  try {
    const u = JSON.parse(localStorage.getItem('gb_cached_user_profile') || 'null');
    if (u && u.userId) candidates.push(u.userId);
  } catch (e) {}
  if (lastKnownSuperAdminUid) candidates.push(lastKnownSuperAdminUid);
  const strong = candidates.find(id => id && typeof isWeakVisitUid === 'function' && !isWeakVisitUid(id));
  return strong || candidates[0] || '';
}

async function loadSystemLogsView() {
  if (systemLogsContainer) {
    systemLogsContainer.innerHTML = '<p style="text-align:center;color:#888;padding:20px;">讀取中...</p>';
  }
  try {
    const currentUid = getAdminRequestUid();
    const res = await withTimeout(fetch('/api/systemLogs?uid=' + encodeURIComponent(currentUid)), 15000, '系統 LOG 載入逾時');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data && data.error) || '無法讀取系統LOG');
    const logs = Array.isArray(data) ? data : [];
    renderSystemLogs(logs);
    showAppView(systemLogsView);
  } catch (e) {
    if (systemLogsContainer) {
      systemLogsContainer.innerHTML = `<p style="color:#c0392b;text-align:center;padding:20px;">${escapeHTML(e && e.message ? e.message : '無法讀取系統LOG')}</p>`;
    } else {
      alert(e.message);
    }
  } finally {
    revealApp();
  }
}

async function deleteSystemLogs(payload, confirmMsg) {
  if (confirmMsg && !confirm(confirmMsg)) return null;
  const currentUid = getAdminRequestUid();
  const res = await fetch('/api/systemLogs/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ uid: currentUid }, payload))
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    throw new Error(data.error || '刪除 LOG 失敗');
  }
  return data;
}

function renderSystemLogs(logs) {
  if (!systemLogsContainer) return;
  systemLogsContainer.innerHTML = '';
  if (!logs || logs.length === 0) {
    systemLogsContainer.innerHTML = '<p>目前沒有系統錯誤紀錄</p>';
    return;
  }

  const toolbar = document.createElement('div');
  toolbar.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap;';
  toolbar.innerHTML = `<span style="font-size:13px;color:#64748b;">共 ${logs.length} 筆（上限 500），最新在上</span>
    <div style="display:flex;gap:6px;flex-wrap:wrap;">
      <button type="button" id="btn-delete-old-system-logs" style="border:1px solid #fdba74;background:#fff7ed;color:#c2410c;border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer;">刪除 30 天前</button>
      <button type="button" id="btn-clear-system-logs" style="border:1px solid #fecaca;background:#fef2f2;color:#b91c1c;border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer;">清空全部</button>
      <button type="button" id="btn-copy-system-logs" style="border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:6px 10px;font-size:12px;cursor:pointer;">複製全部</button>
    </div>`;
  systemLogsContainer.appendChild(toolbar);

  const copyBtn = toolbar.querySelector('#btn-copy-system-logs');
  if (copyBtn) {
    copyBtn.onclick = () => {
      const text = logs.map(log => {
        const prod = log.producer || log.operator || '未知';
        const src = log.source ? ` [${log.source}]` : '';
        return `${log.time}${src}\n[${log.gameTitle || '未知場次'}] 產出者: ${prod}\n${log.errorMsg}`;
      }).join('\n\n');
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(() => alert('已複製全部 LOG')).catch(() => prompt('請手動複製：', text));
      } else {
        prompt('請手動複製：', text);
      }
    };
  }

  const deleteOldBtn = toolbar.querySelector('#btn-delete-old-system-logs');
  if (deleteOldBtn) {
    deleteOldBtn.onclick = async () => {
      try {
        const data = await deleteSystemLogs({ olderThanDays: 30 }, '確定刪除 30 天前的 LOG？此動作無法復原。');
        if (!data) return;
        alert(data.deleted > 0 ? `已刪除 ${data.deleted} 筆舊 LOG` : '沒有超過 30 天的 LOG');
        renderSystemLogs(data.logs || []);
      } catch (e) {
        alert(e.message || '刪除失敗');
      }
    };
  }

  const clearBtn = toolbar.querySelector('#btn-clear-system-logs');
  if (clearBtn) {
    clearBtn.onclick = async () => {
      try {
        const data = await deleteSystemLogs({ clearAll: true }, `確定清空全部 ${logs.length} 筆 LOG？此動作無法復原。`);
        if (!data) return;
        alert(`已清空 ${data.deleted} 筆 LOG`);
        renderSystemLogs(data.logs || []);
      } catch (e) {
        alert(e.message || '刪除失敗');
      }
    };
  }

  logs.forEach(log => {
    const div = document.createElement('div');
    div.style.borderBottom = '1px solid #e2e8f0';
    div.style.padding = '10px 0';

    const title = typeof escapeHTML === 'function' ? escapeHTML(log.gameTitle || '系統') : (log.gameTitle || '系統');
    const op = typeof escapeHTML === 'function' ? escapeHTML(log.operator || '') : (log.operator || '');
    const msg = typeof escapeHTML === 'function' ? escapeHTML(log.errorMsg || '') : (log.errorMsg || '');
    const time = typeof escapeHTML === 'function' ? escapeHTML(log.time || '') : (log.time || '');

    const rawProducer = log.producer || (op ? `${op}${log.uid ? ` (${log.uid})` : ''}` : '系統');
    const producer = typeof escapeHTML === 'function' ? escapeHTML(rawProducer) : rawProducer;
    const source = log.source ? (typeof escapeHTML === 'function' ? escapeHTML(log.source) : log.source) : '';
    const ip = log.ip ? (typeof escapeHTML === 'function' ? escapeHTML(log.ip) : log.ip) : '';

    let msgColor = '#b91c1c';
    if (msg.includes('第 1 次按') || msg.includes('第 1 次')) {
      msgColor = '#d97706';
    } else if (msg.includes('成功') || msg.includes('已移出名單')) {
      msgColor = '#15803d';
    }
    div.innerHTML = `
      <div style="font-size:12px; color:#64748b; display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; gap:8px;">
        <span>🕒 ${time}</span>
        <div style="display:flex; align-items:center; gap:6px;">
          ${source ? `<span style="background:#e2e8f0; color:#334155; padding:1px 6px; border-radius:4px; font-size:11px; font-weight:500;">${source}</span>` : ''}
          <button type="button" class="btn-delete-one-log" style="border:1px solid #fecaca;background:#fff;color:#b91c1c;border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;">刪除</button>
        </div>
      </div>
      <div style="font-size:13px; margin-bottom:5px; display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
        <span style="font-weight:bold; color:#0f172a; background:#f1f5f9; padding:2px 8px; border-radius:4px;">[${title}]</span>
        <span style="color:#0284c7; font-weight:bold;">👤 產出者：${producer}</span>
        ${ip ? `<span style="color:#94a3b8; font-size:11px;">(IP: ${ip})</span>` : ''}
      </div>
      <div style="color:${msgColor}; margin-top:4px; white-space:pre-wrap; word-break:break-word; user-select:text; background:#f8fafc; padding:8px 12px; border-radius:6px; font-size:13px; border-left:3px solid ${msgColor}; line-height:1.5;">${msg}</div>
    `;
    const oneDelBtn = div.querySelector('.btn-delete-one-log');
    if (oneDelBtn) {
      oneDelBtn.onclick = async () => {
        try {
          const data = await deleteSystemLogs({ ids: [log.id] }, '確定刪除這筆 LOG？');
          if (!data) return;
          renderSystemLogs(data.logs || []);
        } catch (e) {
          alert(e.message || '刪除失敗');
        }
      };
    }
    systemLogsContainer.appendChild(div);
  });
}

if (btnBackLogs) {
  btnBackLogs.addEventListener('click', () => {
    showAppView(lobbyView);
  });
}

// --- Easter Egg Interaction ---
let piggyMoveInterval = null;
let piggyOverlay = null;
let piggyStartTime = 0;

function createPiggyOverlay() {
  if (piggyOverlay) return;
  piggyOverlay = document.createElement('div');
  piggyOverlay.style.position = 'fixed';
  piggyOverlay.style.top = '0';
  piggyOverlay.style.left = '0';
  piggyOverlay.style.width = '100vw';
  piggyOverlay.style.height = '100vh';
  piggyOverlay.style.zIndex = '9998';
  piggyOverlay.style.backgroundColor = 'rgba(0, 0, 0, 0.15)'; // slight dimming to show focus mode
  document.body.appendChild(piggyOverlay);
}

function removePiggyOverlay() {
  if (piggyOverlay) {
    piggyOverlay.remove();
    piggyOverlay = null;
  }
}

function movePiggyRandomly() {
  // Speed is much faster (duration multiplied by 0.56)
  const duration = Math.max(0.2, (piggyBaseSpeed - (piggyClicks * 0.6)) * 0.56);
  piggyIcon.style.transition = `left ${duration}s linear, top ${duration}s linear`;
  
  const maxX = window.innerWidth - 60;
  const maxY = window.innerHeight - 60;
  const nextX = Math.max(0, Math.random() * maxX);
  const nextY = Math.max(0, Math.random() * maxY);
  
  const currentLeft = parseFloat(piggyIcon.style.left) || 0;
  if (nextX < currentLeft) {
    piggyIcon.style.setProperty('--face-dir', '1');
  } else {
    piggyIcon.style.setProperty('--face-dir', '-1');
  }
  
  piggyIcon.style.left = nextX + 'px';
  piggyIcon.style.top = nextY + 'px';
}

function renderLeaderboard(leaderboardData, quota) {
  const listEl = document.getElementById('ee-leaderboard-list');
  if (!listEl) return;
  listEl.innerHTML = '';
  
  leaderboardData.forEach((user, index) => {
    const rank = index + 1;
    let rankHtml = `<div class="ee-leaderboard-rank">${rank}</div>`;
    
    // Add crown for those within the quota
    let crownHtml = '';
    if (rank <= quota) {
      if (rank === 1) crownHtml = '<span class="ee-crown">🥇</span>';
      else if (rank === 2) crownHtml = '<span class="ee-crown">🥈</span>';
      else if (rank === 3) crownHtml = '<span class="ee-crown">🥉</span>';
      else crownHtml = '<span class="ee-crown">👑</span>';
    }

    const timeInSeconds = (!user.timeTaken || user.timeTaken === Infinity) 
      ? '-- s' 
      : (user.timeTaken / 1000).toFixed(2) + ' s';
      
    const isMe = user.uid === currentUser.userId;
    const nameColor = isMe ? '#E91E63' : '#333';
    
    const li = document.createElement('li');
    li.className = `ee-leaderboard-item rank-${rank}`;
    li.innerHTML = `
      ${rankHtml}
      <div class="ee-leaderboard-name" style="color: ${nameColor};">${crownHtml}${user.name} ${isMe ? '(你)' : ''}</div>
      <div class="ee-leaderboard-time">${timeInSeconds}</div>
    `;
    listEl.appendChild(li);
  });
}

// --- Admin Easter Egg View ---
function formatEvilShotTime(ts) {
  const d = new Date(Number(ts));
  if (isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('zh-TW', {
      timeZone: 'Asia/Taipei',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).format(d);
  } catch (e) {
    return '';
  }
}

function renderEvilSantaHit(settings) {
  if (!eeEvilHit) return;
  const data = settings || {};
  const players = Array.isArray(data.christmasPlayers) ? data.christmasPlayers : [];
  const stock = data.christmasStock || { tea: 5, grip: 10 };
  const teaUsed = players.filter(player => player.prize === 'tea').length;
  const gripUsed = players.filter(player => player.prize === 'grip').length;
  const lines = [
    `剩餘珍奶 ${Math.max(0, (stock.tea || 0) - teaUsed)} / ${stock.tea || 0}`,
    `剩餘握把布 ${Math.max(0, (stock.grip || 0) - gripUsed)} / ${stock.grip || 0}`
  ];
  if (!players.length) lines.push('還沒有人遊玩');
  players.forEach((player) => {
    const prize = player.prize === 'tea' ? '抽中珍奶' : (player.prize === 'grip' ? '抽中握把布' : (player.bossDismissed ? '已離開' : '尚未抽獎'));
    const when = formatEvilShotTime(player.prizeAt || player.updatedAt);
    lines.push(`${player.name || '訪客'}　擊落 ${player.kills || 0}/3　${prize}${when ? '　' + when : ''}`);
  });
  eeEvilHit.textContent = lines.join('\n');
  eeEvilHit.style.whiteSpace = 'pre-line';
}

function showEvilToast(text) {
  let toast = document.getElementById('xm-evil-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'xm-evil-toast';
    toast.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:10020;background:#1a1210;color:#fff;padding:12px 18px;border-radius:12px;font-weight:700;pointer-events:none;';
    document.body.appendChild(toast);
  }
  toast.textContent = text;
  toast.style.display = 'block';
  clearTimeout(showEvilToast._timer);
  showEvilToast._timer = setTimeout(() => { toast.style.display = 'none'; }, 2200);
}

function removeEvilSanta() {
  const el = document.getElementById('xm-evil-santa');
  if (el) el.remove();
}

function easterStatusUrl() {
  const uid = (currentUser && currentUser.userId) || '';
  return '/api/easter_egg/status' + (uid ? ('?uid=' + encodeURIComponent(uid)) : '');
}

function closeBoss() {
  const boss = document.getElementById('xm-boss');
  if (boss) boss.remove();
}

function dismissBoss() {
  const boss = document.getElementById('xm-boss');
  if (boss && boss.dataset.waitConfirm === '1') {
    closeBoss();
    return;
  }
  myBossDismissed = true;
  closeBoss();
  removeEvilSanta();
  const uid = (currentUser && currentUser.userId) || (typeof getOrCreateGuestUid === 'function' ? getOrCreateGuestUid() : 'U_GUEST');
  const name = (currentUser && currentUser.displayName) || '訪客';
  fetch('/api/easter_egg/evil_santa', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid, name, action: 'dismiss' })
  }).catch(() => {});
}

function openBoss(showGifts) {
  if (myEvilPrize) return;
  removeEvilSanta();
  if (document.getElementById('xm-boss')) {
    if (showGifts) revealBossGifts();
    return;
  }
  bossHp = showGifts ? 0 : 50;
  const overlay = document.createElement('div');
  overlay.id = 'xm-boss';
  overlay.className = 'xm-boss';
  overlay.innerHTML = '<button type="button" class="xm-boss-close" id="xm-boss-close" aria-label="關閉">×</button><div class="xm-boss-hp"><div class="xm-boss-hp-fill"></div></div><button type="button" class="xm-boss-santa" id="xm-boss-santa"><svg viewBox="0 0 220 280"><use href="#xm-evil-shape"/></svg><svg class="xm-boss-wounds" viewBox="0 0 220 280"><g class="xm-wound xm-wound-1"><path d="M68 122l18 8M74 130l12-5" stroke="#6B1424" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M86 206l16-7" stroke="#3F0D18" stroke-width="3" fill="none" stroke-linecap="round"/></g><g class="xm-wound xm-wound-2"><path d="M64 168l78 34" stroke="#3F0D18" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M68 164l74 32" stroke="#F8FAFC" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M74 106l24 14" stroke="#F8FAFC" stroke-width="2.2" fill="none" stroke-linecap="round"/></g><g class="xm-wound xm-wound-3"><path d="M118 208c12 8 22 2 16-8-8 6-16 8-16 8z" fill="#5C1220"/><path d="M122 204l16 8" stroke="#F8FAFC" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M96 146l26 14M102 158l18-8" stroke="#4A1020" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M146 126l14 8M150 134l8-6" stroke="#6B1424" stroke-width="3" fill="none" stroke-linecap="round"/></g></svg></button><div class="xm-boss-defeat" id="xm-boss-defeat" hidden><p class="xm-boss-defeat-title">戰敗</p><svg viewBox="0 0 220 280"><use href="#xm-evil-down"/></svg></div><div class="xm-boss-prize" id="xm-boss-prize" hidden><div class="xm-gift-box is-drawing" id="xm-boss-giftbox"></div><p id="xm-boss-prize-name"></p><button type="button" class="xm-boss-confirm" id="xm-boss-confirm" hidden>確認</button></div>';
  document.body.appendChild(overlay);
  const bossSanta = document.getElementById('xm-boss-santa');
  bossSanta.addEventListener('click', onBossClick);
  bossSanta.addEventListener('animationend', (event) => {
    if (event.animationName === 'xm-boss-flinch') bossSanta.classList.remove('is-hit');
  });
  document.getElementById('xm-boss-confirm').addEventListener('click', closeBoss);
  document.getElementById('xm-boss-close').addEventListener('click', dismissBoss);
  if (showGifts) revealBossGifts();
}

function showBossDefeat() {
  const boss = document.getElementById('xm-boss');
  if (!boss || boss.dataset.finale) return;
  boss.dataset.finale = 'defeat';
  const santa = document.getElementById('xm-boss-santa');
  const defeat = document.getElementById('xm-boss-defeat');
  const fill = boss.querySelector('.xm-boss-hp-fill');
  if (fill) fill.style.width = '0%';
  if (santa) santa.hidden = true;
  if (defeat) defeat.hidden = false;
  setTimeout(revealBossGifts, 1800);
}

function revealBossGifts() {
  const boss = document.getElementById('xm-boss');
  if (!boss || boss.dataset.finale === 'prize') return;
  boss.dataset.finale = 'prize';
  const santa = document.getElementById('xm-boss-santa');
  const defeat = document.getElementById('xm-boss-defeat');
  const hp = boss.querySelector('.xm-boss-hp');
  const prize = document.getElementById('xm-boss-prize');
  if (santa) santa.hidden = true;
  if (defeat) defeat.hidden = true;
  if (hp) hp.hidden = true;
  if (prize) prize.hidden = false;
  drawChristmasGift();
}

function showPrizeResult(text) {
  const box = document.getElementById('xm-boss-giftbox');
  const name = document.getElementById('xm-boss-prize-name');
  const confirmBtn = document.getElementById('xm-boss-confirm');
  const boss = document.getElementById('xm-boss');
  if (box) {
    box.classList.remove('is-drawing');
    box.classList.add('is-open');
  }
  if (name) name.textContent = text;
  if (confirmBtn) confirmBtn.hidden = false;
  if (boss) boss.dataset.waitConfirm = '1';
}

function onBossClick() {
  if (bossHp <= 0) return;
  bossHp -= 1;
  const santa = document.getElementById('xm-boss-santa');
  if (santa) {
    santa.classList.remove('is-hit');
    void santa.offsetWidth;
    santa.classList.add('is-hit');
    const spark = document.createElement('span');
    spark.className = 'xm-boss-spark';
    spark.textContent = '✦';
    const rect = santa.getBoundingClientRect();
    spark.style.left = (rect.left + rect.width * (0.3 + Math.random() * 0.4)) + 'px';
    spark.style.top = (rect.top + rect.height * (0.22 + Math.random() * 0.4)) + 'px';
    document.body.appendChild(spark);
    setTimeout(() => spark.remove(), 500);
    santa.classList.toggle('is-cut', bossHp <= 35);
    santa.classList.toggle('is-scar', bossHp <= 20);
    santa.classList.toggle('is-torn', bossHp <= 8);
  }
  const fill = document.querySelector('#xm-boss .xm-boss-hp-fill');
  if (fill) fill.style.width = ((bossHp / 50) * 100) + '%';
  if (bossHp > 0) return;
  myBossCleared = true;
  showBossDefeat();
  const uid = (currentUser && currentUser.userId) || (typeof getOrCreateGuestUid === 'function' ? getOrCreateGuestUid() : 'U_GUEST');
  const name = (currentUser && currentUser.displayName) || '訪客';
  fetch('/api/easter_egg/evil_santa', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid, name, action: 'boss' })
  }).catch(() => {});
}

async function drawChristmasGift() {
  if (drawChristmasGift._busy) return;
  drawChristmasGift._busy = true;
  const uid = (currentUser && currentUser.userId) || (typeof getOrCreateGuestUid === 'function' ? getOrCreateGuestUid() : 'U_GUEST');
  const name = (currentUser && currentUser.displayName) || '訪客';
  try {
    const res = await fetch('/api/easter_egg/evil_santa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid, name, action: 'prize' })
    });
    const data = await res.json();
    if (data.success && data.prize) {
      myEvilPrize = data.prize;
      showPrizeResult(data.prize === 'tea' ? '珍奶一杯\n打球時可以領取' : '握把布一條\n打球時可以領取');
      return;
    }
    if (data.alreadyPrize && data.prize) {
      myEvilPrize = data.prize;
      showPrizeResult(data.prize === 'tea' ? '你已經抽中珍奶' : '你已經抽中握把布');
      return;
    }
    showPrizeResult(data.message || '禮物已發完');
  } catch (e) {
    showPrizeResult('網路不穩，請再打開一次');
    drawChristmasGift._busy = false;
  }
}

function bindEvilSanta(el) {
  if (!el || el.dataset.bound === '1') return;
  el.dataset.bound = '1';
  el.addEventListener('click', onEvilSantaClick);
  el.addEventListener('animationstart', onEvilWaveStart);
  el.addEventListener('animationiteration', onEvilWaveStart);
}

function findEvilSanta() {
  return document.querySelector('span.xm-runner.xm-evil');
}

function armEvilPass(el, wait) {
  const key = wait === 0 ? '_arm0' : '_arm20';
  clearTimeout(el[key]);
  el[key] = setTimeout(() => {
    if (!el.isConnected) return;
    if (myEvilPrize || myBossDismissed || myEvilKills >= 3 || myBossCleared) {
      el.remove();
      return;
    }
    el.dataset.shot = '';
    el.classList.remove('xm-evil-hit');
    el.classList.add('xm-evil-live');
    clearTimeout(el._liveTimer);
    el._liveTimer = setTimeout(() => el.classList.remove('xm-evil-live'), 7600);
  }, wait);
}

function onEvilWaveStart(event) {
  if (!event || event.animationName !== 'xm-pass-both') return;
  const el = event.currentTarget;
  if (!el || !el.classList.contains('xm-evil')) return;
  armEvilPass(el, 0);
  armEvilPass(el, 20000);
}

function showEvilShot(el) {
  const rect = el.getBoundingClientRect();
  const ghost = document.createElement('span');
  ghost.className = 'xm-evil-ghost';
  ghost.innerHTML = el.innerHTML;
  ghost.style.left = rect.left + 'px';
  ghost.style.top = rect.top + 'px';
  ghost.style.width = Math.max(rect.width, 120) + 'px';
  document.body.appendChild(ghost);
  el.classList.add('xm-evil-hit');
  el.classList.remove('xm-evil-live');
  setTimeout(() => ghost.remove(), 1300);
}

function maybeSpawnEvilSanta() {
  const existing = findEvilSanta();
  const finished = myEvilPrize || myBossDismissed || myEvilKills >= 3 || myBossCleared;
  if (!christmasEventOn || finished) {
    if (existing) existing.remove();
    if (christmasEventOn && !myBossDismissed && myEvilKills >= 3 && !myEvilPrize) openBoss(myBossCleared);
    return;
  }
  let el = existing;
  if (!el) {
    el = document.createElement('span');
    el.id = 'xm-evil-santa';
    el.className = 'xm-runner xm-evil';
    el.style.setProperty('--y', '27%');
    el.style.setProperty('--w', '108px');
    el.style.setProperty('--dur', '20s');
    el.style.setProperty('--delay', '20.35s');
    el.innerHTML = '<svg viewBox="0 0 220 280"><use href="#xm-evil-shape"/></svg>';
    const scene = document.querySelector('.xm-scene') || document.body;
    scene.appendChild(el);
  }
  bindEvilSanta(el);
}

async function onEvilSantaClick(event) {
  event.preventDefault();
  event.stopPropagation();
  const el = event.currentTarget;
  if (!el || el.dataset.shot === '1' || myEvilPrize) return;
  if (!el.classList.contains('xm-evil-live')) return;
  el.dataset.shot = '1';
  showEvilShot(el);
  const uid = (currentUser && currentUser.userId) || (typeof getOrCreateGuestUid === 'function' ? getOrCreateGuestUid() : 'U_GUEST');
  const name = (currentUser && currentUser.displayName) || '訪客';
  try {
    const res = await fetch('/api/easter_egg/evil_santa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid, name, action: 'kill' })
    });
    const data = await res.json();
    if (data.alreadyPrize) {
      myEvilPrize = data.prize;
      el.remove();
      showEvilToast('你已經領過禮物');
      return;
    }
    if (data.success) {
      myEvilKills = data.kills || myEvilKills;
      showEvilToast('擊落');
      if (data.boss) {
        setTimeout(() => {
          el.remove();
          openBoss();
        }, 900);
      }
      return;
    }
    el.dataset.shot = '';
    el.classList.remove('xm-evil-hit');
    showEvilToast(data.message || '現在還不能擊落');
  } catch (e) {
    el.dataset.shot = '';
    el.classList.remove('xm-evil-hit');
  }
}

function applyEasterStatus(data) {
  const eeData = data || {};
  easterEggEnabled = !!eeData.enabled;
  if (eeData.activeGame) easterEggActiveGame = eeData.activeGame;
  if (typeof eeData.christmasEvent === 'boolean') christmasEventOn = eeData.christmasEvent;
  else christmasEventOn = document.documentElement.classList.contains('christmas');
  myEvilKills = Number(eeData.myKills) || 0;
  myEvilPrize = eeData.myPrize || null;
  myBossCleared = !!eeData.bossCleared;
  myBossDismissed = !!eeData.bossDismissed;
  const waitingBoss = document.getElementById('xm-boss');
  if (myEvilPrize && !(waitingBoss && waitingBoss.dataset.waitConfirm === '1')) closeBoss();
  maybeSpawnEvilSanta();
}

async function refreshChristmasHunt() {
  try {
    const res = await fetch(easterStatusUrl());
    if (res.ok) {
      applyEasterStatus(await res.json());
      return;
    }
  } catch (e) {}
  maybeSpawnEvilSanta();
}

function startChristmasWaveClock() {
  if (window.__xmEvilArmed) return;
  window.__xmEvilArmed = true;
  maybeSpawnEvilSanta();
  const markSecondWave = () => {
    evilWaveCount = Math.max(evilWaveCount, 2);
    try { sessionStorage.setItem('xmEvilWaves', String(evilWaveCount)); } catch (e) {}
    refreshChristmasHunt();
  };
  if (evilWaveCount >= 2) markSecondWave();
  else setTimeout(markSecondWave, 20000);
  setInterval(refreshChristmasHunt, 8000);
}

function fillEasterEggSettingsForm(data) {
  const settings = data || {};
  if (eeEnabledCheckbox) eeEnabledCheckbox.checked = !!settings.enabled;
  if (eeMessageInput) eeMessageInput.value = settings.message || '';
  if (eeQuotaInput) eeQuotaInput.value = (typeof settings.quota === 'number' ? settings.quota : 3);
  if (eeActiveGameSelect && settings.activeGame) {
    eeActiveGameSelect.value = settings.activeGame;
  }
  if (eeChristmasCheckbox) eeChristmasCheckbox.checked = !!settings.christmasEvent;
  if (eeTeaStock) eeTeaStock.value = settings.christmasStock && settings.christmasStock.tea != null ? settings.christmasStock.tea : 5;
  if (eeGripStock) eeGripStock.value = settings.christmasStock && settings.christmasStock.grip != null ? settings.christmasStock.grip : 10;
  renderEvilSantaHit(settings);

  const isBulletHell = eeActiveGameSelect && eeActiveGameSelect.value === 'bullet_hell';
  const listData = isBulletHell ? (settings.bulletHellLeaderboard || []) : (settings.winners || []);
  const rows = Array.isArray(listData) ? listData : [];
  if (eeWinnersCount) eeWinnersCount.innerText = String(rows.length);
  if (eeWinnersList) {
    eeWinnersList.innerHTML = '';
    rows.forEach((w, index) => {
      const li = document.createElement('li');
      const name = (w && typeof w === 'object') ? (w.name || 'Unknown') : String(w || 'Unknown');
      if (isBulletHell && w && typeof w === 'object') {
        li.innerText = `${index + 1}. ${name} - ${w.survivalTime || 0} 秒`;
      } else {
        li.innerText = `${index + 1}. ${name}`;
      }
      eeWinnersList.appendChild(li);
    });
  }
}

async function openEasterEggSettings() {
  showAppView(easterEggSettingsView);
  if (eeWinnersList) {
    eeWinnersList.innerHTML = '<li style="color:#888;">讀取中...</li>';
  }
  try {
    const uid = (typeof getSystemLogsUid === 'function') ? getSystemLogsUid() : ((currentUser && currentUser.userId) || '');
    const res = await withTimeout(
      fetch(`/api/admin/easter_egg?uid=${encodeURIComponent(uid)}`),
      12000,
      '彩蛋設定載入逾時'
    );
    if (!res.ok) throw new Error('無法載入彩蛋設定');
    const data = await res.json();
    fillEasterEggSettingsForm(data);
  } catch (e) {
    if (eeWinnersList) {
      eeWinnersList.innerHTML = `<li style="color:#c0392b;">${escapeHTML(e && e.message ? e.message : '無法載入彩蛋設定')}</li>`;
    } else {
      alert(e && e.message ? e.message : '無法載入彩蛋設定');
    }
  } finally {
    revealApp();
  }
}

if (btnEasterEgg) {
  btnEasterEgg.addEventListener('click', () => {
    openEasterEggSettings();
  });

  // Removed old duplicate dropdown listener

  if (btnOpenRoom) {
    btnOpenRoom.addEventListener('click', async () => {
      const type = roomGameType.value;
      const gameType = (type === 'pinball_uphill') ? 'pinball' : type;
      const mode = (type === 'pinball_uphill') ? 'uphill' : 'downhill';
      
      // If Lottery, we pre-fill the pool from our local admin pool
      if (type === 'lottery' && lotteryAdminPool.length > 0) {
        // We can just open the room first, then hit setup if needed. 
        // But let's just let the server open it, then we hit setup.
      }
      
      try {
        const res = await fetch('/api/admin/room/open', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: currentUser.userId, gameType: gameType, mode: mode })
        });
        const data = await res.json();
        if (!data.success) alert(data.error);
        else {
          const modeSelect = document.getElementById('pinball-mode-select');
          if (modeSelect) modeSelect.value = mode;

          if (type === 'lottery' && lotteryAdminPool.length > 0) {
            // Also hit setup to push pool
            await fetch('/api/admin/lottery/setup', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ uid: currentUser.userId, pool: lotteryAdminPool })
            });
          }
          alert('大廳已開啟！');
          hasEnteredParty = true;
          updateUnifiedRoomUI();
          if (type === 'survival' && typeof btnJoinRoom !== 'undefined' && btnJoinRoom) {
            btnJoinRoom.click();
          }
        }
      } catch(e) { console.error(e); }
    });
  }
  
  if (btnCloseRoom) {
    btnCloseRoom.addEventListener('click', async () => {
      if (!confirm('確定要關閉房間並返回嗎？')) return;
      if (globalIsSuperAdmin) {
        try {
          await fetch('/api/admin/room/close', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ uid: currentUser.userId })
          });
        } catch(e) { console.error(e); }
      } else {
        hasEnteredParty = false;
        unifiedRoomOverlay.classList.add('hidden');
        socket.emit('leave_room');
        
        // Clean up pinball engines and timers locally since we won't receive the 'idle' state from server
        if (typeof destroyEngine === 'function') destroyEngine();
        if (window.pinballTimerInterval) clearInterval(window.pinballTimerInterval);
        if (window.pinballSyncInterval) clearInterval(window.pinballSyncInterval);
        window.pinballRaceStarted = false;
        window._pbSyncLoopRunning = false;
        window._pbSyncTargets = {};
        const countdownEl = document.getElementById('pinball-countdown');
        if (countdownEl && countdownEl.timer) {
          clearInterval(countdownEl.timer);
          countdownEl.timer = null;
        }
        
        // Update UI so they can re-enter if they want
        if (typeof updateUnifiedRoomUI === 'function') {
          updateUnifiedRoomUI();
        }
      }
    });
  }

  // --- Admin Panel Drag & Drop ---
  if (roomAdminHeader) {
    let isDraggingAdmin = false;
    let adminDragStartX, adminDragStartY;
    let adminStartLeft, adminStartTop;

    roomAdminHeader.addEventListener('mousedown', (e) => {
      isDraggingAdmin = true;
      adminDragStartX = e.clientX;
      adminDragStartY = e.clientY;
      const rect = roomAdminPanel.getBoundingClientRect();
      adminStartLeft = rect.left;
      adminStartTop = rect.top;
      roomAdminPanel.style.right = 'auto'; // Switch to left/top positioning
      roomAdminPanel.style.left = adminStartLeft + 'px';
      roomAdminPanel.style.top = adminStartTop + 'px';
      roomAdminPanel.style.bottom = 'auto';
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDraggingAdmin) return;
      const dx = e.clientX - adminDragStartX;
      const dy = e.clientY - adminDragStartY;
      roomAdminPanel.style.left = (adminStartLeft + dx) + 'px';
      roomAdminPanel.style.top = (adminStartTop + dy) + 'px';
    });

    window.addEventListener('mouseup', () => {
      isDraggingAdmin = false;
    });
    
    // Touch support for dragging
    roomAdminHeader.addEventListener('touchstart', (e) => {
      isDraggingAdmin = true;
      const touch = e.touches[0];
      adminDragStartX = touch.clientX;
      adminDragStartY = touch.clientY;
      const rect = roomAdminPanel.getBoundingClientRect();
      adminStartLeft = rect.left;
      adminStartTop = rect.top;
      roomAdminPanel.style.right = 'auto';
      roomAdminPanel.style.left = adminStartLeft + 'px';
      roomAdminPanel.style.top = adminStartTop + 'px';
    });

    window.addEventListener('touchmove', (e) => {
      if (!isDraggingAdmin) return;
      const touch = e.touches[0];
      const dx = touch.clientX - adminDragStartX;
      const dy = touch.clientY - adminDragStartY;
      roomAdminPanel.style.left = (adminStartLeft + dx) + 'px';
      roomAdminPanel.style.top = (adminStartTop + dy) + 'px';
    });

    window.addEventListener('touchend', () => {
      isDraggingAdmin = false;
    });
  }

  if (btnToggleAdminPanel) {
    btnToggleAdminPanel.addEventListener('click', () => {
      roomAdminPanel.classList.toggle('hidden');
    });
  }

  if (btnMinimizeAdminPanel) {
    btnMinimizeAdminPanel.addEventListener('click', () => {
      const body = document.getElementById('room-admin-body');
      if (body.style.display === 'none') {
        body.style.display = 'flex';
        btnMinimizeAdminPanel.innerText = '—';
      } else {
        body.style.display = 'none';
        btnMinimizeAdminPanel.innerText = '口';
      }
    });
  }

  const btnBhAdminPlay = document.getElementById('btn-bh-admin-play');
  const btnBhAdminStop = document.getElementById('btn-bh-admin-stop');
  if (btnBhAdminPlay) {
    btnBhAdminPlay.addEventListener('click', async () => {
      // First update win condition
      await fetch('/api/admin/party/start', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ 
          uid: currentUser.userId, 
          winCondition: { 
            type: partyWinType ? partyWinType.value : 'time', 
            value: partyWinValue ? (parseInt(partyWinValue.value, 10)||15) : 15 
          } 
        })
      });
      // Then start play
      await fetch('/api/admin/party/play', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ uid: currentUser.userId })
      });
    });
  }
  if (btnBhAdminStop) {
    btnBhAdminStop.addEventListener('click', async () => {
      await fetch('/api/admin/room/close', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ uid: currentUser.userId })
      });
    });
  }

  if (btnBackEasterEgg) {
    btnBackEasterEgg.addEventListener('click', () => {
      showAppView(lobbyView);
      renderLobby();
    });
  }
}

if (btnSaveEasterEgg) {
  btnSaveEasterEgg.addEventListener('click', async () => {
    btnSaveEasterEgg.disabled = true;
    try {
      const uid = (typeof getSystemLogsUid === 'function' ? getSystemLogsUid() : (currentUser && currentUser.userId)) || '';
      if (!uid) throw new Error('請先用 LINE 登入後再儲存');
      const quota = parseInt(eeQuotaInput && eeQuotaInput.value, 10);
      await fetchJson('/api/admin/easter_egg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: uid,
          settings: {
            enabled: !!(eeEnabledCheckbox && eeEnabledCheckbox.checked),
            message: eeMessageInput ? eeMessageInput.value : '',
            quota: Number.isFinite(quota) && quota > 0 ? quota : 3,
            activeGame: eeActiveGameSelect ? eeActiveGameSelect.value : 'piggy_run',
            christmasEvent: !!(eeChristmasCheckbox && eeChristmasCheckbox.checked),
            christmasStock: {
              tea: Math.max(0, parseInt(eeTeaStock && eeTeaStock.value, 10) || 0),
              grip: Math.max(0, parseInt(eeGripStock && eeGripStock.value, 10) || 0)
            }
          }
        })
      }, 12000, '彩蛋設定儲存逾時');
      alert('儲存成功');
      easterEggEnabled = !!(eeEnabledCheckbox && eeEnabledCheckbox.checked);
      easterEggActiveGame = eeActiveGameSelect ? eeActiveGameSelect.value : 'piggy_run';
      christmasEventOn = !!(eeChristmasCheckbox && eeChristmasCheckbox.checked);
      maybeSpawnEvilSanta();
      renderLobby();
    } catch(e) {
      alert(e && e.message ? e.message : '儲存失敗');
    }
    btnSaveEasterEgg.disabled = false;
  });
}

const btnClearChristmas = document.getElementById('btn-clear-christmas');
if (btnClearChristmas) {
  btnClearChristmas.addEventListener('click', async () => {
    if (!confirm('確定要清除聖誕節活動的擊落與抽獎紀錄？')) return;
    try {
      const res = await fetch('/api/admin/easter_egg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: (typeof getSystemLogsUid === 'function' ? getSystemLogsUid() : (currentUser && currentUser.userId)) || '',
          settings: { evilSantaFirstHit: null, christmasPlayers: [] }
        })
      });
      if (!res.ok) throw new Error('清除失敗');
      myEvilKills = 0;
      myEvilPrize = null;
      myBossCleared = false;
      myBossDismissed = false;
      bossHp = 50;
      closeBoss();
      renderEvilSantaHit({ christmasPlayers: [], christmasStock: { tea: parseInt(eeTeaStock && eeTeaStock.value, 10) || 0, grip: parseInt(eeGripStock && eeGripStock.value, 10) || 0 } });
      maybeSpawnEvilSanta();
      alert('已清除聖誕節紀錄');
    } catch (e) {
      alert('清除失敗');
    }
  });
}

if (btnClearWinners) {
  btnClearWinners.addEventListener('click', async () => {
    if (!confirm('確定要清除獲獎名單和邪惡聖誕老人擊落紀錄？')) return;
    try {
      const isBulletHell = eeActiveGameSelect && eeActiveGameSelect.value === 'bullet_hell';
      const settingsPayload = isBulletHell ? { bulletHellLeaderboard: [], evilSantaFirstHit: null, christmasPlayers: [] } : { winners: [], evilSantaFirstHit: null, christmasPlayers: [] };
      
      const res = await fetch('/api/admin/easter_egg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: (typeof getSystemLogsUid === 'function' ? getSystemLogsUid() : (currentUser && currentUser.userId)) || '',
          settings: settingsPayload
        })
      });
      if (res.ok) {
        eeWinnersCount.innerText = 0;
        eeWinnersList.innerHTML = '';
        evilSantaDown = false;
        myEvilKills = 0;
        myEvilPrize = null;
        myBossCleared = false;
        myBossDismissed = false;
        bossHp = 50;
        closeBoss();
        renderEvilSantaHit({ christmasPlayers: [], christmasStock: { tea: parseInt(eeTeaStock && eeTeaStock.value, 10) || 0, grip: parseInt(eeGripStock && eeGripStock.value, 10) || 0 } });
        maybeSpawnEvilSanta();
        alert('已清除名單');
      }
    } catch(e) { alert('清除失敗'); }
  });
}

if (piggyIcon) {
  piggyIcon.style.cursor = 'pointer'; // Ensure it looks clickable
  piggyIcon.addEventListener('click', async (e) => {
    if (!easterEggEnabled) {
      if (!piggyRunning) {
        piggyRunning = true;
        document.body.appendChild(piggyIcon);
        piggyIcon.classList.add('piggy-running');
        const rect = piggyIcon.getBoundingClientRect();
        piggyIcon.style.left = rect.left + 'px';
        piggyIcon.style.top = rect.top + 'px';
        
        movePiggyRandomly();
        const newIntervalMs = Math.max(200, piggyBaseSpeed * 0.56 * 1000);
        piggyMoveInterval = setInterval(movePiggyRandomly, newIntervalMs);
      } else {
        clearInterval(piggyMoveInterval);
        movePiggyRandomly();
        const newIntervalMs = Math.max(200, piggyBaseSpeed * 0.56 * 1000);
        piggyMoveInterval = setInterval(movePiggyRandomly, newIntervalMs);
      }
      return;
    }
    
    if (easterEggActiveGame === 'bullet_hell') {
      startBulletHell();
      return;
    }
    
    if (easterEggActiveGame === 'party_mode') {
      joinPartyLobby();
      if (partyJoinContainer) partyJoinContainer.classList.add('hidden');
      return;
    }
    
    piggyClicks++;
    
    if (!piggyRunning) {
      piggyRunning = true;
      piggyStartTime = Date.now(); // Start timer
      createPiggyOverlay(); // Block other clicks
      
      // Move to body to escape stacking context of .view so z-index works
      document.body.appendChild(piggyIcon);
      
      piggyIcon.classList.add('piggy-running');
      const rect = piggyIcon.getBoundingClientRect();
      piggyIcon.style.left = rect.left + 'px';
      piggyIcon.style.top = rect.top + 'px';
      
      movePiggyRandomly();
      const newIntervalMs = Math.max(200, (piggyBaseSpeed - (piggyClicks * 0.6)) * 0.56 * 1000);
      piggyMoveInterval = setInterval(movePiggyRandomly, newIntervalMs);
    } else {
      clearInterval(piggyMoveInterval);
      movePiggyRandomly();
      const newIntervalMs = Math.max(200, (piggyBaseSpeed - (piggyClicks * 0.6)) * 0.56 * 1000);
      piggyMoveInterval = setInterval(movePiggyRandomly, newIntervalMs);
    }
    
    if (piggyClicks >= 5) {
      const timeTaken = Date.now() - piggyStartTime; // Calculate time taken
      try {
        const res = await fetch('/api/easter_egg/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: currentUser.userId, name: currentUser.displayName, timeTaken })
        });
        const data = await res.json();
        if (data.success) {
          triggerConfetti();
          const easterEggMsg = document.getElementById('easter-egg-msg');
          if (easterEggMsg) easterEggMsg.innerText = data.message;
          
          if (data.leaderboard && data.quota) {
            renderLeaderboard(data.leaderboard, data.quota);
          }
          
          const easterEggModal = document.getElementById('easter-egg-modal');
          if (easterEggModal) easterEggModal.classList.remove('hidden');
        }
      } catch(e) { console.error(e); }
      
      resetPiggy();
      return;
    }
  });
}

startChristmasWaveClock();

function resetPiggy() {
  removePiggyOverlay(); // Remove block when done
  if (piggyMoveInterval) clearInterval(piggyMoveInterval);
  piggyMoveInterval = null;
  piggyRunning = false;
  piggyClicks = 0;
  piggyIcon.classList.remove('piggy-running');
  piggyIcon.style.left = '';
  piggyIcon.style.top = '';
  piggyIcon.style.setProperty('--face-dir', '1');
  piggyIcon.style.transition = '';
  
  // Move back to header
  const header = document.querySelector('.lobby-header');
  if (header) {
    header.insertBefore(piggyIcon, header.firstChild);
  }
}

function triggerConfetti() {
  confettiContainer.innerHTML = '';
  confettiContainer.classList.remove('hidden');
  const colors = ['#f00', '#0f0', '#00f', '#ff0', '#f0f', '#0ff'];
  for (let i = 0; i < 60; i++) {
    const conf = document.createElement('div');
    conf.className = 'confetti';
    conf.style.left = Math.random() * 100 + 'vw';
    conf.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
    conf.style.animationDelay = Math.random() * 1.5 + 's';
    conf.style.animationDuration = Math.random() * 2 + 2 + 's';
    confettiContainer.appendChild(conf);
  }
  setTimeout(() => {
    confettiContainer.classList.add('hidden');
    confettiContainer.innerHTML = '';
  }, 5000);
}

// --- Lottery Admin Logic ---
function updateLotteryAdminPoolUI() {
  lotteryPoolCount.innerText = lotteryAdminPool.length;
  // removed unused lotteryPoolList
  if (typeof lotteryPoolList !== 'undefined' && lotteryPoolList) lotteryPoolList.innerHTML = '';
  lotteryAdminPool.forEach((name, idx) => {
    const li = document.createElement('li');
    li.style.display = 'flex';
    li.style.justifyContent = 'space-between';
    li.style.borderBottom = '1px solid #eee';
    li.style.padding = '2px 0';
    
    const span = document.createElement('span');
    span.innerText = `${idx + 1}. ${name}`;
    
    const delBtn = document.createElement('button');
    delBtn.innerText = '❌';
    delBtn.style.background = 'none';
    delBtn.style.border = 'none';
    delBtn.style.cursor = 'pointer';
    delBtn.onclick = () => {
      lotteryAdminPool.splice(idx, 1);
      updateLotteryAdminPoolUI();
    };
    
    li.appendChild(span);
    li.appendChild(delBtn);
    if (typeof lotteryPoolList !== 'undefined' && lotteryPoolList) lotteryPoolList.appendChild(li);
  });
  syncLotteryPoolToServer();
}

async function syncLotteryPoolToServer() {
  if (typeof currentGlobalRoomState !== 'undefined' && currentGlobalRoomState && currentGlobalRoomState.status === 'open' && currentGlobalRoomState.activeGame === 'lottery') {
    try {
      await fetch('/api/admin/lottery/update-pool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId, pool: lotteryAdminPool })
      });
    } catch(e) { console.error(e); }
  }
}

if (btnImportLobbyUsers) {
  btnImportLobbyUsers.addEventListener('click', () => {
    if (partyLobbyNames && partyLobbyNames.length > 0) {
      partyLobbyNames.forEach(name => {
        if (!lotteryAdminPool.includes(name)) lotteryAdminPool.push(name);
      });
      updateLotteryAdminPoolUI();
    } else {
      alert('大廳內目前沒有人員可以匯入！(請確定有開啟派對大廳)');
    }
  });
}

if (btnAddManualName) {
  btnAddManualName.addEventListener('click', () => {
    const val = lotteryManualName.value.trim();
    if (!val) return;
    const names = val.split(/[,，]/).map(n => n.trim()).filter(Boolean);
    names.forEach(n => {
      if (!lotteryAdminPool.includes(n)) lotteryAdminPool.push(n);
    });
    lotteryManualName.value = '';
    updateLotteryAdminPoolUI();
  });
}

// btnGenerateLottery has been removed. Room open logic handles it.

if (btnResetLottery) {
  btnResetLottery.addEventListener('click', async () => {
    if (!confirm('確定要強制重置並關閉房間嗎？')) return;
    try {
      await fetch('/api/admin/room/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId })
      });
    } catch(e) { console.error(e); }
  });
}

if (btnAssignDraw) {
  btnAssignDraw.addEventListener('click', async () => {
    const assigneeUid = lotteryAssigneeSelect.value;
    const count = parseInt(lotteryDrawCount.value) || 1;
    
    if (!assigneeUid) {
      alert('請選擇一位在線人員來抽籤');
      return;
    }
    
    try {
      const res = await fetch('/api/admin/lottery/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId, assigneeUid, drawCount: count })
      });
      const data = await res.json();
      if (!data.success) alert(data.error);
      else alert('已開始自動抽籤');
    } catch(e) { console.error(e); }
  });
}

// Update assignee select options whenever party state changes
// Because socket may not be initialized yet when this script runs, we must listen globally
// or move this into initSocket(). We will just define a global function to be called in initSocket.
function bindLotteryAdminSocket(s) {
  s.on('party_state', (state) => {
    if (state.players && lotteryAssigneeSelect) {
      const currentSelected = lotteryAssigneeSelect.value;
      lotteryAssigneeSelect.innerHTML = '<option value="">-- 請選擇在線人員 --</option>';
      
      Object.values(state.players).forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.uid;
        opt.innerText = p.name;
        lotteryAssigneeSelect.appendChild(opt);
      });
      lotteryAssigneeSelect.value = currentSelected;
    }
  });
}

if (btnJoinRoom) {
  btnJoinRoom.addEventListener('click', () => {
    if (window.globalRoomState && window.globalRoomState.activeGame === 'survival') {
      const modal = document.getElementById('character-select-modal');
      const grid = document.getElementById('character-grid');
      const btnConfirm = document.getElementById('btn-confirm-character');
      const btnCancel = document.getElementById('btn-cancel-character');
      
      if (modal && grid) {
        // Hide join button while modal is open
        btnJoinRoom.classList.add('hidden');
        
        grid.innerHTML = '';
        const chars = ['🐷', '🐶', '🐱', '🐰', '🦊', '🐻', '🐼', '🐯', '🦁', '🐸'];
        chars.forEach(c => {
          const btn = document.createElement('button');
          btn.className = 'char-btn';
          btn.innerText = c;
          btn.onclick = () => {
            document.querySelectorAll('.char-btn').forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            selectedCharacterIcon = c;
            btnConfirm.disabled = false;
          };
          grid.appendChild(btn);
        });
        
        btnConfirm.onclick = () => {
          modal.classList.add('hidden');
          joinPartyLobby();
        };
        
        btnCancel.onclick = () => {
          modal.classList.add('hidden');
          // Show join button again if cancelled
          btnJoinRoom.classList.remove('hidden');
        };
        
        modal.classList.remove('hidden');
      } else {
        // Fallback
        joinPartyLobby();
        btnJoinRoom.classList.add('hidden');
      }
    }
  });
}

// === Room Participants Panel Logic ===
const participantsPanel = document.getElementById('room-participants-panel');
const tabParticipants = document.getElementById('tab-participants');
const tabWinners = document.getElementById('tab-winners');
const panelParticipantsContent = document.getElementById('panel-participants-content');
const panelWinnersContent = document.getElementById('panel-winners-content');

const btnShowParticipants = document.getElementById('btn-show-participants');
const btnCloseParticipants = document.getElementById('btn-close-participants');

if (btnShowParticipants && participantsPanel) {
  btnShowParticipants.addEventListener('click', () => {
    const isHidden = participantsPanel.classList.contains('hidden') || participantsPanel.style.display === 'none';
    if (isHidden) {
      participantsPanel.classList.remove('hidden');
      participantsPanel.style.display = 'flex';
    } else {
      participantsPanel.classList.add('hidden');
      participantsPanel.style.display = 'none';
    }
  });
}

if (btnCloseParticipants && participantsPanel) {
  btnCloseParticipants.addEventListener('click', () => {
    participantsPanel.classList.add('hidden');
    participantsPanel.style.display = 'none';
    // Also close the color picker if open
    const colorPickerUi = document.getElementById('pinball-color-picker-ui');
    if (colorPickerUi) colorPickerUi.classList.add('hidden');
  });
}


if (tabParticipants && tabWinners) {
  tabParticipants.addEventListener('click', () => {
    tabParticipants.style.background = 'rgba(255,255,255,0.2)';
    tabWinners.style.background = 'transparent';
    panelParticipantsContent.classList.remove('hidden');
    panelWinnersContent.classList.add('hidden');
  });
  tabWinners.addEventListener('click', () => {
    tabWinners.style.background = 'rgba(255,255,255,0.2)';
    tabParticipants.style.background = 'transparent';
    panelWinnersContent.classList.remove('hidden');
    panelParticipantsContent.classList.add('hidden');
  });
}


// === Lottery Admin Play ===
const btnLotteryAdminPlay = document.getElementById('btn-lottery-admin-play');
if (btnLotteryAdminPlay) {
  btnLotteryAdminPlay.addEventListener('click', async () => {
    const count = parseInt(lotteryDrawCount.value) || 1;
    try {
      const res = await fetch('/api/admin/lottery/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId, assigneeUid: currentUser.userId, drawCount: count })
      });
      const data = await res.json();
      if (!data.success) alert(data.error);
      else alert('已開始自動抽籤');
    } catch(e) { console.error(e); }
  });
}

// === Pinball Admin Play ===
const btnPinballAdminSync = document.getElementById('btn-pinball-admin-sync');
const btnPinballAdminStart = document.getElementById('btn-pinball-admin-start');
const btnPinballAdminStop = document.getElementById('btn-pinball-admin-stop');

if (btnPinballAdminSync) {
  btnPinballAdminSync.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/admin/pinball/sync-pool', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId, pool: partyLobbyNames })
      });
      const data = await res.json();
      if (!data.success) alert(data.error);
    } catch(e) { console.error(e); }
  });
}

const btnAddPinballName = document.getElementById('btn-add-pinball-name');
const btnAddPinballSelf = document.getElementById('btn-add-pinball-self');
const inputPinballName = document.getElementById('pinball-manual-name');
const pinballActivitySelect = document.getElementById('pinball-activity-select');
const btnAddPinballActivity = document.getElementById('btn-add-pinball-activity');
const btnAddPinballRandom = document.getElementById('btn-add-pinball-random');

let pinballActivitiesLoaded = false;
if (pinballActivitySelect) {
  pinballActivitySelect.addEventListener('focus', async () => {
    if (pinballActivitiesLoaded) return;
    try {
      pinballActivitySelect.innerHTML = '<option value="">-- 載入中... --</option>';
      const res = await fetch('/api/debug_games');
      const data = await res.json();
      pinballActivitySelect.innerHTML = '<option value="">-- 選擇活動匯入 --</option>';
      if (data.games) {
        Object.values(data.games).forEach(game => {
          if (game.title) {
            const opt = document.createElement('option');
            opt.value = game.gameId;
            opt.textContent = game.title;
            let names = [];
            if (game.sections) {
              game.sections.forEach(sec => {
                if (sec.list) names.push(...sec.list);
              });
            }
            opt.dataset.names = JSON.stringify(names);
            pinballActivitySelect.appendChild(opt);
          }
        });
      }
      pinballActivitiesLoaded = true;
    } catch(e) { console.error('Failed to load activities', e); pinballActivitySelect.innerHTML = '<option value="">-- 載入失敗 --</option>'; }
  });
}

if (btnAddPinballActivity) {
  btnAddPinballActivity.addEventListener('click', () => {
    const selected = pinballActivitySelect.options[pinballActivitySelect.selectedIndex];
    if (!selected || !selected.value) return alert("請先選擇一個活動！");
    try {
      const names = JSON.parse(selected.dataset.names || "[]");
      if (names.length === 0) return alert("該活動沒有報名名單！");
      if (window.pinballSocket) {
        window.pinballSocket.emit('join_pinball_bulk', { names });
      }
    } catch(e) { console.error(e); }
  });
}

if (btnAddPinballRandom) {
  btnAddPinballRandom.addEventListener('click', () => {
    const names = [];
    const firstNames = ["小", "大", "阿", "老", "酷", "神", "飛", "狂", "快", "慢", "冰", "火"];
    const lastNames = ["明", "華", "強", "偉", "哥", "姐", "妹", "弟", "寶", "龍", "虎", "豹"];
    for (let i = 0; i < 10; i++) {
      const fn = firstNames[Math.floor(Math.random() * firstNames.length)];
      const ln = lastNames[Math.floor(Math.random() * lastNames.length)];
      names.push(fn + ln + Math.floor(Math.random() * 100));
    }
    if (window.pinballSocket) {
      window.pinballSocket.emit('join_pinball_bulk', { names });
    }
  });
}

async function addPinballPlayer(name) {
  if (!name) {
    alert("請輸入名字！");
    return false;
  }
  if (!currentUser) {
    alert("無法取得您的登入狀態，請確定您已透過 LINE 登入。若是新開的無痕視窗將無法使用此功能！");
    return false;
  }
  try {
    const res = await fetch('/api/admin/pinball/add-player', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: currentUser.userId, name })
    });
    if (!res.ok) {
      alert("伺服器連線失敗或找不到 API！ HTTP " + res.status);
      return false;
    }
    const data = await res.json();
    if (!data.success) {
      alert("加入失敗：" + data.error);
      return false;
    }
    return data.success;
  } catch(e) { 
    console.error(e); 
    alert("發生未知錯誤：" + e.message);
    return false; 
  }
}

if (btnAddPinballName && inputPinballName) {
  btnAddPinballName.addEventListener('click', async () => {
    const name = inputPinballName.value.trim();
    if (await addPinballPlayer(name)) {
      inputPinballName.value = '';
    }
  });
}

if (btnAddPinballSelf) {
  btnAddPinballSelf.addEventListener('click', () => {
    if (currentUser && currentUser.displayName) {
      addPinballPlayer(currentUser.displayName);
    }
  });
}

if (btnPinballAdminStart) {
  btnPinballAdminStart.addEventListener('click', async () => {
    const limitInput = document.getElementById('pinball-winner-limit');
    let limit = 3;
    if (limitInput) limit = parseInt(limitInput.value) || 3;
    const modeSelect = document.getElementById('pinball-mode-select');
    const mode = modeSelect ? modeSelect.value : 'downhill';
    
    try {
      const res = await fetch('/api/admin/pinball/start-sequence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: currentUser.userId,
          winnerLimit: limit,
          mode: mode,
          allowControls: document.getElementById('pinball-allow-controls') ? document.getElementById('pinball-allow-controls').checked : true,
          socketId: window.pinballSocket ? window.pinballSocket.id : null
        })
      });
      const data = await res.json();
      if (!data.success) alert(data.error);
    } catch(e) { console.error(e); }
  });
}

const btnPinballAdminNext = document.getElementById('btn-pinball-admin-next');
if (btnPinballAdminNext) {
  btnPinballAdminNext.addEventListener('click', async () => {
    if (!confirm('確定要開始下一回合嗎？所有玩家將回到起點，且積分會持續累積！')) return;
    try {
      const res = await fetch('/api/admin/pinball/next-round', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId })
      });
      const data = await res.json();
      if (!data.success) alert(data.error);
    } catch(e) { console.error(e); }
  });
}

if (btnPinballAdminStop) {
  btnPinballAdminStop.addEventListener('click', async () => {
    try {
      await fetch('/api/admin/room/close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: currentUser.userId })
      });
    } catch(e) { console.error(e); }
  });
}

// ==========================================
// 🛒 團購專區 (Group Buy Frontend Module)
// ==========================================
var currentGid = 'default';
var currentGroupBuyData = null;
var currentCart = {};
var gbIdentityListenersBound = false;
var gbProfileSaveTimer = null;
var gbCartRestoredFromServer = false;
var gbCartRestoreKey = '';
var gbPageOpenedFor = '';

function getOrCreateGuestUid() {
  try {
    let id = localStorage.getItem('gb_guest_uid');
    if (!id) {
      id = 'U_GUEST_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      localStorage.setItem('gb_guest_uid', id);
    }
    return id;
  } catch (e) {
    return 'U_GUEST_TMP';
  }
}

function isWeakGbUid(uid) {
  if (!uid) return true;
  return uid === 'U_LOCAL_TEST' || uid.indexOf('U_GUEST_') === 0 || uid.indexOf('U_LOCAL') === 0;
}

function getGbBuyerUid() {
  const lineUid = (typeof currentUser !== 'undefined' && currentUser && currentUser.userId) ? String(currentUser.userId) : '';
  const phoneEl = document.getElementById('gb-header-phone');
  const phone = normalizeTwPhone(phoneEl && phoneEl.value) || getDeviceSavedPhone();
  if (lineUid && !isWeakGbUid(lineUid)) return lineUid;
  if (phone) return 'P_' + phone;
  return lineUid || '';
}

function normalizeTwPhone(raw) {
  if (!raw) return '';
  let s = String(raw).replace(/[\s\-()]/g, '');
  if (s.startsWith('+886')) s = '0' + s.slice(4);
  else if (s.startsWith('886')) s = '0' + s.slice(3);
  return /^09\d{8}$/.test(s) ? s : '';
}

function getDeviceSavedPhone() {
  try {
    return normalizeTwPhone(localStorage.getItem('gb_saved_phone') || localStorage.getItem('gb_last_phone') || '');
  } catch (e) {
    return '';
  }
}

function getLocalGbBuyerProfile() {
  const uid = getGbBuyerUid();
  let parsed = null;
  if (uid) {
    try {
      const raw = localStorage.getItem('gb_profile_' + uid);
      if (raw) parsed = JSON.parse(raw);
    } catch (e) {}
  }
  const legacyName = (parsed && parsed.userName) || localStorage.getItem('gb_last_name') || '';
  const legacyPhone = normalizeTwPhone((parsed && parsed.userPhone) || '') || getDeviceSavedPhone();
  if (legacyName || legacyPhone) {
    return {
      userName: legacyName,
      userPhone: legacyPhone,
      updatedAt: (parsed && parsed.updatedAt) || 0
    };
  }
  return null;
}

function persistGbBuyerProfile(syncServer) {
  const nameEl = document.getElementById('gb-header-name');
  const phoneEl = document.getElementById('gb-header-phone');
  const uid = getGbBuyerUid();
  if (!nameEl || !phoneEl) return;
  const userName = nameEl.value.trim();
  const typedPhone = normalizeTwPhone(phoneEl.value);
  const prev = getLocalGbBuyerProfile() || {};
  const userPhone = typedPhone || normalizeTwPhone(prev.userPhone) || getDeviceSavedPhone();
  const profile = { userName, userPhone, updatedAt: Date.now() };
  try {
    if (uid && (userName || userPhone)) localStorage.setItem('gb_profile_' + uid, JSON.stringify(profile));
    if (userName) localStorage.setItem('gb_last_name', userName);
    if (userPhone) {
      localStorage.setItem('gb_last_phone', userPhone);
      localStorage.setItem('gb_saved_phone', userPhone);
    }
  } catch (e) {}
  if (syncServer && uid && userPhone) {
    fetch('/api/groupbuy_profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid, userName, userPhone })
    }).catch(() => {});
  }
}

async function fetchGbBuyerProfile() {
  const uid = getGbBuyerUid();
  const name = (typeof currentUser !== 'undefined' && currentUser && currentUser.displayName) ? currentUser.displayName : '';
  const phoneEl = document.getElementById('gb-header-phone');
  const phone = normalizeTwPhone((phoneEl && phoneEl.value) || getDeviceSavedPhone());
  if (!uid && !name && !phone) return null;
  try {
    const qs = new URLSearchParams();
    if (uid) qs.set('uid', uid);
    if (name) qs.set('name', name);
    if (phone) qs.set('phone', phone);
    const res = await fetch('/api/groupbuy_profile?' + qs.toString());
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.profile) return data.profile;
    }
  } catch (e) {}
  return null;
}

function pickNewerGbProfile(localProfile, serverProfile) {
  if (!localProfile) return serverProfile || null;
  if (!serverProfile) return localProfile;
  return (serverProfile.updatedAt || 0) >= (localProfile.updatedAt || 0) ? serverProfile : localProfile;
}

function findMyGroupBuyOrder(orders) {
  if (!orders) return null;
  const uid = getGbBuyerUid();
  const nameEl = document.getElementById('gb-header-name');
  const phoneEl = document.getElementById('gb-header-phone');
  const local = getLocalGbBuyerProfile();
  const phone = normalizeTwPhone((phoneEl && phoneEl.value) || (local && local.userPhone) || getDeviceSavedPhone());
  const name = ((nameEl && nameEl.value) || (local && local.userName) || (currentUser && currentUser.displayName) || '').trim();
  const list = Object.values(orders).filter(Boolean);
  if (uid && orders[uid]) return orders[uid];
  if (uid) {
    const byUid = list.find(order => order.userId === uid);
    if (byUid) return byUid;
  }
  if (phone) {
    const byPhone = list.find(order => normalizeTwPhone(order.userPhone) === phone);
    if (byPhone) return byPhone;
  }
  if (name && phone) {
    const key = `${name.toLowerCase()}_${phone}`;
    if (orders[key]) return orders[key];
  }
  if (name && typeof isPlaceholderDisplayName === 'function' && !isPlaceholderDisplayName(name)) {
    const matches = list.filter(order => String(order.userName || '').trim().toLowerCase() === name.toLowerCase());
    if (matches.length === 1) return matches[0];
  }
  return null;
}

function restoreMyGroupBuyCart() {
  const myOrder = findMyGroupBuyOrder(currentGroupBuyData && currentGroupBuyData.orders);
  if (!myOrder || !myOrder.items) return myOrder;
  const key = String(myOrder.userId || myOrder.userPhone || myOrder.userName || '');
  if (gbCartRestoredFromServer && gbCartRestoreKey === key) return myOrder;
  const serverItems = myOrder.items || {};
  const localItems = { ...currentCart };
  currentCart = { ...serverItems };
  Object.keys(localItems).forEach(id => {
    if ((localItems[id] || 0) > (currentCart[id] || 0)) currentCart[id] = localItems[id];
  });
  gbCartRestoredFromServer = true;
  gbCartRestoreKey = key;
  return myOrder;
}

function applyGbBuyerProfile(serverProfile, myOrder) {
  const nameEl = document.getElementById('gb-header-name');
  const phoneEl = document.getElementById('gb-header-phone');
  const checkoutName = document.getElementById('gb-user-name');
  const checkoutPhone = document.getElementById('gb-user-phone');
  const picked = pickNewerGbProfile(getLocalGbBuyerProfile(), serverProfile);
  const lineName = (typeof currentUser !== 'undefined' && currentUser && currentUser.displayName) ? currentUser.displayName : '';
  const tokenPhone = (typeof currentUser !== 'undefined' && currentUser) ? normalizeTwPhone(currentUser.phoneNumber) : '';
  const userName = (picked && picked.userName) || (myOrder && myOrder.userName) || (isPlaceholderDisplayName(lineName) ? '' : lineName);
  const userPhone = normalizeTwPhone((picked && picked.userPhone) || (myOrder && myOrder.userPhone) || tokenPhone || getDeviceSavedPhone());
  if (nameEl && userName && document.activeElement !== nameEl) nameEl.value = userName;
  if (phoneEl && userPhone) {
    const typingDifferent = document.activeElement === phoneEl && phoneEl.value.trim() !== '' && normalizeTwPhone(phoneEl.value) !== userPhone;
    if (!typingDifferent) phoneEl.value = userPhone;
  }
  if (checkoutName && userName && !checkoutName.value) checkoutName.value = userName;
  if (checkoutPhone && userPhone && !checkoutPhone.value) checkoutPhone.value = userPhone;
}

async function hydrateGbBuyerFields() {
  bindGbIdentityListeners();
  const serverProfile = await fetchGbBuyerProfile();
  applyGbBuyerProfile(serverProfile, findMyGroupBuyOrder(currentGroupBuyData && currentGroupBuyData.orders));
  const myOrder = restoreMyGroupBuyCart();
  if (myOrder) applyGbBuyerProfile(serverProfile, myOrder);
}

function bindGbIdentityListeners() {
  if (gbIdentityListenersBound) return;
  const nameEl = document.getElementById('gb-header-name');
  const phoneEl = document.getElementById('gb-header-phone');
  if (!nameEl && !phoneEl) return;
  gbIdentityListenersBound = true;
  const persistSoon = () => {
    persistGbBuyerProfile(false);
    clearTimeout(gbProfileSaveTimer);
    gbProfileSaveTimer = setTimeout(() => persistGbBuyerProfile(true), 400);
  };
  const restoreSoon = () => {
    persistGbBuyerProfile(true);
    if (typeof restoreMyGroupBuyCart === 'function' && restoreMyGroupBuyCart()) {
      if (typeof renderItemsGrid === 'function') renderItemsGrid();
      if (typeof updateCartBar === 'function') updateCartBar();
    }
  };
  if (nameEl) {
    nameEl.addEventListener('input', persistSoon);
    nameEl.addEventListener('change', restoreSoon);
    nameEl.addEventListener('blur', restoreSoon);
  }
  if (phoneEl) {
    phoneEl.addEventListener('input', () => {
      persistSoon();
      if (normalizeTwPhone(phoneEl.value)) persistGbBuyerProfile(true);
    });
    phoneEl.addEventListener('change', restoreSoon);
    phoneEl.addEventListener('blur', restoreSoon);
  }
}

window.validateNamePhone = function() {
  const n = document.getElementById('gb-header-name');
  const p = document.getElementById('gb-header-phone');
  if (!n || !p) return true;
  const nv = n.value.trim();
  const pv = p.value.trim();
  
  // Clear previous styles
  n.style.boxShadow = '';
  n.style.borderColor = '#cbd5e1';
  p.style.boxShadow = '';
  p.style.borderColor = '#cbd5e1';
  
  let isValid = true;
  let msg = '';
  
  if (!nv) {
    isValid = false;
    n.style.borderColor = '#ef4444';
    n.style.boxShadow = '0 0 8px rgba(239, 68, 68, 0.8)';
    msg += '姓名不能為空！\n';
  }
  
  if (!pv) {
    isValid = false;
    p.style.borderColor = '#ef4444';
    p.style.boxShadow = '0 0 8px rgba(239, 68, 68, 0.8)';
    msg += '電話不能為空！\n';
  } else if (!/^09\d{8}$/.test(pv)) {
    isValid = false;
    p.style.borderColor = '#ef4444';
    p.style.boxShadow = '0 0 8px rgba(239, 68, 68, 0.8)';
    msg += '電話格式錯誤！請輸入09開頭的十位數字！\n';
  }
  
  if (!isValid) {
    alert(msg + '請先填寫上方您的姓名與正確電話，才可以開始挑選商品喔！');
    return false;
  }
  
  persistGbBuyerProfile(true);
  return true;
};
 // { [itemId]: quantity }
let draftCart = {}; // { [itemId]: draft_quantity }
let gbCartSaveTimer = null;
let gbConfettiCanvas = null;
let gbConfettiFn = null;
let gbConfettiCleanupTimer = null;
let gbFxLastAt = 0;

function cleanupGbConfetti() {
  clearTimeout(gbConfettiCleanupTimer);
  gbConfettiCleanupTimer = null;
  try {
    if (gbConfettiFn && typeof gbConfettiFn.reset === 'function') gbConfettiFn.reset();
  } catch (e) {}
  try {
    if (typeof confetti === 'function' && typeof confetti.reset === 'function') confetti.reset();
  } catch (e) {}
  gbConfettiFn = null;
  if (gbConfettiCanvas && gbConfettiCanvas.parentNode) {
    gbConfettiCanvas.parentNode.removeChild(gbConfettiCanvas);
  }
  gbConfettiCanvas = null;
  document.querySelectorAll('.gb-confetti-canvas, .gb-fx').forEach((el) => {
    if (el.parentNode) el.parentNode.removeChild(el);
  });
  document.querySelectorAll('canvas').forEach((c) => {
    if (c.classList.contains('gb-confetti-canvas') || c.style.zIndex === '200000') {
      if (c.parentNode) c.parentNode.removeChild(c);
    }
  });
}

function scheduleGbConfettiCleanup() {
  clearTimeout(gbConfettiCleanupTimer);
  gbConfettiCleanupTimer = setTimeout(cleanupGbConfetti, 1500);
}

function ensureGbConfetti() {
  if (typeof confetti !== 'function' || typeof confetti.create !== 'function') return null;
  if (gbConfettiFn && gbConfettiCanvas && gbConfettiCanvas.parentNode) return gbConfettiFn;
  cleanupGbConfetti();
  const canvas = document.createElement('canvas');
  canvas.className = 'gb-confetti-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:200000;';
  document.body.appendChild(canvas);
  gbConfettiCanvas = canvas;
  gbConfettiFn = confetti.create(canvas, { resize: true, useWorker: false });
  return gbConfettiFn;
}

function spawnGbFxNode(html, x, y, className, lifeMs) {
  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = html;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  document.body.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, lifeMs);
  return el;
}

function playGbQtyFx(delta, btn, card) {
  const originEl = btn || card;
  if (!originEl) return;
  const rect = originEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const origin = {
    x: cx / Math.max(window.innerWidth, 1),
    y: cy / Math.max(window.innerHeight, 1)
  };
  const now = Date.now();
  const skipHeavy = (now - gbFxLastAt) < 320;
  gbFxLastAt = now;
  if (skipHeavy) cleanupGbConfetti();

  if (delta > 0) {
    if (navigator.vibrate) navigator.vibrate([12, 28, 16]);
    if (!skipHeavy) {
      const fire = ensureGbConfetti();
      if (fire) {
        const isMobile = window.innerWidth < 520;
        fire({
          particleCount: isMobile ? 28 : 48,
          spread: 68,
          startVelocity: 24,
          origin,
          colors: ['#fbbf24', '#f59e0b', '#10b981', '#34d399', '#ffffff', '#fde68a'],
          ticks: 120,
          scalar: isMobile ? 0.8 : 0.95,
          disableForReducedMotion: true
        });
        if (!isMobile) {
          fire({
            particleCount: 10,
            spread: 50,
            startVelocity: 22,
            origin,
            shapes: ['star'],
            colors: ['#facc15', '#fde68a', '#ffffff'],
            ticks: 110,
            scalar: 1.15,
            disableForReducedMotion: true
          });
        }
        scheduleGbConfettiCleanup();
      }
    }
    spawnGbFxNode('<span>+1</span>', cx, cy, 'gb-fx gb-fx-plus', 950);
    ['✨', '🎉', '⭐'].forEach((emoji, i) => {
      const node = spawnGbFxNode(emoji, cx, cy, 'gb-fx gb-fx-spark', 850);
      node.style.setProperty('--dx', ((i - 1) * 32) + 'px');
      node.style.setProperty('--delay', (i * 70) + 'ms');
    });
    if (card) {
      card.classList.remove('gb-card-sad');
      card.classList.remove('gb-card-cheer');
      void card.offsetWidth;
      card.classList.add('gb-card-cheer');
      setTimeout(() => card.classList.remove('gb-card-cheer'), 700);
    }
  } else {
    if (navigator.vibrate) navigator.vibrate([40, 30, 60]);
    spawnGbFxNode('<span>-1</span>', cx, cy, 'gb-fx gb-fx-minus', 1150);
    spawnGbFxNode('😢', cx, cy - 6, 'gb-fx gb-fx-tear', 1050);
    spawnGbFxNode('💧', cx + 18, cy, 'gb-fx gb-fx-drop', 950);
    if (card) {
      card.classList.remove('gb-card-cheer');
      card.classList.remove('gb-card-sad');
      void card.offsetWidth;
      card.classList.add('gb-card-sad');
      setTimeout(() => card.classList.remove('gb-card-sad'), 900);
    }
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cleanupGbConfetti();
    if (typeof flushGbCartSave === 'function') flushGbCartSave();
  }
});
document.addEventListener('pagehide', () => {
  cleanupGbConfetti();
  if (typeof flushGbCartSave === 'function') flushGbCartSave();
});

function saveCartToBackendSoon() {
  clearTimeout(gbCartSaveTimer);
  gbCartSaveTimer = setTimeout(() => saveCartToBackend({ silent: true }), 450);
}

function flushGbCartSave() {
  clearTimeout(gbCartSaveTimer);
  gbCartSaveTimer = null;
  if (!currentGroupBuyData || !currentGroupBuyData.active) return;
  if (currentCart && Object.keys(currentCart).length > 0) {
    saveCartToBackend({ silent: true });
  }
}

function applyLiveCartQty(item, delta, btn) {
  if (typeof validateNamePhone === 'function' && !validateNamePhone()) return;
  if (typeof restoreMyGroupBuyCart === 'function') restoreMyGroupBuyCart();
  const prev = currentCart[item.id] || 0;
  const next = Math.max(0, prev + delta);
  if (next === prev) return;
  if (next > 0) currentCart[item.id] = next;
  else delete currentCart[item.id];
  const card = document.getElementById('gb-item-card-' + item.id);
  playGbQtyFx(delta, btn, card);
  if (card) {
    const num = card.querySelector('.qty-num');
    if (num) {
      num.textContent = String(next);
      num.classList.remove('gb-qty-pop');
      void num.offsetWidth;
      num.classList.add('gb-qty-pop');
    }
    const minus = card.querySelector('.btn-minus');
    if (minus) minus.style.opacity = next > 0 ? '1' : '0.4';
    card.style.borderColor = next > 0 ? '#10b981' : '#e2e8f0';
    card.style.background = next > 0 ? '#ecfdf5' : 'white';
  }
  if (typeof updateCartBar === 'function') updateCartBar();
  saveCartToBackendSoon();
}

let selectedDetailItem = null;
let detailQty = 1;

// DOM 元素引用
const btnGroupBuyNav = document.getElementById('btn-group-buy-nav');
const groupBuyBanner = document.getElementById('group-buy-banner');
const btnEnterGroupBuy = document.getElementById('btn-enter-group-buy');
const groupBuyView = document.getElementById('group-buy-view');
const btnBackGroupBuy = document.getElementById('btn-back-group-buy');

const gbModalTitle = document.getElementById('gb-modal-title');
const gbNoticeText = document.getElementById('gb-notice-text');

const gbTabItems = document.getElementById('gb-tab-items');
const gbTabSummary = document.getElementById('gb-tab-summary');
const gbTabAdmin = document.getElementById('gb-tab-admin');

const gbPaneItems = document.getElementById('gb-pane-items');
const gbPaneSummary = document.getElementById('gb-pane-summary');
const gbPaneAdmin = document.getElementById('gb-pane-admin');

const gbSearchInput = document.getElementById('gb-search-input');
const gbSearchClear = document.getElementById('gb-search-clear');
const gbCategoryNav = document.getElementById('gb-category-nav');
const gbItemsGrid = document.getElementById('gb-items-grid');

const groupBuyCartBar = document.getElementById('groupBuyCartBar');
const gbCartCount = document.getElementById('gb-cart-count');
const gbCartSum = document.getElementById('gb-cart-sum');
const btnGbOpenCheckout = document.getElementById('btn-gb-open-checkout');

// 商品詳情 Modal 元素
const itemDetailModal = document.getElementById('itemDetailModal');
const btnCloseItemDetail = document.getElementById('btn-close-item-detail');
const itemDetailCategory = document.getElementById('item-detail-category');
const itemDetailName = document.getElementById('item-detail-name');
const itemDetailPrice = document.getElementById('item-detail-price');
const itemDetailUnit = document.getElementById('item-detail-unit');
const itemDetailDesc = document.getElementById('item-detail-desc');
const itemDetailImgContainer = document.getElementById('item-detail-img-container');
const itemDetailLinkContainer = document.getElementById('item-detail-link-container');
const itemDetailLinkBtn = document.getElementById('item-detail-link-btn');
const itemDetailLinkText = document.getElementById('item-detail-link-text');

const btnDetailQtyMinus = document.getElementById('btn-detail-qty-minus');
const btnDetailQtyPlus = document.getElementById('btn-detail-qty-plus');
const detailQtyNum = document.getElementById('detail-qty-display');
const btnDetailConfirmAdd = document.getElementById('btn-detail-confirm-add');

// 結帳 Modal 元素
const groupBuyCheckoutModal = document.getElementById('groupBuyCheckoutModal');
const btnCloseCheckout = document.getElementById('btn-close-checkout');
const gbUserName = document.getElementById('gb-user-name');
const gbUserPhone = document.getElementById('gb-user-phone');
const checkoutItemsList = document.getElementById('checkout-items-list');
const checkoutTotalSum = document.getElementById('checkout-total-sum');
const btnSubmitGbOrder = document.getElementById('btn-submit-gb-order');

const paymentDetailsLinepay = document.getElementById('payment-details-linepay');
const paymentDetailsBank = document.getElementById('payment-details-bank');
const btnLaunchLinepay = document.getElementById('btn-launch-linepay');
const gbLinepayQrBox = document.getElementById('gb-linepay-qr-box');
const gbLinepayQrImg = document.getElementById('gb-linepay-qr-img');
const gbLinepayNote = document.getElementById('gb-linepay-note');

const gbBankNameDisplay = document.getElementById('gb-bank-name-display');
const gbBankAccDisplay = document.getElementById('gb-bank-acc-display');
const gbBankHolderDisplay = document.getElementById('gb-bank-holder-display');
const btnCopyBankAcc = document.getElementById('btn-copy-bank-acc');
const gbBankLast5 = document.getElementById('gb-bank-last5');
const gbOrderNote = document.getElementById('gb-order-note');

// 管理員頁面元素
const btnGbAdminToggle = document.getElementById('btn-gb-admin-toggle');
const gbAdminTitleInput = document.getElementById('gb-admin-title-input');
const gbAdminNoticeInput = document.getElementById('gb-admin-notice-input');
const gbAdminHiddenLobbyInput = document.getElementById('gb-admin-hidden-lobby-input');
const gbAdminLinepayLink = document.getElementById('gb-admin-linepay-link');
const gbAdminLinepayQr = document.getElementById('gb-admin-linepay-qr');
const gbAdminBankCode = document.getElementById('gb-admin-bank-code');
const gbAdminBankName = document.getElementById('gb-admin-bank-name');
const gbAdminBankAccount = document.getElementById('gb-admin-bank-account');
const gbAdminBankHolder = document.getElementById('gb-admin-bank-holder');
const btnGbSaveSettings = document.getElementById('btn-gb-save-settings');
const btnGbCopySummary = document.getElementById('btn-gb-copy-summary');
const btnGbClearOrders = document.getElementById('btn-gb-clear-orders');

let activeCategoryFilter = '全部';
let currentSearchQuery = '';

var allGroupBuysList = [];

function isGroupBuyPageOpen() {
  try {
    return !!(groupBuyView && !groupBuyView.classList.contains('hidden'));
  } catch (e) {
    return false;
  }
}

function wantsGroupBuyDetail(opts) {
  opts = opts || {};
  if (opts.forceDetail) return true;
  if (isGroupBuyPageOpen()) return true;
  try {
    if (new URLSearchParams(window.location.search).get('buy')) return true;
  } catch (e) {}
  return false;
}

async function fetchGroupBuyData(opts) {
  opts = opts || {};
  const needDetail = wantsGroupBuyDetail(opts);
  try {
    const listRes = await fetch('/api/groupbuy_list');
    if (listRes.ok) {
      const listResult = await listRes.json();
      if (listResult.success) {
        allGroupBuysList = listResult.list || [];
        renderLobbyGroupBuyBanners(allGroupBuysList);
        updateCampaignSelectorDropdown(allGroupBuysList);
      }
    }

    if (!needDetail) {
      if (currentGroupBuyData && !(allGroupBuysList || []).some(gb => gb && gb.active)) {
        currentGroupBuyData.active = false;
      }
      return;
    }

    const targetGid = currentGid || 'default';
    const res = await fetch('/api/groupbuy/' + encodeURIComponent(targetGid));
    if (res.ok) {
      const result = await res.json();
      if (result.success) {
        renderGroupBuyUI(result.data);
        await hydrateGbBuyerFields();
      }
    }
  } catch(e) {
    console.error('Fetch group buy data failed:', e);
  }
}

function renderLobbyGroupBuyBanners(list) {
  const container = document.getElementById('group-buy-banners-list');
  const bannerBox = document.getElementById('group-buy-banner');
  if (!container || !bannerBox) return;

  const { isAdmin: effIsAdmin, isSuperAdmin: effIsSuperAdmin } = (typeof getEffectiveRole === 'function') ? getEffectiveRole() : { isAdmin: false, isSuperAdmin: false };
  const isUserAdmin = effIsAdmin || effIsSuperAdmin;

  let activeGroupBuys = (list || []).filter(gb => gb.active);
  if (!isUserAdmin) {
    activeGroupBuys = activeGroupBuys.filter(gb => !gb.hiddenFromLobby);
  }
  if (activeGroupBuys.length === 0) {
    bannerBox.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  bannerBox.classList.remove('hidden');
  container.innerHTML = '';

  const gradients = [
    'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
    'linear-gradient(135deg, #059669 0%, #047857 100%)',
    'linear-gradient(135deg, #d97706 0%, #b45309 100%)',
    'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)'
  ];

  activeGroupBuys.forEach((gb, idx) => {
    const btn = document.createElement('button');
    btn.className = 'btn btn-primary';
    btn.style.cssText = `width: 100%; background: ${gradients[idx % gradients.length]}; font-weight: bold; border-radius: 14px; font-size: 15px; padding: 14px 18px; color: white; border: none; cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,0.15); animation: pulse 2s infinite; display: flex; align-items: center; justify-content: space-between; text-align: left; box-sizing: border-box;`;
    btn.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px;">
        <span style="font-size:22px;">🛒</span>
        <div>
          <div style="font-size:15px; font-weight:bold;">${gb.title || '團購專區'} ${gb.hiddenFromLobby ? '<span style="color:#facc15;font-size:12px;">[大廳隱藏]</span>' : ''}</div>
          <div style="font-size:12px; font-weight:normal; opacity:0.9;">已包含 ${gb.itemCount} 款精選商品 | 熱烈選購中</div>
        </div>
      </div>
      <span style="font-size:13px; font-weight:bold; background:rgba(255,255,255,0.2); padding:5px 12px; border-radius:20px; white-space:nowrap;">進入團購 ➔</span>
    `;
    btn.onclick = () => openGroupBuyPage(gb.id);
    container.appendChild(btn);
  });
}

function updateCampaignSelectorDropdown(list) {
  const selector = document.getElementById('gb-campaign-selector');
  if (!selector) return;
  
  let html = '';
  list.forEach(gb => {
    const statusText = gb.active ? '🟢 開放中' : '🔴 已關閉';
    const selectedAttr = (gb.id === currentGid) ? 'selected' : '';
    html += `<option value="${gb.id}" ${selectedAttr}>${gb.title || '團購活動'} (${statusText})</option>`;
  });
  if (html) selector.innerHTML = html;

  selector.onchange = (e) => {
    currentGid = e.target.value;
    fetchGroupBuyData();
  };
}

function logGroupBuyVisit() {
  if (!currentUser || !currentUser.userId) return;
  if (typeof isWeakVisitUid === 'function' && isWeakVisitUid(currentUser.userId)) return;
  fetch('/api/lobby_visit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'groupbuy',
      gid: '__GROUPBUY__',
      userId: currentUser.userId,
      displayName: currentUser.displayName || '訪客',
      pictureUrl: currentUser.pictureUrl || ''
    })
  }).catch(() => {});
}

function openGroupBuyPage(gid = null, opts) {
  opts = opts || {};
  if (gid) currentGid = gid;
  const shopId = currentGid || 'default';
  const alreadyOpen = !!(groupBuyView && !groupBuyView.classList.contains('hidden') && gbPageOpenedFor === shopId);
  if (appDiv) appDiv.className = '';
  if (statusMsg) statusMsg.style.display = 'none';
  if (!alreadyOpen) {
    document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
    if (groupBuyView) groupBuyView.classList.remove('hidden');
    if (gbTabItems) gbTabItems.click();
  }
  gbPageOpenedFor = shopId;

  hydrateGbBuyerFields();
  logGroupBuyVisit();

  if (alreadyOpen && opts.reuse && currentGroupBuyData) {
    restoreMyGroupBuyCart();
    renderItemsGrid();
    updateCartBar();
    return;
  }

  fetchGroupBuyData().then(async () => {
    await hydrateGbBuyerFields();
    restoreMyGroupBuyCart();
    renderItemsGrid();
    updateCartBar();
  });
}

function checkIsAdmin() {
  if (typeof getEffectiveRole === 'function') {
    try {
      const role = getEffectiveRole();
      if (role && (role.isAdmin || role.isSuperAdmin)) return true;
    } catch(e) {}
  }
  if (typeof globalIsSuperAdmin !== 'undefined' && globalIsSuperAdmin) return true;
  if (typeof globalIsAdmin !== 'undefined' && globalIsAdmin) return true;
  return false;
}

function getZhanRongDefaultItemsClient() {
  return [
    { id: 'zr_001', category: '古早味沖泡', name: '傳統油蔥麵茶', price: 150, unit: '袋', description: '鹿港傳承古早味，香濃順口，早餐與下午茶首選！', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10532819.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' },
    { id: 'zr_002', category: '古早味沖泡', name: '無糖杏仁麵茶', price: 180, unit: '袋', description: '無添加蔗糖，濃香杏仁搭配傳統麵茶，健康無負擔。', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10553346.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' },
    { id: 'zr_003', category: '古早味沖泡', name: '養生黑芝麻粉', price: 220, unit: '罐', description: '低溫烘焙現磨，高鈣高纖，補給每日營養所需。', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10532819.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' },
    { id: 'zr_004', category: '傳統點心', name: '招牌手工爆米香 (黑糖口味)', price: 120, unit: '包', description: '傳統壓力爆香，淋上天然黑糖，酥脆不黏牙。', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10553346.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' },
    { id: 'zr_005', category: '傳統點心', name: '養生紫米爆米香', price: 135, unit: '包', description: '嚴選台灣在地黑糙米（紫米），卡滋卡滋滿滿花青素。', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10532819.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' },
    { id: 'zr_006', category: '傳統點心', name: '古早味小麥花生酥', price: 150, unit: '包', description: '濃郁花生香氣搭配爆小麥，辦公室最愛零嘴。', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10553346.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' },
    { id: 'zr_007', category: '低溫堅果', name: '原味綜合堅果 (低溫烘焙)', price: 350, unit: '罐', description: '含腰果、核桃、杏仁果、夏威夷豆，無鹽無油低溫烘焙。', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10532819.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' },
    { id: 'zr_008', category: '低溫堅果', name: '頂級原味腰果 (特大粒)', price: 320, unit: '罐', description: '嚴選特大顆腰果，自然甜味，飽滿酥脆。', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10553346.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' },
    { id: 'zr_009', category: '冷壓油品/抹醬', name: '純天然冷壓黑麻油', price: 480, unit: '瓶', description: '100% 嚴選黑芝麻低溫冷壓，溫補料理絕佳首選。', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10532819.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' },
    { id: 'zr_010', category: '冷壓油品/抹醬', name: '無糖純黑芝麻醬 (現磨)', price: 250, unit: '罐', description: '完全無添加糖與油，現磨濃郁滑順，塗麵包沖泡皆宜。', imageUrl: 'https://cdn.store-assets.com/s/1255165/f/10553346.jpg', linkUrl: 'https://zrsh1986.com', linkText: '點我進入展榮官網' }
  ];
}


window.gbIsAdminEditMode = false;

function initAdminEditToggles() {
  const adminControls = document.getElementById('gb-admin-items-controls');
  const btnToggle = document.getElementById('btn-gb-mode-toggle');
  const lblEdit = document.getElementById('lbl-mode-edit');
  const lblUser = document.getElementById('lbl-mode-user');
  
  if (adminControls && typeof getEffectiveRole === 'function' && getEffectiveRole().isSuperAdmin) {
    adminControls.classList.remove('hidden');
    const modeContainer = document.getElementById('admin-mode-container');
    if (modeContainer) modeContainer.classList.remove('hidden');
    
    if (btnToggle) {
      const updateToggleUI = () => {
        const knob = btnToggle.querySelector('.mode-toggle-knob');
        if (window.gbIsAdminEditMode) {
          btnToggle.style.background = '#f59e0b';
          knob.style.transform = 'translateX(0px)';
          lblEdit.style.color = '#f59e0b';
          lblUser.style.color = '#64748b';
          if (adminControls) adminControls.style.display = 'flex';
        } else {
          btnToggle.style.background = '#3b82f6';
          if (adminControls) adminControls.style.display = 'none';
          knob.style.transform = 'translateX(20px)';
          lblEdit.style.color = '#64748b';
          lblUser.style.color = '#3b82f6';
        }
      };
      
      const toggleMode = () => {
        window.gbIsAdminEditMode = !window.gbIsAdminEditMode;
        updateToggleUI();
        renderItemsGrid();
      };
      
      btnToggle.onclick = toggleMode;
      

      if (lblEdit) lblEdit.onclick = () => { if (!window.gbIsAdminEditMode) toggleMode(); };
      if (lblUser) lblUser.onclick = () => { if (window.gbIsAdminEditMode) toggleMode(); };
      
      // Initialize
      updateToggleUI();
    }
  }
}

function renderGroupBuyUI(data) {
  currentGroupBuyData = data || {};
  if (!Array.isArray(currentGroupBuyData.items) || currentGroupBuyData.items.length === 0) {
    currentGroupBuyData.items = getZhanRongDefaultItemsClient();
  }
  if (!currentGroupBuyData.title) currentGroupBuyData.title = '🛒 展榮商號 鹿港傳承團購專區 (1986)';
  if (!currentGroupBuyData.notice) currentGroupBuyData.notice = '';

  const isActive = !!currentGroupBuyData.active;
  const isUserAdmin = checkIsAdmin();

  // 導覽列按鈕 (若仍在 Modal 中保留，僅控制 Modal 內的 navBtn)
  const navBtn = document.getElementById('btn-group-buy-nav');
  if (navBtn) {
    if (isActive || isUserAdmin) navBtn.classList.remove('hidden');
    else navBtn.classList.add('hidden');
  }

  if (gbModalTitle) gbModalTitle.innerText = data.title || '團購專區';
  if (gbNoticeText) {
    if (data.notice) {
      gbNoticeText.innerText = data.notice;
      gbNoticeText.style.display = 'block';
    } else {
      gbNoticeText.innerText = '';
      gbNoticeText.style.display = 'none';
    }
  }

  const btnCopyLink = document.getElementById('btn-copy-buy-link');
  if (btnCopyLink) {
    if (isUserAdmin) {
      btnCopyLink.classList.remove('hidden');
      btnCopyLink.onclick = () => {
        const gid = currentGid || 'default';
        const link = window.location.origin + '/?buy=' + encodeURIComponent(gid);
        
        // 為了相容行動裝置，加上 fallback 做法
        if (navigator.clipboard && window.isSecureContext) {
          navigator.clipboard.writeText(link).then(() => {
            alert('✅ 已複製團購專屬連結！\n' + link);
          }).catch(() => {
            prompt('請手動複製此連結：', link);
          });
        } else {
          prompt('請手動複製此連結：', link);
        }
      };
    } else {
      btnCopyLink.classList.add('hidden');
    }
  }

  // 頁籤權限控制：「🏷️ 選購品項」與「📊 大家買了什麼 (含熱銷排行榜)」所有人皆可見；「⚙️ 團購設定」僅管理員可見
  if (gbTabSummary) gbTabSummary.classList.remove('hidden');
  if (isUserAdmin) {
    if (gbTabAdmin) gbTabAdmin.classList.remove('hidden');
  } else {
    if (gbTabAdmin) gbTabAdmin.classList.add('hidden');
    if (gbPaneAdmin) {
      gbPaneAdmin.classList.remove('active');
      gbPaneAdmin.classList.add('hidden');
    }
  }

  if (btnGbClearOrders) {
    if (isUserAdmin) btnGbClearOrders.classList.remove('hidden');
    else btnGbClearOrders.classList.add('hidden');
  }

  // 「複製匯總」按鈕僅管理員可見
  if (btnGbCopySummary) {
    if (isUserAdmin) btnGbCopySummary.classList.remove('hidden');
    else btnGbCopySummary.classList.add('hidden');
  }

  // 依 LINE UID / 電話 / 姓名復原個人訂單與購物車
  const myOrder = restoreMyGroupBuyCart() || findMyGroupBuyOrder(data.orders);
  if (myOrder) {
    if (gbUserName && !gbUserName.value) gbUserName.value = myOrder.userName || '';
    if (gbUserPhone && !gbUserPhone.value) gbUserPhone.value = myOrder.userPhone || '';
  } else if (currentUser?.displayName && gbUserName && !gbUserName.value && !isPlaceholderDisplayName(currentUser.displayName)) {
    gbUserName.value = currentUser.displayName;
  }

  renderCategoryNav();
  initAdminEditToggles();
  renderItemsGrid();
  updateCartBar();
  renderSummaryTab();
  populateAdminFields();
}

function renderCategoryNav() {
  if (!gbCategoryNav || !currentGroupBuyData) return;
  const categories = ['全部', '🌟 已選購'];
  if (Array.isArray(currentGroupBuyData.items)) {
    currentGroupBuyData.items.forEach(item => {
      if (item.category && !categories.includes(item.category)) {
        categories.push(item.category);
      }
    });
  }

  const primaryCategories = ['全部', '🌟 已選購', '堅果類', '蔬果系列', '果乾系列'];
  
  gbCategoryNav.innerHTML = '';
  gbCategoryNav.style.display = window.isCategoryNavExpanded ? 'block' : 'flex';

  const createBtn = (cat) => {
    const btn = document.createElement('button');
    btn.className = `gb-cat-btn ${cat === activeCategoryFilter ? 'active' : ''}`;
    btn.innerText = cat;
    btn.onclick = () => {
      activeCategoryFilter = cat;
      renderCategoryNav();
      renderItemsGrid();
      updateCartBar();
    };
    return btn;
  };

  const createToggleBtn = () => {
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'gb-cat-btn';
    toggleBtn.style.cssText = 'background-color:#f1f5f9; color:#334155; border:1px solid #cbd5e1; font-weight:bold; padding:6px 16px;';
    toggleBtn.innerText = window.isCategoryNavExpanded ? '− 收起分類' : '+';
    toggleBtn.onclick = () => {
      window.isCategoryNavExpanded = !window.isCategoryNavExpanded;
      renderCategoryNav();
    };
    return toggleBtn;
  };

  if (!window.isCategoryNavExpanded) {
    const displayCategories = categories.filter(c => primaryCategories.includes(c) || c === activeCategoryFilter);
    displayCategories.forEach(cat => {
      gbCategoryNav.appendChild(createBtn(cat));
    });
    if (categories.length > displayCategories.length) {
      gbCategoryNav.appendChild(createToggleBtn());
    }
  } else {
    const commonCats = categories.filter(c => ['全部', '🌟 已選購'].includes(c));
    const mainCats = categories.filter(c => ['堅果類', '蔬果系列', '果乾系列'].includes(c));
    const otherCats = categories.filter(c => !primaryCategories.includes(c));

    const renderGroup = (title, catList) => {
      if (catList.length === 0) return;
      const groupDiv = document.createElement('div');
      groupDiv.style.cssText = 'border:1px solid #e2e8f0; border-radius:8px; padding:12px; margin-bottom:12px; background:#f8fafc;';
      const titleEl = document.createElement('div');
      titleEl.style.cssText = 'font-size:14px; font-weight:bold; color:#475569; margin-bottom:10px;';
      titleEl.innerText = title;
      groupDiv.appendChild(titleEl);
      const btnContainer = document.createElement('div');
      btnContainer.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px;';
      catList.forEach(c => btnContainer.appendChild(createBtn(c)));
      groupDiv.appendChild(btnContainer);
      gbCategoryNav.appendChild(groupDiv);
    };

    renderGroup('📌 常用選項', commonCats);
    renderGroup('⭐ 主打系列', mainCats);
    renderGroup('🏷️ 其他分類', otherCats);

    const toggleWrap = document.createElement('div');
    toggleWrap.style.cssText = 'text-align:right; margin-bottom:8px;';
    toggleWrap.appendChild(createToggleBtn());
    gbCategoryNav.appendChild(toggleWrap);
  }
}

window.expandedCategories = window.expandedCategories || {
  '堅果類': true,
  '蔬果系列': true,
  '果乾系列': true
};
window.activeExpandedItemId = null;

function renderItemsGrid() {
  if (!gbItemsGrid || !currentGroupBuyData) return;
  gbItemsGrid.innerHTML = '';

  let filtered = currentGroupBuyData.items || [];
  if (activeCategoryFilter === '🌟 已選購') {
    filtered = filtered.filter(i => currentCart[i.id] > 0);
  } else if (activeCategoryFilter !== '全部') {
    filtered = filtered.filter(i => i.category === activeCategoryFilter);
  }
  if (currentSearchQuery) {
    const q = currentSearchQuery.toLowerCase();
    filtered = filtered.filter(i => 
      (i.name && i.name.toLowerCase().includes(q)) ||
      (i.category && i.category.toLowerCase().includes(q)) ||
      (i.description && i.description.toLowerCase().includes(q)) ||
      (i.contents && i.contents.toLowerCase().includes(q))
    );
  }

  if (filtered.length === 0) {
    gbItemsGrid.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:30px; color:#888;">找不到符合條件的商品</div>';
    return;
  }

  const applyDenseGrid = (el) => {
    el.style.display = 'grid';
    el.style.gridTemplateColumns = 'repeat(auto-fill, minmax(110px, 1fr))';
    el.style.gap = '4px';
    el.style.alignItems = 'start';
  };

  const createItemCard = (item) => {
    const card = document.createElement('div');
    card.id = 'gb-item-card-' + item.id;
    card.className = 'gb-list-item';
    
    const qty = currentCart[item.id] || 0;
    const isExpanded = (window.activeExpandedItemId === item.id);
    const noteText = (item.contents || '').trim();
    const safeName = typeof escapeHTML === 'function' ? escapeHTML(item.name || '') : (item.name || '');
    const safeNote = noteText && typeof escapeHTML === 'function' ? escapeHTML(noteText) : noteText;
    
    card.style.cssText = `background:white; border:1px solid ${qty > 0 ? '#10b981' : '#e2e8f0'}; border-radius:6px; overflow:${isExpanded ? 'visible' : 'hidden'}; transition:border-color 0.15s ease, background 0.15s ease; ${qty > 0 ? 'background:#ecfdf5;' : ''}`;

    const nameStyle = isExpanded
      ? 'font-weight:bold;color:#2563eb;font-size:13px;line-height:1.3;word-break:break-word;'
      : 'font-weight:bold;color:#2563eb;font-size:12px;line-height:1.25;word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;';

    // 主要列：未展開最多兩行；點開後顯示完整品名
    const rowHtml = `
      <div class="gb-list-row" style="display:flex; flex-direction:column; padding:6px; cursor:pointer; gap:3px;" title="${safeName}${safeNote ? ' (' + safeNote + ')' : ''}">
        <div style="${nameStyle}">${safeName}</div>
        <div style="display:flex; align-items:center; justify-content:space-between; gap:4px;">
          ${noteText && !isExpanded ? `<span style="font-size:10px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;">${safeNote}</span>` : '<span></span>'}
          <div style="flex:0 0 auto; display:flex; align-items:center;">
            ${qty > 0 ? `<span style="background:#10b981; color:white; font-size:10px; padding:1px 5px; border-radius:8px; margin-right:4px; font-weight:bold;">${qty}</span>` : ''}
            <span style="font-weight:bold; font-size:13px; color:#1e293b;">${item.price}</span>
          </div>
        </div>
      </div>
    `;

    // 展開：-1 / 目前數量 / +1，按下去立刻改訂購數，不用再打勾
    let expandedHtml = '';
    if (isExpanded) {
      expandedHtml = `
        <div class="gb-accordion-body" style="padding:8px 6px 8px; background:#f8fafc; border-top:1px solid #e2e8f0;">
          ${noteText ? `<div style="font-size:11px;color:#475569;margin-bottom:6px;word-break:break-word;">${safeNote}</div>` : ''}
          <div class="gb-qty-stepper" style="display:flex; align-items:center; width:100%; gap:4px;">
            <button type="button" class="qty-btn btn-minus" style="flex:1;min-width:0;height:34px;font-size:13px;font-weight:800;border:none;border-radius:8px;background:#e2e8f0;color:#334155;cursor:pointer;opacity:${qty > 0 ? 1 : 0.4};">-1</button>
            <span class="qty-num" style="flex:0 0 28px;height:34px;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:800;color:#0f172a;">${qty}</span>
            <button type="button" class="qty-btn btn-plus" style="flex:1;min-width:0;height:34px;font-size:13px;font-weight:800;border:none;border-radius:8px;background:#10b981;color:white;cursor:pointer;">+1</button>
          </div>
        </div>
      `;
    }

    
    if (isExpanded && window.gbIsAdminEditMode && typeof getEffectiveRole === 'function' && getEffectiveRole().isSuperAdmin) {
      expandedHtml += `
        <div style="padding:12px 16px; background:#fef3c7; border-top:1px solid #fde68a;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
             <input type="text" class="inline-edit-name" value="${item.name}" style="flex:1; margin-right:8px; padding:6px; border:1px solid #cbd5e1; border-radius:4px; font-size:14px;">
             <input type="number" class="inline-edit-price" value="${item.price}" style="width:80px; padding:6px; border:1px solid #cbd5e1; border-radius:4px; font-size:14px;">
          </div>
          <div style="display:flex; justify-content:flex-end;">
             <button class="btn-inline-save" style="background:#f59e0b; color:white; border:none; padding:6px 12px; border-radius:4px; font-weight:bold; cursor:pointer;">儲存修改</button>
          </div>
        </div>
      `;
    }
    card.innerHTML = rowHtml + expandedHtml;


    // 事件處理
    const row = card.querySelector('.gb-list-row');
    row.onclick = () => { if (typeof validateNamePhone === 'function' && !validateNamePhone()) return;
      if (window.activeExpandedItemId === item.id) {
        window.activeExpandedItemId = null;
        renderItemsGrid();
        return;
      }
      if (typeof restoreMyGroupBuyCart === 'function') restoreMyGroupBuyCart();
      const alreadyQty = currentCart[item.id] || 0;
      window.activeExpandedItemId = item.id;
      renderItemsGrid();
      if (alreadyQty === 0) {
        const plusBtn = document.querySelector('#gb-item-card-' + item.id + ' .btn-plus');
        applyLiveCartQty(item, 1, plusBtn);
      }
    };

    if (isExpanded) {
      const btnMinus = card.querySelector('.btn-minus');
      const btnPlus = card.querySelector('.btn-plus');

      if (btnMinus) btnMinus.onclick = (e) => {
        e.stopPropagation();
        applyLiveCartQty(item, -1, btnMinus);
      };
      
      if (btnPlus) btnPlus.onclick = (e) => {
        e.stopPropagation();
        applyLiveCartQty(item, 1, btnPlus);
      };
      if (window.gbIsAdminEditMode && typeof getEffectiveRole === 'function' && getEffectiveRole().isSuperAdmin) {
        const btnInlineSave = card.querySelector('.btn-inline-save');
        const inputName = card.querySelector('.inline-edit-name');
        const inputPrice = card.querySelector('.inline-edit-price');
        if (btnInlineSave) {
          btnInlineSave.onclick = async (e) => {
            e.stopPropagation();
            const newName = inputName.value.trim();
            const newPrice = parseFloat(inputPrice.value);
            
            if (!newName) {
              if (!confirm('品名為空，確定要刪除此商品嗎？')) return;
              try {
                const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/item/delete`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ uid: currentUser?.userId || 'admin', itemId: item.id })
                });
                const data = await res.json();
                if (data.success) {
                  if (typeof fetchGroupBuyData === 'function') fetchGroupBuyData(currentGid);
                } else {
                  alert('刪除失敗');
                }
              } catch(err) { console.error(err); }
              return;
            }

            if (isNaN(newPrice)) { alert('價格不能為空'); return; }
            
            try {
              const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/item/save`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  uid: currentUser?.userId || 'admin',
                  item: { ...item, name: newName, price: newPrice }
                })
              });
              const data = await res.json();
              if (data.success) {
                alert('修改成功！');
                if (typeof fetchGroupBuyData === 'function') fetchGroupBuyData(currentGid);
              } else {
                alert('修改失敗');
              }
            } catch(err) { console.error(err); }
          };
        }
      }
    }

    return card;
  };

  const isAllView = (activeCategoryFilter === '全部' && (!currentSearchQuery || currentSearchQuery.trim() === ''));

  if (!isAllView) {
    applyDenseGrid(gbItemsGrid);
    
    filtered.forEach(item => {
      gbItemsGrid.appendChild(createItemCard(item));
    });
  } else {
    gbItemsGrid.style.display = 'block';
    
    const groups = {};
    filtered.forEach(item => {
      const cat = item.category || '未分類';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });
    
    const primaryCategories = ['堅果類', '蔬果系列', '果乾系列'];
    const sortedCats = Object.keys(groups).sort((a, b) => {
      const idxA = primaryCategories.indexOf(a);
      const idxB = primaryCategories.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    sortedCats.forEach(cat => {
      const groupDiv = document.createElement('div');
      groupDiv.style.marginBottom = '10px';
      groupDiv.style.background = 'transparent';
      
      const titleEl = document.createElement('div');
      titleEl.style.cssText = 'font-size:13px; font-weight:bold; color:#1e293b; margin:2px 0 6px; display:flex; align-items:center; gap:6px;';
      titleEl.innerHTML = `<span style="width:3px; height:14px; background:#10b981; border-radius:2px; display:inline-block;"></span>${cat}`;
      groupDiv.appendChild(titleEl);
      
      const gridDiv = document.createElement('div');
      applyDenseGrid(gridDiv);
      
      groups[cat].forEach(item => {
        gridDiv.appendChild(createItemCard(item));
      });
      
      groupDiv.appendChild(gridDiv);
      gbItemsGrid.appendChild(groupDiv);
    });
  }

}

window.forceOpenDetail = function(itemId) {
  if (!currentGroupBuyData || !currentGroupBuyData.items) return;
  const item = currentGroupBuyData.items.find(i => i.id === itemId);
  if (item) {
    openItemDetail(item);
  }
};

function openItemDetail(item) {
  selectedDetailItem = item;
  detailQty = currentCart[item.id] || 1;

  if (itemDetailCategory) itemDetailCategory.innerText = item.category || '商品';
  if (itemDetailName) itemDetailName.innerText = item.name;
  if (itemDetailPrice) itemDetailPrice.innerText = item.price;
  if (itemDetailUnit) itemDetailUnit.innerText = item.unit ? `/ ${item.unit}` : '';
  if (itemDetailDesc) itemDetailDesc.innerHTML = (item.description || '暫無詳細說明').replace(/\n/g, '<br/>');

  if (itemDetailImgContainer) {
    if (item.imageUrl) {
      itemDetailImgContainer.innerHTML = `<img src="${item.imageUrl}" alt="${item.name}" style="max-width:100%;max-height:140px;object-fit:contain;border-radius:8px;" />`;
    } else {
      itemDetailImgContainer.innerHTML = `<span style="font-size:48px;">📦</span>`;
    }
  }

  // 外部連結「點我進入」處理
  if (itemDetailLinkContainer && itemDetailLinkBtn && itemDetailLinkText) {
    if (item.linkUrl) {
      itemDetailLinkBtn.href = item.linkUrl;
      itemDetailLinkText.innerText = item.linkText || '點我進入網站';
      itemDetailLinkContainer.classList.remove('hidden');
    } else {
      itemDetailLinkContainer.classList.add('hidden');
    }
  }

  if (detailQtyNum) detailQtyNum.innerText = detailQty;
  if (itemDetailModal) itemDetailModal.classList.remove('hidden');
}

async function saveCartToBackend(opts) {
  opts = opts || {};
  const uid = (typeof getGbBuyerUid === 'function' && getGbBuyerUid()) || '';
  if (!currentGroupBuyData || !currentGroupBuyData.active) return;
  if (!uid) {
    if (opts.silent) return;
    const msg = '請先填寫姓名與電話，或等 LINE 登入完成後再按一次 +1';
    reportSystemLog('團購下單', msg, { gid: currentGid || 'default', cart: currentCart });
    alert(msg);
    return;
  }
  
  const gbHeaderNameInput = document.getElementById('gb-header-name');
  const gbHeaderPhoneInput = document.getElementById('gb-header-phone');
  const oldOrder = findMyGroupBuyOrder(currentGroupBuyData.orders);
  const defaultName = (oldOrder && oldOrder.userName) ? oldOrder.userName : ((currentUser && currentUser.displayName) || '未命名');
  const defaultPhone = (oldOrder && oldOrder.userPhone) ? oldOrder.userPhone : '';
  
  const name = gbHeaderNameInput && gbHeaderNameInput.value.trim() ? gbHeaderNameInput.value.trim() : defaultName;
  const phone = gbHeaderPhoneInput ? gbHeaderPhoneInput.value.trim() : defaultPhone;
  const note = (oldOrder && oldOrder.note) ? oldOrder.note : '';
  persistGbBuyerProfile(true);
  if (typeof restoreMyGroupBuyCart === 'function') restoreMyGroupBuyCart();
  let itemsToSave = currentCart;
  if (!gbCartRestoredFromServer && oldOrder && oldOrder.items) {
    itemsToSave = { ...oldOrder.items };
    Object.keys(currentCart || {}).forEach(id => {
      if ((currentCart[id] || 0) > (itemsToSave[id] || 0)) itemsToSave[id] = currentCart[id];
    });
  }
  
  try {
    const res = await fetch('/api/groupbuy/' + encodeURIComponent(currentGid || 'default') + '/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: uid, userName: name, userPhone: phone, userPictureUrl: (currentUser && currentUser.pictureUrl) || '',
        items: itemsToSave,
        replace: !!gbCartRestoredFromServer,
        paymentMethod: 'none',
        paymentNote: '',
        note: note
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      const msg = data.error || '訂單沒有存到伺服器，請再按一次 +1';
      if (res.status === 403 || /團購已關閉/.test(msg)) {
        if (currentGroupBuyData) currentGroupBuyData.active = false;
        if (!opts.silent) alert(msg);
        return;
      }
      if (!opts.silent) {
        reportSystemLog('團購下單', msg, { status: res.status, gid: currentGid || 'default', uid: uid, cart: currentCart });
        alert(msg);
      }
      return;
    }
    if (!opts.silent) await fetchGroupBuyData({ forceDetail: true });
  } catch(e) {
    console.error('發送訂單失敗:', e);
    if (!opts.silent) {
      reportSystemLog('團購下單', '網路不穩，訂單可能沒存到', { message: e && e.message ? e.message : String(e), gid: currentGid || 'default', uid: uid, cart: currentCart });
      alert('網路不穩，訂單可能沒存到，請再按一次 +1');
    }
  }
}

function updateCartBar() {
  let count = 0;
  let sum = 0;

  if (currentGroupBuyData && currentGroupBuyData.items) {
    for (const [itemId, qty] of Object.entries(currentCart)) {
      if (qty > 0) {
        count += qty;
        const p = currentGroupBuyData.items.find(i => i.id === itemId);
        if (p) sum += (p.price || 0) * qty;
      }
    }
  }

  const headerTotal = document.getElementById('gb-header-total');
  const headerSum = document.getElementById('gb-header-sum');
  const cartJumpBtn = document.getElementById('btn-cart-jump');

  if (headerSum) headerSum.innerText = sum;

  if (headerTotal) {
    if (count > 0 && groupBuyView && !groupBuyView.classList.contains('hidden')) {
      headerTotal.classList.remove('hidden');
      if (cartJumpBtn) cartJumpBtn.classList.remove('hidden');
    } else {
      headerTotal.classList.add('hidden');
      if (cartJumpBtn) cartJumpBtn.classList.add('hidden');
    }
  }
}

function renderSummaryTab() {
  if (!currentGroupBuyData || !gbPaneSummary) return;

  const isUserAdmin = checkIsAdmin();
  const totalsContainer = document.getElementById('gb-summary-totals');
  const ordersContainer = document.getElementById('gb-orders-list');
  const orders = currentGroupBuyData.orders || {};
  const itemsMap = {}; // itemId -> { name, price, totalQty }

  if (currentGroupBuyData.items) {
    currentGroupBuyData.items.forEach(i => {
      itemsMap[i.id] = { name: i.name, price: i.price, category: i.category, qty: 0 };
    });
  }

  let totalRevenue = 0;
  let totalOrderCount = Object.keys(orders).length;

  Object.values(orders).forEach(ord => {
    if (ord.items) {
      for (const [itemId, qty] of Object.entries(ord.items)) {
        if (itemsMap[itemId] && qty > 0) {
          itemsMap[itemId].qty += qty;
          totalRevenue += itemsMap[itemId].price * qty;
        }
      }
    }
  });

  // 1. 渲染全體加總表格（品項排名可點擊進入詳情）
  if (totalsContainer) {
    const orderedItems = Object.values(itemsMap).filter(x => x.qty > 0);
    orderedItems.sort((a, b) => b.qty - a.qty); // 依數量排名
    if (orderedItems.length === 0) {
      totalsContainer.innerHTML = '<div style="color:#888; text-align:center; padding:15px;">目前尚無下單資料</div>';
    } else {
      totalsContainer.innerHTML = '';
      const table = document.createElement('table');
      table.style.cssText = 'width:100%; border-collapse:collapse; margin-bottom:15px;';
      table.innerHTML = '';
      
      let theadHtml = `<thead><tr>
        <th style="border:1px solid #dee2e6;padding:8px;font-size:13px;background:#e9ecef;white-space:nowrap;">排名</th>
        <th style="border:1px solid #dee2e6;padding:8px;font-size:13px;background:#e9ecef;">品項名稱</th>
        <th style="border:1px solid #dee2e6;padding:8px;font-size:13px;background:#e9ecef;white-space:nowrap;">單價</th>
        <th style="border:1px solid #dee2e6;padding:8px;font-size:13px;background:#e9ecef;white-space:nowrap;">數量</th>`;
      
      if (isUserAdmin) {
        theadHtml += `<th style="border:1px solid #dee2e6;padding:8px;font-size:13px;background:#e9ecef;white-space:nowrap;">小計</th>`;
      }
      theadHtml += `</tr></thead>`;
      table.innerHTML = theadHtml;
      
      const tbody = document.createElement('tbody');

      orderedItems.forEach((x, idx) => {
        const itemObj = (currentGroupBuyData.items || []).find(i => i.name === x.name);
        const contentsText = itemObj ? (itemObj.contents || itemObj.description || '') : '';

        const tr = document.createElement('tr');
        const rankEmoji = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`;
        
        let rowHtml = `
          <td style="border:1px solid #dee2e6;padding:8px;font-size:13px;text-align:center;">${rankEmoji}</td>
          <td style="border:1px solid #dee2e6;padding:8px;font-size:13px;"><span style="cursor:pointer;color:#2563eb;text-decoration:underline;margin-right:8px;" class="gb-rank-item-name"><strong>${x.name}</strong></span><span class="gb-rank-item-buyers" style="cursor:pointer;font-size:14px;" title="查看購買名單">👥</span></td>
          <td style="border:1px solid #dee2e6;padding:8px;font-size:13px;text-align:center;">$${x.price}</td>
          <td style="border:1px solid #dee2e6;padding:8px;font-size:13px;text-align:center;"><strong style="color:#27ae60;font-size:15px;">${x.qty}</strong></td>
        `;
        
        if (isUserAdmin) {
          rowHtml += `<td style="border:1px solid #dee2e6;padding:8px;font-size:13px;text-align:center;">$${x.price * x.qty}</td>`;
        }
        
        tr.innerHTML = rowHtml;

        const nameSpan = tr.querySelector('.gb-rank-item-name');
        const buyersSpan = tr.querySelector('.gb-rank-item-buyers');
        if (itemObj) {
          if (nameSpan) {
            nameSpan.onclick = () => {
              if (typeof gbTabItems !== 'undefined' && gbTabItems) gbTabItems.click();
              activeCategoryFilter = itemObj.category || '全部';
              renderCategoryNav();
              window.activeExpandedItemId = itemObj.id;
              renderItemsGrid();
              setTimeout(() => {
                const card = document.getElementById('gb-item-card-' + itemObj.id);
                if (card) {
                  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  card.style.transition = 'box-shadow 0.3s';
                  card.style.boxShadow = '0 0 15px rgba(37,99,235,0.6)';
                  setTimeout(() => card.style.boxShadow = '', 2000);
                }
              }, 100);
            };
          }
          if (buyersSpan) {
            buyersSpan.onclick = () => {
            const buyers = [];
            let totalItemQty = 0;
            const orders = currentGroupBuyData.orders || {};
            Object.values(orders).forEach(ord => {
              const q = ord.items && ord.items[itemObj.id];
              if (q > 0) {
                const avatarHtml = ord.userPictureUrl ? `<img src="${ord.userPictureUrl}" style="width:20px;height:20px;border-radius:50%;vertical-align:middle;margin-right:4px;">` : '👤';
                buyers.push(`- ${avatarHtml} ${ord.userName} : ${q} ${itemObj.unit || ''}`);
                totalItemQty += q;
              }
            });
            
            let extraInfo = '';
            if (buyers.length > 0) {
              extraInfo = `\n\n【目前購買名單】(總共 ${totalItemQty} ${itemObj.unit || ''})\n` + buyers.join('\n');
            } else {
              extraInfo = `\n\n【目前購買名單】\n目前尚未有任何人購買。`;
            }

            const tempItem = { ...itemObj, description: (itemObj.description || '暫無詳細說明') + extraInfo };
              openItemDetail(tempItem);
            };
          }
        }
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);

      if (isUserAdmin) {
        const tfoot = document.createElement('tfoot');
        tfoot.innerHTML = `<tr><td colspan="4" style="border:1px solid #dee2e6;padding:8px;font-size:13px;text-align:right;"><strong>全體總計 (${totalOrderCount} 人)</strong></td><td style="border:1px solid #dee2e6;padding:8px;font-size:13px;text-align:center;"><strong style="color:#e74c3c;font-size:16px;">$${totalRevenue}</strong></td></tr>`;
        table.appendChild(tfoot);
      }
      
      totalsContainer.appendChild(table);
    }
  }

  // 2. 渲染個人訂購明細卡片
  if (ordersContainer) {
    ordersContainer.innerHTML = '';
    const orderList = Object.entries(orders).map(([k, v]) => ({ ...v, orderKey: k }));
    if (orderList.length === 0) {
      ordersContainer.innerHTML = '<div style="color:#888; text-align:center; padding:15px;">目前沒有個人明細</div>';
    } else {
      orderList.forEach(ord => {
        const card = document.createElement('div');
        card.className = 'gb-order-card';
        card.id = `gb-order-card-${ord.orderKey}`;

        const isPaid = ord.paymentStatus === 'paid';

        let itemsText = [];
        if (ord.items) {
          for (const [itemId, qty] of Object.entries(ord.items)) {
            const p = itemsMap[itemId];
            if (p && qty > 0) itemsText.push(`${p.name} × ${qty}`);
          }
        }

        let diffText = [];
        if (ord.lastConfirmedItems) {
          const allItemIds = new Set([...Object.keys(ord.items || {}), ...Object.keys(ord.lastConfirmedItems)]);
          allItemIds.forEach(itemId => {
            const newQty = (ord.items && ord.items[itemId]) || 0;
            const oldQty = ord.lastConfirmedItems[itemId] || 0;
            if (newQty > oldQty) {
              const p = itemsMap[itemId];
              if (p) diffText.push(`+ ${p.name} × ${newQty - oldQty}`);
            } else if (newQty < oldQty) {
              const p = itemsMap[itemId];
              if (p) diffText.push(`- ${p.name} × ${oldQty - newQty}`);
            }
          });
        }

        const cardBg = isPaid ? 'white' : '#fffbeb';
        const cardBorder = isPaid ? '#e2e8f0' : '#fde68a';
        card.style.cssText = `background:${cardBg}; border:1px solid ${cardBorder}; border-radius:12px; padding:12px; margin-bottom:12px; box-shadow:0 1px 3px rgba(0,0,0,0.05); position:relative; transition: background 0.3s;`;

        const statusBadge = isPaid 
          ? '<span style="color:#27ae60; font-weight:bold;">✅ 訂單確認</span>' 
          : '<span style="color:#e67e22; font-weight:bold;">⏳ 未確認</span>';

        let isUserSuperAdmin = false;
        if (typeof getEffectiveRole === 'function') {
          isUserSuperAdmin = getEffectiveRole().isSuperAdmin;
        }
        const phoneDisplay = (isUserAdmin && ord.userPhone) ? ` (${ord.userPhone})` : '';

        const adminBtn = isUserAdmin ? `
          <div style="display:flex; gap:8px;">
            <button class="delete-order-btn" style="border:1px solid #ef4444; background:transparent; color:#ef4444; padding:6px 12px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:bold;">🗑️ 刪除</button>
            <button class="paid-btn ${isPaid ? 'paid' : ''}" style="border:none; padding:6px 12px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:bold; ${isPaid ? 'background:#e2e8f0;color:#64748b;' : 'background:#2563eb;color:white;'}">${isPaid ? '取消確認' : '確認訂單'}</button>
          </div>
        ` : '';

        card.innerHTML = `
          <div class="gb-order-header">
            <span>${ord.userPictureUrl ? `<img src="${ord.userPictureUrl}" style="width:24px;height:24px;border-radius:50%;vertical-align:middle;margin-right:6px;">` : '👤 '}${ord.userName}${phoneDisplay}</span>
            <span>$${ord.totalAmount} | ${statusBadge}</span>
          </div>
          <div style="font-size:13px; color:#495057; margin-bottom:4px;">
            <strong>品項：</strong>${itemsText.join(', ') || '無'}
          </div>
          ${diffText.length > 0 ? `<div style="font-size:13px; color:#2563eb; margin-bottom:4px; font-weight:bold;">🔄 新增/刪除異動：${diffText.join(', ')}</div>` : ''}
          ${ord.note ? `<div style="font-size:12px; color:#2980b9; margin-top:4px;">📝 備註: ${ord.note}</div>` : ''}
          ${adminBtn ? `<div style="display:flex; justify-content:flex-end; margin-top:8px;">${adminBtn}</div>` : ''}
        `;

        if (isUserAdmin) {
          const btnPaid = card.querySelector('.paid-btn');
          if (btnPaid) {
            btnPaid.onclick = async () => {
              const newStatus = isPaid ? 'unverified' : 'paid';
              try {
                await fetch(`/api/groupbuy/${currentGid || 'default'}/mark_paid`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ uid: currentUser?.userId || 'admin', targetUid: ord.orderKey, status: newStatus })
                });
              } catch(e) { console.error(e); }
            };
          }
          const btnDelete = card.querySelector('.delete-order-btn');
          if (btnDelete) {
            btnDelete.onclick = async () => {
              if (confirm(`確定要刪除 ${ord.userName} 的訂單嗎？此操作無法還原。`)) {
                try {
                  const delRes = await fetch(`/api/groupbuy/${currentGid || 'default'}/delete_order`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      uid: currentUser?.userId || '',
                      targetUid: ord.orderKey || ord.userId || ''
                    })
                  });
                  const delData = await delRes.json().catch(() => ({}));
                  if (delData && delData.removed === false) {
                    alert('刪除失敗，找不到這筆訂單');
                    return;
                  }
                  
                  const gbUserName = document.getElementById('gb-header-name');
                  const gbUserPhone = document.getElementById('gb-header-phone');
                  const n = (gbUserName && gbUserName.value.trim().toLowerCase()) || '';
                  const p = (gbUserPhone && gbUserPhone.value.trim()) || '';
                  const keyPhone = (n && p) ? `${n}_${p}` : n;
                  const keyUid = (currentUser && currentUser.userId) ? currentUser.userId : null;
                  if (ord.orderKey === keyUid || ord.orderKey === keyPhone || ord.userId === keyUid) {
                    currentCart = {};
                  }
                  
                  if (typeof fetchGroupBuyData === 'function') await fetchGroupBuyData();
                } catch(e) { console.error(e); }
              }
            };
          }
        }

        ordersContainer.appendChild(card);
      });
    }
  }
}

function populateAdminFields() {
  if (!currentGroupBuyData) return;
  const p = currentGroupBuyData.paymentSettings || {};
  if (btnGbAdminToggle) {
    const knob = btnGbAdminToggle.querySelector('.toggle-knob');
    const lblOpen = document.getElementById('lbl-open');
    const lblClose = document.getElementById('lbl-close');
    if (currentGroupBuyData.active) {
      btnGbAdminToggle.style.background = '#10b981';
      if (knob) knob.style.transform = 'translateX(24px)';
      if (lblOpen) lblOpen.style.color = '#10b981';
      if (lblClose) lblClose.style.color = '#cbd5e1';
    } else {
      btnGbAdminToggle.style.background = '#cbd5e1';
      if (knob) knob.style.transform = 'translateX(0)';
      if (lblOpen) lblOpen.style.color = '#cbd5e1';
      if (lblClose) lblClose.style.color = '#ef4444';
    }
  }
  
  const btnGbAdminHiddenToggle = document.getElementById('btn-gb-admin-hidden-toggle');
  if (btnGbAdminHiddenToggle) {
    const knob2 = btnGbAdminHiddenToggle.querySelector('.toggle-knob');
    const lblShow = document.getElementById('lbl-show');
    const lblHide = document.getElementById('lbl-hide');
    if (!currentGroupBuyData.hiddenFromLobby) {
      // 顯示
      btnGbAdminHiddenToggle.style.background = '#10b981';
      if (knob2) knob2.style.transform = 'translateX(24px)';
      if (lblShow) lblShow.style.color = '#10b981';
      if (lblHide) lblHide.style.color = '#cbd5e1';
    } else {
      // 隱藏
      btnGbAdminHiddenToggle.style.background = '#cbd5e1';
      if (knob2) knob2.style.transform = 'translateX(0)';
      if (lblShow) lblShow.style.color = '#cbd5e1';
      if (lblHide) lblHide.style.color = '#ef4444';
    }
  }
  if (gbAdminTitleInput) gbAdminTitleInput.value = currentGroupBuyData.title || '';
  if (gbAdminNoticeInput) gbAdminNoticeInput.value = currentGroupBuyData.notice || '';
  if (gbAdminHiddenLobbyInput) gbAdminHiddenLobbyInput.checked = !!currentGroupBuyData.hiddenFromLobby;
  if (gbAdminLinepayLink) gbAdminLinepayLink.value = p.linePayLink || '';
  if (gbAdminLinepayQr) gbAdminLinepayQr.value = p.linePayQrUrl || '';
  if (gbAdminBankCode) gbAdminBankCode.value = p.bankCode || '';
  if (gbAdminBankName) gbAdminBankName.value = p.bankName || '';
  if (gbAdminBankAccount) gbAdminBankAccount.value = p.bankAccount || '';
  renderAdminItemsList();
}

function renderAdminItemsList() {
  const container = document.getElementById('gb-admin-items-list');
  const countSpan = document.getElementById('gb-admin-items-count');
  if (!container || !currentGroupBuyData) return;

  if (!Array.isArray(currentGroupBuyData.items) || currentGroupBuyData.items.length === 0) {
    currentGroupBuyData.items = getZhanRongDefaultItemsClient();
  }

  const items = currentGroupBuyData.items;
  if (countSpan) countSpan.innerText = items.length;

  if (items.length === 0) {
    container.innerHTML = '<div style="color:#888; text-align:center; padding:15px;">尚無商品，請點擊上方按鈕新增！</div>';
    return;
  }

  let html = '<div style="display:flex; flex-direction:column; gap:6px;">';
  items.forEach(item => {
    html += `
      <div style="display:flex; justify-content:space-between; align-items:center; background:#f8f9fa; padding:8px 12px; border-radius:8px; border:1px solid #e9ecef;">
        <div style="flex:1;">
          <span style="font-size:11px; background:#e0e0e0; color:#333; padding:2px 6px; border-radius:4px; margin-right:6px;">${item.category || '自訂'}</span>
          <strong style="font-size:14px;">${item.name}</strong>
          <span style="color:#e74c3c; font-weight:bold; margin-left:8px;">$${item.price}</span>
          ${item.unit ? `<span style="font-size:12px; color:#888;">/${item.unit}</span>` : ''}
        </div>
        <button class="btn-secondary btn-edit-item" data-id="${item.id}" style="padding:4px 10px; font-size:12px; background:#3498db; color:white; border-radius:6px;">✏️ 編輯</button>
      </div>
    `;
  });
  html += '</div>';
  container.innerHTML = html;

  // 綁定編輯按鈕事件
  container.querySelectorAll('.btn-edit-item').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.id;
      const targetItem = items.find(i => i.id === id);
      if (targetItem) openItemEditModal(targetItem);
    };
  });
}

function closeItemEditModal() {
  const modal = document.getElementById('gbItemEditModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.style.removeProperty('display');
    modal.style.removeProperty('opacity');
    modal.style.removeProperty('z-index');
  }
}

function openItemEditModal(item = null) {
    const modal = document.getElementById('gbItemEditModal');
  const title = document.getElementById('gb-item-edit-title');
  const idInput = document.getElementById('gb-edit-item-id');
  const catInput = document.getElementById('gb-edit-item-category');
  const nameInput = document.getElementById('gb-edit-item-name');
  const priceInput = document.getElementById('gb-edit-item-price');
  
  const linkTextInput = document.getElementById('gb-edit-item-linktext');
  const descInput = document.getElementById('gb-edit-item-desc');
  const contentsInput = document.getElementById('gb-edit-item-contents');
  const linkUrlInput = document.getElementById('gb-edit-item-linkurl');
  const imgUrlInput = document.getElementById('gb-edit-item-imgurl');
  const btnDelete = document.getElementById('btn-gb-delete-item');

  const suggestions = document.getElementById('gb-category-suggestions');
  if (suggestions && currentGroupBuyData && currentGroupBuyData.items) {
    const cats = new Set();
    currentGroupBuyData.items.forEach(i => { if (i.category) cats.add(i.category); });
    suggestions.innerHTML = Array.from(cats).map(c => `<option value="${c}">`).join('');
  }


  if (item) {
    if (title) title.innerText = '✏️ 編輯商品品項';
    if (idInput) idInput.value = item.id;
    if (catInput) catInput.value = item.category || '';
    if (nameInput) nameInput.value = item.name || '';
    if (priceInput) priceInput.value = item.price || '';
    
    if (linkTextInput) linkTextInput.value = item.linkText || '';
    if (descInput) descInput.value = item.description || '';
    if (contentsInput) contentsInput.value = item.contents || '';
    if (linkUrlInput) linkUrlInput.value = item.linkUrl || '';
    if (imgUrlInput) imgUrlInput.value = item.imageUrl || '';
    if (btnDelete) btnDelete.classList.remove('hidden');
  } else {
    if (title) title.innerText = '➕ 新增自訂商品品項';
    if (idInput) idInput.value = '';
    if (catInput) catInput.value = activeCategoryFilter !== '全部' ? activeCategoryFilter : '';
    if (nameInput) nameInput.value = '';
    if (priceInput) priceInput.value = '';
    
    if (linkTextInput) linkTextInput.value = '點我進入網站';
    if (descInput) descInput.value = '';
    if (linkUrlInput) linkUrlInput.value = '';
    if (imgUrlInput) imgUrlInput.value = '';
    if (btnDelete) btnDelete.classList.add('hidden');
  }

  if (modal) { document.body.appendChild(modal); modal.classList.remove('hidden'); modal.style.setProperty('display', 'flex', 'important'); modal.style.setProperty('opacity', '1', 'important'); modal.style.setProperty('z-index', '999999', 'important'); }
}

// 綁定事件監聽
function initGroupBuyEvents() {
  if (btnGroupBuyNav) {
    btnGroupBuyNav.onclick = () => openGroupBuyPage();
  }
  if (btnEnterGroupBuy) {
    btnEnterGroupBuy.onclick = () => openGroupBuyPage();
  }
  if (btnBackGroupBuy) {
    btnBackGroupBuy.onclick = () => {
      if (groupBuyView) groupBuyView.classList.add('hidden');
      document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
      renderLobby();
      if (groupBuyCartBar) groupBuyCartBar.classList.add('hidden');
    };
  }

  // 頁籤切換
  if (gbTabItems) {
    gbTabItems.onclick = () => {
      gbTabItems.classList.add('active');
      gbTabSummary.classList.remove('active');
      if (gbTabAdmin) gbTabAdmin.classList.remove('active');

      gbPaneItems.classList.add('active');
      gbPaneItems.classList.remove('hidden');
      gbPaneSummary.classList.remove('active');
      gbPaneSummary.classList.add('hidden');
      if (gbPaneAdmin) {
        gbPaneAdmin.classList.remove('active');
        gbPaneAdmin.classList.add('hidden');
      }
      updateCartBar();
    };
  }
  if (gbTabSummary) {
    gbTabSummary.onclick = () => {
      gbTabSummary.classList.add('active');
      gbTabItems.classList.remove('active');
      if (gbTabAdmin) gbTabAdmin.classList.remove('active');

      gbPaneSummary.classList.add('active');
      gbPaneSummary.classList.remove('hidden');
      gbPaneItems.classList.remove('active');
      gbPaneItems.classList.add('hidden');
      if (gbPaneAdmin) {
        gbPaneAdmin.classList.remove('active');
        gbPaneAdmin.classList.add('hidden');
      }
      renderSummaryTab();
      if (groupBuyCartBar) groupBuyCartBar.classList.add('hidden');
    };
  }
  if (gbTabAdmin) {
    gbTabAdmin.onclick = () => {
      gbTabAdmin.classList.add('active');
      gbTabItems.classList.remove('active');
      gbTabSummary.classList.remove('active');

      if (gbPaneAdmin) {
        gbPaneAdmin.classList.add('active');
        gbPaneAdmin.classList.remove('hidden');
      }
      if (gbPaneItems) {
        gbPaneItems.classList.remove('active');
        gbPaneItems.classList.add('hidden');
      }
      if (gbPaneSummary) {
        gbPaneSummary.classList.remove('active');
        gbPaneSummary.classList.add('hidden');
      }
      if (groupBuyCartBar) groupBuyCartBar.classList.add('hidden');
      populateAdminFields();
    };
  }



  const btnCartJump = document.getElementById('btn-cart-jump');
  if (btnCartJump) {
    btnCartJump.onclick = () => {
      if (gbTabSummary) gbTabSummary.click();
      setTimeout(() => {
        const gbUserName = document.getElementById('gb-header-name');
        const gbUserPhone = document.getElementById('gb-header-phone');
        const n = (gbUserName && gbUserName.value.trim().toLowerCase()) || '';
        const p = (gbUserPhone && gbUserPhone.value.trim()) || '';
        
        let foundKey = null;
        if (currentGroupBuyData && currentGroupBuyData.orders) {
          const uid = currentUser && currentUser.userId;
          if (uid && currentGroupBuyData.orders[uid]) {
            foundKey = uid;
          } else if (uid) {
            foundKey = Object.keys(currentGroupBuyData.orders).find(k => currentGroupBuyData.orders[k] && currentGroupBuyData.orders[k].userId === uid) || null;
          }
          if (!foundKey && n) {
            const key1 = p ? `${n}_${p}` : n;
            if (currentGroupBuyData.orders[key1]) foundKey = key1;
          }
        }
        
        if (foundKey) {
          const card = document.getElementById(`gb-order-card-${foundKey}`);
          if (card) {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            card.style.transition = 'box-shadow 0.3s';
            card.style.boxShadow = '0 0 15px rgba(37,99,235,0.6)';
            setTimeout(() => card.style.boxShadow = '', 2000);
          }
        }
      }, 100);
    };
  }

  // 詳情 Modal 事件
  const btnCloseItemDetailBottom = document.getElementById('btn-close-item-detail-bottom');
  if (btnCloseItemDetail) {
    btnCloseItemDetail.onclick = () => itemDetailModal.classList.add('hidden');
  }
  if (btnCloseItemDetailBottom) {
    btnCloseItemDetailBottom.onclick = () => itemDetailModal.classList.add('hidden');
  }
  if (itemDetailModal) {
    itemDetailModal.onclick = (e) => {
      if (e.target === itemDetailModal) itemDetailModal.classList.add('hidden');
    };
  }
  if (btnDetailQtyMinus) {
    btnDetailQtyMinus.onclick = () => {
      if (detailQty > 0) {
        detailQty--;
        if (detailQtyNum) detailQtyNum.innerText = detailQty;
      }
    };
  }
  if (btnDetailQtyPlus) {
    btnDetailQtyPlus.onclick = () => {
      detailQty++;
      if (detailQtyNum) detailQtyNum.innerText = detailQty;
    };
  }
  if (btnDetailConfirmAdd) {
    btnDetailConfirmAdd.onclick = () => {
      if (selectedDetailItem) {
        if (detailQty > 0) {
          currentCart[selectedDetailItem.id] = detailQty;
        } else {
          delete currentCart[selectedDetailItem.id];
        }
        renderItemsGrid();
        updateCartBar();
        saveCartToBackend();
        itemDetailModal.classList.add('hidden');
      }
    };
  }

  // 結帳 Modal 事件
  if (btnGbOpenCheckout) {
    btnGbOpenCheckout.onclick = () => openCheckoutModal();
  }
  if (btnCloseCheckout) {
    btnCloseCheckout.onclick = () => groupBuyCheckoutModal.classList.add('hidden');
  }


  // 送出團購訂單
  if (btnSubmitGbOrder) {
    btnSubmitGbOrder.onclick = async () => {
      if (!currentGroupBuyData || !currentGroupBuyData.active) {
        alert('團購已關閉');
        return;
      }
      const name = gbUserName.value.trim();
      const phone = gbUserPhone.value.trim();
      if (!name || !phone) {
        alert('請填寫姓名與聯絡電話！');
        return;
      }
      const headerName = document.getElementById('gb-header-name');
      const headerPhone = document.getElementById('gb-header-phone');
      if (headerName) headerName.value = name;
      if (headerPhone) headerPhone.value = phone;
      persistGbBuyerProfile(true);
      if (typeof restoreMyGroupBuyCart === 'function') restoreMyGroupBuyCart();

      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/order`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uid: (typeof getGbBuyerUid === 'function' && getGbBuyerUid()) || (currentUser && currentUser.userId) || phone,
            userName: name, userPhone: phone, items: currentCart,
            replace: true,
            paymentMethod: 'none',
            paymentNote: '',
            note: gbOrderNote ? gbOrderNote.value.trim() : ''
          })
        });

        const data = await res.json();
        if (data.success) {
          alert('🎉 訂單已順利送出！');
          groupBuyCheckoutModal.classList.add('hidden');
          renderItemsGrid();
          updateCartBar();
        } else {
          const errMsg = data.error || '送出失敗';
          if (!/團購已關閉/.test(errMsg)) {
            reportSystemLog('團購結帳', errMsg, { gid: currentGid || 'default', cart: currentCart });
          }
          alert('送出失敗：' + errMsg);
        }
      } catch(e) {
        reportSystemLog('團購結帳', '發送訂單失敗', { message: e && e.message ? e.message : String(e), gid: currentGid || 'default', cart: currentCart });
        alert('發送訂單失敗：' + e.message);
      }
    };
  }

  // 一鍵複製統計表（商品品項 / 價格 / 數量 / 總計，可貼到 Excel）
  if (btnGbCopySummary) {
    btnGbCopySummary.onclick = () => {
      if (!currentGroupBuyData) return;
      const orders = currentGroupBuyData.orders || {};
      const itemsMap = {};
      (currentGroupBuyData.items || []).forEach(i => { itemsMap[i.id] = { name: i.name, price: Number(i.price) || 0, qty: 0 }; });

      Object.values(orders).forEach(ord => {
        if (ord.items) {
          for (const [id, qty] of Object.entries(ord.items)) {
            if (itemsMap[id] && qty > 0) itemsMap[id].qty += qty;
          }
        }
      });

      const rows = (currentGroupBuyData.items || [])
        .map(i => itemsMap[i.id])
        .filter(x => x && x.qty > 0);
      const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const tsvLines = ['商品品項\t價格\t數量\t總計'];
      const htmlRows = [];
      rows.forEach(x => {
        const total = x.price * x.qty;
        tsvLines.push([x.name, x.price, x.qty, total].join('\t'));
        htmlRows.push(`<tr><td style="border:1px solid #d1d5db;padding:4px 8px;font-weight:bold;">${esc(x.name)}</td><td style="border:1px solid #d1d5db;padding:4px 8px;text-align:right;">${x.price}</td><td style="border:1px solid #d1d5db;padding:4px 8px;text-align:right;">${x.qty}</td><td style="border:1px solid #d1d5db;padding:4px 8px;text-align:right;">${total}</td></tr>`);
      });
      const tsv = tsvLines.join('\n');
      const th = 'border:1px solid #9a3412;padding:6px 8px;background:#c2410c;color:#fff;font-weight:bold;';
      const html = `<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px;"><thead><tr><th style="${th}">商品品項</th><th style="${th}">價格</th><th style="${th}">數量</th><th style="${th}">總計</th></tr></thead><tbody>${htmlRows.join('')}</tbody></table>`;

      const fallbackCopy = () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(tsv).then(() => alert('已複製團購表單，可貼到 Excel／試算表')).catch(() => prompt('請手動複製：', tsv));
        } else {
          prompt('請手動複製：', tsv);
        }
      };

      if (navigator.clipboard && window.ClipboardItem && window.isSecureContext) {
        const item = new ClipboardItem({
          'text/plain': new Blob([tsv], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' })
        });
        navigator.clipboard.write([item]).then(() => {
          alert('已複製團購表單，可貼到 Excel／試算表');
        }).catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
    };
  }

  // 團購設定子頁籤切換 (主題設定 / 收款設定 / 商品設定)
  const subBtnTheme = document.getElementById('btn-admin-subtab-theme');
  const subBtnItems = document.getElementById('btn-admin-subtab-items');

  const subPaneTheme = document.getElementById('gb-admin-subpane-theme');
  const subPaneItems = document.getElementById('gb-admin-subpane-items');

  function switchAdminSubTab(target) {
    [subBtnTheme, subBtnItems].forEach(b => {
      if (b) {
        b.style.background = 'transparent';
        b.style.color = '#64748b';
        b.style.boxShadow = 'none';
      }
    });
    if (subPaneTheme) subPaneTheme.classList.add('hidden');
    if (subPaneItems) subPaneItems.classList.add('hidden');

    if (target === 'theme') {
      if (subBtnTheme) { subBtnTheme.style.background = 'white'; subBtnTheme.style.color = '#2563eb'; subBtnTheme.style.boxShadow = '0 2px 5px rgba(0,0,0,0.06)'; }
      if (subPaneTheme) subPaneTheme.classList.remove('hidden');
    } else if (target === 'payment') {
      if (subBtnPayment) { subBtnPayment.style.background = 'white'; subBtnPayment.style.color = '#2563eb'; subBtnPayment.style.boxShadow = '0 2px 5px rgba(0,0,0,0.06)'; }
      if (subPanePayment) subPanePayment.classList.remove('hidden');
    } else if (target === 'items') {
      if (subBtnItems) { subBtnItems.style.background = 'white'; subBtnItems.style.color = '#2563eb'; subBtnItems.style.boxShadow = '0 2px 5px rgba(0,0,0,0.06)'; }
      if (subPaneItems) subPaneItems.classList.remove('hidden');
    }
  }

  if (subBtnTheme) subBtnTheme.onclick = () => switchAdminSubTab('theme');
  if (subBtnItems) subBtnItems.onclick = () => switchAdminSubTab('items');

  const btnSaveThemeSettings = document.querySelector('.btn-save-theme-settings');
  if (btnSaveThemeSettings) {
    btnSaveThemeSettings.onclick = async () => {
      const payload = {
        uid: currentUser.userId,
        title: gbAdminTitleInput ? gbAdminTitleInput.value.trim() : '',
        notice: gbAdminNoticeInput ? gbAdminNoticeInput.value.trim() : '',
        hiddenFromLobby: gbAdminHiddenLobbyInput ? gbAdminHiddenLobbyInput.checked : false
      };
      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/settings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) alert('✅ 團購設定已儲存！');
      } catch(e) { alert('儲存失敗：' + e.message); }
    };
  }

  // 管理員開關團購
  if (btnGbAdminToggle) {
    btnGbAdminToggle.onclick = async () => {
      if (!currentGroupBuyData) return;
      const newActive = !currentGroupBuyData.active;
      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/toggle`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: currentUser?.userId || 'admin', active: newActive })
        });
        const result = await res.json();
        if (result.success) {
          currentGroupBuyData.active = result.active;
          populateAdminFields();
          await fetchGroupBuyData();
          alert(result.active ? '✅ 團購已成功開啟！大廳即刻公開顯示團購選購入口按鈕。' : '🔴 團購已成功關閉！大廳即刻隱藏該團購選購入口。');
        }
      } catch(e) { alert('切換失敗：' + e.message); }
    };
  }

  // 管理員建立全新團購活動
  const btnCreateNewCampaign = document.getElementById('btn-gb-create-new-campaign');
  if (btnCreateNewCampaign) {
    btnCreateNewCampaign.onclick = async () => {
      const title = prompt('➕ 請輸入新團購活動的名稱：\n(例如: 🥤 50嵐 暑期涼爽手搖飲團購)', '🥤 暑期飲料涼爽團購');
      if (!title || !title.trim()) return;

      try {
        const res = await fetch('/api/groupbuy_create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: title.trim() })
        });
        const result = await res.json();
        if (result.success) {
          currentGid = result.gid;
          await fetchGroupBuyData();
          alert(`✅ 已成功建立並開啟新團購活動：「${result.data.title}」！\n大廳已即時出現專屬選購入口按鈕。`);
        }
      } catch(e) { alert('建立新團購失敗：' + e.message); }
    };
  }

  // 管理員儲存設定
  if (btnGbSaveSettings) {
    btnGbSaveSettings.onclick = async () => {
      const payload = {
        uid: currentUser.userId,
        title: gbAdminTitleInput.value.trim(),
        notice: gbAdminNoticeInput.value.trim(),
        hiddenFromLobby: gbAdminHiddenLobbyInput ? gbAdminHiddenLobbyInput.checked : false
      };
      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/settings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) alert('✅ 團購設定已儲存！');
      } catch(e) { alert('儲存失敗：' + e.message); }
    };
  }

  // 管理員清空所有訂單
  if (btnGbClearOrders) {
    btnGbClearOrders.onclick = async () => {
      if (!confirm('⚠️ 確定要清空全體成員的訂單資料嗎？此動作無法復原！')) return;
      try {
        await fetch(`/api/groupbuy/${currentGid || 'default'}/clear_orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: currentUser.userId })
        });
        currentCart = {};
        alert('✅ 已成功清空所有訂單');
      } catch(e) { alert('清空失敗：' + e.message); }
    };
  }

  // 一鍵帶入展榮商號菜單
  const btnImportZhanRong = document.getElementById('btn-gb-import-zhanrong');
  if (btnImportZhanRong) {
    btnImportZhanRong.onclick = async () => {
      if (!confirm('✨ 確定要一鍵載入展榮商號的 10 款熱銷商品與圖片嗎？')) return;
      const zhanRongItems = getZhanRongDefaultItemsClient();
      if (!currentGroupBuyData) currentGroupBuyData = {};
      currentGroupBuyData.items = zhanRongItems;
      currentGroupBuyData.title = '🛒 展榮商號 鹿港傳承團購專區 (1986)';
      currentGroupBuyData.notice = '';

      try {
        await fetch(`/api/groupbuy/${currentGid || 'default'}/settings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uid: currentUser?.userId || 'admin',
            title: currentGroupBuyData.title,
            notice: currentGroupBuyData.notice,
            items: zhanRongItems
          })
        });
      } catch(e) { console.error(e); }

      renderGroupBuyUI(currentGroupBuyData);
      alert('✅ 已成功一鍵載入預設熱銷商品菜單與圖片！');
    };
  }

  // 管理員將目前商品儲存為「一鍵帶入」預設範本 UI 操作 (彈窗命名確認)
  const btnSaveAsPreset = document.getElementById('btn-gb-save-as-preset');
  const gbSavePresetModal = document.getElementById('gbSavePresetModal');
  const btnCloseSavePreset = document.getElementById('btn-close-save-preset');
  const btnCancelSavePreset = document.getElementById('btn-cancel-save-preset');
  const btnConfirmSavePreset = document.getElementById('btn-confirm-save-preset');
  const gbPresetNameInput = document.getElementById('gb-preset-name-input');
  const gbPresetItemsPreview = document.getElementById('gb-preset-items-preview');
  const gbPresetSelect = document.getElementById('gb-preset-select');

  if (btnCloseSavePreset) btnCloseSavePreset.onclick = () => gbSavePresetModal.classList.add('hidden');
  if (btnCancelSavePreset) btnCancelSavePreset.onclick = () => gbSavePresetModal.classList.add('hidden');
  if (gbSavePresetModal) {
    gbSavePresetModal.onclick = (e) => {
      if (e.target === gbSavePresetModal) gbSavePresetModal.classList.add('hidden');
    };
  }

  if (btnSaveAsPreset) {
    btnSaveAsPreset.onclick = () => {
      const items = currentGroupBuyData?.items || [];
      if (items.length === 0) {
        alert('目前商品清單為空，無法設為預設範本！請先新增商品。');
        return;
      }
      if (gbPresetNameInput) gbPresetNameInput.value = `展榮商號 鹿港傳承名產 (${items.length} 項)`;
      if (gbPresetItemsPreview) {
        gbPresetItemsPreview.innerHTML = items.map(i => `• [${i.category || '自訂'}] ${i.name} ($${i.price})`).join('<br/>');
      }
      if (gbSavePresetModal) gbSavePresetModal.classList.remove('hidden');
    };
  }

  if (btnConfirmSavePreset) {
    btnConfirmSavePreset.onclick = async () => {
      const items = currentGroupBuyData?.items || [];
      const presetName = gbPresetNameInput ? gbPresetNameInput.value.trim() : '';
      if (!presetName) {
        alert('請輸入範本名稱！');
        return;
      }

      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/save_preset`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items, presetName })
        });
        const result = await res.json();
        if (result.success) {
          if (gbSavePresetModal) gbSavePresetModal.classList.add('hidden');
          if (gbPresetSelect) {
            gbPresetSelect.innerHTML = `<option value="custom">${result.presetName} (${items.length} 項)</option>`;
          }
          alert(`✅ 已成功儲存預設範本：「${result.presetName}」！\n操作者完全無需碰 JSON 檔案。`);
        } else {
          alert('儲存範本失敗：' + (result.error || '未知錯誤'));
        }
      } catch(e) {
        alert('儲存範本失敗：' + e.message);
      }
    };
  }

  // 管理員新增/編輯商品 Modal 事件
  const btnOpenAddItem = document.getElementById('btn-gb-add-item');
  const btnCloseItemEdit = document.getElementById('btn-close-item-edit');
  const btnSaveItem = document.getElementById('btn-gb-save-item');
  const btnDeleteItem = document.getElementById('btn-gb-delete-item');
  const itemEditModal = document.getElementById('gbItemEditModal');

  if (btnOpenAddItem) btnOpenAddItem.onclick = (e) => { e.preventDefault(); openItemEditModal(); };
  if (btnCloseItemEdit) btnCloseItemEdit.onclick = () => closeItemEditModal();

  if (btnSaveItem) {
    btnSaveItem.onclick = async () => {
      const id = document.getElementById('gb-edit-item-id').value;
      const category = document.getElementById('gb-edit-item-category').value.trim();
      const name = document.getElementById('gb-edit-item-name').value.trim();
      const price = parseFloat(document.getElementById('gb-edit-item-price').value);

      if (!category || !name || isNaN(price)) {
        alert('請填寫必填欄位（商品分類、名稱、價格）！');
        return;
      }

      const itemPayload = {
        id: id || undefined,
        category,
        name,
        price,
        unit: (document.getElementById('gb-edit-item-unit') ? document.getElementById('gb-edit-item-unit').value.trim() : ''),
        linkText: document.getElementById('gb-edit-item-linktext').value.trim(),
        description: document.getElementById('gb-edit-item-desc').value.trim(),
        contents: (document.getElementById('gb-edit-item-contents') ? document.getElementById('gb-edit-item-contents').value.trim() : ''),
        linkUrl: document.getElementById('gb-edit-item-linkurl').value.trim(),
        imageUrl: document.getElementById('gb-edit-item-imgurl').value.trim()
      };

      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/item/save`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: currentUser.userId, item: itemPayload })
        });
        const data = await res.json();
        if (data.success) {
          alert('✅ 商品已儲存！');
          if (itemEditModal) closeItemEditModal();
        } else {
          alert('儲存失敗：' + data.error);
        }
      } catch(e) { alert('儲存失敗：' + e.message); }
    };
  }

  if (btnDeleteItem) {
    btnDeleteItem.onclick = async () => {
      const id = document.getElementById('gb-edit-item-id').value;
      if (!id) return;
      if (!confirm('確定要刪除此商品品項嗎？')) return;

      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/item/delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: currentUser.userId, itemId: id })
        });
        const data = await res.json();
        if (data.success) {
          alert('✅ 已刪除商品');
          if (itemEditModal) closeItemEditModal();
        } else {
          alert('刪除失敗：' + data.error);
        }
      } catch(e) { alert('刪除失敗：' + e.message); }
    };
  }
  const btnGbSaveSettingsNew = document.getElementById('btn-gb-save-settings');
  if (btnGbSaveSettingsNew) {
    btnGbSaveSettingsNew.onclick = async () => {
      const payload = {
        uid: currentUser?.userId || 'admin',
        title: document.getElementById('gb-admin-title-input') ? document.getElementById('gb-admin-title-input').value.trim() : '',
        notice: document.getElementById('gb-admin-notice-input') ? document.getElementById('gb-admin-notice-input').value.trim() : '',
        paymentSettings: {
          linePayLink: document.getElementById('gb-admin-linepay-link') ? document.getElementById('gb-admin-linepay-link').value.trim() : '',
          linePayQrUrl: document.getElementById('gb-admin-linepay-qr') ? document.getElementById('gb-admin-linepay-qr').value.trim() : '',
          bankCode: document.getElementById('gb-admin-bank-code') ? document.getElementById('gb-admin-bank-code').value.trim() : '',
          bankName: document.getElementById('gb-admin-bank-name') ? document.getElementById('gb-admin-bank-name').value.trim() : '',
          bankAccount: document.getElementById('gb-admin-bank-account') ? document.getElementById('gb-admin-bank-account').value.trim() : '',
          bankAccountName: document.getElementById('gb-admin-bank-holder') ? document.getElementById('gb-admin-bank-holder').value.trim() : ''
        }
      };
      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/settings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
           alert('✅ 設定已儲存！');
           fetchGroupBuyData();
        } else {
           alert('儲存失敗：' + data.error);
        }
      } catch(e) { alert('儲存失敗：' + e.message); }
    };
  }

  const btnGbAdminHiddenToggleNew = document.getElementById('btn-gb-admin-hidden-toggle');
  if (btnGbAdminHiddenToggleNew) {
    btnGbAdminHiddenToggleNew.onclick = async () => {
      if (!currentGroupBuyData) return;
      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/toggle`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: currentUser?.userId || 'admin', hiddenFromLobby: !currentGroupBuyData.hiddenFromLobby })
        });
        const data = await res.json();
        if (data.success) fetchGroupBuyData();
      } catch(e) { console.error(e); }
    };
  }
  
  const btnGbClearOrdersNew = document.getElementById('btn-gb-clear-orders');
  if (btnGbClearOrdersNew) {
    btnGbClearOrdersNew.onclick = async () => {
      if (!confirm('⚠️ 確定要清空所有訂單記錄嗎？此操作無法還原！')) return;
      try {
        const res = await fetch(`/api/groupbuy/${currentGid || 'default'}/clear_orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: currentUser?.userId || 'admin' })
        });
        const data = await res.json();
        if (data.success) {
          alert('🗑️ 已清空所有訂單！');
          currentCart = {};
          fetchGroupBuyData();
        } else alert('清空失敗：' + data.error);
      } catch(e) { alert('清空失敗：' + e.message); }
    };
  }

}

function openCheckoutModal() {
  if (!currentGroupBuyData || Object.keys(currentCart).length === 0) {
    alert('您的購物車是空的，請先挑選商品！');
    return;
  }

  // 渲染購物車明細
  
  const gbHeaderNameInput = document.getElementById('gb-header-name');
  const gbHeaderPhoneInput = document.getElementById('gb-header-phone');
  if (gbHeaderNameInput && gbUserName) gbUserName.value = gbHeaderNameInput.value.trim();
  if (gbHeaderPhoneInput && gbUserPhone) gbUserPhone.value = gbHeaderPhoneInput.value.trim();

  if (checkoutItemsList) {
    checkoutItemsList.innerHTML = '';
    let sum = 0;
    for (const [itemId, qty] of Object.entries(currentCart)) {
      const item = currentGroupBuyData.items.find(i => i.id === itemId);
      if (item && qty > 0) {
        const subtotal = item.price * qty;
        sum += subtotal;
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.fontSize = '14px';
        row.style.margin = '4px 0';
        row.innerHTML = `<span>${item.name} × ${qty}</span><span>$${subtotal}</span>`;
        checkoutItemsList.appendChild(row);
      }
    }
    if (checkoutTotalSum) checkoutTotalSum.innerText = sum;
  }

  // 帶入付款帳戶資訊
  const p = currentGroupBuyData.paymentSettings || {};
  if (gbBankNameDisplay) gbBankNameDisplay.innerText = `${p.bankName || '銀行'} (${p.bankCode || '代碼'})`;
  if (gbBankAccDisplay) gbBankAccDisplay.innerText = p.bankAccount || '未設定帳號';
  if (gbBankHolderDisplay) gbBankHolderDisplay.innerText = p.bankAccountName || '未設定戶名';

  // LINE Pay 轉帳按鈕與 QR Code
  if (btnLaunchLinepay) {
    if (p.linePayLink) {
      btnLaunchLinepay.href = p.linePayLink;
      btnLaunchLinepay.classList.remove('hidden');
    } else {
      btnLaunchLinepay.href = '#';
      btnLaunchLinepay.innerText = '🟢 請向主辦人索取 LINE 轉帳連結';
    }
  }
  
  const btnGbAdminHiddenToggle = document.getElementById('btn-gb-admin-hidden-toggle');
  if (btnGbAdminHiddenToggle) {
    const knob2 = btnGbAdminHiddenToggle.querySelector('.toggle-knob');
    const lblShow = document.getElementById('lbl-show');
    const lblHide = document.getElementById('lbl-hide');
    if (!currentGroupBuyData.hiddenFromLobby) {
      // 顯示
      btnGbAdminHiddenToggle.style.background = '#10b981';
      if (knob2) knob2.style.transform = 'translateX(24px)';
      if (lblShow) lblShow.style.color = '#10b981';
      if (lblHide) lblHide.style.color = '#cbd5e1';
    } else {
      // 隱藏
      btnGbAdminHiddenToggle.style.background = '#cbd5e1';
      if (knob2) knob2.style.transform = 'translateX(0)';
      if (lblShow) lblShow.style.color = '#cbd5e1';
      if (lblHide) lblHide.style.color = '#ef4444';
    }
  }

  if (gbLinepayQrBox && gbLinepayQrImg) {
    if (p.linePayQrUrl) {
      gbLinepayQrImg.src = p.linePayQrUrl;
      gbLinepayQrBox.classList.remove('hidden');
    } else {
      gbLinepayQrBox.classList.add('hidden');
    }
  }

  if (groupBuyCheckoutModal) groupBuyCheckoutModal.classList.remove('hidden');
}

// 頁面加載完成時初始化
// ================= Template Admin Logic =================
async function showTemplateAdminView() {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  document.getElementById('template-admin-view').classList.remove('hidden');
  window.scrollTo(0, 0);
  if (globalLobbyUsers.length === 0 && getEffectiveRole().isSuperAdmin) {
    await loadLobbyUsers();
  }
  loadTemplates();
  document.getElementById('ta-template-name').value = '';
  document.getElementById('ta-list-container').innerHTML = '';
  addTaListRow('');
  document.getElementById('btn-ta-delete').style.display = 'none';
}
window.showTemplateAdminView = showTemplateAdminView;

function addTaListRow(name = '', level = '', isPaid = false, uuid = '') {
  const container = document.getElementById('ta-list-container');
  const row = document.createElement('div');
  row.className = 'ta-list-row';
  row.style.display = 'flex';
  row.style.gap = '5px';
  row.style.marginBottom = '5px';
  row.style.alignItems = 'center';
  
  if (name === '---SEPARATOR---') {
    row.dataset.isDivider = 'true';
    row.style.background = '#e2e8f0';
    row.style.padding = '8px';
    row.style.borderRadius = '5px';
    row.style.justifyContent = 'space-between';
    
    const label = document.createElement('span');
    label.innerText = '--- 以下為下一個時段 ---';
    label.style.fontWeight = 'bold';
    label.style.fontSize = '12px';
    label.style.color = '#475569';
    
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-danger btn-ta-remove-row';
    delBtn.style.padding = '3px 6px';
    delBtn.style.fontSize = '12px';
    delBtn.style.margin = '0';
    delBtn.innerText = '刪除';
    delBtn.onclick = () => row.remove();
    
    row.appendChild(label);
    row.appendChild(delBtn);
    container.appendChild(row);
    return;
  }
  
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'ta-list-name';
  nameInput.placeholder = '姓名 (留空則為空位)';
  nameInput.value = name;
  if (uuid) nameInput.dataset.uuid = uuid;
  nameInput.style.margin = '0';
  nameInput.style.minWidth = '0';

  const avatarImg = document.createElement('img');
  avatarImg.style.width = '24px';
  avatarImg.style.height = '24px';
  avatarImg.style.borderRadius = '50%';
  avatarImg.style.objectFit = 'cover';
  avatarImg.style.backgroundColor = '#eee';
  avatarImg.style.flexShrink = '0';
  avatarImg.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  if (uuid && typeof globalLobbyUsers !== 'undefined') {
    const matchUser = globalLobbyUsers.find(u => u.userId === uuid);
    if (matchUser && matchUser.pictureUrl) {
      avatarImg.src = matchUser.pictureUrl;
    }
  }

  const levelInput = document.createElement('input');
  levelInput.type = 'text';
  levelInput.className = 'ta-list-level';
  levelInput.placeholder = '備註(選填)';
  levelInput.value = level;
  levelInput.style.flex = '1';
  levelInput.style.margin = '0';
  levelInput.style.minWidth = '0';
  
  const paidLabel = document.createElement('label');
  paidLabel.style.display = 'flex';
  paidLabel.style.alignItems = 'center';
  paidLabel.style.gap = '3px';
  paidLabel.style.marginBottom = '0';
  paidLabel.style.fontSize = '12px';
  paidLabel.style.whiteSpace = 'nowrap';
  paidLabel.style.cursor = 'pointer';
  paidLabel.style.padding = '4px';
  
  const paidCheck = document.createElement('input');
  paidCheck.type = 'checkbox';
  paidCheck.className = 'ta-list-paid';
  paidCheck.checked = isPaid;
  paidCheck.style.margin = '0 3px 0 0';
  paidCheck.style.transform = 'scale(1.3)';
  
  paidLabel.appendChild(paidCheck);
  paidLabel.appendChild(document.createTextNode('繳費'));
  
  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'btn-danger btn-ta-remove-row';
  delBtn.style.padding = '5px 8px';
  delBtn.style.fontSize = '12px';
  delBtn.style.margin = '0';
  delBtn.innerText = '❌';
  delBtn.onclick = () => row.remove();
  
  row.appendChild(avatarImg);
  row.appendChild(nameInput);
  attachRosterNameInput(nameInput, avatarImg);
  row.appendChild(levelInput);
  row.appendChild(paidLabel);
  row.appendChild(delBtn);
  
  container.appendChild(row);
}

if (document.getElementById('btn-ta-add-row')) {
  document.getElementById('btn-ta-add-row').onclick = () => addTaListRow('');
}
if (document.getElementById('btn-ta-add-divider')) {
  document.getElementById('btn-ta-add-divider').onclick = () => addTaListRow('---SEPARATOR---');
}

const btnBackTemplateAdmin = document.getElementById('btn-back-template-admin');
if (btnBackTemplateAdmin) {
  btnBackTemplateAdmin.onclick = async () => {
    document.getElementById('template-admin-view').classList.add('hidden');
    await loadGamesLobby();
  };
}

const taTemplateSelect = document.getElementById('ta-template-select');
if (taTemplateSelect) {
  taTemplateSelect.onchange = (e) => {
    const name = e.target.value;
    const nameInput = document.getElementById('ta-template-name');
    const container = document.getElementById('ta-list-container');
    const deleteBtn = document.getElementById('btn-ta-delete');
    
    if (name && currentGroupTemplates[name]) {
      nameInput.value = name;
      container.innerHTML = '';
      const lines = currentGroupTemplates[name].split('\n');
      lines.forEach(line => {
        let n = line.trim();
        if (n === '__ANON__') n = '';
        if (n === '---SEPARATOR---') {
          addTaListRow('---SEPARATOR---');
        } else {
          const parsed = parseTemplateLine(n);
          addTaListRow(parsed.name, parsed.level, parsed.isPaid, parsed.uuid);
        }
      });
      // 超管指定給群組管理員的名單只能套用、修改，不能刪除
      const canDelete = !currentTemplateMeta.restricted || currentTemplateMeta.own.includes(name);
      deleteBtn.style.display = canDelete ? 'block' : 'none';
    } else {
      nameInput.value = '';
      container.innerHTML = '';
      addTaListRow('');
      deleteBtn.style.display = 'none';
    }
  };
}

const btnTaSave = document.getElementById('btn-ta-save');
if (btnTaSave) {
  btnTaSave.onclick = async () => {
    const name = document.getElementById('ta-template-name').value.trim();
    if (!name) return alert('請輸入範本名稱');
    
    const rows = document.querySelectorAll('#ta-list-container .ta-list-row');
    const lines = [];
    rows.forEach(row => {
      if (row.dataset.isDivider === 'true') {
        lines.push('---SEPARATOR---');
        return;
      }
      const nameInput = row.querySelector('.ta-list-name');
      let n = nameInput.value.trim() || '__ANON__';
      const u = nameInput.dataset.uuid || '';
      const l = row.querySelector('.ta-list-level').value.trim();
      const p = row.querySelector('.ta-list-paid').checked;
      let line = n;
      if (u && n !== '__ANON__') line += `[${u}]`;
      if (l) line += `(${l})`;
      if (p) line += `(已繳費)`;
      lines.push(line);
    });
    const content = lines.join('\n');
    
    if (!content) return alert('請輸入名單內容');
    
    const uid = (typeof getAdminRequestUid === 'function' && getAdminRequestUid()) || '';
    if (!uid) return alert('請先用 LINE 登入後再儲存名單');
    const targetGid = resolveRosterTemplateGid() || uid;
    
    appDiv.className = 'loading';
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(targetGid)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: uid,
          action: 'save',
          name: name,
          content: content,
          targetGid: targetGid
        })
      });
      const data = await readJsonResponse(res);
      if (!res.ok || !data.success) throw new Error(data.error || '儲存失敗');
      await loadTemplates();
      document.getElementById('ta-template-select').value = name;
      document.getElementById('ta-template-select').dispatchEvent(new Event('change'));
      alert('範本已儲存');
    } catch (e) {
      alertRosterSaveError(e);
    } finally {
      appDiv.className = '';
    }
  };
}

const btnTaDelete = document.getElementById('btn-ta-delete');
if (btnTaDelete) {
  btnTaDelete.onclick = async () => {
    const name = document.getElementById('ta-template-name').value.trim();
    if (!name) return;
    if (!confirm(`確定要刪除範本 ${name} 嗎？`)) return;
    
    const uid = (typeof getAdminRequestUid === 'function' && getAdminRequestUid()) || '';
    if (!uid) return alert('請先用 LINE 登入後再刪除名單');
    const targetGid = resolveRosterTemplateGid() || uid;

    appDiv.className = 'loading';
    try {
      const res = await fetch(`/api/templates/${encodeURIComponent(targetGid)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: uid,
          action: 'delete',
          name: name,
          targetGid: targetGid
        })
      });
      const data = await readJsonResponse(res);
      if (!res.ok || !data.success) throw new Error(data.error || '刪除失敗');
      await loadTemplates();
      document.getElementById('ta-template-select').value = '';
      document.getElementById('ta-template-select').dispatchEvent(new Event('change'));
      alert('範本已刪除');
    } catch (e) {
      alertRosterSaveError(e);
    } finally {
      appDiv.className = '';
    }
  };
}


// 畫面讀取完畢初始化

function tryRenderOptimisticLobby() {
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const buyFromUrl = urlParams.get('buy');
    if (buyFromUrl) return; // 專屬團購由 groupBuy 自行處理

    const cachedUserRaw = localStorage.getItem('gb_cached_user_profile');
    if (cachedUserRaw && !currentUser) {
      try { currentUser = JSON.parse(cachedUserRaw); } catch(e) {}
    }

    const gid = getGamesApiGid(urlParams.get('gid') || (window.__INITIAL_DATA__ && window.__INITIAL_DATA__.gid) || 'default');
    const cachedGamesRaw = localStorage.getItem('cached_lobby_games_' + gid);
    if (cachedGamesRaw) {
      const data = JSON.parse(cachedGamesRaw);
      if (data && Array.isArray(data.games)) {
        gamesList = data.games;
        lastGamesJson = JSON.stringify(gamesList);
        globalIsAdmin = !!data.isAdmin;
        globalIsSuperAdmin = !!data.isSuperAdmin;
        noteAiAnalysisPublic(!!data.aiAnalysisPublic);
        if (globalIsSuperAdmin && currentUser && currentUser.userId && !isWeakVisitUid(currentUser.userId)) {
          lastKnownSuperAdminUid = currentUser.userId;
        }
        globalManagedGroups = data.managedGroups || [];
        globalLobbyTitle = data.lobbyTitle || '羽球接龍大廳';
        globalLobbyDesc = data.lobbyDesc || '本週臨打名額有限，趕快搶位，跟著小豬一起快樂揮拍吧！';

        const urlGameId = urlParams.get('gameId');
        if (urlGameId && gamesList.some(g => g.gameId === urlGameId)) {
          renderDetail(urlGameId);
        } else if (!currentGameDetailId) {
          renderLobby();
        }
        revealApp();
      }
    }
  } catch (e) {
    console.warn('Optimistic render warning:', e);
  }
}

function bootApp() {
  if (window.__INITIAL_DATA__) {
    if (Array.isArray(window.__INITIAL_DATA__.games) && window.__INITIAL_DATA__.games.length > 0) {
      gamesList = window.__INITIAL_DATA__.games;
      lastGamesJson = JSON.stringify(gamesList);
    }
    if (window.__INITIAL_DATA__.lobbyTitle) globalLobbyTitle = window.__INITIAL_DATA__.lobbyTitle;
    if (window.__INITIAL_DATA__.lobbyDesc) globalLobbyDesc = window.__INITIAL_DATA__.lobbyDesc;
    if (window.__INITIAL_DATA__.gid) currentGroupId = window.__INITIAL_DATA__.gid;
    noteAiAnalysisPublic(!!window.__INITIAL_DATA__.aiAnalysisPublic);
  }

  const urlParams = new URLSearchParams(window.location.search);
  const buyFromUrl = urlParams.get('buy');
  const urlGameId = urlParams.get('gameId');

  // ⚡ 1. 第 0 毫秒立即呈現大廳！
  if (gamesList && gamesList.length > 0) {
    if (urlGameId && gamesList.some(g => g.gameId === urlGameId)) {
      renderDetail(urlGameId);
    } else if (!buyFromUrl) {
      renderLobby();
    }
    revealApp();
  } else {
    tryRenderOptimisticLobby();
  }

  // 🚀 2. 並行預取最新資料
  try {
    const earlyGid = getGamesApiGid(urlParams.get('gid') || (window.__INITIAL_DATA__ && window.__INITIAL_DATA__.gid) || 'default');
    let earlyUid = '';
    try {
      const u = JSON.parse(localStorage.getItem('gb_cached_user_profile') || 'null');
      if (u && u.userId) earlyUid = u.userId;
    } catch(e) {}
    window.__EARLY_GAME_META__ = { gid: earlyGid, uid: earlyUid };
    window.__EARLY_GAME_PROMISE__ = fetch(`/api/game/${earlyGid}?uid=${earlyUid}&_t=${Date.now()}`)
      .then(r => r.ok ? r.json() : null)
      .catch(() => null);
  } catch(e) {}

  initGroupBuyEvents();
  initAiAnalysisEntry();
  initGroupAdminSettings();
  initAiUserSettings();
  initializeLiff().then(() => {
    setupSSE();
  });
  
  // 替各種管理員手動新增輸入框加上自動完成下拉選單功能
  if (typeof lotteryManualName !== 'undefined' && lotteryManualName) setupAutocomplete(lotteryManualName);
  if (typeof inputPinballName !== 'undefined' && inputPinballName) setupAutocomplete(inputPinballName);
}

// ==========================================
// 👥 群組管理員設定（超級管理員專用）
// ==========================================
const GAS_CARD = 'background:#fff; border-radius:12px; padding:12px; margin-bottom:10px; box-shadow:0 1px 4px rgba(0,0,0,0.06);';
const GAS_SMALL_BTN = 'width:auto; padding:6px 10px; font-size:13px; margin:0; border-radius:8px;';
let gasData = null;
let gasEditing = null;
let gasSearch = '';

async function openGroupAdminSettings() {
  showAppView(document.getElementById('group-admin-settings-view'));
  gasEditing = null;
  const box = document.getElementById('gas-content');
  box.innerHTML = '<p style="text-align:center;color:#888;padding:20px;">讀取中...</p>';
  try {
    const res = await fetch('/api/admin/group_admins?uid=' + encodeURIComponent(getAdminRequestUid()) + '&_t=' + Date.now());
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || '讀取失敗');
    gasData = data;
    renderGroupAdminSettings();
  } catch (e) {
    box.innerHTML = `<p style="text-align:center;color:#e53935;padding:20px;">❌ ${escapeHTML(e.message)}</p>`;
  }
}
window.openGroupAdminSettings = openGroupAdminSettings;

function gasGroupLabel(g) {
  return (g.name || '未命名群組') + (g.codes.length ? `（代碼 ${g.codes.join('、')}）` : '');
}

function gasCheckbox(kind, value, label, checked, sub) {
  return `<label style="display:flex; align-items:flex-start; gap:8px; padding:7px 0; border-bottom:1px solid #f1f1f1; cursor:pointer; margin:0;">
    <input type="checkbox" data-gas-kind="${kind}" value="${escapeHTML(value)}" ${checked ? 'checked' : ''} style="width:18px; height:18px; margin:2px 0 0; flex-shrink:0;">
    <span style="flex:1; min-width:0;"><span style="font-size:14px;">${escapeHTML(label)}</span>${sub ? `<span style="display:block; font-size:11px; color:#999;">${escapeHTML(sub)}</span>` : ''}</span>
  </label>`;
}

function gasCandidatesHtml() {
  const q = gasSearch.trim().toLowerCase();
  if (!q) return '';
  const adminUids = new Set(gasData.admins.map((a) => a.uid));
  const list = gasData.users.filter((u) => !adminUids.has(u.uid) && u.name.toLowerCase().includes(q)).slice(0, 20);
  if (!list.length) return '<p style="color:#888; font-size:13px; margin:8px 0 0;">找不到符合的使用者（對方需要先開過大廳）</p>';
  return list.map((u) => `<button type="button" data-gas-add="${escapeHTML(u.uid)}" style="width:100%; justify-content:flex-start; background:#f8fafc; color:#333; font-size:14px; font-weight:normal; padding:8px; margin-top:6px; border-radius:8px;">${avatarImgHtml(u.pictureUrl)}<span>${escapeHTML(u.name)}</span></button>`).join('');
}

function gasAdminCardHtml(a) {
  const groupName = (gid) => {
    const g = gasData.groups.find((x) => x.gid === gid);
    return g ? (g.name || '未命名群組') : gid.slice(0, 8);
  };
  const groups = a.groups.length
    ? escapeHTML(a.groups.map(groupName).join('、'))
    : '<span style="color:#e53935;">沒有指定群組（目前沒有管理權限）</span>';
  const templates = a.templates
    ? (a.templates.length ? escapeHTML(a.templates.join('、')) : '不開放任何名單')
    : `尚未設定（目前依群組看得到 ${a.visibleTemplates.length} 份）`;
  return `<div style="${GAS_CARD}">
    <div style="display:flex; align-items:center; gap:8px;">${avatarImgHtml(a.pictureUrl)}<div style="flex:1; min-width:0;"><div style="font-weight:bold;">${escapeHTML(a.name || '（未知名稱）')}</div><div style="font-size:11px; color:#999; word-break:break-all;">${escapeHTML(a.uid)}</div></div></div>
    <div style="font-size:13px; color:#555; margin-top:6px; line-height:1.7;">🏸 群組：${groups}<br>📝 名單：${templates}</div>
    <div style="display:flex; gap:8px; margin-top:8px;">
      <button type="button" data-gas-edit="${escapeHTML(a.uid)}" style="flex:1; background:#10b981; color:#fff; font-size:14px; padding:8px; margin:0; border-radius:8px;">編輯權限</button>
      <button type="button" data-gas-remove="${escapeHTML(a.uid)}" style="${GAS_SMALL_BTN} background:#fee2e2; color:#dc2626;">移除</button>
    </div>
  </div>`;
}

function gasEditorHtml() {
  const e = gasEditing;
  const groups = gasData.groups.map((g) => gasCheckbox('group', g.gid, gasGroupLabel(g), e.groups.has(g.gid))).join('')
    || '<p style="color:#888;">目前沒有任何群組</p>';
  const templates = gasData.templates.map((t) => gasCheckbox('template', t.name, t.name, e.templates.has(t.name), t.sources.join('、'))).join('')
    || '<p style="color:#888;">目前沒有任何名單</p>';
  return `<div style="${GAS_CARD}">
      <div style="display:flex; align-items:center; gap:8px;">${avatarImgHtml(e.pictureUrl)}<div style="min-width:0;"><div style="font-weight:bold;">${escapeHTML(e.name || '（未知名稱）')}</div><div style="font-size:11px; color:#999; word-break:break-all;">${escapeHTML(e.uid)}</div></div></div>
    </div>
    <div style="${GAS_CARD}">
      <div style="font-weight:bold;">1. 可以管理的群組</div>
      <div style="font-size:12px; color:#888; margin:2px 0 6px;">勾選的群組才會出現在他的開團選單，他也只能管理這些群組的場次</div>
      ${groups}
    </div>
    <div style="${GAS_CARD}">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <div style="font-weight:bold;">2. 可以看到的名單</div>
        <div style="display:flex; gap:6px;">
          <button type="button" data-gas-all="1" style="${GAS_SMALL_BTN} background:#e2e8f0; color:#334155;">全選</button>
          <button type="button" data-gas-all="0" style="${GAS_SMALL_BTN} background:#e2e8f0; color:#334155;">全不選</button>
        </div>
      </div>
      <div style="font-size:12px; color:#888; margin:2px 0 6px;">只有勾選的名單會出現在他的「選擇群組範本」與「編輯名單」；他自己建立的名單一律看得到</div>
      ${templates}
    </div>
    <div style="${GAS_CARD} background:#f8fafc;">
      <div style="font-weight:bold;">3. 輸入預設名單的姓名</div>
      <div style="font-size:13px; color:#555; margin-top:4px;">群組管理員的姓名欄不會出現下拉選單，看不到其他名單或群組的成員名字（所有群組管理員都適用）</div>
    </div>
    <div style="display:flex; gap:8px; margin-top:12px;">
      <button type="button" id="gas-save" style="flex:1; background:#FF9800; color:#fff; padding:12px; margin:0; border-radius:12px;">💾 儲存權限</button>
      <button type="button" id="gas-cancel" style="${GAS_SMALL_BTN} padding:12px 16px; background:#e2e8f0; color:#334155;">取消</button>
    </div>`;
}

function renderGroupAdminSettings() {
  const box = document.getElementById('gas-content');
  if (!gasData) return;
  if (gasEditing) {
    box.innerHTML = gasEditorHtml();
    return;
  }
  box.innerHTML = `<div style="${GAS_CARD}">
      <div style="font-weight:bold; margin-bottom:8px;">➕ 新增群組管理員</div>
      <input id="gas-search" type="text" placeholder="輸入 LINE 名稱搜尋（需要開過大廳）" value="${escapeHTML(gasSearch)}" ${credentialSaveBlockAttrs('gas-search')} style="width:100%; box-sizing:border-box; margin:0;">
      <div id="gas-candidates">${gasCandidatesHtml()}</div>
      <details style="margin-top:10px;">
        <summary style="font-size:13px; color:#666; cursor:pointer;">或直接輸入 LINE 使用者 ID</summary>
        <div style="display:flex; gap:6px; margin-top:6px;">
          <input id="gas-manual-uid" type="text" placeholder="U 開頭共 33 碼" ${credentialSaveBlockAttrs('gas-manual-uid')} style="flex:1; min-width:0; margin:0;">
          <button type="button" id="gas-manual-add" style="${GAS_SMALL_BTN} background:#10b981; color:#fff;">新增</button>
        </div>
      </details>
    </div>
    <div style="${GAS_CARD} margin-top:16px; padding:10px 12px; font-weight:bold;">目前的群組管理員（${gasData.admins.length} 位）</div>
    ${gasData.admins.length ? gasData.admins.map(gasAdminCardHtml).join('') : '<p style="color:#888;">目前沒有群組管理員</p>'}`;
}

function gasStartEdit(uid, isNew) {
  const admin = gasData.admins.find((a) => a.uid === uid);
  const user = gasData.users.find((u) => u.uid === uid);
  gasEditing = {
    uid,
    name: (admin && admin.name) || (user && user.name) || '',
    pictureUrl: (admin && admin.pictureUrl) || (user && user.pictureUrl) || '',
    groups: new Set(admin ? admin.groups : []),
    // 尚未設定過名單的人，預先勾選他目前看得到的名單，儲存後才改為指定制
    templates: new Set(admin ? (admin.templates || admin.visibleTemplates) : []),
    isNew
  };
  renderGroupAdminSettings();
  window.scrollTo(0, 0);
}

async function gasPost(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({ uid: getAdminRequestUid() }, body))
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error(data.error || '儲存失敗');
  gasData = data;
}

function initGroupAdminSettings() {
  const back = document.getElementById('btn-back-group-admins');
  if (back) back.addEventListener('click', () => showAppView(lobbyView));
  const box = document.getElementById('gas-content');
  if (!box) return;
  box.addEventListener('input', (e) => {
    if (e.target.id !== 'gas-search') return;
    gasSearch = e.target.value;
    document.getElementById('gas-candidates').innerHTML = gasCandidatesHtml();
  });
  box.addEventListener('change', (e) => {
    const kind = e.target.dataset && e.target.dataset.gasKind;
    if (!kind || !gasEditing) return;
    const set = kind === 'group' ? gasEditing.groups : gasEditing.templates;
    if (e.target.checked) set.add(e.target.value);
    else set.delete(e.target.value);
  });
  box.addEventListener('click', async (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    if (el.dataset.gasAdd) {
      gasStartEdit(el.dataset.gasAdd, true);
    } else if (el.id === 'gas-manual-add') {
      const uid = (document.getElementById('gas-manual-uid').value || '').trim();
      if (!/^U[0-9a-f]{32}$/i.test(uid)) return alert('LINE 使用者 ID 格式不正確（應為 U 開頭加 32 碼）');
      gasStartEdit(uid, !gasData.admins.some((a) => a.uid === uid));
    } else if (el.dataset.gasEdit) {
      gasStartEdit(el.dataset.gasEdit, false);
    } else if (el.dataset.gasRemove) {
      const admin = gasData.admins.find((a) => a.uid === el.dataset.gasRemove);
      if (!confirm(`確定要移除「${(admin && admin.name) || el.dataset.gasRemove}」的群組管理員權限嗎？`)) return;
      try {
        await gasPost('/api/admin/group_admins/remove', { target: el.dataset.gasRemove });
        renderGroupAdminSettings();
      } catch (err) {
        alert('❌ ' + err.message);
      }
    } else if (el.dataset.gasAll && gasEditing) {
      const on = el.dataset.gasAll === '1';
      gasEditing.templates = new Set(on ? gasData.templates.map((t) => t.name) : []);
      box.querySelectorAll('input[data-gas-kind="template"]').forEach((cb) => { cb.checked = on; });
    } else if (el.id === 'gas-cancel') {
      gasEditing = null;
      renderGroupAdminSettings();
    } else if (el.id === 'gas-save' && gasEditing) {
      if (!gasEditing.groups.size && !confirm('沒有勾選任何群組，他將沒有任何管理權限，確定要儲存嗎？')) return;
      el.disabled = true;
      try {
        await gasPost('/api/admin/group_admins', {
          target: gasEditing.uid,
          name: gasEditing.name,
          groups: [...gasEditing.groups],
          templates: [...gasEditing.templates]
        });
        gasEditing = null;
        gasSearch = '';
        renderGroupAdminSettings();
        alert('✅ 已儲存群組管理員權限');
      } catch (err) {
        el.disabled = false;
        alert('❌ ' + err.message);
      }
    }
  });
}

// 未公開時，超級管理員與指定名單都能用；公開旗標一變就要重新問伺服器
let globalAiAnalysisGranted = false;
let globalAiAnalysisUserCount = 0;
let globalAiAnalysisGroupCount = 0;
let aiAccessListed = false;
let aiAccessCache = { uid: '', at: 0 };
let aiAccessSeq = 0;

function noteAiAnalysisPublic(isPublic) {
  const next = !!isPublic;
  if (next !== globalAiAnalysisPublic) aiAccessCache.at = 0;
  globalAiAnalysisPublic = next;
}

// 視角切到一般使用者時，不能再用「本人是超管」來決定按鈕；公開或在名單上才看得到
function aiEntryAllowed(effIsSuperAdmin) {
  return !!(effIsSuperAdmin || globalAiAnalysisPublic || (aiAccessListed && !effIsSuperAdmin));
}

function aiAccessBadge() {
  const groups = globalAiAnalysisGroupCount || 0;
  const users = globalAiAnalysisUserCount || 0;
  if (groups && users) return `${groups}群+${users}人`;
  if (groups) return `${groups}群`;
  if (users) return String(users);
  return '';
}

function paintAiEntry(effIsSuperAdmin) {
  globalAiAnalysisGranted = aiAccessListed && !effIsSuperAdmin;
  document.querySelectorAll('#ai-access-admin [data-ai-access]').forEach((el) => {
    el.classList.toggle('active', (el.dataset.aiAccess === 'public') === globalAiAnalysisPublic);
  });
  const count = document.getElementById('ai-access-count');
  if (count) count.textContent = aiAccessBadge();
  const btn = document.getElementById('btn-ai-analysis');
  if (!btn) return;
  btn.classList.toggle('hidden', !aiEntryAllowed(effIsSuperAdmin));
  const label = btn.querySelector('span');
  if (label) label.textContent = globalAiAnalysisPublic ? '🎥 AI 影片分析' : (effIsSuperAdmin ? '🎥 AI 影片分析（超管）' : '🎥 AI 影片分析');
}

function updateAiAnalysisEntry(effIsSuperAdmin) {
  paintAiEntry(effIsSuperAdmin);
  refreshAiAnalysisAccess();
}

function refreshAiAnalysisAccess() {
  const uid = (currentUser && currentUser.userId) || '';
  if (!uid) {
    globalAiAnalysisGranted = false;
    return;
  }
  if (aiAccessCache.uid === uid && Date.now() - aiAccessCache.at < 15000) return;
  aiAccessCache = { uid, at: Date.now() };
  const seq = ++aiAccessSeq;
  fetch('/api/ai_analysis/access?uid=' + encodeURIComponent(uid) + '&_t=' + Date.now(), { cache: 'no-store' })
    .then((res) => res.ok ? res.json() : null)
    .then((data) => {
      if (!data || seq !== aiAccessSeq) return;
      noteAiAnalysisPublic(!!data.isPublic);
      globalAiAnalysisUserCount = data.userCount || 0;
      globalAiAnalysisGroupCount = data.groupCount || 0;
      aiAccessListed = !!data.listed;
      paintAiEntry(getEffectiveRole().isSuperAdmin);
    })
    .catch(() => { aiAccessCache.at = 0; });
}

async function setAiAnalysisAccess(isPublic) {
  if (isPublic === globalAiAnalysisPublic) return;
  const buttons = document.querySelectorAll('#ai-access-admin [data-ai-access]');
  buttons.forEach((b) => { b.disabled = true; });
  try {
    const res = await fetch('/api/admin/ai_analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: getAdminRequestUid(), isPublic })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || '變更失敗');
    noteAiAnalysisPublic(!!data.isPublic);
    if (typeof data.userCount === 'number') globalAiAnalysisUserCount = data.userCount;
    if (typeof data.groupCount === 'number') globalAiAnalysisGroupCount = data.groupCount;
    aiAccessCache.at = 0;
    updateAiAnalysisEntry(getEffectiveRole().isSuperAdmin);
  } catch (e) {
    alert('❌ AI 影片分析權限變更失敗：' + e.message);
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}

function initAiAnalysisEntry() {
  const accessBox = document.getElementById('ai-access-admin');
  if (accessBox) {
    accessBox.addEventListener('click', (e) => {
      const el = e.target.closest('[data-ai-access]');
      if (el) setAiAnalysisAccess(el.dataset.aiAccess === 'public');
    });
  }
  const usersBtn = document.getElementById('btn-ai-users');
  if (usersBtn) usersBtn.addEventListener('click', openAiUserSettings);
  const btn = document.getElementById('btn-ai-analysis');
  if (!btn) return;
  btn.addEventListener('click', () => {
    // 從 LINE 開到外部瀏覽器時拿不到大廳的登入狀態，所以把 uid 帶過去做權限檢查
    const url = new URL('/ai_analysis.html', window.location.origin);
    const uid = (currentUser && currentUser.userId) || '';
    if (uid) url.searchParams.set('uid', uid);
    if (isLiffInClient()) {
      liff.openWindow({ url: url.href, external: true });
    } else {
      window.open(url.href, '_blank', 'noopener');
    }
  });
  updateAiAnalysisEntry(getEffectiveRole().isSuperAdmin);
}

// ==========================================
// 🎥 AI 影片分析名單（超級管理員指定誰可以用）
// ==========================================
let aiUsersAll = [];
let aiUsersSelected = new Set();
let aiGroupsAll = [];
let aiGroupsSelected = new Set();
let aiUsersSearch = '';
let aiUsersOnlySelected = false;

function aiUsersVisible() {
  const q = aiUsersSearch.trim().toLowerCase();
  return aiUsersAll.filter((u) => {
    if (aiUsersOnlySelected && !aiUsersSelected.has(u.uid)) return false;
    if (!q) return true;
    return (u.name || '').toLowerCase().includes(q) || u.uid.toLowerCase().includes(q);
  }).sort((a, b) => {
    const as = aiUsersSelected.has(a.uid);
    const bs = aiUsersSelected.has(b.uid);
    if (as !== bs) return as ? -1 : 1;
    return (a.name || a.uid).localeCompare(b.name || b.uid, 'zh-Hant');
  });
}

function aiGroupsVisible() {
  const q = aiUsersSearch.trim().toLowerCase();
  return aiGroupsAll.filter((g) => {
    if (aiUsersOnlySelected && !aiGroupsSelected.has(g.gid)) return false;
    if (!q) return true;
    return (g.name || '').toLowerCase().includes(q) || g.gid.toLowerCase().includes(q);
  });
}

function aiGroupRowsHtml() {
  const visible = aiGroupsVisible();
  if (!aiGroupsAll.length) return '<p class="ai-user-empty">還沒有可選的群組。群組要先有人打開過大廳。</p>';
  if (!visible.length) return '<p class="ai-user-empty">沒有符合的群組</p>';
  return visible.map((g) => {
    const name = g.name || '（未命名群組）';
    return `<label class="ai-user-row">
      <input type="checkbox" data-ai-group="${escapeHTML(g.gid)}" ${aiGroupsSelected.has(g.gid) ? 'checked' : ''}>
      <span class="ai-user-name">${escapeHTML(name)}<small>曾進大廳 ${g.memberCount || 0} 人</small></span>
    </label>`;
  }).join('');
}

function aiUserRowsHtml() {
  const visible = aiUsersVisible();
  if (!visible.length) return '<p class="ai-user-empty">沒有符合的人</p>';
  return visible.map((u) => {
    const name = u.name || '（沒有顯示名稱）';
    const pic = /^https:\/\//.test(u.pictureUrl || '')
      ? `<img src="${escapeHTML(u.pictureUrl)}" alt="">`
      : `<span class="ai-user-fallback">${escapeHTML(name.slice(0, 1))}</span>`;
    return `<label class="ai-user-row">
      <input type="checkbox" data-ai-user="${escapeHTML(u.uid)}" ${aiUsersSelected.has(u.uid) ? 'checked' : ''}>
      ${pic}
      <span class="ai-user-name">${escapeHTML(name)}<small>${escapeHTML(u.uid.slice(0, 6))}…${escapeHTML(u.uid.slice(-4))}</small></span>
    </label>`;
  }).join('');
}

function paintAiUserList() {
  const list = document.getElementById('ai-users-box');
  const groups = document.getElementById('ai-groups-box');
  const count = document.getElementById('ai-users-count');
  const hint = document.getElementById('ai-users-hint');
  if (count) count.textContent = `已開放 ${aiGroupsSelected.size} 個群組、另外指定 ${aiUsersSelected.size} 人`;
  if (groups) groups.innerHTML = aiGroupRowsHtml();
  if (list) list.innerHTML = aiUserRowsHtml();
  if (hint) hint.textContent = `群組 ${aiGroupsVisible().length} 個、個人 ${aiUsersVisible().length} 人。群組成員要先在該群組打開過大廳，才會被認到。`;
}

function renderAiUsers() {
  const box = document.getElementById('ai-users-content');
  if (!box) return;
  box.innerHTML = `<div style="${GAS_CARD}">
    <p style="margin:0 0 8px;color:#334155;line-height:1.6;">按「不公開」時，超級管理員、下面勾選的整個群組，以及另外勾選的個人可以使用。群組和個人可以一起用。按「公開」則所有人都能用，這些勾選會保留。超級管理員不用勾。</p>
    <div id="ai-users-count" style="font-weight:bold;margin-bottom:8px;"></div>
    <input id="ai-users-search" type="search" placeholder="搜尋群組、姓名或 ID" value="${escapeHTML(aiUsersSearch)}" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:10px;box-sizing:border-box;">
    <div class="ai-user-tools">
      <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" id="ai-users-only" ${aiUsersOnlySelected ? 'checked' : ''}>只看已勾選</label>
      <button type="button" id="ai-users-all" class="btn-secondary" style="${GAS_SMALL_BTN}">全選搜尋結果</button>
      <button type="button" id="ai-users-none" class="btn-secondary" style="${GAS_SMALL_BTN}">取消搜尋結果</button>
      <button type="button" id="ai-users-save" class="btn btn-primary" style="${GAS_SMALL_BTN}background:#0f172a;color:#fff;">儲存</button>
    </div>
    <div style="font-weight:700;margin:4px 0;">群組</div>
    <div id="ai-groups-box" class="ai-user-box ai-group-box"></div>
    <div style="font-weight:700;margin:4px 0;">個人</div>
    <div id="ai-users-box" class="ai-user-box"></div>
    <p id="ai-users-hint" style="margin:8px 0 0;color:#64748b;font-size:12px;"></p>
  </div>`;
  paintAiUserList();
  const input = document.getElementById('ai-users-search');
  if (input) {
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }
}

async function openAiUserSettings() {
  const view = document.getElementById('ai-users-view');
  const box = document.getElementById('ai-users-content');
  if (!view || !box) return;
  showAppView(view);
  box.innerHTML = '<p style="text-align:center;color:#888;padding:20px;">讀取中...</p>';
  try {
    const res = await fetch('/api/admin/ai_analysis/users?uid=' + encodeURIComponent(getAdminRequestUid()) + '&_t=' + Date.now());
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || '讀取失敗');
    aiUsersAll = Array.isArray(data.users) ? data.users : [];
    aiUsersSelected = new Set(aiUsersAll.filter((u) => u.selected).map((u) => u.uid));
    aiGroupsAll = Array.isArray(data.groups) ? data.groups : [];
    aiGroupsSelected = new Set(aiGroupsAll.filter((g) => g.selected).map((g) => g.gid));
    aiUsersSearch = '';
    aiUsersOnlySelected = false;
    globalAiAnalysisUserCount = aiUsersSelected.size;
    globalAiAnalysisGroupCount = aiGroupsSelected.size;
    renderAiUsers();
  } catch (e) {
    box.innerHTML = `<p style="text-align:center;color:#e53935;padding:20px;">❌ ${escapeHTML(e.message)}</p>`;
  }
}

function initAiUserSettings() {
  const back = document.getElementById('btn-back-ai-users');
  if (back) back.addEventListener('click', () => showAppView(lobbyView));
  const box = document.getElementById('ai-users-content');
  if (!box) return;
  box.addEventListener('input', (e) => {
    if (e.target.id !== 'ai-users-search') return;
    aiUsersSearch = e.target.value;
    paintAiUserList();
  });
  box.addEventListener('change', (e) => {
    if (e.target.id === 'ai-users-only') {
      aiUsersOnlySelected = e.target.checked;
      paintAiUserList();
      return;
    }
    const gid = e.target.dataset && e.target.dataset.aiGroup;
    if (gid) {
      if (e.target.checked) aiGroupsSelected.add(gid);
      else aiGroupsSelected.delete(gid);
      paintAiUserCountOnly();
      if (aiUsersOnlySelected) paintAiUserList();
      return;
    }
    const uid = e.target.dataset && e.target.dataset.aiUser;
    if (!uid) return;
    if (e.target.checked) aiUsersSelected.add(uid);
    else aiUsersSelected.delete(uid);
    paintAiUserCountOnly();
    if (aiUsersOnlySelected) paintAiUserList();
  });
  box.addEventListener('click', async (e) => {
    const el = e.target.closest('button');
    if (!el) return;
    const visible = aiUsersVisible();
    const visibleGroups = aiGroupsVisible();
    if (el.id === 'ai-users-all') {
      visible.forEach((u) => aiUsersSelected.add(u.uid));
      visibleGroups.forEach((g) => aiGroupsSelected.add(g.gid));
      paintAiUserList();
    } else if (el.id === 'ai-users-none') {
      visible.forEach((u) => aiUsersSelected.delete(u.uid));
      visibleGroups.forEach((g) => aiGroupsSelected.delete(g.gid));
      paintAiUserList();
    } else if (el.id === 'ai-users-save') {
      el.disabled = true;
      try {
        const res = await fetch('/api/admin/ai_analysis', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ uid: getAdminRequestUid(), users: [...aiUsersSelected], groups: [...aiGroupsSelected] })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || '儲存失敗');
        globalAiAnalysisUserCount = data.userCount || aiUsersSelected.size;
        globalAiAnalysisGroupCount = data.groupCount || aiGroupsSelected.size;
        aiAccessCache.at = 0;
        updateAiAnalysisEntry(getEffectiveRole().isSuperAdmin);
        alert(`✅ 已儲存，開放 ${globalAiAnalysisGroupCount} 個群組、另外指定 ${globalAiAnalysisUserCount} 人`);
      } catch (err) {
        alert('❌ ' + err.message);
      } finally {
        el.disabled = false;
      }
    }
  });
}

function paintAiUserCountOnly() {
  const count = document.getElementById('ai-users-count');
  if (count) count.textContent = `已開放 ${aiGroupsSelected.size} 個群組、另外指定 ${aiUsersSelected.size} 人`;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp);
} else {
  bootApp();
}


