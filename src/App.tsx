import { AppProvider, useApp } from './store/AppContext';
import { AppShell } from './components/layout/AppShell';
import { Modal } from './components/ui/Modal';
import { Toasts } from './components/ui/Toasts';
import { TransactionForm } from './components/transactions/TransactionForm';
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
  const { quickOpen, setQuickOpen, editingTx, setEditingTx } = useApp();
  return (
    <>
      <Modal
        open={quickOpen}
        onClose={() => setQuickOpen(false)}
        title="Novo lançamento"
      >
        <TransactionForm onDone={() => setQuickOpen(false)} />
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

function Shell() {
  return (
    <AppShell>
      <CurrentPage />
      <TransactionModals />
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
