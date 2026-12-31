-- PRIMERSRecipePlannerDB: 18 таблиц приложения подбора рецептов.
-- Повторный запуск безопасен только на пустой базе (docker-db-init вызывает скрипт, если нет dbo.Roles).
-- Для пересоздания в SSMS используйте scripts/PRIMERS01_SQLQuery1.sql.

IF DB_ID(N'PRIMERSRecipePlannerDB') IS NULL
BEGIN
    CREATE DATABASE PRIMERSRecipePlannerDB;
END
GO

USE PRIMERSRecipePlannerDB;
GO

CREATE TABLE Roles (
    RoleId INT PRIMARY KEY,
    RoleName NVARCHAR(50) NOT NULL,
    Description NVARCHAR(255) NULL
);
GO

CREATE TABLE Users (
    UserId INT IDENTITY(1,1) PRIMARY KEY,
    Email NVARCHAR(255) NOT NULL UNIQUE,
    PasswordHash NVARCHAR(255) NOT NULL,
    FullName NVARCHAR(255) NOT NULL,
    RoleId INT NOT NULL,
    IsActive BIT NOT NULL DEFAULT 1,
    CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_Users_Roles FOREIGN KEY (RoleId) REFERENCES Roles(RoleId)
);
GO

CREATE TABLE Goals (
    GoalId INT IDENTITY(1,1) PRIMARY KEY,
    GoalName NVARCHAR(100) NOT NULL,
    Description NVARCHAR(255) NULL
);
GO

CREATE TABLE UserProfiles (
    ProfileId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL UNIQUE,
    WeightKg DECIMAL(5,2) NULL,
    HeightCm INT NULL,
    Age INT NULL,
    BirthDate DATE NULL,
    Gender NVARCHAR(10) NULL,
    ActivityLevel NVARCHAR(20) NULL,
    GoalId INT NULL,
    AllergyNote NVARCHAR(400) NULL,
    UpdatedAt DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_UserProfiles_Users FOREIGN KEY (UserId) REFERENCES Users(UserId),
    CONSTRAINT FK_UserProfiles_Goals FOREIGN KEY (GoalId) REFERENCES Goals(GoalId)
);
GO

CREATE TABLE Allergens (
    AllergenId INT IDENTITY(1,1) PRIMARY KEY,
    AllergenName NVARCHAR(100) NOT NULL,
    Description NVARCHAR(255) NULL
);
GO

CREATE TABLE DietaryRestrictions (
    RestrictionId INT IDENTITY(1,1) PRIMARY KEY,
    RestrictionName NVARCHAR(100) NOT NULL,
    Description NVARCHAR(255) NULL
);
GO

CREATE TABLE Ingredients (
    IngredientId INT IDENTITY(1,1) PRIMARY KEY,
    IngredientName NVARCHAR(150) NOT NULL,
    Unit NVARCHAR(20) NOT NULL,
    CaloriesPer100g DECIMAL(7,2) NULL,
    ProteinsPer100g DECIMAL(7,2) NULL,
    FatsPer100g DECIMAL(7,2) NULL,
    CarbsPer100g DECIMAL(7,2) NULL,
    IsVegan BIT NOT NULL DEFAULT 0,
    IsVegetarian BIT NOT NULL DEFAULT 0,
    IsGlutenFree BIT NOT NULL DEFAULT 0,
    IsSugarFree BIT NOT NULL DEFAULT 0,
    IsActive BIT NOT NULL DEFAULT 1
);
GO

CREATE TABLE Categories (
    CategoryId INT IDENTITY(1,1) PRIMARY KEY,
    CategoryName NVARCHAR(100) NOT NULL,
    SortOrder INT NOT NULL DEFAULT 0
);
GO

CREATE TABLE IngredientAllergens (
    IngredientAllergenId INT IDENTITY(1,1) PRIMARY KEY,
    IngredientId INT NOT NULL,
    AllergenId INT NOT NULL,
    CONSTRAINT FK_IngredientAllergens_Ingredients FOREIGN KEY (IngredientId) REFERENCES Ingredients(IngredientId),
    CONSTRAINT FK_IngredientAllergens_Allergens FOREIGN KEY (AllergenId) REFERENCES Allergens(AllergenId),
    CONSTRAINT UQ_IngredientAllergens UNIQUE (IngredientId, AllergenId)
);
GO

CREATE TABLE Recipes (
    RecipeId INT IDENTITY(1,1) PRIMARY KEY,
    Title NVARCHAR(200) NOT NULL,
    Description NVARCHAR(MAX) NULL,
    Instructions NVARCHAR(MAX) NULL,
    CategoryId INT NOT NULL,
    Servings INT NOT NULL DEFAULT 1,
    CookTimeMinutes INT NULL,
    Calories DECIMAL(7,2) NULL,
    Proteins DECIMAL(7,2) NULL,
    Fats DECIMAL(7,2) NULL,
    Carbs DECIMAL(7,2) NULL,
    ImagePath NVARCHAR(500) NULL,
    CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_Recipes_Categories FOREIGN KEY (CategoryId) REFERENCES Categories(CategoryId)
);
GO

CREATE TABLE RecipeIngredients (
    RecipeIngredientId INT IDENTITY(1,1) PRIMARY KEY,
    RecipeId INT NOT NULL,
    IngredientId INT NOT NULL,
    Quantity DECIMAL(7,2) NOT NULL,
    Unit NVARCHAR(20) NOT NULL,
    CONSTRAINT FK_RecipeIngredients_Recipes FOREIGN KEY (RecipeId) REFERENCES Recipes(RecipeId),
    CONSTRAINT FK_RecipeIngredients_Ingredients FOREIGN KEY (IngredientId) REFERENCES Ingredients(IngredientId)
);
GO

CREATE TABLE UserPreferences (
    PreferenceId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL,
    IngredientId INT NOT NULL,
    PreferenceType NVARCHAR(20) NOT NULL,
    CONSTRAINT FK_UserPreferences_Users FOREIGN KEY (UserId) REFERENCES Users(UserId),
    CONSTRAINT FK_UserPreferences_Ingredients FOREIGN KEY (IngredientId) REFERENCES Ingredients(IngredientId),
    CONSTRAINT UQ_UserPreferences UNIQUE (UserId, IngredientId),
    CONSTRAINT CK_UserPreferences_Type CHECK (PreferenceType IN (N'Like', N'Dislike'))
);
GO

CREATE TABLE UserAllergens (
    UserAllergenId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL,
    AllergenId INT NOT NULL,
    CONSTRAINT FK_UserAllergens_Users FOREIGN KEY (UserId) REFERENCES Users(UserId),
    CONSTRAINT FK_UserAllergens_Allergens FOREIGN KEY (AllergenId) REFERENCES Allergens(AllergenId),
    CONSTRAINT UQ_UserAllergens UNIQUE (UserId, AllergenId)
);
GO

CREATE TABLE UserRestrictions (
    UserRestrictionId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL,
    RestrictionId INT NOT NULL,
    CONSTRAINT FK_UserRestrictions_Users FOREIGN KEY (UserId) REFERENCES Users(UserId),
    CONSTRAINT FK_UserRestrictions_Restrictions FOREIGN KEY (RestrictionId) REFERENCES DietaryRestrictions(RestrictionId),
    CONSTRAINT UQ_UserRestrictions UNIQUE (UserId, RestrictionId)
);
GO

CREATE TABLE UserPantry (
    UserPantryId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL,
    IngredientId INT NOT NULL,
    Quantity DECIMAL(9,2) NULL,
    CONSTRAINT FK_UserPantry_Users FOREIGN KEY (UserId) REFERENCES Users(UserId),
    CONSTRAINT FK_UserPantry_Ingredients FOREIGN KEY (IngredientId) REFERENCES Ingredients(IngredientId),
    CONSTRAINT UQ_UserPantry UNIQUE (UserId, IngredientId)
);
GO

CREATE TABLE Favorites (
    FavoriteId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL,
    RecipeId INT NOT NULL,
    AddedAt DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT FK_Favorites_Users FOREIGN KEY (UserId) REFERENCES Users(UserId),
    CONSTRAINT FK_Favorites_Recipes FOREIGN KEY (RecipeId) REFERENCES Recipes(RecipeId),
    CONSTRAINT UQ_Favorites UNIQUE (UserId, RecipeId)
);
GO

CREATE TABLE MenuHistory (
    MenuId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL,
    MealType NVARCHAR(20) NOT NULL,
    Servings INT NOT NULL DEFAULT 1,
    CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
    PlannedDate DATE NULL,
    CONSTRAINT FK_MenuHistory_Users FOREIGN KEY (UserId) REFERENCES Users(UserId),
    CONSTRAINT CK_MenuHistory_MealType CHECK (MealType IN (N'Breakfast', N'Lunch', N'Dinner', N'Snack', N'Baking', N'Dessert'))
);
GO

CREATE TABLE MenuItems (
    MenuItemId INT IDENTITY(1,1) PRIMARY KEY,
    MenuId INT NOT NULL,
    RecipeId INT NOT NULL,
    CONSTRAINT FK_MenuItems_MenuHistory FOREIGN KEY (MenuId) REFERENCES MenuHistory(MenuId),
    CONSTRAINT FK_MenuItems_Recipes FOREIGN KEY (RecipeId) REFERENCES Recipes(RecipeId)
);
GO

CREATE TABLE Files (
    FileId INT IDENTITY(1,1) PRIMARY KEY,
    EntityType NVARCHAR(50) NOT NULL,
    EntityId INT NOT NULL,
    FileName NVARCHAR(255) NOT NULL,
    FilePath NVARCHAR(500) NOT NULL,
    MimeType NVARCHAR(100) NULL,
    IsMain BIT NOT NULL DEFAULT 0,
    CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
    CONSTRAINT CK_Files_EntityType CHECK (EntityType IN (N'Recipe', N'User'))
);
GO

CREATE INDEX IX_Users_Role ON Users(RoleId);
CREATE INDEX IX_UserProfiles_Goal ON UserProfiles(GoalId);
CREATE INDEX IX_Recipes_Category ON Recipes(CategoryId);
CREATE INDEX IX_RecipeIngredients_Recipe ON RecipeIngredients(RecipeId);
CREATE INDEX IX_RecipeIngredients_Ingredient ON RecipeIngredients(IngredientId);
CREATE INDEX IX_IngredientAllergens_Ingredient ON IngredientAllergens(IngredientId);
CREATE INDEX IX_UserPreferences_User ON UserPreferences(UserId);
CREATE INDEX IX_UserAllergens_User ON UserAllergens(UserId);
CREATE INDEX IX_UserRestrictions_User ON UserRestrictions(UserId);
CREATE INDEX IX_Favorites_User ON Favorites(UserId);
CREATE INDEX IX_MenuHistory_User ON MenuHistory(UserId, CreatedAt DESC);
CREATE INDEX IX_Files_Entity ON Files(EntityType, EntityId);
GO

INSERT INTO Roles (RoleId, RoleName, Description) VALUES
(1, N'Guest',  N'Гость, только просмотр каталога'),
(2, N'Client', N'Пользователь, подбирает рецепты и ведёт профиль'),
(3, N'Admin',  N'Администратор, управляет рецептами и справочниками');
GO

INSERT INTO Goals (GoalName, Description) VALUES
(N'Похудение', N'Снижение массы тела, умеренный дефицит калорий'),
(N'Поддержание веса', N'Сохранение текущего веса'),
(N'Набор массы', N'Профицит калорий и упор на белок'),
(N'Правильное питание', N'Сбалансированный рацион около нормы');
GO

INSERT INTO Allergens (AllergenName, Description) VALUES
(N'Глютен', N'Пшеница, рожь, ячмень'),
(N'Лактоза', N'Молочный сахар'),
(N'Орехи', N'Арахис, миндаль, кешью и другие орехи'),
(N'Цитрусовые', N'Апельсин, лимон, грейпфрут'),
(N'Морепродукты', N'Креветки, крабы, моллюски'),
(N'Яйца', N'Куриные яйца'),
(N'Рыба', N'Лосось, тунец, треска и другая рыба'),
(N'Соя', N'Соевые продукты и тофу'),
(N'Мёд', N'Пчелиный мёд'),
(N'Кунжут', N'Семена кунжута'),
(N'Арахис', N'Арахис и арахисовая паста'),
(N'Горчица', N'Горчица и горчичное масло'),
(N'Клубника', N'Клубника и земляника'),
(N'Грибы', N'Шампиньоны и другие грибы'),
(N'Шоколад', N'Какао и шоколад'),
(N'Чеснок', N'Чеснок и чесночный соус');
GO

INSERT INTO DietaryRestrictions (RestrictionName, Description) VALUES
(N'Вегетарианство', N'Без мяса, птицы и рыбы'),
(N'Веганство', N'Без продуктов животного происхождения'),
(N'Без сахара', N'Без добавленного сахара'),
(N'Без глютена', N'Без пшеницы, ржи и ячменя'),
(N'Халяль', N'Без свинины и алкоголя'),
(N'Без лактозы', N'Без молока, сыра и творога'),
(N'Без орехов', N'Без орехов и арахиса'),
(N'Без супов', N'Супы не предлагаются на обед'),
(N'Без салатов', N'Салаты не предлагаются как обед или ужин');
GO

INSERT INTO Categories (CategoryName, SortOrder) VALUES
(N'Завтрак', 1),
(N'Обед', 2),
(N'Ужин', 3),
(N'Суп', 4),
(N'Салат', 5),
(N'Десерт', 6),
(N'Выпечка', 7),
(N'Перекус', 8);
GO

-- Для единицы «шт» числа ниже — пищевая ценность одной штуки, не 100 г.
INSERT INTO Ingredients
(IngredientName, Unit, CaloriesPer100g, ProteinsPer100g, FatsPer100g, CarbsPer100g, IsVegan, IsVegetarian, IsGlutenFree, IsSugarFree)
VALUES
(N'Мука пшеничная', N'г', 342, 10.3, 1.1, 70.6, 1, 1, 0, 1),
(N'Молоко', N'мл', 52, 2.8, 2.5, 4.7, 0, 1, 1, 1),
(N'Яйцо куриное', N'шт', 155, 12.6, 10.6, 0.7, 0, 1, 1, 1),
(N'Сахар', N'г', 399, 0, 0, 99.8, 1, 1, 1, 0),
(N'Овсяные хлопья', N'г', 352, 12.3, 6.2, 61.8, 1, 1, 1, 1),
(N'Банан', N'г', 96, 1.5, 0.2, 21.8, 1, 1, 1, 1),
(N'Куриная грудка', N'г', 165, 31, 3.6, 0, 0, 0, 1, 1),
(N'Помидор', N'г', 18, 0.9, 0.2, 3.9, 1, 1, 1, 1),
(N'Сыр твёрдый', N'г', 364, 25, 27, 2, 0, 1, 1, 1),
(N'Масло сливочное', N'г', 717, 0.8, 81.1, 0.8, 0, 1, 1, 1),
(N'Гречка', N'г', 343, 13, 3.4, 72, 1, 1, 1, 1),
(N'Рис', N'г', 344, 6.7, 0.7, 78, 1, 1, 1, 1),
(N'Огурец', N'г', 15, 0.8, 0.1, 2.8, 1, 1, 1, 1),
(N'Оливковое масло', N'г', 884, 0, 100, 0, 1, 1, 1, 1),
(N'Картофель', N'г', 77, 2, 0.1, 17, 1, 1, 1, 1),
(N'Морковь', N'г', 35, 1.3, 0.1, 6.9, 1, 1, 1, 1),
(N'Лук репчатый', N'г', 40, 1.1, 0.1, 9.3, 1, 1, 1, 1),
(N'Вода', N'мл', 0, 0, 0, 0, 1, 1, 1, 1),
(N'Творог 5%', N'г', 121, 17, 5, 1.8, 0, 1, 1, 1),
(N'Миндаль', N'г', 609, 21, 54, 13, 1, 1, 1, 1),
(N'Лимон', N'г', 29, 1.1, 0.3, 3, 1, 1, 1, 1),
(N'Креветки', N'г', 95, 20, 1.7, 0, 0, 0, 1, 1),
(N'Свинина', N'г', 242, 16, 20, 0, 0, 0, 1, 1),
(N'Яблоко', N'г', 52, 0.3, 0.2, 14, 1, 1, 1, 1),
(N'Шпинат', N'г', 23, 2.9, 0.4, 3.6, 1, 1, 1, 1),
(N'Чечевица отварная', N'г', 116, 9, 0.4, 20, 1, 1, 1, 1),
(N'Капуста белокочанная', N'г', 25, 1.3, 0.1, 5.8, 1, 1, 1, 1),
(N'Лосось', N'г', 208, 20, 13, 0, 0, 0, 1, 1),
(N'Тофу', N'г', 76, 8, 4.8, 1.9, 1, 1, 1, 1),
(N'Мёд', N'г', 304, 0.3, 0, 82, 0, 1, 1, 0),
(N'Кунжут', N'г', 573, 18, 50, 12, 1, 1, 1, 1),
(N'Арахис', N'г', 567, 26, 49, 16, 1, 1, 1, 1),
(N'Горчица', N'г', 66, 4.4, 3.7, 5.8, 1, 1, 1, 1),
(N'Клубника', N'г', 32, 0.7, 0.3, 7.7, 1, 1, 1, 1),
(N'Шампиньоны', N'г', 27, 4.3, 1, 0.1, 1, 1, 1, 1),
(N'Чеснок', N'г', 149, 6.5, 0.5, 33, 1, 1, 1, 1),
(N'Какао', N'г', 228, 20, 14, 58, 1, 1, 1, 1);
GO

INSERT INTO IngredientAllergens (IngredientId, AllergenId)
SELECT i.IngredientId, a.AllergenId
FROM (VALUES
    (N'Мука пшеничная', N'Глютен'),
    (N'Молоко', N'Лактоза'),
    (N'Яйцо куриное', N'Яйца'),
    (N'Сыр твёрдый', N'Лактоза'),
    (N'Масло сливочное', N'Лактоза'),
    (N'Творог 5%', N'Лактоза'),
    (N'Миндаль', N'Орехи'),
    (N'Лимон', N'Цитрусовые'),
    (N'Креветки', N'Морепродукты'),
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
INNER JOIN Allergens a ON a.AllergenName = map.AllergenName;
GO

INSERT INTO Recipes
(Title, Description, Instructions, CategoryId, Servings, CookTimeMinutes, Calories, Proteins, Fats, Carbs)
SELECT v.Title, v.Description, v.Instructions, c.CategoryId, v.Servings, v.CookTime, v.Calories, v.Proteins, v.Fats, v.Carbs
FROM (VALUES
(N'Овсяная каша с бананом', N'Тёплый завтрак на молоке.', N'1. Довести молоко до кипения. 2. Всыпать хлопья и варить 5 минут. 3. Добавить нарезанный банан.', N'Завтрак', 1, 10, 395.20, 13.55, 8.34, 66.46),
(N'Омлет с помидорами', N'Быстрый завтрак на сковороде.', N'1. Взбить яйца. 2. Обжарить помидоры на масле. 3. Залить яйцами и готовить 5 минут.', N'Завтрак', 1, 15, 399.70, 26.18, 29.51, 5.38),
(N'Гречневая каша на воде', N'Простой завтрак без молока.', N'1. Промыть гречку. 2. Залить водой. 3. Варить до мягкости около 15 минут.', N'Завтрак', 1, 20, 205.80, 7.80, 2.04, 43.20),
(N'Творог с яблоком', N'Белковый завтрак без готовки.', N'1. Выложить творог. 2. Нарезать яблоко. 3. Смешать.', N'Завтрак', 1, 5, 233.50, 25.80, 7.70, 16.70),
(N'Куриный суп с овощами', N'Лёгкий обеденный суп на двоих.', N'1. Отварить грудку. 2. Добавить картофель, морковь и лук. 3. Варить до мягкости овощей.', N'Суп', 2, 40, 211.35, 25.70, 2.85, 19.15),
(N'Овощной суп', N'Постный суп на двоих.', N'1. Нарезать овощи. 2. Сварить в воде. 3. Заправить оливковым маслом.', N'Суп', 2, 30, 174.70, 4.13, 5.27, 28.81),
(N'Салат из помидоров и огурцов', N'Свежий салат к обеду или ужину.', N'1. Нарезать овощи. 2. Заправить маслом.', N'Салат', 1, 10, 130.40, 2.15, 10.40, 8.65),
(N'Куриная грудка со шпинатом', N'Белковый ужин.', N'1. Отварить или запечь грудку. 2. Припустить шпинат. 3. Подать вместе.', N'Ужин', 1, 25, 359.50, 64.35, 7.60, 5.70),
(N'Рис с овощами', N'Гарнир, который можно подать как ужин.', N'1. Отварить рис. 2. Обжарить морковь и лук. 3. Смешать.', N'Ужин', 1, 30, 341.02, 5.67, 8.57, 60.84),
(N'Гречка с курицей', N'Сытный обед с высоким белком.', N'1. Отварить гречку. 2. Отварить грудку. 3. Соединить.', N'Обед', 1, 30, 487.60, 55.60, 7.78, 50.40),
(N'Чечевица с овощами', N'Растительный обед.', N'1. Прогреть отварную чечевицу. 2. Добавить морковь и лук. 3. Заправить маслом.', N'Обед', 1, 20, 302.20, 18.85, 5.87, 45.55),
(N'Креветки с рисом', N'Обед с морепродуктами и лимоном.', N'1. Отварить рис. 2. Обжарить креветки. 3. Сбрызнуть лимоном.', N'Обед', 1, 25, 354.70, 34.24, 3.03, 47.40),
(N'Свинина с картофелем', N'Сытный ужин. Не подходит для халяль.', N'1. Обжарить свинину. 2. Отварить картофель. 3. Подать вместе.', N'Ужин', 1, 45, 561.20, 28.00, 35.20, 34.00),
(N'Фруктовый салат', N'Десерт из яблока, банана и лимона.', N'1. Нарезать фрукты. 2. Сбрызнуть лимоном.', N'Десерт', 1, 10, 152.35, 1.97, 0.45, 36.25),
(N'Овсяное печенье', N'Выпечка с мукой, овсом, сахаром и маслом. На 2 порции.', N'1. Смешать муку, хлопья, сахар и масло. 2. Сформовать печенье. 3. Выпекать 15 минут.', N'Десерт', 2, 30, 429.75, 7.93, 14.47, 66.86),
(N'Миндальная горсть', N'Небольшой перекус с орехами.', N'1. Отмерить миндаль. 2. Подать без добавок.', N'Десерт', 1, 1, 182.70, 6.30, 16.20, 3.90)
) AS v(Title, Description, Instructions, CategoryName, Servings, CookTime, Calories, Proteins, Fats, Carbs)
INNER JOIN Categories c ON c.CategoryName = v.CategoryName;
GO

INSERT INTO RecipeIngredients (RecipeId, IngredientId, Quantity, Unit)
SELECT r.RecipeId, i.IngredientId, v.Quantity, v.Unit
FROM (VALUES
(N'Овсяная каша с бананом', N'Овсяные хлопья', 50, N'г'),
(N'Овсяная каша с бананом', N'Молоко', 200, N'мл'),
(N'Овсяная каша с бананом', N'Банан', 120, N'г'),
(N'Омлет с помидорами', N'Яйцо куриное', 2, N'шт'),
(N'Омлет с помидорами', N'Помидор', 100, N'г'),
(N'Омлет с помидорами', N'Масло сливочное', 10, N'г'),
(N'Гречневая каша на воде', N'Гречка', 60, N'г'),
(N'Гречневая каша на воде', N'Вода', 200, N'мл'),
(N'Творог с яблоком', N'Творог 5%', 150, N'г'),
(N'Творог с яблоком', N'Яблоко', 100, N'г'),
(N'Куриный суп с овощами', N'Куриная грудка', 150, N'г'),
(N'Куриный суп с овощами', N'Картофель', 160, N'г'),
(N'Куриный суп с овощами', N'Морковь', 80, N'г'),
(N'Куриный суп с овощами', N'Лук репчатый', 60, N'г'),
(N'Куриный суп с овощами', N'Вода', 600, N'мл'),
(N'Овощной суп', N'Картофель', 200, N'г'),
(N'Овощной суп', N'Морковь', 100, N'г'),
(N'Овощной суп', N'Лук репчатый', 80, N'г'),
(N'Овощной суп', N'Капуста белокочанная', 160, N'г'),
(N'Овощной суп', N'Оливковое масло', 10, N'г'),
(N'Салат из помидоров и огурцов', N'Помидор', 150, N'г'),
(N'Салат из помидоров и огурцов', N'Огурец', 100, N'г'),
(N'Салат из помидоров и огурцов', N'Оливковое масло', 10, N'г'),
(N'Куриная грудка со шпинатом', N'Куриная грудка', 200, N'г'),
(N'Куриная грудка со шпинатом', N'Помидор', 100, N'г'),
(N'Куриная грудка со шпинатом', N'Шпинат', 50, N'г'),
(N'Рис с овощами', N'Рис', 70, N'г'),
(N'Рис с овощами', N'Морковь', 50, N'г'),
(N'Рис с овощами', N'Лук репчатый', 30, N'г'),
(N'Рис с овощами', N'Оливковое масло', 8, N'г'),
(N'Гречка с курицей', N'Гречка', 70, N'г'),
(N'Гречка с курицей', N'Куриная грудка', 150, N'г'),
(N'Чечевица с овощами', N'Чечевица отварная', 200, N'г'),
(N'Чечевица с овощами', N'Морковь', 40, N'г'),
(N'Чечевица с овощами', N'Лук репчатый', 30, N'г'),
(N'Чечевица с овощами', N'Оливковое масло', 5, N'г'),
(N'Креветки с рисом', N'Креветки', 150, N'г'),
(N'Креветки с рисом', N'Рис', 60, N'г'),
(N'Креветки с рисом', N'Лимон', 20, N'г'),
(N'Свинина с картофелем', N'Свинина', 150, N'г'),
(N'Свинина с картофелем', N'Картофель', 200, N'г'),
(N'Свинина с картофелем', N'Оливковое масло', 5, N'г'),
(N'Фруктовый салат', N'Яблоко', 100, N'г'),
(N'Фруктовый салат', N'Банан', 100, N'г'),
(N'Фруктовый салат', N'Лимон', 15, N'г'),
(N'Овсяное печенье', N'Мука пшеничная', 80, N'г'),
(N'Овсяное печенье', N'Овсяные хлопья', 60, N'г'),
(N'Овсяное печенье', N'Сахар', 40, N'г'),
(N'Овсяное печенье', N'Масло сливочное', 30, N'г'),
(N'Миндальная горсть', N'Миндаль', 30, N'г')
) AS v(RecipeTitle, IngredientName, Quantity, Unit)
INNER JOIN Recipes r ON r.Title = v.RecipeTitle
INNER JOIN Ingredients i ON i.IngredientName = v.IngredientName;
GO

-- admin@recipe.com / Admin123!
-- client@recipe.com / Client123!
INSERT INTO Users (Email, PasswordHash, FullName, RoleId, IsActive) VALUES
(N'admin@recipe.com', N'$2b$10$eZ8IkajuCCJL9v4CUq927.Y9wNydMA17rQddBXzcHnr49b77Aioxu', N'Администратор', 3, 1),
(N'client@recipe.com', N'$2b$10$ogY0dttALPM2kR.L35.TOet2KB6QyNslVrG8BI.4Gk9jz8ZjA5Kya', N'Анна Сидорова', 2, 1);
GO

INSERT INTO UserProfiles (UserId, WeightKg, HeightCm, Age, Gender, GoalId)
SELECT u.UserId, 62.5, 168, 28, N'Female', g.GoalId
FROM Users u
INNER JOIN Goals g ON g.GoalName = N'Правильное питание'
WHERE u.Email = N'client@recipe.com';
GO

INSERT INTO UserAllergens (UserId, AllergenId)
SELECT u.UserId, a.AllergenId
FROM Users u
INNER JOIN Allergens a ON a.AllergenName = N'Лактоза'
WHERE u.Email = N'client@recipe.com';
GO

INSERT INTO UserPreferences (UserId, IngredientId, PreferenceType)
SELECT u.UserId, i.IngredientId, v.PreferenceType
FROM (VALUES
    (N'Банан', N'Like'),
    (N'Масло сливочное', N'Dislike')
) AS v(IngredientName, PreferenceType)
INNER JOIN Ingredients i ON i.IngredientName = v.IngredientName
INNER JOIN Users u ON u.Email = N'client@recipe.com';
GO

INSERT INTO Favorites (UserId, RecipeId)
SELECT u.UserId, r.RecipeId
FROM Users u
INNER JOIN Recipes r ON r.Title = N'Гречневая каша на воде'
WHERE u.Email = N'client@recipe.com';
GO

INSERT INTO MenuHistory (UserId, MealType, Servings)
SELECT u.UserId, N'Dinner', 1
FROM Users u
WHERE u.Email = N'client@recipe.com';
GO

INSERT INTO MenuItems (MenuId, RecipeId)
SELECT mh.MenuId, r.RecipeId
FROM MenuHistory mh
INNER JOIN Users u ON u.UserId = mh.UserId AND u.Email = N'client@recipe.com'
INNER JOIN Recipes r ON r.Title = N'Куриная грудка со шпинатом';
GO

IF NOT EXISTS (SELECT 1 FROM sys.sql_logins WHERE name = N'recipe_app')
BEGIN
    CREATE LOGIN recipe_app WITH PASSWORD = N'RecipePlanner2026!', CHECK_POLICY = OFF;
END
GO

USE PRIMERSRecipePlannerDB;
GO

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'recipe_app')
BEGIN
    CREATE USER recipe_app FOR LOGIN recipe_app;
END
GO

ALTER ROLE db_datareader ADD MEMBER recipe_app;
ALTER ROLE db_datawriter ADD MEMBER recipe_app;
GO

PRINT N'База данных PRIMERSRecipePlannerDB готова.';
GO
