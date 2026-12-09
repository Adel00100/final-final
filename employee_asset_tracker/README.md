# CorpGear Hub — Employee Asset Tracker

The app includes a Bootstrap Django-template directory/detail flow backed by Django models, plus the original JavaScript UI and JSON API. Browser JavaScript never connects directly to the database. The seed command creates 70 assets.

## Roles and permissions

- **Super Admin** is the root owner account and the only role with Django admin access.
- **Admin** can view and edit assets, assign or return devices, and create Employee, HR, and Admin accounts from **User accounts**. Admin accounts cannot create or grant Super Admin access.
- **HR** can view the dashboard, employee directory, and inventory. HR cannot register, assign, reassign, or return devices.
- **Employee** can only open their own dashboard and see devices linked to their employee profile.

Admins can create employee accounts linked to an existing employee profile or create a profile while creating the account. Employee profile fields are required for a new employee. Account passwords are validated and stored using Django's password hashing.

Every signed-in role can use **Change password** in the navigation. Users confirm their current password before choosing a new one. A memorable phrase is allowed if it passes Django's checks (8+ characters, not common, not numeric-only, and not too similar to account details).

## Run locally on Windows

From the folder containing `manage.py`:

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py seed_data
python manage.py runserver 127.0.0.1:8000
```

Open <http://127.0.0.1:8000/>. The seed command adds sample employees and assets and creates a local Super Admin if one does not already exist. On a fresh database, it prints a randomly generated initial password once; save it when it appears. This repository includes the current local SQLite database as requested.

Super Admin email: `adel@corpgear.com`

Use these accounts only on a local development database. Django admin is available at <http://127.0.0.1:8000/admin/> to the Super Admin for direct database editing.

The Django-template directory is at <http://127.0.0.1:8000/directory/>. Sign in with a staff/manager account to view it; staff users can open an asset and submit its CSRF-protected assignment form. To use PostgreSQL, install requirements and set `DB_ENGINE=postgresql`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, and `POSTGRES_PORT` before running migrations. Without `DB_ENGINE=postgresql`, local development uses SQLite.

## App structure

- `static/index.html` and `static/js/app.js` — JavaScript single-page interface
- `static/css/app.css` — app layout and styling
- `asset_app/api.py` — JSON endpoints for login, dashboard, assets, employees, and assignments
- `asset_app/models.py` and `asset_app/migrations/` — database schema
- `asset_app/management/commands/seed_data.py` — repeatable demo-data setup
- `db.sqlite3` — local database, created by the migrations

## Database access

Use `/admin/` to inspect and edit employees and assets. For command-line inspection, run `python manage.py shell` and query `Employee.objects.all()` or `Asset.objects.all()` from `asset_app.models`. The app uses SQLite by default.

The Django development server is for local development. Set `DJANGO_SECRET_KEY` in the hosting environment before deployment. A public deployment also needs a production server, `DEBUG=False`, and an appropriate `ALLOWED_HOSTS` value.
