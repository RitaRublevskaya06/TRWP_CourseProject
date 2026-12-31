/**
 * Убирает слишком простые рецепты и дописывает состав у однотипных тарелок.
 * Обновляет sql/recipes_extra.json и те же блюда в базе.
 *
 * Из папки backend: node scripts/refine-recipes.js
 */
const fs = require('fs');
const path = require('path');
const { getPool, sql } = require('../src/config/db');

const filePath = path.join(__dirname, '..', '..', 'sql', 'recipes_extra.json');

const dropTitles = new Set([
  'Какао на молоке',
  'Кефир с бананом',
  'Гречка с кефиром',
  'Творог с кукурузой',
  'Овсянка с какао',
  'Яичница',
  'Яйцо с брокколи',
  'Яичница с кабачком',
  'Банан с мёдом',
  'Яблоко с мёдом',
  'Миндаль с мёдом',
  'Кунжут с мёдом',
  'Сметана с бананом',
  'Тыква с мёдом',
  'Клубника со сметаной',
  'Клубника с бананом',
  'Какао со сметаной',
  'Сметана с яблоком',
  'Банановый десерт с какао',
  'Банан со сметаной и какао',
  'Творожный десерт с какао'
]);

const accents = [
  ['Помидор', 80, 'г', 'помидор дольками'],
  ['Огурец', 70, 'г', 'огурец'],
  ['Шпинат', 40, 'г', 'горсть шпината'],
  ['Морковь', 60, 'г', 'морковь кружками'],
  ['Шампиньоны', 70, 'г', 'шампиньоны'],
  ['Кукуруза', 40, 'г', 'кукурузу'],
  ['Чеснок', 3, 'г', 'давленый чеснок'],
  ['Лимон', 8, 'г', 'дольку лимона']
];

function ing(name, quantity, unit) {
  return { name, quantity, unit };
}

function add(recipe, name, quantity, unit) {
  if (recipe.ingredients.some((item) => item.name === name)) return;
  recipe.ingredients.push(ing(name, quantity, unit));
  recipe.changed = true;
}

function dish(title, description, category, minutes, steps, items, servings = 1) {
  return { title, description, category, servings, minutes, steps, ingredients: items, changed: true };
}

const additions = [
  dish('Гречка с яйцом и шпинатом', 'Гречка, яйцо и шпинат на одной тарелке.', 'Завтрак', 20, [
    'Гречку промыть и варить в воде 15 минут.',
    'Шпинат прогреть на масле минуту, пока он не осядет.',
    'Яйцо пожарить глазуньей на той же сковороде.',
    'Выложить гречку, сверху шпинат и яйцо.'
  ], [ing('Гречка', 60, 'г'), ing('Вода', 140, 'мл'), ing('Яйцо куриное', 1, 'шт'), ing('Шпинат', 40, 'г'), ing('Оливковое масло', 6, 'г')]),
  dish('Омлет с помидором и сыром', 'Омлет, в котором помидор и сыр готовятся вместе с яйцом, а не лежат рядом.', 'Завтрак', 15, [
    'Помидор нарезать кубиками и прогреть на масле 2 минуты.',
    'Яйца слегка взбить и вылить на помидор.',
    'Посыпать сыром, накрыть и держать ещё 2 минуты, пока сыр не расплавится.'
  ], [ing('Яйцо куриное', 2, 'шт'), ing('Помидор', 80, 'г'), ing('Сыр твёрдый', 25, 'г'), ing('Оливковое масло', 6, 'г')]),
  dish('Тыквенная каша с яблоком', 'Рис, тыква и яблоко варятся в молоке до мягкой каши.', 'Завтрак', 25, [
    'Тыкву и яблоко нарезать мелкими кубиками.',
    'Рис залить молоком, добавить тыкву и варить 15 минут.',
    'Положить яблоко и варить ещё 5 минут, пока рис не станет мягким.'
  ], [ing('Рис', 50, 'г'), ing('Тыква', 100, 'г'), ing('Яблоко', 70, 'г'), ing('Молоко', 180, 'мл')]),
  dish('Овсянка с творогом и яблоком', 'Тёплая овсянка, холодный творог и яблоко кладутся слоями.', 'Завтрак', 12, [
    'Хлопья залить молоком и варить 6 минут.',
    'Яблоко нарезать кубиками.',
    'В тарелку выложить кашу, сверху творог и яблоко. Не перемешивать до подачи.'
  ], [ing('Овсяные хлопья', 45, 'г'), ing('Молоко', 150, 'мл'), ing('Творог 5%', 60, 'г'), ing('Яблоко', 70, 'г')]),
  dish('Творог с яблоком и овсянкой', 'Сытный перекус: творог, яблоко и ложка хлопьев.', 'Перекус', 5, [
    'Хлопья залить двумя ложками воды и оставить на 2 минуты.',
    'Яблоко натереть или нарезать мелко.',
    'Смешать с творогом. Хлопья дают сытость, творог — белок.'
  ], [ing('Творог 5%', 120, 'г'), ing('Яблоко', 80, 'г'), ing('Овсяные хлопья', 20, 'г'), ing('Вода', 30, 'мл')]),
  dish('Йогурт с бананом и миндалём', 'Йогурт с бананом и рубленым миндалём. Это уже миска, а не два продукта рядом.', 'Перекус', 5, [
    'Миндаль порубить ножом.',
    'Банан нарезать кружками.',
    'Выложить в йогурт и перемешать, чтобы орех не остался горстью сверху.'
  ], [ing('Йогурт натуральный', 150, 'г'), ing('Банан', 70, 'г'), ing('Миндаль', 12, 'г')]),
  dish('Кефир с яблоком и хлопьями', 'Кефир густеет от хлопьев, яблоко добавляет вкус.', 'Перекус', 5, [
    'Хлопья засыпать в кефир и подождать 3 минуты.',
    'Яблоко нарезать соломкой и вмешать.',
    'Есть ложкой: это уже не стакан кефира.'
  ], [ing('Кефир 1%', 180, 'мл'), ing('Овсяные хлопья', 25, 'г'), ing('Яблоко', 70, 'г')]),
  dish('Фасоль с помидором и луком', 'Тёплая фасоль с помидором и луком. Перекус, который держит до ужина.', 'Перекус', 12, [
    'Лук мелко нарезать и прогреть на масле 3 минуты.',
    'Добавить помидор кубиками и фасоль, прогреть ещё 4 минуты.',
    'Снять с огня. Фасоль должна остаться целой, не кашей.'
  ], [ing('Фасоль отварная', 120, 'г'), ing('Помидор', 80, 'г'), ing('Лук репчатый', 30, 'г'), ing('Оливковое масло', 6, 'г')]),
  dish('Индейка с огурцом и йогуртом', 'Холодная индейка, огурец и ложка йогурта.', 'Перекус', 15, [
    'Индейку нарезать тонкими ломтиками и обжарить по 2 минуты с каждой стороны.',
    'Огурец нарезать наискосок.',
    'Йогурт подать отдельно, чтобы мясо не раскисло.'
  ], [ing('Индейка', 90, 'г'), ing('Огурец', 70, 'г'), ing('Йогурт натуральный', 40, 'г'), ing('Оливковое масло', 4, 'г')]),
  dish('Творог с клубникой и миндалём', 'Творог, клубника и немного миндаля.', 'Перекус', 5, [
    'Клубнику разрезать пополам.',
    'Миндаль порубить.',
    'Смешать с творогом прямо перед едой, иначе ягода даст сок.'
  ], [ing('Творог 5%', 120, 'г'), ing('Клубника', 70, 'г'), ing('Миндаль', 10, 'г')]),
  dish('Кукуруза с фасолью и помидором', 'Три продукта, которые вместе похожи на тёплый салат, а не на гарнир из банки.', 'Перекус', 10, [
    'Помидор нарезать кубиками.',
    'Фасоль и кукурузу прогреть 3 минуты.',
    'Смешать с помидором и маслом. Подавать тёплым.'
  ], [ing('Кукуруза', 60, 'г'), ing('Фасоль отварная', 80, 'г'), ing('Помидор', 70, 'г'), ing('Оливковое масло', 5, 'г')]),
  dish('Сыр с помидором и огурцом', 'Ломтики сыра между помидором и огурцом.', 'Перекус', 5, [
    'Помидор и огурец нарезать кружками.',
    'Сыр нарезать тонкими ломтиками.',
    'Собрать стопкой: огурец, сыр, помидор. Есть сразу, пока сыр не потёк.'
  ], [ing('Сыр твёрдый', 30, 'г'), ing('Помидор', 80, 'г'), ing('Огурец', 60, 'г'), ing('Оливковое масло', 4, 'г')]),
  dish('Брокколи с яйцом и сыром', 'Небольшая порция брокколи под яйцом и сыром.', 'Перекус', 15, [
    'Брокколи варить 4 минуты и откинуть на дуршлаг.',
    'На масле пожарить яйцо.',
    'Сыр положить на горячую брокколи, сверху яйцо.'
  ], [ing('Брокколи', 100, 'г'), ing('Яйцо куриное', 1, 'шт'), ing('Сыр твёрдый', 20, 'г'), ing('Оливковое масло', 5, 'г'), ing('Вода', 300, 'мл')]),
  dish('Яблоко с творогом и мёдом', 'Яблоко, ложка творога и немного мёда. Мёд здесь добавка, не всё блюдо.', 'Перекус', 5, [
    'У яблока вырезать сердцевину, не разрезая до дна.',
    'Смешать творог с мёдом и начинить яблоко.',
    'Есть сразу. Если нужен тёплый вариант, 8 минут при 180 °C.'
  ], [ing('Яблоко', 140, 'г'), ing('Творог 5%', 50, 'г'), ing('Мёд', 8, 'г')]),
  dish('Тофу с огурцом и лимоном', 'Холодный тофу с огурцом и лимоном. Подходит, когда нужен перекус без молока и мяса.', 'Перекус', 8, [
    'Тофу нарезать брусками и обсушить.',
    'Огурец нарезать тонкими пластинами.',
    'Сбрызнуть маслом и лимоном. Не солить заранее: лимон и так кислый.'
  ], [ing('Тофу', 100, 'г'), ing('Огурец', 70, 'г'), ing('Лимон', 8, 'г'), ing('Оливковое масло', 5, 'г')]),
  dish('Тыква с творогом в духовке', 'Тыква и творог запекаются вместе. Это десерт, не гарнир.', 'Десерт', 30, [
    'Тыкву нарезать кубиками и выложить в форму.',
    'Творог смешать с изюмом и выложить сверху.',
    'Печь при 180 °C 25 минут, пока тыква не станет мягкой вилкой.'
  ], [ing('Тыква', 180, 'г'), ing('Творог 5%', 80, 'г'), ing('Изюм', 15, 'г')], 1),
  dish('Клубника с творогом и орехом', 'Клубника, творог и миндаль. Орех добавляется в конце, чтобы хрустел.', 'Десерт', 5, [
    'Клубнику разрезать.',
    'Творог разложить по креманке, сверху ягоду.',
    'Посыпать рубленым миндалём.'
  ], [ing('Клубника', 90, 'г'), ing('Творог 5%', 90, 'г'), ing('Миндаль', 10, 'г')]),
  dish('Творог с какао и бананом', 'Творог растирается с какао и бананом до крема, без отдельной горсти какао сверху.', 'Десерт', 7, [
    'Банан размять вилкой.',
    'Вмешать творог и какао до однородного цвета.',
    'Охладить 10 минут, если есть время: так вкус какао спокойнее.'
  ], [ing('Творог 5%', 120, 'г'), ing('Банан', 70, 'г'), ing('Какао', 6, 'г')])
];

const patches = {
  'Овсянка на воде': (recipe) => {
    add(recipe, 'Яблоко', 80, 'г');
    recipe.description = 'Овсянка на воде с яблоком, без молока.';
    recipe.steps = [
      'Хлопья залить водой и варить 6 минут, помешивая.',
      'Яблоко нарезать кубиками и положить за минуту до готовности.',
      'Снять с огня и дать постоять 2 минуты под крышкой.'
    ];
    recipe.minutes = 12;
    recipe.changed = true;
  },
  'Овсянка с изюмом': (recipe) => {
    add(recipe, 'Яблоко', 70, 'г');
    recipe.description = 'Молочная овсянка с изюмом и яблоком.';
    recipe.steps = [
      'Изюм залить ложкой горячей воды на 5 минут.',
      'Хлопья варить в молоке 6 минут.',
      'Вмешать изюм и кубики яблока, прогреть ещё минуту.'
    ];
    recipe.changed = true;
  },
  'Овсянка с яблоком': (recipe) => {
    add(recipe, 'Миндаль', 10, 'г');
    recipe.steps = [
      'Хлопья варить в воде 6 минут.',
      'Яблоко нарезать кубиками и положить в кашу.',
      'Сверху посыпать рубленым миндалём уже в тарелке.'
    ];
    recipe.changed = true;
  },
  'Овсянка с мёдом': (recipe) => {
    add(recipe, 'Яблоко', 60, 'г');
    recipe.steps = [
      'Хлопья варить в молоке 6 минут.',
      'Яблоко нарезать и положить в кашу.',
      'Мёд вмешать уже вне плиты, иначе он теряет аромат.'
    ];
    recipe.changed = true;
  },
  'Овсянка с клубникой': (recipe) => {
    add(recipe, 'Творог 5%', 40, 'г');
    recipe.steps = [
      'Хлопья варить в молоке 6 минут и слегка остудить.',
      'Клубнику разрезать.',
      'Рядом с кашей положить творог и клубнику, не варить ягоду.'
    ];
    recipe.changed = true;
  },
  'Творог с бананом': (recipe) => {
    add(recipe, 'Овсяные хлопья', 20, 'г');
    add(recipe, 'Мёд', 6, 'г');
    recipe.description = 'Творог с бананом, хлопьями и ложкой мёда.';
    recipe.steps = [
      'Хлопья смочить ложкой воды.',
      'Банан нарезать кружками.',
      'Смешать творог, банан, хлопья и мёд.'
    ];
    recipe.changed = true;
  },
  'Творог с клубникой': (recipe) => {
    add(recipe, 'Йогурт натуральный', 40, 'г');
    recipe.steps = [
      'Клубнику разрезать пополам.',
      'Творог размять с йогуртом.',
      'Выложить ягоду сверху, не растирая её в кашу.'
    ];
    recipe.changed = true;
  },
  'Творог с мёдом': (recipe) => {
    add(recipe, 'Яблоко', 70, 'г');
    recipe.steps = [
      'Яблоко нарезать кубиками.',
      'Творог смешать с мёдом.',
      'Яблоко вмешать перед подачей.'
    ];
    recipe.changed = true;
  },
  'Творог с изюмом': (recipe) => {
    add(recipe, 'Яблоко', 60, 'г');
    add(recipe, 'Овсяные хлопья', 15, 'г');
    recipe.steps = [
      'Изюм залить горячей водой на 5 минут и слить воду.',
      'Смешать творог, изюм, хлопья и кубики яблока.'
    ];
    recipe.changed = true;
  },
  'Яичница с сыром': (recipe) => {
    add(recipe, 'Помидор', 60, 'г');
    add(recipe, 'Шпинат', 25, 'г');
    recipe.description = 'Яичница с сыром, помидором и шпинатом.';
    recipe.steps = [
      'Помидор и шпинат прогреть на масле 2 минуты.',
      'Вылить яйца, не перемешивая белок с желтком.',
      'Посыпать сыром, накрыть на минуту и снять с огня.'
    ];
    recipe.changed = true;
  },
  'Яичница с помидорами': (recipe) => {
    add(recipe, 'Шпинат', 25, 'г');
    add(recipe, 'Чеснок', 3, 'г');
    recipe.steps = [
      'Чеснок и помидор прогреть на масле 2 минуты.',
      'Добавить шпинат, затем яйца.',
      'Жарить 3 минуты, пока белок не схватится, а желток останется мягким.'
    ];
    recipe.changed = true;
  },
  'Творожная запеканка': (recipe) => {
    add(recipe, 'Сметана 15%', 40, 'г');
    add(recipe, 'Мука пшеничная', 30, 'г');
    add(recipe, 'Изюм', 20, 'г');
    recipe.description = 'Творожная запеканка со сметаной и изюмом, на две порции. Не каждый день.';
    recipe.changed = true;
  },
  'Запечённое яблоко': (recipe) => {
    add(recipe, 'Изюм', 10, 'г');
    add(recipe, 'Мёд', 6, 'г');
    recipe.steps = [
      'У яблока вырезать сердцевину.',
      'Положить внутрь изюм и мёд.',
      'Печь при 180 °C 20 минут, пока яблоко не станет мягким, но держит форму.'
    ];
    recipe.changed = true;
  },
  'Тыква запечённая с мёдом': (recipe) => {
    add(recipe, 'Творог 5%', 50, 'г');
    recipe.steps = [
      'Тыкву нарезать дольками.',
      'Смазать мёдом и печь при 180 °C 25 минут.',
      'Тёплую тыкву подать с холодным творогом.'
    ];
    recipe.changed = true;
  }
};

const proteins = ['Куриная грудка', 'Индейка', 'Говядина', 'Свинина', 'Лосось', 'Треска', 'Креветки', 'Тофу'];
let accentCursor = 0;

function rewriteBaking(recipe) {
  if (recipe.category !== 'Выпечка') return;
  const generic = recipe.steps.some((step) => step.includes('если он есть') || step.includes('для печенья около') || step.includes('либо жарить'));
  if (!generic) return;
  const names = recipe.ingredients.map((item) => item.name);
  const quiet = new Set(['Мука пшеничная', 'Разрыхлитель', 'Сахар', 'Яйцо куриное', 'Молоко', 'Кефир 1%', 'Вода', 'Оливковое масло', 'Масло сливочное']);
  const filling = names.filter((name) => !quiet.has(name));
  const fillingText = filling.length ? filling.join(', ').toLowerCase() : 'основу';
  const hasFlour = names.includes('Мука пшеничная');
  const hasEgg = names.includes('Яйцо куриное');
  if (!hasFlour) {
    recipe.steps = [
      hasEgg ? `Размять ${fillingText} с яйцом до массы без крупных комков.` : `Смешать ${fillingText}.`,
      'Выложить в форму и разровнять.',
      'Печь при 180 °C 30–35 минут, пока середина не схватится.',
      'Дать постоять 10 минут в форме.'
    ];
  } else {
    recipe.steps = [
      hasEgg ? 'Смешать яйцо с жидкими продуктами.' : 'Смешать жидкие продукты.',
      `Всыпать муку${names.includes('Разрыхлитель') ? ' и разрыхлитель' : ''} и перемешать до ровного теста.`,
      `Добавить ${fillingText}.`,
      'Печь при 180 °C: печенье и лепёшки 12–18 минут, кекс и пирог 30–40 минут, до сухой шпажки.',
      'Остудить 10 минут.'
    ];
  }
  recipe.changed = true;
}

function rewriteGeneric(recipe) {
  if (recipe.steps[0] !== 'Подготовить и нарезать продукты.') return;
  const names = recipe.ingredients
    .map((item) => item.name)
    .filter((name) => name !== 'Вода' && name !== 'Оливковое масло');
  recipe.steps = [
    `Подготовить ${names.join(', ').toLowerCase()}.`,
    'Сначала готовить то, чему нужно больше времени: крупу, мясо или рыбу.',
    'Собрать тарелку и подать сразу.'
  ];
  recipe.changed = true;
}

function enrichPlate(recipe) {
  if (!['Обед', 'Ужин'].includes(recipe.category)) return;
  if (recipe.ingredients.length >= 5) return;
  const names = new Set(recipe.ingredients.map((item) => item.name));
  if (!proteins.some((name) => names.has(name))) return;
  let accent = null;
  for (let offset = 0; offset < accents.length; offset += 1) {
    const candidate = accents[(accentCursor + offset) % accents.length];
    if (!names.has(candidate[0])) {
      accent = candidate;
      break;
    }
  }
  accentCursor += 1;
  if (!accent) return;
  add(recipe, accent[0], accent[1], accent[2]);
  const note = accent[3];
  let replaced = false;
  recipe.steps = recipe.steps.map((step) => {
    if (!replaced && (step.includes('Разложить по тарелке') || step.includes('Собрать тарелку') || step.includes('подать сразу'))) {
      replaced = true;
      return `Выложить ${note} рядом с основным блюдом и подать сразу, пока горячее.`;
    }
    return step;
  });
  if (!replaced) recipe.steps.push(`Добавить ${note} перед подачей.`);
  recipe.changed = true;
}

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

async function removeRecipe(pool, title) {
  const found = await pool.request().input('title', sql.NVarChar, title).query('SELECT RecipeId FROM Recipes WHERE Title = @title');
  const id = found.recordset[0]?.RecipeId;
  if (!id) return false;
  const request = () => pool.request().input('id', sql.Int, id);
  await request().query('DELETE FROM Reviews WHERE RecipeId = @id');
  await request().query('DELETE FROM Favorites WHERE RecipeId = @id');
  await request().query('DELETE FROM MenuItems WHERE RecipeId = @id');
  await request().query('DELETE FROM RecipeIngredients WHERE RecipeId = @id');
  await request().query('DELETE FROM Recipes WHERE RecipeId = @id');
  return true;
}

async function saveRecipe(pool, recipe, byName, categoryId) {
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
  const category = categoryId.get(recipe.category);
  if (!category) throw new Error(`Нет категории: ${recipe.category}`);
  const food = nutrition(lines, recipe.servings);
  const exists = await pool.request().input('title', sql.NVarChar, recipe.title).query('SELECT RecipeId FROM Recipes WHERE Title = @title');
  const currentId = exists.recordset[0]?.RecipeId;
  if (currentId && !recipe.changed) return 'skip';
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    let recipeId = currentId;
    if (recipeId) {
      await new sql.Request(tx)
        .input('id', sql.Int, recipeId)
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
          UPDATE Recipes SET
            Description = @description, Instructions = @instructions, CategoryId = @categoryId,
            Servings = @servings, CookTimeMinutes = @minutes,
            Calories = @calories, Proteins = @proteins, Fats = @fats, Carbs = @carbs
          WHERE RecipeId = @id
        `);
      await new sql.Request(tx).input('id', sql.Int, recipeId).query('DELETE FROM RecipeIngredients WHERE RecipeId = @id');
    } else {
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
      recipeId = created.recordset[0].RecipeId;
    }
    for (const line of lines) {
      await new sql.Request(tx)
        .input('recipeId', sql.Int, recipeId)
        .input('ingredientId', sql.Int, line.id)
        .input('quantity', sql.Decimal(7, 2), line.quantity)
        .input('unit', sql.NVarChar, line.unit)
        .query('INSERT INTO RecipeIngredients (RecipeId, IngredientId, Quantity, Unit) VALUES (@recipeId, @ingredientId, @quantity, @unit)');
    }
    await tx.commit();
    return currentId ? 'update' : 'insert';
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

async function main() {
  const source = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const removed = [];
  const kept = [];
  for (const recipe of source) {
    if (recipe.category === 'Перекус' || dropTitles.has(recipe.title)) {
      removed.push(recipe.title);
      continue;
    }
    const patch = patches[recipe.title];
    if (patch) patch(recipe);
    rewriteBaking(recipe);
    rewriteGeneric(recipe);
    enrichPlate(recipe);
    delete recipe.changedFlag;
    kept.push(recipe);
  }
  const titles = new Set(kept.map((recipe) => recipe.title));
  for (const recipe of additions) {
    if (titles.has(recipe.title)) continue;
    kept.push(recipe);
    titles.add(recipe.title);
  }
  const clean = kept.map(({ changed, ...recipe }) => recipe);
  fs.writeFileSync(filePath, `${JSON.stringify(clean, null, 2)}\n`, 'utf8');

  const pool = await getPool();
  let deleted = 0;
  for (const title of removed) {
    if (await removeRecipe(pool, title)) deleted += 1;
  }
  const ingredients = await pool.request().query('SELECT IngredientId, IngredientName, CaloriesPer100g, ProteinsPer100g, FatsPer100g, CarbsPer100g FROM Ingredients');
  const byName = new Map(ingredients.recordset.map((row) => [row.IngredientName, row]));
  const categories = await pool.request().query('SELECT CategoryId, CategoryName FROM Categories');
  const categoryId = new Map(categories.recordset.map((row) => [row.CategoryName, row.CategoryId]));
  let updated = 0;
  let inserted = 0;
  for (const recipe of kept) {
    const result = await saveRecipe(pool, recipe, byName, categoryId);
    if (result === 'update') updated += 1;
    if (result === 'insert') inserted += 1;
  }
  const total = await pool.request().query(`
    SELECT c.CategoryName, COUNT(*) AS Cnt
    FROM Recipes r JOIN Categories c ON c.CategoryId = r.CategoryId
    GROUP BY c.CategoryName ORDER BY c.CategoryName
  `);
  const count = await pool.request().query('SELECT COUNT(*) AS Total FROM Recipes');
  console.log(`Удалено ${deleted}, обновлено ${updated}, добавлено ${inserted}. В файле ${clean.length}. В базе ${count.recordset[0].Total}.`);
  total.recordset.forEach((row) => console.log(`${row.CategoryName}: ${row.Cnt}`));
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
