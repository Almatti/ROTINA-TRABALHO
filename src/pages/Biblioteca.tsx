import { useMemo, useState } from 'react';
import { Copy, ExternalLink, Plus, Star, Trash2, Pencil, Image as ImageIcon } from 'lucide-react';
import { addItem, removeItem, updateItem, useCol } from '../data/store';
import type { Favorito, Prompt, Referencia } from '../data/types';
import { copyText } from '../lib/format';
import { Badge, Empty, Field, FileThumb, FileViewer, Modal, PageHeader, Tabs, UploadButton, confirmar, toast } from '../components/ui';

const vars = (t: string) => Array.from(new Set(t.match(/\[[^\]]+\]/g) ?? []));

function Categorias({ itens, valor, onChange }: { itens: string[]; valor: string; onChange: (v: string) => void }) {
  const cats = Array.from(new Set(itens.filter(Boolean))).sort();
  return (
    <>
      <button className={`chip ${!valor ? 'active' : ''}`} onClick={() => onChange('')}>
        Todas
      </button>
      {cats.map((c) => (
        <button key={c} className={`chip ${valor === c ? 'active' : ''}`} onClick={() => onChange(c)}>
          {c}
        </button>
      ))}
    </>
  );
}

function PromptModal({ p: inicial, onClose }: { p: Prompt; onClose: () => void }) {
  const prompts = useCol('prompts');
  const p = prompts.find((x) => x.id === inicial.id) ?? inicial;
  const up = (patch: Partial<Prompt>) => updateItem('prompts', p.id, patch);
  return (
    <Modal
      open
      wide
      title="Prompt"
      onClose={onClose}
      footer={
        <>
          <button className="btn danger" onClick={() => confirmar() && (removeItem('prompts', p.id), onClose())}>
            <Trash2 size={16} /> Apagar
          </button>
          <button className="btn primary" onClick={onClose}>
            Pronto
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Título">
          <input value={p.titulo} autoFocus={!p.titulo} onChange={(e) => up({ titulo: e.target.value })} />
        </Field>
        <Field label="Categoria">
          <input list="cats-prompt" value={p.categoria} onChange={(e) => up({ categoria: e.target.value })} />
          <datalist id="cats-prompt">
            {Array.from(new Set(prompts.map((x) => x.categoria))).map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Texto do prompt" hint="Dica: use [COLCHETES] para as partes que mudam. Na hora de copiar, o sistema pede para preencher." full>
          <textarea rows={12} value={p.texto} onChange={(e) => up({ texto: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function PreencherModal({ p, onClose }: { p: Prompt; onClose: () => void }) {
  const campos = vars(p.texto);
  const [vals, setVals] = useState<Record<string, string>>({});
  const final = campos.reduce((t, c) => (vals[c] ? t.split(c).join(vals[c]) : t), p.texto);
  return (
    <Modal
      open
      wide
      title={`Preencher: ${p.titulo}`}
      onClose={onClose}
      footer={
        <button
          className="btn primary"
          onClick={() =>
            copyText(final).then(() => {
              updateItem('prompts', p.id, { usos: p.usos + 1 });
              toast('Prompt copiado. É só colar!');
              onClose();
            })
          }
        >
          <Copy size={16} /> Copiar
        </button>
      }
    >
      <div className="form">
        {campos.map((c) => (
          <Field key={c} label={c.slice(1, -1)}>
            <input value={vals[c] ?? ''} onChange={(e) => setVals({ ...vals, [c]: e.target.value })} />
          </Field>
        ))}
      </div>
      <div className="section-title">Como vai ficar</div>
      <p className="pre card small">{final}</p>
    </Modal>
  );
}

function Prompts() {
  const prompts = useCol('prompts');
  const [busca, setBusca] = useState('');
  const [cat, setCat] = useState('');
  const [edit, setEdit] = useState<Prompt | null>(null);
  const [preencher, setPreencher] = useState<Prompt | null>(null);
  const lista = useMemo(
    () =>
      prompts
        .filter((p) => (!cat || p.categoria === cat) && (!busca || (p.titulo + p.texto).toLowerCase().includes(busca.toLowerCase())))
        .sort((a, b) => Number(b.favorito) - Number(a.favorito) || b.usos - a.usos),
    [prompts, busca, cat],
  );
  const copiar = (p: Prompt) => {
    if (vars(p.texto).length) return setPreencher(p);
    copyText(p.texto).then(() => {
      updateItem('prompts', p.id, { usos: p.usos + 1 });
      toast('Prompt copiado. É só colar!');
    });
  };
  return (
    <>
      <div className="toolbar">
        <input type="search" className="search" placeholder="Buscar prompt…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="btn primary" onClick={() => setEdit(addItem('prompts', { titulo: '', categoria: cat, texto: '', favorito: false, usos: 0 }))}>
          <Plus size={16} /> Novo prompt
        </button>
      </div>
      <div className="toolbar">
        <Categorias itens={prompts.map((p) => p.categoria)} valor={cat} onChange={setCat} />
      </div>
      {lista.length === 0 && <Empty title="Nenhum prompt encontrado" />}
      <div className="cards">
        {lista.map((p) => (
          <div key={p.id} className="card col gap-s">
            <div className="row between gap-s">
              <h3 className="ellipsis">{p.titulo || 'Sem título'}</h3>
              <button className="icon-btn subtle" onClick={() => updateItem('prompts', p.id, { favorito: !p.favorito })} aria-label="Favorito">
                <Star size={16} fill={p.favorito ? '#e0a63a' : 'none'} color={p.favorito ? '#e0a63a' : 'currentColor'} />
              </button>
            </div>
            <div className="row gap-s">
              {p.categoria && <Badge>{p.categoria}</Badge>}
              {p.usos > 0 && <small className="muted">usado {p.usos}x</small>}
            </div>
            <p className="small muted pre" style={{ maxHeight: 110, overflow: 'hidden' }}>
              {p.texto}
            </p>
            <div className="row gap-s" style={{ marginTop: 'auto' }}>
              <button className="btn primary grow" onClick={() => copiar(p)}>
                <Copy size={16} /> Copiar
              </button>
              <button className="btn" onClick={() => setEdit(p)} aria-label="Editar">
                <Pencil size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>
      {edit && <PromptModal p={edit} onClose={() => setEdit(null)} />}
      {preencher && <PreencherModal p={preencher} onClose={() => setPreencher(null)} />}
    </>
  );
}

function Links() {
  const favs = useCol('favoritos');
  const [cat, setCat] = useState('');
  const [edit, setEdit] = useState<Favorito | null>(null);
  const lista = favs.filter((f) => !cat || f.categoria === cat);
  const e = edit ? favs.find((x) => x.id === edit.id) ?? edit : null;
  const up = (patch: Partial<Favorito>) => e && updateItem('favoritos', e.id, patch);
  return (
    <>
      <div className="toolbar">
        <Categorias itens={favs.map((f) => f.categoria)} valor={cat} onChange={setCat} />
        <button className="btn primary" onClick={() => setEdit(addItem('favoritos', { titulo: '', url: '', categoria: cat, descricao: '' }))}>
          <Plus size={16} /> Novo link
        </button>
      </div>
      <div className="card">
        {lista.length === 0 && <Empty title="Nenhum link" />}
        {lista.map((f) => (
          <div key={f.id} className="list-item">
            <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(f.url)}&sz=32`} width={18} height={18} alt="" onError={(ev) => (ev.currentTarget.style.visibility = 'hidden')} />
            <div className="grow" style={{ minWidth: 0 }}>
              <a href={f.url} target="_blank" rel="noreferrer" style={{ fontWeight: 500 }}>
                {f.titulo || f.url}
              </a>
              {f.descricao && <div className="small muted">{f.descricao}</div>}
            </div>
            {f.categoria && <Badge>{f.categoria}</Badge>}
            <button className="icon-btn" onClick={() => copyText(f.url).then(() => toast('Link copiado'))} aria-label="Copiar link">
              <Copy size={16} />
            </button>
            <button className="icon-btn" onClick={() => setEdit(f)} aria-label="Editar">
              <Pencil size={16} />
            </button>
          </div>
        ))}
      </div>
      {e && (
        <Modal
          open
          title="Link"
          onClose={() => setEdit(null)}
          footer={
            <>
              <button className="btn danger" onClick={() => confirmar() && (removeItem('favoritos', e.id), setEdit(null))}>
                <Trash2 size={16} /> Apagar
              </button>
              <button className="btn primary" onClick={() => setEdit(null)}>
                Pronto
              </button>
            </>
          }
        >
          <div className="form">
            <Field label="Nome">
              <input value={e.titulo} autoFocus onChange={(x) => up({ titulo: x.target.value })} />
            </Field>
            <Field label="Categoria">
              <input list="cats-link" value={e.categoria} onChange={(x) => up({ categoria: x.target.value })} />
              <datalist id="cats-link">
                {Array.from(new Set(favs.map((x) => x.categoria))).map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Endereço (URL)" full>
              <input value={e.url} onChange={(x) => up({ url: x.target.value })} placeholder="https://…" />
            </Field>
            <Field label="Descrição" full>
              <input value={e.descricao} onChange={(x) => up({ descricao: x.target.value })} />
            </Field>
            {e.url && (
              <a className="btn" href={e.url} target="_blank" rel="noreferrer">
                <ExternalLink size={16} /> Abrir
              </a>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

function Referencias() {
  const refs = useCol('referencias');
  const [cat, setCat] = useState('');
  const [ver, setVer] = useState<Referencia | null>(null);
  const lista = refs.filter((r) => !cat || r.categoria === cat);
  return (
    <>
      <div className="toolbar">
        <Categorias itens={refs.map((r) => r.categoria)} valor={cat} onChange={setCat} />
        <UploadButton
          className="btn primary"
          label="Enviar referências"
          accept="image/*,video/*,application/pdf"
          onFiles={(fs) => fs.forEach((f) => addItem('referencias', { titulo: f.name, categoria: cat || 'Inspiração', arquivo: f, notas: '' }))}
        />
      </div>
      {lista.length === 0 && <Empty icon={<ImageIcon size={32} />} title="Seu mural de referências" text="Guarde aqui prints, artes que você gostou, moodboards, PDFs." />}
      <div className="att-grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))' }}>
        {lista.map((r) => (
          <div key={r.id} className="att">
            <FileThumb file={r.arquivo} className="att-thumb" onClick={() => setVer(r)} />
            <div className="att-info">
              <input value={r.titulo} onChange={(e) => updateItem('referencias', r.id, { titulo: e.target.value })} style={{ padding: '2px 4px', fontSize: '.8rem' }} />
              <input
                value={r.categoria}
                placeholder="Categoria"
                onChange={(e) => updateItem('referencias', r.id, { categoria: e.target.value })}
                style={{ padding: '2px 4px', fontSize: '.75rem', marginTop: 4 }}
              />
            </div>
            <button className="icon-btn subtle att-del" onClick={() => confirmar() && removeItem('referencias', r.id)} aria-label="Apagar">
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
      <FileViewer file={ver?.arquivo ?? null} onClose={() => setVer(null)} />
    </>
  );
}

export default function Biblioteca() {
  const [aba, setAba] = useState<'prompts' | 'links' | 'refs'>('prompts');
  return (
    <>
      <PageHeader title="Biblioteca" subtitle="Prompts prontos para copiar e colar, links que você sempre usa e um mural de referências." />
      <Tabs
        value={aba}
        onChange={setAba}
        tabs={[
          { id: 'prompts', label: 'Prompts' },
          { id: 'links', label: 'Links e sites' },
          { id: 'refs', label: 'Referências' },
        ]}
      />
      {aba === 'prompts' && <Prompts />}
      {aba === 'links' && <Links />}
      {aba === 'refs' && <Referencias />}
    </>
  );
}
