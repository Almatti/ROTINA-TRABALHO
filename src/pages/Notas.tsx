import { useState } from 'react';
import { Pin, Plus, StickyNote, Trash2 } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol } from '../data/store';
import type { Nota } from '../data/types';
import { fmtDateTime } from '../lib/format';
import { Empty, Modal, PageHeader, confirmar } from '../components/ui';

const CORES = ['', '#fff4c2', '#dff3e8', '#e3ecfb', '#fbe3ea', '#efe6fb', '#f3e9dc'];

export default function Notas() {
  const notas = useCol('notas');
  const [busca, setBusca] = useState('');
  const [aberta, setAberta] = useState<Nota | null>(null);
  const lista = notas
    .filter((n) => !busca || (n.titulo + n.texto).toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => Number(b.fixada) - Number(a.fixada) || b.updatedAt.localeCompare(a.updatedAt));
  const n = aberta ? notas.find((x) => x.id === aberta.id) ?? aberta : null;
  const up = (patch: Partial<Nota>) => n && updateItem('notas', n.id, patch);

  return (
    <>
      <PageHeader
        title="Bloco de notas"
        subtitle="Ideias soltas, anotações de reunião, rascunhos. Tudo salva sozinho."
        actions={
          <button className="btn primary" onClick={() => setAberta(addItem('notas', { titulo: '', texto: '', cor: '', fixada: false }))}>
            <Plus size={16} /> Nova nota
          </button>
        }
      />
      <div className="toolbar">
        <input type="search" className="search" placeholder="Buscar nas notas…" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>
      {lista.length === 0 && <Empty icon={<StickyNote size={32} />} title="Nenhuma nota" text="Clique em “Nova nota” ou no botão + para anotar algo rápido." />}
      <div className="notes">
        {lista.map((x) => (
          <div key={x.id} className="note" style={x.cor ? { background: x.cor, color: '#1d1f1e' } : undefined} onClick={() => setAberta(x)}>
            <div className="row between">
              <h3>{x.titulo || 'Sem título'}</h3>
              {x.fixada && <Pin size={14} />}
            </div>
            <p className="pre">{x.texto}</p>
            <small style={{ opacity: 0.6 }}>{fmtDateTime(x.updatedAt)}</small>
          </div>
        ))}
      </div>
      {n && (
        <Modal
          open
          wide
          title="Nota"
          onClose={() => {
            if (!n.titulo && !n.texto) removeItem('notas', n.id);
            setAberta(null);
          }}
          footer={
            <>
              <div className="row gap-s grow">
                {CORES.map((c) => (
                  <button
                    key={c || 'nenhuma'}
                    onClick={() => up({ cor: c })}
                    aria-label="Cor"
                    style={{ width: 26, height: 26, borderRadius: '50%', border: n.cor === c ? '2px solid var(--primary)' : '1px solid var(--border)', background: c || 'var(--surface)' }}
                  />
                ))}
              </div>
              <button className={`btn ${n.fixada ? 'primary' : ''}`} onClick={() => up({ fixada: !n.fixada })}>
                <Pin size={16} /> {n.fixada ? 'Fixada' : 'Fixar'}
              </button>
              <button className="btn danger" onClick={() => confirmar() && (removeItem('notas', n.id), setAberta(null))}>
                <Trash2 size={16} />
              </button>
            </>
          }
        >
          <input value={n.titulo} placeholder="Título" onChange={(e) => up({ titulo: e.target.value })} style={{ fontSize: '1.15rem', fontWeight: 600, border: 'none', padding: '4px 0', boxShadow: 'none' }} />
          <textarea
            value={n.texto}
            autoFocus
            placeholder="Escreva aqui…"
            onChange={(e) => up({ texto: e.target.value })}
            style={{ minHeight: '45vh', border: 'none', padding: '4px 0', boxShadow: 'none' }}
          />
        </Modal>
      )}
    </>
  );
}
