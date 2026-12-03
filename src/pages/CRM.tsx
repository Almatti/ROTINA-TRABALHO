import { useMemo, useState } from 'react';
import { MessageCircle, Plus, Trash2, Users, FileText } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol } from '../data/store';
import type { Contato, EtapaFunil } from '../data/types';
import { FUNIL, TIPOS_CONTATO } from '../lib/constants';
import { brl, fmtDate, relDay, today } from '../lib/format';
import { go } from '../lib/nav';
import { Badge, Comments, Empty, Field, Modal, NumInput, PageHeader, Select, Stat, Tabs, confirmar } from '../components/ui';

export const novoContato = (p: Partial<Contato> = {}): Omit<Contato, 'id' | 'createdAt' | 'updatedAt'> => ({
  nome: '', empresa: '', tipo: 'ponto_fixo', telefone: '', email: '', instagram: '', cidade: 'Araçatuba', etapa: 'lead',
  valorPotencial: 0, origem: '', notas: '', interacoes: [], ...p,
});

export const whatsLink = (tel: string) => {
  const d = tel.replace(/\D/g, '');
  return `https://wa.me/${d.length <= 11 ? '55' + d : d}`;
};

export function ContatoModal({ c: inicial, onClose }: { c: Contato | null; onClose: () => void }) {
  const contatos = useCol('contatos');
  const orcs = useCol('orcamentos');
  const c = inicial ? contatos.find((x) => x.id === inicial.id) ?? inicial : null;
  if (!c) return null;
  const up = (patch: Partial<Contato>) => updateItem('contatos', c.id, patch);
  const seus = orcs.filter((o) => o.contatoId === c.id);
  return (
    <Modal
      open
      wide
      title="Contato"
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={() => confirmar() && (removeItem('contatos', c.id), onClose())}>
            <Trash2 size={16} /> Apagar
          </button>
          {c.telefone && (
            <a className="btn" href={whatsLink(c.telefone)} target="_blank" rel="noreferrer">
              <MessageCircle size={16} /> WhatsApp
            </a>
          )}
          <button className="btn primary" onClick={onClose}>
            Pronto
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Nome">
          <input value={c.nome} autoFocus={!c.nome} onChange={(e) => up({ nome: e.target.value })} />
        </Field>
        <Field label="Empresa / estabelecimento">
          <input value={c.empresa} onChange={(e) => up({ empresa: e.target.value })} />
        </Field>
        <Field label="Tipo">
          <Select value={c.tipo} onChange={(v) => up({ tipo: v })} options={TIPOS_CONTATO} />
        </Field>
        <Field label="Etapa do funil">
          <Select value={c.etapa} onChange={(v) => up({ etapa: v })} options={Object.fromEntries(Object.entries(FUNIL).map(([k, v]) => [k, v.label]))} />
        </Field>
        <Field label="Telefone / WhatsApp">
          <input type="tel" value={c.telefone} onChange={(e) => up({ telefone: e.target.value })} placeholder="(18) 9…" />
        </Field>
        <Field label="E-mail">
          <input type="email" value={c.email} onChange={(e) => up({ email: e.target.value })} />
        </Field>
        <Field label="Instagram">
          <input value={c.instagram} onChange={(e) => up({ instagram: e.target.value })} />
        </Field>
        <Field label="Cidade">
          <input value={c.cidade} onChange={(e) => up({ cidade: e.target.value })} />
        </Field>
        <Field label="Valor potencial (R$)">
          <NumInput prefix="R$" value={c.valorPotencial} onChange={(n) => up({ valorPotencial: n })} />
        </Field>
        <Field label="Como chegou (origem)">
          <input list="origens" value={c.origem} onChange={(e) => up({ origem: e.target.value })} />
          <datalist id="origens">
            {['Instagram', 'Google', 'Indicação', 'WhatsApp', 'Site', 'Visita', 'Evento'].map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </Field>
        <Field label="Próximo contato (lembrete)">
          <input type="date" value={c.proximoContato ?? ''} onChange={(e) => up({ proximoContato: e.target.value || undefined })} />
        </Field>
        <Field label="Notas" full>
          <textarea rows={3} value={c.notas} onChange={(e) => up({ notas: e.target.value })} placeholder="Preferências, consumo médio, dia de entrega…" />
        </Field>
      </div>
      {seus.length > 0 && (
        <>
          <div className="section-title">Orçamentos</div>
          {seus.map((o) => (
            <div key={o.id} className="list-item click" onClick={() => go('orcamentos')}>
              <FileText size={16} />
              <span className="grow">
                Nº {o.numero} — {o.titulo}
              </span>
              <Badge>{o.status}</Badge>
            </div>
          ))}
        </>
      )}
      <div className="section-title">Histórico de conversas</div>
      <Comments items={c.interacoes} onChange={(v) => up({ interacoes: v })} placeholder="Ex.: Liguei, pediu orçamento para 50 L no sábado…" />
    </Modal>
  );
}

export default function CRM() {
  const contatos = useCol('contatos');
  const [vista, setVista] = useState<'funil' | 'lista'>('funil');
  const [aberto, setAberto] = useState<Contato | null>(null);
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');

  const lista = useMemo(
    () =>
      contatos.filter(
        (c) => (!busca || (c.nome + c.empresa + c.telefone + c.cidade).toLowerCase().includes(busca.toLowerCase())) && (!tipo || c.tipo === tipo),
      ),
    [contatos, busca, tipo],
  );
  const abertos = contatos.filter((c) => !['fechado', 'perdido'].includes(c.etapa));
  const followAtrasado = contatos.filter((c) => c.proximoContato && c.proximoContato <= today() && !['fechado', 'perdido'].includes(c.etapa));
  const fechados = contatos.filter((c) => c.etapa === 'fechado').length;
  const perdidos = contatos.filter((c) => c.etapa === 'perdido').length;

  return (
    <>
      <PageHeader
        title="Clientes (CRM)"
        subtitle="Pontos fixos, contratantes de eventos, fornecedores e parceiros. Acompanhe cada conversa até fechar."
        actions={
          <button className="btn primary" onClick={() => setAberto(addItem('contatos', novoContato()))}>
            <Plus size={16} /> Novo contato
          </button>
        }
      />
      <div className="grid grid-4 mb">
        <Stat label="Em negociação" value={abertos.length} hint={brl(abertos.reduce((s, c) => s + c.valorPotencial, 0)) + ' em potencial'} />
        <Stat label="Retornos para hoje/atrasados" value={followAtrasado.length} tone={followAtrasado.length ? 'alerta' : undefined} />
        <Stat label="Fechados" value={fechados} tone="bom" />
        <Stat label="Taxa de fechamento" value={fechados + perdidos ? Math.round((fechados / (fechados + perdidos)) * 100) + '%' : '—'} hint="fechados ÷ (fechados + perdidos)" />
      </div>
      {followAtrasado.length > 0 && (
        <div className="alert mb">
          <span>
            <b>Retornar hoje:</b> {followAtrasado.map((c) => c.nome || c.empresa).join(', ')}
          </span>
        </div>
      )}
      <Tabs value={vista} onChange={setVista} tabs={[{ id: 'funil', label: 'Funil' }, { id: 'lista', label: 'Lista' }]} />
      <div className="toolbar">
        <input type="search" className="search" placeholder="Buscar nome, telefone, cidade…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Todos os tipos</option>
          {Object.entries(TIPOS_CONTATO).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>

      {contatos.length === 0 && <Empty icon={<Users size={32} />} title="Nenhum contato ainda" text="Cadastre clientes e pessoas interessadas para não perder nenhum retorno." />}

      {vista === 'funil' && contatos.length > 0 && (
        <div className="kanban">
          {(Object.keys(FUNIL) as EtapaFunil[]).map((e) => {
            const its = lista.filter((c) => c.etapa === e);
            return (
              <div
                key={e}
                className="kcol"
                onDragOver={(ev) => ev.preventDefault()}
                onDrop={(ev) => {
                  const id = ev.dataTransfer.getData('text/plain');
                  if (id) updateItem('contatos', id, { etapa: e });
                }}
              >
                <div className="kcol-head">
                  <span style={{ color: FUNIL[e].cor }}>{FUNIL[e].label}</span>
                  <Badge>{its.length}</Badge>
                </div>
                {its.map((c) => (
                  <div key={c.id} className="kcard" draggable onDragStart={(ev) => ev.dataTransfer.setData('text/plain', c.id)} onClick={() => setAberto(c)}>
                    <strong style={{ fontWeight: 500 }}>{c.nome || c.empresa || 'Sem nome'}</strong>
                    <div className="kcard-meta">
                      {c.empresa && c.nome && <span>{c.empresa}</span>}
                      <Badge>{TIPOS_CONTATO[c.tipo]}</Badge>
                      {c.valorPotencial > 0 && <span>{brl(c.valorPotencial)}</span>}
                      {c.proximoContato && <span className={c.proximoContato <= today() ? 'warn' : ''}>↻ {relDay(c.proximoContato)}</span>}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {vista === 'lista' && contatos.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nome</th>
                <th>Tipo</th>
                <th>Cidade</th>
                <th>Etapa</th>
                <th>Próximo contato</th>
                <th className="num">Potencial</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id} className="click" onClick={() => setAberto(c)}>
                  <td>
                    {c.nome || '—'}
                    {c.empresa && <div className="small muted">{c.empresa}</div>}
                  </td>
                  <td>{TIPOS_CONTATO[c.tipo]}</td>
                  <td>{c.cidade}</td>
                  <td>
                    <Badge cor={FUNIL[c.etapa].cor}>{FUNIL[c.etapa].label}</Badge>
                  </td>
                  <td>{c.proximoContato ? fmtDate(c.proximoContato) : '—'}</td>
                  <td className="num">{brl(c.valorPotencial)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ContatoModal c={aberto} onClose={() => setAberto(null)} />
    </>
  );
}
