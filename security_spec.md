# Pacewise — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Isolamento Estrito de Dados Privados (`users/{uid}`)**: Nenhum usuário (nem mesmo um gestor B2B do mesmo `workspaceId`) pode ler ou modificar documentos em `/users/{uid}` ou em suas subcoleções (`goals`, `tasks`, `availability`, `commitments`, `weeklyPlans`, `focusSessions`, `weeklyReviews`, `lessonProgress`, `achievements`). Apenas o próprio titular (`request.auth.uid == uid`) possui acesso.
2. **Prevenção de Auto-Promoção de Papel (`role`)**: Todo novo usuário criado via cliente em `/users/{uid}` deve obrigatoriamente iniciar com `role == 'b2c'`. Durante atualizações (`update`), o campo `role` não pode ser promovido pelo cliente para `'b2b_manager'`. Em `/memberships/{uid}`, a criação via convite pelo cliente só permite `role == 'b2b_member'`, mantendo `role` e `workspaceId` imutáveis em atualizações.
3. **Leitura de Gestores Restrita a Indicadores Agregados do Próprio `workspaceId`**: Um usuário com papel `'b2b_manager'` em `/memberships/{managerUid}` só pode ler documentos de `/workspaces/{workspaceId}/sharedMetrics/{uid}` e `/workspaces/{workspaceId}/tutoringSessions/{sessionId}` quando o `workspaceId` do seu documento de vínculo corresponder exatamente ao `workspaceId` do caminho consultado.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-UID Private Task Read**: Usuário `uid_A` tenta `get(/users/uid_B/tasks/task_1)` -> `PERMISSION_DENIED`.
2. **Manager Snooping Private Ikigai/CHA**: Gestor `uid_manager` do `ws_corp` tenta `get(/users/uid_member)` -> `PERMISSION_DENIED`.
3. **Self-Promotion on User Creation**: Novo usuário tenta `create(/users/uid_A)` com `{ role: 'b2b_manager' }` -> `PERMISSION_DENIED`.
4. **Self-Promotion on User Update**: Usuário `b2c` tenta `update(/users/uid_A)` alterando `{ role: 'b2b_manager' }` -> `PERMISSION_DENIED`.
5. **Self-Promotion on Membership Creation**: Usuário tenta `create(/memberships/uid_A)` com `{ role: 'b2b_manager', workspaceId: 'ws_corp' }` -> `PERMISSION_DENIED`.
6. **Cross-Workspace Manager Read**: Gestor do `ws_alpha` tenta ler `/workspaces/ws_beta/sharedMetrics/uid_member` -> `PERMISSION_DENIED`.
7. **Member Reading Coworker SharedMetrics**: Colaborador `b2b_member` (`uid_A`) tenta ler `/workspaces/ws_corp/sharedMetrics/uid_B` -> `PERMISSION_DENIED`.
8. **Identity Spoofing on Task Creation**: Usuário `uid_A` tenta `create(/users/uid_A/tasks/task_1)` com `{ userId: 'uid_B' }` -> `PERMISSION_DENIED`.
9. **Path ID Poisoning**: Ataque com `taskId` de 500 caracteres ou caracteres especiais inválidos -> `PERMISSION_DENIED`.
10. **Shadow Field Injection on SharedMetrics**: Colaborador tenta injetar `{ privateTasksDump: '...' }` em `/workspaces/ws_corp/sharedMetrics/uid_A` -> `PERMISSION_DENIED`.
11. **Immutable `uid` / `createdAt` Tampering**: Usuário tenta alterar `uid` ou `createdAt` em `update(/users/uid_A)` -> `PERMISSION_DENIED`.
12. **Unauthenticated Blanket Read**: Cliente não autenticado (`request.auth == null`) tenta ler qualquer coleção -> `PERMISSION_DENIED`.
