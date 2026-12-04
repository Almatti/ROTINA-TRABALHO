import { useMemo } from 'react';
import { useEmp } from './db';
import type { Categoria } from './types';
import type { Opts } from './ui';

/** Mapas de nomes (categoria, conta, pessoa) da empresa ativa. */
export function useLookups() {
  const categorias = useEmp('categorias');
  const contas = useEmp('contas');
  const fornecedores = useEmp('fornecedores');
  const freelancers = useEmp('freelancers');
  return useMemo(() => {
    const cat = new Map(categorias.map((c) => [c.id, c]));
    const nomeCat = (id: string) => {
      const c = cat.get(id);
      if (!c) return 'Sem categoria';
      const pai = c.paiId ? cat.get(c.paiId) : undefined;
      return pai ? `${pai.nome} › ${c.nome}` : c.nome;
    };
    const conta = new Map(contas.map((c) => [c.id, c]));
    const nomeConta = (id: string) => conta.get(id)?.nome ?? '—';
    const forn = new Map(fornecedores.map((f) => [f.id, f.nome]));
    const free = new Map(freelancers.map((f) => [f.id, f.nome]));
    const nomePessoa = (tipo: string, id: string, nome?: string) => (tipo === 'fornecedor' ? forn.get(id) : tipo === 'freelancer' ? free.get(id) : undefined) ?? nome ?? '';
    const catOpts = (tipo: Categoria['tipo'] | 'todas', vazio = 'Sem categoria'): Opts => {
      const ativas = categorias.filter((c) => c.ativa && (tipo === 'todas' || c.tipo === tipo));
      const pais = ativas.filter((c) => !c.paiId).sort((a, b) => a.nome.localeCompare(b.nome));
      const out: Opts = [['', vazio]];
      for (const p of pais) {
        out.push([p.id, p.nome]);
        for (const f of ativas.filter((c) => c.paiId === p.id).sort((a, b) => a.nome.localeCompare(b.nome))) out.push([f.id, `   › ${f.nome}`]);
      }
      // subcategorias cujo pai foi desativado
      for (const f of ativas.filter((c) => c.paiId && !pais.some((p) => p.id === c.paiId))) out.push([f.id, nomeCat(f.id)]);
      return out;
    };
    const contaOpts = (vazio = 'Selecione…'): Opts => [['', vazio], ...contas.filter((c) => c.ativa).map((c) => [c.id, c.nome] as [string, string])];
    return { categorias, contas, fornecedores, freelancers, nomeCat, nomeConta, nomePessoa, catOpts, contaOpts, cat };
  }, [categorias, contas, fornecedores, freelancers]);
}
