require('dotenv').config();
const express = require('express');
const { Telegraf, Markup } = require('telegraf');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const BOT_TOKEN = process.env.BOT_TOKEN || 'YOUR_BOT_TOKEN_HERE';
const WEBAPP_URL = process.env.WEBAPP_URL || 'https://your-domain.com';
const ADMIN_ID = 7526478947;
const PORT = process.env.PORT || 3000;

const DB_FILE = path.join(__dirname, 'database.json');

// Инициализация базы данных
function loadDB() {
    if (!fs.existsSync(DB_FILE)) {
        const initial = {
            users: {},
            promocodes: {
                'START50': { type: 'tokens', value: 50, uses: 100, usedBy: [] }
            },
            creatorCodes: {
                'Ghost': { percent: 15, ownerId: ADMIN_ID }
            },
            withdrawals: [],
            liveDrops: []
        };
        fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2));
        return initial;
    }
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function saveDB(db) {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

let db = loadDB();

// Конфигурация подарков Telegram (точные кастомные SVG и редкости)
const GIFTS_CATALOG = [
    { id: 'bear', name: 'Плюшевый Мишка', price: 15, rarity: 'common', color: '#A16207', icon: 'bear' },
    { id: 'heart', name: 'Алое Сердце', price: 15, rarity: 'common', color: '#E11D48', icon: 'heart' },
    { id: 'giftbox', name: 'Сюрприз Бокс', price: 25, rarity: 'uncommon', color: '#2563EB', icon: 'giftbox' },
    { id: 'rose', name: 'Хрустальная Роза', price: 25, rarity: 'uncommon', color: '#DB2777', icon: 'rose' },
    { id: 'cake', name: 'Праздничный Торт', price: 50, rarity: 'rare', color: '#D97706', icon: 'cake' },
    { id: 'bouquet', name: 'Букет Роз', price: 50, rarity: 'rare', color: '#EC4899', icon: 'bouquet' },
    { id: 'rocket', name: 'Космо-Ракета', price: 50, rarity: 'rare', color: '#6366F1', icon: 'rocket' },
    { id: 'champagne', name: 'Шампанское', price: 50, rarity: 'rare', color: '#EAB308', icon: 'champagne' },
    { id: 'trophy', name: 'Золотой Кубок', price: 100, rarity: 'epic', color: '#F59E0B', icon: 'trophy' },
    { id: 'ring', name: 'Кольцо с Бриллиантом', price: 100, rarity: 'epic', color: '#06B6D4', icon: 'ring' },
    { id: 'diamond', name: 'Королевский Алмаз', price: 500, rarity: 'legendary', color: '#38BDF8', icon: 'diamond' }
];

// Кейсы и шансы (настроены так, чтобы крупные подарки падали крайне редко)
const CASES_CONFIG = [
    {
        id: 'free_ref',
        name: 'Реферальный Кейс',
        subtitle: 'За приглашённого друга',
        price: 0,
        type: 'referral',
        gradient: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
        items: [
            { type: 'coins', amount: 2, name: '2 StarCoins', weight: 38, rarity: 'common', icon: 'coin' },
            { type: 'coins', amount: 3, name: '3 StarCoins', weight: 32, rarity: 'common', icon: 'coin' },
            { type: 'coins', amount: 5, name: '5 StarCoins', weight: 20, rarity: 'uncommon', icon: 'coin' },
            { type: 'coins', amount: 10, name: '10 StarCoins', weight: 7, rarity: 'rare', icon: 'coin' },
            { type: 'gift', giftId: 'bear', name: 'Плюшевый Мишка', weight: 2.8, rarity: 'rare', icon: 'bear' },
            { type: 'gift', giftId: 'diamond', name: 'Королевский Алмаз', weight: 0.2, rarity: 'legendary', icon: 'diamond' }
        ]
    },
    {
        id: 'free_nick',
        name: 'Кейс за Ник',
        subtitle: 'Раз в 24 часа за тег бота',
        price: 0,
        type: 'nickname',
        gradient: 'linear-gradient(135deg, #8B5CF6 0%, #6D28D9 100%)',
        items: [
            { type: 'coins', amount: 5, name: '5 StarCoins', weight: 45, rarity: 'common', icon: 'coin' },
            { type: 'coins', amount: 10, name: '10 StarCoins', weight: 30, rarity: 'uncommon', icon: 'coin' },
            { type: 'gift', giftId: 'bear', name: 'Плюшевый Мишка', weight: 15, rarity: 'uncommon', icon: 'bear' },
            { type: 'gift', giftId: 'giftbox', name: 'Сюрприз Бокс', weight: 7, rarity: 'rare', icon: 'giftbox' },
            { type: 'gift', giftId: 'trophy', name: 'Золотой Кубок', weight: 2.5, rarity: 'epic', icon: 'trophy' },
            { type: 'gift', giftId: 'diamond', name: 'Королевский Алмаз', weight: 0.5, rarity: 'legendary', icon: 'diamond' }
        ]
    },
    {
        id: 'starter_stars',
        name: 'Звёздный Старт',
        subtitle: 'Лёгкий вход в игру',
        price: 20,
        type: 'paid',
        gradient: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)',
        items: [
            { type: 'gift', giftId: 'bear', name: 'Плюшевый Мишка', weight: 42, rarity: 'common', icon: 'bear' },
            { type: 'gift', giftId: 'heart', name: 'Алое Сердце', weight: 38, rarity: 'common', icon: 'heart' },
            { type: 'gift', giftId: 'giftbox', name: 'Сюрприз Бокс', weight: 12, rarity: 'uncommon', icon: 'giftbox' },
            { type: 'gift', giftId: 'rose', name: 'Хрустальная Роза', weight: 6, rarity: 'uncommon', icon: 'rose' },
            { type: 'gift', giftId: 'cake', name: 'Праздничный Торт', weight: 1.7, rarity: 'rare', icon: 'cake' },
            { type: 'gift', giftId: 'diamond', name: 'Королевский Алмаз', weight: 0.3, rarity: 'legendary', icon: 'diamond' }
        ]
    },
    {
        id: 'cosmic_vault',
        name: 'Космический Сейф',
        subtitle: 'Повышенный шанс на редкие',
        price: 65,
        type: 'paid',
        gradient: 'linear-gradient(135deg, #3B82F6 0%, #1D4ED8 100%)',
        items: [
            { type: 'gift', giftId: 'giftbox', name: 'Сюрприз Бокс', weight: 38, rarity: 'uncommon', icon: 'giftbox' },
            { type: 'gift', giftId: 'rose', name: 'Хрустальная Роза', weight: 32, rarity: 'uncommon', icon: 'rose' },
            { type: 'gift', giftId: 'cake', name: 'Праздничный Торт', weight: 14, rarity: 'rare', icon: 'cake' },
            { type: 'gift', giftId: 'rocket', name: 'Космо-Ракета', weight: 10, rarity: 'rare', icon: 'rocket' },
            { type: 'gift', giftId: 'trophy', name: 'Золотой Кубок', weight: 4.5, rarity: 'epic', icon: 'trophy' },
            { type: 'gift', giftId: 'ring', name: 'Кольцо с Бриллиантом', weight: 1.1, rarity: 'epic', icon: 'ring' },
            { type: 'gift', giftId: 'diamond', name: 'Королевский Алмаз', weight: 0.4, rarity: 'legendary', icon: 'diamond' }
        ]
    },
    {
        id: 'royal_diamond',
        name: 'Алмазная Корона',
        subtitle: 'Охота за легендой',
        price: 180,
        type: 'paid',
        gradient: 'linear-gradient(135deg, #EC4899 0%, #9333EA 100%)',
        items: [
            { type: 'gift', giftId: 'cake', name: 'Праздничный Торт', weight: 35, rarity: 'rare', icon: 'cake' },
            { type: 'gift', giftId: 'champagne', name: 'Шампанское', weight: 35, rarity: 'rare', icon: 'champagne' },
            { type: 'gift', giftId: 'trophy', name: 'Золотой Кубок', weight: 16, rarity: 'epic', icon: 'trophy' },
            { type: 'gift', giftId: 'ring', name: 'Кольцо с Бриллиантом', weight: 12.2, rarity: 'epic', icon: 'ring' },
            { type: 'gift', giftId: 'diamond', name: 'Королевский Алмаз', weight: 1.8, rarity: 'legendary', icon: 'diamond' }
        ]
    }
];

function getOrCreateUser(tgUser) {
    const id = String(tgUser.id);
    if (!db.users[id]) {
        db.users[id] = {
            id: tgUser.id,
            username: tgUser.username || '',
            firstName: tgUser.first_name || 'Игрок',
            lastName: tgUser.last_name || '',
            photoUrl: tgUser.photo_url || '',
            balance: 0,
            inventory: [],
            stats: {
                casesOpened: 0,
                upgradesTotal: 0,
                upgradesWon: 0,
                withdrawals: 0
            },
            referredBy: null,
            referralsCount: 0,
            refCaseClaimed: false,
            lastNickCaseAt: 0,
            createdAt: Date.now()
        };
        saveDB(db);
    } else {
        if (tgUser.username) db.users[id].username = tgUser.username;
        if (tgUser.first_name) db.users[id].firstName = tgUser.first_name;
        if (tgUser.photo_url) db.users[id].photoUrl = tgUser.photo_url;
    }
    return db.users[id];
}

function rollWeighted(items) {
    const totalWeight = items.reduce((acc, item) => acc + item.weight, 0);
    let random = Math.random() * totalWeight;
    for (const item of items) {
        if (random < item.weight) return item;
        random -= item.weight;
    }
    return items[0];
}

function addLiveDrop(user, item) {
    db.liveDrops.unshift({
        id: crypto.randomUUID(),
        username: user.username ? `@${user.username}` : user.firstName,
        itemName: item.name,
        icon: item.icon,
        rarity: item.rarity,
        time: Date.now()
    });
    if (db.liveDrops.length > 25) db.liveDrops.pop();
}

// Инициализация Telegram Бота
const bot = new Telegraf(BOT_TOKEN);
let BOT_USERNAME = 'GiftFarmBot';

bot.telegram.getMe().then((me) => {
    BOT_USERNAME = me.username;
    console.log(`Бот запущен: @${BOT_USERNAME}`);
}).catch(err => console.log('Укажите валидный BOT_TOKEN в .env:', err.message));

// Команда /start (обработка реферальных ссылок ref_123456)
bot.start(async (ctx) => {
    const user = getOrCreateUser(ctx.from);
    const payload = ctx.startPayload;

    if (payload && payload.startsWith('ref_')) {
        const referrerId = payload.replace('ref_', '');
        if (referrerId !== String(user.id) && !user.referredBy && db.users[referrerId]) {
            user.referredBy = referrerId;
            db.users[referrerId].referralsCount = (db.users[referrerId].referralsCount || 0) + 1;
            saveDB(db);
            try {
                await bot.telegram.sendMessage(
                    referrerId,
                    `🎉 <b>Новый реферал!</b>\nПользователь <b>${user.firstName}</b> перешёл по вашей ссылке. Вам открыт доступ к бесплатному <b>Реферальному Кейсу</b> в приложении!`,
                    { parse_mode: 'HTML' }
                );
            } catch (e) {}
        }
    }

    await ctx.reply(
        `✨ <b>Добро пожаловать в Gift Farm!</b>\n\n` +
        `Открывай премиальные кейсы с подарками Telegram, прокачивай дроп в <b>Апгрейдере</b> и выводи редкие стикеры и подарки прямо на свой аккаунт.\n\n` +
        `👇 Нажми кнопку ниже, чтобы войти в игру:`,
        {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([
                [Markup.button.webApp('🚀 Открыть Gift Farm', WEBAPP_URL)]
            ])
        }
    );
});

// Подтверждение оплаты Telegram Stars (pre_checkout_query)
bot.on('pre_checkout_query', async (ctx) => {
    await ctx.answerPreCheckoutQuery(true);
});

// Успешный платёж Telegram Stars
bot.on('successful_payment', async (ctx) => {
    const payment = ctx.message.successful_payment;
    const payload = JSON.parse(payment.invoice_payload);
    const userId = String(payload.userId);
    const baseStars = Number(payload.baseStars);
    const bonusStars = Number(payload.bonusStars);
    const totalCredited = baseStars + bonusStars;

    const user = db.users[userId] || getOrCreateUser(ctx.from);
    user.balance += totalCredited;
    saveDB(db);

    await ctx.reply(
        `✅ <b>Оплата прошла успешно!</b>\n\n` +
        `💫 Зачислено: <b>${totalCredited} StarCoins</b>` +
        (bonusStars > 0 ? ` (включая бонус <b>+${bonusStars}</b> по коду автора <code>${payload.creatorCode}</code>)` : '') +
        `\n💰 Текущий баланс: <b>${user.balance} StarCoins</b>`,
        {
            parse_mode: 'HTML',
            ...Markup.inlineKeyboard([
                [Markup.button.webApp('🎰 Вернуться в Gift Farm', WEBAPP_URL)]
            ])
        }
    );

    // Уведомление главному админу (ID: 7526478947) о поступлении звёзд
    try {
        await bot.telegram.sendMessage(
            ADMIN_ID,
            `💎 <b>Пополнение баланса (Telegram Stars)!</b>\n\n` +
            `👤 Игрок: ${user.firstName} (${user.username ? '@' + user.username : user.id})\n` +
            `⭐ Оплачено звёзд: <b>${payment.total_amount} XTR</b>\n` +
            `🎁 Начислено с бонусом: <b>${totalCredited} StarCoins</b>\n` +
            `🏷 Код автора: <b>${payload.creatorCode || 'Нет'}</b>`,
            { parse_mode: 'HTML' }
        );
    } catch (e) {}
});

// Express API
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Инициализация / получение профиля пользователя
app.post('/api/auth', async (req, res) => {
    const { user: tgUser } = req.body;
    if (!tgUser || !tgUser.id) return res.status(400).json({ error: 'No user data' });

    const user = getOrCreateUser(tgUser);

    // Получаем актуальную аватарку через Bot API если её нет
    if (!user.photoUrl) {
        try {
            const photos = await bot.telegram.getUserProfilePhotos(user.id, 0, 1);
            if (photos.total_count > 0) {
                const fileId = photos.photos[0][0].file_id;
                const fileLink = await bot.telegram.getFileLink(fileId);
                user.photoUrl = fileLink.href;
                saveDB(db);
            }
        } catch (e) {}
    }

    res.json({
        user,
        isAdmin: Number(user.id) === ADMIN_ID,
        botUsername: BOT_USERNAME,
        cases: CASES_CONFIG,
        gifts: GIFTS_CATALOG,
        liveDrops: db.liveDrops
    });
});

// Запрос на пополнение звёздами (отправляет инвойс в ЛС бота)
app.post('/api/deposit/create-invoice', async (req, res) => {
    const { userId, amount, creatorCode } = req.body;
    const user = db.users[String(userId)];
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

    const starsAmount = parseInt(amount, 10);
    if (isNaN(starsAmount) || starsAmount < 1 || starsAmount > 100000) {
        return res.status(400).json({ error: 'Введите корректное количество звёзд (от 1)' });
    }

    let bonusPercent = 0;
    let validCode = '';

    if (creatorCode && creatorCode.trim() !== '') {
        const cleanCode = creatorCode.trim();
        const foundKey = Object.keys(db.creatorCodes).find(k => k.toLowerCase() === cleanCode.toLowerCase());
        if (!foundKey) {
            return res.status(400).json({ error: 'Недействительный Код!' });
        }
        validCode = foundKey;
        bonusPercent = db.creatorCodes[foundKey].percent;
    }

    const bonusStars = Math.floor(starsAmount * (bonusPercent / 100));
    const totalReceive = starsAmount + bonusStars;

    try {
        await bot.telegram.sendInvoice(user.id, {
            title: `Пополнение Gift Farm (${totalReceive} StarCoins)`,
            description: bonusStars > 0
                ? `Пополнение на ${starsAmount} ⭐ + бонус ${bonusStars} ⭐ (${bonusPercent}%) по коду ${validCode}`
                : `Пополнение игрового баланса Gift Farm на ${starsAmount} звёзд`,
            payload: JSON.stringify({
                userId: user.id,
                baseStars: starsAmount,
                bonusStars: bonusStars,
                creatorCode: validCode
            }),
            provider_token: '', // Пустая строка обязательна для Telegram Stars (XTR)
            currency: 'XTR',
            prices: [{ label: `${starsAmount} Telegram Stars`, amount: starsAmount }],
            reply_markup: {
                inline_keyboard: [
                    [{ text: `Заплатить ${starsAmount} ⭐`, pay: true }]
                ]
            }
        });

        res.json({
            ok: true,
            botUsername: BOT_USERNAME,
            totalReceive,
            bonusStars
        });
    } catch (err) {
        console.error('Ошибка отправки инвойса:', err);
        res.status(500).json({ error: 'Не удалось отправить счёт. Убедитесь, что вы запустили бота через /start' });
    }
});

// Проверка статуса бесплатных кейсов (реферальный и за ник)
app.post('/api/cases/check-free', async (req, res) => {
    const { userId, caseId } = req.body;
    const user = db.users[String(userId)];
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

    if (caseId === 'free_ref') {
        if (user.refCaseClaimed) {
            return res.json({ allowed: false, message: 'ТЫ УЖЕ ОТКРЫВАЛ ЭТОТ КЕЙС' });
        }
        if ((user.referralsCount || 0) < 1) {
            return res.json({
                allowed: false,
                needReferral: true,
                refLink: `https://t.me/${BOT_USERNAME}?start=ref_${user.id}`,
                message: 'Пригласи хотя бы 1 друга по ссылке ниже, чтобы открыть этот кейс!'
            });
        }
        return res.json({ allowed: true });
    }

    if (caseId === 'free_nick') {
        const now = Date.now();
        const cooldown = 24 * 60 * 60 * 1000;
        if (now - (user.lastNickCaseAt || 0) < cooldown) {
            const leftMs = cooldown - (now - user.lastNickCaseAt);
            const hours = Math.floor(leftMs / (1000 * 60 * 60));
            const mins = Math.floor((leftMs % (1000 * 60 * 60)) / (1000 * 60));
            return res.json({
                allowed: false,
                cooldown: true,
                message: `Следующее открытие доступно через ${hours}ч ${mins}м`
            });
        }
        return res.json({
            allowed: false,
            needNickVerify: true,
            botTag: `@${BOT_USERNAME}`
        });
    }

    res.json({ allowed: true });
});

// Проверка ника пользователя через Telegram getChat (реальная проверка имени/фамилии/био)
app.post('/api/cases/verify-nick', async (req, res) => {
    const { userId } = req.body;
    const user = db.users[String(userId)];
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

    try {
        const chatInfo = await bot.telegram.getChat(user.id);
        const fullText = `${chatInfo.first_name || ''} ${chatInfo.last_name || ''} ${chatInfo.bio || ''}`.toLowerCase();
        const targetTag = `@${BOT_USERNAME}`.toLowerCase();

        if (!fullText.includes(targetTag)) {
            return res.json({ verified: false, message: 'Вы не поставили юзер бота в профиль' });
        }

        return res.json({ verified: true });
    } catch (e) {
        return res.json({ verified: false, message: 'Вы не поставили юзер бота в профиль' });
    }
});

// Открытие кейса
app.post('/api/cases/open', async (req, res) => {
    const { userId, caseId } = req.body;
    const user = db.users[String(userId)];
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

    const caseObj = CASES_CONFIG.find(c => c.id === caseId);
    if (!caseObj) return res.status(404).json({ error: 'Кейс не найден' });

    if (caseObj.type === 'referral') {
        if (user.refCaseClaimed) {
            return res.status(400).json({ error: 'ТЫ УЖЕ ОТКРЫВАЛ ЭТОТ КЕЙС' });
        }
        if ((user.referralsCount || 0) < 1) {
            return res.status(400).json({ error: 'Сначала пригласите друга по реферальной ссылке!' });
        }
        user.refCaseClaimed = true;
    } else if (caseObj.type === 'nickname') {
        const now = Date.now();
        if (now - (user.lastNickCaseAt || 0) < 24 * 60 * 60 * 1000) {
            return res.status(400).json({ error: 'Кейс доступен раз в 24 часа!' });
        }
        // Повторная проверка ника перед выдачей
        try {
            const chatInfo = await bot.telegram.getChat(user.id);
            const fullText = `${chatInfo.first_name || ''} ${chatInfo.last_name || ''} ${chatInfo.bio || ''}`.toLowerCase();
            if (!fullText.includes(`@${BOT_USERNAME}`.toLowerCase())) {
                return res.status(400).json({ error: 'Вы не поставили юзер бота в профиль' });
            }
        } catch (e) {
            return res.status(400).json({ error: 'Вы не поставили юзер бота в профиль' });
        }
        user.lastNickCaseAt = now;
    } else {
        if (user.balance < caseObj.price) {
            return res.status(400).json({ error: 'Недостаточно StarCoins на балансе!' });
        }
        user.balance -= caseObj.price;
    }

    const wonItem = rollWeighted(caseObj.items);
    user.stats.casesOpened += 1;

    let addedInventoryItem = null;
    if (wonItem.type === 'coins') {
        user.balance += wonItem.amount;
    } else {
        const giftMeta = GIFTS_CATALOG.find(g => g.id === wonItem.giftId);
        addedInventoryItem = {
            uid: crypto.randomUUID(),
            giftId: giftMeta.id,
            name: giftMeta.name,
            price: giftMeta.price,
            rarity: giftMeta.rarity,
            icon: giftMeta.icon,
            obtainedAt: Date.now()
        };
        user.inventory.unshift(addedInventoryItem);
    }

    addLiveDrop(user, wonItem);
    saveDB(db);

    res.json({
        ok: true,
        wonItem,
        inventoryItem: addedInventoryItem,
        balance: user.balance,
        stats: user.stats,
        inventory: user.inventory,
        liveDrops: db.liveDrops
    });
});

// Апгрейдер (жёсткая математика: максимум 30% на залёт / 70% проигрыш при любом раскладе; если шанс 1% -> 1% залёт / 99% проигрыш)
app.post('/api/upgrade', (req, res) => {
    const { userId, sourceInventoryUid, targetGiftId } = req.body;
    const user = db.users[String(userId)];
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

    const sourceIndex = user.inventory.findIndex(i => i.uid === sourceInventoryUid);
    if (sourceIndex === -1) return res.status(400).json({ error: 'Предмет не найден в инвентаре' });

    const sourceItem = user.inventory[sourceIndex];
    const targetGift = GIFTS_CATALOG.find(g => g.id === targetGiftId);
    if (!targetGift) return res.status(400).json({ error: 'Целевой подарок не найден' });

    if (targetGift.price <= sourceItem.price) {
        return res.status(400).json({ error: 'Выберите подарок дороже текущего!' });
    }

    // Расчёт шанса: базовое соотношение цен, но жёсткий потолок 30% (70% проигрыш при любом раскладе!)
    const rawChance = (sourceItem.price / targetGift.price) * 35;
    const finalChance = Math.max(1, Math.min(30, Number(rawChance.toFixed(2))));

    // Удаляем исходный предмет
    user.inventory.splice(sourceIndex, 1);
    user.stats.upgradesTotal += 1;

    const roll = Math.random() * 100;
    const isWin = roll < finalChance;

    let newItem = null;
    if (isWin) {
        user.stats.upgradesWon += 1;
        newItem = {
            uid: crypto.randomUUID(),
            giftId: targetGift.id,
            name: targetGift.name,
            price: targetGift.price,
            rarity: targetGift.rarity,
            icon: targetGift.icon,
            obtainedAt: Date.now()
        };
        user.inventory.unshift(newItem);
        addLiveDrop(user, { name: `${targetGift.name} (Апгрейд)`, icon: targetGift.icon, rarity: targetGift.rarity });
    }

    saveDB(db);

    res.json({
        ok: true,
        isWin,
        chance: finalChance,
        roll: Number(roll.toFixed(2)),
        newItem,
        inventory: user.inventory,
        stats: user.stats,
        liveDrops: db.liveDrops
    });
});

// Продажа предмета из инвентаря за StarCoins
app.post('/api/inventory/sell', (req, res) => {
    const { userId, uid } = req.body;
    const user = db.users[String(userId)];
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

    const idx = user.inventory.findIndex(i => i.uid === uid);
    if (idx === -1) return res.status(400).json({ error: 'Предмет не найден' });

    const item = user.inventory[idx];
    user.inventory.splice(idx, 1);
    user.balance += item.price;
    saveDB(db);

    res.json({ ok: true, balance: user.balance, inventory: user.inventory });
});

// Заявка на вывод подарка в Telegram
app.post('/api/inventory/withdraw', async (req, res) => {
    const { userId, uid } = req.body;
    const user = db.users[String(userId)];
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

    const idx = user.inventory.findIndex(i => i.uid === uid);
    if (idx === -1) return res.status(400).json({ error: 'Предмет не найден' });

    const item = user.inventory[idx];
    user.inventory.splice(idx, 1);
    user.stats.withdrawals += 1;

    const reqRecord = {
        id: crypto.randomUUID(),
        userId: user.id,
        username: user.username ? `@${user.username}` : user.firstName,
        giftName: item.name,
        giftPrice: item.price,
        status: 'pending',
        createdAt: Date.now()
    };
    db.withdrawals.unshift(reqRecord);
    saveDB(db);

    // Уведомление админу (7526478947) о выводе подарка
    try {
        await bot.telegram.sendMessage(
            ADMIN_ID,
            `🎁 <b>Новая заявка на вывод подарка!</b>\n\n` +
            `👤 Получатель: ${user.firstName} (${user.username ? '@' + user.username : `ID: ${user.id}`})\n` +
            `🎀 Подарок: <b>${item.name}</b> (${item.price} ⭐)\n` +
            `🆔 Заявка: <code>${reqRecord.id.slice(0, 8)}</code>`,
            { parse_mode: 'HTML' }
        );
    } catch (e) {}

    res.json({ ok: true, inventory: user.inventory, stats: user.stats });
});

// Активация обычного промокода на токены (StarCoins)
app.post('/api/promo/redeem', (req, res) => {
    const { userId, code } = req.body;
    const user = db.users[String(userId)];
    if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

    const cleanCode = (code || '').trim();
    const promo = db.promocodes[cleanCode];
    if (!promo) return res.status(400).json({ error: 'Промокод не найден или истёк!' });
    if (promo.usedBy.includes(String(user.id))) {
        return res.status(400).json({ error: 'Вы уже активировали этот промокод!' });
    }
    if (promo.uses <= 0) {
        return res.status(400).json({ error: 'Активации промокода закончились!' });
    }

    promo.uses -= 1;
    promo.usedBy.push(String(user.id));
    user.balance += promo.value;
    saveDB(db);

    res.json({ ok: true, added: promo.value, balance: user.balance });
});

// ==================== АДМИН-ПАНЕЛЬ (ТОЛЬКО ДЛЯ ID 7526478947) ====================
function checkAdmin(req, res, next) {
    const { adminId } = req.body;
    if (Number(adminId) !== ADMIN_ID) {
        return res.status(403).json({ error: 'Доступ запрещён!' });
    }
    next();
}

// Выдать себе или игроку StarCoins
app.post('/api/admin/give-coins', checkAdmin, (req, res) => {
    const { targetId, amount } = req.body;
    const uid = String(targetId || ADMIN_ID);
    const user = db.users[uid];
    if (!user) return res.status(404).json({ error: 'Пользователь не найден в базе' });

    const val = parseInt(amount, 10);
    if (isNaN(val)) return res.status(400).json({ error: 'Некорректная сумма' });

    user.balance += val;
    saveDB(db);
    res.json({ ok: true, balance: user.balance });
});

// Создать промокод на токены
app.post('/api/admin/create-promo', checkAdmin, (req, res) => {
    const { code, amount, uses } = req.body;
    if (!code || !amount || !uses) return res.status(400).json({ error: 'Заполните все поля' });

    db.promocodes[code.trim()] = {
        type: 'tokens',
        value: parseInt(amount, 10),
        uses: parseInt(uses, 10),
        usedBy: []
    };
    saveDB(db);
    res.json({ ok: true, promocodes: db.promocodes });
});

// Создать/обновить код автора (например Ghost с бонусом % к пополнению)
app.post('/api/admin/create-creator-code', checkAdmin, (req, res) => {
    const { code, percent } = req.body;
    if (!code || !percent) return res.status(400).json({ error: 'Укажите код и процент' });

    db.creatorCodes[code.trim()] = {
        percent: parseFloat(percent),
        ownerId: ADMIN_ID
    };
    saveDB(db);
    res.json({ ok: true, creatorCodes: db.creatorCodes });
});

app.post('/api/admin/stats', checkAdmin, (req, res) => {
    res.json({
        ok: true,
        usersCount: Object.keys(db.users).length,
        promocodes: db.promocodes,
        creatorCodes: db.creatorCodes,
        withdrawals: db.withdrawals.slice(0, 20)
    });
});

app.listen(PORT, () => {
    console.log(`Сервер Gift Farm запущен на порту ${PORT}`);
});

if (BOT_TOKEN !== 'YOUR_BOT_TOKEN_HERE') {
    bot.launch();
}
