"""Role names and helpers shared by the API and page views."""

ADMIN = 'Admin'
SUPER_ADMIN = 'Super Admin'
HR = 'HR'
EMPLOYEE = 'Employee'
ROLES = (ADMIN, HR, EMPLOYEE)


def user_role(user):
    if not user.is_authenticated:
        return None
    if user.is_superuser:
        return SUPER_ADMIN
    if user.groups.filter(name=ADMIN).exists():
        return ADMIN
    if user.groups.filter(name=HR).exists():
        return HR
    return EMPLOYEE


def has_role(user, *roles):
    return user_role(user) in roles
