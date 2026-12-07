// Estado global da aplicação: operador, caixa, configurações, avisos, confirmações e navegação.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { db } from '../data/db';
import type { CashSession, Operator, StoreSettings } from '../domain/types';
import { defaultSettings, storageErrorMessage } from '../services/core';
import { SESSION_KEY, verifyPin } from '../services/operators';
import { verifyOwnerPassword } from '../services/authz';
import { Button, Field, Input, Modal, Select, Toast } from '../ui/kit';

export type Route =
  | 'pdv'
  | 'caixa'
  | 'produtos'
  | 'estoque'
  | 'precificacao'
  | 'importar'
  | 'fiado'
  | 'promocoes'
  | 'historico'
  | 'relatorios'
  | 'config'
  | 'ajuda';

interface ToastItem {
  id: number;
  tone: 'success' | 'error' | 'info' | 'warn';
  text: ReactNode;
}

interface ConfirmOpts {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  reasonLabel?: string;
}

interface Ctx {
  settings: StoreSettings;
  operator: Operator | undefined;
  operators: Operator[];
  session: CashSession | undefined;
  route: Route;
  routeParam: string;
  go: (r: Route, param?: string) => void;
  toast: (tone: ToastItem['tone'], text: ReactNode) => void;
  fail: (e: unknown) => void;
  confirm: (o: ConfirmOpts) => Promise<{ reason: string } | null>;
  requestAdmin: (why: string) => Promise<string | null>;
  /** Pede a senha de autorização da proprietária. Retorna a senha (já verificada) ou null. */
  requestOwner: (why: string) => Promise<string | null>;
  theme: 'light' | 'dark';
  setTheme: (t: 'light' | 'dark') => void;
  isAdmin: boolean;
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp fora do provedor');
  return c;
}

function parseHash(): { route: Route; param: string } {
  const [, r = 'pdv', param = ''] = window.location.hash.split('/');
  const valid: Route[] = ['pdv', 'caixa', 'produtos', 'estoque', 'precificacao', 'importar', 'fiado', 'promocoes', 'historico', 'relatorios', 'config', 'ajuda'];
  return { route: (valid.includes(r as Route) ? r : 'pdv') as Route, param: decodeURIComponent(param) };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const settingsRow = useLiveQuery(() => db.settings.get('store'), []);
  const settings = useMemo(() => {
    const d = defaultSettings();
    return settingsRow ? { ...d, ...settingsRow, shortcuts: { ...d.shortcuts, ...settingsRow.shortcuts }, fiscal: { ...d.fiscal, ...settingsRow.fiscal } } : d;
  }, [settingsRow]);
  const operators = useLiveQuery(() => db.operators.toArray(), []) ?? [];
  const sessionOpId = useLiveQuery(() => db.meta.get(SESSION_KEY), [])?.value as string | undefined;
  const operator = operators.find((o) => o.id === sessionOpId && o.active);
  const session = useLiveQuery(() => db.cashSessions.where('status').equals('aberto').filter((s) => s.terminal === settings.terminalName).first(), [settings.terminalName]);

  const [{ route, param }, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((r: Route, p?: string) => {
    window.location.hash = `#/${r}${p ? '/' + encodeURIComponent(p) : ''}`;
  }, []);

  const [theme, setThemeState] = useState<'light' | 'dark'>(() => (localStorage.getItem('pdv.theme') as 'light' | 'dark') || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#020817' : '#031130');
  }, [theme]);
  const setTheme = useCallback((t: 'light' | 'dark') => {
    localStorage.setItem('pdv.theme', t);
    setThemeState(t);
  }, []);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const tid = useRef(0);
  const toast = useCallback((tone: ToastItem['tone'], text: ReactNode) => {
    const id = ++tid.current;
    setToasts((t) => [...t.slice(-3), { id, tone, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 7000 : 3800);
  }, []);
  const fail = useCallback((e: unknown) => {
    console.error(e);
    toast('error', storageErrorMessage(e));
  }, [toast]);

  // Confirmação
  const [confirmState, setConfirmState] = useState<(ConfirmOpts & { resolve: (v: { reason: string } | null) => void }) | null>(null);
  const [reason, setReason] = useState('');
  const confirm = useCallback((o: ConfirmOpts) => new Promise<{ reason: string } | null>((resolve) => {
    setReason('');
    setConfirmState({ ...o, resolve });
  }), []);

  // Autorização de administrador
  const [adminState, setAdminState] = useState<{ why: string; resolve: (v: string | null) => void } | null>(null);
  const [adminId, setAdminId] = useState('');
  const [pin, setPin] = useState('');
  const [pinErr, setPinErr] = useState('');
  const requestAdmin = useCallback(
    (why: string) =>
      new Promise<string | null>((resolve) => {
        if (operator?.role === 'admin' && !operator.pinHash) return resolve(operator.id);
        setPin('');
        setPinErr('');
        setAdminId(operator?.role === 'admin' ? operator.id : '');
        setAdminState({ why, resolve });
      }),
    [operator],
  );

  // Senha de autorização da proprietária
  const [ownerState, setOwnerState] = useState<{ why: string; resolve: (v: string | null) => void } | null>(null);
  const [ownerPw, setOwnerPw] = useState('');
  const [ownerErr, setOwnerErr] = useState('');
  const [ownerBusy, setOwnerBusy] = useState(false);
  const requestOwner = useCallback(
    (why: string) =>
      new Promise<string | null>((resolve) => {
        setOwnerPw('');
        setOwnerErr('');
        setOwnerState({ why, resolve });
      }),
    [],
  );
  const submitOwner = async () => {
    if (!ownerState) return;
    setOwnerBusy(true);
    try {
      const ok = await verifyOwnerPassword(ownerPw, { operatorId: operator?.id ?? '', why: ownerState.why });
      if (!ok) {
        setOwnerErr('Senha incorreta.');
        setOwnerPw('');
        return;
      }
      ownerState.resolve(ownerPw);
      setOwnerState(null);
    } catch (e) {
      setOwnerErr(storageErrorMessage(e));
    } finally {
      setOwnerBusy(false);
    }
  };

  const value: Ctx = { settings, operator, operators, session, route, routeParam: param, go, toast, fail, confirm, requestAdmin, requestOwner, theme, setTheme, isAdmin: operator?.role === 'admin' };

  return (
    <AppCtx.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <Toast key={t.id} tone={t.tone} text={t.text} onClose={() => setToasts((x) => x.filter((y) => y.id !== t.id))} />
        ))}
      </div>
      {confirmState && (
        <Modal
          title={confirmState.title}
          onClose={() => {
            confirmState.resolve(null);
            setConfirmState(null);
          }}
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  confirmState.resolve(null);
                  setConfirmState(null);
                }}
              >
                Voltar
              </Button>
              <Button
                variant={confirmState.danger ? 'danger' : 'primary'}
                className={confirmState.danger ? 'solid' : ''}
                disabled={confirmState.requireReason && !reason.trim()}
                onClick={() => {
                  confirmState.resolve({ reason: reason.trim() });
                  setConfirmState(null);
                }}
              >
                {confirmState.confirmLabel ?? 'Confirmar'}
              </Button>
            </>
          }
        >
          <div className="stack">
            <div className="text-2">{confirmState.message}</div>
            {confirmState.requireReason && (
              <Field label={confirmState.reasonLabel ?? 'Motivo (obrigatório)'}>
                <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Descreva o motivo" />
              </Field>
            )}
          </div>
        </Modal>
      )}
      {adminState && (
        <Modal
          title="Autorização de administrador"
          icon={<ShieldCheck size={18} />}
          onClose={() => {
            adminState.resolve(null);
            setAdminState(null);
          }}
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  adminState.resolve(null);
                  setAdminState(null);
                }}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={!adminId}
                onClick={async () => {
                  const op = operators.find((o) => o.id === adminId);
                  if (!op || op.role !== 'admin' || !op.active) return setPinErr('Selecione um administrador ativo.');
                  if (!(await verifyPin(op, pin))) return setPinErr('PIN incorreto.');
                  adminState.resolve(op.id);
                  setAdminState(null);
                }}
              >
                Autorizar
              </Button>
            </>
          }
        >
          <div className="stack">
            <p className="muted">{adminState.why}</p>
            <Field label="Administrador">
              <Select value={adminId} onChange={setAdminId}>
                <option value="">Selecione…</option>
                {operators
                  .filter((o) => o.role === 'admin' && o.active)
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="PIN" error={pinErr} hint="Deixe em branco se o administrador não tiver PIN cadastrado.">
              <Input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" />
            </Field>
          </div>
        </Modal>
      )}
      {ownerState && (
        <Modal
          title="Autorização da proprietária"
          icon={<KeyRound size={18} />}
          onClose={() => {
            ownerState.resolve(null);
            setOwnerState(null);
          }}
          footer={
            <>
              <Button variant="ghost" onClick={() => { ownerState.resolve(null); setOwnerState(null); }}>Cancelar</Button>
              <Button variant="primary" loading={ownerBusy} disabled={!ownerPw} onClick={submitOwner}>Autorizar</Button>
            </>
          }
        >
          <div className="stack">
            <p className="muted">{ownerState.why}</p>
            <Field label="Senha de autorização" error={ownerErr} hint="Uso exclusivo da proprietária. Após 5 tentativas erradas, bloqueia por 5 minutos.">
              <Input type="password" autoFocus value={ownerPw} onChange={(e) => setOwnerPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ownerPw && submitOwner()} autoComplete="off" />
            </Field>
          </div>
        </Modal>
      )}
    </AppCtx.Provider>
  );
}
