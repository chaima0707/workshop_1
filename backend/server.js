const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const dotenv = require("dotenv");
const bcrypt = require("bcrypt");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const { spawn } = require("child_process");
const jwt = require("jsonwebtoken");
const SECRET = process.env.JWT_SECRET;
const axios = require("axios");
const FormData = require("form-data");


dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
// ============ شغّل Flask ============
const flaskProcess = spawn("python", [path.join(__dirname, "python", "app.py")], {
  stdio: "inherit",
  cwd: path.join(__dirname, "python"), // ← هذا المهم: يشغّل من فولدر python
});

flaskProcess.on("error", (err) => {
  console.error("❌ فشل تشغيل Flask:", err.message);
});

flaskProcess.on("close", (code) => {
  console.log(`Flask توقف برمز: ${code}`);
});



// ================= DB =================
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB Connected"))
  .catch((err) => console.log(err));

// ================= MODELS =================
const User = require("./models/User");
const Blog = require("./models/Blog");
const Story = require("./models/Story");
const Booking = require("./models/Booking");


const Plan = require("./models/Plan");
const NotificationSchema = new mongoose.Schema({
  userId:  { type: String, required: true },
  message: { type: String, required: true },
  type:    { type: String, default: "info" },
  read:    { type: Boolean, default: false }
}, { timestamps: true });

const Notification = mongoose.model("Notification", NotificationSchema);


// ══════════════════════════════════════════════════════
//  البيانات الحقيقية لكل الـ 9 plans
// ══════════════════════════════════════════════════════

function calcTotals(meals) {
  return meals.reduce(
    (a, m) => ({
      kcal:    a.kcal    + m.kcal,
      protein: a.protein + m.protein,
      carbs:   a.carbs   + m.carbs,
      fat:     a.fat     + m.fat,
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  );
}

// ══════════════════════════════════════════════════════
//  RAMADAN
// ══════════════════════════════════════════════════════

// ── 1. Suhoor Starter (7 days) ────────────────────────
const suhoorStarterDays = [
  { suhoor: { name: "Oat porridge + dates + almonds",        details: "1 cup rolled oats cooked in low-fat milk · 3 Medjool dates · 10 almonds · 2 glasses water",                                         kcal:420, protein:15, carbs:68, fat:10, tip:"Oats digest slowly — keeps you full until Iftar. Drink at least 2 glasses of water at Suhoor." }, hydration:"Drink 500 ml at Suhoor · avoid coffee" },
  { suhoor: { name: "Whole wheat toast + boiled eggs + labneh", details:"2 slices whole wheat bread · 2 boiled eggs · 2 tbsp labneh · cucumber slices · 2 glasses water",                                  kcal:390, protein:22, carbs:42, fat:13, tip:"Avoid salty foods at Suhoor — they increase thirst during the day." }, hydration:"500 ml water before sleep + 500 ml at Suhoor" },
  { suhoor: { name: "Banana & peanut butter smoothie + toast", details:"1 banana + 200 ml low-fat milk + 1 tbsp peanut butter blended · 1 slice whole grain toast",                                         kcal:410, protein:14, carbs:65, fat:11, tip:"Potassium in banana prevents muscle cramps during long fasting hours." }, hydration:"600 ml water spread between Iftar and Suhoor" },
  { suhoor: { name: "Semolina porridge + raisins + honey",    details:"¾ cup semolina cooked in low-fat milk · 2 tbsp raisins · 1 tsp honey · 2 glasses water",                                            kcal:380, protein:11, carbs:72, fat: 5, tip:"Semolina is a slow-releasing carb — ideal for sustained energy during fasting." }, hydration:"Avoid tea and coffee — both are diuretics" },
  { suhoor: { name: "Cheese omelette + spinach + toast",      details:"3-egg omelette with low-fat cheese + spinach + tomato · 1 slice whole wheat toast · 2 glasses water",                                kcal:430, protein:28, carbs:30, fat:20, tip:"High protein at Suhoor reduces hunger hormones. Spinach provides iron and magnesium." }, hydration:"500 ml water + 1 glass coconut water for electrolytes" },
  { suhoor: { name: "Chia pudding + berries + almonds",       details:"3 tbsp chia seeds soaked overnight in 250 ml almond milk · handful of berries · 10 almonds",                                         kcal:360, protein:12, carbs:38, fat:18, tip:"Chia seeds absorb 10× their weight in water — excellent for hydration during the fast." }, hydration:"2 full glasses of water at Suhoor" },
  { suhoor: { name: "Algerian matlou3 + olive oil + labneh",  details:"2 slices matlou3 · 2 tbsp olive oil · labneh · olives · 1 boiled egg · unsweetened mint tea · 2 glasses water",                     kcal:450, protein:18, carbs:52, fat:20, tip:"Traditional Suhoor balanced in all macros. Olive oil is anti-inflammatory." }, hydration:"500 ml water · unsweetened tea only" },
];

const SUHOOR_STARTER = suhoorStarterDays.map((d, i) => {
  const meals = [{ type:"suhoor", ...d.suhoor }];
  return { day: i+1, meals, hydration: d.hydration, totals: calcTotals(meals) };
});

// ── 2. Full Ramadan Plan (30 days) ───────────────────
const ramadanBase = [
  { meals:[
    { type:"suhoor", name:"Oat porridge + dates + almonds",          details:"1 cup oats · 3 dates · 10 almonds · 2 glasses water",                                                                      kcal:420, protein:15, carbs:68, fat:10, tip:"Start the month strong — slow carbs for all-day energy." },
    { type:"iftar",  name:"Harira soup + grilled chicken + salad",    details:"1 bowl Harira · 150 g grilled chicken · mixed salad with olive oil · 3 dates to break fast",                               kcal:580, protein:45, carbs:52, fat:14, tip:"Always break fast with 3 dates + water first. Wait 10 min before the main meal." },
    { type:"snack",  name:"Greek yogurt + honey + walnuts",           details:"200 g low-fat Greek yogurt · 1 tsp honey · 5 walnut halves",                                                              kcal:220, protein:18, carbs:18, fat: 9, tip:"Consume 1–2 hours after Iftar for overnight muscle repair." },
  ]},
  { meals:[
    { type:"suhoor", name:"Whole wheat toast + eggs + labneh",        details:"2 slices whole wheat bread · 2 boiled eggs · 2 tbsp labneh · cucumber · 2 glasses water",                                 kcal:390, protein:22, carbs:42, fat:13, tip:"Avoid salty foods — they increase thirst." },
    { type:"iftar",  name:"Lentil soup + couscous + steamed vegetables", details:"1 bowl lentil soup · 1 cup whole wheat couscous · 200 g steamed zucchini & carrots · 3 dates",                         kcal:540, protein:28, carbs:85, fat: 8, tip:"Lentils are rich in iron — excellent against Ramadan fatigue." },
    { type:"snack",  name:"Mixed nuts + mint tea",                    details:"30 g mixed nuts (almonds, cashews, pistachios) · 1 cup unsweetened mint tea",                                             kcal:180, protein: 6, carbs: 9, fat:15, tip:"Nuts provide healthy fats that keep you satiated overnight." },
  ]},
  { meals:[
    { type:"suhoor", name:"Banana smoothie + whole grain toast",      details:"1 banana + 200 ml milk + 1 tbsp peanut butter blended · 1 slice whole grain toast",                                       kcal:410, protein:14, carbs:65, fat:11, tip:"Potassium prevents muscle cramps during fasting." },
    { type:"iftar",  name:"Vegetable tagine + brown rice + orange",   details:"1 bowl vegetable tagine (potato, carrot, peas, tomato) · ¾ cup brown rice · 1 orange · 3 dates",                          kcal:520, protein:14, carbs:92, fat: 9, tip:"Vitamin C from orange boosts iron absorption from vegetables." },
    { type:"snack",  name:"Fruit salad + cottage cheese",             details:"1 cup mixed fruit (watermelon, apple, banana) · 100 g low-fat cottage cheese",                                            kcal:200, protein:14, carbs:30, fat: 3, tip:"Watermelon rehydrates after the long fast." },
  ]},
  { meals:[
    { type:"suhoor", name:"Semolina porridge + raisins + milk",       details:"¾ cup semolina cooked in milk · 2 tbsp raisins · 1 tsp honey · 2 glasses water",                                          kcal:380, protein:11, carbs:72, fat: 5, tip:"Semolina = slow-releasing energy. Avoid coffee." },
    { type:"iftar",  name:"Chicken shorba + grilled fish + salad",    details:"1 bowl chicken shorba · 180 g grilled sea bass · green salad · 3 dates · water",                                          kcal:560, protein:52, carbs:38, fat:16, tip:"Fish provides omega-3 that reduces fasting inflammation." },
    { type:"snack",  name:"Roasted chickpeas + herbal tea",           details:"50 g roasted spiced chickpeas · 1 cup chamomile or anise tea",                                                            kcal:170, protein: 9, carbs:28, fat: 3, tip:"Herbal tea aids digestion and promotes better sleep." },
  ]},
  { meals:[
    { type:"suhoor", name:"Cheese omelette + vegetables + toast",     details:"3-egg omelette with cheese + spinach + tomato · 1 slice whole wheat toast · 2 glasses water",                             kcal:430, protein:28, carbs:30, fat:20, tip:"High protein reduces hunger hormones significantly." },
    { type:"iftar",  name:"Tomato soup + stuffed peppers + yogurt",   details:"1 bowl fresh tomato soup · 2 stuffed bell peppers (rice, meat, herbs) · 150 g plain yogurt · 3 dates",                   kcal:590, protein:32, carbs:72, fat:16, tip:"Yogurt probiotics support gut health stressed by fasting." },
    { type:"snack",  name:"Avocado on whole grain crackers",          details:"½ avocado mashed · 4 whole grain crackers · salt & lemon",                                                                kcal:250, protein: 4, carbs:22, fat:17, tip:"Healthy fats support hormone balance. Light enough not to disrupt sleep." },
  ]},
  { meals:[
    { type:"suhoor", name:"Chia pudding + berries + almonds",         details:"3 tbsp chia seeds soaked in 250 ml almond milk · handful of berries · 10 almonds",                                        kcal:360, protein:12, carbs:38, fat:18, tip:"Chia absorbs 10× its weight in water." },
    { type:"iftar",  name:"Chickpea stew + quinoa + salad",           details:"1 bowl chickpea & tomato stew · ¾ cup quinoa · large mixed salad · 3 dates",                                              kcal:510, protein:24, carbs:80, fat:10, tip:"Quinoa is a complete protein — all 9 essential amino acids." },
    { type:"snack",  name:"Banana + peanut butter",                   details:"1 medium banana · 1 tbsp natural peanut butter",                                                                          kcal:200, protein: 5, carbs:30, fat: 8, tip:"Quick energy + protein — ideal between Tarawih and sleep." },
  ]},
  { meals:[
    { type:"suhoor", name:"Full Algerian breakfast platter",          details:"2 slices matlou3 · 2 tbsp olive oil · labneh · olives · 1 boiled egg · 2 glasses water",                                  kcal:450, protein:18, carbs:52, fat:20, tip:"End of week — traditional balanced Suhoor as a reward." },
    { type:"iftar",  name:"Tfina + couscous + seasonal fruit",        details:"1 bowl Tfina (chickpea & wheat stew) · 1 cup steamed couscous · 200 g seasonal fruit · 3 dates",                          kcal:620, protein:26, carbs:105,fat:11, tip:"Rich in complex carbs for energy replenishment." },
    { type:"snack",  name:"Rghaif + honey + herbal tea",              details:"1 small rghaif · 1 tsp honey · 1 cup unsweetened herbal tea",                                                             kcal:190, protein: 4, carbs:36, fat: 4, tip:"Light traditional snack. Sleep comfortable, not overfull." },
  ]},
];

const FULL_RAMADAN = Array.from({ length: 30 }, (_, i) => {
  const base = ramadanBase[i % 7];
  return { day: i+1, meals: base.meals, totals: calcTotals(base.meals) };
});

// ── 3. Iftar Detox (30 days) ─────────────────────────
const iftarDetoxBase = [
  { iftar:{ name:"Dates + lentil soup + steamed vegetables",       details:"3 dates · 500 ml water · 1 large bowl lentil soup · 300 g steamed broccoli, zucchini & carrots · herbal tea", kcal:410, protein:22, carbs:68, fat: 5, tip:"Light Iftar = zero bloating. Lentil soup is easy on the digestive system after a long fast." }, bloating:"Low" },
  { iftar:{ name:"Watermelon + cucumber gazpacho + grilled fish",  details:"3 dates · 2 slices watermelon · 1 bowl cold cucumber gazpacho · 150 g grilled white fish · green salad",       kcal:390, protein:28, carbs:45, fat: 8, tip:"Cold soups are easier to digest. Fish is lean and anti-inflammatory." }, bloating:"Very Low" },
  { iftar:{ name:"Vegetable shorba + quinoa + yogurt",             details:"3 dates · 1 bowl vegetable shorba · ¾ cup quinoa · 150 g plain low-fat yogurt · lemon water",                  kcal:430, protein:24, carbs:65, fat: 7, tip:"Yogurt probiotics restore gut flora disrupted by fasting." }, bloating:"Low" },
  { iftar:{ name:"Minted pea soup + stuffed zucchini + apple",     details:"3 dates · 1 bowl minted pea soup · 2 stuffed zucchini (rice & herbs) · 1 apple",                              kcal:380, protein:14, carbs:70, fat: 5, tip:"Mint actively reduces bloating and soothes the digestive tract." }, bloating:"Very Low" },
  { iftar:{ name:"Light Harira + boiled chicken + salad",          details:"3 dates · 1 bowl light Harira (less pasta) · 120 g boiled chicken breast · large green salad with lemon",     kcal:450, protein:38, carbs:48, fat: 9, tip:"Remove excess pasta from Harira to reduce bloating." }, bloating:"Low" },
  { iftar:{ name:"Tomato basil soup + tuna salad + whole grain bread", details:"3 dates · 1 bowl tomato & basil soup · 150 g tuna in water + salad · 1 slice whole grain bread",          kcal:400, protein:34, carbs:42, fat: 7, tip:"Tuna is high in protein and omega-3. Basil has anti-inflammatory properties." }, bloating:"Low" },
  { iftar:{ name:"Algerian cherchem soup + steamed couscous + fruit", details:"3 dates · 1 bowl cherchem (barley & vegetables) · ½ cup steamed couscous · 200 g mixed fruit",            kcal:460, protein:18, carbs:82, fat: 6, tip:"Barley soup is excellent for gut health and bloating prevention." }, bloating:"Low" },
];

const IFTAR_DETOX = Array.from({ length: 30 }, (_, i) => {
  const base = iftarDetoxBase[i % 7];
  const meals = [{ type:"iftar", ...base.iftar }];
  return { day: i+1, meals, bloatingRisk: base.bloating, totals: calcTotals(meals) };
});

// ══════════════════════════════════════════════════════
//  SUMMER
// ══════════════════════════════════════════════════════

// ── 4. Hydration & Detox (14 days) ───────────────────
const hydrationBase = [
  { meals:[
    { type:"breakfast", name:"Green detox smoothie",                  details:"1 cup spinach · 1 banana · ½ cucumber · 1 tbsp lemon juice · 300 ml coconut water blended",                              kcal:210, protein: 5, carbs:42, fat: 2, tip:"Coconut water replaces electrolytes lost in sweat." },
    { type:"lunch",     name:"Chilled watermelon & feta salad",       details:"300 g watermelon · 50 g feta cheese · fresh mint · cucumber · olive oil drizzle",                                        kcal:280, protein: 8, carbs:35, fat:12, tip:"Watermelon is 92% water — best hydrating food for summer." },
    { type:"dinner",    name:"Gazpacho + grilled shrimp + salad",     details:"1 bowl cold gazpacho · 150 g grilled shrimp · mixed greens · lemon dressing",                                           kcal:320, protein:28, carbs:22, fat:10, tip:"Cold soup doesn't heat your body. Shrimp is lean and high in protein." },
  ]},
  { meals:[
    { type:"breakfast", name:"Pineapple & ginger detox juice + boiled eggs", details:"2 cups pineapple + 1 tsp grated ginger + 200 ml water juiced · 2 boiled eggs",                                   kcal:280, protein:14, carbs:38, fat:10, tip:"Bromelain in pineapple reduces inflammation. Ginger boosts digestion." },
    { type:"lunch",     name:"Quinoa tabbouleh + grilled chicken",    details:"1 cup quinoa tabbouleh (parsley, mint, tomato, lemon) · 120 g grilled chicken breast",                                   kcal:380, protein:32, carbs:40, fat: 9, tip:"Quinoa tabbouleh keeps you cool. Eat chicken without skin." },
    { type:"dinner",    name:"Cucumber yogurt soup + tuna salad",     details:"1 bowl cold cucumber & yogurt soup · 150 g tuna in water + mixed salad",                                                 kcal:290, protein:30, carbs:18, fat: 7, tip:"Yogurt-based soup is probiotic and cooling." },
  ]},
  { meals:[
    { type:"breakfast", name:"Tropical smoothie bowl",                details:"1 cup frozen mango + ½ banana blended · topped with kiwi, chia seeds & coconut flakes",                                  kcal:310, protein: 6, carbs:58, fat: 7, tip:"Mango is rich in vitamin C — boosts immunity weakened by heat stress." },
    { type:"lunch",     name:"Cold lentil salad + whole grain bread", details:"200 g cooked green lentils · tomato · red onion · parsley · lemon dressing · 1 slice whole grain bread",                 kcal:360, protein:20, carbs:55, fat: 7, tip:"Cold lentils are easier to digest in summer." },
    { type:"dinner",    name:"Mint lemonade + grilled sea bass + salad", details:"1 glass mint lemonade (no sugar) · 180 g grilled sea bass · large green salad with citrus dressing",                  kcal:340, protein:36, carbs:20, fat:10, tip:"Sea bass is light and rich in omega-3." },
  ]},
  { meals:[
    { type:"breakfast", name:"Watermelon mint water + avocado toast", details:"500 ml watermelon & mint infused water · 1 slice whole grain toast + ½ mashed avocado + lemon",                          kcal:290, protein: 5, carbs:36, fat:16, tip:"Infused water makes hydration enjoyable. Avocado provides healthy fats." },
    { type:"lunch",     name:"Chickpea salad + yogurt dip",           details:"200 g chickpeas · cucumber · tomato · parsley · olive oil & lemon · 150 g low-fat yogurt dip",                           kcal:400, protein:22, carbs:52, fat:10, tip:"Chickpeas are high in potassium — crucial electrolyte lost through sweat." },
    { type:"dinner",    name:"Chilled tomato soup + stuffed mushrooms", details:"1 bowl chilled tomato & basil soup · 4 stuffed mushrooms (quinoa & herbs)",                                            kcal:300, protein:14, carbs:42, fat: 8, tip:"Tomatoes are rich in lycopene — a powerful antioxidant." },
  ]},
  { meals:[
    { type:"breakfast", name:"Aloe vera detox drink + fruit bowl",    details:"200 ml aloe vera juice · 1 tsp lemon · mint · ice · 1 bowl mixed fruit (papaya, kiwi, strawberry)",                      kcal:240, protein: 4, carbs:50, fat: 1, tip:"Aloe vera soothes the digestive tract and hydrates at a cellular level." },
    { type:"lunch",     name:"Cold pasta salad + tuna + vegetables",  details:"1 cup whole grain pasta (cold) · 120 g tuna · cherry tomatoes · cucumber · olive oil & vinegar",                          kcal:420, protein:28, carbs:52, fat:11, tip:"Cold pasta has lower glycemic index than hot." },
    { type:"dinner",    name:"Zucchini soup + grilled chicken skewers", details:"1 bowl cold zucchini & mint soup · 150 g chicken skewers with lemon & herbs",                                          kcal:330, protein:32, carbs:20, fat:10, tip:"Zucchini is 95% water — ideal summer vegetable." },
  ]},
  { meals:[
    { type:"breakfast", name:"Berry kefir smoothie + whole grain toast", details:"200 ml kefir · 1 cup mixed berries blended · 1 slice whole grain toast",                                              kcal:300, protein:12, carbs:46, fat: 6, tip:"Kefir is rich in probiotics — essential for gut health in heat." },
    { type:"lunch",     name:"Fattoush salad + grilled halloumi",     details:"Large fattoush (romaine, tomato, cucumber, radish, crispy bread) · 80 g grilled halloumi · lemon dressing",              kcal:390, protein:18, carbs:40, fat:18, tip:"Fattoush hydrates and satisfies. Halloumi adds protein." },
    { type:"dinner",    name:"Chilled beet soup + baked salmon",      details:"1 bowl cold beet & yogurt soup · 160 g baked salmon fillet · steamed asparagus",                                         kcal:380, protein:36, carbs:28, fat:14, tip:"Beets improve blood flow and oxygen delivery." },
  ]},
  { meals:[
    { type:"breakfast", name:"Full detox breakfast platter",          details:"1 cup mixed fruit · 1 boiled egg · 1 tbsp hummus · 1 slice rye bread · 500 ml cucumber infused water",                   kcal:310, protein:14, carbs:44, fat:10, tip:"End of week 1 detox. Your body should feel lighter today." },
    { type:"lunch",     name:"Mediterranean grain bowl",              details:"½ cup farro · chickpeas · roasted peppers · olives · feta · herb dressing",                                               kcal:440, protein:18, carbs:60, fat:14, tip:"Farro is an ancient grain rich in fiber, protein and B vitamins." },
    { type:"dinner",    name:"Gazpacho + grilled prawns + salad",     details:"1 bowl gazpacho · 150 g grilled prawns · green salad · lemon water",                                                     kcal:320, protein:28, carbs:22, fat: 8, tip:"Prawns are very low in calories and high in protein." },
  ]},
];

const HYDRATION_DETOX = Array.from({ length: 14 }, (_, i) => {
  const base = hydrationBase[i % 7];
  return { day: i+1, meals: base.meals, totals: calcTotals(base.meals) };
});

// ── 5. Summer Body Plan (30 days) ────────────────────
const summerBase = [
  { meals:[
    { type:"breakfast", name:"Protein oats + berries + nut butter",       details:"1 cup oats · 1 scoop protein powder · ½ cup berries · 1 tbsp almond butter · 300 ml water",                         kcal:440, protein:28, carbs:52, fat:12, tip:"Eat 1–2 hours before morning training." },
    { type:"lunch",     name:"Grilled chicken Caesar salad (light)",       details:"150 g grilled chicken breast · romaine lettuce · cherry tomatoes · parmesan · light Caesar dressing",               kcal:380, protein:42, carbs:18, fat:14, tip:"High on protein, light on carbs — perfect for hot midday." },
    { type:"dinner",    name:"Baked salmon + sweet potato + broccoli",     details:"180 g baked salmon · 1 medium sweet potato · 200 g steamed broccoli · lemon & herbs",                               kcal:520, protein:44, carbs:42, fat:16, tip:"Salmon provides omega-3 for muscle recovery." },
    { type:"snack",     name:"Greek yogurt + honey + granola",             details:"200 g Greek yogurt · 1 tsp honey · 2 tbsp low-sugar granola",                                                       kcal:240, protein:18, carbs:28, fat: 6, tip:"Post-workout snack. Protein within 30 min maximizes muscle synthesis." },
  ]},
  { meals:[
    { type:"breakfast", name:"Egg white omelette + toast + avocado",       details:"4 egg whites + 1 whole egg omelette · 1 slice whole grain toast · ¼ avocado",                                       kcal:360, protein:30, carbs:28, fat:13, tip:"Egg whites are almost pure protein. Low fat keeps you lean." },
    { type:"lunch",     name:"Tuna & bean salad + rye bread",              details:"160 g tuna in water · 100 g white beans · mixed greens · tomato · lemon olive oil · 1 slice rye bread",             kcal:420, protein:40, carbs:38, fat: 8, tip:"Beans extend the satiety of tuna without adding excessive calories." },
    { type:"dinner",    name:"Turkey meatballs + zucchini noodles",        details:"4 turkey meatballs · large portion zucchini noodles · homemade tomato sauce · parmesan",                             kcal:480, protein:42, carbs:28, fat:16, tip:"Zucchini noodles cut carbs by 70% vs. regular pasta." },
    { type:"snack",     name:"Protein shake + banana",                     details:"1 scoop whey protein in 300 ml water · 1 medium banana",                                                            kcal:260, protein:25, carbs:32, fat: 3, tip:"Quick post-workout recovery. Consume within 30 minutes of training." },
  ]},
  { meals:[
    { type:"breakfast", name:"Overnight oats + chia + mango",              details:"¾ cup oats soaked in 200 ml almond milk overnight · 1 tbsp chia · diced mango · cinnamon",                          kcal:380, protein:14, carbs:60, fat: 8, tip:"Overnight oats are cooler and easier to eat in summer heat." },
    { type:"lunch",     name:"Quinoa power bowl + grilled chicken",        details:"¾ cup quinoa · 130 g grilled chicken · roasted peppers · cucumber · tahini dressing",                               kcal:460, protein:40, carbs:42, fat:12, tip:"Quinoa + chicken = complete amino acid profile." },
    { type:"dinner",    name:"Stir-fried shrimp + brown rice + edamame",   details:"200 g shrimp · ¾ cup brown rice · 100 g edamame · bok choy · soy sauce & ginger",                                   kcal:490, protein:40, carbs:48, fat:10, tip:"Edamame adds plant protein and fiber." },
    { type:"snack",     name:"Cottage cheese + pineapple",                 details:"200 g low-fat cottage cheese · 100 g fresh pineapple chunks",                                                       kcal:220, protein:24, carbs:22, fat: 4, tip:"Casein protein in cottage cheese digests slowly — ideal before bed." },
  ]},
];

const SUMMER_BODY = Array.from({ length: 30 }, (_, i) => {
  const base = summerBase[i % 3];
  const note = i < 10 ? "Week 1: Foundation phase — focus on form and consistency."
             : i < 20 ? "Week 2–3: Intensity phase — push harder, track every meal."
             :           "Week 4: Peak phase — you should see visible results now!";
  return { day: i+1, meals: base.meals, weekNote: note, totals: calcTotals(base.meals) };
});

// ── 6. Light & Fresh (7 days) ─────────────────────────
const lightFreshBase = [
  { meals:[
    { type:"breakfast", name:"Açaí smoothie bowl",                    details:"100 g frozen açaí · 1 banana · 150 ml almond milk blended · topped with granola, kiwi, coconut flakes",                 kcal:320, protein: 8, carbs:52, fat:10, tip:"Açaí is packed with antioxidants. Prep toppings the night before." },
    { type:"lunch",     name:"Mango avocado sushi rolls (no-cook)",   details:"4 nori sheets · sushi rice · mango strips · avocado · cucumber · sesame seeds",                                         kcal:380, protein: 8, carbs:68, fat:10, tip:"No-cook lunch — zero heat in the kitchen." },
    { type:"dinner",    name:"Chilled pasta primavera",               details:"1 cup whole grain pasta (cold) · cherry tomatoes · fresh basil · zucchini ribbons · olive oil & lemon",                 kcal:390, protein:12, carbs:62, fat:10, tip:"Cold pasta has a lower glycemic index." },
  ]},
  { meals:[
    { type:"breakfast", name:"Melon & prosciutto platter + boiled eggs", details:"½ cantaloupe sliced · 40 g prosciutto · 2 boiled eggs · fresh mint",                                                  kcal:290, protein:20, carbs:28, fat:10, tip:"Zero cooking required. Melon is 90% water." },
    { type:"lunch",     name:"Greek salad + hummus wrap",             details:"Large Greek salad (tomato, cucumber, olive, feta) · 1 whole wheat wrap + 3 tbsp hummus",                                 kcal:420, protein:14, carbs:50, fat:18, tip:"Assembly only — no cooking needed." },
    { type:"dinner",    name:"Nicoise salad",                         details:"150 g canned tuna · 2 boiled eggs · green beans · olives · cherry tomatoes · Dijon dressing",                           kcal:400, protein:38, carbs:22, fat:16, tip:"A complete meal in one bowl." },
  ]},
  { meals:[
    { type:"breakfast", name:"Ricotta toast + strawberries + honey",  details:"2 slices whole grain bread · 4 tbsp ricotta · sliced strawberries · 1 tsp honey · lemon zest",                          kcal:340, protein:16, carbs:46, fat:10, tip:"Ricotta is lower in fat than cream cheese." },
    { type:"lunch",     name:"Gazpacho + sardine toast",              details:"1 bowl cold gazpacho · 2 slices whole grain bread + canned sardines + tomato + parsley",                                 kcal:370, protein:26, carbs:38, fat:12, tip:"Sardines are among the richest sources of omega-3 and calcium." },
    { type:"dinner",    name:"Caprese with burrata + whole grain bread", details:"3 tomatoes · 150 g burrata · fresh basil · olive oil · balsamic glaze · 1 slice bread",                              kcal:420, protein:18, carbs:32, fat:24, tip:"No cooking needed. Burrata is rich in calcium and protein." },
  ]},
];

const LIGHT_FRESH = Array.from({ length: 7 }, (_, i) => {
  const base = lightFreshBase[i % 3];
  return { day: i+1, meals: base.meals, totals: calcTotals(base.meals) };
});

// ══════════════════════════════════════════════════════
//  WINTER
// ══════════════════════════════════════════════════════

// ── 7. Immunity Boost (14 days) ──────────────────────
const immunityBase = [
  { meals:[
    { type:"breakfast", name:"Turmeric golden milk oats",             details:"1 cup oats cooked in 250 ml milk · 1 tsp turmeric · ½ tsp cinnamon · 1 tsp honey · 10 almonds",                         kcal:420, protein:15, carbs:65, fat:12, tip:"Turmeric + black pepper = 20× absorption boost. Add a pinch of black pepper." },
    { type:"lunch",     name:"Lentil & spinach soup + bread",         details:"1 large bowl lentil & spinach soup with garlic, cumin, lemon · 1 slice whole grain bread",                               kcal:420, protein:24, carbs:62, fat: 7, tip:"Garlic has powerful antimicrobial properties." },
    { type:"dinner",    name:"Chicken & ginger broth + sweet potato", details:"1 bowl rich chicken & ginger broth · 1 large sweet potato mashed with olive oil",                                        kcal:480, protein:32, carbs:52, fat:12, tip:"Ginger actively reduces cold symptoms. Chicken broth boosts white blood cell production." },
  ]},
  { meals:[
    { type:"breakfast", name:"Vitamin C citrus bowl + toast",         details:"1 orange + 1 grapefruit + kiwi sliced · 1 slice whole grain toast + 1 tbsp almond butter",                              kcal:350, protein: 9, carbs:58, fat:10, tip:"Start the day with vitamin C — your immune system's most important nutrient." },
    { type:"lunch",     name:"Moroccan carrot & cumin soup + eggs",   details:"1 bowl Moroccan spiced carrot soup · 2 boiled eggs on the side",                                                        kcal:380, protein:18, carbs:48, fat:12, tip:"Beta-carotene in carrots converts to vitamin A — critical for immunity." },
    { type:"dinner",    name:"Baked salmon + roasted garlic broccoli", details:"180 g baked salmon · 250 g broccoli roasted with 4 garlic cloves & olive oil · brown rice",                            kcal:520, protein:42, carbs:38, fat:18, tip:"Salmon + broccoli = vitamin D + C + omega-3. The ultimate immune combo." },
  ]},
  { meals:[
    { type:"breakfast", name:"Zinc-rich pumpkin seed granola + yogurt", details:"200 g Greek yogurt · 3 tbsp pumpkin seed granola · 1 tsp honey · berries",                                            kcal:380, protein:22, carbs:42, fat:12, tip:"Pumpkin seeds are the richest plant source of zinc — critical for immune function." },
    { type:"lunch",     name:"White bean & rosemary soup + bread",    details:"1 large bowl white bean, tomato & rosemary soup · 2 slices whole grain bread",                                           kcal:440, protein:22, carbs:68, fat: 8, tip:"White beans are rich in zinc and iron. Rosemary has antimicrobial properties." },
    { type:"dinner",    name:"Turkey breast + roasted root vegetables", details:"160 g baked turkey breast · roasted parsnip, carrot & sweet potato · thyme & sage",                                    kcal:480, protein:40, carbs:45, fat:12, tip:"Turkey is rich in zinc and selenium — both critical for immune defense." },
  ]},
];

const IMMUNITY_BOOST = Array.from({ length: 14 }, (_, i) => {
  const base = immunityBase[i % 3];
  return { day: i+1, meals: base.meals, totals: calcTotals(base.meals) };
});

// ── 8. Winter Wellness Plan (30 days) ────────────────
const winterBase = [
  { meals:[
    { type:"breakfast", name:"Spiced porridge + poached pear + walnuts", details:"1 cup oats with cinnamon, nutmeg & cardamom · 1 poached pear · 8 walnut halves · honey",                             kcal:450, protein:12, carbs:68, fat:16, tip:"Warming spices boost circulation. Walnuts provide omega-3 for brain health." },
    { type:"lunch",     name:"Harira with extra vegetables + bread",     details:"1 large bowl Harira (tomato, lentil, chickpea, celery, cilantro) · 1 slice matlou3 bread",                            kcal:480, protein:26, carbs:70, fat:10, tip:"Classic winter warmer. Celery adds vitamin K." },
    { type:"dinner",    name:"Slow-cooked beef stew + potato mash",      details:"200 g lean beef stew with carrots, peas & onions · creamy potato mash with olive oil",                                kcal:580, protein:38, carbs:52, fat:18, tip:"Slow-cooked meat is easier to digest and retains more nutrients." },
    { type:"snack",     name:"Dark chocolate + herbal tea",              details:"2 squares 70% dark chocolate · 1 cup chamomile tea",                                                                  kcal:160, protein: 2, carbs:14, fat:10, tip:"Dark chocolate boosts serotonin in winter. Chamomile reduces cortisol." },
  ]},
  { meals:[
    { type:"breakfast", name:"Shakshuka (2 eggs) + whole grain bread",   details:"2 eggs poached in spiced tomato sauce (cumin, paprika, garlic) · 1 slice whole grain bread",                         kcal:380, protein:22, carbs:32, fat:16, tip:"Shakshuka is high in lycopene and protein. Spices warm the body from inside." },
    { type:"lunch",     name:"Split pea & ham soup + rye bread",         details:"1 large bowl split pea & smoked ham soup · 1 slice rye bread",                                                       kcal:420, protein:28, carbs:52, fat: 8, tip:"Split peas are high in B vitamins — essential for winter energy and mood." },
    { type:"dinner",    name:"Roast chicken + roasted root vegetables",  details:"200 g roast chicken · roasted carrots, turnip & sweet potato · light gravy · fresh herbs",                           kcal:550, protein:44, carbs:40, fat:18, tip:"Roasting concentrates nutrients. Chicken provides tryptophan for serotonin." },
    { type:"snack",     name:"Baked apple + cinnamon + yogurt",          details:"1 baked apple sprinkled with cinnamon · 150 g Greek yogurt",                                                         kcal:200, protein: 8, carbs:32, fat: 3, tip:"Baked apple satisfies sweet cravings healthily. Cinnamon regulates blood sugar." },
  ]},
  { meals:[
    { type:"breakfast", name:"French toast + banana + maple syrup",      details:"2 slices whole grain French toast · 1 banana · 1 tsp maple syrup · cinnamon",                                        kcal:410, protein:16, carbs:62, fat:10, tip:"Comfort breakfast that actually nourishes." },
    { type:"lunch",     name:"Minestrone soup + parmesan + bread",       details:"1 large bowl minestrone (vegetables, beans, pasta) · 1 tbsp parmesan · 1 slice bread",                               kcal:450, protein:20, carbs:68, fat:10, tip:"Minestrone is a nutritional powerhouse — 8+ vegetables in one bowl." },
    { type:"dinner",    name:"Lamb tagine + couscous + harissa",         details:"180 g lamb tagine with preserved lemon & olives · 1 cup couscous · 1 tsp harissa",                                   kcal:580, protein:36, carbs:56, fat:20, tip:"Algerian comfort food at its best. Preserved lemon provides vitamin C." },
    { type:"snack",     name:"Warm almond milk + dates",                 details:"300 ml warm almond milk with cardamom · 3 Medjool dates",                                                            kcal:220, protein: 4, carbs:40, fat: 6, tip:"Warm milk promotes sleep. Dates provide natural sugars for overnight energy." },
  ]},
];

const WINTER_WELLNESS = Array.from({ length: 30 }, (_, i) => {
  const base = winterBase[i % 3];
  return { day: i+1, meals: base.meals, totals: calcTotals(base.meals) };
});

// ── 9. Cozy & Balanced (7 days) ──────────────────────
const cozyBase = [
  { meals:[
    { type:"breakfast", name:"Slow cooker cinnamon apple oatmeal",    details:"SET OVERNIGHT: 1 cup oats · 1 diced apple · 1 tsp cinnamon · 300 ml milk · 1 tbsp maple syrup. Slow cook 8h on low.",   kcal:380, protein:12, carbs:68, fat: 6, tip:"Prep before sleep — wake up to a hot breakfast in winter!" },
    { type:"lunch",     name:"Slow cooker lentil & vegetable soup",   details:"SET MORNING: 1 cup lentils · diced carrot, celery, onion, tomato · cumin, coriander · 1 L broth. Cook 6–8h low.",        kcal:360, protein:22, carbs:55, fat: 5, tip:"Zero effort lunch. Lentils provide plant protein and iron." },
    { type:"dinner",    name:"Calorie-smart beef bourguignon",        details:"150 g lean beef · mushrooms · carrots · red wine splash · herbs · ½ cup brown rice. Only 480 kcal total.",               kcal:480, protein:36, carbs:42, fat:14, tip:"Classic comfort made lighter — lean beef cuts 200 kcal." },
    { type:"snack",     name:"Baked pear + ricotta + honey",          details:"1 pear halved & baked · 3 tbsp ricotta · 1 tsp honey · cinnamon",                                                       kcal:200, protein: 6, carbs:34, fat: 5, tip:"Hot, sweet, satisfying — and only 200 kcal." },
  ]},
  { meals:[
    { type:"breakfast", name:"Winter spiced pancakes (whole wheat)",  details:"3 small whole wheat pancakes with cinnamon, nutmeg · 1 tbsp almond butter · sliced banana",                             kcal:400, protein:14, carbs:58, fat:14, tip:"Whole wheat pancakes have double the fiber of regular." },
    { type:"lunch",     name:"Slow cooker potato & leek soup + rye",  details:"SET MORNING: 3 potatoes · 2 leeks · garlic · broth · thyme. Cook 6h. Blend smooth. Top with chives.",                    kcal:340, protein:10, carbs:60, fat: 5, tip:"Leeks are prebiotic — they feed good gut bacteria." },
    { type:"dinner",    name:"Healthy shepherd's pie",                details:"150 g lean lamb mince · peas, carrots, onion in tomato sauce · sweet potato mash topping. Baked.",                      kcal:520, protein:34, carbs:52, fat:14, tip:"Sweet potato topping adds vitamin A vs. regular potato." },
    { type:"snack",     name:"Warm oat & raisin cookies (2)",         details:"Homemade: oats + banana + raisins + cinnamon. Bake 12 min at 180°C. 2 cookies.",                                        kcal:180, protein: 4, carbs:34, fat: 4, tip:"Banana acts as a natural sweetener — no added sugar needed." },
  ]},
  { meals:[
    { type:"breakfast", name:"Eggs en cocotte (baked eggs)",          details:"2 eggs baked in ramekins with tomato sauce, herbs & 1 tbsp cream. Oven 180°C, 12 min.",                                  kcal:280, protein:16, carbs: 8, fat:18, tip:"Elegant warming breakfast. Rich in protein to start a cold day." },
    { type:"lunch",     name:"Light Harira (calorie-smart)",          details:"1 bowl Harira made with less olive oil · ½ slice matlou3 · squeeze of lemon",                                           kcal:360, protein:20, carbs:52, fat: 8, tip:"Reducing olive oil cuts 200 kcal from classic Harira." },
    { type:"dinner",    name:"Chicken & white bean casserole",        details:"SET MORNING: 2 chicken thighs (skinless) · white beans · tomato · rosemary · garlic. Cook 7h low.",                     kcal:480, protein:42, carbs:36, fat:12, tip:"Skinless chicken saves 120 kcal vs. skin-on." },
    { type:"snack",     name:"Hot chocolate (lightened) + hazelnut",  details:"1 tsp cocoa in 300 ml warm skimmed milk · 1 tsp honey · 5 hazelnuts",                                                   kcal:170, protein:10, carbs:20, fat: 6, tip:"Satisfies chocolate cravings for only 170 kcal." },
  ]},
];

const COZY_BALANCED = Array.from({ length: 7 }, (_, i) => {
  const base = cozyBase[i % 3];
  return { day: i+1, meals: base.meals, totals: calcTotals(base.meals) };
});

// ══════════════════════════════════════════════════════
//  MASTER MAP
// ══════════════════════════════════════════════════════
const ALL_PLANS = {
  "Suhoor Starter":       { season: "ramadan", duration: 7,  daysData: SUHOOR_STARTER  },
  "Full Ramadan Plan":    { season: "ramadan", duration: 30, daysData: FULL_RAMADAN    },
  "Iftar Detox":          { season: "ramadan", duration: 30, daysData: IFTAR_DETOX     },
  "Hydration & Detox":    { season: "summer",  duration: 14, daysData: HYDRATION_DETOX },
  "Summer Body Plan":     { season: "summer",  duration: 30, daysData: SUMMER_BODY     },
  "Light & Fresh":        { season: "summer",  duration: 7,  daysData: LIGHT_FRESH     },
  "Immunity Boost":       { season: "winter",  duration: 14, daysData: IMMUNITY_BOOST  },
  "Winter Wellness Plan": { season: "winter",  duration: 30, daysData: WINTER_WELLNESS },
  "Cozy & Balanced":      { season: "winter",  duration: 7,  daysData: COZY_BALANCED   },
};


// ================= AUTH =================

// REGISTER
app.post("/api/register", async (req, res) => {
  try {
    const { fullName, email, password, weight, age, height } = req.body;

    const existing = await User.findOne({ email });
    if (existing) return res.status(400).json({ message: "Email already exists" });

    const hashed = await bcrypt.hash(password, 10);

    const user = new User({
      fullName,
      email,
      password: hashed,
      weight,
      age,
      height,
      role: role || "user"

    });
    

    await user.save();

    res.json({ message: "Registration successful" });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// LOGIN
app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: "Invalid email or password" });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).json({ message: "Invalid email or password" });

    res.json({
      message: "Login successful",
      user,
       role: user.role
    });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ================= BLOGS =================

// GET ALL
app.get("/api/blogs", async (req, res) => {
  try {
    const blogs = await Blog.find().sort({ createdAt: -1 });
    res.json(blogs);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});
// SEARCH
app.get("/api/blogs/search", async (req, res) => {
  try {
    const q = req.query.q;
    const blogs = await Blog.find({
      title: { $regex: q, $options: "i" },
    });
    res.json(blogs);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});


// ONE BLOG
app.get("/api/blogs/:id", async (req, res) => {
  try {
    const blog = await Blog.findById(req.params.id);
    res.json(blog);
  } catch (error) {
    res.status(404).json({ message: "Blog not found" });
  }
});


// ADD BLOG (admin)
app.post("/api/blogs", async (req, res) => {
  try {
    const { title, summary, content, author, role, category, image } = req.body;

    if (!["admin", "nutritionist"].includes(role)) {
      return res.status(403).json({
        message: "Only Admin and Nutritionist can add articles",
      });
    }

    const blog = new Blog({
      title,
      summary,
      content,
      author,
      role,
      category,
      image,
    });

    await blog.save();
    res.status(201).json(blog);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});
// ================= FRONTEND =================
app.get("/Blog.html", (req, res) => {
  res.sendFile(path.join(__dirname, "Blog.html"));
});

app.get("/article.html", (req, res) => {
  res.sendFile(path.join(__dirname, "article.html"));
});

app.get("/HomePage.html", (req, res) => {
  res.sendFile(path.join(__dirname, "HomePage.html"));
});
app.get("/UserDashboard.html", (req, res) => {
  res.sendFile(path.join(__dirname, "UserDashboard.html"));
});
// story
app.post("/api/stories", async (req, res) => {
    const { userId, name, content, result } = req.body;

    const story = new Story({
        userId,
        name,
        content,
        result,
        status: "pending" // مهم 🔥
    });

    await story.save();

    res.json({ message: "Story sent for review" });
});
app.get("/api/stories", async (req, res) => {
    const stories = await Story.find({ status: "approved" })
        .sort({ createdAt: -1 });

    res.json(stories);
});
app.get("/api/stories/pending", async (req, res) => {
    const stories = await Story.find({ status: "pending" });
    res.json(stories);
});
app.put("/api/stories/:id/approve", async (req, res) => {
    await Story.findByIdAndUpdate(req.params.id, {
        status: "approved"
    });

    res.json({ message: "Story approved" });
});
app.delete("/api/stories/:id", async (req, res) => {
    await Story.findByIdAndDelete(req.params.id);
    res.json({ message: "Deleted" });
});
app.post("/api/bookings", async (req, res) => {
  try {
    const { userId, nutritionistId, date, time } = req.body;

    // validate
    if (!userId || !nutritionistId || !date || !time) {
      return res.status(400).json({ message: "Missing data" });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    const nutritionist = await User.findById(nutritionistId);
    const nutritionistName = nutritionist ? nutritionist.fullName : "Your Nutritionist";

const cleanDate = date;
const cleanTime = time.trim();

const exists = await Booking.findOne({
  nutritionistId: nutritionistId.toString(),
  date: cleanDate,
  time: cleanTime
});

    if (exists) {
      return res.status(400).json({
        message: "This time slot is already booked"
      });
    }

    const booking = new Booking({
      userId:           userId.toString(),
      userName: user.fullName,
      nutritionistId:   nutritionistId.toString(),
      nutritionistName,
      date: cleanDate,
      time: cleanTime,
      status: "pending"
    });

    await booking.save();

    console.log("BOOKING SAVED:", booking);

    res.json({
      message: "Booking successful",
      booking
    });

  } catch (err) {
    console.log("ERROR BOOKING:", err);
    res.status(500).json({ message: err.message });
  }
});
// GET BOOKINGS FOR A SPECIFIC USER
app.get("/api/user/bookings/:id", async (req, res) => {
  try {
    const bookings = await Booking.find({ userId: req.params.id.toString() })
      .sort({ date: -1 });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
app.get("/api/nutritionist/bookings/:id", async (req, res) => {
  try {
    const bookings = await Booking.find({
      nutritionistId: req.params.id
    }).sort({ date: -1 });

    res.json(bookings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }

});
app.post("/api/create-admin", async (req, res) => {
  try {
    const { fullName, email, password } = req.body;

    const hashed = await bcrypt.hash(password, 10);

    const admin = new User({
      fullName,
      email,
      password: hashed,
      role: "admin"
    });

    await admin.save();

    res.json({ message: "Admin created" });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
app.get("/api/admin/users", async (req, res) => {
  try {
    const users = await User.find({ role: "user" });
    res.json(users);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
app.delete("/api/admin/users/:id", async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    res.json({ message: "User deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
app.get("/api/admin/nutritionists", async (req, res) => {
  try {
    const nutritionists = await User.find({ role: "nutritionist" });
    res.json(nutritionists);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
app.post("/api/admin/nutritionists", async (req, res) => {
  try {
    const { fullName, email, password } = req.body;

    const hashed = await bcrypt.hash(password, 10);

    const nutritionist = new User({
      fullName,
      email,
      password: hashed,
      role: "nutritionist"
    });

    await nutritionist.save();

    res.json({ message: "Nutritionist added" });

  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
app.delete("/api/admin/nutritionists/:id", async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    res.json({ message: "Nutritionist deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});



// APPROVE NUTRITIONIST
app.post("/api/admin/add-nutritionist", async (req, res) => {
  const { fullName, email, password } = req.body;

  const hashed = await bcrypt.hash(password, 10);

  const user = await User.create({
    fullName,
    email,
    password: hashed,
    role: "nutritionist"
  });

  res.json(user);
});



app.put("/api/bookings/:id/status", async (req, res) => {
  try {
    const { status } = req.body;

    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });

    booking.status = status;
    await booking.save();

    // ✅ notification تلقائي
    const message = status === "accepted"
      ? `✅ Your consultation on ${booking.date} at ${booking.time} has been accepted!`
      : `❌ Your consultation on ${booking.date} at ${booking.time} has been cancelled.`;

    await Notification.create({
      userId:  booking.userId.toString(),
      message,
      type: status === "accepted" ? "success" : "danger"
    });

    res.json({ message: "Status updated", booking });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
app.put("/api/bookings/:id/zoom", async (req, res) => {
  try {
    const { zoomLink } = req.body;

    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });

    booking.zoomLink = zoomLink;
    await booking.save();

    // ✅ إرسال notification تلقائي من الـ server
    await Notification.create({
      userId:  booking.userId.toString(),
      message: `🔗 Your nutritionist sent you a Zoom link for your session on ${booking.date} at ${booking.time}: ${zoomLink}`,
      type:    "info"
    });

    res.json({ message: "Zoom link updated", booking });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
})

app.post("/api/plans", async (req, res) => {
  const plan = await Plan.create(req.body);
  res.json(plan);
});
app.get("/api/nutritionist/plans/:id", async (req, res) => {
  const plans = await Plan.find({
    nutritionistId: req.params.id
  });

  res.json(plans);
});
app.get("/api/user/plans/:id", async (req, res) => {
  const plans = await Plan.find({
    userId: req.params.id
  });

  res.json(plans);
});
app.put("/api/plans/:id", async (req, res) => {
  const updated = await Plan.findByIdAndUpdate(
    req.params.id,
    {
      ...req.body,
      status: "updated"
    },
    { new: true }
  );

  res.json(updated);
});
app.delete("/api/plans/:id", async (req, res) => {
  await Plan.findByIdAndDelete(req.params.id);
  res.json({ message: "Plan deleted" });
});



// GET ALL NUTRITIONISTS (باش يبانوا في choose nutritionist page)
app.get("/api/nutritionists", async (req, res) => {
  try {
    const nutritionists = await User.find({ role: "nutritionist" });
    res.json(nutritionists);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// ================= NOTIFICATIONS =================

// إرسال اشعار
app.post("/api/notifications", async (req, res) => {
  try {
    const { userId, message, type } = req.body;
    const notif = await Notification.create({ userId, message, type });
    res.json(notif);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// جيب اشعارات المستخدم
app.get("/api/notifications/:userId", async (req, res) => {
  try {
    const notifs = await Notification.find({ userId: req.params.userId })
      .sort({ createdAt: -1 });
    res.json(notifs);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// علم كقروءة
app.put("/api/notifications/:id/read", async (req, res) => {
  try {
    await Notification.findByIdAndUpdate(req.params.id, { read: true });
    res.json({ message: "Marked as read" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// GET ALL BOOKINGS (ADMIN)
app.get("/api/admin/bookings", async (req, res) => {
  try {
    const bookings = await Booking.find().sort({ date: -1 });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE BOOKING (ADMIN)
app.delete("/api/admin/bookings/:id", async (req, res) => {
  try {
    await Booking.findByIdAndDelete(req.params.id);
    res.json({ message: "Booking deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// EDIT BLOG (ADMIN)
app.put("/api/blogs/:id", async (req, res) => {
  try {
    const updated = await Blog.findByIdAndUpdate(
      req.params.id, req.body, { new: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE BLOG (ADMIN)
app.delete("/api/blogs/:id", async (req, res) => {
  try {
    await Blog.findByIdAndDelete(req.params.id);
    res.json({ message: "Blog deleted" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
//── helper: يحسب currentDay من تاريخ الشراء ──────────────────
function getCurrentDay(startDate, duration) {
  const diff = Math.floor((Date.now() - new Date(startDate)) / 86400000);
  return Math.min(diff + 1, duration);
}
 
// ── POST /api/seasonal-plans/purchase ────────────────────────
// الـ body: { userId, planName, price }
app.post("/api/seasonal-plans/purchase", async (req, res) => {
  try {
    const { userId, planName, price } = req.body;
 
    if (!userId || !planName || !price) {
      return res.status(400).json({ message: "userId, planName, and price are required" });
    }
 
    // تحقق من وجود المستخدم
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ message: "User not found" });
 
    // تحقق من وجود البلان في البيانات
    const planDef = ALL_PLANS[planName];
    if (!planDef) return res.status(404).json({ message: `Plan "${planName}" not found` });
 
    // تحقق ما اشتراه مسبقاً وهو active
    const existing = await Plan.findOne({ userId: userId.toString(), planName, status: "active" });
    if (existing) {
      return res.status(409).json({ message: "You already have this plan active" });
    }
 
    // إنشاء البلان مع كل البيانات الغذائية
    const plan = new Plan({
      userId:         userId.toString(),
      nutritionistId: "seasonal",
      title:          `${planDef.season} — ${planName}`,
      description:    `Seasonal nutrition plan · ${planDef.duration} days`,
      price,
      status:         "active",
      // حقول seasonal
      season:         planDef.season,
      planName:       planName,
      duration:       planDef.duration,
      daysData:       planDef.daysData,
    });
 
    await plan.save();
 
    // إشعار تلقائي للمستخدم
    await Notification.create({
      userId: userId.toString(),
      message: `🎉 "${planName}" has been added to your Diet Plans! Start your ${planDef.duration}-day journey today.`,
      type: "success"
    });
 
    res.status(201).json({ message: `✅ "${planName}" purchased successfully!`, plan: _formatPlan(plan) });
 
  } catch (err) {
    console.error("PURCHASE ERROR:", err.message);
    res.status(500).json({ message: err.message });
  }
});
 
// ── GET /api/seasonal-plans/my-plans/:userId ─────────────────
// جيب كل البلانات الـ seasonal تاع مستخدم معين
app.get("/api/seasonal-plans/my-plans/:userId", async (req, res) => {
  try {
    const plans = await Plan.find({
      userId:         req.params.userId.toString(),
      nutritionistId: "seasonal"
    }).sort({ createdAt: -1 });
 
    res.json({ plans: plans.map(_formatPlan) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
 
// ── GET /api/seasonal-plans/plan/:planId ─────────────────────
// جيب بلان واحد كامل (مع daysData)
app.get("/api/seasonal-plans/plan/:planId", async (req, res) => {
  try {
    const plan = await Plan.findById(req.params.planId);
    if (!plan || plan.nutritionistId !== "seasonal") {
      return res.status(404).json({ message: "Seasonal plan not found" });
    }
    res.json({ plan: _formatPlan(plan) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
 
// ── GET /api/seasonal-plans/plan/:planId/day/:dayNum ─────────
// جيب يوم محدد من البلان
app.get("/api/seasonal-plans/plan/:planId/day/:dayNum", async (req, res) => {
  try {
    const plan = await Plan.findById(req.params.planId);
    if (!plan || plan.nutritionistId !== "seasonal") {
      return res.status(404).json({ message: "Seasonal plan not found" });
    }
 
    const dayNum = parseInt(req.params.dayNum);
    if (isNaN(dayNum) || dayNum < 1 || dayNum > plan.duration) {
      return res.status(400).json({ message: `Day must be between 1 and ${plan.duration}` });
    }
 
    const dayData = plan.daysData.find(d => d.day === dayNum);
    if (!dayData) return res.status(404).json({ message: `Day ${dayNum} data not found` });
 
    res.json({ day: dayData, planName: plan.planName, status: plan.status });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
 
// ── DELETE /api/seasonal-plans/cancel/:planId ────────────────
// إلغاء بلان (cancel)
app.delete("/api/seasonal-plans/cancel/:planId", async (req, res) => {
  try {
    const { userId } = req.body; // تحقق أن صاحب البلان هو اللي يلغيه
 
    const plan = await Plan.findById(req.params.planId);
    if (!plan) return res.status(404).json({ message: "Plan not found" });
    if (plan.userId !== userId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }
    if (plan.status === "cancelled") {
      return res.status(400).json({ message: "Plan is already cancelled" });
    }
 
    plan.status      = "cancelled";
    plan.cancelledAt = new Date();
    await plan.save();
 
    // إشعار
    await Notification.create({
      userId: userId.toString(),
      message: `❌ "${plan.planName}" has been cancelled.`,
      type: "info"
    });
 
    res.json({ message: `"${plan.planName}" cancelled successfully.` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
 
// ── GET /api/admin/seasonal-plans ────────────────────────────
// لوحة الادمن — كل البلانات الـ seasonal
app.get("/api/admin/seasonal-plans", async (req, res) => {
  try {
    const plans = await Plan.find({ nutritionistId: "seasonal" }).sort({ createdAt: -1 });
 
    // إحصائيات
    const total     = plans.length;
    const active    = plans.filter(p => p.status === "active").length;
    const cancelled = plans.filter(p => p.status === "cancelled").length;
 
    // أكثر بلان مشترى
    const byPlan = {};
    plans.forEach(p => { byPlan[p.planName] = (byPlan[p.planName] || 0) + 1; });
    const topPlans = Object.entries(byPlan).sort((a,b) => b[1]-a[1]);
 
    res.json({ total, active, cancelled, topPlans, plans: plans.map(_formatPlan) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
 
// ── helper داخلي ─────────────────────────────────────────────
function _formatPlan(plan) {
  const p = plan.toObject ? plan.toObject() : plan;
  const currentDay = p.status === "active" && p.duration
    ? getCurrentDay(p.createdAt, p.duration)
    : null;
  return {
    _id:          p._id,
    planName:     p.planName,
    title:        p.title,
    season:       p.season,
    price:        p.price,
    duration:     p.duration,
    status:       p.status,
    startDate:    p.createdAt,
    cancelledAt:  p.cancelledAt,
    currentDay,
    progressPct:  currentDay ? Math.round((currentDay / p.duration) * 100) : 0,
    daysData:     p.daysData,
    createdAt:    p.createdAt,
  };
}
 


 


// PUT /api/users/:id/health-info — يحفظ healthStatus و goal
app.put("/api/users/:id/health-info", async (req, res) => {
  try {
    const { healthStatus, goal } = req.body;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { healthStatus, goal } },
      { new: true }
    );
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({ message: "Updated successfully", user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
// GET /api/users/:id/health-info
app.get("/api/users/:id/health-info", async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select("fullName healthStatus goal");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json({ healthStatus: user.healthStatus || "", goal: user.goal || "" });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});
/* ─────────────────────────────────────────
   GET /api/chats/:userId/:partnerId
   Returns full conversation between two users
───────────────────────────────────────── */
app.get('/api/chats/:userId/:partnerId', async (req, res) => {
  try {
    const { userId, partnerId } = req.params;

    const messages = await Message.find({
      $or: [
        { senderId: userId, receiverId: partnerId },
        { senderId: partnerId, receiverId: userId }
      ]
    }).sort({ createdAt: 1 });

    res.json(messages);

  } catch (err) {
    res.status(500).json({
      message: 'Server error',
      error: err.message
    });
  }
});

/* ─────────────────────────────────────────
   POST /api/chats/send
   Send a message
───────────────────────────────────────── */
app.post('/api/chats/send', async (req, res) => {
  try {
    const { senderId, receiverId, text } = req.body;

    if (!senderId || !receiverId || !text?.trim()) {
      return res.status(400).json({
        message: 'senderId, receiverId, and text are required'
      });
    }

    const msg = await Message.create({
      senderId,
      receiverId,
      text: text.trim()
    });

    res.status(201).json(msg);

  } catch (err) {
    res.status(500).json({
      message: 'Server error',
      error: err.message
    });
  }
});

/* ─────────────────────────────────────────
   PUT /api/chats/read/:userId/:partnerId
   Mark messages as read
───────────────────────────────────────── */
app.put('/api/chats/read/:userId/:partnerId', async (req, res) => {
  try {
    const { userId, partnerId } = req.params;

    await Message.updateMany(
      {
        senderId: partnerId,
        receiverId: userId,
        read: false
      },
      {
        $set: { read: true }
      }
    );

    res.json({ success: true });

  } catch (err) {
    res.status(500).json({
      message: 'Server error',
      error: err.message
    });
  }
});

/* ─────────────────────────────────────────
   GET /api/chats/contacts/:userId
   Get contacts list with last message
───────────────────────────────────────── */
app.get('/api/chats/contacts/:userId', async (req, res) => {
  try {
    const { userId } = req.params;

    // Get all messages
    const messages = await Message.find({
      $or: [
        { senderId: userId },
        { receiverId: userId }
      ]
    }).sort({ createdAt: -1 });

    const contactMap = new Map();

    for (const msg of messages) {

      const partnerId =
        msg.senderId === userId
          ? msg.receiverId
          : msg.senderId;

      // Only first latest message
      if (!contactMap.has(partnerId)) {

        const unreadCount = await Message.countDocuments({
          senderId: partnerId,
          receiverId: userId,
          read: false
        });

        contactMap.set(partnerId, {
          partnerId,
          partnerName: null,
          lastMessage: msg.text,
          lastTime: msg.createdAt,
          unread: unreadCount
        });
      }
    }

    if (contactMap.size === 0) {
      return res.json([]);
    }

    // Get user names
    const User = mongoose.model('User');

    const partnerIds = [...contactMap.keys()];

    const users = await User.find(
      { _id: { $in: partnerIds } },
      'fullName'
    );

    const nameMap = {};

    users.forEach(user => {
      nameMap[user._id.toString()] = user.fullName;
    });

    const contacts = [...contactMap.values()].map(contact => ({
      ...contact,
      partnerName:
        nameMap[contact.partnerId] || 'Unknown'
    }));

    res.json(contacts);

  } catch (err) {
    res.status(500).json({
      message: 'Server error',
      error: err.message
    });
  }
});


// ============ MULTER ============
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, "uploads");
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + path.extname(file.originalname);
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp/;
    const isValid = allowed.test(file.mimetype) || allowed.test(file.originalname.toLowerCase());
    if (isValid) cb(null, true);
    else cb(new Error("Only image files are allowed"));
  },
});

// ============ ANALYZE ROUTE ============
app.post("/api/analyze", upload.single("image"), async (req, res) => {
  console.log("📥 REQUEST RECEIVED, file:", req.file);
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No image uploaded" });
    }

    const form = new FormData();
    form.append("image", fs.createReadStream(req.file.path));

    const response = await axios.post("http://127.0.0.1:5001/api/analyze", form, {
      headers: form.getHeaders(),
    });

    fs.unlink(req.file.path, () => {});

    return res.json(response.data);

  } catch (err) {
    console.error("FLASK ERROR FULL:", err.response?.data || err.message);
    return res.status(500).json({
      error: "Flask API failed",
      details: err.response?.data || err.message
    });
  }
});

// ============ ERROR HANDLER ============
app.use((err, req, res, next) => {
  console.error("GLOBAL ERROR:", err.message);
  res.status(500).json({ error: err.message });
});


// ============ STATIC ============
app.use(express.static(path.join(__dirname, "public")));


// ================= START =================
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log("Server running on http://localhost:" + PORT);
});
setTimeout(() => {
  app.listen(PORT, () => {
    console.log("✅ Server running on http://localhost:" + PORT);
  });
}, 3000);