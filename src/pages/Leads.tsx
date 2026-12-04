import { useEffect, useMemo, useState } from 'react';
import { Copy, ExternalLink, Instagram, MapPin, MessageCircle, Phone, Plus, Sparkles, Target, Trash2, UserPlus, X } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol, useConfig } from '../data/store';
import type { Lead, StatusLead } from '../data/types';
import { copyText, fmtDate, startOfWeek, today } from '../lib/format';
import { Badge, Empty, Field, Modal, PageHeader, Select, Stat, confirmar, toast } from '../components/ui';
import { novoContato, whatsLink } from './CRM';

export const STATUS_LEAD: Record<StatusLead, { label: string; cor: string }> = {
  novo: { label: 'Novo', cor: '#6c4fd8' },
  contatado: { label: 'Já chamei', cor: '#3b6fb6' },
  respondeu: { label: 'Respondeu', cor: '#c77d22' },
  cliente: { label: 'Virou cliente', cor: '#2f9e6e' },
  descartado: { label: 'Descartado', cor: '#8a8f98' },
};

const PARA = { jk: 'JK CHOPP', bru: 'Meus serviços (marketing/design)' };

type Captado = Omit<Lead, 'createdAt' | 'updatedAt' | 'status' | 'notas' | 'origemId' | 'contatoId'>;

const novoLead = (p: Partial<Lead> = {}): Omit<Lead, 'id' | 'createdAt' | 'updatedAt'> => ({
  nome: '', categoria: '', cidade: 'Araçatuba', endereco: '', telefone: '', whatsapp: '', instagram: '', site: '', mapsUrl: '',
  fonte: '', motivo: '', para: 'jk', status: 'novo', notas: '', capturadoEm: today(), ...p,
});

export function mensagemAbordagem(l: Lead, nome: string) {
  if (l.para === 'bru')
    return `Oi, tudo bem? Aqui é a ${nome}. Trabalho com marketing, social media e design para negócios de Araçatuba e região. Conheci a ${l.nome} e tive algumas ideias para as redes de vocês. Posso te mostrar em 5 minutos, sem compromisso?`;
  return `Oi, tudo bem? Aqui é a ${nome}, da JK CHOPP, de Araçatuba. Trabalhamos com chopp por litro para eventos e pontos fixos: Brahma, Heineken, Amstel e as nossas JK. Conheci a ${l.nome} e acho que pode ser uma boa parceria. Posso te mandar nossa tabela?`;
}

const igUrl = (ig: string) => (ig.startsWith('http') ? ig : `https://instagram.com/${ig.replace('@', '')}`);
const telUrl = (t: string) => `tel:${t.split('/')[0].replace(/\D/g, '')}`;
const mapsBusca = (l: Pick<Lead, 'nome' | 'cidade'>) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${l.nome} ${l.cidade}`)}`;

function useCaptados() {
  const [dados, setDados] = useState<{ atualizadoEm: string; leads: Captado[] } | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => {
    fetch('/leads.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setDados)
      .catch(() => setErro(true));
  }, []);
  return { dados, erro };
}

function LeadCard({ l, onOpen }: { l: Lead; onOpen: (l: Lead) => void }) {
  const cfg = useConfig();
  const zap = l.whatsapp || '';
  return (
    <div className="card lead-card">
      <div className="row between gap-s" style={{ alignItems: 'flex-start' }}>
        <h3 className="click" onClick={() => onOpen(l)}>{l.nome || 'Sem nome'}</h3>
        <Badge cor={STATUS_LEAD[l.status].cor}>{STATUS_LEAD[l.status].label}</Badge>
      </div>
      <div className="kcard-meta">
        {l.categoria && <span>{l.categoria}</span>}
        <span>{l.cidade}</span>
        <span>desde {fmtDate(l.capturadoEm)}</span>
      </div>
      {l.motivo && <p className="small mt">{l.motivo}</p>}
      {l.endereco && (
        <p className="small muted mt row gap-s">
          <MapPin size={14} /> {l.endereco}
        </p>
      )}
      <div className="row gap-s mt lead-status">
        <span className="small muted">Situação</span>
        <Select value={l.status} onChange={(v) => updateItem('leads', l.id, { status: v })} options={Object.fromEntries(Object.entries(STATUS_LEAD).map(([k, v]) => [k, v.label]))} />
      </div>
      <div className="row gap-s wrap mt">
        {l.telefone && (
          <a className="btn small" href={telUrl(l.telefone)}>
            <Phone size={14} /> Ligar
          </a>
        )}
        {zap && (
          <a className="btn small" href={whatsLink(zap)} target="_blank" rel="noreferrer">
            <MessageCircle size={14} /> WhatsApp
          </a>
        )}
        {l.instagram && (
          <a className="btn small" href={igUrl(l.instagram)} target="_blank" rel="noreferrer">
            <Instagram size={14} /> Instagram
          </a>
        )}
        <a className="btn small" href={l.mapsUrl || mapsBusca(l)} target="_blank" rel="noreferrer">
          <MapPin size={14} /> Mapa
        </a>
        <button className="btn small" onClick={() => copyText(mensagemAbordagem(l, cfg.nomeUsuaria)).then(() => toast('Mensagem copiada. É só colar no WhatsApp ou na DM.'))}>
          <Copy size={14} /> Mensagem pronta
        </button>
        <button className="btn small subtle" onClick={() => onOpen(l)}>
          Detalhes
        </button>
      </div>
    </div>
  );
}

function LeadModal({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const leads = useCol('leads');
  const cfg = useConfig();
  const l = lead ? leads.find((x) => x.id === lead.id) ?? lead : null;
  if (!l) return null;
  const up = (p: Partial<Lead>) => updateItem('leads', l.id, p);
  const paraCRM = () => {
    const c = addItem(
      'contatos',
      novoContato({
        nome: '', empresa: l.nome, telefone: l.whatsapp || l.telefone, instagram: l.instagram, cidade: l.cidade,
        tipo: /buffet|evento|chácara|estância|festa/i.test(l.categoria) ? 'evento' : l.para === 'jk' ? 'ponto_fixo' : 'outro',
        etapa: l.status === 'respondeu' ? 'contato' : 'lead', origem: 'Prospecção (Leads)',
        notas: [l.motivo, l.endereco, l.notas].filter(Boolean).join('\n'),
      }),
    );
    up({ contatoId: c.id });
    toast('Levado para Clientes (CRM)');
  };
  return (
    <Modal
      open
      wide
      title="Lead"
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={() => confirmar() && (removeItem('leads', l.id), onClose())}>
            <Trash2 size={16} /> Apagar
          </button>
          {l.contatoId ? (
            <a className="btn" href="#/crm">Ver no CRM</a>
          ) : (
            <button className="btn" onClick={paraCRM}>
              <UserPlus size={16} /> Levar para o CRM
            </button>
          )}
          <button className="btn primary" onClick={onClose}>Pronto</button>
        </>
      }
    >
      <div className="form">
        <Field label="Nome do negócio">
          <input value={l.nome} onChange={(e) => up({ nome: e.target.value })} />
        </Field>
        <Field label="Tipo de negócio">
          <input value={l.categoria} onChange={(e) => up({ categoria: e.target.value })} placeholder="Ex.: buffet, bar, chácara" />
        </Field>
        <Field label="Para quem é este lead">
          <Select value={l.para} onChange={(v) => up({ para: v })} options={PARA} />
        </Field>
        <Field label="Situação">
          <Select value={l.status} onChange={(v) => up({ status: v })} options={Object.fromEntries(Object.entries(STATUS_LEAD).map(([k, v]) => [k, v.label]))} />
        </Field>
        <Field label="Telefone">
          <input value={l.telefone} onChange={(e) => up({ telefone: e.target.value })} inputMode="tel" />
        </Field>
        <Field label="WhatsApp">
          <input value={l.whatsapp} onChange={(e) => up({ whatsapp: e.target.value })} inputMode="tel" />
        </Field>
        <Field label="Instagram">
          <input value={l.instagram} onChange={(e) => up({ instagram: e.target.value })} placeholder="@perfil" />
        </Field>
        <Field label="Site">
          <input value={l.site} onChange={(e) => up({ site: e.target.value })} />
        </Field>
        <Field label="Cidade">
          <input value={l.cidade} onChange={(e) => up({ cidade: e.target.value })} />
        </Field>
        <Field label="Endereço">
          <input value={l.endereco} onChange={(e) => up({ endereco: e.target.value })} />
        </Field>
        <Field label="Por que é um bom lead" full>
          <textarea rows={2} value={l.motivo} onChange={(e) => up({ motivo: e.target.value })} />
        </Field>
        <Field label="Anotações da conversa" full>
          <textarea rows={3} value={l.notas} onChange={(e) => up({ notas: e.target.value })} placeholder="Com quem falou, o que respondeu, quando chamar de novo…" />
        </Field>
        <Field label="Mensagem pronta para abordar" full hint="Copie e ajuste antes de enviar.">
          <textarea rows={4} readOnly value={mensagemAbordagem(l, cfg.nomeUsuaria)} />
        </Field>
      </div>
      {l.fonte && (
        <p className="small muted mt">
          Fonte:{' '}
          <a href={l.fonte} target="_blank" rel="noreferrer">
            {l.fonte} <ExternalLink size={12} />
          </a>
        </p>
      )}
    </Modal>
  );
}

export default function Leads() {
  const leads = useCol('leads');
  const { dados, erro } = useCaptados();
  const [filtro, setFiltro] = useState<StatusLead | 'ativos' | 'todos'>('ativos');
  const [aberto, setAberto] = useState<Lead | null>(null);

  const jaVistos = useMemo(() => new Set(leads.map((l) => l.origemId).filter(Boolean)), [leads]);
  const novosCaptados = (dados?.leads ?? []).filter((c) => !jaVistos.has(c.id));

  const salvar = (c: Captado, status: StatusLead = 'novo') => {
    const { id, ...resto } = c;
    addItem('leads', novoLead({ ...resto, origemId: id, status }));
  };

  const semana = startOfWeek();
  const lista = leads
    .filter((l) => (filtro === 'todos' ? true : filtro === 'ativos' ? !['cliente', 'descartado'].includes(l.status) : l.status === filtro))
    .sort((a, b) => b.capturadoEm.localeCompare(a.capturadoEm));
  const ativos = leads.filter((l) => l.status !== 'descartado');

  return (
    <>
      <PageHeader
        title="Leads"
        subtitle="Negócios para prospectar. Toda semana chegam novos leads captados no Google Maps, em guias da cidade e nas redes."
        actions={
          <button className="btn primary" onClick={() => setAberto(addItem('leads', novoLead()))}>
            <Plus size={16} /> Novo lead
          </button>
        }
      />

      <div className="grid grid-4 mb">
        <Stat label="Na lista" value={ativos.length} hint={`${leads.filter((l) => l.capturadoEm >= semana).length} esta semana`} />
        <Stat label="Já chamei" value={leads.filter((l) => l.status === 'contatado').length} />
        <Stat label="Responderam" value={leads.filter((l) => l.status === 'respondeu').length} />
        <Stat label="Viraram clientes" value={leads.filter((l) => l.status === 'cliente').length} tone="bom" />
      </div>

      {novosCaptados.length > 0 && (
        <div className="card destaque-card mb">
          <div className="card-head">
            <h2 className="row gap-s">
              <Sparkles size={18} /> {novosCaptados.length} lead{novosCaptados.length > 1 ? 's' : ''} novo{novosCaptados.length > 1 ? 's' : ''} para você
            </h2>
            <button className="btn small primary" onClick={() => (novosCaptados.forEach((c) => salvar(c)), toast('Leads salvos na sua lista'))}>
              Salvar todos
            </button>
          </div>
          <p className="small muted mb">
            Captados em {fmtDate(dados?.atualizadoEm)}. São dados públicos: confira o telefone antes de ligar.
          </p>
          <div className="list">
            {novosCaptados.map((c) => (
              <div key={c.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                <div className="grow" style={{ minWidth: 0 }}>
                  <b>{c.nome}</b>
                  <div className="small muted">
                    {c.categoria} · {c.endereco || c.cidade}
                  </div>
                  <div className="small">{c.motivo}</div>
                </div>
                <div className="row gap-s">
                  <button className="btn small" onClick={() => salvar(c)}>
                    <Plus size={14} /> Salvar
                  </button>
                  <button className="icon-btn subtle" onClick={() => salvar(c, 'descartado')} aria-label="Descartar" title="Descartar">
                    <X size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {erro && <p className="small muted mb">Não consegui buscar os leads novos agora. Confira a internet e abra a tela de novo.</p>}

      <div className="toolbar">
        {(['ativos', 'novo', 'contatado', 'respondeu', 'cliente', 'descartado', 'todos'] as const).map((f) => (
          <button key={f} className={`chip ${filtro === f ? 'active' : ''}`} onClick={() => setFiltro(f)}>
            {f === 'ativos' ? 'Em aberto' : f === 'todos' ? 'Todos' : STATUS_LEAD[f].label}
          </button>
        ))}
      </div>

      {lista.length === 0 ? (
        <Empty
          icon={<Target size={32} />}
          title="Nenhum lead aqui"
          text={novosCaptados.length ? 'Salve os leads novos acima para começar a prospectar.' : 'Adicione um negócio que você quer conquistar, ou aguarde os leads da semana.'}
        />
      ) : (
        <div className="cards">
          {lista.map((l) => (
            <LeadCard key={l.id} l={l} onOpen={setAberto} />
          ))}
        </div>
      )}

      <div className="card mt">
        <h2>Como prospectar sem ser chata</h2>
        <ol className="small passos">
          <li>Olhe o Instagram ou o Google do negócio antes. Entenda o que eles fazem.</li>
          <li>Use a mensagem pronta, mas troque uma frase para falar de algo deles.</li>
          <li>Mande em horário comercial e espere 3 dias antes de chamar de novo.</li>
          <li>Marque a situação aqui (Já chamei, Respondeu) para não se perder.</li>
          <li>Respondeu com interesse? Toque em Detalhes e leve para o CRM.</li>
        </ol>
        <Badge cor="#8a8f98">Meta: 5 abordagens por semana</Badge>
      </div>

      <LeadModal lead={aberto} onClose={() => setAberto(null)} />
    </>
  );
}
