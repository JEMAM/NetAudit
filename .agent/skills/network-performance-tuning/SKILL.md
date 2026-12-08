---
name: network-performance-tuning
description: Diagnóstico e ajustes de latência, jitter, perda de pacotes, DNS, MTU/MSS, CPU/RAM, conntrack e filas QoS (CAKE/fq_codel/FastTrack).
---

# Network Performance Tuning

1. Execute `netaudit-core perf-test --gateway <IP> --scope <CIDR>`.
2. Avalie limites:
   - Latência ao gateway `<= 10 ms` e perda `0%`.
   - DNS médio `<= 80 ms` (ativar cache DNS local no RouterOS).
   - MTU efetivo `< 1480` → aplicar `change-mss=clamp-to-pmtu`.
   - CPU `> 75%` → habilitar `fasttrack-connection` para conexões `established,related`.
   - Ausência de QoS → recomendar fila `fq_codel` ou `CAKE` para eliminar bufferbloat.
3. Rode `scripts/diagnose_perf.py` para checar métricas em modo demo ou real.
