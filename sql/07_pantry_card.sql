-- Карточка запасов: тип продукта, даты и заметка.
-- Запускать под администратором SQL (Windows-логин или sa), не под recipe_app.
USE PRIMERSRecipePlannerDB;
GO

IF OBJECT_ID(N'dbo.IngredientTypes', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.IngredientTypes (
        TypeId INT IDENTITY(1,1) PRIMARY KEY,
        TypeName NVARCHAR(50) NOT NULL UNIQUE
    );
END
GO

INSERT INTO dbo.IngredientTypes (TypeName)
SELECT v.TypeName
FROM (VALUES
    (N'Мясо'),
    (N'Птица'),
    (N'Рыба'),
    (N'Молочное'),
    (N'Крупы и макароны'),
    (N'Овощи'),
    (N'Фрукты'),
    (N'Яйца'),
    (N'Масла'),
    (N'Напитки'),
    (N'Прочее')
) AS v(TypeName)
WHERE NOT EXISTS (SELECT 1 FROM dbo.IngredientTypes t WHERE t.TypeName = v.TypeName);
GO

IF COL_LENGTH(N'dbo.Ingredients', N'TypeId') IS NULL
    ALTER TABLE dbo.Ingredients ADD TypeId INT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_Ingredients_Types')
    ALTER TABLE dbo.Ingredients
        ADD CONSTRAINT FK_Ingredients_Types FOREIGN KEY (TypeId) REFERENCES dbo.IngredientTypes(TypeId);
GO

UPDATE i
SET TypeId = t.TypeId
FROM dbo.Ingredients i
INNER JOIN dbo.IngredientTypes t ON t.TypeName = CASE
    WHEN i.IngredientName LIKE N'%куриц%' OR i.IngredientName LIKE N'%индейк%' OR i.IngredientName LIKE N'%утк%' THEN N'Птица'
    WHEN i.IngredientName LIKE N'%свинин%' OR i.IngredientName LIKE N'%говядин%' OR i.IngredientName LIKE N'%бекон%' OR i.IngredientName LIKE N'%ветчин%' OR i.IngredientName LIKE N'%фарш%' THEN N'Мясо'
    WHEN i.IngredientName LIKE N'%лосос%' OR i.IngredientName LIKE N'%треск%' OR i.IngredientName LIKE N'%рыб%' OR i.IngredientName LIKE N'%кревет%' OR i.IngredientName LIKE N'%тунец%' THEN N'Рыба'
    WHEN i.IngredientName LIKE N'%молок%' OR i.IngredientName LIKE N'%кефир%' OR i.IngredientName LIKE N'%йогурт%' OR i.IngredientName LIKE N'%творог%' OR i.IngredientName LIKE N'%сыр%' OR i.IngredientName LIKE N'%сметан%' OR i.IngredientName LIKE N'%сливк%' THEN N'Молочное'
    WHEN i.IngredientName LIKE N'%греч%' OR i.IngredientName LIKE N'%рис%' OR i.IngredientName LIKE N'%овсян%' OR i.IngredientName LIKE N'%макарон%' OR i.IngredientName LIKE N'%мука%' OR i.IngredientName LIKE N'%перлов%' OR i.IngredientName LIKE N'%пшено%' OR i.IngredientName LIKE N'%булгур%' THEN N'Крупы и макароны'
    WHEN i.IngredientName LIKE N'%яблок%' OR i.IngredientName LIKE N'%банан%' OR i.IngredientName LIKE N'%клубник%' OR i.IngredientName LIKE N'%изюм%' OR i.IngredientName LIKE N'%лимон%' THEN N'Фрукты'
    WHEN i.IngredientName LIKE N'%картоф%' OR i.IngredientName LIKE N'%морков%' OR i.IngredientName LIKE N'%лук%' OR i.IngredientName LIKE N'%кабач%' OR i.IngredientName LIKE N'%тыкв%' OR i.IngredientName LIKE N'%огурец%' OR i.IngredientName LIKE N'%помидор%' OR i.IngredientName LIKE N'%капуст%' OR i.IngredientName LIKE N'%шпинат%' OR i.IngredientName LIKE N'%брокколи%' OR i.IngredientName LIKE N'%перец%' OR i.IngredientName LIKE N'%чеснок%' THEN N'Овощи'
    WHEN i.IngredientName LIKE N'%яйц%' THEN N'Яйца'
    WHEN i.IngredientName LIKE N'%масло%' THEN N'Масла'
    WHEN i.IngredientName LIKE N'%вода%' OR i.IngredientName LIKE N'%сок%' OR i.IngredientName LIKE N'%чай%' OR i.IngredientName LIKE N'%кофе%' THEN N'Напитки'
    ELSE N'Прочее'
END
WHERE i.TypeId IS NULL;
GO

IF COL_LENGTH(N'dbo.UserPantry', N'ManufacturedAt') IS NULL
    ALTER TABLE dbo.UserPantry ADD ManufacturedAt DATE NULL;
IF COL_LENGTH(N'dbo.UserPantry', N'ExpiresAt') IS NULL
    ALTER TABLE dbo.UserPantry ADD ExpiresAt DATE NULL;
IF COL_LENGTH(N'dbo.UserPantry', N'Notes') IS NULL
    ALTER TABLE dbo.UserPantry ADD Notes NVARCHAR(300) NULL;
GO
