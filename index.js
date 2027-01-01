/**
 * Author: Tony Hsieh
 * Date: 2026-11-02
 * Version: 1.3.47
 */
const express = require('express');
const compression = require('compression');
const pinballPhysics = require('./pinballPhysics');
const { Client, middleware } = require('@line/bot-sdk');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const GAMES_FILE = path.join(__dirname, 'games.json');
const LOG_FILE = path.join(__dirname, 'schedule.log');

// --- 名單快照 CSV（最精簡，使用 GitHub 儲存） ---
// 位置：data/registrations.csv（GitHub）
// 欄位：gid,sectionIdx,name
let groupAdmins = {}; // { gid: Set<uid> }
let superAdmins = new Set(); // Set<uid>
let groupCodes = {}; // { '1234': 'Cxxxx' }
let groupSettings = {}; // { gid: { lobbyTitle, groupName } }
let rosterTemplates = {}; // { gid|uid: { templateName: text } } — 同一帳號跨裝置以 uid 為主鍵互通

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

const ADMINS_FILE = path.join(__dirname, 'data/groupAdmins.json');
const SUPER_ADMINS_FILE = path.join(__dirname, 'data/superAdmins.json');
const GROUP_CODES_FILE = path.join(__dirname, 'data/groupCodes.json');
const GROUP_SETTINGS_FILE = path.join(__dirname, 'data/groupSettings.json');
const ROSTER_TEMPLATES_FILE = path.join(__dirname, 'data/rosterTemplates.json');
const REG_CSV_FILE = path.join(DATA_DIR, 'registrations.csv');
const REG_CSV_BACKUP_DIR = path.join(DATA_DIR, 'backups');
const LOBBY_VISITS_FILE = path.join(DATA_DIR, 'lobbyVisits.json');
const EASTER_EGG_FILE = path.join(DATA_DIR, 'easterEggSettings.json');
const FEATURE_SETTINGS_FILE = path.join(DATA_DIR, 'featureSettings.json');
const AI_USAGE_FILE = path.join(DATA_DIR, 'aiUsage.json');
const ADMIN_PERMISSIONS_FILE = path.join(DATA_DIR, 'adminPermissions.json');
const GROUP_BUY_FILE = path.join(DATA_DIR, 'groupBuy.json');
const GROUP_BUY_ORDERS_FILE = path.join(DATA_DIR, 'groupBuyOrders.json');
const DEFAULT_MENU_FILE = path.join(DATA_DIR, 'defaultMenu.json');
const GROUPBUY_PROFILES_KEY = '__profiles';

let defaultMenuItems = [];
let groupBuyData = {}; // { [gid]: { active: false, title: "", notice: "", paymentSettings: {}, items: [], orders: {} } }

function getZhanRongDefaultItems() {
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

function loadGroupBuyStorage() {
  if (fs.existsSync(DEFAULT_MENU_FILE)) {
    try {
      defaultMenuItems = JSON.parse(fs.readFileSync(DEFAULT_MENU_FILE, 'utf8'));
    } catch(e) { console.error('載入 defaultMenu.json 失敗:', e.message); }
  }
  if (fs.existsSync(GROUP_BUY_FILE)) {
    try {
      groupBuyData = JSON.parse(fs.readFileSync(GROUP_BUY_FILE, 'utf8'));
    } catch(e) { console.error('載入 groupBuy.json 失敗:', e.message); }
  }
  if (!groupBuyData['default'] || !Array.isArray(groupBuyData['default'].items) || groupBuyData['default'].items.length === 0) {
    groupBuyData['default'] = {
      active: false,
      hiddenFromLobby: true,
      title: '🛒 展榮商號 鹿港傳承團購專區 (1986)',
      notice: '',
      paymentSettings: {
        linePayLink: 'https://zrsh1986.com',
        linePayQrUrl: 'https://cdn.store-assets.com/s/1255165/f/10532819.jpg',
        bankCode: '822',
        bankName: '中國信託',
        bankAccount: '1234-5678-9012',
        bankAccountName: '展榮商號'
      },
      items: getZhanRongDefaultItems(),
      orders: {}
    };
    saveGroupBuyStorage();
  }
  getGroupBuyProfiles();
}

let groupBuySaveChain = Promise.resolve();
let groupBuyOrdersStore = {}; // { [gid]: { [orderKey]: order } }

function extractGroupBuyOrders(data) {
  const store = {};
  if (!data || typeof data !== 'object') return store;
  for (const [id, gb] of Object.entries(data)) {
    if (id === GROUPBUY_PROFILES_KEY || !gb || typeof gb !== 'object' || Array.isArray(gb)) continue;
    if (gb.orders && typeof gb.orders === 'object' && Object.keys(gb.orders).length > 0) {
      store[id] = gb.orders;
    }
  }
  return store;
}

function mergeOrders(a, b) {
  const out = { ...(a || {}) };
  for (const [key, order] of Object.entries(b || {})) {
    if (!order) continue;
    const cur = out[key];
    if (!cur) {
      out[key] = order;
      continue;
    }
    const curTs = Number(new Date(cur.updatedAt || 0)) || 0;
    const newTs = Number(new Date(order.updatedAt || 0)) || 0;
    if (newTs >= curTs) out[key] = order;
  }
  return out;
}

function mergeOrderStore(base, extra) {
  const out = { ...(base || {}) };
  for (const [gid, orders] of Object.entries(extra || {})) {
    out[gid] = mergeOrders(out[gid], orders);
  }
  return out;
}

function applyGroupBuyOrdersStore(store) {
  if (!store) return;
  for (const [gid, orders] of Object.entries(store)) {
    if (!orders || !groupBuyData[gid] || typeof groupBuyData[gid] !== 'object') continue;
    groupBuyData[gid].orders = mergeOrders(orders, groupBuyData[gid].orders);
  }
}

function refreshGroupBuyOrdersStore() {
  const next = { ...groupBuyOrdersStore };
  for (const [id, gb] of Object.entries(groupBuyData)) {
    if (id === GROUPBUY_PROFILES_KEY || !gb || typeof gb !== 'object' || Array.isArray(gb)) continue;
    const orders = (gb.orders && typeof gb.orders === 'object') ? gb.orders : {};
    if (Object.keys(orders).length > 0) next[id] = { ...orders };
    else delete next[id];
  }
  groupBuyOrdersStore = next;
}

function removeGroupBuyOrder(gid, targetUid) {
  const gb = getGroupBuyInfo(gid);
  if (!gb.orders) gb.orders = {};
  let removed = false;
  const keys = new Set();
  if (targetUid) keys.add(targetUid);
  for (const [key, order] of Object.entries(gb.orders)) {
    if (order && (key === targetUid || order.userId === targetUid)) keys.add(key);
  }
  keys.forEach((key) => {
    if (gb.orders[key]) {
      delete gb.orders[key];
      removed = true;
    }
    if (groupBuyOrdersStore[gid] && groupBuyOrdersStore[gid][key]) {
      delete groupBuyOrdersStore[gid][key];
      removed = true;
    }
  });
  if (groupBuyOrdersStore[gid] && Object.keys(groupBuyOrdersStore[gid]).length === 0) {
    delete groupBuyOrdersStore[gid];
  }
  return removed;
}

function loadGroupBuyOrdersStorage() {
  if (fs.existsSync(GROUP_BUY_ORDERS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(GROUP_BUY_ORDERS_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        groupBuyOrdersStore = mergeOrderStore(groupBuyOrdersStore, parsed);
      }
    } catch (e) {
      console.error('載入 groupBuyOrders.json 失敗:', e.message);
    }
  }
  groupBuyOrdersStore = mergeOrderStore(groupBuyOrdersStore, extractGroupBuyOrders(groupBuyData));
  applyGroupBuyOrdersStore(groupBuyOrdersStore);
}

function mergeRemoteGroupBuyCatalog(remote) {
  if (!remote || typeof remote !== 'object') return;
  groupBuyOrdersStore = mergeOrderStore(groupBuyOrdersStore, extractGroupBuyOrders(remote));
  for (const [id, gb] of Object.entries(remote)) {
    if (id === GROUPBUY_PROFILES_KEY) {
      const localProfiles = groupBuyData[id] && typeof groupBuyData[id] === 'object' ? groupBuyData[id] : {};
      groupBuyData[id] = { ...(gb || {}), ...localProfiles };
      continue;
    }
    if (!gb || typeof gb !== 'object' || Array.isArray(gb)) continue;
    if (!groupBuyData[id]) {
      groupBuyData[id] = gb;
      continue;
    }
    groupBuyData[id].orders = mergeOrders(gb.orders, groupBuyData[id].orders);
  }
  applyGroupBuyOrdersStore(groupBuyOrdersStore);
}

function saveGroupBuyStorage() {
  groupBuySaveChain = groupBuySaveChain.then(async () => {
    try {
      refreshGroupBuyOrdersStore();
      const jsonStr = JSON.stringify(groupBuyData, null, 2);
      const ordersStr = JSON.stringify(groupBuyOrdersStore, null, 2);
      await fs.promises.writeFile(GROUP_BUY_FILE, jsonStr, 'utf8');
      await fs.promises.writeFile(GROUP_BUY_ORDERS_FILE, ordersStr, 'utf8');
      
      if (USE_GITHUB) {
        try {
          const payload = {
            message: 'chore: update groupBuy data',
            content: Buffer.from(jsonStr).toString('base64'),
            branch: GITHUB_BRANCH
          };
          if (groupBuySha) payload.sha = groupBuySha;
          
          const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupBuy.json`, payload);
          if (res && res.content && res.content.sha) {
            groupBuySha = res.content.sha;
          }
        } catch (ghErr) {
          console.error('Failed to sync groupBuy to GitHub:', ghErr.message);
        }
        try {
          const ordersPayload = {
            message: 'chore: update groupBuy orders',
            content: Buffer.from(ordersStr).toString('base64'),
            branch: GITHUB_BRANCH
          };
          if (groupBuyOrdersSha) ordersPayload.sha = groupBuyOrdersSha;
          const ordersRes = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupBuyOrders.json`, ordersPayload);
          if (ordersRes && ordersRes.content && ordersRes.content.sha) {
            groupBuyOrdersSha = ordersRes.content.sha;
          }
        } catch (ghErr) {
          console.error('Failed to sync groupBuy orders to GitHub:', ghErr.message);
        }
      }
    } catch(e) { console.error('儲存 groupBuy.json 失敗:', e.message); }
  }).catch(e => console.error(e));
  return groupBuySaveChain;
}

function getGroupBuyProfiles() {
  const profiles = groupBuyData[GROUPBUY_PROFILES_KEY];
  if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles) || profiles.items) {
    groupBuyData[GROUPBUY_PROFILES_KEY] = {};
  }
  return groupBuyData[GROUPBUY_PROFILES_KEY];
}

function upsertGroupBuyBuyerProfile(uid, userName, userPhone) {
  if (!uid) return null;
  const profiles = getGroupBuyProfiles();
  profiles[uid] = {
    userName: (userName || '').trim(),
    userPhone: (userPhone || '').trim(),
    updatedAt: Date.now()
  };
  return profiles[uid];
}

function normalizeTwPhone(raw) {
  if (!raw) return '';
  let s = String(raw).replace(/[\s\-()]/g, '');
  if (s.startsWith('+886')) s = '0' + s.slice(4);
  else if (s.startsWith('886')) s = '0' + s.slice(3);
  return /^09\d{8}$/.test(s) ? s : '';
}

function mergeIncomingOrderItems(existingItems, incomingItems, replace) {
  const existing = (existingItems && typeof existingItems === 'object') ? existingItems : {};
  const incoming = (incomingItems && typeof incomingItems === 'object') ? incomingItems : {};
  if (replace) return { ...incoming };
  const out = { ...existing };
  for (const [id, qty] of Object.entries(incoming)) {
    const n = Number(qty) || 0;
    if (n > (Number(out[id]) || 0)) out[id] = n;
  }
  return out;
}

function isWeakOrderUid(uid) {
  if (!uid) return true;
  return uid === 'U_LOCAL_TEST' || String(uid).startsWith('U_GUEST_') || String(uid).startsWith('U_LOCAL') || String(uid).startsWith('P_');
}

function findAllGroupBuyOrderKeys(orders, uid, userName, userPhone) {
  if (!orders || typeof orders !== 'object') return [];
  const keys = new Set();
  const name = (userName || '').trim().toLowerCase();
  const phone = normalizeTwPhone(userPhone) || String(userPhone || '').trim();
  if (uid && orders[uid]) keys.add(uid);
  if (uid) {
    for (const [key, order] of Object.entries(orders)) {
      if (order && order.userId === uid) keys.add(key);
    }
  }
  const phoneKey = (name && phone) ? `${name}_${phone}` : null;
  if (phoneKey && orders[phoneKey]) keys.add(phoneKey);
  if (phone) {
    for (const [key, order] of Object.entries(orders)) {
      if (order && (normalizeTwPhone(order.userPhone) || String(order.userPhone || '').trim()) === phone) keys.add(key);
    }
  }
  return [...keys];
}

function findGroupBuyOrderKey(orders, uid, userName, userPhone) {
  const keys = findAllGroupBuyOrderKeys(orders, uid, userName, userPhone);
  if (keys.length) {
    const strong = keys.filter(k => !isWeakOrderUid((orders[k] && orders[k].userId) || k));
    return strong[0] || keys[0];
  }
  const name = (userName || '').trim().toLowerCase();
  if (name) {
    const matches = Object.entries(orders).filter(([, order]) => order && String(order.userName || '').trim().toLowerCase() === name);
    if (matches.length === 1) return matches[0][0];
  }
  return null;
}

function collapseDuplicateGroupBuyOrders(orders) {
  if (!orders || typeof orders !== 'object') return false;
  let changed = false;
  const byPhone = new Map();
  for (const [key, order] of Object.entries(orders)) {
    if (!order) continue;
    const phone = normalizeTwPhone(order.userPhone);
    if (!phone) continue;
    if (!byPhone.has(phone)) byPhone.set(phone, []);
    byPhone.get(phone).push(key);
  }
  for (const keys of byPhone.values()) {
    if (keys.length < 2) continue;
    const strong = keys.filter(k => !isWeakOrderUid((orders[k] && orders[k].userId) || k));
    const keep = strong[0] || keys[0];
    const mergedItems = {};
    let latest = orders[keep] || {};
    for (const key of keys) {
      const o = orders[key];
      if (!o) continue;
      if ((o.updatedAt || 0) >= (latest.updatedAt || 0)) latest = o;
      for (const [id, qty] of Object.entries(o.items || {})) {
        mergedItems[id] = Math.max(mergedItems[id] || 0, Number(qty) || 0);
      }
    }
    orders[keep] = {
      ...latest,
      userId: (orders[keep] && orders[keep].userId) || latest.userId,
      items: mergedItems
    };
    for (const key of keys) {
      if (key !== keep) {
        delete orders[key];
        changed = true;
      }
    }
  }
  return changed;
}

function overlayItemContentsFromCatalog(items) {
  if (!Array.isArray(items) || items.length === 0) return false;
  let catalog = (groupBuyData.default && Array.isArray(groupBuyData.default.items))
    ? groupBuyData.default.items
    : [];
  try {
    if (fs.existsSync(GROUP_BUY_FILE)) {
      const disk = JSON.parse(fs.readFileSync(GROUP_BUY_FILE, 'utf8'));
      if (disk.default && Array.isArray(disk.default.items) && disk.default.items.length > 0) {
        catalog = disk.default.items;
      }
    }
  } catch (e) {}
  const byId = new Map();
  const byKey = new Map();
  for (const src of catalog) {
    if (!src) continue;
    if (src.id) byId.set(src.id, src);
    if (src.name) byKey.set(`${src.category || ''}|${src.name}`, src);
  }
  let changed = false;
  for (const item of items) {
    if (!item || (item.contents && String(item.contents).trim())) continue;
    const src = (item.id && byId.get(item.id)) || byKey.get(`${item.category || ''}|${item.name}`);
    if (src && src.contents && String(src.contents).trim()) {
      item.contents = src.contents;
      changed = true;
    }
  }
  return changed;
}

function looksLikePersonalGroupBuyGid(gid) {
  if (!gid) return false;
  const s = String(gid);
  if (s === 'default' || s === 'all' || s === GROUPBUY_PROFILES_KEY) return false;
  if (s.indexOf('gb_') === 0) return false;
  if (s.indexOf('U_GUEST') === 0 || s.indexOf('P_') === 0 || s.indexOf('U_LOCAL') === 0) return true;
  return s.charAt(0) === 'U';
}

function normalizeGroupBuyGid(gid) {
  if (!gid || gid === GROUPBUY_PROFILES_KEY) return 'default';
  if (looksLikePersonalGroupBuyGid(gid)) return 'default';
  return String(gid);
}

function getGroupBuyInfo(gid) {
  gid = normalizeGroupBuyGid(gid);
  if (!groupBuyData[gid] || !Array.isArray(groupBuyData[gid].items) || groupBuyData[gid].items.length === 0) {
    const defaultData = groupBuyData['default'] || {};
    groupBuyData[gid] = {
      active: false,
      hiddenFromLobby: true,
      title: defaultData.title || '🛒 展榮商號 鹿港傳承團購專區 (1986)',
      notice: defaultData.notice || '',
      paymentSettings: defaultData.paymentSettings || {
        linePayLink: 'https://zrsh1986.com',
        linePayQrUrl: 'https://cdn.store-assets.com/s/1255165/f/10532819.jpg',
        bankCode: '822',
        bankName: '中國信託',
        bankAccount: '1234-5678-9012',
        bankAccountName: '展榮商號'
      },
      items: (Array.isArray(defaultData.items) && defaultData.items.length > 0)
        ? JSON.parse(JSON.stringify(defaultData.items))
        : getZhanRongDefaultItems(),
      orders: groupBuyData[gid]?.orders || {}
    };
    overlayItemContentsFromCatalog(groupBuyData[gid].items);
    if (groupBuyOrdersStore[gid]) {
      groupBuyData[gid].orders = mergeOrders(groupBuyOrdersStore[gid], groupBuyData[gid].orders);
    }
    saveGroupBuyStorage();
  } else {
    if (groupBuyOrdersStore[gid]) {
      groupBuyData[gid].orders = mergeOrders(groupBuyOrdersStore[gid], groupBuyData[gid].orders);
    }
    if (overlayItemContentsFromCatalog(groupBuyData[gid].items)) {
      saveGroupBuyStorage();
    }
  }
  if (groupBuyData[gid].orders && collapseDuplicateGroupBuyOrders(groupBuyData[gid].orders)) {
    saveGroupBuyStorage();
  }
  return groupBuyData[gid];
}

let lobbyVisits = {}; // { gid: { viewCount: 0, uniqueViewers: {}, logs: [] } }
const GROUPBUY_VISIT_GID = '__GROUPBUY__';

function isGroupBuyVisitGid(gid) {
  return gid === GROUPBUY_VISIT_GID;
}

function isWeakVisitUserId(userId) {
  if (!userId) return true;
  return userId === 'U_LOCAL_TEST' || String(userId).startsWith('U_GUEST_') || String(userId).startsWith('U_LOCAL') || String(userId).startsWith('P_');
}
let easterEggSettings = { enabled: false, message: '出示此畫面給Tony可以獲得一條握把布', quota: 3, winners: [], activeGame: 'piggy_run', bulletHellLeaderboard: [], christmasEvent: false, evilSantaFirstHit: null, christmasPlayers: [], christmasStock: { tea: 5, grip: 10 } };

function normalizeEasterEggSettings() {
  if (!easterEggSettings || typeof easterEggSettings !== 'object') {
    easterEggSettings = { enabled: false, message: '出示此畫面給Tony可以獲得一條握把布', quota: 3, winners: [], activeGame: 'piggy_run', bulletHellLeaderboard: [], christmasEvent: false, evilSantaFirstHit: null, christmasPlayers: [], christmasStock: { tea: 5, grip: 10 } };
  }
  if (!easterEggSettings.activeGame) easterEggSettings.activeGame = 'piggy_run';
  if (!Array.isArray(easterEggSettings.bulletHellLeaderboard)) easterEggSettings.bulletHellLeaderboard = [];
  if (!Array.isArray(easterEggSettings.winners)) easterEggSettings.winners = [];
  if (!Array.isArray(easterEggSettings.christmasPlayers)) easterEggSettings.christmasPlayers = [];
  const stock = easterEggSettings.christmasStock || {};
  const tea = parseInt(stock.tea, 10);
  const grip = parseInt(stock.grip, 10);
  easterEggSettings.christmasStock = {
    tea: Number.isFinite(tea) && tea >= 0 ? tea : 5,
    grip: Number.isFinite(grip) && grip >= 0 ? grip : 10
  };
  easterEggSettings.christmasEvent = !!easterEggSettings.christmasEvent;
  const hit = easterEggSettings.evilSantaFirstHit;
  if (!hit || typeof hit !== 'object' || !hit.shotAt) easterEggSettings.evilSantaFirstHit = null;
}

function christmasPrizeUsed(kind) {
  return easterEggSettings.christmasPlayers.filter(player => player && player.prize === kind).length;
}

function christmasPrizeLeft(kind) {
  const stock = easterEggSettings.christmasStock || { tea: 5, grip: 10 };
  const limit = kind === 'tea' ? stock.tea : stock.grip;
  return Math.max(0, (Number(limit) || 0) - christmasPrizeUsed(kind));
}

function drawChristmasPrize() {
  const pool = [];
  const teaLeft = christmasPrizeLeft('tea');
  const gripLeft = christmasPrizeLeft('grip');
  for (let i = 0; i < teaLeft; i++) pool.push('tea');
  for (let i = 0; i < gripLeft; i++) pool.push('grip');
  if (!pool.length) return '';
  return pool[Math.floor(Math.random() * pool.length)];
}
// 功能開關：未公開時，AI 影片分析給超級管理員、指定的人，以及指定群組裡曾打開過大廳的人
let featureSettings = { aiAnalysisPublic: false, aiAnalysisUsers: [], aiAnalysisGroups: [] };
// 群組管理員可看到的名單：{ uid: { templates: [名單名稱], name } }；沒有設定 templates 的人沿用「依管理的群組」舊規則
let adminPermissions = {};

// 讀取既有設定
let adminsSha = null;
let superAdminsSha = null;
let codesSha = null;
let settingsSha = null;
let templatesSha = null;
let gamesSha = null; // GitHub games.json 的 SHA
let visitsSha = null; // GitHub lobbyVisits.json 的 SHA
let easterEggSha = null; // GitHub easterEggSettings.json 的 SHA
let featureSettingsSha = null; // GitHub featureSettings.json 的 SHA
let aiUsage = { events: [] };
let aiUsageSha = null;
let adminPermissionsSha = null; // GitHub adminPermissions.json 的 SHA
let groupBuySha = null; // GitHub groupBuy.json 的 SHA
let groupBuyOrdersSha = null; // GitHub groupBuyOrders.json 的 SHA
let gamesSaveChain = Promise.resolve(); // 防併發串行保存
let lobbyVisitClickCount = 0;

async function loadData() {
  // Load from local fallback first
  if (fs.existsSync(ADMINS_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(ADMINS_FILE, 'utf8'));
      groupAdmins = {};
      for (const [g, admins] of Object.entries(data)) {
        groupAdmins[g] = new Set(admins);
      }
    } catch(e) {}
  }
  if (fs.existsSync(SUPER_ADMINS_FILE)) {
    try {
      const data = JSON.parse(fs.readFileSync(SUPER_ADMINS_FILE, 'utf8'));
      superAdmins = new Set(data);
    } catch(e) {}
  }
  if (fs.existsSync(GROUP_CODES_FILE)) {
    try {
      groupCodes = JSON.parse(fs.readFileSync(GROUP_CODES_FILE, 'utf8'));
    } catch(e) {}
  }
  if (fs.existsSync(GROUP_SETTINGS_FILE)) {
    try {
      groupSettings = JSON.parse(fs.readFileSync(GROUP_SETTINGS_FILE, 'utf8'));
    } catch(e) {}
  }
  if (fs.existsSync(ROSTER_TEMPLATES_FILE)) {
    try {
      rosterTemplates = JSON.parse(fs.readFileSync(ROSTER_TEMPLATES_FILE, 'utf8'));
    } catch(e) {}
  }
  if (fs.existsSync(LOBBY_VISITS_FILE)) {
    try {
      lobbyVisits = JSON.parse(fs.readFileSync(LOBBY_VISITS_FILE, 'utf8'));
    } catch(e) {}
  }
  if (fs.existsSync(EASTER_EGG_FILE)) {
    try {
      easterEggSettings = JSON.parse(fs.readFileSync(EASTER_EGG_FILE, 'utf8'));
      normalizeEasterEggSettings();
    } catch(e) {}
  }
  if (fs.existsSync(FEATURE_SETTINGS_FILE)) {
    try {
      featureSettings = { ...featureSettings, ...JSON.parse(fs.readFileSync(FEATURE_SETTINGS_FILE, 'utf8')) };
      normalizeFeatureSettings();
    } catch(e) {}
  }
  if (fs.existsSync(AI_USAGE_FILE)) {
    try {
      const loadedUsage = JSON.parse(fs.readFileSync(AI_USAGE_FILE, 'utf8'));
      if (loadedUsage && Array.isArray(loadedUsage.events)) aiUsage = loadedUsage;
    } catch(e) {}
  }
  if (fs.existsSync(ADMIN_PERMISSIONS_FILE)) {
    try {
      adminPermissions = JSON.parse(fs.readFileSync(ADMIN_PERMISSIONS_FILE, 'utf8')) || {};
    } catch(e) {}
  }
  loadGroupBuyStorage();
  loadGroupBuyOrdersStorage();

  // Then try to load from GitHub if configured
  if (USE_GITHUB) {
    try {
      console.log('從 GitHub 讀取 groupAdmins.json...');
      const adminRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupAdmins.json?ref=${GITHUB_BRANCH}`);
      if (adminRes.content) {
        adminsSha = adminRes.sha;
        const data = JSON.parse(Buffer.from(adminRes.content, 'base64').toString('utf8'));
        groupAdmins = {};
        for (const [g, admins] of Object.entries(data)) {
          groupAdmins[g] = new Set(admins);
        }
      }
    } catch(e) { console.error('無法從 GitHub 讀取 groupAdmins.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 superAdmins.json...');
      const saRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/superAdmins.json?ref=${GITHUB_BRANCH}`);
      if (saRes.content) {
        superAdminsSha = saRes.sha;
        const data = JSON.parse(Buffer.from(saRes.content, 'base64').toString('utf8'));
        superAdmins = new Set(data);
      }
    } catch(e) { console.error('無法從 GitHub 讀取 superAdmins.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 groupCodes.json...');
      const codesRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupCodes.json?ref=${GITHUB_BRANCH}`);
      if (codesRes.content) {
        codesSha = codesRes.sha;
        groupCodes = JSON.parse(Buffer.from(codesRes.content, 'base64').toString('utf8'));
      }
    } catch(e) { console.error('無法從 GitHub 讀取 groupCodes.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 groupSettings.json...');
      const settingsRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupSettings.json?ref=${GITHUB_BRANCH}`);
      if (settingsRes.content) {
        settingsSha = settingsRes.sha;
        groupSettings = JSON.parse(Buffer.from(settingsRes.content, 'base64').toString('utf8'));
      }
    } catch(e) { console.error('無法從 GitHub 讀取 groupSettings.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 rosterTemplates.json...');
      const templatesRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/rosterTemplates.json?ref=${GITHUB_BRANCH}`);
      if (templatesRes.content) {
        templatesSha = templatesRes.sha;
        rosterTemplates = JSON.parse(Buffer.from(templatesRes.content, 'base64').toString('utf8'));
      }
    } catch(e) { console.error('無法從 GitHub 讀取 rosterTemplates.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 games.json...');
      const gamesRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/games.json?ref=${GITHUB_BRANCH}`);
      if (gamesRes.content) {
        gamesSha = gamesRes.sha;
        const rawStr = Buffer.from(gamesRes.content, 'base64').toString('utf8');
        const parsedGames = JSON.parse(rawStr);
        // 直接合併進全域 games 物件，loadGames() 後續會做結構正規化
        for (const [k, v] of Object.entries(parsedGames)) {
          if (typeof v === 'string') {
            try { games[k] = JSON.parse(v); } catch(e) { games[k] = v; }
          } else {
            games[k] = v;
          }
        }
        console.log(`已從 GitHub 載入 ${Object.keys(parsedGames).length} 筆場次資料`);
      }
    } catch(e) { console.error('無法從 GitHub 讀取 games.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 lobbyVisits.json...');
      const visitsRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/lobbyVisits.json?ref=${GITHUB_BRANCH}`);
      if (visitsRes.content) {
        visitsSha = visitsRes.sha;
        lobbyVisits = JSON.parse(Buffer.from(visitsRes.content, 'base64').toString('utf8'));
      }
    } catch(e) { console.error('無法從 GitHub 讀取 lobbyVisits.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 easterEggSettings.json...');
      const eeRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/easterEggSettings.json?ref=${GITHUB_BRANCH}`);
      if (eeRes.content) {
        easterEggSha = eeRes.sha;
        easterEggSettings = JSON.parse(Buffer.from(eeRes.content, 'base64').toString('utf8'));
        normalizeEasterEggSettings();
      }
    } catch(e) { console.error('無法從 GitHub 讀取 easterEggSettings.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 featureSettings.json...');
      const fsRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/featureSettings.json?ref=${GITHUB_BRANCH}`);
      if (fsRes.content) {
        featureSettingsSha = fsRes.sha;
        featureSettings = { ...featureSettings, ...JSON.parse(Buffer.from(fsRes.content, 'base64').toString('utf8')) };
        normalizeFeatureSettings();
      }
    } catch(e) { console.error('無法從 GitHub 讀取 featureSettings.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 aiUsage.json...');
      const usageRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/aiUsage.json?ref=${GITHUB_BRANCH}`);
      if (usageRes.content) {
        aiUsageSha = usageRes.sha;
        const loadedUsage = JSON.parse(Buffer.from(usageRes.content, 'base64').toString('utf8'));
        if (loadedUsage && Array.isArray(loadedUsage.events)) aiUsage = loadedUsage;
      }
    } catch(e) { console.error('無法從 GitHub 讀取 aiUsage.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 adminPermissions.json...');
      const apRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/adminPermissions.json?ref=${GITHUB_BRANCH}`);
      if (apRes.content) {
        adminPermissionsSha = apRes.sha;
        adminPermissions = JSON.parse(Buffer.from(apRes.content, 'base64').toString('utf8')) || {};
      }
    } catch(e) { console.error('無法從 GitHub 讀取 adminPermissions.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 groupBuy.json...');
      const gbRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupBuy.json?ref=${GITHUB_BRANCH}`);
      if (gbRes.content) {
        groupBuySha = gbRes.sha;
        const remoteGb = JSON.parse(Buffer.from(gbRes.content, 'base64').toString('utf8'));
        mergeRemoteGroupBuyCatalog(remoteGb);
        console.log('已從 GitHub 合併團購資料（保留訂單）');
      }
    } catch(e) { console.error('無法從 GitHub 讀取 groupBuy.json:', e.message); }

    try {
      console.log('從 GitHub 讀取 groupBuyOrders.json...');
      const gbOrdersRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupBuyOrders.json?ref=${GITHUB_BRANCH}`);
      if (gbOrdersRes.content) {
        groupBuyOrdersSha = gbOrdersRes.sha;
        const remoteOrders = JSON.parse(Buffer.from(gbOrdersRes.content, 'base64').toString('utf8'));
        groupBuyOrdersStore = mergeOrderStore(groupBuyOrdersStore, remoteOrders);
        applyGroupBuyOrdersStore(groupBuyOrdersStore);
        console.log(`已從 GitHub 載入團購訂單 ${Object.values(groupBuyOrdersStore).reduce((n, o) => n + Object.keys(o || {}).length, 0)} 筆`);
      }
    } catch(e) { console.error('無法從 GitHub 讀取 groupBuyOrders.json:', e.message); }
  }
}

async function saveAdmins() {
  const data = {};
  for (const [g, admins] of Object.entries(groupAdmins)) {
    data[g] = Array.from(admins);
  }
  const jsonStr = JSON.stringify(data, null, 2);
  await fs.promises.writeFile(ADMINS_FILE, jsonStr, 'utf8');
  
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update groupAdmins',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (adminsSha) payload.sha = adminsSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupAdmins.json`, payload);
      if (res.content && res.content.sha) adminsSha = res.content.sha;
    } catch(e) { console.error('備份 groupAdmins 至 GitHub 失敗:', e.message); }
  }
}

async function saveSuperAdmins() {
  const data = Array.from(superAdmins);
  const jsonStr = JSON.stringify(data, null, 2);
  await fs.promises.writeFile(SUPER_ADMINS_FILE, jsonStr, 'utf8');
  
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update superAdmins',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (superAdminsSha) payload.sha = superAdminsSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/superAdmins.json`, payload);
      if (res.content && res.content.sha) superAdminsSha = res.content.sha;
    } catch(e) { console.error('備份 superAdmins 至 GitHub 失敗:', e.message); }
  }
}

async function saveGroupCodes() {
  const jsonStr = JSON.stringify(groupCodes, null, 2);
  await fs.promises.writeFile(GROUP_CODES_FILE, jsonStr, 'utf8');
  
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update groupCodes',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (codesSha) payload.sha = codesSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupCodes.json`, payload);
      if (res.content && res.content.sha) codesSha = res.content.sha;
    } catch(e) { console.error('備份 groupCodes 至 GitHub 失敗:', e.message); }
  }
}

async function saveGroupSettings() {
  const jsonStr = JSON.stringify(groupSettings, null, 2);
  await fs.promises.writeFile(GROUP_SETTINGS_FILE, jsonStr, 'utf8');
  
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update groupSettings',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (settingsSha) payload.sha = settingsSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/groupSettings.json`, payload);
      if (res.content && res.content.sha) settingsSha = res.content.sha;
    } catch(e) { console.error('備份 groupSettings 至 GitHub 失敗:', e.message); }
  }
}

async function saveRosterTemplates() {
  const jsonStr = JSON.stringify(rosterTemplates, null, 2);
  await fs.promises.writeFile(ROSTER_TEMPLATES_FILE, jsonStr, 'utf8');
  
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update rosterTemplates',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (templatesSha) payload.sha = templatesSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/rosterTemplates.json`, payload);
      if (res.content && res.content.sha) templatesSha = res.content.sha;
    } catch(e) { console.error('備份 rosterTemplates 至 GitHub 失敗:', e.message); }
  }
}

async function saveLobbyVisits() {
  const jsonStr = JSON.stringify(lobbyVisits, null, 2);
  await fs.promises.writeFile(LOBBY_VISITS_FILE, jsonStr, 'utf8');
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update lobbyVisits',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (visitsSha) payload.sha = visitsSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/lobbyVisits.json`, payload);
      if (res.content && res.content.sha) visitsSha = res.content.sha;
    } catch(e) { console.error('備份 lobbyVisits 至 GitHub 失敗:', e.message); }
  }
}

async function saveEasterEggSettings() {
  const jsonStr = JSON.stringify(easterEggSettings, null, 2);
  await fs.promises.writeFile(EASTER_EGG_FILE, jsonStr, 'utf8');
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update easterEggSettings',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (easterEggSha) payload.sha = easterEggSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/easterEggSettings.json`, payload);
      if (res.content && res.content.sha) easterEggSha = res.content.sha;
    } catch(e) { console.error('備份 easterEggSettings 至 GitHub 失敗:', e.message); }
  }
}

async function saveFeatureSettings() {
  const jsonStr = JSON.stringify(featureSettings, null, 2);
  await fs.promises.writeFile(FEATURE_SETTINGS_FILE, jsonStr, 'utf8');
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update featureSettings',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (featureSettingsSha) payload.sha = featureSettingsSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/featureSettings.json`, payload);
      if (res.content && res.content.sha) featureSettingsSha = res.content.sha;
    } catch(e) { console.error('備份 featureSettings 至 GitHub 失敗:', e.message); }
  }
}

async function saveAiUsage() {
  if (!Array.isArray(aiUsage.events)) aiUsage.events = [];
  if (aiUsage.events.length > 4000) aiUsage.events = aiUsage.events.slice(-4000);
  const jsonStr = JSON.stringify(aiUsage);
  await fs.promises.writeFile(AI_USAGE_FILE, jsonStr, 'utf8');
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update aiUsage',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (aiUsageSha) payload.sha = aiUsageSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/aiUsage.json`, payload);
      if (res.content && res.content.sha) aiUsageSha = res.content.sha;
    } catch(e) { console.error('備份 aiUsage 至 GitHub 失敗:', e.message); }
  }
}

async function saveAdminPermissions() {
  const jsonStr = JSON.stringify(adminPermissions, null, 2);
  await fs.promises.writeFile(ADMIN_PERMISSIONS_FILE, jsonStr, 'utf8');
  if (USE_GITHUB) {
    try {
      const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
      const payload = {
        message: 'chore: update adminPermissions',
        content: encodedContent,
        branch: GITHUB_BRANCH
      };
      if (adminPermissionsSha) payload.sha = adminPermissionsSha;
      const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/adminPermissions.json`, payload);
      if (res.content && res.content.sha) adminPermissionsSha = res.content.sha;
    } catch(e) { console.error('備份 adminPermissions 至 GitHub 失敗:', e.message); }
  }
}

// GitHub 設定（從環境變數讀取）
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_OWNER = process.env.GITHUB_OWNER || process.env.GITHUB_REPOSITORY?.split('/')[0];
const GITHUB_REPO = process.env.GITHUB_REPO || process.env.GITHUB_REPOSITORY?.split('/')[1];
const GITHUB_CSV_PATH = process.env.GITHUB_CSV_PATH || 'data/registrations.csv';
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || 'main';
const USE_GITHUB = !!(GITHUB_TOKEN && GITHUB_OWNER && GITHUB_REPO);

if (USE_GITHUB) {
  console.log(`✅ 使用 GitHub 儲存 CSV: ${GITHUB_OWNER}/${GITHUB_REPO}/${GITHUB_CSV_PATH}`);
  console.log(`   分支: ${GITHUB_BRANCH}`);
  console.log(`   Token: ${GITHUB_TOKEN ? GITHUB_TOKEN.substring(0, 8) + '...' : '未設定'}`);
} else {
  console.log('⚠️  未設定 GitHub 環境變數，將使用本地檔案儲存');
  console.log('   需要設定: GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO');
  console.log('   目前狀態:');
  console.log(`     GITHUB_TOKEN: ${GITHUB_TOKEN ? '已設定' : '❌ 未設定'}`);
  console.log(`     GITHUB_OWNER: ${GITHUB_OWNER || '❌ 未設定'}`);
  console.log(`     GITHUB_REPO: ${GITHUB_REPO || '❌ 未設定'}`);
}

let regCsvWriteChain = Promise.resolve(); // 併發保護：所有寫入串成單一 Promise 佇列
let regCsvLastBackupYMD = null;
let regCsvContent = ''; // 快取 CSV 內容（用於 GitHub 模式）
let regCsvSha = null; // GitHub 檔案的 SHA（用於更新）

function csvEscape(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  // 有逗號、引號、換行就必須用雙引號包起來，並把引號變成兩個引號
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function ymd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// GitHub API 輔助函數
async function githubApiRequest(method, endpoint, data = null) {
  const url = `https://api.github.com${endpoint}`;
  
  const headers = {
    'Authorization': `Bearer ${GITHUB_TOKEN}`, // 使用 Bearer 格式
    'Accept': 'application/vnd.github.v3+json',
    'User-Agent': 'line-bot-csv-storage',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  
  let body = null;
  if (data) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(data);
  }
  
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const req = https.request({
      hostname: urlObj.hostname,
      port: 443,
      path: urlObj.pathname + urlObj.search,
      method: method,
      headers: headers,
      timeout: 10000 // 10秒超時
    }, (res) => {
      let responseBody = '';
      res.on('data', (chunk) => { responseBody += chunk; });
      res.on('end', () => {
        try {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            const json = responseBody ? JSON.parse(responseBody) : {};
            resolve(json);
          } else {
            const errorJson = responseBody ? JSON.parse(responseBody) : {};
            const errorMsg = errorJson.message || responseBody || `HTTP ${res.statusCode}`;
            console.error(`❌ GitHub API 錯誤 [${res.statusCode}]:`, errorMsg);
            reject(new Error(`GitHub API Error: ${res.statusCode} - ${errorMsg}`));
          }
        } catch (e) {
          console.error('❌ 解析 GitHub API 回應失敗:', e.message, 'Response:', responseBody.substring(0, 200));
          reject(new Error(`Failed to parse response: ${e.message}`));
        }
      });
    });
    
    req.on('error', (err) => {
      console.error('❌ GitHub API 請求失敗:', err.message);
      reject(err);
    });
    
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('GitHub API request timeout'));
    });
    
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

// 從 GitHub 讀取 CSV
async function loadCsvFromGitHub() {
  if (!USE_GITHUB) {
    console.log('⚠️  GitHub 模式未啟用，跳過讀取');
    return null;
  }
  
  try {
    const endpoint = `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodeURIComponent(GITHUB_CSV_PATH)}?ref=${GITHUB_BRANCH}`;
    console.log(`📥 從 GitHub 讀取 CSV: ${GITHUB_OWNER}/${GITHUB_REPO}/${GITHUB_CSV_PATH}`);
    const response = await githubApiRequest('GET', endpoint);
    
    if (response.content) {
      // GitHub API 返回 base64 編碼的內容
      const content = Buffer.from(response.content, 'base64').toString('utf8');
      regCsvSha = response.sha;
      regCsvContent = content;
      const recordCount = content.split('\n').length - 1; // 減去標題行
      console.log(`✅ 從 GitHub 載入 CSV: ${recordCount} 筆記錄`);
      logToFile(`[SUCCESS] Loaded CSV from GitHub: ${recordCount} records`);
      return content;
    } else {
      throw new Error('GitHub API 回應中沒有 content 欄位');
    }
  } catch (e) {
    if (e.message.includes('404') || e.message.includes('Not Found')) {
      console.log('ℹ️  GitHub 上尚未有 CSV 檔案，將建立新檔案');
      regCsvContent = 'gid,sectionIdx,name\n';
      regCsvSha = null; // 新檔案沒有 SHA
      return null;
    }
    console.error('❌ 從 GitHub 讀取 CSV 失敗:', e.message);
    console.error('   端點:', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${GITHUB_CSV_PATH}`);
    logToFile(`[ERROR] Failed to load CSV from GitHub: ${e.message}`);
    
    // 如果讀取失敗，嘗試從本地檔案載入（如果有）
    try {
      if (fs.existsSync(REG_CSV_FILE)) {
        const localContent = await fs.promises.readFile(REG_CSV_FILE, 'utf8');
        regCsvContent = localContent;
        console.log('⚠️  已從本地檔案載入 CSV（GitHub 讀取失敗）');
        return localContent;
      }
    } catch (localError) {
      console.error('❌ 本地檔案載入也失敗:', localError.message);
    }
    
    return null;
  }
}

// 寫入 CSV 到 GitHub
async function writeCsvToGitHub(content, message = 'Update registrations.csv', allowRetry = true) {
  if (!USE_GITHUB) {
    console.log('⚠️  GitHub 模式未啟用，跳過寫入');
    return false;
  }
  
  try {
    const endpoint = `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${encodeURIComponent(GITHUB_CSV_PATH)}`;
    const encodedContent = Buffer.from(content, 'utf8').toString('base64');
    
    const data = {
      message: message,
      content: encodedContent,
      branch: GITHUB_BRANCH
    };
    
    if (regCsvSha) {
      data.sha = regCsvSha; // 更新現有檔案需要 SHA
      console.log(`📝 更新 GitHub CSV (SHA: ${regCsvSha.substring(0, 8)}...)`);
    } else {
      console.log(`📝 建立新 GitHub CSV 檔案`);
    }
    
    const response = await githubApiRequest('PUT', endpoint, data);
    
    if (response.content && response.content.sha) {
      regCsvSha = response.content.sha;
      regCsvContent = content;
      console.log(`✅ CSV 已寫入 GitHub (${content.split('\n').length - 1} 筆記錄)`);
      logToFile(`[SUCCESS] CSV written to GitHub: ${content.split('\n').length - 1} records`);
      return true;
    } else {
      throw new Error('GitHub API 回應格式錯誤：缺少 content.sha');
    }
  } catch (e) {
    // 若遇到 SHA 衝突（409），先重新載入最新檔案再重試一次
    const isShaConflict = String(e.message).includes('409') || String(e.message).includes('does not match');
    if (isShaConflict && allowRetry) {
      console.warn('⚠️  偵測到 GitHub SHA 衝突，重新載入後重試一次');
      try {
        await loadCsvFromGitHub();
      } catch (reloadErr) {
        console.error('❌ 重新載入 GitHub CSV 失敗:', reloadErr.message);
      }
      return await writeCsvToGitHub(content, message, false);
    }

    console.error('❌ 寫入 CSV 到 GitHub 失敗:', e.message);
    console.error('   端點:', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${GITHUB_CSV_PATH}`);
    console.error('   分支:', GITHUB_BRANCH);
    logToFile(`[ERROR] Failed to write CSV to GitHub: ${e.message}`);
    
    // 如果寫入失敗，降級到本地檔案模式（至少保留資料）
    try {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await fs.promises.writeFile(REG_CSV_FILE, content, 'utf8');
      console.log('⚠️  已降級到本地檔案模式儲存');
      logToFile(`[WARN] Fallback to local file storage`);
    } catch (fallbackError) {
      console.error('❌ 本地檔案備份也失敗:', fallbackError.message);
    }
    
    return false;
  }
}

async function ensureRegCsvReady() {
  if (USE_GITHUB) {
    // GitHub 模式：確保已載入內容
    if (!regCsvContent) {
      await loadCsvFromGitHub();
      if (!regCsvContent) {
        regCsvContent = 'gid,sectionIdx,name,limit,backupLimit,title\n';
      }
    }
  } else {
    // 本地檔案模式
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    const exists = fs.existsSync(REG_CSV_FILE);
    if (!exists) {
      const header = 'gid,sectionIdx,name,limit,backupLimit,title\n';
      await fs.promises.writeFile(REG_CSV_FILE, header, 'utf8');
    }
  }
}

async function maybeBackupRegCsv(now = new Date()) {
  const today = ymd(now);
  if (regCsvLastBackupYMD === today) return;
  regCsvLastBackupYMD = today;

  try {
    // 沒有檔案就不備份
    if (!fs.existsSync(REG_CSV_FILE)) return;
    await fs.promises.mkdir(REG_CSV_BACKUP_DIR, { recursive: true });
    const backupPath = path.join(REG_CSV_BACKUP_DIR, `registrations-${today}.csv`);
    // 同一天只備份一次（若已存在就跳過）
    if (fs.existsSync(backupPath)) return;
    await fs.promises.copyFile(REG_CSV_FILE, backupPath);
  } catch (e) {
    console.error('Failed to backup registrations.csv:', e);
    logToFile(`[WARN] Failed to backup registrations.csv: ${e.message}`);
  }
}

// 保存當前接龍名單快照到 CSV（只記錄當前狀態，不記錄歷史操作）
async function saveCurrentListSnapshot(gid, waitForWrite = false) {
  const rows = [];
  
  // 建立 CSV 內容：只記錄當前名單中的每個人（所有場次）
  Object.values(games).forEach((g) => {
    if (!g || !g.sections) return;
    g.sections.forEach((section, sectionIdx) => {
      section.list.forEach((name) => {
        // 只記錄實名，不記錄匿名占位符
        if (name !== '__ANON__') {
          rows.push([
            g.gid || '',
            String(sectionIdx),
            name || '',
            String(section.limit || ''),
            String(section.backupLimit ?? ''),
            String(g.title || ''),
            String(g.gameId || '')
          ].map(csvEscape).join(','));
        }
      });
    });
  });

  const csvContent = 'gid,sectionIdx,name,limit,backupLimit,title,gameId\n' + (rows.length > 0 ? rows.join('\n') + '\n' : '');
  
  const writePromise = regCsvWriteChain
    .then(async () => {
      try {
        await ensureRegCsvReady();
        
        if (USE_GITHUB) {
          const label = gid ? (games[gid]?.title || gid) : 'all-groups';
          console.log(`📝 保存接龍名單快照到 GitHub: ${label} (${rows.length} 人)`);
          const success = await writeCsvToGitHub(csvContent, `Update current list snapshot: ${label}`);
          
          if (!success) {
            throw new Error('GitHub 寫入失敗');
          }
        } else {
          // 本地檔案模式：覆蓋寫入（不是追加）
          await fs.promises.writeFile(REG_CSV_FILE, csvContent, 'utf8');
          const label = gid ? (games[gid]?.title || gid) : 'all-groups';
          console.log(`✅ 已保存接龍名單快照: ${label} (${rows.length} 人)`);
        }
      } catch (e) {
        console.error('❌ Failed to save list snapshot:', e);
        logToFile(`[ERROR] Failed to save list snapshot: ${e.message}`);
        throw e;
      }
    });

  regCsvWriteChain = writePromise.catch((e) => {
    console.error('⚠️  CSV 寫入鏈中的錯誤（已記錄，繼續處理）:', e.message);
  });

  if (waitForWrite) {
    return writePromise;
  }
  
  return Promise.resolve();
}

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === ',') {
        result.push(current);
        current = '';
      } else if (ch === '"') {
        inQuotes = true;
      } else {
        current += ch;
      }
    }
  }
  result.push(current);
  return result;
}

async function restoreGamesFromCsv() {
  if (Object.keys(games).length > 0) return false;

  let content = regCsvContent;
  if (!content && fs.existsSync(REG_CSV_FILE)) {
    content = await fs.promises.readFile(REG_CSV_FILE, 'utf8');
  }
  if (!content) return false;

  const lines = content.trim().split(/\r?\n/);
  if (lines.length <= 1) return false;

  const header = parseCsvLine(lines[0]).map(h => h.trim().toLowerCase());
  const idxGid = header.indexOf('gid');
  const idxSection = header.indexOf('sectionidx');
  const idxName = header.indexOf('name');
  const idxLimit = header.indexOf('limit');
  const idxBackup = header.indexOf('backuplimit');
  const idxTitle = header.indexOf('title');
  const idxGameId = header.indexOf('gameid');

  if (idxGid < 0 || idxSection < 0 || idxName < 0) {
    return false;
  }

  const byGameId = new Map();

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = parseCsvLine(line);
    const gid = (cols[idxGid] || '').trim();
    const name = (cols[idxName] || '').trim();
    const sectionIdx = parseInt((cols[idxSection] || '0').trim(), 10);
    const rawTitle = idxTitle >= 0 ? (cols[idxTitle] || '').trim() : '羽球接龍';
    const gameId = idxGameId >= 0 && cols[idxGameId] ? cols[idxGameId].trim() : `${gid}_${rawTitle}`;

    if (!gid || !name) continue;
    const safeSectionIdx = Number.isFinite(sectionIdx) && sectionIdx >= 0 ? sectionIdx : 0;

    if (!byGameId.has(gameId)) {
      byGameId.set(gameId, {
        gid: gid,
        gameId: gameId,
        title: rawTitle,
        sectionsMap: new Map(),
        metaMap: new Map()
      });
    }
    const gameData = byGameId.get(gameId);

    if (!gameData.sectionsMap.has(safeSectionIdx)) {
      gameData.sectionsMap.set(safeSectionIdx, []);
    }
    if (!gameData.metaMap.has(safeSectionIdx)) {
      gameData.metaMap.set(safeSectionIdx, {});
    }
    const sectionMeta = gameData.metaMap.get(safeSectionIdx);
    
    if (idxLimit >= 0) {
      const rawLimit = parseInt((cols[idxLimit] || '').trim(), 10);
      if (Number.isFinite(rawLimit) && rawLimit > 0) {
        sectionMeta.limit = Math.max(sectionMeta.limit || 0, rawLimit);
      }
    }
    if (idxBackup >= 0) {
      const rawBackup = parseInt((cols[idxBackup] || '').trim(), 10);
      if (Number.isFinite(rawBackup) && rawBackup >= 0) {
        sectionMeta.backupLimit = Math.max(sectionMeta.backupLimit || 0, rawBackup);
      }
    }

    const list = gameData.sectionsMap.get(safeSectionIdx);
    if (!list.includes(name)) {
      list.push(name);
    }
  }

  if (byGameId.size === 0) return false;

  for (const [gameId, data] of byGameId.entries()) {
    const sectionIndices = Array.from(data.sectionsMap.keys());
    const maxIdx = Math.max(...sectionIndices, 0);
    const sections = [];

    for (let idx = 0; idx <= maxIdx; idx++) {
      const list = data.sectionsMap.get(idx) || [];
      const meta = data.metaMap.get(idx) || {};
      const limit = meta.limit || Math.max(20, list.length);
      sections.push({
        title: idx === 0 ? '報名名單' : `區段${idx + 1}`,
        limit: limit,
        backupLimit: meta.backupLimit ?? 5,
        label: '',
        list: list
      });
    }
    games[gameId] = {
      gid: data.gid,
      gameId: gameId,
      title: data.title,
      note: '',
      active: true,
      startTime: Date.now(),
      lastActiveTime: Date.now(),
      scheduleTime: null,
      scheduleInput: null,
      anonymous: [],
      anonymousCount: 0,
      sections: sections
    };
    await saveGame(gameId, true);
  }

  return true;
}

// 強制以台灣時間運行（台北時區），避免顯示成 UTC
if (!process.env.TZ) process.env.TZ = 'Asia/Taipei';

// 過濾掉舊版 checkSchedules 相關日誌，避免每秒刷屏
const _origConsoleLog = console.log;
console.log = (...args) => {
  const shouldSkip = args.some(a => typeof a === 'string' && a.includes('[checkSchedules]'));
  if (shouldSkip) return;
  _origConsoleLog(...args);
};

// 簡易日誌函數 - 使用異步寫入避免阻塞
let logQueue = [];
let isWritingLog = false;
let lastFileSizeCheck = 0;
const FILE_SIZE_CHECK_INTERVAL = 60 * 1000; // 每60秒檢查一次文件大小

async function logToFile(msg) {
  // 只在重要訊息時記錄到文件，大幅減少I/O操作
  // 只記錄錯誤、觸發事件和警告
  if (!msg.includes('[ERROR]') && !msg.includes('[TRIGGER]') && !msg.includes('[WARN]') && !msg.includes('[SUCCESS]')) {
    return; // 只記錄重要事件
  }
  
  const logEntry = `[${new Date().toISOString()}] ${msg}\n`;
  logQueue.push(logEntry);
  
  if (!isWritingLog) {
    isWritingLog = true;
    setImmediate(async () => {
      while (logQueue.length > 0) {
        const entries = logQueue.splice(0, 10); // 批量寫入，減少I/O
        try {
          await fs.promises.appendFile(LOG_FILE, entries.join(''), 'utf8');
          
          // 減少文件大小檢查頻率（每60秒檢查一次）
          const now = Date.now();
          if (now - lastFileSizeCheck > FILE_SIZE_CHECK_INTERVAL) {
            lastFileSizeCheck = now;
            const stats = await fs.promises.stat(LOG_FILE).catch(() => null);
            if (stats && stats.size > 1024 * 1024) {
              await fs.promises.writeFile(LOG_FILE, '', 'utf8');
            }
          }
  } catch (e) {
    console.error('Failed to write log:', e);
        }
      }
      isWritingLog = false;
    });
  }
}

let Pool;
try {
  Pool = require('pg').Pool;
} catch (e) {
  console.warn('⚠️ 未安裝 pg 套件，將使用記憶體模式 (請執行 npm install pg)');
}

// 從環境變數讀取敏感資訊，避免洩露到 Git
const config = {
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN || 'fake_token',
  channelSecret: process.env.LINE_CHANNEL_SECRET || 'fake_secret'
};

if (!process.env.LINE_CHANNEL_ACCESS_TOKEN || !process.env.LINE_CHANNEL_SECRET) {
  console.warn('⚠️ 警告：未設定 LINE 環境變數，本機將以假 Token 啟動（LINE Bot 訊息功能將失效，但網頁可正常測試）');
}

const client = new Client(config);
const groupMemberCache = new Map(); // `${gid}_${uid}` => { inGroup: boolean, time: number }

async function isUserInTargetGroup(targetGid, uid) {
  if (!targetGid || !uid) return false;
  if (targetGid.startsWith('U')) return targetGid === uid; // 1-on-1 chat
  
  const cacheKey = `${targetGid}_${uid}`;
  const cached = groupMemberCache.get(cacheKey);
  const now = Date.now();
  if (cached && (now - cached.time < 30 * 60 * 1000)) {
    return cached.inGroup;
  }

  try {
    if (targetGid.startsWith('C')) {
      await client.getGroupMemberProfile(targetGid, uid);
      groupMemberCache.set(cacheKey, { inGroup: true, time: now });
      return true;
    } else if (targetGid.startsWith('R')) {
      await client.getRoomMemberProfile(targetGid, uid);
      groupMemberCache.set(cacheKey, { inGroup: true, time: now });
      return true;
    }
  } catch (err) {
    groupMemberCache.set(cacheKey, { inGroup: false, time: now });
    return false;
  }
  return false;
}

const app = express();
app.use(compression({
  filter: (req, res) => {
    if (req.path === '/webhook') return false;
    return compression.filter(req, res);
  }
}));
const server = http.createServer(app);
const { Server } = require('socket.io');
const io = new Server(server, { cors: { origin: '*' } });

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildShareMeta(req) {
  const buyId = (typeof req.query.buy === 'string' && req.query.buy) ? req.query.buy : '';
  const proto = String(req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  const host = req.get('x-forwarded-host') || req.get('host') || 'tonys-line-bot.onrender.com';
  const origin = `${proto}://${host}`;
  const defaultImage = 'https://cdn.store-assets.com/s/1255165/f/10532819.jpg';

  let title = '羽球接龍報名大廳';
  let description = '本週臨打名額有限，趕快搶位，跟著小豬一起快樂揮拍吧！';
  let image = defaultImage;
  let url = `${origin}/`;

  if (buyId) {
    const gb = groupBuyData[buyId] || groupBuyData.default || {};
    title = String(gb.title || '🛒 展榮商號團購').replace(/\s+/g, ' ').trim();
    const notice = String(gb.notice || '').replace(/\s+/g, ' ').trim();
    description = notice || '鹿港展榮商號團購：堅果、麵茶、古早味點心，點我選購。';
    image = (gb.paymentSettings && gb.paymentSettings.linePayQrUrl) || defaultImage;
    const firstImg = Array.isArray(gb.items) && gb.items.find(i => i && i.imageUrl);
    if (firstImg && firstImg.imageUrl) image = firstImg.imageUrl;
    url = `${origin}/?buy=${encodeURIComponent(buyId)}`;
  }

  if (description.length > 80) description = description.slice(0, 77) + '...';

  const t = escapeHtmlAttr(title);
  const d = escapeHtmlAttr(description);
  const i = escapeHtmlAttr(image);
  const u = escapeHtmlAttr(url);
  return {
    title: t,
    tags: [
      `  <meta name="description" content="${d}">`,
      `  <meta property="og:type" content="website">`,
      `  <meta property="og:site_name" content="Tony 羽球團">`,
      `  <meta property="og:title" content="${t}">`,
      `  <meta property="og:description" content="${d}">`,
      `  <meta property="og:url" content="${u}">`,
      `  <meta property="og:image" content="${i}">`,
      `  <meta property="og:locale" content="zh_TW">`,
      `  <meta name="twitter:card" content="summary_large_image">`,
      `  <meta name="twitter:title" content="${t}">`,
      `  <meta name="twitter:description" content="${d}">`,
      `  <meta name="twitter:image" content="${i}">`
    ].join('\n')
  };
}

// 全域存儲：支援多群組、多區段
let games = {};
let systemLogs = [];

let cachedIndexHtml = null;
let cachedIndexMtime = 0;

function isPersonalLobbyGid(gid) {
  if (!gid || gid === 'default' || gid === 'all') return true;
  const s = String(gid);
  if (s.indexOf('U_GUEST') === 0 || s.indexOf('P_') === 0 || s.indexOf('U_LOCAL') === 0) return true;
  return s.charAt(0) === 'U';
}

function getInitialDataForReq(req) {
  let gid = (typeof req.query.gid === 'string' && req.query.gid) ? req.query.gid : '';
  if (isPersonalLobbyGid(gid)) gid = '';
  const gameId = (typeof req.query.gameId === 'string' && req.query.gameId) ? req.query.gameId : '';
  const gTitle = (gid && groupSettings[gid] && groupSettings[gid].lobbyTitle) || '羽球接龍大廳';
  const gDesc = (gid && groupSettings[gid] && groupSettings[gid].lobbyDesc) || '本週臨打名額有限，趕快搶位，跟著小豬一起快樂揮拍吧！';

  let list = Object.values(games || {}).filter(g => {
    if (!g || !g.active || g.isManualEnded) return false;
    if (gameId && g.gameId === gameId) return true;
    if (!gid || gid === 'default') return true;
    if (g.gid === gid) return true;
    if (g.targetGids && Array.isArray(g.targetGids) && g.targetGids.includes(gid)) return true;
    return false;
  });

  return {
    liffId: process.env.LIFF_ID || '',
    gid: gid || 'default',
    gameId: gameId,
    games: list,
    lobbyTitle: gTitle,
    lobbyDesc: gDesc,
    aiAnalysisPublic: !!featureSettings.aiAnalysisPublic
  };
}

function unpackLiffState(query) {
  if (!query) return;
  const rawState = query['liff.state'];
  if (typeof rawState === 'string' && rawState) {
    try {
      let s = decodeURIComponent(rawState);
      const qIndex = s.indexOf('?');
      if (qIndex !== -1) {
        const p = new URLSearchParams(s.substring(qIndex + 1));
        for (const [k, v] of p.entries()) {
          if (!query[k]) query[k] = v;
        }
      } else if (s.indexOf('=') !== -1) {
        const p2 = new URLSearchParams(s.replace(/^\//, ''));
        for (const [k, v] of p2.entries()) {
          if (!query[k]) query[k] = v;
        }
      }
    } catch (e) {}
  }
}

function sendIndexHtml(req, res) {
  unpackLiffState(req.query);

  const send = (html) => {
    const meta = buildShareMeta(req);
    const initialData = getInitialDataForReq(req);
    const initialScript = `<script>window.__INITIAL_DATA__ = ${JSON.stringify(initialData)}; window.__INITIAL_CONFIG__ = { liffId: ${JSON.stringify(process.env.LIFF_ID || '')} };</script>`;
    let out = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${meta.title}</title>`);
    if (out.indexOf('<!-- SHARE_META -->') !== -1) {
      out = out.replace('<!-- SHARE_META -->', meta.tags + '\n' + initialScript);
    } else {
      out = out.replace('</head>', meta.tags + '\n' + initialScript + '\n</head>');
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.send(out);
  };

  const indexPath = path.join(__dirname, 'public', 'index.html');
  fs.stat(indexPath, (statErr, stat) => {
    if (!statErr && cachedIndexHtml && stat.mtimeMs === cachedIndexMtime) {
      send(cachedIndexHtml);
      return;
    }
    fs.readFile(indexPath, 'utf8', (err, html) => {
      if (err) {
        if (cachedIndexHtml) return send(cachedIndexHtml);
        console.error('讀取 index.html 失敗:', err.message);
        return res.status(500).send('頁面載入失敗');
      }
      cachedIndexHtml = html;
      cachedIndexMtime = (stat && stat.mtimeMs) || Date.now();
      send(html);
    });
  });
}

app.get('/', sendIndexHtml);
app.get('/index.html', sendIndexHtml);

app.use(express.static(path.join(__dirname, 'public'), {
  index: false,
  etag: true,
  lastModified: true,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
    } else if (filePath.match(/\.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2)$/)) {
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    } else if (/\.onnx(\.part\d+)?$/.test(filePath)) {
      // 模型檔設為永久快取：更新模型時必須改檔名或網址的版本號
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
  }
}));
app.use((req, res, next) => {
  // Skip JSON parsing for /webhook — LINE SDK middleware needs the raw body
  if (req.path === '/webhook') return next();
  express.json({ limit: '2mb' })(req, res, (err) => {
    if (!err) return next();
    const tooLarge = err.type === 'entity.too.large';
    res.status(err.status || 400).json({
      error: tooLarge ? '名單內容太大，請減少筆數後再儲存' : '請求內容無法解析'
    });
  });
});

const SYSTEM_LOGS_FILE = path.join(__dirname, 'data', 'systemLogs.json');

function parseSystemLogTs(log) {
  if (!log) return 0;
  if (typeof log.ts === 'number' && log.ts > 0) return log.ts;
  const raw = String(log.time || '');
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) return parsed;
  const m = raw.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})\s*(上午|下午)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return 0;
  let hour = parseInt(m[5], 10);
  if (m[4] === '下午' && hour < 12) hour += 12;
  if (m[4] === '上午' && hour === 12) hour = 0;
  return new Date(
    parseInt(m[1], 10),
    parseInt(m[2], 10) - 1,
    parseInt(m[3], 10),
    hour,
    parseInt(m[6], 10),
    parseInt(m[7] || '0', 10)
  ).getTime();
}

function createSystemLogId() {
  return `lg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeSystemLogs() {
  if (!Array.isArray(systemLogs)) {
    systemLogs = [];
    return false;
  }
  let changed = false;
  systemLogs.forEach((log, i) => {
    if (!log || typeof log !== 'object') return;
    if (!log.id) {
      log.id = `lg_legacy_${i}_${String(log.time || '').replace(/\s+/g, '_')}`;
      changed = true;
    }
    if (!log.ts) {
      const ts = parseSystemLogTs(log);
      if (ts) {
        log.ts = ts;
        changed = true;
      }
    }
  });
  return changed;
}

function loadSystemLogs() {
  try {
    if (fs.existsSync(SYSTEM_LOGS_FILE)) {
      const data = fs.readFileSync(SYSTEM_LOGS_FILE, 'utf8');
      systemLogs = JSON.parse(data);
    }
  } catch (e) {
    console.error('載入 systemLogs.json 失敗:', e.message);
  }
  if (normalizeSystemLogs()) saveSystemLogs();
}

function saveSystemLogs() {
  try {
    fs.writeFileSync(SYSTEM_LOGS_FILE, JSON.stringify(systemLogs, null, 2));
  } catch (e) {
    console.error('儲存 systemLogs.json 失敗:', e.message);
  }
}

let lastRecordedSystemLogKey = '';
let lastRecordedSystemLogAt = 0;

function isNoisyClientSystemLog(title, errorMsg) {
  const m = String(errorMsg || '');
  return /以訪客模式顯示大廳|已略過重複登入跳轉|尚未拿到 LINE UID，快速重試|載入團購資料失敗|請先填寫姓名與電話|團購已關閉/.test(m);
}

function recordSystemLog(title, operator, msg, errObj, meta = {}) {
  try {
    let errDetailStr = '';
    if (errObj) {
        if (errObj.originalError && errObj.originalError.response) {
             errDetailStr = JSON.stringify(errObj.originalError.response.data).substring(0, 500);
        } else if (errObj.message) {
             errDetailStr = errObj.message;
        } else {
             errDetailStr = String(errObj).substring(0, 500);
        }
    }
    const timeStr = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' });
    const finalMsg = errDetailStr ? `${msg} | ${errDetailStr}` : msg;

    const op = operator || '系統';
    const clientIp = meta.ip || '';
    const source = meta.source || '';
    const uid = meta.uid || '';
    const dedupeKey = `${title || ''}|${finalMsg}`;
    const now = Date.now();
    if (dedupeKey === lastRecordedSystemLogKey && now - lastRecordedSystemLogAt < 60000) return;
    lastRecordedSystemLogKey = dedupeKey;
    lastRecordedSystemLogAt = now;
    let producer = meta.producer;
    if (!producer) {
      if (uid) {
        producer = `${op} (UID: ${uid}${source ? ', 來源: ' + source : ''})`;
      } else if (source) {
        producer = `${op} (來源: ${source})`;
      } else {
        producer = op;
      }
    }

    systemLogs.unshift({
      id: createSystemLogId(),
      ts: Date.now(),
      time: timeStr,
      gameTitle: title || '系統',
      operator: op,
      producer: producer,
      uid: uid,
      ip: clientIp,
      source: source,
      errorMsg: finalMsg
    });
    if (systemLogs.length > 500) systemLogs.pop();
    saveSystemLogs();
  } catch(e) {
    console.error('recordSystemLog 失敗:', e);
  }
}

loadSystemLogs();

const nameToUidMap = new Map();
// 從環境變數讀取管理員密碼，如果未設定則使用預設值（不建議）
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '鈞鈞是豬豬';

// 用戶名稱快取，減少 API 呼叫以節省額度
const userNameCache = new Map(); // key: "gid_uid", value: { name, timestamp }
const CACHE_EXPIRY = 24 * 60 * 60 * 1000; // 24小時快取過期時間

// UID 到名稱的映射（從名單中提取），用於快速匹配，減少 API 呼叫
const uidToNameMap = new Map(); // key: "gid_uid", value: name

// 追蹤首次使用指令的群組（用於顯示歡迎訊息，而非加入時推播）
const firstUseGroups = new Set(); // 記錄已經顯示過歡迎訊息的群組

// === 權限輔助函式 ===
let superAdminViewOverrides = {}; // uid -> 'user' | 'admin' | 'superadmin'

function parseIntOrDefault(v, fallback) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

function parsePositiveInt(v, fallback) {
  const n = parseIntOrDefault(v, NaN);
  return n > 0 ? n : fallback;
}

// 名單只收 LINE 使用者 ID，避免把測試帳號或任意字串寫進設定
function normalizeAiAnalysisUsers(list) {
  const out = [];
  const seen = new Set();
  if (!Array.isArray(list)) return out;
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const uid = raw.trim();
    if (!/^U[0-9a-f]{32}$/i.test(uid) || seen.has(uid) || isTrueSuperAdmin(uid)) continue;
    seen.add(uid);
    out.push(uid);
    if (out.length >= 2000) break;
  }
  return out;
}

function normalizeAiAnalysisGroups(list) {
  const out = [];
  const seen = new Set();
  if (!Array.isArray(list)) return out;
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const gid = raw.trim();
    if (!/^[CR][0-9a-f]{32}$/i.test(gid) || seen.has(gid)) continue;
    seen.add(gid);
    out.push(gid);
    if (out.length >= 200) break;
  }
  return out;
}

function normalizeFeatureSettings() {
  featureSettings.aiAnalysisPublic = !!featureSettings.aiAnalysisPublic;
  featureSettings.aiAnalysisUsers = normalizeAiAnalysisUsers(featureSettings.aiAnalysisUsers);
  featureSettings.aiAnalysisGroups = normalizeAiAnalysisGroups(featureSettings.aiAnalysisGroups);
}

function aiAnalysisGroupHit(uid) {
  if (!uid || !Array.isArray(featureSettings.aiAnalysisGroups)) return false;
  for (const gid of featureSettings.aiAnalysisGroups) {
    const viewers = lobbyVisits[gid] && lobbyVisits[gid].uniqueViewers;
    if (viewers && viewers[uid] && !isWeakVisitUserId(uid)) return true;
    if (groupAdmins[gid] && groupAdmins[gid].has(uid)) return true;
  }
  return false;
}

function canUseAiAnalysis(uid) {
  if (featureSettings.aiAnalysisPublic) return true;
  if (uid && isSuperAdmin(uid)) return true;
  if (uid && featureSettings.aiAnalysisUsers.includes(uid)) return true;
  return aiAnalysisGroupHit(uid);
}

function isTrueSuperAdmin(uid) {
  if (!uid) return false;
  if (uid.startsWith('U_SUPER_ADMIN_TEST_ID')) return true;
  let isEnvAdmin = false;
  if (process.env.SUPER_ADMIN_USER_ID) {
    const envAdmins = process.env.SUPER_ADMIN_USER_ID.split(',').map(id => id.trim());
    isEnvAdmin = envAdmins.includes(uid);
  }
  return isEnvAdmin || (superAdmins && superAdmins.has(uid));
}

function isSuperAdmin(uid) {
  if (!isTrueSuperAdmin(uid)) return false;
  if (superAdminViewOverrides[uid]) {
    return superAdminViewOverrides[uid].mode === 'superadmin';
  }
  return true;
}

function isGroupAdmin(uid, gid) {
  if (isTrueSuperAdmin(uid)) {
    const override = superAdminViewOverrides[uid];
    if (override) {
      if (override.mode === 'user') return false;
      if (override.mode === 'admin') {
        if (override.targetGid) return gid === override.targetGid;
        return true;
      }
      if (override.mode === 'superadmin') return true;
    }
    return true; // default
  }
  if (uid && uid.startsWith('U_GROUP_ADMIN_TEST_ID')) return true;
  return !!(groupAdmins[gid] && groupAdmins[gid].has(uid));
}

function getAdminGroupIds(uid) {
  if (!uid) return [];
  return Object.keys(groupAdmins).filter(g => groupAdmins[g] && groupAdmins[g].has(uid));
}

function canManageRosterTemplates(uid, gid) {
  if (!uid) return false;
  if (isTrueSuperAdmin(uid)) return true;
  if (gid && isGroupAdmin(uid, gid)) return true;
  if (gid && gid === uid && getAdminGroupIds(uid).length > 0) return true;
  return false;
}

function getRosterTemplateStorageKeys(uid, gid) {
  const keys = [];
  if (uid) keys.push(uid);
  if (gid && gid !== uid) keys.push(gid);
  return keys;
}

function collectRosterTemplateSourceKeys(uid, gid) {
  const keys = [];
  if (!uid) {
    if (gid) keys.push(gid);
    return keys;
  }
  const adminGids = new Set(getAdminGroupIds(uid));
  const includeAll = isTrueSuperAdmin(uid);
  Object.keys(rosterTemplates)
    .filter(k => k !== uid)
    .sort()
    .forEach(k => {
      if (includeAll || k === gid || adminGids.has(k)) {
        keys.push(k);
      }
    });
  if (gid && gid !== uid && !keys.includes(gid)) keys.push(gid);
  keys.push(uid);
  return keys;
}

// 回傳超管指定給這位群組管理員的名單名稱；null 代表尚未設定（沿用依群組顯示的舊規則）
function getTemplateAllowList(uid) {
  if (!uid || isTrueSuperAdmin(uid)) return null;
  const perm = adminPermissions[uid];
  return perm && Array.isArray(perm.templates) ? perm.templates : null;
}

function findRosterTemplateContent(name, preferKeys) {
  const keys = preferKeys.concat(Object.keys(rosterTemplates).sort());
  for (const key of keys) {
    if (key && rosterTemplates[key] && rosterTemplates[key][name] !== undefined) return rosterTemplates[key][name];
  }
  return undefined;
}

function listAllRosterTemplates() {
  const sources = {};
  for (const [key, entries] of Object.entries(rosterTemplates)) {
    for (const name of Object.keys(entries || {})) {
      (sources[name] = sources[name] || []).push(key);
    }
  }
  return Object.keys(sources).sort((a, b) => a.localeCompare(b, 'zh-Hant')).map((name) => ({ name, sources: sources[name] }));
}

function collectRosterTemplates(uid, gid) {
  const allow = getTemplateAllowList(uid);
  if (allow) {
    // 自己建立或修改過的名單存在自己的 uid 底下，優先顯示
    const own = { ...(rosterTemplates[uid] || {}) };
    const prefer = [gid].concat(getAdminGroupIds(uid));
    for (const name of allow) {
      if (own[name] !== undefined) continue;
      const content = findRosterTemplateContent(name, prefer);
      if (content !== undefined) own[name] = content;
    }
    return own;
  }
  const templates = {};
  const seenKeys = new Set();
  for (const key of collectRosterTemplateSourceKeys(uid, gid)) {
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    const map = rosterTemplates[key];
    if (!map) continue;
    for (const [name, content] of Object.entries(map)) {
      if (uid && key === uid) {
        templates[name] = content;
      } else if (templates[name] === undefined) {
        templates[name] = content;
      }
    }
  }
  return templates;
}

// PostgreSQL 連線設定（已停用，改用 CSV 檔案儲存）
// 如果不需要 PostgreSQL，可以移除或註解掉以下程式碼
// 目前強制使用檔案模式，避免連線錯誤訊息
if (!process.env.DATABASE_URL) {
  console.log('ℹ️  使用檔案模式儲存資料（games.json + registrations.csv）');
} else {
  console.log('ℹ️  已停用 PostgreSQL，使用檔案模式儲存資料（games.json + registrations.csv）');
}

let pool = null;
// 停用 PostgreSQL 連線，強制使用檔案模式
/*
if (Pool && process.env.DATABASE_URL) {
  console.log('嘗試連線至資料庫:', process.env.DATABASE_URL.replace(/:([^:@]+)@/, ':****@'));
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 2, // 免費版限制連接數
    idleTimeoutMillis: 30000, // 30秒後關閉空閒連接
    connectionTimeoutMillis: 5000 // 5秒連接超時
  });
  
  // 處理連接錯誤，避免崩潰
  pool.on('error', (err) => {
    console.error('Unexpected database pool error:', err);
  });
}
*/

async function initializeApp() {
  console.log('🔄 啟動中：正在自 GitHub 載入系統設定與備份資料...');
  await loadData();
  
  console.log('🔄 啟動中：正在載入本地/本地緩存場次...');
  if (pool) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS games (
          gid TEXT PRIMARY KEY,
          data JSONB
        );
      `);
      await loadGames();
    } catch(err) {
      console.log('ℹ️  資料庫連線失敗，已切換到檔案模式');
      pool = null;
      await loadGames();
    }
  } else {
    await loadGames();
  }

  if (USE_GITHUB) {
    try {
      await loadCsvFromGitHub();
    } catch (err) {
      console.error('⚠️  載入 GitHub CSV 失敗（將繼續使用本地模式）:', err.message);
    }
  }
}

const loadPromise = initializeApp();

function deeplyParseJson(val) {
  if (typeof val === 'string') {
    try {
      return deeplyParseJson(JSON.parse(val));
    } catch(e) {
      return val;
    }
  }
  if (Array.isArray(val)) {
    return val.map(deeplyParseJson);
  }
  if (val !== null && typeof val === 'object') {
    const res = {};
    for (const [k, v] of Object.entries(val)) {
      res[k] = deeplyParseJson(v);
    }
    return res;
  }
  return val;
}

async function loadGames() {
  try {
    if (pool) {
      const res = await pool.query('SELECT gid, data FROM games');
      res.rows.forEach(row => {
        games[row.gid] = deeplyParseJson(row.data);
      });
      console.log(`已從資料庫載入 ${res.rowCount} 筆接龍資料`);
    } else {
      // 如果已從 GitHub 載入資料，就不從本地檔案覆蓋
      const alreadyLoadedFromGithub = USE_GITHUB && Object.keys(games).length > 0;
      if (!alreadyLoadedFromGithub) {
        try {
          const dataGamesFile = path.join(DATA_DIR, 'games.json');
          const fileToLoad = fs.existsSync(dataGamesFile) ? dataGamesFile : GAMES_FILE;
          if (fs.existsSync(fileToLoad)) {
            const content = fs.readFileSync(fileToLoad, 'utf8') || '{}';
            const obj = JSON.parse(content);
            games = obj || {};
            console.log(`已從 ${fileToLoad} 載入 ${Object.keys(games).length} 筆接龍資料`);
          }
        } catch (e) {
          console.error('從檔案載入接龍資料失敗:', e);
        }
      } else {
        console.log(`已從 GitHub 載入場次資料，跳過本地檔案讀取`);
      }
    }

    const newGames = {};
    const oldKeysToDelete = [];
    for (const [key, val] of Object.entries(games)) {
      if (Array.isArray(val)) {
        val.forEach(g => {
          const id = g.gameId || Date.now().toString() + Math.floor(Math.random()*1000);
          g.gameId = id;
          if(!g.gid) g.gid = key;
          newGames[id] = g;
        });
        oldKeysToDelete.push(key);
      } else if (!val.gameId) {
        val.gid = key;
        val.gameId = Date.now().toString() + Math.floor(Math.random()*1000);
        newGames[val.gameId] = val;
        oldKeysToDelete.push(key);
      } else {
        newGames[key] = val;
      }
    }
    games = newGames;

    // 啟動時重建記憶體中的 UID 映射表
    for (const [id, g] of Object.entries(games)) {
      if (g.uidMap) {
        for (const [name, uid] of Object.entries(g.uidMap)) {
          nameToUidMap.set(`${id}_${name}`, uid);
          nameToUidMap.set(`${g.gid}_${name}`, uid);
          uidToNameMap.set(`${id}_${uid}`, name);
        }
      }
    }

    if (oldKeysToDelete.length > 0) {
      console.log('執行資料庫遷移：刪除舊結構並儲存新結構...');
      if (pool) {
        for (const k of oldKeysToDelete) {
          try {
            await pool.query('DELETE FROM games WHERE gid = $1', [k]);
          } catch(e) {}
        }
      }
      for (const [id, g] of Object.entries(games)) {
        await saveGame(id);
      }
      if (!pool) {
        scheduleFileSave();
      }
    }

  } catch (e) {
    console.error('載入資料失敗:', e);
  }
}

// 檔案寫入防抖，避免頻繁寫入
let saveFileTimeout = null;
let pendingSaves = new Set();
let isShuttingDown = false;

// 立即寫入檔案（用於關鍵時刻或關閉時）
async function flushFileSave() {
  if (pendingSaves.size === 0) return;
  try {
    await fs.promises.writeFile(GAMES_FILE, JSON.stringify(games, null, 2), 'utf8');
    pendingSaves.clear();
    console.log('✅ 接龍資料已寫入檔案');
  } catch (e) {
    console.error('❌ 儲存接龍資料至檔案失敗:', e);
  }

  // 同步儲存到 GitHub
  if (USE_GITHUB) {
    gamesSaveChain = gamesSaveChain.then(async () => {
      const jsonStr = JSON.stringify(games, null, 2);
      
      async function attemptSave(allowRetry) {
        try {
          const encodedContent = Buffer.from(jsonStr, 'utf8').toString('base64');
          const payload = {
            message: 'chore: update games data',
            content: encodedContent,
            branch: GITHUB_BRANCH
          };
          if (gamesSha) payload.sha = gamesSha;
          const res = await githubApiRequest('PUT', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/games.json`, payload);
          if (res.content && res.content.sha) gamesSha = res.content.sha;
          console.log('✅ 場次資料已同步儲存至 GitHub (data/games.json)');
        } catch(e) {
          const isShaConflict = String(e.message).includes('409') || String(e.message).includes('does not match');
          if (isShaConflict && allowRetry) {
            console.warn('⚠️ 偵測到 GitHub games.json SHA 衝突，重新取得最新 SHA 後重試');
            try {
              const getRes = await githubApiRequest('GET', `/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/data/games.json?ref=${GITHUB_BRANCH}`);
              if (getRes.sha) gamesSha = getRes.sha;
            } catch (getErr) {
              console.error('❌ 無法取得最新的 games.json SHA:', getErr.message);
            }
            await attemptSave(false);
          } else {
            console.error('❌ 儲存 games.json 至 GitHub 失敗:', e.message);
          }
        }
      }
      
      await attemptSave(true);
    });
  }
}

function extractDateIso(dateIso, dateStr) {
  const rawIso = String(dateIso || '').trim();
  const isoMatch = rawIso.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    return `${isoMatch[1]}-${String(isoMatch[2]).padStart(2, '0')}-${String(isoMatch[3]).padStart(2, '0')}`;
  }
  const rawDate = String(dateStr || '').trim();
  const fullMatch = rawDate.match(/((?:19|20)\d\d)[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (fullMatch) {
    return `${fullMatch[1]}-${String(fullMatch[2]).padStart(2, '0')}-${String(fullMatch[3]).padStart(2, '0')}`;
  }
  return '';
}

function parseGameDateYmd(g) {
  if (!g) return null;
  const isoMatch = g.dateIso && String(g.dateIso).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    return {
      year: parseInt(isoMatch[1], 10),
      month: parseInt(isoMatch[2], 10),
      day: parseInt(isoMatch[3], 10)
    };
  }
  const dateStr = g.date ? String(g.date).trim() : '';
  if (!dateStr) return null;
  const dStr = dateStr.replace(/[\s\(（].*$/, '').trim();
  const matchFull = dStr.match(/((?:19|20)\d\d)[-\/](\d{1,2})[-\/](\d{1,2})/);
  if (matchFull) {
    return {
      year: parseInt(matchFull[1], 10),
      month: parseInt(matchFull[2], 10),
      day: parseInt(matchFull[3], 10)
    };
  }
  const matchShort = dStr.match(/(\d{1,2})[-\/](\d{1,2})/);
  if (matchShort) {
    const month = parseInt(matchShort[1], 10);
    const day = parseInt(matchShort[2], 10);
    const refDate = g.startTime ? new Date(g.startTime) : new Date();
    let year = refDate.getFullYear();
    const refMonth = refDate.getMonth() + 1;
    if (refMonth >= 10 && month <= 3) year += 1;
    else if (refMonth <= 3 && month >= 10) year -= 1;
    return { year, month, day };
  }
  return null;
}

function parseTaipeiDateTime(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (/^\d{13}$/.test(raw)) {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  let matched = raw.match(/(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})[T\s](\d{1,2}):(\d{2})/);
  if (matched) {
    const iso = `${matched[1]}-${String(matched[2]).padStart(2, '0')}-${String(matched[3]).padStart(2, '0')}T${String(matched[4]).padStart(2, '0')}:${matched[5]}:00+08:00`;
    const dt = new Date(iso);
    return isNaN(dt.getTime()) ? null : dt.getTime();
  }
  matched = raw.match(/(\d{1,2})[\/月](\d{1,2})(?:日|號)?\s+(\d{1,2}):(\d{2})/);
  if (matched) {
    let year = new Date().getFullYear();
    let curMonth = new Date().getMonth() + 1;
    try {
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric' }).formatToParts(new Date());
      for (const p of parts) {
        if (p.type === 'year') year = Number(p.value);
        if (p.type === 'month') curMonth = Number(p.value);
      }
    } catch (e) {}
    const parsedMonth = Number(matched[1]);
    if (curMonth >= 10 && parsedMonth <= 3) year += 1;
    const iso = `${year}-${String(matched[1]).padStart(2, '0')}-${String(matched[2]).padStart(2, '0')}T${String(matched[3]).padStart(2, '0')}:${matched[4]}:00+08:00`;
    const dt = new Date(iso);
    return isNaN(dt.getTime()) ? null : dt.getTime();
  }
  return null;
}

function futureTaipeiTime(value) {
  const parsed = parseTaipeiDateTime(value);
  if (!parsed || parsed <= Date.now()) return null;
  return parsed;
}

async function checkSchedules() {
  const now = Date.now();
  const gameIds = Object.keys(games);
  
  for (const gameId of gameIds) {
    const g = games[gameId];
    if (!g) continue;
    
    // 1. 處理預約發布 (scheduleTime)
    if (g.scheduleTime) {
      const sched = Number(g.scheduleTime);
      if (isNaN(sched)) {
        logToFile(`[WARN] Invalid scheduleTime for ${gameId}: ${g.scheduleTime}`);
        delete g.scheduleTime;
        await saveGame(gameId);
      } else if (sched <= now) {
        logToFile(`[TRIGGER] TRIGGER! Sending scheduled list for ${gameId}`);
        delete g.scheduleTime; // 移除設定避免重複觸發
        await saveGame(gameId);
        try { 
          await sendList(null, gameId, "⏰ 定時推播");
          logToFile(`[SUCCESS] Scheduled push sent for ${gameId}`);
        } catch (e) { 
          console.error('Failed to push scheduled list:', e);
          logToFile(`[ERROR] Failed to push scheduled list: ${e.message}`);
        }
      }
    }
    
    // 2. 處理溫馨提醒 (reminderTime)
    if (g.reminderTime) {
      const rem = Number(g.reminderTime);
      if (isNaN(rem)) {
        logToFile(`[WARN] Invalid reminderTime for ${gameId}: ${g.reminderTime}`);
        delete g.reminderTime;
        await saveGame(gameId);
      } else if (rem <= now) {
        logToFile(`[TRIGGER] TRIGGER! Sending reminder for ${gameId}`);
        delete g.reminderTime; // 移除設定避免重複觸發
        await saveGame(gameId);
        try {
          const pushTargets = g.targetGids || [g.gid];
          for (const targetGid of pushTargets) {
            try {
              // 因應要求，暫時關閉會消耗額度的推播功能
              // await client.pushMessage(targetGid, { type: 'text', text: `⏰ 溫馨提醒：【 ${g.title} 】 即將開始！\n請有報名的群友注意時間喔！` });
            } catch (e) {
              console.error(`Failed to push reminder to ${targetGid}:`, e);
            }
          }
          logToFile(`[SUCCESS] Reminder processed for ${gameId} (Push disabled)`);
        } catch (e) {
          console.error('Failed to send reminder:', e);
          logToFile(`[ERROR] Failed to send reminder: ${e.message}`);
        }
      }
    }
  }
}

async function saveGame(gid, immediate = false) {
  if (!games[gid]) return;
  if (pool) {
    try {
      const q = pool.query(
        'INSERT INTO games (gid, data) VALUES ($1, $2) ON CONFLICT (gid) DO UPDATE SET data = $2',
        [gid, games[gid]]
      );
      if (immediate) {
        await Promise.race([
          q,
          new Promise((_, reject) => setTimeout(() => reject(new Error('資料庫儲存逾時')), 5000))
        ]);
      } else {
        q.catch(e => console.error('資料庫儲存失敗:', e));
      }
    } catch (e) {
      console.error('資料庫儲存失敗:', e);
      // 降級到檔案備份
      pendingSaves.add(gid);
      if (immediate) {
        await flushFileSave();
      } else {
        scheduleFileSave();
      }
    }
  } else {
    pendingSaves.add(gid);
    if (immediate || isShuttingDown) {
      await flushFileSave();
    } else {
      scheduleFileSave();
    }
  }
}

function touchGame(gid) {
  if (!games[gid]) return;
  games[gid].lastActiveTime = Date.now();
}

function scheduleFileSave() {
  if (saveFileTimeout) return; // 已有排程，等待執行
  saveFileTimeout = setTimeout(async () => {
    saveFileTimeout = null;
    await flushFileSave();
  }, 500); // 防抖：500ms內的多個保存請求合併為一次
}

async function deleteGame(gid) {
  delete games[gid];
  if (pool) {
    try {
      await pool.query('DELETE FROM games WHERE gid = $1', [gid]);
    } catch (e) {
      console.error('資料庫刪除失敗:', e);
    }
  }
  // 檔案會在下次saveGame時自動更新
  pendingSaves.add('__all__'); // 標記需要保存
  scheduleFileSave();
}

// 自動清除超過 7 天的接龍資料 (已取消，依使用者要求永久保留)
async function checkExpiredGames() {
  // 不再刪除場次，僅確保有 startTime
  const now = Date.now();
  const gids = Object.keys(games);
  for (const gid of gids) {
    if (!games[gid]) continue;
    if (!games[gid].startTime) {
      games[gid].startTime = now;
      games[gid].lastActiveTime = now;
      await saveGame(gid, true);
    }
  }
}
checkExpiredGames().catch(console.error); // 啟動時確保資料完整性

// function startDailyExpiryCheck() { ... } // 不再需要定期檢查過期

// 排程檢查的執行鎖，避免重入
let checkingSchedules = false;

// 預約發布檢查：每 5 秒看一次，讓開放報名貼近設定的時間
function startMinuteCheck() {
  const executeCheck = async () => {
  if (checkingSchedules) return;
  checkingSchedules = true;
  try {
    await checkSchedules();
  } catch (e) {
    console.error('checkSchedules error:', e);
  } finally {
    checkingSchedules = false;
  }
  };
  
  setTimeout(() => {
    executeCheck();
    setInterval(executeCheck, 5000);
  }, 1000);
}

// 待載入完成後立即檢查一次，以恢復並觸發在停機期間已到期或保留的排程
loadPromise.then(async () => {
  const restored = await restoreGamesFromCsv().catch((e) => {
    console.error('Failed to restore games from CSV:', e);
    return false;
  });
  if (restored) {
    console.log('✅ 已從 CSV 還原接龍名單');
  }
  console.log('[Startup] Data loaded, performing initial schedule check');
  return checkSchedules().catch(console.error);
}).then(() => {
  // 資料載入完成後，啟動每分鐘定時檢查
  startMinuteCheck();
}).catch(console.error);

// 健康檢查端點 - 用於保持服務器喚醒
app.get('/health', (req, res) => {
  res.status(200).json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    gamesCount: Object.keys(games).length
  });
});

// LIFF 系統設定
app.get('/api/config', (req, res) => {
  res.json({ liffId: process.env.LIFF_ID || '' });
});

// 取得特定群組所有進行中的接龍
async function fetchGroupName(gid) {
  if (!gid || !gid.startsWith('C')) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(`https://api.line.me/v2/bot/group/${gid}/summary`, {
      headers: { Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}` },
      signal: ctrl.signal
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      return data.groupName;
    } else if (res.status === 404 || res.status === 400) {
      return "未知群組 (Bot已退出)";
    }
  } catch (e) {
    console.error('Failed to fetch group name:', e.message);
  }
  return null;
}

const groupNameInFlight = new Set();
function fillGroupNameInBackground(gid) {
  if (!gid || !gid.startsWith('C')) return;
  if (groupSettings[gid] && groupSettings[gid].groupName) return;
  if (groupNameInFlight.has(gid)) return;
  groupNameInFlight.add(gid);
  fetchGroupName(gid).then(async (name) => {
    if (!name) return;
    if (!groupSettings[gid]) groupSettings[gid] = {};
    groupSettings[gid].groupName = name;
    await saveGroupSettings();
  }).catch((e) => {
    console.error('背景補群組名稱失敗:', e.message);
  }).finally(() => {
    groupNameInFlight.delete(gid);
  });
}

async function ensureGroupSettings(gid) {
  if (!gid) return;
  if (!groupSettings[gid]) groupSettings[gid] = {};
  if (!groupSettings[gid].groupName && gid.startsWith('C')) {
    fillGroupNameInBackground(gid);
  }
}

app.get('/api/group/code/:code', async (req, res) => {
  const code = req.params.code;
  let foundGid = null;
  for (const [k, v] of Object.entries(groupCodes)) {
    if (k === code) {
      foundGid = v;
      break;
    }
  }
  
  if (foundGid) {
    await ensureGroupSettings(foundGid);
    const gName = groupSettings[foundGid]?.groupName || foundGid;
    return res.json({ success: true, gid: foundGid, groupName: gName });
  } else {
    return res.status(404).json({ error: '找不到該群組代號' });
  }
});

// --- Server-Sent Events (SSE) 推播機制 ---
const sseClients = new Map(); // gid -> Set of Response objects

app.get('/api/events/:gid', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  // 發送 X-Accel-Buffering 來關閉 Nginx 的緩衝
  res.setHeader('X-Accel-Buffering', 'no');
  
  // 避免連線過期，發送初始空註解，並加入 2KB 的 padding 強制推送緩衝區
  res.write(':' + Array(2048).join(' ') + '\n\n');
  if (res.flush) res.flush();

  const gid = req.params.gid;
  if (!sseClients.has(gid)) {
    sseClients.set(gid, new Set());
  }
  const clientsSet = sseClients.get(gid);
  clientsSet.add(res);

  // 每隔一段時間發送 ping 以保持連線
  const pingInterval = setInterval(() => {
    try { 
      res.write(':\n\n'); 
      if (res.flush) res.flush();
    } catch(e) {}
  }, 30000);

  req.on('close', () => {
    clearInterval(pingInterval);
    clientsSet.delete(res);
    if (clientsSet.size === 0) {
      sseClients.delete(gid);
    }
  });
});

function notifySSEClients(gameOrGid) {
  if (!gameOrGid) return;
  const gidsToNotify = new Set();
  if (typeof gameOrGid === 'string') {
    gidsToNotify.add(gameOrGid);
  } else {
    if (gameOrGid.gid) gidsToNotify.add(gameOrGid.gid);
    if (gameOrGid.targetGids && Array.isArray(gameOrGid.targetGids)) {
      gameOrGid.targetGids.forEach(g => gidsToNotify.add(g));
    }
  }
  
  // 讓所有的變更都觸發全域大廳更新
  gidsToNotify.add('default');
  
  for (const gid of gidsToNotify) {
    if (sseClients.has(gid)) {
      sseClients.get(gid).forEach(res => {
        try {
          res.write('data: refresh\n\n');
          if (res.flush) res.flush();
        } catch(e) {}
      });
    }
  }
}

// --- 團購專區 (Group Buy) API 端點 ---
app.get('/api/groupbuy/:gid', (req, res) => {
  const gid = req.params.gid;
  const info = getGroupBuyInfo(gid);
  res.json({ success: true, gid, data: info });
});

app.post('/api/groupbuy/:gid/toggle', async (req, res) => {
  const gid = req.params.gid;
  const { uid, active, hiddenFromLobby } = req.body || {};
  const info = getGroupBuyInfo(gid);
  
  if (typeof active === 'boolean') {
    info.active = active;
  } else if (hiddenFromLobby === undefined) {
    info.active = !info.active;
  }
  
  if (hiddenFromLobby !== undefined) {
    info.hiddenFromLobby = hiddenFromLobby;
  }
  
  await saveGroupBuyStorage();
  if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: info });
  notifySSEClients(gid);
  res.json({ success: true, active: info.active });
});

app.post('/api/groupbuy/:gid/settings', async (req, res) => {
  const gid = req.params.gid;
  const { uid, title, notice, hiddenFromLobby, paymentSettings, items } = req.body || {};
  const isAdmin = isSuperAdmin(uid) || isGroupAdmin(uid, gid);
  if (!isAdmin) {
    return res.status(403).json({ error: '沒有管理員權限' });
  }
  const info = getGroupBuyInfo(gid);
  if (typeof title === 'string') info.title = title.trim();
  if (typeof notice === 'string') info.notice = notice.trim();
  if (hiddenFromLobby !== undefined) info.hiddenFromLobby = hiddenFromLobby;
  if (paymentSettings && typeof paymentSettings === 'object') {
    info.paymentSettings = { ...info.paymentSettings, ...paymentSettings };
  }
  if (Array.isArray(items)) {
    info.items = items;
  }
  await saveGroupBuyStorage();
  io.emit('group_buy_state_updated', { gid, data: info });
  notifySSEClients(gid);
  res.json({ success: true, data: info });
});

app.get('/api/groupbuy_profile', (req, res) => {
  const uid = req.query.uid;
  const name = (req.query.name || '').trim().toLowerCase();
  const phone = normalizeTwPhone(req.query.phone);
  if (!uid && !name && !phone) return res.status(400).json({ success: false, error: '缺少 uid' });
  const profiles = getGroupBuyProfiles();
  let profile = uid ? (profiles[uid] || null) : null;
  const pickFromOrders = (predicate) => {
    for (const [id, gb] of Object.entries(groupBuyData)) {
      if (id === GROUPBUY_PROFILES_KEY || !gb || !gb.orders) continue;
      const order = Object.values(gb.orders).find(predicate);
      if (order && order.userPhone) {
        return { userName: order.userName || '', userPhone: order.userPhone, updatedAt: order.updatedAt || 0 };
      }
    }
    return null;
  };
  if ((!profile || !profile.userPhone) && uid) {
    profile = pickFromOrders(o => o && o.userId === uid) || profile;
  }
  if ((!profile || !profile.userPhone) && phone) {
    profile = pickFromOrders(o => o && normalizeTwPhone(o.userPhone) === phone) || profile;
  }
  if ((!profile || !profile.userPhone) && name) {
    profile = pickFromOrders(o => o && o.userName && o.userName.trim().toLowerCase() === name && o.userPhone) || profile;
  }
  res.json({ success: true, profile });
});

app.post('/api/groupbuy_profile', async (req, res) => {
  const { uid, userName, userPhone } = req.body || {};
  if (!uid) return res.status(400).json({ success: false, error: '缺少 uid' });
  const profile = upsertGroupBuyBuyerProfile(uid, userName, userPhone);
  await saveGroupBuyStorage();
  res.json({ success: true, profile });
});

app.post('/api/groupbuy/:gid/order', async (req, res) => {
  const gid = req.params.gid;
  const { uid, userName, userPhone, userPictureUrl, items, paymentMethod, paymentNote, note, anonymous, replace } = req.body || {};
  try {
    const info = getGroupBuyInfo(gid);
    if (!info || !info.active) {
      return res.status(403).json({ success: false, error: '團購已關閉' });
    }
    if (!uid || !userName) {
      return res.status(400).json({ success: false, error: '請提供必填資訊' });
    }
    if (!info.orders) info.orders = {};
    let totalAmount = 0;
    const unknownIds = [];
    if (items && typeof items === 'object') {
      for (const [itemId, qty] of Object.entries(items)) {
        const p = Array.isArray(info.items) ? info.items.find(i => i.id === itemId) : null;
        if (p && qty > 0) {
          totalAmount += (p.price || 0) * qty;
        } else if (qty > 0) {
          unknownIds.push(itemId);
        }
      }
    }
    if (unknownIds.length > 0) {
      recordSystemLog('團購下單', userName, `購物車品項不在目錄 gid=${gid} ids=${unknownIds.join(',')}`);
    }
    const orderKey = uid;
    const dupKeys = findAllGroupBuyOrderKeys(info.orders, uid, userName, userPhone);
    const oldKey = dupKeys[0] || findGroupBuyOrderKey(info.orders, uid, userName, userPhone);
    let existingOrder = {};
    let existingItems = {};
    for (const key of dupKeys) {
      const o = info.orders[key];
      if (!o) continue;
      if ((o.updatedAt || 0) >= (existingOrder.updatedAt || 0)) existingOrder = o;
      for (const [id, qty] of Object.entries(o.items || {})) {
        existingItems[id] = Math.max(existingItems[id] || 0, Number(qty) || 0);
      }
    }
    const mergedItems = mergeIncomingOrderItems(existingItems, items, !!replace);
    let mergedAmount = 0;
    for (const [itemId, qty] of Object.entries(mergedItems)) {
      const p = Array.isArray(info.items) ? info.items.find(i => i.id === itemId) : null;
      if (p && qty > 0) mergedAmount += (p.price || 0) * qty;
    }
    totalAmount = mergedAmount;
    info.orders[orderKey] = {
      userId: uid,
      userName: userName.trim(),
      userPhone: (userPhone || '').trim(),
      userPictureUrl: userPictureUrl || existingOrder.userPictureUrl || '',
      items: mergedItems,
      totalAmount,
      paymentMethod: paymentMethod || 'p2p_linepay',
      paymentStatus: existingOrder.paymentStatus || 'unverified',
      orderStatus: existingOrder.orderStatus || 'unconfirmed',
      paymentNote: paymentNote || '',
      note: note || '',
      anonymous: !!anonymous,
      updatedAt: Date.now(),
      lastConfirmedItems: existingOrder.lastConfirmedItems
    };
    for (const key of dupKeys) {
      if (key !== orderKey) delete info.orders[key];
    }
    upsertGroupBuyBuyerProfile(uid, userName, userPhone);
    await saveGroupBuyStorage();
    io.emit('group_buy_state_updated', { gid, data: info });
    notifySSEClients(gid);
    res.json({ success: true, order: info.orders[orderKey] });
  } catch (err) {
    recordSystemLog('團購下單', userName || uid, `伺服器寫入失敗 gid=${gid}`, err);
    res.status(500).json({ error: '訂單儲存失敗，請再試一次' });
  }
});

app.post('/api/groupbuy/:gid/mark_paid', async (req, res) => {
  const gid = req.params.gid;
  const { uid, targetUid, status } = req.body || {};
  const info = getGroupBuyInfo(gid);
  if (info.orders[targetUid]) {
    info.orders[targetUid].paymentStatus = status === 'paid' ? 'paid' : 'unverified';
    if (status === 'paid') {
      info.orders[targetUid].lastConfirmedItems = JSON.parse(JSON.stringify(info.orders[targetUid].items || {}));
    }
    await saveGroupBuyStorage();
    io.emit('group_buy_state_updated', { gid, data: info });
    notifySSEClients(gid);
  }
  res.json({ success: true });
});

app.post('/api/groupbuy/:gid/clear_orders', async (req, res) => {
  const gid = req.params.gid;
  const { uid } = req.body || {};
  const info = getGroupBuyInfo(gid);
  info.orders = {};
  if (groupBuyOrdersStore[gid]) delete groupBuyOrdersStore[gid];
  await saveGroupBuyStorage();
  io.emit('group_buy_state_updated', { gid, data: info });
  notifySSEClients(gid);
  res.json({ success: true });
});

app.get('/api/game/:gid', async (req, res) => {
  let gid = req.params.gid;
  if (isPersonalLobbyGid(gid)) gid = 'default';
  ensureGroupSettings(gid);
  const lobbyTitle = groupSettings[gid]?.lobbyTitle || '羽球接龍大廳';
  const lobbyDesc = groupSettings[gid]?.lobbyDesc || '本週臨打名額有限，趕快搶位，跟著小豬一起快樂揮拍吧！';
  const uid = req.query.uid;
  const superAdmin = isSuperAdmin(uid);
  const isAdmin = superAdmin || isGroupAdmin(uid, gid);
  let managedGroups = [];
  if (isAdmin) {
    let adminGids = [];
    if (superAdmin) {
       adminGids = Object.keys(groupAdmins).filter(g => groupAdmins[g].has(uid));
    } else {
       adminGids = Object.keys(groupAdmins).filter(g => groupAdmins[g].has(uid));
       const override = superAdminViewOverrides[uid];
       if (override && override.mode === 'admin' && override.targetGid) {
           if (!adminGids.includes(override.targetGid)) {
               adminGids.push(override.targetGid);
           }
       }
    }
    for (const g of adminGids) {
      ensureGroupSettings(g);
      const codes = Object.keys(groupCodes).filter(k => groupCodes[k] === g);
      if (codes.length > 0) {
        for (const c of codes) {
          const gName = groupSettings[g]?.groupName || g;
          managedGroups.push({ gid: g, code: c, groupName: gName });
        }
      } else {
        const gName = groupSettings[g]?.groupName || '未命名群組';
        managedGroups.push({ gid: g, code: g === gid ? '目前群組' : '無代碼', groupName: gName });
      }
    }
  }

  let groupGames = Object.values(games).filter(g => {
    if (!g.active) return false;
    if (g.isManualEnded && !isAdmin) return false;
    
    // 超級管理員可以看到系統內「所有」活躍場次
    if (superAdmin) return true;

    // 大廳模式（無特定群組或預設大廳）顯示所有公開活躍場次
    if (!gid || gid === 'default') return true;

    if (g.gid === gid) return true;
    if (g.targetGids && g.targetGids.includes(gid)) return true;
    
    // 如果管理員是從個人聊天室/直接網址進入 (gid === uid)，顯示所有他管理的群組的場次
    if (gid === uid) {
      // 檢查此場次是否屬於他管理的任何一個群組
      const isManaged = managedGroups.some(mg => 
        mg.gid === g.gid || (g.targetGids && g.targetGids.includes(mg.gid))
      );
      if (isManaged) return true;
    }
    
    return false;
  });
  console.log(`[API] Fetching games for gid: ${gid}, Found: ${groupGames.length}, Total games: ${Object.keys(games).length}`);


  if (groupGames.length === 0) {
      return res.json({ games: [], isAdmin: !!isAdmin, isSuperAdmin: !!superAdmin, managedGroups, lobbyTitle, lobbyDesc, aiAnalysisPublic: !!featureSettings.aiAnalysisPublic }); // 不報錯，回傳空陣列
  }
  
  // 深拷貝以避免污染記憶體中的 games 物件
  groupGames = JSON.parse(JSON.stringify(groupGames));
  
  // 若有提供 uid，附上該用戶報名的名單
  if (uid) {
    groupGames.forEach(g => {
      const allList = [];
      if (g.sections) {
        g.sections.forEach(s => {
          if (s.list) allList.push(...s.list);
        });
      }
      g.myRegisteredNames = allList.filter(name => {
        return nameToUidMap.get(`${g.gameId}_${name}`) === uid;
      });
    });
  }
  
  // 智慧排序：嘗試解析日期 (含跨年與 YYYY-MM-DD)，越早的排上面。若無日期則依建立時間排序
  const parseDateSortKey = (g) => {
    const ymdParts = parseGameDateYmd(g);
    if (!ymdParts) return Number.MAX_SAFE_INTEGER;
    return ymdParts.year * 10000 + ymdParts.month * 100 + ymdParts.day;
  };

  groupGames.sort((a, b) => {
    const dateA = parseDateSortKey(a);
    const dateB = parseDateSortKey(b);
    if (dateA !== dateB) {
      return dateA - dateB; // 日期早的排前面
    }
    // 如果日期相同，或者都沒寫日期，則依建立時間排序 (舊的在前面或新的在前面，預設為新的在前面)
    return b.startTime - a.startTime;
  });
  
  // 回傳結果
  res.json({ games: groupGames, isAdmin: !!isAdmin, isSuperAdmin: !!superAdmin, managedGroups, lobbyTitle, lobbyDesc, aiAnalysisPublic: !!featureSettings.aiAnalysisPublic });
});

// 取得特定群組的預設名單範本
// 大廳點擊紀錄與分析
app.post('/api/lobby_visit', express.json(), (req, res) => {
  let { gid, userId, displayName, pictureUrl, kind } = req.body;
  if (kind === 'groupbuy') gid = GROUPBUY_VISIT_GID;
  // 擋掉空值，以及擋掉 U 開頭的個人對話框 (避免污染群組分析資料)
  if (!gid || !userId) return res.json({ success: false });
  if (gid.startsWith('U') && !isGroupBuyVisitGid(gid)) return res.json({ success: false });
  if (isWeakVisitUserId(userId)) return res.json({ success: false });

  if (!lobbyVisits[gid]) {
    lobbyVisits[gid] = { viewCount: 0, uniqueViewers: {}, logs: [] };
  }
  
  const groupStats = lobbyVisits[gid];
  if (!groupStats.uniqueViewers) groupStats.uniqueViewers = {};
  if (!groupStats.logs) groupStats.logs = [];

  if (!groupStats.uniqueViewers[userId]) {
    groupStats.uniqueViewers[userId] = { displayName, firstVisit: Date.now(), count: 0, lastVisit: 0 };
  }

  // 每分鐘只記錄一次
  const now = Date.now();
  if (now - groupStats.uniqueViewers[userId].lastVisit < 60000) {
    return res.json({ success: true, message: 'Throttled' });
  }

  groupStats.viewCount = (groupStats.viewCount || 0) + 1;
  
  groupStats.uniqueViewers[userId].displayName = displayName; // update latest name
  if (pictureUrl) groupStats.uniqueViewers[userId].pictureUrl = pictureUrl;
  groupStats.uniqueViewers[userId].lastVisit = now;
  groupStats.uniqueViewers[userId].count++;

  // 記錄最近的造訪
  groupStats.logs.unshift({ time: now, userId, displayName, pictureUrl });
  
  // 保留最近 2000 筆即可，避免無限制長大
  if (groupStats.logs.length > 2000) {
    groupStats.logs = groupStats.logs.slice(0, 2000);
  }
  
  res.json({ success: true });
});

app.get('/api/lobby_stats/:gid', (req, res) => {
  const gid = req.params.gid;
  const uid = req.query.uid;
  
  // 驗證是否為超級管理員
  const isAdmin = uid && isSuperAdmin(uid);
  if (!isAdmin) {
    return res.status(403).json({ error: '只有超級管理員能查看大廳分析數據' });
  }
  
  const stats = lobbyVisits[gid] || { viewCount: 0, uniqueViewers: {}, logs: [] };
  const sortedLogs = [...(stats.logs || [])].sort((a, b) => b.time - a.time);
  res.json({ success: true, stats: {
    viewCount: stats.viewCount || 0,
    uniqueViewersCount: Object.keys(stats.uniqueViewers || {}).length,
    recentVisits: sortedLogs.slice(0, 50)
  }});
});

app.get('/api/admin/backfill_avatars', async (req, res) => {
  const uid = req.query.uid;
  if (!isSuperAdmin(uid)) return res.status(403).json({ error: 'Unauthorized' });

  let updatedCount = 0;
  for (const gid in lobbyVisits) {
    const stats = lobbyVisits[gid];
    if (stats && stats.uniqueViewers) {
      for (const [userId, info] of Object.entries(stats.uniqueViewers)) {
        if (!info.pictureUrl) {
          try {
            const profile = await client.getProfile(userId);
            if (profile && profile.pictureUrl) {
              info.pictureUrl = profile.pictureUrl;
              updatedCount++;
            }
          } catch (err) {
            console.error('Failed to get profile for', userId, err.message);
          }
        }
      }
    }
  }
  if (updatedCount > 0) {
    scheduleFileSave();
    saveLobbyVisits().catch(console.error);
  }
  res.json({ success: true, updatedCount });
});

app.get('/api/admin/all_stats', async (req, res) => {
  try {
  const uid = req.query.uid;
  if (!uid) return res.status(403).json({ error: '需要 uid' });

  const isSuperAdminUser = isTrueSuperAdmin(uid);
  let adminGids = [];

  if (isSuperAdminUser) {
    // 濾掉開頭為 U 的個人對話框造訪紀錄，只保留真正的群組 (C) 或房間 (R)，以及團購訪客虛擬群組
    adminGids = Object.keys(lobbyVisits).filter(id => !id.startsWith('U') || isGroupBuyVisitGid(id));
  } else {
    // 即使是 groupAdmins 也無法使用此 API，直接阻擋
    return res.status(403).json({ error: '只有超級管理員能查看全域數據分析' });
  }

  let allStats = [];
  let totalViews = 0;
  let totalTodayViews = 0;
  let globalUniqueViewers = new Set();
  let todayUniqueViewers = new Set();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayStartTime = todayStart.getTime();

  let globalViewersMap = {};

  for (const g of adminGids) {
    const isGroupBuy = isGroupBuyVisitGid(g);
    if (!isGroupBuy) await ensureGroupSettings(g);
    const gName = isGroupBuy ? '🛒 團購訪客' : (groupSettings[g]?.groupName || groupSettings[g]?.lobbyTitle || g);
    const stats = lobbyVisits[g] || { viewCount: 0, uniqueViewers: {}, logs: [] };
    
    const uniqueViewerEntries = Object.entries(stats.uniqueViewers || {}).filter(([viewerUid]) => !isWeakVisitUserId(viewerUid));
    const uniqueCount = uniqueViewerEntries.length;
    
    if (!isGroupBuy) {
      totalViews += (stats.viewCount || 0);
      for (const [viewerUid, uData] of uniqueViewerEntries) {
        globalUniqueViewers.add(viewerUid);
        if (uData.lastVisit && uData.lastVisit >= todayStartTime) {
          todayUniqueViewers.add(viewerUid);
        }

        if (!globalViewersMap[viewerUid]) {
          globalViewersMap[viewerUid] = { uid: viewerUid, displayName: uData.displayName || '未知', count: 0, lastVisit: 0, pictureUrl: uData.pictureUrl || '' };
        }
        globalViewersMap[viewerUid].count += (uData.count || 1);
        if (uData.lastVisit > globalViewersMap[viewerUid].lastVisit) {
          globalViewersMap[viewerUid].lastVisit = uData.lastVisit;
        }
        if (uData.pictureUrl) {
          globalViewersMap[viewerUid].pictureUrl = uData.pictureUrl;
        }
        if (uData.displayName && uData.displayName !== '未知' && uData.displayName !== 'undefined') {
          globalViewersMap[viewerUid].displayName = uData.displayName;
        }
      }
    }
    
    // Sort logs by time descending (newest first)
    const logs = (stats.logs || []).filter(log => !isWeakVisitUserId(log && log.userId));
    const sortedLogs = [...logs].sort((a, b) => b.time - a.time);

    // Compute Daily Stats (Last 7 days or so, based on logs)
    const dailyMap = {};
    for (const log of logs) {
      if (!isGroupBuy && log.time >= todayStartTime) {
        totalTodayViews++;
      }
      // Create local date string (YYYY/MM/DD)
      const d = new Date(log.time);
      const dateStr = `${d.getFullYear()}/${String(d.getMonth()+1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
      if (!dailyMap[dateStr]) {
        dailyMap[dateStr] = { date: dateStr, uniqueUsers: new Set(), viewCount: 0 };
      }
      dailyMap[dateStr].viewCount++;
      dailyMap[dateStr].uniqueUsers.add(log.userId);
    }
    
    const dailyStats = Object.values(dailyMap).map(d => ({
      date: d.date,
      viewCount: d.viewCount,
      uniqueCount: d.uniqueUsers.size
    })).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14);

    allStats.push({
      gid: g,
      groupName: gName,
      isGroupBuy: !!isGroupBuy,
      viewCount: stats.viewCount || 0,
      uniqueCount: uniqueCount,
      dailyStats: dailyStats,
      recentVisits: sortedLogs.slice(0, 20).map(log => {
        const viewer = (stats.uniqueViewers || {})[log.userId] || {};
        return {
          time: log.time,
          userId: log.userId,
          displayName: log.displayName || viewer.displayName || '未知',
          pictureUrl: log.pictureUrl || viewer.pictureUrl || ''
        };
      })
    });
  }

  allStats.sort((a, b) => {
    if (a.isGroupBuy && !b.isGroupBuy) return -1;
    if (!a.isGroupBuy && b.isGroupBuy) return 1;
    return (b.viewCount || 0) - (a.viewCount || 0);
  });

  const allUsersStats = Object.values(globalViewersMap).sort((a, b) => b.count - a.count);

  res.json({ 
    success: true, 
    allStats, 
    totalViews, 
    totalUniqueCount: globalUniqueViewers.size,
    todayViews: totalTodayViews,
    todayUniqueCount: todayUniqueViewers.size,
    allUsersStats
  });
  } catch (e) {
    console.error('all_stats failed:', e);
    res.status(500).json({ error: '分析資料處理失敗，請稍後再試' });
  }
});

app.post('/api/admin/lobby_stats/:gid/delete', express.json(), async (req, res) => {
  const uid = req.body.uid;
  if (!uid || !isSuperAdmin(uid)) {
    return res.status(403).json({ error: '權限不足' });
  }
  const gid = req.params.gid;
  if (lobbyVisits[gid]) {
    delete lobbyVisits[gid];
    saveLobbyVisits();
  }
  res.json({ success: true });
});


app.get('/api/users/:gid', (req, res) => {
    const gid = req.params.gid;
    try {
        let aggregatedUsers = {};
        
        if (gid === 'all') {
            const reqUid = req.query.uid;
            if (!isSuperAdmin(reqUid) && !isTrueSuperAdmin(reqUid)) {
                return res.status(403).json({ success: false, error: 'Unauthorized' });
            }
            for (const groupGid in lobbyVisits) {
                const stats = lobbyVisits[groupGid];
                if (stats && stats.uniqueViewers) {
                    for (const [userId, info] of Object.entries(stats.uniqueViewers)) {
                        if (!aggregatedUsers[userId]) {
                            aggregatedUsers[userId] = { ...info };
                        } else {
                            const prev = aggregatedUsers[userId];
                            if ((info.lastVisit || 0) > (prev.lastVisit || 0)) {
                                aggregatedUsers[userId] = {
                                    ...info,
                                    pictureUrl: info.pictureUrl || prev.pictureUrl || ''
                                };
                            } else if (!prev.pictureUrl && info.pictureUrl) {
                                prev.pictureUrl = info.pictureUrl;
                            }
                        }
                    }
                }
            }
        } else {
            const groupStats = lobbyVisits[gid];
            if (groupStats && groupStats.uniqueViewers) {
                aggregatedUsers = groupStats.uniqueViewers;
            }
        }
        
        const sortedUsers = Object.entries(aggregatedUsers)
            .filter(([userId, info]) => info && info.displayName && !isWeakVisitUserId(userId))
            .sort((a, b) => (b[1].lastVisit || 0) - (a[1].lastVisit || 0))
            .map(([userId, info]) => ({ 
                displayName: info.displayName, 
                userId: userId,
                pictureUrl: info.pictureUrl || ''
            }));
        res.json({ success: true, users: sortedUsers });
    } catch (e) {
        console.error('Error fetching users:', e);
        res.status(500).json({ success: false, error: e.message });
    }
});

function templateOwnership(uid) {
  return { restricted: !!getTemplateAllowList(uid), own: uid ? Object.keys(rosterTemplates[uid] || {}) : [] };
}

app.get('/api/templates/:gid', (req, res) => {
  const gid = req.params.gid;
  const uid = req.query.uid;
  res.json({ success: true, templates: collectRosterTemplates(uid, gid), ...templateOwnership(uid) });
});

// 儲存/刪除名單範本：以 uid 為主鍵，讓同一帳號在手機／電腦互通
app.post('/api/templates/:gid', express.json({ limit: '2mb' }), async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ error: '請求內容無法解析' });
  }
  const gid = req.params.gid;
  const { action, name, content, uid } = body;
  let storageGid = gid;
  const targetGid = body.targetGid;
  if (targetGid && !isPersonalLobbyGid(targetGid) && canManageRosterTemplates(uid, targetGid)) {
    storageGid = targetGid;
  }
  
  if (!canManageRosterTemplates(uid, storageGid) && !canManageRosterTemplates(uid, gid)) {
    return res.status(403).json({ error: '只有管理員能修改預設名單' });
  }
  
  // 被限定名單的群組管理員只能改自己 uid 底下的副本，不會動到超管指定給大家的原始名單
  const restricted = !!getTemplateAllowList(uid);
  if (action === 'save') {
    if (!name || !content) {
      return res.status(400).json({ error: '名稱與內容不可為空' });
    }
    for (const key of restricted ? [uid] : getRosterTemplateStorageKeys(uid, storageGid)) {
      if (!rosterTemplates[key]) rosterTemplates[key] = {};
      rosterTemplates[key][name] = content;
    }
  } else if (action === 'delete') {
    if (!name) {
      return res.status(400).json({ error: '未指定要刪除的範本名稱' });
    }
    if (restricted) {
      if (!rosterTemplates[uid] || rosterTemplates[uid][name] === undefined) {
        return res.status(403).json({ error: '這份名單是超級管理員指定給你的，不能刪除' });
      }
      delete rosterTemplates[uid][name];
    }
    const seenKeys = new Set();
    for (const key of restricted ? [] : collectRosterTemplateSourceKeys(uid, storageGid)) {
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      if (rosterTemplates[key] && rosterTemplates[key][name] !== undefined) {
        delete rosterTemplates[key][name];
      }
    }
  } else {
    return res.status(400).json({ error: '無效的 action' });
  }
  
  try {
    await saveRosterTemplates();
    res.json({ success: true, templates: collectRosterTemplates(uid, storageGid), ...templateOwnership(uid) });
  } catch (e) {
    console.error('儲存範本失敗:', e);
    res.status(500).json({ error: '伺服器儲存錯誤' });
  }
});

// 僅在系統 /api/action 實際報名/取消成功後紀錄，webhook 核對到才由機器人回覆字卡
const recentSystemActions = [];
const RECENT_SYSTEM_ACTION_TTL_MS = 90 * 1000;

function recordVerifiedSystemAction({ uid, gids, msg, action, gameId }) {
  const cleanMsg = String(msg || '').trim();
  if (!cleanMsg) return;
  const now = Date.now();
  while (recentSystemActions.length > 0 && now - recentSystemActions[0].ts > RECENT_SYSTEM_ACTION_TTL_MS) {
    recentSystemActions.shift();
  }
  recentSystemActions.push({
    uid: String(uid || ''),
    gids: new Set((Array.isArray(gids) ? gids : []).filter(Boolean)),
    msg: cleanMsg,
    action: String(action || ''),
    gameId: String(gameId || ''),
    ts: now
  });
  if (recentSystemActions.length > 200) {
    recentSystemActions.splice(0, recentSystemActions.length - 200);
  }
}

function consumeVerifiedSystemAction(uid, gid, cleanText) {
  const now = Date.now();
  for (let i = recentSystemActions.length - 1; i >= 0; i--) {
    if (now - recentSystemActions[i].ts > RECENT_SYSTEM_ACTION_TTL_MS) {
      recentSystemActions.splice(i, 1);
    }
  }
  const targetMsg = String(cleanText || '').trim();
  if (!targetMsg) return null;
  const isRealUid = (v) => /^U[a-zA-Z0-9]{32}$/.test(String(v || ''));
  for (let i = 0; i < recentSystemActions.length; i++) {
    const rec = recentSystemActions[i];
    if (rec.msg !== targetMsg) continue;
    const gidOk = !gid || rec.gids.size === 0 || rec.gids.has(gid) || (rec.uid && gid === rec.uid);
    const uidOk = !isRealUid(rec.uid) || !isRealUid(uid) || rec.uid === uid;
    if (gidOk && uidOk) {
      recentSystemActions.splice(i, 1);
      return rec;
    }
  }
  return null;
}

// 聊天室 +1／-1 若有點名場次，先比對進行中的團，對到才發字卡
function extractPlusMinusHint(cleanText) {
  if (!cleanText || /🔄順序更新|💰繳費更新/.test(cleanText)) return '';
  return cleanText
    .replace(/[+＋]\s*[1-9]/g, ' ')
    .replace(/[-－]\s*[1-9]/g, ' ')
    .replace(/\[系統代發\]/g, ' ')
    .replace(/[()（）]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hintLooksLikeSession(hint) {
  return /週[一二三四五六日天]|\d{1,2}\s*[\/月\-]\s*\d{1,2}|團|場次|港中|南港|冷氣/.test(hint);
}

function sessionHintMatches(game, hint) {
  const title = String(game.title || '').trim();
  if (title.length > 1 && (hint.includes(title) || title.includes(hint))) return true;
  const week = title.match(/週[一二三四五六日天]/);
  if (week && hint.includes(week[0])) return true;
  const dateText = String(game.date || '');
  const date = dateText.match(/(?:(?:\d{4})\s*[\/\-年]\s*)?(\d{1,2})\s*[\/\-月]\s*(\d{1,2})/);
  if (!date) return false;
  return hint.includes(`${date[1]}/${date[2]}`) || hint.includes(`${date[1]}月${date[2]}`) || hint.includes(`${date[1]}-${date[2]}`);
}

// 雙十 10/1–10/12、萬聖節 10/13–11/1、聖誕 11/2–1/6（台北時間）
function getFlexCardTheme(now = new Date()) {
  let month = 0;
  let day = 0;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Taipei',
      month: 'numeric',
      day: 'numeric'
    }).formatToParts(now);
    for (const part of parts) {
      if (part.type === 'month') month = Number(part.value);
      if (part.type === 'day') day = Number(part.value);
    }
  } catch (e) {}
  const doubleTenth = month === 10 && day >= 1 && day <= 12;
  const halloween = (month === 10 && day >= 13) || (month === 11 && day <= 1);
  const christmas = (month === 11 && day >= 2) || month === 12 || (month === 1 && day <= 6);
  const base = {
    highlightBg: '#FFF6D8',
    highlightEdge: '#F6C445',
    noticeBg: '#FDECEC'
  };
  if (christmas) {
    return Object.assign(base, {
      brand: '#C8102E', actionColor: '#1F7A4D',
      openBadgeBg: '#E7F8EF', openBadgeText: '#146C43',
      fullBadgeBg: '#FDECEC', fullBadgeText: '#C8102E',
      rowText: '#3A2A2E', chevron: '#E8B4BC',
      lobbyTitle: '🎄 羽球接龍大廳', headerHint: '點一列就能報名，雪地見 ♡',
      headerBg: '#FFF4F6', bodyBg: '#FFF9F7', cardBg: '#FFFFFF', cardEdge: '#F6D5DC',
      chipBg: '#E9F8EF', chipText: '#215C45', backupBg: '#FFF1E4', backupText: '#9A5B24',
      sectionText: '#A06A78', ribbon: ['#C8102E', '#F7F3EA', '#1F7A4D'], ribbonFlex: [34, 12, 54],
      noticeBg: '#FDECEC', snow: true
    });
  }
  if (halloween) {
    return Object.assign(base, {
      brand: '#7C3AED', actionColor: '#F97316',
      openBadgeBg: '#F3E8FF', openBadgeText: '#6D28D9',
      fullBadgeBg: '#FFEDD5', fullBadgeText: '#C2410C',
      rowText: '#2A1840', chevron: '#C4B5FD',
      lobbyTitle: '🎃 羽球接龍大廳', headerHint: '點一列就能報名',
      headerBg: '#FFF7ED', bodyBg: '#FBF7FF', cardBg: '#FFFFFF', cardEdge: '#E4D4F7',
      chipBg: '#F3E8FF', chipText: '#5B21B6', backupBg: '#FFEDD5', backupText: '#C2410C',
      sectionText: '#7C6A92', ribbon: ['#F97316', '#7C3AED', '#1A1024'], ribbonFlex: [34, 33, 33],
      noticeBg: '#F3E8FF'
    });
  }
  if (doubleTenth) {
    return Object.assign(base, {
      brand: '#1F57B8', actionColor: '#D62538',
      openBadgeBg: '#E7F0FF', openBadgeText: '#1A4EAE',
      fullBadgeBg: '#FDE8EA', fullBadgeText: '#D62538',
      rowText: '#163A78', chevron: '#B7C6DE',
      lobbyTitle: '🏸 羽球接龍大廳', headerHint: '點一列就能報名',
      headerBg: '#F4F8FF', bodyBg: '#F8FBFF', cardBg: '#FFFFFF', cardEdge: '#D5E2F7',
      chipBg: '#E7F0FF', chipText: '#1A4EAE', backupBg: '#FDE8EA', backupText: '#D62538',
      sectionText: '#6D7E99', ribbon: ['#1F57B8', '#FFFFFF', '#D62538'], ribbonFlex: [34, 10, 56],
      noticeBg: '#E7F0FF'
    });
  }
  return Object.assign(base, {
    brand: '#1F8A5B', actionColor: '#E26A8D',
    openBadgeBg: '#E7F8EF', openBadgeText: '#1B6B48',
    fullBadgeBg: '#FDECEC', fullBadgeText: '#C8102E',
    rowText: '#3A2A2E', chevron: '#E7B7C3',
    lobbyTitle: '🏸 羽球接龍大廳', headerHint: '點一列就能報名 ♡',
    headerBg: '#FFF5F7', bodyBg: '#FFFBFB', cardBg: '#FFFFFF', cardEdge: '#F3D5DE',
    chipBg: '#FDEFF3', chipText: '#8A3E58', backupBg: '#FFF3E6', backupText: '#9A5B24',
    sectionText: '#A06A78', ribbon: ['#E26A8D', '#FFF8F4', '#1F8A5B'], ribbonFlex: [34, 12, 54],
    noticeBg: '#FDEFF3'
  });
}

function flexSnowflakes() {
  return ['14px', '92px', '168px', '246px'].map((start) => ({
    type: 'text',
    text: '❄',
    size: 'xxs',
    color: '#FFFFFF',
    position: 'absolute',
    offsetTop: '0px',
    offsetStart: start
  }));
}

// 產生完整名單字串的輔助函式
function generateStatusBubble(targetGames, liffBaseUrl, cleanText, isPlusMinus, targetGameId = '') {
  const theme = getFlexCardTheme();
  const brand = theme.brand;
  const actionColor = theme.actionColor;
  const openBadgeBg = theme.openBadgeBg;
  const openBadgeText = theme.openBadgeText;
  const fullBadgeBg = theme.fullBadgeBg;
  const fullBadgeText = theme.fullBadgeText;
  const rowText = theme.rowText;
  const chevron = theme.chevron;
  const lobbyTitle = theme.lobbyTitle;
  const flexContents = [];
  targetGames.forEach((g, index) => {
    if (index >= 15) return;
    let count = 0;
    let limit = 0;
    if (g.sections && g.sections.length > 0) {
      g.sections.forEach(s => {
        count += (s.list || []).length;
        limit += (s.limit || 0);
      });
    }
    const isFull = limit > 0 && count >= limit;
    const backupCount = (limit > 0 && count > limit) ? (count - limit) : 0;
    const statusText = isFull ? (backupCount > 0 ? (limit > 0 ? `滿團(${limit})+${backupCount}` : `滿團+${backupCount}`) : (limit > 0 ? `滿團(${limit})` : '滿團')) : (limit > 0 ? `${count}/${limit}` : `${count}人`);
    const titleText = g.title || g.date || '場次';
    
    let combinedTitle = titleText;
    if (g.date && g.date !== g.title) {
      const shortDate = g.date.replace(/\s*[（\(].*?[)）]\s*/g, '').trim();
      if (shortDate) {
        combinedTitle = `${shortDate} ${titleText}`;
      }
    }

    const isTarget = isPlusMinus && (
      targetGameId
        ? (g.gameId === targetGameId)
        : (cleanText && (
            (g.title && g.title.length > 1 && cleanText.includes(g.title)) ||
            (g.title && /週[一二三四五六日天]/.test(g.title) && cleanText.includes(g.title.match(/週[一二三四五六日天]/)[0]))
          ))
    );

    let finalBox = null;

    if (g.sections && g.sections.length > 1) {
      const titleRowContents = [
        { type: "text", text: isTarget ? `🔥 ${combinedTitle}` : combinedTitle, size: "xs", color: rowText, flex: 4, wrap: false, weight: isTarget ? "bold" : "regular" },
        { type: "text", text: "〉", size: "sm", color: chevron, flex: 0, margin: "sm", gravity: "center" }
      ];
      const titleRowBox = {
        type: "box",
        layout: "horizontal",
        paddingTop: "2px",
        paddingBottom: "2px",
        paddingStart: isTarget ? "8px" : "2px",
        paddingEnd: "4px",
        alignItems: "center",
        contents: titleRowContents
      };

      const sectionRows = g.sections.map(s => {
        const sCount = (s.list || []).length;
        const sLimit = s.limit || 0;
        const sIsFull = sLimit > 0 && sCount >= sLimit;
        const sBackupCount = (sLimit > 0 && sCount > sLimit) ? (sCount - sLimit) : 0;
        const sStatusText = sIsFull ? (sBackupCount > 0 ? (sLimit > 0 ? `滿(${sLimit})+${sBackupCount}` : `滿+${sBackupCount}`) : (sLimit > 0 ? `滿(${sLimit})` : '滿')) : (sLimit > 0 ? `${sCount}/${sLimit}` : `${sCount}`);
        
        const sIsSectionTarget = isTarget && cleanText.includes(`(${s.title})`);
        
        return {
          type: "box",
          layout: "horizontal",
          paddingTop: "2px",
          paddingBottom: "4px",
          paddingStart: isTarget ? "14px" : "8px",
          paddingEnd: "22px",
          alignItems: "center",
          backgroundColor: sIsSectionTarget ? "#FFF3CD" : "#00000000",
          cornerRadius: "sm",
          contents: [
            { type: "text", text: `🔹 ${s.title || '時段'}`, size: "xxs", color: "#888888", flex: 4, wrap: false },
            {
              type: "box",
              layout: "horizontal",
              flex: 0,
              height: "18px",
              width: sIsFull ? (sLimit > 0 ? (sBackupCount > 0 ? "58px" : "46px") : (sBackupCount > 0 ? "36px" : "28px")) : "36px",
              cornerRadius: "xl",
              backgroundColor: sIsFull ? fullBadgeBg : openBadgeBg,
              justifyContent: "center",
              alignItems: "center",
              contents: [
                { type: "text", text: sStatusText, size: "xxs", color: sIsFull ? fullBadgeText : openBadgeText, align: "center" }
              ]
            }
          ]
        };
      });
      finalBox = {
         type: "box",
         layout: "vertical",
         paddingBottom: "6px",
         action: { type: "uri", label: "查看名單", uri: `${liffBaseUrl}&gameId=${g.gameId}` },
         contents: [titleRowBox, ...sectionRows]
      };
    } else {
      const rowContents = [
        { type: "text", text: isTarget ? `🔥 ${combinedTitle}` : combinedTitle, size: "xs", color: rowText, flex: 4, wrap: false, weight: isTarget ? "bold" : "regular" },
        {
          type: "box",
          layout: "horizontal",
          flex: 0,
          height: "22px",
          width: isFull ? (limit > 0 ? (backupCount > 0 ? "70px" : "56px") : (backupCount > 0 ? "46px" : "36px")) : "48px",
          cornerRadius: "xl",
          backgroundColor: isFull ? fullBadgeBg : openBadgeBg,
          justifyContent: "center",
          alignItems: "center",
          contents: [
            { type: "text", text: statusText, size: "xxs", color: isFull ? fullBadgeText : openBadgeText, align: "center", weight: "bold" }
          ]
        },
        { type: "text", text: "〉", size: "sm", color: chevron, flex: 0, margin: "sm", gravity: "center" }
      ];

      finalBox = {
        type: "box",
        layout: "horizontal",
        paddingTop: "4px",
        paddingBottom: "4px",
        paddingStart: isTarget ? "8px" : "2px",
        paddingEnd: "4px",
        alignItems: "center",
        action: { type: "uri", label: "查看名單", uri: `${liffBaseUrl}&gameId=${g.gameId}` },
        contents: rowContents
      };
    }

    finalBox.backgroundColor = isTarget ? theme.highlightBg : theme.cardBg;
    finalBox.cornerRadius = "md";
    finalBox.margin = index === 0 ? "none" : "xs";
    finalBox.borderWidth = "light";
    finalBox.borderColor = isTarget ? theme.highlightEdge : theme.cardEdge;

    flexContents.push(finalBox);
  });



  if (isPlusMinus && cleanText !== '+1' && cleanText !== '-1') {
    flexContents.push({
      type: "box",
      layout: "horizontal",
      margin: "md",
      paddingAll: "10px",
      backgroundColor: theme.noticeBg,
      cornerRadius: "md",
      alignItems: "center",
      contents: [
        { type: "text", text: "🔔 最新通知", size: "xs", weight: "bold", color: brand, flex: 0 },
        { type: "text", text: cleanText, size: "xs", color: "#333333", wrap: true, margin: "sm", flex: 1 }
      ]
    });
  }

  const titleRow = {
    type: "box",
    layout: "horizontal",
    alignItems: "center",
    contents: [
      { type: "text", text: lobbyTitle, weight: "bold", size: "md", color: brand, flex: 1 },
      {
        type: "button",
        style: "primary",
        color: actionColor,
        height: "sm",
        flex: 0,
        action: { type: "uri", label: "進入大廳", uri: liffBaseUrl }
      }
    ]
  };
  const header = {
    type: "box",
    layout: "vertical",
    paddingAll: "0px",
    backgroundColor: theme.headerBg,
    position: "relative",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        height: "8px",
        contents: theme.ribbon.map((color, idx) => ({
          type: "box",
          layout: "vertical",
          flex: theme.ribbonFlex[idx],
          backgroundColor: color,
          contents: [{ type: "filler" }]
        }))
      },
      {
        type: "box",
        layout: "vertical",
        paddingStart: "12px",
        paddingEnd: "12px",
        paddingTop: "8px",
        paddingBottom: "8px",
        contents: [titleRow]
      },
      ...(theme.snow ? flexSnowflakes() : [])
    ]
  };

  return {
    type: "bubble",
    size: "mega",
    header,
    styles: {
      header: { backgroundColor: theme.headerBg, separator: false },
      body: { backgroundColor: theme.bodyBg, separator: false }
    },
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "10px",
      backgroundColor: theme.bodyBg,
      contents: (flexContents.length ? flexContents : [
        { type: "text", text: "目前沒有場次", size: "sm", color: theme.sectionText, align: "center" }
      ])
    }
  };
}

async function generatePushMentionMessages(groupGames, targetGid, isMentionPush, nameToUidMap, statusBubble) {
      const theme = getFlexCardTheme();
      const flexBubbles = (statusBubble && !isMentionPush) ? [statusBubble] : [];
      const liffBaseUrl = process.env.LIFF_ID ? `https://liff.line.me/${process.env.LIFF_ID}?gid=${targetGid}` : '';
      
      const MAX_ROWS = 12;
      let currentBubbleRows = [];
      let currentBubbleRowCount = 0;
      let currentBubbleGameUris = new Set();

      const createBubbleFromRows = (rows, gameUri) => {
          const listBoxes = [];
          rows.forEach((row, rIdx) => {
              if (row.type === 'gameHeader') {
                  if (rIdx > 0) listBoxes.push({ type: "box", layout: "vertical", height: "8px", contents: [{ type: "filler" }] });
                  const headerContents = [
                      { type: "text", text: row.text, weight: "bold", size: "md", color: theme.brand, wrap: true, flex: 1 }
                  ];
                  if (row.rightText) {
                      headerContents.push({ type: "text", text: row.rightText, size: "xs", color: theme.openBadgeText, align: "center", flex: 0, weight: "bold" });
                  }
                  const headerBox = {
                      type: "box", layout: "horizontal", margin: "sm", alignItems: "center",
                      backgroundColor: theme.headerBg, cornerRadius: "lg",
                      paddingStart: "12px", paddingEnd: "12px", paddingTop: "10px", paddingBottom: "10px",
                      contents: headerContents
                  };
                  if (row.gameUri) {
                      headerBox.action = { type: "uri", label: "報名頁面", uri: row.gameUri };
                  }
                  listBoxes.push(headerBox);
              } else if (row.type === 'header') {
                  const secBox = {
                      type: "box", layout: "horizontal", margin: "md",
                      contents: [
                          { type: "text", text: row.text, size: "sm", color: theme.brand, weight: "bold", flex: 1 },
                          { type: "text", text: row.rightText, size: "xs", color: theme.sectionText, align: "end", flex: 0 }
                      ]
                  };
                  if (row.gameUri) {
                      secBox.action = { type: "uri", label: "報名頁面", uri: row.gameUri };
                  }
                  listBoxes.push(secBox);
              } else if (row.type === 'backupHeader') {
                  listBoxes.push({
                      type: "box", layout: "horizontal", margin: "sm",
                      contents: [{ type: "text", text: row.text || "⌛ 候補", size: "xs", color: theme.backupText, weight: "bold", flex: 1 }]
                  });
              } else if (row.type === 'main_dyn') {
                  const boxes = row.items.map(item => ({
                      type: "box", layout: "vertical", flex: 0, backgroundColor: theme.chipBg, cornerRadius: "xl",
                      paddingStart: "8px", paddingEnd: "8px", paddingTop: "5px", paddingBottom: "5px", margin: "3px",
                      contents: [{ type: "text", text: item.text, size: "xxs", color: theme.chipText, align: "center", wrap: false, weight: "bold" }]
                  }));
                  boxes.push({ type: "filler", flex: 1 });
                  listBoxes.push({ type: "box", layout: "horizontal", margin: "none", contents: boxes });
              } else if (row.type === 'backup_dyn') {
                  const boxes = row.items.map(item => ({
                      type: "box", layout: "vertical", flex: 0, backgroundColor: theme.backupBg, cornerRadius: "xl",
                      paddingStart: "8px", paddingEnd: "8px", paddingTop: "5px", paddingBottom: "5px", margin: "3px",
                      contents: [{ type: "text", text: item.text, size: "xxs", color: theme.backupText, align: "center", wrap: false, weight: "bold" }]
                  }));
                  boxes.push({ type: "filler", flex: 1 });
                  listBoxes.push({ type: "box", layout: "horizontal", margin: "none", contents: boxes });
              } else if (row.type === 'empty') {
                  listBoxes.push({
                      type: "box", layout: "horizontal", margin: "none",
                      contents: [
                          { type: "text", text: `${row.index}. `, size: "xs", color: "#aaaaaa", flex: 1, wrap: false },
                          { type: "filler", flex: 1 }
                      ]
                  });
              }
          });
          const bubble = {
              type: "bubble", size: "mega",
              styles: { body: { backgroundColor: theme.bodyBg, separator: false } },
              body: {
                type: "box", layout: "vertical", paddingAll: "14px", backgroundColor: theme.bodyBg, position: "relative",
                contents: [
                  ...(theme.snow ? flexSnowflakes() : []),
                  { type: "box", layout: "vertical", contents: listBoxes }
                ]
              }
          };
          if (gameUri) {
              bubble.action = { type: "uri", label: "報名頁面", uri: gameUri };
          }
          return bubble;
      };

      const flushCurrentBubble = () => {
          if (currentBubbleRows.length > 0) {
              while (currentBubbleRows.length > 0) {
                  const lastType = currentBubbleRows[currentBubbleRows.length - 1].type;
                  if (lastType === 'header' || lastType === 'backupHeader' || lastType === 'gameHeader') {
                      currentBubbleRows.pop();
                  } else {
                      break;
                  }
              }
              if (currentBubbleRows.length > 0 && flexBubbles.length < 12) {
                  const bUri = currentBubbleGameUris.size > 0 ? Array.from(currentBubbleGameUris)[0] : null;
                  flexBubbles.push(createBubbleFromRows(currentBubbleRows, bUri));
              }
              currentBubbleRows = [];
              currentBubbleRowCount = 0;
              currentBubbleGameUris.clear();
          }
      };

      for (const g of groupGames) {
          if (flexBubbles.length >= 12) break; // LINE Carousel maximum is 12 bubbles
          
          const gameUri = liffBaseUrl ? `${liffBaseUrl}&gameId=${g.gameId}` : null;
          const isMultiSection = g.sections && g.sections.length > 1;
          const section = g.sections && g.sections[0] ? g.sections[0] : { list: [], limit: 20 };
          const list = section.list || [];
          const limit = section.limit || 20;
          
          const sectionsToRender = (g.sections && g.sections.length > 0) ? g.sections : [{ list: list, limit: limit, title: '名單' }];
          
          let totalCount = 0;
          let totalLimit = 0;
          if (g.sections && g.sections.length > 0) {
              g.sections.forEach(s => {
                  totalCount += (s.list || []).length;
                  totalLimit += (s.limit || 0);
              });
          } else {
              totalCount = list.length;
              totalLimit = limit;
          }
          const countText = totalLimit > 0 ? `${totalCount}/${totalLimit}` : `${totalCount}人`;

          const allRows = [];
          
          allRows.push({ type: 'gameHeader', text: `🏸 ${g.title}`, rightText: countText, gameUri });
          
          const getStrLen = (str) => {
              let len = 0;
              for (let i = 0; i < str.length; i++) {
                  len += (str.charCodeAt(i) > 255) ? 2.2 : 1.2;
              }
              return len + 3;
          };

          sectionsToRender.forEach((sec, sIdx) => {
              if (isMultiSection) {
                  allRows.push({ type: 'header', text: `📍 ${sec.title || '分區'}`, rightText: `${(sec.list||[]).length}/${sec.limit||0}`, gameUri });
              }
              
              const secList = sec.list || [];
              const secLimit = (sec.limit !== undefined && sec.limit !== null && !isNaN(sec.limit)) ? Number(sec.limit) : 20;
              const MAX_ROW_LEN = 55;
              
              // 正取名單 (Dynamic wrapping)
              let currentRow = [];
              let currentLen = 0;
              for (let i = 0; i < secList.length && i < secLimit; i++) {
                  const nameRaw = secList[i] === '__ANON__' ? '匿名' : secList[i];
                  const rawLvl = (g.levelMap && g.levelMap[nameRaw]) ? g.levelMap[nameRaw] : '';
                  const isUidLvl = /^U[a-zA-Z0-9]{32}$/.test(rawLvl);
                  const levelStr = (rawLvl && !isUidLvl) ? ` (${rawLvl})` : '';
                  const paidStr = (g.paidMap && g.paidMap[nameRaw]) ? '💰' : '';
                  const fullText = `${nameRaw}${levelStr}${paidStr}`;
                  
                  const itemLen = getStrLen(fullText);
                  if (currentRow.length > 0 && currentLen + itemLen > MAX_ROW_LEN) {
                      allRows.push({ type: 'main_dyn', items: currentRow });
                      currentRow = [];
                      currentLen = 0;
                  }
                  currentRow.push({ text: fullText });
                  currentLen += itemLen;
              }
              if (currentRow.length > 0) {
                  allRows.push({ type: 'main_dyn', items: currentRow });
              }
              
              // 候補名單
              if (secList.length > secLimit) {
                  allRows.push({ type: 'backupHeader', text: '⌛ 候補' });
                  let currBkupRow = [];
                  let currBkupLen = 0;
                  for (let i = secLimit; i < secList.length; i++) {
                      const nameRaw = secList[i] === '__ANON__' ? '匿名' : secList[i];
                      const rawLvl = (g.levelMap && g.levelMap[nameRaw]) ? g.levelMap[nameRaw] : '';
                      const isUidLvl = /^U[a-zA-Z0-9]{32}$/.test(rawLvl);
                      const levelStr = (rawLvl && !isUidLvl) ? ` (${rawLvl})` : '';
                      const paidStr = (g.paidMap && g.paidMap[nameRaw]) ? '💰' : '';
                      const fullText = `補-${nameRaw}${levelStr}${paidStr}`;
                      
                      const itemLen = getStrLen(fullText);
                      if (currBkupRow.length > 0 && currBkupLen + itemLen > MAX_ROW_LEN) {
                          allRows.push({ type: 'backup_dyn', items: currBkupRow });
                          currBkupRow = [];
                          currBkupLen = 0;
                      }
                      currBkupRow.push({ text: fullText });
                      currBkupLen += itemLen;
                  }
                  if (currBkupRow.length > 0) {
                      allRows.push({ type: 'backup_dyn', items: currBkupRow });
                  }
              }
          });

          const gameRowCount = allRows.length;

          if (gameRowCount > MAX_ROWS) {
              flushCurrentBubble();

              let chunk = [];
              let chunkRowCount = 0;
              let titleAdded = false;

              for (let i = 0; i < allRows.length; i++) {
                  const row = allRows[i];

                  let shouldCut = false;
                  if (chunkRowCount >= MAX_ROWS) {
                      shouldCut = true;
                  } else if (row.type === 'backupHeader' || row.type === 'header') {
                      if (chunkRowCount >= MAX_ROWS - 1) {
                          shouldCut = true;
                      }
                  }

                  if (shouldCut && chunk.length > 0) {
                      while (chunk.length > 0) {
                          const lastType = chunk[chunk.length - 1].type;
                          if (lastType === 'header' || lastType === 'backupHeader' || lastType === 'gameHeader') {
                              chunk.pop();
                          } else {
                              break;
                          }
                      }

                      if (flexBubbles.length < 12 && chunk.length > 0) {
                          flexBubbles.push(createBubbleFromRows(chunk, gameUri));
                      }
                      chunk = [];
                      chunkRowCount = 0;
                      titleAdded = false;
                  }

                  if (!titleAdded && row.type !== 'gameHeader') {
                      chunk.push({ type: 'gameHeader', text: `🏸 ${g.title} (續)`, rightText: countText, gameUri });
                      chunkRowCount++;
                      titleAdded = true;
                  }

                  if (row.type === 'backup_dyn' && !chunk.some(r => r.type === 'backupHeader')) {
                      chunk.push({ type: 'backupHeader', text: '⌛ 候補' });
                      chunkRowCount++;
                  }

                  if (row.type === 'gameHeader') {
                      titleAdded = true;
                  }

                  chunk.push(row);
                  chunkRowCount++;
              }

              if (chunk.length > 0 && flexBubbles.length < 12) {
                  flexBubbles.push(createBubbleFromRows(chunk, gameUri));
              }
          } else {
              if (currentBubbleRowCount > 0 && (currentBubbleRowCount + gameRowCount > MAX_ROWS)) {
                  flushCurrentBubble();
              }
              currentBubbleRows.push(...allRows);
              currentBubbleRowCount += gameRowCount;
              if (gameUri) currentBubbleGameUris.add(gameUri);
          }
      }
      
      flushCurrentBubble();

      const carouselMsg = {
          type: "flex",
          altText: "接龍名單",
          contents: {
              type: "carousel",
              contents: flexBubbles
          }
      };
      const messagesToSend = [carouselMsg];
      
       if (isMentionPush) {
           const confirmedUsers = [];
           const backupUsers = [];

           for (const g of groupGames) {
               const sections = (g.sections && g.sections.length > 0) ? g.sections : [{ list: g.list || [], limit: g.limit || 20 }];
               for (const section of sections) {
                   const list = section.list || [];
                   const limit = (section.limit !== undefined && section.limit !== null && !isNaN(section.limit))
                       ? Number(section.limit)
                       : 20;

                   for (let idx = 0; idx < list.length; idx++) {
                       const name = list[idx];
                       if (name && name !== '__ANON__') {
                           let uid = nameToUidMap.get(`${g.gameId}_${name}`);
                           if (!uid && g.uidMap) {
                               uid = g.uidMap[name];
                           }
                           if (!uid) {
                               uid = nameToUidMap.get(`${targetGid}_${name}`);
                           }
                           const player = { uid: uid || null, name };
                           if (idx < limit) {
                               confirmedUsers.push(player);
                           } else {
                               backupUsers.push(player);
                           }
                       }
                   }
               }
           }

           // Deduplicate players within confirmed and backup lists
           const deduplicatePlayers = (players) => {
               const unique = [];
               const seen = new Set();
               for (const item of players) {
                   const key = item.uid ? `uid_${item.uid}` : `name_${item.name}`;
                   if (!seen.has(key)) {
                       seen.add(key);
                       unique.push(item);
                   }
               }
               return unique;
           };

           const uniqueConfirmed = deduplicatePlayers(confirmedUsers);
           const uniqueBackup = deduplicatePlayers(backupUsers);

           if (uniqueConfirmed.length > 0 || uniqueBackup.length > 0) {
               // Pre-verify which users are active in the target group
               const allPlayers = [...uniqueConfirmed, ...uniqueBackup];
               const uidInGroupMap = new Map();
               await Promise.all(
                   allPlayers.map(async (p) => {
                       if (p.uid && !uidInGroupMap.has(p.uid)) {
                           uidInGroupMap.set(p.uid, false);
                           const inGroup = await isUserInTargetGroup(targetGid, p.uid);
                           uidInGroupMap.set(p.uid, inGroup);
                       }
                   })
               );

               const attachGroupStatus = (p) => ({
                   ...p,
                   inGroup: p.uid ? (uidInGroupMap.get(p.uid) || false) : false
               });

               const verifiedConfirmed = uniqueConfirmed.map(attachGroupStatus);
               const verifiedBackup = uniqueBackup.map(attachGroupStatus);

               const gameTitles = groupGames.map(g => g.title).filter(Boolean).join('、');
               const titlePrefix = gameTitles ? `[${gameTitles}]\n` : '';

               const buildSingleMentionMessage = (secList) => {
                   let fullText = '';
                   const substitution = {};
                   const _names = {};
                   let hasAnyMention = false;
                   let subCounter = 0;

                   for (const sec of secList) {
                       if (sec.header) {
                           fullText += sec.header;
                       }
                       const tokens = [];
                       for (const player of sec.players) {
                           if (player.inGroup && player.uid) {
                               const key = `user${subCounter++}`;
                               tokens.push(`{${key}}`);
                               substitution[key] = {
                                   type: "mention",
                                   mentionee: {
                                       type: "user",
                                       userId: player.uid
                                   }
                               };
                               _names[key] = player.name;
                               hasAnyMention = true;
                           } else {
                               tokens.push(`@${player.name}`);
                           }
                       }
                       fullText += tokens.join(" ");
                   }

                   if (hasAnyMention) {
                       return {
                           type: "textV2",
                           text: fullText,
                           substitution: substitution,
                           _names: _names
                       };
                   } else {
                       return {
                           type: "text",
                           text: fullText
                       };
                   }
               };

               const totalPlayers = verifiedConfirmed.length + verifiedBackup.length;
               if (totalPlayers <= 20) {
                   // Fits cleanly in one message
                   const secList = [];
                   if (verifiedConfirmed.length > 0) {
                       secList.push({
                           header: `${titlePrefix}已報名成功：\n`,
                           players: verifiedConfirmed
                       });
                   }
                   if (verifiedBackup.length > 0) {
                       const backupHeader = verifiedConfirmed.length > 0 ? '\n備取如下：\n' : `${titlePrefix}備取如下：\n`;
                       secList.push({
                           header: backupHeader,
                           players: verifiedBackup
                       });
                   }
                   messagesToSend.push(buildSingleMentionMessage(secList));
               } else {
                   // Total exceeds 20 mentions limit: chunk confirmed and backup separately
                   const confirmedChunks = [];
                   for (let i = 0; i < verifiedConfirmed.length; i += 20) {
                       confirmedChunks.push(verifiedConfirmed.slice(i, i + 20));
                   }

                   const backupChunks = [];
                   for (let i = 0; i < verifiedBackup.length; i += 20) {
                       backupChunks.push(verifiedBackup.slice(i, i + 20));
                   }

                   for (let i = 0; i < confirmedChunks.length; i++) {
                       const chunk = confirmedChunks[i];
                       const isFirst = (i === 0);
                       const prefix = isFirst
                           ? `${titlePrefix}已報名成功：\n`
                           : `${titlePrefix}(續) 已報名成功：\n`;
                       messagesToSend.push(buildSingleMentionMessage([{
                           header: prefix,
                           players: chunk
                       }]));
                   }

                   for (let i = 0; i < backupChunks.length; i++) {
                       const chunk = backupChunks[i];
                       const isFirst = (i === 0);
                       const prefix = isFirst
                           ? `${titlePrefix}備取如下：\n`
                           : `${titlePrefix}(續) 備取如下：\n`;
                       messagesToSend.push(buildSingleMentionMessage([{
                           header: prefix,
                           players: chunk
                       }]));
                   }
               }

               while (messagesToSend.length > 5) {
                   messagesToSend.pop();
               }
           } else {
               messagesToSend.push({
                   type: "text",
                   text: "⚠️ 推播提醒：目前尚無任何報名者名單。"
               });
           }
       }

      
    return messagesToSend;
}

async function buildBumpMentionMessage(text, groupGames, targetGid, gid) {
  if (!text || (!text.includes('遞補通知') && !text.includes('候補上') && !text.includes('後補上'))) {
    return null;
  }

  const bumpItems = [];
  const lines = text.split('\n');
  let inBumpSection = false;

  for (const line of lines) {
    if (line.includes('遞補通知')) {
      inBumpSection = true;
      continue;
    }
    if (inBumpSection) {
      if (line.includes('[系統代發]')) break;
      const match = line.match(/(?:\[(.*?)\]\s*)?『(.*?)』\s*(?:後補上|候補上)/);
      if (match) {
        const secTitle = match[1] || '';
        const names = match[2].split(/[、,]/).map(n => n.trim()).filter(Boolean);
        names.forEach(name => {
          bumpItems.push({ section: secTitle, name });
        });
      }
    }
  }

  if (bumpItems.length === 0) {
    const globalMatches = [...text.matchAll(/(?:\[(.*?)\]\s*)?『(.*?)』\s*(?:後補上|候補上)/g)];
    for (const match of globalMatches) {
      const secTitle = match[1] || '';
      const names = match[2].split(/[、,]/).map(n => n.trim()).filter(Boolean);
      names.forEach(name => {
        bumpItems.push({ section: secTitle, name });
      });
    }
  }

  if (bumpItems.length === 0) return null;

  const uniqueItems = [];
  const seen = new Set();
  for (const item of bumpItems) {
    const key = `${item.section}_${item.name}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueItems.push(item);
    }
  }

  const resolvedItems = await Promise.all(
    uniqueItems.map(async (item) => {
      let uid = null;
      for (const g of groupGames) {
        uid = nameToUidMap.get(`${g.gameId}_${item.name}`) || (g.uidMap && g.uidMap[item.name]);
        if (uid) break;
      }
      if (!uid) {
        uid = nameToUidMap.get(`${targetGid}_${item.name}`) || nameToUidMap.get(`${gid}_${item.name}`);
      }
      let inGroup = false;
      if (uid) {
        inGroup = await isUserInTargetGroup(targetGid, uid);
      }
      return { ...item, uid, inGroup };
    })
  );

  const substitution = {};
  const _names = {};
  let hasAnyMention = false;
  let subCounter = 0;
  const linesOutput = ['🎉 【遞補通知】'];

  for (const item of resolvedItems) {
    const secStr = item.section ? `[${item.section}] ` : '';
    if (item.uid && item.inGroup) {
      const key = `bumpUser${subCounter++}`;
      substitution[key] = {
        type: "mention",
        mentionee: {
          type: "user",
          userId: item.uid
        }
      };
      _names[key] = item.name;
      hasAnyMention = true;
      linesOutput.push(`${secStr}{${key}} 候補上，請注意活動訊息！`);
    } else {
      linesOutput.push(`${secStr}@${item.name} 候補上，請注意活動訊息！`);
    }
  }

  if (hasAnyMention) {
    return {
      type: "textV2",
      text: linesOutput.join('\n'),
      substitution: substitution,
      _names: _names
    };
  } else {
    return {
      type: "text",
      text: linesOutput.join('\n')
    };
  }
}

function generateListMessage(g, customTitle = null) {
  let msg = `📢 ${customTitle || '名單更新通知'}\n\n🏸 ${g.title}\n`;
  if (g.date) msg += `📅 ${g.date}\n`;
  if (g.time) msg += `⏰ ${g.time}\n`;
  if (g.location) msg += `📍 ${g.location}\n`;
  if (g.tag) msg += `🏷️ 標籤：${g.tag}\n`;
  
  g.sections.forEach(sec => {
    msg += `\n【${sec.title}】 (目前 ${sec.list.length} / ${sec.limit} 人)\n`;
    const limit = sec.limit;
    const count = Math.min(sec.list.length, limit);
    for (let i = 0; i < count; i++) {
      const n = sec.list[i];
      const name = n === '__ANON__' ? '***' : n;
      const rawLvl = g.levelMap && g.levelMap[n] ? g.levelMap[n] : '';
      const isUid = /^U[a-zA-Z0-9]{32}$/.test(rawLvl);
      const level = (rawLvl && !isUid) ? `(${rawLvl})` : '';
      const noteStr = g.noteMap && g.noteMap[n] ? ` [${g.noteMap[n]}]` : '';
      const paidStr = g.paidMap && g.paidMap[n] ? ' (已繳費)' : '';
      msg += `${i+1}. ${name} ${level}${noteStr}${paidStr}\n`.trim() + '\n';
    }
    
    // 如果未滿額，顯示最後一個空席位的號碼（依據使用者要求）
    if (sec.list.length < limit) {
      msg += `${limit}. \n`;
    }
    
    if (sec.list.length > limit) {
      msg += `\n【候補名單】\n`;
      for (let i = sec.limit; i < sec.list.length; i++) {
        const n = sec.list[i];
        const name = n === '__ANON__' ? '***' : n;
        const rawLvl = g.levelMap && g.levelMap[n] ? g.levelMap[n] : '';
        const isUid = /^U[a-zA-Z0-9]{32}$/.test(rawLvl);
        const level = (rawLvl && !isUid) ? `(${rawLvl})` : '';
        const noteStr = g.noteMap && g.noteMap[n] ? ` [${g.noteMap[n]}]` : '';
        const paidStr = g.paidMap && g.paidMap[n] ? ' (已繳費)' : '';
        msg += `候${i - sec.limit + 1}. ${name} ${level}${noteStr}${paidStr}\n`.trim() + '\n';
      }
    }
  });
  return msg;
}


function handlePinballFinish(name) {
  if (pinballRoom.status === 'playing' && !pinballRoom.finished.includes(name)) {
    pinballRoom.finished.push(name);
    
    const rank = pinballRoom.finished.length;
    let points = 0;
    if (rank === 1) points = 7;
    else if (rank === 2) points = 5;
    else if (rank === 3) points = 3;
    else if (rank >= 4 && rank <= 10) points = 2;
    else if (rank >= 11 && rank <= 20) points = 1;
    
    if (!pinballRoom.scores) pinballRoom.scores = {};
    if (!pinballRoom.scores[name]) pinballRoom.scores[name] = 0;
    pinballRoom.scores[name] += points;

    // Safety Fallback: 60s after 1st place finishes (in case a ball is permanently stuck)
    if (rank === 1) {
      if (global.pinballEndTimer) clearTimeout(global.pinballEndTimer);
      global.pinballEndTimer = setTimeout(() => {
        if (pinballRoom.status === 'playing') {
          pinballRoom.status = 'finished';
          io.emit('pinball_state', pinballRoom);
        }
      }, 60000);
    }

    if (pinballRoom.finished.length >= pinballRoom.pool.length) {
      if (global.pinballEndTimer) clearTimeout(global.pinballEndTimer);
      pinballRoom.status = 'finished';
    }

    io.emit('pinball_state', pinballRoom);
  }
}

// Server sends ZERO position packets during race - pure deterministic local physics with shared seed (0 rubberbanding)

let pinballRoom = {
  status: 'idle', // idle, lobby, instruction, playing, finished
  round: 1,
  pool: [], // active players
  finished: [], // winners in order
  scores: {}, // point totals for tournament
  startTime: null,
  statusEndTime: null,
  colors: {},
  positions: {} // for server authoritative state
};

// --- 彩蛋功能 API ---
app.get('/api/easter_egg/status', (req, res) => {
  const uid = req.query.uid ? String(req.query.uid) : '';
  const player = uid ? easterEggSettings.christmasPlayers.find(item => item.uid === uid) : null;
  res.json({
    enabled: easterEggSettings.enabled,
    activeGame: easterEggSettings.activeGame || 'piggy_run',
    christmasEvent: !!easterEggSettings.christmasEvent,
    myKills: player ? player.kills : 0,
    myPrize: player ? (player.prize || null) : null,
    bossCleared: !!(player && player.bossCleared),
    bossDismissed: !!(player && player.bossDismissed),
    teaLeft: christmasPrizeLeft('tea'),
    gripLeft: christmasPrizeLeft('grip')
  });
});

app.post('/api/easter_egg/evil_santa', express.json(), async (req, res) => {
  if (!easterEggSettings.christmasEvent) {
    return res.json({ success: false, message: '聖誕節活動未開啟' });
  }
  const uid = req.body && req.body.uid ? String(req.body.uid) : '';
  const name = req.body && req.body.name ? String(req.body.name).trim() : '';
  const action = req.body && req.body.action ? String(req.body.action) : 'kill';
  if (!uid) return res.status(400).json({ success: false, message: 'Missing uid' });
  let player = easterEggSettings.christmasPlayers.find(item => item.uid === uid);
  if (!player) {
    player = { uid, name: name || '訪客', kills: 0, prize: null, prizeAt: null, updatedAt: Date.now() };
    easterEggSettings.christmasPlayers.push(player);
  }
  if (name) player.name = name;
  if (player.prize) {
    return res.json({ success: false, alreadyPrize: true, prize: player.prize, kills: player.kills });
  }
  if (action === 'dismiss') {
    if (player.kills < 3) return res.json({ success: false, message: '還沒召喚魔王' });
    player.bossDismissed = true;
    player.updatedAt = Date.now();
  } else if (action === 'boss') {
    if (player.kills < 3) return res.json({ success: false, message: '還沒擊落第三隻' });
    player.bossCleared = true;
    player.updatedAt = Date.now();
  } else if (action === 'prize') {
    if (player.kills < 3) return res.json({ success: false, message: '還沒打完邪惡聖誕老人' });
    const prize = drawChristmasPrize();
    if (!prize) {
      return res.json({ success: false, soldOut: true, message: '禮物已發完', teaLeft: 0, gripLeft: 0 });
    }
    player.prize = prize;
    player.prizeAt = Date.now();
    player.updatedAt = player.prizeAt;
  } else if (player.kills < 3) {
    player.kills += 1;
    player.updatedAt = Date.now();
    if (!easterEggSettings.evilSantaFirstHit) {
      easterEggSettings.evilSantaFirstHit = { uid, name: player.name, shotAt: player.updatedAt };
    }
  }
  try {
    await saveEasterEggSettings();
  } catch (e) {
    console.error('save evil santa hit failed:', e);
  }
  return res.json({
    success: true,
    kills: player.kills,
    boss: player.kills >= 3 && !player.prize,
    bossCleared: !!player.bossCleared,
    bossDismissed: !!player.bossDismissed,
    prize: player.prize,
    teaLeft: christmasPrizeLeft('tea'),
    gripLeft: christmasPrizeLeft('grip')
  });
});

app.post('/api/easter_egg/claim', express.json(), async (req, res) => {
  const { uid, name, timeTaken, survivalTime } = req.body;
  if (!uid) return res.status(400).json({ success: false, message: 'Missing uid' });
  
  if (!easterEggSettings.enabled) {
    return res.json({ success: false, message: '活動未開啟' });
  }

  // Handle bullet_hell score (Leaderboard)
  if (survivalTime !== undefined) {
    if (!easterEggSettings.bulletHellLeaderboard) easterEggSettings.bulletHellLeaderboard = [];
    const existingIndex = easterEggSettings.bulletHellLeaderboard.findIndex(w => w.uid === uid);
    if (existingIndex !== -1) {
      if (survivalTime > easterEggSettings.bulletHellLeaderboard[existingIndex].survivalTime) {
        easterEggSettings.bulletHellLeaderboard[existingIndex].survivalTime = survivalTime;
        if (name) easterEggSettings.bulletHellLeaderboard[existingIndex].name = name;
      }
    } else {
      easterEggSettings.bulletHellLeaderboard.push({ uid, name: name || 'Unknown', survivalTime });
    }
    easterEggSettings.bulletHellLeaderboard.sort((a, b) => b.survivalTime - a.survivalTime);
    saveEasterEggSettings();
    return res.json({ success: true, leaderboard: easterEggSettings.bulletHellLeaderboard });
  }

  // Handle piggy_run prize claim

  const newTime = typeof timeTaken === 'number' ? timeTaken : Infinity;

  // Check if user already exists
  const existingIndex = easterEggSettings.winners.findIndex(w => (w === uid || (w && w.uid === uid)));
  
  if (existingIndex !== -1) {
    const existing = easterEggSettings.winners[existingIndex];
    const oldTime = (typeof existing === 'object' && typeof existing.timeTaken === 'number') ? existing.timeTaken : Infinity;
    
    // Update if faster, or if they had no time before
    if (newTime < oldTime) {
      if (typeof existing === 'object') {
        existing.timeTaken = newTime;
        if (name) existing.name = name;
      } else {
        easterEggSettings.winners[existingIndex] = { uid, name: name || 'Unknown', timeTaken: newTime };
      }
      saveEasterEggSettings();
    }
  } else {
    // Register new winner
    easterEggSettings.winners.push({ uid, name: name || 'Unknown', timeTaken: newTime });
    saveEasterEggSettings();
  }

  // Sort winners by timeTaken ascending
  easterEggSettings.winners.sort((a, b) => {
    const tA = (typeof a === 'object' && typeof a.timeTaken === 'number') ? a.timeTaken : Infinity;
    const tB = (typeof b === 'object' && typeof b.timeTaken === 'number') ? b.timeTaken : Infinity;
    return tA - tB;
  });
  saveEasterEggSettings(); // Save sorted state just in case

  res.json({ 
    success: true, 
    message: easterEggSettings.message, 
    quota: easterEggSettings.quota,
    leaderboard: easterEggSettings.winners 
  });
});

app.get('/api/admin/easter_egg', (req, res) => {
  const uid = req.query.uid;
  if (!uid || !isTrueSuperAdmin(uid)) {
    return res.status(403).json({ error: 'Permission denied' });
  }
  res.json(easterEggSettings);
});

app.post('/api/admin/easter_egg', express.json(), async (req, res) => {
  const { uid, settings } = req.body;
  if (!uid || !isTrueSuperAdmin(uid)) {
    return res.status(403).json({ error: '只有超級管理員能修改彩蛋設定' });
  }
  
  if (settings) {
    if (typeof settings.enabled === 'boolean') easterEggSettings.enabled = settings.enabled;
    if (typeof settings.message === 'string') easterEggSettings.message = settings.message;
    if (settings.quota !== undefined && settings.quota !== null && settings.quota !== '') {
      const quota = parsePositiveInt(settings.quota, 0);
      if (quota > 0) easterEggSettings.quota = quota;
    }
    if (Array.isArray(settings.winners)) easterEggSettings.winners = settings.winners;
    if (typeof settings.activeGame === 'string') easterEggSettings.activeGame = settings.activeGame;
    if (Array.isArray(settings.bulletHellLeaderboard)) easterEggSettings.bulletHellLeaderboard = settings.bulletHellLeaderboard;
    if (typeof settings.christmasEvent === 'boolean') easterEggSettings.christmasEvent = settings.christmasEvent;
    if (Object.prototype.hasOwnProperty.call(settings, 'evilSantaFirstHit')) {
      easterEggSettings.evilSantaFirstHit = settings.evilSantaFirstHit || null;
    }
    if (Array.isArray(settings.christmasPlayers)) easterEggSettings.christmasPlayers = settings.christmasPlayers;
    if (settings.christmasStock && typeof settings.christmasStock === 'object') {
      const tea = parseInt(settings.christmasStock.tea, 10);
      const grip = parseInt(settings.christmasStock.grip, 10);
      easterEggSettings.christmasStock = {
        tea: Number.isFinite(tea) && tea >= 0 ? tea : easterEggSettings.christmasStock.tea,
        grip: Number.isFinite(grip) && grip >= 0 ? grip : easterEggSettings.christmasStock.grip
      };
    }
    
    try {
      await Promise.race([
        saveEasterEggSettings(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('彩蛋設定寫入逾時')), 8000))
      ]);
    } catch (e) {
      console.error('saveEasterEggSettings failed:', e);
    }
  }
  return res.json({ success: true, quota: easterEggSettings.quota, enabled: easterEggSettings.enabled });
});

function aiAnalysisAccessPayload(uid) {
  const personal = !!(uid && featureSettings.aiAnalysisUsers.includes(uid));
  return {
    allowed: canUseAiAnalysis(uid),
    isPublic: !!featureSettings.aiAnalysisPublic,
    canManage: isSuperAdmin(uid),
    // 跟「是不是超管」分開，大廳預覽一般使用者時才不會把超管本人當成已開放
    listed: personal || aiAnalysisGroupHit(uid),
    userCount: featureSettings.aiAnalysisUsers.length,
    groupCount: featureSettings.aiAnalysisGroups.length
  };
}

// 曾進過大廳的人，加上已經在名單上但近期沒出現的人
function buildAiAnalysisUserOptions() {
  const users = knownLineUsers();
  const selected = new Set(featureSettings.aiAnalysisUsers);
  for (const uid of selected) {
    if (!users[uid]) users[uid] = { displayName: '', pictureUrl: '', lastVisit: 0 };
  }
  const ranked = Object.entries(users).sort((a, b) => (b[1].lastVisit || 0) - (a[1].lastVisit || 0));
  const keep = new Set(selected);
  for (const [uid] of ranked) {
    if (keep.size >= 1200) break;
    keep.add(uid);
  }
  const list = [];
  for (const [uid, info] of ranked) {
    if (!keep.has(uid) || isTrueSuperAdmin(uid)) continue;
    list.push({
      uid,
      name: info.displayName || '',
      pictureUrl: info.pictureUrl || '',
      selected: selected.has(uid)
    });
  }
  list.sort((a, b) => {
    if (a.selected !== b.selected) return a.selected ? -1 : 1;
    return (a.name || a.uid).localeCompare(b.name || b.uid, 'zh-Hant');
  });
  return list;
}

function aiGroupVisitorCount(gid) {
  const viewers = (lobbyVisits[gid] && lobbyVisits[gid].uniqueViewers) || {};
  return Object.keys(viewers).filter((uid) => !isWeakVisitUserId(uid)).length;
}

function buildAiAnalysisGroupOptions() {
  const selected = new Set(featureSettings.aiAnalysisGroups);
  const list = knownGroups()
    .filter((g) => /^[CR][0-9a-f]{32}$/i.test(g.gid))
    .map((g) => ({
      gid: g.gid,
      name: g.name || '',
      memberCount: aiGroupVisitorCount(g.gid),
      selected: selected.has(g.gid)
    }));
  for (const gid of selected) {
    if (!list.some((g) => g.gid === gid)) {
      list.push({ gid, name: '', memberCount: aiGroupVisitorCount(gid), selected: true });
    }
  }
  list.sort((a, b) => {
    if (a.selected !== b.selected) return a.selected ? -1 : 1;
    return (a.name || a.gid).localeCompare(b.name || b.gid, 'zh-Hant');
  });
  return list;
}

// AI 影片分析：未公開時只有超級管理員與指定名單能用
app.get('/api/ai_analysis/access', (req, res) => {
  const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
  res.json(aiAnalysisAccessPayload(uid));
});

app.get('/api/admin/ai_analysis/users', (req, res) => {
  if (!isTrueSuperAdmin(req.query.uid)) {
    return res.status(403).json({ error: '只有超級管理員能管理 AI 影片分析名單' });
  }
  res.json({
    success: true,
    isPublic: !!featureSettings.aiAnalysisPublic,
    userCount: featureSettings.aiAnalysisUsers.length,
    groupCount: featureSettings.aiAnalysisGroups.length,
    users: buildAiAnalysisUserOptions(),
    groups: buildAiAnalysisGroupOptions()
  });
});

app.post('/api/admin/ai_analysis', express.json(), async (req, res) => {
  const { uid } = req.body || {};
  if (!uid || !isTrueSuperAdmin(uid)) {
    return res.status(403).json({ error: '只有超級管理員能變更 AI 影片分析的開放設定' });
  }
  const hasPublic = typeof req.body.isPublic === 'boolean';
  const hasUsers = Array.isArray(req.body.users);
  const hasGroups = Array.isArray(req.body.groups);
  if (!hasPublic && !hasUsers && !hasGroups) {
    return res.status(400).json({ error: '缺少權限設定' });
  }
  if (hasPublic) featureSettings.aiAnalysisPublic = req.body.isPublic;
  if (hasUsers) featureSettings.aiAnalysisUsers = normalizeAiAnalysisUsers(req.body.users);
  if (hasGroups) featureSettings.aiAnalysisGroups = normalizeAiAnalysisGroups(req.body.groups);
  try {
    await Promise.race([
      saveFeatureSettings(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('功能設定寫入逾時')), 8000))
    ]);
  } catch (e) {
    console.error('saveFeatureSettings failed:', e);
  }
  res.json({ success: true, ...aiAnalysisAccessPayload(uid) });
});

function isAiUsageUid(uid) {
  return typeof uid === 'string' && (/^U[0-9a-f]{32}$/i.test(uid) || uid.startsWith('U_SUPER_ADMIN_TEST_ID'));
}

function summarizeAiUsage() {
  const names = knownLineUsers();
  const users = new Map();
  let starts = 0;
  let success = 0;
  let fail = 0;
  let rangeSec = 0;
  let videoSec = 0;
  for (const ev of aiUsage.events || []) {
    if (!ev || !ev.uid) continue;
    if (ev.kind === 'start') {
      starts++;
      rangeSec += Number(ev.rangeSec) || 0;
      videoSec += Number(ev.videoSec) || 0;
    } else if (ev.kind === 'success') success++;
    else if (ev.kind === 'fail') fail++;
    let row = users.get(ev.uid);
    if (!row) {
      row = {
        uid: ev.uid,
        name: (names[ev.uid] && names[ev.uid].displayName) || ev.name || '',
        pictureUrl: (names[ev.uid] && names[ev.uid].pictureUrl) || '',
        uses: 0,
        success: 0,
        fail: 0,
        rangeSec: 0,
        videoSec: 0,
        device: '',
        gpu: '',
        gpuClass: '',
        lastAt: 0
      };
      users.set(ev.uid, row);
    }
    if (ev.name && !row.name) row.name = ev.name;
    if (ev.kind === 'start') {
      row.uses++;
      row.rangeSec += Number(ev.rangeSec) || 0;
      row.videoSec += Number(ev.videoSec) || 0;
    } else if (ev.kind === 'success') row.success++;
    else if (ev.kind === 'fail') row.fail++;
    if ((ev.at || 0) >= row.lastAt) {
      row.lastAt = ev.at || 0;
      if (ev.device) row.device = ev.device;
      if (ev.gpu) row.gpu = ev.gpu;
      if (ev.gpuClass) row.gpuClass = ev.gpuClass;
    }
  }
  const list = [...users.values()].sort((a, b) => b.lastAt - a.lastAt);
  return { starts, successCount: success, failCount: fail, rangeSec, videoSec, users: list };
}

app.post('/api/ai_analysis/usage', express.json({ limit: '8kb' }), async (req, res) => {
  const body = req.body || {};
  const uid = typeof body.uid === 'string' ? body.uid.trim() : '';
  if (!isAiUsageUid(uid) || isWeakVisitUserId(uid) || !canUseAiAnalysis(uid)) {
    return res.status(403).json({ error: '沒有紀錄權限' });
  }
  const kind = body.kind === 'success' || body.kind === 'fail' ? body.kind : 'start';
  const now = Date.now();
  const last = [...(aiUsage.events || [])].reverse().find((ev) => ev && ev.uid === uid && ev.kind === kind);
  if (last && now - last.at < 4000) return res.json({ success: true, skipped: true });
  const names = knownLineUsers();
  aiUsage.events.push({
    at: now,
    uid,
    name: (names[uid] && names[uid].displayName) || '',
    kind,
    videoSec: Math.max(0, Math.min(86400, Math.round(Number(body.videoSec) || 0))),
    rangeSec: Math.max(0, Math.min(86400, Math.round(Number(body.rangeSec) || 0))),
    device: body.device === 'phone' ? 'phone' : 'pc',
    gpu: String(body.gpu || '').slice(0, 80),
    gpuClass: String(body.gpuClass || '').slice(0, 12),
    fps: Math.max(1, Math.min(30, Math.round(Number(body.fps) || 0))),
    side: ['near', 'far', 'both'].includes(body.side) ? body.side : 'both',
    shuttle: !!body.shuttle,
    error: kind === 'fail' ? String(body.error || '').slice(0, 160) : ''
  });
  res.json({ success: true });
  saveAiUsage().catch((e) => console.error('saveAiUsage failed:', e));
});

app.get('/api/admin/ai_usage', (req, res) => {
  if (!isTrueSuperAdmin(req.query.uid)) {
    return res.status(403).json({ error: '只有超級管理員能查看 AI 使用紀錄' });
  }
  res.json({ success: true, ...summarizeAiUsage() });
});

// ---------- 群組管理員設定（超級管理員專用） ----------

function knownLineUsers() {
  const users = {};
  for (const stats of Object.values(lobbyVisits || {})) {
    for (const [userId, info] of Object.entries((stats && stats.uniqueViewers) || {})) {
      if (!info || !info.displayName || isWeakVisitUserId(userId)) continue;
      const prev = users[userId];
      if (!prev || (info.lastVisit || 0) > (prev.lastVisit || 0)) {
        users[userId] = { displayName: info.displayName, pictureUrl: info.pictureUrl || (prev && prev.pictureUrl) || '', lastVisit: info.lastVisit || 0 };
      }
    }
  }
  return users;
}

function knownGroups() {
  const gids = new Set([...Object.values(groupCodes), ...Object.keys(groupAdmins), ...Object.keys(groupSettings)]);
  return [...gids]
    .filter((g) => typeof g === 'string' && /^[CR]/.test(g))
    .map((g) => ({
      gid: g,
      name: (groupSettings[g] && groupSettings[g].groupName) || '',
      codes: Object.keys(groupCodes).filter((c) => groupCodes[c] === g)
    }))
    .sort((a, b) => (a.name || a.gid).localeCompare(b.name || b.gid, 'zh-Hant'));
}

function rosterSourceLabel(key, users) {
  if (/^[CR]/.test(key)) return '群組：' + ((groupSettings[key] && groupSettings[key].groupName) || key.slice(0, 8));
  if (users[key]) return '個人：' + users[key].displayName;
  return key === 'default' ? '大廳' : '個人：' + key.slice(0, 8) + '…';
}

function buildGroupAdminOverview() {
  const users = knownLineUsers();
  const adminUids = new Set(Object.keys(adminPermissions));
  for (const g of Object.keys(groupAdmins)) for (const u of groupAdmins[g]) adminUids.add(u);
  const admins = [...adminUids].filter((u) => !isTrueSuperAdmin(u)).map((u) => {
    const groups = getAdminGroupIds(u);
    const perm = adminPermissions[u] || {};
    return {
      uid: u,
      name: (users[u] && users[u].displayName) || perm.name || '',
      pictureUrl: (users[u] && users[u].pictureUrl) || '',
      groups,
      templates: Array.isArray(perm.templates) ? perm.templates : null,
      visibleTemplates: Object.keys(collectRosterTemplates(u, groups[0] || ''))
    };
  }).sort((a, b) => (a.name || a.uid).localeCompare(b.name || b.uid, 'zh-Hant'));
  return {
    admins,
    groups: knownGroups(),
    templates: listAllRosterTemplates().map((t) => ({ name: t.name, sources: [...new Set(t.sources.map((k) => rosterSourceLabel(k, users)))] })),
    users: Object.entries(users)
      .sort((a, b) => (b[1].lastVisit || 0) - (a[1].lastVisit || 0))
      .slice(0, 500)
      .map(([userId, info]) => ({ uid: userId, name: info.displayName, pictureUrl: info.pictureUrl }))
  };
}

async function saveGroupAdminSettings() {
  try {
    await Promise.race([
      Promise.all([saveAdmins(), saveAdminPermissions()]),
      new Promise((_, reject) => setTimeout(() => reject(new Error('群組管理員設定寫入逾時')), 8000))
    ]);
  } catch (e) {
    console.error('saveGroupAdminSettings failed:', e);
  }
}

app.get('/api/admin/group_admins', (req, res) => {
  if (!isTrueSuperAdmin(req.query.uid)) {
    return res.status(403).json({ error: '只有超級管理員能管理群組管理員' });
  }
  res.json({ success: true, ...buildGroupAdminOverview() });
});

app.post('/api/admin/group_admins', express.json(), async (req, res) => {
  const { uid, target, name } = req.body || {};
  if (!isTrueSuperAdmin(uid)) {
    return res.status(403).json({ error: '只有超級管理員能管理群組管理員' });
  }
  if (typeof target !== 'string' || !/^U[0-9a-f]{32}$/i.test(target)) {
    return res.status(400).json({ error: 'LINE 使用者 ID 格式不正確（應為 U 開頭加 32 碼）' });
  }
  if (isTrueSuperAdmin(target)) {
    return res.status(400).json({ error: '這位已經是超級管理員，本來就有全部權限' });
  }
  const groups = Array.isArray(req.body.groups) ? req.body.groups : null;
  const templates = Array.isArray(req.body.templates) ? req.body.templates.filter((n) => typeof n === 'string') : null;
  if (!groups || !templates) {
    return res.status(400).json({ error: '缺少群組或名單設定' });
  }
  const valid = new Set(knownGroups().map((g) => g.gid));
  for (const g of Object.keys(groupAdmins)) {
    if (!groups.includes(g)) groupAdmins[g].delete(target);
  }
  for (const g of groups) {
    if (!valid.has(g)) continue;
    if (!groupAdmins[g]) groupAdmins[g] = new Set();
    groupAdmins[g].add(target);
  }
  const prev = adminPermissions[target] || {};
  adminPermissions[target] = {
    ...prev,
    templates: [...new Set(templates)],
    name: (typeof name === 'string' && name.trim()) ? name.trim().slice(0, 50) : (prev.name || ''),
    updatedAt: Date.now()
  };
  await saveGroupAdminSettings();
  res.json({ success: true, ...buildGroupAdminOverview() });
});

app.post('/api/admin/group_admins/remove', express.json(), async (req, res) => {
  const { uid, target } = req.body || {};
  if (!isTrueSuperAdmin(uid)) {
    return res.status(403).json({ error: '只有超級管理員能管理群組管理員' });
  }
  if (typeof target !== 'string' || !target) {
    return res.status(400).json({ error: '未指定要移除的群組管理員' });
  }
  for (const g of Object.keys(groupAdmins)) groupAdmins[g].delete(target);
  delete adminPermissions[target];
  await saveGroupAdminSettings();
  res.json({ success: true, ...buildGroupAdminOverview() });
});
// ------------------

let globalRoom = {
  activeGame: null, // 'lottery' or 'survival'
  status: 'closed'
};

// --- Lottery Sphere Logic ---
let lotteryRoom = {
  status: 'idle', // idle, ready, drawing, ended
  pool: [], // array of names
  drawn: [], // array of drawn names in order
  assigneeUid: null, // uid of the person allowed to draw
  drawCount: 1 // how many to draw
};

// --- Multiplayer Party Game Logic ---
let partyRoom = {
  status: 'idle', // idle, lobby, playing, ended
  winCondition: { type: 'time', value: 15 },
  players: {}, // socket.id -> { uid, name, x, y, alive }
  startTime: 0
};

let partyTimeTimeout = null;
let partyBulletInterval = null;

function endPartyGame(winners) {
  partyRoom.status = 'ended';
  if (partyTimeTimeout) clearTimeout(partyTimeTimeout);
  if (partyBulletInterval) clearInterval(partyBulletInterval);
  
  if (!easterEggSettings.bulletHellLeaderboard) easterEggSettings.bulletHellLeaderboard = [];
  
  const elapsed = parseFloat(((Date.now() - partyRoom.startTime) / 1000).toFixed(2));
  
  winners.forEach(w => {
    const existing = easterEggSettings.bulletHellLeaderboard.find(x => x.uid === w.uid);
    if (existing) {
      if (elapsed > existing.survivalTime) {
        existing.survivalTime = elapsed;
        existing.name = w.name;
      }
    } else {
      easterEggSettings.bulletHellLeaderboard.push({ uid: w.uid, name: w.name, survivalTime: elapsed });
    }
  });
  
  easterEggSettings.bulletHellLeaderboard.sort((a, b) => b.survivalTime - a.survivalTime);
  saveEasterEggSettings();
  
  io.emit('party_ended', { winners, leaderboard: easterEggSettings.bulletHellLeaderboard, elapsed });
}

function checkWinCondition() {
  if (partyRoom.status !== 'playing') return;
  const alivePlayers = Object.values(partyRoom.players).filter(p => p.alive);
  
  if (partyRoom.winCondition.type === 'last_man_standing') {
    if (alivePlayers.length <= partyRoom.winCondition.value) {
      endPartyGame(alivePlayers);
    }
  } else if (partyRoom.winCondition.type === 'time') {
    if (alivePlayers.length === 0) {
      endPartyGame([]);
    }
  }
}

io.on('connection', (socket) => {
  // Send current states to newly connected client
  socket.emit('global_room_state', globalRoom);
  socket.emit('party_state', partyRoom);
  socket.emit('lottery_state', lotteryRoom);
  socket.emit('pinball_state', pinballRoom);

  socket.on('group_buy_get', ({ gid }) => {
    socket.emit('group_buy_state', { gid, data: getGroupBuyInfo(gid) });
  });

  socket.on('group_buy_toggle', async ({ gid, uid, active }) => {
    const isAdmin = isSuperAdmin(uid) || isGroupAdmin(uid, gid);
    if (!isAdmin) return;
    const info = getGroupBuyInfo(gid);
    info.active = typeof active === 'boolean' ? active : !info.active;
    await saveGroupBuyStorage();
    io.emit('group_buy_state_updated', { gid, data: info });
    notifySSEClients(gid);
  });

  
    socket.on('pinball_push_ball', (data) => {
      pinballPhysics.pushBall(data.name, data.dir);
    });
    socket.on('pinball_apply_force', (data) => {
      pinballPhysics.applyForce(data.name, data.fx, data.fy);
      socket.broadcast.emit('pinball_apply_force', data);
    });
    socket.on('pinball_ball_moved', (data) => {
      const { name, x, y } = data;
      if (name && typeof x === 'number' && typeof y === 'number') {
        if (!pinballRoom.positions) pinballRoom.positions = {};
        pinballRoom.positions[name] = { x, y };
        pinballPhysics.setBallPosition(name, x, y);
        socket.broadcast.emit('pinball_ball_moved', { name, x, y });
      }
    });
    socket.on('pinball_move_ball', (data) => {
      const { name, x, y } = data;
      if (name && typeof x === 'number' && typeof y === 'number') {
        if (!pinballRoom.positions) pinballRoom.positions = {};
        pinballRoom.positions[name] = { x, y };
        pinballPhysics.setBallPosition(name, x, y);
        socket.broadcast.emit('pinball_ball_moved', { name, x, y });
      }
    });
  socket.on('pinball_host_sync', (data) => {
    if (!pinballRoom.hostSocketId || socket.id === pinballRoom.hostSocketId) {
      pinballRoom.hostSocketId = socket.id;
      socket.broadcast.emit('pinball_host_sync', data);
    }
  });

  socket.on('join_lottery', (data) => {
    if (lotteryRoom.status === 'lobby') {
      const { name } = data;
      if (name && !lotteryRoom.pool.includes(name)) {
        lotteryRoom.pool.push(name);
        io.emit('lottery_state', lotteryRoom);
      }
    }
  });

  socket.on('join_pinball_bulk', (data) => {
    if (pinballRoom.status === 'lobby') {
      const { names } = data;
      if (Array.isArray(names)) {
        let added = false;
        names.forEach(name => {
          if (name && !pinballRoom.pool.includes(name)) {
            pinballRoom.pool.push(name);
            added = true;
          }
        });
        if (added) io.emit('pinball_state', pinballRoom);
      }
    }
  });
  
  socket.on('join_pinball', (data) => {
    console.log('[DEBUG] join_pinball event received:', data, 'status:', pinballRoom.status);
    if (pinballRoom.status === 'lobby') {
      const { name } = data;
      if (name && !pinballRoom.pool.includes(name)) {
        console.log('[DEBUG] joining pinball pool:', name);
        pinballRoom.pool.push(name);
        io.emit('pinball_state', pinballRoom);
      } else {
        console.log('[DEBUG] failed to join pool. name:', name, 'already_in_pool:', pinballRoom.pool.includes(name));
      }
    }
  });

  socket.on('lottery_perform_draw', (data) => {
    if (lotteryRoom.status === 'ready' && lotteryRoom.assigneeUid === data.uid) {
      lotteryRoom.status = 'drawing';
      io.emit('lottery_draw_started', {
         force: data.force,
         dirX: data.dirX,
         dirY: data.dirY,
         count: lotteryRoom.drawCount
      });
    }
  });

  socket.on('lottery_result_computed', (data) => {
    if (lotteryRoom.status === 'drawing' && lotteryRoom.assigneeUid === data.uid) {
      if (Array.isArray(data.drawnNames)) {
        data.drawnNames.forEach(n => {
          if (!lotteryRoom.drawn.includes(n) && lotteryRoom.pool.includes(n)) {
            lotteryRoom.drawn.push(n);
          }
        });
      }
      // Stay in 'ready' so admin can assign again for sequential drawing
      lotteryRoom.status = 'ready';
      lotteryRoom.assigneeUid = null;
      io.emit('lottery_state', lotteryRoom);
    }
  });

  socket.on('join_party', (data) => {
    if (partyRoom.status === 'idle') return;
    const { uid, name, icon, x, y } = data;
    partyRoom.players[socket.id] = { uid, name, icon: icon || '🐷', x: x || -100, y: y || -100, alive: true, id: socket.id, lives: 3, invincibleUntil: 0 };
    socket.emit('party_state', partyRoom);
    socket.broadcast.emit('player_joined', partyRoom.players[socket.id]);
  });

  socket.on('request_party_state', () => {
    socket.emit('party_state', partyRoom);
  });

  socket.on('player_move', (data) => {
    if (partyRoom.players[socket.id] && partyRoom.players[socket.id].alive) {
      partyRoom.players[socket.id].x = data.x;
      partyRoom.players[socket.id].y = data.y;
      socket.broadcast.emit('player_moved', { id: socket.id, x: data.x, y: data.y });
    }
  });

  socket.on('player_hit', () => {
    const p = partyRoom.players[socket.id];
    if (partyRoom.status === 'playing' && p && p.alive) {
      if (Date.now() < p.invincibleUntil) return; // Invincible!
      
      p.lives--;
      if (p.lives <= 0) {
        p.alive = false;
        io.emit('player_died', { id: socket.id });
        checkWinCondition();
      } else {
        p.invincibleUntil = Date.now() + 2000; // 2 seconds i-frames after hit
        io.emit('player_damaged', { id: socket.id, lives: p.lives });
      }
    }
  });
  
  socket.on('player_collect', (data) => {
    const p = partyRoom.players[socket.id];
    if (partyRoom.status === 'playing' && p && p.alive) {
      if (data.type === 'heart') {
        if (p.lives < 3) p.lives++;
        io.emit('player_healed', { id: socket.id, lives: p.lives, itemId: data.itemId });
      } else if (data.type === 'star') {
        p.invincibleUntil = Date.now() + 5000; // 5 seconds invincibility
        io.emit('player_invincible', { id: socket.id, itemId: data.itemId });
      }
    }
  });

  socket.on('destroy_wall', (data) => {
    const p = partyRoom.players[socket.id];
    if (partyRoom.status === 'playing' && p && p.alive) {
      if (Date.now() < p.invincibleUntil) {
        io.emit('wall_destroyed', { wallId: data.wallId });
      }
    }
  });

  socket.on('disconnect', () => {
    if (partyRoom.players[socket.id]) {
      delete partyRoom.players[socket.id];
      io.emit('player_left', { id: socket.id });
      if (partyRoom.status === 'playing') checkWinCondition();
    }
  });
});

app.post('/api/admin/room/open', express.json(), (req, res) => {
  const { uid, gameType } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  globalRoom.status = 'open';
  globalRoom.activeGame = gameType; // 'lottery' | 'survival' | 'pinball'
  
  if (gameType === 'lottery') {
    lotteryRoom.status = 'lobby';
    lotteryRoom.pool = [];
    lotteryRoom.drawn = [];
    lotteryRoom.assigneeUid = null;
    lotteryRoom.drawCount = 1;
    
    partyRoom.status = 'idle';
    pinballRoom.status = 'idle';
  } else if (gameType === 'survival') {
    partyRoom.status = 'lobby';
    partyRoom.players = {};
    
    lotteryRoom.status = 'idle';
    pinballRoom.status = 'idle';
  } else if (gameType === 'pinball' || gameType === 'pinball_uphill') {
    globalRoom.activeGame = 'pinball';
    pinballRoom.mode = (gameType === 'pinball_uphill' || req.body.mode === 'uphill') ? 'uphill' : 'downhill';
    pinballRoom.status = 'lobby';
    pinballRoom.pool = [];
    pinballRoom.finished = [];
    pinballRoom.scores = {};
    pinballRoom.positions = {};
    
    lotteryRoom.status = 'idle';
    partyRoom.status = 'idle';
  }
  
  io.emit('global_room_state', globalRoom);
  io.emit('lottery_state', lotteryRoom);
  io.emit('party_state', partyRoom);
  io.emit('pinball_state', pinballRoom);
  
  res.json({ success: true, globalRoom });
});

app.post('/api/admin/room/close', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  globalRoom.status = 'closed';
  globalRoom.activeGame = null;
  lotteryRoom.status = 'idle';
  partyRoom.status = 'idle';
  pinballRoom.status = 'idle';
  
  io.emit('global_room_state', globalRoom);
  io.emit('lottery_state', lotteryRoom);
  io.emit('party_state', partyRoom);
  io.emit('pinball_state', pinballRoom);
  
  res.json({ success: true });
});

app.post('/api/admin/party/start', express.json(), (req, res) => {
  const { uid, winCondition } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  partyRoom.winCondition = winCondition || { type: 'time', value: 15 };
  io.emit('party_state', partyRoom);
  res.json({ success: true, partyRoom });
});

// --- Pinball Endpoints ---
// Item select/place endpoints removed (feature disabled for now)

app.post('/api/admin/pinball/sync-pool', express.json(), (req, res) => {
  const { uid, pool } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  pinballRoom.pool = pool || [];
  io.emit('pinball_state', pinballRoom);
  res.json({ success: true, pinballRoom });
});

app.post('/api/pinball/set-color', express.json(), (req, res) => {
    const { name, color, style } = req.body;
    if (!name || !color) return res.status(400).json({ error: 'Missing name or color' });
    if (!pinballRoom.colors) pinballRoom.colors = {};
    if (!pinballRoom.styles) pinballRoom.styles = {};
    pinballRoom.colors[name] = color;
    if (style) pinballRoom.styles[name] = style;
    io.emit('pinball_state', pinballRoom);
    res.json({ success: true, color, style });
  });

app.post('/api/admin/pinball/add-player', express.json(), (req, res) => {
  const { uid, name } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  if (!name || name.trim() === '') return res.status(400).json({ error: 'Name cannot be empty' });
  
  if (!pinballRoom.pool.includes(name.trim())) {
    pinballRoom.pool.push(name.trim());
    if (pinballRoom.status === 'instruction' || pinballRoom.status === 'playing') {
      pinballPhysics.addBall(name.trim());
    }
    io.emit('pinball_state', pinballRoom);
  }
  res.json({ success: true, pinballRoom });
});

app.post('/api/admin/pinball/start-sequence', express.json(), (req, res) => {
  const { uid, winnerLimit, allowControls, socketId, mode } = req.body;
  pinballRoom.mode = mode || 'downhill';
  pinballRoom.allowControls = (pinballRoom.mode === 'uphill') ? true : (allowControls !== false);
  pinballRoom.hostSocketId = socketId || null;
  pinballRoom.hostUid = uid || null;

  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  pinballRoom.winnerLimit = winnerLimit || 3;
  pinballRoom.finished = [];
  pinballRoom.seed = Math.floor(Math.random() * 1000000);
  pinballPhysics.initServerEngine(pinballRoom.pool, pinballRoom.seed, {
    mode: pinballRoom.mode,
    initialPositions: pinballRoom.positions || {},
    onFinish: (name) => {
      handlePinballFinish(name);
    }
  });
  pinballPhysics.setIo(io);

  pinballRoom.status = 'instruction';
  pinballRoom.statusEndTime = Date.now() + 5000;
  io.emit('pinball_state', pinballRoom);
  
  setTimeout(() => {
    if (pinballRoom.status !== 'instruction') {
      pinballPhysics.stopEngine();
      return; 
    }
    pinballRoom.status = 'playing';
    pinballRoom.statusEndTime = null;
    pinballRoom.startTime = Date.now() + 5000; // 5s track countdown
    io.emit('pinball_state', pinballRoom);
    
    // Scatter balls lightly during countdown if needed
    if (typeof pinballPhysics.scatterBallsOnFive === 'function') {
      pinballPhysics.scatterBallsOnFive();
    }
    
    setTimeout(() => {
      if (pinballRoom.status === 'playing') {
        pinballPhysics.startRace(io);
      }
    }, 5000);
  }, 5000);
  
  res.json({ success: true, pinballRoom });
});

app.post('/api/admin/pinball/stop', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  pinballRoom.status = 'lobby';
  pinballRoom.hostSocketId = null;
  pinballPhysics.stopEngine();
  io.emit('pinball_state', pinballRoom);
  res.json({ success: true });
});

app.post('/api/admin/pinball/reset', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  pinballRoom.status = 'lobby';
  pinballRoom.hostSocketId = null;
  pinballRoom.round = (pinballRoom.round || 1) + 1; // Increment round
  pinballRoom.seed = Math.floor(Math.random() * 1000000); // Generate new track
  pinballRoom.finished = [];
  pinballRoom.positions = {};
  
  pinballPhysics.stopEngine();
  io.emit('pinball_state', pinballRoom);
  res.json({ success: true });
});

app.post('/api/pinball/finish', express.json(), (req, res) => {
  const { name, socketId } = req.body;
  if (pinballRoom.hostSocketId && socketId && socketId !== pinballRoom.hostSocketId) {
    return res.json({ success: false, error: 'Not designated host' });
  }
  if (pinballRoom.status === 'playing' && !pinballRoom.finished.includes(name)) {
    pinballRoom.finished.push(name);
    
    // Calculate and assign points
    const rank = pinballRoom.finished.length;
    let points = 0;
    if (rank === 1) points = 7;
    else if (rank === 2) points = 5;
    else if (rank === 3) points = 3;
    else if (rank >= 4 && rank <= 10) points = 2;
    else if (rank >= 11 && rank <= 20) points = 1;
    
    if (!pinballRoom.scores) pinballRoom.scores = {};
    if (!pinballRoom.scores[name]) pinballRoom.scores[name] = 0;
    pinballRoom.scores[name] += points;

    // Safety Fallback: 60s after 1st place finishes (in case a ball is permanently stuck)
    if (rank === 1) {
      if (global.pinballEndTimer) clearTimeout(global.pinballEndTimer);
      global.pinballEndTimer = setTimeout(() => {
        if (pinballRoom.status === 'playing') {
          pinballRoom.status = 'finished';
          io.emit('pinball_state', pinballRoom);
        }
      }, 60000);
    }

    if (pinballRoom.finished.length >= pinballRoom.pool.length) {
      if (global.pinballEndTimer) clearTimeout(global.pinballEndTimer);
      pinballRoom.status = 'finished';
    }

    io.emit('pinball_state', pinballRoom);
  }
  res.json({ success: true });
});

app.post('/api/admin/pinball/next-round', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  // Do NOT exclude winners. Keep pool intact for multi-round scoring.
  pinballRoom.status = 'lobby';
  pinballRoom.round = (pinballRoom.round || 1) + 1; // Increment round
  pinballRoom.seed = Math.floor(Math.random() * 1000000); // Generate new track
  pinballRoom.finished = [];
  
  io.emit('pinball_state', pinballRoom);
  res.json({ success: true });
});

// Admin bumps the table to unstick balls
app.post('/api/admin/pinball/shake', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  io.emit('pinball_shake');
  res.json({ success: true });
});

app.post('/api/admin/lottery/setup', express.json(), (req, res) => {
  const { uid, pool } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  lotteryRoom.status = 'lobby';
  lotteryRoom.pool = pool || []; // Admin can still pass initial pool
  lotteryRoom.drawn = [];
  lotteryRoom.assigneeUid = null;
  lotteryRoom.drawCount = 1;
  io.emit('lottery_state', lotteryRoom);
  res.json({ success: true, lotteryRoom });
});

// Update pool only (no reset of status/drawn)
app.post('/api/admin/lottery/update-pool', express.json(), (req, res) => {
  const { uid, pool } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  lotteryRoom.pool = pool || [];
  io.emit('lottery_state', lotteryRoom);
  res.json({ success: true, lotteryRoom });
});

app.post('/api/admin/lottery/reset', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  lotteryRoom.status = 'idle';
  lotteryRoom.pool = [];
  lotteryRoom.drawn = [];
  lotteryRoom.assigneeUid = null;
  io.emit('lottery_state', lotteryRoom);
  res.json({ success: true, lotteryRoom });
});

app.post('/api/admin/lottery/assign', express.json(), (req, res) => {
  const { uid, assigneeUid, drawCount } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  if (lotteryRoom.status !== 'ready' && lotteryRoom.status !== 'lobby') return res.status(400).json({ error: 'Lottery not ready or lobby' });
  
  lotteryRoom.status = 'ready';
  lotteryRoom.assigneeUid = assigneeUid;
  lotteryRoom.drawCount = parseInt(drawCount) || 1;
  io.emit('lottery_state', lotteryRoom);
  res.json({ success: true, lotteryRoom });
});

app.post('/api/admin/lottery/close', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  lotteryRoom.status = 'idle';
  io.emit('lottery_state', lotteryRoom);
  res.json({ success: true });
});

app.post('/api/admin/party/play', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  if (partyRoom.status !== 'lobby' && partyRoom.status !== 'ended') {
    return res.status(400).json({ error: 'Wrong state' });
  }
  
  partyRoom.status = 'playing';
  partyRoom.startTime = Date.now();
  Object.values(partyRoom.players).forEach(p => p.alive = true);
  
  io.emit('party_play', { startTime: partyRoom.startTime });
  
  if (partyBulletInterval) clearInterval(partyBulletInterval);
  let spawnRate = 1000;
  let lastSpawn = Date.now();
  let lastWallSpawn = Date.now();
  let lastHeartSpawn = Date.now();
  let lastStarSpawn = Date.now();
  
  partyBulletInterval = setInterval(() => {
    if (partyRoom.status !== 'playing') {
      clearInterval(partyBulletInterval);
      return;
    }
    const now = Date.now();
    const elapsed = now - partyRoom.startTime;
    spawnRate = Math.max(200, 1000 - (elapsed / 1000) * 20);
    
    // Spawn Bullet
    if (now - lastSpawn > spawnRate) {
      const spawnCount = 1 + Math.floor(elapsed / 10000);
      
      for (let i = 0; i < spawnCount; i++) {
        let startX, startY, targetX, targetY;
        
        if (elapsed <= 10000) {
          startX = Math.random(); startY = -0.1;
          targetX = Math.random(); targetY = 1.1;
        } else {
          const side = Math.floor(Math.random() * 4);
          if (side === 0) { startX = Math.random(); startY = -0.1; }
          else if (side === 1) { startX = 1.1; startY = Math.random(); }
          else if (side === 2) { startX = Math.random(); startY = 1.1; }
          else { startX = -0.1; startY = Math.random(); }
          
          if (elapsed > 10000) {
            // Targeted attack
            const alivePlayers = Object.values(partyRoom.players).filter(p => p.alive);
            if (alivePlayers.length > 0) {
              const target = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
              targetX = target.x >= 0 ? target.x : Math.random();
              targetY = target.y >= 0 ? target.y : Math.random();
            } else {
              targetX = Math.random(); targetY = Math.random();
            }
          } else {
            // Random target
            if (side === 0) { targetX = Math.random(); targetY = 1.1; }
            else if (side === 1) { targetX = -0.1; targetY = Math.random(); }
            else if (side === 2) { targetX = Math.random(); targetY = -0.1; }
            else { targetX = 1.1; targetY = Math.random(); }
          }
        }
        
        io.emit('spawn_bullet', {
          id: Math.random().toString(36).substring(2, 9),
          startX, startY, targetX, targetY,
          speedMultiplier: 0.7 + (elapsed / 1000) * 0.04
        });
      }
      lastSpawn = now;
    }
    
    // Spawn Wall (every 10s)
    if (now - lastWallSpawn > 10000) {
      io.emit('spawn_wall', {
        id: Math.random().toString(36).substring(2, 9),
        x: Math.random() * 0.8 + 0.1, // 10% to 90%
        y: Math.random() * 0.5 + 0.2, // 20% to 70% height
        width: Math.random() * 0.2 + 0.1, // 10% to 30% screen width
        height: Math.random() * 0.05 + 0.02 // thin walls
      });
      lastWallSpawn = now;
    }
    
    // Spawn Hearts (every 15s)
    if (now - lastHeartSpawn > 15000) {
      const aliveCount = Object.values(partyRoom.players).filter(p => p.alive).length;
      if (aliveCount > 0) {
        const heartCount = Math.ceil(aliveCount / 2);
        for (let i = 0; i < heartCount; i++) {
          io.emit('spawn_item', {
            type: 'heart',
            id: Math.random().toString(36).substring(2, 9),
            x: Math.random() * 0.8 + 0.1,
            y: Math.random() * 0.8 + 0.1
          });
        }
      }
      lastHeartSpawn = now;
    }
    
    // Spawn Star (every 20s)
    if (now - lastStarSpawn > 20000) {
      io.emit('spawn_item', {
        type: 'star',
        id: Math.random().toString(36).substring(2, 9),
        x: Math.random() * 0.8 + 0.1,
        y: Math.random() * 0.8 + 0.1
      });
      lastStarSpawn = now;
    }
  }, 100);
  
  if (partyRoom.winCondition.type === 'time') {
    partyTimeTimeout = setTimeout(() => {
      if (partyRoom.status === 'playing') {
        const alivePlayers = Object.values(partyRoom.players).filter(p => p.alive);
        endPartyGame(alivePlayers);
      }
    }, partyRoom.winCondition.value * 1000);
  }
  
  res.json({ success: true });
});

app.post('/api/admin/party/stop', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  partyRoom.status = 'idle';
  partyRoom.players = {};
  if (partyTimeTimeout) clearTimeout(partyTimeTimeout);
  if (partyBulletInterval) clearInterval(partyBulletInterval);
  io.emit('party_state', partyRoom);
  res.json({ success: true });
});

app.post('/api/admin/party/next-round', express.json(), (req, res) => {
  const { uid } = req.body;
  if (!uid || !isSuperAdmin(uid)) return res.status(403).json({ error: 'Permission denied' });
  
  partyRoom.status = 'lobby';
  Object.values(partyRoom.players).forEach(p => {
    p.alive = true;
    p.ready = false;
  });
  
  if (partyTimeTimeout) clearTimeout(partyTimeTimeout);
  if (partyBulletInterval) clearInterval(partyBulletInterval);
  io.emit('party_state', partyRoom);
  res.json({ success: true });
});

// 處理 LIFF 前端傳來的報名或取消請求
app.post('/api/action', express.json(), async (req, res) => {
  const originalJson = res.json;
  res.json = function(body) {
    if (body && body.success) {
      if (body.gameId && games[body.gameId]) {
        notifySSEClients(games[body.gameId]);
      } else if (body.game) {
        notifySSEClients(body.game);
      } else if (req.body && req.body.gid) {
        notifySSEClients(req.body.gid);
      }
    }
    return originalJson.call(this, body);
  };

  try {
    const { gid, gameId, uid, name, level, action, count, text, pushToAll, operatorName, clientSupportsLiffSendMessage } = req.body;
    const targetUid = (typeof req.body.targetUid === 'string' && req.body.targetUid) ? req.body.targetUid : '';
    
    const targetGameGid = (gameId && games[gameId]) ? games[gameId].gid : gid;
    const isSuperAdminUser = isTrueSuperAdmin(uid);
    let isAdmin = isSuperAdminUser;
    
    if (!isAdmin) {
      if (gameId && games[gameId] && games[gameId].targetGids && games[gameId].targetGids.length > 0) {
        isAdmin = games[gameId].targetGids.some(g => isGroupAdmin(uid, g));
      } else {
        isAdmin = isGroupAdmin(uid, targetGameGid);
      }
    }
    
    // 儲存要讓前端觸發的訊息
    let triggerBumpMsg = null;
    
    if (action === 'createGame') {
      const { title, date, dateIso, time, loc, fee, limit, backupLimit, note, tag, publish, reminder, initialListStr, targetGid, targetGids } = req.body;
      const requestedGids = (Array.isArray(targetGids) && targetGids.length > 0) ? targetGids : [targetGid || gid];
      if (!isSuperAdminUser && !requestedGids.every((g) => g && isGroupAdmin(uid, g))) {
        return res.status(403).json({ error: '只能在超級管理員指定給你的群組開團' });
      }
      const actualGid = (targetGids && targetGids.length > 0) ? targetGids[0] : (targetGid || gid);
      
      const newGameId = Date.now().toString() + Math.floor(Math.random()*1000);
      
      // 定時發布與提醒都會用到推播額度，只保留給超級管理員
      let pPublish = null;
      if (publish && isSuperAdminUser) pPublish = futureTaipeiTime(publish);
      
      let pReminder = null;
      if (reminder && isSuperAdminUser) pReminder = futureTaipeiTime(reminder);
      
      let initialLists = [];
      let currentInitialList = [];
      let initialLevelMap = {};
      let initialPaidMap = {};
      let initialUidMap = {};
      
      if (initialListStr) {
          // Split by newlines only (names may contain spaces)
          const rawList = initialListStr.split(/\n/).map(n => n.trim()).filter(Boolean);
          rawList.forEach(orig => {
            if (orig === '---SEPARATOR---') {
              initialLists.push(currentInitialList);
              currentInitialList = [];
              return;
            }
            let n = orig;
            let isPaid = false;
            // Strip paid suffix
            if (n.endsWith('$') || n.endsWith('＄') || n.endsWith('(已繳費)') || n.endsWith('（已繳費）')) {
                isPaid = true;
                n = n.replace(/[$＄]$/, '').replace(/\(已繳費\)$/, '').replace(/（已繳費）$/, '');
            }
            // Extract UUID from [Uxxxxx] or (Uxxxxx) brackets first
            let uuid = '';
            const uuidMatch = n.match(/\[([A-Za-z0-9]+)\]/) || n.match(/[\uff08(](U[A-Za-z0-9]{32})[)\uff09]/);
            if (uuidMatch) {
                uuid = uuidMatch[1];
                n = n.replace(/\[[A-Za-z0-9]+\]/, '').replace(/[\uff08(]U[A-Za-z0-9]{32}[)\uff09]/, '').trim();
            }
            // Extract level/note from (...) parens
            let lvl = '';
            const lvlMatch = n.match(/^(.*?)[\uff08(](.*?)[)\uff09]$/);
            if (lvlMatch) {
                n = lvlMatch[1].trim();
                lvl = lvlMatch[2].trim();
            }
            // Discard level if it is a UID
            if (/^U[A-Za-z0-9]{32}$/.test(lvl)) {
                if (!uuid) uuid = lvl;
                lvl = '';
            }
            if (n) {
              currentInitialList.push(n);
              if (lvl) initialLevelMap[n] = lvl;
              if (isPaid) initialPaidMap[n] = true;
              if (uuid) initialUidMap[n] = uuid;
            }
          });
          initialLists.push(currentInitialList);
      }
      
      games[newGameId] = {
        gid: actualGid,
        targetGids: (targetGids && targetGids.length > 0) ? targetGids : [actualGid],
        gameId: newGameId,
        title: title || `${date || ''} ${time || ''} ${loc || ''}`.trim() || '羽球接龍',
        date: date || '',
        dateIso: extractDateIso(dateIso, date),
        time: time || '',
        location: loc || '',
        fee: fee || '',
        note: note || '',
        tag: tag || '',
        active: true,
        startTime: Date.now(),
        lastActiveTime: Date.now(),
        scheduleTime: pPublish,
        reminderTime: pReminder,
        scheduleInput: null,
        anonymous: [],
        anonymousCount: 0,
        levelMap: initialLevelMap,
        paidMap: initialPaidMap,
        uidMap: initialUidMap,
        noteMap: {},
        allowUserNoteEdit: req.body.allowUserNoteEdit !== false,
        sections: (req.body.sections && Array.isArray(req.body.sections) && req.body.sections.length > 0) ? req.body.sections.map((s, idx) => ({
          title: s.title || `分區 ${idx+1}`,
          limit: parsePositiveInt(s.limit, 20),
          backupLimit: parseIntOrDefault(backupLimit, 5),
          fee: s.fee || '',
          label: '',
          list: initialLists.length > 0 ? (initialLists[idx] || []) : []
        })) : [
          { title: '報名名單', limit: parsePositiveInt(limit, 20), backupLimit: parseIntOrDefault(backupLimit, 5), label: '', list: initialLists.flat(), fee: fee || '' }
        ]
      };
      
      await saveGame(newGameId, true);
      await saveCurrentListSnapshot(newGameId, false);
      
      let pushErrors = [];
      if (!pPublish && isSuperAdminUser) {
          const gidsToPush = (targetGids && targetGids.length > 0) ? targetGids : [actualGid];
          for (const gId of gidsToPush) {
             try {
                await sendLobbyLink(null, gId, "🚀 場次建立成功！\n" + (title || '新場次開放報名中'));
             } catch(e) {
                console.error(`createGame pushMessage failed for ${gId}:`, e);
                const detail = e.originalError?.response?.data?.message || e.response?.data?.message || e.message;
                pushErrors.push(`${gId}: ${detail}`);
             }
          }
      }
      
      return res.json({ success: true, gameId: newGameId, pushErrors: pushErrors, scheduledAt: pPublish });
    }
    
    if (action === 'closeGame') {
      if (!isAdmin) {
        return res.status(403).json({ error: '只有管理員能關閉場次' });
      }
      if (!gameId || !games[gameId]) {
        return res.status(404).json({ error: '找不到該場次' });
      }
      
      const targetGame = games[gameId];
      targetGame.active = false;
      await saveGame(gameId, true);
      
      const pushTargets = targetGame.targetGids || [targetGame.gid];
      if (isSuperAdminUser) {
        for (const tGid of pushTargets) {
          try {
            await pushToAdmins(tGid, { type: 'text', text: `🔒 ${targetGame.title || '此場次'} 已由管理員關閉，無法再報名。` });
          } catch (e) {}
        }
      }
      
      return res.json({ success: true });
    }
    
    if (action === 'endGame') {
      if (!isAdmin) {
        return res.status(403).json({ error: '只有管理員能結束場次' });
      }
      if (!gameId || !games[gameId]) {
        return res.status(404).json({ error: '找不到該場次' });
      }
      games[gameId].isManualEnded = true;
      games[gameId].manualEndTime = Date.now();
      const rawShuttleCount = req.body.shuttleCount;
      if (rawShuttleCount !== undefined && rawShuttleCount !== null && String(rawShuttleCount).trim() !== '') {
        const parsedCount = Number(rawShuttleCount);
        if (Number.isFinite(parsedCount) && parsedCount >= 0) {
          games[gameId].shuttleCount = Math.round(parsedCount);
        }
      }
      if (typeof req.body.shuttleType === 'string' && req.body.shuttleType.trim()) {
        games[gameId].shuttleType = req.body.shuttleType.trim();
      } else if (games[gameId].shuttleCount != null && !games[gameId].shuttleType) {
        games[gameId].shuttleType = 'G2';
      }
      await saveGame(gameId, true);
      return res.json({
        success: true,
        gid: targetGameGid,
        shuttleType: games[gameId].shuttleType || '',
        shuttleCount: games[gameId].shuttleCount != null ? games[gameId].shuttleCount : null
      });
    }
    
    if (action === 'deleteGame') {
      if (!isAdmin) {
        return res.status(403).json({ error: '只有管理員能刪除場次' });
      }
      if (!gameId || !games[gameId]) {
        return res.status(404).json({ error: '找不到該場次' });
      }
      await deleteGame(gameId);
      
      // Notify SSE to default channel is handled by notifySSEClients(gid) in res.json interceptor,
      // but since game is deleted, we must pass the group manually or let the client refresh.
      return res.json({ success: true, gid: targetGameGid });
    }
    
    if (action === 'editGame') {
      if (!isAdmin) {
        return res.status(403).json({ error: '只有管理員能編輯場次' });
      }
      if (!gameId || !games[gameId]) {
        return res.status(404).json({ error: '找不到該場次' });
      }
      
      const { title, date, dateIso, time, loc, fee, limit, backupLimit, note, tag, publish, reminder, isManualEnded, shuttleType, shuttleCount } = req.body;
      let targetGids = req.body.targetGids;
      const game = games[gameId];
      
      const oldTargetGids = game.targetGids || [game.gid];
      // 群組管理員只能增減自己管理的群組，其他群組維持原樣
      if (!isSuperAdminUser && Array.isArray(targetGids)) {
        if (targetGids.some((g) => !oldTargetGids.includes(g) && !isGroupAdmin(uid, g))) {
          return res.status(403).json({ error: '只能把場次開放到超級管理員指定給你的群組' });
        }
        const kept = oldTargetGids.filter((g) => !isGroupAdmin(uid, g) && !targetGids.includes(g));
        targetGids = targetGids.concat(kept);
      }
      if (targetGids && Array.isArray(targetGids) && targetGids.length > 0) {
        const newlyAdded = targetGids.filter(g => !oldTargetGids.includes(g));
        game.targetGids = targetGids;
        if (newlyAdded.length > 0 && isSuperAdminUser) {
          for (const gId of newlyAdded) {
            try {
              await sendLobbyLink(null, gId, `🚀 新增跨群組開放報名！\n\n🏸 ${title || game.title || '新場次'}`);
            } catch(e) {}
          }
        }
      }

      game.title = title || `${date || ''} ${time || ''} ${loc || ''}`.trim() || '羽球接龍';
      game.date = date || '';
      game.dateIso = extractDateIso(dateIso, date);
      game.time = time || '';
      game.location = loc || '';
      game.fee = fee || '';
      game.note = note || '';
      game.tag = tag || '';
      game.isManualEnded = !!isManualEnded;
      if (shuttleCount !== undefined) {
        if (shuttleCount === null || String(shuttleCount).trim() === '') {
          delete game.shuttleCount;
          if (typeof shuttleType === 'string' && shuttleType.trim()) {
            game.shuttleType = shuttleType.trim();
          } else {
            delete game.shuttleType;
          }
        } else {
          const parsedCount = Number(shuttleCount);
          if (Number.isFinite(parsedCount) && parsedCount >= 0) {
            game.shuttleCount = Math.round(parsedCount);
            game.shuttleType = (typeof shuttleType === 'string' && shuttleType.trim()) ? shuttleType.trim() : (game.shuttleType || 'G2');
          }
        }
      } else if (typeof shuttleType === 'string') {
        if (shuttleType.trim()) game.shuttleType = shuttleType.trim();
        else delete game.shuttleType;
      }
      if (typeof req.body.allowUserNoteEdit !== 'undefined') {
        game.allowUserNoteEdit = !!req.body.allowUserNoteEdit;
      }
      
      if (req.body.sections && Array.isArray(req.body.sections) && req.body.sections.length > 0) {
        const oldSections = game.sections || [];
        game.sections = req.body.sections.map((s, idx) => {
          return {
            title: s.title || `分區 ${idx+1}`,
            limit: parsePositiveInt(s.limit, 20),
            backupLimit: parseIntOrDefault(backupLimit, 5),
            fee: s.fee || '',
            label: '',
            list: oldSections[idx] ? oldSections[idx].list : (idx === 0 && oldSections[0] ? oldSections[0].list : [])
          };
        });
      } else if (game.sections && game.sections[0]) {
        game.sections[0].limit = parsePositiveInt(limit, 20);
        game.sections[0].backupLimit = parseIntOrDefault(backupLimit, 0);
        game.sections[0].fee = fee || '';
        // If it was a multi-section and now changed to single, keep the first section's list and discard others.
        game.sections = [game.sections[0]];
      }
      
      if (isSuperAdminUser) game.scheduleTime = publish ? futureTaipeiTime(publish) : null;
      if (isSuperAdminUser) game.reminderTime = reminder ? futureTaipeiTime(reminder) : null;
      
      try {
        await saveGame(gameId, true);
      } catch (e) {
        console.error('editGame saveGame failed:', e);
      }
      
      return res.json({ success: true });
    }
    
    if (action === 'customPush') {
      if (!isSuperAdminUser) {
        return res.status(403).json({ error: '只有超級管理員能發送推播' });
      }
      
      let targetGids = [gid];
      if (pushToAll) {
        targetGids = Object.keys(groupAdmins).filter(g => groupAdmins[g].has(uid));
      }
      
      let successCount = 0;
      for (const tGid of targetGids) {
        try {
          await sendLobbyLink(null, tGid, `📢 管理員廣播：\n${text}`);
          successCount++;
        } catch(e) { console.error('Push error:', e); }
      }
      return res.json({ success: true, count: successCount });
    }
    
    if (action === 'updateLobbyTitle') {
      if (!isSuperAdminUser) return res.status(403).json({ error: '只有超級管理員能修改大廳標題' });
      
      const newTitle = text ? text.trim() : '';
      await ensureGroupSettings(gid);
      groupSettings[gid].lobbyTitle = newTitle;
      await saveGroupSettings();
      return res.json({ success: true, lobbyTitle: newTitle });
    }

    if (action === 'updateLobbyDesc') {
      if (!isSuperAdminUser) return res.status(403).json({ error: '只有超級管理員能修改大廳描述' });
      
      const newDesc = text ? text.trim() : '';
      await ensureGroupSettings(gid);
      groupSettings[gid].lobbyDesc = newDesc;
      await saveGroupSettings();
      return res.json({ success: true, lobbyDesc: newDesc });
    }

    if (action === 'pushList') {
      if (!isSuperAdminUser) {
        return res.status(403).json({ error: '只有超級管理員能推播名單' });
      }
      if (!gameId || !games[gameId]) {
        return res.status(400).json({ error: '找不到此場次' });
      }
      const g = games[gameId];
      let msg = generateListMessage(g, '管理員推播目前名單');
      
      let pushTargetGids = g.targetGids || [g.gid];
      if (req.body.targetCode) {
        const targetCode = req.body.targetCode;
        if (groupCodes[targetCode]) {
          pushTargetGids = [groupCodes[targetCode]];
        } else {
          return res.status(400).json({ error: `找不到代碼為 ${targetCode} 的群組` });
        }
      }
      
      let hasError = false;
      let errorMsgs = [];
      
      let singleTargetGid = pushTargetGids[0]; // 自動發話只能發到單一群組
      let currentMsg = msg;
      if (process.env.LIFF_ID) {
        currentMsg += `\n👇 點擊下方連結開啟大廳\nhttps://liff.line.me/${process.env.LIFF_ID}?gid=${singleTargetGid}`;
      }

      if (clientSupportsLiffSendMessage && isAdmin) {
        // 交給前端自動發話
        triggerBumpMsg = currentMsg;
      } else {
        // 直接推播到目標群組
        for (const targetGid of pushTargetGids) {
          let pushMsg = msg;
          if (process.env.LIFF_ID) {
            pushMsg += `\n👇 點擊下方連結開啟大廳\nhttps://liff.line.me/${process.env.LIFF_ID}?gid=${targetGid}`;
          }
          try {
            await client.pushMessage(targetGid, { type: 'text', text: pushMsg.trim() });
          } catch (e) {
            hasError = true;
            errorMsgs.push(`${targetGid}: ${e.message}`);
          }
        }
      }
      
      return res.json({ 
        success: true, 
        game: g, 
        msg: msg, 
        partialError: hasError, 
        errors: errorMsgs,
        triggerBumpMsg: triggerBumpMsg,
        isAdmin: isAdmin
      });
    }

    if (!gameId || !uid || !name || !action) {
      return res.status(400).json({ error: 'Missing parameters' });
    }
    const game = games[gameId];
    if (!game || !game.active) {
      return res.status(400).json({ error: '接龍不存在或已結束' });
    }
    
    let affectedSectionName = '';
    
    const currentList = game.sections[0].list;
    const c = count || 1;
    
    if (action === 'register') {
      const sched = Number(game.scheduleTime);
      if (Number.isFinite(sched) && sched > Date.now()) {
        return res.status(400).json({ error: '還沒到預約發布時間，時間到才能報名' });
      }
      const targetSecIdx = (typeof req.body.sectionIdx === 'number' && req.body.sectionIdx < game.sections.length) ? req.body.sectionIdx : 0;
      const targetSection = game.sections[targetSecIdx];
      affectedSectionName = targetSection.title;
      
      const namesToAdd = [name];
      for(let i=1; i<c; i++) namesToAdd.push('__ANON__');
      
      // Prevent multi-section duplicate registration
      let hasDuplicate = false;
      for (let i = 0; i < game.sections.length; i++) {
        if (game.sections[i].list.includes(name)) {
          hasDuplicate = true;
          break;
        }
      }
      
      if (hasDuplicate) { 
        return res.status(400).json({ error: '您已經報名過了（每人限選一時段）' });
      }

      const mappedUid = targetUid || ((operatorName && name !== operatorName) ? '' : uid);
      
      namesToAdd.forEach(n => {
        addToList(gameId, targetSecIdx, n, { uid: n !== '__ANON__' ? mappedUid : undefined, level: n !== '__ANON__' ? level : undefined });
        if (n !== '__ANON__') {
          if (mappedUid) uidToNameMap.set(`${gameId}_${mappedUid}`, n);
          if (!game.history) game.history = [];
          const now = new Date();
          const timeStr = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
          game.history.unshift({ time: timeStr, name: n, operator: operatorName || name, action: '+1', section: targetSection.title });
          if (game.history.length > 2000) game.history.pop();
        }
      });
        } else if (action === 'togglePaid') {
      if (!isAdmin) {
        return res.status(403).json({ error: '只有管理員能修改繳費狀態' });
      }
      let paidFound = false;
      for (let i = 0; i < game.sections.length; i++) {
          if (game.sections[i].list.includes(name)) {
              affectedSectionName = game.sections[i].title;
              paidFound = true;
              break;
          }
      }
      if (!paidFound) {
        return res.status(400).json({ error: '名單中找不到此人，無法更新繳費' });
      }
      game.paidMap = game.paidMap || {};
      game.paidMap[name] = !game.paidMap[name];
    } else if (action === 'updateNote' || action === 'setNote') {
      for (let i = 0; i < game.sections.length; i++) {
          if (game.sections[i].list.includes(name)) {
              affectedSectionName = game.sections[i].title;
              break;
          }
      }
      game.noteMap = game.noteMap || {};
      const noteStr = typeof req.body.note === 'string' ? req.body.note.trim() : '';
      if (noteStr) {
        game.noteMap[name] = noteStr;
      } else {
        delete game.noteMap[name];
      }
    } else if (action === 'cancel') {
      const clientIp = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
      const actionSource = req.body.source || (req.body.clientSupportsLiffSendMessage ? '手機 LINE LIFF' : '電腦/外部網頁');
      const actionProducer = req.body.producer || `${operatorName || name} (UID: ${uid || '無'}, 來源: ${actionSource}${clientIp ? ', IP: ' + clientIp : ''})`;
      const actionMeta = { producer: actionProducer, uid: uid || '', ip: clientIp, source: actionSource };

      let foundInSecIdx = -1;
      for (let i = 0; i < game.sections.length; i++) {
          if (game.sections[i].list.includes(name)) {
              foundInSecIdx = i;
              break;
          }
      }
      
      if (foundInSecIdx === -1) {
        recordSystemLog(game.title, operatorName || name, `點選 -1 取消失敗 (名單中找不到姓名: ${name}) | 操作者UID: ${uid || '無'}`, null, actionMeta);
        return res.status(400).json({ error: '找不到此名稱' });
      }
      affectedSectionName = game.sections[foundInSecIdx].title;
      
      // Capture lists before removal for bump logic
      const listsBefore = game.sections.map(s => s.list.slice(0, s.limit));
      
      await removeFromList(gameId, name, { uid });
      for(let i=1; i<c; i++) {
        // removeAnon doesn't specify section, it just removes one ANON from somewhere.
        // It's acceptable for now, but let's be careful.
        await removeAnon(gameId, { uid });
      }
      
      if (!game.history) game.history = [];
      const now = new Date();
      const timeStr = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      game.history.unshift({ time: timeStr, name: name, operator: operatorName || name, action: '-1', section: game.sections[foundInSecIdx].title });
      if (game.history.length > 2000) game.history.pop();
      
      recordSystemLog(game.title, operatorName || name, `點選 -1 取消成功 (已移出名單) | 姓名: ${name} | 分區: ${game.sections[foundInSecIdx].title} | 操作者UID: ${uid || '無'}`, null, actionMeta);
      
      if (game.paidMap) delete game.paidMap[name];
      if (game.noteMap) delete game.noteMap[name];
      
      // Check bumps for all sections
      const listsAfter = game.sections.map(s => s.list.slice(0, s.limit));
      let allBumpedMsgs = [];
      
      for (let i = 0; i < game.sections.length; i++) {
          const bumpedNames = listsAfter[i].filter(n => !listsBefore[i].includes(n) && n !== '__ANON__');
          if (bumpedNames.length > 0) {
              const secPrefix = game.sections.length > 1 ? `[${game.sections[i].title}] ` : '';
              allBumpedMsgs.push(`${secPrefix}『${bumpedNames.join('、')}』候補上 請注意訊息`);
          }
      }
      
      if (allBumpedMsgs.length > 0) {
        try {
          const bumpMsg = allBumpedMsgs.join('\n');
          triggerBumpMsg = bumpMsg; // 記錄下來，稍後傳給前端
          
          if (clientSupportsLiffSendMessage && isAdmin) {
            console.log('[Webhook] 前端支援且為管理員，跳過 pushToAdmins，交由前端 liff.sendMessages 觸發');
          } else {
            const pushTargets = game.targetGids || [game.gid];
            for (const targetGid of pushTargets) {
              try {
                await pushToAdmins(targetGid, { type: 'text', text: `${game.title}\n${bumpMsg}` });
              } catch (e) {
                console.error(`遞補推播代理失敗 for ${targetGid}:`, e);
              }
            }
          }
        } catch(e) {
          console.error('遞補處理失敗:', e);
        }
      }
      
    } else if (action === 'reorder') {
      if (!isAdmin) {
        return res.status(403).json({ error: '只有管理員能調整順序' });
      }
      
      const { fromIdx, toIdx } = req.body;
      const targetSecIdx = (typeof req.body.sectionIdx === 'number' && req.body.sectionIdx < game.sections.length) ? req.body.sectionIdx : 0;
      const list = game.sections[targetSecIdx].list;
      
      if (typeof fromIdx !== 'number' || typeof toIdx !== 'number') {
        return res.status(400).json({ error: '參數錯誤' });
      }
      if (fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) {
        return res.status(400).json({ error: '無效的順序' });
      }
      
      const element = list.splice(fromIdx, 1)[0];
      list.splice(toIdx, 0, element);
    } else if (action === 'logError') {
      if (!game.history) game.history = [];
      const now = new Date();
      const timeStr = `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      game.history.unshift({ time: timeStr, name: '系統', operator: operatorName || name, action: '錯誤', errorMsg: text });
      if (game.history.length > 2000) game.history.pop();
      
      recordSystemLog(game.title, operatorName || name, text, null, { uid: uid || '', source: '', producer: '' });
    } else {
      return res.status(400).json({ error: 'Unknown action' });
    }

    if (action !== 'logError') touchGame(gameId);
    await saveGame(gameId, true);
    await saveCurrentListSnapshot(gameId, false);
    
    // 讓所有使用者操作時，都觸發自動發話並帶上精簡資訊
    if (action === 'register' || action === 'cancel' || action === 'reorder' || action === 'togglePaid' || action === 'updateNote' || action === 'setNote') {
      const g = games[gameId];
      if (g && g.sections && g.sections.length > 0) {
        let msg = '';
        
        let opPart = name;
        if (name === operatorName || name === '__ANON__') {
          opPart = '';
        } else {
          opPart = ` ${name}`;
        }

        const isMultiSection = g.sections && g.sections.length > 1;
        let titlePart = g.title;
        if (isMultiSection && affectedSectionName) {
            titlePart += ` (${affectedSectionName})`;
        }

        if (action === 'register') msg += `${titlePart}${opPart} +1`;
        else if (action === 'cancel') msg += `${titlePart}${opPart} -1`;
        else if (action === 'reorder') msg += `${titlePart} 🔄順序更新`;
        else if (action === 'togglePaid') msg += `${titlePart}${opPart} 💰繳費更新`;
        else if (action === 'updateNote' || action === 'setNote') msg += `${titlePart}${opPart} 📝備註更新`;

        if (triggerBumpMsg) {
           msg += `\n🎉 【遞補通知】\n${triggerBumpMsg}`;
        }
        
        triggerBumpMsg = msg.trim();
        recordVerifiedSystemAction({
          uid: uid,
          gids: [g.gid, ...(Array.isArray(g.targetGids) ? g.targetGids : []), gid],
          msg: triggerBumpMsg,
          action: action,
          gameId: gameId
        });
        
        // Fallback for desktop / external browser
        if (!clientSupportsLiffSendMessage) {
          const pushTargets = g.targetGids || [g.gid];
          for (const targetGid of pushTargets) {
            try {
              pushToAdmins(targetGid, { type: 'text', text: triggerBumpMsg + '\n\n[系統代發]' });
            } catch (e) {
              console.error('Fallback pushToAdmins failed:', e);
            }
          }
        }
      }
    }
    console.log('[API Action] clientSupportsLiffSendMessage:', clientSupportsLiffSendMessage, 'triggerBumpMsg:', triggerBumpMsg);

    res.json({ 
      success: true, 
      game: games[gameId],
      isAdmin: isAdmin,
      triggerBumpMsg: triggerBumpMsg 
    });
  } catch (err) {
    console.error('API Action Error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/webhook', middleware(config), (req, res) => {
  Promise.all(req.body.events.map(handleEvent))
    .then(() => res.sendStatus(200))
    .catch((err) => {
      console.error('Webhook Error:', err);
      recordSystemLog('系統', 'Webhook', '收到無效或發生錯誤的 Webhook 請求', err);
      res.sendStatus(200); // 即使出錯也回 200，避免 LINE 停用 Webhook
    });
});

async function handleEvent(event) {
  // 處理機器人被加入群組的事件（memberJoined）
  if (event.type === 'memberJoined') {
    const gid = event.source.groupId || event.source.roomId;
    if (!gid) return null;
    
    logToFile(`[INFO] Bot joined group/room ${gid} - waiting for first command`);
    return null;
  }

  // 處理用戶加機器人為好友的事件（follow）
  if (event.type === 'follow') {
    try {
      const uid = event.source.userId;
      const welcomeMessage = '👋 您好！感謝加我為好友。\n\n' +
        '我是羽球接龍機器人，請邀請我加入群組後使用「接龍開始」來建立接龍活動。\n\n' +
        '在群組中可以使用以下功能：\n' +
        '📖 接龍開始 - 建立新接龍\n' +
        '💡 +1 / -1 - 報名/取消\n' +
        '📋 接龍名單 - 查看名單';
      
      await client.replyMessage(event.replyToken, { type: 'text', text: welcomeMessage });
      logToFile(`[SUCCESS] Bot followed by user ${uid}`);
      return null;
    } catch (e) {
      console.error('Failed to respond to follow event:', e);
      recordSystemLog('系統', 'follow事件', '回應失敗', e);
      return null;
    }
  }

  if (event.type !== 'message' || event.message.type !== 'text') return null;

  const gid = event.source.groupId || event.source.roomId || event.source.userId;
  const uid = event.source.userId;
  const text = event.message.text.trim();
  const firstLine = text.split('\n')[0].trim();
  // 舊的單一場次卡片攔截已移除，改由下方統整的「接龍狀況」回覆
  
  // 保留舊版相容（僅限超級管理員，避免遭一般訊息偽造代發）
  const triggerMatch = text.match(/^🤖 【系統觸發：自動推播】\n([\s\S]*)/);
  if (triggerMatch && isSuperAdmin(uid)) {
    const replyText = triggerMatch[1].trim();
    return await client.replyMessage(event.replyToken, { type: 'text', text: replyText });
  }
  
  if (text.replace(/\s+/g, '') === '接龍密碼Tony好帥') {
    if (!superAdmins) superAdmins = new Set();
    superAdmins.add(uid);
    saveSuperAdmins();
    return await client.replyMessage(event.replyToken, { type: 'text', text: '✅ 權限已開通！您現在是全系統的超級管理員了。' });
  }

  if (text === '取消管理員' || text === '取消管理者') {
    let wasGroupAdmin = false;
    let wasSuperAdmin = false;

    if (superAdmins && superAdmins.has(uid)) {
      superAdmins.delete(uid);
      saveSuperAdmins();
      wasSuperAdmin = true;
    }

    for (const g in groupAdmins) {
      if (groupAdmins[g].has(uid)) {
        groupAdmins[g].delete(uid);
        wasGroupAdmin = true;
      }
    }
    
    if (wasGroupAdmin) {
      saveAdmins();
    }

    if (wasGroupAdmin || wasSuperAdmin) {
      return client.replyMessage(event.replyToken, { type: 'text', text: '✅ 已取消您的管理員權限。' });
    } else {
      return client.replyMessage(event.replyToken, { type: 'text', text: '⚠️ 您本來就不是管理員喔。' });
    }
  }

  if (text === '查詢管理員' || text === '管理員名單') {
    if (!isSuperAdmin(uid)) {
      return client.replyMessage(event.replyToken, { type: 'text', text: '⚠️ 只有超級管理員可以查詢管理員名單。' });
    }

    let msg = '📋 管理員名單\n══════════════\n';

    // 超級管理員 (環境變數)
    const envAdminUids = process.env.SUPER_ADMIN_USER_ID
      ? process.env.SUPER_ADMIN_USER_ID.split(',').map(id => id.trim()).filter(Boolean)
      : [];

    // 超級管理員 (動態新增)
    const dynamicSuperAdmins = superAdmins ? Array.from(superAdmins) : [];

    // 合併不重複
    const allSuperAdminUids = [...new Set([...envAdminUids, ...dynamicSuperAdmins])];

    msg += '\n👑 超級管理員:\n';
    if (allSuperAdminUids.length === 0) {
      msg += '  (無)\n';
    } else {
      for (const adminUid of allSuperAdminUids) {
        try {
          const name = await getName(gid, adminUid);
          const source = envAdminUids.includes(adminUid) ? ' [環境變數]' : ' [動態]';
          const nameDisplay = name === '球友' ? `球友 (${adminUid.substring(0, 6)}...)` : name;
          msg += `  • ${nameDisplay}${source}\n`;
        } catch (e) {
          msg += `  • ${adminUid.substring(0, 8)}...${envAdminUids.includes(adminUid) ? ' [環境變數]' : ' [動態]'}\n`;
        }
      }
    }

    // 群組管理員
    const groupEntries = Object.entries(groupAdmins).filter(([g, admins]) => admins.size > 0);
    if (groupEntries.length > 0) {
      msg += '\n👤 群組管理員:\n';
      for (const [adminGid, admins] of groupEntries) {
        const code = Object.keys(groupCodes).find(k => groupCodes[k] === adminGid) || '無代碼';
        msg += `\n  群組 [${code}]:\n`;
        for (const adminUid of admins) {
          try {
            const name = await getName(adminGid, adminUid);
            const alsoSuper = allSuperAdminUids.includes(adminUid) ? ' 👑' : '';
            msg += `    • ${name}${alsoSuper}\n`;
          } catch (e) {
            msg += `    • ${adminUid.substring(0, 8)}...\n`;
          }
        }
      }
    } else {
      msg += '\n👤 群組管理員:\n  (無)\n';
    }

    return client.replyMessage(event.replyToken, { type: 'text', text: msg.trim() });
  }

  if (text === '群組代碼' || text === '群組碼') {
    let code = Object.keys(groupCodes).find(k => groupCodes[k] === gid);
    if (!code) {
      do {
        code = Math.floor(1000 + Math.random() * 9000).toString();
      } while (groupCodes[code]);
      groupCodes[code] = gid;
      saveGroupCodes();
    }
    return client.replyMessage(event.replyToken, { 
      type: 'text', 
      text: `本群組的專屬代碼為：【 ${code} 】` 
    });
  }

  if (text.toLowerCase() === 'line id check' || text === '我的UID' || text === '我的uid') {
    return client.replyMessage(event.replyToken, {
      type: 'text',
      text: `你的專屬 UID 是：\n${uid}\n\n請將此 UID 提供給超級管理員，以便設定群組管理權限。\n(若要開啟全系統超級管理員模式，可將此字串設定到 Render 的 SUPER_ADMIN_USER_ID 環境變數中)`
    });
  }

  const viewOverrideMatch = text.match(/^超級管理員視角\s+(使用者|管理員|最高權限)(?:\s+(\d{4}))?$/i);
  if (viewOverrideMatch) {
    if (!isTrueSuperAdmin(uid)) {
      return client.replyMessage(event.replyToken, { type: 'text', text: '⚠️ 此指令僅限真正的超級管理員使用。' });
    }
    const mode = viewOverrideMatch[1];
    const code = viewOverrideMatch[2];
    let modeCode = 'superadmin';
    if (mode === '使用者') modeCode = 'user';
    else if (mode === '管理員') modeCode = 'admin';
    
    let targetGid = null;
    let groupNameDisplay = '';
    if (modeCode === 'admin' && code) {
      targetGid = groupCodes[code];
      if (!targetGid) {
        return client.replyMessage(event.replyToken, { type: 'text', text: `找不到代碼為 ${code} 的群組` });
      }
      groupNameDisplay = ` (限群組: ${groupSettings[targetGid]?.groupName || code})`;
    }
    
    superAdminViewOverrides[uid] = { mode: modeCode, targetGid: targetGid };
    return client.replyMessage(event.replyToken, {
      type: 'text',
      text: `✅ 視角已切換為：${mode}${groupNameDisplay}\n請重新整理網頁查看效果。`
    });
  }

  const groupAdminSetMatch = text.match(/^接龍群主設定\s+(U[a-f0-9]+)\s+(\d{4})$/i);
  if (groupAdminSetMatch) {
    if (!isSuperAdmin(uid)) {
      return client.replyMessage(event.replyToken, { type: 'text', text: '⚠️ 只有超級管理員能指派群組管理員。' });
    }
    const targetUid = groupAdminSetMatch[1];
    const targetCode = groupAdminSetMatch[2];
    const targetGid = groupCodes[targetCode];
    if (!targetGid) {
      return client.replyMessage(event.replyToken, { type: 'text', text: `找不到代碼為 ${targetCode} 的群組` });
    }
    if (!groupAdmins[targetGid]) groupAdmins[targetGid] = new Set();
    groupAdmins[targetGid].add(targetUid);
    saveAdmins();
    const gName = groupSettings[targetGid]?.groupName || targetCode;
    return client.replyMessage(event.replyToken, {
      type: 'text',
      text: `✅ 已成功將該使用者設為【${gName}】的群組管理員！`
    });
  }

  const groupAdminRemoveMatch = text.match(/^接龍群主撤銷\s+(U[a-f0-9]+)\s+(\d{4})$/i);
  if (groupAdminRemoveMatch) {
    if (!isSuperAdmin(uid)) {
      return client.replyMessage(event.replyToken, { type: 'text', text: '⚠️ 只有超級管理員能撤銷群組管理員。' });
    }
    const targetUid = groupAdminRemoveMatch[1];
    const targetCode = groupAdminRemoveMatch[2];
    const targetGid = groupCodes[targetCode];
    if (!targetGid) {
      return client.replyMessage(event.replyToken, { type: 'text', text: `找不到代碼為 ${targetCode} 的群組` });
    }
    if (groupAdmins[targetGid] && groupAdmins[targetGid].has(targetUid)) {
      groupAdmins[targetGid].delete(targetUid);
      saveAdmins();
      const gName = groupSettings[targetGid]?.groupName || targetCode;
      return client.replyMessage(event.replyToken, {
        type: 'text',
        text: `✅ 已撤銷該使用者在【${gName}】的管理權限。`
      });
    } else {
      return client.replyMessage(event.replyToken, { type: 'text', text: '該使用者本來就不是此群組的管理員。' });
    }
  }

  const urlMatch = text.match(/^(?:網址|群組網址|大廳網址)\s*(\d{4})$/);
  if (urlMatch) {
    const queryCode = urlMatch[1];
    const targetGid = groupCodes[queryCode];
    if (targetGid) {
      if (process.env.LIFF_ID) {
        return client.replyMessage(event.replyToken, {
          type: 'text',
          text: `🔗 群組 ${queryCode} 的專屬大廳網址為：\nhttps://liff.line.me/${process.env.LIFF_ID}?gid=${targetGid}`
        });
      } else {
        return client.replyMessage(event.replyToken, { type: 'text', text: '系統尚未設定 LIFF_ID' });
      }
    } else {
      return client.replyMessage(event.replyToken, { type: 'text', text: `找不到代碼為 ${queryCode} 的群組` });
    }
  }

  // 只允許管理員下達文字指令 (但開放部分查詢指令給一般群友)
  const isAdmin = isSuperAdmin(uid) || isGroupAdmin(uid, gid);
  
  const isSystemSent = /\n\n\[系統代發\]$/.test(text);
  const cleanText = text.replace(/\n\n\[系統代發\]$/, '').trim();
  const verifiedSystemAction = isSystemSent ? consumeVerifiedSystemAction(uid, gid, cleanText) : null;
  const isPlusMinus = !!verifiedSystemAction;
  const isListCmd = /^接龍名單(?:\s|$)/.test(text);
  const isMentionPushCmd = /^推播提醒(?:\s|$)/.test(text);
  const isPublicCommand = isListCmd || 
                          isMentionPushCmd ||
                          text === '接龍狀態' || 
                          text === '接龍狀況' || 
                          text === '接龍查詢' || 
                          text === '大廳' || 
                          text === '接龍大廳' ||
                          isPlusMinus;

  if (!isAdmin && !isPublicCommand) {
    return null; // 非管理員，已讀不回
  }

  // 檢查是否為群組首次使用
  let showWelcome = false;
  if (gid && (gid.startsWith('C') || gid.startsWith('R')) && !firstUseGroups.has(gid)) {
    firstUseGroups.add(gid);
    showWelcome = true;
  }

  try {
    // 1. 接龍開始（僅精準指令或附帶設定欄位時才建立，避免「接龍開始囉！」等閒聊誤建空場次）
    const isStartCmd = text === '接龍開始' || (
      /^接龍開始[\s\n]+/.test(text) &&
      /(?:標題|日期|時間|地點|費用|人數|候補|備註|標籤|名單|匿名名單|發布時間|分區|提醒時間|群組)/.test(text)
    );
    if (isStartCmd) {
      const groupMatch = text.match(/群組(?:[:：])?\s*(?:\{|｛)(.*?)(?:\}|｝)/) || text.match(/群組[:：]\s*(\d{4})/);
      let targetGid = gid;
      let isRemote = false;
      if (groupMatch) {
          const code = groupMatch[1].trim();
          if (groupCodes[code]) {
              targetGid = groupCodes[code];
              isRemote = targetGid !== gid;
          } else {
              return client.replyMessage(event.replyToken, { type: 'text', text: `找不到代碼為 ${code} 的群組，請確認您已在目標群組輸入「群組代碼」獲取正確的代碼。` });
          }
      }

      const titleMatch = text.match(/標題(?:[:：])?\s*(?:\{|｛)?(.*?)(?:\}|｝)?(?:\n|$)/) || text.match(/標題\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:日期|時間|地點|費用|人數|候補|備註|名單|$))))/);
      const dateMatch = text.match(/日期\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|時間|地點|費用|人數|候補|備註|名單|$))))/);
      const timeMatch = text.match(/時間\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|地點|費用|人數|候補|備註|名單|$))))/);
      const locMatch = text.match(/地點\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|費用|人數|候補|備註|名單|$))))/);
      const feeMatch = text.match(/費用\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|人數|候補|備註|名單|$))))/);
      const noteMatch = text.match(/備註\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|費用|人數|候補|名單|標籤|$))))/);
      const tagMatch = text.match(/標籤\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|費用|人數|候補|備註|名單|匿名名單|$))))/);
      const listMatch = text.match(/名單\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|費用|人數|候補|備註|標籤|匿名名單|分區|$))))/);
      const anonMatch = text.match(/匿名名單\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|費用|人數|候補|備註|標籤|名單|分區|$))))/);
      const publishMatch = text.match(/發布時間\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|提醒時間|地點|費用|人數|候補|備註|標籤|名單|匿名名單|分區|$))))/);
      const sectionMatch = text.match(/分區\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|費用|人數|候補|備註|標籤|名單|匿名名單|$))))/);
      const reminderMatch = text.match(/提醒時間\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|地點|費用|人數|候補|備註|標籤|名單|匿名名單|$))))/);
      
      const limitMatch = text.match(/人數\s*[:：]?\s*(?:[{\uff5b](\d+)[}\uff5d]|(\d+))/);
      const backupMatch = text.match(/候補\s*[:：]?\s*(?:[{\uff5b](\d+)[}\uff5d]|(\d+))/);
      
      const pDate = dateMatch ? (dateMatch[1] || dateMatch[2]).trim() : '';
      const pTime = timeMatch ? (timeMatch[1] || timeMatch[2]).trim() : '';
      const pLoc = locMatch ? (locMatch[1] || locMatch[2]).trim() : '';
      const pFee = feeMatch ? (feeMatch[1] || feeMatch[2]).trim() : '';
      const pNote = noteMatch ? (noteMatch[1] || noteMatch[2]).trim() : '';
      const pTag = tagMatch ? (tagMatch[1] || tagMatch[2]).trim() : '';
      
      let pPublish = null;
      if (publishMatch) pPublish = futureTaipeiTime((publishMatch[1] || publishMatch[2] || '').trim());
      
      let pReminder = null;
      if (reminderMatch) pReminder = futureTaipeiTime((reminderMatch[1] || reminderMatch[2] || '').trim());
      
      let title = '羽球接龍';
      if (titleMatch) {
         title = (titleMatch[1] || titleMatch[2]).trim();
      } else if (pDate || pTime || pLoc) {
         title = [pDate, pTime, pLoc].filter(Boolean).join(' ');
      }
      
      const limit = limitMatch ? parseInt(limitMatch[1] || limitMatch[2], 10) : 20;
      const backupLimit = backupMatch ? parseInt(backupMatch[1] || backupMatch[2], 10) : 5;
      
      let initialList = [];
      let initialLevelMap = {};
      let initialPaidMap = {};
      let initialUidMap = {};
      if (listMatch) {
         const listStr = (listMatch[1] || listMatch[2]).trim();
         const rawList = listStr.split(/[\s,、，]+/).map(n => n.trim()).filter(Boolean);
         rawList.forEach(n => {
           let isPaid = false;
           if (n.endsWith('$') || n.endsWith('＄') || n.endsWith('(已繳費)') || n.endsWith('（已繳費）')) {
               isPaid = true;
               n = n.replace(/[\$＄]$/, '').replace(/\(已繳費\)$/, '').replace(/（已繳費）$/, '').trim();
           }
           let uuid = '';
           const uuidMatch = n.match(/\[([A-Za-z0-9]+)\]/) || n.match(/[\uff08(](U[A-Za-z0-9]{32})[)\uff09]/);
           if (uuidMatch) {
               uuid = uuidMatch[1];
               n = n.replace(/\[[A-Za-z0-9]+\]/, '').replace(/[\uff08(]U[A-Za-z0-9]{32}[)\uff09]/, '').trim();
           }
           const match = n.match(/^(.*?)(?:[\(\[（](.*?)[\)\]）]|-(.*?))$/);
           if (match) {
             const trueName = match[1].trim();
             let lvl = (match[2] || match[3]).trim();
             if (/^U[a-zA-Z0-9]{32}$/.test(lvl)) {
               if (!uuid) uuid = lvl;
               lvl = '';
             }
             initialList.push(trueName);
             if (lvl) initialLevelMap[trueName] = lvl;
             if (isPaid) initialPaidMap[trueName] = true;
             if (uuid) initialUidMap[trueName] = uuid;
           } else {
             initialList.push(n);
             if (isPaid) initialPaidMap[n] = true;
             if (uuid) initialUidMap[n] = uuid;
           }
         });
      }
      
      if (anonMatch) {
         const anonStr = (anonMatch[1] || anonMatch[2]).trim();
         const num = parseInt(anonStr, 10);
         if (!isNaN(num)) {
             for(let i=0; i<num; i++) initialList.push('__ANON__');
         } else {
             const anons = anonStr.split(/[\s,、，]+/).map(n => n.trim()).filter(Boolean);
             for(let i=0; i<anons.length; i++) initialList.push('__ANON__');
         }
      }
      
      let pSections = [];
      if (sectionMatch) {
         const sectionStr = (sectionMatch[1] || sectionMatch[2]).trim();
         const parts = sectionStr.split(/[/／]/).map(s => s.trim()).filter(Boolean);
         parts.forEach(part => {
             let sLimit = limit;
             let sFee = pFee;
             let sTitle = part;
             
             const sLimitMatch = part.match(/(\d+)\s*人/);
             if (sLimitMatch) {
                 sLimit = parseInt(sLimitMatch[1], 10);
                 sTitle = sTitle.replace(sLimitMatch[0], '').trim();
             }
             
             // Extract fee (number followed by 元 or $)
             const sFeeMatch = part.match(/(\d+)\s*[元\$]/);
             if (sFeeMatch) {
                 sFee = sFeeMatch[1] + '元';
                 sTitle = sTitle.replace(sFeeMatch[0], '').trim();
             }
             
             // Extract optional note inside () e.g. (10-11冷氣)
             let sNote = '';
             const noteMatch = sTitle.match(/\(([^)]+)\)|（([^）]+)）/);
             if (noteMatch) {
                 sNote = (noteMatch[1] || noteMatch[2]).trim();
                 sTitle = sTitle.replace(noteMatch[0], '').trim();
             }
             
             pSections.push({ 
                 title: sTitle || '時段', 
                 limit: sLimit, 
                 backupLimit: backupLimit, 
                 label: '', 
                 list: [], 
                 fee: sFee,
                 note: sNote
             });
         });
      }
      
      if (pSections.length === 0) {
          pSections = [
              { title: '報名名單', limit: limit, backupLimit: backupLimit, label: '', list: initialList }
          ];
      } else {
          pSections[0].list = initialList;
      }
      
      const gameId = Date.now().toString() + Math.floor(Math.random()*1000);
      
      games[gameId] = {
        gid: targetGid,
        gameId: gameId,
        title: title,
        date: pDate,
        dateIso: extractDateIso('', pDate),
        time: pTime,
        location: pLoc,
        fee: pFee,
        note: pNote === '無' || pNote === '空' ? '' : pNote,
        tag: pTag,
        active: true,
        startTime: Date.now(),
        lastActiveTime: Date.now(),
        scheduleTime: pPublish,
        reminderTime: pReminder,
        scheduleInput: null,
        anonymous: [],
        anonymousCount: 0,
        levelMap: initialLevelMap,
        paidMap: initialPaidMap,
        uidMap: initialUidMap,
        noteMap: {},
        allowUserNoteEdit: true,
        sections: pSections
      };
      
      // Setup uid mapping
      Object.entries(initialUidMap).forEach(([n, u]) => {
        if (u) nameToUidMap.set(`${gameId}_${n}`, u);
      });
      initialList.forEach(n => {
        if (n === uidToNameMap.get(uid)) {
            nameToUidMap.set(`${gameId}_${n}`, uid);
        }
      });
      
      await saveGame(gameId, true);
      await saveCurrentListSnapshot(gameId, false);
      
      let welcomePrefix = showWelcome ? '🎉 大家好，我是羽球接龍機器人。\n\n' : '';
      if (isRemote) {
          if (!pPublish) await sendLobbyLink(null, targetGid, welcomePrefix + "🚀 場次建立成功！");
          return client.replyMessage(event.replyToken, { type: 'text', text: `✅ 已成功將場次建立${pPublish ? '並排程發布' : '並推播'}至代碼 ${groupMatch[1].trim()} 的群組！` });
      } else {
          if (pPublish) {
              return client.replyMessage(event.replyToken, { type: 'text', text: `✅ 場次建立成功！將於指定時間發布大廳連結。` });
          } else {
              return await sendLobbyLink(event.replyToken, gid, welcomePrefix + "🚀 場次建立成功！");
          }
      }
    }

    const isClearAllCmd = text === '接龍清空' || /^接龍清空\s+群組/.test(text);
    const isEndGameCmd = text === '接龍結束' || /^接龍結束\s+\S/.test(text);
    if (isEndGameCmd || isClearAllCmd) {
      const groupMatch = text.match(/群組(?:[:：])?\s*(?:\{|｛)(.*?)(?:\}|｝)/) || text.match(/群組[:：]\s*(\d{4})/);
      let targetGid = gid;
      if (groupMatch) {
          const code = groupMatch[1].trim();
          if (groupCodes[code]) {
              targetGid = groupCodes[code];
          } else {
              return client.replyMessage(event.replyToken, { type: 'text', text: `找不到代碼為 ${code} 的群組，無法執行清空。` });
          }
      }

      let keyword = text.replace(/^(?:接龍結束|接龍清空)/, '');
      if (groupMatch) keyword = keyword.replace(groupMatch[0], '');
      keyword = keyword.trim();
      
      let groupGames = Object.values(games).filter(g => 
        (g.gid === targetGid || (g.targetGids && g.targetGids.includes(targetGid))) && 
        g.active && 
        !g.isManualEnded
      );
      
      if (isClearAllCmd || text === '接龍結束') {
        // 全清
        const count = groupGames.length;
        for(const g of groupGames) {
          const gId = g.gameId;
          delete games[gId];
          await saveGame(gId, true);
        }
        await saveCurrentListSnapshot(null, false);
        pendingSaves.add('__force_save__');
        await flushFileSave();
        return await client.replyMessage(event.replyToken, { type: 'text', text: `✅ 找到 ${count} 個場次並已清空` });
      } else {
        // 結束特定場次
        groupGames = groupGames.filter(g => g.title.includes(keyword));
        if (groupGames.length === 0) {
          return await client.replyMessage(event.replyToken, { type: 'text', text: `找不到包含「${keyword}」的場次喔！` });
        }
        for(const g of groupGames) {
          const gId = g.gameId;
          delete games[gId];
          await saveGame(gId, true);
        }
        await saveCurrentListSnapshot(null, false);
        pendingSaves.add('__force_save__');
        await flushFileSave();
        const titles = groupGames.map(g => g.title).join('、');
        return await client.replyMessage(event.replyToken, { type: 'text', text: `✅ 已結束場次：${titles}` });
      }
    }

    if (text === '/debug-uid') {
      return client.replyMessage(event.replyToken, {
        type: 'text',
        text: `【偵錯模式】\n您的群組 Webhook UID 是：\n${uid}\n\n請您打開 LIFF 網頁，對照一下開發者後台，如果 LIFF 抓到的 UID 跟這個不一樣，代表您的 LIFF Channel 和 Bot Channel 建立在不同的 Provider 底下，導致機器人不認識 LIFF 傳來的 UID，這就是標記變成純文字的原因！`
      });
    }

    if (text === '/test-mention-now') {
      const testMessages = [{
          type: "textV2",
          text: "標記測試： {you}",
          substitution: {
              you: {
                  type: "mention",
                  mentionee: {
                      type: "user",
                      userId: uid
                  }
              }
          },
          _names: { you: '測試發言者' }
      }];
      
      const sendTestWithRetry = async (msgs, fallbackNotices = []) => {
          try {
              await client.replyMessage(event.replyToken, msgs);
          } catch (e) {
              const errData = e.originalError?.response?.data || e.response?.data || e.data;
              let badKey = null;
              if (errData && errData.details && Array.isArray(errData.details)) {
                  errData.details.forEach(d => {
                      if (d.property) {
                          const match = d.property.match(/substitution(?:\[["']?([^"'\]]+)["']?\]|\.([^.\[\]]+))/);
                          if (match) badKey = match[1] || match[2];
                      }
                  });
              }
              if (badKey) {
                  const retryMsgs = JSON.parse(JSON.stringify(msgs));
                  for (let m of retryMsgs) {
                      if (m.type === 'textV2' && m.substitution && m.substitution[badKey]) {
                          const uName = (m._names && m._names[badKey]) ? m._names[badKey] : 'User';
                          m.text = m.text.replace(new RegExp(`\\{${badKey}\\}`, 'g'), `@${uName}`);
                          delete m.substitution[badKey];
                          if (Object.keys(m.substitution).length === 0) {
                              m.type = 'text';
                              delete m.substitution;
                          }
                      }
                  }
                  await client.pushMessage(gid, retryMsgs).catch(() => {
                      client.pushMessage(gid, { type: 'text', text: `⚠️ 測試標記失敗 (重試也失敗)\nError: ${JSON.stringify(errData)}` });
                  });
              } else {
                  client.pushMessage(gid, { type: 'text', text: `⚠️ 測試標記失敗\nUID: ${uid}\nError: ${JSON.stringify(errData)}` });
              }
          }
      };
      
      return sendTestWithRetry(testMessages);
    }

    if (/^群組廣播\s+/.test(text)) {
      const groupMatch = text.match(/群組(?:[:：])?\s*(?:\{|｛)?([a-zA-Z0-9]+)(?:\}|｝)?\s+內容(?:[:：])?\s*([\s\S]*)/);
      if (!groupMatch || !groupMatch[1] || !groupMatch[2]) {
        return client.replyMessage(event.replyToken, { type: 'text', text: '⚠️ 語法錯誤！正確格式為：\n群組廣播 群組: 1234 內容: 您的廣播訊息' });
      }
      
      const code = groupMatch[1].trim();
      const broadcastText = groupMatch[2].trim();
      const targetGid = groupCodes[code];
      
      if (!targetGid) {
        return client.replyMessage(event.replyToken, { type: 'text', text: `❌ 找不到代碼為 ${code} 的群組。` });
      }
      
      if (!isSuperAdmin(uid) && !(groupAdmins[targetGid] && groupAdmins[targetGid].has(uid))) {
        return client.replyMessage(event.replyToken, { type: 'text', text: '❌ 您不是目標群組的管理員，無法對該群組發送廣播。' });
      }

      try {
        await client.pushMessage(targetGid, { type: 'text', text: `📢 管理員廣播：\n\n${broadcastText}` });
        if (targetGid !== gid) {
          return client.replyMessage(event.replyToken, { type: 'text', text: `✅ 廣播已成功發送至群組 ${code}！` });
        }
      } catch (err) {
        const errData = err.originalError?.response?.data || err.response?.data || err.data;
        if (errData && typeof errData.message === 'string' && errData.message.toLowerCase().includes('monthly limit')) {
          return client.replyMessage(event.replyToken, { type: 'text', text: `❌ 廣播發送失敗：您的 LINE 官方帳號本月免費主動推播額度（Push Message）已達上限！請至 LINE Official Account Manager 後台升級方案。` });
        }
        return client.replyMessage(event.replyToken, { type: 'text', text: `❌ 廣播發送失敗，可能是機器人不在目標群組中，或是無權限發言。` });
      }
      return null;
    }

    if (isListCmd || isMentionPushCmd || text === '接龍狀況' || text === '接龍狀態' || text === '接龍查詢' || isPlusMinus) {
      const isMentionPush = isMentionPushCmd;
      
      if (isMentionPush && !isAdmin) {
          return client.replyMessage(event.replyToken, { type: 'text', text: '❌ 只有管理員可以使用「推播提醒」功能喔！' });
      }

      const groupMatch = text.match(/群組(?:[:：])?\s*(?:\{|｛)(.*?)(?:\}|｝)/) || text.match(/群組[:：]\s*(\d{4})/);
      let targetGid = gid;
      if (groupMatch) {
          const code = groupMatch[1].trim();
          if (groupCodes[code]) {
              targetGid = groupCodes[code];
          } else {
              return client.replyMessage(event.replyToken, { type: 'text', text: `找不到代碼為 ${code} 的群組。` });
          }
      }

      let keyword = text.replace(/接龍名單/, '').replace(/推播提醒/, '').replace(/接龍狀況/, '').replace(/接龍狀態/, '').replace(/接龍查詢/, '');
      if (groupMatch) keyword = keyword.replace(groupMatch[0], '');
      keyword = keyword.replace(/\[系統代發\]/g, '').trim();
      if (isPlusMinus) keyword = '';
      
      const getGameTime = (g) => {
        const ymdParts = parseGameDateYmd(g);
        if (!ymdParts) return g.startTime || 0;

        let hour = 23, minute = 59;
        if (g.time) {
           const tm = g.time.match(/([01]?[0-9]|2[0-3]):([0-5][0-9])/g);
           if (tm && tm.length > 0) {
              const parts = tm[tm.length - 1].split(':');
              hour = parseInt(parts[0], 10);
              minute = parseInt(parts[1], 10);
           }
        }
        return new Date(ymdParts.year, ymdParts.month - 1, ymdParts.day, hour, minute).getTime();
      };

      let groupGames = Object.values(games)
        .filter(g => (g.gid === targetGid || (g.targetGids && g.targetGids.includes(targetGid))) && g.active && !g.isManualEnded)
        .sort((a, b) => getGameTime(a) - getGameTime(b));
      
      if (keyword) {
          groupGames = groupGames.filter(g => g.title.includes(keyword));
      }

      if (isPlusMinus && !verifiedSystemAction) {
          const hint = extractPlusMinusHint(cleanText);
          // 場次比對只決定要不要回覆，字卡仍須列出全部場次（同「接龍狀況」）
          if (hint && hintLooksLikeSession(hint) && !groupGames.some(g => sessionHintMatches(g, hint))) {
              return null;
          }
      }
      
      if (groupGames.length === 0) {
          if (isPlusMinus) return null;
          const emptyText = keyword ? `找不到包含「${keyword}」的場次喔！` : `目前群組內沒有正在進行的場次喔！`;
          return client.replyMessage(event.replyToken, { type: 'text', text: emptyText });
      }

      const liffBaseUrl = process.env.LIFF_ID ? `https://liff.line.me/${process.env.LIFF_ID}?gid=${targetGid}` : null;
      if (!liffBaseUrl) {
        return client.replyMessage(event.replyToken, { type: 'text', text: '尚未設定大廳網址 (LIFF_ID)' });
      }

      // Generate the status summary bubble
      const statusBubble = generateStatusBubble(groupGames, liffBaseUrl, cleanText, isPlusMinus, verifiedSystemAction ? verifiedSystemAction.gameId : '');

      // Generate the full carousel (Status Bubble + Detail Bubbles + Mentions)
      const messagesToSend = await generatePushMentionMessages(groupGames, targetGid, isMentionPush, nameToUidMap, statusBubble);
      
      // If the incoming event is a verified bump notification and not already a full mention push, append the bump mention message
      if (!isMentionPush && isPlusMinus) {
        const bumpMentionMsg = await buildBumpMentionMessage(cleanText, groupGames, targetGid, gid);
        if (bumpMentionMsg) {
          messagesToSend.push(bumpMentionMsg);
        }
      }
      
      // Helper function to strip internal properties
      const getCleanMessages = (msgs) => {
          return msgs.map(m => {
              const copy = { ...m };
              if (copy._names) delete copy._names;
              return copy;
          });
      };

      // Helper function to convert textV2 with substitution to standard text
      const convertTextV2ToPlainText = (msg) => {
          if (!msg || msg.type !== 'textV2') return msg;
          let plainText = msg.text || '';
          if (msg.substitution) {
              Object.keys(msg.substitution).forEach(key => {
                  const uName = (msg._names && msg._names[key]) ? msg._names[key] : 'User';
                  plainText = plainText.replace(new RegExp(`\\{${key}\\}`, 'g'), `@${uName}`);
              });
          }
          return { type: 'text', text: plainText };
      };

      // Helper function for recursive retry
      const sendWithRetry = async (messages, usePush = false, currentTargetGid = gid, retryCount = 0) => {
          try {
              if (usePush) {
                  await client.pushMessage(currentTargetGid, getCleanMessages(messages));
              } else {
                  await client.replyMessage(event.replyToken, getCleanMessages(messages));
              }
          } catch (e) {
              const errData = e.originalError?.response?.data || e.response?.data || e.data;
              
              let hasMentionError = false;
              const badKeys = [];
              
              if (errData && errData.details && Array.isArray(errData.details)) {
                  let fallbackMsgIdx = -1;
                  const msgMatch = (errData.message || '').match(/messages\[(\d+)\]/);
                  if (msgMatch && msgMatch[1]) {
                      fallbackMsgIdx = parseInt(msgMatch[1], 10);
                  }

                  errData.details.forEach(d => {
                      const isMentionIssue = (d.message && (
                          d.message.toLowerCase().includes('mention') ||
                          d.message.toLowerCase().includes('not found') ||
                          d.message.toLowerCase().includes('invalid') ||
                          d.message.toLowerCase().includes('user')
                      )) || (d.property && (
                          d.property.includes('substitution') ||
                          d.property.includes('mention')
                      ));

                      if (isMentionIssue && d.property) {
                          hasMentionError = true;
                          let msgIdx = fallbackMsgIdx;
                          const msgIdxMatch = d.property.match(/messages\[(\d+)\]/);
                          if (msgIdxMatch && msgIdxMatch[1]) {
                              msgIdx = parseInt(msgIdxMatch[1], 10);
                          }
                          
                          const subKeyMatch = d.property.match(/substitution(?:\[["']?([^"'\]]+)["']?\]|\.([^.\[\]]+))/);
                          if (subKeyMatch) {
                              const subKey = subKeyMatch[1] || subKeyMatch[2];
                              if (subKey) {
                                  badKeys.push({ msgIdx, subKey });
                              }
                          }
                      }
                  });
              }
              
              if (!hasMentionError && errData && typeof errData.message === 'string' && (errData.message.includes('substitution') || errData.message.includes('mention'))) {
                  hasMentionError = true;
              }

              // Retry limit to avoid infinite loop (max 30 retries)
              if (hasMentionError && retryCount < 30) {
                  const retryMessages = JSON.parse(JSON.stringify(messages));
                  
                  if (badKeys.length > 0) {
                      badKeys.forEach(({ msgIdx, subKey }) => {
                          if (msgIdx === -1) {
                              for (let m of retryMessages) {
                                  if (m.type === 'textV2' && m.substitution && m.substitution[subKey]) {
                                      const uName = (m._names && m._names[subKey]) ? m._names[subKey] : 'User';
                                      m.text = m.text.replace(new RegExp(`\\{${subKey}\\}`, 'g'), `@${uName}`);
                                      delete m.substitution[subKey];
                                  }
                              }
                          } else {
                              const m = retryMessages[msgIdx];
                              if (m && m.type === 'textV2' && m.substitution && m.substitution[subKey]) {
                                  const uName = (m._names && m._names[subKey]) ? m._names[subKey] : 'User';
                                  m.text = m.text.replace(new RegExp(`\\{${subKey}\\}`, 'g'), `@${uName}`);
                                  delete m.substitution[subKey];
                              }
                          }
                      });
                  } else {
                      for (let i = 0; i < retryMessages.length; i++) {
                          if (retryMessages[i].type === 'textV2') {
                              retryMessages[i] = convertTextV2ToPlainText(retryMessages[i]);
                          }
                      }
                  }
                  
                  for (let m of retryMessages) {
                      if (m.type === 'textV2' && (!m.substitution || Object.keys(m.substitution).length === 0)) {
                          m.type = 'text';
                          delete m.substitution;
                      }
                  }
                  
                  return await sendWithRetry(retryMessages, true, currentTargetGid, retryCount + 1);
              }

              const isMonthlyLimit = errData && (
                  (typeof errData.message === 'string' && errData.message.toLowerCase().includes('monthly limit')) ||
                  (Array.isArray(errData.details) && errData.details.some(d => (d.message || '').toLowerCase().includes('monthly limit')))
              );

              if (isMonthlyLimit) {
                  recordSystemLog('系統', 'LINE API 額度', 'LINE 官方帳號本月主動推播額度 (Push Message) 已用盡', errData);
                  if (currentTargetGid !== gid || usePush) {
                      client.replyMessage(event.replyToken, { type: 'text', text: `⚠️ 發送失敗：LINE 官方帳號本月免費主動推播額度（Push Message）已達上限！請至 LINE Official Account Manager 後台升級方案，或待下個月初重置。` }).catch(() => null);
                  }
                  return;
              }

              if (currentTargetGid !== gid) {
                  const errDetail = JSON.stringify(errData || e.message);
                  client.replyMessage(event.replyToken, { type: 'text', text: `❌ 推播失敗，錯誤內容：\n${errDetail}` }).catch(() => null);
              } else {
                  await fallback(errData || e.message);
              }
          }
      };

      const fallback = async (errDetail) => {
          const errDetailStr = JSON.stringify(errDetail).substring(0, 300);
          
          if (errDetailStr.toLowerCase().includes('monthly limit')) {
              recordSystemLog('系統', 'LINE API 額度', 'LINE 官方帳號本月主動推播額度 (Push Message) 已用盡', errDetail);
              return;
          }

          const fallbackMessages = messagesToSend.map(m => {
              if (m.type === 'textV2') {
                  return convertTextV2ToPlainText(m);
              }
              if (m.type === 'text' && m.mention) {
                  const copy = { ...m };
                  delete copy.mention;
                  return copy;
              }
              if (m.type === 'flex') {
                  // Flex message failed - convert to plain text summary
                  const games = groupGames.map(g => {
                      let totalLen = 0;
                      let totalLimit = 0;
                      if (g.sections) g.sections.forEach(s => { totalLen += (s.list||[]).length; totalLimit += (s.limit||0); });
                      return `🏸 ${g.title}：${totalLen}${totalLimit > 0 ? '/'+totalLimit : ''}人`;
                  });
                  return { type: 'text', text: '📋 接龍狀況（字卡顯示失敗，改以純文字）\n' + games.join('\n') };
              }
              return m;
          });
          console.log(`[ERROR] 字卡/標記發送異常。\n除錯資訊: ${errDetailStr}\nWebhook UID: ${event.source.userId}`);
          try {
              await client.pushMessage(gid, getCleanMessages(fallbackMessages));
          } catch (e2) {
              const e2Data = e2.originalError?.response?.data || e2.response?.data || e2.data;
              const isE2Limit = e2Data && typeof e2Data.message === 'string' && e2Data.message.toLowerCase().includes('monthly limit');
              if (isE2Limit) {
                  recordSystemLog('系統', 'LINE API 額度', 'LINE 官方帳號本月主動推播額度 (Push Message) 已用盡', e2Data);
              } else {
                  console.log(`[ERROR] fallback push failed: ${e2.message}\nerrDetail: ${errDetailStr}`);
                  recordSystemLog('系統', 'Webhook', '字卡發送失敗', e2);
              }
          }
      };

      await sendWithRetry(messagesToSend, targetGid !== gid, targetGid);
      return null;
    }
    
    if (text === '超級清空') {
      if (!isSuperAdmin(uid)) {
        return client.replyMessage(event.replyToken, { type: 'text', text: '❌ 只有超級管理員能使用「超級清空」喔！' });
      }
      const count = Object.keys(games).length;
      const allKeys = Object.keys(games);
      allKeys.forEach(k => delete games[k]);
      for (const k of allKeys) await saveGame(k, true);
      await saveCurrentListSnapshot(null, false);
      pendingSaves.add('__force_save__');
      await flushFileSave();
      return await client.replyMessage(event.replyToken, { type: 'text', text: `💥 超級清空啟動！已強制刪除伺服器上所有群組的 ${count} 個場次。` });
    }

    if (text === '測試場次') {
        const myGames = Object.values(games).map(g => `ID: ${g.gameId}, GID: ${g.gid}, Title: ${g.title}`).join('\n');
        return client.replyMessage(event.replyToken, { type: 'text', text: `Games in memory:\n${myGames || 'none'}\nCurrent GID: ${gid}` });
    }

    if (/^接龍修改\s+/.test(text)) {
      const titleMatch = text.match(/標題\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:日期|時間|地點|費用|人數|候補|備註|名單|$))))/);
      const dateMatch = text.match(/日期\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|時間|地點|費用|人數|候補|備註|名單|$))))/);
      const timeMatch = text.match(/時間\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|地點|費用|人數|候補|備註|名單|$))))/);
      const locMatch = text.match(/地點\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|費用|人數|候補|備註|名單|匿名名單|$))))/);
      const feeMatch = text.match(/費用\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|人數|候補|備註|名單|匿名名單|$))))/);
      const noteMatch = text.match(/備註\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|費用|人數|候補|名單|標籤|匿名名單|$))))/);
      const tagMatch = text.match(/標籤\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|費用|人數|候補|備註|名單|匿名名單|$))))/);
      const listMatch = text.match(/名單\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|費用|人數|候補|備註|標籤|匿名名單|$))))/);
      const anonMatch = text.match(/匿名名單\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|提醒時間|地點|費用|人數|候補|備註|標籤|名單|$))))/);
      const publishMatch = text.match(/發布時間\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|提醒時間|地點|費用|人數|候補|備註|標籤|名單|匿名名單|$))))/);
      const reminderMatch = text.match(/提醒時間\s*[:：]?\s*(?:[{\uff5b]([\s\S]*?)[}\uff5d]|([^\n]*?(?=\s*(?:標題|日期|時間|發布時間|地點|費用|人數|候補|備註|標籤|名單|匿名名單|$))))/);
      
      const limitMatch = text.match(/人數\s*[:：]?\s*(?:[{\uff5b](\d+)[}\uff5d]|(\d+))/);
      const backupMatch = text.match(/候補\s*[:：]?\s*(?:[{\uff5b](\d+)[}\uff5d]|(\d+))/);
      const hasAnyEditField = !!(titleMatch || dateMatch || timeMatch || locMatch || feeMatch || noteMatch || tagMatch || listMatch || anonMatch || publishMatch || reminderMatch || limitMatch || backupMatch);
      if (!hasAnyEditField) return null;
      
      // 取出除了 "接龍修改" 與 屬性 以外的文字當作 keyword
      let keyword = text.replace('接龍修改', '').trim();
      if (titleMatch) keyword = keyword.replace(titleMatch[0], '');
      if (dateMatch) keyword = keyword.replace(dateMatch[0], '');
      if (timeMatch) keyword = keyword.replace(timeMatch[0], '');
      if (locMatch) keyword = keyword.replace(locMatch[0], '');
      if (feeMatch) keyword = keyword.replace(feeMatch[0], '');
      if (noteMatch) keyword = keyword.replace(noteMatch[0], '');
      if (limitMatch) keyword = keyword.replace(limitMatch[0], '');
      if (backupMatch) keyword = keyword.replace(backupMatch[0], '');
      if (tagMatch) keyword = keyword.replace(tagMatch[0], '');
      if (listMatch) keyword = keyword.replace(listMatch[0], '');
      if (anonMatch) keyword = keyword.replace(anonMatch[0], '');
      if (publishMatch) keyword = keyword.replace(publishMatch[0], '');
      if (reminderMatch) keyword = keyword.replace(reminderMatch[0], '');
      keyword = keyword.trim();

      let groupGames = Object.values(games).filter(g => (g.gid === gid || (g.targetGids && g.targetGids.includes(gid))) && g.active);
      if (groupGames.length === 0) {
          return await client.replyMessage(event.replyToken, { type: 'text', text: '目前沒有進行中的場次可以修改喔！' });
      }

      let targetGame = null;
      if (keyword) {
        targetGame = groupGames.find(g => g.title.includes(keyword));
        if (!targetGame) {
           return await client.replyMessage(event.replyToken, { type: 'text', text: `找不到包含「${keyword}」的場次喔！` });
        }
      } else {
        if (groupGames.length > 1) {
           targetGame = groupGames.sort((a,b) => b.startTime - a.startTime)[0];
        } else {
           targetGame = groupGames[0];
        }
      }

      const prevAutoTitle = [targetGame.date, targetGame.time, targetGame.location].filter(Boolean).join(' ');
      if (dateMatch) {
        targetGame.date = (dateMatch[1] || dateMatch[2]).trim();
        targetGame.dateIso = extractDateIso('', targetGame.date);
      }
      if (timeMatch) targetGame.time = (timeMatch[1] || timeMatch[2]).trim();
      if (locMatch) targetGame.location = (locMatch[1] || locMatch[2]).trim();
      if (feeMatch) targetGame.fee = (feeMatch[1] || feeMatch[2]).trim();
      
      if (titleMatch) {
         targetGame.title = (titleMatch[1] || titleMatch[2]).trim();
      } else if (dateMatch || timeMatch || locMatch) {
         // 若原本是自動生成的標題（非自訂標題），才同步更新自動標題
         const currentTitleWasAuto = targetGame.title === prevAutoTitle;
         if (targetGame.title === '羽球接龍' || currentTitleWasAuto) {
             const newAuto = [targetGame.date, targetGame.time, targetGame.location].filter(Boolean).join(' ');
             if (newAuto) targetGame.title = newAuto;
         }
      }

      if (limitMatch && targetGame.sections[0]) targetGame.sections[0].limit = parseInt(limitMatch[1] || limitMatch[2], 10);
      if (backupMatch && targetGame.sections[0]) targetGame.sections[0].backupLimit = parseInt(backupMatch[1] || backupMatch[2], 10);
      if (noteMatch) {
        const n = (noteMatch[1] || noteMatch[2]).trim();
        targetGame.note = n === '無' || n === '空' ? '' : n;
      }
      if (tagMatch) {
        targetGame.tag = (tagMatch[1] || tagMatch[2]).trim();
      }
      if (listMatch && targetGame.sections[0]) {
         const listStr = (listMatch[1] || listMatch[2]).trim();
         const rawList = listStr.split(/[\s,、，]+/).map(n => n.trim()).filter(Boolean);
         let newList = [];
         let newLevelMap = { ...(targetGame.levelMap || {}) };
         let newPaidMap = { ...(targetGame.paidMap || {}) };
         rawList.forEach(n => {
           let isPaid = false;
           if (n.endsWith('$') || n.endsWith('＄') || n.endsWith('(已繳費)') || n.endsWith('（已繳費）')) {
               isPaid = true;
               n = n.replace(/[\$＄]$/, '').replace(/\(已繳費\)$/, '').replace(/（已繳費）$/, '');
           }
           const match = n.match(/^(.*?)(?:[\(\[（](.*?)[\)\]）]|-(.*?))$/);
           if (match) {
             const trueName = match[1].trim();
             const lvl = (match[2] || match[3]).trim();
             newList.push(trueName);
             newLevelMap[trueName] = lvl;
             if (isPaid) newPaidMap[trueName] = true;
           } else {
             newList.push(n);
             if (isPaid) newPaidMap[n] = true;
           }
         });
         targetGame.sections[0].list = newList;
         targetGame.levelMap = newLevelMap;
         targetGame.paidMap = newPaidMap;
      }
      if (anonMatch && targetGame.sections[0]) {
         targetGame.sections[0].list = targetGame.sections[0].list.filter(n => n !== '__ANON__');
         const anonStr = (anonMatch[1] || anonMatch[2]).trim();
         const num = parseInt(anonStr, 10);
         if (!isNaN(num)) {
             for(let i=0; i<num; i++) targetGame.sections[0].list.push('__ANON__');
         } else {
             const anons = anonStr.split(/[\s,、，]+/).map(n => n.trim()).filter(Boolean);
             for(let i=0; i<anons.length; i++) targetGame.sections[0].list.push('__ANON__');
         }
      }
      if (publishMatch) targetGame.scheduleTime = futureTaipeiTime((publishMatch[1] || publishMatch[2] || '').trim());
      if (reminderMatch) targetGame.reminderTime = futureTaipeiTime((reminderMatch[1] || reminderMatch[2] || '').trim());
      
      await saveGame(targetGame.gameId, true);
      return await sendLobbyLink(event.replyToken, gid, `✏️ 已成功修改場次：${targetGame.title}`);
    }

    if (text === '大廳' || text === '接龍大廳') {
      return await sendLobbyLink(event.replyToken, gid);
    }

    // 接龍狀況/名單/+1/-1 已整合至上方統一的 Carousel 區塊處理

  } catch (e) {
    console.error('Logic Error:', e);
    recordSystemLog('系統', 'Logic', '處理訊息事件時發生未預期錯誤', e);
    const errorMsg = e.originalError?.response?.data 
                   ? JSON.stringify(e.originalError.response.data) 
                   : String(e);
    try {
      if (gid) {
        await client.pushMessage(gid, { type: 'text', text: `❌ 機器人發生系統錯誤，已攔截：\n${errorMsg}` });
      }
    } catch (pushErr) {
      console.error('Failed to push error message:', pushErr);
    }
  }
}

// --- 工具函式 ---
async function getName(gid, uid) {
  // 使用快取減少 API 呼叫以節省額度
  const cacheKey = `${gid}_${uid}`;
  const now = Date.now();
  
  // 檢查快取
  if (userNameCache.has(cacheKey)) {
    const cached = userNameCache.get(cacheKey);
    if (now - cached.timestamp < CACHE_EXPIRY) {
      return cached.name; // 返回快取的名稱
    } else {
      userNameCache.delete(cacheKey); // 快取過期，刪除
    }
  }
  
  try {
    const profile = (gid.startsWith('C') || gid.startsWith('R')) 
      ? await client.getGroupMemberProfile(gid, uid) 
      : await client.getProfile(uid);
    const name = profile.displayName;
    
    // 存入快取
    userNameCache.set(cacheKey, { name, timestamp: now });
    
    // 定期清理過期快取（每100次呼叫時檢查一次）
    if (userNameCache.size > 1000) {
      for (const [key, value] of userNameCache.entries()) {
        if (now - value.timestamp >= CACHE_EXPIRY) {
          userNameCache.delete(key);
        }
      }
    }
    
    return name;
  } catch (e) { 
    // API 失敗時使用快取的最後已知名稱，或返回預設值
    if (userNameCache.has(cacheKey)) {
      return userNameCache.get(cacheKey).name;
    }
    return '球友'; 
  }
}

function addToList(gid, idx, name, meta = {}, waitForCsv = false) {
  if (!games[gid].sections[idx]) return null;
  // 匿名占位符允許重複出現
  if (name === '__ANON__') {
    games[gid].sections[idx].list.push(name);
    return null;
  }
  if (!games[gid].sections[idx].list.includes(name)) {
    games[gid].sections[idx].list.push(name);
    if (meta && meta.uid) {
      if (!games[gid].uidMap) games[gid].uidMap = {};
      games[gid].uidMap[name] = meta.uid;
      nameToUidMap.set(`${gid}_${name}`, meta.uid);
    }
    if (meta && meta.level) {
      if (!games[gid].levelMap) games[gid].levelMap = {};
      games[gid].levelMap[name] = meta.level;
    }
    return null;
  }
  return null;
}

async function removeFromList(gid, name, meta = {}, waitForCsv = false) {
  games[gid].sections.forEach((s, idx) => {
    const i = s.list.indexOf(name);
    if (i > -1) {
      s.list.splice(i, 1);
      nameToUidMap.delete(`${gid}_${name}`);
    }
  });
}

async function removeAnon(gid, meta = {}, waitForCsv = false) {
  const s = games[gid].sections[0];
  if (!s) return;
  for (let i = s.list.length - 1; i >= 0; i--) {
    if (s.list[i] === '__ANON__') {
      s.list.splice(i, 1);
      // 不記錄到 CSV（只保存名單快照）
      return;
    }
  }
}

async function sendList(token, gameId, prefix = "") {
  const g = games[gameId];
  if (!g) return;
  
  let msg = prefix ? `${prefix}\n` : '';
  msg += `🏸 ${g.title}`;
  
  // 顯示簡短統計
  if (g.sections && g.sections.length > 0) {
    let listCount = 0;
    let limit = 0;
    g.sections.forEach(s => {
      listCount += (s.list || []).length;
      limit += s.limit || 0;
    });
    msg += `\n目前報名：${listCount} / ${limit} 人`;
  }

  if (g.note) msg += `\n📝 ${g.note}`;
  
  const pushTargets = g.targetGids || [g.gid];
  
  if (token) {
    let replyMsg = msg;
    if (process.env.LIFF_ID) {
      replyMsg += `\n\n👇 點擊下方連結開啟快速報名與查看名單\nhttps://liff.line.me/${process.env.LIFF_ID}?gid=${g.gid}`;
    }
    return await client.replyMessage(token, { type: 'text', text: replyMsg.trim() });
  }
  // 若無 token 則使用 Push Message (用於定時推播)
  for (const targetGid of pushTargets) {
    let currentMsg = msg;
    if (process.env.LIFF_ID) {
      currentMsg += `\n\n👇 點擊下方連結開啟快速報名與查看名單\nhttps://liff.line.me/${process.env.LIFF_ID}?gid=${targetGid}`;
    }
    try {
      await pushToAdmins(targetGid, { type: 'text', text: currentMsg.trim() });
    } catch (e) {
      console.error(`pushToAdmins failed for ${targetGid}:`, e);
    }
  }
}

// 代理推播：將群組訊息轉送給群組管理員 (作為備用推播)
async function pushToAdmins(targetGid, messages) {
  // 因應要求，暫停所有需要消耗推播額度的發話代理功能
  return;
  
  if (!targetGid) return;
  const admins = groupAdmins[targetGid];
  if (!admins || admins.size === 0) {
    console.log(`[Admin Proxy] 群組 ${targetGid} 沒有設定管理員，放棄發送。`);
    return;
  }

  const groupName = groupSettings[targetGid]?.groupName || groupSettings[targetGid]?.lobbyTitle || '您的群組';
  const prefixMsg = { 
    type: 'text', 
    text: `🔔 【系統通知】\n此為「${groupName}」的事件，請協助轉發以下訊息至群組：` 
  };

  const msgsArray = Array.isArray(messages) ? messages : [messages];
  const finalMessages = [prefixMsg, ...msgsArray];

  for (const adminUid of admins) {
    try {
      await client.pushMessage(adminUid, finalMessages);
      console.log(`[Admin Proxy] 已發送通知給管理員: ${adminUid}`);
    } catch (e) {
      console.error(`[Admin Proxy] 發送給管理員 ${adminUid} 失敗:`, e);
    }
  }
}

const port = process.env.PORT || 5000;
const AUTO_WAKE_ENABLED = (process.env.AUTO_WAKE_ENABLED || 'true').toLowerCase() !== 'false';
const AUTO_WAKE_INTERVAL_MINUTES = Math.max(5, parseInt(process.env.AUTO_WAKE_INTERVAL_MINUTES || '10', 10) || 10);

// 內部定時器：定期訪問自己的健康檢查端點以保持喚醒
async function pingSelf() {
  // 優先使用 RENDER_EXTERNAL_URL，如果沒有則嘗試其他環境變數或使用 localhost
  const baseUrl = process.env.RENDER_EXTERNAL_URL || 
                  process.env.APP_URL || 
                  process.env.URL || 
                  `http://localhost:${port}`;
  const healthUrl = `${baseUrl}/health`;
  
  try {
    const url = new URL(healthUrl);
    const isHttps = url.protocol === 'https:';
    const httpModule = isHttps ? https : http;
    const defaultPort = isHttps ? 443 : 80;
    
    const options = {
      hostname: url.hostname,
      port: url.port || defaultPort,
      path: url.pathname,
      method: 'GET',
      timeout: 10000 // 10秒超時
    };
    
    return new Promise((resolve, reject) => {
      const req = httpModule.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          // 只在錯誤時記錄，成功時減少日誌輸出
          resolve();
        });
      });
      
      req.on('error', (err) => {
        // 只在連續失敗時記錄，避免日誌過多
        logToFile(`[ERROR] [PING] Self-ping failed: ${err.message}`);
        reject(err);
      });
      
      req.on('timeout', () => {
        req.destroy();
        logToFile(`[ERROR] [PING] Self-ping timeout`);
        reject(new Error('Request timeout'));
      });
      
      req.setTimeout(10000);
      req.end();
    });
  } catch (err) {
    logToFile(`[ERROR] [PING] Self-ping error: ${err.message}`);
  }
}

// Graceful shutdown：確保資料寫入
async function gracefulShutdown() {
  console.log('🛑 正在關閉服務器，確保資料寫入...');
  isShuttingDown = true;
  
  // 等待所有待寫入的資料
  if (saveFileTimeout) {
    clearTimeout(saveFileTimeout);
    saveFileTimeout = null;
  }
  await flushFileSave();
  
  // 等待所有 CSV 寫入完成
  try {
    await regCsvWriteChain;
    
    // 如果使用 GitHub 模式，確保最後的內容已寫入
    if (USE_GITHUB && regCsvContent) {
      await writeCsvToGitHub(regCsvContent, 'Final save before shutdown');
    }
    
    console.log('✅ 所有資料已寫入完成');
  } catch (e) {
    console.error('⚠️ CSV 寫入過程中發生錯誤:', e);
  }
  
  process.exit(0);
}

// 監聽關閉信號
process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

app.use(express.json());

// ==========================================
// 🛒 團購專區 API 端點 (Group Buy REST APIs)
// ==========================================

// 取得所有團購列表 (支援多團購活動同時呈現於大廳)
app.get('/api/groupbuy_list', (req, res) => {
  const list = Object.entries(groupBuyData)
    .filter(([id, gb]) => id !== GROUPBUY_PROFILES_KEY && gb && typeof gb === 'object' && !Array.isArray(gb))
    .map(([id, gb]) => ({
    id,
    active: !!gb.active,
    title: gb.title || '團購專區',
    notice: gb.notice || '',
    itemCount: Array.isArray(gb.items) ? gb.items.length : 0,
    orderCount: gb.orders ? Object.keys(gb.orders).length : 0,
    hiddenFromLobby: !!gb.hiddenFromLobby
  }));
  res.json({ success: true, list });
});

// 管理員建立全新團購活動
app.post('/api/groupbuy_create', async (req, res) => {
  const { title, items } = req.body || {};
  const newGid = 'gb_' + Date.now();
  const defaultData = groupBuyData['default'] || {};
  
  groupBuyData[newGid] = {
    id: newGid,
    active: false,
    title: title || '🛒 全新團購活動專區',
    notice: '📢 歡迎選購！請填寫姓名電話，送出後請完成轉帳。',
    paymentSettings: defaultData.paymentSettings || {
      linePayLink: '',
      linePayQrUrl: '',
      bankCode: '822',
      bankName: '中國信託',
      bankAccount: '1234-5678-9012',
      bankAccountName: '團購主辦人'
    },
    items: Array.isArray(items) && items.length > 0 ? items : getZhanRongDefaultItems(),
    orders: {}
  };

  await saveGroupBuyStorage();
  if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid: newGid, data: groupBuyData[newGid] });
  res.json({ success: true, gid: newGid, data: groupBuyData[newGid] });
});

// 取得該群組團購狀態
app.get('/api/groupbuy/:gid', (req, res) => {
  const gid = req.params.gid || 'default';
  const data = getGroupBuyInfo(gid);
  res.json({ success: true, data });
});

// 開啟/關閉團購
app.post('/api/groupbuy/:gid/toggle', async (req, res) => {
  const gid = req.params.gid || 'default';
  const { uid, active, hiddenFromLobby } = req.body || {};
  const gb = getGroupBuyInfo(gid);
  
  if (typeof active === 'boolean') {
    gb.active = active;
  } else if (hiddenFromLobby === undefined) {
    gb.active = !gb.active;
  }
  
  if (hiddenFromLobby !== undefined) {
    gb.hiddenFromLobby = hiddenFromLobby;
  }
  
  await saveGroupBuyStorage();
  if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: gb });
  res.json({ success: true, active: gb.active });
});

// 儲存團購設定
app.post('/api/groupbuy/:gid/settings', async (req, res) => {
  const gid = req.params.gid || 'default';
  const { uid, title, notice, hiddenFromLobby, paymentSettings, items } = req.body;
  const gb = getGroupBuyInfo(gid);
  if (title !== undefined) gb.title = title;
  if (notice !== undefined) gb.notice = notice;
  if (hiddenFromLobby !== undefined) gb.hiddenFromLobby = hiddenFromLobby;
  if (paymentSettings) gb.paymentSettings = { ...gb.paymentSettings, ...paymentSettings };
  if (Array.isArray(items)) gb.items = items;
  await saveGroupBuyStorage();
  if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: gb });
  res.json({ success: true, data: gb });
});

// 儲存為「一鍵帶入」預設範本
app.post('/api/groupbuy/:gid/save_preset', async (req, res) => {
  const { items, presetName } = req.body || {};
  if (!Array.isArray(items)) {
    return res.status(400).json({ success: false, error: '無效的商品資料' });
  }
  defaultMenuItems = items;
  try {
    const dataToSave = { presetName: presetName || '展榮商號 鹿港傳承名產', items };
    await fs.promises.writeFile(DEFAULT_MENU_FILE, JSON.stringify(dataToSave, null, 2), 'utf8');
    res.json({ success: true, count: items.length, presetName: dataToSave.presetName });
  } catch(e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// 新增或編輯商品品項
app.post('/api/groupbuy/:gid/item/save', async (req, res) => {
  const gid = req.params.gid || 'default';
  const { uid, item } = req.body;
  if (!item || !item.name || item.price === undefined) {
    return res.status(400).json({ success: false, error: '缺少商品名稱或價格' });
  }

  const gb = getGroupBuyInfo(gid);
  if (!Array.isArray(gb.items)) gb.items = [];

  const existingIdx = gb.items.findIndex(i => i.id === item.id);
  const itemObj = {
    id: item.id || 'gb_item_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
    name: item.name,
    price: Number(item.price) || 0,
    category: item.category || '自訂商品',
    unit: item.unit || '份',
    description: item.description || '',
    contents: item.contents || '',
    imageUrl: item.imageUrl || '',
    linkUrl: item.linkUrl || '',
    linkText: item.linkText || '點我進入'
  };

  if (existingIdx >= 0) {
    gb.items[existingIdx] = itemObj;
  } else {
    gb.items.unshift(itemObj); // 新新增置頂
  }

  await saveGroupBuyStorage();
  if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: gb });
  res.json({ success: true, data: itemObj });
});

// 刪除商品品項
app.post('/api/groupbuy/:gid/item/delete', async (req, res) => {
  const gid = req.params.gid || 'default';
  const { uid, itemId } = req.body;
  const gb = getGroupBuyInfo(gid);
  if (Array.isArray(gb.items)) {
    gb.items = gb.items.filter(i => i.id !== itemId);
  }
  await saveGroupBuyStorage();
  if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: gb });
  res.json({ success: true });
});

// 批量修改分類名稱
app.post('/api/groupbuy/:gid/category/rename', async (req, res) => {
  const gid = req.params.gid || 'default';
  const { uid, oldName, newName } = req.body;
  const gb = getGroupBuyInfo(gid);
  if (Array.isArray(gb.items)) {
    gb.items.forEach(i => {
      if (i.category === oldName) {
        i.category = newName;
      }
    });
  }
  await saveGroupBuyStorage();
  if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: gb });
  res.json({ success: true });
});
// 下單
app.post('/api/groupbuy/:gid/order', async (req, res) => {
  const gid = req.params.gid || 'default';
  const { uid, userName, userPhone, items, paymentMethod, paymentNote, note, anonymous } = req.body;
  const gb = getGroupBuyInfo(gid);
  if (!gb || !gb.active) {
    return res.status(403).json({ success: false, error: '團購已關閉' });
  }
  if (!uid || !userName) {
    return res.status(400).json({ success: false, error: '缺少使用者資訊' });
  }
  if (!gb.orders) gb.orders = {};
  const orderKey = uid;
  const oldKey = findGroupBuyOrderKey(gb.orders, uid, userName, userPhone);

  let totalAmount = 0;
  if (items && gb.items) {
    for (const [itemId, qty] of Object.entries(items)) {
      const p = gb.items.find(i => i.id === itemId);
      if (p && qty > 0) {
        totalAmount += (p.price || 0) * qty;
      }
    }
  }

  const existingOrder = (oldKey && gb.orders[oldKey]) || {};
  gb.orders[orderKey] = {
    userId: uid,
    userName,
    userPhone: userPhone || '',
    items: items || {},
    totalAmount,
    paymentMethod: paymentMethod || 'p2p_linepay',
    paymentNote: paymentNote || '',
    paymentStatus: existingOrder.paymentStatus || 'unverified',
    note: note || '',
    anonymous: !!anonymous,
    updatedAt: new Date().toISOString()
  };
  if (oldKey && oldKey !== orderKey) {
    delete gb.orders[oldKey];
  }
  upsertGroupBuyBuyerProfile(uid, userName, userPhone);

  await saveGroupBuyStorage();
  if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: gb });
  res.json({ success: true, order: gb.orders[orderKey] });
});

// 標記核對付款
app.post('/api/groupbuy/:gid/mark_paid', async (req, res) => {
  const gid = req.params.gid || 'default';
  const { uid, targetUid, status } = req.body;
  const gb = getGroupBuyInfo(gid);
  if (gb.orders && gb.orders[targetUid]) {
    gb.orders[targetUid].paymentStatus = status || 'paid';
    await saveGroupBuyStorage();
    if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: gb });
  }
  res.json({ success: true });
});

// 清空所有訂單
app.post('/api/groupbuy/:gid/clear_orders', async (req, res) => {
  const gid = req.params.gid || 'default';
  const { uid } = req.body;
  const gb = getGroupBuyInfo(gid);
  gb.orders = {};
  if (groupBuyOrdersStore[gid]) delete groupBuyOrdersStore[gid];
  await saveGroupBuyStorage();
  if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: gb });
  res.json({ success: true });
});

// 刪除單筆訂單
app.post('/api/groupbuy/:gid/delete_order', async (req, res) => {
  const gid = req.params.gid || 'default';
  const { targetUid } = req.body || {};
  const removed = removeGroupBuyOrder(gid, targetUid);
  const gb = getGroupBuyInfo(gid);
  if (removed) {
    await saveGroupBuyStorage();
    if (typeof io !== 'undefined' && io) io.emit('group_buy_state_updated', { gid, data: gb });
  }
  res.json({ success: true, removed: !!removed });
});

// 隱藏的 debug 端點，用來印出當前記憶體狀態
app.get('/api/systemLogs', async (req, res) => {
  const { uid } = req.query;
  if (!isTrueSuperAdmin(uid)) {
    return res.status(403).json({ error: '只有超級管理員能查看系統 LOG' });
  }
  res.json(systemLogs);
});

app.post('/api/systemLogs', (req, res) => {
  const { title, operator, errorMsg, context, producer, uid, source } = req.body || {};
  if (!errorMsg) {
    return res.status(400).json({ success: false, error: '缺少錯誤訊息' });
  }
  if (isNoisyClientSystemLog(title, errorMsg)) {
    return res.json({ success: true, ignored: true });
  }
  let extra = '';
  if (context != null) {
    extra = typeof context === 'string' ? context : JSON.stringify(context);
    if (extra.length > 400) extra = extra.substring(0, 400);
  }
  const clientIp = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
  const finalSource = source || (req.headers['user-agent']?.includes('Mobile') ? '手機網頁' : '電腦網頁');
  const finalProducer = producer || `${operator || '訪客'} (UID: ${uid || '無'}, 來源: ${finalSource}${clientIp ? ', IP: ' + clientIp : ''})`;

  recordSystemLog(
    title || '前端操作',
    operator || '未知',
    extra ? `${errorMsg} | ${extra}` : String(errorMsg),
    null,
    {
      producer: finalProducer,
      uid: uid || '',
      ip: clientIp,
      source: finalSource
    }
  );
  res.json({ success: true });
});

app.post('/api/systemLogs/delete', (req, res) => {
  const { uid, ids, clearAll, olderThanDays } = req.body || {};
  if (!isTrueSuperAdmin(uid)) {
    return res.status(403).json({ error: '只有超級管理員能刪除系統 LOG' });
  }

  const beforeCount = Array.isArray(systemLogs) ? systemLogs.length : 0;
  if (!Array.isArray(systemLogs)) systemLogs = [];

  if (clearAll) {
    systemLogs = [];
  } else if (typeof olderThanDays === 'number' && olderThanDays > 0) {
    const cutoff = Date.now() - olderThanDays * 24 * 60 * 60 * 1000;
    systemLogs = systemLogs.filter(log => {
      const ts = parseSystemLogTs(log);
      if (!ts) return true;
      return ts >= cutoff;
    });
  } else if (Array.isArray(ids) && ids.length > 0) {
    const idSet = new Set(ids.map(v => String(v)));
    systemLogs = systemLogs.filter(log => !idSet.has(String((log && log.id) || '')));
  } else {
    return res.status(400).json({ success: false, error: '請指定要刪除的 LOG' });
  }

  saveSystemLogs();
  res.json({
    success: true,
    deleted: beforeCount - systemLogs.length,
    remaining: systemLogs.length,
    logs: systemLogs
  });
});

app.get('/api/debug_games', (req, res) => {
  res.json({
    total: Object.keys(games).length,
    games: games
  });
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    const nextPort = (port === 3000 ? 5000 : (Number(port) + 1));
    console.log(`⚠️ Port ${port} 已被佔用，自動改用 Port ${nextPort}...`);
    server.listen(nextPort);
  } else {
    console.error('❌ Server error:', err);
  }
});

loadPromise.then(() => {
  server.listen(port, () => {
    const actualPort = server.address().port;
    console.log(`Badminton Bot Running on port ${actualPort}...`);
    
    if (AUTO_WAKE_ENABLED) {
      // 立即執行一次（延遲5秒，確保服務器完全啟動）
      setTimeout(() => {
        pingSelf().catch(console.error);
      }, 5000);
      
      // 依設定頻率執行自我PING
      setInterval(() => {
        pingSelf().catch(console.error);
      }, AUTO_WAKE_INTERVAL_MINUTES * 60 * 1000);
      
      console.log(`✅ 自動喚醒定時器已啟動（每 ${AUTO_WAKE_INTERVAL_MINUTES} 分鐘）`);
      logToFile(`[STARTUP] Auto-wake timer started (every ${AUTO_WAKE_INTERVAL_MINUTES} minutes)`);
    } else {
      console.log('ℹ️ 已停用自動喚醒定時器（AUTO_WAKE_ENABLED=false）');
    }
  });
}).catch(err => {
  console.error('❌ 伺服器啟動初始化失敗:', err);
});

// 設定大廳紀錄「每小時整點」自動儲存上傳
function scheduleHourlySaveLobbyVisits() {
  const now = new Date();
  const delayToNextHour = 3600000 - (now.getMinutes() * 60000 + now.getSeconds() * 1000 + now.getMilliseconds());
  setTimeout(() => {
    saveLobbyVisits().catch(e => console.error(e));
    setInterval(() => {
      saveLobbyVisits().catch(e => console.error(e));
    }, 3600000); // 之後每隔一小時
  }, delayToNextHour);
}
scheduleHourlySaveLobbyVisits();
async function sendLobbyLink(token, gid, prefix = "") {
  let msg = prefix ? `${prefix}\n` : '';
  
  const groupGames = Object.values(games).filter(g => (g.gid === gid || (g.targetGids && g.targetGids.includes(gid))) && g.active && !g.isManualEnded);
  if (groupGames.length === 0) {
    msg += '目前沒有進行中的場次喔！請輸入「接龍開始」來建立。';
  } else {
    msg += `目前共有 ${groupGames.length} 個場次開放報名中 🏸\n`;
  }
  
  if (process.env.LIFF_ID) {
    msg += `\n👇 點擊下方連結進入報名大廳\nhttps://liff.line.me/${process.env.LIFF_ID}?gid=${gid}`;
  }
  
  const message = { type: 'text', text: msg.trim() };
  if (token) {
    return await client.replyMessage(token, message);
  }
  try {
    return await pushToAdmins(gid, message);
  } catch (e) {
    console.error(`pushToAdmins failed for ${gid}:`, e);
    throw e;
  }
}

function getLobbyCard(gid) {
  if (!process.env.LIFF_ID) return null;
  const theme = getFlexCardTheme();
  return {
    type: 'flex',
    altText: '點我進大廳',
    contents: {
      type: 'bubble',
      size: 'kilo',
      styles: {
        body: { backgroundColor: theme.bodyBg, separator: false }
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '12px',
        backgroundColor: theme.bodyBg,
        position: 'relative',
        contents: [
          ...(theme.snow ? flexSnowflakes() : []),
          { type: 'text', text: theme.lobbyTitle, weight: 'bold', size: 'md', color: theme.brand },
          {
            type: 'button',
            style: 'primary',
            height: 'sm',
            color: theme.actionColor,
            margin: 'lg',
            action: {
              type: 'uri',
              label: '進入大廳',
              uri: `https://liff.line.me/${process.env.LIFF_ID}?gid=${gid}`
            }
          }
        ]
      }
    }
  };
}
