from dataclasses import dataclass
from typing import Literal


ResourceScope = Literal[
    "shared",
    "personal",
    "classroom",
]

@dataclass(frozen=True)
class ResourcePolicy:
    resource: str
    scope: ResourceScope
    requires_auth: bool = True
    required_roles: tuple[str, ...] = ()

REMINDERS_POLICY = ResourcePolicy(
    resource="reminders",
    scope="shared",
    requires_auth=True,
)

def has_role(
    roles: list[str],
    required_role: str,
) -> bool:
    return required_role in roles

def is_authorized(
    policy: ResourcePolicy,
    current_user: dict | None,
) -> bool:
    if policy.requires_auth and not current_user:
        return False

    if not policy.required_roles:
        return True

    roles = current_user.get("roles", [])

    return any(
        has_role(roles, required_role)
        for required_role in policy.required_roles
    )