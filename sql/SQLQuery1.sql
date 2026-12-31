USE PRIMERSRecipePlannerDB;
GO

IF OBJECT_ID('dbo.Reviews', 'U') IS NULL
BEGIN
  CREATE TABLE Reviews (
    ReviewId INT IDENTITY(1,1) PRIMARY KEY,
    UserId INT NOT NULL,
    RecipeId INT NOT NULL,
    Rating TINYINT NULL,
    ReviewText NVARCHAR(1000) NOT NULL,
    IsApproved BIT NOT NULL CONSTRAINT DF_Reviews_IsApproved DEFAULT 0,
    ModerationNote NVARCHAR(300) NULL,
    CreatedAt DATETIME NOT NULL CONSTRAINT DF_Reviews_CreatedAt DEFAULT GETDATE(),
    CONSTRAINT FK_Reviews_Users FOREIGN KEY (UserId) REFERENCES Users(UserId),
    CONSTRAINT FK_Reviews_Recipes FOREIGN KEY (RecipeId) REFERENCES Recipes(RecipeId),
    CONSTRAINT CK_Reviews_Rating CHECK (Rating IS NULL OR Rating BETWEEN 1 AND 5)
  );
END
GO