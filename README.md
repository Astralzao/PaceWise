# Pacewise — Produtividade no seu ritmo

Aplicação web funcional desenvolvida em **React + TypeScript + Tailwind CSS** fundamentada no **Método PACE** (*Propósito e preparação, Avaliação e planejamento, Concretização com foco e Evolução contínua*).

A proposta de valor da **Pacewise** é transformar demandas desorganizadas em prioridades claras, planejamento semanal exequível (respeitando limites reais de capacidade e reserva para imprevistos), execução focada com controle de trabalho em progresso (WIP) e melhoria contínua sem incentivar jornadas excessivas, rankings competitivos por horas ou microgerenciamento.

---

## 1. Arquitetura Modular

O projeto segue uma arquitetura limpa com separação entre tipos de domínio, motor determinístico de regras de negócio, camada de persistência modular (`Repository Pattern`) e componentes de interface:

```text
src/
├── types/
│   └── index.ts                 # 19 entidades TypeScript completas do domínio PACE
├── services/
│   ├── gutEngine.ts             # Motor determinístico: Matriz GUT, desempate, capacidade, sugestão semanal, revisão e agregação B2B
│   ├── repository.ts            # Camada de repositório localStorage isolada por ambiente (pronta para migração futura para Firebase)
│   └── seedData.ts              # Dados de semente dos ambientes Demo B2C, Demo B2B (Vértice Serviços Digitais) e Pessoal Vazio
├── utils/
│   └── dateUtils.ts             # Manipulação de datas locais (YYYY-MM-DD) sem erro de deslocamento por fuso horário (UTC)
├── components/
│   ├── EnvironmentSelector.tsx  # Seletor inicial com separação rigorosa entre Demo B2C, Demo B2B e Ambiente Pessoal Vazio
│   ├── OnboardingModal.tsx      # Onboarding PACE em 3 etapas + Diagnóstico 5 dimensões (100% pulável)
│   ├── DashboardView.tsx        # Aba 1: Visão geral, prioridades do dia, capacidade, progresso e acesso rápido
│   ├── BacklogView.tsx          # Aba 2: Captura rápida ("A priorizar"), Matriz GUT, filtros, dependências e ordenação manual
│   ├── TaskDrawer.tsx           # Modal lateral detalhado (GUT 1-5, subtarefas, dependências, bloqueios e objetivos)
│   ├── PlanningView.tsx         # Aba 3: Planejamento semanal (seg-dom), disponibilidade, compromissos fixos e sugestão determinística
│   ├── KanbanView.tsx           # Aba 4: Quadro Kanban 5 colunas com limite WIP configurável e modal de bloqueio
│   ├── FocusView.tsx            # Aba 5: Modo foco (Pomodoro adaptável baseado em timestamps reais + checklist de subtarefas)
│   ├── PaceMethodView.tsx       # Aba 6: Trilha educacional com 6 módulos completos, exercícios práticos e editor Ikigai/CHA
│   ├── ReviewView.tsx           # Aba 7: Revisão semanal com snapshot histórico, gráficos de evolução e conquistas discretas
│   ├── TeamView.tsx             # Visão da equipe B2B (Colaborador vs. Gestor com trava mínima de 5 participantes e tutorias)
│   └── SettingsView.tsx         # Aba 8: Configurações, exportação JSON/CSV, limpeza de dados e transparência técnica/LGPD
└── __tests__/
    └── pacewise.test.ts         # Testes automatizados unitários (Vitest) das regras determinísticas de negócio
```

---

## 2. Como Executar e Testar o Projeto

### Instalar dependências
```bash
npm install
```

### Executar o servidor de desenvolvimento
```bash
npm run dev
```
A aplicação estará disponível na porta `3000`.

### Executar os testes automatizados
```bash
npx vitest run
```

### Compilar para produção e validar tipagem
```bash
npm run build
npm run lint
```

---

## 3. Funcionalidades Implementadas (100% Funcionais)

1. **Separação Estrita de Ambientes (`EnvironmentSelector` + `paceRepository`)**:
   - **Modo Demonstrativo B2C (Profissional & Estudante)**: pré-carregado com demandas, metas, sessões de foco e histórico realista.
   - **Modo Demonstrativo B2B (*Vértice Serviços Digitais*)**: pré-carregado com 7 colaboradores fictícios, demandas operacionais e painel corporativo.
   - **Ambiente Pessoal Vazio**: inicia sem tarefas fictícias; todos os indicadores sem registros exibem rigorosamente **"Sem dados"** (nunca números inventados).
2. **Onboarding e Diagnóstico Inicial (`OnboardingModal`)**:
   - Perfil, horários de trabalho/descanso, reflexão inicial de Ikigai e CHA, diagnóstico de 5 dimensões (1 a 5) com recomendação determinística do pilar PACE prioritário e opção de pular a qualquer momento.
3. **Backlog Centralizado e Matriz GUT Determinística (`BacklogView` + `TaskDrawer`)**:
   - Captura rápida exigindo apenas o título (nasce como **"A priorizar"**, sem notas GUT inventadas).
   - Cálculo automático `G × U × T` (`1 a 125`) e classificação nas faixas: `1–14` (Baixa), `15–39` (Moderada), `40–79` (Alta) e `80–125` (Crítica).
   - Desempate determinístico: maior GUT → prazo mais próximo → menor duração restante → criação mais antiga.
   - Reordenação manual via *drag-and-drop* ou botões subir/descer com selo **"Prioridade ajustada pelo usuário"** e botão de restauração.
4. **Planejamento Diário e Semanal com Capacidade Real (`PlanningView`)**:
   - Visualização de segunda a domingo com datas locais consistentes.
   - Fórmula determinística: `Capacidade planejável = Math.max(0, disponibilidadeDiaria - compromissosFixos) * (1 - percentualReserva)` (reserva padrão de 20%).
   - Botão **"Sugerir planejamento"** que aloca tarefas elegíveis sem dividir demandas longas sem autorização e sem alterar prazos silenciosamente.
5. **Execução com Kanban e Limite WIP (`KanbanView`)**:
   - 5 colunas (*Backlog*, *A fazer*, *Em andamento*, *Bloqueado*, *Concluído*), alerta de excesso de WIP com confirmação explícita e registro obrigatório de motivo ao bloquear.
6. **Modo Foco e Pomodoro Adaptável (`FocusView`)**:
   - Cronômetro baseado em diferença de timestamps reais (`Date.now()`), vinculação com tarefa/subtarefas e opção de manter, ajustar tempo restante ou concluir a tarefa ao final do ciclo.
7. **Método PACE — Trilha Educacional (`PaceMethodView`)**:
   - 6 módulos completos em português do Brasil com explicação conceitual, exemplo prático, exercício salvo em `LessonProgress`, botão de ação direta para a funcionalidade correspondente e painel privado de Ikigai e CHA.
8. **Revisão Semanal, Snapshot Histórico e Gamificação Discreta (`ReviewView`)**:
   - Taxa de cumprimento semanal preservada por snapshot (`plannedTaskIdsSnapshot`), 4 perguntas guiadas de fechamento, transferência controlada de pendências para a próxima semana e 5 conquistas discretas baseadas em consistência.
9. **Configurações, Portabilidade e Exclusão (`SettingsView`)**:
   - Edição completa de perfil/parâmetros, download real em **JSON** e **CSV**, exclusão total com dupla confirmação e aviso de transparência técnica.

---

## 4. Funcionalidades Simuladas e Limitações Atuais do MVP

| Recurso | Status no MVP | Observação Técnica |
| :--- | :--- | :--- |
| **Persistência de Dados** | Local (`localStorage`) | Dados persistem no navegador do dispositivo atual via `paceRepository`, estruturado para futura substituição por Firebase/Firestore. |
| **Visão da Equipe B2B** | Simulação Local Demonstrativa | Exibe a empresa fictícia *Vértice Serviços Digitais* (7 membros) com alternância entre Visão de Colaborador e Visão de Gestor, aplicando a trava mínima de 5 participantes para métricas agregadas. |
| **Tutorias Coletivas B2B** | Registro e Agendamento Local | Permite cadastrar e consultar pautas, datas e resumos de tutorias coletivas sem motor de videoconferência embutido. |
| **Autenticação Multi-usuário e LGPD Corporativa** | Não incluso no MVP Local | Para uso corporativo real em produção, é necessário integrar autenticação em servidor, controle de acesso por papéis (RBAC), isolamento multi-tenant, criptografia em trânsito/repouso e auditoria jurídica formal de LGPD. |
