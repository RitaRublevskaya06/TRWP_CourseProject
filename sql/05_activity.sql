IF COL_LENGTH(N'dbo.UserProfiles', N'ActivityLevel') IS NULL
  ALTER TABLE dbo.UserProfiles ADD ActivityLevel NVARCHAR(20) NULL;
GO
