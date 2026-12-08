# Guardrails de Segurança — NetAudit

1. **Uso Autorizado Obrigatório:** Nunca executar varreduras ou coletas sem confirmação explícita do aviso de uso autorizado.
2. **Restrição de Escopo:** Validar todas as sub-redes e IPs contra a lista autorizada (`ScopeValidator` em Rust e Python). Bloquear qualquer alvo fora do escopo.
3. **Somente Leitura por Padrão:** `ros-client` e `mikrotik_agent` operam em modo read-only. Qualquer alteração exige:
   - Backup prévio (`/export file=netaudit-pre-fix` e `/system backup save name=netaudit-pre-fix`)
   - Exibição dos comandos e plano de rollback
   - Confirmação humana explícita (`CONFIRMO APLICAR`)
   - Validação dupla contra a allowlist (Python + Rust)
4. **Comandos Proibidos:** Bloquear sempre `/system reset-configuration`, `/user remove` sem confirmação reforçada, `/file remove`, `/tool fetch`, `/system shutdown`, `/system reboot` e encadeamentos (`;`, `&&`, `||`).
5. **Privacidade Local & Mascaramento:** Nunca enviar dados para APIs externas (apenas Ollama local `http://localhost:11434`). Mascarar senhas, communities SNMP, chaves Wi-Fi e tokens antes de gravar logs, enviar prompts ou gerar relatórios.
6. **Sem Exploração Ativa:** Apenas detecção passiva/não destrutiva com rate limit e timeouts.
