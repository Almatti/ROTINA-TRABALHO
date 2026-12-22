// Telas de cadastro que só a equipe virtual usa: estoque, barris na rua, rotas e documentos.
import { useState } from 'react';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol } from '../data/store';
import type { BarrilFora, Documento, ItemEstoque, Servico } from '../data/types';
import { Badge, Card, Field, FileThumb, FileViewer, Modal, NumInput, Select, UploadButton, confirmar, toast } from '../components/ui';
import { CATEGORIAS_DOCUMENTO, TIPOS_SERVICO } from '../lib/constants';
import { concluirServico, novoServico, roteiro } from '../lib/equipe';
import { addDays, copyText, fmtDate, num, relDay, today } from '../lib/format';

const Rodape = ({ onApagar, onClose }: { onApagar: () => void; onClose: () => void }) => (
  <>
    <button className="btn danger" onClick={() => confirmar() && (onApagar(), onClose())}><Trash2 size={16} /> Apagar</button>
    <button className="btn primary" onClick={onClose}>Pronto</button>
  </>
);

// ---------- Estoque ----------
function ItemModal({ id, onClose }: { id: string; onClose: () => void }) {
  const e = useCol('estoque').find((x) => x.id === id);
  const [mov, setMov] = useState(0);
  if (!e) return null;
  const up = (p: Partial<ItemEstoque>) => updateItem('estoque', e.id, p);
  const mover = (sinal: 1 | -1) => {
    if (mov <= 0) return toast('Digite a quantidade');
    if (sinal < 0 && mov > e.qtd) return toast(`Só há ${num(e.qtd)} ${e.unidade} no estoque`);
    up({ qtd: e.qtd + sinal * mov, contadoEm: e.contadoEm ?? today() });
    setMov(0);
    toast('Estoque atualizado');
  };
  return (
    <Modal open title={e.nome || 'Item do estoque'} onClose={onClose} footer={<Rodape onApagar={() => removeItem('estoque', e.id)} onClose={onClose} />}>
      <div className="form">
        <Field label="Nome" full><input value={e.nome} autoFocus={!e.nome} onChange={(x) => up({ nome: x.target.value })} /></Field>
        <Field label="Tipo"><Select value={e.tipo} onChange={(v) => up({ tipo: v })} options={{ chopp: 'Chopp', insumo: 'Gás, copos e peças' }} /></Field>
        <Field label="Unidade" hint="Chopp: use L (litros)"><input value={e.unidade} onChange={(x) => up({ unidade: x.target.value })} /></Field>
        <Field label={`Contei agora (${e.unidade})`} hint="Troca o total e marca a contagem de hoje">
          <NumInput value={e.qtd} onChange={(n) => up({ qtd: n, contadoEm: today() })} />
        </Field>
        <Field label={`Mínimo (${e.unidade})`} hint="Abaixo disso, eu aviso"><NumInput value={e.minimo} onChange={(n) => up({ minimo: n })} /></Field>
        <Field label="Menor validade" full><input type="date" value={e.validade ?? ''} onChange={(x) => up({ validade: x.target.value || undefined })} /></Field>
      </div>
      {e.qtd === 0 && !e.contadoEm && <button className="btn small mt" onClick={() => up({ contadoEm: today() })}>Contei e não tem nenhum</button>}
      <div className="section-title">Entrou ou saiu</div>
      <div className="row gap-s">
        <NumInput value={mov} onChange={setMov} placeholder="Quantidade" />
        <button className="btn" onClick={() => mover(1)}>Entrou</button>
        <button className="btn" onClick={() => mover(-1)}>Saiu</button>
      </div>
    </Modal>
  );
}

function BarrilModal({ id, onClose }: { id: string; onClose: () => void }) {
  const b = useCol('barris').find((x) => x.id === id);
  if (!b) return null;
  const up = (p: Partial<BarrilFora>) => updateItem('barris', b.id, p);
  return (
    <Modal open title="Barris com cliente" onClose={onClose} footer={<Rodape onApagar={() => removeItem('barris', b.id)} onClose={onClose} />}>
      <div className="form">
        <Field label="Cliente"><input list="eq-clientes" value={b.clienteNome} autoFocus={!b.clienteNome} onChange={(x) => up({ clienteNome: x.target.value })} /></Field>
        <Field label="Telefone"><input type="tel" value={b.telefone} onChange={(x) => up({ telefone: x.target.value })} /></Field>
        <Field label="Quantos barris"><NumInput value={b.qtd} onChange={(n) => up({ qtd: n })} /></Field>
        <Field label="Saiu em"><input type="date" value={b.saiuEm} onChange={(x) => x.target.value && up({ saiuEm: x.target.value })} /></Field>
        <Field label="Deve voltar em"><input type="date" value={b.voltaEm ?? ''} onChange={(x) => up({ voltaEm: x.target.value || undefined })} /></Field>
        <Field label="Detalhes" full><input value={b.descricao} placeholder="Ex.: 2 de 50 L e 1 extratora" onChange={(x) => up({ descricao: x.target.value })} /></Field>
      </div>
      <ListaClientes />
    </Modal>
  );
}

function ListaClientes() {
  const contatos = useCol('contatos');
  return <datalist id="eq-clientes">{contatos.map((c) => <option key={c.id} value={c.nome || c.empresa} />)}</datalist>;
}

export function DadosEstoque() {
  const itens = useCol('estoque');
  const barris = useCol('barris');
  const [item, setItem] = useState<string | null>(null);
  const [barril, setBarril] = useState<string | null>(null);
  const fora = barris.filter((b) => !b.devolvidoEm).sort((a, b) => (a.voltaEm ?? '9').localeCompare(b.voltaEm ?? '9'));
  return (
    <div className="grid grid-2">
      <Card
        title="Estoque"
        actions={<button className="btn small" onClick={() => setItem(addItem('estoque', { nome: '', tipo: 'chopp', unidade: 'L', qtd: 0, minimo: 0 }).id)}><Plus size={14} /> Item</button>}
      >
        {itens.length === 0 && <p className="muted">Nenhum item. Na aba Avisos, toque em “Montar a lista”.</p>}
        <div className="list">
          {itens.map((e) => {
            const baixo = !!e.contadoEm && e.minimo > 0 && e.qtd < e.minimo;
            return (
              <button key={e.id} className="list-item click linha-btn" onClick={() => setItem(e.id)}>
                <span className="grow">{e.nome || 'Sem nome'}<br /><small className="muted">{e.contadoEm ? `mínimo ${num(e.minimo)} ${e.unidade}` : 'ainda não contado'}</small></span>
                {baixo && <Badge cor="#d9445a">Baixo</Badge>}
                <b>{e.contadoEm ? `${num(e.qtd)} ${e.unidade}` : '—'}</b>
              </button>
            );
          })}
        </div>
      </Card>
      <Card
        title={`Barris com clientes (${num(fora.reduce((s, b) => s + b.qtd, 0))})`}
        actions={<button className="btn small" onClick={() => setBarril(addItem('barris', { clienteNome: '', telefone: '', qtd: 1, descricao: '', saiuEm: today(), voltaEm: addDays(today(), 3) }).id)}><Plus size={14} /> Anotar</button>}
      >
        {fora.length === 0 && <p className="muted">Nenhum barril na rua.</p>}
        <div className="list">
          {fora.map((b) => (
            <div key={b.id} className="list-item">
              <button className="linha-btn grow" onClick={() => setBarril(b.id)}>
                {num(b.qtd)}x {b.clienteNome || 'Sem cliente'}<br />
                <small className={b.voltaEm && b.voltaEm < today() ? 'bad' : 'muted'}>{b.voltaEm ? `volta: ${relDay(b.voltaEm)}` : 'sem data para voltar'}</small>
              </button>
              <button className="btn small" onClick={() => (updateItem('barris', b.id, { devolvidoEm: today() }), toast('Barris devolvidos'))}><Check size={14} /> Voltou</button>
            </div>
          ))}
        </div>
      </Card>
      {item && <ItemModal key={item} id={item} onClose={() => setItem(null)} />}
      {barril && <BarrilModal key={barril} id={barril} onClose={() => setBarril(null)} />}
    </div>
  );
}

// ---------- Rotas ----------
function ServicoModal({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useCol('servicos').find((x) => x.id === id);
  const contatos = useCol('contatos');
  if (!s) return null;
  const up = (p: Partial<Servico>) => updateItem('servicos', s.id, p);
  const encerrado = s.status === 'feito' || s.status === 'cancelado';
  return (
    <Modal
      open
      title={TIPOS_SERVICO[s.tipo]}
      onClose={onClose}
      footer={
        <>
          {!encerrado && <button className="btn" onClick={() => (up({ status: 'cancelado' }), toast('Cancelado'), onClose())}>Cancelar serviço</button>}
          <Rodape onApagar={() => removeItem('servicos', s.id)} onClose={onClose} />
        </>
      }
    >
      <div className="form">
        <Field label="O que é"><Select value={s.tipo} onChange={(v) => up({ tipo: v })} options={TIPOS_SERVICO} /></Field>
        <Field label="Cliente">
          <input
            list="eq-clientes"
            value={s.clienteNome}
            autoFocus={!s.clienteNome}
            onChange={(x) => {
              const c = contatos.find((k) => (k.nome || k.empresa) === x.target.value);
              up({ clienteNome: x.target.value, ...(c ? { telefone: c.telefone || s.telefone, cidade: c.cidade || s.cidade } : {}) });
            }}
          />
        </Field>
        <Field label="Data"><input type="date" value={s.data} onChange={(x) => x.target.value && up({ data: x.target.value })} /></Field>
        <Field label="Horário"><input type="time" value={s.hora ?? ''} onChange={(x) => up({ hora: x.target.value || undefined })} /></Field>
        <Field label="Endereço" full><input value={s.endereco} placeholder="Rua, número, bairro e referência" onChange={(x) => up({ endereco: x.target.value })} /></Field>
        <Field label="Cidade"><input value={s.cidade} onChange={(x) => up({ cidade: x.target.value })} /></Field>
        <Field label="Telefone"><input type="tel" value={s.telefone} onChange={(x) => up({ telefone: x.target.value })} /></Field>
        <Field label="Quem vai fazer"><input value={s.responsavel} onChange={(x) => up({ responsavel: x.target.value })} /></Field>
        {s.tipo === 'entrega' && <Field label="Barris que ficam com o cliente" hint="Ao concluir, eu anoto para buscar em 3 dias"><NumInput value={s.barris} onChange={(n) => up({ barris: n })} /></Field>}
        {(s.tipo === 'assepsia' || s.tipo === 'manutencao') && <Field label="Repetir a cada (dias)" hint="Siga o fabricante e o combinado. Vazio = não repete"><NumInput value={s.repetirDias} onChange={(n) => up({ repetirDias: Math.round(n) })} /></Field>}
        <Field label="Detalhes" full><textarea rows={2} value={s.detalhes} placeholder="Ex.: 100 L de pilsen, tomada 220 V" onChange={(x) => up({ detalhes: x.target.value })} /></Field>
      </div>
      <ListaClientes />
    </Modal>
  );
}

export function DadosRotas() {
  const servicos = useCol('servicos');
  const [sel, setSel] = useState<string | null>(null);
  const abertos = servicos.filter((s) => s.status === 'agendado' || s.status === 'confirmado').sort((a, b) => (a.data + (a.hora ?? '99')).localeCompare(b.data + (b.hora ?? '99')));
  const feitos = servicos.filter((s) => s.status === 'feito').sort((a, b) => (b.feitoEm ?? '').localeCompare(a.feitoEm ?? '')).slice(0, 5);
  const dias = [...new Set(abertos.map((s) => s.data))];
  return (
    <>
    <Card title="Agenda de rotas" actions={<button className="btn small primary" onClick={() => setSel(addItem('servicos', novoServico()).id)}><Plus size={14} /> Marcar</button>}>
      {abertos.length === 0 && <p className="muted">Nada marcado. Toque em “Marcar” para anotar uma entrega, recolha ou assepsia.</p>}
      {dias.map((dia) => {
        const doDia = abertos.filter((s) => s.data === dia);
        return (
          <div key={dia}>
            <div className="row between">
              <div className="section-title">{relDay(dia)} ({fmtDate(dia)})</div>
              <button className="btn small subtle" onClick={() => copyText(`Rota ${fmtDate(dia)}\n\n${roteiro(doDia)}`).then(() => toast('Rota copiada'))}><Copy size={14} /> Copiar rota</button>
            </div>
            <div className="list">
              {doDia.map((s) => (
                <div key={s.id} className="list-item">
                  <button className="linha-btn grow" onClick={() => setSel(s.id)}>
                    <b>{s.hora || 'Sem horário'}</b> {TIPOS_SERVICO[s.tipo]}: {s.clienteNome || 'sem cliente'}<br />
                    <small className={s.endereco ? 'muted' : 'bad'}>{s.endereco ? `${s.endereco}, ${s.cidade}` : 'Falta o endereço'}</small>
                  </button>
                  {s.status === 'confirmado' && <Badge cor="#2f9e6e">Confirmado</Badge>}
                  <button className="btn small" onClick={() => toast(concluirServico(s))}><Check size={14} /> Feito</button>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {feitos.length > 0 && (
        <>
          <div className="section-title">Últimos feitos</div>
          <div className="list">
            {feitos.map((s) => (
              <button key={s.id} className="list-item click linha-btn" onClick={() => setSel(s.id)}>
                <span className="grow">{TIPOS_SERVICO[s.tipo]}: {s.clienteNome || 'sem cliente'}</span>
                <small className="muted">{fmtDate(s.feitoEm)}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </Card>
    {sel && <ServicoModal key={sel} id={sel} onClose={() => setSel(null)} />}
    </>
  );
}

// ---------- Documentos ----------
function DocModal({ id, onClose }: { id: string; onClose: () => void }) {
  const d = useCol('documentos').find((x) => x.id === id);
  const [ver, setVer] = useState(false);
  if (!d) return null;
  const up = (p: Partial<Documento>) => updateItem('documentos', d.id, p);
  return (
    <>
      <Modal open title={d.nome || 'Documento'} onClose={onClose} footer={<Rodape onApagar={() => removeItem('documentos', d.id)} onClose={onClose} />}>
        <div className="form">
          <Field label="Nome" full><input value={d.nome} autoFocus={!d.nome} onChange={(x) => up({ nome: x.target.value })} /></Field>
          <Field label="Categoria"><Select value={d.categoria} onChange={(v) => up({ categoria: v })} options={CATEGORIAS_DOCUMENTO.map((c) => [c, c] as [string, string])} /></Field>
          {!d.semVencimento && <Field label="Vence em"><input type="date" value={d.vencimento ?? ''} onChange={(x) => up({ vencimento: x.target.value || undefined })} /></Field>}
          <label className="row gap-s full"><input type="checkbox" checked={d.semVencimento} onChange={(x) => up({ semVencimento: x.target.checked })} /> Não tem vencimento</label>
          <Field label="Onde está e observações" full><textarea rows={2} value={d.notas} onChange={(x) => up({ notas: x.target.value })} /></Field>
          <div className="row gap-s full">
            {d.arquivo && <div style={{ width: 90 }}><FileThumb file={d.arquivo} className="att-thumb" onClick={() => setVer(true)} /></div>}
            <UploadButton multiple={false} accept="image/*,application/pdf" label={d.arquivo ? 'Trocar arquivo' : 'Anexar foto ou PDF'} onFiles={([a]) => up({ arquivo: a })} />
          </div>
        </div>
      </Modal>
      <FileViewer file={ver && d.arquivo ? d.arquivo : null} onClose={() => setVer(false)} />
    </>
  );
}

export function DadosAdministrativo() {
  const docs = useCol('documentos');
  const [sel, setSel] = useState<string | null>(null);
  const lista = [...docs].sort((a, b) => (a.semVencimento ? '9' : a.vencimento ?? '0').localeCompare(b.semVencimento ? '9' : b.vencimento ?? '0'));
  return (
    <>
    <Card title="Documentos" actions={<button className="btn small" onClick={() => setSel(addItem('documentos', { nome: '', categoria: 'Empresa', semVencimento: false, notas: '' }).id)}><Plus size={14} /> Documento</button>}>
      {lista.length === 0 && <p className="muted">Nenhum documento. Na aba Avisos, toque em “Criar a lista”.</p>}
      <div className="list">
        {lista.map((d) => (
          <button key={d.id} className="list-item click linha-btn" onClick={() => setSel(d.id)}>
            <span className="grow">{d.nome || 'Sem nome'}<br /><small className="muted">{d.categoria}</small></span>
            <small className={!d.semVencimento && d.vencimento && d.vencimento < today() ? 'bad' : 'muted'}>{d.semVencimento ? 'sem vencimento' : d.vencimento ? fmtDate(d.vencimento) : 'falta a data'}</small>
          </button>
        ))}
      </div>
    </Card>
    {sel && <DocModal key={sel} id={sel} onClose={() => setSel(null)} />}
    </>
  );
}
