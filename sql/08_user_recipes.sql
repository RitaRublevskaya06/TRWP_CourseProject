-- Черновики рецептов пользователей и журнал фото этикетки.
-- Запускать под администратором SQL (Windows-логин или sa), не под recipe_app.
USE PRIMERSRecipePlannerDB;
GO

IF OBJECT_ID(N'dbo.UserRecipes', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.UserRecipes (
        RecipeDraftId INT IDENTITY(1,1) PRIMARY KEY,
        UserId INT NOT NULL,
        Title NVARCHAR(200) NOT NULL,
        Description NVARCHAR(MAX) NULL,
        Steps NVARCHAR(MAX) NULL,
        CategoryId INT NOT NULL,
        Servings INT NOT NULL DEFAULT 1,
        CookTimeMinutes INT NULL,
        Status NVARCHAR(20) NOT NULL DEFAULT N'pending',
        RejectReason NVARCHAR(300) NULL,
        ModerationSource NVARCHAR(20) NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
        PublishedRecipeId INT NULL,
        CONSTRAINT FK_UserRecipes_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(UserId),
        CONSTRAINT FK_UserRecipes_Categories FOREIGN KEY (CategoryId) REFERENCES dbo.Categories(CategoryId),
        CONSTRAINT FK_UserRecipes_Published FOREIGN KEY (PublishedRecipeId) REFERENCES dbo.Recipes(RecipeId),
        CONSTRAINT CK_UserRecipes_Status CHECK (Status IN (N'pending', N'published', N'rejected'))
    );
END
GO

IF OBJECT_ID(N'dbo.UserRecipeIngredients', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.UserRecipeIngredients (
        DraftIngredientId INT IDENTITY(1,1) PRIMARY KEY,
        RecipeDraftId INT NOT NULL,
        IngredientId INT NOT NULL,
        Quantity DECIMAL(7,2) NOT NULL,
        Unit NVARCHAR(20) NOT NULL,
        CONSTRAINT FK_UserRecipeIngredients_Draft FOREIGN KEY (RecipeDraftId) REFERENCES dbo.UserRecipes(RecipeDraftId),
        CONSTRAINT FK_UserRecipeIngredients_Ingredients FOREIGN KEY (IngredientId) REFERENCES dbo.Ingredients(IngredientId)
    );
END
GO

IF OBJECT_ID(N'dbo.PantryPhotoLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PantryPhotoLog (
        PhotoId INT IDENTITY(1,1) PRIMARY KEY,
        UserId INT NOT NULL,
        ImagePath NVARCHAR(500) NULL,
        OcrText NVARCHAR(MAX) NULL,
        ParsedName NVARCHAR(200) NULL,
        ParsedComposition NVARCHAR(500) NULL,
        IngredientId INT NULL,
        Status NVARCHAR(20) NOT NULL,
        ErrorText NVARCHAR(300) NULL,
        CreatedAt DATETIME NOT NULL DEFAULT GETDATE(),
        CONSTRAINT FK_PantryPhotoLog_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(UserId)
    );
END
GO
