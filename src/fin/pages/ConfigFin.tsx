import { useRef, useState } from 'react';
import { Building2, Download, Plus, RotateCcw, Search, Trash2, Upload, X, Check, FlaskConical } from 'lucide-react';
import { Field, Modal, NumInput, Tabs } from '../../components/ui';
import { downloadBlob, fmtDateTime, today } from '../../lib/format';
import {
  COL_LABEL, COLS, apagarDefinitivo, apagarEmpresa, exportarBackup, importarBackup, novaEmpresa, restaurar, salvarEmpresa, setFinConfig, sha256,
  trocarEmpresa, uid, useEmpresaAtiva, useEmpresas, useFinConfig, useLixeira, getState,
} from '../db';
import { prepararEmpresaNova } from '../ops';
import { consultarCnpj, cnpjValido, fmtCnpj, type DadosCnpj } from '../cnpj';
import { Chip, DataTable, FinHeader, confirmar, toast } from '../ui';
import { HistoricoLista } from './Financeiro';
import { carregarExemplo } from '../exemplo';
import type { ColName, Empresa } from '../types';

export default function ConfigFin() {
  const [tab, setTab] = useState<'emp' | 'geral' | 'seg' | 'backup' | 'lixo' | 'hist'>('emp');
  return (
    <>
      <FinHeader title="Configurações" />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'emp', label: 'Empresas' },
          { id: 'geral', label: 'Usuários e pagamentos' },
          { id: 'seg', label: 'Segurança' },
          { id: 'backup', label: 'Backup' },
          { id: 'lixo', label: 'Lixeira' },
          { id: 'hist', label: 'Histórico' },
        ]}
      />
      <div className="mt">
        {tab === 'emp' && <Empresas />}
        {tab === 'geral' && <Geral />}
        {tab === 'seg' && <Seguranca />}
        {tab === 'backup' && <Backup />}
        {tab === 'lixo' && <Lixeira />}
        {tab === 'hist' && <HistoricoLista />}
      </div>
    </>
  );
}

const REGIMES: [Empresa['regimeTributario'], string][] = [['', 'Não informado'], ['mei', 'MEI'], ['simples', 'Simples Nacional'], ['presumido', 'Lucro Presumido'], ['real', 'Lucro Real'], ['outro', 'Outro']];

export function EmpresaForm({ inicial, onClose, primeira }: { inicial: Empresa; onClose?: () => void; primeira?: boolean }) {
  const [e, setE] = useState<Empresa>(inicial);
  const [busca, setBusca] = useState<{ busy: boolean; erro: string; dados?: DadosCnpj }>({ busy: false, erro: '' });
  const [prep, setPrep] = useState({ categorias: true, caixaFisico: true });
  const set = (p: Partial<Empresa>) => setE({ ...e, ...p });
  const nova = !getState().empresas.some((x) => x.id === e.id);

  const consultar = async () => {
    setBusca({ busy: true, erro: '' });
    try {
      const dados = await consultarCnpj(e.cnpj);
      setBusca({ busy: false, erro: '', dados });
    } catch (err) {
      setBusca({ busy: false, erro: (err as Error).message });
    }
  };

  const salvar = () => {
    if (!e.nome.trim()) return toast('Informe o nome da empresa');
    if (e.cnpj && !cnpjValido(e.cnpj)) {
      if (!window.confirm('O CNPJ informado parece inválido. Salvar assim mesmo?')) return;
    }
    salvarEmpresa({ ...e, cnpj: e.cnpj ? fmtCnpj(e.cnpj) : '' });
    if (nova) {
      trocarEmpresa(e.id);
      prepararEmpresaNova(prep);
    }
    toast(nova ? 'Empresa cadastrada' : 'Dados salvos');
    onClose?.();
  };

  const d = busca.dados;
  return (
    <>
      <div className="form">
        <Field label="Nome de identificação no sistema *"><input value={e.nome} onChange={(x) => set({ nome: x.target.value })} placeholder="Ex.: Loja Centro" autoFocus /></Field>
        <Field label="Cor de identificação"><input type="color" value={e.cor} onChange={(x) => set({ cor: x.target.value })} /></Field>
        <Field label="CNPJ" hint="A consulta preenche os dados públicos do cadastro para você revisar.">
          <div className="row gap-s">
            <input value={e.cnpj} onChange={(x) => set({ cnpj: x.target.value })} placeholder="00.000.000/0000-00" />
            <button className="btn" type="button" disabled={busca.busy || !e.cnpj} onClick={consultar}><Search size={15} /> {busca.busy ? 'Consultando…' : 'Consultar'}</button>
          </div>
        </Field>
        <Field label="Razão social"><input value={e.razaoSocial} onChange={(x) => set({ razaoSocial: x.target.value })} /></Field>
        <Field label="Nome fantasia"><input value={e.nomeFantasia} onChange={(x) => set({ nomeFantasia: x.target.value })} /></Field>
        <Field label="Regime tributário" hint="Informe conforme orientação do contador; o sistema não presume.">
          <select value={e.regimeTributario} onChange={(x) => set({ regimeTributario: x.target.value as Empresa['regimeTributario'] })}>
            {REGIMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Inscrição estadual"><input value={e.inscricaoEstadual} onChange={(x) => set({ inscricaoEstadual: x.target.value })} /></Field>
        <Field label="Inscrição municipal"><input value={e.inscricaoMunicipal} onChange={(x) => set({ inscricaoMunicipal: x.target.value })} /></Field>
        <Field label="Situação cadastral"><input value={e.situacaoCadastral} onChange={(x) => set({ situacaoCadastral: x.target.value })} /></Field>
        <Field label="Atividade principal (CNAE)"><input value={e.atividadePrincipal} onChange={(x) => set({ atividadePrincipal: x.target.value })} /></Field>
        <Field label="Endereço" full><input value={e.endereco} onChange={(x) => set({ endereco: x.target.value })} /></Field>
        <Field label="Telefone"><input value={e.telefone} onChange={(x) => set({ telefone: x.target.value })} /></Field>
        <Field label="E-mail"><input value={e.email} onChange={(x) => set({ email: x.target.value })} /></Field>
        <Field label="Contador / escritório contábil"><input value={e.contador} onChange={(x) => set({ contador: x.target.value })} /></Field>
        <Field label="Contato do contador"><input value={e.contadorContato} onChange={(x) => set({ contadorContato: x.target.value })} /></Field>
        <Field label="Reserva mínima de caixa"><NumInput prefix="R$" value={e.reservaMinima} onChange={(n) => set({ reservaMinima: n })} /></Field>
      </div>
      {e.consultaCnpj && <p className="small muted mt-xs">Última consulta: {e.consultaCnpj.fonte}, em {fmtDateTime(e.consultaCnpj.em)}.</p>}
      {busca.erro && <p className="bad small mt-xs" role="alert">{busca.erro} Você pode continuar preenchendo manualmente.</p>}
      {nova && (
        <div className="sub-card mt">
          <strong className="small">Preparar a empresa</strong>
          <label className="switch"><input type="checkbox" checked={prep.categorias} onChange={(x) => setPrep({ ...prep, categorias: x.target.checked })} /> <span>Criar categorias iniciais (editáveis)</span></label>
          <label className="switch"><input type="checkbox" checked={prep.caixaFisico} onChange={(x) => setPrep({ ...prep, caixaFisico: x.target.checked })} /> <span>Criar a conta “Caixa físico”</span></label>
        </div>
      )}
      <div className="row gap-s mt">
        <button className="btn primary" onClick={salvar}><Check size={16} /> {primeira ? 'Cadastrar e começar' : 'Salvar'}</button>
        {onClose && <button className="btn" onClick={onClose}>Cancelar</button>}
      </div>

      <Modal
        open={!!d}
        title="Revise os dados encontrados"
        onClose={() => setBusca({ busy: false, erro: '' })}
        footer={
          <>
            <button className="btn" onClick={() => setBusca({ busy: false, erro: '' })}>Descartar</button>
            <button
              className="btn primary"
              onClick={() => {
                if (!d) return;
                set({
                  razaoSocial: d.razaoSocial || e.razaoSocial,
                  nomeFantasia: d.nomeFantasia || e.nomeFantasia,
                  situacaoCadastral: d.situacaoCadastral || e.situacaoCadastral,
                  atividadePrincipal: d.atividadePrincipal || e.atividadePrincipal,
                  endereco: d.endereco || e.endereco,
                  telefone: e.telefone || d.telefone,
                  email: e.email || d.email,
                  nome: e.nome || d.nomeFantasia || d.razaoSocial,
                  consultaCnpj: { fonte: d.fonte, em: d.em },
                });
                setBusca({ busy: false, erro: '' });
                toast('Dados aplicados ao formulário — revise e salve');
              }}
            >
              Usar estes dados
            </button>
          </>
        }
      >
        {d && (
          <>
            <table className="tbl mini">
              <tbody>
                <tr><td className="muted">Razão social</td><td>{d.razaoSocial || '—'}</td></tr>
                <tr><td className="muted">Nome fantasia</td><td>{d.nomeFantasia || '—'}</td></tr>
                <tr><td className="muted">Situação</td><td>{d.situacaoCadastral || '—'}</td></tr>
                <tr><td className="muted">Atividade principal</td><td>{d.atividadePrincipal || '—'}</td></tr>
                <tr><td className="muted">Endereço</td><td>{d.endereco || '—'}</td></tr>
                <tr><td className="muted">Telefone / e-mail</td><td>{[d.telefone, d.email].filter(Boolean).join(' · ') || '—'}</td></tr>
                {d.regimeInformado && <tr><td className="muted">Informação de regime na base</td><td>{d.regimeInformado} <small className="muted">(confirme com o contador; não é aplicado automaticamente)</small></td></tr>}
              </tbody>
            </table>
            <p className="small muted mt">Fonte: {d.fonte} · consultado em {fmtDateTime(d.em)}.</p>
          </>
        )}
      </Modal>
    </>
  );
}

export function PrimeiraEmpresa() {
  const [e] = useState(() => novaEmpresa(''));
  return (
    <div className="onboard">
      <div className="onboard-card">
        <div className="hero mini">
          <h1>Gestão Financeira multiempresa</h1>
          <p>Cadastre a primeira empresa. Cada empresa tem dados, contas, lançamentos e relatórios separados. Você pode cadastrar outras depois em Configurações.</p>
        </div>
        <section className="card mt"><EmpresaForm inicial={e} primeira /></section>
        <div className="row gap-s mt wrap">
          <button
            className="btn ghost"
            onClick={async () => {
              if (await confirmar({ titulo: 'Carregar empresa de exemplo', perigo: false, botao: 'Carregar', mensagem: 'Cria uma empresa chamada “[EXEMPLO] Demonstração”, com dados fictícios identificados como exemplo, para você conhecer o sistema. Ela pode ser apagada depois.' })) carregarExemplo();
            }}
          >
            <FlaskConical size={16} /> Ver com dados de exemplo
          </button>
          <a className="btn ghost" href="#/inicio">Voltar ao Painel 360</a>
        </div>
      </div>
    </div>
  );
}

function Empresas() {
  const empresas = useEmpresas();
  const ativa = useEmpresaAtiva();
  const [edit, setEdit] = useState<Empresa | null>(null);
  return (
    <>
      <div className="toolbar">
        <button className="btn primary" onClick={() => setEdit(novaEmpresa(''))}><Plus size={16} /> Nova empresa</button>
        <button
          className="btn ghost"
          onClick={async () => {
            if (await confirmar({ titulo: 'Carregar empresa de exemplo', perigo: false, botao: 'Carregar', mensagem: 'Cria a empresa “[EXEMPLO] Demonstração” com dados fictícios. Suas empresas não são alteradas.' })) carregarExemplo();
          }}
        >
          <FlaskConical size={16} /> Empresa de exemplo
        </button>
      </div>
      <div className="emp-grid">
        {empresas.map((e) => (
          <div key={e.id} className={`emp-card ${e.id === ativa?.id ? 'on' : ''}`}>
            <div className="row gap-s">
              <i className="dot lg" style={{ background: e.cor }} />
              <div className="grow cell-main">
                <b>{e.nome}</b>
                <small className="muted">{[e.cnpj, e.razaoSocial].filter(Boolean).join(' · ') || 'Sem CNPJ cadastrado'}</small>
              </div>
              {e.id === ativa?.id && <Chip tone="brand">Ativa</Chip>}
            </div>
            <div className="row gap-s mt wrap">
              {e.id !== ativa?.id && <button className="btn xs" onClick={() => trocarEmpresa(e.id)}><Building2 size={14} /> Usar esta</button>}
              <button className="btn xs" onClick={() => setEdit({ ...e })}>Editar dados</button>
              <button
                className="btn xs danger"
                onClick={async () => {
                  const ok = await confirmar({
                    titulo: `Apagar a empresa ${e.nome}`,
                    mensagem: <>Isto apaga <b>definitivamente</b> a empresa e <b>todos</b> os seus dados (lançamentos, contas, caixas, cadastros, arquivos e histórico). Não passa pela lixeira. Faça um backup antes.</>,
                    digitar: e.nome,
                    botao: 'Apagar definitivamente',
                  });
                  if (!ok) return;
                  await apagarEmpresa(e.id);
                  toast('Empresa apagada');
                }}
              >
                <Trash2 size={14} /> Apagar
              </button>
            </div>
          </div>
        ))}
      </div>
      <Modal open={!!edit} wide title={edit && getState().empresas.some((x) => x.id === edit.id) ? `Dados da empresa — ${edit.nome}` : 'Nova empresa'} onClose={() => setEdit(null)}>
        {edit && <EmpresaForm inicial={edit} onClose={() => setEdit(null)} />}
      </Modal>
    </>
  );
}

function Geral() {
  const cfg = useFinConfig();
  const [nome, setNome] = useState('');
  const [forma, setForma] = useState('');
  return (
    <div className="grid-2">
      <section className="card">
        <div className="card-head"><h2>Usuários</h2></div>
        <p className="small muted mb">O usuário selecionado no menu é registrado no histórico de cada ação. Somente administradores reabrem caixas fechados.</p>
        {cfg.usuarios.map((u) => (
          <div key={u.id} className="row gap-s mb-xs">
            <input value={u.nome} onChange={(e) => setFinConfig({ usuarios: cfg.usuarios.map((x) => (x.id === u.id ? { ...x, nome: e.target.value } : x)) })} />
            <select value={u.papel} onChange={(e) => {
              const usuarios = cfg.usuarios.map((x) => (x.id === u.id ? { ...x, papel: e.target.value as 'admin' | 'operador' } : x));
              if (!usuarios.some((x) => x.papel === 'admin')) return toast('É preciso ao menos um administrador');
              setFinConfig({ usuarios });
            }} style={{ maxWidth: 140 }}>
              <option value="admin">Administrador</option><option value="operador">Operador</option>
            </select>
            <button className="icon-btn danger" aria-label="Remover usuário" disabled={cfg.usuarios.length <= 1} onClick={() => {
              const usuarios = cfg.usuarios.filter((x) => x.id !== u.id);
              if (!usuarios.some((x) => x.papel === 'admin')) return toast('É preciso ao menos um administrador');
              setFinConfig({ usuarios, usuarioAtivoId: cfg.usuarioAtivoId === u.id ? usuarios[0].id : cfg.usuarioAtivoId });
            }}><X size={15} /></button>
          </div>
        ))}
        <div className="row gap-s mt">
          <input placeholder="Nome do novo usuário" value={nome} onChange={(e) => setNome(e.target.value)} />
          <button className="btn" onClick={() => { if (!nome.trim()) return; setFinConfig({ usuarios: [...cfg.usuarios, { id: uid(), nome: nome.trim(), papel: 'operador' }] }); setNome(''); }}><Plus size={16} /></button>
        </div>
      </section>
      <section className="card">
        <div className="card-head"><h2>Formas de pagamento</h2></div>
        <p className="small muted mb">Usadas no caixa diário e nos lançamentos. “Dinheiro” é tratado como dinheiro físico no caixa.</p>
        <div className="row wrap gap-s">
          {cfg.formasPagamento.map((f) => (
            <span key={f} className="chip chip-muted">
              {f}
              <button className="chip-x" aria-label={`Remover ${f}`} onClick={() => setFinConfig({ formasPagamento: cfg.formasPagamento.filter((x) => x !== f) })}><X size={12} /></button>
            </span>
          ))}
        </div>
        <div className="row gap-s mt">
          <input placeholder="Ex.: Vale-refeição" value={forma} onChange={(e) => setForma(e.target.value)} />
          <button className="btn" onClick={() => { const f = forma.trim(); if (!f || cfg.formasPagamento.includes(f)) return; setFinConfig({ formasPagamento: [...cfg.formasPagamento, f] }); setForma(''); }}><Plus size={16} /></button>
        </div>
      </section>
    </div>
  );
}

function Seguranca() {
  const cfg = useFinConfig();
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  return (
    <section className="card">
      <div className="card-head"><h2>PIN de acesso</h2>{cfg.pinHash ? <Chip tone="ok">Ativo</Chip> : <Chip tone="muted">Desativado</Chip>}</div>
      <p className="small muted mb">Pede um PIN para abrir a Gestão Financeira neste aparelho. Os dados ficam guardados neste navegador (IndexedDB); use também a senha do aparelho e faça backups.</p>
      <div className="form">
        <Field label="Novo PIN (mín. 4 dígitos)"><input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} /></Field>
        <Field label="Repita o PIN"><input type="password" inputMode="numeric" value={pin2} onChange={(e) => setPin2(e.target.value)} /></Field>
      </div>
      <div className="row gap-s mt">
        <button className="btn primary" onClick={async () => {
          if (pin.length < 4) return toast('O PIN precisa ter ao menos 4 caracteres');
          if (pin !== pin2) return toast('Os PINs não conferem');
          const h = await sha256(pin);
          setFinConfig({ pinHash: h });
          sessionStorage.setItem('fin-ok', h);
          setPin(''); setPin2('');
          toast('PIN definido');
        }}>Definir PIN</button>
        {cfg.pinHash && <button className="btn" onClick={async () => { if (await confirmar({ titulo: 'Remover PIN', mensagem: 'O acesso deixará de pedir PIN.', botao: 'Remover' })) setFinConfig({ pinHash: '' }); }}>Remover PIN</button>}
      </div>
    </section>
  );
}

function Backup() {
  const cfg = useFinConfig();
  const ativa = useEmpresaAtiva()!;
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const baixar = async (empresaId?: string, arquivos = true) => {
    setBusy(true);
    try {
      const b = await exportarBackup({ arquivos, empresaId });
      downloadBlob(b, `gestao-financeira-${empresaId ? ativa.nome.replace(/\s+/g, '_') : 'todas'}-${today()}.json`);
      setFinConfig({ ultimoBackup: new Date().toISOString() });
      toast('Backup baixado');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid-2">
      <section className="card">
        <div className="card-head"><h2>Fazer backup</h2></div>
        <p className="small muted mb">Os dados ficam neste navegador. Baixe um backup com frequência e guarde em local seguro (ele contém dados financeiros). Último backup: {cfg.ultimoBackup ? fmtDateTime(cfg.ultimoBackup) : 'nunca'}.</p>
        <div className="col gap-s">
          <button className="btn primary" disabled={busy} onClick={() => baixar(undefined, true)}><Download size={16} /> Todas as empresas (com anexos)</button>
          <button className="btn" disabled={busy} onClick={() => baixar(ativa.id, true)}><Download size={16} /> Só a empresa {ativa.nome}</button>
          <button className="btn ghost" disabled={busy} onClick={() => baixar(undefined, false)}><Download size={16} /> Todas, sem anexos (arquivo menor)</button>
        </div>
      </section>
      <section className="card">
        <div className="card-head"><h2>Restaurar</h2></div>
        <p className="small muted mb">Substitui os dados das empresas contidas no arquivo. Empresas que não estão no backup são mantidas.</p>
        <button className="btn" disabled={busy} onClick={() => ref.current?.click()}><Upload size={16} /> Restaurar backup</button>
        <input ref={ref} type="file" hidden accept=".json,application/json" onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          if (!(await confirmar({ titulo: 'Restaurar backup', mensagem: 'Os dados atuais das empresas contidas no backup serão substituídos pelo conteúdo do arquivo.', botao: 'Restaurar', digitar: 'RESTAURAR' }))) return;
          setBusy(true);
          try {
            await importarBackup(await f.text());
            toast('Backup restaurado');
          } catch (err) {
            alert((err as Error).message);
          } finally {
            setBusy(false);
          }
        }} />
      </section>
    </div>
  );
}

function LixeiraCol({ col }: { col: ColName }) {
  const itens = useLixeira(col) as any[];
  if (!itens.length) return null;
  const nome = (x: any) => x.descricao || x.nome || x.titulo || (x.data ? `Caixa de ${x.data.split('-').reverse().join('/')}` : x.id);
  return (
    <section className="card mb">
      <div className="card-head">
        <h2>{COL_LABEL[col]} ({itens.length})</h2>
        <div className="row gap-s">
          <button className="btn xs" onClick={() => { restaurar(col, itens.map((x) => x.id)); toast('Restaurados'); }}><RotateCcw size={14} /> Restaurar todos</button>
          <button className="btn xs danger" onClick={async () => {
            if (!(await confirmar({ titulo: 'Esvaziar', mensagem: `Apagar definitivamente ${itens.length} item(ns) de ${COL_LABEL[col]}? Não dá para desfazer.`, digitar: itens.length >= 5 ? 'APAGAR' : undefined, botao: 'Apagar definitivamente' }))) return;
            await apagarDefinitivo(col, itens.map((x) => x.id));
          }}><Trash2 size={14} /> Apagar todos</button>
        </div>
      </div>
      <DataTable
        rows={itens}
        vazio=""
        colunas={[
          { label: 'Item', render: (x) => nome(x) },
          { label: 'Excluído em', render: (x) => fmtDateTime(x.deletedAt) },
          { label: 'Por', render: (x) => x.deletedBy ?? '—' },
        ]}
        acoes={(x) => (
          <>
            <button className="btn xs" onClick={() => { restaurar(col, [x.id]); toast('Restaurado'); }}><RotateCcw size={14} /> Restaurar</button>
            <button className="icon-btn danger" aria-label="Apagar definitivamente" onClick={async () => { if (await confirmar({ titulo: 'Apagar definitivamente', mensagem: `“${nome(x)}” será apagado de vez, com seus anexos.`, botao: 'Apagar' })) await apagarDefinitivo(col, [x.id]); }}><Trash2 size={14} /></button>
          </>
        )}
      />
    </section>
  );
}

function Lixeira() {
  const ativa = useEmpresaAtiva()!;
  return (
    <>
      <p className="small muted mb">Itens excluídos da empresa <b>{ativa.nome}</b>. Restaure ou apague definitivamente.</p>
      {COLS.map((c) => <LixeiraCol key={c} col={c} />)}
      <p className="small muted">Se nada aparece acima, a lixeira está vazia.</p>
    </>
  );
}
