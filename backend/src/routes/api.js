const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { getPool, sql } = require('../config/db');
const { ROLES } = require('../constants/roles');
const {
  authenticate,
  optionalAuthenticate,
  clientOnly,
  adminOnly,
  clientOrAdmin
} = require('../middleware/auth');
const { validateFullNameRu, isValidEmail } = require('../utils/validation');
const {
  MEAL_LABELS,
  normalizeMeals,
  mealTargetCalories,
  resolveDailyCalories,
  rankRecipes,
  withBrowseAddons,
  browseMeals,
  buildWeekMenu,
  nutritionFromIngredients,
  scaleQuantity,
  todayISO
} = require('../services/recipeMatch');
const { interpretAllergyText, noteToTerms, termsToNote } = require('../services/allergyText');
const { checkText } = require('../services/textModeration');
const { readLabel, typeNameOf, nameLookupKeys, isReadableName, compositionLooksValid } = require('../services/labelOcr');
const { refineLabelWithGroq } = require('../services/labelAi');

const router = express.Router();
const uploadsDir = path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const asked = String(req.query.folder || '');
    const folder = ['users', 'recipes', 'pantry'].includes(asked) ? asked : 'recipes';
    const dest = path.join(uploadsDir, folder);
    fs.mkdirSync(dest, { recursive: true });
    cb(null, dest);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}-${Math.floor(Math.random() * 1000000)}${safeExt}`);
  }
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function canSeeFull(req) {
  return req.user && (req.user.roleId === ROLES.CLIENT || req.user.roleId === ROLES.ADMIN);
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asBool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const text = String(value).trim().toLowerCase();
  return text === '1' || text === 'true' || text === 'yes' || text === 'да';
}

function idList(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0))];
}

function signUser(user) {
  return jwt.sign(
    { userId: user.UserId, roleId: user.RoleId, email: user.Email },
    process.env.JWT_SECRET || 'secret_key',
    { expiresIn: '24h' }
  );
}

function presentRecipe(row, full) {
  const card = {
    RecipeId: row.RecipeId,
    Title: row.Title,
    Description: row.Description,
    CategoryId: row.CategoryId,
    CategoryName: row.CategoryName,
    Servings: row.Servings,
    CookTimeMinutes: row.CookTimeMinutes,
    ImagePath: row.ImagePath,
    IsUserRecipe: Number(row.IsUserRecipe) || 0
  };
  if (!full) {
    card.ingredientNames = [...new Set((row.ingredients || []).map((item) => item.IngredientName))];
    return card;
  }
  return {
    ...card,
    Instructions: row.Instructions,
    Calories: num(row.Calories),
    Proteins: num(row.Proteins),
    Fats: num(row.Fats),
    Carbs: num(row.Carbs),
    ingredients: row.ingredients || []
  };
}

async function loadIngredientMeta(pool) {
  const allergens = await pool.request().query(`
    SELECT ia.IngredientId, ia.AllergenId, a.AllergenName
    FROM IngredientAllergens ia
    INNER JOIN Allergens a ON a.AllergenId = ia.AllergenId
  `);
  const byIngredient = new Map();
  for (const row of allergens.recordset) {
    if (!byIngredient.has(row.IngredientId)) byIngredient.set(row.IngredientId, []);
    byIngredient.get(row.IngredientId).push(row);
  }
  return byIngredient;
}

async function attachIngredients(pool, recipes) {
  if (!recipes.length) return recipes;
  const meta = await loadIngredientMeta(pool);
  const lines = await pool.request().query(`
    SELECT ri.RecipeId, ri.RecipeIngredientId, ri.IngredientId, ri.Quantity, ri.Unit,
           i.IngredientName, i.CaloriesPer100g, i.ProteinsPer100g, i.FatsPer100g, i.CarbsPer100g,
           i.IsVegan, i.IsVegetarian, i.IsGlutenFree, i.IsSugarFree
    FROM RecipeIngredients ri
    INNER JOIN Ingredients i ON i.IngredientId = ri.IngredientId
  `);
  const byRecipe = new Map();
  for (const line of lines.recordset) {
    const allergens = meta.get(line.IngredientId) || [];
    const item = {
      ...line,
      allergenIds: allergens.map((row) => row.AllergenId),
      allergenNames: allergens.map((row) => row.AllergenName)
    };
    if (!byRecipe.has(line.RecipeId)) byRecipe.set(line.RecipeId, []);
    byRecipe.get(line.RecipeId).push(item);
  }
  for (const recipe of recipes) {
    recipe.ingredients = byRecipe.get(recipe.RecipeId) || [];
  }
  return recipes;
}

async function fetchRecipes(pool, { recipeId, q, categoryId, ingredient } = {}) {
  const request = pool.request();
  const where = [];
  if (recipeId) {
    request.input('recipeId', sql.Int, recipeId);
    where.push('r.RecipeId = @recipeId');
  }
  if (q) {
    request.input('q', sql.NVarChar, `%${q}%`);
    where.push('(r.Title LIKE @q OR r.Description LIKE @q)');
  }
  if (Array.isArray(categoryId) && categoryId.length) {
    request.input('categoryIds', sql.VarChar(100), categoryId.join(','));
    where.push('r.CategoryId IN (SELECT CAST(value AS INT) FROM STRING_SPLIT(@categoryIds, N\',\'))');
  } else if (categoryId) {
    request.input('categoryId', sql.Int, categoryId);
    where.push('r.CategoryId = @categoryId');
  }
  if (ingredient) {
    request.input('ingredient', sql.NVarChar, `%${ingredient}%`);
    where.push(`EXISTS (
      SELECT 1 FROM RecipeIngredients ri
      INNER JOIN Ingredients i ON i.IngredientId = ri.IngredientId
      WHERE ri.RecipeId = r.RecipeId AND i.IngredientName LIKE @ingredient
    )`);
  }
  const result = await request.query(`
    SELECT r.RecipeId, r.Title, r.Description, r.Instructions, r.CategoryId, c.CategoryName,
           r.Servings, r.CookTimeMinutes, r.Calories, r.Proteins, r.Fats, r.Carbs, r.ImagePath, r.CreatedAt,
           CASE WHEN EXISTS (
             SELECT 1 FROM UserRecipes ur
             WHERE ur.PublishedRecipeId = r.RecipeId AND ur.Status = N'published'
           ) THEN 1 ELSE 0 END AS IsUserRecipe
    FROM Recipes r
    INNER JOIN Categories c ON c.CategoryId = r.CategoryId
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY c.SortOrder, r.Title
  `);
  return attachIngredients(pool, result.recordset);
}

async function loadUserContext(pool, userId) {
  const profile = await pool.request().input('userId', sql.Int, userId).query(`
    SELECT p.WeightKg, p.HeightCm, p.Age, p.Gender, p.ActivityLevel, p.GoalId, p.AllergyNote, g.GoalName
    FROM UserProfiles p
    LEFT JOIN Goals g ON g.GoalId = p.GoalId
    WHERE p.UserId = @userId
  `);
  const allergens = await pool.request().input('userId', sql.Int, userId).query(`
    SELECT ua.AllergenId, a.AllergenName
    FROM UserAllergens ua
    INNER JOIN Allergens a ON a.AllergenId = ua.AllergenId
    WHERE ua.UserId = @userId
  `);
  const restrictions = await pool.request().input('userId', sql.Int, userId).query(`
    SELECT r.RestrictionId, r.RestrictionName
    FROM UserRestrictions ur
    INNER JOIN DietaryRestrictions r ON r.RestrictionId = ur.RestrictionId
    WHERE ur.UserId = @userId
  `);
  const preferences = await pool.request().input('userId', sql.Int, userId).query(`
    SELECT IngredientId, PreferenceType FROM UserPreferences WHERE UserId = @userId
  `);
  const row = profile.recordset[0] || {};
  const goalName = row.GoalName || null;
  const calories = resolveDailyCalories({
    weightKg: row.WeightKg,
    heightCm: row.HeightCm,
    age: row.Age,
    gender: row.Gender,
    activityLevel: row.ActivityLevel,
    goalName
  });
  return {
    profile: row,
    bmr: calories.bmr,
    goalName,
    dailyKcal: calories.dailyKcal,
    calorieSource: calories.source,
    user: {
      allergenIds: allergens.recordset.map((item) => item.AllergenId),
      allergenNames: allergens.recordset.map((item) => item.AllergenName),
      restrictionIds: restrictions.recordset.map((item) => item.RestrictionId),
      restrictionNames: restrictions.recordset.map((item) => item.RestrictionName),
      likeIds: preferences.recordset.filter((item) => item.PreferenceType === 'Like').map((item) => item.IngredientId),
      dislikeIds: preferences.recordset.filter((item) => item.PreferenceType === 'Dislike').map((item) => item.IngredientId),
      customTerms: noteToTerms(row.AllergyNote),
      pantryIds: [],
      pantryQty: {}
    }
  };
}

const schemaFlags = { ready: false, plannedDate: false, pantryQty: false, pantryCard: false };

async function inspectClientSchema(pool) {
  if (schemaFlags.ready) return schemaFlags;
  const cols = await pool.request().query(`
    SELECT TABLE_NAME, COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'dbo'
      AND TABLE_NAME IN (N'MenuHistory', N'UserPantry')
      AND COLUMN_NAME IN (N'PlannedDate', N'Quantity', N'ManufacturedAt', N'ExpiresAt', N'Notes')
  `);
  const has = (table, column) => cols.recordset.some((row) => row.TABLE_NAME === table && row.COLUMN_NAME === column);
  schemaFlags.plannedDate = has('MenuHistory', 'PlannedDate');
  schemaFlags.pantryQty = has('UserPantry', 'Quantity');
  schemaFlags.pantryCard = has('UserPantry', 'ManufacturedAt') && has('UserPantry', 'ExpiresAt') && has('UserPantry', 'Notes');
  schemaFlags.ready = true;
  return schemaFlags;
}

function sqlDateOrNull(value) {
  const text = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

async function loadPantry(pool, userId) {
  const flags = await inspectClientSchema(pool);
  const select = flags.pantryCard
    ? `SELECT p.IngredientId, p.Quantity, p.ManufacturedAt, p.ExpiresAt, p.Notes, i.IngredientName
       FROM UserPantry p
       INNER JOIN Ingredients i ON i.IngredientId = p.IngredientId
       WHERE p.UserId = @userId`
    : flags.pantryQty
      ? `SELECT p.IngredientId, p.Quantity, i.IngredientName
         FROM UserPantry p
         INNER JOIN Ingredients i ON i.IngredientId = p.IngredientId
         WHERE p.UserId = @userId`
      : `SELECT p.IngredientId, i.IngredientName
         FROM UserPantry p
         INNER JOIN Ingredients i ON i.IngredientId = p.IngredientId
         WHERE p.UserId = @userId`;
  const pantry = await pool.request().input('userId', sql.Int, userId).query(select);
  const pantryQty = {};
  for (const row of pantry.recordset) {
    if (row.Quantity != null && Number(row.Quantity) > 0) pantryQty[row.IngredientId] = Number(row.Quantity);
  }
  return {
    pantryIds: pantry.recordset.map((item) => item.IngredientId),
    pantryQty,
    rows: pantry.recordset
  };
}

async function loadPantryIds(pool, userId) {
  return (await loadPantry(pool, userId)).pantryIds;
}

function applyPantryToContext(context, pantry) {
  context.user.pantryIds = pantry.pantryIds;
  context.user.pantryQty = pantry.pantryQty;
  // Просрочка в запасах: подбор не блокируем, генератор вешает мягкое предупреждение
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  context.user.expiredPantry = (pantry.rows || [])
    .filter((row) => {
      if (row.ExpiresAt == null) return false;
      const date = new Date(row.ExpiresAt);
      return !Number.isNaN(date.getTime()) && date < today;
    })
    .map((row) => ({ id: row.IngredientId, name: row.IngredientName || '' }));
}

async function replacePantry(pool, userId, items) {
  const flags = await inspectClientSchema(pool);
  const rows = (items || []).map((item) => {
    if (item && typeof item === 'object') {
      return {
        id: Number(item.ingredientId ?? item.IngredientId),
        qty: Number(item.quantity ?? item.Quantity),
        manufacturedAt: sqlDateOrNull(item.manufacturedAt ?? item.ManufacturedAt),
        expiresAt: sqlDateOrNull(item.expiresAt ?? item.ExpiresAt),
        notes: String(item.notes ?? item.Notes ?? '').trim().slice(0, 300) || null,
        typeId: Number(item.typeId ?? item.TypeId)
      };
    }
    return { id: Number(item), qty: null, manufacturedAt: null, expiresAt: null, notes: null, typeId: null };
  }).filter((row) => Number.isInteger(row.id) && row.id > 0);
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    await new sql.Request(tx).input('userId', sql.Int, userId).query('DELETE FROM UserPantry WHERE UserId = @userId');
    for (const row of rows) {
      const qty = Number.isFinite(row.qty) && row.qty > 0 ? row.qty : null;
      const request = new sql.Request(tx)
        .input('userId', sql.Int, userId)
        .input('refId', sql.Int, row.id);
      if (flags.pantryCard) {
        await request
          .input('qty', sql.Decimal(9, 2), qty)
          .input('made', sql.Date, row.manufacturedAt)
          .input('expires', sql.Date, row.expiresAt)
          .input('notes', sql.NVarChar(300), row.notes)
          .query(`INSERT INTO UserPantry (UserId, IngredientId, Quantity, ManufacturedAt, ExpiresAt, Notes)
                  VALUES (@userId, @refId, @qty, @made, @expires, @notes)`);
      } else if (flags.pantryQty) {
        await request
          .input('qty', sql.Decimal(9, 2), qty)
          .query('INSERT INTO UserPantry (UserId, IngredientId, Quantity) VALUES (@userId, @refId, @qty)');
      } else {
        await request.query('INSERT INTO UserPantry (UserId, IngredientId) VALUES (@userId, @refId)');
      }
      if (Number.isInteger(row.typeId) && row.typeId > 0) {
        await new sql.Request(tx)
          .input('refId', sql.Int, row.id)
          .input('typeId', sql.Int, row.typeId)
          .query(`UPDATE Ingredients
                  SET TypeId = @typeId
                  WHERE IngredientId = @refId
                    AND EXISTS (SELECT 1 FROM IngredientTypes WHERE TypeId = @typeId)`);
      }
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

function pantryModeFromBody(body) {
  const mode = String((body || {}).pantryMode || 'off');
  if (mode === 'soft' || mode === 'hard') return mode;
  return 'off';
}

function withScaledIngredients(recipe, people) {
  return {
    ...presentRecipe(recipe, true),
    score: recipe.score,
    calorieFit: recipe.calorieFit,
    perPersonCalories: recipe.perPersonCalories,
    targetCalories: recipe.targetCalories,
    ingredients: (recipe.ingredients || []).map((item) => ({
      ...item,
      ScaledQuantity: scaleQuantity(item.Quantity, recipe.Servings, people)
    })),
    toBuy: recipe.toBuy || [],
    warnings: recipe.warnings || []
  };
}

async function replaceLinks(pool, userId, table, column, ids) {
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    await new sql.Request(tx).input('userId', sql.Int, userId).query(`DELETE FROM ${table} WHERE UserId = @userId`);
    for (const id of ids) {
      await new sql.Request(tx)
        .input('userId', sql.Int, userId)
        .input('refId', sql.Int, id)
        .query(`INSERT INTO ${table} (UserId, ${column}) VALUES (@userId, @refId)`);
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

async function saveMenu(pool, userId, mealType, servings, recipeIds, plannedDate) {
  const flags = await inspectClientSchema(pool);
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const request = new sql.Request(tx)
      .input('userId', sql.Int, userId)
      .input('mealType', sql.NVarChar(20), mealType)
      .input('servings', sql.Int, servings);
    const inserted = flags.plannedDate
      ? await request
        .input('plannedDate', sql.Date, plannedDate ? todayISO(plannedDate) : null)
        .query(`
          INSERT INTO MenuHistory (UserId, MealType, Servings, PlannedDate)
          OUTPUT INSERTED.MenuId
          VALUES (@userId, @mealType, @servings, @plannedDate)
        `)
      : await request.query(`
          INSERT INTO MenuHistory (UserId, MealType, Servings)
          OUTPUT INSERTED.MenuId
          VALUES (@userId, @mealType, @servings)
        `);
    const menuId = inserted.recordset[0].MenuId;
    for (const recipeId of recipeIds) {
      await new sql.Request(tx)
        .input('menuId', sql.Int, menuId)
        .input('recipeId', sql.Int, recipeId)
        .query('INSERT INTO MenuItems (MenuId, RecipeId) VALUES (@menuId, @recipeId)');
    }
    await tx.commit();
    return menuId;
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

const APP_INFO = {
  name: 'Подбор рецептов',
  description: 'Веб-приложение для подбора рецептов и планирования питания с учётом аллергенов, ограничений, цели и КБЖУ.',
  roles: ['Гость', 'Пользователь', 'Администратор'],
  rules: [
    'Гость видит каталог и краткую справку о блюде',
    'Пользователь настраивает профиль и получает подбор на завтрак, обед и ужин',
    'Аллергены считаются по ингредиентам, а не вручную у каждого рецепта',
    'Администратор ведёт справочники продуктов, рецептов, категорий, аллергенов, ограничений и целей'
  ]
};

router.get('/health', (req, res) => {
  res.json({ status: 'OK', service: 'RecipePlanner' });
});

router.get('/health/db', asyncRoute(async (req, res) => {
  const pool = await getPool();
  await pool.request().query('SELECT 1 AS ok');
  res.json({ status: 'OK', database: process.env.DB_DATABASE || 'PRIMERSRecipePlannerDB' });
}));

router.get('/public/app-info', (req, res) => {
  res.json(APP_INFO);
});

router.get('/meta/roles', (req, res) => {
  res.json(ROLES);
});

router.get('/public/categories', asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query('SELECT CategoryId, CategoryName, SortOrder FROM Categories ORDER BY SortOrder, CategoryName');
  res.json(result.recordset);
}));

router.get('/public/recipes', optionalAuthenticate, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const categoryId = num(req.query.categoryId);
  let categoryFilter = categoryId || null;
  if (categoryId) {
    // Фильтр «Обед» — как в генераторе меню: обед плюс супы и салаты
    const categories = await pool.request().query('SELECT CategoryId, CategoryName FROM Categories');
    const chosen = categories.recordset.find((row) => row.CategoryId === categoryId);
    const name = String(chosen?.CategoryName || '').trim().toLowerCase();
    if (name === 'обед') {
      categoryFilter = categories.recordset
        .filter((row) => ['обед', 'суп', 'салат'].some((part) => String(row.CategoryName || '').trim().toLowerCase().includes(part)))
        .map((row) => row.CategoryId);
    }
  }
  const recipes = await fetchRecipes(pool, {
    q: String(req.query.q || '').trim(),
    categoryId: categoryFilter,
    ingredient: String(req.query.ingredient || '').trim()
  });
  const full = canSeeFull(req);
  res.json(recipes.map((recipe) => presentRecipe(recipe, full)));
}));

router.get('/public/recipes/:id', optionalAuthenticate, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const recipes = await fetchRecipes(pool, { recipeId: Number(req.params.id) });
  if (!recipes[0]) return res.status(404).json({ error: 'Рецепт не найден' });
  res.json(presentRecipe(recipes[0], canSeeFull(req)));
}));

// Журнал поисков для статистики админа (п. 3.2.12): гость пишет без UserId,
// пользователь — со своим. Один источник пишет не чаще раза в 10 секунд,
// чтобы не забивать таблицу каждым нажатием клавиши (in-memory, без внешних зависимостей).
const SEARCH_LOG_THROTTLE_MS = 10 * 1000;
const searchLogLastAt = new Map();

router.post('/public/search-log', optionalAuthenticate, asyncRoute(async (req, res) => {
  const query = String((req.body || {}).query || '').replace(/\s+/g, ' ').trim();
  if (query.length < 2) return res.status(400).json({ error: 'Пустой или слишком короткий запрос' });
  const now = Date.now();
  const key = req.user ? `u:${req.user.userId}` : `ip:${req.ip}`;
  if (now - (searchLogLastAt.get(key) || 0) < SEARCH_LOG_THROTTLE_MS) {
    return res.json({ logged: false, reason: 'throttled' });
  }
  searchLogLastAt.set(key, now);
  if (searchLogLastAt.size > 5000) {
    for (const [mapKey, at] of searchLogLastAt) {
      if (now - at >= SEARCH_LOG_THROTTLE_MS) searchLogLastAt.delete(mapKey);
    }
  }
  const pool = await getPool();
  await pool.request()
    .input('userId', sql.Int, req.user ? req.user.userId : null)
    .input('query', sql.NVarChar(200), query.slice(0, 200))
    .query('INSERT INTO SearchLog (UserId, Query) VALUES (@userId, @query)');
  res.status(201).json({ logged: true });
}));

router.post('/auth/register', asyncRoute(async (req, res) => {
  const { email, password, fullName } = req.body || {};
  if (!email || !password || !fullName) {
    return res.status(400).json({ error: 'Укажите email, пароль и ФИО' });
  }
  if (!isValidEmail(email)) return res.status(400).json({ error: 'Некорректный email' });
  if (String(password).length < 6) return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
  const name = validateFullNameRu(fullName);
  if (!name.ok) return res.status(400).json({ error: name.error });

  const pool = await getPool();
  const existing = await pool.request().input('email', sql.NVarChar, String(email).trim())
    .query('SELECT UserId FROM Users WHERE Email = @email');
  if (existing.recordset.length) return res.status(409).json({ error: 'Пользователь с таким email уже зарегистрирован' });

  const hash = await bcrypt.hash(password, 10);
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const inserted = await new sql.Request(tx)
      .input('email', sql.NVarChar, String(email).trim())
      .input('passwordHash', sql.NVarChar, hash)
      .input('fullName', sql.NVarChar, name.value)
      .query(`
        INSERT INTO Users (Email, PasswordHash, FullName, RoleId, IsActive)
        OUTPUT INSERTED.UserId
        VALUES (@email, @passwordHash, @fullName, 2, 1)
      `);
    await new sql.Request(tx)
      .input('userId', sql.Int, inserted.recordset[0].UserId)
      .query('INSERT INTO UserProfiles (UserId) VALUES (@userId)');
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }
  res.status(201).json({ message: 'Регистрация выполнена успешно' });
}));

router.post('/auth/login', asyncRoute(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Укажите email и пароль' });
  const pool = await getPool();
  const result = await pool.request().input('email', sql.NVarChar, String(email).trim())
    .query('SELECT UserId, Email, PasswordHash, FullName, RoleId, IsActive FROM Users WHERE Email = @email');
  const user = result.recordset[0];
  if (!user || !user.IsActive) return res.status(401).json({ error: 'Неверный email или пароль' });
  const valid = await bcrypt.compare(password, user.PasswordHash);
  if (!valid) return res.status(401).json({ error: 'Неверный email или пароль' });
  res.json({
    token: signUser(user),
    user: { id: user.UserId, email: user.Email, fullName: user.FullName, roleId: user.RoleId }
  });
}));

router.get('/auth/me', authenticate, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().input('userId', sql.Int, req.user.userId).query(`
    SELECT u.UserId, u.Email, u.FullName, u.RoleId, u.IsActive, u.CreatedAt,
           p.WeightKg, p.HeightCm, p.Age, p.BirthDate, p.Gender, p.ActivityLevel, p.GoalId, g.GoalName
    FROM Users u
    LEFT JOIN UserProfiles p ON p.UserId = u.UserId
    LEFT JOIN Goals g ON g.GoalId = p.GoalId
    WHERE u.UserId = @userId
  `);
  if (!result.recordset[0]) return res.status(404).json({ error: 'Пользователь не найден' });
  res.json(result.recordset[0]);
}));

router.get('/meta/goals', asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query('SELECT GoalId, GoalName, Description FROM Goals ORDER BY GoalId');
  res.json(result.recordset);
}));

router.get('/meta/allergens', asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query('SELECT AllergenId, AllergenName, Description FROM Allergens ORDER BY AllergenName');
  res.json(result.recordset);
}));

router.get('/meta/restrictions', asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query('SELECT RestrictionId, RestrictionName, Description FROM DietaryRestrictions ORDER BY RestrictionName');
  res.json(result.recordset);
}));

router.get('/meta/ingredient-types', asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query('SELECT TypeId, TypeName FROM IngredientTypes ORDER BY TypeId');
  res.json(result.recordset);
}));

router.get('/meta/ingredients', asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT i.IngredientId, i.IngredientName, i.Unit, i.CaloriesPer100g, i.ProteinsPer100g, i.FatsPer100g, i.CarbsPer100g,
           i.IsVegan, i.IsVegetarian, i.IsGlutenFree, i.IsSugarFree, i.TypeId, t.TypeName
    FROM Ingredients i
    LEFT JOIN IngredientTypes t ON t.TypeId = i.TypeId
    WHERE i.IsActive = 1
    ORDER BY i.IngredientName
  `);
  res.json(result.recordset);
}));

router.put('/client/profile', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);
  const updatesAccount = has('fullName') || has('email') || has('password');
  const updatesBody = ['weightKg', 'heightCm', 'age', 'birthDate', 'gender', 'activityLevel', 'goalId'].some(has);
  if (!updatesAccount && !updatesBody) return res.status(400).json({ error: 'Нет данных для сохранения' });

  let name = null;
  if (has('fullName')) {
    name = validateFullNameRu(body.fullName);
    if (!name.ok) return res.status(400).json({ error: name.error });
  }
  if (has('email') && body.email && !isValidEmail(body.email)) return res.status(400).json({ error: 'Некорректный email' });
  if (body.password && String(body.password).length < 6) {
    return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
  }
  const weight = !has('weightKg') || body.weightKg === '' || body.weightKg == null ? null : num(body.weightKg);
  const height = !has('heightCm') || body.heightCm === '' || body.heightCm == null ? null : num(body.heightCm);
  const birthDate = !has('birthDate') || body.birthDate === '' || body.birthDate == null
    ? null
    : String(body.birthDate).slice(0, 10);
  let age = !has('age') || body.age === '' || body.age == null ? null : num(body.age);
  if (birthDate) {
    const born = new Date(`${birthDate}T00:00:00`);
    if (Number.isNaN(born.getTime())) return res.status(400).json({ error: 'Укажите дату рождения' });
    const today = new Date();
    age = today.getFullYear() - born.getFullYear();
    const month = today.getMonth() - born.getMonth();
    if (month < 0 || (month === 0 && today.getDate() < born.getDate())) age -= 1;
  }
  if (weight != null && (weight < 20 || weight > 400)) return res.status(400).json({ error: 'Вес укажите в диапазоне 20–400 кг' });
  if (height != null && (height < 50 || height > 250)) return res.status(400).json({ error: 'Рост укажите в диапазоне 50–250 см' });
  if (age != null && (age < 10 || age > 120)) return res.status(400).json({ error: 'Возраст укажите в диапазоне 10–120 лет' });
  const gender = body.gender ? String(body.gender) : null;
  if (gender && !['Male', 'Female'].includes(gender)) return res.status(400).json({ error: 'Пол: Male или Female' });
  const activityLevel = body.activityLevel ? String(body.activityLevel) : null;
  if (activityLevel && !['Sedentary', 'Moderate', 'Active'].includes(activityLevel)) {
    return res.status(400).json({ error: 'Активность: Sedentary, Moderate или Active' });
  }

  const pool = await getPool();
  if (body.email) {
    const dup = await pool.request()
      .input('email', sql.NVarChar, String(body.email).trim())
      .input('userId', sql.Int, req.user.userId)
      .query('SELECT UserId FROM Users WHERE Email = @email AND UserId <> @userId');
    if (dup.recordset.length) return res.status(409).json({ error: 'Email уже занят' });
  }
  if (body.goalId) {
    const goal = await pool.request().input('goalId', sql.Int, Number(body.goalId)).query('SELECT GoalId FROM Goals WHERE GoalId = @goalId');
    if (!goal.recordset[0]) return res.status(400).json({ error: 'Неизвестная цель питания' });
  }

  const passwordHash = body.password ? await bcrypt.hash(body.password, 10) : null;
  if (updatesAccount) {
    await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .input('fullName', sql.NVarChar, name ? name.value : null)
      .input('email', sql.NVarChar, has('email') && body.email ? String(body.email).trim() : null)
      .input('passwordHash', sql.NVarChar, passwordHash)
      .query(`
        UPDATE Users
        SET FullName = COALESCE(@fullName, FullName),
            Email = COALESCE(@email, Email),
            PasswordHash = COALESCE(@passwordHash, PasswordHash)
        WHERE UserId = @userId
      `);
  }
  if (!updatesBody) return res.json({ message: 'Профиль обновлён' });
  await pool.request()
    .input('userId', sql.Int, req.user.userId)
    .input('weight', sql.Decimal(5, 2), weight)
    .input('height', sql.Int, height)
    .input('age', sql.Int, age)
    .input('birthDate', sql.Date, birthDate)
    .input('gender', sql.NVarChar(10), gender)
    .input('activity', sql.NVarChar(20), activityLevel)
    .input('goalId', sql.Int, body.goalId ? Number(body.goalId) : null)
    .query(`
      IF EXISTS (SELECT 1 FROM UserProfiles WHERE UserId = @userId)
        UPDATE UserProfiles
        SET WeightKg = COALESCE(@weight, WeightKg), HeightCm = COALESCE(@height, HeightCm),
            Age = COALESCE(@age, Age), BirthDate = COALESCE(@birthDate, BirthDate),
            Gender = COALESCE(@gender, Gender), ActivityLevel = COALESCE(@activity, ActivityLevel),
            GoalId = COALESCE(@goalId, GoalId), UpdatedAt = GETDATE()
        WHERE UserId = @userId
      ELSE
        INSERT INTO UserProfiles (UserId, WeightKg, HeightCm, Age, BirthDate, Gender, ActivityLevel, GoalId)
        VALUES (@userId, @weight, @height, @age, @birthDate, @gender, @activity, @goalId)
    `);
  res.json({ message: 'Профиль обновлён' });
}));

router.post('/client/calorie-preview', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const pool = await getPool();
  let goalName = null;
  if (body.goalId) {
    const goal = await pool.request().input('goalId', sql.Int, Number(body.goalId))
      .query('SELECT GoalName FROM Goals WHERE GoalId = @goalId');
    goalName = goal.recordset[0]?.GoalName || null;
  }
  const calories = resolveDailyCalories({
    weightKg: body.weightKg,
    heightCm: body.heightCm,
    age: body.age,
    gender: body.gender,
    activityLevel: body.activityLevel,
    goalName
  });
  res.json({
    bmr: calories.bmr,
    dailyCalories: calories.dailyKcal,
    source: calories.source
  });
}));

router.post('/client/dictionary', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const kind = String((req.body || {}).kind || '');
  const name = String((req.body || {}).name || '').trim().replace(/\s+/g, ' ');
  if (!['allergen', 'restriction', 'ingredient'].includes(kind)) {
    return res.status(400).json({ error: 'Укажите тип: allergen, restriction или ingredient' });
  }
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: 'Название: от 2 до 80 символов' });
  const pool = await getPool();
  const tables = {
    allergen: { table: 'Allergens', id: 'AllergenId', name: 'AllergenName' },
    restriction: { table: 'DietaryRestrictions', id: 'RestrictionId', name: 'RestrictionName' },
    ingredient: { table: 'Ingredients', id: 'IngredientId', name: 'IngredientName' }
  };
  const meta = tables[kind];
  const existing = await pool.request()
    .input('name', sql.NVarChar, name)
    .query(`SELECT ${meta.id} AS Id FROM ${meta.table} WHERE ${meta.name} = @name`);
  if (existing.recordset[0]) {
    return res.json({ id: existing.recordset[0].Id, name, created: false });
  }
  const insert = kind === 'ingredient'
    ? `INSERT INTO Ingredients (IngredientName, Unit, IsVegan, IsVegetarian, IsGlutenFree, IsSugarFree, IsActive)
       OUTPUT INSERTED.IngredientId AS Id VALUES (@name, N'г', 0, 0, 1, 1, 1)`
    : `INSERT INTO ${meta.table} (${meta.name}) OUTPUT INSERTED.${meta.id} AS Id VALUES (@name)`;
  const created = await pool.request().input('name', sql.NVarChar, name).query(insert);
  res.status(201).json({ id: created.recordset[0].Id, name, created: true });
}));

function dateOnly(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

router.get('/client/pantry', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().input('userId', sql.Int, req.user.userId).query(`
    SELECT p.IngredientId, p.Quantity, p.ManufacturedAt, p.ExpiresAt, p.Notes,
           i.IngredientName, i.Unit, i.TypeId, i.CaloriesPer100g, i.ProteinsPer100g, i.FatsPer100g, i.CarbsPer100g,
           t.TypeName
    FROM UserPantry p
    INNER JOIN Ingredients i ON i.IngredientId = p.IngredientId
    LEFT JOIN IngredientTypes t ON t.TypeId = i.TypeId
    WHERE p.UserId = @userId
    ORDER BY t.TypeName, i.IngredientName
  `);
  res.json(result.recordset.map((row) => ({
    ...row,
    ManufacturedAt: dateOnly(row.ManufacturedAt),
    ExpiresAt: dateOnly(row.ExpiresAt)
  })));
}));

router.put('/client/pantry', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const items = (req.body || {}).items;
  if (!Array.isArray(items)) return res.status(400).json({ error: 'Нет списка запасов' });
  const pool = await getPool();
  await replacePantry(pool, req.user.userId, items);
  res.json({ message: 'Запасы сохранены' });
}));

router.get('/client/preferences', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const context = await loadUserContext(pool, req.user.userId);
  const pantry = await loadPantry(pool, req.user.userId);
  res.json({
    allergenIds: context.user.allergenIds,
    restrictionIds: context.user.restrictionIds,
    restrictionNames: context.user.restrictionNames,
    likeIds: context.user.likeIds,
    dislikeIds: context.user.dislikeIds,
    customTerms: context.user.customTerms,
    pantryIds: pantry.pantryIds,
    pantryItems: pantry.pantryIds.map((id) => ({ IngredientId: id, Quantity: pantry.pantryQty[id] ?? null }))
  });
}));

router.put('/client/preferences', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const touchesPreferences = ['allergenIds', 'restrictionIds', 'likeIds', 'dislikeIds', 'customText']
    .some((key) => Object.prototype.hasOwnProperty.call(body, key));
  const allergenIds = idList(body.allergenIds);
  const restrictionIds = idList(body.restrictionIds);
  const likeIds = idList(body.likeIds);
  const dislikeIds = idList(body.dislikeIds);
  const pool = await getPool();
  if (!touchesPreferences) {
    if (Array.isArray(body.pantryItems)) {
      await replacePantry(pool, req.user.userId, body.pantryItems);
      const pantry = await loadPantry(pool, req.user.userId);
      return res.json({ message: 'Запасы сохранены', pantryIds: pantry.pantryIds, pantryItems: body.pantryItems });
    }
    if (!Array.isArray(body.pantryIds)) return res.status(400).json({ error: 'Нечего сохранять' });
    await replacePantry(pool, req.user.userId, idList(body.pantryIds));
    return res.json({ message: 'Запасы сохранены', pantryIds: idList(body.pantryIds) });
  }
  let customTerms = noteToTerms(body.customText);
  let understood = [];
  if (String(body.customText || '').trim()) {
    const [allergenRows, ingredientRows] = await Promise.all([
      pool.request().query('SELECT AllergenId, AllergenName FROM Allergens'),
      pool.request().query('SELECT IngredientId, IngredientName FROM Ingredients WHERE IsActive = 1')
    ]);
    const parsed = interpretAllergyText(
      body.customText,
      allergenRows.recordset.map((item) => ({ id: item.AllergenId, name: item.AllergenName })),
      ingredientRows.recordset.map((item) => ({ id: item.IngredientId, name: item.IngredientName }))
    );
    allergenIds.push(...parsed.allergenIds);
    dislikeIds.push(...parsed.ingredientIds);
    customTerms = parsed.customTerms;
    understood = parsed.understood;
  }
  const unique = (items) => [...new Set(items.map((id) => Number(id)))];
  const nextAllergens = unique(allergenIds);
  const nextLikes = unique(likeIds);
  const nextDislikes = unique(dislikeIds);
  const overlap = nextLikes.filter((id) => nextDislikes.includes(id));
  if (overlap.length) return res.status(400).json({ error: 'Один продукт нельзя одновременно отметить как любимый и нелюбимый' });

  await replaceLinks(pool, req.user.userId, 'UserAllergens', 'AllergenId', nextAllergens);
  await replaceLinks(pool, req.user.userId, 'UserRestrictions', 'RestrictionId', restrictionIds);
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    await new sql.Request(tx).input('userId', sql.Int, req.user.userId).query('DELETE FROM UserPreferences WHERE UserId = @userId');
    for (const ingredientId of nextLikes) {
      await new sql.Request(tx)
        .input('userId', sql.Int, req.user.userId)
        .input('ingredientId', sql.Int, ingredientId)
        .query(`INSERT INTO UserPreferences (UserId, IngredientId, PreferenceType) VALUES (@userId, @ingredientId, N'Like')`);
    }
    for (const ingredientId of nextDislikes) {
      await new sql.Request(tx)
        .input('userId', sql.Int, req.user.userId)
        .input('ingredientId', sql.Int, ingredientId)
        .query(`INSERT INTO UserPreferences (UserId, IngredientId, PreferenceType) VALUES (@userId, @ingredientId, N'Dislike')`);
    }
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }
  await pool.request()
    .input('userId', sql.Int, req.user.userId)
    .input('note', sql.NVarChar, termsToNote(customTerms) || null)
    .query('UPDATE UserProfiles SET AllergyNote = @note, UpdatedAt = GETDATE() WHERE UserId = @userId');
  let pantryIds = null;
  if (Array.isArray(body.pantryItems)) {
    await replacePantry(pool, req.user.userId, body.pantryItems);
    pantryIds = (await loadPantry(pool, req.user.userId)).pantryIds;
  } else if (Array.isArray(body.pantryIds)) {
    pantryIds = idList(body.pantryIds);
    await replacePantry(pool, req.user.userId, pantryIds);
  }
  res.json({
    message: understood.length ? understood.join('. ') : 'Предпочтения сохранены',
    allergenIds: nextAllergens,
    dislikeIds: nextDislikes,
    customTerms,
    pantryIds
  });
}));

router.post('/client/match', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const mealType = String((req.body || {}).mealType || '');
  const servings = Math.max(1, Number((req.body || {}).servings) || 1);
  const meals = browseMeals(mealType);
  if (!MEAL_LABELS[mealType]) return res.status(400).json({ error: 'Укажите приём пищи' });
  if (servings > 20) return res.status(400).json({ error: 'Количество человек не больше 20' });

  const pool = await getPool();
  const context = await loadUserContext(pool, req.user.userId);
  applyPantryToContext(context, await loadPantry(pool, req.user.userId));
  context.pantryMode = pantryModeFromBody(req.body);
  context.servings = servings;
  const recipes = await fetchRecipes(pool);
  const rankedContext = { ...context, mealType, meals, band: null };
  const ranked = rankRecipes(recipes, rankedContext);
  const warnings = [];
  if (!context.dailyKcal) warnings.push('Укажите пол и возраст в параметрах — без них норму калорий не посчитать');
  res.json({
    mealType,
    mealLabel: MEAL_LABELS[mealType],
    servings,
    bmr: context.bmr,
    goalName: context.goalName,
    dailyCalories: context.dailyKcal,
    calorieSource: context.calorieSource,
    targetCalories: mealTargetCalories(context.dailyKcal, mealType, meals),
    excludedCount: ranked.excludedCount,
    emptyHint: ranked.emptyHint,
    warnings,
    items: withBrowseAddons(ranked, recipes, rankedContext).slice(0, 12).map((recipe) => withScaledIngredients(recipe, servings))
  });
}));

router.post('/client/menu/day', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const servings = Math.max(1, Number((req.body || {}).servings) || 1);
  const days = Math.max(1, Number((req.body || {}).days) || 1);
  const save = Boolean((req.body || {}).save);
  const selectedMeals = normalizeMeals((req.body || {}).meals);
  if (servings > 20) return res.status(400).json({ error: 'Количество человек не больше 20' });
  if (days > 7) return res.status(400).json({ error: 'Меню можно составить максимум на 7 дней' });
  const pool = await getPool();
  const context = await loadUserContext(pool, req.user.userId);
  applyPantryToContext(context, await loadPantry(pool, req.user.userId));
  context.pantryMode = pantryModeFromBody(req.body);
  context.servings = servings;
  context.startDate = todayISO((req.body || {}).startDate);
  const recipes = await fetchRecipes(pool);
  const plan = buildWeekMenu(recipes, context, selectedMeals, days).map((day) => ({
    ...day,
    meals: day.meals.map((meal) => ({
      ...meal,
      picked: meal.picked ? withScaledIngredients(meal.picked, servings) : null,
      extras: (meal.extras || []).map((recipe) => withScaledIngredients(recipe, servings)),
      alternatives: meal.alternatives.map((recipe) => withScaledIngredients(recipe, servings))
    }))
  }));
  const savedIds = [];
  if (save) {
    for (const day of plan) {
      for (const meal of day.meals) {
        if (!meal.picked) continue;
        const recipeIds = [meal.picked.RecipeId, ...(meal.extras || []).map((extra) => extra.RecipeId)];
        savedIds.push(await saveMenu(pool, req.user.userId, meal.mealType, servings, recipeIds, day.date));
      }
    }
  }
  res.json({
    servings,
    days,
    bmr: context.bmr,
    goalName: context.goalName,
    dailyCalories: context.dailyKcal,
    calorieSource: context.calorieSource,
    warnings: context.dailyKcal ? [] : ['Укажите пол и возраст в параметрах, чтобы меню считалось от вашей нормы калорий'],
    pantryIds: context.user.pantryIds,
    pantryQty: context.user.pantryQty,
    plan,
    savedIds
  });
}));

router.get('/client/menus', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const flags = await inspectClientSchema(pool);
  const menus = await pool.request().input('userId', sql.Int, req.user.userId).query(flags.plannedDate ? `
    SELECT MenuId, MealType, Servings, CreatedAt, PlannedDate
    FROM MenuHistory
    WHERE UserId = @userId
    ORDER BY COALESCE(PlannedDate, CAST(CreatedAt AS DATE)) DESC, CreatedAt DESC
  ` : `
    SELECT MenuId, MealType, Servings, CreatedAt
    FROM MenuHistory
    WHERE UserId = @userId
    ORDER BY CreatedAt DESC
  `);
  const items = await pool.request().input('userId', sql.Int, req.user.userId).query(`
    SELECT mi.MenuId, r.RecipeId, r.Title, r.Calories, r.Proteins, r.Fats, r.Carbs, c.CategoryName
    FROM MenuItems mi
    INNER JOIN MenuHistory mh ON mh.MenuId = mi.MenuId
    INNER JOIN Recipes r ON r.RecipeId = mi.RecipeId
    INNER JOIN Categories c ON c.CategoryId = r.CategoryId
    WHERE mh.UserId = @userId
  `);
  const byMenu = new Map();
  for (const item of items.recordset) {
    if (!byMenu.has(item.MenuId)) byMenu.set(item.MenuId, []);
    byMenu.get(item.MenuId).push(item);
  }
  res.json(menus.recordset.map((menu) => ({
    ...menu,
    MealLabel: MEAL_LABELS[menu.MealType] || menu.MealType,
    items: byMenu.get(menu.MenuId) || []
  })));
}));

router.post('/client/menus', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const mealType = String((req.body || {}).mealType || '');
  const servings = Math.max(1, Number((req.body || {}).servings) || 1);
  const recipeIds = idList((req.body || {}).recipeIds);
  const plannedDate = (req.body || {}).plannedDate ? todayISO((req.body || {}).plannedDate) : null;
  if (!MEAL_LABELS[mealType]) return res.status(400).json({ error: 'Укажите приём пищи' });
  if (!recipeIds.length) return res.status(400).json({ error: 'Выберите хотя бы один рецепт' });
  const pool = await getPool();
  const menuId = await saveMenu(pool, req.user.userId, mealType, servings, recipeIds, plannedDate);
  res.status(201).json({ menuId });
}));

router.delete('/client/history/recipes/:recipeId', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const userId = req.user.userId;
  const recipeId = Number(req.params.recipeId);
  await pool.request()
    .input('userId', sql.Int, userId)
    .input('recipeId', sql.Int, recipeId)
    .query(`
      DELETE mi
      FROM MenuItems mi
      INNER JOIN MenuHistory mh ON mh.MenuId = mi.MenuId
      WHERE mh.UserId = @userId AND mi.RecipeId = @recipeId
    `);
  await pool.request()
    .input('userId', sql.Int, userId)
    .query(`
      DELETE mh
      FROM MenuHistory mh
      WHERE mh.UserId = @userId
        AND NOT EXISTS (SELECT 1 FROM MenuItems mi WHERE mi.MenuId = mh.MenuId)
    `);
  res.json({ message: 'Рецепт убран из истории' });
}));

router.delete('/client/menus/:id', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const owned = await pool.request()
    .input('menuId', sql.Int, Number(req.params.id))
    .input('userId', sql.Int, req.user.userId)
    .query('SELECT MenuId FROM MenuHistory WHERE MenuId = @menuId AND UserId = @userId');
  if (!owned.recordset[0]) return res.status(404).json({ error: 'Меню не найдено' });
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    await new sql.Request(tx).input('menuId', sql.Int, Number(req.params.id)).query('DELETE FROM MenuItems WHERE MenuId = @menuId');
    await new sql.Request(tx).input('menuId', sql.Int, Number(req.params.id)).query('DELETE FROM MenuHistory WHERE MenuId = @menuId');
    await tx.commit();
  } catch (error) {
    await tx.rollback();
    throw error;
  }
  res.json({ message: 'Меню удалено из истории' });
}));

router.get('/client/favorites', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().input('userId', sql.Int, req.user.userId).query(`
    SELECT f.FavoriteId, f.AddedAt, r.RecipeId, r.Title, r.Description, r.Calories, r.Proteins, r.Fats, r.Carbs,
           r.CookTimeMinutes, r.ImagePath, c.CategoryName
    FROM Favorites f
    INNER JOIN Recipes r ON r.RecipeId = f.RecipeId
    INNER JOIN Categories c ON c.CategoryId = r.CategoryId
    WHERE f.UserId = @userId
    ORDER BY f.AddedAt DESC
  `);
  await attachIngredients(pool, result.recordset);
  res.json(result.recordset);
}));

router.post('/client/favorites', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const recipeId = Number((req.body || {}).recipeId);
  if (!recipeId) return res.status(400).json({ error: 'Укажите рецепт' });
  const pool = await getPool();
  const recipe = await pool.request().input('recipeId', sql.Int, recipeId).query('SELECT RecipeId FROM Recipes WHERE RecipeId = @recipeId');
  if (!recipe.recordset[0]) return res.status(404).json({ error: 'Рецепт не найден' });
  await pool.request()
    .input('userId', sql.Int, req.user.userId)
    .input('recipeId', sql.Int, recipeId)
    .query(`
      IF NOT EXISTS (SELECT 1 FROM Favorites WHERE UserId = @userId AND RecipeId = @recipeId)
        INSERT INTO Favorites (UserId, RecipeId) VALUES (@userId, @recipeId)
    `);
  res.status(201).json({ message: 'Рецепт добавлен в избранное' });
}));

router.delete('/client/favorites/:recipeId', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  await pool.request()
    .input('userId', sql.Int, req.user.userId)
    .input('recipeId', sql.Int, Number(req.params.recipeId))
    .query('DELETE FROM Favorites WHERE UserId = @userId AND RecipeId = @recipeId');
  res.json({ message: 'Рецепт убран из избранного' });
}));

function dictionaryRoutes(pathName, options) {
  const { table, id, name, description = true, sortOrder = false } = options;
  router.get(`/admin/${pathName}`, authenticate, adminOnly, asyncRoute(async (req, res) => {
    const pool = await getPool();
    const columns = [id, name, description ? 'Description' : null, sortOrder ? 'SortOrder' : null].filter(Boolean);
    const result = await pool.request().query(`SELECT ${columns.join(', ')} FROM ${table} ORDER BY ${sortOrder ? 'SortOrder, ' : ''}${name}`);
    res.json(result.recordset);
  }));

  router.post(`/admin/${pathName}`, authenticate, adminOnly, asyncRoute(async (req, res) => {
    const value = String((req.body || {}).name || '').trim();
    if (!value) return res.status(400).json({ error: 'Укажите название' });
    const pool = await getPool();
    const request = pool.request().input('name', sql.NVarChar, value);
    const fields = [name];
    const params = ['@name'];
    if (description) {
      fields.push('Description');
      params.push('@description');
      request.input('description', sql.NVarChar, (req.body || {}).description || null);
    }
    if (sortOrder) {
      fields.push('SortOrder');
      params.push('@sortOrder');
      request.input('sortOrder', sql.Int, Number((req.body || {}).sortOrder) || 0);
    }
    const inserted = await request.query(`
      INSERT INTO ${table} (${fields.join(', ')})
      OUTPUT INSERTED.${id}
      VALUES (${params.join(', ')})
    `);
    res.status(201).json({ id: inserted.recordset[0][id] });
  }));

  router.put(`/admin/${pathName}/:itemId`, authenticate, adminOnly, asyncRoute(async (req, res) => {
    const value = String((req.body || {}).name || '').trim();
    if (!value) return res.status(400).json({ error: 'Укажите название' });
    const pool = await getPool();
    const request = pool.request()
      .input('id', sql.Int, Number(req.params.itemId))
      .input('name', sql.NVarChar, value);
    const sets = [`${name} = @name`];
    if (description) {
      sets.push('Description = @description');
      request.input('description', sql.NVarChar, (req.body || {}).description || null);
    }
    if (sortOrder) {
      sets.push('SortOrder = @sortOrder');
      request.input('sortOrder', sql.Int, Number((req.body || {}).sortOrder) || 0);
    }
    const result = await request.query(`UPDATE ${table} SET ${sets.join(', ')} WHERE ${id} = @id`);
    if (!result.rowsAffected[0]) return res.status(404).json({ error: 'Запись не найдена' });
    res.json({ message: 'Сохранено' });
  }));

  router.delete(`/admin/${pathName}/:itemId`, authenticate, adminOnly, asyncRoute(async (req, res) => {
    const pool = await getPool();
    try {
      const result = await pool.request()
        .input('id', sql.Int, Number(req.params.itemId))
        .query(`DELETE FROM ${table} WHERE ${id} = @id`);
      if (!result.rowsAffected[0]) return res.status(404).json({ error: 'Запись не найдена' });
      res.json({ message: 'Удалено' });
    } catch (error) {
      if (error.number === 547) return res.status(409).json({ error: 'Запись используется и не может быть удалена' });
      throw error;
    }
  }));
}

dictionaryRoutes('goals', { table: 'Goals', id: 'GoalId', name: 'GoalName' });
dictionaryRoutes('allergens', { table: 'Allergens', id: 'AllergenId', name: 'AllergenName' });
dictionaryRoutes('restrictions', { table: 'DietaryRestrictions', id: 'RestrictionId', name: 'RestrictionName' });
dictionaryRoutes('categories', { table: 'Categories', id: 'CategoryId', name: 'CategoryName', description: false, sortOrder: true });

router.get('/admin/ingredients', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT IngredientId, IngredientName, Unit, CaloriesPer100g, ProteinsPer100g, FatsPer100g, CarbsPer100g,
           IsVegan, IsVegetarian, IsGlutenFree, IsSugarFree, IsActive
    FROM Ingredients
    ORDER BY IngredientName
  `);
  const meta = await loadIngredientMeta(pool);
  res.json(result.recordset.map((row) => ({
    ...row,
    allergenIds: (meta.get(row.IngredientId) || []).map((item) => item.AllergenId)
  })));
}));

router.post('/admin/ingredients', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const name = String(body.ingredientName || '').trim();
  const unit = String(body.unit || 'г').trim();
  if (!name) return res.status(400).json({ error: 'Укажите название ингредиента' });
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const inserted = await new sql.Request(tx)
      .input('name', sql.NVarChar, name)
      .input('unit', sql.NVarChar, unit)
      .input('calories', sql.Decimal(7, 2), num(body.caloriesPer100g))
      .input('proteins', sql.Decimal(7, 2), num(body.proteinsPer100g))
      .input('fats', sql.Decimal(7, 2), num(body.fatsPer100g))
      .input('carbs', sql.Decimal(7, 2), num(body.carbsPer100g))
      .input('vegan', sql.Bit, asBool(body.isVegan))
      .input('vegetarian', sql.Bit, asBool(body.isVegetarian))
      .input('glutenFree', sql.Bit, asBool(body.isGlutenFree))
      .input('sugarFree', sql.Bit, asBool(body.isSugarFree))
      .query(`
        INSERT INTO Ingredients (
          IngredientName, Unit, CaloriesPer100g, ProteinsPer100g, FatsPer100g, CarbsPer100g,
          IsVegan, IsVegetarian, IsGlutenFree, IsSugarFree, IsActive
        )
        OUTPUT INSERTED.IngredientId
        VALUES (@name, @unit, @calories, @proteins, @fats, @carbs, @vegan, @vegetarian, @glutenFree, @sugarFree, 1)
      `);
    const ingredientId = inserted.recordset[0].IngredientId;
    for (const allergenId of idList(body.allergenIds)) {
      await new sql.Request(tx)
        .input('ingredientId', sql.Int, ingredientId)
        .input('allergenId', sql.Int, allergenId)
        .query('INSERT INTO IngredientAllergens (IngredientId, AllergenId) VALUES (@ingredientId, @allergenId)');
    }
    await tx.commit();
    res.status(201).json({ id: ingredientId });
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}));

router.put('/admin/ingredients/:id', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const name = String(body.ingredientName || '').trim();
  if (!name) return res.status(400).json({ error: 'Укажите название ингредиента' });
  const pool = await getPool();
  const ingredientId = Number(req.params.id);
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const updated = await new sql.Request(tx)
      .input('id', sql.Int, ingredientId)
      .input('name', sql.NVarChar, name)
      .input('unit', sql.NVarChar, String(body.unit || 'г').trim())
      .input('calories', sql.Decimal(7, 2), num(body.caloriesPer100g))
      .input('proteins', sql.Decimal(7, 2), num(body.proteinsPer100g))
      .input('fats', sql.Decimal(7, 2), num(body.fatsPer100g))
      .input('carbs', sql.Decimal(7, 2), num(body.carbsPer100g))
      .input('vegan', sql.Bit, asBool(body.isVegan))
      .input('vegetarian', sql.Bit, asBool(body.isVegetarian))
      .input('glutenFree', sql.Bit, asBool(body.isGlutenFree))
      .input('sugarFree', sql.Bit, asBool(body.isSugarFree))
      .input('active', sql.Bit, asBool(body.isActive, true))
      .query(`
        UPDATE Ingredients
        SET IngredientName = @name, Unit = @unit,
            CaloriesPer100g = @calories, ProteinsPer100g = @proteins, FatsPer100g = @fats, CarbsPer100g = @carbs,
            IsVegan = @vegan, IsVegetarian = @vegetarian, IsGlutenFree = @glutenFree, IsSugarFree = @sugarFree,
            IsActive = @active
        WHERE IngredientId = @id
      `);
    if (!updated.rowsAffected[0]) {
      await tx.rollback();
      return res.status(404).json({ error: 'Ингредиент не найден' });
    }
    await new sql.Request(tx).input('id', sql.Int, ingredientId).query('DELETE FROM IngredientAllergens WHERE IngredientId = @id');
    for (const allergenId of idList(body.allergenIds)) {
      await new sql.Request(tx)
        .input('ingredientId', sql.Int, ingredientId)
        .input('allergenId', sql.Int, allergenId)
        .query('INSERT INTO IngredientAllergens (IngredientId, AllergenId) VALUES (@ingredientId, @allergenId)');
    }
    await tx.commit();
    res.json({ message: 'Ингредиент сохранён' });
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}));

router.delete('/admin/ingredients/:id', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const ingredientId = Number(req.params.id);
  const pool = await getPool();
  
  // Проверяем связи перед удалением
  const recipeLinks = await pool.request()
    .input('id', sql.Int, ingredientId)
    .query('SELECT COUNT(*) AS cnt FROM RecipeIngredients WHERE IngredientId = @id');
  
  const pantryLinks = await pool.request()
    .input('id', sql.Int, ingredientId)
    .query('SELECT COUNT(*) AS cnt FROM UserPantry WHERE IngredientId = @id');
  
  const inRecipes = recipeLinks.recordset[0]?.cnt || 0;
  const inPantry = pantryLinks.recordset[0]?.cnt || 0;
  
  if (inRecipes > 0) {
    // Ингредиент в рецептах — только скрываем
    await pool.request().input('id', sql.Int, ingredientId).query('UPDATE Ingredients SET IsActive = 0 WHERE IngredientId = @id');
    return res.json({ message: `Ингредиент скрыт: он входит в ${inRecipes} рецепт(ов)` });
  }
  
  if (inPantry > 0) {
    // Ингредиент только в запасах — удаляем из запасов и затем сам ингредиент
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      await new sql.Request(tx).input('id', sql.Int, ingredientId).query('DELETE FROM UserPantry WHERE IngredientId = @id');
      await new sql.Request(tx).input('id', sql.Int, ingredientId).query('DELETE FROM IngredientAllergens WHERE IngredientId = @id');
      await new sql.Request(tx).input('id', sql.Int, ingredientId).query('DELETE FROM Ingredients WHERE IngredientId = @id');
      await tx.commit();
      return res.json({ message: `Ингредиент удалён (был в ${inPantry} запасах пользователей)` });
    } catch (error) {
      await tx.rollback();
      throw error;
    }
  }
  
  // Нет связей — просто удаляем
  try {
    const result = await pool.request().input('id', sql.Int, ingredientId).query('DELETE FROM Ingredients WHERE IngredientId = @id');
    if (!result.rowsAffected[0]) return res.status(404).json({ error: 'Ингредиент не найден' });
    res.json({ message: 'Ингредиент удалён' });
  } catch (error) {
    if (error.number === 547) {
      // Неизвестная связь — скрываем
      await pool.request().input('id', sql.Int, ingredientId).query('UPDATE Ingredients SET IsActive = 0 WHERE IngredientId = @id');
      return res.json({ message: 'Ингредиент скрыт: есть связанные данные' });
    }
    throw error;
  }
}));

async function writeRecipe(tx, body, recipeId) {
  const title = String(body.title || '').trim();
  if (!title) {
    const error = new Error('Укажите название рецепта');
    error.status = 400;
    throw error;
  }
  const categoryId = Number(body.categoryId);
  if (!categoryId) {
    const error = new Error('Укажите категорию');
    error.status = 400;
    throw error;
  }
  const servings = Math.max(1, Number(body.servings) || 1);
  const lines = Array.isArray(body.ingredients) ? body.ingredients : [];
  let calories = num(body.calories);
  let proteins = num(body.proteins);
  let fats = num(body.fats);
  let carbs = num(body.carbs);
  if (calories == null && lines.length) {
    const ids = idList(lines.map((line) => line.ingredientId));
    if (ids.length) {
      const nutritionRows = await new sql.Request(tx).query(`
        SELECT IngredientId, CaloriesPer100g, ProteinsPer100g, FatsPer100g, CarbsPer100g
        FROM Ingredients WHERE IngredientId IN (${ids.join(',')})
      `);
      const byId = new Map(nutritionRows.recordset.map((row) => [row.IngredientId, row]));
      const computed = nutritionFromIngredients(lines.map((line) => ({
        ...byId.get(Number(line.ingredientId)),
        quantity: line.quantity,
        unit: line.unit
      })), servings);
      calories = computed.calories;
      proteins = computed.proteins;
      fats = computed.fats;
      carbs = computed.carbs;
    }
  }
  const request = new sql.Request(tx)
    .input('title', sql.NVarChar, title)
    .input('description', sql.NVarChar, body.description || null)
    .input('instructions', sql.NVarChar, body.instructions || null)
    .input('categoryId', sql.Int, categoryId)
    .input('servings', sql.Int, servings)
    .input('cook', sql.Int, body.cookTimeMinutes == null || body.cookTimeMinutes === '' ? null : Number(body.cookTimeMinutes))
    .input('calories', sql.Decimal(7, 2), calories)
    .input('proteins', sql.Decimal(7, 2), proteins)
    .input('fats', sql.Decimal(7, 2), fats)
    .input('carbs', sql.Decimal(7, 2), carbs)
    .input('imagePath', sql.NVarChar, body.imagePath || null);
  let id = recipeId;
  if (recipeId) {
    request.input('id', sql.Int, recipeId);
    const updated = await request.query(`
      UPDATE Recipes
      SET Title = @title, Description = @description, Instructions = @instructions, CategoryId = @categoryId,
          Servings = @servings, CookTimeMinutes = @cook, Calories = @calories, Proteins = @proteins,
          Fats = @fats, Carbs = @carbs, ImagePath = @imagePath
      WHERE RecipeId = @id
    `);
    if (!updated.rowsAffected[0]) {
      const error = new Error('Рецепт не найден');
      error.status = 404;
      throw error;
    }
    await new sql.Request(tx).input('id', sql.Int, recipeId).query('DELETE FROM RecipeIngredients WHERE RecipeId = @id');
  } else {
    const inserted = await request.query(`
      INSERT INTO Recipes (Title, Description, Instructions, CategoryId, Servings, CookTimeMinutes, Calories, Proteins, Fats, Carbs, ImagePath)
      OUTPUT INSERTED.RecipeId
      VALUES (@title, @description, @instructions, @categoryId, @servings, @cook, @calories, @proteins, @fats, @carbs, @imagePath)
    `);
    id = inserted.recordset[0].RecipeId;
  }
  for (const line of lines) {
    const ingredientId = Number(line.ingredientId);
    const quantity = num(line.quantity);
    if (!ingredientId || !quantity) continue;
    await new sql.Request(tx)
      .input('recipeId', sql.Int, id)
      .input('ingredientId', sql.Int, ingredientId)
      .input('quantity', sql.Decimal(7, 2), quantity)
      .input('unit', sql.NVarChar, String(line.unit || 'г').trim())
      .query(`
        INSERT INTO RecipeIngredients (RecipeId, IngredientId, Quantity, Unit)
        VALUES (@recipeId, @ingredientId, @quantity, @unit)
      `);
  }
  return id;
}

router.get('/admin/recipes', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const recipes = await fetchRecipes(pool);
  res.json(recipes.map((recipe) => presentRecipe(recipe, true)));
}));

router.post('/admin/recipes', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const id = await writeRecipe(tx, req.body || {});
    await tx.commit();
    res.status(201).json({ id });
  } catch (error) {
    await tx.rollback();
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
}));

router.put('/admin/recipes/:id', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    await writeRecipe(tx, req.body || {}, Number(req.params.id));
    await tx.commit();
    res.json({ message: 'Рецепт сохранён' });
  } catch (error) {
    await tx.rollback();
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
}));

router.delete('/admin/recipes/:id', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const recipeId = Number(req.params.id);
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    await new sql.Request(tx).input('id', sql.Int, recipeId).query('DELETE FROM RecipeIngredients WHERE RecipeId = @id');
    await new sql.Request(tx).input('id', sql.Int, recipeId).query('DELETE FROM Reviews WHERE RecipeId = @id');
    await new sql.Request(tx).input('id', sql.Int, recipeId).query(`DELETE FROM Files WHERE EntityType = N'Recipe' AND EntityId = @id`);
    const result = await new sql.Request(tx).input('id', sql.Int, recipeId).query('DELETE FROM Recipes WHERE RecipeId = @id');
    if (!result.rowsAffected[0]) {
      await tx.rollback();
      return res.status(404).json({ error: 'Рецепт не найден' });
    }
    await tx.commit();
    res.json({ message: 'Рецепт удалён' });
  } catch (error) {
    await tx.rollback();
    if (error.number === 547) {
      return res.status(409).json({ error: 'Рецепт есть в избранном или в истории меню и не может быть удалён' });
    }
    throw error;
  }
}));

function reviewStatus(row) {
  if (row.IsApproved) return 'Опубликован';
  if (row.ModerationNote) return 'Отклонён';
  return 'На модерации';
}

function presentPublicReview(row) {
  return {
    ReviewId: row.ReviewId,
    FullName: row.FullName,
    Rating: row.Rating,
    ReviewText: row.ReviewText,
    CreatedAt: row.CreatedAt
  };
}

function presentOwnReview(row) {
  return {
    ...presentPublicReview(row),
    IsApproved: Boolean(row.IsApproved),
    ModerationNote: row.ModerationNote || '',
    Status: reviewStatus(row)
  };
}

router.get('/public/recipes/:id/reviews', optionalAuthenticate, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const recipeId = Number(req.params.id);
  const result = await pool.request()
    .input('recipeId', sql.Int, recipeId)
    .query(`
      SELECT rv.ReviewId, rv.UserId, rv.Rating, rv.ReviewText, rv.IsApproved, rv.ModerationNote, rv.CreatedAt, u.FullName
      FROM Reviews rv
      INNER JOIN Users u ON u.UserId = rv.UserId
      WHERE rv.RecipeId = @recipeId
      ORDER BY rv.CreatedAt DESC
    `);
  const rows = result.recordset;
  const mineRow = req.user ? rows.find((row) => row.UserId === req.user.userId) : null;
  const reviews = rows
    .filter((row) => row.IsApproved && (!mineRow || row.ReviewId !== mineRow.ReviewId))
    .map(presentPublicReview);
  res.json({ reviews, mine: mineRow ? presentOwnReview(mineRow) : null });
}));

async function logPantryPhoto(pool, row) {
  const result = await pool.request()
    .input('userId', sql.Int, row.userId)
    .input('path', sql.NVarChar(500), row.imagePath || null)
    .input('ocr', sql.NVarChar(sql.MAX), row.ocrText || null)
    .input('name', sql.NVarChar(200), row.name || null)
    .input('composition', sql.NVarChar(500), row.composition || null)
    .input('ingredientId', sql.Int, row.ingredientId || null)
    .input('status', sql.NVarChar(20), row.status)
    .input('error', sql.NVarChar(300), row.error || null)
    .query(`
      INSERT INTO PantryPhotoLog (UserId, ImagePath, OcrText, ParsedName, ParsedComposition, IngredientId, Status, ErrorText)
      OUTPUT INSERTED.PhotoId AS Id
      VALUES (@userId, @path, @ocr, @name, @composition, @ingredientId, @status, @error)
    `);
  return result.recordset[0]?.Id ?? null;
}

// Шаг 1: только распознавание. Ничего не пишем в Ingredients и UserPantry —
// запись в справочник и запасы происходит в confirm после правки пользователем.
router.post('/upload_receipt', authenticate, clientOnly, upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Выберите фото упаковки' });
  const pool = await getPool();
  const imagePath = `/api/uploads/pantry/${req.file.filename}`;
  let parsed;
  try {
    parsed = await readLabel(req.file.path);
  } catch (error) {
    await logPantryPhoto(pool, {
      userId: req.user.userId,
      imagePath,
      status: 'failed',
      error: 'Не удалось прочитать фото'
    });
    return res.status(422).json({ error: 'Не удалось прочитать этикетку, попробуйте сфотографировать ровнее' });
  }

  // Постобработка через Groq, если задан GROQ_API_KEY (см. .env.example):
  // модель чистит и название, и состав; без ключа или при сбое — фильтры как раньше
  if (parsed.rawText && parsed.rawText.trim().length > 20) {
    const refined = await refineLabelWithGroq(parsed.rawText);
    if (refined) {
      if (refined.name && isReadableName(refined.name)) {
        // «Кефир 1,5%» информативнее «Кефир»: не даём ИИ терять жирность из названия
        const algo = parsed.name;
        parsed.name = algo && algo.toLowerCase().startsWith(refined.name.toLowerCase()) ? algo : refined.name;
      }
      if (refined.composition && refined.composition.length >= 3 && compositionLooksValid(refined.composition)) parsed.composition = refined.composition;
    }
  }
  const photoId = await logPantryPhoto(pool, {
    userId: req.user.userId,
    imagePath,
    ocrText: parsed.rawText,
    name: parsed.name,
    composition: parsed.composition,
    status: 'recognized'
  });
  res.json({
    photoId,
    parsedName: parsed.name,
    parsedComposition: parsed.composition,
    caloriesPer100g: parsed.caloriesPer100g,
    unit: parsed.unit || 'г',
    imagePath
  });
}));

// Шаг 2: подтверждение с правками пользователя — только тут пишем справочник и запасы
router.post('/upload_receipt/:photoId/confirm', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const photoId = Number(req.params.photoId);
  const body = req.body || {};
  const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 150);
  const composition = String(body.composition || '').trim().replace(/\s+/g, ' ').slice(0, 280);
  const expiresAt = sqlDateOrNull(body.expiresAt);
  const manufacturedAt = sqlDateOrNull(body.manufacturedAt);
  const quantity = Number(body.quantity);
  const calories = Number(body.calories);
  if (!Number.isInteger(photoId) || photoId <= 0) return res.status(400).json({ error: 'Не указано фото' });
  if (!name) return res.status(400).json({ error: 'Укажите название продукта' });

  const pool = await getPool();
  const log = await pool.request()
    .input('photoId', sql.Int, photoId)
    .query('SELECT PhotoId, UserId, Status FROM PantryPhotoLog WHERE PhotoId = @photoId');
  const logRow = log.recordset[0];
  if (!logRow || logRow.UserId !== req.user.userId) return res.status(404).json({ error: 'Загрузка не найдена' });
  if (logRow.Status !== 'recognized') return res.status(409).json({ error: 'Это фото уже подтверждено' });

  const keys = nameLookupKeys(name);
  const found = await pool.request()
    .input('name', sql.NVarChar(150), keys[0])
    .input('alt', sql.NVarChar(150), keys[1] || keys[0])
    .input('alt2', sql.NVarChar(150), keys[2] || keys[0])
    .query(`SELECT TOP 1 IngredientId FROM Ingredients
            WHERE IngredientName = @name OR IngredientName = @alt OR IngredientName = @alt2`);
  let ingredientId = found.recordset[0]?.IngredientId;
  if (!ingredientId) {
    const typeName = typeNameOf(name);
    const type = await pool.request()
      .input('typeName', sql.NVarChar(50), typeName)
      .query('SELECT TypeId FROM IngredientTypes WHERE TypeName = @typeName');
    const created = await pool.request()
      .input('name', sql.NVarChar(150), name)
      .input('unit', sql.NVarChar(20), /мл/i.test(name) ? 'мл' : 'г')
      .input('calories', sql.Decimal(7, 2), Number.isFinite(calories) && calories > 0 ? calories : null)
      .input('typeId', sql.Int, type.recordset[0]?.TypeId || null)
      .query(`
        INSERT INTO Ingredients (IngredientName, Unit, CaloriesPer100g, IsVegan, IsVegetarian, IsGlutenFree, IsSugarFree, IsActive, TypeId)
        OUTPUT INSERTED.IngredientId AS Id
        VALUES (@name, @unit, @calories, 0, 0, 1, 1, 1, @typeId)
      `);
    ingredientId = created.recordset[0].Id;
  }

  const flags = await inspectClientSchema(pool);
  const note = composition ? `Состав: ${composition}`.slice(0, 300) : null;
  const qty = Number.isFinite(quantity) && quantity > 0 ? quantity : null;
  const owned = await pool.request()
    .input('userId', sql.Int, req.user.userId)
    .input('ingredientId', sql.Int, ingredientId)
    .query('SELECT UserPantryId FROM UserPantry WHERE UserId = @userId AND IngredientId = @ingredientId');
  if (owned.recordset[0]) {
    // Продукт уже в запасах: дополняем заметку, даты и количество, если переданы
    if (flags.pantryCard) {
      await pool.request()
        .input('userId', sql.Int, req.user.userId)
        .input('ingredientId', sql.Int, ingredientId)
        .input('notes', sql.NVarChar(300), note)
        .input('expires', sql.Date, expiresAt)
        .input('made', sql.Date, manufacturedAt)
        .input('qty', sql.Decimal(9, 2), qty)
        .query(`UPDATE UserPantry
                SET Notes = COALESCE(@notes, Notes),
                    ExpiresAt = COALESCE(@expires, ExpiresAt),
                    ManufacturedAt = COALESCE(@made, ManufacturedAt),
                    Quantity = COALESCE(@qty, Quantity)
                WHERE UserId = @userId AND IngredientId = @ingredientId`);
    }
  } else if (flags.pantryCard) {
    await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .input('ingredientId', sql.Int, ingredientId)
      .input('notes', sql.NVarChar(300), note)
      .input('expires', sql.Date, expiresAt)
      .input('made', sql.Date, manufacturedAt)
      .input('qty', sql.Decimal(9, 2), qty)
      .query(`INSERT INTO UserPantry (UserId, IngredientId, Quantity, ManufacturedAt, ExpiresAt, Notes)
              VALUES (@userId, @ingredientId, @qty, @made, @expires, @notes)`);
  } else if (flags.pantryQty) {
    await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .input('ingredientId', sql.Int, ingredientId)
      .input('qty', sql.Decimal(9, 2), qty)
      .query('INSERT INTO UserPantry (UserId, IngredientId, Quantity) VALUES (@userId, @ingredientId, @qty)');
  } else {
    await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .input('ingredientId', sql.Int, ingredientId)
      .query('INSERT INTO UserPantry (UserId, IngredientId) VALUES (@userId, @ingredientId)');
  }

  await pool.request()
    .input('photoId', sql.Int, photoId)
    .input('ingredientId', sql.Int, ingredientId)
    .query(`UPDATE PantryPhotoLog SET Status = 'added', IngredientId = @ingredientId WHERE PhotoId = @photoId`);

  // Дополнительные фото того же продукта (вторая сторона этикетки): привязываем к найденному ингредиенту,
  // справочник и запасы не трогаем — продукт уже один
  const extraIds = Array.isArray(body.extraPhotoIds)
    ? [...new Set(body.extraPhotoIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))].slice(0, 4)
    : [];
  if (extraIds.length) {
    await pool.request()
      .input('userId', sql.Int, req.user.userId)
      .input('ingredientId', sql.Int, ingredientId)
      .input('extra', sql.NVarChar(200), extraIds.join(','))
      .query(`UPDATE PantryPhotoLog SET Status = 'added', IngredientId = @ingredientId
              WHERE UserId = @userId AND Status = 'recognized'
                AND PhotoId IN (SELECT CAST(value AS INT) FROM STRING_SPLIT(@extra, ','))`);
  }

  const list = await pool.request()
    .input('userId', sql.Int, req.user.userId)
    .query(`
      SELECT p.IngredientId, p.Quantity, p.ManufacturedAt, p.ExpiresAt, p.Notes,
             i.IngredientName, i.Unit, i.TypeId, i.CaloriesPer100g, i.ProteinsPer100g, i.FatsPer100g, i.CarbsPer100g,
             t.TypeName
      FROM UserPantry p
      INNER JOIN Ingredients i ON i.IngredientId = p.IngredientId
      LEFT JOIN IngredientTypes t ON t.TypeId = i.TypeId
      WHERE p.UserId = @userId
      ORDER BY t.TypeName, i.IngredientName
    `);
  const items = list.recordset.map((row) => ({
    ...row,
    ManufacturedAt: dateOnly(row.ManufacturedAt),
    ExpiresAt: dateOnly(row.ExpiresAt)
  }));
  res.json({ message: `Добавлено: ${name}`, items });
}));

// Последнее фото этикетки пользователя для продукта (для модалки повторной правки запасов)
router.get('/client/pantry/photo/by-ingredient/:ingredientId', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const ingredientId = Number(req.params.ingredientId);
  if (!Number.isInteger(ingredientId) || ingredientId <= 0) {
    return res.status(400).json({ error: 'Не указан продукт' });
  }
  const pool = await getPool();
  const result = await pool.request()
    .input('userId', sql.Int, req.user.userId)
    .input('ingredientId', sql.Int, ingredientId)
    .query(`
      SELECT TOP 5 PhotoId, ImagePath, OcrText, ParsedName, ParsedComposition, CreatedAt, Status
      FROM PantryPhotoLog
      WHERE UserId = @userId AND IngredientId = @ingredientId AND ImagePath IS NOT NULL
      ORDER BY PhotoId DESC
    `);
  if (!result.recordset.length) return res.status(404).json({ error: 'У этого продукта нет загруженного фото' });
  res.json(result.recordset.map((row) => ({
    photoId: row.PhotoId,
    imagePath: row.ImagePath,
    ocrText: row.OcrText,
    parsedName: row.ParsedName,
    parsedComposition: row.ParsedComposition,
    createdAt: row.CreatedAt,
    status: row.Status
  })));
}));

// Привязка дополнительного фото к уже существующему продукту («Загрузить ещё фото» в модалке правки):
// новая строка журнала получает IngredientId, справочник и запасы не меняются — дубля продукта нет
router.post('/client/pantry/photo/:photoId/attach', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const photoId = Number(req.params.photoId);
  const ingredientId = Number(req.body?.ingredientId);
  if (!Number.isInteger(photoId) || photoId <= 0 || !Number.isInteger(ingredientId) || ingredientId <= 0) {
    return res.status(400).json({ error: 'Укажите фото и продукт' });
  }
  const pool = await getPool();
  const log = await pool.request()
    .input('photoId', sql.Int, photoId)
    .query('SELECT PhotoId, UserId, Status FROM PantryPhotoLog WHERE PhotoId = @photoId');
  const logRow = log.recordset[0];
  if (!logRow || logRow.UserId !== req.user.userId) return res.status(404).json({ error: 'Загрузка не найдена' });
  if (logRow.Status !== 'recognized') return res.status(409).json({ error: 'Это фото уже привязано' });
  const ingredient = await pool.request()
    .input('ingredientId', sql.Int, ingredientId)
    .query('SELECT IngredientId FROM Ingredients WHERE IngredientId = @ingredientId');
  if (!ingredient.recordset[0]) return res.status(404).json({ error: 'Продукт не найден' });
  await pool.request()
    .input('photoId', sql.Int, photoId)
    .input('ingredientId', sql.Int, ingredientId)
    .query(`UPDATE PantryPhotoLog SET Status = 'added', IngredientId = @ingredientId WHERE PhotoId = @photoId`);
  res.json({ ok: true });
}));

// Удаление одного фото продукта (крестик на миниатюре): строка журнала и файл на диске,
// справочник и запасы не трогаются — привязанный продукт остаётся
router.delete('/client/pantry/photo/:photoId', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const photoId = Number(req.params.photoId);
  if (!Number.isInteger(photoId) || photoId <= 0) {
    return res.status(400).json({ error: 'Не указано фото' });
  }
  const pool = await getPool();
  const log = await pool.request()
    .input('photoId', sql.Int, photoId)
    .query('SELECT PhotoId, UserId, ImagePath FROM PantryPhotoLog WHERE PhotoId = @photoId');
  const logRow = log.recordset[0];
  if (!logRow || logRow.UserId !== req.user.userId) return res.status(404).json({ error: 'Фото не найдено' });
  await pool.request()
    .input('photoId', sql.Int, photoId)
    .query('DELETE FROM PantryPhotoLog WHERE PhotoId = @photoId');
  // имя файла всегда генерировалось multer'ом, basename отсекает любые пути
  if (logRow.ImagePath) {
    const file = path.join(uploadsDir, 'pantry', path.basename(logRow.ImagePath));
    fs.unlink(file, () => {});
  }
  res.json({ ok: true });
}));

router.post('/client/reviews', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const recipeId = Number(req.body?.recipeId);
  const rating = Number(req.body?.rating);
  const text = String(req.body?.reviewText || '').trim();
  if (!Number.isInteger(recipeId) || recipeId <= 0) {
    return res.status(400).json({ error: 'Укажите рецепт' });
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Оценка от 1 до 5' });
  }
  if (!text) return res.status(400).json({ error: 'Напишите текст отзыва' });
  if (text.length > 1000) return res.status(400).json({ error: 'Отзыв длиннее 1000 символов' });
  const verdict = await checkText(text, 'review');

  const pool = await getPool();
  const recipe = await pool.request()
    .input('recipeId', sql.Int, recipeId)
    .query('SELECT RecipeId FROM Recipes WHERE RecipeId = @recipeId');
  if (!recipe.recordset[0]) return res.status(404).json({ error: 'Рецепт не найден' });

  const existing = await pool.request()
    .input('recipeId', sql.Int, recipeId)
    .input('userId', sql.Int, req.user.userId)
    .query('SELECT ReviewId FROM Reviews WHERE RecipeId = @recipeId AND UserId = @userId');

  const note = verdict.ok ? null : String(verdict.reason || 'отклонено').slice(0, 300);
  if (existing.recordset[0]) {
    await pool.request()
      .input('id', sql.Int, existing.recordset[0].ReviewId)
      .input('rating', sql.TinyInt, rating)
      .input('text', sql.NVarChar(1000), text)
      .input('note', sql.NVarChar(300), note)
      .query(`
        UPDATE Reviews
        SET Rating = @rating, ReviewText = @text, IsApproved = 0, ModerationNote = @note
        WHERE ReviewId = @id
      `);
  } else {
    await pool.request()
      .input('recipeId', sql.Int, recipeId)
      .input('userId', sql.Int, req.user.userId)
      .input('rating', sql.TinyInt, rating)
      .input('text', sql.NVarChar(1000), text)
      .input('note', sql.NVarChar(300), note)
      .query(`
        INSERT INTO Reviews (UserId, RecipeId, Rating, ReviewText, IsApproved, ModerationNote)
        VALUES (@userId, @recipeId, @rating, @text, 0, @note)
      `);
  }

  if (!verdict.ok) {
    return res.status(400).json({ error: `Текст не опубликован: ${verdict.reason}` });
  }

  const saved = await pool.request()
    .input('recipeId', sql.Int, recipeId)
    .input('userId', sql.Int, req.user.userId)
    .query(`
      SELECT rv.ReviewId, rv.Rating, rv.ReviewText, rv.IsApproved, rv.ModerationNote, rv.CreatedAt, u.FullName
      FROM Reviews rv
      INNER JOIN Users u ON u.UserId = rv.UserId
      WHERE rv.RecipeId = @recipeId AND rv.UserId = @userId
    `);
  res.status(existing.recordset[0] ? 200 : 201).json(presentOwnReview(saved.recordset[0]));
}));

router.post('/client/recipes', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim();
  const steps = String(req.body?.steps || '').trim();
  const categoryId = Number(req.body?.categoryId);
  const servings = Math.max(1, Number(req.body?.servings) || 1);
  const cookTime = req.body?.cookTimeMinutes ? Number(req.body.cookTimeMinutes) : null;
  const lines = Array.isArray(req.body?.ingredients) ? req.body.ingredients : [];
  if (title.length < 3) return res.status(400).json({ error: 'Укажите название' });
  if (!Number.isInteger(categoryId) || categoryId <= 0) return res.status(400).json({ error: 'Выберите категорию' });
  const cleanLines = lines.map((line) => ({
    ingredientId: Number(line.ingredientId),
    quantity: Number(line.quantity),
    unit: String(line.unit || 'г').slice(0, 20)
  })).filter((line) => Number.isInteger(line.ingredientId) && line.ingredientId > 0 && line.quantity > 0);
  if (!cleanLines.length) return res.status(400).json({ error: 'Добавьте хотя бы один продукт' });

  const pool = await getPool();
  const names = await pool.request().query(`
    SELECT IngredientId, IngredientName FROM Ingredients WHERE IngredientId IN (${cleanLines.map((line) => line.ingredientId).join(',')})
  `);
  const nameById = new Map(names.recordset.map((row) => [row.IngredientId, row.IngredientName]));
  if (nameById.size !== new Set(cleanLines.map((line) => line.ingredientId)).size) {
    return res.status(400).json({ error: 'Неизвестный продукт в составе' });
  }
  const combined = [title, description, steps, ...nameById.values()].join('\n');
  const verdict = await checkText(combined, 'recipe');
  if (!verdict.ok) return res.status(400).json({ error: `Текст не опубликован: ${verdict.reason}` });

  const category = await pool.request().input('id', sql.Int, categoryId).query('SELECT CategoryId FROM Categories WHERE CategoryId = @id');
  if (!category.recordset[0]) return res.status(400).json({ error: 'Категория не найдена' });

  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const created = await new sql.Request(tx)
      .input('userId', sql.Int, req.user.userId)
      .input('title', sql.NVarChar(200), title.slice(0, 200))
      .input('description', sql.NVarChar(sql.MAX), description || null)
      .input('steps', sql.NVarChar(sql.MAX), steps || null)
      .input('categoryId', sql.Int, categoryId)
      .input('servings', sql.Int, servings)
      .input('cook', sql.Int, Number.isInteger(cookTime) ? cookTime : null)
      .input('source', sql.NVarChar(20), verdict.source || 'filter')
      .query(`
        INSERT INTO UserRecipes (UserId, Title, Description, Steps, CategoryId, Servings, CookTimeMinutes, Status, ModerationSource)
        OUTPUT INSERTED.RecipeDraftId AS Id
        VALUES (@userId, @title, @description, @steps, @categoryId, @servings, @cook, N'pending', @source)
      `);
    const draftId = created.recordset[0].Id;
    for (const line of cleanLines) {
      await new sql.Request(tx)
        .input('draftId', sql.Int, draftId)
        .input('ingredientId', sql.Int, line.ingredientId)
        .input('qty', sql.Decimal(7, 2), line.quantity)
        .input('unit', sql.NVarChar(20), line.unit || 'г')
        .query(`
          INSERT INTO UserRecipeIngredients (RecipeDraftId, IngredientId, Quantity, Unit)
          VALUES (@draftId, @ingredientId, @qty, @unit)
        `);
    }
    await tx.commit();
    res.status(201).json({ id: draftId, status: 'pending', message: 'Рецепт отправлен на проверку' });
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}));

router.get('/client/recipes', authenticate, clientOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const drafts = await pool.request().input('userId', sql.Int, req.user.userId).query(`
    SELECT RecipeDraftId, Title, Description, Steps, CategoryId, Servings, CookTimeMinutes, Status, RejectReason, CreatedAt
    FROM UserRecipes
    WHERE UserId = @userId
    ORDER BY CreatedAt DESC
  `);
  res.json(drafts.recordset);
}));

router.get('/admin/recipe-drafts', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT d.RecipeDraftId, d.Title, d.Description, d.Steps, d.Status, d.CreatedAt, d.RejectReason,
           u.FullName, u.Email, c.CategoryName
    FROM UserRecipes d
    INNER JOIN Users u ON u.UserId = d.UserId
    INNER JOIN Categories c ON c.CategoryId = d.CategoryId
    WHERE d.Status = N'pending'
    ORDER BY d.CreatedAt
  `);
  const drafts = result.recordset;
  // Состав черновиков: продукты + граммы (UserRecipeIngredients)
  const linesByDraft = new Map();
  if (drafts.length) {
    const lines = await pool.request()
      .input('ids', sql.VarChar(200), drafts.map((draft) => draft.RecipeDraftId).join(','))
      .query(`
        SELECT uri.RecipeDraftId, uri.Quantity, uri.Unit, i.IngredientName
        FROM UserRecipeIngredients uri
        INNER JOIN Ingredients i ON i.IngredientId = uri.IngredientId
        WHERE uri.RecipeDraftId IN (SELECT CAST(value AS INT) FROM STRING_SPLIT(@ids, N','))
      `);
    for (const line of lines.recordset) {
      const list = linesByDraft.get(line.RecipeDraftId) || [];
      list.push(`${line.IngredientName} — ${line.Quantity} ${line.Unit}`);
      linesByDraft.set(line.RecipeDraftId, list);
    }
  }
  res.json(drafts.map((draft) => ({
    ...draft,
    ingredients: linesByDraft.get(draft.RecipeDraftId) || []
  })));
}));

router.post('/admin/recipe-drafts/:id/reject', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'Укажите причину отклонения' });
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.Int, Number(req.params.id))
    .input('reason', sql.NVarChar(300), reason.slice(0, 300))
    .query(`
      UPDATE UserRecipes
      SET Status = N'rejected', RejectReason = @reason
      WHERE RecipeDraftId = @id AND Status = N'pending'
    `);
  if (!result.rowsAffected[0]) return res.status(404).json({ error: 'Черновик не найден' });
  res.json({ message: 'Рецепт отклонён' });
}));

router.post('/admin/recipe-drafts/:id/publish', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const draftId = Number(req.params.id);
  const draft = await pool.request().input('id', sql.Int, draftId).query(`
    SELECT RecipeDraftId, Title, Description, Steps, CategoryId, Servings, CookTimeMinutes, Status
    FROM UserRecipes WHERE RecipeDraftId = @id
  `);
  const row = draft.recordset[0];
  if (!row || row.Status !== 'pending') return res.status(404).json({ error: 'Черновик не найден' });
  const lines = await pool.request().input('id', sql.Int, draftId).query(`
    SELECT uri.IngredientId, uri.Quantity, uri.Unit,
           i.CaloriesPer100g, i.ProteinsPer100g, i.FatsPer100g, i.CarbsPer100g
    FROM UserRecipeIngredients uri
    INNER JOIN Ingredients i ON i.IngredientId = uri.IngredientId
    WHERE uri.RecipeDraftId = @id
  `);
  const nutrition = nutritionFromIngredients(lines.recordset.map((line) => ({
    quantity: line.Quantity,
    unit: line.Unit,
    CaloriesPer100g: line.CaloriesPer100g,
    ProteinsPer100g: line.ProteinsPer100g,
    FatsPer100g: line.FatsPer100g,
    CarbsPer100g: line.CarbsPer100g
  })), row.Servings);
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const created = await new sql.Request(tx)
      .input('title', sql.NVarChar(200), row.Title)
      .input('description', sql.NVarChar(sql.MAX), row.Description)
      .input('steps', sql.NVarChar(sql.MAX), row.Steps)
      .input('categoryId', sql.Int, row.CategoryId)
      .input('servings', sql.Int, row.Servings || 1)
      .input('cook', sql.Int, row.CookTimeMinutes)
      .input('calories', sql.Decimal(7, 2), nutrition.calories)
      .input('proteins', sql.Decimal(7, 2), nutrition.proteins)
      .input('fats', sql.Decimal(7, 2), nutrition.fats)
      .input('carbs', sql.Decimal(7, 2), nutrition.carbs)
      .query(`
        INSERT INTO Recipes (Title, Description, Instructions, CategoryId, Servings, CookTimeMinutes, Calories, Proteins, Fats, Carbs)
        OUTPUT INSERTED.RecipeId AS Id
        VALUES (@title, @description, @steps, @categoryId, @servings, @cook, @calories, @proteins, @fats, @carbs)
      `);
    const recipeId = created.recordset[0].Id;
    for (const line of lines.recordset) {
      await new sql.Request(tx)
        .input('recipeId', sql.Int, recipeId)
        .input('ingredientId', sql.Int, line.IngredientId)
        .input('qty', sql.Decimal(7, 2), line.Quantity)
        .input('unit', sql.NVarChar(20), line.Unit)
        .query(`
          INSERT INTO RecipeIngredients (RecipeId, IngredientId, Quantity, Unit)
          VALUES (@recipeId, @ingredientId, @qty, @unit)
        `);
    }
    await new sql.Request(tx)
      .input('id', sql.Int, draftId)
      .input('recipeId', sql.Int, recipeId)
      .query(`
        UPDATE UserRecipes
        SET Status = N'published', PublishedRecipeId = @recipeId, RejectReason = NULL
        WHERE RecipeDraftId = @id
      `);
    await tx.commit();
    res.json({ message: 'Рецепт опубликован', recipeId });
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}));

router.get('/admin/reviews/pending', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT rv.ReviewId, rv.Rating, rv.ReviewText, rv.CreatedAt, u.FullName, r.Title, r.RecipeId
    FROM Reviews rv
    INNER JOIN Users u ON u.UserId = rv.UserId
    INNER JOIN Recipes r ON r.RecipeId = rv.RecipeId
    WHERE rv.IsApproved = 0 AND (rv.ModerationNote IS NULL OR rv.ModerationNote = N'')
    ORDER BY rv.CreatedAt
  `);
  res.json(result.recordset);
}));

router.put('/admin/reviews/:id/approve', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.Int, Number(req.params.id))
    .query(`
      UPDATE Reviews
      SET IsApproved = 1, ModerationNote = NULL
      WHERE ReviewId = @id
    `);
  if (!result.rowsAffected[0]) return res.status(404).json({ error: 'Отзыв не найден' });
  res.json({ message: 'Отзыв опубликован' });
}));

router.put('/admin/reviews/:id/reject', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const reason = String(req.body?.reason || '').trim();
  if (!reason) return res.status(400).json({ error: 'Укажите причину отклонения' });
  if (reason.length > 300) return res.status(400).json({ error: 'Причина длиннее 300 символов' });
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.Int, Number(req.params.id))
    .input('reason', sql.NVarChar(300), reason)
    .query(`
      UPDATE Reviews
      SET IsApproved = 0, ModerationNote = @reason
      WHERE ReviewId = @id
    `);
  if (!result.rowsAffected[0]) return res.status(404).json({ error: 'Отзыв не найден' });
  res.json({ message: 'Отзыв отклонён' });
}));

router.get('/admin/stats', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT r.RecipeId, r.Title, c.CategoryName,
           (SELECT COUNT(*) FROM MenuItems mi WHERE mi.RecipeId = r.RecipeId) AS MenuPicks,
           (SELECT COUNT(*) FROM Favorites f WHERE f.RecipeId = r.RecipeId) AS FavoriteCount
    FROM Recipes r
    INNER JOIN Categories c ON c.CategoryId = r.CategoryId
    ORDER BY MenuPicks DESC, FavoriteCount DESC, r.Title
  `);
  // Популярные поисковые запросы за последние 30 дней (журнал SearchLog, п. 3.2.12)
  const queries = await pool.request().query(`
    SELECT TOP 10 Query, COUNT(*) AS QueryCount
    FROM SearchLog
    WHERE CreatedAt >= DATEADD(DAY, -30, SYSDATETIME())
    GROUP BY Query
    ORDER BY COUNT(*) DESC, Query
  `);
  res.json({
    recipes: result.recordset,
    topQueries: queries.recordset.map((row) => ({ query: row.Query, count: row.QueryCount }))
  });
}));

router.get('/admin/users', authenticate, adminOnly, asyncRoute(async (req, res) => {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT u.UserId, u.Email, u.FullName, u.IsActive, u.CreatedAt, r.RoleName
    FROM Users u
    INNER JOIN Roles r ON r.RoleId = u.RoleId
    ORDER BY u.CreatedAt DESC
  `);
  res.json(result.recordset);
}));

router.get('/files/:entityType/:entityId', authenticate, clientOrAdmin, asyncRoute(async (req, res) => {
  const entityType = req.params.entityType === 'user' ? 'User' : req.params.entityType === 'recipe' ? 'Recipe' : '';
  if (!entityType) return res.status(400).json({ error: 'Неизвестный тип файла' });
  const pool = await getPool();
  const result = await pool.request()
    .input('entityType', sql.NVarChar, entityType)
    .input('entityId', sql.Int, Number(req.params.entityId))
    .query(`
      SELECT FileId, FileName, FilePath, MimeType, IsMain, CreatedAt
      FROM Files
      WHERE EntityType = @entityType AND EntityId = @entityId
      ORDER BY IsMain DESC, CreatedAt DESC
    `);
  res.json(result.recordset);
}));

router.post('/files/upload', authenticate, clientOrAdmin, upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Файл не передан' });
  const folder = req.query.folder === 'users' ? 'users' : 'recipes';
  res.status(201).json({ filePath: `/api/uploads/${folder}/${req.file.filename}` });
}));

router.post('/files/link', authenticate, clientOrAdmin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  const entityType = body.entityType === 'User' || body.entityType === 'Recipe' ? body.entityType : '';
  if (!entityType || !body.entityId || !body.filePath) {
    return res.status(400).json({ error: 'Укажите тип, идентификатор и путь файла' });
  }
  if (entityType === 'User' && req.user.roleId !== ROLES.ADMIN && Number(body.entityId) !== req.user.userId) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const pool = await getPool();
  if (body.isMain) {
    await pool.request()
      .input('entityType', sql.NVarChar, entityType)
      .input('entityId', sql.Int, Number(body.entityId))
      .query('UPDATE Files SET IsMain = 0 WHERE EntityType = @entityType AND EntityId = @entityId');
  }
  await pool.request()
    .input('entityType', sql.NVarChar, entityType)
    .input('entityId', sql.Int, Number(body.entityId))
    .input('fileName', sql.NVarChar, body.fileName || 'file')
    .input('filePath', sql.NVarChar, body.filePath)
    .input('mimeType', sql.NVarChar, body.mimeType || null)
    .input('isMain', sql.Bit, asBool(body.isMain))
    .query(`
      INSERT INTO Files (EntityType, EntityId, FileName, FilePath, MimeType, IsMain)
      VALUES (@entityType, @entityId, @fileName, @filePath, @mimeType, @isMain)
    `);
  if (entityType === 'Recipe' && body.isMain) {
    await pool.request()
      .input('id', sql.Int, Number(body.entityId))
      .input('filePath', sql.NVarChar, body.filePath)
      .query('UPDATE Recipes SET ImagePath = @filePath WHERE RecipeId = @id');
  }
  res.status(201).json({ message: 'Файл привязан' });
}));

module.exports = router;
