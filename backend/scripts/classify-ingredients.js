const { getPool, sql } = require('../src/config/db');

function typeNameOf(name) {
  const text = String(name || '').toLowerCase();
  const has = (...parts) => parts.some((part) => text.includes(part));
  if (has('куриц', 'индейк', 'утк')) return 'Птица';
  if (has('свинин', 'говядин', 'бекон', 'ветчин', 'фарш')) return 'Мясо';
  if (has('лосос', 'треск', 'рыб', 'кревет', 'тунец')) return 'Рыба';
  if (has('молок', 'кефир', 'йогурт', 'творог', 'сыр', 'сметан', 'сливк')) return 'Молочное';
  if (has('греч', 'рис', 'овсян', 'макарон', 'мука', 'перлов', 'пшено', 'булгур')) return 'Крупы и макароны';
  if (has('яблок', 'банан', 'клубник', 'изюм', 'лимон')) return 'Фрукты';
  if (has('картоф', 'морков', 'лук', 'кабач', 'тыкв', 'огурец', 'помидор', 'капуст', 'шпинат', 'брокколи', 'перец', 'чеснок')) return 'Овощи';
  if (has('яйц')) return 'Яйца';
  if (has('масло')) return 'Масла';
  if (has('вода', 'сок', 'чай', 'кофе')) return 'Напитки';
  return 'Прочее';
}

async function main() {
  const pool = await getPool();
  const types = await pool.request().query('SELECT TypeId, TypeName FROM IngredientTypes');
  const byName = new Map(types.recordset.map((row) => [row.TypeName, row.TypeId]));
  const ingredients = await pool.request().query('SELECT IngredientId, IngredientName FROM Ingredients');
  for (const row of ingredients.recordset) {
    const typeName = typeNameOf(row.IngredientName);
    const typeId = byName.get(typeName);
    if (!typeId) continue;
    await pool.request()
      .input('id', sql.Int, row.IngredientId)
      .input('typeId', sql.Int, typeId)
      .query('UPDATE Ingredients SET TypeId = @typeId WHERE IngredientId = @id');
  }
  const sample = await pool.request().query(`
    SELECT i.IngredientName, t.TypeName
    FROM Ingredients i
    LEFT JOIN IngredientTypes t ON t.TypeId = i.TypeId
    WHERE i.IngredientName IN (N'Вода', N'Говядина')
    ORDER BY i.IngredientName
  `);
  console.log(sample.recordset.map((row) => `${row.IngredientName}: ${row.TypeName}`).join('\n'));
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
