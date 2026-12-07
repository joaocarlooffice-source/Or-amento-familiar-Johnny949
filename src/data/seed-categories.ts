import type { Category } from '../types';

// Categorias iniciais EDITÁVEIS — sem nenhum valor financeiro.
// O usuário pode renomear, excluir e adicionar outras.
export const SEED_CATEGORIES: Omit<Category, 'id'>[] = [
  // ── Receitas ──
  { name: 'Minha Renda', kind: 'receita', color: '#10b981', icon: 'Wallet' },
  { name: 'Renda do Cônjuge', kind: 'receita', color: '#059669', icon: 'Wallet' },
  { name: 'Outras Receitas', kind: 'receita', color: '#34d399', icon: 'PlusCircle' },
  // ── Despesas fixas ──
  { name: 'Aluguel', kind: 'fixa', color: '#6366f1', icon: 'Home' },
  { name: 'Água', kind: 'fixa', color: '#0ea5e9', icon: 'Droplets' },
  { name: 'Energia', kind: 'fixa', color: '#f59e0b', icon: 'Zap' },
  { name: 'Telefone', kind: 'fixa', color: '#8b5cf6', icon: 'Phone' },
  { name: 'Internet', kind: 'fixa', color: '#06b6d4', icon: 'Wifi' },
  { name: 'Transporte', kind: 'fixa', color: '#f97316', icon: 'Car' },
  { name: 'Combustível', kind: 'fixa', color: '#ef4444', icon: 'Fuel' },
  { name: 'Seguro', kind: 'fixa', color: '#64748b', icon: 'ShieldCheck' },
  { name: 'IPVA / Licenciamento', kind: 'fixa', color: '#64748b', icon: 'FileText' },
  { name: 'Educação', kind: 'fixa', color: '#a855f7', icon: 'GraduationCap' },
  { name: 'Outros Fixos', kind: 'fixa', color: '#94a3b8', icon: 'MoreHorizontal' },
  // ── Cartões ──
  { name: 'Cartão de Crédito', kind: 'cartao', color: '#ec4899', icon: 'CreditCard' },
  // ── Eventuais ──
  { name: 'Financiamento / Parcelas', kind: 'eventual', color: '#f43f5e', icon: 'Landmark' },
  { name: 'Viagem', kind: 'eventual', color: '#14b8a6', icon: 'Plane' },
  { name: 'Impostos (IR / IPTU)', kind: 'eventual', color: '#eab308', icon: 'Receipt' },
  { name: 'Imprevistos', kind: 'eventual', color: '#f97316', icon: 'AlertTriangle' },
  { name: 'Outros Eventuais', kind: 'eventual', color: '#94a3b8', icon: 'Sparkles' },
];

export const OWNER_LABELS: Record<string, string> = {
  eu: 'Meu',
  conjuge: 'Cônjuge',
  casal: 'Casal',
};

export const CATEGORY_COLORS = [
  '#10b981', '#059669', '#34d399', '#6366f1', '#0ea5e9', '#f59e0b',
  '#8b5cf6', '#06b6d4', '#f97316', '#ef4444', '#64748b', '#a855f7',
  '#ec4899', '#f43f5e', '#14b8a6', '#eab308', '#94a3b8', '#22c55e',
];
