// ── Formulário de conexão com o GitHub (reutilizável) ─────────────────────
// Usado tanto na seção "Conexão com GitHub" de Configurações quanto no
// modal de primeiro acesso (App.tsx). O token NUNCA é exibido depois de
// salvo: o campo fica vazio e só mostra "token configurado" quando já
// existe um. Para salvar/trocar, é preciso digitar o token novamente.

import { useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, Loader2, PlugZap, Save, Unlink } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { useGithubSync } from '../lib/github-sync-contract';
import type { GithubConfigShare } from '../lib/github-config-share';

const inputCls =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm outline-none transition focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const labelCls = 'mb-1 block text-xs font-medium text-slate-500 dark:text-zinc-400';

const btnPrimary =
  'inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-60';

const btnOutline =
  'inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 disabled:opacity-60';

export interface GithubSetupFormState {
  owner: string;
  repo: string;
  branch: string;
  token: string;
  showToken: boolean;
  setOwner: (v: string) => void;
  setRepo: (v: string) => void;
  setBranch: (v: string) => void;
  setToken: (v: string) => void;
  setShowToken: (v: boolean) => void;
  /** Preenche owner/repo/branch (e token, se vier) a partir de um link/JSON colado. */
  applyConfig: (cfg: GithubConfigShare) => void;
}

export function useGithubSetupForm(initial?: Partial<GithubConfigShare>): GithubSetupFormState {
  const [owner, setOwner] = useState(initial?.owner ?? '');
  const [repo, setRepo] = useState(initial?.repo ?? '');
  const [branch, setBranch] = useState(initial?.branch ?? 'main');
  const [token, setToken] = useState(initial?.token ?? '');
  const [showToken, setShowToken] = useState(false);

  const applyConfig = (cfg: GithubConfigShare) => {
    setOwner(cfg.owner);
    setRepo(cfg.repo);
    setBranch(cfg.branch || 'main');
    if (cfg.token) setToken(cfg.token);
  };

  return {
    owner, repo, branch, token, showToken,
    setOwner, setRepo, setBranch, setToken, setShowToken,
    applyConfig,
  };
}

export function GitHubSetupForm({
  form: externalForm,
  mode,
  onConnected,
  onDismiss,
}: {
  /** Estado do formulário. Se omitido, o componente cria o próprio. */
  form?: GithubSetupFormState;
  /** 'modal': primeiro acesso · 'config': seção de Configurações */
  mode: 'modal' | 'config';
  /** Chamado após conectar com sucesso. */
  onConnected?: () => void;
  /** Modal: botão "Usar só neste aparelho por enquanto". */
  onDismiss?: () => void;
}) {
  const internalForm = useGithubSetupForm();
  const form = externalForm ?? internalForm;
  const { toast } = useApp();
  const { githubConfig, saveGithubConfig, clearGithubConfig, syncNow } = useGithubSync();
  const [busy, setBusy] = useState(false);

  const { owner, repo, branch, token, showToken } = form;
  const hasToken = githubConfig?.hasToken ?? false;

  const readFields = () => {
    if (!owner.trim() || !repo.trim()) {
      toast({ title: 'Informe o usuário e o nome do repositório', kind: 'error' });
      return null;
    }
    if (!token.trim()) {
      toast({
        title: 'Digite o token (PAT) do GitHub',
        description: hasToken
          ? 'Para confirmar a alteração, digite o token novamente — o token salvo nunca é exibido.'
          : 'O token é criado no GitHub (veja os passos abaixo).',
        kind: 'error',
      });
      return null;
    }
    return { owner: owner.trim(), repo: repo.trim(), branch: branch.trim() || 'main', token: token.trim() };
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const cfg = readFields();
    if (!cfg) return;
    setBusy(true);
    const res = await saveGithubConfig(cfg);
    setBusy(false);
    if (!res.ok) {
      toast({
        title: 'Não foi possível conectar ao GitHub',
        description: res.error ?? 'Verifique o usuário, o repositório e o token.',
        kind: 'error',
      });
      return;
    }
    form.setToken('');
    if (res.isPrivate === false) {
      toast({
        title: 'Conectado — mas o repositório é PÚBLICO',
        description: 'Torne-o privado em GitHub → Settings → Danger Zone → Change visibility.',
        kind: 'error',
      });
    } else {
      toast({ title: 'GitHub conectado', description: `${cfg.owner}/${cfg.repo}`, kind: 'success' });
    }
    void syncNow();
    onConnected?.();
  };

  const handleTest = async () => {
    const cfg = readFields();
    if (!cfg) return;
    setBusy(true);
    const res = await saveGithubConfig(cfg);
    setBusy(false);
    if (!res.ok) {
      toast({
        title: 'Teste falhou',
        description: res.error ?? 'Verifique o usuário, o repositório e o token.',
        kind: 'error',
      });
      return;
    }
    form.setToken('');
    toast({
      title: res.isPrivate === false ? 'Conexão OK — repositório PÚBLICO' : 'Conexão com o GitHub OK',
      description:
        res.isPrivate === false
          ? 'Torne-o privado em GitHub → Settings → Danger Zone → Change visibility.'
          : `${cfg.owner}/${cfg.repo} · branch ${cfg.branch}`,
      kind: res.isPrivate === false ? 'error' : 'success',
    });
  };

  const handleDisconnect = () => {
    if (!window.confirm('Desconectar o GitHub? O token será apagado deste aparelho e a sincronização para.')) return;
    clearGithubConfig();
    form.setToken('');
    toast({ title: 'GitHub desconectado', description: 'O token foi apagado deste aparelho.', kind: 'success' });
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={labelCls}>Usuário do GitHub (owner)</span>
          <input
            type="text"
            value={owner}
            onChange={(e) => form.setOwner(e.target.value)}
            placeholder="Ex.: joaocarlooffice-source"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={inputCls}
          />
        </label>
        <label className="block">
          <span className={labelCls}>Nome do repositório</span>
          <input
            type="text"
            value={repo}
            onChange={(e) => form.setRepo(e.target.value)}
            placeholder="Ex.: orcamento-familiar-dados"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={inputCls}
          />
        </label>
      </div>
      <label className="block max-w-sm">
        <span className={labelCls}>Branch (opcional — padrão: main)</span>
        <input
          type="text"
          value={branch}
          onChange={(e) => form.setBranch(e.target.value)}
          placeholder="main"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={inputCls}
        />
      </label>
      <label className="block">
        <span className={labelCls}>
          Token de acesso (PAT) {hasToken && <span className="text-emerald-600 dark:text-emerald-400">· token configurado ••••••••</span>}
        </span>
        <span className="relative block">
          <input
            type={showToken ? 'text' : 'password'}
            value={token}
            onChange={(e) => form.setToken(e.target.value)}
            placeholder={hasToken ? 'Digite um novo token para trocar' : 'ghp_… ou github_pat_…'}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            className={`${inputCls} pr-11`}
          />
          <button
            type="button"
            onClick={() => form.setShowToken(!showToken)}
            aria-label={showToken ? 'Ocultar token' : 'Mostrar token'}
            title={showToken ? 'Ocultar token' : 'Mostrar token'}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
          >
            {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </span>
      </label>

      <details className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm dark:bg-zinc-800/60">
        <summary className="cursor-pointer font-medium text-slate-700 dark:text-zinc-200">
          Como criar o token (PAT) no GitHub
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5 leading-relaxed text-slate-600 dark:text-zinc-300">
          <li>
            No GitHub, abra <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong>.
          </li>
          <li>Clique em <strong>Generate new token</strong> e escolha <strong>só este repositório</strong>.</li>
          <li>
            Em <strong>Repository permissions</strong>, deixe <strong>Contents: Read and Write</strong> (é o único
            acesso que o app precisa).
          </li>
          <li>Copie o token gerado e cole no campo acima.</li>
        </ol>
        <p className="mt-2 leading-relaxed text-amber-700 dark:text-amber-300">
          O token dá acesso de escrita ao repositório — guarde-o como uma senha e revogue-o no GitHub se ele vazar.
          Ele fica guardado só neste aparelho, nunca sai dele em texto claro, e nunca é exibido depois de salvo.
        </p>
      </details>

      {hasToken && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4" /> Token configurado neste aparelho (••••••••). Para trocar, digite o novo
          token e salve.
        </p>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        {mode === 'config' && (
          <button type="button" onClick={() => void handleTest()} disabled={busy} className={btnOutline}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlugZap className="h-4 w-4" />} Testar conexão
          </button>
        )}
        <button type="submit" disabled={busy} className={btnPrimary}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {mode === 'modal' ? 'Conectar e sincronizar' : 'Salvar'}
        </button>
        {mode === 'config' && githubConfig && (
          <button type="button" onClick={handleDisconnect} disabled={busy} className={btnOutline}>
            <Unlink className="h-4 w-4" /> Desconectar
          </button>
        )}
        {mode === 'modal' && onDismiss && (
          <button type="button" onClick={onDismiss} className={btnOutline}>
            Usar só neste aparelho por enquanto
          </button>
        )}
      </div>
    </form>
  );
}
