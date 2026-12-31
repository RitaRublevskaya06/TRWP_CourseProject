const {
  calcBmr,
  dailyCalories,
  resolveDailyCalories,
  mealTargetCalories,
  rankRecipes,
  buildDayMenu,
  buildWeekMenu,
  nutritionFromIngredients
} = require('../src/services/recipeMatch');

function ingredient(partial) {
  return {
    IngredientId: partial.IngredientId,
    IngredientName: partial.IngredientName,
    IsVegan: Boolean(partial.IsVegan),
    IsVegetarian: Boolean(partial.IsVegetarian),
    IsGlutenFree: partial.IsGlutenFree !== false,
    IsSugarFree: partial.IsSugarFree !== false,
    allergenIds: partial.allergenIds || [],
    allergenNames: partial.allergenNames || []
  };
}

const oatmeal = {
  RecipeId: 1,
  Title: 'Овсяная каша',
  CategoryName: 'Завтрак',
  Calories: 395,
  Proteins: 13,
  Fats: 8,
  Carbs: 66,
  CookTimeMinutes: 10,
  Servings: 1,
  ingredients: [
    ingredient({ IngredientId: 2, IngredientName: 'Молоко', IsVegan: false, IsVegetarian: true, allergenIds: [2], allergenNames: ['Лактоза'] }),
    ingredient({ IngredientId: 6, IngredientName: 'Банан', IsVegan: true, IsVegetarian: true })
  ]
};

const omelette = {
  RecipeId: 2,
  Title: 'Омлет',
  CategoryName: 'Завтрак',
  Calories: 400,
  Proteins: 26,
  Fats: 29,
  Carbs: 5,
  CookTimeMinutes: 15,
  Servings: 1,
  ingredients: [
    ingredient({ IngredientId: 10, IngredientName: 'Масло сливочное', IsVegan: false, IsVegetarian: true, allergenIds: [2], allergenNames: ['Лактоза'] })
  ]
};

const buckwheat = {
  RecipeId: 3,
  Title: 'Гречка на воде',
  CategoryName: 'Завтрак',
  Calories: 390,
  Proteins: 8,
  Fats: 2,
  Carbs: 43,
  CookTimeMinutes: 20,
  Servings: 1,
  ingredients: [
    ingredient({ IngredientId: 11, IngredientName: 'Гречка', IsVegan: true, IsVegetarian: true })
  ]
};

const chicken = {
  RecipeId: 9,
  Title: 'Куриная грудка',
  CategoryName: 'Ужин',
  Calories: 540,
  Proteins: 64,
  Fats: 8,
  Carbs: 6,
  CookTimeMinutes: 25,
  Servings: 1,
  ingredients: [
    ingredient({ IngredientId: 7, IngredientName: 'Куриная грудка', IsVegan: false, IsVegetarian: false })
  ]
};

const pork = {
  RecipeId: 14,
  Title: 'Свинина с картофелем',
  CategoryName: 'Ужин',
  Calories: 561,
  Proteins: 28,
  Fats: 35,
  Carbs: 34,
  CookTimeMinutes: 40,
  Servings: 1,
  ingredients: [
    ingredient({ IngredientId: 23, IngredientName: 'Свинина', IsVegan: false, IsVegetarian: false })
  ]
};

const cookie = {
  RecipeId: 16,
  Title: 'Овсяное печенье',
  CategoryName: 'Десерт',
  Calories: 430,
  Proteins: 8,
  Fats: 14,
  Carbs: 67,
  CookTimeMinutes: 30,
  Servings: 2,
  ingredients: [
    ingredient({
      IngredientId: 1,
      IngredientName: 'Мука пшеничная',
      IsVegan: true,
      IsVegetarian: true,
      IsGlutenFree: false,
      allergenIds: [1],
      allergenNames: ['Глютен']
    }),
    ingredient({
      IngredientId: 4,
      IngredientName: 'Сахар',
      IsVegan: true,
      IsVegetarian: true,
      IsSugarFree: false
    })
  ]
};

const catalog = [oatmeal, omelette, buckwheat, chicken, pork, cookie];

describe('норма КБЖУ', () => {
  test('BMR женщины 62.5 кг, 168 см, 28 лет', () => {
    expect(calcBmr({ weightKg: 62.5, heightCm: 168, age: 28, gender: 'Female' })).toBe(1374);
  });

  test('цель «Похудение» снижает калорийность, «Набор массы» повышает', () => {
    const bmr = 1374;
    expect(dailyCalories(bmr, 'Правильное питание')).toBe(1649);
    expect(dailyCalories(bmr, 'Похудение')).toBeLessThan(1649);
    expect(dailyCalories(bmr, 'Набор массы')).toBeGreaterThan(1649);
  });

  test('активный образ повышает норму, сидячий остаётся с коэффициентом 1.2', () => {
    const bmr = 1374;
    expect(dailyCalories(bmr, 'Правильное питание', 'Sedentary')).toBe(1649);
    expect(dailyCalories(bmr, 'Правильное питание', 'Active')).toBe(2370);
    expect(dailyCalories(bmr, 'Похудение', 'Active')).toBe(2015);
  });

  test('без роста и веса норма берётся из середины таблицы', () => {
    const exact = resolveDailyCalories({
      weightKg: 62.5, heightCm: 168, age: 28, gender: 'Female', goalName: 'Правильное питание', activityLevel: 'Sedentary'
    });
    expect(exact.source).toBe('mifflin');
    expect(exact.dailyKcal).toBe(1649);
    const rough = resolveDailyCalories({
      age: 28, gender: 'Female', goalName: 'Правильное питание', activityLevel: 'Sedentary'
    });
    expect(rough.source).toBe('table');
    expect(rough.dailyKcal).toBe(1800);
    const loss = resolveDailyCalories({
      age: 28, gender: 'Female', goalName: 'Похудение', activityLevel: 'Active'
    });
    expect(loss.dailyKcal).toBe(1955);
  });

  test('завтрак — 25% дневной нормы', () => {
    expect(mealTargetCalories(1649, 'Breakfast')).toBe(412);
  });

  test('перекус забирает 10% дня, завтрак уменьшается', () => {
    expect(mealTargetCalories(1000, 'Snack')).toBe(100);
    expect(mealTargetCalories(1000, 'Breakfast', ['Breakfast', 'Lunch', 'Dinner', 'Snack'])).toBe(225);
  });
});

describe('фильтры подбора', () => {
  const dailyKcal = 1649;

  test('лактоза исключает кашу и омлет', () => {
    const ranked = rankRecipes(catalog, {
      mealType: 'Breakfast',
      dailyKcal,
      user: { allergenIds: [2], dislikeIds: [], likeIds: [], restrictionNames: [] }
    });
    expect(ranked.items.map((item) => item.Title)).toEqual(['Гречка на воде']);
  });

  test('нелюбимое масло исключает омлет даже без аллергии', () => {
    const ranked = rankRecipes(catalog, {
      mealType: 'Breakfast',
      dailyKcal,
      user: { allergenIds: [], dislikeIds: [10], likeIds: [], restrictionNames: [] }
    });
    expect(ranked.items.some((item) => item.Title === 'Омлет')).toBe(false);
    expect(ranked.items[0].Title).toBe('Овсяная каша');
  });

  test('веганство оставляет гречку и не берёт курицу на ужин', () => {
    const breakfast = rankRecipes(catalog, {
      mealType: 'Breakfast',
      dailyKcal,
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: ['Веганство'] }
    });
    expect(breakfast.items.map((item) => item.Title)).toEqual(['Гречка на воде']);
    const dinner = rankRecipes(catalog, {
      mealType: 'Dinner',
      dailyKcal,
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: ['Веганство'] }
    });
    expect(dinner.items).toHaveLength(0);
  });

  test('халяль исключает свинину, безглютеновая диета исключает печенье из любого приёма', () => {
    const dinner = rankRecipes(catalog, {
      mealType: 'Dinner',
      dailyKcal,
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: ['Халяль'] }
    });
    expect(dinner.items.map((item) => item.Title)).toEqual(['Куриная грудка']);
    const anyMeal = rankRecipes(catalog, {
      mealType: null,
      dailyKcal,
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: ['Без глютена'] }
    });
    expect(anyMeal.items.some((item) => item.Title === 'Овсяное печенье')).toBe(false);
  });

  test('ближе к цели завтрака — омлет, любимый продукт поднимает кашу', () => {
    const plain = rankRecipes([oatmeal, omelette], {
      mealType: 'Breakfast',
      dailyKcal,
      goalName: 'Правильное питание',
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] }
    });
    expect(plain.items[0].Title).toBe('Омлет');
    const withLike = rankRecipes([oatmeal, omelette], {
      mealType: 'Breakfast',
      dailyKcal,
      goalName: 'Правильное питание',
      user: { allergenIds: [], dislikeIds: [], likeIds: [6], restrictionNames: [] }
    });
    expect(withLike.items[0].score).toBeGreaterThan(plain.items.find((item) => item.Title === 'Овсяная каша').score);
  });

  test('меню на день содержит три приёма пищи', () => {
    const day = buildDayMenu(catalog, {
      dailyKcal,
      goalName: 'Правильное питание',
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] }
    });
    expect(day.map((meal) => meal.mealType)).toEqual(['Breakfast', 'Lunch', 'Dinner']);
    expect(day[0].picked).toBeTruthy();
    expect(day[1].picked).toBeTruthy();
    expect(day[2].picked).toBeTruthy();
    expect(day[1].picked.Title).not.toBe(day[2].picked.Title);
  });

  test('десерт попадает в меню, только если приём выбран', () => {
    const day = buildDayMenu(catalog, {
      dailyKcal,
      goalName: 'Правильное питание',
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] }
    }, ['Breakfast', 'Dessert']);
    expect(day.map((meal) => meal.mealType)).toEqual(['Breakfast', 'Dessert']);
    expect(day[1].picked.Title).toBe('Овсяное печенье');
    expect(day[1].targetCalories).toBe(Math.round(1649 * 0.08));
  });

  test('одно основное не стоит дважды в день и не стоит два дня подряд', () => {
    const pork = (id, title, category, calories) => ({
      RecipeId: id,
      Title: title,
      CategoryName: category,
      Calories: calories,
      Proteins: 30,
      Fats: 20,
      Carbs: 10,
      CookTimeMinutes: 30,
      Servings: 1,
      ingredients: [
        ingredient({ IngredientId: 23, IngredientName: 'Свинина' }),
        { IngredientId: 23, IngredientName: 'Свинина', Quantity: 140, Unit: 'г', CaloriesPer100g: 250 }
      ]
    });
    const chicken = {
      RecipeId: 9,
      Title: 'Куриная грудка',
      CategoryName: 'Ужин',
      Calories: 550,
      Proteins: 40,
      Fats: 8,
      Carbs: 5,
      CookTimeMinutes: 25,
      Servings: 1,
      ingredients: [
        { IngredientId: 7, IngredientName: 'Куриная грудка', Quantity: 150, Unit: 'г', CaloriesPer100g: 120 }
      ]
    };
    const user = { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] };
    const sameDay = buildDayMenu([
      pork(30, 'Суп со свининой', 'Суп', 640),
      pork(14, 'Свинина с картофелем', 'Ужин', 561),
      chicken
    ], { dailyKcal, goalName: 'Правильное питание', user });
    const pickedMains = sameDay.map((meal) => meal.picked && meal.picked.Title).filter(Boolean);
    expect(pickedMains.filter((title) => title.includes('Свинин') || title.includes('свинин'))).toHaveLength(1);
    expect(sameDay.find((meal) => meal.mealType === 'Dinner').picked.Title).toBe('Куриная грудка');

    const week = buildWeekMenu([
      pork(14, 'Свинина с картофелем', 'Ужин', 561),
      pork(15, 'Свинина с гречкой', 'Ужин', 540),
      chicken
    ], { dailyKcal, goalName: 'Правильное питание', user }, ['Breakfast', 'Lunch', 'Dinner'], 2);
    const lunch0 = week[0].meals.find((meal) => meal.mealType === 'Lunch').picked.Title;
    const dinner0 = week[0].meals.find((meal) => meal.mealType === 'Dinner').picked.Title;
    expect(lunch0).toBeTruthy();
    expect(dinner0).toBeTruthy();
    expect(lunch0).not.toBe(dinner0);
    expect(week[1].meals.find((meal) => meal.mealType === 'Dinner').picked).toBeTruthy();

    const three = buildWeekMenu([
      pork(14, 'Свинина с картофелем', 'Ужин', 561),
      pork(15, 'Свинина с гречкой', 'Ужин', 540),
      chicken
    ], { dailyKcal, goalName: 'Правильное питание', user }, ['Breakfast', 'Lunch', 'Dinner'], 3);
    expect(three[2].meals.find((meal) => meal.mealType === 'Dinner').picked).toBeTruthy();
  });

  test('блюдо не повторяется на неделе, пустой приём заполняется ближайшим, недобор закрывает перекус', () => {
    const plate = (id, title, category, calories, ingredientId) => ({
      RecipeId: id,
      Title: title,
      CategoryName: category,
      Calories: calories,
      Proteins: 20,
      Fats: 8,
      Carbs: 40,
      CookTimeMinutes: 20,
      Servings: 1,
      ingredients: [{
        IngredientId: ingredientId,
        IngredientName: title,
        Quantity: 100,
        Unit: 'г',
        CaloriesPer100g: calories
      }]
    });
    const recipes = [
      plate(1, 'Завтрак 1', 'Завтрак', 500, 101),
      plate(2, 'Завтрак 2', 'Завтрак', 480, 102),
      plate(3, 'Завтрак 3', 'Завтрак', 460, 103),
      plate(4, 'Завтрак 4', 'Завтрак', 440, 104),
      plate(5, 'Завтрак 5', 'Завтрак', 200, 105),
      plate(6, 'Обед 1', 'Обед', 600, 201),
      plate(7, 'Ужин 1', 'Ужин', 640, 301),
      plate(8, 'Сыр', 'Перекус', 400, 401),
      plate(9, 'Яблоко', 'Перекус', 220, 402),
      plate(10, 'Банан', 'Перекус', 200, 403)
    ];
    const week = buildWeekMenu(recipes, {
      dailyKcal: 2316,
      goalName: 'Правильное питание',
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] }
    }, ['Breakfast', 'Lunch', 'Dinner'], 5);
    const breakfasts = week.map((day) => day.meals.find((meal) => meal.mealType === 'Breakfast').picked.Title);
    expect(new Set(breakfasts).size).toBe(5);
    expect(breakfasts[0]).not.toBe(breakfasts[4]);
    week.forEach((day) => {
      expect(day.meals.find((meal) => meal.mealType === 'Lunch').picked).toBeTruthy();
      expect(day.meals.find((meal) => meal.mealType === 'Dinner').picked).toBeTruthy();
      const snacks = day.meals.filter((meal) => meal.mealType === 'Snack');
      expect(snacks.length).toBeLessThanOrEqual(1);
    });
    expect(week[0].meals.find((meal) => meal.mealType === 'Snack').picked.Title).toBe('Яблоко');
    expect(week[1].meals.find((meal) => meal.mealType === 'Snack').picked.Title).toBe('Банан');
  });

  test('заметный гарнир не повторяется в тот же день, жирное уступает при похудении', () => {
    const line = (id, name, grams, per100) => ({
      IngredientId: id, IngredientName: name, Quantity: grams, Unit: 'г', CaloriesPer100g: per100
    });
    const beefPasta = {
      RecipeId: 1, Title: 'Говядина с макаронами', CategoryName: 'Обед', Calories: 640, Proteins: 32, Fats: 12, Carbs: 40, CookTimeMinutes: 30, Servings: 1,
      ingredients: [line(1, 'Говядина', 130, 187), line(2, 'Макароны', 70, 344)]
    };
    const turkeyPasta = {
      RecipeId: 2, Title: 'Индейка с макаронами', CategoryName: 'Ужин', Calories: 560, Proteins: 30, Fats: 8, Carbs: 42, CookTimeMinutes: 25, Servings: 1,
      ingredients: [line(3, 'Индейка', 150, 114), line(2, 'Макароны', 70, 344)]
    };
    const turkeyGrain = {
      RecipeId: 3, Title: 'Индейка с гречкой', CategoryName: 'Ужин', Calories: 540, Proteins: 32, Fats: 7, Carbs: 40, CookTimeMinutes: 25, Servings: 1,
      ingredients: [line(3, 'Индейка', 150, 114), line(4, 'Гречка', 60, 343)]
    };
    const user = { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] };
    const day = buildDayMenu([beefPasta, turkeyPasta, turkeyGrain], { dailyKcal, goalName: 'Правильное питание', user });
    expect(day.find((meal) => meal.mealType === 'Lunch').picked.Title).toBe('Говядина с макаронами');
    expect(day.find((meal) => meal.mealType === 'Dinner').picked.Title).toBe('Индейка с гречкой');

    const fatty = {
      RecipeId: 8, Title: 'Свинина с рисом', CategoryName: 'Ужин', Calories: 500, Proteins: 32, Fats: 28, Carbs: 30, CookTimeMinutes: 30, Servings: 1,
      ingredients: [line(23, 'Свинина', 140, 242), line(5, 'Рис', 50, 130)]
    };
    const lean = {
      RecipeId: 9, Title: 'Треска с овощами', CategoryName: 'Ужин', Calories: 420, Proteins: 35, Fats: 6, Carbs: 25, CookTimeMinutes: 25, Servings: 1,
      ingredients: [line(6, 'Треска', 160, 80), line(7, 'Кабачок', 100, 24)]
    };
    const loss = rankRecipes([fatty, lean], {
      mealType: 'Dinner',
      dailyKcal: 1400,
      goalName: 'Похудение',
      user
    });
    expect(loss.items[0].Title).toBe('Треска с овощами');
    expect(loss.items.map((item) => item.Title)).toContain('Свинина с рисом');
    expect(loss.items.find((item) => item.Title === 'Свинина с рисом').warnings.join(' ')).toMatch(/жир|Похудение/);
    expect(loss.items.find((item) => item.Title === 'Треска с овощами').warnings).toEqual([]);
  });

  test('сначала блюдо из холодильника, докупить можно не больше двух продуктов', () => {
    const user = { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [], pantryIds: [] };
    const ranked = rankRecipes([oatmeal], { mealType: 'Breakfast', dailyKcal, pantryMode: 'hard', user });
    expect(ranked.items).toHaveLength(1);
    expect(ranked.items[0].toBuy).toEqual(['Молоко', 'Банан']);

    const withStaples = {
      ...oatmeal,
      ingredients: [
        ...oatmeal.ingredients,
        ingredient({ IngredientId: 40, IngredientName: 'Вода' }),
        ingredient({ IngredientId: 41, IngredientName: 'Оливковое масло' }),
        ingredient({ IngredientId: 42, IngredientName: 'Масло сливочное' })
      ]
    };
    const staples = rankRecipes([withStaples], { mealType: 'Breakfast', dailyKcal, pantryMode: 'hard', user });
    expect(staples.items).toHaveLength(1);
    expect(staples.items[0].toBuy).toEqual(['Молоко', 'Банан']);

    const three = {
      ...oatmeal,
      ingredients: [...oatmeal.ingredients, ingredient({ IngredientId: 8, IngredientName: 'Яблоко' })]
    };
    const owned = rankRecipes([oatmeal], {
      mealType: 'Breakfast',
      dailyKcal,
      pantryMode: 'hard',
      user: { ...user, pantryIds: [2, 6] }
    });
    expect(owned.items).toHaveLength(1);
    expect(owned.items[0].toBuy).toEqual([]);
    const tooMany = rankRecipes([three], { mealType: 'Breakfast', dailyKcal, pantryMode: 'hard', user });
    expect(tooMany.items).toHaveLength(0);

    const home = {
      ...oatmeal,
      RecipeId: 11,
      Title: 'Каша из своих хлопьев',
      ingredients: [ingredient({ IngredientId: 6, IngredientName: 'Овсяные хлопья', IsVegan: true, IsVegetarian: true })]
    };
    const order = rankRecipes([oatmeal, home], {
      mealType: 'Breakfast',
      dailyKcal,
      pantryMode: 'hard',
      user: { ...user, pantryIds: [6] }
    });
    expect(order.items[0].Title).toBe('Каша из своих хлопьев');
    expect(order.items[0].toBuy).toEqual([]);
    expect(order.items[1].toBuy).toEqual(['Молоко']);

    const allergic = rankRecipes([oatmeal], {
      mealType: 'Breakfast',
      dailyKcal,
      pantryMode: 'soft',
      user: { ...user, allergenIds: [2], pantryIds: [2, 6] }
    });
    expect(allergic.items).toHaveLength(0);
  });

  test('меню на два дня не повторяет завтрак', () => {
    const week = buildWeekMenu(catalog, {
      dailyKcal,
      goalName: 'Правильное питание',
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] }
    }, ['Breakfast', 'Lunch', 'Dinner'], 2);
    expect(week).toHaveLength(2);
    expect(week[0].meals[0].picked.Title).not.toBe(week[1].meals[0].picked.Title);
  });

  test('на обед супы есть в заменах, «Без супов» убирает их', () => {
    const line = (id, name, grams, per100) => ({
      IngredientId: id, IngredientName: name, Quantity: grams, Unit: 'г', CaloriesPer100g: per100
    });
    const soup = {
      RecipeId: 40, Title: 'Куриный суп', CategoryName: 'Суп', Calories: 320, Proteins: 22, Fats: 8, Carbs: 18, CookTimeMinutes: 30, Servings: 1,
      ingredients: [line(7, 'Куриная грудка', 80, 120), line(12, 'Картофель', 80, 77)]
    };
    const lunch = {
      RecipeId: 41, Title: 'Говядина с рисом', CategoryName: 'Обед', Calories: 640, Proteins: 32, Fats: 14, Carbs: 50, CookTimeMinutes: 30, Servings: 1,
      ingredients: [line(8, 'Говядина', 130, 187), line(9, 'Рис', 60, 130)]
    };
    const dinner = {
      RecipeId: 42, Title: 'Индейка с овощами', CategoryName: 'Ужин', Calories: 520, Proteins: 34, Fats: 8, Carbs: 20, CookTimeMinutes: 25, Servings: 1,
      ingredients: [line(3, 'Индейка', 150, 114), line(10, 'Кабачок', 100, 24)]
    };
    const user = { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] };
    const day = buildDayMenu([oatmeal, soup, lunch, dinner], { dailyKcal, goalName: 'Правильное питание', user });
    const lunchSlot = day.find((meal) => meal.mealType === 'Lunch');
    const lunchTitles = [lunchSlot.picked?.Title, ...(lunchSlot.alternatives || []).map((item) => item.Title)];
    expect(lunchTitles).toContain('Куриный суп');
    expect((lunchSlot.alternatives || []).length).toBeGreaterThanOrEqual(1);

    const noSoup = buildDayMenu([oatmeal, soup, lunch, dinner], {
      dailyKcal,
      goalName: 'Правильное питание',
      user: { ...user, restrictionNames: ['Без супов'] }
    });
    const lunch2 = noSoup.find((meal) => meal.mealType === 'Lunch');
    const titles2 = [lunch2.picked?.Title, ...(lunch2.alternatives || []).map((item) => item.Title)];
    expect(titles2).not.toContain('Куриный суп');

    const browse = rankRecipes([oatmeal, soup, lunch, dinner], {
      mealType: 'Lunch',
      dailyKcal,
      goalName: 'Правильное питание',
      user
    });
    expect(browse.items.map((item) => item.Title)).toContain('Куриный суп');
    expect(browse.items.map((item) => item.Title)).toContain('Говядина с рисом');
  });

  test('если в плашках только обед, подбор всё равно показывает блюда', () => {
    const ranked = rankRecipes(catalog, {
      mealType: 'Lunch',
      dailyKcal: 2316,
      meals: ['Lunch'],
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] }
    });
    expect(ranked.items.length).toBeGreaterThan(0);
    expect(ranked.items.map((item) => item.Title)).toEqual(expect.arrayContaining(['Куриная грудка']));
  });

  test('горячее с категорией «Ужин» подходит и на обед', () => {
    const ranked = rankRecipes(catalog, {
      mealType: 'Lunch',
      dailyKcal,
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] }
    });
    expect(ranked.items.map((item) => item.Title)).toEqual(expect.arrayContaining(['Куриная грудка', 'Свинина с картофелем']));
  });

  test('орехи в соусе отсекают блюдо с безопасным названием', () => {
    const salad = {
      RecipeId: 70,
      Title: 'Овощной салат',
      CategoryName: 'Салат',
      Calories: 180,
      Proteins: 4,
      Fats: 12,
      Carbs: 8,
      CookTimeMinutes: 10,
      Servings: 1,
      ingredients: [
        ingredient({ IngredientId: 80, IngredientName: 'Ореховый соус', allergenIds: [], allergenNames: [] })
      ]
    };
    const ranked = rankRecipes([salad], {
      mealType: 'Lunch',
      dailyKcal,
      user: { allergenIds: [9], allergenNames: ['Орехи'], dislikeIds: [], likeIds: [], restrictionNames: [] }
    });
    expect(ranked.items).toHaveLength(0);
  });

  test('100 г курицы в запасах не закрывают рецепт на 500 г', () => {
    const roast = {
      RecipeId: 71,
      Title: 'Курица с рисом',
      CategoryName: 'Обед',
      Calories: 620,
      Proteins: 40,
      Fats: 12,
      Carbs: 50,
      CookTimeMinutes: 30,
      Servings: 1,
      ingredients: [
        { IngredientId: 7, IngredientName: 'Куриная грудка', Quantity: 500, Unit: 'г', CaloriesPer100g: 120 },
        { IngredientId: 9, IngredientName: 'Рис', Quantity: 60, Unit: 'г', CaloriesPer100g: 130 }
      ]
    };
    const user = { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [], pantryIds: [7, 9], pantryQty: { 7: 100, 9: 80 } };
    const short = rankRecipes([roast], { mealType: 'Lunch', dailyKcal, pantryMode: 'hard', user });
    expect(short.items).toHaveLength(1);
    expect(short.items[0].toBuy).toContain('Куриная грудка');
    const enough = rankRecipes([roast], {
      mealType: 'Lunch',
      dailyKcal,
      pantryMode: 'hard',
      user: { ...user, pantryQty: { 7: 500, 9: 80 } }
    });
    expect(enough.items[0].toBuy).toEqual([]);
  });

  test('недобор 50 ккал не добавляет фруктовый перекус', () => {
    const plate = (id, title, category, calories, ingredientId) => ({
      RecipeId: id,
      Title: title,
      CategoryName: category,
      Calories: calories,
      Proteins: 20,
      Fats: 8,
      Carbs: 40,
      CookTimeMinutes: 20,
      Servings: 1,
      ingredients: [{ IngredientId: ingredientId, IngredientName: title, Quantity: 100, Unit: 'г', CaloriesPer100g: calories }]
    });
    const day = buildDayMenu([
      plate(1, 'Завтрак плотный', 'Завтрак', 500, 101),
      plate(2, 'Обед плотный', 'Обед', 800, 201),
      plate(3, 'Ужин плотный', 'Ужин', 650, 301),
      plate(9, 'Яблоко', 'Перекус', 90, 402)
    ], {
      dailyKcal: 2000,
      goalName: 'Правильное питание',
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [] }
    });
    expect(day.filter((meal) => meal.mealType === 'Snack')).toHaveLength(0);
  });

  test('своё слово в составе исключает рецепт', () => {
    const ranked = rankRecipes(catalog, {
      mealType: 'Breakfast',
      user: { allergenIds: [], dislikeIds: [], likeIds: [], restrictionNames: [], customTerms: ['банан'] }
    });
    expect(ranked.items.map((item) => item.Title)).not.toContain('Овсяная каша');
    expect(ranked.items.map((item) => item.Title)).toContain('Гречка на воде');
  });
});

describe('пересчёт КБЖУ из состава', () => {
  test('яйцо в штуках и молоко в миллилитрах', () => {
    const result = nutritionFromIngredients([
      { quantity: 2, unit: 'шт', CaloriesPer100g: 155, ProteinsPer100g: 12.6, FatsPer100g: 10.6, CarbsPer100g: 0.7 },
      { quantity: 100, unit: 'мл', CaloriesPer100g: 52, ProteinsPer100g: 2.8, FatsPer100g: 2.5, CarbsPer100g: 4.7 }
    ], 1);
    expect(result.calories).toBe(362);
    expect(result.proteins).toBe(28);
  });
});
