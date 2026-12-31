-- Запускать в SSMS под администратором (sa / Windows-логин), не под recipe_app.
USE PRIMERSRecipePlannerDB;
GO
IF COL_LENGTH(N'dbo.MenuHistory', N'PlannedDate') IS NULL
    ALTER TABLE dbo.MenuHistory ADD PlannedDate DATE NULL;
IF COL_LENGTH(N'dbo.UserPantry', N'Quantity') IS NULL
    ALTER TABLE dbo.UserPantry ADD Quantity DECIMAL(9,2) NULL;
GO
