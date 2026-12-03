import { useState } from 'react';
import { CalendarPlus, CheckSquare, DollarSign, Megaphone, StickyNote, UserPlus } from 'lucide-react';
import { addItem } from '../data/store';
import { CATEGORIAS_RECEITA } from '../lib/constants';
import { today } from '../lib/format';
import { go } from '../lib/nav';
import { Field, Modal, NumInput, toast } from './ui';
import { novaTarefa } from '../pages/Tarefas';
import { novoLanc } from '../pages/Contabil';
import { novaPostagem } from '../pages/Postagens';
import { novoContato } from '../pages/CRM';

type Tipo = 'tarefa' | 'nota' | 'entrada' | 'saida' | 'evento' | 'post' | 'contato';

const OPCOES: { id: Tipo; label: string; icon: JSX.Element }[] = [
  { id: 'tarefa', label: 'Tarefa', icon: <CheckSquare size={18} /> },
  { id: 'nota', label: 'Nota', icon: <StickyNote size={18} /> },
  { id: 'entrada', label: 'Entrada R$', icon: <DollarSign size={18} /> },
  { id: 'saida', label: 'Saída R$', icon: <DollarSign size={18} /> },
  { id: 'evento', label: 'Compromisso', icon: <CalendarPlus size={18} /> },
  { id: 'post', label: 'Ideia de post', icon: <Megaphone size={18} /> },
  { id: 'contato', label: 'Contato', icon: <UserPlus size={18} /> },
];

export function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tipo, setTipo] = useState<Tipo>('tarefa');
  const [texto, setTexto] = useState('');
  const [data, setData] = useState(today());
  const [hora, setHora] = useState('');
  const [valor, setValor] = useState(0);

  const limpar = () => {
    setTexto('');
    setValor(0);
    setHora('');
    setData(today());
  };

  const salvar = () => {
    if (!texto.trim()) return toast('Escreva alguma coisa');
    const t = texto.trim();
    switch (tipo) {
      case 'tarefa':
        addItem('tarefas', novaTarefa({ titulo: t, prazo: data || undefined, hora: hora || undefined }));
        break;
      case 'nota':
        addItem('notas', { titulo: t.split('\n')[0].slice(0, 60), texto: t, cor: '', fixada: false });
        break;
      case 'entrada':
      case 'saida':
        addItem(
          'lancamentos',
          novoLanc({
            tipo: tipo === 'entrada' ? 'receita' : 'despesa',
            descricao: t,
            valor,
            data,
            dataPagamento: data,
            categoria: tipo === 'entrada' ? CATEGORIAS_RECEITA[0] : 'Outras despesas',
          }),
        );
        break;
      case 'evento':
        addItem('eventos', { titulo: t, data, hora: hora || undefined, local: '', tipo: 'reuniao', notas: '' });
        break;
      case 'post':
        addItem('postagens', novaPostagem({ titulo: t, data: data || undefined }));
        break;
      case 'contato':
        addItem('contatos', novoContato({ nome: t }));
        break;
    }
    toast('Salvo!');
    limpar();
    onClose();
  };

  const destino: Record<Tipo, string> = {
    tarefa: 'tarefas', nota: 'notas', entrada: 'contabil', saida: 'contabil', evento: 'agenda', post: 'postagens', contato: 'crm',
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adicionar rápido"
      footer={
        <>
          <button
            className="btn"
            onClick={() => {
              onClose();
              go(destino[tipo]);
            }}
          >
            Abrir seção
          </button>
          <button className="btn primary" onClick={salvar}>
            Salvar
          </button>
        </>
      }
    >
      <div className="row gap-s wrap mb">
        {OPCOES.map((o) => (
          <button key={o.id} className={`chip ${tipo === o.id ? 'active' : ''}`} onClick={() => setTipo(o.id)}>
            <span className="row gap-s">
              {o.icon} {o.label}
            </span>
          </button>
        ))}
      </div>
      <div className="form">
        <Field label={tipo === 'contato' ? 'Nome' : tipo === 'nota' ? 'Anotação' : 'Descrição'} full>
          {tipo === 'nota' ? (
            <textarea rows={5} value={texto} autoFocus onChange={(e) => setTexto(e.target.value)} />
          ) : (
            <input value={texto} autoFocus onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && salvar()} />
          )}
        </Field>
        {(tipo === 'entrada' || tipo === 'saida') && (
          <Field label="Valor">
            <NumInput prefix="R$" value={valor} onChange={setValor} />
          </Field>
        )}
        {['tarefa', 'entrada', 'saida', 'evento', 'post'].includes(tipo) && (
          <Field label="Data">
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </Field>
        )}
        {(tipo === 'tarefa' || tipo === 'evento') && (
          <Field label="Horário (opcional)">
            <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} />
          </Field>
        )}
      </div>
      {(tipo === 'entrada' || tipo === 'saida') && <p className="muted small mt">Entra como já pago/recebido. Para ajustar a categoria, abra em Contábil.</p>}
    </Modal>
  );
}

