// Extração de lançamentos de extratos bancários em PDF.
// A leitura é uma TENTATIVA: o formato varia por banco. Nada aqui inventa valores —
// linhas sem data ou valor identificáveis ficam marcadas para revisão humana.
import { r2 } from './calc';

export interface LinhaExtraida {
  id: string;
  incluir: boolean;
  data: string; // yyyy-mm-dd ou ''
  descricao: string;
  valor: number | null; // com sinal; null = não identificado
  saldo: number | null;
  tipo: 'credito' | 'debito' | '';
  confianca: 'alta' | 'media' | 'baixa';
  motivos: string[];
  textoOriginal: string;
  pagina: number;
}

export interface ResultadoPdf {
  linhas: LinhaExtraida[];
  paginas: number;
  semTexto: boolean;
  avisos: string[];
}

export class PdfSenhaError extends Error {}

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;
async function pdfjs() {
  if (!pdfjsPromise)
    pdfjsPromise = (async () => {
      const lib = await import('pdfjs-dist');
      const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      lib.GlobalWorkerOptions.workerSrc = worker;
      return lib;
    })();
  return pdfjsPromise;
}

/** Lê o texto do PDF agrupado em linhas visuais (mesma altura na página). */
export async function linhasDoPdf(dados: ArrayBuffer, senha?: string) {
  const lib = await pdfjs();
  let doc;
  try {
    doc = await lib.getDocument({ data: new Uint8Array(dados), password: senha, isEvalSupported: false }).promise;
  } catch (e: any) {
    if (e?.name === 'PasswordException') throw new PdfSenhaError(e.code === 2 ? 'Senha incorreta.' : 'Este PDF é protegido por senha.');
    throw new Error('Não consegui abrir o PDF. Ele pode estar corrompido ou não ser um PDF válido.');
  }
  const out: { texto: string; pagina: number }[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const linhas = new Map<number, { x: number; s: string }[]>();
    for (const it of content.items as any[]) {
      if (!('str' in it) || !it.str.trim()) continue;
      const y = Math.round(it.transform[5] / 3) * 3; // tolerância de 3pt
      const x = it.transform[4];
      if (!linhas.has(y)) linhas.set(y, []);
      linhas.get(y)!.push({ x, s: it.str });
    }
    [...linhas.entries()]
      .sort((a, b) => b[0] - a[0])
      .forEach(([, parts]) => out.push({ texto: parts.sort((a, b) => a.x - b.x).map((x) => x.s.trim()).join('  '), pagina: p }));
  }
  return { linhas: out, paginas: doc.numPages };
}

const RE_DATA = /^(\d{2})[\/\-.](\d{2})(?:[\/\-.](\d{2,4}))?\b/;
// valores no padrão brasileiro: 1.234,56  -1.234,56  1.234,56-  1.234,56 D  (1.234,56)
const RE_VALOR = /(\(?-?\s?(?:R\$\s?)?\d{1,3}(?:\.\d{3})*,\d{2}\)?(?:\s?[-+])?(?:\s?[DC]\b)?)/g;

function parseValor(tok: string): { v: number; sinal: -1 | 1 | 0 } {
  let t = tok.trim();
  let sinal: -1 | 1 | 0 = 0;
  if (/\bD$/.test(t) || /-$/.test(t) || /^-/.test(t) || /^\(.*\)$/.test(t)) sinal = -1;
  else if (/\bC$/.test(t) || /\+$/.test(t)) sinal = 1;
  t = t.replace(/[()R$\sDC+]/g, '').replace(/-/g, '');
  const v = Number(t.replace(/\./g, '').replace(',', '.'));
  return { v, sinal };
}

const IGNORAR = /saldo (anterior|do dia|final|em conta|disponivel|disponível|bloqueado)|^saldo\b|total (de|dos)|s\s*a\s*l\s*d\s*o/i;
const CREDITO = /\b(cr[eé]d|recebid|dep[oó]sito|pix recebido|ted recebida|transf.*recebida|estorno|rendimento|resgate)/i;
const DEBITO = /\b(d[eé]b|pagamento|pagto|pix enviado|ted enviada|transf.*enviada|tarifa|saque|compra|boleto|iof|juros)/i;

/** Ano a usar quando a data do extrato vem sem ano. */
function inferirAno(textoCompleto: string) {
  const m = textoCompleto.match(/\b\d{2}\/\d{2}\/(\d{4})\b/);
  return m ? Number(m[1]) : new Date().getFullYear();
}

export function interpretarLinhas(linhas: { texto: string; pagina: number }[]): LinhaExtraida[] {
  const ano = inferirAno(linhas.map((l) => l.texto).join('\n'));
  const out: LinhaExtraida[] = [];
  let ultimaData = '';
  linhas.forEach((ln, i) => {
    const texto = ln.texto.replace(/\s+/g, ' ').trim();
    const dm = texto.match(RE_DATA);
    const valores = [...texto.matchAll(RE_VALOR)].map((m) => m[1]);
    if (!valores.length) return; // linha sem valor: provavelmente cabeçalho/continuação
    if (IGNORAR.test(texto) && !dm) return;
    const motivos: string[] = [];
    let data = '';
    if (dm) {
      const y = dm[3] ? (dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3])) : ano;
      const d = Number(dm[1]), m = Number(dm[2]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) data = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (!dm[3]) motivos.push(`Ano não informado no extrato; usei ${y}.`);
    } else if (ultimaData) {
      data = ultimaData;
      motivos.push('Linha sem data; usei a data da linha anterior.');
    } else motivos.push('Data não identificada.');
    if (data) ultimaData = data;
    if (IGNORAR.test(texto)) return; // linha de saldo com data: não é lançamento

    // descrição = texto sem data e sem valores
    let desc = texto.replace(RE_DATA, '');
    for (const v of valores) desc = desc.replace(v, ' ');
    desc = desc.replace(/\s+/g, ' ').trim();

    // com 2 valores, o último costuma ser o saldo
    const pv = parseValor(valores[0]);
    let saldo: number | null = null;
    if (valores.length >= 2) {
      const ps = parseValor(valores[valores.length - 1]);
      saldo = r2(ps.v * (ps.sinal === -1 ? -1 : 1));
      if (valores.length > 2) motivos.push('Mais de dois valores na linha; confira qual é o lançamento.');
    }
    let sinal = pv.sinal;
    if (!sinal) {
      if (DEBITO.test(desc)) sinal = -1;
      else if (CREDITO.test(desc)) sinal = 1;
    }
    if (!sinal) motivos.push('Não foi possível saber se é crédito ou débito.');
    if (!desc) motivos.push('Descrição vazia.');
    const valor = Number.isFinite(pv.v) ? r2(pv.v * (sinal || 1)) : null;
    if (valor === null) motivos.push('Valor não identificado.');
    const confianca: LinhaExtraida['confianca'] =
      !data || valor === null || !sinal ? 'baixa' : motivos.length ? 'media' : 'alta';
    out.push({
      id: `l${i}`,
      incluir: confianca !== 'baixa',
      data,
      descricao: desc,
      valor,
      saldo,
      tipo: sinal === -1 ? 'debito' : sinal === 1 ? 'credito' : '',
      confianca,
      motivos,
      textoOriginal: ln.texto,
      pagina: ln.pagina,
    });
  });
  return out;
}

export async function extrairPdf(dados: ArrayBuffer, senha?: string): Promise<ResultadoPdf> {
  const { linhas, paginas } = await linhasDoPdf(dados, senha);
  const avisos: string[] = [];
  const semTexto = linhas.length === 0;
  if (semTexto) avisos.push('O PDF não tem texto selecionável (provavelmente é uma imagem digitalizada). A leitura por OCR não está disponível nesta versão: digite os lançamentos manualmente na tabela.');
  const res = interpretarLinhas(linhas);
  if (!semTexto && !res.length) avisos.push('Encontrei texto, mas nenhuma linha com data e valor no padrão brasileiro. Adicione as linhas manualmente.');
  return { linhas: res, paginas, semTexto, avisos };
}
