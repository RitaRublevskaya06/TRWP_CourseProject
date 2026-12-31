-- Журнал поисковых запросов для статистики администратора (п. 3.2.12).
-- Запускать под администратором SQL (Windows-логин или sa), не под recipe_app.
USE PRIMERSRecipePlannerDB;
GO

IF OBJECT_ID(N'dbo.SearchLog', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.SearchLog (
        LogId INT IDENTITY(1,1) PRIMARY KEY,
        UserId INT NULL,
        Query NVARCHAR(200) NOT NULL,
        CreatedAt DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT FK_SearchLog_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(UserId)
    );

    CREATE INDEX IX_SearchLog_CreatedAt ON dbo.SearchLog (CreatedAt);
    CREATE INDEX IX_SearchLog_Query ON dbo.SearchLog (Query);
END
GO
