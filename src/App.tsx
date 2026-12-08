import { AppProvider, useApp } from './store/AppContext';
import { useGithubSync } from './lib/github-sync-contract';
import { AppShell } from './components/layout/AppShell';
import { Modal } from './components/ui/Modal';
import { Toasts } from './components/ui/Toasts';
import { TransactionForm } from './components/transactions/TransactionForm';
import { GitHubSetupForm } from './components/GitHubSetupForm';
import { GitHubConflictModal } from './components/GitHubConflictModal';
import { Dashboard } from './pages/Dashboard';
import { Grade } from './pages/Grade';
import { Lancamentos } from './pages/Lancamentos';
import { Cartoes } from './pages/Cartoes';
import { Metas } from './pages/Metas';
import { Config } from './pages/Config';

function CurrentPage() {
  const { page } = useApp();
  switch (page) {
    case 'grade':
      return <Grade />;
    case 'lancamentos':
      return <Lancamentos />;
    case 'cartoes':
      return <Cartoes />;
    case 'metas':
      return <Metas />;
    case 'config':
      return <Config />;
    case 'dashboard':
    default:
      return <Dashboard />;
  }
}

function TransactionModals() {
  const { quickOpen, setQuickOpen, quickPreset, editingTx, setEditingTx } = useApp();
  return (
    <>
      <Modal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        title="Novo lançamento"
      >
        <TransactionForm
          key={`${quickPreset?.defaultType ?? ''}|${quickPreset?.defaultCardId ?? ''}`}
          defaultType={quickPreset?.defaultType}
          defaultCardId={quickPreset?.defaultCardId}
          onDone={() => setQuickOpen(false)}
        />
      </Modal>
      <Modal
        open={editingTx !== null}
        onClose={() => setEditingTx(null)}
        title="Editar lançamento"
      >
        {editingTx && (
          <TransactionForm initial={editingTx} onDone={() => setEditingTx(null)} />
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
