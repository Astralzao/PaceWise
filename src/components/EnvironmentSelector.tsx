import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Compass,
  Lock,
  LogIn,
  Mail,
  Presentation,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  isFirebaseConfigured,
  registerWithEmailPassword,
  signInWithEmailPassword,
  signInWithGooglePopup,
} from '../lib/firebase';
import { EnvironmentMode } from '../types';

export type DemoProfileSelection = 'b2c' | 'b2b_collaborator' | 'b2b_manager' | 'personal';

interface EnvironmentSelectorProps {
  currentMode: EnvironmentMode;
  onSelectEnvironment: (
    mode: EnvironmentMode,
    launchOnboarding: boolean,
    demoPerspective?: 'collaborator' | 'manager'
  ) => void;
  onResetEnvironment: (mode: EnvironmentMode) => void;
  onAuthenticatedSuccess?: () => void;
}

function formatFirebaseAuthError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'E-mail ou senha incorretos. Verifique suas credenciais e tente novamente.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'Este e-mail já está cadastrado. Mude para a aba "Entrar" para acessar sua conta.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (raw.includes('auth/invalid-email')) {
    return 'Informe um endereço de e-mail válido.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'O provedor de E-mail/Senha ainda não foi ativado no Firebase Console (Authentication > Sign-in method). Use o login com Google ou o Modo Apresentação.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'A janela de autenticação com Google foi fechada antes da conclusão.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    return 'Este domínio ainda não está autorizado no Firebase Authentication. Utilize o Modo Apresentação ou adicione o domínio no console do Firebase.';
  }
  return raw || 'Não foi possível autenticar no momento. Você pode acessar o Modo Apresentação.';
}

export const EnvironmentSelector: React.FC<EnvironmentSelectorProps> = ({
  onSelectEnvironment,
  onResetEnvironment,
  onAuthenticatedSuccess,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (!isFirebaseConfigured) {
      setAuthError(
        'As variáveis VITE_FIREBASE_* não estão configuradas neste ambiente. Utilize o Modo Apresentação ao lado.'
      );
      return;
    }

    if (!email.trim() || !password) {
      setAuthError('Preencha seu e-mail e sua senha.');
      return;
    }

    if (authTab === 'register' && password.length < 6) {
      setAuthError('A senha deve ter no mínimo 6 caracteres.');
      return;
    }

    setAuthLoading(true);
    try {
      if (authTab === 'login') {
        await signInWithEmailPassword(email, password);
      } else {
        await registerWithEmailPassword(
          name.trim() || email.split('@')[0] || 'Usuário Pacewise',
          email,
          password
        );
      }
      onAuthenticatedSuccess?.();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setAuthError('');
    if (!isFirebaseConfigured) {
      setAuthError(
        'As variáveis VITE_FIREBASE_* não estão configuradas neste ambiente. Utilize o Modo Apresentação ao lado.'
      );
      return;
    }

    setAuthLoading(true);
    try {
      await signInWithGooglePopup();
      onAuthenticatedSuccess?.();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F1112] text-[#ECEFED] flex flex-col justify-between px-4 py-8 md:px-10 lg:px-16">
      {/* Top Bar minimalista */}
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-8 pb-6 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#164E48] border border-[#398B80]/40 flex items-center justify-center text-[#D2F0AC] font-display font-bold text-base">
            P
          </div>
          <span className="font-display font-bold text-lg tracking-tight text-white">
            Pacewise
          </span>
        </div>
        <div className="hidden sm:flex items-center gap-4 text-xs text-[#94A39E]">
          <span>Método PACE</span>
          <span aria-hidden="true">·</span>
          <span>Priorização Determinística GUT</span>
          <span aria-hidden="true">·</span>
          <span>Capacidade Realista</span>
        </div>
      </header>

      {/* Conteúdo Central: Duas Entradas (Conta Real vs. Modo Apresentação) */}
      <main className="max-w-6xl w-full mx-auto my-auto py-10">
        <div className="max-w-2xl mb-8">
          <p className="text-xs font-medium text-[#D2F0AC] mb-2">
            Planejamento e execução sustentável
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight mb-3">
            Produtividade no seu ritmo.
          </h1>
          <p className="text-sm sm:text-base text-[#A7B8B2] leading-relaxed">
            Organize demandas por prioridade GUT, distribua sua semana dentro da
            capacidade líquida real e proteja seu foco — sem métricas de vigilância.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* ENTRADA 1: ENTRAR NA MINHA CONTA (FIREBASE AUTH + FIRESTORE) */}
          <section className="lg:col-span-6 rounded-2xl p-6 sm:p-7 bg-[#16191B] border border-white/10 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#164E48] border border-[#398B80]/40 flex items-center justify-center text-[#D2F0AC]">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Entrar na minha conta
                    </h2>
                    <p className="text-xs text-[#94A39E]">
                      Sincronização em nuvem com papel fixo e isolamento por usuário
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-[#1C2023] border border-white/10 text-[11px] font-medium text-[#D2F0AC]">
                  Produção
                </span>
              </div>

              {/* Abas Entrar / Criar conta */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0F1112] border border-white/10 mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setAuthError('');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                    authTab === 'login'
                      ? 'bg-[#1C2023] text-white'
                      : 'text-[#94A39E] hover:text-white'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5 text-[#398B80]" />
                  <span>Entrar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setAuthError('');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                    authTab === 'register'
                      ? 'bg-[#1C2023] text-white'
                      : 'text-[#94A39E] hover:text-white'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#398B80]" />
                  <span>Criar conta</span>
                </button>
              </div>

              {!isFirebaseConfigured && (
                <div className="mb-4 p-3.5 rounded-xl bg-[#1C2023] border border-white/10 text-xs text-[#D1DDD8] space-y-2">
                  <div className="font-semibold text-[#D2F0AC]">
                    Ambiente sem credenciais Firebase configuradas
                  </div>
                  <p className="text-[#94A39E] leading-relaxed">
                    Configure as variáveis <span>VITE_FIREBASE_*</span> no ambiente
                    para autenticar em nuvem, ou utilize o{' '}
                    <strong className="text-white">Modo Apresentação (Demo)</strong>{' '}
                    ao lado para explorar todos os fluxos localmente.
                  </p>
                </div>
              )}

              {authError && (
                <div className="mb-4 p-3 rounded-xl bg-red-950/40 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-200">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </div>
              )}

              <form onSubmit={handleEmailAuth} className="space-y-3.5">
                {authTab === 'register' && (
                  <div>
                    <label className="block text-xs text-[#A7B8B2] mb-1">
                      Nome completo
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex.: Mariana Costa"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white placeholder:text-[#7C8C87] focus:border-[#398B80] focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-[#A7B8B2] mb-1">
                    E-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@empresa.com.br"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white placeholder:text-[#7C8C87] focus:border-[#398B80] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#A7B8B2] mb-1">
                    Senha
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo de 6 caracteres"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0F1112] border border-white/10 text-xs text-white placeholder:text-[#7C8C87] focus:border-[#398B80] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#164E48] hover:bg-[#1e665e] disabled:opacity-50 border border-[#398B80]/50 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-[#D2F0AC]" />
                  <span>
                    {authLoading
                      ? 'Autenticando...'
                      : authTab === 'login'
                        ? 'Entrar com E-mail e Senha'
                        : 'Criar minha conta (Perfil B2C padrão)'}
                  </span>
                </button>
              </form>

              <div className="relative my-4 flex items-center justify-center">
                <div className="border-t border-white/10 w-full" />
                <span className="bg-[#16191B] px-3 text-[11px] text-[#7C8C87] shrink-0">
                  ou continue com
                </span>
                <div className="border-t border-white/10 w-full" />
              </div>

              <button
                type="button"
                disabled={authLoading}
                onClick={handleGoogleAuth}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1C2023] hover:bg-[#262B2F] disabled:opacity-50 border border-white/10 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#D2F0AC"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 15.25 5 12c0-3.25 3.36-7.27 7.19-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>Entrar com Google</span>
              </button>
            </div>

            <div className="mt-6 pt-4 border-t border-white/10 text-[11px] text-[#94A39E] leading-relaxed">
              Contas novas iniciam com perfil pessoal fixo (<strong>b2c</strong>) e
              podem ser vinculadas a uma organização via código de convite em
              Configurações. Para usuários autenticados, a troca manual de visão
              fica bloqueada.
            </div>
          </section>

          {/* ENTRADA 2: MODO APRESENTAÇÃO (DEMO — LOCALSTORAGE COM SELETOR LIVRE) */}
          <section className="lg:col-span-6 rounded-2xl p-6 sm:p-7 bg-[#16191B] border border-white/10 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#1C2023] border border-white/10 flex items-center justify-center text-[#D2F0AC]">
                    <Presentation className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-white">
                      Modo Apresentação (Demo)
                    </h2>
                    <p className="text-xs text-[#94A39E]">
                      Ambiente demonstrativo em localStorage com alternância livre de visão
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-[#1C2023] border border-white/10 text-[11px] font-medium text-[#94A39E]">
                  Dados Simulados
                </span>
              </div>

              <p className="text-xs text-[#A7B8B2] leading-relaxed mb-5">
                Ideal para demonstrações comerciais, testes de produto e avaliação da
                metodologia PACE sem necessidade de login. No Modo Apresentação, você
                pode alternar livremente no topo da tela entre{' '}
                <strong className="text-white">B2C</strong>,{' '}
                <strong className="text-white">Colaborador B2B</strong> e{' '}
                <strong className="text-white">Gestor B2B</strong>.
              </p>

              <div className="space-y-3">
                {/* Opção 1: Demo Individual B2C */}
                <div className="p-4 rounded-xl bg-[#1C2023] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-[#398B80]" />
                      <span className="text-xs font-bold text-white">
                        Visão Individual (B2C)
                      </span>
                    </div>
                    <p className="text-[11px] text-[#94A39E]">
                      Rotina de Lucas Andrade com 9 demandas avaliadas na Matriz GUT,
                      prazos e metas.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onResetEnvironment('demo_b2c')}
                      title="Restaurar dados originais da Demo B2C"
                      className="p-2 rounded-lg bg-[#16191B] hover:bg-white/5 text-[#94A39E] hover:text-white border border-white/10 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectEnvironment('demo_b2c', false)}
                      className="px-3.5 py-2 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span>Abrir B2C</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Opção 2: Demo Colaborador B2B */}
                <div className="p-4 rounded-xl bg-[#1C2023] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#398B80]" />
                      <span className="text-xs font-bold text-white">
                        Visão Colaborador B2B
                      </span>
                    </div>
                    <p className="text-[11px] text-[#94A39E]">
                      Rotina corporativa com demandas privadas vs. compartilhadas e
                      opt-in de capacidade agregada.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectEnvironment('demo_b2b', false, 'collaborator')
                      }
                      className="px-3.5 py-2 rounded-lg bg-[#16191B] hover:bg-white/10 border border-white/10 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span>Abrir Colaborador</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Opção 3: Demo Gestor B2B */}
                <div className="p-4 rounded-xl bg-[#1C2023] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[#D2F0AC]" />
                      <span className="text-xs font-bold text-white">
                        Visão Gestor B2B (Vértice Consultoria)
                      </span>
                    </div>
                    <p className="text-[11px] text-[#94A39E]">
                      Painel coletivo com trava de privacidade (mín. 5 participantes),
                      saúde do fluxo e tutoria coletiva.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onResetEnvironment('demo_b2b')}
                      title="Restaurar dados originais da Demo B2B"
                      className="p-2 rounded-lg bg-[#16191B] hover:bg-white/5 text-[#94A39E] hover:text-white border border-white/10 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectEnvironment('demo_b2b', false, 'manager')
                      }
                      className="px-3.5 py-2 rounded-lg bg-[#164E48] hover:bg-[#1e665e] border border-[#398B80]/50 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span>Abrir Gestor B2B</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Opção 4: Ambiente Local Zerado (Sem login) */}
                <div className="p-3.5 rounded-xl bg-[#0F1112] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-[#94A39E]">
                    <Compass className="w-4 h-4 text-[#398B80] shrink-0" />
                    <span>
                      Testar jornada de primeiro uso do zero em <strong>localStorage</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onResetEnvironment('personal')}
                      title="Zerar ambiente local"
                      className="px-2.5 py-1.5 rounded-lg bg-[#1C2023] text-[#94A39E] hover:text-red-300 text-[11px] border border-white/10 transition-colors cursor-pointer"
                    >
                      Zerar
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectEnvironment('personal', true)}
                      className="px-3 py-1.5 rounded-lg bg-[#1C2023] hover:bg-white/10 text-[#D2F0AC] text-xs font-medium border border-white/10 transition-colors cursor-pointer"
                    >
                      Iniciar do zero
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] text-[#94A39E]">
              <span>
                Aviso exibido no topo durante a demonstração:{' '}
                <strong className="text-[#D1DDD8]">
                  "Modo Apresentação — Dados Simulados"
                </strong>
              </span>
            </div>
          </section>
        </div>
      </main>

      {/* Rodapé com compromisso ético PACE */}
      <footer className="max-w-6xl w-full mx-auto pt-6 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#94A39E]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#398B80] shrink-0" />
          <span>
            Compromisso Ético Pacewise: sem rankings competitivos por horas, sem
            monitoramento invasivo.
          </span>
        </div>
        <div className="text-[#7C8C87]">
          Método PACE · Produção & Modo Apresentação
        </div>
      </footer>
    </div>
  );
};
