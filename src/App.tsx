import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, 
  Package, 
  ShoppingCart, 
  Users, 
  ClipboardList, 
  Settings, 
  Factory, 
  History,
  Menu,
  X,
  Plus,
  Trash2,
  Settings2,
  Play,
  CheckCircle2,
  ChevronRight,
  AlertTriangle,
  Calendar,
  LogOut,
  Mail,
  Lock,
  Download,
  Crown,
  MapPin,
  GripVertical,
  User as UserIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { supabase } from './supabase';
import { 
  DashboardData, 
  CompanyInfo, 
  UserProfile, 
  Supply, 
  Product, 
  Operation, 
  TeamMember,
  Branch,
  ProductionOrder,
  OrderDetails,
  OrderGradeRow,
  ProductionLog
} from './types';

// --- Status/prioridade da OP (cadastro ampliado + legados) ---
// Status novos convivem com os antigos ('Planejado', 'Em Produção',
// 'Finalizado') para não quebrar OPs já cadastradas, dashboard e relatórios.
// A confecção não tem etapa de corte: 'Em Corte' saiu das opções novas e
// do fluxo, mas continua reconhecido abaixo (produção/progresso/coluna/
// avanço) para OPs antigas que já estejam nesse status.
const ORDER_STATUS_OPTIONS = ['Rascunho', 'Aberta', 'Em Costura', 'Acabamento', 'Finalizada', 'Cancelada'];
const ORDER_PRIORITY_OPTIONS = ['Normal', 'Urgente', 'Reposição'];
const PRODUCTION_TYPE_OPTIONS = ['Coleção nova', 'Reposição de estoque', 'Encomenda/sob medida', 'Piloto'];
const SUPPLIES_STATUS_OPTIONS = ['Disponível', 'Pendente de compra', 'Em separação'];
const ORDER_STEP_OPTIONS = ['Enfesto', 'Separação', 'Costura', 'Revisão', 'Passadoria', 'Embalagem'];
const SIZE_SUGGESTIONS = ['PP', 'P', 'M', 'G', 'GG'];

const isFinishedStatus = (status: string) => status === 'Finalizado' || status === 'Finalizada';
const isInProductionStatus = (status: string) =>
  ['Em Produção', 'Em Corte', 'Em Costura', 'Acabamento'].includes(status);
const orderStatusProgress = (status: string) => {
  switch (status) {
    case 'Finalizado':
    case 'Finalizada': return '100%';
    case 'Acabamento': return '85%';
    case 'Em Costura': return '65%';
    case 'Em Produção': return '65%';
    case 'Em Corte': return '40%';
    case 'Aberta': return '15%';
    default: return '5%';
  }
};
// Próximo status ao avançar pelo botão do card (fluxo novo e legado).
const NEXT_ORDER_STATUS: Record<string, string> = {
  'Rascunho': 'Aberta',
  'Aberta': 'Em Costura',
  // Legado: OP antiga em 'Em Corte' avança direto para 'Em Costura'.
  'Em Corte': 'Em Costura',
  'Em Costura': 'Acabamento',
  'Acabamento': 'Finalizada',
  'Planejado': 'Em Produção',
  'Em Produção': 'Finalizado',
};

// --- Components ---

const SidebarItem = ({ icon: Icon, label, active, collapsed, onClick }: { icon: any, label: string, active: boolean, collapsed: boolean, onClick: () => void }) => (
  <motion.button
    onClick={onClick}
    whileHover={{ scale: 1.01 }}
    whileTap={{ scale: 0.97 }}
    transition={{ type: 'spring', stiffness: 320, damping: 30 }}
    aria-current={active ? 'page' : undefined}
    className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl transition-colors duration-200 group relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 ${
      active
        ? 'text-indigo-600 font-semibold'
        : 'text-slate-600 hover:bg-black/[0.04] hover:text-slate-800'
    }`}
  >
    {active && (
      <motion.span
        layoutId="sidebar-active-pill"
        transition={{ type: 'spring', stiffness: 340, damping: 34 }}
        className="absolute inset-0 bg-indigo-500/[0.12] rounded-xl"
      />
    )}
    <Icon size={20} className="shrink-0 relative z-10" />
    <span className={`relative z-10 font-medium whitespace-nowrap transition-all duration-300 overflow-hidden ${collapsed ? 'w-0 opacity-0' : 'w-full opacity-100'}`}>
      {label}
    </span>
    {collapsed && (
      <div className="absolute left-full ml-4 px-3 py-2 bg-slate-900/85 backdrop-blur-md text-white text-xs rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 whitespace-nowrap z-50 translate-x-[-10px] group-hover:translate-x-0 shadow-xl">
        {label}
        <div className="absolute top-1/2 -left-1 -translate-y-1/2 w-2 h-2 bg-slate-900/85 rotate-45" />
      </div>
    )}
  </motion.button>
);

const Card = ({ children, title, action }: { children: React.ReactNode, title?: string, action?: React.ReactNode }) => (
  <div className="bg-white rounded-3xl p-6 shadow-sm border border-black/[0.04] transition-shadow duration-300 hover:shadow-md">
    {(title || action) && (
      <div className="flex justify-between items-center mb-6">
        {title && <h3 className="text-lg font-semibold text-slate-800">{title}</h3>}
        {action}
      </div>
    )}
    {children}
  </div>
);

const Badge = ({ children, variant = 'default' }: { children: React.ReactNode, variant?: 'default' | 'success' | 'warning' | 'danger' | 'info' }) => {
  const variants = {
    default: 'bg-slate-100 text-slate-600',
    success: 'bg-emerald-100 text-emerald-600',
    warning: 'bg-amber-100 text-amber-600',
    danger: 'bg-rose-100 text-rose-600',
    info: 'bg-indigo-100 text-indigo-600'
  };
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${variants[variant]}`}>
      {children}
    </span>
  );
};

// --- PWA: botão "Instalar app" ---

// Evento do Chrome/Android que permite disparar o prompt de instalação.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true
  );
}

function isIOS(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

// Some quando o app já está instalado (standalone). No Android/Chrome usa
// o beforeinstallprompt; no iOS (sem esse evento) mostra a instrução
// manual de adicionar à tela de início.
function InstallAppButton({ collapsed }: { collapsed: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => (window as any).__fbraltexInstallPrompt ?? null,
  );
  const [installed, setInstalled] = useState(() => isStandalone());
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      (window as any).__fbraltexInstallPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstallAvailable = () => {
      const prompt = (window as any).__fbraltexInstallPrompt;
      if (prompt) setDeferredPrompt(prompt);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('fbraltex-install-available', onInstallAvailable);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('fbraltex-install-available', onInstallAvailable);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (installed) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') setInstalled(true);
      setDeferredPrompt(null);
      (window as any).__fbraltexInstallPrompt = null;
    } else {
      setShowHint((v) => !v);
    }
  };

  return (
    <div>
      <button
        onClick={handleClick}
        className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-indigo-600 hover:bg-indigo-50 transition-all"
      >
        <Download size={20} className="shrink-0" />
        <span className={`font-medium whitespace-nowrap transition-all duration-300 overflow-hidden ${collapsed ? 'w-0 opacity-0' : 'w-full opacity-100'}`}>
          Instalar app
        </span>
      </button>
      {showHint && !collapsed && (
        <p className="px-3 pb-2 text-xs text-slate-500 leading-relaxed">
          {isIOS() ? (
            <>
              No Safari, toque em <strong>Compartilhar</strong> e depois em{' '}
              <strong>Adicionar à Tela de Início</strong>.
            </>
          ) : (
            <>
              Abra este site no <strong>Chrome</strong>, toque nos{' '}
              <strong>três pontinhos ⋮</strong> e em{' '}
              <strong>Instalar aplicativo</strong> (ou Adicionar à tela
              inicial). Dentro de outros apps o navegador não instala.
            </>
          )}
        </p>
      )}
    </div>
  );
}

// --- Auth Components ---

// Traduz os erros mais comuns do Supabase Auth para PT amigável.
function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (m.includes('email rate limit') || m.includes('over_email_send_rate_limit') || m.includes('rate limit'))
    return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
  if (m.includes('already registered') || m.includes('already exists'))
    return 'Este e-mail já tem conta. Faça login ou recupere a senha.';
  if (m.includes('password') && (m.includes('short') || m.includes('least') || m.includes('characters')))
    return 'A senha precisa ter pelo menos 6 caracteres.';
  if (m.includes('email not confirmed'))
    return 'E-mail ainda não confirmado. Verifique sua caixa de entrada.';
  if (m.includes('invalid email') || m.includes('unable to validate email'))
    return 'E-mail inválido. Confira e tente de novo.';
  if (m.includes('same password') || m.includes('different from the old'))
    return 'A nova senha precisa ser diferente da atual.';
  if (m.includes('expired') || m.includes('invalid token') || m.includes('otp'))
    return 'O link expirou ou já foi usado. Peça um novo link de recuperação.';
  return message;
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const isSignUp = mode === 'signup';

  const switchMode = (next: 'login' | 'signup' | 'forgot') => {
    setMode(next);
    setError(null);
    setInfo(null);
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        });
        if (error) throw error;
        setInfo('Se este e-mail tiver conta, você receberá um link para criar uma nova senha. Verifique também a caixa de spam.');
      } else if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        // Sem confirmação por e-mail, a sessão já vem e o app entra direto
        // (onAuthStateChange). Se não vier sessão, pede para entrar.
        if (!data.session) {
          switchMode('login');
          setInfo('Conta criada! Entre com seu e-mail e senha.');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err: any) {
      setError(translateAuthError(err.message ?? 'Algo deu errado. Tente de novo.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-white via-slate-50 to-indigo-50 p-4">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-white/80 backdrop-blur-xl backdrop-saturate-150 rounded-[2rem] p-10 shadow-xl border border-white/60"
      >
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 bg-gradient-to-br from-indigo-500 to-violet-600 rounded-[1.25rem] flex items-center justify-center text-white mb-5 shadow-lg shadow-indigo-500/25">
            <Factory size={32} />
          </div>
          <h1 className="text-3xl font-bold text-slate-800">FIBRALTEX 4.1</h1>
          <p className="text-slate-500 text-sm">Gerenciamento de Confecção Inteligente</p>
        </div>

        <form onSubmit={handleAuth} className="space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 text-rose-600 text-xs rounded-xl border border-rose-100">
              {error}
            </div>
          )}
          {info && (
            <div className="p-3 bg-emerald-50 text-emerald-700 text-xs rounded-xl border border-emerald-100">
              {info}
            </div>
          )}
          {mode === 'forgot' && (
            <p className="text-sm text-slate-500 text-center">
              Informe seu e-mail e enviaremos um link para você criar uma nova senha.
            </p>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1 ml-1">E-mail</label>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input 
                type="email" 
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="seu@email.com"
                className="w-full pl-12 pr-4 py-3 rounded-xl border outline-none transition-all"
              />
            </div>
          </div>
          {mode !== 'forgot' && (
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1 ml-1">Senha</label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input 
                type="password" 
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-12 pr-4 py-3 rounded-xl border outline-none transition-all"
              />
            </div>
          </div>
          )}
          <button 
            disabled={loading}
            type="submit" 
            className="btn-primary w-full py-3"
          >
            {loading ? 'Processando...' : (mode === 'forgot' ? 'Enviar link de recuperação' : isSignUp ? 'Criar Conta' : 'Entrar')}
          </button>
          {mode === 'login' && (
            <div className="text-right">
              <button
                type="button"
                onClick={() => switchMode('forgot')}
                className="text-sm text-slate-500 hover:text-indigo-600 transition-colors"
              >
                Esqueci minha senha
              </button>
            </div>
          )}
        </form>

        <div className="mt-6 text-center">
          {mode === 'forgot' ? (
            <button 
              onClick={() => switchMode('login')}
              className="text-sm text-slate-500 hover:text-indigo-600 transition-colors"
            >
              Voltar para o login
            </button>
          ) : (
            <button 
              onClick={() => switchMode(isSignUp ? 'login' : 'signup')}
              className="text-sm text-slate-500 hover:text-indigo-600 transition-colors"
            >
              {isSignUp ? 'Já tem uma conta? Entre aqui' : 'Não tem uma conta? Cadastre-se'}
            </button>
          )}
        </div>
        <div className="mt-4 border-t border-slate-100 pt-3">
          <InstallAppButton collapsed={false} />
        </div>
      </motion.div>
    </div>
  );
}

// Tela exibida quando o usuário chega pelo link de recuperação de senha
// (evento PASSWORD_RECOVERY / hash type=recovery). A sessão de recovery já
// está ativa; basta definir a nova senha com updateUser.
function ResetPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('As senhas não conferem. Digite a mesma senha nos dois campos.');
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setSuccess(true);
      // Limpa o hash de recovery da URL e segue para o app (sessão ativa).
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setTimeout(onDone, 1200);
    } catch (err: any) {
      setError(translateAuthError(err.message ?? 'Algo deu errado. Tente de novo.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-white via-slate-50 to-indigo-50 p-4">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-white/80 backdrop-blur-xl backdrop-saturate-150 rounded-[2rem] p-10 shadow-xl border border-white/60"
      >
        <div className="flex flex-col items-center mb-8">
          <div className="w-16 h-16 bg-gradient-to-br from-indigo-500 to-violet-600 rounded-[1.25rem] flex items-center justify-center text-white mb-5 shadow-lg shadow-indigo-500/25">
            <Lock size={32} />
          </div>
          <h1 className="text-3xl font-bold text-slate-800">Nova senha</h1>
          <p className="text-slate-500 text-sm">Crie uma nova senha para sua conta</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 text-rose-600 text-xs rounded-xl border border-rose-100">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 bg-emerald-50 text-emerald-700 text-xs rounded-xl border border-emerald-100">
              Senha alterada com sucesso!
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1 ml-1">Nova senha</label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input 
                type="password" 
                required
                minLength={6}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-12 pr-4 py-3 rounded-xl border outline-none transition-all"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1 ml-1">Confirmar nova senha</label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input 
                type="password" 
                required
                minLength={6}
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-12 pr-4 py-3 rounded-xl border outline-none transition-all"
              />
            </div>
          </div>
          <button 
            disabled={loading || success}
            type="submit" 
            className="btn-primary w-full py-3"
          >
            {loading ? 'Salvando...' : 'Salvar nova senha'}
          </button>
        </form>
      </motion.div>
    </div>
  );
}

// --- Main App ---

// Access token da sessão Supabase. A API valida o JWT no servidor e
// deriva o usuário dele — nenhum id é enviado pelo cliente.
let currentAccessToken: string | null = null;

const apiFetch = (url: string, options: any = {}) => {
  return fetch(url, {
    cache: 'no-store',
    ...options,
    headers: {
      ...options.headers,
      'Content-Type': 'application/json',
      ...(currentAccessToken
        ? { Authorization: `Bearer ${currentAccessToken}` }
        : {}),
    },
  });
};

// --- Assinatura (paywall) ---

interface SubscriptionInfo {
  access: boolean;
  days_left: number;
  subscription: {
    status: 'trial' | 'active' | 'past_due' | 'canceled' | 'expired';
    plan: string;
    trial_ends_at: string | null;
    current_period_end: string | null;
  };
}

// Checkout do provedor de pagamento (Hotmart, Stripe etc.) e rótulo do
// preço vêm de variáveis de ambiente — sem elas, a assinatura fica
// "em breve" e nada é cobrado.
const CHECKOUT_URL: string | undefined = import.meta.env.VITE_CHECKOUT_URL;
const PLAN_PRICE_LABEL: string =
  import.meta.env.VITE_PLAN_PRICE_LABEL || 'R$ 49,90/mês';

function SubscribeButton({ className = '' }: { className?: string }) {
  if (!CHECKOUT_URL) {
    return (
      <button disabled className={`btn-primary ${className}`}>
        Assinatura em breve
      </button>
    );
  }
  return (
    <a
      href={CHECKOUT_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={`btn-primary ${className}`}
    >
      <Crown size={18} />
      Assinar agora
    </a>
  );
}

// Tela exibida quando o teste terminou e não há assinatura ativa.
function Paywall({ onLogout }: { onLogout: () => void }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-white via-slate-50 to-indigo-50 p-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-white/80 backdrop-blur-xl backdrop-saturate-150 rounded-[2rem] p-10 shadow-xl border border-white/60"
      >
        <div className="flex flex-col items-center mb-8 text-center">
          <div className="w-16 h-16 bg-gradient-to-br from-indigo-500 to-violet-600 rounded-[1.25rem] flex items-center justify-center text-white mb-5 shadow-lg shadow-indigo-500/25">
            <Factory size={32} />
          </div>
          <h1 className="text-3xl font-bold text-slate-800">Seu período de teste terminou</h1>
          <p className="text-slate-500 text-sm mt-2">
            Assine o FIBRALTEX para continuar gerenciando sua confecção.
            Seus dados estão salvos e voltam assim que a assinatura estiver ativa.
          </p>
        </div>

        <div className="rounded-3xl bg-indigo-50/70 p-6 mb-6 text-center">
          <p className="text-xs font-bold text-indigo-500 uppercase tracking-wider">Plano mensal</p>
          <p className="text-4xl font-bold text-slate-800 mt-1">{PLAN_PRICE_LABEL}</p>
          <p className="text-xs text-slate-500 mt-2">
            Estoque, ordens de produção, equipe e chão de fábrica sem limites.
          </p>
        </div>

        <SubscribeButton className="w-full py-3" />

        <div className="mt-6 text-center">
          <button
            onClick={onLogout}
            className="text-sm text-slate-500 hover:text-rose-600 transition-colors inline-flex items-center gap-2"
          >
            <LogOut size={16} />
            Sair
          </button>
        </div>
      </motion.div>
    </div>
  );
}

// Banner discreto durante o período de teste.
function TrialBanner({ daysLeft }: { daysLeft: number }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 px-4 py-3">
      <p className="text-sm text-indigo-900">
        <strong>Teste grátis:</strong> {daysLeft} dia{daysLeft === 1 ? '' : 's'} restante{daysLeft === 1 ? '' : 's'}.
      </p>
      {CHECKOUT_URL && (
        <a
          href={CHECKOUT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary py-2 px-4 text-sm"
        >
          <Crown size={16} />
          Assinar
        </a>
      )}
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<any>(null);
  // true quando o usuário chegou pelo link de recuperação de senha
  const [passwordRecovery, setPasswordRecovery] = useState(
    () => window.location.hash.includes('type=recovery'),
  );
  const [activeTab, setActiveTab] = useState('dashboard');
  // OP a abrir (modal de edição) ao chegar na tela de Produção vindo de
  // outra tela, ex.: clicar numa OP vinculada no card do produto.
  const [focusOrderId, setFocusOrderId] = useState<number | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [company, setCompany] = useState<CompanyInfo | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  // null = ainda não carregou (ou falhou): não bloqueia o app.
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      currentAccessToken = session?.access_token ?? null;
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      }
      setSession(session);
      currentAccessToken = session?.access_token ?? null;
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) {
      fetchData();
      fetchSubscription();
    } else {
      setSubscription(null);
    }
    // Close sidebar on mobile by default
    if (window.innerWidth < 1024) {
      setIsSidebarOpen(false);
    }
  }, [activeTab, session]);

  const fetchSubscription = async () => {
    try {
      const res = await apiFetch('/api/subscription');
      if (!res.ok) return; // erro (ex.: migration pendente) não bloqueia
      const data = await res.json();
      if (typeof data?.access === 'boolean') {
        setSubscription(data as SubscriptionInfo);
      }
    } catch (error) {
      console.error('Error fetching subscription:', error);
    }
  };

  const fetchData = async () => {
    try {
      const [settingsRes, dashboardRes] = await Promise.all([
        apiFetch('/api/settings'),
        apiFetch('/api/dashboard')
      ]);
      const settings = await settingsRes.json();
      const dashboardData = await dashboardRes.json();
      setCompany(settings.company);
      setUser(settings.user);
      setDashboard(dashboardData);
    } catch (error) {
      console.error('Error fetching data:', error);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  if (passwordRecovery) {
    return <ResetPassword onDone={() => setPasswordRecovery(false)} />;
  }

  if (!session) {
    return <Login />;
  }

  // Paywall: teste encerrado e sem assinatura ativa.
  if (subscription && !subscription.access) {
    return <Paywall onLogout={handleLogout} />;
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard': return <DashboardView dashboard={dashboard} user={user} onUpdate={fetchData} />;
      case 'estoque': return <InventoryView onUpdate={fetchData} />;
      case 'produtos': return <ProductsView onUpdate={fetchData} onOpenOrder={(orderId) => { setFocusOrderId(orderId); setActiveTab('producao'); }} />;
      case 'operacoes': return <OperationsView onUpdate={fetchData} />;
      case 'equipe': return <TeamView onUpdate={fetchData} />;
      case 'filiais': return <BranchesView onUpdate={fetchData} />;
      // Tela única: ordens de produção + chão de fábrica (apontamentos).
      // 'ordens'/'fabrica' são aliases antigos da mesma tela.
      case 'producao':
      case 'ordens':
      case 'fabrica':
        return <ProductionView onUpdate={fetchData} focusOrderId={focusOrderId} onFocusHandled={() => setFocusOrderId(null)} />;
      case 'relatorios': return <ReportsView />;
      case 'configuracoes': return <SettingsView company={company} user={user} onUpdate={fetchData} />;
      default: return <DashboardView dashboard={dashboard} user={user} onUpdate={fetchData} />;
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50">
      {/* Sidebar Overlay for Mobile */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-black/30 backdrop-blur-md z-30 lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside 
        className={`fixed inset-y-0 left-0 z-40 bg-white/75 backdrop-blur-xl backdrop-saturate-150 border-r border-black/[0.06] transition-all duration-300 flex flex-col h-full
          ${isSidebarOpen ? 'w-64 translate-x-0' : 'w-64 -translate-x-full lg:w-20 lg:translate-x-0'}
        `}
      >
        <div className="p-5 flex items-center gap-3 h-20 border-b border-slate-50">
          <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-violet-600 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm shadow-indigo-500/25">
            {company?.logo ? (
              <img src={company.logo} alt="Logo" className="w-full h-full object-cover rounded-xl" />
            ) : (
              <Factory size={22} />
            )}
          </div>
          <div className={`overflow-hidden whitespace-nowrap transition-all duration-300 ${!isSidebarOpen && 'lg:opacity-0 lg:w-0'}`}>
            <h1 className="font-bold text-slate-800 text-base leading-tight">{company?.name || 'Confecção Pro'}</h1>
            <p className="text-[10px] font-bold text-indigo-500 uppercase tracking-wider">Gestão Têxtil</p>
          </div>
        </div>

        <nav className="flex-1 px-3 space-y-1.5 mt-6 overflow-y-auto custom-scrollbar">
          <SidebarItem icon={LayoutDashboard} label="Dashboard" active={activeTab === 'dashboard'} collapsed={!isSidebarOpen} onClick={() => { setActiveTab('dashboard'); if(window.innerWidth < 1024) setIsSidebarOpen(false); }} />
          <SidebarItem icon={ShoppingCart} label="Estoque" active={activeTab === 'estoque'} collapsed={!isSidebarOpen} onClick={() => { setActiveTab('estoque'); if(window.innerWidth < 1024) setIsSidebarOpen(false); }} />
          <SidebarItem icon={Package} label="Produtos" active={activeTab === 'produtos'} collapsed={!isSidebarOpen} onClick={() => { setActiveTab('produtos'); if(window.innerWidth < 1024) setIsSidebarOpen(false); }} />
          <SidebarItem icon={Settings2} label="Cadastro de OPs" active={activeTab === 'operacoes'} collapsed={!isSidebarOpen} onClick={() => { setActiveTab('operacoes'); if(window.innerWidth < 1024) setIsSidebarOpen(false); }} />
          <SidebarItem icon={Users} label="Equipe" active={activeTab === 'equipe'} collapsed={!isSidebarOpen} onClick={() => { setActiveTab('equipe'); if(window.innerWidth < 1024) setIsSidebarOpen(false); }} />
          <SidebarItem icon={MapPin} label="Filiais" active={activeTab === 'filiais'} collapsed={!isSidebarOpen} onClick={() => { setActiveTab('filiais'); if(window.innerWidth < 1024) setIsSidebarOpen(false); }} />
          <SidebarItem icon={Factory} label="Produção" active={activeTab === 'producao'} collapsed={!isSidebarOpen} onClick={() => { setActiveTab('producao'); if(window.innerWidth < 1024) setIsSidebarOpen(false); }} />
          <SidebarItem icon={History} label="Relatórios" active={activeTab === 'relatorios'} collapsed={!isSidebarOpen} onClick={() => { setActiveTab('relatorios'); if(window.innerWidth < 1024) setIsSidebarOpen(false); }} />
        </nav>

        <div className="p-3 border-t border-slate-50 space-y-1.5">
          <SidebarItem icon={Settings} label="Configurações" active={activeTab === 'configuracoes'} collapsed={!isSidebarOpen} onClick={() => { setActiveTab('configuracoes'); if(window.innerWidth < 1024) setIsSidebarOpen(false); }} />
          
          <div className={`mt-4 p-3 bg-black/[0.04] rounded-2xl transition-all duration-300 flex items-center gap-3 ${!isSidebarOpen && 'lg:p-1 lg:bg-transparent'}`}>
            <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600 font-bold text-xs shrink-0 overflow-hidden border border-white">
              {user?.photo ? <img src={user.photo} alt="User" className="w-full h-full object-cover" /> : user?.name?.charAt(0) || 'U'}
            </div>
            <div className={`overflow-hidden transition-all duration-300 ${!isSidebarOpen && 'lg:w-0 lg:opacity-0'}`}>
              <p className="text-xs font-bold text-slate-800 truncate">{user?.name || 'Usuário'}</p>
              <p className="text-[10px] text-slate-400 truncate">{user?.role || 'Admin'}</p>
            </div>
          </div>
          <div className="p-4 border-t border-slate-100">
            <InstallAppButton collapsed={!isSidebarOpen} />
            <button 
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition-all group"
            >
              <LogOut size={20} className="shrink-0" />
              <span className={`font-medium whitespace-nowrap transition-all duration-300 overflow-hidden ${!isSidebarOpen ? 'w-0 opacity-0' : 'w-full opacity-100'}`}>
                Sair do Sistema
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className={`flex-1 transition-all duration-300 min-w-0 ${isSidebarOpen ? 'lg:ml-64' : 'lg:ml-20'}`}>
        <header className="h-16 bg-slate-50/70 backdrop-blur-xl backdrop-saturate-150 border-b border-black/[0.06] flex items-center justify-between px-4 lg:px-8 sticky top-0 z-20">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="btn-icon hover:bg-slate-100"
            >
              {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <h2 className="font-bold text-slate-800 lg:hidden truncate max-w-[150px]">
              {({ producao: 'Produção', operacoes: 'Cadastro de OPs', relatorios: 'Relatórios', configuracoes: 'Configurações' } as Record<string, string>)[activeTab]
                || activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-semibold text-slate-800">{user?.name || 'Usuário'}</p>
              <p className="text-xs text-slate-400">{user?.role || 'Cargo'}</p>
            </div>
            <div className="w-10 h-10 bg-slate-200 rounded-full flex items-center justify-center text-slate-500 font-bold overflow-hidden border border-slate-100">
              {user?.photo ? (
                <img src={user.photo} alt="Perfil" className="w-full h-full object-cover" />
              ) : (
                user?.name?.charAt(0) || 'U'
              )}
            </div>
          </div>
        </header>

        <div className="p-4 lg:p-8 max-w-7xl mx-auto">
          {subscription?.access && subscription.subscription.status === 'trial' && (
            <TrialBanner daysLeft={subscription.days_left} />
          )}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 16, scale: 0.995 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.995 }}
              transition={{ type: 'spring', stiffness: 240, damping: 30 }}
            >
              {renderContent()}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}

// --- Views ---

function DashboardView({ dashboard, user, onUpdate }: { dashboard: DashboardData | null, user: UserProfile | null, onUpdate: () => void }) {
  const [recentLogs, setRecentLogs] = useState<ProductionLog[]>([]);
  const [lowStockItems, setLowStockItems] = useState<Supply[]>([]);
  const [activeOrders, setActiveOrders] = useState<ProductionOrder[]>([]);
  const [allOrders, setAllOrders] = useState<ProductionOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  
  const [editingOrder, setEditingOrder] = useState<ProductionOrder | null>(null);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [editingSupply, setEditingSupply] = useState<Supply | null>(null);
  const [isSupplyModalOpen, setIsSupplyModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<ProductionLog | null>(null);
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);

  const refreshData = () => {
    apiFetch('/api/production-logs').then(res => res.json()).then(data => {
      setRecentLogs(data.slice(-5).reverse());
    });
    apiFetch('/api/supplies').then(res => res.json()).then(data => {
      setLowStockItems(data.filter((s: Supply) => s.quantity <= s.min_stock));
    });
    apiFetch('/api/orders').then(res => res.json()).then(data => {
      setAllOrders(data);
      setActiveOrders(data.slice(-10).reverse());
    });
    apiFetch('/api/products').then(res => res.json()).then(setProducts);
    apiFetch('/api/operations').then(res => res.json()).then(setOperations);
    apiFetch('/api/team').then(res => res.json()).then(setTeam);
  };

  useEffect(() => {
    refreshData();
  }, []);

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-3xl font-bold text-slate-800">Olá, {user?.name || 'Administrador'}! 👋</h2>
        <p className="text-slate-500">Bem-vindo ao painel de controle da sua confecção.</p>
      </div>

      <motion.div
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6"
        initial="hidden"
        animate="show"
        variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07 } } }}
      >
        {[
          { title: 'Ordens Ativas', value: dashboard?.activeOrders || 0, icon: ClipboardList, color: 'indigo' },
          { title: 'Alertas de Estoque', value: dashboard?.lowStockAlerts || 0, icon: AlertTriangle, color: 'amber' },
          { title: 'Peças Produzidas', value: dashboard?.totalProduced || 0, icon: CheckCircle2, color: 'emerald' },
          { title: 'Eficiência Média', value: `${dashboard?.efficiency || 0}%`, icon: Factory, color: 'indigo' },
        ].map((stat) => (
          <motion.div
            key={stat.title}
            variants={{
              hidden: { opacity: 0, y: 18 },
              show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 26 } },
            }}
            whileHover={{ y: -3 }}
          >
            <StatCard {...stat} />
          </motion.div>
        ))}
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-8">
          <Card title="Acompanhamento de Produções">
            <div className="space-y-4">
              {activeOrders.length > 0 ? (
                activeOrders.map((order) => (
                  <div 
                    key={order.id} 
                    className="p-4 border border-slate-100 rounded-2xl hover:border-indigo-200 hover:bg-indigo-50/30 transition-all cursor-pointer group"
                    onClick={() => { setEditingOrder(order); setIsOrderModalOpen(true); }}
                  >
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-slate-800">OP #{order.code || order.id}</h4>
                          <Settings2 size={14} className="text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                        <p className="text-sm text-indigo-600 font-medium">{order.product_name}</p>
                      </div>
                      <Badge variant={isFinishedStatus(order.status) ? 'success' : isInProductionStatus(order.status) ? 'info' : 'default'}>
                        {order.status}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-500 mb-3">
                      <div className="flex items-center gap-1">
                        <Package size={14} />
                        <span>{order.quantity} peças</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Calendar size={14} />
                        <span>Entrega: {new Date(order.delivery_date).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                      <motion.div 
                        initial={{ width: 0 }}
                        animate={{
                          width: orderStatusProgress(order.status)
                        }}
                        className={`h-full ${
                          isFinishedStatus(order.status) ? 'bg-emerald-500' : isInProductionStatus(order.status) ? 'bg-indigo-500' : 'bg-slate-300'
                        }`}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-slate-400 italic">Nenhuma produção em curso no momento.</div>
              )}
            </div>
          </Card>

          <Card title="Totais de Produção por OP">
            <div className="max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
              <table className="w-full min-w-[460px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="pb-3 font-semibold text-slate-600">OP</th>
                    <th className="pb-3 font-semibold text-slate-600 text-right">Total Peças</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {allOrders.slice().reverse().map(order => (
                    <tr 
                      key={order.id} 
                      className="hover:bg-slate-50 cursor-pointer transition-colors group"
                      onClick={() => { setEditingOrder(order); setIsOrderModalOpen(true); }}
                    >
                      <td className="py-2">
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-slate-800">#{order.code || order.id}</p>
                          <Settings2 size={12} className="text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                        <p className="text-[10px] text-slate-400 truncate max-w-[120px]">{order.product_name}</p>
                      </td>
                      <td className="py-2 text-right font-mono font-bold text-indigo-600">
                        {order.quantity}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>

        <div className="space-y-8">
          <Card title="Atividades Recentes">
            <div className="space-y-4">
              {recentLogs.length > 0 ? (
                recentLogs.map((log) => (
                  <div 
                    key={log.id} 
                    className="flex items-center gap-4 p-3 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer group"
                    onClick={() => { setEditingLog(log); setIsLogModalOpen(true); }}
                  >
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      log.status === 'Finalizado' ? 'bg-emerald-100 text-emerald-600' : 'bg-indigo-100 text-indigo-600'
                    }`}>
                      {log.status === 'Finalizado' ? <CheckCircle2 size={18} /> : <Play size={18} />}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-slate-800">
                          {log.operation_name} {log.status === 'Finalizado' ? 'finalizada' : 'iniciada'} na OP #{log.order_code || log.order_id}
                        </p>
                        <Settings2 size={12} className="text-slate-300 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                      <p className="text-xs text-slate-400">
                        Por {log.operator_name} • {log.start_time ? new Date(log.start_time).toLocaleTimeString() : ''}
                      </p>
                    </div>
                    <ChevronRight size={16} className="text-slate-300" />
                  </div>
                ))
              ) : (
                <div className="py-4 text-center text-slate-400 italic text-sm">Sem atividades recentes.</div>
              )}
            </div>
          </Card>

          <Card title="Alertas de Insumos">
            <div className="space-y-4">
              {lowStockItems.length > 0 ? (
                lowStockItems.map((item) => (
                  <div 
                    key={item.id} 
                    className="flex items-center gap-4 p-3 border border-amber-100 bg-amber-50 rounded-xl hover:bg-amber-100 transition-colors cursor-pointer group"
                    onClick={() => { setEditingSupply(item); setIsSupplyModalOpen(true); }}
                  >
                    <div className="w-10 h-10 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center shrink-0">
                      <AlertTriangle size={18} />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-slate-800">{item.name}</p>
                        <Settings2 size={12} className="text-amber-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                      </div>
                      <p className="text-xs text-slate-500">Qtd: {item.quantity} {item.unit} (Mín: {item.min_stock})</p>
                    </div>
                    <Badge variant="warning">Repor</Badge>
                  </div>
                ))
              ) : (
                <div className="py-4 text-center text-slate-400 italic text-sm">Estoque em dia.</div>
              )}
            </div>
          </Card>
        </div>
      </div>

      {isOrderModalOpen && (
        <Modal title="Editar Ordem de Produção" wide onClose={() => setIsOrderModalOpen(false)}>
          <OrderForm 
            order={editingOrder} 
            products={products} 
            operations={operations}
            team={team}
            onSuccess={() => { setIsOrderModalOpen(false); refreshData(); onUpdate(); }} 
          />
        </Modal>
      )}

      {isSupplyModalOpen && (
        <Modal title="Editar Insumo" onClose={() => setIsSupplyModalOpen(false)}>
          <SupplyForm 
            item={editingSupply} 
            onSuccess={() => { setIsSupplyModalOpen(false); refreshData(); onUpdate(); }} 
          />
        </Modal>
      )}

      {isLogModalOpen && (
        <Modal title="Editar Apontamento" onClose={() => setIsLogModalOpen(false)}>
          <LogForm 
            log={editingLog}
            orders={allOrders}
            team={team}
            operations={operations}
            onSuccess={() => { setIsLogModalOpen(false); refreshData(); onUpdate(); }} 
          />
        </Modal>
      )}
    </div>
  );
}

function StatCard({ title, value, icon: Icon, color }: { title: string, value: string | number, icon: any, color: string }) {
  const colors: any = {
    indigo: 'bg-indigo-50 text-indigo-600',
    amber: 'bg-amber-50 text-amber-600',
    emerald: 'bg-emerald-50 text-emerald-600',
  };
  return (
    <Card>
      <div className="flex items-center gap-4">
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${colors[color]}`}>
          <Icon size={24} />
        </div>
        <div>
          <p className="text-sm text-slate-500 font-medium">{title}</p>
          <p className="text-2xl font-bold text-slate-800">{value}</p>
        </div>
      </div>
    </Card>
  );
}

// --- View Implementations (Simplified for now, will expand) ---

function InventoryView({ onUpdate }: { onUpdate: () => void }) {
  const [items, setItems] = useState<Supply[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Supply | null>(null);

  useEffect(() => { fetchItems(); }, []);
  const fetchItems = () => apiFetch('/api/supplies').then(res => res.json()).then(setItems);

  const handleDelete = async (id: number) => {
    if (confirm('Tem certeza que deseja excluir este insumo?')) {
      await apiFetch(`/api/supplies/${id}`, { method: 'DELETE' });
      fetchItems();
      onUpdate();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-3xl font-bold text-slate-800">Gestão de Estoque</h2>
        <button 
          onClick={() => { setEditingItem(null); setIsModalOpen(true); }}
          className="btn-primary w-full sm:w-auto"
        >
          <Plus size={20} /> Novo Insumo
        </button>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="pb-4 font-semibold text-slate-600">Insumo</th>
                <th className="pb-4 font-semibold text-slate-600">Quantidade</th>
                <th className="pb-4 font-semibold text-slate-600">Unidade</th>
                <th className="pb-4 font-semibold text-slate-600">Status</th>
                <th className="pb-4 font-semibold text-slate-600 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {items.map(item => (
                <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-4 font-medium text-slate-800">{item.name}</td>
                  <td className="py-4 text-slate-600">{item.quantity}</td>
                  <td className="py-4 text-slate-600">{item.unit}</td>
                  <td className="py-4">
                    <Badge variant={item.quantity <= item.min_stock ? 'danger' : 'success'}>
                      {item.quantity <= item.min_stock ? 'Crítico' : 'Normal'}
                    </Badge>
                  </td>
                  <td className="py-4 text-right space-x-2">
                    <button 
                      onClick={() => { setEditingItem(item); setIsModalOpen(true); }}
                      className="btn-icon hover:text-indigo-600 hover:bg-indigo-50"
                      title="Editar Insumo"
                    >
                      <Settings2 size={18} />
                    </button>
                    <button 
                      onClick={() => handleDelete(item.id)}
                      className="btn-icon hover:text-rose-600 hover:bg-rose-50"
                      title="Excluir Insumo"
                    >
                      <Trash2 size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {isModalOpen && (
        <Modal 
          title={editingItem ? "Editar Insumo" : "Novo Insumo"} 
          onClose={() => setIsModalOpen(false)}
        >
          <SupplyForm 
            item={editingItem} 
            onSuccess={() => { setIsModalOpen(false); fetchItems(); onUpdate(); }} 
          />
        </Modal>
      )}
    </div>
  );
}

function ProductsView({ onUpdate, onOpenOrder }: { onUpdate: () => void, onOpenOrder: (orderId: number) => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [expandedProductId, setExpandedProductId] = useState<number | null>(null);

  useEffect(() => { fetchProducts(); }, []);
  const fetchProducts = () => apiFetch('/api/products').then(res => res.json()).then(setProducts);

  const handleDelete = async (id: number) => {
    if (confirm('Tem certeza que deseja excluir este produto?')) {
      await apiFetch(`/api/products/${id}`, { method: 'DELETE' });
      fetchProducts();
      onUpdate();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-3xl font-bold text-slate-800">Catálogo de Produtos</h2>
        <button 
          onClick={() => { setEditingProduct(null); setIsModalOpen(true); }}
          className="btn-primary w-full sm:w-auto"
        >
          <Plus size={20} /> Novo Produto
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {products.map(product => (
          <div key={product.id}>
            <Card>
              <div className="flex flex-col gap-4">
                <div className="relative group">
                  {product.photo ? (
                    <div className="w-full h-48 rounded-xl overflow-hidden border border-slate-100">
                      <img src={product.photo} alt={product.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    </div>
                  ) : (
                    <div className="w-full h-48 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-200">
                      <Package size={48} />
                    </div>
                  )}
                  <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button 
                      onClick={() => { setEditingProduct(product); setIsModalOpen(true); }}
                      className="p-2 bg-white/90 backdrop-blur-sm text-slate-600 hover:text-indigo-600 rounded-lg shadow-sm"
                    >
                      <Settings2 size={16} />
                    </button>
                    <button 
                      onClick={() => handleDelete(product.id)}
                      className="p-2 bg-white/90 backdrop-blur-sm text-slate-600 hover:text-rose-600 rounded-lg shadow-sm"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] font-bold bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded uppercase">{product.code || 'S/C'}</span>
                    <h3 className="font-bold text-slate-800 text-lg">{product.name}</h3>
                    {product.color && (
                      <div className="flex items-center gap-1 ml-2">
                        <div className="w-3 h-3 rounded-full border border-slate-200" style={{ backgroundColor: product.color }}></div>
                        <span className="text-[10px] text-slate-400 font-medium uppercase">{product.color}</span>
                      </div>
                    )}
                  </div>
                  <p className="text-sm text-slate-500 line-clamp-2">{product.description}</p>
                </div>

                <div className="flex justify-between items-center pt-4 border-t border-slate-50">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Custo Unitário</span>
                  <span className="font-bold text-indigo-600">R$ {product.unit_cost.toFixed(2)}</span>
                </div>

                {/* OPs vinculadas a este produto */}
                <div className="pt-3 border-t border-slate-50">
                  <button
                    type="button"
                    onClick={() => setExpandedProductId(expandedProductId === product.id ? null : product.id)}
                    className="w-full flex items-center justify-between text-sm font-semibold text-slate-600 hover:text-indigo-600 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <ClipboardList size={16} />
                      {product.orders_count ?? product.orders?.length ?? 0} OP{(product.orders_count ?? 0) === 1 ? '' : 's'} vinculada{(product.orders_count ?? 0) === 1 ? '' : 's'}
                    </span>
                    <ChevronRight size={16} className={`transition-transform ${expandedProductId === product.id ? 'rotate-90' : ''}`} />
                  </button>
                  {expandedProductId === product.id && (
                    <div className="mt-3 space-y-2">
                      {(product.orders || []).length === 0 && (
                        <p className="text-xs text-slate-400 italic">Nenhuma OP vinculada a este produto ainda.</p>
                      )}
                      {(product.orders || []).map(order => (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() => onOpenOrder(order.id)}
                          title="Abrir esta OP na tela de Produção"
                          className="w-full text-left px-3 py-2 rounded-xl bg-slate-50 hover:bg-indigo-50 transition-colors"
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-800">OP #{order.code || order.id}</span>
                            <Badge variant={isFinishedStatus(order.status) ? 'success' : isInProductionStatus(order.status) ? 'info' : 'default'}>
                              {order.status}
                            </Badge>
                          </span>
                          <span className="block text-xs text-slate-500 mt-0.5">
                            {order.quantity} peças
                            {order.delivery_date && <> • entrega {new Date(order.delivery_date).toLocaleDateString()}</>}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </div>
        ))}
      </div>

      {isModalOpen && (
        <Modal 
          title={editingProduct ? "Editar Produto" : "Novo Produto"} 
          onClose={() => setIsModalOpen(false)}
        >
          <ProductForm 
            product={editingProduct} 
            onSuccess={() => { setIsModalOpen(false); fetchProducts(); onUpdate(); }} 
          />
        </Modal>
      )}
    </div>
  );
}

function OperationsView({ onUpdate }: { onUpdate: () => void }) {
  const [ops, setOps] = useState<Operation[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOp, setEditingOp] = useState<Operation | null>(null);

  useEffect(() => { fetchOps(); }, []);
  const fetchOps = () => apiFetch('/api/operations').then(res => res.json()).then(setOps);

  const handleDelete = async (id: number) => {
    if (confirm('Tem certeza que deseja excluir esta operação?')) {
      await apiFetch(`/api/operations/${id}`, { method: 'DELETE' });
      fetchOps();
      onUpdate();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h2 className="text-3xl font-bold text-slate-800">CADASTRO DE OPs</h2>
        <button 
          onClick={() => { setEditingOp(null); setIsModalOpen(true); }}
          className="btn-primary"
        >
          <Plus size={20} /> Nova OP
        </button>
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="pb-4 font-semibold text-slate-600">Número da OP</th>
                <th className="pb-4 font-semibold text-slate-600">Descrição</th>
                <th className="pb-4 font-semibold text-slate-600">Status</th>
                <th className="pb-4 font-semibold text-slate-600 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {ops.map(op => (
                <tr key={op.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-4 font-mono text-indigo-600 font-medium">{op.code}</td>
                  <td className="py-4 text-slate-800">{op.description}</td>
                  <td className="py-4 text-slate-600">
                    <Badge variant={op.status === 'Finalizado' ? 'success' : op.status === 'Em execução' ? 'info' : 'default'}>
                      {op.status}
                    </Badge>
                  </td>
                  <td className="py-4 text-right space-x-2">
                    <button 
                      onClick={() => { setEditingOp(op); setIsModalOpen(true); }}
                      className="btn-icon hover:text-indigo-600 hover:bg-indigo-50"
                    >
                      <Settings2 size={18} />
                    </button>
                    <button 
                      onClick={() => handleDelete(op.id)}
                      className="btn-icon hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {isModalOpen && (
        <Modal 
          title={editingOp ? "Editar Operação" : "Nova Operação"} 
          onClose={() => setIsModalOpen(false)}
        >
          <OperationForm 
            op={editingOp} 
            onSuccess={() => { setIsModalOpen(false); fetchOps(); onUpdate(); }} 
          />
        </Modal>
      )}
    </div>
  );
}

function TeamView({ onUpdate }: { onUpdate: () => void }) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);

  useEffect(() => { fetchMembers(); }, []);
  const fetchMembers = () => apiFetch('/api/team').then(res => res.json()).then(setMembers);

  const handleDelete = async (id: number) => {
    if (confirm('Tem certeza que deseja excluir este colaborador?')) {
      await apiFetch(`/api/team/${id}`, { method: 'DELETE' });
      fetchMembers();
      onUpdate();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-3xl font-bold text-slate-800">Gestão da Equipe</h2>
        <button 
          onClick={() => { setEditingMember(null); setIsModalOpen(true); }}
          className="btn-primary w-full sm:w-auto"
        >
          <Plus size={20} /> Novo Colaborador
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {members.map(member => (
          <div key={member.id}>
            <Card>
              <div className="flex flex-col items-center text-center">
                <div className="w-20 h-20 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-4 text-2xl font-bold overflow-hidden border-2 border-slate-50">
                  {member.avatar ? (
                    <img src={member.avatar} alt={member.name} className="w-full h-full object-cover" />
                  ) : (
                    member.name.charAt(0)
                  )}
                </div>
                <h3 className="font-bold text-slate-800">{member.name}</h3>
                <p className="text-sm text-slate-500 mb-4">{member.role}</p>
                <div className="flex gap-2 w-full pt-4 border-t border-slate-50">
                  <button 
                    onClick={() => { setEditingMember(member); setIsModalOpen(true); }}
                    className="flex-1 py-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors flex items-center justify-center gap-2"
                  >
                    <Settings2 size={16} /> Editar
                  </button>
                  <button 
                    onClick={() => handleDelete(member.id)}
                    className="btn-icon hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </Card>
          </div>
        ))}
      </div>

      {isModalOpen && (
        <Modal 
          title={editingMember ? "Editar Colaborador" : "Novo Colaborador"} 
          onClose={() => setIsModalOpen(false)}
        >
          <TeamForm 
            member={editingMember} 
            onSuccess={() => { setIsModalOpen(false); fetchMembers(); onUpdate(); }} 
          />
        </Modal>
      )}
    </div>
  );
}

function BranchesView({ onUpdate }: { onUpdate: () => void }) {
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);

  useEffect(() => { fetchBranches(); }, []);
  const fetchBranches = () => apiFetch('/api/branches').then(res => res.json()).then(setBranches);

  const handleDelete = async (id: number) => {
    if (confirm('Tem certeza que deseja excluir esta filial? As ordens dela ficam sem filial.')) {
      await apiFetch(`/api/branches/${id}`, { method: 'DELETE' });
      fetchBranches();
      onUpdate();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h2 className="text-3xl font-bold text-slate-800">Filiais</h2>
        <button
          onClick={() => { setEditingBranch(null); setIsModalOpen(true); }}
          className="btn-primary w-full sm:w-auto"
        >
          <Plus size={20} /> Nova Filial
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {branches.map(branch => (
          <div key={branch.id}>
            <Card>
              <div className="flex flex-col items-center text-center">
                <div className="w-20 h-20 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mb-4 overflow-hidden border-2 border-slate-50">
                  {branch.logo_url ? (
                    <img src={branch.logo_url} alt={branch.name} className="w-full h-full object-cover" />
                  ) : (
                    <MapPin size={32} />
                  )}
                </div>
                <h3 className="font-bold text-slate-800">{branch.name}</h3>
                {branch.manager && <p className="text-sm text-slate-500">Gerente: {branch.manager}</p>}
                {branch.address && <p className="text-sm text-slate-400 mb-4">{branch.address}</p>}
                <div className="flex gap-2 w-full pt-4 border-t border-slate-50 mt-4">
                  <button
                    onClick={() => { setEditingBranch(branch); setIsModalOpen(true); }}
                    className="flex-1 py-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors flex items-center justify-center gap-2"
                  >
                    <Settings2 size={16} /> Editar
                  </button>
                  <button
                    onClick={() => handleDelete(branch.id)}
                    className="btn-icon hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </Card>
          </div>
        ))}
        {branches.length === 0 && (
          <div className="col-span-full py-10 text-center text-slate-400 italic">
            Nenhuma filial cadastrada. Cadastre as unidades da sua confecção para vincular às ordens de produção.
          </div>
        )}
      </div>

      {isModalOpen && (
        <Modal
          title={editingBranch ? "Editar Filial" : "Nova Filial"}
          onClose={() => setIsModalOpen(false)}
        >
          <BranchForm
            branch={editingBranch}
            onSuccess={() => { setIsModalOpen(false); fetchBranches(); onUpdate(); }}
          />
        </Modal>
      )}
    </div>
  );
}

// Tela única de Produção: ordens de produção (quadro por fase) + chão de
// fábrica (apontamentos) dentro de cada OP, sem trocar de tela.
function ProductionView({ onUpdate, focusOrderId, onFocusHandled }: {
  onUpdate: () => void,
  focusOrderId: number | null,
  onFocusHandled: () => void,
}) {
  const [orders, setOrders] = useState<ProductionOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [logs, setLogs] = useState<ProductionLog[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<ProductionOrder | null>(null);
  // Apontamento aberto dentro do card da OP (operador escolhido).
  const [pointingOrderId, setPointingOrderId] = useState<number | null>(null);
  const [pointingOperatorId, setPointingOperatorId] = useState('');

  const fetchOrders = () => apiFetch('/api/orders').then(res => res.json()).then(setOrders);
  const fetchLogs = () => apiFetch('/api/production-logs').then(res => res.json()).then(setLogs);

  useEffect(() => {
    fetchOrders();
    fetchLogs();
    apiFetch('/api/products').then(res => res.json()).then(setProducts);
    apiFetch('/api/operations').then(res => res.json()).then(setOperations);
    apiFetch('/api/team').then(res => res.json()).then(setTeam);
  }, []);

  // Chegou de outra tela (ex.: OP vinculada no produto): abre a OP.
  useEffect(() => {
    if (!focusOrderId || orders.length === 0) return;
    const order = orders.find(o => o.id === focusOrderId);
    if (order) {
      setEditingOrder(order);
      setIsModalOpen(true);
    }
    onFocusHandled();
  }, [focusOrderId, orders]);

  const handleDelete = async (id: number) => {
    if (confirm('Tem certeza que deseja excluir esta ordem?')) {
      await apiFetch(`/api/orders/${id}`, { method: 'DELETE' });
      fetchOrders();
      fetchLogs();
      onUpdate();
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'Urgente':
      case 'Alta': return 'danger'; // Vermelho
      case 'Reposição':
      case 'Média': return 'warning'; // Amarelo
      case 'Normal':
      case 'Baixa': return 'success'; // Verde
      default: return 'default';
    }
  };

  // --- Chão de fábrica (apontamentos), antes em tela separada ---
  // OPs que aceitam apontamento: as ativas (sem rascunho/finalizada/cancelada).
  const canPoint = (order: ProductionOrder) =>
    !isFinishedStatus(order.status) && order.status !== 'Cancelada' && order.status !== 'Rascunho';

  const handleAddToQueue = async (order: ProductionOrder) => {
    const op = operations.find(o => o.code === order.code);
    if (!op) {
      alert('Esta OP não possui uma Operação (Cadastro de OP) vinculada. Verifique o número da OP.');
      return;
    }
    if (!pointingOperatorId) {
      alert('Selecione o operador para apontar.');
      return;
    }
    const res = await apiFetch('/api/production-logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: order.id,
        operator_id: Number(pointingOperatorId),
        operation_id: op.id
      })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      alert(data?.error || 'Não foi possível registrar o apontamento. Tente novamente.');
      return;
    }
    setPointingOrderId(null);
    setPointingOperatorId('');
    fetchLogs();
    onUpdate();
  };

  const updateLogStatus = async (id: number, status: string) => {
    const res = await apiFetch(`/api/production-logs/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      alert(data?.error || 'Não foi possível atualizar o apontamento. Tente novamente.');
    }
    fetchLogs();
    onUpdate();
  };

  const deleteLog = async (id: number) => {
    if (confirm('Remover este apontamento da fila?')) {
      await apiFetch(`/api/production-logs/${id}`, { method: 'DELETE' });
      fetchLogs();
      onUpdate();
    }
  };

  const logBadgeVariant = (status: string) =>
    status === 'Finalizado' ? 'success' : status === 'Em Produção' ? 'info' : 'default';

  // Colunas do quadro: status novos e legados agrupados nas três fases
  // (planejado / em produção / finalizado), sem esconder nenhuma OP.
  // Canceladas ganham coluna própria só quando existem.
  // dropStatus: status gravado ao soltar um card arrastado na coluna.
  const columns: { title: string, statuses: string[], dropStatus: string }[] = [
    { title: 'Planejado', statuses: ['Rascunho', 'Aberta', 'Planejado'], dropStatus: 'Aberta' },
    { title: 'Em Produção', statuses: ['Em Corte', 'Em Costura', 'Acabamento', 'Em Produção'], dropStatus: 'Em Costura' },
    { title: 'Finalizado', statuses: ['Finalizada', 'Finalizado'], dropStatus: 'Finalizada' },
  ];
  if (orders.some(o => o.status === 'Cancelada')) {
    columns.push({ title: 'Cancelada', statuses: ['Cancelada'], dropStatus: 'Cancelada' });
  }

  // --- Arrastar card entre colunas (mouse e toque, pointer events) ---
  // O arrasto começa só pela alça (grip) no topo do card: botões,
  // apontamentos e a rolagem da página seguem funcionando normalmente.
  const [drag, setDrag] = useState<{
    orderId: number, active: boolean,
    startX: number, startY: number, x: number, y: number,
    offsetX: number, offsetY: number, width: number,
  } | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);

  const moveOrderToColumn = async (order: ProductionOrder, column: { title: string, statuses: string[], dropStatus: string }) => {
    // Já está nesta fase: nada a fazer.
    if (column.statuses.includes(order.status)) return;
    const previousStatus = order.status;
    // Atualização otimista: o card muda de coluna na hora.
    setOrders(prev => prev.map(o => o.id === order.id ? { ...o, status: column.dropStatus } : o));
    try {
      const res = await apiFetch(`/api/orders/${order.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: column.dropStatus })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onUpdate();
    } catch {
      // Reverte e ressincroniza com o servidor.
      setOrders(prev => prev.map(o => o.id === order.id ? { ...o, status: previousStatus } : o));
      fetchOrders();
      alert('Não foi possível mudar a OP de fase. Tente novamente.');
    }
  };

  const handleDragStart = (e: React.PointerEvent, order: ProductionOrder) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const card = (e.currentTarget as HTMLElement).closest('[data-order-card]') as HTMLElement | null;
    const rect = card?.getBoundingClientRect();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({
      orderId: order.id,
      active: false,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      offsetX: rect ? e.clientX - rect.left : 24,
      offsetY: rect ? e.clientY - rect.top : 24,
      width: rect?.width ?? 300,
    });
  };

  const handleDragMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const active = drag.active || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6;
    setDrag({ ...drag, active, x: e.clientX, y: e.clientY });
    if (!active) return;
    // Rolagem automática perto das bordas (colunas empilhadas no celular).
    if (e.clientY < 90) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
    const columnEl = document.elementFromPoint(e.clientX, e.clientY)
      ?.closest('[data-drop-column]') as HTMLElement | null;
    setDragOverColumn(columnEl?.dataset.dropColumn ?? null);
  };

  const handleDragEnd = (cancelled: boolean) => {
    if (drag?.active && !cancelled && dragOverColumn) {
      const order = orders.find(o => o.id === drag.orderId);
      const column = columns.find(c => c.title === dragOverColumn);
      if (order && column) moveOrderToColumn(order, column);
    }
    setDrag(null);
    setDragOverColumn(null);
  };

  const draggedOrder = drag?.active ? orders.find(o => o.id === drag.orderId) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-3xl font-bold text-slate-800">Produção</h2>
          <p className="text-slate-500">Ordens de produção e apontamentos do chão de fábrica na mesma tela</p>
        </div>
        <button
          onClick={() => { setEditingOrder(null); setIsModalOpen(true); }}
          className="btn-primary w-full sm:w-auto"
        >
          <Plus size={20} /> Nova OP
        </button>
      </div>

      {/* Resumo dos apontamentos (chão de fábrica) */}
      <div className="flex flex-wrap gap-2">
        {['Aguardando', 'Em Produção', 'Finalizado'].map(status => (
          <span key={status} className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider">
            {status === 'Aguardando' ? 'Entrada' : status}
            <Badge variant={logBadgeVariant(status)}>{logs.filter(l => l.status === status).length}</Badge>
          </span>
        ))}
      </div>

      <p className="text-xs text-slate-400 -mt-2">Arraste um card pela alça <GripVertical size={12} className="inline -mt-0.5" /> para mudar a OP de fase.</p>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {columns.map(column => {
          const columnOrders = orders.filter(o => column.statuses.includes(o.status));
          const isDropTarget = drag?.active && dragOverColumn === column.title
            && draggedOrder && !column.statuses.includes(draggedOrder.status);
          return (
          <div
            key={column.title}
            data-drop-column={column.title}
            className={`space-y-4 rounded-3xl p-3 transition-all duration-200 ${
              isDropTarget ? 'bg-indigo-50 ring-2 ring-indigo-400/70' : 'bg-black/[0.025]'
            }`}
          >
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-2 px-1">
              {column.title} <Badge variant="info">{columnOrders.length}</Badge>
            </h3>
            <div className="space-y-4 min-h-[120px]">
              {columnOrders.length === 0 && (
                <div className={`rounded-2xl border-2 border-dashed py-8 text-center text-xs italic ${
                  isDropTarget ? 'border-indigo-400 text-indigo-500' : 'border-black/[0.08] text-slate-400'
                }`}>
                  {isDropTarget ? 'Solte para mover para cá' : 'Nenhuma OP nesta fase'}
                </div>
              )}
              {columnOrders.map(order => {
                const orderLogs = logs
                  .filter(l => l.order_id === order.id)
                  .slice()
                  .sort((a, b) => b.id - a.id);
                const productSku = order.details?.sku || order.product_code;
                return (
                <div
                  key={order.id}
                  data-order-card={order.id}
                  className={drag?.active && drag.orderId === order.id ? 'opacity-40' : ''}
                >
                  <Card>
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          role="button"
                          aria-label={`Arrastar OP ${order.code || order.id} para outra fase`}
                          title="Arraste para mudar de fase"
                          onPointerDown={e => handleDragStart(e, order)}
                          onPointerMove={handleDragMove}
                          onPointerUp={() => handleDragEnd(false)}
                          onPointerCancel={() => handleDragEnd(true)}
                          className="p-1 -ml-1 text-slate-300 hover:text-indigo-500 cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
                        >
                          <GripVertical size={16} />
                        </span>
                        <h4 className="font-bold text-slate-800">OP #{order.code || order.id}</h4>
                      </div>
                      <div className="flex gap-1">
                        <button
                          onClick={() => { setEditingOrder(order); setIsModalOpen(true); }}
                          className="p-1 text-slate-400 hover:text-indigo-600"
                        >
                          <Settings2 size={14} />
                        </button>
                        <button
                          onClick={() => handleDelete(order.id)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    {/* Produto vinculado à OP */}
                    <p className="text-sm font-medium text-indigo-600 mb-1 flex items-center gap-2 flex-wrap">
                      <span className="flex items-center gap-1.5">
                        <Package size={14} />
                        {order.product_name || order.details?.product_description || 'Sem produto vinculado'}
                      </span>
                      {productSku && (
                        <span className="text-[10px] font-bold bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded uppercase">{productSku}</span>
                      )}
                    </p>
                    {(order.details?.production_type || order.details?.responsible) && (
                      <p className="text-xs text-slate-500 mb-3">
                        {[order.details?.production_type, order.details?.responsible && `Resp.: ${order.details.responsible}`]
                          .filter(Boolean).join(' • ')}
                      </p>
                    )}
                    <div className="grid grid-cols-2 gap-4 text-xs mb-4">
                      <div>
                        <p className="text-slate-500 font-medium mb-1">Quantidade</p>
                        <p className="text-slate-700 font-bold">{order.quantity} peças</p>
                      </div>
                      <div>
                        <p className="text-slate-500 font-medium mb-1">Prioridade</p>
                        <Badge variant={getPriorityColor(order.priority)}>{order.priority}</Badge>
                      </div>
                      <div>
                        <p className="text-slate-500 font-medium mb-1">Status</p>
                        <p className="text-slate-700 font-bold">{order.status}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 font-medium mb-1">Previsão de Entrega</p>
                        <p className="text-slate-700 font-bold">{order.delivery_date ? new Date(order.delivery_date).toLocaleDateString() : '-'}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 font-medium mb-1">Filial</p>
                        <p className="text-slate-700 font-bold">{order.filial || '-'}</p>
                      </div>
                    </div>
                    {NEXT_ORDER_STATUS[order.status] && (
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/orders/${order.id}/status`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ status: NEXT_ORDER_STATUS[order.status] })
                          });
                          fetchOrders();
                          onUpdate();
                        }}
                        className="btn-ghost btn-xs w-full py-2"
                      >
                        {NEXT_ORDER_STATUS[order.status] === 'Finalizada' || NEXT_ORDER_STATUS[order.status] === 'Finalizado'
                          ? <CheckCircle2 size={14} /> : <Play size={14} />}
                        Avançar para {NEXT_ORDER_STATUS[order.status]}
                      </button>
                    )}

                    {/* Apontamentos do chão de fábrica desta OP */}
                    <div className="mt-4 pt-4 border-t border-slate-100">
                      <p className="text-xs font-semibold text-slate-500 tracking-wider mb-2 flex items-center gap-2">
                        <Factory size={14} /> Apontamentos
                        <Badge variant="info">{orderLogs.length}</Badge>
                      </p>
                      {orderLogs.length === 0 && (
                        <p className="text-xs text-slate-400 italic mb-2">Nenhum apontamento nesta OP.</p>
                      )}
                      <div className="space-y-2">
                        {orderLogs.map(log => (
                          <div key={log.id} className="px-3 py-2 rounded-xl bg-slate-50">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-800 leading-tight">{log.operation_name}</span>
                              <Badge variant={logBadgeVariant(log.status)}>{log.status}</Badge>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                              <Users size={12} /> {log.operator_name}
                              {log.status === 'Em Produção' && log.start_time && (
                                <> • iniciado às {new Date(log.start_time).toLocaleTimeString()}</>
                              )}
                              {log.status === 'Finalizado' && log.end_time && (
                                <> • concluído às {new Date(log.end_time).toLocaleTimeString()}</>
                              )}
                            </p>
                            <div className="grid grid-cols-2 gap-2 mt-2">
                              {log.status === 'Aguardando' && (
                                <>
                                  <button onClick={() => deleteLog(log.id)} className="btn-danger-soft btn-xs py-2">
                                    <Trash2 size={14} /> Excluir
                                  </button>
                                  <button onClick={() => updateLogStatus(log.id, 'Em Produção')} className="btn-primary btn-xs py-2">
                                    <Play size={14} /> Iniciar
                                  </button>
                                </>
                              )}
                              {log.status === 'Em Produção' && (
                                <>
                                  <button onClick={() => updateLogStatus(log.id, 'Aguardando')} className="btn-secondary btn-xs py-2">
                                    Reverter
                                  </button>
                                  <button onClick={() => updateLogStatus(log.id, 'Finalizado')} className="btn-success btn-xs py-2">
                                    <CheckCircle2 size={14} /> Finalizar
                                  </button>
                                </>
                              )}
                              {log.status === 'Finalizado' && (
                                <button onClick={() => updateLogStatus(log.id, 'Em Produção')} className="btn-secondary btn-xs py-2 col-span-2">
                                  Reverter para Produção
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {canPoint(order) && (
                        pointingOrderId === order.id ? (
                          <div className="flex gap-2 mt-3">
                            <select
                              required
                              value={pointingOperatorId}
                              onChange={e => setPointingOperatorId(e.target.value)}
                              className="flex-1 min-w-0 px-3 py-2 rounded-lg border text-sm outline-none"
                            >
                              <option value="">Operador</option>
                              {team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleAddToQueue(order)}
                              className="btn-primary btn-sm"
                            >
                              <Plus size={16} /> Adicionar
                            </button>
                            <button
                              type="button"
                              onClick={() => { setPointingOrderId(null); setPointingOperatorId(''); }}
                              className="btn-secondary btn-sm"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => { setPointingOrderId(order.id); setPointingOperatorId(''); }}
                            className="btn-ghost btn-xs w-full py-2 mt-2"
                          >
                            <Plus size={14} /> Apontar produção nesta OP
                          </button>
                        )
                      )}
                    </div>
                  </Card>
                </div>
                );
              })}
            </div>
          </div>
          );
        })}
      </div>

      {/* Card fantasma que segue o dedo/mouse durante o arrasto */}
      {drag?.active && draggedOrder && (
        <div
          className="fixed z-50 pointer-events-none bg-white/95 backdrop-blur-xl rounded-3xl p-4 shadow-2xl border border-black/[0.06] rotate-1 opacity-95"
          style={{
            left: drag.x - drag.offsetX,
            top: drag.y - drag.offsetY,
            width: drag.width,
          }}
        >
          <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
            <GripVertical size={16} className="text-indigo-500" />
            OP #{draggedOrder.code || draggedOrder.id}
          </h4>
          <p className="text-sm font-medium text-indigo-600 mt-1">
            {draggedOrder.product_name || draggedOrder.details?.product_description || 'Sem produto vinculado'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {draggedOrder.quantity} peças • {draggedOrder.status}
            {dragOverColumn && !columns.find(c => c.title === dragOverColumn)?.statuses.includes(draggedOrder.status)
              ? ` → ${dragOverColumn}` : ''}
          </p>
        </div>
      )}

      {isModalOpen && (
        <Modal
          title={editingOrder ? "Editar Ordem" : "Nova Ordem de Produção"}
          wide
          onClose={() => setIsModalOpen(false)}
        >
          <OrderForm
            order={editingOrder}
            products={products}
            operations={operations}
            team={team}
            onSuccess={() => { setIsModalOpen(false); fetchOrders(); onUpdate(); }}
            onProductCreated={(product) => setProducts(prev => [...prev, product])}
          />
        </Modal>
      )}
    </div>
  );
}

function ReportsView() {
  const [logs, setLogs] = useState<ProductionLog[]>([]);
  const [orders, setOrders] = useState<ProductionOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [sectionOrder, setSectionOrder] = useState([0, 1, 2]);

  // Filters for Peças Produzidas / Histórico
  const [filterOp, setFilterOp] = useState('');
  const [filterOperator, setFilterOperator] = useState('');
  const [filterFilial, setFilterFilial] = useState('');

  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Recarrega os dados do relatório. Sem isso, apontamentos feitos na
  // tela Produção (ou em outro aparelho) não apareciam aqui até sair e
  // voltar para a aba — o histórico parecia "não atualizar".
  const refreshReports = async () => {
    setRefreshing(true);
    try {
      const [logsRes, ordersRes, productsRes] = await Promise.all([
        apiFetch('/api/production-logs'),
        apiFetch('/api/orders'),
        apiFetch('/api/products'),
      ]);
      if (logsRes.ok) setLogs(await logsRes.json());
      if (ordersRes.ok) setOrders(await ordersRes.json());
      if (productsRes.ok) setProducts(await productsRes.json());
      setLastUpdated(new Date());
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    refreshReports();
    const onFocus = () => refreshReports();
    const onVisible = () => { if (document.visibilityState === 'visible') refreshReports(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveSection = (index: number, direction: 'up' | 'down') => {
    const newArray = [...sectionOrder];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex >= 0 && targetIndex < newArray.length) {
      [newArray[index], newArray[targetIndex]] = [newArray[targetIndex], newArray[index]];
      setSectionOrder(newArray);
    }
  };

  const exportCSV = () => {
    const header = ['Data', 'OP', 'Filial', 'Operador', 'Operacao', 'Status'];
    const rows = filteredLogs.map(l => [
      l.start_time ? new Date(l.start_time).toLocaleDateString() : '',
      `#${l.order_code || l.order_id}`,
      l.filial || '-',
      l.operator_name || '-',
      l.operation_name || '-',
      l.status
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [header, ...rows].map(e => e.join(",")).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "historico_producao.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportWord = () => {
    const el = document.getElementById('historico-table-container');
    if (!el) return;
    const htmlData = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head><meta charset='utf-8'><title>Histórico de Produção</title></head>
      <body>${el.outerHTML}</body>
      </html>
    `;
    const blob = new Blob(['\ufeff', htmlData], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'historico_producao.doc';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportPDF = () => {
    window.print();
  };

  const activeOrders = orders.filter(o => !isFinishedStatus(o.status) && o.status !== 'Cancelada');
  const finishedOrders = orders.filter(o => isFinishedStatus(o.status));

  const totalFinishedPieces = finishedOrders.reduce((acc, o) => acc + o.quantity, 0);
  const totalInProductionPieces = activeOrders.filter(o => isInProductionStatus(o.status)).reduce((acc, o) => acc + o.quantity, 0);
  const totalPlannedPieces = activeOrders.filter(o => ['Planejado', 'Rascunho', 'Aberta'].includes(o.status)).reduce((acc, o) => acc + o.quantity, 0);

  // Opções dos filtros vêm do que já existe nos apontamentos/ordens,
  // para escolher da lista em vez de digitar de cabeça.
  const opOptions = Array.from(
    new Set(logs.map(l => String(l.order_code || l.order_id)).filter(Boolean)),
  ).sort();
  const operatorOptions = Array.from(
    new Set(logs.map(l => l.operator_name).filter(Boolean) as string[]),
  ).sort();
  const filialOptions = Array.from(
    new Set(
      [...logs.map(l => l.filial), ...orders.map(o => o.filial)].filter(Boolean) as string[],
    ),
  ).sort();

  const filteredLogs = logs.slice().reverse().filter(log => {
    const matchOp = filterOp === '' || String(log.order_code || log.order_id) === filterOp;
    const matchOperator = filterOperator === '' || log.operator_name === filterOperator;
    const matchFilial = filterFilial === '' || (log.filial || '') === filterFilial;
    return matchOp && matchOperator && matchFilial;
  });

  const getStatusVariant = (status: string) => {
    switch (status) {
      case 'Finalizado': return 'success';
      case 'Em Produção': return 'info';
      case 'Aguardando': return 'default';
      default: return 'default';
    }
  };

  const getSectionTitleControls = (title: string, index: number, total: number) => (
    <div className="flex justify-between items-center w-full group">
      <span className="font-bold text-slate-800 text-lg">{title}</span>
      <div className="flex gap-1 opacity-60 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity print:hidden">
        <button onClick={() => moveSection(index, 'up')} disabled={index === 0} className="p-1 rounded bg-slate-100 hover:bg-slate-200 disabled:opacity-30">▲</button>
        <button onClick={() => moveSection(index, 'down')} disabled={index === total - 1} className="p-1 rounded bg-slate-100 hover:bg-slate-200 disabled:opacity-30">▼</button>
      </div>
    </div>
  );

  const renderSection = (id: number, index: number) => {
    if (id === 0) {
      return (
        <div key="kpis" className="w-full">
          {getSectionTitleControls('Visão Geral', index, 3)}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
            {/* Cards KPI... */}
            <Card>
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center shrink-0">
                  <CheckCircle2 size={24} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500 tracking-wider">Peças Finalizadas</p>
                  <h3 className="text-2xl font-bold text-slate-800">{totalFinishedPieces}</h3>
                </div>
              </div>
            </Card>
            <Card>
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center shrink-0">
                  <Play size={24} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500 tracking-wider">Em Produção (Peças)</p>
                  <h3 className="text-2xl font-bold text-slate-800">{totalInProductionPieces}</h3>
                </div>
              </div>
            </Card>
            <Card>
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-slate-100 text-slate-600 rounded-2xl flex items-center justify-center shrink-0">
                  <Calendar size={24} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500 tracking-wider">Planejado (Peças)</p>
                  <h3 className="text-2xl font-bold text-slate-800">{totalPlannedPieces}</h3>
                </div>
              </div>
            </Card>
          </div>
        </div>
      );
    }
    
    if (id === 1) {
      return (
        <div key="ordens" className="w-full">
          {getSectionTitleControls('Progresso de Ordens', index, 3)}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4 items-start">
            <Card title="Peças Produzidas (Finalizadas)">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="pb-4 font-semibold text-slate-600">OP</th>
                      <th className="pb-4 font-semibold text-slate-600">Filial</th>
                      <th className="pb-4 font-semibold text-slate-600">Produto</th>
                      <th className="pb-4 font-semibold text-slate-600 text-right">Qtd</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {finishedOrders.map(order => {
                      return (
                        <tr key={order.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 font-bold text-slate-800">#{order.code || order.id}</td>
                          <td className="py-3 text-slate-600">{order.filial || '-'}</td>
                          <td className="py-3 text-slate-600">{order.product_name}</td>
                          <td className="py-3 text-right font-bold text-slate-800">{order.quantity}</td>
                        </tr>
                      );
                    })}
                    {finishedOrders.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400 italic">Nenhuma ordem finalizada</td>
                      </tr>
                    )}
                  </tbody>
                  {finishedOrders.length > 0 && (
                    <tfoot>
                      <tr className="border-t border-slate-100 bg-slate-50/50">
                        <td colSpan={3} className="py-3 font-bold text-slate-600 text-right">TOTAL FINALIZADO:</td>
                        <td className="py-3 text-right font-bold text-emerald-600">{totalFinishedPieces}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </Card>

            <Card title="Ordens Ativas">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100">
                      <th className="pb-4 font-semibold text-slate-600">OP</th>
                      <th className="pb-4 font-semibold text-slate-600">Produto</th>
                      <th className="pb-4 font-semibold text-slate-600">Status</th>
                      <th className="pb-4 font-semibold text-slate-600 text-right">Progresso</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {activeOrders.map(order => (
                      <tr key={order.id} className="hover:bg-slate-50 transition-colors">
                        <td className="py-3 font-bold text-slate-800">#{order.code || order.id}</td>
                        <td className="py-3 text-slate-600 truncate max-w-[160px]" title={order.product_name || undefined}>{order.product_name || '-'}</td>
                        <td className="py-3">
                          <Badge variant={isInProductionStatus(order.status) ? 'info' : 'default'}>{order.status}</Badge>
                        </td>
                        <td className="py-3 text-right">
                          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                            <div 
                              className={`h-full transition-all duration-500 ${isInProductionStatus(order.status) ? 'bg-indigo-500' : 'bg-slate-300'}`} style={{ width: orderStatusProgress(order.status) }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                    {activeOrders.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-400 italic">Nenhuma ordem ativa</td>
                      </tr>
                    )}
                  </tbody>
                  {activeOrders.length > 0 && (
                    <tfoot>
                      <tr className="border-t border-slate-100 bg-slate-50/50">
                        <td colSpan={3} className="py-3 font-bold text-slate-600 text-right">TOTAL EM ABERTO:</td>
                        <td className="py-3 text-right font-bold text-indigo-600">{activeOrders.reduce((acc, o) => acc + o.quantity, 0)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </Card>
          </div>
        </div>
      );
    }
    
    if (id === 2) {
      return (
        <div key="logs" className="w-full">
          {getSectionTitleControls('Histórico de Apontamentos (Peças Produzidas)', index, 3)}
          <div className="mt-4">
            <Card>
            <div className="mb-6 space-y-4 print:hidden">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-500 mb-1 ml-1">Filtrar por OP</label>
                  <select value={filterOp} onChange={e => setFilterOp(e.target.value)} className="w-full px-4 py-3 rounded-xl border outline-none">
                    <option value="">Todas as OPs</option>
                    {opOptions.map(op => <option key={op} value={op}>#{op}</option>)}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-500 mb-1 ml-1">Filtrar por Produtor</label>
                  <select value={filterOperator} onChange={e => setFilterOperator(e.target.value)} className="w-full px-4 py-3 rounded-xl border outline-none">
                    <option value="">Todos os produtores</option>
                    {operatorOptions.map(name => <option key={name} value={name}>{name}</option>)}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-500 mb-1 ml-1">Filtrar por Filial</label>
                  <select value={filterFilial} onChange={e => setFilterFilial(e.target.value)} className="w-full px-4 py-3 rounded-xl border outline-none">
                    <option value="">Todas as filiais</option>
                    {filialOptions.map(name => <option key={name} value={name}>{name}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <button onClick={exportCSV} className="btn-secondary btn-sm">Salvar Tabela (CSV)</button>
                <button onClick={exportWord} className="btn-secondary btn-sm">Word</button>
                <button onClick={exportPDF} className="btn-secondary btn-sm">Imprimir PDF</button>
              </div>
            </div>
            
            <div className="overflow-x-auto" id="historico-table-container">
              <table className="w-full min-w-[640px] text-left text-sm" style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead>
                  <tr className="border-b border-slate-100" style={{ borderBottom: '1px solid #ccc' }}>
                    <th className="pb-4 font-semibold text-slate-600" style={{ padding: '8px', textAlign: 'left' }}>Data</th>
                    <th className="pb-4 font-semibold text-slate-600" style={{ padding: '8px', textAlign: 'left' }}>OP</th>
                    <th className="pb-4 font-semibold text-slate-600" style={{ padding: '8px', textAlign: 'left' }}>Filial</th>
                    <th className="pb-4 font-semibold text-slate-600" style={{ padding: '8px', textAlign: 'left' }}>Operador</th>
                    <th className="pb-4 font-semibold text-slate-600" style={{ padding: '8px', textAlign: 'left' }}>Operação</th>
                    <th className="pb-4 font-semibold text-slate-600 text-right" style={{ padding: '8px', textAlign: 'right' }}>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredLogs.map(log => (
                    <tr key={log.id} className="hover:bg-slate-50 transition-colors" style={{ borderBottom: '1px solid #eee' }}>
                      <td className="py-3 text-slate-600 whitespace-nowrap" style={{ padding: '8px' }}>
                        {log.start_time ? new Date(log.start_time).toLocaleDateString() : '-'}
                      </td>
                      <td className="py-3 font-bold text-slate-800 whitespace-nowrap" style={{ padding: '8px' }}>#{log.order_code || log.order_id}</td>
                      <td className="py-3 text-slate-600 whitespace-nowrap" style={{ padding: '8px' }}>{log.filial || '-'}</td>
                      <td className="py-3 text-slate-600 whitespace-nowrap" style={{ padding: '8px' }}>{log.operator_name}</td>
                      <td className="py-3 text-slate-600 whitespace-nowrap" style={{ padding: '8px' }}>{log.operation_name}</td>
                      <td className="py-3 text-right" style={{ padding: '8px', textAlign: 'right' }}>
                        <span className="print:hidden"><Badge variant={getStatusVariant(log.status)}>{log.status}</Badge></span>
                        <span className="hidden print:inline">{log.status}</span>
                      </td>
                    </tr>
                  ))}
                  {filteredLogs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400 italic">Nenhum registro encontrado</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
          </div>
        </div>
      );
    }
  };

  return (
    <div className="space-y-8 pb-12 print:bg-white print:m-0 print:p-0">
      <div className="flex justify-between items-center print:hidden">
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-800">Relatórios e Indicadores</h2>
        <div className="flex items-center gap-3">
          {lastUpdated && (
            <span className="text-xs text-slate-400 hidden sm:inline">
              Atualizado às {lastUpdated.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <button onClick={refreshReports} disabled={refreshing} className="btn-secondary btn-sm">
            {refreshing ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>
      </div>
      
      {sectionOrder.map((sectionId, index) => renderSection(sectionId, index))}
    </div>
  );
}

function SettingsView({ company, user, onUpdate }: { company: CompanyInfo | null, user: UserProfile | null, onUpdate: () => void }) {
  const [companyForm, setCompanyForm] = useState(company || { name: '', cnpj: '', address: '', phone: '', email: '', logo: '' });
  const [userForm, setUserForm] = useState(user || { name: '', email: '', role: '', photo: '' });

  const saveCompany = async () => {
    await apiFetch('/api/settings/company', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(companyForm)
    });
    onUpdate();
    alert('Dados da empresa salvos!');
  };

  const saveProfile = async () => {
    await apiFetch('/api/settings/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userForm)
    });
    onUpdate();
    alert('Perfil atualizado!');
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setCompanyForm({ ...companyForm, logo: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setUserForm({ ...userForm, photo: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      <Card title="Dados da Empresa">
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-center gap-6 mb-6">
            <div className="w-24 h-24 bg-slate-100 rounded-2xl flex items-center justify-center text-slate-400 overflow-hidden border-2 border-dashed border-slate-200 shrink-0">
              {companyForm.logo ? (
                <img src={companyForm.logo} alt="Logo" className="w-full h-full object-cover" />
              ) : (
                <Factory size={32} />
              )}
            </div>
            <div className="text-center sm:text-left">
              <label className="bg-black/[0.05] px-4 py-2 rounded-full text-sm font-semibold cursor-pointer hover:bg-black/[0.08] transition-colors inline-block">
                Alterar Logomarca
                <input type="file" className="hidden" accept="image/*" onChange={handleLogoChange} />
              </label>
              <p className="text-xs text-slate-400 mt-2">PNG ou JPG, máx 2MB</p>
            </div>
          </div>
          <div className="space-y-4">
            <Input label="Nome da Empresa" value={companyForm.name} onChange={v => setCompanyForm({ ...companyForm, name: v })} />
            <Input label="CNPJ" value={companyForm.cnpj} onChange={v => setCompanyForm({ ...companyForm, cnpj: v })} />
            <Input label="Endereço" value={companyForm.address} onChange={v => setCompanyForm({ ...companyForm, address: v })} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Telefone" value={companyForm.phone} onChange={v => setCompanyForm({ ...companyForm, phone: v })} />
              <Input label="E-mail" value={companyForm.email} onChange={v => setCompanyForm({ ...companyForm, email: v })} />
            </div>
          </div>
          <button onClick={saveCompany} className="btn-primary w-full py-3">
            Salvar Dados da Empresa
          </button>
        </div>
      </Card>

      <Card title="Perfil do Usuário">
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-center gap-6 mb-6">
            <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center text-slate-400 overflow-hidden border-2 border-slate-200 shrink-0">
              {userForm.photo ? (
                <img src={userForm.photo} alt="Perfil" className="w-full h-full object-cover" />
              ) : (
                <Users size={32} />
              )}
            </div>
            <div className="text-center sm:text-left">
              <label className="bg-black/[0.05] px-4 py-2 rounded-full text-sm font-semibold cursor-pointer hover:bg-black/[0.08] transition-colors inline-block">
                Alterar Foto de Perfil
                <input type="file" className="hidden" accept="image/*" onChange={handlePhotoChange} />
              </label>
              <p className="text-xs text-slate-400 mt-2">PNG ou JPG, máx 2MB</p>
            </div>
          </div>
          <div className="space-y-4">
            <Input label="Nome Completo" value={userForm.name} onChange={v => setUserForm({ ...userForm, name: v })} />
            <Input label="E-mail" value={userForm.email} onChange={v => setUserForm({ ...userForm, email: v })} />
            <Input label="Cargo / Função" value={userForm.role} onChange={v => setUserForm({ ...userForm, role: v })} />
          </div>
          <button onClick={saveProfile} className="btn-primary w-full py-3">
            Salvar Perfil
          </button>
        </div>
      </Card>
    </div>
  );
}

// --- Form Components ---

function Modal({ title, children, onClose, wide = false }: { title: string, children: React.ReactNode, onClose: () => void, wide?: boolean }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-md"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ scale: 0.96, opacity: 0, y: 12 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        className={`bg-white rounded-3xl w-full ${wide ? 'max-w-2xl' : 'max-w-md'} max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-black/[0.04]`}
      >
        <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center shrink-0">
          <h3 className="text-lg font-semibold text-slate-800">{title}</h3>
          <button onClick={onClose} aria-label="Fechar" className="btn-icon hover:bg-slate-100"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto">
          {children}
        </div>
      </motion.div>
    </motion.div>
  );
}

function Input({ label, value, onChange, type = 'text', required = false, placeholder }: { label: string, value: any, onChange: (v: any) => void, type?: string, required?: boolean, placeholder?: string }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-500 mb-1">{label}</label>
      <input
        type={type}
        required={required}
        value={value}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
        className="w-full px-4 py-2 rounded-xl border outline-none transition-all"
      />
    </div>
  );
}

function SupplyForm({ item, onSuccess }: { item: Supply | null, onSuccess: () => void }) {
  const [form, setForm] = useState(item || { name: '', quantity: 0, unit: 'peças', min_stock: 0, initial_quantity: 0 });
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = item ? 'PUT' : 'POST';
    const url = item ? `/api/supplies/${item.id}` : '/api/supplies';
    await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    onSuccess();
  };
  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input label="Nome do Insumo" value={form.name} onChange={v => setForm({ ...form, name: v })} required />
      <div className="grid grid-cols-2 gap-4">
        <Input label="Quantidade" type="number" value={form.quantity} onChange={v => setForm({ ...form, quantity: Number(v) })} required />
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Unidade</label>
          <select 
            value={form.unit} 
            onChange={e => setForm({ ...form, unit: e.target.value })}
            className="w-full px-4 py-2 rounded-xl border outline-none"
          >
            <option value="peças">Peças</option>
            <option value="metros">Metros</option>
            <option value="kg">KG</option>
            <option value="un">Unidades</option>
          </select>
        </div>
      </div>
      <Input label="Estoque Mínimo" type="number" value={form.min_stock} onChange={v => setForm({ ...form, min_stock: Number(v) })} required />
      <button type="submit" className="btn-primary w-full py-3">
        {item ? 'Salvar Alterações' : 'Cadastrar Insumo'}
      </button>
    </form>
  );
}

function ProductForm({ product, onSuccess }: { product: Product | null, onSuccess: () => void }) {
  const [form, setForm] = useState(product || { code: '', name: '', description: '', unit_cost: 0, color: '', photo: '' });
  
  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setForm({ ...form, photo: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = product ? 'PUT' : 'POST';
    const url = product ? `/api/products/${product.id}` : '/api/products';
    await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    onSuccess();
  };
  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100">
        <h4 className="text-xs font-semibold text-slate-500 mb-4 tracking-wider">Mídia do Produto</h4>
        <div className="flex flex-col items-center">
          <label className="relative group cursor-pointer">
            <div className="w-48 h-48 rounded-2xl bg-white border-2 border-dashed border-slate-200 flex flex-col items-center justify-center overflow-hidden group-hover:border-indigo-300 transition-all shadow-sm">
              {form.photo ? (
                <img src={form.photo} alt="Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <div className="text-center p-4">
                  <div className="w-12 h-12 bg-indigo-50 text-indigo-500 rounded-full flex items-center justify-center mx-auto mb-3">
                    <Plus size={24} />
                  </div>
                  <p className="text-sm font-bold text-slate-600">Adicionar Foto</p>
                  <p className="text-[10px] text-slate-400 mt-1">PNG, JPG ou WEBP</p>
                </div>
              )}
            </div>
            <input type="file" className="hidden" accept="image/*" onChange={handlePhotoChange} />
            {form.photo && (
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-2xl">
                <div className="flex gap-2">
                  <div className="p-2 bg-white text-slate-800 rounded-lg shadow-lg">
                    <Settings2 size={16} />
                  </div>
                  <button 
                    type="button"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setForm({...form, photo: ''}); }}
                    className="p-2 bg-rose-500 text-white rounded-lg hover:bg-rose-600 transition-colors shadow-lg"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            )}
          </label>
        </div>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Input label="Código do Produto" value={form.code} onChange={v => setForm({ ...form, code: v })} required />
          <Input label="Cor" value={form.color || ''} onChange={v => setForm({ ...form, color: v })} />
        </div>
        <Input label="Nome do Produto" value={form.name} onChange={v => setForm({ ...form, name: v })} required />
        <Input label="Descrição" value={form.description} onChange={v => setForm({ ...form, description: v })} />
        <Input label="Custo Unitário (R$)" type="number" value={form.unit_cost} onChange={v => setForm({ ...form, unit_cost: Number(v) })} required />
      </div>

      <button type="submit" className="btn-primary w-full py-3">
        {product ? 'Salvar Alterações' : 'Cadastrar Produto'}
      </button>
    </form>
  );
}

function OperationForm({ op, onSuccess }: { op: Operation | null, onSuccess: () => void }) {
  const [form, setForm] = useState(op || { code: '', description: '', status: 'Aguardando' });
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = op ? 'PUT' : 'POST';
    const url = op ? `/api/operations/${op.id}` : '/api/operations';
    await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    onSuccess();
  };
  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Input label="Número da OP" value={form.code} onChange={v => setForm({ ...form, code: v })} required />
      <Input label="Descrição" value={form.description} onChange={v => setForm({ ...form, description: v })} required />
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
        <select 
          value={form.status} 
          onChange={e => setForm({ ...form, status: e.target.value })}
          className="w-full px-4 py-2 rounded-xl border outline-none"
        >
          <option value="Aguardando">Aguardando</option>
          <option value="Em execução">Em execução</option>
          <option value="Finalizado">Finalizado</option>
        </select>
      </div>
      <button type="submit" className="btn-primary w-full py-3">
        {op ? 'Salvar Alterações' : 'Cadastrar OP'}
      </button>
    </form>
  );
}

function TeamForm({ member, onSuccess }: { member: TeamMember | null, onSuccess: () => void }) {
  const [form, setForm] = useState(member || { name: '', role: '', avatar: '' });
  
  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setForm({ ...form, avatar: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = member ? 'PUT' : 'POST';
    const url = member ? `/api/team/${member.id}` : '/api/team';
    await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    onSuccess();
  };
  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-col items-center gap-4 mb-4">
        <div className="w-24 h-24 bg-slate-100 rounded-full flex items-center justify-center overflow-hidden border-2 border-slate-200">
          {form.avatar ? (
            <img src={form.avatar} alt="Preview" className="w-full h-full object-cover" />
          ) : (
            <Users size={40} className="text-slate-300" />
          )}
        </div>
        <label className="cursor-pointer bg-black/[0.05] hover:bg-black/[0.08] text-slate-700 px-4 py-2 rounded-full text-sm font-semibold transition-colors">
          {form.avatar ? 'Trocar Foto' : 'Adicionar Foto'}
          <input type="file" className="hidden" accept="image/*" onChange={handlePhotoChange} />
        </label>
      </div>
      <Input label="Nome Completo" value={form.name} onChange={v => setForm({ ...form, name: v })} required />
      <Input label="Função" value={form.role} onChange={v => setForm({ ...form, role: v })} required />
      <button type="submit" className="btn-primary w-full py-3">
        {member ? 'Salvar Alterações' : 'Cadastrar Membro'}
      </button>
    </form>
  );
}

function BranchForm({ branch, onSuccess }: { branch: Branch | null, onSuccess: () => void }) {
  const [form, setForm] = useState(branch || { name: '', logo_url: '', address: '', manager: '' });

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setForm({ ...form, logo_url: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = branch ? 'PUT' : 'POST';
    const url = branch ? `/api/branches/${branch.id}` : '/api/branches';
    await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    onSuccess();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-col items-center gap-4 mb-4">
        <div className="w-24 h-24 bg-slate-100 rounded-2xl flex items-center justify-center overflow-hidden border-2 border-slate-200">
          {form.logo_url ? (
            <img src={form.logo_url} alt="Preview" className="w-full h-full object-cover" />
          ) : (
            <MapPin size={40} className="text-slate-300" />
          )}
        </div>
        <label className="cursor-pointer bg-black/[0.05] hover:bg-black/[0.08] text-slate-700 px-4 py-2 rounded-full text-sm font-semibold transition-colors">
          {form.logo_url ? 'Trocar Logo' : 'Subir Logo'}
          <input type="file" className="hidden" accept="image/*" onChange={handleLogoChange} />
        </label>
      </div>
      <Input label="Nome da Filial" value={form.name} onChange={v => setForm({ ...form, name: v })} required />
      <Input label="Gerente Responsável" value={form.manager || ''} onChange={v => setForm({ ...form, manager: v })} />
      <Input label="Endereço" value={form.address || ''} onChange={v => setForm({ ...form, address: v })} />
      <button type="submit" className="btn-primary w-full py-3">
        {branch ? 'Salvar Alterações' : 'Cadastrar Filial'}
      </button>
    </form>
  );
}

const selectClassName = "w-full px-4 py-2 rounded-xl border outline-none";
const sectionTitleClassName = "text-sm font-bold text-slate-700 uppercase tracking-wider border-b border-slate-100 pb-2 pt-2";

// Linhas editáveis (grade de tamanhos/cores, aviamentos): rótulo + quantidade.
function GradeRowsEditor({ label, rows, onChange, labelPlaceholder, suggestions }: {
  label: string,
  rows: OrderGradeRow[],
  onChange: (rows: OrderGradeRow[]) => void,
  labelPlaceholder: string,
  suggestions?: string[],
}) {
  const updateRow = (index: number, patch: Partial<OrderGradeRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const listId = suggestions ? `sugestoes-${label.replace(/\W+/g, '-').toLowerCase()}` : undefined;
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-500 mb-1">{label}</label>
      <div className="space-y-2">
        {rows.map((row, index) => (
          <div key={index} className="flex gap-2">
            <input
              value={row.label}
              placeholder={labelPlaceholder}
              list={listId}
              onChange={e => updateRow(index, { label: e.target.value })}
              className="flex-1 min-w-0 px-4 py-2 rounded-xl border outline-none"
            />
            <input
              type="number"
              min={0}
              value={row.quantity || ''}
              placeholder="Qtd"
              onChange={e => updateRow(index, { quantity: Number(e.target.value) || 0 })}
              className="w-24 px-4 py-2 rounded-xl border outline-none"
            />
            <button
              type="button"
              aria-label="Remover linha"
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
              className="p-2 text-slate-400 hover:text-rose-600"
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {suggestions && (
          <datalist id={listId}>
            {suggestions.map(s => <option key={s} value={s} />)}
          </datalist>
        )}
        <button
          type="button"
          onClick={() => onChange([...rows, { label: '', quantity: 0 }])}
          className="btn-ghost btn-xs py-1.5"
        >
          <Plus size={14} /> Adicionar linha
        </button>
      </div>
    </div>
  );
}

// Valores que o produto vinculado preenche automaticamente na OP.
// O produto não tem campo de coleção/linha, então collection não é
// preenchida a partir dele (fica manual, como antes).
const productAutoFill = (product?: Product | null) => ({
  sku: product?.code || '',
  product_description: product?.description || product?.name || '',
});

function OrderForm({ order, products: initialProducts, operations, team, onSuccess, onProductCreated }: {
  order: ProductionOrder | null,
  products: Product[],
  operations: Operation[],
  team: TeamMember[],
  onSuccess: () => void,
  onProductCreated?: (product: Product) => void,
}) {
  // Lista local: produto criado aqui dentro entra na hora no seletor.
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [form, setForm] = useState(() => ({
    code: order?.code || '',
    product_id: order?.product_id || initialProducts[0]?.id || 0,
    quantity: order?.quantity || 0,
    entry_date: order?.entry_date ? String(order.entry_date).split('T')[0] : new Date().toISOString().split('T')[0],
    delivery_date: order?.delivery_date ? String(order.delivery_date).split('T')[0] : '',
    priority: order?.priority || 'Normal',
    status: order?.status || 'Aberta',
    filial: order?.filial || '',
    branch_id: (order?.branch_id ?? null) as number | null,
  }));
  // Details já nasce com SKU/descrição do produto vinculado preenchidos
  // quando estiverem vazios (OP nova ou antiga sem esses campos).
  const [details, setDetails] = useState<OrderDetails>(() => {
    const base = order?.details || {};
    const product = initialProducts.find(p => p.id === (order?.product_id || initialProducts[0]?.id));
    const auto = productAutoFill(product);
    return {
      ...base,
      sku: base.sku || auto.sku,
      product_description: base.product_description || auto.product_description,
    };
  });
  // Últimos valores vindos do preenchimento automático: ao trocar de
  // produto, só atualiza o campo se ele estiver vazio ou ainda for o
  // valor automático anterior — nunca apaga o que foi digitado à mão.
  const [lastAutoFill, setLastAutoFill] = useState(() => {
    const product = initialProducts.find(p => p.id === (order?.product_id || initialProducts[0]?.id));
    return productAutoFill(product);
  });
  const [showNewProduct, setShowNewProduct] = useState(false);
  const [newProduct, setNewProduct] = useState({ code: '', name: '', description: '', color: '', unit_cost: 0 });
  const [savingProduct, setSavingProduct] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  useEffect(() => {
    apiFetch('/api/branches').then(res => res.json()).then(setBranches).catch(() => setBranches([]));
  }, []);

  const setDetail = <K extends keyof OrderDetails>(key: K, value: OrderDetails[K]) =>
    setDetails(prev => ({ ...prev, [key]: value }));

  // Vincula um produto à OP e preenche SKU/descrição a partir dele,
  // respeitando o que o usuário digitou manualmente.
  const linkProduct = (product: Product) => {
    const auto = productAutoFill(product);
    setForm(prev => ({ ...prev, product_id: product.id }));
    setDetails(prev => ({
      ...prev,
      sku: !prev.sku || prev.sku === lastAutoFill.sku ? auto.sku : prev.sku,
      product_description:
        !prev.product_description || prev.product_description === lastAutoFill.product_description
          ? auto.product_description
          : prev.product_description,
    }));
    setLastAutoFill(auto);
  };

  const handleProductSelect = (productId: number) => {
    const product = products.find(p => p.id === productId);
    if (product) {
      linkProduct(product);
    } else {
      setForm(prev => ({ ...prev, product_id: productId }));
    }
  };

  // Cadastra o produto sem sair da OP e já deixa vinculado/selecionado.
  const handleCreateProduct = async () => {
    if (!newProduct.name.trim() || !newProduct.code.trim()) {
      alert('Informe o código e o nome do produto.');
      return;
    }
    setSavingProduct(true);
    try {
      const res = await apiFetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newProduct),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.id) {
        alert('Não foi possível cadastrar o produto. Tente de novo.');
        return;
      }
      const created: Product = { ...newProduct, id: data.id };
      setProducts(prev => [...prev, created]);
      onProductCreated?.(created);
      linkProduct(created);
      setNewProduct({ code: '', name: '', description: '', color: '', unit_cost: 0 });
      setShowNewProduct(false);
    } finally {
      setSavingProduct(false);
    }
  };

  const handleOpSelect = (opCode: string) => {
    setForm({ ...form, code: opCode });
  };

  const sizeGrade = details.size_grade || [];
  const colorGrade = details.color_grade || [];
  const sizeGradeTotal = sizeGrade.reduce((acc, row) => acc + (Number(row.quantity) || 0), 0);
  const colorGradeTotal = colorGrade.reduce((acc, row) => acc + (Number(row.quantity) || 0), 0);

  // Ao montar a grade, preenche a quantidade total só se ela estiver vazia/zero.
  const handleSizeGradeChange = (rows: OrderGradeRow[]) => {
    setDetail('size_grade', rows);
    const total = rows.reduce((acc, row) => acc + (Number(row.quantity) || 0), 0);
    if (total > 0 && !form.quantity) setForm(prev => ({ ...prev, quantity: total }));
  };

  const toggleStep = (step: string) => {
    const steps = details.steps || [];
    setDetail('steps', steps.includes(step) ? steps.filter(s => s !== step) : [...steps, step]);
  };

  const numberOrNull = (v: string) => (v === '' ? null : Number(v));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = order ? 'PUT' : 'POST';
    const url = order ? `/api/orders/${order.id}` : '/api/orders';
    // Remove linhas vazias das grades/aviamentos antes de salvar.
    const cleanRows = (rows?: OrderGradeRow[]) =>
      (rows || []).filter(row => row.label.trim() !== '' || Number(row.quantity) > 0);
    const payload = {
      ...form,
      details: {
        ...details,
        size_grade: cleanRows(details.size_grade),
        color_grade: cleanRows(details.color_grade),
        trims: cleanRows(details.trims),
      },
    };
    await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    onSuccess();
  };

  // Status/prioridade legados aparecem no select para OPs antigas não perderem o valor.
  const statusOptions = ORDER_STATUS_OPTIONS.includes(form.status)
    ? ORDER_STATUS_OPTIONS
    : [form.status, ...ORDER_STATUS_OPTIONS];
  const priorityOptions = ORDER_PRIORITY_OPTIONS.includes(form.priority)
    ? ORDER_PRIORITY_OPTIONS
    : [form.priority, ...ORDER_PRIORITY_OPTIONS];

  // Responsável vem dos colaboradores cadastrados (Equipe). OP antiga com
  // responsável em texto livre fora da equipe mantém o valor como opção
  // extra, para não perder o dado ao salvar sem tocar no campo.
  const responsibleMember =
    team.find(member => member.id === details.responsible_id) ||
    team.find(member => member.name === details.responsible);
  const legacyResponsible =
    details.responsible && !responsibleMember ? details.responsible : '';
  const responsibleSelectValue = responsibleMember
    ? String(responsibleMember.id)
    : legacyResponsible
      ? '__legacy__'
      : '';

  const handleResponsibleSelect = (value: string) => {
    if (value === '__legacy__') return; // mantém o texto livre atual
    const member = team.find(m => String(m.id) === value);
    setDetails(prev => ({
      ...prev,
      responsible: member ? member.name : '',
      responsible_id: member ? member.id : null,
    }));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <h4 className={sectionTitleClassName}>Identificação</h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input label="Número da OP" value={form.code} placeholder="OP-2026-0142" onChange={v => setForm({ ...form, code: v })} required />
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Chamar OP Cadastrada</label>
          <select
            onChange={e => handleOpSelect(e.target.value)}
            className={selectClassName}
            value={operations.find(op => op.code === form.code)?.code || ''}
          >
            <option value="">Selecionar OP Cadastrada</option>
            {operations.map(op => (
              <option key={op.id} value={op.code}>
                {op.code} - {op.description}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Input label="Data de Abertura" type="date" value={form.entry_date} onChange={v => setForm({ ...form, entry_date: v })} required />
        <Input label="Data de Entrega Prevista" type="date" value={form.delivery_date} onChange={v => setForm({ ...form, delivery_date: v })} required />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
          <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })} className={selectClassName}>
            {statusOptions.map(status => <option key={status} value={status}>{status}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Prioridade</label>
          <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })} className={selectClassName}>
            {priorityOptions.map(priority => <option key={priority} value={priority}>{priority}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Tipo de Produção</label>
          <select
            value={details.production_type || ''}
            onChange={e => setDetail('production_type', e.target.value)}
            className={selectClassName}
          >
            <option value="">Selecionar tipo</option>
            {PRODUCTION_TYPE_OPTIONS.map(type => <option key={type} value={type}>{type}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Responsável pela OP</label>
          <select
            value={responsibleSelectValue}
            onChange={e => handleResponsibleSelect(e.target.value)}
            className={selectClassName}
          >
            <option value="">Selecione o responsável</option>
            {legacyResponsible && (
              <option value="__legacy__">{legacyResponsible} (atual)</option>
            )}
            {team.map(member => (
              <option key={member.id} value={member.id}>
                {member.role ? `${member.name} — ${member.role}` : member.name}
              </option>
            ))}
          </select>
          {team.length === 0 && (
            <p className="text-xs text-slate-500 mt-1.5">Cadastre colaboradores em Equipe para selecionar o responsável.</p>
          )}
        </div>
      </div>
      {branches.length > 0 ? (
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Filial</label>
          <select
            value={form.branch_id || ''}
            onChange={e => {
              const id = e.target.value ? Number(e.target.value) : null;
              const branch = branches.find(b => b.id === id);
              setForm({ ...form, branch_id: id, filial: branch ? branch.name : '' });
            }}
            className={selectClassName}
          >
            <option value="">Sem Filial Especificada</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      ) : (
        <Input label="Filial" value={form.filial || ''} onChange={v => setForm({ ...form, filial: v })} />
      )}

      <h4 className={sectionTitleClassName}>Produto e Grade</h4>
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Produto Vinculado</label>
        <div className="flex gap-2">
          <select
            required
            value={form.product_id}
            onChange={e => handleProductSelect(Number(e.target.value))}
            className={`${selectClassName} flex-1 min-w-0`}
          >
            <option value="">Selecionar Produto</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.code ? `${p.code} - ` : ''}{p.name}</option>)}
          </select>
          <button
            type="button"
            onClick={() => setShowNewProduct(v => !v)}
            className="btn-secondary btn-sm shrink-0"
          >
            <Plus size={16} /> Novo produto
          </button>
        </div>
        {form.product_id > 0 && (
          <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1.5">
            <Package size={12} className="text-indigo-500" />
            Vinculado: <strong>{products.find(p => p.id === form.product_id)?.name || order?.product_name || ''}</strong>
            {' '}— SKU e descrição são preenchidos a partir do produto.
          </p>
        )}
      </div>
      {showNewProduct && (
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4 space-y-4">
          <p className="text-sm font-bold text-slate-800">Cadastrar produto e vincular a esta OP</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Código do Produto" value={newProduct.code} placeholder="Ex.: CAM-001" onChange={v => setNewProduct({ ...newProduct, code: v })} />
            <Input label="Cor" value={newProduct.color} onChange={v => setNewProduct({ ...newProduct, color: v })} />
          </div>
          <Input label="Nome do Produto" value={newProduct.name} placeholder="Ex.: camiseta gola careca" onChange={v => setNewProduct({ ...newProduct, name: v })} />
          <Input label="Descrição" value={newProduct.description} onChange={v => setNewProduct({ ...newProduct, description: v })} />
          <Input label="Custo Unitário (R$)" type="number" value={newProduct.unit_cost} onChange={v => setNewProduct({ ...newProduct, unit_cost: Number(v) })} />
          <div className="flex gap-2">
            <button type="button" disabled={savingProduct} onClick={handleCreateProduct} className="btn-primary btn-sm">
              <Plus size={16} /> {savingProduct ? 'Cadastrando...' : 'Cadastrar e vincular'}
            </button>
            <button type="button" onClick={() => setShowNewProduct(false)} className="btn-secondary btn-sm">
              Cancelar
            </button>
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input label="Referência / SKU" value={details.sku || ''} placeholder="Código base do modelo" onChange={v => setDetail('sku', v)} />
        <Input label="Descrição do Produto" value={details.product_description || ''} placeholder="Ex.: camiseta gola careca" onChange={v => setDetail('product_description', v)} />
        <Input label="Coleção / Linha" value={details.collection || ''} placeholder="Verão, inverno, básico, fitness..." onChange={v => setDetail('collection', v)} />
        <Input label="Ficha Técnica Vinculada" value={details.tech_sheet || ''} placeholder="Código da ficha de modelagem" onChange={v => setDetail('tech_sheet', v)} />
      </div>
      <GradeRowsEditor
        label="Grade de Tamanhos"
        rows={sizeGrade}
        onChange={handleSizeGradeChange}
        labelPlaceholder="Tamanho (PP, P, M, G, GG ou numeração)"
        suggestions={SIZE_SUGGESTIONS}
      />
      <GradeRowsEditor
        label="Grade de Cores / Estampas"
        rows={colorGrade}
        onChange={rows => setDetail('color_grade', rows)}
        labelPlaceholder="Cor ou estampa"
      />
      {(sizeGradeTotal > 0 || colorGradeTotal > 0) && (
        <p className="text-xs text-slate-500">
          Soma da grade: {sizeGradeTotal > 0 && <>tamanhos <strong>{sizeGradeTotal}</strong> peças</>}
          {sizeGradeTotal > 0 && colorGradeTotal > 0 && ' • '}
          {colorGradeTotal > 0 && <>cores/estampas <strong>{colorGradeTotal}</strong> peças</>}
        </p>
      )}
      <Input label="Quantidade Total" type="number" value={form.quantity} onChange={v => setForm({ ...form, quantity: Number(v) })} required />

      <h4 className={sectionTitleClassName}>Materiais (Tecidos e Aviamentos)</h4>
      <div>
        <p className="text-xs font-semibold text-slate-500 mb-2">Tecido Principal</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Input label="Código" value={details.main_fabric?.code || ''} onChange={v => setDetail('main_fabric', { ...details.main_fabric, code: v })} />
          <Input label="Cor" value={details.main_fabric?.color || ''} onChange={v => setDetail('main_fabric', { ...details.main_fabric, color: v })} />
          <Input label="Rolo / Lote" value={details.main_fabric?.lot || ''} onChange={v => setDetail('main_fabric', { ...details.main_fabric, lot: v })} />
          <Input label="Consumo Previsto" value={details.main_fabric?.consumption || ''} placeholder="Ex.: 120 m" onChange={v => setDetail('main_fabric', { ...details.main_fabric, consumption: v })} />
        </div>
      </div>
      <div>
        <p className="text-xs font-semibold text-slate-500 mb-2">Tecido Secundário</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Input label="Código" value={details.secondary_fabric?.code || ''} onChange={v => setDetail('secondary_fabric', { ...details.secondary_fabric, code: v })} />
          <Input label="Cor" value={details.secondary_fabric?.color || ''} onChange={v => setDetail('secondary_fabric', { ...details.secondary_fabric, color: v })} />
          <Input label="Rolo / Lote" value={details.secondary_fabric?.lot || ''} onChange={v => setDetail('secondary_fabric', { ...details.secondary_fabric, lot: v })} />
          <Input label="Consumo Previsto" value={details.secondary_fabric?.consumption || ''} placeholder="Ex.: 30 m" onChange={v => setDetail('secondary_fabric', { ...details.secondary_fabric, consumption: v })} />
        </div>
      </div>
      <GradeRowsEditor
        label="Aviamentos (quantidade prevista)"
        rows={details.trims || []}
        onChange={rows => setDetail('trims', rows)}
        labelPlaceholder="Linha, zíper, botão, etiqueta, elástico, entretela..."
      />
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Status de Suprimentos</label>
        <select
          value={details.supplies_status || ''}
          onChange={e => setDetail('supplies_status', e.target.value)}
          className={selectClassName}
        >
          <option value="">Selecionar status</option>
          {SUPPLIES_STATUS_OPTIONS.map(status => <option key={status} value={status}>{status}</option>)}
        </select>
      </div>

      <h4 className={sectionTitleClassName}>Etapas, Custos e Execução</h4>
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-2">Roteiro / Etapas</label>
        <div className="flex flex-wrap gap-2">
          {ORDER_STEP_OPTIONS.map(step => {
            const checked = (details.steps || []).includes(step);
            return (
              <label
                key={step}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl border cursor-pointer text-sm transition-colors ${checked ? 'border-indigo-300 bg-indigo-50 text-indigo-700 font-semibold' : 'border-slate-200 text-slate-600 hover:border-indigo-200'}`}
              >
                <input type="checkbox" checked={checked} onChange={() => toggleStep(step)} className="accent-indigo-600" />
                {step}
              </label>
            );
          })}
        </div>
      </div>
      <Input
        label="Facção / Setor Interno"
        value={details.workshop || ''}
        placeholder="Onde cada etapa será feita / nome da facção ou setor"
        onChange={v => setDetail('workshop', v)}
      />
      <div className="grid grid-cols-2 gap-4">
        <Input label="Custo Estimado (R$)" type="number" value={details.estimated_cost ?? ''} onChange={v => setDetail('estimated_cost', numberOrNull(v))} />
        <Input label="Custo Real (R$)" type="number" value={details.actual_cost ?? ''} onChange={v => setDetail('actual_cost', numberOrNull(v))} />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Input label="Qtd. Produzida" type="number" value={details.produced_quantity ?? ''} onChange={v => setDetail('produced_quantity', numberOrNull(v))} />
        <Input label="Qtd. Aprovada" type="number" value={details.approved_quantity ?? ''} onChange={v => setDetail('approved_quantity', numberOrNull(v))} />
        <Input label="Refugo / 2ª Linha" type="number" value={details.waste_quantity ?? ''} onChange={v => setDetail('waste_quantity', numberOrNull(v))} />
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Observações Gerais</label>
        <textarea
          value={details.notes || ''}
          placeholder="Instruções especiais de lavagem, embalagem ou restrições do lote"
          onChange={e => setDetail('notes', e.target.value)}
          rows={3}
          className="w-full px-4 py-2 rounded-xl border outline-none transition-all"
        />
      </div>
      <button type="submit" className="btn-primary w-full py-3">
        {order ? 'Salvar Alterações' : 'Criar Ordem de Produção'}
      </button>
    </form>
  );
}

function LogForm({ log, orders, team, operations, onSuccess }: { log: ProductionLog | null, orders: ProductionOrder[], team: TeamMember[], operations: Operation[], onSuccess: () => void }) {
  const [form, setForm] = useState(log || { 
    order_id: orders[0]?.id || 0,
    operator_id: team[0]?.id || 0,
    operation_id: operations[0]?.id || 0,
    status: 'Aguardando',
    start_time: new Date().toISOString(),
    end_time: ''
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const method = log ? 'PUT' : 'POST';
    const url = log ? `/api/production-logs/${log.id}` : '/api/production-logs';
    await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    onSuccess();
  };

  const handleDelete = async () => {
    if (!log) return;
    if (confirm('Tem certeza que deseja excluir este apontamento?')) {
      await apiFetch(`/api/production-logs/${log.id}`, { method: 'DELETE' });
      onSuccess();
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Ordem de Produção</label>
        <select 
          required
          value={form.order_id}
          onChange={e => setForm({ ...form, order_id: Number(e.target.value) })}
          className="w-full px-4 py-2 rounded-xl border outline-none"
        >
          {orders.map(o => <option key={o.id} value={o.id}>#{o.code || o.id} - {o.product_name}</option>)}
        </select>
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Operador</label>
        <select 
          required
          value={form.operator_id}
          onChange={e => setForm({ ...form, operator_id: Number(e.target.value) })}
          className="w-full px-4 py-2 rounded-xl border outline-none"
        >
          {team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Operação</label>
        <select 
          required
          value={form.operation_id}
          onChange={e => setForm({ ...form, operation_id: Number(e.target.value) })}
          className="w-full px-4 py-2 rounded-xl border outline-none"
        >
          {operations.map(o => <option key={o.id} value={o.id}>{o.description}</option>)}
        </select>
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-500 mb-1">Status</label>
        <select 
          value={form.status}
          onChange={e => setForm({ ...form, status: e.target.value })}
          className="w-full px-4 py-2 rounded-xl border outline-none"
        >
          <option value="Aguardando">Aguardando</option>
          <option value="Em Produção">Em Produção</option>
          <option value="Finalizado">Finalizado</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Input label="Início" type="datetime-local" value={form.start_time ? new Date(form.start_time).toISOString().slice(0, 16) : ''} onChange={v => setForm({ ...form, start_time: new Date(v).toISOString() })} />
        <Input label="Fim" type="datetime-local" value={form.end_time ? new Date(form.end_time).toISOString().slice(0, 16) : ''} onChange={v => setForm({ ...form, end_time: v ? new Date(v).toISOString() : '' })} />
      </div>
      <div className="flex gap-4 pt-4">
        {log && (
          <button 
            type="button" 
            onClick={handleDelete}
            className="btn-danger-outline px-6 py-3"
          >
            Excluir
          </button>
        )}
        <button type="submit" className="btn-primary flex-1 py-3">
          {log ? 'Salvar Alterações' : 'Criar Apontamento'}
        </button>
      </div>
    </form>
  );
}
