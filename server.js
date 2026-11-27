require("dotenv").config();
const express = require("express");
const path = require("path");
const crypto = require("crypto");
const Database = require("better-sqlite3");
const { Telegraf } = require("telegraf");

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

const BOT_TOKEN = process.env.BOT_TOKEN || "";
const BOT_USERNAME = (process.env.BOT_USERNAME || "").replace(/^@/, "");
const ADMINS = new Set((process.env.ADMIN_IDS || "").split(",").map(x => x.trim()).filter(Boolean));
const PORT = Number(process.env.PORT || 3000);
const DEV_AUTH = process.env.DEV_AUTH === "true";
if (!BOT_TOKEN) console.warn("BOT_TOKEN is missing. Web UI will start, but Telegram bot/payment actions will not work.");

const bot = BOT_TOKEN ? new Telegraf(BOT_TOKEN) : null;
const db = new Database(path.join(__dirname, "data", "app.db"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, username TEXT, first_name TEXT, balance INTEGER NOT NULL DEFAULT 0,
 cases_opened INTEGER NOT NULL DEFAULT 0, upgrades_done INTEGER NOT NULL DEFAULT 0,
 withdrawals INTEGER NOT NULL DEFAULT 0, referral_code TEXT UNIQUE, referred_by TEXT,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS inventory (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, item_key TEXT NOT NULL,
 item_name TEXT NOT NULL, rarity TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'available',
 created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS promo_codes (
 code TEXT PRIMARY KEY, bonus_percent INTEGER NOT NULL, uses_left INTEGER NOT NULL DEFAULT 999999,
 enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS promo_uses (
 user_id TEXT NOT NULL, code TEXT NOT NULL, PRIMARY KEY(user_id, code)
);
CREATE TABLE IF NOT EXISTS payments (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, stars INTEGER NOT NULL,
 payload TEXT UNIQUE NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
 created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS withdrawals (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, inventory_id INTEGER NOT NULL,
 destination TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
 created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS referral_claims (
 referrer_id TEXT NOT NULL, referred_id TEXT NOT NULL UNIQUE,
 PRIMARY KEY(referrer_id, referred_id)
);
CREATE TABLE IF NOT EXISTS daily_claims (
 user_id TEXT PRIMARY KEY, claimed_at TEXT NOT NULL
);
`);
const q = {
 user: db.prepare("SELECT * FROM users WHERE id=?"),
 createUser: db.prepare("INSERT OR IGNORE INTO users(id,username,first_name,referral_code,referred_by) VALUES(?,?,?,?,?)"),
 updateProfile: db.prepare("UPDATE users SET username=?,first_name=? WHERE id=?"),
 balance: db.prepare("UPDATE users SET balance=balance+? WHERE id=?"),
 openCount: db.prepare("UPDATE users SET cases_opened=cases_opened+1 WHERE id=?"),
 upgradeCount: db.prepare("UPDATE users SET upgrades_done=upgrades_done+1 WHERE id=?"),
 insertItem: db.prepare("INSERT INTO inventory(user_id,item_key,item_name,rarity) VALUES(?,?,?,?)"),
 inventory: db.prepare("SELECT * FROM inventory WHERE user_id=? ORDER BY id DESC"),
 item: db.prepare("SELECT * FROM inventory WHERE id=? AND user_id=?"),
};

function safeEqual(a,b) {
 const aa=Buffer.from(a), bb=Buffer.from(b);
 return aa.length===bb.length && crypto.timingSafeEqual(aa,bb);
}
function validateInitData(initData) {
 if (DEV_AUTH && !initData) return { id: "7526478947", username: "demo_user", first_name: "Demo" };
 if (!BOT_TOKEN || !initData) throw new Error("Откройте приложение через Telegram.");
 const params = new URLSearchParams(initData);
 const hash = params.get("hash"); if (!hash) throw new Error("Некорректные данные Telegram.");
 params.delete("hash");
 const dataCheck = [...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join("\n");
 const secret = crypto.createHmac("sha256","WebAppData").update(BOT_TOKEN).digest();
 const calculated = crypto.createHmac("sha256",secret).update(dataCheck).digest("hex");
 if (!safeEqual(calculated,hash)) throw new Error("Не удалось подтвердить Telegram-профиль.");
 const authDate = Number(params.get("auth_date") || 0);
 if (!authDate || Date.now()/1000-authDate > 86400) throw new Error("Сессия Telegram устарела. Перезапустите приложение.");
 const u = JSON.parse(params.get("user") || "{}");
 if (!u.id) throw new Error("Не найден Telegram ID.");
 return { id:String(u.id), username:u.username || "", first_name:u.first_name || "Игрок" };
}
function auth(req,res,next) {
 try {
   const initData = req.headers["x-telegram-init-data"] || "";
   const u = validateInitData(initData);
   req.user = u;
   q.createUser.run(u.id,u.username,u.first_name,crypto.randomBytes(5).toString("hex"),null);
   q.updateProfile.run(u.username,u.first_name,u.id);
   next();
 } catch(e) { res.status(401).json({error:e.message}); }
}
function admin(req,res,next) {
 if (!ADMINS.has(String(req.user.id))) return res.status(403).json({error:"Нет доступа."});
 next();
}
const gifts = [
 {key:"bear",name:"Плюшевый мишка",rarity:"Обычный",value:15,emoji:"🧸",weight:38},
 {key:"heart",name:"Сердце",rarity:"Обычный",value:25,emoji:"💝",weight:27},
 {key:"rocket",name:"Ракета",rarity:"Редкий",value:65,emoji:"🚀",weight:17},
 {key:"trophy",name:"Трофей",rarity:"Эпический",value:150,emoji:"🏆",weight:10},
 {key:"diamond",name:"Алмаз",rarity:"Легендарный",value:500,emoji:"💎",weight:3},
 {key:"crown",name:"Корона",rarity:"Мифический",value:1200,emoji:"👑",weight:0.5}
];
function weightedGift() {
 const total=gifts.reduce((s,x)=>s+x.weight,0); let r=Math.random()*total;
 for(const g of gifts){r-=g.weight;if(r<=0)return g;} return gifts[0];
}
function addGift(userId,g) { q.insertItem.run(userId,g.key,g.name,g.rarity); }
function getMe(req) {
 const u=q.user.get(req.user.id);
 return {id:u.id,username:u.username,first_name:u.first_name,balance:u.balance,
 cases_opened:u.cases_opened,upgrades_done:u.upgrades_done,withdrawals:u.withdrawals,
 inventory:q.inventory.all(u.id).map(x=>({...x,emoji:(gifts.find(g=>g.key===x.item_key)||{}).emoji||"🎁"}))};
}
app.get("/api/me",auth,(req,res)=>res.json(getMe(req)));
app.get("/api/config",auth,(req,res)=>res.json({botUsername:BOT_USERNAME, botReady:!!bot}));

app.post("/api/case/open",auth,(req,res)=>{
 const type=String(req.body.type||"starter");
 const u=q.user.get(req.user.id);
 const cost=type==="premium"?75:type==="legend"?250:20;
 if(u.balance<cost) return res.status(400).json({error:"Недостаточно коинов. Пополните баланс звёздами."});
 const g=weightedGift();
 const tx=db.transaction(()=>{
   q.balance.run(-cost,u.id); q.openCount.run(u.id); addGift(u.id,g);
 });
 tx();
 res.json({gift:{...g},me:getMe(req)});
});

app.post("/api/upgrade",auth,(req,res)=>{
 const itemId=Number(req.body.itemId), chance=Number(req.body.chance), target=String(req.body.target||"");
 if(!Number.isInteger(itemId)||!Number.isFinite(chance)||chance<1||chance>90) return res.status(400).json({error:"Шанс должен быть от 1% до 90%."});
 const item=q.item.get(itemId,req.user.id);
 if(!item||item.status!=="available") return res.status(400).json({error:"Предмет недоступен для апгрейда."});
 const targetGift=gifts.find(g=>g.key===target);
 if(!targetGift) return res.status(400).json({error:"Выберите целевой предмет."});
 const win=Math.random()*100<chance;
 const tx=db.transaction(()=>{
   db.prepare("UPDATE inventory SET status='used' WHERE id=?").run(itemId);
   q.upgradeCount.run(req.user.id);
   if(win) addGift(req.user.id,targetGift);
 });
 tx();
 res.json({win,chance,target:targetGift,me:getMe(req)});
});

app.post("/api/promo/apply",auth,(req,res)=>{
 const code=String(req.body.code||"").trim().toUpperCase();
 const p=db.prepare("SELECT * FROM promo_codes WHERE code=? AND enabled=1 AND uses_left>0").get(code);
 if(!p) return res.status(400).json({error:"Недействительный код!"});
 try {
   db.prepare("INSERT INTO promo_uses(user_id,code) VALUES(?,?)").run(req.user.id,code);
   res.json({valid:true,bonusPercent:p.bonus_percent});
 } catch { res.status(400).json({error:"Вы уже использовали этот промокод."}); }
});

app.post("/api/deposit/request",auth,async(req,res)=>{
 const stars=Number(req.body.stars), code=String(req.body.code||"").trim().toUpperCase();
 if(!Number.isInteger(stars)||stars<1||stars>10000) return res.status(400).json({error:"Введите сумму от 1 до 10 000 звёзд."});
 if(!bot) return res.status(503).json({error:"Бот не настроен. Добавьте BOT_TOKEN в .env."});
 let bonus=0;
 if(code){
   const p=db.prepare("SELECT * FROM promo_codes WHERE code=? AND enabled=1 AND uses_left>0").get(code);
   if(!p) return res.status(400).json({error:"Недействительный код!"});
   bonus=p.bonus_percent;
   const used=db.prepare("SELECT 1 FROM promo_uses WHERE user_id=? AND code=?").get(req.user.id,code);
   if(used) return res.status(400).json({error:"Вы уже использовали этот промокод."});
 }
 const payload=`stars_${req.user.id}_${crypto.randomBytes(8).toString("hex")}`;
 db.prepare("INSERT INTO payments(user_id,stars,payload) VALUES(?,?,?)").run(req.user.id,stars,payload);
 try {
   await bot.telegram.sendInvoice(req.user.id,"Пополнение баланса","Покупка коинов в приложении",payload,"XTR",[{label:`${stars} Telegram Stars`,amount:stars}],{});
   if(code) db.prepare("INSERT OR IGNORE INTO promo_uses(user_id,code) VALUES(?,?)").run(req.user.id,code);
   res.json({ok:true,message:"Счёт отправлен в чат с ботом. Откройте Telegram и оплатите его."});
 } catch(e) {
   db.prepare("UPDATE payments SET status='failed' WHERE payload=?").run(payload);
   res.status(400).json({error:"Не удалось отправить счёт. Сначала откройте бота и нажмите /start."});
 }
});

app.post("/api/withdraw",auth,(req,res)=>{
 const itemId=Number(req.body.itemId), destination=String(req.body.destination||"").trim();
 if(destination.length<3||destination.length>120) return res.status(400).json({error:"Укажите корректный адрес или @username для связи."});
 const item=q.item.get(itemId,req.user.id);
 if(!item||item.status!=="available") return res.status(400).json({error:"Предмет уже недоступен."});
 const tx=db.transaction(()=>{
   db.prepare("UPDATE inventory SET status='withdrawal_pending' WHERE id=?").run(itemId);
   db.prepare("INSERT INTO withdrawals(user_id,inventory_id,destination) VALUES(?,?,?)").run(req.user.id,itemId,destination);
 });
 tx(); res.json({ok:true,me:getMe(req),message:"Заявка отправлена администратору на ручную обработку."});
});

app.post("/api/referral/claim",auth,(req,res)=>{
 const u=q.user.get(req.user.id);
 const last=db.prepare("SELECT claimed_at FROM daily_claims WHERE user_id=?").get(u.id);
 if(last && Date.now()-new Date(last.claimed_at).getTime()<86400000) return res.status(400).json({error:"Этот кейс можно получить раз в 24 часа."});
 // Telegram Bot API does not expose a user's bio/profile text. This is deliberately a request for manual review.
 db.prepare("INSERT OR REPLACE INTO daily_claims(user_id,claimed_at) VALUES(?,?)").run(u.id,new Date().toISOString());
 res.json({ok:true,message:"Заявка на кейс за ник создана. Автоматически прочитать текст профиля Telegram бот не может; администратор проверит заявку вручную."});
});

app.get("/api/admin/summary",auth,admin,(req,res)=>{
 res.json({
   users:db.prepare("SELECT COUNT(*) n FROM users").get().n,
   pending:db.prepare("SELECT COUNT(*) n FROM withdrawals WHERE status='pending'").get().n,
   payments:db.prepare("SELECT COUNT(*) n FROM payments WHERE status='paid'").get().n
 });
});
app.post("/api/admin/coins",auth,admin,(req,res)=>{
 const id=String(req.body.userId||""), amount=Number(req.body.amount);
 if(!id||!Number.isInteger(amount)||Math.abs(amount)>1000000) return res.status(400).json({error:"Проверьте ID и сумму."});
 q.balance.run(amount,id); res.json({ok:true});
});
app.post("/api/admin/promo",auth,admin,(req,res)=>{
 const code=String(req.body.code||"").trim().toUpperCase(), percent=Number(req.body.percent), uses=Number(req.body.uses||999999);
 if(!/^[A-Z0-9_-]{3,24}$/.test(code)||!Number.isInteger(percent)||percent<0||percent>500||!Number.isInteger(uses)||uses<1) return res.status(400).json({error:"Проверьте код, процент (0–500) и число активаций."});
 db.prepare("INSERT INTO promo_codes(code,bonus_percent,uses_left,enabled) VALUES(?,?,?,1) ON CONFLICT(code) DO UPDATE SET bonus_percent=excluded.bonus_percent,uses_left=excluded.uses_left,enabled=1").run(code,percent,uses);
 res.json({ok:true});
});
app.get("/api/admin/withdrawals",auth,admin,(req,res)=>{
 res.json(db.prepare("SELECT w.*,u.username,i.item_name FROM withdrawals w JOIN users u ON u.id=w.user_id JOIN inventory i ON i.id=w.inventory_id WHERE w.status='pending' ORDER BY w.id DESC").all());
});
app.post("/api/admin/withdrawals/:id",auth,admin,(req,res)=>{
 const status=req.body.status==="done"?"done":"rejected";
 const w=db.prepare("SELECT * FROM withdrawals WHERE id=? AND status='pending'").get(Number(req.params.id));
 if(!w) return res.status(404).json({error:"Заявка не найдена."});
 const tx=db.transaction(()=>{
   db.prepare("UPDATE withdrawals SET status=? WHERE id=?").run(status,w.id);
   if(status==="done") db.prepare("UPDATE users SET withdrawals=withdrawals+1 WHERE id=?").run(w.user_id);
   else db.prepare("UPDATE inventory SET status='available' WHERE id=?").run(w.inventory_id);
 }); tx(); res.json({ok:true});
});

if(bot){
 bot.start(async(ctx)=>{
   const start=String(ctx.startPayload||"");
   const ref=start.startsWith("ref_")?start.slice(4):null;
   const id=String(ctx.from.id);
   const exists=q.user.get(id);
   q.createUser.run(id,ctx.from.username||"",ctx.from.first_name||"Игрок",crypto.randomBytes(5).toString("hex"),ref&&ref!==id?ref:null);
   if(!exists && ref && ref!==id && q.user.get(ref)){
     const already=db.prepare("SELECT 1 FROM referral_claims WHERE referred_id=?").get(id);
     if(!already){
       db.prepare("INSERT INTO referral_claims(referrer_id,referred_id) VALUES(?,?)").run(ref,id);
       // one referral-case reward per genuinely new referred account
       const prize=weightedGift(); addGift(ref,prize);
       await ctx.telegram.sendMessage(ref,`🎁 Друг перешёл по вашей ссылке! Реферальный кейс начислен: ${prize.emoji} ${prize.name}`);
     }
   }
   const webUrl=process.env.WEBAPP_URL;
   await ctx.reply("Добро пожаловать в GIFT FARM ✦\nОткрывайте кейсы, собирайте подарки и пробуйте апгрейд.",webUrl?{reply_markup:{inline_keyboard:[[{text:"Открыть приложение",web_app:{url:webUrl}}]]}}:{});
 });
 bot.on("pre_checkout_query",ctx=>ctx.answerPreCheckoutQuery(true));
 bot.on("successful_payment",ctx=>{
   const p=ctx.message.successful_payment;
   const payment=db.prepare("SELECT * FROM payments WHERE payload=? AND status='pending'").get(p.invoice_payload);
   if(!payment) return;
   const user=q.user.get(payment.user_id);
   let bonus=0;
   // Bonus is locked to the promo code that was validated when the invoice was created.
   const used=db.prepare("SELECT pu.code,pc.bonus_percent FROM promo_uses pu JOIN promo_codes pc ON pc.code=pu.code WHERE pu.user_id=? ORDER BY rowid DESC LIMIT 1").get(payment.user_id);
   if(used) bonus=used.bonus_percent;
   const coins=Math.floor(payment.stars*(1+bonus/100));
   const tx=db.transaction(()=>{
     db.prepare("UPDATE payments SET status='paid' WHERE id=?").run(payment.id);
     q.balance.run(coins,payment.user_id);
     if(used) db.prepare("UPDATE promo_codes SET uses_left=MAX(0,uses_left-1) WHERE code=?").run(used.code);
   }); tx();
   ctx.reply(`Оплата получена! На баланс начислено ${coins} коинов.`);
 });
 bot.launch().catch(e=>console.error("Bot launch failed:",e.message));
 process.once("SIGINT",()=>bot.stop("SIGINT")); process.once("SIGTERM",()=>bot.stop("SIGTERM"));
}
app.listen(PORT,()=>console.log(`GIFT FARM server listening on ${PORT}`));
