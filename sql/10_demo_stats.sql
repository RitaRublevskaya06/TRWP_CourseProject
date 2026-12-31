-- Демо-данные для скриншотов админки: журнал поиска, отзыв на модерации,
-- черновик рецепта пользователя. Идемпотентно: повторный запуск — no-op
-- (маркер — черновик «Гречка с курицей и овощами» у UserId 2).
-- Универсально для локальной и контейнерной баз: id справочников берутся
-- по названиям, недостающая категория «Обед» создаётся.
-- Запуск (под sa или под recipe_app — INSERT-права есть у обоих):
--   sqlcmd -S localhost -U recipe_app -P *** -C -d PRIMERSRecipePlannerDB -f 65001 -i sql\10_demo_stats.sql
-- В docker-db-init.sh НЕ включать: это демо-данные, а не схема.

USE PRIMERSRecipePlannerDB;
GO

IF NOT EXISTS (SELECT 1 FROM UserRecipes WHERE Title = N'Гречка с курицей и овощами' AND UserId = 2)
BEGIN
  -- Категория «Обед» — если в чистой базе справочника категорий ещё нет
  IF NOT EXISTS (SELECT 1 FROM Categories WHERE CategoryName = N'Обед')
    INSERT INTO Categories (CategoryName, SortOrder) VALUES (N'Обед', 2);
  DECLARE @catId INT = (SELECT CategoryId FROM Categories WHERE CategoryName = N'Обед');

  -- Журнал поиска за последние 30 дней: клиент (2), администратор (1) и гость (NULL)
  INSERT INTO SearchLog (Query, UserId, CreatedAt) VALUES
    (N'лосось',         2,    DATEADD(DAY, -1,  SYSDATETIME())),
    (N'лосось',         NULL, DATEADD(DAY, -2,  SYSDATETIME())),
    (N'лосось',         1,    DATEADD(DAY, -5,  SYSDATETIME())),
    (N'лосось',         2,    DATEADD(DAY, -9,  SYSDATETIME())),
    (N'лосось',         1,    DATEADD(DAY, -14, SYSDATETIME())),
    (N'гречка',         2,    DATEADD(DAY, -3,  SYSDATETIME())),
    (N'гречка',         1,    DATEADD(DAY, -6,  SYSDATETIME())),
    (N'гречка',         NULL, DATEADD(DAY, -11, SYSDATETIME())),
    (N'гречка',         2,    DATEADD(DAY, -19, SYSDATETIME())),
    (N'куриная грудка', 1,    DATEADD(DAY, -2,  SYSDATETIME())),
    (N'куриная грудка', 2,    DATEADD(DAY, -7,  SYSDATETIME())),
    (N'куриная грудка', NULL, DATEADD(DAY, -12, SYSDATETIME())),
    (N'куриная грудка', 1,    DATEADD(DAY, -22, SYSDATETIME())),
    (N'завтрак',        2,    DATEADD(DAY, -1,  SYSDATETIME())),
    (N'завтрак',        1,    DATEADD(DAY, -4,  SYSDATETIME())),
    (N'завтрак',        NULL, DATEADD(DAY, -10, SYSDATETIME())),
    (N'завтрак',        2,    DATEADD(DAY, -17, SYSDATETIME())),
    (N'салат',          1,    DATEADD(DAY, -2,  SYSDATETIME())),
    (N'салат',          2,    DATEADD(DAY, -8,  SYSDATETIME())),
    (N'салат',          NULL, DATEADD(DAY, -15, SYSDATETIME())),
    (N'суп',            1,    DATEADD(DAY, -3,  SYSDATETIME())),
    (N'суп',            2,    DATEADD(DAY, -13, SYSDATETIME())),
    (N'суп',            1,    DATEADD(DAY, -24, SYSDATETIME())),
    (N'ужин',           2,    DATEADD(DAY, -1,  SYSDATETIME())),
    (N'ужин',           1,    DATEADD(DAY, -6,  SYSDATETIME())),
    (N'ужин',           NULL, DATEADD(DAY, -18, SYSDATETIME())),
    (N'овсянка',        2,    DATEADD(DAY, -5,  SYSDATETIME())),
    (N'овсянка',        1,    DATEADD(DAY, -16, SYSDATETIME())),
    (N'овсянка',        NULL, DATEADD(DAY, -27, SYSDATETIME())),
    (N'творог',         1,    DATEADD(DAY, -7,  SYSDATETIME())),
    (N'творог',         2,    DATEADD(DAY, -21, SYSDATETIME())),
    (N'яблоко',         1,    DATEADD(DAY, -4,  SYSDATETIME())),
    (N'яблоко',         2,    DATEADD(DAY, -20, SYSDATETIME())),
    (N'омлет',          2,    DATEADD(DAY, -2,  SYSDATETIME())),
    (N'омлет',          NULL, DATEADD(DAY, -25, SYSDATETIME())),
    (N'макароны',       1,    DATEADD(DAY, -9,  SYSDATETIME())),
    (N'макароны',       2,    DATEADD(DAY, -23, SYSDATETIME())),
    (N'индейка',        1,    DATEADD(DAY, -11, SYSDATETIME())),
    (N'индейка',        2,    DATEADD(DAY, -26, SYSDATETIME())),
    (N'сыр',            2,    DATEADD(DAY, -12, SYSDATETIME())),
    (N'сыр',            NULL, DATEADD(DAY, -28, SYSDATETIME())),
    (N'банан',          1,    DATEADD(DAY, -29, SYSDATETIME()));

  -- Отзыв на модерации (клиент → первый рецепт каталога)
  INSERT INTO Reviews (UserId, RecipeId, Rating, ReviewText, IsApproved)
  VALUES (2, (SELECT TOP 1 RecipeId FROM Recipes ORDER BY RecipeId), 5,
          N'Готовила по этому рецепту, получилось вкусно, спасибо!', 0);

  -- Черновик рецепта пользователя на проверке
  DECLARE @draft TABLE (Id INT);
  INSERT INTO UserRecipes (UserId, Title, Description, Steps, CategoryId, Servings, CookTimeMinutes, Status, ModerationSource)
  OUTPUT INSERTED.RecipeDraftId INTO @draft
  VALUES (2, N'Гречка с курицей и овощами',
          N'Сытный обед из доступных продуктов: куриная грудка обжаривается с овощами и соединяется с отварной гречкой.',
          N'1. Отварить гречку до готовности, посолить по вкусу. 2. Обжарить куриную грудку с морковью и луком на растительном масле. 3. Соединить гречку с курицей и овощами, прогреть вместе 5 минут.',
          @catId, 1, 30, N'pending', N'filter');

  INSERT INTO UserRecipeIngredients (RecipeDraftId, IngredientId, Quantity, Unit)
  SELECT d.Id, i.IngredientId, v.Quantity, v.Unit
  FROM (VALUES
    (N'Гречка',           CAST(150.0 AS DECIMAL(7, 2)), N'г'),
    (N'Куриная грудка',   CAST(200.0 AS DECIMAL(7, 2)), N'г'),
    (N'Морковь',          CAST(80.0  AS DECIMAL(7, 2)), N'г'),
    (N'Лук репчатый',     CAST(60.0  AS DECIMAL(7, 2)), N'г'),
    (N'Масло сливочное',  CAST(10.0  AS DECIMAL(7, 2)), N'г')
  ) v(IngredientName, Quantity, Unit)
  CROSS JOIN @draft d
  JOIN Ingredients i ON i.IngredientName = v.IngredientName;
END
GO
