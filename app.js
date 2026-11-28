/* =========================================================================
   GIFT FARM — ОСНОВНАЯ ЛОГИКА MINI APP
   ========================================================================= */
const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;
if (tg) {
    tg.ready();
    tg.expand();
}

// База подарков с твоими новыми картинками
const ITEMS_DB = {
    bear: {
        id: 'bear',
        name: 'Плюшевый Мишка',
        price: 15,
        img: 'img/bear.png'
    },
    gift: {
        id: 'gift',
        name: 'Золотой Подарок',
        price: 25,
        img: 'img/gift.png'
    },
    rocket: {
        id: 'rocket',
        name: 'Космо-Ракета',
        price: 50,
        img: 'img/rocket.png' // Уже вырезана и с чёрной обводкой!
    },
    cup: {
        id: 'cup',
        name: 'Чемпионский Кубок',
        price: 100,
        img: 'img/cup.png'
    },
    diamond: {
        id: 'diamond',
        name: 'Синий Алмаз',
        price: 250,
        img: 'img/diamond.png'
    }
};

// База кейсов
const CASES_DB = [
    {
        id: 'nick_case',
        name: 'Кейс «За ник»',
        type: 'free',
        price: 0,
        cover: 'img/case_nick.jpg', // Новая обложка кейса За ник (фото 8)
        specialText: `Поставь <b>${APP_CONFIG.REQUIRED_NICK_TAG}</b> в имя профиля Telegram и открывай бесплатно каждые 24 часа!`,
        pool: [
            { itemId: 'bear', weight: 52 },
            { itemId: 'gift', weight: 28 },
            { itemId: 'rocket', weight: 14 },
            { itemId: 'cup', weight: 5 },
            { itemId: 'diamond', weight: 1 }
        ]
    },
    {
        id: 'starter_case',
        name: 'Стартовый Бокс',
        type: 'paid',
        price: 20,
        coverItem: 'bear',
        pool: [
            { itemId: 'bear', weight: 45 },
            { itemId: 'gift', weight: 35 },
            { itemId: 'rocket', weight: 15 },
            { itemId: 'cup', weight: 4 },
            { itemId: 'diamond', weight: 1 }
        ]
    },
    {
        id: 'cosmic_case',
        name: 'Космос & Кубки',
        type: 'paid',
        price: 65,
        coverItem: 'rocket',
        pool: [
            { itemId: 'gift', weight: 28 },
            { itemId: 'rocket', weight: 42 },
            { itemId: 'cup', weight: 22 },
            { itemId: 'diamond', weight: 8 }
        ]
    },
    {
        id: 'diamond_case',
        name: 'Алмазный Элит',
        type: 'paid',
        price: 150,
        coverItem: 'diamond',
        pool: [
            { itemId: 'rocket', weight: 32 },
            { itemId: 'cup', weight: 43 },
            { itemId: 'diamond', weight: 25 }
        ]
    }
];

// Состояние приложения
const DEFAULT_STATE = {
    balance: 150,
    inventory: [
        { uid: 'start_1', itemId: 'bear' },
        { uid: 'start_2', itemId: 'gift' }
    ],
    stats: { cases: 0, upgrades: 0, withdraws: 0 },
    promos: {
        'START100': { reward: 100, usesLeft: 999 },
        'FREE50': { reward: 50, usesLeft: 999 }
    },
    usedPromos: [],
    creators: {
        'GHOST': 15
    },
    withdrawals: [],
    lastFreeOpen: 0,
    liveDrops: [],
    topDay: {
        itemId: 'cup',
        price: 100,
        username: '@gift_king',
        expiresAt: Date.now() + 24 * 60 * 60 * 1000
    }
};

let state = JSON.parse(localStorage.getItem('gift_farm_prod_v1')) || DEFAULT_STATE;

function saveState() {
    localStorage.setItem('gift_farm_prod_v1', JSON.stringify(state));
    updateHeaderAndStats();
}

function getTgUser() {
    if (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
        return tg.initDataUnsafe.user;
    }
    return {
        id: APP_CONFIG.ADMIN_IDS[0] || 777000,
        first_name: 'Игрок',
        username: 'player'
    };
}

function isUserAdmin() {
    const u = getTgUser();
    if (APP_CONFIG.ADMIN_IDS.includes(Number(u.id))) return true;
    if (!tg?.initDataUnsafe?.user && APP_CONFIG.DEV_ADMIN_PREVIEW) return true;
    return false;
}

function showToast(msg) {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3200);
}

/* =========================================================================
   ТОП ДНЯ (24 ЧАСА) И LIVE-ЛЕНТА (ПРОПАДАЕТ ЧЕРЕЗ 1 МИНУТУ)
   ========================================================================= */
function registerNewDrop(itemId) {
    const item = ITEMS_DB[itemId];
    if (!item) return;

    const u = getTgUser();
    const uname = u.username ? '@' + u.username : u.first_name;
    const now = Date.now();

    // 1. В ленту последних дропов на 60 секунд
    state.liveDrops.unshift({
        id: 'd_' + now + '_' + Math.random(),
        itemId: itemId,
        username: uname,
        expiresAt: now + 60 * 1000
    });

    // 2. Обновляем Топ дня (держится 24 часа, если выбили самый дорогой или текущий истёк)
    if (!state.topDay || now > state.topDay.expiresAt || item.price >= state.topDay.price) {
        state.topDay = {
            itemId: itemId,
            price: item.price,
            username: uname,
            expiresAt: now + 24 * 60 * 60 * 1000
        };
    }

    saveState();
    renderLiveDrops();
    renderTopDay();
}

function renderLiveDrops() {
    const now = Date.now();
    state.liveDrops = state.liveDrops.filter(d => d.expiresAt > now);

    const track = document.getElementById('live-drops-track');
    if (state.liveDrops.length === 0) {
        track.innerHTML = `<div style="font-size:11px; color:var(--text-muted); padding: 0 6px;">Пока тихо... Открой кейс, чтобы попасть в LIVE!</div>`;
        return;
    }

    track.innerHTML = state.liveDrops.map(d => {
        const it = ITEMS_DB[d.itemId];
        const sec = Math.max(1, Math.ceil((d.expiresAt - now) / 1000));
        return `
            <div class="live-drop-item">
                <img src="${it.img}" alt="${it.name}" />
                <div class="live-drop-meta">
                    <span class="live-drop-title">${it.name}</span>
                    <span class="live-drop-sub">${d.username} • ${sec}с</span>
                </div>
            </div>
        `;
    }).join('');
}

function renderTopDay() {
    const now = Date.now();
    const card = document.getElementById('top-day-card');

    if (!state.topDay || now > state.topDay.expiresAt) {
        card.style.opacity = '0.55';
        document.getElementById('top-day-name').textContent = 'Место свободно';
        document.getElementById('top-day-user').textContent = 'Выбей самый дорогой подарок!';
        document.getElementById('top-day-price-val').textContent = '0';
        return;
    }

    card.style.opacity = '1';
    const it = ITEMS_DB[state.topDay.itemId] || ITEMS_DB.cup;
    const diff = state.topDay.expiresAt - now;
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);

    document.getElementById('top-day-img').src = it.img;
    document.getElementById('top-day-name').textContent = it.name;
    document.getElementById('top-day-user').textContent = `${state.topDay.username} • пропадёт через ${h}ч ${m}м`;
    document.getElementById('top-day-price-val').textContent = it.price;
}

setInterval(() => {
    renderLiveDrops();
    renderTopDay();
}, 1000);

/* =========================================================================
   КЕЙСЫ И РУЛЕТКА (КАК НА ФОТО 2)
   ========================================================================= */
let activeCase = null;
let isSpinning = false;

function renderCasesGrid() {
    const freeGrid = document.getElementById('free-cases-grid');
    const paidGrid = document.getElementById('paid-cases-grid');
    freeGrid.innerHTML = '';
    paidGrid.innerHTML = '';

    CASES_DB.forEach(c => {
        const coverHtml = c.cover
            ? `<img src="${c.cover}" class="case-cover-img" alt="${c.name}" />`
            : `<img src="${ITEMS_DB[c.coverItem].img}" class="case-cover-item" alt="${c.name}" />`;

        const tagHtml = c.price === 0
            ? `<div class="case-price-tag free">БЕСПЛАТНО</div>`
            : `<div class="case-price-tag"><img src="img/star.png" class="currency-icon" style="width:15px;height:15px;" /> ${c.price}</div>`;

        const html = `
            <div class="case-card" onclick="openCaseModal('${c.id}')">
                <div class="case-cover-wrap">${coverHtml}</div>
                <div class="case-name">${c.name}</div>
                ${tagHtml}
            </div>
        `;
        if (c.type === 'free') freeGrid.innerHTML += html;
        else paidGrid.innerHTML += html;
    });
}

function openCaseModal(caseId) {
    if (isSpinning) return;
    activeCase = CASES_DB.find(c => c.id === caseId);
    if (!activeCase) return;

    document.getElementById('case-modal-title').textContent = activeCase.name;

    const specBox = document.getElementById('case-special-box');
    if (activeCase.specialText) {
        specBox.innerHTML = activeCase.specialText;
        specBox.classList.remove('hidden');
    } else {
        specBox.classList.add('hidden');
    }

    const btn = document.getElementById('btn-spin-case');
    btn.disabled = false;
    btn.innerHTML = activeCase.price === 0
        ? 'ОТКРЫТЬ БЕСПЛАТНО'
        : `ОТКРЫТЬ ЗА ${activeCase.price} <img src="img/star.png" class="currency-icon" />`;

    const contentsEl = document.getElementById('case-contents-list');
    contentsEl.innerHTML = activeCase.pool.map(p => {
        const it = ITEMS_DB[p.itemId];
        return `
            <div class="content-item-box">
                <img src="${it.img}" alt="${it.name}" />
                <div style="font-size:10px; font-weight:700; margin-top:4px;">${it.name}</div>
                <div style="font-size:10px; color:var(--accent-gold); font-weight:800;">
                    ${it.price} <img src="img/star.png" class="currency-icon" style="width:12px;height:12px;" />
                </div>
            </div>
        `;
    }).join('');

    populateRoulette(rollWeighted(activeCase.pool));
    openModal('modal-case');
}

function rollWeighted(pool) {
    const total = pool.reduce((acc, p) => acc + p.weight, 0);
    let rnd = Math.random() * total;
    for (const p of pool) {
        if (rnd < p.weight) return p.itemId;
        rnd -= p.weight;
    }
    return pool[0].itemId;
}

function populateRoulette(winId) {
    const strip = document.getElementById('roulette-strip');
    strip.style.transition = 'none';
    strip.style.transform = 'translateX(0px)';

    const totalCards = 45;
    const winIdx = 36;
    let html = '';

    for (let i = 0; i < totalCards; i++) {
        const id = (i === winIdx)
            ? winId
            : activeCase.pool[Math.floor(Math.random() * activeCase.pool.length)].itemId;
        const it = ITEMS_DB[id];
        html += `
            <div class="roulette-card">
                <img src="${it.img}" alt="${it.name}" />
            </div>
        `;
    }
    strip.innerHTML = html;
    return winIdx;
}

function spinCurrentCase() {
    if (!activeCase || isSpinning) return;

    if (activeCase.price === 0) {
        const u = getTgUser();
        const fullName = `${u.first_name || ''} ${u.last_name || ''}`;
        const tag = APP_CONFIG.REQUIRED_NICK_TAG.toLowerCase();
        // Если открыто внутри Telegram — проверяем наличие тега в нике
        if (tg?.initDataUnsafe?.user && !fullName.toLowerCase().includes(tag)) {
            showToast(`Добавь ${APP_CONFIG.REQUIRED_NICK_TAG} в имя профиля Telegram!`);
            return;
        }
        const cooldown = 60 * 1000; // 1 минута перезарядка (можешь поставить 86400000 для 24ч)
        if (Date.now() - state.lastFreeOpen < cooldown) {
            const left = Math.ceil((cooldown - (Date.now() - state.lastFreeOpen)) / 1000);
            showToast(`⏳ Кейс перезаряжается! Осталось ${left} сек.`);
            return;
        }
        state.lastFreeOpen = Date.now();
    } else {
        if (state.balance < activeCase.price) {
            showToast('❌ Недостаточно звёзд!');
            return;
        }
        state.balance -= activeCase.price;
    }

    isSpinning = true;
    const btn = document.getElementById('btn-spin-case');
    btn.disabled = true;
    saveState();

    const winId = rollWeighted(activeCase.pool);
    const winIdx = populateRoulette(winId);
    const strip = document.getElementById('roulette-strip');

    const step = 98; // 88px карточка + 10px gap
    const jitter = (Math.random() - 0.5) * 32;
    const targetX = (winIdx * step) + 44 + jitter;

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            strip.style.transition = 'transform 4.2s cubic-bezier(0.12, 0.85, 0.22, 1)';
            strip.style.transform = `translateX(-${targetX}px)`;
        });
    });

    setTimeout(() => {
        isSpinning = false;
        btn.disabled = false;

        const won = ITEMS_DB[winId];
        state.inventory.unshift({
            uid: 'inv_' + Date.now() + '_' + Math.random(),
            itemId: winId
        });
        state.stats.cases += 1;

        registerNewDrop(winId);
        renderInventory();
        renderUpgradeLists();
        showToast(`🎉 Выпало: ${won.name} (${won.price} ⭐)!`);
    }, 4350);
}

/* =========================================================================
   АПГРЕЙДЕР (РАБОЧИЙ + ДИЗАЙН ФОТО 4)
   ========================================================================= */
let upgSourceUid = null;
let upgTargetId = null;
let isUpgrading = false;

function renderUpgradeLists() {
    const myEl = document.getElementById('upgrade-my-items');
    const tgtEl = document.getElementById('upgrade-target-items');

    if (state.inventory.length === 0) {
        myEl.innerHTML = `<div style="grid-column:1/-1; font-size:11px; color:var(--text-muted); text-align:center; padding:14px;">Инвентарь пуст</div>`;
    } else {
        myEl.innerHTML = state.inventory.map(inv => {
            const it = ITEMS_DB[inv.itemId];
            const sel = inv.uid === upgSourceUid ? 'selected' : '';
            return `
                <div class="mini-item-card ${sel}" onclick="selectUpgSource('${inv.uid}')">
                    <img src="${it.img}" alt="${it.name}" />
                    <div class="mini-item-name">${it.name}</div>
                    <div class="mini-item-price">${it.price} ⭐</div>
                </div>
            `;
        }).join('');
    }

    const targets = Object.values(ITEMS_DB).sort((a, b) => a.price - b.price);
    tgtEl.innerHTML = targets.map(it => {
        const sel = it.id === upgTargetId ? 'selected' : '';
        return `
            <div class="mini-item-card ${sel}" onclick="selectUpgTarget('${it.id}')">
                <img src="${it.img}" alt="${it.name}" />
                <div class="mini-item-name">${it.name}</div>
                <div class="mini-item-price">${it.price} ⭐</div>
            </div>
        `;
    }).join('');

    updateUpgradeUI();
}

function selectUpgSource(uid) {
    if (isUpgrading) return;
    upgSourceUid = (upgSourceUid === uid) ? null : uid;
    renderUpgradeLists();
}

function selectUpgTarget(itemId) {
    if (isUpgrading) return;
    upgTargetId = (upgTargetId === itemId) ? null : itemId;
    renderUpgradeLists();
}

function quickPickByMult(mult) {
    if (!upgSourceUid) return showToast('Сначала выбери свой предмет!');
    const src = state.inventory.find(i => i.uid === upgSourceUid);
    if (!src) return;
    const basePrice = ITEMS_DB[src.itemId].price;
    const targetPrice = basePrice * mult;
    const list = Object.values(ITEMS_DB).filter(i => i.price > basePrice);
    if (!list.length) return;
    list.sort((a, b) => Math.abs(a.price - targetPrice) - Math.abs(b.price - targetPrice));
    upgTargetId = list[0].id;
    renderUpgradeLists();
}

function quickPickByChance(pct) {
    if (!upgSourceUid) return showToast('Сначала выбери свой предмет!');
    const src = state.inventory.find(i => i.uid === upgSourceUid);
    if (!src) return;
    const basePrice = ITEMS_DB[src.itemId].price;
    const targetPrice = basePrice / (pct / 100);
    const list = Object.values(ITEMS_DB).filter(i => i.price > basePrice);
    if (!list.length) return;
    list.sort((a, b) => Math.abs(a.price - targetPrice) - Math.abs(b.price - targetPrice));
    upgTargetId = list[0].id;
    renderUpgradeLists();
}

function getUpgradeChance() {
    const src = state.inventory.find(i => i.uid === upgSourceUid);
    const tgt = ITEMS_DB[upgTargetId];
    if (!src || !tgt) return 0;
    const sItem = ITEMS_DB[src.itemId];
    if (tgt.price <= sItem.price) return 0;
    const raw = (sItem.price / tgt.price) * 85;
    return Math.max(5, Math.min(80, Math.round(raw * 10) / 10));
}

function updateUpgradeUI() {
    const srcSlot = document.getElementById('upgrade-source-slot');
    const tgtSlot = document.getElementById('upgrade-target-slot');
    const chanceText = document.getElementById('upgrade-chance-text');
    const ring = document.getElementById('upgrade-ring-fill');
    const btn = document.getElementById('btn-run-upgrade');

    const src = state.inventory.find(i => i.uid === upgSourceUid);
    const tgt = ITEMS_DB[upgTargetId];

    if (src) {
        const s = ITEMS_DB[src.itemId];
        srcSlot.innerHTML = `
            <span class="slot-label">Твой предмет</span>
            <img src="${s.img}" class="slot-item-img" />
            <span class="slot-item-price">${s.price} <img src="img/star.png" class="currency-icon" style="width:13px;height:13px;" /></span>
        `;
    } else {
        srcSlot.innerHTML = `
            <span class="slot-label">Твой предмет</span>
            <div class="chevron-stack">
                <span class="chev-down"></span>
                <span class="chev-down" style="opacity:0.6"></span>
                <span class="chev-down" style="opacity:0.3"></span>
            </div>
            <div class="slot-empty">Выбери ниже</div>
        `;
    }

    if (tgt) {
        tgtSlot.innerHTML = `
            <span class="slot-label">Цель апгрейда</span>
            <img src="${tgt.img}" class="slot-item-img" />
            <span class="slot-item-price">${tgt.price} <img src="img/star.png" class="currency-icon" style="width:13px;height:13px;" /></span>
        `;
    } else {
        tgtSlot.innerHTML = `
            <span class="slot-label">Цель апгрейда</span>
            <div class="chevron-stack">
                <span class="chev-up" style="opacity:0.3"></span>
                <span class="chev-up" style="opacity:0.6"></span>
                <span class="chev-up"></span>
            </div>
            <div class="slot-empty">Выбери цель</div>
        `;
    }

    const chance = getUpgradeChance();
    chanceText.textContent = chance + '%';

    const circumference = 377;
    ring.style.strokeDashoffset = circumference - (chance / 100) * circumference;

    if (src && tgt && tgt.price <= ITEMS_DB[src.itemId].price) {
        btn.disabled = true;
        btn.textContent = 'ЦЕЛЬ ДОЛЖНА БЫТЬ ДОРОЖЕ';
    } else if (chance > 0 && !isUpgrading) {
        btn.disabled = false;
        btn.textContent = `УЛУЧШИТЬ ПОДАРОК (${chance}%)`;
    } else {
        btn.disabled = true;
        btn.textContent = 'УЛУЧШИТЬ ПОДАРОК';
    }
}

function runUpgrade() {
    if (isUpgrading) return;
    const chance = getUpgradeChance();
    if (chance <= 0) return;

    const srcIdx = state.inventory.findIndex(i => i.uid === upgSourceUid);
    if (srcIdx === -1) return;

    isUpgrading = true;
    const btn = document.getElementById('btn-run-upgrade');
    btn.disabled = true;
    btn.textContent = 'КРУТИМ КОЛЕСО...';

    const orbit = document.getElementById('upgrade-pointer-orbit');
    orbit.style.transition = 'none';
    orbit.style.transform = 'rotate(0deg)';

    const roll = Math.random() * 100;
    const isWin = roll <= chance;
    const winDeg = (chance / 100) * 360;

    const stopAngle = isWin
        ? (4 + Math.random() * Math.max(2, winDeg - 8))
        : (winDeg + 6 + Math.random() * Math.max(5, 360 - winDeg - 12));

    const totalDeg = 360 * 5 + stopAngle;

    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            orbit.style.transition = 'transform 3.2s cubic-bezier(0.15, 0.88, 0.25, 1)';
            orbit.style.transform = `rotate(${totalDeg}deg)`;
        });
    });

    setTimeout(() => {
        isUpgrading = false;
        state.stats.upgrades += 1;
        state.inventory.splice(srcIdx, 1);

        if (isWin) {
            const won = ITEMS_DB[upgTargetId];
            state.inventory.unshift({
                uid: 'upg_' + Date.now(),
                itemId: upgTargetId
            });
            registerNewDrop(upgTargetId);
            showToast(`🔥 УСПЕХ! Вы получили ${won.name}!`);
        } else {
            showToast('💥 Не повезло! Предмет сгорел.');
        }

        upgSourceUid = null;
        saveState();
        renderInventory();
        renderUpgradeLists();
    }, 3350);
}

/* =========================================================================
   ПРОФИЛЬ, ИНВЕНТАРЬ, ПОПОЛНЕНИЕ STARS И АДМИН-ПАНЕЛЬ
   ========================================================================= */
function updateHeaderAndStats() {
    document.getElementById('user-balance').textContent = state.balance;
    document.getElementById('stat-cases').textContent = state.stats.cases;
    document.getElementById('stat-upgrades').textContent = state.stats.upgrades;
    document.getElementById('stat-withdraws').textContent = state.stats.withdraws;
}

function initProfile() {
    const u = getTgUser();
    document.getElementById('profile-name').textContent = [u.first_name, u.last_name].filter(Boolean).join(' ');
    document.getElementById('profile-username').textContent = u.username ? '@' + u.username : 'Telegram User';
    document.getElementById('profile-id').textContent = 'ID: ' + u.id;
    if (u.photo_url) document.getElementById('profile-avatar').src = u.photo_url;

    if (isUserAdmin()) {
        document.getElementById('admin-badge').classList.remove('hidden');
        document.getElementById('btn-open-admin').classList.remove('hidden');
    }
}

function renderInventory() {
    const grid = document.getElementById('inventory-grid');
    document.getElementById('inventory-count').textContent = state.inventory.length + ' шт.';

    if (state.inventory.length === 0) {
        grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:24px; color:var(--text-muted); font-size:12px;">Ваш инвентарь пуст</div>`;
        return;
    }

    grid.innerHTML = state.inventory.map(inv => {
        const it = ITEMS_DB[inv.itemId];
        return `
            <div class="inv-card">
                <img src="${it.img}" alt="${it.name}" />
                <div style="font-size:12px; font-weight:800;">${it.name}</div>
                <div style="font-size:11px; color:var(--accent-gold); font-weight:800; margin-top:2px;">
                    ${it.price} <img src="img/star.png" class="currency-icon" style="width:13px;height:13px;" />
                </div>
                <div class="inv-actions">
                    <button class="btn-sell" onclick="sellItem('${inv.uid}')">Продать</button>
                    <button class="btn-withdraw" onclick="withdrawItem('${inv.uid}')">Вывести</button>
                </div>
            </div>
        `;
    }).join('');
}

function sellItem(uid) {
    const idx = state.inventory.findIndex(i => i.uid === uid);
    if (idx === -1) return;
    const it = ITEMS_DB[state.inventory[idx].itemId];
    state.inventory.splice(idx, 1);
    state.balance += it.price;
    if (upgSourceUid === uid) upgSourceUid = null;
    saveState();
    renderInventory();
    renderUpgradeLists();
    showToast(`💰 Продано за +${it.price} ⭐`);
}

async function withdrawItem(uid) {
    const idx = state.inventory.findIndex(i => i.uid === uid);
    if (idx === -1) return;
    const it = ITEMS_DB[state.inventory[idx].itemId];
    const u = getTgUser();

    state.inventory.splice(idx, 1);
    state.stats.withdraws += 1;
    state.withdrawals.unshift({
        user: u.username ? '@' + u.username : u.id,
        item: it.name,
        price: it.price,
        time: new Date().toLocaleTimeString()
    });

    if (upgSourceUid === uid) upgSourceUid = null;
    saveState();
    renderInventory();
    renderUpgradeLists();
    showToast(`🎁 Заявка на вывод «${it.name}» отправлена!`);

    // Если в config.js указан токен бота, отправляем уведомление админу в Telegram
    if (APP_CONFIG.BOT_TOKEN && !APP_CONFIG.BOT_TOKEN.includes('ВСТАВЬ_СЮДА')) {
        const adminId = APP_CONFIG.ADMIN_IDS[0];
        const text = `🎁 Новая заявка на вывод!\nИгрок: ${u.first_name} (@${u.username || 'нет'}, ID: ${u.id})\nПодарок: ${it.name} (${it.price} ⭐)`;
        fetch(`https://api.telegram.org/bot${APP_CONFIG.BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: adminId, text: text })
        }).catch(() => {});
    }
}

function redeemPromo() {
    const inp = document.getElementById('promo-input');
    const code = inp.value.trim().toUpperCase();
    if (!code) return;

    if (state.usedPromos.includes(code)) {
        return showToast('⚠️ Вы уже активировали этот промокод!');
    }
    const promo = state.promos[code];
    if (!promo || promo.usesLeft <= 0) {
        return showToast('❌ Промокод не найден или закончился');
    }

    promo.usesLeft -= 1;
    state.usedPromos.push(code);
    state.balance += promo.reward;
    inp.value = '';
    saveState();
    showToast(`✅ Промокод активирован: +${promo.reward} ⭐`);
}

async function submitStarsDeposit() {
    const amount = parseInt(document.getElementById('deposit-amount').value, 10);
    const creator = document.getElementById('deposit-creator-code').value.trim().toUpperCase();
    if (!amount || amount < 1) return showToast('Введите сумму звёзд');

    const bonusPct = state.creators[creator] || 0;
    const totalAdd = Math.round(amount * (1 + bonusPct / 100));

    // Если токен бота вписан в config.js — выставляем реальный счёт Telegram Stars через Bot API
    if (APP_CONFIG.BOT_TOKEN && !APP_CONFIG.BOT_TOKEN.includes('ВСТАВЬ_СЮДА') && tg?.initDataUnsafe?.user) {
        try {
            const resp = await fetch(`https://api.telegram.org/bot${APP_CONFIG.BOT_TOKEN}/createInvoiceLink`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title: `Пополнение ${totalAdd} Stars`,
                    description: `Пополнение баланса в Gift Farm`,
                    payload: `dep_${tg.initDataUnsafe.user.id}_${totalAdd}`,
                    currency: 'XTR',
                    prices: [{ label: 'Stars', amount: amount }]
                })
            });
            const data = await resp.json();
            if (data.ok && data.result) {
                tg.openInvoice(data.result, (status) => {
                    if (status === 'paid') {
                        state.balance += totalAdd;
                        saveState();
                        closeModal('modal-deposit');
                        showToast(`⭐ Оплачено! Начислено +${totalAdd} звёзд!`);
                    }
                });
                return;
            }
        } catch (e) {
            console.error(e);
        }
    }

    // Демо-начисление, если токен ещё не вписан или запущено в браузере
    state.balance += totalAdd;
    saveState();
    closeModal('modal-deposit');
    showToast(`⭐ Баланс пополнен на +${totalAdd} звёзд!`);
}

/* =========================================================================
   АДМИН-ПАНЕЛЬ
   ========================================================================= */
function openAdminModal() {
    renderAdminWithdrawals();
    openModal('modal-admin');
}

function adminGiveCoins() {
    const amount = parseInt(document.getElementById('adm-coin-amount').value, 10);
    if (!amount) return showToast('Укажите сумму');
    state.balance += amount;
    saveState();
    showToast(`⚡ Выдано +${amount} StarCoins`);
}

function adminCreatePromo() {
    const code = document.getElementById('adm-promo-code').value.trim().toUpperCase();
    const val = parseInt(document.getElementById('adm-promo-val').value, 10);
    const uses = parseInt(document.getElementById('adm-promo-uses').value, 10) || 10;
    if (!code || !val) return showToast('Заполните код и сумму');
    state.promos[code] = { reward: val, usesLeft: uses };
    saveState();
    showToast(`✅ Промокод ${code} на ${val} ⭐ создан!`);
}

function adminCreateCreator() {
    const code = document.getElementById('adm-creator-code').value.trim().toUpperCase();
    const pct = parseInt(document.getElementById('adm-creator-pct').value, 10);
    if (!code || !pct) return showToast('Укажите код автора и %');
    state.creators[code] = pct;
    saveState();
    showToast(`✅ Код автора ${code} (+${pct}%) сохранён!`);
}

function renderAdminWithdrawals() {
    const list = document.getElementById('admin-withdrawals-list');
    if (!state.withdrawals.length) {
        list.innerHTML = `<div style="color:var(--text-muted);">Заявок пока нет</div>`;
        return;
    }
    list.innerHTML = state.withdrawals.map(w => `
        <div class="withdraw-row">
            <span><b>${w.user}</b> → ${w.item} (${w.price} ⭐)</span>
            <span style="color:var(--text-muted);">${w.time}</span>
        </div>
    `).join('');
}

/* =========================================================================
   НАВИГАЦИЯ И МОДАЛКИ
   ========================================================================= */
function switchTab(tabName, btnEl) {
    document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
    document.getElementById('tab-' + tabName).classList.add('active');

    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    else {
        const target = document.querySelector(`.nav-item[data-tab="${tabName}"]`);
        if (target) target.classList.add('active');
    }
}

function goToCasesTab() {
    switchTab('cases');
}

function openDepositModal() {
    openModal('modal-deposit');
}

function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
    if (isSpinning || isUpgrading) return;
    document.getElementById(id).classList.add('hidden');
}

// Инициализация
initProfile();
updateHeaderAndStats();
renderCasesGrid();
renderInventory();
renderUpgradeLists();
renderLiveDrops();
renderTopDay();
