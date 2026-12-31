const fs = require('fs');
const path = require('path');

const REMOVE = new Set([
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

const extraPath = path.join(__dirname, '..', 'sql', 'recipes_extra.json');
const extra = JSON.parse(fs.readFileSync(extraPath, 'utf8'));
const kept = extra.filter((row) => !REMOVE.has(row.title));
if (kept.length === extra.length) {
  console.log('recipes_extra.json: titles not found, count still', extra.length);
} else {
  fs.writeFileSync(extraPath, `${JSON.stringify(kept, null, 2)}\n`);
  console.log(`recipes_extra.json: ${extra.length} -> ${kept.length}`);
}
