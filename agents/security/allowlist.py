from __future__ import annotations

from dataclasses import dataclass

DENYLIST_PREFIXES: tuple[str, ...] = (
    "/system reset-configuration",
    "/system shutdown",
    "/system reboot",
    "/user remove",
    "/file remove",
    "/tool fetch",
    "/system script add",
    "/system scheduler add",
    "/ip firewall filter flush",
    "/ip route remove",
    "/interface disable",
)

ALLOWLIST_PREFIXES: tuple[str, ...] = (
    "/export",
    "/system backup save",
    "/system backup load",
    "/system package update",
    "/system routerboard",
    "/system ntp client",
    "/system logging",
    "/system scheduler print",
    "/system script print",
    "/user disable",
    "/user enable",
    "/user settings set",
    "/ip service set",
    "/ip service disable",
    "/ip service enable",
    "/ip firewall filter add",
    "/ip firewall filter set",
    '/ip firewall filter remove [find comment="NetAudit:',
    "/ip firewall filter print",
    "/ip firewall mangle add",
    '/ip firewall mangle remove [find comment="NetAudit:',
    "/ip firewall nat print",
    "/ip dns set",
    "/ip upnp set",
    "/ip neighbor discovery-settings set",
    "/ip proxy set",
    "/ip socks set",
    "/ip dhcp-server set",
    "/tool mac-server",
    "/tool bandwidth-server set",
    "/snmp set",
    "/interface bridge print",
    "/interface bridge set",
    "/interface bridge port set",
    "/interface wireless set",
    "/interface wireless security-profiles print",
    "/queue type add",
    "/queue type remove",
    "/queue simple",
)

BACKUP_COMMANDS: list[str] = [
    "/export file=netaudit-pre-fix",
    "/system backup save name=netaudit-pre-fix",
]


@dataclass
class CommandCheckItem:
    command: str
    allowed: bool
    reason: str


def validate_commands(commands: list[str]) -> tuple[bool, list[CommandCheckItem]]:
    checks: list[CommandCheckItem] = []
    all_allowed = True

    for raw in commands:
        cmd = raw.strip()
        if not cmd:
            continue
        lower = cmd.lower()

        if any(tok in lower for tok in (";", "&&", "||", "`", "$(", "\n", "\r")):
            all_allowed = False
            checks.append(
                CommandCheckItem(
                    command=cmd,
                    allowed=False,
                    reason="Encadeamento de comandos ou metacaracteres proibidos.",
                )
            )
            continue

        denied = next((p for p in DENYLIST_PREFIXES if lower.startswith(p)), None)
        if denied:
            all_allowed = False
            checks.append(
                CommandCheckItem(
                    command=cmd,
                    allowed=False,
                    reason=f"Comando bloqueado pela política de segurança ({denied}).",
                )
            )
            continue

        if any(lower.startswith(p.lower()) for p in ALLOWLIST_PREFIXES):
            checks.append(
                CommandCheckItem(
                    command=cmd,
                    allowed=True,
                    reason="Aprovado pela allowlist RouterOS do NetAudit.",
                )
            )
        else:
            all_allowed = False
            checks.append(
                CommandCheckItem(
                    command=cmd,
                    allowed=False,
                    reason="Comando fora da allowlist permitida.",
                )
            )

    return all_allowed, checks


def build_rollback_commands(existing_rollback: list[str] | None = None) -> list[str]:
    cmds = list(existing_rollback or [])
    if not cmds:
        cmds.append("/system backup load name=netaudit-pre-fix")
    return cmds
