from __future__ import annotations

import ipaddress
from typing import Iterable


class ScopeError(ValueError):
    """Raised when a target IP or CIDR falls outside the authorized scope."""


def validate_scope_entries(entries: Iterable[str]) -> list[ipaddress._BaseNetwork]:
    nets: list[ipaddress._BaseNetwork] = []
    for raw in entries:
        item = raw.strip()
        if not item:
            continue
        try:
            net = ipaddress.ip_network(item, strict=False)
        except ValueError as exc:
            raise ScopeError(f"Entrada de escopo inválida: {item}") from exc
        nets.append(net)
    if not nets:
        raise ScopeError("Escopo vazio: informe ao menos uma sub-rede ou IP autorizado.")
    return nets


def ensure_in_scope(target: str, allowed_scope: Iterable[str]) -> str:
    nets = validate_scope_entries(allowed_scope)
    clean = target.strip()
    try:
        if "/" in clean:
            target_net = ipaddress.ip_network(clean, strict=False)
            if any(target_net.subnet_of(n) for n in nets if target_net.version == n.version):  # type: ignore[arg-type]
                return str(target_net)
        else:
            ip = ipaddress.ip_address(clean)
            if any(ip in n for n in nets):
                return str(ip)
    except ValueError as exc:
        raise ScopeError(f"Alvo inválido: {clean}") from exc
    raise ScopeError(f"Alvo '{clean}' bloqueado: fora do escopo autorizado.")
