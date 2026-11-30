const ADMIN_ID = "7526478947";
let tg = window.Telegram?.WebApp;
const API = window.GIFT_FARM_API || "";
const BOT = window.GIFT_FARM_BOT_USERNAME || "GiftFarmDep_bot";
const $ = id => document.getElementById(id);

const items = [
  { id: "s1", name: "1 звезда", price: 1, img: "star.png" },
  { id: "s3", name: "3 звезды", price: 3, img: "star.png" },
  { id: "s5", name: "5 звёзд", price: 5, img: "star.png" },
  { id: "s8", name: "8 звёзд", price: 8, img: "star.png" },
  { id: "s10", name: "10 звёзд", price: 10, img: "star.png" },
  { id: "bear", name: "Мишка", price: 7, img: "bear.png" },
  { id: "cake", name: "Торт", price: 65, img: "cake.png" },
  { id: "bunny", name: "Желейный зайка", price: 85, img: "bunny.png" },
  { id: "locket", name: "Медальон-сердце", price: 120, img: "locket.png" },
  { id: "chimp", name: "Обезьянка", price: 180, img: "chimp.png" },
  { id: "rocket", name: "Ракета", price: 35, img: "rocket.png" },
  { id: "gift", name: "Подарок", price: 60, img: "gift.png" },
  { id: "trophy", name: "Кубок", price: 120, img: "trophy.png" },
  { id: "signet", name: "Перстень", price: 250, img: "signet.png" },
  { id: "diamond", name: "Алмаз", price: 250, img: "diamond.png" },
  { id: "ring", name: "Кольцо с жемчугом", price: 400, img: "ring.png" }
];

let state = {
  balance: 0,
  cases: 0,
  upgrades: 0,
  withdrawals: 0,
  inventory: [],
  drops: [],
  activity: [],
  promos: [],
  referrals: 0,
  refCases: 0
};

let user = {
  id: "",
  first_name: "Игрок",
  last_name: "",
  username: "telegram_user",
  photo_url: ""
};

let selectedSource = null, selectedTarget = null, chosenChance = null, caseBusy = false;

const FREE_CASE_COOLDOWN = 24 * 60 * 60 * 1000;
const FREE_CASE_TIMER_KEY = "giftfarm_free_case_last_open";
const USER_STORAGE_KEY = "giftfarm_user_profile";

function getCurrentUserId() {
  const tgId = tg?.initDataUnsafe?.user?.id;
  if (tgId) return String(tgId);
  return String(user.id || "");
}

function isAdmin() {
  return getCurrentUserId() === String(ADMIN_ID);
}

function getItem(id) {
  return items.find(x => x.id === id) || items[0];
}

function isStarItem(g) {
  return Boolean(g && (g.id?.startsWith("s") || g.img === "star.png"));
}

function safe(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function toast(message) {
  const el = $("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), 2500);
}

function save() {
  try {
    localStorage.setItem("giftfarm_pro_state", JSON.stringify(state));
  } catch (e) {}
  render();
}

function saveUser() {
  try {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } catch (e) {}
}

function load() {
  try {
    const d = JSON.parse(localStorage.getItem("giftfarm_pro_state"));
    if (d && typeof d === "object") state = { ...state, ...d };
  } catch (e) {}

  try {
    const savedUser = JSON.parse(localStorage.getItem(USER_STORAGE_KEY));
    if (savedUser && typeof savedUser === "object") {
      user = {
        id: String(savedUser.id || ""),
        first_name: String(savedUser.first_name || "Игрок"),
        last_name: String(savedUser.last_name || ""),
        username: String(savedUser.username || "telegram_user"),
        photo_url: String(savedUser.photo_url || "")
      };
    }
  } catch (e) {}
}

function applyProfileToDOM() {
  const first = String(user.first_name || "").trim() || "Игрок";
  const last = String(user.last_name || "").trim();
  const fullName = [first, last].filter(Boolean).join(" ") || "Игрок";
  const rawUsername = String(user.username || "").trim().replace(/^@+/, "");
  const usernameText = rawUsername ? "@" + rawUsername : "Пользователь Telegram";

  if ($("sideName")) $("sideName").textContent = fullName;
  if ($("profileName")) $("profileName").textContent = fullName;
  if ($("profileUsername")) $("profileUsername").textContent = usernameText;

  // Telegram photo_url может отсутствовать.
  // При ошибке загрузки возвращаем стандартную картинку.
  ["sideAvatar", "topAvatar", "profileAvatar"].forEach(id => {
    const img = $(id);
    if (!img) return;

    if (user.photo_url) {
      img.onerror = () => {
        img.onerror = null;
        img.src = "bear.png";
      };
      img.src = user.photo_url;
    } else if (!img.getAttribute("src")) {
      img.src = "bear.png";
    }
  });

  const adminBtn = $("adminNav");
  if (adminBtn) {
    const allowed = isAdmin();
    adminBtn.classList.toggle("hidden", !allowed);
    adminBtn.style.display = allowed ? "" : "none";
  }
}

function initUser() {
  // Повторно читаем Telegram WebApp, если SDK загрузился позже.
  tg = window.Telegram?.WebApp || tg;

  if (tg) {
    try {
      tg.ready();
      tg.expand();
    } catch (e) {}

    const u = tg.initDataUnsafe?.user;

    if (u && u.id) {
      user = {
        id: String(u.id),
        first_name: String(u.first_name || "Игрок"),
        last_name: String(u.last_name || ""),
        username: String(u.username || "telegram_user"),
        photo_url: String(u.photo_url || "")
      };

      saveUser();
    }
  }

  applyProfileToDOM();

  const ref = new URLSearchParams(location.search).get("startapp")
    || tg?.initDataUnsafe?.start_param;

  if (ref?.startsWith("ref_")) {
    try {
      localStorage.setItem("giftfarm_referrer", ref.slice(4));
    } catch (e) {}
  }

  if ($("refLink")) {
    $("refLink").value = tg?.initDataUnsafe?.user?.id
      ? `https://t.me/${BOT}?startapp=ref_${getCurrentUserId()}`
      : "Открой сайт внутри Telegram, чтобы получить личную ссылку";
  }

  mountAdminTools();
}

function mountAdminTools() {
  const adminPage = $("page-admin");
  if (!adminPage || $("adminCustomTools")) return;

  const box = document.createElement("div");
  box.id = "adminCustomTools";
  box.className = "admin-layout";
  box.style.marginTop = "18px";

  box.innerHTML = `
    <div class="admin-panel">
      <div class="panel-title">
        <span>⭐</span>
        <div>
          <b>Выдать себе звёзды</b>
          <small>Мгновенное пополнение баланса</small>
        </div>
      </div>
      <label>Количество звёзд</label>
      <input id="adminGrantStars" type="number" min="1" max="1000000" value="500" placeholder="Например 500">
      <button class="btn-gold wide" type="button" id="adminGrantStarsBtn">
        ⭐ Выдать звёзды на баланс
      </button>
    </div>

    <div class="admin-panel">
      <div class="panel-title">
        <span>🎁</span>
        <div>
          <b>Кейс «За Ник» и подарки</b>
          <small>Возобновление кейса и выдача предметов</small>
        </div>
      </div>

      <button class="btn-gold wide" type="button" id="adminResetFreeCaseBtn" style="margin-bottom:12px;">
        🔄 Возобновить кейс «За Ник»
      </button>

      <label>Выдать предмет в инвентарь</label>
      <select id="adminGiveItemSelect" style="width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,0.12);background:rgba(10,12,22,0.7);color:#fff;font:700 13px 'Montserrat',sans-serif;margin-bottom:10px;">
        ${items.filter(i => !isStarItem(i)).map(i => `<option value="${i.id}">${safe(i.name)} (${i.price} ⭐)</option>`).join("")}
      </select>

      <button class="btn-glass wide" type="button" id="adminGiveItemBtn">
        ＋ Выдать предмет себе
      </button>
    </div>
  `;

  const statsPanel = adminPage.querySelector(".admin-stats");

  if (statsPanel) {
    adminPage.insertBefore(box, statsPanel);
  } else {
    adminPage.appendChild(box);
  }

  $("adminGrantStarsBtn").onclick = () => {
    if (!isAdmin()) {
      toast("Нет доступа");
      return;
    }

    const amt = Number($("adminGrantStars").value);

    if (!Number.isFinite(amt) || amt <= 0) {
      toast("Укажи корректное число звёзд");
      return;
    }

    state.balance += Math.floor(amt);
    state.activity.push(`Админ выдал себе +${Math.floor(amt)} ⭐`);
    save();
    toast(`Начислено +${Math.floor(amt)} ⭐`);
  };

  $("adminResetFreeCaseBtn").onclick = () => {
    if (!isAdmin()) {
      toast("Нет доступа");
      return;
    }

    localStorage.removeItem(FREE_CASE_TIMER_KEY);
    state.activity.push("Админ возобновил кейс «За Ник»");
    save();
    toast("Кейс «За Ник» снова доступен!");
  };

  $("adminGiveItemBtn").onclick = () => {
    if (!isAdmin()) {
      toast("Нет доступа");
      return;
    }

    const itemId = $("adminGiveItemSelect").value;
    const g = getItem(itemId);

    state.inventory.push(g.id);
    state.activity.push(`Админ выдал себе предмет: ${g.name}`);
    save();
    toast(`Предмет «${g.name}» добавлен в инвентарь`);
  };
}
function go(page) {
  if (!page) return;

  if (page === "admin" && !isAdmin()) {
    toast("Доступ к админ-панели закрыт");
    return;
  }

  const targetSection = $("page-" + page);
  if (!targetSection) return;

  document.querySelectorAll(".page").forEach(p =>
    p.classList.toggle("active", p.id === "page-" + page)
  );

  document.querySelectorAll(".nav-link").forEach(n =>
    n.classList.toggle("active", n.dataset.page === page)
  );

  const names = {
    home: "Главная",
    cases: "Все кейсы",
    "case-detail": "Кейс",
    upgrade: "Апгрейдер",
    inventory: "Инвентарь",
    referrals: "Рефералы",
    profile: "Профиль",
    admin: "Админ-панель"
  };

  if ($("crumbName")) $("crumbName").textContent = names[page] || "Главная";

  applyProfileToDOM();

  if (page === "upgrade") renderUpgrade();
  if (page === "inventory") renderInventory();

  const sidebar = document.querySelector(".sidebar");
  if (sidebar) sidebar.classList.remove("open");
}

document.addEventListener("click", e => {
  const target = e.target;
  if (!(target instanceof Element)) return;

  if (target.closest("#mobileMenu")) {
    const sidebar = document.querySelector(".sidebar");
    if (sidebar) sidebar.classList.toggle("open");
    return;
  }

  const nav = target.closest("[data-page], [data-go]");
  if (nav) {
    const dest = nav.dataset.page || nav.dataset.go;
    if (dest) {
      go(dest);
      return;
    }
  }

  const c = target.closest("[data-case]");
  if (c) {
    openCase(c.dataset.case);
  }
});

if ($("caseBack")) $("caseBack").onclick = () => go("cases");
if ($("startCaseBtn")) $("startCaseBtn").onclick = startActiveCase;

function render() {
  applyProfileToDOM();

  if ($("balance")) $("balance").textContent = state.balance;
  if ($("homeCases")) $("homeCases").textContent = state.cases;
  if ($("homeUpgrades")) $("homeUpgrades").textContent = state.upgrades;
  if ($("profileCases")) $("profileCases").textContent = state.cases;
  if ($("profileUpgrades")) $("profileUpgrades").textContent = state.upgrades;
  if ($("profileWithdrawals")) $("profileWithdrawals").textContent = state.withdrawals;
  if ($("profileItems")) $("profileItems").textContent = state.inventory.length;
  if ($("inventoryCount")) $("inventoryCount").textContent = state.inventory.length;
  if ($("refCount")) $("refCount").textContent = state.referrals;
  if ($("refCases")) $("refCases").textContent = state.refCases;
  if ($("adminCases")) $("adminCases").textContent = state.cases;
  if ($("adminUpgrades")) $("adminUpgrades").textContent = state.upgrades;
  if ($("adminDrops")) $("adminDrops").textContent = state.drops.length;

  renderDrops();
  renderBest();
  renderInventory();
  renderActivity();
  renderPromos();
}

function renderDrops() {
  const live = state.drops.filter(d => Date.now() - d.time < 60000);
  const el = $("dropFeed");
  if (!el) return;

  if (!live.length) {
    el.innerHTML = '<div class="feed-empty">Пока нет дропов — будь первым!</div>';
    return;
  }

  el.innerHTML = live.slice().reverse().map(d => {
    const g = getItem(d.item);
    const sec = Math.max(0, 60 - Math.floor((Date.now() - d.time) / 1000));

    return `<div class="feed-row">
      <img src="${g.img}">
      <div class="feed-user">
        <b>${safe(d.player)}</b>
        <small>Выиграл(а) ${g.name}</small>
      </div>
      <span class="feed-value">${g.price} ⭐</span>
      <span class="feed-count">${sec}с</span>
    </div>`;
  }).join("");
}

function renderBest() {
  const now = Date.now();
  state.drops = state.drops.filter(d => now - d.time < 86400000);

  const best = state.drops.slice().sort(
    (a, b) => getItem(b.item).price - getItem(a.item).price
  )[0];

  const userLine = $("topDropPlayer");
  const timer = $("topDropTimer");

  if (best) {
    const g = getItem(best.item);
    const left = Math.max(0, 86400 - Math.floor((now - best.time) / 1000));

    if ($("topDropImage")) $("topDropImage").src = g.img;
    if ($("topDropName")) $("topDropName").textContent = g.name;
    if ($("topDropValue")) $("topDropValue").innerHTML = `${g.price} <img src="star.png">`;
    if ($("homeBest")) $("homeBest").textContent = g.price + " ⭐";

    if (userLine) {
      userLine.textContent = `${best.player || "Игрок"} • ${best.username ? "@" + best.username.replace(/^@+/, "") : ""}`;
    }

    if (timer) {
      timer.textContent = `В топе ещё ${Math.floor(left / 3600)}ч ${Math.floor((left % 3600) / 60)}м`;
    }
  } else {
    if ($("topDropImage")) $("topDropImage").src = "diamond.png";
    if ($("topDropName")) $("topDropName").textContent = "Ожидаем победителя";
    if ($("topDropValue")) $("topDropValue").innerHTML = '— <img src="star.png">';
    if ($("homeBest")) $("homeBest").textContent = "—";
    if (userLine) userLine.textContent = "Стань первым победителем!";
    if (timer) timer.textContent = "Обновляется за последние 24 часа";
  }
}

function renderActivity() {
  if (!$("activityList")) return;

  $("activityList").innerHTML = state.activity.length
    ? state.activity.slice().reverse().map(a =>
        `<div class="activity-row">${safe(a)}</div>`
      ).join("")
    : '<div class="feed-empty">Активности пока нет.</div>';
}

function renderInventory() {
  const el = $("inventoryWall");
  if (!el) return;

  if (!state.inventory.length) {
    el.innerHTML = '<div class="inventory-empty"><div>▤</div><b>Здесь пока пусто</b><small>Открой свой первый кейс, чтобы получить подарок.</small><button class="btn-gold" data-go="cases">Перейти к кейсам →</button></div>';
    return;
  }

  el.innerHTML = '<div class="inventory-grid">' + state.inventory.slice().reverse().map(id => {
    const g = getItem(id);
    return `<div class="inventory-item"><img src="${g.img}"><b>${g.name}</b><small>${g.price} ⭐</small></div>`;
  }).join("") + '</div>';
}

function weighted(pool, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * sum;

  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }

  return pool[0];
}

const caseCatalog = {
  free: {
    name: "За Ник",
    tag: "БЕСПЛАТНЫЙ КЕЙС",
    description: "Добавь @GiftFarmDep_bot в своё имя Telegram и забирай звёзды и подарки.",
    price: 0,
    image: "bear.png",
    pool: ["s1", "s3", "s5", "s8", "s10", "bear"],
    weights: [30, 25, 20, 12, 8, 5]
  },

  sweet: {
    name: "Сладкий",
    tag: "НОВИНКА",
    description: "Торты, зайки и сладкие звёзды — идеальный кейс для лёгкого старта.",
    price: 15,
    image: "cake.png",
    pool: ["s1", "s3", "s5", "s8", "bear", "bunny", "cake"],
    weights: [20, 22, 20, 14, 10, 8, 6]
  },

  love: {
    name: "Валентин",
    tag: "РОМАНТИЧНЫЙ",
    description: "Сердца, медальоны и кольца для тех, кто верит в удачу и любовь.",
    price: 30,
    image: "locket.png",
    pool: ["s3", "s5", "s8", "s10", "cake", "locket", "ring"],
    weights: [15, 18, 18, 14, 12, 13, 10]
  },

  rocket: {
    name: "Ракетный",
    tag: "ТЕСТОВЫЙ КЕЙС",
    description: "Запускай удачу на орбиту. Внутри — звёзды и ценные Telegram-подарки.",
    price: 25,
    image: "rocket.png",
    pool: ["s1", "s3", "s5", "s8", "s10", "rocket", "gift", "trophy", "diamond"],
    weights: [10, 15, 20, 20, 15, 10, 5, 3, 2]
  },

  gold: {
    name: "Золотой кубок",
    tag: "РЕДКИЙ КЕЙС",
    description: "Премиальный кейс с повышенными шансами на ценные и редкие дропы.",
    price: 50,
    image: "trophy.png",
    pool: ["s3", "s5", "s8", "s10", "bear", "chimp", "trophy", "signet", "diamond"],
    weights: [5, 10, 15, 18, 14, 12, 12, 9, 5]
  },

  rich: {
    name: "Миллионер",
    tag: "VIP КЕЙС",
    description: "Только дорогие подарки: обезьянки, перстни и кольца. Для больших ставок.",
    price: 100,
    image: "ring.png",
    pool: ["s10", "gift", "chimp", "locket", "signet", "diamond", "ring"],
    weights: [15, 15, 18, 14, 14, 12, 12]
  },

  inferno: {
    name: "Инферно",
    tag: "ХАРДКОР",
    description: "Высокий риск — максимальный дроп. Сгорает почти всё, но и кольцо ближе.",
    price: 150,
    image: "signet.png",
    pool: ["s1", "s5", "bear", "bunny", "chimp", "signet", "ring"],
    weights: [25, 18, 15, 12, 12, 10, 8]
  }
};

window.caseCatalog = caseCatalog;

function openCase(kind) {
  if (caseBusy) return;

  const c = caseCatalog[kind];
  if (!c) return;

  window.activeCaseKind = kind;

  if ($("detailCaseName")) $("detailCaseName").textContent = c.name;
  if ($("detailCaseTag")) $("detailCaseTag").textContent = c.tag;
  if ($("detailCaseOverline")) $("detailCaseOverline").textContent = "GIFT FARM • CASE DROP";
  if ($("detailCaseDescription")) $("detailCaseDescription").textContent = c.description;
  if ($("detailCasePrice")) $("detailCasePrice").innerHTML = c.price ? `<img src="star.png"> ${c.price} <small>ЗВЁЗД</small>` : '<span>FREE</span> БЕСПЛАТНО';
  if ($("detailCaseImage")) $("detailCaseImage").src = c.image;
  if ($("caseDetailHero")) $("caseDetailHero").className = `case-detail-hero detail-${kind}`;
  if ($("detailDropsCount")) $("detailDropsCount").textContent = `${c.pool.length} ПРЕДМЕТОВ`;

  if ($("caseDropGrid")) {
    $("caseDropGrid").innerHTML = c.pool.map((id, i) => {
      const g = getItem(id), chance = c.weights[i];
      const label = isStarItem(g) ? `+${g.price} ⭐ на баланс` : `${g.price} ⭐`;

      return `<div class="case-drop-card">
        <div class="drop-card-art"><img src="${g.img}" alt="${safe(g.name)}"></div>
        <div class="drop-card-info"><b>${safe(g.name)}</b><small>${label}</small></div>
        <span class="drop-chance">${chance}%</span>
      </div>`;
    }).join("");
  }

  go("case-detail");
}

function getFreeCaseRemaining() {
  const last = Number(localStorage.getItem(FREE_CASE_TIMER_KEY) || 0);
  return Math.max(0, FREE_CASE_COOLDOWN - (Date.now() - last));
}

function formatCooldown(ms) {
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}ч ${minutes}м ${seconds}с`;
}

function startActiveCase() {
  const kind = window.activeCaseKind;
  const c = caseCatalog[kind];

  if (!c || caseBusy) return;

  if (kind === "free") {
    const remaining = getFreeCaseRemaining();

    if (remaining > 0) {
      showModal(`<div class="modal-kicker">БЕСПЛАТНЫЙ КЕЙС</div><h2>Кейс «За Ник»</h2><p>Ты уже открывал этот кейс.</p><p><b>Следующее открытие через:</b></p><h2>${formatCooldown(remaining)}</h2>`);
      return;
    }

    const display = (user.first_name + " " + user.last_name).toLowerCase();

    if (!display.includes("@" + BOT.toLowerCase())) {
      showModal(`<div class="modal-kicker">БЕСПЛАТНЫЙ КЕЙС</div><h2>Кейс «За Ник»</h2><p>Добавь <b>@${safe(BOT)}</b> в отображаемое имя Telegram, например: <b>Иван @${safe(BOT)}</b>.</p><button class="btn-gold modal-full" id="verifyNick">Проверить ник →</button>`);
      $("verifyNick").onclick = () => verifyNick();
      return;
    }
        }

    openFreeCase();
    return;
  }

  playCase(c.name, c.price, c.pool, c.weights);
}

function openFreeCase() {
  const remaining = getFreeCaseRemaining();

  if (remaining > 0) {
    toast("Кейс будет доступен через " + formatCooldown(remaining));
    return;
  }

  localStorage.setItem(FREE_CASE_TIMER_KEY, String(Date.now()));
  const c = caseCatalog.free;
  playCase(c.name, c.price, c.pool, c.weights);
}

async function verifyNick() {
  const display = (user.first_name + " " + user.last_name).toLowerCase();

  if (!display.includes("@" + BOT.toLowerCase())) {
    toast("Добавь @" + BOT + " в отображаемое имя Telegram");
    return;
  }

  const remaining = getFreeCaseRemaining();

  if (remaining > 0) {
    closeModal();
    showModal(`
      <div class="modal-kicker">БЕСПЛАТНЫЙ КЕЙС</div>
      <h2>Кейс «За Ник»</h2>
      <p>Ты уже открывал этот кейс.</p>
      <p><b>Следующее открытие через:</b></p>
      <h2>${formatCooldown(remaining)}</h2>
    `);
    return;
  }

  closeModal();
  openFreeCase();
}

function playCase(name, cost, pool, weights) {
  if (state.balance < cost) {
    toast("Недостаточно звёзд для открытия кейса");
    openDeposit();
    return;
  }

  if (cost) state.balance -= cost;

  caseBusy = true;

  const win = weighted(pool, weights);
  const sequence = Array.from({ length: 27 }, () =>
    getItem(weighted(pool, weights))
  );

  sequence[22] = getItem(win);

  const html = `
    <div class="modal-kicker">GIFT FARM • CASE OPENING</div>
    <h2>${name}</h2>
    <p>Лови свой подарок — прокрутка уже началась!</p>
    <div class="roulette-frame">
      <div class="roulette-strip" id="rouletteStrip">
        ${sequence.map(g => `<img src="${g.img}">`).join("")}
      </div>
    </div>
    <p style="text-align:center">Удачи! ✦</p>
  `;

  showModal(html);

  requestAnimationFrame(() => {
    const strip = $("rouletteStrip");
    if (strip) strip.style.transform = `translateX(-${22 * 100 - 160}px)`;
  });

  setTimeout(() => {
    caseBusy = false;
    closeModal();
    award(win, name);
  }, 3500);
}

function award(id, caseName) {
  const g = getItem(id);
  const starReward = isStarItem(g);

  state.cases++;
  state.drops.push({
    item: id,
    player: user.first_name,
    username: user.username,
    time: Date.now()
  });

  if (starReward) {
    state.balance += g.price;
    state.activity.push(
      `Открыт кейс «${caseName}» — начислено +${g.price} ⭐ на баланс`
    );

    save();

    showModal(`
      <div class="win-result">
        <div class="modal-kicker">ЗВЁЗДЫ НА БАЛАНС</div>
        <img src="${g.img}">
        <h2>${g.name}</h2>
        <div class="win-value">+${g.price} ⭐</div>
        <p>Звёзды зачислены напрямую на твой баланс.</p>
        <button class="btn-gold modal-full" id="winOk">Отлично!</button>
      </div>
    `);
  } else {
    state.inventory.push(id);
    state.activity.push(`Открыт кейс «${caseName}» — выпал ${g.name}`);

    save();

    showModal(`
      <div class="win-result">
        <div class="modal-kicker">ТВОЙ ДРОП</div>
        <img src="${g.img}">
        <h2>${g.name}</h2>
        <div class="win-value">${g.price} ⭐</div>
        <p>Предмет добавлен в твой инвентарь.</p>
        <button class="btn-gold modal-full" id="winOk">Отлично!</button>
      </div>
    `);
  }

  if ($("winOk")) $("winOk").onclick = closeModal;
}

function showModal(html) {
  if ($("modalBody")) $("modalBody").innerHTML = html;
  if ($("modal")) $("modal").classList.add("show");
}

function closeModal() {
  if ($("modal")) $("modal").classList.remove("show");
}

if ($("modalClose")) $("modalClose").onclick = closeModal;

if ($("modal")) {
  $("modal").onclick = e => {
    if (e.target === $("modal")) closeModal();
  };
}

function renderUpgrade() {
  if ($("sourcePicker")) {
    $("sourcePicker").innerHTML = state.inventory.length
      ? state.inventory.map((id, i) => {
          const g = getItem(id);
          return `<button class="pick-item ${selectedSource === i ? "selected" : ""}" data-source="${i}">
            <img src="${g.img}">
            <b>${g.name}</b>
            <small>${g.price} ⭐</small>
          </button>`;
        }).join("")
      : '<div class="feed-empty">Инвентарь пуст</div>';

    $("sourcePicker").querySelectorAll("[data-source]").forEach(b => {
      b.onclick = () => {
        selectedSource = Number(b.dataset.source);
        updateUpgrade();
      };
    });
  }

  if ($("targetPicker")) {
    $("targetPicker").innerHTML = items.filter(g => g.price > 1).map(g =>
      `<button class="pick-item ${selectedTarget === g.id ? "selected" : ""}" data-target="${g.id}">
        <img src="${g.img}">
        <b>${g.name}</b>
        <small>${g.price} ⭐</small>
      </button>`
    ).join("");

    $("targetPicker").querySelectorAll("[data-target]").forEach(b => {
      b.onclick = () => {
        selectedTarget = b.dataset.target;
        updateUpgrade();
      };
    });
  }

  updateUpgrade();
}

function updateUpgrade() {
  const s = selectedSource !== null
    ? getItem(state.inventory[selectedSource])
    : null;

  const t = selectedTarget
    ? getItem(selectedTarget)
    : null;

  if ($("sourceSlot")) {
    $("sourceSlot").innerHTML = s
      ? `<div class="slot-item"><img src="${s.img}"><b>${s.name}</b><small>${s.price} ⭐</small></div>`
      : '<div class="slot-placeholder"><span>＋</span><b>Выбери предмет</b><small>Из своего инвентаря</small></div>';
  }

  if ($("targetSlot")) {
    $("targetSlot").innerHTML = t
      ? `<div class="slot-item"><img src="${t.img}"><b>${t.name}</b><small>${t.price} ⭐</small></div>`
      : '<div class="slot-placeholder"><span>✧</span><b>Выбери цель</b><small>Которую хочешь получить</small></div>';
  }

  let chance = s && t && t.price > s.price
    ? Math.max(1, Math.min(95, Math.floor(s.price / t.price * 90)))
    : 0;

  if (chosenChance) chance = Math.min(chance, chosenChance);

  if ($("chanceText")) $("chanceText").innerHTML = `${chance}<small>%</small>`;

  if ($("upgradeBtn")) {
    $("upgradeBtn").disabled = !(s && t && t.price > s.price);
    $("upgradeBtn").textContent =
      s && t && t.price > s.price ? "↗  УЛУЧШИТЬ" : "ВЫБЕРИ ПРЕДМЕТЫ";
  }

  document.querySelectorAll(".chance-presets button").forEach(b =>
    b.classList.toggle("selected", Number(b.dataset.chance) === chosenChance)
  );
}

document.querySelectorAll(".chance-presets button").forEach(b => {
  b.onclick = () => {
    chosenChance = Number(b.dataset.chance);
    updateUpgrade();
  };
});

if ($("upgradeBtn")) {
  $("upgradeBtn").onclick = () => {
    if (selectedSource === null || !selectedTarget) return;

    const from = state.inventory[selectedSource];
    const to = selectedTarget;
    const a = getItem(from);
    const b = getItem(to);

    if (b.price <= a.price) return;

    const chance = Math.min(
      95,
      Math.floor(a.price / b.price * 90),
      chosenChance || 95
    );

    state.inventory.splice(selectedSource, 1);

    if (Math.random() * 100 < chance) {
      state.inventory.push(to);
      state.upgrades++;
      state.activity.push(`Успешный апгрейд: ${a.name} → ${b.name}`);
      toast("Успех! Предмет улучшен");
    } else {
      state.activity.push(`Апгрейд не прошёл: ${a.name} потерян`);
      toast("Не повезло — предмет сгорел");
    }

    selectedSource = null;
    selectedTarget = null;
    chosenChance = null;

    save();
    renderUpgrade();
  };
}

function openDeposit() {
  showModal(`
    <div class="modal-kicker">ПОПОЛНЕНИЕ БАЛАНСА</div>
    <h2>Пополни звёзды</h2>
    <p>Укажи любую сумму Telegram Stars и, если есть, промокод.</p>
    <label>Количество звёзд</label>
    <input id="depositAmount" type="number" min="1" max="100000" placeholder="Например, 549">
    <label>Промокод</label>
    <input id="depositPromo" placeholder="Например, GHOST">
    <button class="btn-gold modal-full" id="payBtn">Перейти к оплате →</button>
    <p>В этой сборке оплата включается после подключения backend. Не вводи токен бота на сайте.</p>
  `);

  if ($("payBtn")) $("payBtn").onclick = submitDeposit;
}

if ($("depositBtn")) $("depositBtn").onclick = openDeposit;

async function api(path, data) {
  const r = await fetch(API + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });

  return r.json();
}

async function submitDeposit() {
  const amount = Number($("depositAmount").value);
  const promo = $("depositPromo").value.trim();

  if (!Number.isInteger(amount) || amount < 1 || amount > 100000) {
    toast("Введи корректную сумму");
    return;
  }

  if (!API) {
    toast("Сначала подключи сервер платежей");
    return;
  }

  try {
    const r = await api("/api/create-invoice", {
      initData: tg?.initData,
      amount,
      promo
    });

    if (r.invoice_link && tg?.openInvoice) {
      tg.openInvoice(r.invoice_link, status => {
        if (status === "paid") {
          toast("Оплата прошла. Баланс синхронизируется сервером.");
        }
      });
    } else if (r.invoice_link) {
      location.href = r.invoice_link;
    } else {
      toast(r.error || "Не удалось создать счёт");
    }
  } catch (e) {
    toast("Не удалось связаться с сервером");
  }
}

if ($("copyRef")) {
  $("copyRef").onclick = () => {
    const v = $("refLink").value;

    if (!tg) {
      toast("Открой приложение в Telegram");
      return;
    }

    navigator.clipboard?.writeText(v)
      .then(() => toast("Ссылка скопирована"))
      .catch(() => toast("Не удалось скопировать ссылку"));
  };
}

if ($("createPromo")) {
  $("createPromo").onclick = async () => {
    if (!isAdmin()) {
      toast("Нет доступа");
      return;
    }

    const code = $("promoCode").value.trim().toUpperCase();
    const amount = Number($("promoAmount").value);
    const uses = Number($("promoUses").value);

    if (!/^[A-Z0-9_-]{3,24}$/.test(code)
      || !Number.isInteger(amount)
      || amount < 1
      || !Number.isInteger(uses)
      || uses < 1) {
      toast("Проверь данные промокода");
      return;
    }

    if (API) {
      try {
        const r = await api("/api/admin/promo", {
          initData: tg?.initData,
          code,
          amount,
          uses
        });

        if (!r.ok) throw Error(r.error);
      } catch (e) {
        toast("Сервер не подтвердил создание промокода");
        return;
      }
    }

    state.promos.push({ code, amount, uses });
    save();

    if ($("promoMessage")) {
      $("promoMessage").textContent = "Промокод добавлен в демо-список.";
    }

    toast("Промокод создан");
  };
}

function renderPromos() {
  if (!$("promoList")) return;

  $("promoList").innerHTML = state.promos.length
    ? state.promos.map(p =>
        `<div class="promo-row"><b>${safe(p.code)}</b><span>${p.amount} ⭐</span><small>${p.uses} использований</small></div>`
      ).join("")
    : '<div class="feed-empty">Промокодов пока нет.</div>';
}

load();
initUser();
render();

setInterval(() => {
  renderDrops();
  renderBest();
}, 1000);
