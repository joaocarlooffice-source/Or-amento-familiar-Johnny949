import { AppProvider, useApp } from './store/AppContext';
import type { TxType } from './types';
import { useGithubSync } from './lib/github-sync-contract';
import { AppShell } from './components/layout/AppShell';
import { Modal } from './components/ui/Modal';
import { Toasts } from './components/ui/Toasts';
import { TransactionForm } from './components/transactions/TransactionForm';
import { DeleteTxModal } from './components/transactions/DeleteTxModal';
import { GitHubSetupForm } from './components/GitHubSetupForm';
import { GitHubConflictModal } from './components/GitHubConflictModal';
import { Dashboard } from './pages/Dashboard';
import { Receitas } from './pages/Receitas';
import { Despesas } from './pages/Despesas';
import { Grade } from './pages/Grade';
import { Lancamentos } from './pages/Lancamentos';
import { Cartoes } from './pages/Cartoes';
import { Metas } from './pages/Metas';
import { Graficos } from './pages/Graficos';
import { Contas } from './pages/Contas';
import { Categorias } from './pages/Categorias';
import { Calendario } from './pages/Calendario';
import { Config } from './pages/Config';
import { Fechamento } from './pages/Fechamento';

function CurrentPage() {
  const { page } = useApp();
  switch (page) {
    case 'receitas':
      return <Receitas />;
    case 'despesas':
      return <Despesas />;
    case 'grade':
      return <Grade />;
    case 'lancamentos':
      return <Lancamentos />;
    case 'cartoes':
      return <Cartoes />;
    case 'metas':
      return <Metas />;
    case 'graficos':
      return <Graficos />;
    case 'contas':
      return <Contas />;
    case 'categorias':
      return <Categorias />;
    case 'calendario':
      return <Calendario />;
    case 'fechamento':
      return <Fechamento />;
    case 'config':
      return <Config />;
    case 'dashboard':
    default:
      return <Dashboard />;
  }
}

/**
 * Título do modal de lançamento rápido, derivado do preset do menu do "+":
 * com cartão → "Nova compra no cartão"; senão pelo tipo pedido.
 * Decisão documentada: o título é do preset inicial e NÃO acompanha uma
 * troca de tipo feita dentro do formulário (o tipo pode mudar no seletor
 * de Tipo sem que o título mude). Manter o título do preset inicial é
 * aceitável — o formulário deixa claro o tipo ativo pelo seletor.
 */
function quickAddTitle(preset: { defaultType?: TxType; defaultCardId?: string } | null): string {
  if (preset?.defaultCardId) return 'Nova compra no cartão';
  if (preset?.defaultType === 'receita') return 'Nova receita';
  if (preset?.defaultType === 'transferencia') return 'Nova transferência';
  return 'Nova despesa';
}

function TransactionModals() {
  const { quickOpen, setQuickOpen, quickPreset, editingTx, setEditingTx, interfaceMode } = useApp();
  const simples = interfaceMode === 'simples';
  return (
    <>
      <Modal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        title={quickAddTitle(quickPreset)}
      >
        <TransactionForm
          key={`${quickPreset?.defaultType ?? ''}|${quickPreset?.defaultCardId ?? ''}`}
          defaultType={quickPreset?.defaultType}
          defaultCardId={quickPreset?.defaultCardId}
          simple={simples}
          onDone={() => setQuickOpen(false)}
        />
      </Modal>
      <Modal
        open={editingTx !== null}
        onClose={() => setEditingTx(null)}
        title="Editar lançamento"
      >
        {editingTx && (
          <TransactionForm initial={editingTx} simple={simples} onDone={() => setEditingTx(null)} />
        )}
      </Modal>
    </>
  );
}

function GithubModals() {
  const { showGithubSetup, setShowGithubSetup, dismissGithubSetup } = useGithubSync();

  const dismiss = () => {
    setShowGithubSetup(false);
    dismissGithubSetup?.();
  };

  return (
    <>
      {/* Primeiro acesso: conectar ao GitHub para sincronizar */}
      <Modal
        open={showGithubSetup}
        onClose={dismiss}
        title="Conectar ao GitHub para sincronizar"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-300">
            O app funciona offline sem isso. Conectar faz os aparelhos do casal verem o mesmo orçamento: os dados ficam
            num arquivo do seu repositório privado no GitHub e sincronizam sozinhos.
          </p>
          <GitHubSetupForm
            mode="modal"
            onConnected={dismiss}
            onDismiss={dismiss}
          />
        </div>
      </Modal>
      {/* Conflito entre a versão local e a da nuvem */}
      <GitHubConflictModal />
    </>
  );
}

function Shell() {
  return (
    <AppShell>
      <CurrentPage />
      <TransactionModals />
      <GithubModals />
      <DeleteTxModal />
      <Toasts />
    </AppShell>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
