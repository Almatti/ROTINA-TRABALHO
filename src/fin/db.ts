// Camada de dados do sistema financeiro multiempresa.
// Banco próprio (IndexedDB "gestaofin"), separado do Painel 360.
// Regras garantidas aqui, e não nas telas:
//  - toda leitura via useEmp() devolve só registros da empresa ativa (e fora da lixeira);
//  - toda gravação recebe o empresaId da empresa ativa;
//  - criar / editar / excluir / restaurar ficam registrados no histórico com usuário, data e empresa;
//  - exclusão é reversível (lixeira) até ser apagada definitivamente.
import { useSyncExternalStore } from 'react';
import { createIndexedDbAdapter } from '../data/adapter';
import type { ColName, Empresa, FileRef, FinCollections, FinConfig, Historico, ItemOf, Base } from './types';

export const finAdapter = createIndexedDbAdapter('gestaofin');

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const nowIso = () => new Date().toISOString();

export const COLS: ColName[] = [
  'contas', 'categorias', 'lancamentos', 'recorrencias', 'importacoes', 'caixas', 'fornecedores', 'freelancers',
  'diarias', 'produtos', 'obrigacoes', 'docsFiscais', 'campanhas', 'investimentos', 'planosRetirada', 'objetivos', 'tarefas',
];

export const COL_LABEL: Record<ColName, string> = {
  contas: 'Conta/carteira', categorias: 'Categoria', lancamentos: 'Lançamento', recorrencias: 'Recorrência',
  importacoes: 'Importação', caixas: 'Caixa diário', fornecedores: 'Fornecedor', freelancers: 'Freelancer',
  diarias: 'Diária/serviço', produtos: 'Produto', obrigacoes: 'Obrigação fiscal', docsFiscais: 'Documento fiscal',
  campanhas: 'Campanha', investimentos: 'Investimento', planosRetirada: 'Plano de retirada', objetivos: 'Objetivo', tarefas: 'Tarefa',
};

export const defaultFinConfig = (): FinConfig => ({
  empresaAtivaId: '',
  usuarios: [{ id: 'u1', nome: 'Administrador', papel: 'admin' }],
  usuarioAtivoId: 'u1',
  tema: 'escuro',
  menuRecolhido: false,
  formasPagamento: ['Pix', 'Crédito', 'Débito', 'Dinheiro', 'Boleto', 'Transferência'],
  pinHash: '',
  ultimoBackup: '',
  mapaFormas: {},
});

type State = FinCollections & { empresas: Empresa[]; config: FinConfig; historico: Historico[] };

const empty = (): State => {
  const s = Object.fromEntries(COLS.map((c) => [c, []])) as unknown as State;
  s.empresas = [];
  s.historico = [];
  s.config = defaultFinConfig();
  return s;
};

let state: State = empty();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const persist = (name: string, value: unknown) =>
  finAdapter.save(name, value).catch((e) => console.error('Erro ao salvar', name, e));

export async function initFin() {
  const all = await finAdapter.loadAll();
  const next = empty();
  for (const c of COLS) if (Array.isArray(all[c])) (next as any)[c] = all[c];
  if (Array.isArray(all.empresas)) next.empresas = all.empresas as Empresa[];
  if (Array.isArray(all.historico)) next.historico = all.historico as Historico[];
  if (all.config) next.config = { ...defaultFinConfig(), ...(all.config as FinConfig) };
  if (!next.empresas.find((e) => e.id === next.config.empresaAtivaId)) next.config.empresaAtivaId = next.empresas[0]?.id ?? '';
  state = next;
  emit();
}

// ---------- Leitura ----------
export const getState = () => state;
export const empresaAtivaId = () => state.config.empresaAtivaId;
export const usuarioAtual = () => state.config.usuarios.find((u) => u.id === state.config.usuarioAtivoId) ?? state.config.usuarios[0];

export function useFinConfig() {
  return useSyncExternalStore(subscribe, () => state.config);
}
export function useEmpresas() {
  return useSyncExternalStore(subscribe, () => state.empresas);
}
export function useEmpresaAtiva(): Empresa | undefined {
  const emps = useEmpresas();
  const cfg = useFinConfig();
  return emps.find((e) => e.id === cfg.empresaAtivaId);
}

/** Coleção crua (todas as empresas). Use só em rotinas internas. */
function useRaw<K extends ColName>(name: K): FinCollections[K] {
  return useSyncExternalStore(subscribe, () => state[name]);
}

// cache para manter a mesma referência entre renders (evita loops)
const scopedCache = new Map<string, { src: unknown; emp: string; lixo: boolean; out: unknown }>();
function scoped<K extends ColName>(name: K, emp: string, lixeira = false): FinCollections[K] {
  const key = name + (lixeira ? ':lixo' : '');
  const src = state[name];
  const c = scopedCache.get(key);
  if (c && c.src === src && c.emp === emp) return c.out as FinCollections[K];
  const out = (src as Base[]).filter((x) => x.empresaId === emp && (lixeira ? !!x.deletedAt : !x.deletedAt));
  scopedCache.set(key, { src, emp, lixo: lixeira, out });
  return out as unknown as FinCollections[K];
}

/** Registros da empresa ativa, fora da lixeira. */
export function useEmp<K extends ColName>(name: K): FinCollections[K] {
  useRaw(name);
  const cfg = useFinConfig();
  return scoped(name, cfg.empresaAtivaId);
}
export function getEmp<K extends ColName>(name: K): FinCollections[K] {
  return scoped(name, state.config.empresaAtivaId);
}
export function useLixeira<K extends ColName>(name: K): FinCollections[K] {
  useRaw(name);
  const cfg = useFinConfig();
  return scoped(name, cfg.empresaAtivaId, true);
}
export function useHistorico() {
  const h = useSyncExternalStore(subscribe, () => state.historico);
  const cfg = useFinConfig();
  return h.filter((x) => x.empresaId === cfg.empresaAtivaId);
}

// ---------- Histórico ----------
const strip = (o: unknown) => {
  if (!o || typeof o !== 'object') return o;
  const { anexos, imagem, ...rest } = o as Record<string, unknown>;
  return rest;
};

export function log(acao: Historico['acao'], entidade: string, entidadeId: string, resumo: string, antes?: unknown, depois?: unknown, empresaId?: string) {
  const h: Historico = {
    id: uid(),
    empresaId: empresaId ?? state.config.empresaAtivaId,
    em: nowIso(),
    usuario: usuarioAtual()?.nome ?? '—',
    acao,
    entidade,
    entidadeId,
    resumo,
    antes: strip(antes),
    depois: strip(depois),
  };
  // mantém os 5.000 registros mais recentes
  state = { ...state, historico: [h, ...state.historico].slice(0, 5000) };
  persist('historico', state.historico);
}

// ---------- Gravação ----------
function setCol<K extends ColName>(name: K, items: FinCollections[K]) {
  state = { ...state, [name]: items };
  emit();
  persist(name, items);
}

const rotulo = (x: any) => x?.descricao || x?.nome || x?.titulo || x?.data || x?.id;

type NewItem<K extends ColName> = Omit<ItemOf<K>, 'id' | 'empresaId' | 'createdAt' | 'updatedAt'> & { id?: string };

function exigirEmpresa() {
  const emp = state.config.empresaAtivaId;
  if (!emp) throw new Error('Nenhuma empresa selecionada.');
  return emp;
}

export function criar<K extends ColName>(name: K, data: NewItem<K>, opts: { silencioso?: boolean } = {}): ItemOf<K> {
  const empresaId = exigirEmpresa();
  const item = { ...data, id: data.id ?? uid(), empresaId, createdAt: nowIso(), updatedAt: nowIso() } as unknown as ItemOf<K>;
  setCol(name, [...(state[name] as any[]), item] as FinCollections[K]);
  if (!opts.silencioso) log('criar', COL_LABEL[name], item.id, `Criou ${COL_LABEL[name].toLowerCase()}: ${rotulo(item)}`, undefined, item);
  return item;
}

/** Cria vários de uma vez (uma única gravação). */
export function criarVarios<K extends ColName>(name: K, list: NewItem<K>[], resumo?: string): ItemOf<K>[] {
  const empresaId = exigirEmpresa();
  const items = list.map((d) => ({ ...d, id: d.id ?? uid(), empresaId, createdAt: nowIso(), updatedAt: nowIso() })) as unknown as ItemOf<K>[];
  setCol(name, [...(state[name] as any[]), ...items] as FinCollections[K]);
  if (resumo) log('criar', COL_LABEL[name], items.map((i) => i.id).join(','), resumo);
  return items;
}

function doEmp<K extends ColName>(name: K, id: string): ItemOf<K> | undefined {
  const emp = state.config.empresaAtivaId;
  return (state[name] as any[]).find((x) => x.id === id && x.empresaId === emp);
}
export const buscar = doEmp;

export function atualizar<K extends ColName>(name: K, id: string, patch: Partial<ItemOf<K>>, opts: { silencioso?: boolean; resumo?: string } = {}) {
  const antes = doEmp(name, id);
  if (!antes) throw new Error('Registro não pertence à empresa ativa.');
  const { empresaId: _ignora, id: _id, ...p } = patch as any;
  const depois = { ...antes, ...p, updatedAt: nowIso() };
  setCol(name, (state[name] as any[]).map((x) => (x.id === id ? depois : x)) as FinCollections[K]);
  if (!opts.silencioso) log('editar', COL_LABEL[name], id, opts.resumo ?? `Editou ${COL_LABEL[name].toLowerCase()}: ${rotulo(depois)}`, antes, depois);
}

export function atualizarVarios<K extends ColName>(name: K, ids: string[], patch: (x: ItemOf<K>) => Partial<ItemOf<K>>, resumo?: string) {
  const emp = state.config.empresaAtivaId;
  const set = new Set(ids);
  setCol(
    name,
    (state[name] as any[]).map((x) => (set.has(x.id) && x.empresaId === emp ? { ...x, ...patch(x), empresaId: emp, updatedAt: nowIso() } : x)) as FinCollections[K],
  );
  if (resumo) log('editar', COL_LABEL[name], ids.join(','), resumo);
}

/** Envia para a lixeira (reversível). */
export function excluir<K extends ColName>(name: K, ids: string | string[], resumo?: string) {
  const list = Array.isArray(ids) ? ids : [ids];
  const emp = state.config.empresaAtivaId;
  const set = new Set(list);
  const alvo = (state[name] as any[]).filter((x) => set.has(x.id) && x.empresaId === emp);
  if (!alvo.length) return;
  const quem = usuarioAtual()?.nome ?? '—';
  setCol(name, (state[name] as any[]).map((x) => (set.has(x.id) && x.empresaId === emp ? { ...x, deletedAt: nowIso(), deletedBy: quem } : x)) as FinCollections[K]);
  log('excluir', COL_LABEL[name], list.join(','), resumo ?? `Excluiu ${alvo.length} ${COL_LABEL[name].toLowerCase()}(s): ${alvo.slice(0, 3).map(rotulo).join(', ')}${alvo.length > 3 ? '…' : ''}`, alvo.length === 1 ? alvo[0] : undefined);
}

export function restaurar<K extends ColName>(name: K, ids: string[]) {
  const emp = state.config.empresaAtivaId;
  const set = new Set(ids);
  setCol(name, (state[name] as any[]).map((x) => (set.has(x.id) && x.empresaId === emp ? { ...x, deletedAt: undefined, deletedBy: undefined } : x)) as FinCollections[K]);
  log('restaurar', COL_LABEL[name], ids.join(','), `Restaurou ${ids.length} ${COL_LABEL[name].toLowerCase()}(s) da lixeira`);
}

/** Remove de vez (somente itens que já estão na lixeira). */
export async function apagarDefinitivo<K extends ColName>(name: K, ids: string[]) {
  const emp = state.config.empresaAtivaId;
  const set = new Set(ids);
  const alvo = (state[name] as any[]).filter((x) => set.has(x.id) && x.empresaId === emp && x.deletedAt);
  const alvoIds = new Set(alvo.map((x) => x.id));
  setCol(name, (state[name] as any[]).filter((x) => !alvoIds.has(x.id)) as FinCollections[K]);
  for (const a of alvo) for (const f of [...(a.anexos ?? []), ...(a.imagem ?? [])] as FileRef[]) await deleteFinFile(f.id);
  log('excluir', COL_LABEL[name], [...alvoIds].join(','), `Apagou definitivamente ${alvo.length} ${COL_LABEL[name].toLowerCase()}(s) da lixeira`);
}

// ---------- Empresas e configuração ----------
export function setFinConfig(patch: Partial<FinConfig>) {
  state = { ...state, config: { ...state.config, ...patch } };
  emit();
  persist('config', state.config);
}

export function trocarEmpresa(id: string) {
  if (!state.empresas.find((e) => e.id === id)) return;
  setFinConfig({ empresaAtivaId: id });
}

export function salvarEmpresa(e: Empresa) {
  const existe = state.empresas.some((x) => x.id === e.id);
  const antes = state.empresas.find((x) => x.id === e.id);
  const nova = { ...e, updatedAt: nowIso() };
  state = { ...state, empresas: existe ? state.empresas.map((x) => (x.id === e.id ? nova : x)) : [...state.empresas, nova] };
  emit();
  persist('empresas', state.empresas);
  log(existe ? 'editar' : 'criar', 'Empresa', e.id, `${existe ? 'Editou' : 'Cadastrou'} a empresa ${e.nome}`, antes, nova, e.id);
  if (!state.config.empresaAtivaId) setFinConfig({ empresaAtivaId: e.id });
}

/** Apaga a empresa e TODOS os dados dela (irreversível). */
export async function apagarEmpresa(id: string) {
  const next = { ...state } as State;
  for (const c of COLS) {
    const del = (state[c] as any[]).filter((x) => x.empresaId === id);
    for (const a of del) for (const f of [...(a.anexos ?? []), ...(a.imagem ?? [])] as FileRef[]) await deleteFinFile(f.id).catch(() => {});
    (next as any)[c] = (state[c] as any[]).filter((x) => x.empresaId !== id);
    await finAdapter.save(c, (next as any)[c]);
  }
  next.empresas = state.empresas.filter((e) => e.id !== id);
  next.historico = state.historico.filter((h) => h.empresaId !== id);
  if (next.config.empresaAtivaId === id) next.config = { ...next.config, empresaAtivaId: next.empresas[0]?.id ?? '' };
  state = next;
  await finAdapter.save('empresas', state.empresas);
  await finAdapter.save('historico', state.historico);
  await finAdapter.save('config', state.config);
  emit();
}

export const novaEmpresa = (nome = ''): Empresa => ({
  id: uid(),
  nome,
  razaoSocial: '',
  nomeFantasia: '',
  cnpj: '',
  inscricaoEstadual: '',
  inscricaoMunicipal: '',
  regimeTributario: '',
  situacaoCadastral: '',
  atividadePrincipal: '',
  endereco: '',
  telefone: '',
  email: '',
  contador: '',
  contadorContato: '',
  cor: '#E85002',
  reservaMinima: 0,
  ativa: true,
  createdAt: nowIso(),
  updatedAt: nowIso(),
});

// ---------- Arquivos ----------
export async function saveFinFile(file: File | Blob, name?: string): Promise<FileRef> {
  const id = uid();
  await finAdapter.putFile(id, file);
  return { id, name: name ?? (file as File).name ?? 'arquivo', type: file.type, size: file.size };
}
const urlCache = new Map<string, string>();
export async function finFileUrl(id: string) {
  if (urlCache.has(id)) return urlCache.get(id);
  const b = await finAdapter.getFile(id);
  if (!b) return undefined;
  const u = URL.createObjectURL(b);
  urlCache.set(id, u);
  return u;
}
export async function deleteFinFile(id: string) {
  urlCache.delete(id);
  await finAdapter.deleteFile(id);
}

// ---------- Backup ----------
const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

/** Backup de tudo (todas as empresas) ou de uma empresa só. */
export async function exportarBackup(opts: { arquivos: boolean; empresaId?: string }) {
  const filtrar = (arr: any[]) => (opts.empresaId ? arr.filter((x) => x.empresaId === opts.empresaId) : arr);
  const dados: Record<string, unknown> = {};
  const ids = new Set<string>();
  for (const c of COLS) {
    dados[c] = filtrar(state[c] as any[]);
    for (const x of dados[c] as any[]) for (const f of [...(x.anexos ?? []), ...(x.imagem ?? []), ...(x.original ? [x.original] : [])]) ids.add(f.id);
  }
  dados.empresas = opts.empresaId ? state.empresas.filter((e) => e.id === opts.empresaId) : state.empresas;
  dados.historico = filtrar(state.historico);
  if (!opts.empresaId) dados.config = { ...state.config, pinHash: '' };
  const arquivos: Record<string, string> = {};
  if (opts.arquivos) for (const id of ids) {
    const b = await finAdapter.getFile(id);
    if (b) arquivos[id] = await blobToDataUrl(b);
  }
  log('exportar', 'Backup', '', `Gerou backup ${opts.empresaId ? 'da empresa' : 'de todas as empresas'}${opts.arquivos ? ' com arquivos' : ''}`);
  return new Blob([JSON.stringify({ sistema: 'gestao-financeira', versao: 1, exportadoEm: nowIso(), dados, arquivos })], { type: 'application/json' });
}

/** Restaura: substitui as empresas contidas no backup, preservando as demais. */
export async function importarBackup(text: string) {
  const data = JSON.parse(text);
  if (data?.sistema !== 'gestao-financeira' || !data.dados) throw new Error('Este arquivo não é um backup da Gestão Financeira.');
  const emps: Empresa[] = data.dados.empresas ?? [];
  const ids = new Set(emps.map((e) => e.id));
  for (const [id, url] of Object.entries<string>(data.arquivos ?? {})) await finAdapter.putFile(id, await (await fetch(url)).blob());
  const next = { ...state } as State;
  for (const c of COLS) {
    (next as any)[c] = [...(state[c] as any[]).filter((x) => !ids.has(x.empresaId)), ...((data.dados[c] ?? []) as any[])];
    await finAdapter.save(c, (next as any)[c]);
  }
  next.empresas = [...state.empresas.filter((e) => !ids.has(e.id)), ...emps];
  next.historico = [...state.historico.filter((h) => !ids.has(h.empresaId)), ...(data.dados.historico ?? [])];
  if (data.dados.config) next.config = { ...defaultFinConfig(), ...data.dados.config, pinHash: state.config.pinHash };
  if (!next.empresas.find((e) => e.id === next.config.empresaAtivaId)) next.config.empresaAtivaId = next.empresas[0]?.id ?? '';
  state = next;
  await finAdapter.save('empresas', state.empresas);
  await finAdapter.save('historico', state.historico);
  await finAdapter.save('config', state.config);
  urlCache.clear();
  emit();
}

export async function sha256(txt: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gestaofin:' + txt));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
