#!/bin/sh
set -eu
SQLCMD=/opt/mssql-tools18/bin/sqlcmd
CONN="-S db -U sa -P StrongPass_2026! -C -f 65001"

echo "docker-db-init: ожидание SQL Server..."
i=0
while [ "$i" -lt 120 ]; do
  if "$SQLCMD" $CONN -Q "SET NOCOUNT ON; SELECT 1" >/dev/null 2>&1; then
    break
  fi
  i=$((i + 1))
  sleep 1
done
if ! "$SQLCMD" $CONN -Q "SET NOCOUNT ON; SELECT 1" >/dev/null 2>&1; then
  echo "docker-db-init: SQL Server не ответил за 120 с." >&2
  exit 1
fi

"$SQLCMD" $CONN -Q "IF DB_ID(N'PRIMERSRecipePlannerDB') IS NULL CREATE DATABASE PRIMERSRecipePlannerDB"

NEEDS=$( "$SQLCMD" $CONN -d PRIMERSRecipePlannerDB -h -1 -W -Q "SET NOCOUNT ON; SELECT CASE WHEN OBJECT_ID(N'dbo.Roles', N'U') IS NULL THEN 1 ELSE 0 END" | tr -d '\r[:space:]' )
if [ "$NEEDS" = "1" ]; then
  echo "docker-db-init: создаю схему и тестовые данные..."
  "$SQLCMD" $CONN -b -d PRIMERSRecipePlannerDB -i /scripts/01_create_db.sql
else
  echo "docker-db-init: схема уже есть, скрипт создания пропущен."
fi

# Отзывы: таблица создаётся отдельным идемпотентным скриптом (IF OBJECT_ID внутри)
"$SQLCMD" $CONN -b -d PRIMERSRecipePlannerDB -i /scripts/SQLQuery1.sql

"$SQLCMD" $CONN -b -d PRIMERSRecipePlannerDB -i /scripts/04_pantry.sql
"$SQLCMD" $CONN -b -d PRIMERSRecipePlannerDB -i /scripts/04_birthdate.sql
"$SQLCMD" $CONN -b -d PRIMERSRecipePlannerDB -i /scripts/05_activity.sql
"$SQLCMD" $CONN -b -d PRIMERSRecipePlannerDB -i /scripts/06_menu_pantry.sql
"$SQLCMD" $CONN -b -d PRIMERSRecipePlannerDB -i /scripts/07_pantry_card.sql
"$SQLCMD" $CONN -b -d PRIMERSRecipePlannerDB -i /scripts/08_user_recipes.sql
"$SQLCMD" $CONN -b -d PRIMERSRecipePlannerDB -i /scripts/09_search_log.sql

"$SQLCMD" $CONN -Q "IF NOT EXISTS (SELECT 1 FROM sys.sql_logins WHERE name = N'recipe_app') CREATE LOGIN recipe_app WITH PASSWORD = N'RecipePlanner2026!', CHECK_POLICY = OFF"
"$SQLCMD" $CONN -d PRIMERSRecipePlannerDB -Q "IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'recipe_app') CREATE USER recipe_app FOR LOGIN recipe_app"
"$SQLCMD" $CONN -d PRIMERSRecipePlannerDB -Q "IF IS_ROLEMEMBER(N'db_datareader', N'recipe_app') = 0 ALTER ROLE db_datareader ADD MEMBER recipe_app"
"$SQLCMD" $CONN -d PRIMERSRecipePlannerDB -Q "IF IS_ROLEMEMBER(N'db_datawriter', N'recipe_app') = 0 ALTER ROLE db_datawriter ADD MEMBER recipe_app"
echo "docker-db-init: готово."
