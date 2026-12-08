// Confirmação padrão para exclusões: PIN de administrador + motivo obrigatório (vai para a auditoria).
import { useApp } from './context';

export function useDelete() {
  const { requestAdmin, confirm, toast, fail, operator } = useApp();
  return async (opts: { title: string; message: string; run: (operatorId: string, reason: string) => Promise<unknown>; done?: string }) => {
    const adm = await requestAdmin(opts.title);
    if (!adm) return false;
    const r = await confirm({ title: opts.title, message: `${opts.message} Não dá para desfazer (só restaurando um backup).`, requireReason: true, reasonLabel: 'Motivo da exclusão', danger: true, confirmLabel: 'Excluir' });
    if (!r) return false;
    try {
      await opts.run(operator?.id ?? '', r.reason);
      toast('success', opts.done ?? 'Excluído.');
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };
}
