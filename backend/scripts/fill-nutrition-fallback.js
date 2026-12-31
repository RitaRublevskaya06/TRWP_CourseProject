// Дозаполняет КБЖУ на 100 г активным ингредиентам, у которых калории не заполнены.
// Кладём типовые табличные значения; заполненные поля не трогаем.
// Запуск: node scripts/fill-nutrition-fallback.js
const { getPool, sql } = require('../src/config/db');

const FALLBACK = {
  'масло топленое': { calories: 892, proteins: 0.3, fats: 99.0, carbs: 0 },
  'сливки 10%': { calories: 118, proteins: 2.6, fats: 10.0, carbs: 3.6 },
  'сливки 20%': { calories: 207, proteins: 2.5, fats: 20.0, carbs: 3.6 },
  'кефир': { calories: 50, proteins: 3.0, fats: 1.5, carbs: 4.7 },
  'молоко': { calories: 60, proteins: 3.0, fats: 3.6, carbs: 4.7 },
  'творог': { calories: 71, proteins: 16.5, fats: 1.0, carbs: 1.8 },
  'сметана': { calories: 194, proteins: 2.5, fats: 19.0, carbs: 3.6 },
  'сыр': { calories: 356, proteins: 24.0, fats: 29.0, carbs: 0 }
};

function normalizeName(name) {
  return String(name || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

async function main() {
  const pool = await getPool();
  const rows = await pool.request().query(`
    SELECT IngredientId, IngredientName, CaloriesPer100g, ProteinsPer100g, FatsPer100g, CarbsPer100g
    FROM Ingredients
    WHERE IsActive = 1 AND CaloriesPer100g IS NULL
    ORDER BY IngredientId
  `);
  let filled = 0;
  let skipped = [];
  for (const row of rows.recordset) {
    const key = normalizeName(row.IngredientName);
    const values = FALLBACK[key]
      || Object.entries(FALLBACK).find(([stub]) => key.startsWith(stub))?.[1];
    if (!values) {
      skipped.push(row.IngredientName);
      continue;
    }
    await pool.request()
      .input('id', sql.Int, row.IngredientId)
      .input('calories', sql.Decimal(7, 2), values.calories)
      .input('proteins', sql.Decimal(6, 2), values.proteins)
      .input('fats', sql.Decimal(6, 2), values.fats)
      .input('carbs', sql.Decimal(6, 2), values.carbs)
      .query(`UPDATE Ingredients
              SET CaloriesPer100g = @calories, ProteinsPer100g = @proteins, FatsPer100g = @fats, CarbsPer100g = @carbs
              WHERE IngredientId = @id`);
    console.log(`+ ${row.IngredientName}: ${values.calories} ккал · Б ${values.proteins} · Ж ${values.fats} · У ${values.carbs}`);
    filled += 1;
  }
  console.log(`Заполнено: ${filled}. Пропущены (нет значений в справочнике скрипта): ${skipped.join(', ') || '—'}`);
  await pool.close();
  process.exit(0);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
