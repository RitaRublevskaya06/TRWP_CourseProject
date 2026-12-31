const { getPool, sql } = require('../src/config/db');

const names = [
  'Мясо',
  'Птица',
  'Рыба',
  'Молочное',
  'Крупы и макароны',
  'Овощи',
  'Фрукты',
  'Яйца',
  'Масла',
  'Напитки',
  'Прочее'
];

async function main() {
  const pool = await getPool();
  const rows = await pool.request().query('SELECT TypeId, TypeName FROM IngredientTypes ORDER BY TypeId');
  console.log(rows.recordset.map((row) => `${row.TypeId}: ${row.TypeName}`).join('\n'));
  for (let i = 0; i < rows.recordset.length && i < names.length; i += 1) {
    await pool.request()
      .input('id', sql.Int, rows.recordset[i].TypeId)
      .input('name', sql.NVarChar(50), names[i])
      .query('UPDATE IngredientTypes SET TypeName = @name WHERE TypeId = @id');
  }
  const after = await pool.request().query('SELECT TypeId, TypeName FROM IngredientTypes ORDER BY TypeId');
  console.log('---');
  console.log(after.recordset.map((row) => `${row.TypeId}: ${row.TypeName}`).join('\n'));
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
