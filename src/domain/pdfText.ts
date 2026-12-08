// Extração do TEXTO DIGITAL de um PDF, com a posição de cada trecho. Não é OCR: só lê o texto que já
// está gravado no arquivo (ex.: página impressa em "Salvar como PDF" pelo navegador). PDF escaneado
// (imagem) não tem texto e é recusado por quem chama.
//
// Suporta o necessário para PDFs gerados por navegadores (Chrome/Skia, Firefox, Edge): objetos simples,
// fluxos FlateDecode, fontes com ToUnicode e os operadores de texto BT/ET, Tf, Tm, Td, TD, T*, Tj, TJ, ', ".
// Não suporta PDFs com xref/object streams compactados nem criptografados — nesses casos devolve vazio.

export interface PdfTextItem {
  page: number; // 0-based
  x: number; // pontos, a partir da esquerda
  top: number; // pontos, a partir do topo da página
  size: number;
  text: string;
}

export interface PdfTextPage {
  width: number;
  height: number;
  items: PdfTextItem[];
}

type Matrix = [number, number, number, number, number, number];
const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];
const ID: Matrix = [1, 0, 0, 1, 0, 0];

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const latin1 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return s;
};

interface PdfObj {
  dict: string;
  stream?: Uint8Array;
}

function readObjects(bytes: Uint8Array): Map<number, PdfObj> {
  const s = latin1(bytes);
  const out = new Map<number, PdfObj>();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const num = Number(m[1]);
    const bodyStart = m.index + m[0].length;
    const endObj = s.indexOf('endobj', bodyStart);
    if (endObj < 0) break;
    const streamKw = s.indexOf('stream', bodyStart);
    if (streamKw >= 0 && streamKw < endObj && s.slice(bodyStart, streamKw).includes('<<')) {
      const dict = s.slice(bodyStart, streamKw);
      let dataStart = streamKw + 6;
      if (s[dataStart] === '\r') dataStart++;
      if (s[dataStart] === '\n') dataStart++;
      const lenM = /\/Length\s+(\d+)(\s+\d+\s+R)?/.exec(dict);
      let dataEnd = s.indexOf('endstream', dataStart);
      if (lenM && !lenM[2]) {
        const byLen = dataStart + Number(lenM[1]);
        if (byLen <= dataEnd) dataEnd = byLen;
      }
      out.set(num, { dict, stream: bytes.subarray(dataStart, dataEnd) });
      re.lastIndex = Math.max(re.lastIndex, s.indexOf('endobj', dataEnd) + 6);
    } else {
      out.set(num, { dict: s.slice(bodyStart, endObj) });
      re.lastIndex = endObj + 6;
    }
  }
  return out;
}

const refOf = (dict: string, key: string): number | null => {
  const m = new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`).exec(dict);
  return m ? Number(m[1]) : null;
};

/** Conteúdo de um dicionário inline `/Key << ... >>` (com aninhamento). */
function subDict(dict: string, key: string): string | null {
  const i = dict.search(new RegExp(`/${key}\\s*<<`));
  if (i < 0) return null;
  let depth = 0;
  for (let j = dict.indexOf('<<', i); j < dict.length; j++) {
    if (dict.startsWith('<<', j)) {
      depth++;
      j++;
    } else if (dict.startsWith('>>', j)) {
      depth--;
      j++;
      if (depth === 0) return dict.slice(dict.indexOf('<<', i) + 2, j - 1);
    }
  }
  return null;
}

async function streamText(o: PdfObj | undefined): Promise<string> {
  if (!o?.stream) return '';
  if (/\/Filter\s*\/FlateDecode/.test(o.dict) || /\/Filter\s*\[\s*\/FlateDecode\s*\]/.test(o.dict)) {
    try {
      return latin1(await inflate(o.stream));
    } catch {
      return '';
    }
  }
  if (/\/Filter/.test(o.dict)) return '';
  return latin1(o.stream);
}

// ---------- ToUnicode ----------
interface FontMap {
  bytes: number; // 1 ou 2 bytes por código
  map: Map<number, string>;
}
const hexToStr = (hex: string) => {
  let out = '';
  for (let i = 0; i + 4 <= hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  if (hex.length === 2) out = String.fromCharCode(parseInt(hex, 16));
  return out;
};
function parseCMap(src: string): FontMap {
  const map = new Map<number, string>();
  let bytes = 1;
  const cs = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(src);
  if (cs && cs[1].length >= 4) bytes = 2;
  for (const block of src.match(/beginbfchar([\s\S]*?)endbfchar/g) ?? []) {
    for (const m of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) {
      if (m[1].length >= 4) bytes = 2;
      map.set(parseInt(m[1], 16), hexToStr(m[2]));
    }
  }
  for (const block of src.match(/beginbfrange([\s\S]*?)endbfrange/g) ?? []) {
    for (const m of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[0-9a-fA-F]*>|\[[^\]]*\])/g)) {
      const a = parseInt(m[1], 16);
      const b = parseInt(m[2], 16);
      if (m[1].length >= 4) bytes = 2;
      if (m[3].startsWith('[')) {
        const dsts = [...m[3].matchAll(/<([0-9a-fA-F]*)>/g)].map((x) => hexToStr(x[1]));
        for (let c = a; c <= b && c - a < dsts.length; c++) map.set(c, dsts[c - a]);
      } else {
        const base = m[3].slice(1, -1);
        const start = parseInt(base, 16);
        const width = base.length;
        for (let c = a; c <= b && c - a < 65536; c++) map.set(c, hexToStr((start + (c - a)).toString(16).padStart(width, '0')));
      }
    }
  }
  return { bytes, map };
}

// ---------- Conteúdo da página ----------
type Tok = { t: 'num'; v: number } | { t: 'name'; v: string } | { t: 'str'; v: string } | { t: 'arr'; v: Tok[] } | { t: 'op'; v: string } | { t: 'dict' };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  const stack: Tok[][] = [out];
  const push = (t: Tok) => stack[stack.length - 1].push(t);
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0') {
      i++;
    } else if (c === '%') {
      while (i < n && src[i] !== '\n' && src[i] !== '\r') i++;
    } else if (c === '<' && src[i + 1] === '<') {
      let depth = 0;
      while (i < n) {
        if (src.startsWith('<<', i)) {
          depth++;
          i += 2;
        } else if (src.startsWith('>>', i)) {
          depth--;
          i += 2;
          if (!depth) break;
        } else i++;
      }
      push({ t: 'dict' });
    } else if (c === '<') {
      const j = src.indexOf('>', i);
      const hex = src.slice(i + 1, j).replace(/\s+/g, '');
      let bin = '';
      for (let k = 0; k < hex.length; k += 2) bin += String.fromCharCode(parseInt(hex.slice(k, k + 2).padEnd(2, '0'), 16));
      push({ t: 'str', v: bin });
      i = j + 1;
    } else if (c === '(') {
      let depth = 1;
      let s = '';
      i++;
      while (i < n && depth) {
        const ch = src[i];
        if (ch === '\\') {
          const nx = src[i + 1];
          const esc: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '(': '(', ')': ')', '\\': '\\' };
          if (nx in esc) {
            s += esc[nx];
            i += 2;
          } else if (/[0-7]/.test(nx)) {
            const oct = /^[0-7]{1,3}/.exec(src.slice(i + 1))![0];
            s += String.fromCharCode(parseInt(oct, 8));
            i += 1 + oct.length;
          } else {
            i += 2;
          }
          continue;
        }
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (depth) s += ch;
        i++;
      }
      push({ t: 'str', v: s });
    } else if (c === '[') {
      const arr: Tok[] = [];
      push({ t: 'arr', v: arr });
      stack.push(arr);
      i++;
    } else if (c === ']') {
      if (stack.length > 1) stack.pop();
      i++;
    } else if (c === '/') {
      let j = i + 1;
      while (j < n && !/[\s/[\]<>(){}%]/.test(src[j])) j++;
      push({ t: 'name', v: src.slice(i + 1, j) });
      i = j;
    } else if (/[0-9+\-.]/.test(c)) {
      let j = i + 1;
      while (j < n && /[0-9.]/.test(src[j])) j++;
      push({ t: 'num', v: Number(src.slice(i, j)) });
      i = j;
    } else {
      let j = i + 1;
      while (j < n && !/[\s/[\]<>(){}%]/.test(src[j])) j++;
      const op = src.slice(i, j);
      if (op === 'BI') {
        const e = src.indexOf('EI', j);
        i = e < 0 ? n : e + 2;
        continue;
      }
      push({ t: 'op', v: op });
      i = j;
    }
  }
  return out;
}

function decode(raw: string, font: FontMap | undefined): string {
  if (!font) return raw.replace(/[^\x20-\x7e\xa0-\xff]/g, '');
  let s = '';
  if (font.bytes === 2) {
    for (let i = 0; i + 1 < raw.length; i += 2) s += font.map.get((raw.charCodeAt(i) << 8) | raw.charCodeAt(i + 1)) ?? '';
  } else {
    for (let i = 0; i < raw.length; i++) s += font.map.get(raw.charCodeAt(i)) ?? raw[i];
  }
  return s;
}

function runContent(tokens: Tok[], fonts: Map<string, FontMap>, pageIndex: number, pageHeight: number, base: Matrix, xobjects: (name: string) => { tokens: Tok[]; matrix: Matrix; fonts: Map<string, FontMap> } | null, out: PdfTextItem[], depth = 0) {
  let ctm: Matrix = base;
  const gstack: Matrix[] = [];
  let tm: Matrix = ID;
  let tlm: Matrix = ID;
  let font: FontMap | undefined;
  let fontSize = 0;
  let leading = 0;
  let cur: PdfTextItem | null = null;
  const args: Tok[] = [];
  const flush = () => {
    if (cur && cur.text.trim()) out.push({ ...cur, text: cur.text.replace(/\s+/g, ' ').trim() });
    cur = null;
  };
  const show = (raw: string) => {
    const txt = decode(raw, font);
    const m = mul(tm, ctm);
    const x = m[4];
    const top = pageHeight - m[5];
    const size = Math.abs(fontSize * (m[3] || m[0]));
    if (cur && Math.abs(cur.top - top) < 1.5 && x >= cur.x - 1) cur.text += txt;
    else {
      flush();
      cur = { page: pageIndex, x, top, size, text: txt };
    }
  };
  const num = (k: number) => (args[k]?.t === 'num' ? (args[k] as { v: number }).v : 0);
  for (const tk of tokens) {
    if (tk.t !== 'op') {
      args.push(tk);
      continue;
    }
    const op = tk.v;
    switch (op) {
      case 'q':
        gstack.push(ctm);
        break;
      case 'Q':
        ctm = gstack.pop() ?? ctm;
        break;
      case 'cm':
        ctm = mul([num(0), num(1), num(2), num(3), num(4), num(5)], ctm);
        break;
      case 'BT':
        tm = ID;
        tlm = ID;
        break;
      case 'ET':
        flush();
        break;
      case 'Tf': {
        const name = args[0]?.t === 'name' ? (args[0] as { v: string }).v : '';
        font = fonts.get(name);
        fontSize = num(1);
        break;
      }
      case 'TL':
        leading = num(0);
        break;
      case 'Tm':
        tlm = tm = [num(0), num(1), num(2), num(3), num(4), num(5)];
        break;
      case 'Td':
        tlm = tm = mul([1, 0, 0, 1, num(0), num(1)], tlm);
        break;
      case 'TD':
        leading = -num(1);
        tlm = tm = mul([1, 0, 0, 1, num(0), num(1)], tlm);
        break;
      case 'T*':
        tlm = tm = mul([1, 0, 0, 1, 0, -leading], tlm);
        break;
      case 'Tj':
        if (args[0]?.t === 'str') show((args[0] as { v: string }).v);
        break;
      case "'":
      case '"': {
        tlm = tm = mul([1, 0, 0, 1, 0, -leading], tlm);
        const s = args[args.length - 1];
        if (s?.t === 'str') show(s.v);
        break;
      }
      case 'TJ': {
        const arr = args[0]?.t === 'arr' ? (args[0] as { v: Tok[] }).v : [];
        let raw = '';
        for (const a of arr) {
          if (a.t === 'str') raw += a.v;
          else if (a.t === 'num' && a.v < -250 && raw && font?.bytes !== 2) raw += ' ';
        }
        show(raw);
        break;
      }
      case 'Do': {
        const name = args[0]?.t === 'name' ? (args[0] as { v: string }).v : '';
        const xo = depth < 5 ? xobjects(name) : null;
        if (xo) runContent(xo.tokens, xo.fonts.size ? xo.fonts : fonts, pageIndex, pageHeight, mul(xo.matrix, ctm), xobjects, out, depth + 1);
        break;
      }
    }
    args.length = 0;
  }
  flush();
}

/** Lê o texto digital (com posição) de cada página. Devolve [] se não houver texto legível. */
export async function extractPdfText(data: ArrayBuffer | Uint8Array): Promise<PdfTextPage[]> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const head = latin1(bytes.subarray(0, 1024));
  if (!head.includes('%PDF')) throw new Error('Arquivo não é um PDF.');
  const objs = readObjects(bytes);
  if ([...objs.values()].some((o) => /\/Encrypt\b/.test(o.dict))) return [];
  const fontCache = new Map<number, FontMap>();
  const fontsOf = async (resDict: string): Promise<Map<string, FontMap>> => {
    const res = new Map<string, FontMap>();
    let fdict = subDict(resDict, 'Font');
    const fref = fdict == null ? refOf(resDict, 'Font') : null;
    if (fref != null) fdict = objs.get(fref)?.dict ?? '';
    for (const m of (fdict ?? '').matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
      const id = Number(m[2]);
      if (!fontCache.has(id)) {
        const fo = objs.get(id);
        const tu = fo ? refOf(fo.dict, 'ToUnicode') : null;
        fontCache.set(id, tu != null ? parseCMap(await streamText(objs.get(tu))) : { bytes: 1, map: new Map() });
      }
      res.set(m[1], fontCache.get(id)!);
    }
    return res;
  };
  const resourcesOf = (dict: string): string => {
    const inline = subDict(dict, 'Resources');
    if (inline != null) return inline;
    const r = refOf(dict, 'Resources');
    return r != null ? (objs.get(r)?.dict ?? '') : '';
  };

  // Ordem das páginas: árvore /Pages a partir do catálogo; senão, ordem no arquivo.
  const pageIds: number[] = [];
  const walk = (id: number, seen = new Set<number>()) => {
    if (seen.has(id)) return;
    seen.add(id);
    const o = objs.get(id);
    if (!o) return;
    if (/\/Type\s*\/Page\b(?!s)/.test(o.dict)) pageIds.push(id);
    const kids = /\/Kids\s*\[([^\]]*)\]/.exec(o.dict);
    if (kids) for (const k of kids[1].matchAll(/(\d+)\s+\d+\s+R/g)) walk(Number(k[1]), seen);
  };
  const catalog = [...objs.entries()].find(([, o]) => /\/Type\s*\/Catalog/.test(o.dict));
  const root = catalog ? refOf(catalog[1].dict, 'Pages') : null;
  if (root != null) walk(root);
  if (!pageIds.length) for (const [id, o] of objs) if (/\/Type\s*\/Page\b(?!s)/.test(o.dict)) pageIds.push(id);

  const pages: PdfTextPage[] = [];
  for (let pi = 0; pi < pageIds.length; pi++) {
    const po = objs.get(pageIds[pi])!;
    const mb = /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec(po.dict) ?? /\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/.exec([...objs.values()].find((o) => /\/MediaBox/.test(o.dict))?.dict ?? '');
    const width = mb ? Number(mb[3]) - Number(mb[1]) : 595;
    const height = mb ? Number(mb[4]) - Number(mb[2]) : 842;
    const res = resourcesOf(po.dict);
    const fonts = await fontsOf(res);
    const contentIds: number[] = [];
    const arr = /\/Contents\s*\[([^\]]*)\]/.exec(po.dict);
    if (arr) for (const k of arr[1].matchAll(/(\d+)\s+\d+\s+R/g)) contentIds.push(Number(k[1]));
    else {
      const c = refOf(po.dict, 'Contents');
      if (c != null) contentIds.push(c);
    }
    let src = '';
    for (const id of contentIds) src += (await streamText(objs.get(id))) + '\n';
    // XObjects de formulário (texto pode estar dentro deles).
    const xoDict = subDict(res, 'XObject') ?? '';
    const xoCache = new Map<string, { tokens: Tok[]; matrix: Matrix; fonts: Map<string, FontMap> } | null>();
    for (const m of xoDict.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) {
      const o = objs.get(Number(m[2]));
      if (!o || !/\/Subtype\s*\/Form/.test(o.dict)) {
        xoCache.set(m[1], null);
        continue;
      }
      const mm = /\/Matrix\s*\[([^\]]*)\]/.exec(o.dict);
      const matrix = (mm ? mm[1].trim().split(/\s+/).map(Number) : ID) as Matrix;
      xoCache.set(m[1], { tokens: tokenize(await streamText(o)), matrix, fonts: await fontsOf(resourcesOf(o.dict)) });
    }
    const items: PdfTextItem[] = [];
    runContent(tokenize(src), fonts, pi, height, ID, (name) => xoCache.get(name) ?? null, items);
    items.sort((a, b) => a.top - b.top || a.x - b.x);
    pages.push({ width, height, items });
  }
  return pages.some((p) => p.items.length) ? pages : [];
}
