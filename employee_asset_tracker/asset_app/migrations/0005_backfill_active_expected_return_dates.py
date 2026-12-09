from datetime import timedelta

from django.db import migrations


def set_default_return_dates(apps, schema_editor):
    Assignment = apps.get_model('asset_app', 'Assignment')
    active = Assignment.objects.filter(returned_date__isnull=True, expected_return_date__isnull=True)
    for assignment in active.iterator():
        assignment.expected_return_date = assignment.assigned_date + timedelta(days=365)
        assignment.save(update_fields=['expected_return_date'])


class Migration(migrations.Migration):

    dependencies = [
        ('asset_app', '0004_assignment_expected_return_date'),
    ]

    operations = [
        migrations.RunPython(set_default_return_dates, migrations.RunPython.noop),
    ]
