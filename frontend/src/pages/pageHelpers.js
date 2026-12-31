export function messageClass(msg) {
  if (!msg) return '';
  const text = String(msg).toLowerCase().trim();
  if (text.startsWith('ошибка')) return 'message-error';
  const errHints = ['не удалось', 'ошибк', 'нельзя', 'failed', 'невер', 'укажите', 'некоррект', 'уже'];
  if (errHints.some((hint) => text.includes(hint))) return 'message-error';
  return 'message-ok';
}

export function formatNum(value) {
  if (value == null || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(n);
}

export function dateInputValue(value) {
  const match = String(value || '').match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

export function localISODate(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + Number(offsetDays || 0));
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function dateKeyFromValue(value) {
  const iso = dateInputValue(value);
  if (iso) return iso;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function formatDayShort(value) {
  const key = dateKeyFromValue(value);
  if (!key) return '';
  const [, month, day] = key.split('-');
  return `${day}.${month}`;
}

export function ageFromBirth(value) {
  const text = dateInputValue(value);
  if (!text) return null;
  const born = new Date(`${text}T00:00:00`);
  if (Number.isNaN(born.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - born.getFullYear();
  const month = today.getMonth() - born.getMonth();
  if (month < 0 || (month === 0 && today.getDate() < born.getDate())) age -= 1;
  return age;
}

export function mealFromCategory(name) {
  const text = String(name || '').toLowerCase();
  if (text.includes('завтрак')) return 'Breakfast';
  if (text.includes('перекус')) return 'Snack';
  if (text.includes('выпеч')) return 'Baking';
  if (text.includes('десерт')) return 'Dessert';
  if (text.includes('обед') || text.includes('суп') || text.includes('салат')) return 'Lunch';
  return 'Dinner';
}

export function recipeIdsFromMenus(menus) {
  const ids = [];
  (menus || []).forEach((menu) => (menu.items || []).forEach((item) => ids.push(item.RecipeId)));
  return [...new Set(ids)];
}

// Подпись у строки истории: салат или суп в обеде/ужине — это дополнение, остальное — сам приём
export function mealItemLabel(mealLabel, mealType, categoryName) {
  const category = String(categoryName || '').toLowerCase();
  const isAddon = category.includes('салат') || category.includes('суп');
  if (!isAddon) return mealLabel;
  if (mealType === 'Lunch') return 'Дополнение к обеду';
  if (mealType === 'Dinner') return 'Дополнение к ужину';
  return mealLabel;
}

export function instructionSteps(value) {
  const text = String(value || '').trim();
  if (!text) return [];
  const numbered = text
    .split(/\s*(?=\d+\.\s)/)
    .map((part) => part.replace(/^\d+\.\s*/, '').trim())
    .filter(Boolean);
  if (numbered.length > 1) return numbered;
  return text
    .split(/\n+/)
    .map((part) => part.replace(/^\d+\.\s*/, '').trim())
    .filter(Boolean);
}

export function formatWhen(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('ru-RU');
}

export function formatDayLabel(value) {
  const key = dateKeyFromValue(value);
  if (!key) return '';
  const [year, month, day] = key.split('-');
  return `${day}.${month}.${year}`;
}

const MEAL_RANK = {
  Breakfast: 1,
  Lunch: 2,
  Dinner: 3,
  Snack: 4,
  Baking: 5,
  Dessert: 6
};

function addDateKey(key, days) {
  if (!key) return key;
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day + Number(days || 0));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function createdMs(menu) {
  const time = new Date(menu?.CreatedAt).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function sameSaveBurst(left, right) {
  return Math.abs(createdMs(left) - createdMs(right)) <= 30000;
}

export function groupMenusByDay(rows) {
  const sorted = [...(rows || [])].sort((a, b) => Number(a.MenuId) - Number(b.MenuId));
  const packed = [];
  let current = null;
  for (const menu of sorted) {
    const planned = dateKeyFromValue(menu.PlannedDate);
    const created = dateKeyFromValue(menu.CreatedAt) || planned;
    const splitByPlan = Boolean(planned && current?.planned && planned !== current.planned);
    const splitByType = Boolean(current && current.types.has(menu.MealType));
    if (!current || splitByPlan || splitByType) {
      let dateKey = planned || created;
      if (current && splitByType && !planned && sameSaveBurst(menu, current.menus[current.menus.length - 1])) {
        dateKey = addDateKey(current.dateKey, 1);
      }
      current = { dateKey, planned: planned || '', types: new Set(), menus: [] };
      packed.push(current);
    }
    current.types.add(menu.MealType);
    current.menus.push(menu);
  }
  const merged = [];
  for (const day of packed) {
    const prev = merged[merged.length - 1];
    const overlap = prev && [...day.types].some((type) => prev.types.has(type));
    const burst = prev && sameSaveBurst(day.menus[0], prev.menus[prev.menus.length - 1]);
    if (prev && burst && !overlap && !day.planned) {
      day.menus.forEach((menu) => {
        prev.menus.push(menu);
        prev.types.add(menu.MealType);
      });
    } else {
      merged.push(day);
    }
  }
  for (const day of merged) {
    day.menus.sort((a, b) => (MEAL_RANK[a.MealType] || 99) - (MEAL_RANK[b.MealType] || 99) || Number(a.MenuId) - Number(b.MenuId));
  }
  return merged.reverse();
}

export function shoppingStorageKey(userId) {
  return userId ? `ration-shopping-${userId}` : '';
}

export function readShoppingList(userId) {
  const key = shoppingStorageKey(userId);
  if (!key) return null;
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch (error) {
    return null;
  }
}

export function writeShoppingList(userId, payload) {
  const key = shoppingStorageKey(userId);
  if (!key) return;
  localStorage.setItem(key, JSON.stringify({
    have: payload.have || [],
    buy: payload.buy || [],
    savedAt: new Date().toISOString()
  }));
}

export function downloadTextFile(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const SHOP_STAPLES = new Set(['вода', 'соль', 'оливковое масло', 'масло сливочное']);

export function splitShopping(days, pantryIds, pantryQty) {
  const owned = new Set((pantryIds || []).map(Number));
  const stock = pantryQty || {};
  const need = new Map();
  for (const day of days || []) {
    for (const meal of day.meals || []) {
      const dishes = [meal.picked, ...(meal.extras || [])].filter(Boolean);
      for (const dish of dishes) {
        for (const line of dish.ingredients || []) {
          const id = Number(line.IngredientId);
          const name = String(line.IngredientName || '');
          const key = `${id}|${line.Unit || ''}`;
          const prev = need.get(key) || {
            id,
            name,
            keyName: name.toLowerCase().replace(/ё/g, 'е'),
            quantity: 0,
            unit: line.Unit || ''
          };
          prev.quantity += Number(line.ScaledQuantity ?? line.Quantity) || 0;
          need.set(key, prev);
        }
      }
    }
  }
  const have = [];
  const buy = [];
  for (const line of need.values()) {
    const round = Math.round(line.quantity * 100) / 100;
    if (SHOP_STAPLES.has(line.keyName)) {
      have.push({ name: line.name, quantity: round, unit: line.unit });
      continue;
    }
    const known = Object.prototype.hasOwnProperty.call(stock, line.id) || Object.prototype.hasOwnProperty.call(stock, String(line.id));
    const atHome = known ? Number(stock[line.id] ?? stock[String(line.id)]) : null;
    if (owned.has(line.id) && (atHome == null || !Number.isFinite(atHome))) {
      have.push({ name: line.name, quantity: round, unit: line.unit });
      continue;
    }
    if (owned.has(line.id) && atHome > 0) {
      const covered = Math.min(round, atHome);
      const rest = Math.round((round - covered) * 100) / 100;
      if (covered > 0) have.push({ name: line.name, quantity: Math.round(covered * 100) / 100, unit: line.unit });
      if (rest > 0) buy.push({ name: line.name, quantity: rest, unit: line.unit });
      continue;
    }
    buy.push({ name: line.name, quantity: round, unit: line.unit });
  }
  return { have, buy };
}

export function shoppingListFileText(lists) {
  const line = (title, rows) => `${title}\n${rows.length ? rows.map((row) => `${row.name} — ${formatNum(row.quantity)} ${row.unit}`).join('\n') : 'пусто'}`;
  return `${line('Уже есть', lists.have || [])}\n\n${line('Нужно купить', lists.buy || [])}\n`;
}

export function proteinTags(item) {
  const names = [
    ...(item.ingredients || []).map((line) => line.IngredientName),
    ...(item.ingredientNames || []),
    item.Title
  ].map((value) => String(value || '').toLowerCase().replace(/ё/g, 'е')).join(' ');
  return ['свинин', 'куриц', 'индейк', 'говядин', 'лосос', 'треск', 'кревет', 'тофу'].filter((tag) => names.includes(tag));
}

// Санитарный фильтр состава: показываем только осмысленную кириллицу, иначе пустое
// поле с плейсхолдером «впишите вручную». Зеркалит проверку в backend labelOcr.js.
export function compositionLooksValid(text) {
  const str = String(text || '');
  if (!str.trim()) return false;
  const cyrWords = str.match(/[а-яё]{3,}/gi) || [];
  if (cyrWords.length < 3) return false;
  const latinWords = str.match(/[a-z]{3,}/gi) || [];
  if (latinWords.length >= 2) return false;
  const all = str.replace(/[^a-zа-яё0-9]/gi, '');
  if (!all) return false;
  const foreign = str.replace(/[^a-z0-9]/gi, '').length;
  return foreign / all.length <= 0.3;
}
