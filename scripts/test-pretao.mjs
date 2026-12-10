// Teste isolado (Node) do tema "Pretão fluorescente".
// Não precisa de navegador nem de test runner: compila só o módulo puro
// (src/lib/theme.ts) para /tmp com tsc e roda asserções.
//
// Uso: node scripts/test-pretao.mjs   (a partir da raiz do repo)
//
// O que confere:
//  1. O mapa neon tem as 12 cores, todas em hex válido.
//  2. Cada neon tem contraste ≥ 4,5:1 sobre preto puro (texto de destaque
//     sobre o fundo pretão) e com texto PRETO sobre ele (botão primário
//     usa texto preto no pretão, porque branco sobre neon não lê).
//  3. O hover do neon também lê com texto preto (≥ 4,5:1).
//  4. themeColorFor() volta #000000 no pretão para todas as cores, e
//     mantém o comportamento antigo no claro/escuro.
//  5. index.css traz cada neon dentro da regra html.pretao[data-accent]
//     e os sobrescritos de superfície preta (página #000, cartão #0A0A0C).
//  6. AppContext aceita 'pretao' como modo e Config oferece a opção.

import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outDir = mkdtempSync(join(tmpdir(), 'pretao-test-'));
execSync(
  `npx tsc --ignoreConfig src/lib/theme.ts --outDir ${outDir} --module commonjs --target es2020 ` +
    `--moduleResolution bundler --skipLibCheck --declaration false --sourceMap false`,
  { stdio: 'inherit' },
);

const require = createRequire(import.meta.url);
const T = require(join(outDir, 'theme.js'));

let passed = 0;
let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  ok  ${name}`);
  } else {
    failed++;
    console.log(`  FALHOU  ${name} ${extra}`);
  }
}

/** Luminância relativa WCAG de um hex #rrggbb. */
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
  );
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Contraste WCAG entre dois hex. */
function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const HEX = /^#[0-9a-f]{6}$/i;
const BLACK = '#000000';

// 1. Mapa neon completo
const ids = T.ACCENTS.map((a) => a.id);
check('NEON_ACCENTS tem as 12 cores', ids.length === 12 && ids.every((id) => T.NEON_ACCENTS[id]));
for (const id of ids) {
  const neon = T.NEON_ACCENTS[id];
  check(`neon ${id}: main e hover em hex válido`, HEX.test(neon.main) && HEX.test(neon.hover));
}

// 2 e 3. Contraste dos neons
for (const id of ids) {
  const neon = T.NEON_ACCENTS[id];
  const onBlack = contrast(neon.main, BLACK);
  const blackOn = contrast(BLACK, neon.main);
  const blackOnHover = contrast(BLACK, neon.hover);
  check(
    `neon ${id} ${neon.main}: ≥ 4,5:1 sobre preto (${onBlack.toFixed(2)}:1)`,
    onBlack >= 4.5,
    `(foi ${onBlack.toFixed(2)}:1)`,
  );
  check(
    `neon ${id}: texto preto sobre ele ≥ 4,5:1 (${blackOn.toFixed(2)}:1)`,
    blackOn >= 4.5,
    `(foi ${blackOn.toFixed(2)}:1)`,
  );
  check(
    `neon ${id}: texto preto sobre o hover ≥ 4,5:1 (${blackOnHover.toFixed(2)}:1)`,
    blackOnHover >= 4.5,
    `(foi ${blackOnHover.toFixed(2)}:1)`,
  );
}

// 4. theme-color
for (const id of ids) {
  check(`themeColorFor(${id}, claro, pretao) = #000000`, T.themeColorFor(id, false, true) === '#000000');
  check(`themeColorFor(${id}, escuro, pretao) = #000000`, T.themeColorFor(id, true, true) === '#000000');
}
check(
  'themeColorFor(esmeralda, claro) continua o main',
  T.themeColorFor('esmeralda', false) === '#10b981',
);
check(
  'themeColorFor(esmeralda, escuro) continua escurecido 35%',
  T.themeColorFor('esmeralda', true) === T.darken('#10b981', 0.35),
);

// 5. index.css traz os neons e as superfícies pretas
const css = readFileSync('src/index.css', 'utf8');
for (const id of ids) {
  const neon = T.NEON_ACCENTS[id];
  const rule = `html.pretao[data-accent='${id}']`;
  check(
    `index.css: regra ${rule} com neon ${neon.main}`,
    css.includes(rule) && css.toLowerCase().includes(neon.main),
  );
}
check(
  'index.css: fundo da página pretão #000000',
  css.includes('html.pretao .dark\\:bg-\\[\\#09090B\\] { background-color: #000000; }'),
);
check(
  'index.css: cartão pretão #0a0a0c',
  css.includes('html.pretao .dark\\:bg-zinc-900 { background-color: #0a0a0c; }'),
);
check(
  'index.css: texto preto sobre botão neon',
  css.includes('html.pretao .bg-accent { color: #000000; }'),
);

// 6. Modo aceito e oferecido
const ctx = readFileSync('src/store/AppContext.tsx', 'utf8');
check(
  "AppContext: ThemeMode inclui 'pretao'",
  ctx.includes("export type ThemeMode = 'claro' | 'escuro' | 'sistema' | 'pretao';"),
);
check(
  "AppContext: loadThemeMode aceita 'pretao'",
  ctx.includes("raw === 'pretao'"),
);
check(
  'AppContext: classe pretao aplicada no <html>',
  ctx.includes("classList.toggle('pretao', pretao)"),
);
const config = readFileSync('src/pages/Config.tsx', 'utf8');
check(
  "Config: opção 'Pretão fluorescente' no seletor de modo",
  config.includes("label: 'Pretão fluorescente'"),
);
check(
  'Config: bolinha da cor mostra o neon no pretão',
  config.includes("NEON_ACCENTS[a.id].main"),
);

console.log(`\n${passed} ok, ${failed} falhados`);
if (failed > 0) process.exit(1);
