// ── Compartilhar a configuração do GitHub com o 2º celular ───────────────
// Gera / lê o link de configuração que leva owner, repo, branch e,
// OPCIONALMENTE, o token (só quando o usuário ligar o toggle — o link
// com token dá acesso de escrita ao repositório, então só vai por canal
// privado). O token NUNCA é lido de volta do aparelho: ele só entra no
// link quando foi digitado no formulário nesta sessão.
// Formatos aceitos na leitura:
//   - link: orcamento-familiar://github-config?owner=..&repo=..&branch=..[&token=..]
//   - JSON: {"owner":"..","repo":"..","branch":"..","token":".."} (token opcional)
//   - curto: owner/repo  (branch vira "main"; aceita também "owner/repo@branch")

export interface GithubConfigShare {
  owner: string;
  repo: string;
  branch: string;
  token?: string;
}

export const GITHUB_CONFIG_SCHEME = 'orcamento-familiar://github-config';

/** Copia texto com navigator.clipboard e fallback para textarea (iOS antigo / HTTP). */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function buildConfigLink(config: GithubConfigShare, includeToken: boolean): string {
  const params = new URLSearchParams();
  params.set('owner', config.owner.trim());
  params.set('repo', config.repo.trim());
  params.set('branch', config.branch.trim() || 'main');
  if (includeToken && config.token && config.token.trim()) {
    params.set('token', config.token.trim());
  }
  return `${GITHUB_CONFIG_SCHEME}?${params.toString()}`;
}

/** Tenta ler a configuração de um texto colado. Lança Error em PT-BR se inválido. */
export function parseConfigLink(raw: string): GithubConfigShare {
  const text = raw.trim();
  if (!text) throw new Error('Cole o link, o JSON ou o "usuário/repositório" da configuração.');

  // 1) Link orcamento-familiar://github-config?owner=..&repo=..&branch=..[&token=..]
  if (text.startsWith(GITHUB_CONFIG_SCHEME)) {
    const query = text.slice(GITHUB_CONFIG_SCHEME.length).replace(/^\?/, '');
    const params = new URLSearchParams(query);
    const owner = (params.get('owner') ?? '').trim();
    const repo = (params.get('repo') ?? '').trim();
    if (!owner || !repo) {
      throw new Error('Link incompleto: faltam o usuário (owner) ou o nome do repositório.');
    }
    return {
      owner,
      repo,
      branch: (params.get('branch') ?? '').trim() || 'main',
      token: (params.get('token') ?? '').trim() || undefined,
    };
  }

  // 2) JSON {"owner": "...", "repo": "...", "branch": "...", "token": "..."}
  if (text.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('JSON inválido: confira o texto colado.');
    }
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('JSON inválido: não é uma configuração do Orçamento Familiar.');
    }
    const obj = parsed as Record<string, unknown>;
    const owner = typeof obj.owner === 'string' ? obj.owner.trim() : '';
    const repo = typeof obj.repo === 'string' ? obj.repo.trim() : '';
    if (!owner || !repo) {
      throw new Error('JSON incompleto: faltam "owner" ou "repo".');
    }
    return {
      owner,
      repo,
      branch: typeof obj.branch === 'string' && obj.branch.trim() ? obj.branch.trim() : 'main',
      token: typeof obj.token === 'string' && obj.token.trim() ? obj.token.trim() : undefined,
    };
  }

  // 3) Curto: owner/repo  ou  owner/repo@branch
  const short = text.replace(/^https?:\/\/[^/]+\//, '').replace(/\/$/, '');
  const match = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:@([A-Za-z0-9_./-]+))?$/.exec(short);
  if (match?.[1] && match?.[2]) {
    return { owner: match[1], repo: match[2], branch: match[3] ?? 'main' };
  }

  throw new Error(
    'Não reconheci essa configuração. Cole o link gerado pelo app, o JSON da configuração ou "usuário/repositório".',
  );
}
