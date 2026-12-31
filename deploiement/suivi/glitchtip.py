"""Crée le compte de suivi, l'organisation et le projet dans GlitchTip, puis écrit « CLE=clé/projet ». Relançable : ne crée que ce qui manque."""
import os
import sys

values = dict(line.strip().split("=", 1) for line in sys.stdin if "=" in line)
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "glitchtip.settings")
import django  # noqa: E402

django.setup()
from django.contrib.auth import get_user_model  # noqa: E402
from apps.organizations_ext.models import Organization, OrganizationUserRole  # noqa: E402
from apps.projects.models import Project, ProjectKey  # noqa: E402

User = get_user_model()
email = values["GLITCHTIP_ADRESSE"]
user = User.objects.filter(email=email).first() or User.objects.create_superuser(email=email, password=values["GLITCHTIP_MOT_DE_PASSE"])
organization, created = Organization.objects.get_or_create(name="YourFavoriteDoula")
if created:
    organization.add_user(user, role=OrganizationUserRole.OWNER)
# L'adresse d'un visiteur n'est jamais gardée, même si elle arrivait jusqu'ici
Organization.objects.filter(pk=organization.pk).update(scrub_ip_addresses=True)
project, _ = Project.objects.get_or_create(organization=organization, name="site", defaults={"platform": "node", "scrub_ip_addresses": True})
key = ProjectKey.objects.filter(project=project).first() or ProjectKey.objects.create(project=project)
print(f"CLE={key.public_key.hex}/{project.pk}")
