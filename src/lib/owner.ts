// ── Rótulos do titular ───────────────────────────────────────────────────
// Os lançamentos guardam só o código ('eu' | 'conjuge' | 'casal') — o
// NOME exibido vem dos membros configurados em Configurações (o casal:
// João e Bia). Sem nome configurado, o app guarda os placeholders do
// seed ('Eu' / 'Cônjuge') e o rótulo volta para 'Meu' / 'Cônjuge'.
// Se os nomes mudarem nas configurações, os rótulos acompanham — nenhum
// valor guardado muda, só a exibição.

import type { Owner } from '../types/index.js';

export type MemberNamesInput = { eu?: string; conjuge?: string } | null | undefined;

/** Placeholders do seed = "sem nome configurado". */
const PLACEHOLDER: Record<'eu' | 'conjuge', string> = { eu: 'Eu', conjuge: 'Cônjuge' };

/** Nome de exibição de um titular. 'casal' é sempre "Casal". */
export function ownerLabel(owner: Owner, memberNames: MemberNamesInput): string {
  if (owner === 'casal') return 'Casal';
  const raw = (owner === 'eu' ? memberNames?.eu : memberNames?.conjuge)?.trim();
  if (raw && raw !== PLACEHOLDER[owner]) return raw;
  return owner === 'eu' ? 'Meu' : 'Cônjuge';
}

/** Rótulos dos três titulares, a partir dos membros configurados. */
export function ownerLabels(memberNames: MemberNamesInput): Record<Owner, string> {
  return {
    eu: ownerLabel('eu', memberNames),
    conjuge: ownerLabel('conjuge', memberNames),
    casal: 'Casal',
  };
}
