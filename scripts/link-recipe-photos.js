/**
 * Соотносит название блюда с файлом фото и пишет путь в Recipes.ImagePath.
 * Источник файлов: PWS_CourseProject/images
 * Куда копирует: backend/uploads/recipes
 * Список пар: scripts/recipe-photos.txt (название<TAB>файл.jpg)
 *
 * Запуск из папки проекта:
 *   node scripts/link-recipe-photos.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const mapFile = path.join(__dirname, 'recipe-photos.txt');
const sourceDir = path.join(root, 'images');
const destDir = path.join(root, 'backend', 'uploads', 'recipes');

const SKIP = new Set([
  'Треска с кабачком и огурцом',
  'Суп из брокколи с сыром',
  'Тыквенный суп',
  'Салат с говядиной',
  'Салат с горчичной заправкой',
  'Салат с сыром',
  'Салат с треской и картофелем',
  'Тёплый картофельный салат',
  'Слоёный творог с яблоком',
  'Овощи с чесночным йогуртом'
]);

function parseMap() {
  return fs.readFileSync(mapFile, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const [title, file] = line.split('\t');
    return { title: title.trim(), file: (file || '').trim() };
  }).filter((row) => row.title && row.file && !SKIP.has(row.title));
}

function sqlLiteral(value) {
  return `N'${String(value).replace(/'/g, "''")}'`;
}

function main() {
  fs.mkdirSync(destDir, { recursive: true });
  const rows = parseMap();
  const missingFiles = [];
  const copied = [];
  const updates = [];

  for (const row of rows) {
    const from = path.join(sourceDir, row.file);
    if (!fs.existsSync(from)) {
      missingFiles.push(row);
      continue;
    }
    const to = path.join(destDir, row.file);
    fs.copyFileSync(from, to);
    copied.push(row);
    const url = `/api/uploads/recipes/${row.file}`;
    updates.push(`UPDATE Recipes SET ImagePath = ${sqlLiteral(url)} WHERE Title = ${sqlLiteral(row.title)};`);
  }

  const sqlPath = path.join(__dirname, 'link-recipe-photos.sql');
  fs.writeFileSync(sqlPath, `${updates.join('\n')}\n`, 'utf8');
  execFileSync('sqlcmd', [
    '-S', 'localhost', '-E', '-C', '-f', '65001',
    '-d', 'PRIMERSRecipePlannerDB',
    '-i', sqlPath
  ], { stdio: 'inherit' });
  fs.unlinkSync(sqlPath);

  console.log(`Скопировано фото: ${copied.length}`);
  console.log(`Нет файла: ${missingFiles.length}`);
  missingFiles.slice(0, 20).forEach((row) => console.log(`  нет ${row.file} для «${row.title}»`));
}

main();
