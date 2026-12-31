/**
 * Подбор рецептов без обращения к SQL.
 * Норма калорий: Миффлин — Сан Жеор и коэффициент активности.
 * Сидячий 1.2, умеренный 1.55, активный 1.725.
 * Если нет роста или веса, норма берётся из середины диапазона таблицы
 * Dietary Guidelines (сидячий / активный) по полу и возрасту.
 * Доли приёмов пищи: завтрак 25%, обед 40%, ужин 35%.
 * Аллергены рецепта берутся из ингредиентов (IngredientAllergens), не из отдельной таблицы рецепта.
 */

const CORE_SHARES = {
  Breakfast: 0.25,
  Lunch: 0.4,
  Dinner: 0.35
};

const EXTRA_SHARES = {
  Snack: 0.1,
  Baking: 0.08,
  Dessert: 0.08
};

const MEAL_ORDER = ['Breakfast', 'Lunch', 'Snack', 'Dinner', 'Baking', 'Dessert'];

const DEFAULT_MEALS = ['Breakfast', 'Lunch', 'Dinner'];

const MEAL_CATEGORIES = {
  Breakfast: ['завтрак'],
  Lunch: ['обед', 'суп', 'салат', 'ужин', 'основн', 'горяч'],
  Dinner: ['ужин', 'салат', 'обед', 'основн', 'горяч'],
  Snack: ['перекус'],
  Baking: ['выпечка'],
  Dessert: ['десерт']
};

const MEAL_LABELS = {
  Breakfast: 'Завтрак',
  Lunch: 'Обед',
  Dinner: 'Ужин',
  Snack: 'Перекус',
  Baking: 'Выпечка',
  Dessert: 'Десерт'
};

function normalizeMeals(input) {
  const picked = Array.isArray(input) ? input.map((item) => String(item)) : [];
  const unique = MEAL_ORDER.filter((meal) => picked.includes(meal));
  return unique.length ? unique : DEFAULT_MEALS.slice();
}

function sharesFor(selected) {
  const keys = normalizeMeals(selected);
  const extras = keys.filter((meal) => EXTRA_SHARES[meal]);
  const cores = keys.filter((meal) => CORE_SHARES[meal]);
  const extraSum = extras.reduce((sum, meal) => sum + EXTRA_SHARES[meal], 0);
  if (!cores.length) {
    const shares = {};
    extras.forEach((meal) => {
      shares[meal] = EXTRA_SHARES[meal];
    });
    return shares;
  }
  const coreSum = cores.reduce((sum, meal) => sum + CORE_SHARES[meal], 0);
  const corePool = Math.max(0, 1 - extraSum);
  const shares = {};
  extras.forEach((meal) => {
    shares[meal] = EXTRA_SHARES[meal];
  });
  cores.forEach((meal) => {
    shares[meal] = (CORE_SHARES[meal] / coreSum) * corePool;
  });
  return shares;
}

/** Продукты, которые не подходят под ограничение «Халяль» (в схеме нет отдельного флага). */
const HALAL_BLOCK = /свинин|бекон|ветчин|сало|алкогол|\bвино\b|пиво|ром\b|коньяк/i;

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(value) {
  return Math.round(num(value) * 100) / 100;
}

function isMale(gender) {
  const g = String(gender || '').trim().toLowerCase();
  return g === 'male' || g === 'м' || g === 'мужской';
}

function calcBmr({ weightKg, heightCm, age, gender }) {
  const weight = num(weightKg);
  const height = num(heightCm);
  const years = num(age);
  if (weight <= 0 || height <= 0 || years <= 0) return null;
  const base = 10 * weight + 6.25 * height - 5 * years;
  if (isMale(gender)) return Math.round(base + 5);
  return Math.round(base - 161);
}

function activityFactor(level) {
  const key = String(level || '').trim().toLowerCase();
  if (key === 'active' || key === 'активный') return 1.725;
  if (key === 'moderate' || key === 'умеренный') return 1.55;
  return 1.2;
}

function applyGoal(maintenance, goalName) {
  const value = num(maintenance);
  if (value <= 0) return null;
  const name = String(goalName || '');
  if (/похуд/i.test(name)) return Math.round(value * 0.85);
  if (/набор/i.test(name)) return Math.round(value * 1.15);
  return Math.round(value);
}

function dailyCalories(bmr, goalName, activityLevel) {
  if (!bmr) return null;
  return applyGoal(bmr * activityFactor(activityLevel), goalName);
}

/**
 * Диапазоны со скриншота справочника MSD: [сидячий от, до, активный от, до].
 * У группы 61+ часть ячеек в переводе пустая — для них берётся группа 19–60.
 */
const CALORIE_TABLE = {
  child: { male: [1000, 1400, 1000, 1800], female: [1000, 1200, 1000, 1600] },
  teen: { male: [1400, 2400, 1800, 3200], female: [1200, 1800, 1800, 2400] },
  adult: { male: [2200, 2600, 2600, 3000], female: [1600, 2000, 2200, 2400] },
  senior: { male: [null, null, 2400, 2600], female: [null, null, null, null] }
};

function tableBand(age) {
  const years = num(age);
  if (years < 2) return null;
  if (years <= 6) return 'child';
  if (years <= 18) return 'teen';
  if (years <= 60) return 'adult';
  return 'senior';
}

function rangeMid(pair) {
  if (pair[0] == null || pair[1] == null) return null;
  return (pair[0] + pair[1]) / 2;
}

function tableMaintenance({ age, gender, activityLevel }) {
  const band = tableBand(age);
  const sex = isMale(gender) ? 'male' : 'female';
  const known = String(gender || '').trim();
  if (!band || !known) return null;
  const row = CALORIE_TABLE[band][sex];
  const adult = CALORIE_TABLE.adult[sex];
  const sedentary = rangeMid(row.slice(0, 2)) ?? rangeMid(adult.slice(0, 2));
  const active = rangeMid(row.slice(2, 4)) ?? rangeMid(adult.slice(2, 4));
  const factor = activityFactor(activityLevel);
  if (factor >= 1.6) return Math.round(active);
  if (factor >= 1.4) return Math.round((sedentary + active) / 2);
  return Math.round(sedentary);
}

function clampDaily(kcal) {
  if (!kcal) return kcal;
  return Math.min(4000, Math.max(1200, Math.round(kcal)));
}

function todayISO(value) {
  if (value && /^\d{4}-\d{2}-\d{2}/.test(String(value))) return String(value).slice(0, 10);
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function addDaysISO(start, days) {
  const [year, month, day] = todayISO(start).split('-').map(Number);
  const date = new Date(year, month - 1, day + Number(days || 0));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function resolveDailyCalories(profile) {
  const person = profile || {};
  const bmr = calcBmr(person);
  if (bmr) {
    return {
      bmr,
      dailyKcal: clampDaily(dailyCalories(bmr, person.goalName, person.activityLevel)),
      source: 'mifflin'
    };
  }
  const table = tableMaintenance(person);
  if (!table) return { bmr: null, dailyKcal: null, source: null };
  return {
    bmr: null,
    dailyKcal: clampDaily(applyGoal(table, person.goalName)),
    source: 'table'
  };
}

function browseMeals(mealType) {
  if (EXTRA_SHARES[mealType]) return [...DEFAULT_MEALS, mealType];
  return DEFAULT_MEALS.slice();
}

function mealTargetCalories(daily, mealType, selected) {
  if (!daily || !mealType) return null;
  const meals = selected || browseMeals(mealType);
  const share = sharesFor(meals)[mealType];
  if (!share) return null;
  return Math.round(daily * share);
}

function categoryFitsMeal(categoryName, mealType) {
  if (!mealType) return true;
  const allowed = MEAL_CATEGORIES[mealType];
  if (!allowed) return true;
  const name = String(categoryName || '').trim().toLowerCase();
  return allowed.some((part) => name.includes(part));
}

function restrictionBlock(ingredient, restrictionNames) {
  const names = (restrictionNames || []).map((name) => String(name || '').toLowerCase());
  const allergenText = (ingredient.allergenNames || []).join(' ').toLowerCase();
  const ingredientName = String(ingredient.IngredientName || '').toLowerCase().replace(/ё/g, 'е');
  if (names.some((name) => name.includes('веган')) && !ingredient.IsVegan) return 'не подходит для веганства';
  if (names.some((name) => name.includes('вегетар')) && !ingredient.IsVegetarian) return 'не подходит для вегетарианства';
  if (names.some((name) => name.includes('сахар')) && !ingredient.IsSugarFree) return 'есть добавленный сахар';
  if (names.some((name) => name.includes('глютен')) && (ingredient.IsGlutenFree === false || /пшениц|ячмен|\bрожь\b|ржаной|манк|глютен/.test(ingredientName))) {
    return 'содержит глютен';
  }
  if (names.some((name) => name.includes('лактоз')) && (allergenText.includes('лактоз') || /молок|сыр|творог|сливочн|йогурт|кефир/.test(ingredientName))) {
    return 'есть лактоза';
  }
  if (names.some((name) => name.includes('орех')) && (allergenText.includes('орех') || allergenText.includes('арахис') || /орех|миндал|арахис|кешью|фундук|пекан|фисташ/.test(ingredientName))) {
    return 'есть орехи';
  }
  if (names.some((name) => name.includes('халяль')) && HALAL_BLOCK.test(ingredient.IngredientName || '')) {
    return 'не подходит под халяль';
  }
  return null;
}

function escapeRe(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWord(haystack, needle) {
  const n = String(needle || '').toLowerCase().replace(/ё/g, 'е').trim();
  if (n.length < 3) return false;
  const text = String(haystack || '').toLowerCase().replace(/ё/g, 'е');
  return new RegExp(`(^|[^a-zа-я0-9])${escapeRe(n)}([^a-zа-я0-9]|$)`, 'i').test(text);
}

function hiddenAllergenHit(ingredient, user) {
  const blob = `${ingredient.IngredientName} ${(ingredient.allergenNames || []).join(' ')}`.toLowerCase().replace(/ё/g, 'е');
  const labels = (user.allergenNames || []).map((name) => String(name || '').toLowerCase().replace(/ё/g, 'е'));
  if (labels.some((name) => name.includes('орех') || name.includes('арахис')) && /орех|миндал|арахис|кешью|фундук|пекан|фисташ/.test(blob)) {
    return 'орехи';
  }
  if (labels.some((name) => name.includes('глютен')) && /пшениц|ячмен|\bрожь\b|ржаной|манк|глютен/.test(blob)) {
    return 'глютен';
  }
  if (labels.some((name) => name.includes('лактоз') || name.includes('молоко')) && /молок|сыр|творог|сливочн|йогурт|кефир/.test(blob)) {
    return 'лактоза';
  }
  return null;
}

function rejectByCategory(recipe, user) {
  const names = (user.restrictionNames || []).map((name) => String(name || '').toLowerCase().replace(/ё/g, 'е'));
  const cat = String(recipe.CategoryName || '').toLowerCase().replace(/ё/g, 'е');
  const title = String(recipe.Title || '').toLowerCase().replace(/ё/g, 'е');
  if (names.some((name) => name.includes('суп')) && (cat.includes('суп') || title.includes('суп'))) {
    return 'ограничение: без супов';
  }
  if (names.some((name) => name.includes('салат')) && cat.includes('салат')) {
    return 'ограничение: без салатов';
  }
  return null;
}

function rejectRecipe(recipe, user) {
  const byCategory = rejectByCategory(recipe, user);
  if (byCategory) return byCategory;
  const allergenIds = new Set((user.allergenIds || []).map((id) => Number(id)));
  const dislikes = new Set((user.dislikeIds || []).map((id) => Number(id)));
  for (const ingredient of recipe.ingredients || []) {
    const names = ingredient.allergenNames || [];
    (ingredient.allergenIds || []).forEach((id, index) => {
      ingredient._allergenNameById = ingredient._allergenNameById || {};
      ingredient._allergenNameById[Number(id)] = names[index] || names[0];
    });
    for (const allergenId of ingredient.allergenIds || []) {
      if (allergenIds.has(Number(allergenId))) {
        const label = ingredient._allergenNameById?.[Number(allergenId)] || 'аллерген';
        return `${ingredient.IngredientName}: ${label}`;
      }
    }
    if (dislikes.has(Number(ingredient.IngredientId))) {
      return `нелюбимый продукт: ${ingredient.IngredientName}`;
    }
    const hidden = hiddenAllergenHit(ingredient, user);
    if (hidden) return `${ingredient.IngredientName}: ${hidden}`;
    const block = restrictionBlock(ingredient, user.restrictionNames);
    if (block) return `${ingredient.IngredientName}: ${block}`;
    const ingredientName = String(ingredient.IngredientName || '').toLowerCase().replace(/ё/g, 'е');
    const allergenText = (ingredient.allergenNames || []).join(' ').toLowerCase().replace(/ё/g, 'е');
    for (const term of user.customTerms || []) {
      const needle = String(term || '').toLowerCase().replace(/ё/g, 'е').trim();
      if (needle.length >= 3 && (hasWord(ingredientName, needle) || hasWord(allergenText, needle))) {
        return `своё ограничение «${needle}»: ${ingredient.IngredientName}`;
      }
    }
  }
  return null;
}

const STAPLE_NAMES = new Set([
  'вода',
  'соль',
  'оливковое масло',
  'масло сливочное',
  'мука пшеничная',
  'сахар',
  'разрыхлитель'
]);

const ALWAYS_HAVE = new Set(['вода', 'соль', 'оливковое масло', 'масло сливочное']);

function plainName(value) {
  return String(value || '').trim().toLowerCase().replace(/ё/g, 'е');
}

function lineCalories(item) {
  const quantity = num(item.Quantity ?? item.quantity);
  const unit = String(item.Unit || item.unit || '').trim().toLowerCase();
  const per = num(item.CaloriesPer100g ?? item.caloriesPer100g);
  const factor = unit === 'шт' || unit === 'pcs' ? quantity : quantity / 100;
  return per * factor;
}

function notableLines(recipe) {
  const lines = [];
  for (const item of recipe.ingredients || []) {
    if (STAPLE_NAMES.has(plainName(item.IngredientName))) continue;
    const calories = lineCalories(item);
    const id = Number(item.IngredientId);
    if (!id || calories <= 0) continue;
    lines.push({ id, calories, name: plainName(item.IngredientName) });
  }
  return lines;
}

function mainIngredientId(recipe) {
  let bestId = null;
  let bestCalories = 0;
  for (const line of notableLines(recipe)) {
    if (line.calories > bestCalories) {
      bestCalories = line.calories;
      bestId = line.id;
    }
  }
  return bestId;
}

function significantIngredientIds(recipe) {
  const lines = notableLines(recipe);
  if (!lines.length) return [];
  const best = Math.max(...lines.map((line) => line.calories));
  const ids = [];
  const seen = new Set();
  for (const line of lines) {
    if (line.calories < best * 0.5 || seen.has(line.id)) continue;
    seen.add(line.id);
    ids.push(line.id);
  }
  return ids;
}

function trackedIngredientIds(recipe) {
  const ids = [];
  const seen = new Set();
  for (const line of notableLines(recipe)) {
    if (line.calories < 40 || seen.has(line.id)) continue;
    seen.add(line.id);
    ids.push(line.id);
  }
  return ids;
}

function pantryAmount(user, ingredientId) {
  const id = Number(ingredientId);
  const qty = user?.pantryQty || {};
  if (Object.prototype.hasOwnProperty.call(qty, id) || Object.prototype.hasOwnProperty.call(qty, String(id))) {
    const value = Number(qty[id] ?? qty[String(id)]);
    return Number.isFinite(value) ? value : null;
  }
  return null;
}

function pantryHasEnough(item, context) {
  const user = context.user || {};
  const have = new Set((user.pantryIds || []).map((id) => Number(id)));
  const id = Number(item.IngredientId);
  if (!have.has(id)) return false;
  const stored = pantryAmount(user, id);
  if (stored == null || stored <= 0) return true;
  const people = context.servings || 1;
  const need = scaleQuantity(item.Quantity ?? item.quantity, context.recipeServings || item.recipeServings || 1, people);
  return stored + 0.001 >= need;
}

function missingIngredients(recipe, context) {
  const missing = [];
  const seen = new Set();
  const pack = typeof context === 'object' && context && !Array.isArray(context)
    ? { ...context, recipeServings: recipe.Servings }
    : { user: { pantryIds: context }, recipeServings: recipe.Servings };
  for (const item of recipe.ingredients || []) {
    const id = Number(item.IngredientId);
    if (seen.has(id)) continue;
    seen.add(id);
    if (ALWAYS_HAVE.has(plainName(item.IngredientName))) continue;
    if (pantryHasEnough(item, pack)) continue;
    missing.push(item.IngredientName);
  }
  return missing;
}

function applyPantry(recipe, context) {
  const mode = context.pantryMode || 'off';
  if (mode === 'off' || !mode) return { ok: true, toBuy: [] };
  const missing = missingIngredients(recipe, context);
  if (context.maxToBuy != null && Number(context.maxToBuy) < 0) return { ok: true, toBuy: missing };
  const limit = context.maxToBuy == null ? 2 : Number(context.maxToBuy);
  if (missing.length > limit) return { ok: false, toBuy: [] };
  return { ok: true, toBuy: missing };
}

function calorieDistance(recipe, target) {
  if (!target) return 0;
  const calories = num(recipe.Calories);
  if (calories <= 0) return 1;
  return Math.abs(calories / target - 1);
}

function goalWarnings(recipe, goalName) {
  const notes = [];
  if (!/похуд/i.test(String(goalName || ''))) return notes;
  const names = notableLines(recipe).map((line) => line.name).join(' ');
  if (/свинин/.test(names)) notes.push('Блюдо слабо подходит цели «Похудение»: есть свинина.');
  if (num(recipe.Fats) > 26) notes.push('В этом блюде много жира.');
  if (/сахар|\bмед\b|\bмёд\b/.test(names)) notes.push('В этом блюде много сахара.');
  return notes;
}

// Просроченные продукты из запасов: мягкое предупреждение на карточке, не блокировка подбора
function pantryExpiryWarnings(recipe, context) {
  if (!context.pantryMode || context.pantryMode === 'off') return [];
  const expired = context.user?.expiredPantry || [];
  if (!expired.length) return [];
  const used = new Set((recipe.ingredients || []).map((item) => Number(item.IngredientId)));
  return expired
    .filter((item) => used.has(Number(item.id)))
    .map((item) => `Внимание: срок годности продукта «${item.name}» истёк. Заменить или оставить?`);
}

function scoreRecipe(recipe, { mealType, dailyKcal, goalName, likeIds, meals }) {
  const perPerson = num(recipe.Calories);
  const target = mealTargetCalories(dailyKcal, mealType, meals);
  let calorieFit = 45;
  if (target && perPerson > 0) {
    const ratio = perPerson / target;
    calorieFit = Math.max(0, Math.round(100 - Math.abs(1 - ratio) * 100));
  }
  let score = calorieFit;
  const likes = new Set((likeIds || []).map((id) => Number(id)));
  const likeHits = (recipe.ingredients || []).filter((item) => likes.has(Number(item.IngredientId))).length;
  score += Math.min(2, likeHits) * 8;
  if (goalName && /похуд|набор/i.test(goalName) && num(recipe.Proteins) >= 20) {
    score += 10;
  }
  if (goalName && /похуд/i.test(goalName)) {
    const calories = num(recipe.Calories);
    const fatShare = calories > 0 ? (num(recipe.Fats) * 9) / calories : 0;
    if (fatShare > 0.35) score -= Math.round((fatShare - 0.35) * 100);
    const names = notableLines(recipe).map((line) => line.name).join(' ');
    if (/макарон/.test(names)) score -= 22;
    if (/гречк|брокколи|кабачок|шпинат|чечевиц|фасол|треск|творог|овощ|индейк|куриц/.test(names)) score += 8;
  }
  if (mealType === 'Lunch' && /суп/i.test(String(recipe.CategoryName || ''))) score += 8;
  return {
    calorieFit,
    score: Math.round(score),
    perPersonCalories: round2(perPerson),
    targetCalories: target
  };
}

function emptyHint(reasons, pantryOn) {
  const total = (reasons.category || 0) + (reasons.reject || 0) + (reasons.pantry || 0) + (reasons.calories || 0);
  if (!total) return 'Нет рецептов для выбранного приёма пищи.';
  if (pantryOn && (reasons.pantry || 0) >= total * 0.45) {
    return 'Недостаточно продуктов в запасах. Снимите «Готовить из того, что есть» или укажите граммовки.';
  }
  if ((reasons.reject || 0) >= total * 0.45) {
    return 'Не найдено блюд по выбранным аллергенам и ограничениям.';
  }
  if ((reasons.category || 0) >= total * 0.6) {
    return 'Нет подходящих рецептов для выбранного приёма пищи.';
  }
  return 'Слишком много ограничений одновременно. Ослабьте фильтры в предпочтениях.';
}

function collectRanked(recipes, context, band) {
  const user = context.user || {};
  const target = mealTargetCalories(context.dailyKcal, context.mealType, context.meals);
  const pantryOn = Boolean(context.pantryMode && context.pantryMode !== 'off');
  const reasons = { category: 0, reject: 0, pantry: 0, calories: 0 };
  let excludedCount = 0;
  const items = [];
  for (const recipe of recipes || []) {
    if (context.mealType && !categoryFitsMeal(recipe.CategoryName, context.mealType)) {
      excludedCount += 1;
      reasons.category += 1;
      continue;
    }
    const reason = rejectRecipe(recipe, user);
    if (reason) {
      excludedCount += 1;
      reasons.reject += 1;
      continue;
    }
    const pantry = applyPantry(recipe, context);
    if (!pantry.ok) {
      excludedCount += 1;
      reasons.pantry += 1;
      continue;
    }
    if (band != null && CORE_SHARES[context.mealType] && calorieDistance(recipe, target) > band) {
      excludedCount += 1;
      reasons.calories += 1;
      continue;
    }
    const scored = scoreRecipe(recipe, {
      mealType: context.mealType,
      dailyKcal: context.dailyKcal,
      goalName: context.goalName,
      likeIds: user.likeIds,
      meals: context.meals
    });
    items.push({
      ...recipe,
      ...scored,
      toBuy: pantry.toBuy,
      warnings: [...goalWarnings(recipe, context.goalName), ...pantryExpiryWarnings(recipe, context)]
    });
  }
  items.sort((a, b) => b.score - a.score
    || (a.toBuy?.length || 0) - (b.toBuy?.length || 0)
    || num(a.CookTimeMinutes) - num(b.CookTimeMinutes));
  return { items, excludedCount, emptyHint: emptyHint(reasons, pantryOn), reasons };
}

function isSoup(recipe) {
  return /суп/i.test(String(recipe.CategoryName || '')) || /суп/i.test(String(recipe.Title || ''));
}

function withLunchSoups(recipes, context, ranked) {
  if (context.mealType !== 'Lunch') return ranked;
  const all = collectRanked(recipes, context, null);
  const seen = new Set(ranked.items.map((item) => item.RecipeId));
  const soups = all.items.filter((item) => isSoup(item) && !seen.has(item.RecipeId));
  const items = [...ranked.items, ...soups];
  if (items.length) return { items, excludedCount: all.excludedCount };
  return all;
}

// «Подобрать» (просмотр одного приёма): если резать первые 12 по калорийному фиту,
// супы и салаты оттесняются вторыми блюдами и не видны вовсе. Перемешиваем так,
// чтобы суп и салат попадали в первые два ряда, остальное — по общему ранжингу.
function withBrowseAddons(ranked, recipes, context) {
  const items = ranked.items;
  if (context.mealType !== 'Lunch' && context.mealType !== 'Dinner') return items;
  const seen = new Set();
  const take = (pool, count) => {
    const out = [];
    for (const item of pool) {
      if (seen.has(item.RecipeId)) continue;
      seen.add(item.RecipeId);
      out.push(item);
      if (count != null && out.length >= count) break;
    }
    return out;
  };
  const isSalad = (recipe) => /салат/i.test(String(recipe.CategoryName || ''));
  const fits = (recipe) => categoryFitsMeal(recipe.CategoryName, context.mealType);
  // Пулы ранжируются теми же правилами, что и основной список (учитывает pantryMode)
  const soupPool = rankRecipes(recipes.filter((recipe) => fits(recipe) && isSoup(recipe)), context).items;
  const saladPool = rankRecipes(recipes.filter((recipe) => fits(recipe) && isSalad(recipe)), context).items;
  const mains = items.filter((item) => !isSoup(item) && !isSalad(item));
  return [
    ...take(mains, 4),
    ...take(soupPool, 1),
    ...take(saladPool, 1),
    ...take(mains, 4),
    ...take(soupPool, 1),
    ...take(saladPool, 1),
    ...take(mains, null),
    ...take(items, null),
    ...take(soupPool, null),
    ...take(saladPool, null)
  ];
}

function rankAtBand(recipes, context) {
  if (context.band === null) return collectRanked(recipes, context, null);
  if (context.band != null) return collectRanked(recipes, context, context.band);
  const strict = collectRanked(recipes, context, 0.15);
  const base = strict.items.length ? strict : collectRanked(recipes, context, 0.2);
  const withSoups = withLunchSoups(recipes, context, base);
  if (withSoups.items.length) return withSoups;
  return collectRanked(recipes, context, null);
}

function rankRecipes(recipes, context) {
  const mode = context.pantryMode || 'off';
  if (mode !== 'off' && context.maxToBuy == null) {
    const home = rankAtBand(recipes, { ...context, maxToBuy: 0 });
    const shop = rankAtBand(recipes, { ...context, maxToBuy: 2 });
    const seen = new Set(home.items.map((item) => item.RecipeId));
    const extra = shop.items.filter((item) => !seen.has(item.RecipeId));
    const items = [...home.items, ...extra];
    items.sort((a, b) => b.score - a.score
      || (a.toBuy?.length || 0) - (b.toBuy?.length || 0)
      || num(a.CookTimeMinutes) - num(b.CookTimeMinutes));
    return {
      items,
      excludedCount: shop.excludedCount,
      emptyHint: shop.emptyHint,
      reasons: shop.reasons
    };
  }
  return rankAtBand(recipes, context);
}

function sharesTracked(item, ids) {
  return trackedIngredientIds(item).some((id) => ids.has(id));
}

function overlapCount(item, ids) {
  return trackedIngredientIds(item).filter((id) => ids.has(id)).length;
}

function proteinTags(item) {
  const names = notableLines(item).map((line) => line.name).join(' ');
  return ['свинин', 'куриц', 'индейк', 'говядин', 'лосос', 'треск', 'кревет', 'яйц', 'тофу', 'чечевиц', 'фасол']
    .filter((tag) => names.includes(tag));
}

function rememberPick(picked, todayRecipes, todayIds, usedRecipes, usedIds) {
  if (!picked) return;
  todayRecipes.add(picked.RecipeId);
  usedRecipes.add(picked.RecipeId);
  trackedIngredientIds(picked).forEach((id) => {
    todayIds.add(id);
    usedIds.add(id);
  });
}

function withinReach(list, target, keep, slack) {
  if (!list.length) return list;
  const best = Math.min(...list.map((item) => calorieDistance(item, target)));
  const picked = list.filter((item) => keep(item) && calorieDistance(item, target) <= best + slack);
  return picked.length ? picked : list;
}

function mixLunchAlts(mealType, rest) {
  const top = rest.slice(0, 14);
  if (mealType !== 'Lunch') return top;
  const soups = rest.filter((item) => /суп/i.test(String(item.CategoryName || '')));
  if (!soups.length) return top;
  const firstSoup = soups[0];
  const merged = [firstSoup, ...top.filter((item) => item.RecipeId !== firstSoup.RecipeId)];
  for (const soup of soups.slice(1)) {
    if (merged.length >= 14) break;
    if (!merged.some((item) => item.RecipeId === soup.RecipeId)) merged.push(soup);
  }
  return merged.slice(0, 14);
}

function pickCompanion(rest, target, picked) {
  if (!picked || !target) return null;
  const cal = num(picked.Calories);
  const deficit = target - cal;
  if (deficit < 80) return null;
  const fit = rest.filter((item) => {
    const name = String(item.CategoryName || '').toLowerCase();
    const extra = num(item.Calories);
    return (name.includes('салат') || name.includes('перекус')) && extra >= 50 && extra <= deficit + 40;
  });
  fit.sort((a, b) => Math.abs(num(a.Calories) - deficit) - Math.abs(num(b.Calories) - deficit));
  return fit[0] || null;
}

function pickMeal(recipes, context, mealType, meals, target, usedRecipes, todayRecipes, todayIds, usedIds, blockedProteins) {
  const pantryOn = context.pantryMode && context.pantryMode !== 'off';
  const buySteps = pantryOn ? [0, 2, -1] : [null];
  const byDistance = (a, b) => calorieDistance(a, target) - calorieDistance(b, target);
  let rankedAll = [];
  let pool = [];
  for (const maxToBuy of buySteps) {
    rankedAll = rankRecipes(recipes, {
      ...context,
      mealType,
      meals,
      band: null,
      maxToBuy
    }).items;
    const unused = rankedAll.filter((item) => !usedRecipes.has(item.RecipeId));
    pool = unused.length ? unused : rankedAll.filter((item) => !todayRecipes.has(item.RecipeId));
    if (!pool.length) pool = rankedAll.slice();
    if (pool.length) break;
  }
  pool.sort((a, b) => byDistance(a, b)
    || (a.toBuy?.length || 0) - (b.toBuy?.length || 0)
    || overlapCount(a, usedIds) - overlapCount(b, usedIds)
    || b.score - a.score
    || num(a.CookTimeMinutes) - num(b.CookTimeMinutes));
  const proteins = blockedProteins || new Set();
  const proteinOk = (item) => proteinTags(item).every((tag) => !proteins.has(tag));
  const unusedFirst = pool.filter((item) => !usedRecipes.has(item.RecipeId));
  const lists = [
    unusedFirst.filter(proteinOk),
    unusedFirst,
    pool.filter(proteinOk),
    pool
  ];
  let forPick = [];
  for (const list of lists) {
    if (!list.length) continue;
    const near = withinReach(list, target, (item) => !sharesTracked(item, todayIds), 0.25);
    forPick = near.length ? near : list;
    break;
  }
  const picked = forPick[0] || pool[0] || rankedAll[0] || null;
  const rest = pool.filter((item) => !picked || item.RecipeId !== picked.RecipeId);
  const extras = [];
  const companion = pickCompanion(rest, target, picked);
  if (companion) extras.push(companion);
  return { picked, alternatives: mixLunchAlts(mealType, rest), extras };
}

function isFruitSnack(item) {
  const names = (item.ingredients || []).map((line) => plainName(line.IngredientName)).join(' ');
  return /банан|яблок|клубник|изюм|груш|апельсин|мандарин|виноград|персик|слив|ягод/.test(names);
}

function mealSlot(mealType, meals, context, choice) {
  return {
    mealType,
    mealLabel: MEAL_LABELS[mealType],
    targetCalories: mealTargetCalories(context.dailyKcal, mealType, meals),
    picked: choice?.picked || null,
    alternatives: choice?.alternatives || [],
    extras: choice?.extras || []
  };
}

function buildWeekMenu(recipes, context, selected, dayCount) {
  const meals = normalizeMeals(selected || context.meals);
  const days = Math.min(7, Math.max(1, Number(dayCount) || 1));
  const start = todayISO(context.startDate);
  const usedRecipes = new Set();
  const usedIds = new Set();
  const proteinHistory = [];
  const plan = [];
  const fillSnacks = ['Breakfast', 'Lunch', 'Dinner'].every((meal) => meals.includes(meal));
  for (let day = 1; day <= days; day += 1) {
    const todayIds = new Set();
    const todayRecipes = new Set();
    const todayProteins = new Set();
    const lookback = day >= 4 ? 1 : 3;
    const blockedNow = () => new Set([
      ...proteinHistory.slice(-lookback).flatMap((set) => [...set]),
      ...todayProteins
    ]);
    const take = (picked) => {
      rememberPick(picked, todayRecipes, todayIds, usedRecipes, usedIds);
      proteinTags(picked || {}).forEach((tag) => todayProteins.add(tag));
    };
    const dayMeals = meals.map((mealType) => {
      const target = mealTargetCalories(context.dailyKcal, mealType, meals);
      const choice = pickMeal(
        recipes, context, mealType, meals, target, usedRecipes, todayRecipes, todayIds, usedIds, blockedNow()
      );
      const slot = mealSlot(mealType, meals, context, choice);
      take(slot.picked);
      (slot.extras || []).forEach((extra) => take(extra));
      return slot;
    });
    if (fillSnacks && context.dailyKcal && !meals.includes('Snack')) {
      // Недобор дня считаем с учётом салатов-дополнений, иначе перекус добавляется в уже полный день
      const sum = dayMeals.reduce((acc, meal) => acc + num(meal.picked && meal.picked.Calories)
        + (meal.extras || []).reduce((a, extra) => a + num(extra.Calories), 0), 0);
      const deficit = context.dailyKcal - sum;
      if (deficit >= 80) {
        const pantryOn = context.pantryMode && context.pantryMode !== 'off';
        const limits = pantryOn ? [0, 2] : [null];
        let fruit = [];
        for (const maxToBuy of limits) {
          fruit = rankRecipes(recipes, {
            ...context,
            mealType: 'Snack',
            meals,
            band: null,
            maxToBuy
          }).items.filter((item) => !usedRecipes.has(item.RecipeId) && isFruitSnack(item)
            && num(item.Calories) >= 50 && num(item.Calories) <= deficit + 40);
          if (fruit.length) break;
        }
        fruit.sort((a, b) => Math.abs(num(a.Calories) - deficit) - Math.abs(num(b.Calories) - deficit));
        const picked = fruit[0] || null;
        if (picked) {
          const slot = mealSlot('Snack', meals, context, { picked, alternatives: fruit.slice(1, 8) });
          slot.targetCalories = Math.round(num(picked.Calories));
          take(slot.picked);
          dayMeals.push(slot);
        }
      }
    }
    proteinHistory.push(todayProteins);
    plan.push({ day, date: addDaysISO(start, day - 1), meals: dayMeals });
  }
  return plan;
}

function buildDayMenu(recipes, context, selected) {
  return buildWeekMenu(recipes, context, selected, 1)[0].meals;
}

/**
 * КБЖУ строки состава.
 * г и мл считаются на 100 г/мл.
 * шт — значение *Per100g хранится как пищевая ценность одной штуки (яйцо, а не «100 яиц»).
 */
function nutritionFromIngredients(lines, servings) {
  let calories = 0;
  let proteins = 0;
  let fats = 0;
  let carbs = 0;
  for (const line of lines || []) {
    const quantity = num(line.quantity ?? line.Quantity);
    const unit = String(line.unit || line.Unit || '').trim().toLowerCase();
    const factor = unit === 'шт' || unit === 'pcs' ? quantity : quantity / 100;
    calories += num(line.CaloriesPer100g ?? line.caloriesPer100g) * factor;
    proteins += num(line.ProteinsPer100g ?? line.proteinsPer100g) * factor;
    fats += num(line.FatsPer100g ?? line.fatsPer100g) * factor;
    carbs += num(line.CarbsPer100g ?? line.carbsPer100g) * factor;
  }
  const portion = Math.max(1, num(servings) || 1);
  return {
    calories: round2(calories / portion),
    proteins: round2(proteins / portion),
    fats: round2(fats / portion),
    carbs: round2(carbs / portion)
  };
}

function scaleQuantity(quantity, recipeServings, people) {
  const base = Math.max(1, num(recipeServings) || 1);
  const count = Math.max(1, num(people) || 1);
  return round2(num(quantity) * count / base);
}

module.exports = {
  MEAL_ORDER,
  DEFAULT_MEALS,
  MEAL_CATEGORIES,
  MEAL_LABELS,
  normalizeMeals,
  sharesFor,
  calcBmr,
  activityFactor,
  dailyCalories,
  resolveDailyCalories,
  mealTargetCalories,
  categoryFitsMeal,
  rankRecipes,
  withBrowseAddons,
  browseMeals,
  mainIngredientId,
  buildDayMenu,
  buildWeekMenu,
  nutritionFromIngredients,
  scaleQuantity,
  todayISO,
  addDaysISO
};
