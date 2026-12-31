const { interpretAllergyText } = require('../src/services/allergyText');

const allergens = [
  { id: 1, name: 'Лактоза' },
  { id: 2, name: 'Орехи' },
  { id: 3, name: 'Мёд' }
];
const ingredients = [
  { id: 6, name: 'Банан' },
  { id: 2, name: 'Молоко' }
];

describe('разбор своей аллергии', () => {
  test('знакомое слово становится аллергеном, незнакомое остаётся текстом', () => {
    const parsed = interpretAllergyText('арахис, киви', allergens, ingredients);
    expect(parsed.allergenIds).toEqual([2]);
    expect(parsed.customTerms).toEqual(['киви']);
  });

  test('мёд и молоко читаются как аллерген лактозы или мёда', () => {
    const parsed = interpretAllergyText('аллергия на молоко, мёд', allergens, ingredients);
    expect(parsed.allergenIds).toEqual([1, 3]);
    expect(parsed.customTerms).toEqual([]);
  });

  test('продукт без аллергена уходит в нелюбимые', () => {
    const parsed = interpretAllergyText('банан', allergens, ingredients);
    expect(parsed.ingredientIds).toEqual([6]);
  });
});