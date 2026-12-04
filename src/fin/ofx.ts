// Leitura e geração de arquivos OFX (formato SGML 1.0.2 e XML 2.x na leitura; SGML 1.0.2 na geração).
import { r2 } from './calc';

export interface OfxTransacao {
  fitid: string;
  tipoOfx: string;
  data: string; // yyyy-mm-dd
  valor: number; // com sinal (+ crédito, − débito)
  nome: string;
  memo: string;
  checknum: string;
}

export interface OfxArquivo {
  bancoId: string;
  contaId: string;
  agencia: string;
  moeda: string;
  inicio: string;
  fim: string;
  saldo?: { valor: number; data: string };
  transacoes: OfxTransacao[];
  avisos: string[];
}

const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'));
  return m ? decode(m[1].trim()) : '';
};
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function dataOfx(s: string) {
  const m = s.match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}

function numOfx(s: string) {
  const t = s.trim().replace(/\s/g, '');
  // alguns bancos usam vírgula decimal
  const n = /,\d{1,2}$/.test(t) ? Number(t.replace(/\./g, '').replace(',', '.')) : Number(t.replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

export function lerOfx(texto: string): OfxArquivo {
  if (!/<OFX>/i.test(texto)) throw new Error('O arquivo não parece ser um OFX (não encontrei a marcação <OFX>).');
  const avisos: string[] = [];
  const blocos = texto.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]);
  const transacoes: OfxTransacao[] = [];
  blocos.forEach((b, i) => {
    const valor = numOfx(tag(b, 'TRNAMT'));
    const data = dataOfx(tag(b, 'DTPOSTED'));
    if (!Number.isFinite(valor) || !data) {
      avisos.push(`Transação ${i + 1} ignorada: sem data ou valor legível.`);
      return;
    }
    transacoes.push({
      fitid: tag(b, 'FITID'),
      tipoOfx: tag(b, 'TRNTYPE').toUpperCase(),
      data,
      valor: r2(valor),
      nome: tag(b, 'NAME'),
      memo: tag(b, 'MEMO'),
      checknum: tag(b, 'CHECKNUM'),
    });
  });
  const ledger = texto.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|$)/i)?.[1] ?? '';
  const saldoValor = numOfx(tag(ledger, 'BALAMT'));
  if (!transacoes.length) avisos.push('Nenhuma transação encontrada no arquivo.');
  return {
    bancoId: tag(texto, 'BANKID'),
    contaId: tag(texto, 'ACCTID'),
    agencia: tag(texto, 'BRANCHID'),
    moeda: tag(texto, 'CURDEF') || 'BRL',
    inicio: dataOfx(tag(texto, 'DTSTART')),
    fim: dataOfx(tag(texto, 'DTEND')),
    saldo: Number.isFinite(saldoValor) ? { valor: saldoValor, data: dataOfx(tag(ledger, 'DTASOF')) } : undefined,
    transacoes,
    avisos,
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').slice(0, 255);
const dt = (iso: string) => iso.replace(/-/g, '') + '120000[-3:BRT]';

export interface OfxSaida {
  bancoId?: string;
  agencia?: string;
  conta: string;
  inicio: string;
  fim: string;
  saldoFinal?: number;
  transacoes: { fitid: string; data: string; valor: number; descricao: string; memo?: string }[];
}

/** Gera OFX 1.0.2 (SGML), formato aceito pela maioria dos sistemas e bancos brasileiros. */
export function gerarOfx(o: OfxSaida) {
  const agora = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const now = `${agora.getFullYear()}${p(agora.getMonth() + 1)}${p(agora.getDate())}${p(agora.getHours())}${p(agora.getMinutes())}${p(agora.getSeconds())}[-3:BRT]`;
  const trs = o.transacoes
    .map(
      (t) => `<STMTTRN>
<TRNTYPE>${t.valor >= 0 ? 'CREDIT' : 'DEBIT'}
<DTPOSTED>${dt(t.data)}
<TRNAMT>${t.valor.toFixed(2)}
<FITID>${esc(t.fitid)}
<NAME>${esc(t.descricao.slice(0, 32) || 'Lançamento')}
<MEMO>${esc(t.memo || t.descricao)}
</STMTTRN>`,
    )
    .join('\n');
  return `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<SIGNONMSGSRSV1>
<SONRS>
<STATUS>
<CODE>0
<SEVERITY>INFO
</STATUS>
<DTSERVER>${now}
<LANGUAGE>POR
</SONRS>
</SIGNONMSGSRSV1>
<BANKMSGSRSV1>
<STMTTRNRS>
<TRNUID>1
<STATUS>
<CODE>0
<SEVERITY>INFO
</STATUS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>${esc(o.bancoId || '0000')}
${o.agencia ? `<BRANCHID>${esc(o.agencia)}\n` : ''}<ACCTID>${esc(o.conta || '0')}
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>${dt(o.inicio)}
<DTEND>${dt(o.fim)}
${trs}
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>${(o.saldoFinal ?? 0).toFixed(2)}
<DTASOF>${dt(o.fim)}
</LEDGERBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>
`;
}

/** Normaliza texto para comparação de descrições. */
export const normTxt = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
