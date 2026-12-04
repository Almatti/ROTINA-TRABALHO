import { useEffect, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { Field, Modal, NumInput } from '../../components/ui';
import { brl, today } from '../../lib/format';
import { getEmp, useEmp, useFinConfig } from '../db';
import { FREQ_LABEL, NATUREZA_LABEL, r2, restante, statusDe, valorPago } from '../calc';
import { baixar, criarLancamento, editarComEscopo, estornarBaixa, lancVazio, type LancNovo } from '../ops';
import { useLookups } from '../hooks';
import { Anexos, StatusChip, confirmar, escolherEscopo, fmtDateBR, toast } from '../ui';
import type { Frequencia, Lancamento, Natureza } from '../types';

type Edit = (LancNovo & { id?: string }) | Lancamento;

export function LancForm({ inicial, onClose }: { inicial: Edit | null; onClose: () => void }) {
  const L = useLookups();
  const cfg = useFinConfig();
  const campanhas = useEmp('campanhas');
  const investimentos = useEmp('investimentos');
  const [v, setV] = useState<Edit | null>(inicial);
  const [modo, setModo] = useState<'unico' | 'parcelado' | 'recorrente'>('unico');
  const [parcelas, setParcelas] = useState(2);
  const [rec, setRec] = useState<{ frequencia: Frequencia; intervaloDias: number; fim: string; quantidade: number }>({ frequencia: 'mensal', intervaloDias: 30, fim: '', quantidade: 0 });
  const [quitar, setQuitar] = useState<{ on: boolean; data: string; contaId: string }>({ on: false, data: today(), contaId: '' });
  const [erro, setErro] = useState('');

  useEffect(() => {
    setV(inicial);
    setModo('unico');
    setErro('');
    setQuitar({ on: false, data: today(), contaId: '' });
  }, [inicial]);
  if (!v) return null;
  const editando = 'id' in v && !!v.id && getEmp('lancamentos').some((x) => x.id === v.id);
  const set = (p: Partial<Lancamento>) => setV({ ...v, ...p } as Edit);
  const isTransf = v.tipo === 'transferencia';

  const salvar = async () => {
    if (!v.descricao.trim()) return setErro('Informe a descrição.');
    if (!(v.valor > 0)) return setErro('Informe um valor maior que zero.');
    if (!v.vencimento) return setErro('Informe a data de vencimento.');
    if (isTransf && (!v.contaId || !v.contaDestinoId)) return setErro('Transferência precisa de conta de origem e de destino.');
    if (isTransf && v.contaId === v.contaDestinoId) return setErro('Origem e destino devem ser contas diferentes.');
    if (quitar.on && !(quitar.contaId || v.contaId)) return setErro('Informe a conta usada no pagamento/recebimento.');
    if (modo === 'recorrente' && rec.frequencia === 'personalizada' && rec.intervaloDias < 1) return setErro('Informe o intervalo em dias.');
    if (modo === 'recorrente' && rec.fim && rec.fim < v.vencimento) return setErro('A data de término é anterior ao primeiro vencimento.');
    const base = { ...v, valor: r2(v.valor) } as Lancamento;
    if (editando) {
      const orig = getEmp('lancamentos').find((x) => x.id === base.id)!;
      if (r2(valorPago(base)) > base.valor + 0.005) return setErro(`Já foram baixados ${brl(valorPago(base))}; o valor não pode ser menor que isso.`);
      let escopo: 'esta' | 'futuras' | 'serie' = 'esta';
      if (orig.recorrenciaId || orig.parcela) {
        const e = await escolherEscopo('Aplicar alteração', 'Aplicar a alteração');
        if (!e) return;
        escopo = e;
      }
      const n = editarComEscopo(orig, base, escopo);
      toast(n > 1 ? `${n} lançamentos atualizados` : 'Lançamento atualizado');
    } else {
      const { id, ...novo } = base as any;
      criarLancamento(novo, {
        parcelas: modo === 'parcelado' ? parcelas : 1,
        recorrencia: modo === 'recorrente' ? { ...rec, inicio: v.vencimento, situacao: 'ativa' } : undefined,
        quitarAgora: modo === 'unico' && quitar.on ? { data: quitar.data, contaId: quitar.contaId || v.contaId } : undefined,
      });
      toast(modo === 'parcelado' ? `${parcelas} parcelas criadas` : modo === 'recorrente' ? 'Recorrência criada' : 'Lançamento criado');
    }
    onClose();
  };

  const tipoCat = v.tipo === 'receita' ? 'receita' : 'despesa';
  const pessoaOpts = v.pessoaTipo === 'fornecedor' ? L.fornecedores : v.pessoaTipo === 'freelancer' ? L.freelancers : [];

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={editando ? 'Editar lançamento' : 'Novo lançamento'}
      footer={
        <>
          {erro && <span className="bad small grow" role="alert">{erro}</span>}
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn primary" onClick={salvar}>Salvar</button>
        </>
      }
    >
      <div className="seg mb">
        {(['receita', 'despesa', 'transferencia'] as const).map((t) => (
          <button key={t} className={v.tipo === t ? 'on' : ''} onClick={() => set({ tipo: t, categoriaId: '', natureza: 'operacional' })}>
            {t === 'receita' ? 'Receita' : t === 'despesa' ? 'Despesa' : 'Transferência'}
          </button>
        ))}
      </div>
      {isTransf && <p className="small muted mb">Transferências entre contas da mesma empresa não contam como receita nem despesa.</p>}
      <div className="form">
        <Field label="Descrição *" full>
          <input value={v.descricao} onChange={(e) => set({ descricao: e.target.value })} autoFocus />
        </Field>
        <Field label="Valor *">
          <NumInput prefix="R$" value={v.valor} onChange={(n) => set({ valor: n })} />
        </Field>
        <Field label="Data de competência">
          <input type="date" value={v.competencia} onChange={(e) => set({ competencia: e.target.value })} />
        </Field>
        <Field label={modo === 'recorrente' ? 'Primeiro vencimento *' : 'Data de vencimento *'}>
          <input type="date" value={v.vencimento} onChange={(e) => set({ vencimento: e.target.value })} />
        </Field>
        {!isTransf && (
          <Field label="Categoria / subcategoria">
            <select
              value={v.categoriaId}
              onChange={(e) => {
                const c = L.cat.get(e.target.value);
                set({ categoriaId: e.target.value, natureza: v.tipo === 'despesa' && c ? c.natureza : v.natureza });
              }}
            >
              {L.catOpts(tipoCat).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
        )}
        <Field label={isTransf ? 'Conta de origem *' : 'Conta / carteira'}>
          <select value={v.contaId} onChange={(e) => set({ contaId: e.target.value })}>
            {L.contaOpts().map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        {isTransf && (
          <Field label="Conta de destino *">
            <select value={v.contaDestinoId} onChange={(e) => set({ contaDestinoId: e.target.value })}>
              {L.contaOpts().map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
        )}
        <Field label="Forma de pagamento/recebimento">
          <select value={v.formaPagamento} onChange={(e) => set({ formaPagamento: e.target.value })}>
            <option value="">—</option>
            {cfg.formasPagamento.map((f) => <option key={f}>{f}</option>)}
          </select>
        </Field>
        {v.tipo === 'despesa' && (
          <Field label="Natureza" hint="Pró-labore, retiradas e despesas pessoais ficam fora das despesas operacionais.">
            <select value={v.natureza} onChange={(e) => set({ natureza: e.target.value as Natureza })}>
              {Object.entries(NATUREZA_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
        )}
        {!isTransf && (
          <>
            <Field label="Relacionado a">
              <select value={v.pessoaTipo} onChange={(e) => set({ pessoaTipo: e.target.value as Lancamento['pessoaTipo'], pessoaId: '', pessoaNome: '' })}>
                <option value="">Ninguém</option>
                <option value="fornecedor">Fornecedor</option>
                <option value="freelancer">Freelancer</option>
                <option value="outro">Outra pessoa/empresa</option>
              </select>
            </Field>
            {(v.pessoaTipo === 'fornecedor' || v.pessoaTipo === 'freelancer') && (
              <Field label={v.pessoaTipo === 'fornecedor' ? 'Fornecedor' : 'Freelancer'}>
                <select value={v.pessoaId} onChange={(e) => set({ pessoaId: e.target.value })}>
                  <option value="">Selecione…</option>
                  {pessoaOpts.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </Field>
            )}
            {v.pessoaTipo === 'outro' && (
              <Field label="Nome">
                <input value={v.pessoaNome} onChange={(e) => set({ pessoaNome: e.target.value })} />
              </Field>
            )}
          </>
        )}
        <Field label="Nº do documento / referência">
          <input value={v.documento} onChange={(e) => set({ documento: e.target.value })} />
        </Field>
        <Field label="Situação">
          <select value={v.status === 'pago' ? 'aberto' : v.status} onChange={(e) => set({ status: e.target.value as Lancamento['status'] })} disabled={editando && v.status === 'pago'}>
            <option value="previsto">Previsto (estimativa)</option>
            <option value="aberto">Em aberto (confirmado)</option>
            <option value="cancelado">Cancelado</option>
          </select>
        </Field>
        {campanhas.length > 0 && v.tipo === 'despesa' && (
          <Field label="Campanha de marketing">
            <select value={v.campanhaId ?? ''} onChange={(e) => set({ campanhaId: e.target.value || undefined })}>
              <option value="">—</option>
              {campanhas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </Field>
        )}
        {investimentos.length > 0 && v.tipo === 'despesa' && (
          <Field label="Investimento">
            <select value={v.investimentoId ?? ''} onChange={(e) => set({ investimentoId: e.target.value || undefined })}>
              <option value="">—</option>
              {investimentos.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </Field>
        )}
        <Field label="Observações" full>
          <textarea rows={2} value={v.observacoes} onChange={(e) => set({ observacoes: e.target.value })} />
        </Field>
        <Field label="Anexos (comprovantes, notas, contratos)" full>
          <Anexos items={v.anexos} onChange={(a) => set({ anexos: a })} />
        </Field>
      </div>

      {!editando && (
        <div className="sub-card mt">
          <div className="seg mb">
            <button className={modo === 'unico' ? 'on' : ''} onClick={() => setModo('unico')}>Único</button>
            {!isTransf && <button className={modo === 'parcelado' ? 'on' : ''} onClick={() => setModo('parcelado')}>Parcelado</button>}
            <button className={modo === 'recorrente' ? 'on' : ''} onClick={() => setModo('recorrente')}>Recorrente</button>
          </div>
          {modo === 'unico' && v.status !== 'cancelado' && (
            <div className="form">
              <label className="switch full">
                <input type="checkbox" checked={quitar.on} onChange={(e) => setQuitar({ ...quitar, on: e.target.checked })} />
                <span>{isTransf ? 'Transferência já realizada' : v.tipo === 'receita' ? 'Já foi recebido' : 'Já foi pago'}</span>
              </label>
              {quitar.on && (
                <>
                  <Field label="Data do pagamento/recebimento">
                    <input type="date" value={quitar.data} onChange={(e) => setQuitar({ ...quitar, data: e.target.value })} />
                  </Field>
                  {!isTransf && (
                    <Field label="Conta usada">
                      <select value={quitar.contaId || v.contaId} onChange={(e) => setQuitar({ ...quitar, contaId: e.target.value })}>
                        {L.contaOpts().map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </Field>
                  )}
                </>
              )}
            </div>
          )}
          {modo === 'parcelado' && (
            <div className="form">
              <Field label="Número de parcelas" hint={v.valor > 0 ? `${parcelas}x de aprox. ${brl(v.valor / Math.max(1, parcelas))} — vencimentos mensais` : 'O valor total é dividido entre as parcelas'}>
                <input type="number" min={2} max={360} value={parcelas} onChange={(e) => setParcelas(Math.max(2, Number(e.target.value) || 2))} />
              </Field>
            </div>
          )}
          {modo === 'recorrente' && (
            <div className="form">
              <Field label="Frequência">
                <select value={rec.frequencia} onChange={(e) => setRec({ ...rec, frequencia: e.target.value as Frequencia })}>
                  {Object.entries(FREQ_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </Field>
              {rec.frequencia === 'personalizada' && (
                <Field label="A cada quantos dias">
                  <input type="number" min={1} value={rec.intervaloDias} onChange={(e) => setRec({ ...rec, intervaloDias: Number(e.target.value) || 1 })} />
                </Field>
              )}
              <Field label="Término (opcional)">
                <input type="date" value={rec.fim} onChange={(e) => setRec({ ...rec, fim: e.target.value })} />
              </Field>
              <Field label="Quantidade de repetições (opcional)" hint="Sem término nem quantidade: gera 12 meses à frente e continua gerando automaticamente.">
                <input type="number" min={0} value={rec.quantidade || ''} onChange={(e) => setRec({ ...rec, quantidade: Number(e.target.value) || 0 })} />
              </Field>
            </div>
          )}
        </div>
      )}
      {editando && (v.recorrenciaId || v.parcela) && (
        <p className="small muted mt">
          {v.parcela ? `Parcela ${v.parcela.n} de ${v.parcela.total}.` : `Ocorrência ${(v.ocorrencia ?? 0) + 1} de uma recorrência.`} Ao salvar, você escolhe se a alteração vale só para esta, para as futuras ou para a série inteira.
        </p>
      )}
    </Modal>
  );
}

/** Registrar pagamento/recebimento (total ou parcial) e estornar baixas. */
export function BaixaModal({ lanc, onClose }: { lanc: Lancamento | null; onClose: () => void }) {
  const L = useLookups();
  const todos = useEmp('lancamentos');
  const l = lanc ? todos.find((x) => x.id === lanc.id) ?? null : null;
  const [p, setP] = useState({ data: today(), valor: 0, contaId: '', obs: '' });
  const [erro, setErro] = useState('');
  useEffect(() => {
    if (lanc) setP({ data: today(), valor: restante(lanc), contaId: lanc.contaId, obs: '' });
    setErro('');
  }, [lanc?.id]);
  if (!l) return null;
  const falta = restante(l);
  const verbo = l.tipo === 'receita' ? 'Recebimento' : l.tipo === 'despesa' ? 'Pagamento' : 'Transferência';
  return (
    <Modal open onClose={onClose} title={`${verbo} — ${l.descricao}`}>
      <div className="col gap">
        <div className="mini-kpis">
          <div><span>Valor original</span><b>{brl(l.valor)}</b></div>
          <div><span>Já baixado</span><b>{brl(valorPago(l))}</b></div>
          <div><span>Restante</span><b className={falta ? 'warn' : 'good'}>{brl(falta)}</b></div>
          <div><span>Situação</span><StatusChip s={statusDe(l)} /></div>
        </div>
        {l.pagamentos.length > 0 && (
          <div className="col gap-s">
            <strong className="small">Baixas registradas</strong>
            {l.pagamentos.map((pg) => (
              <div key={pg.id} className="row between baixa-row">
                <span>{fmtDateBR(pg.data)} · {L.nomeConta(pg.contaId)}{pg.obs ? ` · ${pg.obs}` : ''}</span>
                <span className="row gap-s">
                  <b>{brl(pg.valor)}</b>
                  <button
                    className="icon-btn"
                    title="Estornar"
                    aria-label="Estornar baixa"
                    onClick={async () => {
                      if (await confirmar({ titulo: 'Estornar baixa', mensagem: `A baixa de ${brl(pg.valor)} em ${fmtDateBR(pg.data)} será removida e o valor volta a ficar em aberto.`, botao: 'Estornar' })) estornarBaixa(l, pg.id);
                    }}
                  >
                    <Undo2 size={15} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
        {falta > 0 && l.status !== 'cancelado' ? (
          <div className="sub-card">
            <div className="form">
              <Field label="Data">
                <input type="date" value={p.data} onChange={(e) => setP({ ...p, data: e.target.value })} />
              </Field>
              <Field label="Valor" hint="Pode ser parcial.">
                <NumInput prefix="R$" value={p.valor} onChange={(n) => setP({ ...p, valor: n })} />
              </Field>
              <Field label="Conta">
                <select value={p.contaId} onChange={(e) => setP({ ...p, contaId: e.target.value })}>
                  {L.contaOpts().map(([k, x]) => <option key={k} value={k}>{x}</option>)}
                </select>
              </Field>
              <Field label="Observação">
                <input value={p.obs} onChange={(e) => setP({ ...p, obs: e.target.value })} />
              </Field>
            </div>
            {erro && <p className="bad small mt-xs">{erro}</p>}
            <div className="row gap-s mt">
              <button
                className="btn primary"
                onClick={() => {
                  if (!p.contaId) return setErro('Escolha a conta.');
                  try {
                    baixar(l, { data: p.data, valor: r2(p.valor), contaId: p.contaId, obs: p.obs });
                    toast(`${verbo} registrado`);
                    if (r2(p.valor) >= falta) onClose();
                  } catch (e) {
                    setErro((e as Error).message);
                  }
                }}
              >
                Registrar {verbo.toLowerCase()}
              </button>
            </div>
          </div>
        ) : (
          l.status !== 'cancelado' && <p className="good small">Quitado.</p>
        )}
        {l.pagamentos.length > 0 && falta === 0 && (
          <label className="switch">
            <input type="checkbox" checked={l.conciliado} onChange={(e) => import('../db').then((m) => m.atualizar('lancamentos', l.id, { conciliado: e.target.checked }, { resumo: `${e.target.checked ? 'Conciliou' : 'Desfez conciliação de'} “${l.descricao}”` }))} />
            <span>Conciliado com o extrato bancário</span>
          </label>
        )}
      </div>
    </Modal>
  );
}

export const novoLanc = (tipo: Lancamento['tipo'] = 'despesa', extra: Partial<LancNovo> = {}) => ({ ...lancVazio(tipo), ...extra });
