import { useState } from 'react';
import { ArrowRight, Check, Clock, Copy, MessageCircle, X } from 'lucide-react';
import { PRIORIDADE_COR, PRIORIDADE_LABEL, decidir, funcionario, type Aviso } from '../lib/equipe';
import { copyText } from '../lib/format';
import { whatsLink } from '../pages/CRM';
import { Badge, toast } from './ui';

export function AvisoCard({ a, mostrarQuem }: { a: Aviso; mostrarQuem?: boolean }) {
  const [texto, setTexto] = useState(a.mensagem ?? '');
  const [ver, setVer] = useState(false);
  return (
    <article className="card aviso" style={{ borderLeftColor: PRIORIDADE_COR[a.prioridade] }}>
      <div className="row gap-s wrap">
        <Badge cor={PRIORIDADE_COR[a.prioridade]}>{PRIORIDADE_LABEL[a.prioridade]}</Badge>
        {mostrarQuem && <a className="small" href={`#/equipe/${a.de}`}>{funcionario(a.de).nome}</a>}
      </div>
      <h3>{a.titulo}</h3>
      <p className="small muted">{a.porque}</p>

      {a.mensagem !== undefined && ver && (
        <textarea aria-label="Texto pronto" rows={Math.min(12, texto.split('\n').length + 4)} value={texto} onChange={(e) => setTexto(e.target.value)} />
      )}

      <div className="row gap-s wrap">
        {a.mensagem !== undefined && !ver && (
          <button className="btn small" onClick={() => setVer(true)}>
            <MessageCircle size={14} /> Ver texto pronto
          </button>
        )}
        {a.mensagem !== undefined && ver && (
          <>
            <button className="btn small" onClick={() => copyText(texto).then((ok) => toast(ok ? 'Texto copiado' : 'Não consegui copiar. Selecione o texto.'))}>
              <Copy size={14} /> Copiar
            </button>
            {a.telefone && (
              <a className="btn small" href={`${whatsLink(a.telefone)}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer">
                <MessageCircle size={14} /> Abrir no WhatsApp
              </a>
            )}
          </>
        )}
        {a.acao && (
          <button className="btn small primary" onClick={() => toast(a.acao!.run())}>
            {a.acao.label}
          </button>
        )}
        {a.rota && (
          <a className="btn small" href={`#/${a.rota}`}>
            Abrir <ArrowRight size={14} />
          </a>
        )}
      </div>
      <div className="row gap-s wrap aviso-decidir">
        <button className="btn small subtle" onClick={() => (decidir(a, 'feito'), toast('Combinado. Se nada mudar, eu aviso de novo'))}>
          <Check size={14} /> Já fiz
        </button>
        <button className="btn small subtle" onClick={() => (decidir(a, 'adiado'), toast('Volto a lembrar amanhã'))}>
          <Clock size={14} /> Amanhã
        </button>
        <button className="btn small subtle" onClick={() => (decidir(a, 'dispensado'), toast('Não aviso mais sobre isso por 60 dias'))}>
          <X size={14} /> Não precisa
        </button>
      </div>
    </article>
  );
}
