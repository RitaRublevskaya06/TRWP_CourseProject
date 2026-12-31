/**
 * Загрузка sql/recipes_extra.json в PRIMERSRecipePlannerDB.
 * Повторный запуск не создаёт блюда с тем же названием.
 * КБЖУ считается из продуктов. У старых рецептов шаги разносятся по строкам.
 *
 * Из папки backend: node scripts/load-recipes.js
 */
const fs = require('fs');
const path = require('path');
const { getPool, sql } = require('../src/config/db');

const filePath = path.join(__dirname, '..', '..', 'sql', 'recipes_extra.json');

function round2(value) {
  return Math.round(value * 100) / 100;
}

function nutrition(lines, servings) {
  let calories = 0;
  let proteins = 0;
  let fats = 0;
  let carbs = 0;
  for (const line of lines) {
    const factor = line.unit === 'шт' ? line.quantity : line.quantity / 100;
    calories += line.calories * factor;
    proteins += line.proteins * factor;
    fats += line.fats * factor;
    carbs += line.carbs * factor;
  }
  const portion = Math.max(1, servings || 1);
  return {
    calories: round2(calories / portion),
    proteins: round2(proteins / portion),
    fats: round2(fats / portion),
    carbs: round2(carbs / portion)
  };
}

function stepsText(steps) {
  return steps.map((step, index) => `${index + 1}. ${step}`).join('\n');
}

function withLineBreaks(text) {
  const parts = String(text || '').trim().split(/\s*(?=\d+\.\s)/).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return text;
  return parts.join('\n');
}

async function main() {
  const recipes = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const titles = new Set();
  for (const recipe of recipes) {
    if (titles.has(recipe.title)) throw new Error(`Повтор названия в файле: ${recipe.title}`);
    titles.add(recipe.title);
  }

  const pool = await getPool();
  const ingredients = await pool.request().query(`
    SELECT IngredientId, IngredientName, CaloriesPer100g, ProteinsPer100g, FatsPer100g, CarbsPer100g
    FROM Ingredients
  `);
  const byName = new Map(ingredients.recordset.map((row) => [row.IngredientName, row]));
  const categories = await pool.request().query('SELECT CategoryId, CategoryName FROM Categories');
  const categoryId = new Map(categories.recordset.map((row) => [row.CategoryName, row.CategoryId]));

  let inserted = 0;
  let skipped = 0;
  for (const recipe of recipes) {
    const category = categoryId.get(recipe.category);
    if (!category) throw new Error(`Нет категории: ${recipe.category}`);
    const lines = recipe.ingredients.map((item) => {
      const found = byName.get(item.name);
      if (!found) throw new Error(`Нет продукта «${item.name}» в блюде «${recipe.title}»`);
      return {
        id: found.IngredientId,
        quantity: Number(item.quantity),
        unit: item.unit,
        calories: Number(found.CaloriesPer100g),
        proteins: Number(found.ProteinsPer100g),
        fats: Number(found.FatsPer100g),
        carbs: Number(found.CarbsPer100g)
      };
    });
    const exists = await pool.request()
      .input('title', sql.NVarChar, recipe.title)
      .query('SELECT RecipeId FROM Recipes WHERE Title = @title');
    if (exists.recordset[0]) {
      skipped += 1;
      continue;
    }
    const food = nutrition(lines, recipe.servings);
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      const created = await new sql.Request(tx)
        .input('title', sql.NVarChar, recipe.title)
        .input('description', sql.NVarChar, recipe.description)
        .input('instructions', sql.NVarChar, stepsText(recipe.steps))
        .input('categoryId', sql.Int, category)
        .input('servings', sql.Int, recipe.servings)
        .input('minutes', sql.Int, recipe.minutes)
        .input('calories', sql.Decimal(8, 2), food.calories)
        .input('proteins', sql.Decimal(8, 2), food.proteins)
        .input('fats', sql.Decimal(8, 2), food.fats)
        .input('carbs', sql.Decimal(8, 2), food.carbs)
        .query(`
          INSERT INTO Recipes
            (Title, Description, Instructions, CategoryId, Servings, CookTimeMinutes, Calories, Proteins, Fats, Carbs)
          OUTPUT INSERTED.RecipeId
          VALUES
            (@title, @description, @instructions, @categoryId, @servings, @minutes, @calories, @proteins, @fats, @carbs)
        `);
      const recipeId = created.recordset[0].RecipeId;
      for (const line of lines) {
        await new sql.Request(tx)
          .input('recipeId', sql.Int, recipeId)
          .input('ingredientId', sql.Int, line.id)
          .input('quantity', sql.Decimal(7, 2), line.quantity)
          .input('unit', sql.NVarChar, line.unit)
          .query(`
            INSERT INTO RecipeIngredients (RecipeId, IngredientId, Quantity, Unit)
            VALUES (@recipeId, @ingredientId, @quantity, @unit)
          `);
      }
      await tx.commit();
      inserted += 1;
    } catch (error) {
      await tx.rollback();
      throw error;
    }
  }

  const current = await pool.request().query('SELECT RecipeId, Instructions FROM Recipes');
  let rewritten = 0;
  for (const row of current.recordset) {
    const next = withLineBreaks(row.Instructions);
    if (next && next !== row.Instructions) {
      await pool.request()
        .input('id', sql.Int, row.RecipeId)
        .input('instructions', sql.NVarChar, next)
        .query('UPDATE Recipes SET Instructions = @instructions WHERE RecipeId = @id');
      rewritten += 1;
    }
  }

  const total = await pool.request().query('SELECT COUNT(*) AS Total FROM Recipes');
  console.log(`В файле: ${recipes.length}. Добавлено: ${inserted}. Уже были: ${skipped}. Шаги разнесены по строкам: ${rewritten}. Всего в базе: ${total.recordset[0].Total}.`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
