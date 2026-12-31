USE PRIMERSRecipePlannerDB;
GO

IF COL_LENGTH('UserProfiles', 'BirthDate') IS NULL
  ALTER TABLE UserProfiles ADD BirthDate DATE NULL;
GO
