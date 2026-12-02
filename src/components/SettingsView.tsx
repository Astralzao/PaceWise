import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Compass,
  FileJson,
  FileSpreadsheet,
  Lock,
  LogOut,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  AuthenticatedUserRecord,
  Availability,
  EnvironmentMode,
  PaceEnvironmentStore,
  ProfileCategory,
  UserProfile,
} from '../types';
import { getLocalTodayDateString } from '../utils/dateUtils';

interface SettingsViewProps {
  store: PaceEnvironmentStore;
  onSaveSettings: (payload: {
    userProfile: UserProfile;
    availability: Availability;
    wipLimitDefault: number;
  }) => void;
  onSwitchEnvironmentMode: (mode: EnvironmentMode) => void;
  onOpenEnvironmentSelector: () => void;
  onOpenOnboardingWizard: () => void;
  onStartRoutineTour?: () => void;
  onDeleteAllLocalRecords: () => void;
  isAuthenticated?: boolean;
  authRecord?: AuthenticatedUserRecord | null;
  onLinkInviteCode?: (inviteCode: string, department: string) => Promise<void>;
  onSignOut?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  store,
  onSaveSettings,
  onSwitchEnvironmentMode,
  onOpenEnvironmentSelector,
  onOpenOnboardingWizard,
  onDeleteAllLocalRecords,
  isAuthenticated = false,
  authRecord = null,
  onLinkInviteCode,
  onSignOut,
}) => {
  // Preferências do Perfil
  const [name, setName] = useState(store.userProfile.name || '');
  const [roleTitle, setRoleTitle] = useState(store.userProfile.roleTitle || '');
  const [profileType, setProfileType] = useState<ProfileCategory>(
    store.userProfile.profileType || 'professional'
  );

  // Disponibilidade e Reserva de Imprevistos
  const [dailyGrossMinutes, setDailyGrossMinutes] = useState<number>(
    store.availability.dailyGrossMinutes ?? 360
  );
  const [bufferPercentage, setBufferPercentage] = useState<number>(
    store.availability.bufferPercentage ?? 20
  );
  const [restStartHour, setRestStartHour] = useState<string>(
    store.availability.restStartHour || '12:00'
  );
  const [restEndHour, setRestEndHour] = useState<string>(
    store.availability.restEndHour || '13:30'
  );
  const [eveningCutoffHour, setEveningCutoffHour] = useState<string>(
    store.availability.eveningCutoffHour || '18:30'
  );

  // Limite WIP e Tempos do Modo Foco
  const [wipLimitDefault, setWipLimitDefault] = useState<number>(
    store.workspace.wipLimitDefault || 2
  );
  const [focusCycleMinutes, setFocusCycleMinutes] = useState<number>(
    store.userProfile.focusCycleMinutes || 25
  );
  const [shortBreakMinutes, setShortBreakMinutes] = useState<number>(
    store.userProfile.shortBreakMinutes || 5
  );
  const [longBreakMinutes, setLongBreakMinutes] = useState<number>(
    store.userProfile.longBreakMinutes || 15
  );
  const [cyclesBeforeLongBreak, setCyclesBeforeLongBreak] = useState<number>(
    store.userProfile.cyclesBeforeLongBreak || 4
  );

  const [savedToast, setSavedToast] = useState<boolean>(false);

  // Vínculo a uma organização via código de convite (apenas para usuário autenticado b2c)
  const [inviteCode, setInviteCode] = useState<string>('');
  const [inviteDepartment, setInviteDepartment] = useState<string>('Operações');
  const [inviteLoading, setInviteLoading] = useState<boolean>(false);
  const [inviteError, setInviteError] = useState<string>('');
  const [inviteSuccess, setInviteSuccess] = useState<string>('');

  // Estado de Confirmação Dupla/Explícita para Excluir Todos os Registros Locais
  const [deleteStep1Triggered, setDeleteStep1Triggered] = useState<boolean>(false);
  const [deleteStep2ConfirmedCheckbox, setDeleteStep2ConfirmedCheckbox] =
    useState<boolean>(false);
  const [deletedSuccessToast, setDeletedSuccessToast] = useState<boolean>(false);

  // Sincroniza campos locais sempre que o ambiente ou store mudar
  useEffect(() => {
    setName(store.userProfile.name || '');
    setRoleTitle(store.userProfile.roleTitle || '');
    setProfileType(store.userProfile.profileType || 'professional');
    setDailyGrossMinutes(store.availability.dailyGrossMinutes ?? 360);
    setBufferPercentage(store.availability.bufferPercentage ?? 20);
    setRestStartHour(store.availability.restStartHour || '12:00');
    setRestEndHour(store.availability.restEndHour || '13:30');
    setEveningCutoffHour(store.availability.eveningCutoffHour || '18:30');
    setWipLimitDefault(store.workspace.wipLimitDefault || 2);
    setFocusCycleMinutes(store.userProfile.focusCycleMinutes || 25);
    setShortBreakMinutes(store.userProfile.shortBreakMinutes || 5);
    setLongBreakMinutes(store.userProfile.longBreakMinutes || 15);
    setCyclesBeforeLongBreak(store.userProfile.cyclesBeforeLongBreak || 4);
  }, [
    store.mode,
    store.userProfile,
    store.availability,
    store.workspace.wipLimitDefault,
  ]);

  const handleSavePreferences = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanGross = Math.max(0, Number(dailyGrossMinutes) || 0);
    const activeDows =
      store.availability.availableDaysOfWeek?.length > 0
        ? store.availability.availableDaysOfWeek
        : [1, 2, 3, 4, 5];
    const syncedDailyMap: Record<number, number> = {};
    for (let dow = 0; dow <= 6; dow++) {
      syncedDailyMap[dow] = activeDows.includes(dow) ? cleanGross : 0;
    }

    onSaveSettings({
      userProfile: {
        ...store.userProfile,
        name: name.trim() || 'Usuário Pacewise',
        roleTitle: roleTitle.trim() || undefined,
        profileType,
        focusCycleMinutes: Math.max(5, Number(focusCycleMinutes) || 25),
        shortBreakMinutes: Math.max(1, Number(shortBreakMinutes) || 5),
        longBreakMinutes: Math.max(5, Number(longBreakMinutes) || 15),
        cyclesBeforeLongBreak: Math.max(2, Number(cyclesBeforeLongBreak) || 4),
      },
      availability: {
        ...store.availability,
        dailyGrossMinutes: cleanGross,
        dailyMinutesByDay: syncedDailyMap,
        bufferPercentage: Math.min(50, Math.max(0, Number(bufferPercentage) || 20)),
        restStartHour,
        restEndHour,
        eveningCutoffHour,
      },
      wipLimitDefault: Math.min(10, Math.max(1, Number(wipLimitDefault) || 2)),
    });
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 3000);
  };

  const handleLinkOrganizationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onLinkInviteCode) return;
    setInviteError('');
    setInviteSuccess('');
    setInviteLoading(true);
    try {
      await onLinkInviteCode(inviteCode, inviteDepartment);
      setInviteCode('');
      setInviteSuccess(
        'Conta vinculada à organização com sucesso! Seu papel fixo agora é Colaborador B2B (b2b_member).'
      );
    } catch (err) {
      setInviteError(
        err instanceof Error
          ? err.message
          : 'Não foi possível vincular o código de convite.'
      );
    } finally {
      setInviteLoading(false);
    }
  };

  // Exportar dados pessoais em JSON (Download real)
  const handleExportJSON = () => {
    const today = getLocalTodayDateString();
    const payload = JSON.stringify(store, null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pacewise-dados-${store.mode}-${today}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Exportar dados pessoais em CSV (Download real com UTF-8 BOM para acentuação perfeita)
  const handleExportCSV = () => {
    const today = getLocalTodayDateString();
    const escapeCsv = (val: string | number | null | undefined) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const headers = [
      'ID',
      'Titulo',
      'Categoria',
      'Status',
      'Prazo',
      'Data_Planejada',
      'Estimado_Min',
      'Restante_Min',
      'Gravidade_G',
      'Urgencia_U',
      'Tendencia_T',
      'Score_GUT',
      'Proxima_Acao',
      'Motivo_Bloqueio',
      'Visibilidade',
      'Concluida_Em',
    ];

    const rows = store.tasks.map((t) =>
      [
        escapeCsv(t.id),
        escapeCsv(t.title),
        escapeCsv(t.category),
        escapeCsv(t.status),
        escapeCsv(t.dueDate),
        escapeCsv(t.plannedDate),
        escapeCsv(t.estimatedMinutes),
        escapeCsv(t.remainingMinutes),
        escapeCsv(t.gravity),
        escapeCsv(t.urgency),
        escapeCsv(t.tendency),
        escapeCsv(t.gutScore ?? 'A priorizar'),
        escapeCsv(t.nextAction),
        escapeCsv(t.blockReason),
        escapeCsv(t.visibility),
        escapeCsv(t.completedAt),
      ].join(',')
    );

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pacewise-demandas-${store.mode}-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleConfirmDoubleDeletion = () => {
    if (!deleteStep2ConfirmedCheckbox) return;
    onDeleteAllLocalRecords();
    setDeleteStep1Triggered(false);
    setDeleteStep2ConfirmedCheckbox(false);
    setDeletedSuccessToast(true);
    window.setTimeout(() => setDeletedSuccessToast(false), 3500);
  };

  const fixedRoleLabel =
    authRecord?.role === 'b2b_manager'
      ? 'Gestor Corporativo B2B (b2b_manager)'
      : authRecord?.role === 'b2b_member'
        ? 'Colaborador Corporativo B2B (b2b_member)'
        : 'Individual Pessoal (b2c)';

  return (
    <div className="space-y-6 pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs tabular-nums text-[#D2F0AC]">
            PREFERÊNCIAS DE PERFIL, EXPORTAÇÃO DE DADOS E TRANSPARÊNCIA TÉCNICA
          </div>
          <h1 className="font-display text-2xl font-bold text-white">
            Configurações, Privacidade e Segurança
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenOnboardingWizard}
            className="px-4 py-2 rounded-xl bg-[#164E48] hover:bg-[#1e665e] text-[#D2F0AC] border border-[#398B80]/50 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Refazer Diagnóstico & Onboarding PACE</span>
          </button>
        </div>
      </div>

      {/* 1. CONTA AUTENTICADA (PRODUÇÃO) OU ALTERNÂNCIA DE AMBIENTE (MODO APRESENTAÇÃO) */}
      {isAuthenticated && authRecord ? (
        <section className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div>
              <div className="text-xs font-medium text-[#D2F0AC] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#398B80]" />
                <span>SESSÃO AUTENTICADA · PAPEL FIXO IMUTÁVEL NA INTERFACE</span>
              </div>
              <h2 className="font-display text-lg font-bold text-white mt-0.5">
                Conta e Vínculo Organizacional (Cloud Firestore)
              </h2>
            </div>

            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="px-3.5 py-2 rounded-xl bg-[#1C2023] hover:bg-white/10 border border-white/10 text-xs font-medium text-[#D1DDD8] hover:text-white flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
              >
                <LogOut className="w-3.5 h-3.5 text-[#398B80]" />
                <span>Sair da conta</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#0F1112] border border-white/10">
              <div className="text-[11px] text-[#94A39E]">Conta autenticada</div>
              <div className="text-sm font-semibold text-white mt-0.5 truncate">
                {authRecord.email || authRecord.displayName}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#0F1112] border border-white/10">
              <div className="text-[11px] text-[#94A39E]">Papel fixo (Bloqueado)</div>
              <div className="text-sm font-semibold text-[#D2F0AC] mt-0.5">
                {fixedRoleLabel}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#0F1112] border border-white/10">
              <div className="text-[11px] text-[#94A39E]">Workspace vinculado</div>
              <div className="text-sm font-semibold text-white mt-0.5 truncate">
                {authRecord.workspaceName} ({authRecord.workspaceId})
              </div>
            </div>
          </div>

          {authRecord.role === 'b2c' && onLinkInviteCode && (
            <form
              onSubmit={handleLinkOrganizationSubmit}
              className="p-4 rounded-xl bg-[#1C2023] border border-white/10 space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Building2 className="w-4 h-4 text-[#398B80]" />
                <span>Vincular conta a uma empresa via código de convite</span>
              </div>
              <p className="text-xs text-[#94A39E] leading-relaxed">
                Caso sua organização utilize a Pacewise, informe o código de convite
                corporativo para habilitar o envio estritamente agregado de indicadores
                de capacidade ao workspace da sua equipe (sem expor tarefas privadas ou
                reflexões Ikigai/CHA).
              </p>

              {inviteError && (
                <div className="p-2.5 rounded-lg bg-red-950/40 border border-red-500/30 text-xs text-red-200">
                  {inviteError}
                </div>
              )}
              {inviteSuccess && (
                <div className="p-2.5 rounded-lg bg-[#164E48]/60 border border-[#398B80]/50 text-xs text-[#D2F0AC]">
                  {inviteSuccess}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Código de convite (ex.: VERTICE-B2B)"
                  className="px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white placeholder:text-[#7C8C87]"
                />
                <input
                  type="text"
                  required
                  value={inviteDepartment}
                  onChange={(e) => setInviteDepartment(e.target.value)}
                  placeholder="Departamento (ex.: Operações)"
                  className="px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white placeholder:text-[#7C8C87]"
                />
                <button
                  type="submit"
                  disabled={inviteLoading}
                  className="px-4 py-2 rounded-xl bg-[#164E48] hover:bg-[#1e665e] disabled:opacity-50 border border-[#398B80]/50 text-xs font-semibold text-white cursor-pointer"
                >
                  {inviteLoading
                    ? 'Vinculando...'
                    : 'Vincular como Colaborador B2B'}
                </button>
              </div>
            </form>
          )}
        </section>
      ) : (
        <section className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-xs tabular-nums text-[#D2F0AC]">
                MODO APRESENTAÇÃO — DADOS SIMULADOS (LOCALSTORAGE)
              </div>
              <h2 className="font-display text-lg font-bold text-white">
                Alternar entre Cenários do Modo Apresentação
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenEnvironmentSelector}
              className="text-xs text-[#D2F0AC] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Voltar à tela inicial de acesso</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {[
              {
                mode: 'personal' as const,
                title: 'Ambiente Local Vazio',
                desc: 'Registros locais do zero. Métricas sem dados exibem "Sem dados".',
              },
              {
                mode: 'demo_b2c' as const,
                title: 'Modo Demonstrativo B2C',
                desc: 'Cenário individual realista (Lucas Andrade — Profissional e Mestrando).',
              },
              {
                mode: 'demo_b2b' as const,
                title: 'Modo Demonstrativo Corporativo B2B',
                desc: 'Cenário PME (Vértice Serviços Digitais — 7 colaboradores e Visão da Equipe).',
              },
            ].map((env) => {
              const active = store.mode === env.mode;
              return (
                <button
                  key={env.mode}
                  type="button"
                  onClick={() => onSwitchEnvironmentMode(env.mode)}
                  className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#164E48]/60 border-[#D2F0AC]'
                      : 'bg-[#0F1112] border-white/10 hover:border-[#398B80]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs tabular-nums mb-1">
                    <span className="text-[#D2F0AC]">
                      {active ? 'AMBIENTE ATIVO' : 'ALTERNAR'}
                    </span>
                    {active && <Check className="w-4 h-4 text-[#D2F0AC]" />}
                  </div>
                  <div className="font-display text-sm font-bold text-white">
                    {env.title}
                  </div>
                  <p className="text-xs text-[#94A39E] mt-1">{env.desc}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. Formulário de Preferências do Perfil, Disponibilidade, WIP e Modo Foco */}
      <form
        data-tour="onboarding-step-1-capacity"
        onSubmit={handleSavePreferences}
        className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-6"
      >
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div>
            <div className="text-xs tabular-nums text-[#D2F0AC]">
              PARÂMETROS OPERACIONAIS DO SEU RITMO
            </div>
            <h2 className="font-display text-lg font-bold text-white">
              Editar Perfil, Capacidade, Limite WIP e Modo Foco
            </h2>
          </div>
          {savedToast && (
            <span className="px-3 py-1 rounded-lg bg-[#164E48] text-xs tabular-nums text-[#D2F0AC]">
              Preferências salvas com sucesso!
            </span>
          )}
        </div>

        {/* Dados do Perfil */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Nome de exibição
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Cargo / Contexto
            </label>
            <input
              type="text"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Categoria de Perfil
            </label>
            <select
              value={profileType}
              onChange={(e) => setProfileType(e.target.value as ProfileCategory)}
              className="w-full px-3.5 py-2 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white"
            >
              <option value="professional">Profissional</option>
              <option value="student">Estudante</option>
              <option value="personal">Pessoal</option>
              <option value="corporate">Corporativo (B2B)</option>
            </select>
          </div>
        </div>

        {/* Capacidade, Reserva e Descanso */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-white/10">
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Disponibilidade diária (min)
            </label>
            <input
              type="number"
              min={0}
              max={720}
              step={15}
              value={dailyGrossMinutes}
              onChange={(e) =>
                setDailyGrossMinutes(parseInt(e.target.value, 10) || 0)
              }
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Reserva imprevistos (%)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step={5}
              value={bufferPercentage}
              onChange={(e) =>
                setBufferPercentage(parseInt(e.target.value, 10) || 20)
              }
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Início descanso
            </label>
            <input
              type="time"
              value={restStartHour}
              onChange={(e) => setRestStartHour(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Fim descanso
            </label>
            <input
              type="time"
              value={restEndHour}
              onChange={(e) => setRestEndHour(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Limite noturno
            </label>
            <input
              type="time"
              value={eveningCutoffHour}
              onChange={(e) => setEveningCutoffHour(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white"
            />
          </div>
        </div>

        {/* Limite WIP e Tempos do Modo Foco */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-white/10">
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Limite WIP Kanban
            </label>
            <input
              type="number"
              min={1}
              max={10}
              value={wipLimitDefault}
              onChange={(e) =>
                setWipLimitDefault(parseInt(e.target.value, 10) || 2)
              }
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Ciclo de Foco (min)
            </label>
            <input
              type="number"
              min={5}
              max={120}
              value={focusCycleMinutes}
              onChange={(e) =>
                setFocusCycleMinutes(parseInt(e.target.value, 10) || 25)
              }
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Pausa Curta (min)
            </label>
            <input
              type="number"
              min={1}
              max={30}
              value={shortBreakMinutes}
              onChange={(e) =>
                setShortBreakMinutes(parseInt(e.target.value, 10) || 5)
              }
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Pausa Longa (min)
            </label>
            <input
              type="number"
              min={5}
              max={60}
              value={longBreakMinutes}
              onChange={(e) =>
                setLongBreakMinutes(parseInt(e.target.value, 10) || 15)
              }
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A7B8B2] mb-1">
              Ciclos até Pausa Longa
            </label>
            <input
              type="number"
              min={2}
              max={10}
              value={cyclesBeforeLongBreak}
              onChange={(e) =>
                setCyclesBeforeLongBreak(parseInt(e.target.value, 10) || 4)
              }
              className="w-full px-3 py-2 rounded-xl bg-[#0F1112] border border-white/10 tabular-nums text-xs text-white tabular-nums"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#D2F0AC] hover:bg-[#c3e896] text-[#202B29] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Salvar configurações do perfil</span>
          </button>
        </div>
      </form>

      {/* 3. Portabilidade de Dados e Exclusão com Confirmação Dupla */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Exportação JSON e CSV */}
        <div className="bg-[#16191B] border border-white/10 rounded-2xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="text-xs tabular-nums text-[#D2F0AC]">
              PORTABILIDADE E SOBERANIA DOS SEUS DADOS
            </div>
            <h2 className="font-display text-lg font-bold text-white mt-0.5">
              Exportar Dados Pessoais (JSON e CSV)
            </h2>
            <p className="text-xs text-[#94A39E] mt-1 leading-relaxed">
              Faça o download imediato de todos os registros do ambiente atual. O arquivo JSON inclui o backup completo do repositório (perfil, tarefas, dependências, sessões de foco e revisões), enquanto o CSV exporta a planilha de demandas pronta para Excel ou Google Sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleExportJSON}
              className="px-4 py-2.5 rounded-xl bg-[#164E48] hover:bg-[#1e665e] text-white border border-[#398B80]/50 text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <FileJson className="w-4 h-4 text-[#D2F0AC]" />
              <span>Exportar Backup Completo (.JSON)</span>
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="px-4 py-2.5 rounded-xl bg-[#1C2023] hover:bg-[#262B2F] text-white border border-white/10 text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#D2F0AC]" />
              <span>Exportar Planilha de Demandas (.CSV)</span>
            </button>
          </div>
        </div>

        {/* Exclusão de Todos os Registros Locais (Confirmação Dupla/Explícita) */}
        <div className="bg-[#16191B] border border-red-500/30 rounded-2xl p-6 flex flex-col justify-between space-y-4">
          <div>
            <div className="text-xs tabular-nums text-red-400">
              ZONA DE EXCLUSÃO DE DADOS LOCAIS
            </div>
            <h2 className="font-display text-lg font-bold text-white mt-0.5">
              Excluir Todos os Registros Locais
            </h2>
            <p className="text-xs text-[#94A39E] mt-1 leading-relaxed">
              Remove permanentemente os dados armazenados no <code className="tabular-nums">localStorage</code> deste navegador e redefine a aplicação para um Ambiente Pessoal Vazio limpo.
            </p>
          </div>

          {deletedSuccessToast && (
            <div className="p-3 rounded-xl bg-[#164E48] text-xs tabular-nums text-[#D2F0AC]">
              Todos os registros locais foram excluídos e o Ambiente Pessoal Vazio foi reiniciado.
            </div>
          )}

          {!deleteStep1Triggered ? (
            <div>
              <button
                type="button"
                onClick={() => {
                  setDeleteStep1Triggered(true);
                  setDeleteStep2ConfirmedCheckbox(false);
                }}
                className="px-4 py-2.5 rounded-xl bg-red-950/50 hover:bg-red-900/60 border border-red-500/40 text-xs font-bold text-red-200 flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-red-400" />
                <span>Excluir todos os registros locais...</span>
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-red-950/30 border border-red-500/50 space-y-3">
              <div className="text-xs font-bold text-red-300">
                ETAPA 2 DE 2 — CONFIRMAÇÃO DUPLA EXPLÍCITA OBRIGATÓRIA
              </div>
              <label className="flex items-start gap-2.5 text-xs text-red-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteStep2ConfirmedCheckbox}
                  onChange={(e) =>
                    setDeleteStep2ConfirmedCheckbox(e.target.checked)
                  }
                  className="mt-0.5 accent-red-500 cursor-pointer"
                />
                <span>
                  Confirmo que desejo apagar permanentemente todos os dados locais armazenados no navegador.
                </span>
              </label>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={!deleteStep2ConfirmedCheckbox}
                  onClick={handleConfirmDoubleDeletion}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-35 text-xs font-bold text-white cursor-pointer"
                >
                  Confirmar exclusão definitiva
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteStep1Triggered(false);
                    setDeleteStep2ConfirmedCheckbox(false);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#262B2F] text-xs text-[#D1DDD8] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. Aviso Transparente de Arquitetura Local, Privacidade, Segurança e LGPD */}
      <section className="bg-[#16191B] border border-white/10 rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-xs tabular-nums text-[#D2F0AC]">
          <ShieldCheck className="w-4 h-4 text-[#D2F0AC]" />
          <span>
            DECLARAÇÃO DE TRANSPARÊNCIA TÉCNICA, SEGURANÇA E PRIVACIDADE (LGPD)
          </span>
        </div>

        <div className="text-xs text-[#D1DDD8] space-y-2 leading-relaxed">
          <p>
            <strong>1. Natureza do Protótipo e Armazenamento Local:</strong> Esta versão do <strong>Pacewise</strong> opera como um MVP funcional com persistência local no navegador (<code className="tabular-nums text-[#D2F0AC]">localStorage</code>) estruturada através de uma camada de repositório modular preparada para futura migração em nuvem.
          </p>
          <p>
            <strong>2. Ausência de Dados Médicos e de Chaves Secretas no Frontend:</strong> A aplicação não coleta nem armazena diagnósticos médicos, psicológicos ou clínicos (o diagnóstico inicial e as recomendações do Método PACE têm caráter estritamente educacional e metodológico). Nenhuma chave secreta de API ou credencial privada de banco de dados está exposta no código cliente.
          </p>
          <p>
            <strong>3. Status de Conformidade LGPD e Requisitos para Uso Corporativo Real:</strong> A conformidade formal e jurídica desta aplicação com a Lei Geral de Proteção de Dados (LGPD — Lei nº 13.709/2018) <strong>ainda não está comprovada ou auditada para produção</strong>. Antes de qualquer implantação corporativa real com dados de colaboradores ou clientes, será obrigatório implementar:
          </p>
          <ul className="pl-4 space-y-1 text-[#A7B8B2]">
            <li>· Autenticação segura em servidor e gerenciamento de sessão criptografada;</li>
            <li>· Controle real de autorização baseada em papéis (RBAC) no backend;</li>
            <li>· Isolamento estrito multi-tenant entre organizações e workspaces;</li>
            <li>· Regras de segurança em banco de dados (como Firestore Security Rules / Row-Level Security) e termos formais de consentimento e retenção de dados.</li>
          </ul>
        </div>
      </section>
    </div>
  );
};
