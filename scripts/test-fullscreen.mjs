// Teste isolado (Node) do modo tela cheia (display: fullscreen).
// Não precisa de navegador nem de test runner: compila só os módulos puros
// (src/lib/select-placement.ts, src/lib/safe-area.ts) para /tmp com tsc e
// roda asserções; o resto é conferência por texto nos arquivos-fonte.
//
// Uso: node scripts/test-fullscreen.mjs   (a partir da raiz do repo)
//
// O que confere:
//  1. O manifest tem display: fullscreen e mantém theme_color e
//     background_color #F8FAFC (a splash continua clara).
//  2. index.css expõe --sat/--sab (env safe-area) no :root.
//  3. AppShell aplica safe-area: cabeçalho (topo), conteúdo principal
//     (fundo), drawer (topo no cabeçalho, fundo no rodapé) e modal
//     "Sobre" (fundo).
//  4. Modal e Calculadora (bottom sheets) respeitam o safe-area inferior.
//  5. FAB e menu do "+" continuam com safe-area inferior (regressão).
//  6. resolvePanelPlacement desconta safeBottom do espaço embaixo:
//     sem ele abre para baixo; com ele vira para cima; e o truncamento
//     para baixo usa o espaço já descontado. Sem safeBottom, o
//     comportamento antigo é idêntico.
//  7. O menu de ações de Lancamentos limita o topo pela área de gestos.

import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outDir = mkdtempSync(join(tmpdir(), 'fullscreen-test-'));
execSync(
  `npx tsc --ignoreConfig src/lib/select-placement.ts src/lib/safe-area.ts --outDir ${outDir} ` +
    `--module commonjs --target es2020 --moduleResolution bundler --skipLibCheck ` +
    `--declaration false --sourceMap false`,
  { stdio: 'inherit' },
);

const require = createRequire(import.meta.url);
const P = require(join(outDir, 'select-placement.js'));
const SA = require(join(outDir, 'safe-area.js'));

const read = (p) => readFileSync(join(process.cwd(), p), 'utf8');

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  ok  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${extra}`);
  }
}

// 1. Manifest
const manifest = JSON.parse(read('public/manifest.webmanifest'));
check('manifest display é fullscreen', manifest.display === 'fullscreen', `(${manifest.display})`);
check('manifest theme_color continua #F8FAFC', manifest.theme_color === '#F8FAFC');
check('manifest background_color continua #F8FAFC', manifest.background_color === '#F8FAFC');

// 2. Variáveis de safe-area no CSS
const css = read('src/index.css');
check('index.css expõe --sat', css.includes('--sat: env(safe-area-inset-top)'));
check('index.css expõe --sab', css.includes('--sab: env(safe-area-inset-bottom)'));

// 3. AppShell
const shell = read('src/components/layout/AppShell.tsx');
check('cabeçalho com safe-area no topo', shell.includes('pt-[env(safe-area-inset-top)]'));
check('conteúdo principal com safe-area embaixo', shell.includes('pb-[calc(2rem+env(safe-area-inset-bottom))]'));
check('drawer: cabeçalho com safe-area no topo', shell.includes('pt-[calc(1.25rem+env(safe-area-inset-top))]'));
check('drawer: rodapé com safe-area embaixo', shell.includes('pb-[calc(0.75rem+env(safe-area-inset-bottom))]'));
check('modal Sobre com safe-area embaixo', shell.includes('pb-[calc(1rem+env(safe-area-inset-bottom))]'));

// 4. Bottom sheets
check(
  'Modal com safe-area embaixo',
  read('src/components/ui/Modal.tsx').includes('pb-[env(safe-area-inset-bottom)]'),
);
check(
  'Calculadora com safe-area embaixo',
  read('src/components/ui/AmountCalculator.tsx').includes(
    'pb-[calc(1.5rem+env(safe-area-inset-bottom))]',
  ),
);

// 5. FAB e menu do "+" (regressão)
check('FAB com safe-area embaixo', shell.includes('bottom-[calc(1.25rem+env(safe-area-inset-bottom))]'));
check(
  'menu do "+" com safe-area embaixo',
  read('src/components/QuickAddMenu.tsx').includes('bottom-[calc(5.75rem+env(safe-area-inset-bottom))]'),
);

// 6. resolvePanelPlacement com safeBottom
check('safeAreaBottom exportada como função', typeof SA.safeAreaBottom === 'function');
check('safeAreaBottom volta 0 sem DOM', SA.safeAreaBottom() === 0);

const rect = (top, bottom) => ({ top, bottom, left: 16, width: 200 });
const base = { viewportHeight: 800, viewportWidth: 390, panelHeight: 200 };

const noSafe = P.resolvePanelPlacement({ ...base, buttonRect: rect(520, 560) });
check('sem safeBottom abre para baixo', noSafe.direction === 'down' && noSafe.top === 566 && noSafe.maxHeight === 200, JSON.stringify(noSafe));

const withSafe = P.resolvePanelPlacement({ ...base, buttonRect: rect(520, 560), safeBottom: 48 });
check('safeBottom 48 vira o painel para cima', withSafe.direction === 'up' && withSafe.top === 314 && withSafe.maxHeight === 200, JSON.stringify(withSafe));

const trunc = P.resolvePanelPlacement({
  ...base,
  buttonRect: rect(360, 400),
  panelHeight: 400,
  safeBottom: 24,
});
check(
  'truncamento para baixo desconta o safeBottom',
  trunc.direction === 'down' && trunc.maxHeight === 370 && trunc.top === 406,
  JSON.stringify(trunc),
);

check('estimatePanelHeight 5 opções/1 grupo = 272', P.estimatePanelHeight(5, 1) === 272);
check('estimatePanelHeight limita em 320', P.estimatePanelHeight(10, 0) === 320);

const selectSrc = read('src/components/ui/Select.tsx');
check('Select importa o posicionamento da lib', selectSrc.includes("from '../../lib/select-placement'"));
check('Select passa safeBottom', selectSrc.includes('safeBottom: safeAreaBottom()'));

// 7. Menu de ações de Lancamentos
check(
  'Lancamentos limita o topo pela área de gestos',
  read('src/pages/Lancamentos.tsx').includes('window.innerHeight - 320 - safeAreaBottom()'),
);

console.log(`\n${passed} ok, ${failed} falhas`);
process.exit(failed ? 1 : 0);
