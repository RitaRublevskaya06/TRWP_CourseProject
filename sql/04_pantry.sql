IF OBJECT_ID(N'dbo.UserPantry', N'U') IS NULL
BEGIN
    CREATE TABLE UserPantry (
        UserPantryId INT IDENTITY(1,1) PRIMARY KEY,
        UserId INT NOT NULL,
        IngredientId INT NOT NULL,
        Quantity DECIMAL(9,2) NULL,
        CONSTRAINT FK_UserPantry_Users FOREIGN KEY (UserId) REFERENCES Users(UserId),
        CONSTRAINT FK_UserPantry_Ingredients FOREIGN KEY (IngredientId) REFERENCES Ingredients(IngredientId),
        CONSTRAINT UQ_UserPantry UNIQUE (UserId, IngredientId)
    );
END
GO
