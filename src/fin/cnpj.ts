// Consulta de CNPJ pela BrasilAPI (serviço público e gratuito que disponibiliza
// os dados abertos do Cadastro Nacional da Pessoa Jurídica, da Receita Federal).
// O resultado é sempre mostrado para revisão antes de salvar; se a consulta falhar,
// o cadastro continua manual.

export const soDigitos = (s: string) => s.replace(/\D/g, '');

export function cnpjValido(c: string) {
  const d = soDigitos(c);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (len: number) => {
    const pesos = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = pesos.reduce((acc, p, i) => acc + Number(d[i]) * p, 0);
    const r = s % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

export const fmtCnpj = (c: string) => {
  const d = soDigitos(c);
  return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : c;
};

export interface DadosCnpj {
  razaoSocial: string;
  nomeFantasia: string;
  situacaoCadastral: string;
  atividadePrincipal: string;
  endereco: string;
  telefone: string;
  email: string;
  regimeInformado: string;
  fonte: string;
  em: string;
}

export async function consultarCnpj(cnpj: string): Promise<DadosCnpj> {
  const d = soDigitos(cnpj);
  if (!cnpjValido(d)) throw new Error('CNPJ inválido (confira os dígitos).');
  let res: Response;
  try {
    res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`);
  } catch {
    throw new Error('Não foi possível acessar o serviço de consulta agora. Preencha os dados manualmente.');
  }
  if (res.status === 404) throw new Error('CNPJ não encontrado na base consultada.');
  if (!res.ok) throw new Error(`O serviço de consulta respondeu com erro (${res.status}). Tente mais tarde ou preencha manualmente.`);
  const j = await res.json();
  const end = [
    [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(' '),
    j.numero,
    j.complemento,
    j.bairro,
    [j.municipio, j.uf].filter(Boolean).join('/'),
    j.cep ? `CEP ${String(j.cep).replace(/^(\d{5})(\d{3})$/, '$1-$2')}` : '',
  ]
    .filter((x) => x && String(x).trim())
    .join(', ');
  const regime = j.opcao_pelo_mei ? 'Optante pelo MEI' : j.opcao_pelo_simples ? 'Optante pelo Simples Nacional' : '';
  return {
    razaoSocial: j.razao_social ?? '',
    nomeFantasia: j.nome_fantasia ?? '',
    situacaoCadastral: j.descricao_situacao_cadastral ?? '',
    atividadePrincipal: j.cnae_fiscal ? `${j.cnae_fiscal} — ${j.cnae_fiscal_descricao ?? ''}` : '',
    endereco: end,
    telefone: j.ddd_telefone_1 ?? '',
    email: j.email ?? '',
    regimeInformado: regime,
    fonte: 'BrasilAPI — dados públicos do CNPJ (Receita Federal)',
    em: new Date().toISOString(),
  };
}
