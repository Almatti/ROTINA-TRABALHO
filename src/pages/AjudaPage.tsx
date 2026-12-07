import { Barcode, Camera, HelpCircle, Keyboard } from 'lucide-react';
import { useApp } from '../app/context';
import { Alert, Card } from '../ui/kit';

const ROWS: [keyof ReturnType<typeof useApp>['settings']['shortcuts'], string, string][] = [
  ['help', 'Abrir esta ajuda', 'Qualquer tela'],
  ['search', 'Focar a busca de produto/código', 'Tela de venda (em outras telas, abre a venda)'],
  ['pay', 'Abrir a tela de pagamento', 'Tela de venda'],
  ['newSale', 'Nova venda / limpar carrinho (pede confirmação)', 'Tela de venda'],
  ['history', 'Abrir histórico', 'Qualquer tela'],
  ['cash', 'Abrir/consultar caixa', 'Qualquer tela'],
  ['customer', 'Fiado e clientes', 'Qualquer tela'],
];

export function AjudaPage() {
  const { settings, go } = useApp();
  return (
    <>
      <Card hero>
        <div className="row nowrap">
          <span className="stat-icon" style={{ background: 'rgba(123,189,232,.25)', color: '#fff' }}><Keyboard size={18} /></span>
          <div>
            <h2>Atalhos e ajuda</h2>
            <p className="muted small">Atalhos {settings.shortcutsEnabled ? 'ativados' : 'desativados'} · altere em Configurações → Atalhos</p>
          </div>
        </div>
      </Card>
      <div className="grid cols-2">
        <Card title="Atalhos de teclado">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Tecla</th><th>Ação</th><th>Onde</th></tr></thead>
              <tbody>
                {ROWS.map(([k, a, w]) => <tr key={k}><td><span className="kbd" style={{ fontSize: 13 }}>{settings.shortcuts[k]}</span></td><td className="small">{a}</td><td className="tiny muted">{w}</td></tr>)}
                <tr><td><span className="kbd" style={{ fontSize: 13 }}>Esc</span></td><td className="small">Fechar diálogo / voltar</td><td className="tiny muted">Diálogos</td></tr>
                <tr><td><span className="kbd" style={{ fontSize: 13 }}>Enter</span></td><td className="small">Confirmar a busca, adicionar pagamento, iniciar nova venda após concluir</td><td className="tiny muted">Somente com o foco no campo correspondente</td></tr>
              </tbody>
            </table>
          </div>
          <p className="tiny muted mt">Os atalhos não são acionados enquanto você digita em um campo (exceto teclas de função).</p>
        </Card>
        <div className="stack lg">
          <Card title={<span className="row nowrap"><Barcode size={18} /> Leitor de código de barras</span>}>
            <p className="small">Leitores USB ou Bluetooth que funcionam como teclado não precisam de configuração: leia o código com a tela de venda aberta e o produto entra no carrinho. Se o código pertencer a mais de uma variação, o sistema pede a escolha. Código desconhecido oferece cadastrar o produto ou vincular o código a um existente.</p>
          </Card>
          <Card title={<span className="row nowrap"><Camera size={18} /> Câmera do celular/tablet</span>}>
            <p className="small">Toque no ícone da câmera na tela de venda. É necessário permitir o acesso à câmera e usar o endereço seguro (https) ou localhost. Se a câmera falhar, digite o código no campo exibido.</p>
          </Card>
          <Card title={<span className="row nowrap"><HelpCircle size={18} /> Fluxo do dia</span>}>
            <ol className="small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
              <li><a href="#/caixa" onClick={() => go('caixa')}>Abrir o caixa</a> com o troco do dia anterior.</li>
              <li>Vender: ler/buscar produtos → Pagamento ({settings.shortcuts.pay}).</li>
              <li>Registrar sangrias/reforços no Caixa.</li>
              <li>Fechar o caixa contando cédulas e moedas e definindo o troco do próximo dia.</li>
              <li>Exportar backup em Configurações → Backup.</li>
            </ol>
          </Card>
        </div>
      </div>
      <Alert>Esta é a versão local de validação: dados ficam neste navegador. Supabase, GitHub, Vercel e NFC-e ainda não estão conectados.</Alert>
    </>
  );
}
