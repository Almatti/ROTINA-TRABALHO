import { Boxes, Briefcase, FolderCheck, Handshake, Megaphone, Truck, Wallet } from 'lucide-react';
import type { FuncionarioId } from '../data/types';
import { funcionario } from './equipe';

const ICONES = { gerente: Briefcase, comercial: Handshake, financeiro: Wallet, marketing: Megaphone, estoque: Boxes, rotas: Truck, administrativo: FolderCheck };

export function Avatar({ id, size = 44 }: { id: FuncionarioId; size?: number }) {
  const Icone = ICONES[id];
  return (
    <span className="func-avatar" style={{ background: funcionario(id).cor, width: size, height: size }}>
      <Icone size={size * 0.48} />
    </span>
  );
}
