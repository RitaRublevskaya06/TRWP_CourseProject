USE PRIMERSRecipePlannerDB;
GO

IF COL_LENGTH('UserProfiles', 'AllergyNote') IS NULL
  ALTER TABLE UserProfiles ADD AllergyNote NVARCHAR(400) NULL;
GO

INSERT INTO Allergens (AllergenName, Description)
SELECT v.AllergenName, v.Description
FROM (VALUES
  (N'Рыба', N'Лосось, тунец, треска и другая рыба'),
  (N'Соя', N'Соевые продукты и тофу'),
  (N'Мёд', N'Пчелиный мёд'),
  (N'Кунжут', N'Семена кунжута'),
  (N'Арахис', N'Арахис и арахисовая паста'),
  (N'Горчица', N'Горчица и горчичное масло'),
  (N'Клубника', N'Клубника и земляника'),
  (N'Грибы', N'Шампиньоны и другие грибы'),
  (N'Шоколад', N'Какао и шоколад'),
  (N'Чеснок', N'Чеснок и чесночный соус')
) AS v(AllergenName, Description)
WHERE NOT EXISTS (SELECT 1 FROM Allergens a WHERE a.AllergenName = v.AllergenName);
GO

INSERT INTO DietaryRestrictions (RestrictionName, Description)
SELECT v.RestrictionName, v.Description
FROM (VALUES
  (N'Без лактозы', N'Без молока, сыра и творога'),
  (N'Без орехов', N'Без орехов и арахиса'),
  (N'Без супов', N'Супы не предлагаются на обед'),
  (N'Без салатов', N'Салаты не предлагаются как обед или ужин')
) AS v(RestrictionName, Description)
WHERE NOT EXISTS (SELECT 1 FROM DietaryRestrictions r WHERE r.RestrictionName = v.RestrictionName);
GO

INSERT INTO Ingredients
(IngredientName, Unit, CaloriesPer100g, ProteinsPer100g, FatsPer100g, CarbsPer100g, IsVegan, IsVegetarian, IsGlutenFree, IsSugarFree)
SELECT v.IngredientName, v.Unit, v.Calories, v.Proteins, v.Fats, v.Carbs, v.IsVegan, v.IsVegetarian, v.IsGlutenFree, v.IsSugarFree
FROM (VALUES
  (N'Лосось', N'г', 208, 20, 13, 0, 0, 0, 1, 1),
  (N'Тофу', N'г', 76, 8, 4.8, 1.9, 1, 1, 1, 1),
  (N'Мёд', N'г', 304, 0.3, 0, 82, 0, 1, 1, 0),
  (N'Кунжут', N'г', 573, 18, 50, 12, 1, 1, 1, 1),
  (N'Арахис', N'г', 567, 26, 49, 16, 1, 1, 1, 1),
  (N'Горчица', N'г', 66, 4.4, 3.7, 5.8, 1, 1, 1, 1),
  (N'Клубника', N'г', 32, 0.7, 0.3, 7.7, 1, 1, 1, 1),
  (N'Шампиньоны', N'г', 27, 4.3, 1, 0.1, 1, 1, 1, 1),
  (N'Чеснок', N'г', 149, 6.5, 0.5, 33, 1, 1, 1, 1),
  (N'Какао', N'г', 228, 20, 14, 58, 1, 1, 1, 1)
) AS v(IngredientName, Unit, Calories, Proteins, Fats, Carbs, IsVegan, IsVegetarian, IsGlutenFree, IsSugarFree)
WHERE NOT EXISTS (SELECT 1 FROM Ingredients i WHERE i.IngredientName = v.IngredientName);
GO

INSERT INTO IngredientAllergens (IngredientId, AllergenId)
SELECT i.IngredientId, a.AllergenId
FROM (VALUES
  (N'Лосось', N'Рыба'),
  (N'Тофу', N'Соя'),
  (N'Мёд', N'Мёд'),
  (N'Кунжут', N'Кунжут'),
  (N'Арахис', N'Арахис'),
  (N'Арахис', N'Орехи'),
  (N'Горчица', N'Горчица'),
  (N'Клубника', N'Клубника'),
  (N'Шампиньоны', N'Грибы'),
  (N'Чеснок', N'Чеснок'),
  (N'Какао', N'Шоколад')
) AS map(IngredientName, AllergenName)
INNER JOIN Ingredients i ON i.IngredientName = map.IngredientName
INNER JOIN Allergens a ON a.AllergenName = map.AllergenName
WHERE NOT EXISTS (
  SELECT 1 FROM IngredientAllergens ia
  WHERE ia.IngredientId = i.IngredientId AND ia.AllergenId = a.AllergenId
);
GO
