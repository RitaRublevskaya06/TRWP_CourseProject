/**
 * Разбор свободной фразы про аллергию или продукт.
 * Сначала ищет совпадение в справочнике и синонимах, иначе оставляет фразу как личное ограничение.
 */

const SYNONYMS = [
  { allergen: 'глютен', stems: ['глютен', 'пшени', 'ячмен', 'рожь', 'ржаной'] },
  { allergen: 'лактоза', stems: ['лактоз', 'молоч', 'молоко', 'творог', 'сливк', 'йогурт', 'кефир'] },
  { allergen: 'орехи', stems: ['орех', 'миндал', 'фундук', 'кешью', 'грецк', 'фисташ', 'пекан', 'арахис'] },
  { allergen: 'арахис', stems: ['арахис'] },
  { allergen: 'цитрусовые', stems: ['цитрус', 'апельсин', 'мандарин', 'грейпфрут', 'лайм'] },
  { allergen: 'морепродукты', stems: ['морепродукт', 'кревет', 'краб', 'мидии', 'кальмар', 'устриц'] },
  { allergen: 'яйца', stems: ['яйц', 'яичн'] },
  { allergen: 'рыба', stems: ['рыба', 'рыбу', 'рыбн', 'лосос', 'тунец', 'треск', 'сельдь'] },
  { allergen: 'соя', stems: ['соев', 'соя', 'тофу'] },
  { allergen: 'мёд', stems: ['мёд', 'мед'] },
  { allergen: 'кунжут', stems: ['кунжут', 'тахин'] },
  { allergen: 'горчица', stems: ['горчиц'] },
  { allergen: 'клубника', stems: ['клубник'] },
  { allergen: 'грибы', stems: ['гриб', 'шампиньон'] },
  { allergen: 'шоколад', stems: ['шоколад', 'какао'] },
  { allergen: 'чеснок', stems: ['чеснок', 'чесноч'] }
];

function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitPhrases(text) {
  return String(text || '')
    .split(/[,;\n]+/)
    .map((part) => normalize(part).replace(/^(аллергия на|аллергия|не ем|не люблю|без)\s+/, '').trim())
    .filter((part) => part.length >= 2);
}

function sameName(left, right) {
  return normalize(left) === normalize(right);
}

function matchAllergen(phrase, allergens) {
  const exact = allergens.find((item) => sameName(item.name, phrase));
  if (exact) return exact;
  const contained = allergens.find((item) => {
    const name = normalize(item.name);
    return name.length >= 3 && (phrase.includes(name) || name.includes(phrase));
  });
  if (contained) return contained;
  const hits = SYNONYMS.filter((item) => item.stems.some((stem) => phrase.includes(normalize(stem))));
  for (const item of hits) {
    const row = allergens.find((allergen) => normalize(allergen.name) === normalize(item.allergen));
    if (row) return row;
  }
  return null;
}

function matchIngredient(phrase, ingredients) {
  return ingredients.find((item) => {
    const name = normalize(item.name);
    return name.length >= 3 && (name.includes(phrase) || phrase.includes(name));
  }) || null;
}

function unique(items) {
  return [...new Set(items)];
}

function interpretAllergyText(text, allergens, ingredients) {
  const allergenIds = [];
  const ingredientIds = [];
  const customTerms = [];
  const understood = [];

  for (const phrase of splitPhrases(text)) {
    const allergen = matchAllergen(phrase, allergens);
    if (allergen) {
      allergenIds.push(allergen.id);
      understood.push(`«${phrase}» → аллерген «${allergen.name}»`);
      continue;
    }
    const ingredient = matchIngredient(phrase, ingredients);
    if (ingredient) {
      ingredientIds.push(ingredient.id);
      understood.push(`«${phrase}» → нелюбимый продукт «${ingredient.name}»`);
      continue;
    }
    customTerms.push(phrase);
    understood.push(`«${phrase}» сохранено как своё ограничение`);
  }

  return {
    allergenIds: unique(allergenIds),
    ingredientIds: unique(ingredientIds),
    customTerms: unique(customTerms),
    understood
  };
}

function noteToTerms(note) {
  return splitPhrases(note);
}

function termsToNote(terms) {
  return unique((terms || []).map((term) => normalize(term)).filter((term) => term.length >= 2)).join(', ');
}

module.exports = {
  interpretAllergyText,
  noteToTerms,
  termsToNote,
  normalize
};
